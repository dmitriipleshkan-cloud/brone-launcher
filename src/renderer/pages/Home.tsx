import { useEffect, useRef, useState } from 'react';
import { api, duration, MODE, NICK, timeAgo, type ContentItem, type World, type SetupProgress, type SkinView, type SettingsView } from '../api.ts';
import { BlockField, Figure, FlatHead, Icon, Panorama } from '../ui.tsx';

const STAGE: Record<string, string> = { build: 'Скачиваю Horizon', minecraft: 'Скачиваю файлы Minecraft', java: 'Скачиваю Java', prepare: 'Готовлю ресурсы игры' };

type Props = {
  settings: SettingsView;
  skin: SkinView | null;
  worlds: World[];
  content: ContentItem[];
  progress: SetupProgress | null;
  setupError: string | null;
  running: boolean;
  busy: boolean;
  panorama: string[] | null;
  onPlay: (world: string | null) => void;
  onNick: (nick: string) => Promise<void>;
  onForgetNick: (nick: string) => void;
  go: (page: 'worlds' | 'mods' | 'skins' | 'settings') => void;
};

export function Home(p: Props) {
  const { settings, skin, worlds, content, progress, running, busy } = p;
  const [target, setTarget] = useState<string | null>(settings.lastWorld);
  const [menu, setMenu] = useState<'nick' | 'world' | null>(null);
  const figRef = useRef<HTMLDivElement>(null);
  const [fig, setFig] = useState({ w: 300, h: 440 });
  const [played, setPlayed] = useState<number | null>(null);
  useEffect(() => { void api.stats().then((s) => setPlayed(s.totalMs)).catch(() => {}); }, [running]);

  useEffect(() => { if (target && !worlds.some((w) => w.folder === target)) setTarget(null); }, [worlds, target]);
  useEffect(() => {
    const el = figRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFig({ w: Math.round(el.clientWidth), h: Math.round(Math.max(200, Math.min(el.clientHeight - 70, 480))) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.menu, .barpick')) setMenu(null); };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  const world = worlds.find((w) => w.folder === target) || null;
  const setting = !!progress && progress.stage !== 'ready';
  const pct = progress?.total ? Math.min(100, Math.round(((progress.done || 0) / progress.total) * 100)) : null;
  const mods = content.filter((c) => c.kind === 'mod');
  const shader = content.find((c) => c.kind === 'shader' && c.enabled);
  const model = settings.skinModel || skin?.model || 'classic';

  const label = running ? 'В ИГРЕ' : busy && setting ? 'ГОТОВЛЮ' : busy ? 'ЗАПУСК…' : 'ИГРАТЬ';
  const sub = running ? 'Игра запущена' : busy && !setting ? 'Проверяю файлы' : setting ? `${STAGE[progress!.stage] || ''}${pct != null ? ` · ${pct}%` : ''}` : world ? `в «${world.name}»` : 'в главное меню';

  return (
    <div className="home">
      {p.panorama ? <Panorama faces={p.panorama} /> : <BlockField />}
      <div className="home-shade" />

      <div className="home-body">
        <div className="hero">
          <div className="kicker">Minecraft на Rust</div>
          <h1>Привет,<br /><span className="nick">{settings.nick}</span></h1>
          <p className="lead">Тот же Minecraft Java, только быстрее и легче. Миры, моды и шейдеры — здесь.</p>

          <div className="tiles">
            <button className="tile" onClick={() => p.go('mods')}><span className="ti">{Icon.mods}</span><span><b>{mods.filter((m) => m.enabled).length} из {mods.length}</b><i>модов включено</i></span></button>
            <button className="tile" onClick={() => p.go('mods')}><span className="ti">{Icon.sun}</span><span><b>{shader ? shader.name : 'Выключен'}</b><i>шейдер</i></span></button>
            <button className="tile" onClick={() => p.go('worlds')}><span className="ti">{Icon.worlds}</span><span><b>{worlds.length}</b><i>{worlds.length === 1 ? 'мир' : worlds.length > 1 && worlds.length < 5 ? 'мира' : 'миров'}</i></span></button>
            <button className="tile" onClick={() => p.go('settings')}><span className="ti">{Icon.clock}</span><span><b>{played ? duration(played) : '0 мин'}</b><i>наиграно</i></span></button>
          </div>

          {worlds.length > 0 && (
            <>
              <div className="cap">Недавние миры</div>
              <div className="recent">
                {worlds.slice(0, 3).map((w) => (
                  <button key={w.folder} className="wcard" onClick={() => p.onPlay(w.folder)} disabled={busy || running} title={`Играть: ${w.name}`}>
                    {w.icon ? <img src={w.icon} alt="" /> : <span className="ph">{Icon.cube}</span>}
                    <span style={{ minWidth: 0 }}><div className="n">{w.name}</div><div className="m">{MODE[w.mode]} · {timeAgo(w.lastPlayed)}</div></span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="figure" ref={figRef}>
          {skin && <Figure skin={skin.data} model={model} width={fig.w} height={fig.h} rotate={false} />}
          <button className="btn skinbtn" onClick={() => p.go('skins')}>{Icon.skins}Сменить скин<span className="faint">{skin?.name}</span></button>
        </div>
      </div>

      <div className="bar">
        <button className="barpick" onClick={() => setMenu(menu === 'nick' ? null : 'nick')} disabled={running} aria-haspopup="listbox">
          {skin ? <FlatHead src={skin.data} size={38} /> : <span className="ph" style={{ width: 38, height: 38 }} />}
          <span className="bp-t"><span className="lbl">Ник</span><span className="val">{settings.nick}</span></span>
          {Icon.chevron}
        </button>
        <button className="barpick" onClick={() => setMenu(menu === 'world' ? null : 'world')} disabled={running} aria-haspopup="listbox">
          {world?.icon ? <img src={world.icon} alt="" /> : <span className="ph" style={{ width: 38, height: 38, borderRadius: 8 }}>{Icon.cube}</span>}
          <span className="bp-t"><span className="lbl">Куда заходим</span><span className="val">{world ? world.name : 'Главное меню'}</span></span>
          {Icon.chevron}
        </button>
        <div className="grow">
          {setting && <div className="setup"><div className="setup-t">{STAGE[progress!.stage]}{pct != null ? ` · ${pct}%` : '…'} <span className="faint">{progress!.message}</span></div><div className="track"><div style={{ width: `${pct ?? 5}%` }} /></div></div>}
          {!setting && p.setupError && <div className="setup err">Игру не удалось подготовить: {p.setupError}</div>}
        </div>
        <button className="play" onClick={() => p.onPlay(target)} disabled={busy || running}>
          {label}<small>{sub}</small>
          {setting && busy && <span className="pbar" style={{ width: `${pct ?? 6}%` }} />}
        </button>

        {menu === 'nick' && <NickMenu settings={settings} onPick={async (n) => { await p.onNick(n); setMenu(null); }} onForget={p.onForgetNick} />}
        {menu === 'world' && (
          <div className="menu up" style={{ left: 268 }} role="listbox">
            <button className={target === null ? 'on' : ''} onClick={() => { setTarget(null); setMenu(null); }}>
              <span className="ph">{Icon.cube}</span><span><b>Главное меню</b><div className="faint" style={{ fontSize: 12 }}>Выбрать мир или сервер в игре</div></span>
            </button>
            {worlds.map((w) => (
              <button key={w.folder} className={target === w.folder ? 'on' : ''} onClick={() => { setTarget(w.folder); setMenu(null); }}>
                {w.icon ? <img src={w.icon} alt="" /> : <span className="ph">{Icon.cube}</span>}
                <span style={{ minWidth: 0 }}><b>{w.name}</b><div className="faint" style={{ fontSize: 12 }}>{MODE[w.mode]} · {timeAgo(w.lastPlayed)}</div></span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NickMenu({ settings, onPick, onForget }: { settings: SettingsView; onPick: (n: string) => Promise<void>; onForget: (n: string) => void }) {
  const [own, setOwn] = useState('');
  const ok = NICK.test(own);
  const row = (n: string, mine: boolean) => (
    <div key={n} className="nickrow">
      <button className={settings.nick === n ? 'on' : ''} onClick={() => onPick(n)}><span className="nk">{n}</span>{settings.nick === n && <span className="badge gold">выбран</span>}</button>
      {mine && <button className="btn ghost iconbtn" aria-label={`Забыть ${n}`} onClick={() => onForget(n)}>{Icon.close}</button>}
    </div>
  );
  return (
    <div className="menu up nickmenu" style={{ left: 14 }} role="listbox">
      <div className="mcap">Готовые ники</div>
      {settings.nickPresets.map((n) => row(n, false))}
      {settings.nicks.length > 0 && <div className="mcap">Мои ники</div>}
      {settings.nicks.map((n) => row(n, true))}
      <div className="own">
        <input className={`input${own && !ok ? ' bad' : ''}`} value={own} maxLength={16} placeholder="Свой ник" aria-label="Свой ник"
          onChange={(e) => setOwn(e.target.value.replace(/\s/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter' && ok) void onPick(own); }} />
        <button className="btn gold sm" disabled={!ok} onClick={() => onPick(own)}>OK</button>
      </div>
      <div className={`faint${own && !ok ? ' errt' : ''}`} style={{ fontSize: 12, padding: '0 10px 6px' }}>Латиница, цифры и _, от 3 до 16</div>
    </div>
  );
}
