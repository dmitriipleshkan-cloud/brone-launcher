// Downloads: every file is checked against the hash its source publishes (Mojang: SHA-1, Horizon builds and Java: SHA-256)
// before it takes its final name. Partial files live as <dest>.part; a finished file with the right hash is never fetched again.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { ensureDir } from './paths.ts';

export const USER_AGENT = 'Brone-Launcher';

export type Hash = { sha1?: string; sha256?: string };
export type DownloadTask = Hash & { url: string | string[]; dest: string; size?: number };

async function fetchWithRetry(url: string, init: RequestInit = {}, tries = 3): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, ...(init.headers || {}) }, signal: AbortSignal.timeout(60_000) });
      if (res.ok) return res;
      last = new Error(`${url}: HTTP ${res.status}`);
      if (res.status >= 400 && res.status < 500 && res.status !== 429) break; // not worth retrying
    } catch (err) { last = err; }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
  throw last instanceof Error ? last : new Error(String(last));
}

export async function fetchJson<T = unknown>(url: string): Promise<T> {
  if (url.startsWith('file:')) return JSON.parse(fs.readFileSync(fileURLToPath(url), 'utf8')) as T;
  const res = await fetchWithRetry(url, { headers: { Accept: 'application/json' } });
  return (await res.json()) as T;
}

export function hashFile(file: string, algo: 'sha1' | 'sha256'): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash(algo);
    fs.createReadStream(file).on('error', reject).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex')));
  });
}

async function matches(file: string, want: Hash, size?: number): Promise<boolean> {
  let st: fs.Stats;
  try { st = fs.statSync(file); } catch { return false; }
  if (!st.isFile() || (size != null && st.size !== size)) return false;
  if (want.sha256) return (await hashFile(file, 'sha256')) === want.sha256.toLowerCase();
  if (want.sha1) return (await hashFile(file, 'sha1')) === want.sha1.toLowerCase();
  return true;
}

// Fetches one file from the first source that works. `onBytes(n)` gets each chunk's size.
export async function download(task: DownloadTask, onBytes?: (n: number) => void): Promise<void> {
  if (!task.sha1 && !task.sha256) throw new Error(`Нет контрольной суммы для ${task.dest}`);
  if (await matches(task.dest, task, task.size)) { if (task.size) onBytes?.(task.size); return; }
  ensureDir(path.dirname(task.dest));
  const part = `${task.dest}.part`;
  const urls = Array.isArray(task.url) ? task.url : [task.url];
  const errors: string[] = [];
  for (const url of urls) {
    let got = 0;
    try {
      if (url.startsWith('file:')) {
        await pipeline(fs.createReadStream(fileURLToPath(url)).on('data', (d) => { got += d.length; onBytes?.(d.length); }), fs.createWriteStream(part));
      } else {
        const res = await fetchWithRetry(url);
        if (!res.body) throw new Error('пустой ответ');
        const body = Readable.fromWeb(res.body as import('node:stream/web').ReadableStream);
        body.on('data', (d: Buffer) => { got += d.length; onBytes?.(d.length); });
        await pipeline(body, fs.createWriteStream(part));
      }
      if (!(await matches(part, task, task.size))) throw new Error('контрольная сумма не совпала');
      fs.renameSync(part, task.dest);
      return;
    } catch (err) {
      onBytes?.(-got); // give back what this attempt counted
      try { fs.rmSync(part, { force: true }); } catch { /* ignore */ }
      errors.push(`${url}: ${err instanceof Error ? err.message : err}`);
    }
  }
  throw new Error(`Не удалось скачать ${path.basename(task.dest)}\n${errors.join('\n')}`);
}

export type Progress = { done: number; total: number; bytes: number; totalBytes: number };

// Many files at once (Mojang's assets are ~4000 small files). Progress counts files and bytes.
export async function downloadAll(tasks: DownloadTask[], onProgress?: (p: Progress) => void, concurrency = 16): Promise<void> {
  const p: Progress = { done: 0, total: tasks.length, bytes: 0, totalBytes: tasks.reduce((s, t) => s + (t.size || 0), 0) };
  let next = 0;
  let last = 0;
  const tick = (force = false) => { const now = Date.now(); if (force || now - last > 100) { last = now; onProgress?.({ ...p }); } };
  const worker = async () => {
    while (next < tasks.length) {
      const t = tasks[next++];
      await download(t, (n) => { p.bytes += n; tick(); });
      p.done++;
      tick();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  tick(true);
}
