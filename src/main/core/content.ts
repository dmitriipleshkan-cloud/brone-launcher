// Mods, shader packs and resource packs in the game folder, the way Horizon reads them:
//   mod            game/horizon-mods/<id>.hmod     (zip: horizon-mod.toml, mod.wasm, icon.png)   on/off: horizon-mods.txt "mod.<id>:true"
//   shader pack    game/shaderpacks/<name>.hshader (zip: horizon-shaders.toml, *.wgsl)          chosen: horizon-graphics.txt "pickedShaderPack:<name>"
//   resource pack  game/resourcepacks/<name>.zip   (zip: pack.mcmeta, pack.png)                  on: options.txt resourcePacks:["vanilla","file/<name>"]
// Java mods (.jar: Fabric, Forge) do not run in Horizon; they are refused with a clear message.
import fs from 'node:fs';
import path from 'node:path';
import type AdmZip from 'adm-zip';
import { openZip, zipEntry, zipNames } from './archive.ts';
import { ensureDir, safeName, type Layout } from './paths.ts';

export type Kind = 'mod' | 'shader' | 'resourcepack';
export type ContentItem = {
  kind: Kind;
  file: string;          // name inside its folder
  id: string;            // mod id, or the file name
  name: string;
  version: string;
  description: string;
  authors: string[];
  enabled: boolean;
  icon: string | null;   // data: URL
  size: number;
  problem?: string;      // why it may not work (e.g. a resource pack made for another version)
};

const FOLDER: Record<Kind, string> = { mod: 'horizon-mods', shader: 'shaderpacks', resourcepack: 'resourcepacks' };
const MAX_FILE = 512 * 1024 * 1024;
// Resource pack formats Horizon (Minecraft 26.3) understands; from `horizon-client --launch-api`.
const PACK_FORMAT = 97;

// ---------- small text files of the game folder ----------

const readLines = (file: string) => { try { return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l !== ''); } catch { return []; } };
const writeLines = (file: string, lines: string[]) => { ensureDir(path.dirname(file)); fs.writeFileSync(file, lines.join('\n') + '\n'); };
const modsTxt = (L: Layout) => path.join(L.game, 'horizon-mods.txt');
const graphicsTxt = (L: Layout) => path.join(L.game, 'horizon-graphics.txt');
const optionsTxt = (L: Layout) => path.join(L.game, 'options.txt');

function modStates(L: Layout): Map<string, boolean> {
  const m = new Map<string, boolean>();
  for (const l of readLines(modsTxt(L))) { const r = /^mod\.([a-z0-9_]+):(true|false)$/.exec(l.trim()); if (r) m.set(r[1], r[2] === 'true'); }
  return m;
}

export function setModEnabled(L: Layout, id: string, on: boolean): void {
  if (!/^[a-z0-9_]{1,64}$/.test(id)) throw new Error(`Плохой id мода: ${id}`);
  const lines = readLines(modsTxt(L)).filter((l) => !l.startsWith(`mod.${id}:`));
  lines.push(`mod.${id}:${on}`);
  writeLines(modsTxt(L), lines);
}

export function pickedShader(L: Layout): string | null {
  const l = readLines(graphicsTxt(L)).find((x) => x.startsWith('pickedShaderPack:'));
  const v = l ? l.slice('pickedShaderPack:'.length).trim() : '';
  return v || null;
}

// The game writes its choice back as "horizon:<pack id>" (it also accepts a file name). We write it the game's way.
const shaderKey = (item: Pick<ContentItem, 'id' | 'file'>) => (/^[a-z0-9_]{1,64}$/.test(item.id) ? `horizon:${item.id}` : item.file);
const isPicked = (picked: string | null, item: Pick<ContentItem, 'id' | 'file'>) => !!picked && (picked === item.file || picked === `horizon:${item.id}`);

export function setShader(L: Layout, key: string | null): void {
  if (key && (key.includes('\n') || key.includes('/') || key.includes('\\'))) throw new Error('Плохое имя шейдера');
  const lines = readLines(graphicsTxt(L)).filter((l) => !l.startsWith('pickedShaderPack:'));
  lines.push(`pickedShaderPack:${key || ''}`);
  writeLines(graphicsTxt(L), lines);
}

function enabledPacks(L: Layout): string[] {
  const l = readLines(optionsTxt(L)).find((x) => x.startsWith('resourcePacks:'));
  try { return l ? (JSON.parse(l.slice('resourcePacks:'.length)) as string[]) : ['vanilla']; } catch { return ['vanilla']; }
}

// Turns a resource pack on (on top of the others) or off. options.txt keeps all of the game's other options.
export function setPackEnabled(L: Layout, file: string, on: boolean): void {
  const key = `file/${file}`;
  const packs = enabledPacks(L).filter((p) => p !== key);
  if (!packs.includes('vanilla')) packs.unshift('vanilla');
  if (on) packs.push(key);
  const lines = readLines(optionsTxt(L)).filter((l) => !l.startsWith('resourcePacks:') && !l.startsWith('incompatibleResourcePacks:'));
  lines.push(`resourcePacks:${JSON.stringify(packs)}`, `incompatibleResourcePacks:[]`);
  writeLines(optionsTxt(L), lines);
}

// ---------- manifests ----------

// The top-level keys of a TOML file: strings and arrays of strings, which is all we show. Stops at the first [table].
export function tomlTop(text: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('[') && !line.includes('=')) break;
    const kv = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    const str = /^"((?:[^"\\]|\\.)*)"/.exec(v) || /^'([^']*)'/.exec(v);
    if (str) { try { out[kv[1]] = JSON.parse(`"${str[1].replace(/^'|'$/g, '')}"`); } catch { out[kv[1]] = str[1]; } continue; }
    if (v.startsWith('[')) out[kv[1]] = [...v.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  }
  return out;
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function iconOf(z: AdmZip | null, name: string): string | null {
  if (!z) return null;
  const b = zipEntry(z, name, 1024 * 1024);
  return b && b.subarray(0, 4).toString('hex') === '89504e47' ? `data:image/png;base64,${b.toString('base64')}` : null;
}

// A zip's content may sit in one top folder ("MyPack/pack.mcmeta").
function findEntry(z: AdmZip, base: string): string | null {
  const names = zipNames(z);
  if (names.includes(base)) return base;
  return names.find((n) => n.split('/').length === 2 && n.endsWith(`/${base}`)) || null;
}

// A mod that is only Rust source with a [native] section: it runs only in a Horizon built together with it. The game
// loads a mod's mod.wasm (code) and its data/ and assets/ (content); a native-only mod has neither, so it does nothing.
export function isNativeOnly(z: AdmZip, toml: string): boolean {
  if (!/^\s*\[native\]/m.test(toml)) return false;
  return !zipNames(z).some((n) => /\.wasm$/.test(n) || /^(?:[^/]+\/)?(data|assets)\//.test(n));
}

// What a file is, by its name and what it holds.
export function detect(file: string): Kind {
  const n = path.basename(file).toLowerCase();
  if (n.endsWith('.jar')) throw new Error(`${path.basename(file)} — это Java-мод (Fabric/Forge). Horizon написан на Rust и такие моды не запускает. Нужны моды .hmod.`);
  if (n.endsWith('.hnmod')) throw new Error(`${path.basename(file)} — нативный мод: ему нужна своя сборка игры, лаунчер такие пока не ставит.`);
  if (n.endsWith('.hmod')) return 'mod';
  if (n.endsWith('.hshader')) return 'shader';
  const z = openZip(file);
  if (!z) throw new Error(`${path.basename(file)}: не архив`);
  if (findEntry(z, 'horizon-mod.toml')) return 'mod';
  if (findEntry(z, 'horizon-shaders.toml')) return 'shader';
  if (findEntry(z, 'pack.mcmeta')) return 'resourcepack';
  if (zipNames(z).some((e) => e.startsWith('shaders/'))) throw new Error(`${path.basename(file)} — шейдер для Java (OptiFine/Iris). Horizon использует свои шейдеры .hshader.`);
  throw new Error(`${path.basename(file)}: не похоже ни на мод Horizon, ни на шейдер, ни на ресурс-пак`);
}

function readItem(L: Layout, kind: Kind, file: string, states: Map<string, boolean>, shader: string | null, packs: string[]): ContentItem | null {
  const full = path.join(L.game, FOLDER[kind], file);
  let st: fs.Stats;
  try { st = fs.statSync(full); } catch { return null; }
  const base: ContentItem = { kind, file, id: file, name: file.replace(/\.(hmod|hshader|zip)$/i, ''), version: '', description: '', authors: [], enabled: false, icon: null, size: st.size };
  if (st.isDirectory()) { // an unpacked resource pack or shader folder
    const mc = path.join(full, kind === 'shader' ? 'horizon-shaders.toml' : 'pack.mcmeta');
    if (!fs.existsSync(mc)) return null;
    base.enabled = kind === 'shader' ? isPicked(shader, base) : packs.includes(`file/${file}`);
    const png = path.join(full, 'pack.png');
    if (fs.existsSync(png)) base.icon = `data:image/png;base64,${fs.readFileSync(png).toString('base64')}`;
    return base;
  }
  const z = openZip(full);
  if (!z) return { ...base, problem: 'Файл повреждён' };
  if (kind === 'mod' || kind === 'shader') {
    const entry = findEntry(z, kind === 'mod' ? 'horizon-mod.toml' : 'horizon-shaders.toml');
    const raw = entry ? (zipEntry(z, entry)?.toString('utf8') || '') : '';
    const t = tomlTop(raw);
    Object.assign(base, { id: str(t.id) || base.id, name: str(t.name) || base.name, version: str(t.version), description: str(t.description), authors: strs(t.authors) });
    base.icon = iconOf(z, entry ? entry.replace(/[^/]*$/, 'icon.png') : 'icon.png');
    base.enabled = kind === 'mod' ? states.get(base.id) === true : isPicked(shader, base);
    if (kind === 'mod' && str(t.api) && str(t.api) !== '0.2') base.problem = `Мод для API ${t.api}, эта версия Horizon понимает 0.2`;
    if (kind === 'mod' && isNativeOnly(z, raw)) base.problem = 'Нативный мод: нужна сборка игры вместе с ним, в обычной игре он не работает';
  } else {
    const entry = findEntry(z, 'pack.mcmeta');
    try {
      const pack = JSON.parse(zipEntry(z, entry || 'pack.mcmeta')?.toString('utf8').replace(/^﻿/, '') || '{}').pack || {};
      const d = pack.description;
      base.description = (typeof d === 'string' ? d : Array.isArray(d) ? d.map((x: unknown) => (typeof x === 'string' ? x : (x as { text?: string })?.text || '')).join('') : str(d?.text)).replace(/§./g, '');
      const lo = Number(pack.min_format ?? pack.supported_formats?.min_inclusive ?? pack.pack_format);
      const hi = Number(pack.max_format ?? pack.supported_formats?.max_inclusive ?? pack.pack_format);
      if (Number.isFinite(hi) && hi < PACK_FORMAT) base.problem = 'Сделан для старой версии Minecraft: часть текстур может не подхватиться';
      else if (Number.isFinite(lo) && lo > PACK_FORMAT) base.problem = 'Сделан для более новой версии Minecraft';
    } catch { base.problem = 'Не читается pack.mcmeta'; }
    base.icon = iconOf(z, entry ? entry.replace(/[^/]*$/, 'pack.png') : 'pack.png');
    base.enabled = packs.includes(`file/${file}`);
  }
  return base;
}

export function listContent(L: Layout, kind?: Kind): ContentItem[] {
  const states = modStates(L);
  const shader = pickedShader(L);
  const packs = enabledPacks(L);
  const out: ContentItem[] = [];
  for (const k of (kind ? [kind] : (['mod', 'shader', 'resourcepack'] as Kind[]))) {
    let names: string[] = [];
    try { names = fs.readdirSync(path.join(L.game, FOLDER[k])); } catch { continue; }
    for (const n of names.sort((a, b) => a.localeCompare(b))) {
      if (n.startsWith('.') || n.endsWith('.part') || n.endsWith('.txt')) continue;
      const it = readItem(L, k, n, states, shader, packs);
      if (it) out.push(it);
    }
  }
  return out;
}

// Copies a file into its folder and turns it on (a shader becomes the one in use). Returns the item.
export function installFile(L: Layout, src: string): ContentItem {
  const kind = detect(src);
  if (fs.statSync(src).size > MAX_FILE) throw new Error(`${path.basename(src)}: слишком большой файл`);
  let name = safeName(path.basename(src));
  if (kind === 'mod') {
    const z = openZip(src)!;
    const id = str(tomlTop(zipEntry(z, findEntry(z, 'horizon-mod.toml')!)?.toString('utf8') || '').id);
    if (!/^[a-z0-9_]{1,64}$/.test(id)) throw new Error(`${name}: у мода нет правильного id`);
    name = `${id}.hmod`; // Horizon's own launcher names mods by id, so a newer version replaces the old one
  } else if (kind === 'shader' && !/\.hshader$/i.test(name)) name = name.replace(/\.zip$/i, '') + '.hshader';
  const dir = ensureDir(path.join(L.game, FOLDER[kind]));
  const dest = path.join(dir, name);
  if (path.resolve(dest) !== path.resolve(src)) {
    fs.copyFileSync(src, `${dest}.part`);
    fs.renameSync(`${dest}.part`, dest);
  }
  const item = listContent(L, kind).find((i) => i.file === name);
  if (!item) throw new Error(`${name}: установлен, но не читается`);
  setEnabled(L, item, true);
  return { ...item, enabled: true };
}

export function setEnabled(L: Layout, item: Pick<ContentItem, 'kind' | 'id' | 'file'>, on: boolean): void {
  if (item.kind === 'mod') setModEnabled(L, item.id, on);
  else if (item.kind === 'shader') setShader(L, on ? shaderKey(item) : (isPicked(pickedShader(L), item) ? null : pickedShader(L)));
  else setPackEnabled(L, item.file, on);
}

// Deletion goes through `trash` (the Recycle Bin in the app), so a mistake can be undone.
export async function removeItem(L: Layout, item: Pick<ContentItem, 'kind' | 'id' | 'file'>, trash: (p: string) => Promise<void>): Promise<void> {
  const full = path.join(L.game, FOLDER[item.kind], safeName(item.file));
  setEnabled(L, item, false);
  if (item.kind === 'mod') writeLines(modsTxt(L), readLines(modsTxt(L)).filter((l) => !l.startsWith(`mod.${item.id}:`)));
  if (fs.existsSync(full)) await trash(full);
}

export const folderOf = (L: Layout, kind: Kind) => ensureDir(path.join(L.game, FOLDER[kind]));
