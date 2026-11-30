// Full setup from an empty folder: node scripts/e2e-setup.ts <root> <channel-url>
import { layout } from '../src/main/core/paths.ts';
import { fetchChannel } from '../src/main/core/horizon.ts';
import { ensureReady } from '../src/main/core/setup.ts';
const [root, channelUrl] = process.argv.slice(2);
const L = layout(root);
const t0 = Date.now();
let lastStage = '';
let lastPrint = 0;
const ch = await fetchChannel(channelUrl);
const ready = await ensureReady(L, ch.horizon, (p) => {
  const now = Date.now();
  if (p.stage !== lastStage || now - lastPrint > 5000) {
    lastStage = p.stage; lastPrint = now;
    console.log(`[${((now - t0) / 1000).toFixed(0)}s] ${p.stage} ${p.done ?? ''}/${p.total ?? ''} ${p.message ?? ''}`);
  }
});
console.log('READY', JSON.stringify({ ...ready, build: ready.build.tag }), `${((Date.now() - t0) / 1000).toFixed(0)}s`);
