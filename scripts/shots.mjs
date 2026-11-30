// Screenshots of every page of the real app: node scripts/shots.mjs <data-root> <out-dir> [steps...]
// A step is a page id (home, worlds, mods, skins, settings), "js:<code>" to run in the page, or "wait:<ms>".
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [root, out, ...steps] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const port = 9334;
const exe = process.env.BRONE_EXE || path.resolve('node_modules/electron/dist/electron.exe');
const app = spawn(exe, [...(process.env.BRONE_EXE ? [] : ['.']), `--remote-debugging-port=${port}`], { env: { ...process.env, BRONE_DATA: root }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 0;
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) { await sleep(500); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { /* not yet */ } }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const logs = [];
  const send = (method, params = {}) => new Promise((resolve) => {
    const my = ++id;
    const on = (m) => { const d = JSON.parse(m.data); if (d.id === my) { ws.removeEventListener('message', on); resolve(d.result); } };
    ws.addEventListener('message', on);
    ws.send(JSON.stringify({ id: my, method, params }));
  });
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + JSON.stringify(d.params.exceptionDetails).slice(0, 400)); if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) logs.push(d.params.type + ' ' + d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); });
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 720, deviceScaleFactor: 1, mobile: false });
  await sleep(Number(process.env.SHOTS_WAIT ?? 3000));
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
  let n = 0;
  for (const s of steps) {
    if (s.startsWith('wait:')) { await sleep(Number(s.slice(5))); continue; }
    if (s.startsWith('js:')) { console.log('js', String(JSON.stringify(await evaluate(s.slice(3)))).slice(0, 300)); await sleep(800); continue; }
    if (s.startsWith('snap:')) { const shot = await send('Page.captureScreenshot', { format: 'png' }); const file = path.join(out, `${String(++n).padStart(2, '0')}-${s.slice(5)}.png`); fs.writeFileSync(file, Buffer.from(shot.data, 'base64')); console.log('shot', file); continue; }
    const label = { home: 'Играть', worlds: 'Миры', mods: 'Моды', skins: 'Скины', settings: 'Настройки' }[s];
    await evaluate(`[...document.querySelectorAll('.nav')].find(b => b.textContent.trim() === ${JSON.stringify(label)})?.click()`);
    await sleep(1800);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const file = path.join(out, `${String(++n).padStart(2, '0')}-${s}.png`);
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
    console.log('shot', file);
  }
  console.log('console:', logs.length ? '\n' + logs.join('\n') : 'clean');
} catch (e) { console.error(e); code = 1; } finally { app.kill(); }
process.exit(code);
