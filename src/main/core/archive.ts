// Zip archives. Big ones (Horizon builds, Java) are unpacked and packed by Windows' own bsdtar (streams, no RAM spike);
// small reads of one entry (a mod's manifest, a skin inside the client jar) go through adm-zip.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import AdmZip from 'adm-zip';
import { ensureDir } from './paths.ts';

const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

function run(exe: string, args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { cwd, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(exe)} ${code}: ${err.trim().slice(0, 500)}`))));
  });
}

// Unpacks into a fresh folder next to `dest`, then swaps it in: a failed unpack never leaves half a folder behind.
export async function extractZip(zip: string, dest: string): Promise<void> {
  const tmp = `${dest}.unpack`;
  fs.rmSync(tmp, { recursive: true, force: true });
  ensureDir(tmp);
  try {
    await run(TAR, ['-xf', zip, '-C', tmp]);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(tmp, dest);
  } catch (err) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw err;
  }
}

// Zips `name` (a file or folder inside `dir`) into `out`.
export async function zipPath(dir: string, name: string, out: string): Promise<void> {
  ensureDir(path.dirname(out));
  const tmp = `${out}.part`;
  fs.rmSync(tmp, { force: true });
  await run(TAR, ['-a', '-c', '-f', tmp, '--format', 'zip', '-C', dir, name]);
  fs.renameSync(tmp, out);
}

// The first folder (depth-first, `depth` levels down) that holds `file`: archives sometimes wrap their content in a folder.
export function findDirWith(root: string, file: string, depth = 3): string | null {
  if (fs.existsSync(path.join(root, file))) return root;
  if (depth <= 0) return null;
  let names: string[] = [];
  try { names = fs.readdirSync(root); } catch { return null; }
  for (const n of names) {
    const sub = path.join(root, n);
    try { if (!fs.statSync(sub).isDirectory()) continue; } catch { continue; }
    const hit = findDirWith(sub, file, depth - 1);
    if (hit) return hit;
  }
  return null;
}

export function openZip(file: string): AdmZip | null {
  try { return new AdmZip(file); } catch { return null; }
}

// One entry as a buffer, or null. Entries bigger than `max` are refused (a hostile zip should not fill RAM).
export function zipEntry(file: string | AdmZip, name: string, max = 4 * 1024 * 1024): Buffer | null {
  const z = typeof file === 'string' ? openZip(file) : file;
  const e = z?.getEntry(name);
  if (!e || e.isDirectory || e.header.size > max) return null;
  try { return e.getData(); } catch { return null; }
}

export function zipNames(file: string | AdmZip): string[] {
  const z = typeof file === 'string' ? openZip(file) : file;
  return z ? z.getEntries().map((e) => e.entryName) : [];
}
