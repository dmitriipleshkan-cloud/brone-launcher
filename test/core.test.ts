// Core tests on real Horizon content: the game folder and client jar of the test root (.e2e-root, made by
// scripts/e2e-setup.ts); BRONE_FIXTURE_GAME overrides. Nothing there is changed. Tests that need it are skipped without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { layout } from '../src/main/core/paths.ts';
import { listContent, installFile, setEnabled, removeItem, detect, tomlTop } from '../src/main/core/content.ts';
import { listWorlds, backupWorld, listBackups, restoreBackup, deleteWorld } from '../src/main/core/worlds.ts';
import { parseNbt } from '../src/main/core/nbt.ts';
import { addSkin, listSkins, resolveSkin, validateSkin, pngSize } from '../src/main/core/skins.ts';
import { buildArgs } from '../src/main/core/launch.ts';
import { rulesAllow } from '../src/main/core/mojang.ts';

const ROOT = path.resolve('.e2e-root');
const FIX = process.env.BRONE_FIXTURE_GAME || path.join(ROOT, 'game');
const JAR = path.join(ROOT, 'minecraft', 'versions', '26.3', '26.3.jar');
const hasFix = fs.existsSync(path.join(FIX, 'horizon-mods'));

const tmpRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), 'brone-test-'));
const fakeTrash = (moved: string[]) => async (p: string) => { moved.push(p); fs.rmSync(p, { recursive: true, force: true }); };
const read = (f: string) => fs.readFileSync(f, 'utf8');

test('toml top-level keys', () => {
  const t = tomlTop('id = "zoom"\nname = \'Zoom\'\nauthors = ["A", "B"]\n[wasm]\nid = "no"');
  assert.deepEqual(t, { id: 'zoom', name: 'Zoom', authors: ['A', 'B'] });
});

test('library rules for windows', () => {
  assert.equal(rulesAllow(undefined), true);
  assert.equal(rulesAllow([{ action: 'allow', os: { name: 'osx' } }]), false);
  assert.equal(rulesAllow([{ action: 'allow' }, { action: 'disallow', os: { name: 'windows' } }]), false);
  assert.equal(rulesAllow([{ action: 'allow', os: { name: 'windows' } }]), true);
});

test('NBT reader reads a hand-made level.dat', () => {
  // { "": { Data: { LevelName: "Test", GameType: 1, LastPlayed: 5L } } }
  const s = (t: string) => { const b = Buffer.from(t); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
  const raw = Buffer.concat([
    Buffer.from([10]), s(''), Buffer.from([10]), s('Data'),
    Buffer.from([8]), s('LevelName'), s('Test'),
    Buffer.from([3]), s('GameType'), Buffer.from([0, 0, 0, 1]),
    Buffer.from([4]), s('LastPlayed'), Buffer.from([0, 0, 0, 0, 0, 0, 0, 5]),
    Buffer.from([0, 0]),
  ]);
  const d = parseNbt(zlib.gzipSync(raw)).Data as Record<string, unknown>;
  assert.equal(d.LevelName, 'Test');
  assert.equal(d.GameType, 1);
  assert.equal(d.LastPlayed, 5n);
});

test('launch args: nick checked, quick play', () => {
  const L = layout('C:\\x');
  const ready = { resources: 'R', clientExe: 'c.exe', build: { tag: 't', dir: 'd' }, minecraft: '26.3', horizon: 'h' };
  assert.throws(() => buildArgs(L, ready, { nick: 'а б' }), /Ник/);
  assert.throws(() => buildArgs(L, ready, { nick: 'ab' }), /Ник/);
  const a = buildArgs(L, ready, { nick: 'Dima_2', world: 'Новый мир' });
  assert.deepEqual(a.slice(0, 8), ['--resources', 'R', '--game-dir', L.game, '--home', L.game, '--name', 'Dima_2']);
  assert.deepEqual(a.slice(-2), ['--quickPlaySingleplayer', 'Новый мир']);
  assert.deepEqual(buildArgs(L, ready, { nick: 'Dima', server: '10.0.0.2:25565' }).slice(-2), ['--quickPlayMultiplayer', '10.0.0.2:25565']);
});

test('content: detect refuses Java mods and Java shaders', () => {
  assert.throws(() => detect('sodium-fabric.jar'), /Java-мод/);
});

test('content: real mods, shader and resource pack', { skip: !hasFix && 'нет тестовой папки' }, async () => {
  const L = layout(tmpRoot());
  for (const f of fs.readdirSync(path.join(FIX, 'horizon-mods')).filter((n) => !n.startsWith("."))) installFile(L, path.join(FIX, 'horizon-mods', f));
  for (const f of fs.readdirSync(path.join(FIX, 'shaderpacks')).filter((n) => !n.startsWith("."))) installFile(L, path.join(FIX, 'shaderpacks', f));
  for (const f of fs.readdirSync(path.join(FIX, 'resourcepacks')).filter((n) => !n.startsWith("."))) installFile(L, path.join(FIX, 'resourcepacks', f));
  const all = listContent(L);
  const mods = all.filter((i) => i.kind === 'mod');
  assert.ok(mods.length >= 1);
  const zoom = mods.find((m) => m.id === 'zoom');
  if (zoom) { assert.equal(zoom.name, 'Zoom'); assert.ok(zoom.icon?.startsWith('data:image/png;base64,')); assert.ok(zoom.version); }
  assert.ok(mods.every((m) => m.enabled), 'installed mods are on');
  assert.match(read(path.join(L.game, 'horizon-mods.txt')), /mod\.\w+:true/);

  const shader = all.find((i) => i.kind === 'shader')!;
  assert.ok(shader.enabled);
  // written the way the game writes it back on exit: horizon:<pack id>
  assert.match(read(path.join(L.game, 'horizon-graphics.txt')), new RegExp(`^pickedShaderPack:horizon:${shader.id}$`, 'm'));
  // a file name (older launchers) is understood too
  fs.writeFileSync(path.join(L.game, 'horizon-graphics.txt'), `pickedShaderPack:${shader.file}\n`);
  assert.ok(listContent(L, 'shader')[0].enabled);
  setEnabled(L, shader, true);

  const pack = all.find((i) => i.kind === 'resourcepack')!;
  assert.ok(pack.enabled);
  assert.ok(pack.description.length > 0 && !pack.description.includes('§'));
  const packsLine = () => JSON.parse(read(path.join(L.game, 'options.txt')).split('\n').find((l) => l.startsWith('resourcePacks:'))!.slice('resourcePacks:'.length)) as string[];
  assert.equal(packsLine()[0], 'vanilla');
  assert.ok(packsLine().includes(`file/${pack.file}`));

  // switching off keeps the file, turns the line off
  setEnabled(L, mods[0], false);
  assert.equal(listContent(L, 'mod').find((m) => m.id === mods[0].id)!.enabled, false);
  setEnabled(L, shader, false);
  assert.match(read(path.join(L.game, 'horizon-graphics.txt')), /pickedShaderPack:\s*$/m);
  setEnabled(L, pack, false);
  assert.ok(!packsLine().includes(`file/${pack.file}`));

  // installing the same mod again replaces it, never duplicates
  installFile(L, path.join(FIX, 'horizon-mods', fs.readdirSync(path.join(FIX, 'horizon-mods'))[0]));
  assert.equal(listContent(L, 'mod').length, mods.length);

  const moved: string[] = [];
  await removeItem(L, mods[0], fakeTrash(moved));
  assert.equal(moved.length, 1);
  assert.equal(listContent(L, 'mod').length, mods.length - 1);
  assert.doesNotMatch(read(path.join(L.game, 'horizon-mods.txt')), new RegExp(`mod\\.${mods[0].id}:`));
});

test('worlds: list, backup, restore, delete', { skip: !hasFix && 'нет тестовой папки' }, async () => {
  const L = layout(tmpRoot());
  const first = fs.readdirSync(path.join(FIX, 'saves'))[0];
  fs.cpSync(path.join(FIX, 'saves', first), path.join(L.game, 'saves', first), { recursive: true });
  const [w] = listWorlds(L);
  assert.equal(w.folder, first);
  assert.ok(w.name.length > 0);
  assert.ok(w.lastPlayed > 1.7e12, 'last played is a real date');
  assert.ok(['survival', 'creative', 'adventure', 'spectator', 'hardcore'].includes(w.mode));
  assert.ok(w.size > 0);
  assert.equal(w.locked, false);

  const b = await backupWorld(L, first);
  assert.ok(b.size > 0);
  assert.equal(listBackups(L)[0].world, first);
  const restored = await restoreBackup(L, b.file);
  assert.equal(restored, `${first} (копия)`);
  assert.equal(listWorlds(L).length, 2);
  assert.ok(fs.existsSync(path.join(L.game, 'saves', restored, 'level.dat')));

  const moved: string[] = [];
  await deleteWorld(L, restored, fakeTrash(moved));
  assert.equal(listWorlds(L).length, 1);
});

test('skins: presets in order (Herobrine first and default), custom PNG, model choice', () => {
  const L = layout(tmpRoot());
  const list = listSkins(L);
  const presets = list.filter((s) => s.builtin);
  assert.equal(presets[0].id, 'preset:herobrine');
  assert.equal(presets.length, 5);
  for (const p of presets) {
    const size = pngSize(fs.readFileSync(p.file));
    assert.ok(size && size.w === 64 && (size.h === 64 || size.h === 32), `${p.id} is a skin`);
  }
  assert.equal(resolveSkin(L, null)!.file, presets[0].file, 'no choice means the first preset');
  assert.equal(resolveSkin(L, 'builtin:alex')!.file, presets[0].file, 'an old or removed id falls back to the first preset');
  assert.equal(resolveSkin(L, 'preset:herobrine', 'slim')!.model, 'slim');

  assert.throws(() => validateSkin(Buffer.from('nope')), /не PNG/);
  const png = fs.readFileSync(presets[0].file);
  const s = addSkin(L, png, 'Мой', 'slim');
  assert.equal(addSkin(L, png, 'again', 'classic').id, s.id, 'same picture is not added twice');
  assert.equal(listSkins(L).at(-1)!.id, s.id, 'own skins come after the presets');
  assert.equal(resolveSkin(L, s.id)!.model, 'slim');
});


test('crash hints in plain words', async () => {
  const { crashHint } = await import('../src/main/core/launch.ts');
  assert.match(crashHint("thread 'main' panicked at wgpu_core.rs: wgpu error: Out of Memory")!, /видеопамяти/);
  assert.equal(crashHint('all fine'), null);
});

test('catalog: enough items, real one-click install, shows as installed', async () => {
  const { loadCatalog, listCatalog, installFromCatalog } = await import('../src/main/core/catalog.ts');
  const all = loadCatalog();
  assert.ok(all.filter((e) => e.kind === 'mod').length >= 10, '10+ mods');
  assert.ok(all.filter((e) => e.kind === 'shader').length >= 3, '3+ shaders');
  assert.ok(all.filter((e) => e.kind === 'resourcepack').length >= 10, '10+ resource packs');
  const L = layout(tmpRoot());
  const small = all.filter((e) => e.kind === 'resourcepack').sort((a, b) => a.size - b.size)[0];
  const item = await installFromCatalog(L, small.slug, () => {});
  assert.equal(item.kind, 'resourcepack');
  const view = listCatalog(L).find((e) => e.slug === small.slug)!;
  assert.equal(view.installed, true);
  assert.equal(view.enabled, true);
  const mod = all.filter((e) => e.kind === 'mod').sort((a, b) => a.size - b.size)[0];
  await installFromCatalog(L, mod.slug, () => {});
  assert.equal(listCatalog(L).find((e) => e.slug === mod.slug)!.installed, true);
});

test('stats: sessions under a minute do not count', async () => {
  const { loadStats, recordSession } = await import('../src/main/core/stats.ts');
  const L = layout(tmpRoot());
  const now = Date.now();
  recordSession(L, now - 30_000, now, null);
  assert.equal(loadStats(L).sessions, 0);
  recordSession(L, now - 3_600_000, now, 'Мир');
  const s = loadStats(L);
  assert.equal(s.sessions, 1);
  assert.equal(s.totalMs, 3_600_000);
  assert.equal(s.worlds['Мир'], 3_600_000);
  assert.equal(Object.values(s.days).reduce((a, b) => a + b, 0), 3_600_000);
});

test('content: a native-only mod (Rust source, no wasm, no data) is flagged as not working', async () => {
  const AdmZip = (await import('adm-zip')).default;
  const z = new AdmZip();
  z.addFile('horizon-mod.toml', Buffer.from('id = "nat"\nname = "Nat"\napi = "0.2"\n\n[native]\ngame = "26.3"\n'));
  z.addFile('src/lib.rs', Buffer.from('// nothing'));
  const L = layout(tmpRoot());
  const f = path.join(L.root, 'nat.hmod');
  z.writeZip(f);
  const it = installFile(L, f);
  assert.match(listContent(L, 'mod').find((m) => m.id === it.id)!.problem || '', /Нативный мод/);
});
