// Every catalog mod in the real game: node scripts/e2e-mods.ts <prepared-root> <channel-url>
// Moves the root's game folder aside, installs all catalog mods from the internet (as the launcher does), starts Horizon,
// creates a world, plays 20 seconds and reports what the game itself says about the mods. Puts the game folder back.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { layout } from '../src/main/core/paths.ts';
import { fetchChannel } from '../src/main/core/horizon.ts';
import { ensureReady } from '../src/main/core/setup.ts';
import { loadCatalog, installFromCatalog } from '../src/main/core/catalog.ts';
import { listContent } from '../src/main/core/content.ts';
import { launch } from '../src/main/core/launch.ts';

const [root, channelUrl] = process.argv.slice(2);
const L = layout(root);
const ready = await ensureReady(L, (await fetchChannel(channelUrl)).horizon, () => {});
const aside = `${L.game}.aside`;
if (fs.existsSync(L.game)) fs.renameSync(L.game, aside);
try {
  const mods = loadCatalog().filter((e) => e.kind === 'mod');
  for (const m of mods) { await installFromCatalog(L, m.slug, () => {}); }
  const installed = listContent(L, 'mod');
  console.log('installed', installed.length, 'of', mods.length, 'enabled', installed.filter((i) => i.enabled).length);
  for (const i of installed.filter((x) => x.problem)) console.log('  problem', i.id, i.problem);

  const control = path.join(L.root, 'control.json');
  fs.rmSync(control, { force: true });
  let exitCode: number | null | undefined;
  const run = launch(L, ready, { nick: 'Brone_Test', skin: null, controlFile: control, width: 1280, height: 720 }, (c) => { exitCode = c; });
  const ctl = (...a: string[]) => execFileSync(path.join(ready.build.dir, 'horizon-ctl.exe'), ['--socket', control, '--timeout', '200', ...a], { encoding: 'utf8', timeout: 220_000 }).trim();
  try {
    for (let i = 0; i < 160 && !fs.existsSync(control); i++) await new Promise((r) => setTimeout(r, 500));
    if (exitCode !== undefined) throw new Error(`игра закрылась сразу, код ${exitCode}`);
    console.log('hello', ctl('hello').slice(0, 120));
    console.log('open', ctl('open', 'ModsTest', '777', 'creative').slice(0, 200));
    console.log('ready', ctl('wait-ready', '180').slice(0, 120));
    await new Promise((r) => setTimeout(r, 20000));
    console.log('state', JSON.stringify(JSON.parse(ctl('state')).screen));
    ctl('screenshot', path.resolve('.shots', 'mods-ingame.png'));
  } catch (e) { console.log('ctl:', String(e).slice(0, 400)); }
  finally {
    try { ctl('quit'); } catch { try { process.kill(run.pid); } catch { /* gone */ } }
    for (let i = 0; i < 40 && exitCode === undefined; i++) await new Promise((r) => setTimeout(r, 500));
    console.log('exit', exitCode);
    const log = fs.readFileSync(run.log, 'utf8').split('\n');
    console.log(log.filter((l) => /mods? loaded|wasm|mod |panic|error|failed|crash/i.test(l)).slice(0, 40).join('\n'));
  }
} finally {
  fs.rmSync(L.game, { recursive: true, force: true });
  if (fs.existsSync(aside)) fs.renameSync(aside, L.game);
}
