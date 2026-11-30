// The one-click catalog: mods, shaders and resource packs listed in catalog.json (made by scripts/build-catalog.ts and
// shipped with the launcher). Each download is checked against the SHA-256 recorded when the catalog was built, then
// installed exactly like a file the player dropped in (content.installFile), so the same checks apply.
import fs from 'node:fs';
import path from 'node:path';
import { download } from './net.ts';
import { installFile, listContent, type ContentItem, type Kind } from './content.ts';
import { readJson, type Layout } from './paths.ts';

export type CatalogEntry = {
  kind: Kind; slug: string; id: string; name: string; description: string; version: string; authors: string[];
  url: string; sha256: string; size: number; icon: string | null; page: string; tags: string[];
};
export type CatalogView = CatalogEntry & { installed: boolean; enabled: boolean };

let catalogFile = path.resolve('build', 'catalog.json');
export function setCatalogFile(file: string): void { catalogFile = file; }

const EXT: Record<Kind, string> = { mod: '.hmod', shader: '.hshader', resourcepack: '.zip' };

export function loadCatalog(): CatalogEntry[] {
  const c = readJson<{ schema?: number; items?: CatalogEntry[] }>(catalogFile, {});
  if (c.schema !== 1 || !Array.isArray(c.items)) return [];
  return c.items.filter((e) => /^[a-z0-9-]+$/.test(e.slug) && /^[0-9a-f]{64}$/.test(e.sha256) && /^https:\/\//.test(e.url));
}

// The installed item that a catalog entry stands for: mods and shaders by their id, resource packs by file name.
function match(e: CatalogEntry, items: ContentItem[]): ContentItem | undefined {
  return items.find((i) => i.kind === e.kind && (e.kind === 'resourcepack' ? i.file === e.id : i.id === e.id));
}

export function listCatalog(L: Layout): CatalogView[] {
  const items = listContent(L);
  return loadCatalog().map((e) => { const m = match(e, items); return { ...e, installed: !!m, enabled: !!m?.enabled }; });
}

export async function installFromCatalog(L: Layout, slug: string, onBytes: (done: number, total: number) => void): Promise<ContentItem> {
  const e = loadCatalog().find((x) => x.slug === slug);
  if (!e) throw new Error('Такого нет в каталоге');
  // the temporary file carries the name the item will have, so a resource pack keeps its catalog name
  const tmp = path.join(L.downloads, 'catalog', `${e.slug}${EXT[e.kind]}`);
  let got = 0;
  await download({ url: e.url, dest: tmp, sha256: e.sha256, size: e.size }, (n) => { got += n; onBytes(got, e.size); });
  try {
    const item = installFile(L, tmp);
    if (item.kind !== e.kind) throw new Error(`${e.name}: файл оказался не тем, что ожидалось`);
    return item;
  } finally { fs.rmSync(tmp, { force: true }); }
}
