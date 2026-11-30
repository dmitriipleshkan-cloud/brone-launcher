// Real launch check on a prepared root: node scripts/e2e-launch.ts <root> <channel-url> <out-dir>
// picks a skin, starts the game straight into a world with a nick and asks the game itself
// (horizon-ctl over the control port) who is playing where; takes the game's own screenshot; quits the game.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { layout } from '../src/main/core/paths.ts';
import { fetchChannel } from '../src/main/core/horizon.ts';
import { ensureReady } from '../src/main/core/setup.ts';
import { listSkins, resolveSkin } from '../src/main/core/skins.ts';
import { listWorlds } from '../src/main/core/worlds.ts';
import { listContent, setEnabled } from '../src/main/core/content.ts';
import { launch } from '../src/main/core/launch.ts';

const [root, channelUrl, outDir] = process.argv.slice(2);
const L = layout(root);
fs.mkdirSync(outDir, { recursive: true });
const ready = await ensureReady(L, (await fetchChannel(channelUrl)).horizon, () => {});
const skins = listSkins(L);
console.log('skins', skins.map((s) => `${s.id}(${s.model})`).join(' '));
const skin = resolveSkin(L, (skins.find((s) => !s.builtin) || skins.find((s) => s.id === 'preset:herobrine'))!.id);
const world = listWorlds(L, false)[0];
console.log('world', world.folder, world.name, world.mode, new Date(world.lastPlayed).toISOString());
const shaderItem = listContent(L, 'shader')[0];
if (shaderItem && process.env.E2E_SHADER) setEnabled(L, shaderItem, true);
console.log('content', listContent(L).map((i) => `${i.kind}:${i.id}:${i.enabled ? 'on' : 'off'}${i.problem ? '!' : ''}`).join(' '));

const control = path.join(L.root, 'control.json');
fs.rmSync(control, { force: true });
let exitCode: number | null | undefined;
const run = launch(L, ready, { nick: 'Brone_Test', skin, world: world.folder, controlFile: control, width: 1280, height: 720 }, (c) => { exitCode = c; });
console.log('pid', run.pid);
const ctl = (...a: string[]) => execFileSync(path.join(ready.build.dir, 'horizon-ctl.exe'), ['--socket', control, '--timeout', '150', ...a], { encoding: 'utf8', timeout: 170_000 }).trim();
try {
  for (let i = 0; i < 120 && !fs.existsSync(control); i++) await new Promise((r) => setTimeout(r, 500));
  console.log('hello', ctl('hello'));
  console.log('ready', ctl('wait-ready', '150').slice(0, 300));
  const state = JSON.parse(ctl('state'));
  console.log('state', JSON.stringify({ name: state.player?.name ?? state.name, gamemode: state.gamemode, dimension: state.dimension, screen: state.screen, pos: state.block_pos }));
  console.log('player', JSON.stringify(state.player).slice(0, 400));
  await new Promise((r) => setTimeout(r, 3000));
  ctl('look', '0', '10');
  console.log('screenshot', ctl('screenshot', path.join(outDir, 'world.png')));
  ctl('command', 'list'); await new Promise((r) => setTimeout(r, 500));
  console.log('messages', ctl('messages').slice(0, 600));
  console.log('gpu', ctl('gpu-passes').slice(0, 600));
  ctl('key', 'f5', 'tap'); ctl('key', 'f5', 'tap'); await new Promise((r) => setTimeout(r, 1500)); // third person: the skin is visible
  console.log('screenshot2', ctl('screenshot', path.join(outDir, 'skin.png')));
} finally {
  try { console.log('quit', ctl('quit')); } catch (e) { console.log('quit failed', String(e).slice(0, 200)); try { process.kill(run.pid); } catch { /* gone */ } }
  for (let i = 0; i < 40 && exitCode === undefined; i++) await new Promise((r) => setTimeout(r, 500));
  console.log('exit', exitCode);
  console.log('log tail\n', fs.readFileSync(run.log, 'utf8').split('\n').filter((l) => /skin|error|warn|panic/i.test(l)).slice(-15).join('\n'));
}
