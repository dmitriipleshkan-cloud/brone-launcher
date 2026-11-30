import { useEffect, useMemo, useState } from 'react';
import { api, size, type CatalogView, type ContentItem, type Kind } from '../api.ts';
import { Icon, Toggle } from '../ui.tsx';

type Toast = (t: { kind?: 'ok' | 'err'; title: string; text?: string }) => void;

const TABS: { kind: Kind; label: string; one: string; hint: string }[] = [
  { kind: 'mod', label: 'Моды', one: 'мод', hint: 'Свой мод — перетащи файл .hmod в окно. Java-моды (.jar, Fabric, Forge) в Horizon не работают.' },
  { kind: 'shader', label: 'Шейдеры', one: 'шейдер', hint: 'Свой шейдер — перетащи .hshader в окно. Включён может быть только один.' },
  { kind: 'resourcepack', label: 'Ресурс-паки', one: 'ресурс-пак', hint: 'Свой ресурс-пак — перетащи .zip в окно. Паки, которым нужны Java-моды, в Horizon не заработают.' },
];

// A stable colour for items without an icon (most shaders), from the name.
const hue = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
function Art({ icon, name, kind, big = false }: { icon: string | null; name: string; kind: Kind; big?: boolean }) {
  const cls = big ? 'art big' : 'ic';
  if (icon) return <img className={cls} src={icon} alt="" />;
  const h = hue(name);
  return <div className={`${cls} gen`} style={{ background: `linear-gradient(135deg, hsl(${h} 55% 42%), hsl(${(h + 50) % 360} 60% 22%))` }}>{kind === 'shader' ? Icon.sun : Icon.mods}</div>;
}

export function Content({ toast }: { toast: Toast }) {
  const [tab, setTab] = useState<Kind>('mod');
  const [view, setView] = useState<'catalog' | 'installed'>('catalog');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [cat, setCat] = useState<CatalogView[]>([]);
  const [q, setQ] = useState('');
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState<Record<string, number>>({}); // slug -> percent

  const load = () => Promise.all([api.content().then(setItems), api.catalog().then(setCat)]).catch(() => {});
  useEffect(() => {
    void load();
    return api.on('catalog:progress', (p: { slug: string; done: number; total: number }) =>
      setLoading((l) => (p.slug in l ? { ...l, [p.slug]: p.total ? Math.round((p.done / p.total) * 100) : 0 } : l)));
  }, []);

  const installFiles = async (files: string[]) => {
    if (!files.length) return;
    const res = await api.install(files);
    const good = res.filter((r) => r.ok) as { item: ContentItem }[];
    const bad = res.filter((r) => !r.ok) as { file: string; error: string }[];
    if (good.length) { setTab(good[0].item.kind); setView('installed'); toast({ kind: 'ok', title: good.length === 1 ? `Добавлено: ${good[0].item.name}` : `Добавлено файлов: ${good.length}` }); }
    for (const b of bad) toast({ kind: 'err', title: 'Не получилось добавить', text: b.error });
    void load();
  };
  const install = async (e: CatalogView) => {
    setLoading((l) => ({ ...l, [e.slug]: 0 }));
    try {
      await api.installCatalog(e.slug);
      toast({ kind: 'ok', title: `${e.name} установлен`, text: e.kind === 'shader' ? 'Шейдер включён — увидишь его в игре.' : 'Уже включён, запускай игру.' });
    } catch (err) { toast({ kind: 'err', title: `${e.name} не установился`, text: (err as Error).message }); }
    setLoading((l) => { const n = { ...l }; delete n[e.slug]; return n; });
    void load();
  };
  const toggle = async (it: ContentItem, on: boolean) => {
    setItems((xs) => xs.map((x) => (x.kind === it.kind && x.file === it.file ? { ...x, enabled: on } : it.kind === 'shader' && on && x.kind === 'shader' ? { ...x, enabled: false } : x)));
    try { await api.setEnabled(it, on); } catch (e) { toast({ kind: 'err', title: 'Ошибка', text: (e as Error).message }); }
    void load();
  };
  const remove = async (it: ContentItem) => {
    try { await api.removeContent(it); toast({ title: `${it.name} — в Корзине`, text: 'Если удалил случайно, файл можно вернуть из Корзины Windows.' }); } catch (e) { toast({ kind: 'err', title: 'Ошибка', text: (e as Error).message }); }
    void load();
  };

  const t = TABS.find((x) => x.kind === tab)!;
  const needle = q.trim().toLowerCase();
  const hit = (s: { name: string; description: string }) => !needle || s.name.toLowerCase().includes(needle) || s.description.toLowerCase().includes(needle);
  const installed = items.filter((i) => i.kind === tab && hit(i));
  const catalog = useMemo(() => cat.filter((e) => e.kind === tab && hit(e)).sort((a, b) => Number(a.installed) - Number(b.installed)), [cat, tab, needle]);
  const count = (k: Kind) => items.filter((i) => i.kind === k).length;

  return (
    <div className="page"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void installFiles([...e.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean)); }}>
      <div className="page-head">
        <div><h1>Моды</h1><div className="sub">Моды, шейдеры и ресурс-паки для Horizon — ставятся в один клик</div></div>
        <div className="grow" />
        <button className="btn ghost" onClick={() => api.openFolder(tab)}>{Icon.folder}Папка</button>
        <button className="btn" onClick={async () => installFiles(await api.pick(tab))}>{Icon.plus}Свой файл</button>
      </div>

      <div className="toolbar">
        <div className="tabs" role="tablist">
          {TABS.map((x) => <button key={x.kind} role="tab" aria-selected={tab === x.kind} className={`tab${tab === x.kind ? ' on' : ''}`} onClick={() => setTab(x.kind)}>{x.label}<span className="count">{count(x.kind)}</span></button>)}
        </div>
        <div className="seg" style={{ marginTop: 0 }}>
          <button className={view === 'catalog' ? 'on' : ''} onClick={() => setView('catalog')}>Каталог</button>
          <button className={view === 'installed' ? 'on' : ''} onClick={() => setView('installed')}>Установлено</button>
        </div>
        <div className="grow" />
        <label className="search">{Icon.search}<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск" aria-label="Поиск" /></label>
      </div>

      {view === 'catalog' ? (
        catalog.length === 0 ? <div className="empty"><b>Ничего не нашлось</b>Попробуй другое слово.</div> : (
          <div className="cgrid">
            {catalog.map((e) => {
              const pct = loading[e.slug];
              const busy = pct !== undefined;
              return (
                <div key={e.slug} className={`card citem${e.installed ? ' done' : ''}`}>
                  <div className="ctop">
                    <Art icon={e.icon} name={e.name} kind={e.kind} big />
                    <div className="cname"><b title={e.name}>{e.name}</b><span>{e.version && e.version.length <= 12 ? `v${e.version.replace(/^v/i, '')} · ` : ''}{size(e.size)}</span></div>
                  </div>
                  <p className="cdesc">{e.description}</p>
                  {e.installed ? (
                    <button className="btn sm cbtn ok" onClick={() => setView('installed')}>{Icon.check}{e.enabled ? 'Установлен и включён' : 'Установлен'}</button>
                  ) : (
                    <button className="btn gold sm cbtn" disabled={busy} onClick={() => install(e)}>
                      {busy ? <>{Icon.save}{pct > 0 ? `${pct}%` : 'Скачиваю…'}</> : <>{Icon.save}Установить</>}
                      {busy && <span className="cprog" style={{ width: `${pct}%` }} />}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : installed.length === 0 ? (
        <div className="empty"><b>{needle ? 'Ничего не нашлось' : `Ни одного ${t.label === 'Моды' ? 'мода' : t.label === 'Шейдеры' ? 'шейдера' : 'ресурс-пака'} пока нет`}</b>{!needle && <button className="btn gold sm" style={{ marginTop: 12 }} onClick={() => setView('catalog')}>Открыть каталог</button>}</div>
      ) : (
        <div className="card">
          {installed.map((it) => (
            <div key={it.file} className={`row${it.enabled ? '' : ' off'}`}>
              <Art icon={it.icon} name={it.name} kind={it.kind} />
              <div className="txt">
                <div className="t">{it.name}{it.version && <span className="faint" style={{ fontWeight: 500, fontSize: 12 }}>{it.version}</span>}{it.problem && <span className="badge red" title={it.problem}>{Icon.warn} внимание</span>}</div>
                <div className="d">{it.problem || cat.find((c) => c.kind === it.kind && (it.kind === 'resourcepack' ? c.id === it.file : c.id === it.id))?.description || it.description || (it.authors.length ? `Автор: ${it.authors.join(', ')}` : size(it.size))}</div>
              </div>
              <div className="acts"><button className="btn ghost iconbtn danger" title="Удалить" aria-label={`Удалить ${it.name}`} onClick={() => remove(it)}>{Icon.trash}</button></div>
              <Toggle on={it.enabled} onChange={(v) => toggle(it, v)} label={`${it.name}: включить`} />
            </div>
          ))}
        </div>
      )}
      <div className="faint" style={{ marginTop: 16, fontSize: 13 }}>{t.hint}</div>
      {drag && <div className="drop">Отпусти, чтобы добавить</div>}
    </div>
  );
}
