// Electron's main process: one window, the core behind IPC. The renderer never touches files or processes itself.
import { app, BrowserWindow, ipcMain, shell, dialog, screen } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { layout } from './core/paths.ts';
import { loadSettings, saveSettings, NICK_PRESETS, type Settings } from './core/settings.ts';
import { loadStats, recordSession } from './core/stats.ts';
import * as catalog from './core/catalog.ts';
import { fetchChannel, installedBuild, type Channel } from './core/horizon.ts';
import { ensureReady, type Ready } from './core/setup.ts';
import { launch, tailLog, crashHint, NICK, type Running } from './core/launch.ts';
import * as content from './core/content.ts';
import * as worlds from './core/worlds.ts';
import * as skins from './core/skins.ts';
import { initUpdater } from './updater.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
app.setName('Brone Launcher');
// BRONE_DATA moves everything elsewhere (development and tests).
const L = layout(process.env.BRONE_DATA || path.join(app.getPath('appData'), 'BroneLauncher'));
// A test copy with its own data folder gets its own Electron profile, so it never collides with the player's launcher
// (the single-instance lock and caches are per profile).
if (process.env.BRONE_DATA) app.setPath('userData', path.join(process.env.BRONE_DATA, 'electron-profile'));
let win: BrowserWindow | null = null;
let running: Running | null = null;
let ready: Ready | null = null;
let channel: Channel | null = null;
// Preset skins: shipped next to the app (electron-builder extraResources) or in build/skins during development.
skins.setPresetDir(app.isPackaged ? path.join(process.resourcesPath, 'skins') : path.join(app.getAppPath(), 'build', 'skins'));
catalog.setCatalogFile(app.isPackaged ? path.join(process.resourcesPath, 'catalog.json') : path.join(app.getAppPath(), 'build', 'catalog.json'));

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });

const send = (ch: string, payload: unknown) => win?.webContents.send(ch, payload);
const trash = (p: string) => shell.trashItem(p);

function createWindow(): void {
  win = new BrowserWindow({
    width: 1180, height: 720, minWidth: 960, minHeight: 600, show: false, frame: false, backgroundColor: '#0c0e12',
    title: 'Броне-лаунчер', icon: path.join(here, '../../build/icon.png'),
    webPreferences: { preload: path.join(here, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win?.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(path.join(here, '../renderer/index.html'));
}

// Errors cross IPC as { error } so the renderer shows our Russian message, not Electron's wrapper text.
function handle<A extends unknown[], R>(ch: string, fn: (...a: A) => R | Promise<R>): void {
  ipcMain.handle(ch, async (_e, ...a: A) => {
    try { return { ok: true, value: await fn(...a) }; } catch (err) { return { ok: false, error: err instanceof Error ? err.message : String(err) }; }
  });
}

async function currentChannel(): Promise<Channel> {
  try { channel = await fetchChannel(loadSettings(L).channelUrl); } catch (err) {
    if (!channel) {
      // offline: play the build already installed, if any
      const s = loadSettings(L);
      if (s.lastTag && installedBuild(L, s.lastTag)) return { schema: 1, horizon: { tag: s.lastTag, sha256: '0'.repeat(64), urls: ['offline:'] } };
      throw err;
    }
  }
  return channel;
}

async function prepareGame(): Promise<Ready> {
  const ch = await currentChannel();
  ready = await ensureReady(L, ch.horizon, (p) => send('setup:progress', p));
  saveSettings(L, { lastTag: ready.build.tag });
  send('game:ready', { minecraft: ready.minecraft });
  return ready;
}

function registerIpc(): void {
  handle('app:info', () => ({ version: app.getVersion(), dataDir: L.root, installed: !!ready }));
  handle('win:minimize', () => win?.minimize());
  handle('win:close', () => win?.close());
  handle('app:openDataDir', () => shell.openPath(L.root));
  // The title screen's six panorama faces from the prepared resources (null before the first preparation).
  handle('app:panorama', () => {
    const tag = ready?.build.tag || loadSettings(L).lastTag;
    if (!tag) return null;
    const dir = path.join(L.resources(tag), 'assets', 'minecraft', 'textures', 'gui', 'title', 'background');
    const faces = [0, 1, 2, 3, 4, 5].map((i) => path.join(dir, `panorama_${i}.png`));
    if (!faces.every((f) => fs.existsSync(f))) return null;
    return faces.map((f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`);
  });

  handle('settings:get', () => ({ ...loadSettings(L), nickPresets: NICK_PRESETS }));
  handle('settings:set', (patch: Partial<Settings>) => {
    if (patch.nick !== undefined && !NICK.test(patch.nick)) throw new Error('Ник: 3–16 латинских букв, цифр или _');
    // a nick of one's own is remembered next to the presets
    if (patch.nick && !NICK_PRESETS.includes(patch.nick)) {
      const own = loadSettings(L).nicks.filter((n) => n !== patch.nick);
      patch = { ...patch, nicks: [patch.nick, ...own].slice(0, 8) };
    }
    return { ...saveSettings(L, patch), nickPresets: NICK_PRESETS };
  });
  handle('settings:forgetNick', (nick: string) => saveSettings(L, { nicks: loadSettings(L).nicks.filter((n) => n !== nick) }));

  handle('stats:get', () => loadStats(L));

  handle('catalog:list', () => catalog.listCatalog(L));
  handle('catalog:install', async (slug: string) => {
    const item = await catalog.installFromCatalog(L, slug, (done, total) => send('catalog:progress', { slug, done, total }));
    return item;
  });

  handle('game:prepare', () => prepareGame().then((r) => ({ minecraft: r.minecraft, horizon: r.horizon })));
  handle('game:status', () => ({ running: !!running, pid: running?.pid ?? null, startedAt: running?.startedAt ?? null }));
  handle('game:launch', async (o: { world?: string | null; server?: string | null } = {}) => {
    if (running) throw new Error('Игра уже запущена');
    const s = loadSettings(L);
    if (!NICK.test(s.nick)) throw new Error('Сначала введите ник');
    const r = ready || await prepareGame();
    const skin = skins.resolveSkin(L, s.skinId, s.skinModel ?? undefined);
    // the game window takes the monitor's usable area (taskbar excluded), or the whole screen in full-screen mode
    const area = screen.getPrimaryDisplay().workAreaSize;
    const startedAt = Date.now();
    running = launch(L, r, { nick: s.nick, skin, width: area.width, height: area.height, fullscreen: s.fullscreen, world: o.world, server: o.server }, (code) => {
      const crashed = code !== 0 && code !== null;
      running = null;
      recordSession(L, startedAt, Date.now(), o.world ?? null);
      const log = crashed ? tailLog(path.join(L.logs, 'game-latest.log')) : '';
      send('game:exit', { code, crashed, log, hint: crashed ? crashHint(log) : null });
      if (s.closeOnLaunch && win) { win.show(); win.focus(); }
    });
    saveSettings(L, { lastWorld: o.world ?? null, lastServer: o.server ?? null });
    // hide a little later, so the launch screen is seen while the game window opens
    if (s.closeOnLaunch) setTimeout(() => { if (running) win?.hide(); }, 3500);
    return { pid: running.pid };
  });
  handle('game:openLog', () => shell.openPath(path.join(L.logs, 'game-latest.log')));

  handle('content:list', (kind?: content.Kind) => content.listContent(L, kind));
  handle('content:setEnabled', (item: content.ContentItem, on: boolean) => content.setEnabled(L, item, on));
  handle('content:remove', (item: content.ContentItem) => content.removeItem(L, item, trash));
  handle('content:install', (files: string[]) => files.map((f) => {
    try { return { ok: true as const, item: content.installFile(L, f) }; } catch (e) { return { ok: false as const, file: path.basename(f), error: e instanceof Error ? e.message : String(e) }; }
  }));
  handle('content:pick', async (kind: content.Kind) => {
    const ext = { mod: ['hmod'], shader: ['hshader', 'zip'], resourcepack: ['zip'] }[kind];
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Файлы', extensions: ext }] });
    return r.canceled ? [] : r.filePaths;
  });
  handle('content:openFolder', (kind: content.Kind) => shell.openPath(content.folderOf(L, kind)));

  handle('worlds:list', () => worlds.listWorlds(L));
  handle('worlds:backup', (folder: string) => worlds.backupWorld(L, folder));
  handle('worlds:backups', () => worlds.listBackups(L));
  handle('worlds:restore', (file: string) => worlds.restoreBackup(L, file));
  handle('worlds:delete', (folder: string) => worlds.deleteWorld(L, folder, trash));
  handle('worlds:openFolder', () => shell.openPath(worlds.savesDir(L)));

  handle('skins:list', () => skins.listSkins(L).map((s) => ({ ...s, data: `data:image/png;base64,${fs.readFileSync(s.file).toString('base64')}` })));
  handle('skins:add', async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Скин PNG', extensions: ['png'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return skins.addSkin(L, fs.readFileSync(r.filePaths[0]), path.basename(r.filePaths[0], '.png'), 'classic');
  });
  handle('skins:update', (id: string, patch: { name?: string; model?: skins.Model }) => skins.updateSkin(L, id, patch));
  handle('skins:remove', (id: string) => skins.removeSkin(L, id));

}

void app.whenReady().then(() => {
  registerIpc();
  createWindow();
  initUpdater(send);
  // Get the game ready in the background as soon as the window is up: the first time this downloads it (~2 min) and makes
  // the title panorama; later it is a sub-second check. "Играть" waits for the same run instead of starting another.
  win?.webContents.once('did-finish-load', () => {
    prepareGame().catch((err) => send('setup:error', { message: err instanceof Error ? err.message : String(err) }));
  });
});
app.on('window-all-closed', () => app.quit());
