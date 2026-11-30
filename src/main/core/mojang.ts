// Mojang's files for the version Horizon is built for: version JSON, client jar, libraries, assets and the server jar.
// horizon-prepare reads them once to make Horizon's resources. Each file is checked against Mojang's SHA-1, and the
// version JSON against the one the Horizon build pins (research-lock.json), so a build only ever sees files it knows.
import fs from 'node:fs';
import path from 'node:path';
import { downloadAll, download, fetchJson, type DownloadTask, type Progress } from './net.ts';
import { readJson, safeJoin, type Layout } from './paths.ts';

const MANIFEST_URL = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const RESOURCES_URL = 'https://resources.download.minecraft.net';

type Rule = { action: 'allow' | 'disallow'; os?: { name?: string; arch?: string }; features?: unknown };
type Lib = { rules?: Rule[]; downloads?: { artifact?: { path: string; url: string; sha1: string; size: number } } };
type VersionMeta = {
  downloads: Record<'client' | 'server', { url: string; sha1: string; size: number }>;
  libraries: Lib[];
  assetIndex: { id: string; url: string; sha1: string; size: number };
  javaVersion?: { majorVersion: number };
};
type Lock = { version: string; manifest_sha1: string; accepted_manifest_sha1?: string[]; client_sha1?: string; server_sha1?: string };

// Mojang's library rules, for Windows x64.
export function rulesAllow(rules?: Rule[]): boolean {
  if (!rules?.length) return true;
  let allowed = false;
  for (const r of rules) {
    if (r.features) continue;
    const osOk = !r.os || ((!r.os.name || r.os.name === 'windows') && (!r.os.arch || r.os.arch === 'x86_64' || r.os.arch === 'x64'));
    if (osOk) allowed = r.action === 'allow';
  }
  return allowed;
}

export function readLock(buildDir: string, version: string): Lock | null {
  const lock = readJson<{ minecraft?: Lock } | null>(path.join(buildDir, 'research-lock.json'), null)?.minecraft;
  return lock && lock.version === version && /^[0-9a-f]{40}$/.test(lock.manifest_sha1) ? lock : null;
}

export async function installMinecraftFiles(L: Layout, version: string, buildDir: string, onProgress: (p: Progress) => void): Promise<VersionMeta> {
  if (!/^[0-9A-Za-z._-]{1,32}$/.test(version)) throw new Error(`Странная версия Minecraft: ${version}`);
  const lock = readLock(buildDir, version);
  const versionDir = path.join(L.minecraft, 'versions', version);
  const versionJson = path.join(versionDir, `${version}.json`);

  // The pinned JSON first (Mojang keeps every published file under its hash), then whatever the manifest lists now.
  const candidates: { url: string; sha1: string }[] = [];
  if (lock) candidates.push({ url: `https://piston-meta.mojang.com/v1/packages/${lock.manifest_sha1}/${version}.json`, sha1: lock.manifest_sha1 });
  try {
    const m = await fetchJson<{ versions: { id: string; url: string; sha1: string }[] }>(MANIFEST_URL);
    const e = m.versions.find((v) => v.id === version);
    if (e && (!lock || e.sha1 === lock.manifest_sha1 || lock.accepted_manifest_sha1?.includes(e.sha1))) candidates.push({ url: e.url, sha1: e.sha1 });
  } catch (err) { if (!candidates.length) throw err; }
  if (!candidates.length) throw new Error(`Mojang не знает версию ${version}`);
  const failures: string[] = [];
  for (const c of candidates) {
    try { await download({ url: c.url, dest: versionJson, sha1: c.sha1 }); failures.length = 0; break; } catch (e) { failures.push(String(e)); }
  }
  if (failures.length) throw new Error(`Не удалось скачать описание версии ${version}:\n${failures.join('\n')}`);
  const meta = JSON.parse(fs.readFileSync(versionJson, 'utf8')) as VersionMeta;
  if (lock?.client_sha1 && meta.downloads.client.sha1 !== lock.client_sha1) throw new Error('Mojang отдаёт другой client.jar, чем ждёт эта сборка Horizon');

  const tasks: DownloadTask[] = [];
  const { client, server } = meta.downloads;
  tasks.push({ url: client.url, dest: path.join(versionDir, `${version}.jar`), sha1: client.sha1, size: client.size });
  tasks.push({ url: server.url, dest: L.serverJar(version), sha1: server.sha1, size: server.size });
  for (const lib of meta.libraries) {
    const a = lib.downloads?.artifact;
    if (!a?.url || !a.sha1 || !rulesAllow(lib.rules)) continue;
    tasks.push({ url: a.url, dest: safeJoin(path.join(L.minecraft, 'libraries'), a.path), sha1: a.sha1, size: a.size });
  }
  const idx = meta.assetIndex;
  if (!/^[0-9A-Za-z._-]{1,32}$/.test(idx.id)) throw new Error('Странный индекс ресурсов');
  const indexPath = path.join(L.minecraft, 'assets', 'indexes', `${idx.id}.json`);
  await download({ url: idx.url, dest: indexPath, sha1: idx.sha1, size: idx.size });
  const objects = (JSON.parse(fs.readFileSync(indexPath, 'utf8')) as { objects: Record<string, { hash: string; size: number }> }).objects;
  for (const o of Object.values(objects)) {
    if (!/^[0-9a-f]{40}$/.test(o.hash)) continue; // the hash becomes a path: nothing else allowed
    const pre = o.hash.slice(0, 2);
    tasks.push({ url: `${RESOURCES_URL}/${pre}/${o.hash}`, dest: path.join(L.minecraft, 'assets', 'objects', pre, o.hash), sha1: o.hash, size: o.size });
  }
  await downloadAll(tasks, onProgress);
  return meta;
}
