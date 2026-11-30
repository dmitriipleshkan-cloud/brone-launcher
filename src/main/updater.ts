// Launcher updates, the Discord way: on start (and every 3 hours) look at GitHub Releases, download a newer version
// in the background, then tell the window; "Обновить" restarts into it. In development (not packaged) it does nothing.
import { app, ipcMain } from 'electron';
import electronUpdater from 'electron-updater';

const { autoUpdater } = electronUpdater;

export function initUpdater(send: (ch: string, payload: unknown) => void): void {
  ipcMain.handle('update:install', () => { autoUpdater.quitAndInstall(true, true); });
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-available', (i) => send('update:status', { state: 'downloading', version: i.version }));
  autoUpdater.on('download-progress', (p) => send('update:status', { state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => send('update:status', { state: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => send('update:status', { state: 'error', message: String(e?.message || e) }));
  const check = () => { autoUpdater.checkForUpdates().catch(() => { /* offline: try later */ }); };
  check();
  setInterval(check, 3 * 60 * 60 * 1000);
}
