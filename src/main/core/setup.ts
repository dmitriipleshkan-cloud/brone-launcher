// "Make the game playable": the build from the channel, Mojang's files, Java, prepared resources. Every step is skipped
// when it is already done, so after the first time this only runs `horizon-prepare --check` (a fraction of a second).
import fs from 'node:fs';
import { installBuild, installedBuild, launchApi, prepare, resourcesReady, pruneBuilds, type Build, type BuildRef, CLIENT_EXE } from './horizon.ts';
import { installMinecraftFiles } from './mojang.ts';
import { ensureJava } from './java.ts';
import type { Layout } from './paths.ts';
import path from 'node:path';

export type Stage = 'build' | 'minecraft' | 'java' | 'prepare' | 'ready';
// done/total are bytes for build and java, files for minecraft, percent for prepare.
export type SetupProgress = { stage: Stage; done?: number; total?: number; message?: string };
export type Ready = { build: Build; clientExe: string; resources: string; minecraft: string; horizon: string };

let running: Promise<Ready> | null = null;

// One preparation at a time: a second call while one runs gets the same promise.
export function ensureReady(L: Layout, ref: BuildRef, report: (p: SetupProgress) => void): Promise<Ready> {
  if (!running) running = doEnsure(L, ref, report).finally(() => { running = null; });
  return running;
}

async function doEnsure(L: Layout, ref: BuildRef, report: (p: SetupProgress) => void): Promise<Ready> {
  let build = installedBuild(L, ref.tag);
  if (!build) {
    report({ stage: 'build', done: 0, total: ref.size || 0 });
    build = await installBuild(L, ref, (done, total) => report({ stage: 'build', done, total }));
  }
  const api = await launchApi(build);
  const resources = L.resources(build.tag);
  if (!(await resourcesReady(build, resources))) {
    report({ stage: 'minecraft', done: 0, total: 0 });
    await installMinecraftFiles(L, api.minecraft, build.dir, (p) => report({ stage: 'minecraft', done: p.bytes, total: p.totalBytes, message: `${p.done} / ${p.total} файлов` }));
    report({ stage: 'java', done: 0, total: 0 });
    const javaHome = await ensureJava(L, api.javaMajor, (done, total) => report({ stage: 'java', done, total }));
    report({ stage: 'prepare', done: 0, total: 100 });
    fs.mkdirSync(path.dirname(resources), { recursive: true });
    await prepare(build, { serverJar: L.serverJar(api.minecraft), minecraftDir: L.minecraft, javaHome, output: resources },
      (f, message) => report({ stage: 'prepare', done: f == null ? 0 : Math.round(f * 100), total: 100, message }));
  }
  pruneBuilds(L, [build.tag]); // an old build after an update: 1.5 GB nobody needs
  report({ stage: 'ready' });
  return { build, clientExe: path.join(build.dir, CLIENT_EXE), resources, minecraft: api.minecraft, horizon: api.horizon };
}
