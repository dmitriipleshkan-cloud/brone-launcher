// A JDK of the major version horizon-prepare asks for. Eclipse Temurin (Adoptium) first, Microsoft's build if that fails.
// Both publish SHA-256 sums; the archive is checked before it is unpacked.
import fs from 'node:fs';
import path from 'node:path';
import { download, fetchJson } from './net.ts';
import { extractZip, findDirWith } from './archive.ts';
import type { Layout } from './paths.ts';

const javaExe = (home: string) => path.join(home, 'bin', 'java.exe');

export function installedJava(L: Layout, major: number): string | null {
  const home = findDirWith(L.java(major), path.join('bin', 'java.exe'), 2);
  return home && fs.existsSync(javaExe(home)) ? home : null;
}

type Source = { url: string; sha256: string; size?: number };

async function adoptium(major: number): Promise<Source> {
  const list = await fetchJson<{ binary: { package: { link: string; checksum: string; size: number } } }[]>(
    `https://api.adoptium.net/v3/assets/latest/${major}/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse`,
  );
  const pkg = list.find((a) => a.binary.package.link.endsWith('.zip'))?.binary.package;
  if (!pkg) throw new Error(`Adoptium: нет JDK ${major} для Windows`);
  return { url: pkg.link, sha256: pkg.checksum, size: pkg.size };
}

async function microsoft(major: number): Promise<Source> {
  const url = `https://aka.ms/download-jdk/microsoft-jdk-${major}-windows-x64.zip`;
  const res = await fetch(`${url}.sha256sum.txt`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Microsoft: HTTP ${res.status}`);
  const sha256 = (await res.text()).trim().split(/\s+/)[0];
  if (!/^[0-9a-f]{64}$/i.test(sha256)) throw new Error('Microsoft: нет контрольной суммы');
  return { url, sha256 };
}

export async function ensureJava(L: Layout, major: number, onBytes: (done: number, total: number) => void): Promise<string> {
  const have = installedJava(L, major);
  if (have) return have;
  let src: Source;
  const errors: string[] = [];
  try { src = await adoptium(major); } catch (e) {
    errors.push(String(e));
    try { src = await microsoft(major); } catch (e2) { errors.push(String(e2)); throw new Error(`Не удалось найти Java ${major}:\n${errors.join('\n')}`); }
  }
  const zip = path.join(L.downloads, `jdk-${major}.zip`);
  let got = 0;
  await download({ url: src.url, dest: zip, sha256: src.sha256, size: src.size }, (n) => { got += n; onBytes(got, src.size || 0); });
  await extractZip(zip, L.java(major));
  fs.rmSync(zip, { force: true });
  const home = installedJava(L, major);
  if (!home) throw new Error(`В архиве Java ${major} нет bin/java.exe`);
  return home;
}
