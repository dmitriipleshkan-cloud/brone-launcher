// The only bridge between the page and the launcher: a fixed list of calls, no Node in the page.
import { contextBridge, ipcRenderer, webUtils } from 'electron';

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

async function call<T>(ch: string, ...args: unknown[]): Promise<T> {
  const r = (await ipcRenderer.invoke(ch, ...args)) as Result<T>;
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

const CALLS = [
  'app:info', 'app:openDataDir', 'app:panorama', 'win:minimize', 'win:close', 'settings:get', 'settings:set', 'settings:forgetNick', 'stats:get', 'catalog:list', 'catalog:install',
  'game:prepare', 'game:status', 'game:launch', 'game:openLog',
  'content:list', 'content:setEnabled', 'content:remove', 'content:install', 'content:pick', 'content:openFolder',
  'worlds:list', 'worlds:backup', 'worlds:backups', 'worlds:restore', 'worlds:delete', 'worlds:openFolder',
  'skins:list', 'skins:add', 'skins:update', 'skins:remove',
] as const;
const EVENTS = ['setup:progress', 'setup:error', 'game:ready', 'game:exit', 'update:status', 'catalog:progress'] as const;

contextBridge.exposeInMainWorld('brone', {
  call: (ch: (typeof CALLS)[number], ...args: unknown[]) => {
    if (!CALLS.includes(ch)) throw new Error(`Нет такого вызова: ${ch}`);
    return call(ch, ...args);
  },
  on: (ch: (typeof EVENTS)[number], fn: (payload: unknown) => void) => {
    if (!EVENTS.includes(ch)) throw new Error(`Нет такого события: ${ch}`);
    const h = (_e: unknown, p: unknown) => fn(p);
    ipcRenderer.on(ch, h);
    return () => ipcRenderer.removeListener(ch, h);
  },
  installUpdate: () => ipcRenderer.invoke('update:install'),
  // Dropped files: their paths (Electron 32+ hides File.path).
  pathOf: (f: File) => webUtils.getPathForFile(f),
});
