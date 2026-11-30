// Starts horizon-client. The game's output goes straight into a log file (not a pipe into the launcher): if the launcher
// closes while the game runs, a Rust println! into a closed pipe would crash the game.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { ensureDir, type Layout } from './paths.ts';
import type { Ready } from './setup.ts';

export const NICK = /^[A-Za-z0-9_]{3,16}$/;

export type LaunchOptions = {
  nick: string;
  skin?: { file: string; model: 'classic' | 'slim' } | null;
  width?: number;
  height?: number;
  fullscreen?: boolean;
  world?: string | null;   // open this world of saves/ at start
  server?: string | null;  // or join this server / LAN address at start
  controlFile?: string | null; // accept horizon-ctl commands (a .json path: localhost TCP port + token, written by the game)
};

export type Running = { pid: number; startedAt: number; log: string; child: ChildProcess };

export function buildArgs(L: Layout, ready: Ready, o: LaunchOptions): string[] {
  if (!NICK.test(o.nick)) throw new Error('Ник: 3–16 латинских букв, цифр или _');
  const clamp = (v: number | undefined, lo: number, hi: number, def: number) => Math.min(Math.max(Math.round(Number(v) || def), lo), hi);
  const args = [
    '--resources', ready.resources, '--game-dir', L.game, '--home', L.game,
    '--name', o.nick,
    '--width', String(clamp(o.width, 640, 7680, 1280)), '--height', String(clamp(o.height, 360, 4320, 720)),
  ];
  if (o.fullscreen) args.push('--fullscreen');
  if (o.world) args.push('--quickPlaySingleplayer', o.world);
  else if (o.server) args.push('--quickPlayMultiplayer', o.server);
  if (o.controlFile) args.push('--control', '--control-socket', o.controlFile);
  return args;
}

export function launch(L: Layout, ready: Ready, o: LaunchOptions, onExit: (code: number | null) => void): Running {
  const args = buildArgs(L, ready, o);
  ensureDir(L.game);
  ensureDir(L.logs);
  const log = path.join(L.logs, 'game-latest.log');
  try { fs.renameSync(log, path.join(L.logs, 'game-previous.log')); } catch { /* first run */ }
  const fd = fs.openSync(log, 'w');
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (o.skin && fs.existsSync(o.skin.file)) {
    env.HORIZON_OFFLINE_SKIN = o.skin.file;
    env.HORIZON_OFFLINE_SKIN_MODEL = o.skin.model;
  }
  const child = spawn(ready.clientExe, args, { cwd: ready.build.dir, env, detached: true, windowsHide: false, stdio: ['ignore', fd, fd] });
  fs.closeSync(fd);
  child.on('exit', (code) => onExit(code));
  child.on('error', () => onExit(-1));
  child.unref();
  if (!child.pid) throw new Error('Не удалось запустить игру');
  return { pid: child.pid, startedAt: Date.now(), log, child };
}

// A plain-language reason for a crash, from the game's log, when it is a known one.
export function crashHint(log: string): string | null {
  if (/Out of Memory|OutOfMemory|out of video memory|DEVICE_LOST|device lost/i.test(log)) {
    return 'Не хватило видеопамяти. Уменьшите дальность прорисовки (в игре: Настройки → Графика) или выключите шейдер.';
  }
  if (/no adapter|No suitable graphics|Vulkan.*not supported|failed to create.*device/i.test(log)) {
    return 'Видеокарта не запустила игру. Обновите драйвер видеокарты.';
  }
  if (/mod.*(panicked|trap|failed to load)|wasm.*(trap|error)/i.test(log)) {
    return 'Похоже, сломался один из модов. Выключите недавно добавленные моды и запустите снова.';
  }
  return null;
}

// The tail of the last game log (shown when the game crashed).
export function tailLog(file: string, lines = 40): string {
  try { return fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(-lines).join('\n'); } catch { return ''; }
}
