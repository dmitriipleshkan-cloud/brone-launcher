// Horizon builds and their preparation.
// Which build players get is decided by the channel manifest (channel.json) that the launcher's author publishes, e.g.
//   { "schema": 1, "horizon": { "tag": "nightly-2026-11-21", "sha256": "…", "size": 123, "urls": ["https://…/horizon-windows-x64.zip"] } }
// so everybody plays the same build (LAN needs that) and an update is one edited file.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { download, fetchJson } from './net.ts';
import { extractZip, findDirWith } from './archive.ts';
import { readJson, writeJson, type Layout } from './paths.ts';

export const CLIENT_EXE = 'horizon-client.exe';
export const PREPARE_EXE = 'horizon-prepare.exe';

export type BuildRef = { tag: string; sha256: string; size?: number; urls: string[] };
export type Channel = { schema: number; horizon: BuildRef };
export type Build = { tag: string; dir: string };

export async function fetchChannel(url: string): Promise<Channel> {
  const c = await fetchJson<Channel>(url);
  if (c?.schema !== 1) throw new Error(`Манифест версии ${c?.schema} новее, чем понимает лаунчер: обновите лаунчер`);
  const h = c.horizon;
  if (!h || !/^[\w.-]{1,80}$/.test(h.tag) || !/^[0-9a-f]{64}$/i.test(h.sha256) || !Array.isArray(h.urls) || !h.urls.length) {
    throw new Error('Манифест версии повреждён');
  }
  return c;
}

const markerOf = (dir: string) => path.join(dir, '.brone-build.json');

export function installedBuild(L: Layout, tag: string): Build | null {
  const dir = L.build(tag);
  const m = readJson<{ tag?: string } | null>(markerOf(dir), null);
  return m?.tag === tag && fs.existsSync(path.join(dir, CLIENT_EXE)) ? { tag, dir } : null;
}

export function listBuilds(L: Layout): string[] {
  try { return fs.readdirSync(L.builds).filter((t) => installedBuild(L, t)); } catch { return []; }
}

export async function installBuild(L: Layout, ref: BuildRef, onBytes: (done: number, total: number) => void): Promise<Build> {
  const have = installedBuild(L, ref.tag);
  if (have) return have;
  const zip = path.join(L.downloads, `horizon-${ref.tag}.zip`);
  let got = 0;
  await download({ url: ref.urls, dest: zip, sha256: ref.sha256, size: ref.size }, (n) => { got += n; onBytes(got, ref.size || 0); });
  const tmp = `${L.build(ref.tag)}.zip-out`;
  await extractZip(zip, tmp);
  const inner = findDirWith(tmp, CLIENT_EXE, 2);
  if (!inner || !fs.existsSync(path.join(inner, PREPARE_EXE))) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error('В архиве Horizon нет horizon-client.exe'); }
  const dir = L.build(ref.tag);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(inner, dir);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(zip, { force: true });
  writeJson(markerOf(dir), { tag: ref.tag, sha256: ref.sha256, installedAt: new Date().toISOString() });
  return { tag: ref.tag, dir };
}

// Removes builds (and their prepared resources) other than `keep`.
export function pruneBuilds(L: Layout, keep: string[]): void {
  for (const t of listBuilds(L)) {
    if (keep.includes(t)) continue;
    fs.rmSync(L.build(t), { recursive: true, force: true });
    fs.rmSync(L.resources(t), { recursive: true, force: true });
  }
}

function collect(exe: string, args: string[]): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; if (out.length > 1 << 20) child.kill(); });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, out }));
  });
}

export type LaunchApi = { minecraft: string; javaMajor: number; horizon: string };

export async function launchApi(build: Build): Promise<LaunchApi> {
  const { code, out } = await collect(path.join(build.dir, PREPARE_EXE), ['--launch-api']);
  if (code !== 0) throw new Error(`horizon-prepare --launch-api: код ${code}`);
  const v = JSON.parse(out);
  if (!String(v.launch_api).startsWith('0.1.')) throw new Error(`Сборка Horizon использует Launch API ${v.launch_api}, лаунчер знает 0.1.x: обновите лаунчер`);
  if (!/^[0-9A-Za-z._-]{1,32}$/.test(v.minecraft) || !Number.isInteger(v.java_major)) throw new Error('Неожиданный ответ horizon-prepare --launch-api');
  return { minecraft: v.minecraft, javaMajor: v.java_major, horizon: String(v.horizon || build.tag) };
}

export async function resourcesReady(build: Build, resources: string): Promise<boolean> {
  if (!fs.existsSync(resources)) return false;
  const { code } = await collect(path.join(build.dir, PREPARE_EXE), ['--check', '--output', resources]);
  return code === 0;
}

// horizon-prepare prints one JSON object per line: { fraction, message } and, on failure, { error }.
export function prepare(build: Build, opts: { serverJar: string; minecraftDir: string; javaHome: string; output: string },
  onProgress: (fraction: number | null, message: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(build.dir, PREPARE_EXE), [
      '--prepare', '--server-jar', opts.serverJar, '--minecraft-dir', opts.minecraftDir, '--java-home', opts.javaHome,
      '--output', opts.output, '--complete', '--progress', 'json',
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let buf = '';
    let lastError = '';
    let stderr = '';
    const onLine = (line: string) => {
      let v: { fraction?: number; message?: string; error?: string };
      try { v = JSON.parse(line); } catch { return; }
      if (typeof v.error === 'string') lastError = v.error;
      onProgress(typeof v.fraction === 'number' ? v.fraction : null, typeof v.message === 'string' ? v.message : '');
    };
    child.stdout.on('data', (d) => { buf += d; const lines = buf.split(/\r?\n/); buf = lines.pop() || ''; lines.forEach(onLine); });
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    child.on('error', reject);
    child.on('exit', (code) => {
      if (buf.trim()) onLine(buf);
      if (code === 0) resolve();
      else reject(new Error(`Подготовка ресурсов не удалась: ${lastError || stderr.trim().split('\n').pop() || `код ${code}`}`));
    });
  });
}
