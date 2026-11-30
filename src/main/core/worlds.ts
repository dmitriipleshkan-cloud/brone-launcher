// Worlds in game/saves: list (name, mode, last played, size, icon), back up to a zip, restore, delete to the Recycle Bin.
import fs from 'node:fs';
import path from 'node:path';
import { parseNbt, type Nbt } from './nbt.ts';
import { extractZip, findDirWith, zipPath } from './archive.ts';
import { ensureDir, safeName, type Layout } from './paths.ts';

export type World = {
  folder: string;
  name: string;
  mode: 'survival' | 'creative' | 'adventure' | 'spectator' | 'hardcore';
  cheats: boolean;
  lastPlayed: number;   // ms
  version: string;
  icon: string | null;  // data: URL
  size: number;         // bytes
  locked: boolean;      // the game has it open right now
};

export type Backup = { file: string; world: string; createdAt: number; size: number };

const saves = (L: Layout) => path.join(L.game, 'saves');
const MODES = ['survival', 'creative', 'adventure', 'spectator'] as const;

function dirSize(dir: string): number {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop()!;
    let ents: fs.Dirent[] = [];
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p); else { try { total += fs.statSync(p).size; } catch { /* gone */ } }
    }
  }
  return total;
}

// Whether the game holds the world open: session.lock is locked by a running game, so opening it for writing fails.
function isLocked(dir: string): boolean {
  const lock = path.join(dir, 'session.lock');
  if (!fs.existsSync(lock)) return false;
  try { const fd = fs.openSync(lock, 'r+'); fs.closeSync(fd); return false; } catch { return true; }
}

export function readWorld(L: Layout, folder: string, withSize = true): World | null {
  const dir = path.join(saves(L), folder);
  const dat = path.join(dir, 'level.dat');
  if (!fs.existsSync(dat)) return null;
  const w: World = { folder, name: folder, mode: 'survival', cheats: false, lastPlayed: 0, version: '', icon: null, size: 0, locked: false };
  try {
    const d = parseNbt(fs.readFileSync(dat)).Data as { [k: string]: Nbt } | undefined;
    if (d) {
      if (typeof d.LevelName === 'string' && d.LevelName.trim()) w.name = d.LevelName;
      if (typeof d.LastPlayed === 'bigint') w.lastPlayed = Number(d.LastPlayed);
      if (typeof d.GameType === 'number') w.mode = MODES[d.GameType] || 'survival';
      if (d.hardcore === 1) w.mode = 'hardcore';
      w.cheats = d.allowCommands === 1;
      const v = d.Version as { [k: string]: Nbt } | undefined;
      if (v && typeof v.Name === 'string') w.version = v.Name;
    }
  } catch { /* a damaged level.dat: show the folder anyway */ }
  if (!w.lastPlayed) { try { w.lastPlayed = fs.statSync(dat).mtimeMs; } catch { /* ignore */ } }
  const icon = path.join(dir, 'icon.png');
  try { w.icon = `data:image/png;base64,${fs.readFileSync(icon).toString('base64')}`; } catch { /* no icon yet */ }
  if (withSize) w.size = dirSize(dir);
  w.locked = isLocked(dir);
  return w;
}

export function listWorlds(L: Layout, withSize = true): World[] {
  let names: string[] = [];
  try { names = fs.readdirSync(saves(L)); } catch { return []; }
  return names.map((n) => readWorld(L, n, withSize)).filter((w): w is World => !!w).sort((a, b) => b.lastPlayed - a.lastPlayed);
}

const stamp = (d = new Date()) => d.toISOString().slice(0, 19).replace(/[T:]/g, '-');

export async function backupWorld(L: Layout, folder: string): Promise<Backup> {
  const f = safeName(folder);
  if (!readWorld(L, f, false)) throw new Error(`Нет мира ${folder}`);
  const out = path.join(ensureDir(L.backups), `${f}__${stamp()}.zip`);
  await zipPath(saves(L), f, out);
  return { file: path.basename(out), world: f, createdAt: Date.now(), size: fs.statSync(out).size };
}

export function listBackups(L: Layout): Backup[] {
  let names: string[] = [];
  try { names = fs.readdirSync(L.backups); } catch { return []; }
  return names.filter((n) => n.endsWith('.zip')).map((n) => {
    const st = fs.statSync(path.join(L.backups, n));
    return { file: n, world: n.replace(/__[\d-]+\.zip$/, ''), createdAt: st.mtimeMs, size: st.size };
  }).sort((a, b) => b.createdAt - a.createdAt);
}

// Restores a backup as a new world folder ("Name (restored 2026-…)"), never over an existing one.
export async function restoreBackup(L: Layout, file: string): Promise<string> {
  const zip = path.join(L.backups, safeName(file));
  if (!fs.existsSync(zip)) throw new Error('Нет такой копии');
  const tmp = path.join(L.downloads, `restore-${Date.now()}`);
  await extractZip(zip, tmp);
  try {
    const inner = findDirWith(tmp, 'level.dat', 2);
    if (!inner) throw new Error('В копии нет level.dat');
    const base = safeName(file.replace(/__[\d-]+\.zip$/, ''));
    let name = `${base} (копия)`;
    for (let i = 2; fs.existsSync(path.join(saves(L), name)); i++) name = `${base} (копия ${i})`;
    ensureDir(saves(L));
    fs.renameSync(inner, path.join(saves(L), name));
    try { fs.rmSync(path.join(saves(L), name, 'session.lock'), { force: true }); } catch { /* ignore */ }
    return name;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export async function deleteWorld(L: Layout, folder: string, trash: (p: string) => Promise<void>): Promise<void> {
  const dir = path.join(saves(L), safeName(folder));
  if (isLocked(dir)) throw new Error('Мир сейчас открыт в игре');
  await trash(dir);
}

export const savesDir = (L: Layout) => ensureDir(saves(L));
