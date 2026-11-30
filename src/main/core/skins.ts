// The player's skin. Horizon shows an offline player's skin from two environment variables (only to that player):
// HORIZON_OFFLINE_SKIN = a 64x64 (or old 64x32) PNG, HORIZON_OFFLINE_SKIN_MODEL = classic | slim.
// Preset skins ship with the launcher (build/skins: presets.json + PNGs, in display order, Steve first and the default);
// the player's own skins are PNG files kept in <root>/skins/custom.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ensureDir, readJson, writeJson, type Layout } from './paths.ts';

export type Model = 'classic' | 'slim';
export type Skin = { id: string; name: string; file: string; model: Model; builtin: boolean };

// The default skin is the first preset (presets.json order).

// Where the preset skins are: build/skins in development, resources/skins in the installed app.
let presetDir = path.resolve('build', 'skins');
export function setPresetDir(dir: string): void { presetDir = dir; }

type Preset = { id: string; name: string; file: string; model: Model };
function presets(): Skin[] {
  return readJson<Preset[]>(path.join(presetDir, 'presets.json'), [])
    .filter((p) => /^[a-z0-9_]+$/.test(p.id) && !p.file.includes('/') && !p.file.includes('\\') && fs.existsSync(path.join(presetDir, p.file)))
    .map((p) => ({ id: `preset:${p.id}`, name: p.name, file: path.join(presetDir, p.file), model: p.model === 'slim' ? 'slim' : 'classic', builtin: true }));
}

const indexFile = (L: Layout) => path.join(L.skins, 'skins.json');
const loadIndex = (L: Layout) => readJson<Skin[]>(indexFile(L), []);
const saveIndex = (L: Layout, list: Skin[]) => writeJson(indexFile(L), list);

// PNG size from the IHDR chunk, without decoding the picture.
export function pngSize(buf: Buffer): { w: number; h: number } | null {
  if (buf.length < 24 || buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

export function validateSkin(buf: Buffer): void {
  const s = pngSize(buf);
  if (!s) throw new Error('Это не PNG');
  if (!(s.w === 64 && (s.h === 64 || s.h === 32))) throw new Error(`Скин должен быть 64×64 (или старый 64×32), а этот ${s.w}×${s.h}`);
  if (buf.length > 256 * 1024) throw new Error('Слишком большой файл для скина');
}

// Presets first (in their order), then the player's own skins, newest first.
export function listSkins(L: Layout): Skin[] {
  return [...presets(), ...loadIndex(L).filter((s) => fs.existsSync(s.file))];
}

// The file and model to start the game with; an unknown id (e.g. a removed skin) falls back to the first preset.
export function resolveSkin(L: Layout, id: string | null, modelOverride?: Model): { file: string; model: Model } | null {
  const all = listSkins(L);
  const s = all.find((x) => x.id === id) || all.find((x) => x.builtin);
  return s ? { file: s.file, model: modelOverride || s.model } : null;
}

export function addSkin(L: Layout, png: Buffer, name: string, model: Model): Skin {
  validateSkin(png);
  const hash = crypto.createHash('sha1').update(png).digest('hex').slice(0, 12);
  const list = loadIndex(L);
  const dup = list.find((s) => s.id === `custom:${hash}`);
  if (dup) return dup;
  const file = path.join(ensureDir(path.join(L.skins, 'custom')), `${hash}.png`);
  fs.writeFileSync(file, png);
  const skin: Skin = { id: `custom:${hash}`, name: (name || 'Мой скин').slice(0, 40), file, model: model === 'slim' ? 'slim' : 'classic', builtin: false };
  saveIndex(L, [skin, ...list]);
  return skin;
}

export function updateSkin(L: Layout, id: string, patch: Partial<Pick<Skin, 'name' | 'model'>>): void {
  saveIndex(L, loadIndex(L).map((s) => (s.id === id ? { ...s, ...(patch.name ? { name: patch.name.slice(0, 40) } : {}), ...(patch.model ? { model: patch.model } : {}) } : s)));
}

export function removeSkin(L: Layout, id: string): void {
  const list = loadIndex(L);
  const s = list.find((x) => x.id === id);
  if (!s) return;
  saveIndex(L, list.filter((x) => x.id !== id));
  try { fs.rmSync(s.file, { force: true }); } catch { /* ignore */ }
}
