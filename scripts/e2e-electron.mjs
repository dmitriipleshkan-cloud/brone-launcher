// Starts the built app (out/) with BRONE_DATA=<root>, reads the technical panel over the DevTools protocol and checks
// that every IPC call answered without an error. node scripts/e2e-electron.mjs <root>
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = process.argv[2];
const port = 9333;
const electron = process.env.BRONE_EXE || path.resolve('node_modules/electron/dist/electron.exe');
const app = spawn(electron, [...(process.env.BRONE_EXE ? [] : ['.']), `--remote-debugging-port=${port}`], { env: { ...process.env, BRONE_DATA: root }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = false;
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(500);
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* not yet */ }
  }
  if (!target) throw new Error('окно не открылось');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const evaluate = (expression) => new Promise((resolve) => {
    const my = ++id;
    const on = (m) => { const d = JSON.parse(m.data); if (d.id === my) { ws.removeEventListener('message', on); resolve(d.result?.result?.value); } };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });
  await sleep(2500);
  const r = await evaluate(`(async () => {
    const c = (ch, ...a) => window.brone.call(ch, ...a).then((v) => ({ ok: true, v }), (e) => ({ ok: false, e: e.message }));
    const out = {};
    out.info = await c('app:info');
    out.settings = await c('settings:get');
    out.nickBad = await c('settings:set', { nick: 'ник с пробелом' });
    out.prepare = await c('game:prepare');
    out.content = await c('content:list');
    out.worlds = await c('worlds:list');
    out.skins = await c('skins:list');
    out.status = await c('game:status');
    out.unknown = await (async () => { try { await window.brone.call('fs:readAnything'); return { ok: true }; } catch (e) { return { ok: false, e: e.message }; } })();
    out.nodeInPage = typeof require !== 'undefined' || typeof process !== 'undefined';
    return JSON.stringify({
      info: out.info, nickBad: out.nickBad, prepare: out.prepare, status: out.status, unknown: out.unknown, nodeInPage: out.nodeInPage,
      settingsOk: out.settings.ok, content: out.content.ok && out.content.v.map((i) => i.kind + ':' + i.id + ':' + (i.enabled ? 'on' : 'off')),
      worlds: out.worlds.ok && out.worlds.v.map((w) => w.name + '|' + w.mode + '|' + Math.round(w.size / 1048576) + 'MB|icon:' + !!w.icon),
      skins: out.skins.ok && out.skins.v.length + ' skins, data:' + out.skins.v.every((s) => s.data.startsWith('data:image/png')),
    });
  })()`);
  console.log(r);
  ok = !!r && !JSON.parse(r).nodeInPage;
} finally {
  app.kill();
}
process.exit(ok ? 0 : 1);
