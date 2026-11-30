// Where everything lives. One root folder (in the app: %APPDATA%/BroneLauncher); tests pass their own.
//   horizon/builds/<tag>/       unpacked Horizon builds (horizon-client.exe, horizon-prepare.exe ...)
//   horizon/resources/<tag>/    what horizon-prepare made from the player's Minecraft files for that build
//   minecraft/                  Mojang's files in the official launcher's layout (versions, libraries, assets)
//   servers/<mc>/server.jar     the server jar horizon-prepare reads once
//   java/<major>/               a JDK of the major Horizon asks for
//   game/                       the game folder: saves, resourcepacks, shaderpacks, horizon-mods, options.txt, logs
//   skins/                      the player's skins (PNG) and skins.json
//   backups/                    zipped worlds
//   downloads/                  partial downloads
//   settings.json
import fs from 'node:fs';
import path from 'node:path';

export type Layout = ReturnType<typeof layout>;

export function layout(root: string) {
  const at = (...parts: string[]) => path.join(root, ...parts);
  return {
    root,
    builds: at('horizon', 'builds'),
    build: (tag: string) => at('horizon', 'builds', safeName(tag)),
    resources: (tag: string) => at('horizon', 'resources', safeName(tag)),
    minecraft: at('minecraft'),
    serverJar: (mc: string) => at('servers', safeName(mc), 'server.jar'),
    java: (major: number) => at('java', String(major)),
    game: at('game'),
    skins: at('skins'),
    backups: at('backups'),
    downloads: at('downloads'),
    logs: at('logs'),
    settings: at('settings.json'),
  };
}

// A name that may become one path segment: no separators, no "..", nothing Windows refuses.
export function safeName(name: string): string {
  const s = String(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^\.+/, '_').trim().slice(0, 120);
  if (!s) throw new Error('Пустое имя');
  return s;
}

// Joins `rel` under `base` and refuses anything that would leave it (metadata from the network names paths).
export function safeJoin(base: string, rel: string): string {
  const full = path.resolve(base, rel);
  const b = path.resolve(base);
  if (full !== b && !full.startsWith(b + path.sep)) throw new Error(`Путь выходит за папку: ${rel}`);
  return full;
}

export function ensureDir(dir: string): string {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function readJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as T; } catch { return fallback; }
}

// Written to a temp file and renamed, so a crash never leaves half a JSON file.
export function writeJson(file: string, value: unknown): void {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}
