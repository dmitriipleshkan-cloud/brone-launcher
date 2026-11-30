// Builds build/catalog.json: mods, shaders and resource packs a player can install in one click.
// Source: horizonmc.info (the community site that mirrors Horizon content while github.com/horizon-rust is down).
// Every file is downloaded once here, checked to really be what it claims (the same detect() the launcher uses), hashed
// (the launcher refuses a download with another SHA-256) and its icon taken from inside the file.
//   node scripts/build-catalog.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { layout } from '../src/main/core/paths.ts';
import { installFile, listContent, type Kind } from '../src/main/core/content.ts';

const SITE = 'https://horizonmc.info';
const SECTIONS: { kind: Kind; path: string }[] = [
  { kind: 'mod', path: 'mods' }, { kind: 'shader', path: 'shaders' }, { kind: 'resourcepack', path: 'resource-packs' },
];
const cache = path.join(os.tmpdir(), 'brone-catalog-cache');
fs.mkdirSync(cache, { recursive: true });

const get = async (url: string) => { const r = await fetch(url, { headers: { 'User-Agent': 'Brone-Launcher catalog builder' } }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; };
const html = async (url: string) => (await get(url)).text();
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

type Entry = { kind: Kind; slug: string; id: string; name: string; description: string; version: string; authors: string[]; url: string; sha256: string; size: number; icon: string | null; page: string; tags: string[] };
const out: Entry[] = [];
const skipped: string[] = [];

for (const s of SECTIONS) {
  const index = await html(`${SITE}/ru/${s.path}/`);
  const slugs = [...new Set([...index.matchAll(new RegExp(`href="/ru/${s.path}/([a-z0-9-]+)/"`, 'g'))].map((m) => m[1]))];
  console.log(s.kind, slugs.length, 'pages');
  for (const slug of slugs) {
    const page = `${SITE}/ru/${s.path}/${slug}/`;
    try {
      const h = await html(page);
      const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } });
      const flat = ld.flatMap((x) => (x?.['@graph'] ? x['@graph'] : [x])).filter(Boolean);
      const app = flat.find((x: { '@type'?: string; url?: string }) => x['@type'] === 'SoftwareApplication' && String(x.url || '').includes(`/${slug}/`)) as { name?: string; description?: string } | undefined;
      const file = h.match(/href="(\/files\/[^"]+\/)"/)?.[1];
      if (!file) { skipped.push(`${slug}: нет файла`); continue; }
      const dest = path.join(cache, `${s.kind}-${slug}.bin`);
      if (!fs.existsSync(dest)) fs.writeFileSync(dest, Buffer.from(await (await get(SITE + file)).arrayBuffer()));
      const buf = fs.readFileSync(dest);
      // name the temp copy so detect() sees the right extension
      const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brone-probe-'));
      const ext = s.kind === 'mod' ? '.hmod' : s.kind === 'shader' ? '.hshader' : '.zip';
      const probe = path.join(probeDir, `${slug}${ext}`);
      fs.writeFileSync(probe, buf);
      const L = layout(probeDir);
      const item = installFile(L, probe);
      if (item.kind !== s.kind) { skipped.push(`${slug}: на деле ${item.kind}`); continue; }
      const got = listContent(L, s.kind).find((i) => i.file === item.file)!;
      if (got.problem) { skipped.push(`${slug}: ${got.problem}`); fs.rmSync(probeDir, { recursive: true, force: true }); continue; }
      const tags = [...h.matchAll(/class="tag[^"]*"[^>]*>([^<]{2,30})</g)].map((m) => unescape(m[1]).trim()).slice(0, 4);
      out.push({
        kind: s.kind, slug, id: got.id, name: unescape(app?.name || got.name), description: unescape(app?.description || got.description).slice(0, 220),
        version: got.version || (file.split('/').filter(Boolean).pop() ?? ''), authors: got.authors, url: SITE + file,
        sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length, icon: got.icon, page, tags,
      });
      fs.rmSync(probeDir, { recursive: true, force: true });
      console.log(' ok', s.kind, slug, got.id, got.version, `${Math.round(buf.length / 1024)}KB`, got.problem || '');
    } catch (e) { skipped.push(`${slug}: ${e instanceof Error ? e.message : e}`); }
  }
}
// Resource packs from Modrinth: only packs that work in plain Minecraft (textures and vanilla block models). Packs that need
// Java mods (entity models, connected textures, OptiFine skies, CIT) would not work in Horizon and are left out.
const MODRINTH: { slug: string; name: string; description: string }[] = [
  { slug: 'faithful-32x', name: 'Faithful 32x', description: 'Классика: все текстуры Minecraft в два раза чётче, стиль тот же.' },
  { slug: 'faithful-64x', name: 'Faithful 64x', description: 'Те же привычные текстуры, но в четыре раза детальнее. Для сильных видеокарт.' },
  { slug: 'better-leaves', name: 'Better Leaves', description: 'Пышная объёмная листва вместо плоских кубов.' },
  { slug: 'fancy-crops', name: 'Fancy Crops', description: 'Грядки и урожай выглядят живее: объёмные овощи и колосья.' },
  { slug: 'low-fire-pack', name: 'Low Fire', description: 'Огонь на экране ниже — когда горишь, видно, что происходит.' },
  { slug: 'low-shield-pack', name: 'Low Shield', description: 'Щит в руке опущен и не закрывает пол-экрана.' },
  { slug: 'simple-grass-flowers', name: 'Simple Grass Flowers', description: 'На траве растут мелкие цветы — луга становятся красивее.' },
  { slug: 'default-dark-mode', name: 'Default Dark Mode', description: 'Тёмная тема для всех меню и инвентаря.' },
  { slug: 'os-colorful-grasses', name: 'Colorful Grasses', description: 'Трава разных оттенков, без однообразного зелёного ковра.' },
];
for (const p of MODRINTH) {
  try {
    const q = encodeURIComponent(JSON.stringify(['26.3', '26.2', '26.1.2', '26.1']));
    const versions = await (await get(`https://api.modrinth.com/v2/project/${p.slug}/version?game_versions=${q}`)).json() as { version_number: string; files: { url: string; primary: boolean; filename: string }[] }[];
    const v = versions[0];
    const f = v?.files.find((x) => x.primary) || v?.files[0];
    if (!f) { skipped.push(`${p.slug}: нет версии под 26.x`); continue; }
    const dest = path.join(cache, `modrinth-${p.slug}.zip`);
    if (!fs.existsSync(dest)) fs.writeFileSync(dest, Buffer.from(await (await get(f.url)).arrayBuffer()));
    const buf = fs.readFileSync(dest);
    const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brone-probe-'));
    const probe = path.join(probeDir, `${p.slug}.zip`);
    fs.writeFileSync(probe, buf);
    const L = layout(probeDir);
    const item = installFile(L, probe);
    if (item.kind !== 'resourcepack') { skipped.push(`${p.slug}: на деле ${item.kind}`); continue; }
    const got = listContent(L, 'resourcepack').find((i) => i.file === item.file)!;
    out.push({ kind: 'resourcepack', slug: p.slug, id: got.id, name: p.name, description: p.description, version: v.version_number, authors: [], url: f.url,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'), size: buf.length, icon: got.icon, page: `https://modrinth.com/resourcepack/${p.slug}`, tags: [] });
    fs.rmSync(probeDir, { recursive: true, force: true });
    console.log(' ok modrinth', p.slug, v.version_number, `${Math.round(buf.length / 1024)}KB`, got.problem || '');
  } catch (e) { skipped.push(`${p.slug}: ${e instanceof Error ? e.message : e}`); }
}

fs.writeFileSync(path.resolve('build', 'catalog.json'), JSON.stringify({ schema: 1, builtAt: new Date().toISOString(), source: SITE, items: out }, null, 1));
console.log('\nкаталог:', out.filter((e) => e.kind === 'mod').length, 'модов,', out.filter((e) => e.kind === 'shader').length, 'шейдеров,', out.filter((e) => e.kind === 'resourcepack').length, 'паков');
console.log('пропущено:\n ' + skipped.join('\n '));
