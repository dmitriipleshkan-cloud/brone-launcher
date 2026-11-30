// Typed access to the launcher (the preload bridge). Types come from the core, erased at build time.
import type { Settings } from '../main/core/settings.ts';
import type { ContentItem, Kind } from '../main/core/content.ts';
import type { World, Backup } from '../main/core/worlds.ts';
import type { Skin, Model } from '../main/core/skins.ts';

import type { SetupProgress } from '../main/core/setup.ts';
import type { Stats } from '../main/core/stats.ts';
import type { CatalogView } from '../main/core/catalog.ts';

export type { Stats, CatalogView };
export type { Settings, ContentItem, Kind, World, Backup, Skin, Model, SetupProgress };
export type SkinView = Skin & { data: string };
export type SettingsView = Settings & { nickPresets: string[] };
export type GameExit = { code: number | null; crashed: boolean; log: string; hint: string | null };
export type UpdateStatus = { state: 'downloading' | 'ready' | 'error'; version?: string; percent?: number; message?: string };

type Bridge = {
  call: <T>(ch: string, ...a: unknown[]) => Promise<T>;
  on: (ch: string, fn: (p: unknown) => void) => () => void;
  installUpdate: () => Promise<void>;
  pathOf: (f: File) => string;
};
declare global { interface Window { brone: Bridge } }

const c = <T>(ch: string, ...a: unknown[]) => window.brone.call<T>(ch, ...a);

export const api = {
  info: () => c<{ version: string; dataDir: string; installed: boolean }>('app:info'),
  panorama: () => c<string[] | null>('app:panorama'),
  openDataDir: () => c('app:openDataDir'),
  minimize: () => c('win:minimize'),
  close: () => c('win:close'),
  settings: () => c<SettingsView>('settings:get'),
  saveSettings: (p: Partial<Settings>) => c<SettingsView>('settings:set', p),
  forgetNick: (n: string) => c('settings:forgetNick', n),
  stats: () => c<Stats>('stats:get'),
  catalog: () => c<CatalogView[]>('catalog:list'),
  installCatalog: (slug: string) => c<ContentItem>('catalog:install', slug),
  prepare: () => c<{ minecraft: string; horizon: string }>('game:prepare'),
  status: () => c<{ running: boolean }>('game:status'),
  launch: (o: { world?: string | null; server?: string | null }) => c<{ pid: number }>('game:launch', o),
  openLog: () => c('game:openLog'),
  content: (kind?: Kind) => c<ContentItem[]>('content:list', kind),
  setEnabled: (item: ContentItem, on: boolean) => c('content:setEnabled', item, on),
  removeContent: (item: ContentItem) => c('content:remove', item),
  install: (files: string[]) => c<({ ok: true; item: ContentItem } | { ok: false; file: string; error: string })[]>('content:install', files),
  pick: (kind: Kind) => c<string[]>('content:pick', kind),
  openFolder: (kind: Kind) => c('content:openFolder', kind),
  worlds: () => c<World[]>('worlds:list'),
  backup: (folder: string) => c<Backup>('worlds:backup', folder),
  backups: () => c<Backup[]>('worlds:backups'),
  restore: (file: string) => c<string>('worlds:restore', file),
  deleteWorld: (folder: string) => c('worlds:delete', folder),
  openSaves: () => c('worlds:openFolder'),
  skins: () => c<SkinView[]>('skins:list'),
  addSkin: () => c<Skin | null>('skins:add'),
  updateSkin: (id: string, p: { name?: string; model?: Model }) => c('skins:update', id, p),
  removeSkin: (id: string) => c('skins:remove', id),
  on: (ch: 'setup:progress' | 'setup:error' | 'game:ready' | 'game:exit' | 'update:status' | 'catalog:progress', fn: (p: never) => void) => window.brone.on(ch, fn as (p: unknown) => void),
  installUpdate: () => window.brone.installUpdate(),
  pathOf: (f: File) => window.brone.pathOf(f),
};

export const NICK = /^[A-Za-z0-9_]{3,16}$/;

export function timeAgo(ms: number): string {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'только что';
  if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  if (s < 86400 * 2) return 'вчера';
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} дн назад`;
  return new Date(ms).toLocaleDateString('ru');
}

export function size(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  if (bytes < 1024 ** 3) return `${Math.round(bytes / 1024 / 1024)} МБ`;
  return `${(bytes / 1024 ** 3).toFixed(1)} ГБ`;
}

export const MODE: Record<string, string> = { survival: 'Выживание', creative: 'Творчество', adventure: 'Приключение', spectator: 'Наблюдение', hardcore: 'Хардкор' };

export function duration(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} ч ${m % 60} мин` : `${h} ч`;
}
