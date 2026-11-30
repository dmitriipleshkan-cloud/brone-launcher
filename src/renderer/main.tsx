import './styles.css';
import { StrictMode, useCallback, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { api, type ContentItem, type GameExit, type Settings, type SettingsView, type SetupProgress, type SkinView, type UpdateStatus, type World } from './api.ts';
import { FlatHead, Icon } from './ui.tsx';
import { Home } from './pages/Home.tsx';
import { Worlds } from './pages/Worlds.tsx';
import { Content } from './pages/Content.tsx';
import { Skins } from './pages/Skins.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import iconUrl from '../../build/icon.png';

type Page = 'home' | 'worlds' | 'mods' | 'skins' | 'settings';
type Toast = { id: number; kind?: 'ok' | 'err'; title: string; text?: string; action?: { label: string; run: () => void } };

const NAV: { id: Page; label: string; icon: ReactNode }[] = [
  { id: 'home', label: 'Играть', icon: Icon.play },
  { id: 'worlds', label: 'Миры', icon: Icon.worlds },
  { id: 'mods', label: 'Моды', icon: Icon.mods },
  { id: 'skins', label: 'Скины', icon: Icon.skins },
  { id: 'settings', label: 'Настройки', icon: Icon.settings },
];

function App() {
  const [page, setPage] = useState<Page>('home');
  const [settings, setSettings] = useState<SettingsView | null>(null);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [skins, setSkins] = useState<SkinView[]>([]);
  const [content, setContent] = useState<ContentItem[]>([]);
  const [progress, setProgress] = useState<SetupProgress | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [panorama, setPanorama] = useState<string[] | null>(null);
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [version, setVersion] = useState('');
  const [splash, setSplash] = useState<'on' | 'out' | 'off'>('on');
  const [launched, setLaunched] = useState<{ world: string | null } | null>(null);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setToasts((xs) => [...xs.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((xs) => xs.filter((x) => x.id !== id)), t.kind === 'err' ? 9000 : 4500);
  }, []);
  const loadWorlds = useCallback(() => api.worlds().then(setWorlds).catch(() => {}), []);
  const loadSkins = useCallback(() => api.skins().then(setSkins).catch(() => {}), []);
  const loadContent = useCallback(() => api.content().then(setContent).catch(() => {}), []);
  const save = useCallback(async (p: Partial<Settings>) => {
    try { setSettings(await api.saveSettings(p)); } catch (e) { toast({ kind: 'err', title: 'Не сохранилось', text: (e as Error).message }); }
  }, [toast]);

  useEffect(() => {
    // the splash stays at least ~1.2 s (so it reads as intended, not a flicker), then fades out
    const t0 = Date.now();
    void Promise.all([api.settings().then(setSettings), api.skins().then(setSkins)]).finally(() => {
      setTimeout(() => { setSplash('out'); setTimeout(() => setSplash('off'), 450); }, Math.max(0, 1200 - (Date.now() - t0)));
    });
    void api.info().then((i) => setVersion(i.version));
    void loadWorlds(); void loadContent();
    void api.panorama().then(setPanorama);
    void api.status().then((s) => setRunning(s.running));
    const offs = [
      api.on('setup:progress', (p: SetupProgress) => { setProgress(p.stage === 'ready' ? null : p); setSetupError(null); }),
      api.on('setup:error', (e: { message: string }) => { setProgress(null); setSetupError(e.message); }),
      api.on('game:ready', () => { setProgress(null); setSetupError(null); void api.panorama().then(setPanorama); }),
      api.on('update:status', (u: UpdateStatus) => setUpdate(u)),
      api.on('game:exit', (e: GameExit) => {
        setRunning(false);
        void loadWorlds();
        if (e.crashed) toast({ kind: 'err', title: 'Игра вылетела', text: e.hint || 'Причину можно посмотреть в логе игры.', action: { label: 'Открыть лог', run: () => void api.openLog() } });
      }),
    ];
    return () => offs.forEach((o) => o());
  }, [loadWorlds, loadSkins, loadContent, toast]);
  useEffect(() => { if (page === 'home') void loadContent(); }, [page, loadContent]);

  const play = async (world: string | null) => {
    setBusy(true);
    setLaunched({ world });
    try {
      await api.launch({ world });
      setRunning(true);
      setTimeout(() => setLaunched(null), 4200); // the launcher hides itself after ~3.5 s
    } catch (e) {
      setLaunched(null);
      toast({ kind: 'err', title: 'Не удалось запустить', text: (e as Error).message });
    } finally { setBusy(false); }
  };

  if (!settings) return <div className="app"><Splash state="on" /></div>;
  const skin = skins.find((s) => s.id === settings.skinId) || skins.find((s) => s.builtin) || skins[0] || null;

  return (
    <div className="app">
      <header className="titlebar">
        <div className="brand"><img src={iconUrl} alt="" />БРОНЕ-ЛАУНЧЕР</div>
        <div className="grow" />
        <button className="winbtn" aria-label="Свернуть" onClick={() => api.minimize()}>{Icon.min}</button>
        <button className="winbtn close" aria-label="Закрыть" onClick={() => api.close()}>{Icon.close}</button>
      </header>
      <nav className="sidebar" aria-label="Разделы">
        {NAV.map((n) => (
          <button key={n.id} className={`nav${page === n.id ? ' on' : ''}`} aria-current={page === n.id ? 'page' : undefined} onClick={() => setPage(n.id)}>{n.icon}{n.label}</button>
        ))}
        <div className="spacer" />
        <div className="ver">v{version}</div>
      </nav>
      <main className="main">
        {page === 'home' && (
          <Home settings={settings} skin={skin} worlds={worlds} content={content} progress={progress} setupError={setupError} running={running} busy={busy}
            panorama={panorama} onPlay={play} go={setPage}
            onNick={(nick) => save({ nick })}
            onForgetNick={(nick) => { void api.forgetNick(nick).then(() => api.settings()).then(setSettings); }} />
        )}
        {page === 'worlds' && <Worlds worlds={worlds} reload={loadWorlds} onPlay={(w) => { setPage('home'); void play(w); }} busy={busy || running} toast={toast} />}
        {page === 'mods' && <Content toast={toast} />}
        {page === 'skins' && <Skins settings={settings} skins={skins} reload={loadSkins} save={save} toast={toast} />}
        {page === 'settings' && <SettingsPage settings={settings} save={save} />}

        {update && update.state === 'ready' && (
          <div className="banner" role="status">{Icon.update}Готово обновление {update.version}<button className="btn gold sm" onClick={() => api.installUpdate()}>Обновить</button></div>
        )}
        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast${t.kind ? ` ${t.kind}` : ''}`}>
              <b>{t.title}</b>{t.text && <span className="muted">{t.text}</span>}
              {t.action && <div className="act"><button className="btn sm" onClick={t.action.run}>{t.action.label}</button></div>}
            </div>
          ))}
        </div>
      </main>
      {launched && !(progress && progress.stage !== 'ready') && <LaunchScreen nick={settings.nick} world={worlds.find((w) => w.folder === launched.world)?.name ?? null} skin={skin} started={running} />}
      {splash !== 'off' && <Splash state={splash} />}
    </div>
  );
}

function Splash({ state }: { state: 'on' | 'out' }) {
  return (
    <div className={`splash${state === 'out' ? ' out' : ''}`} aria-hidden>
      <div className="logo"><img src={iconUrl} alt="" /></div>
      <div className="word">{[...'БРОНЕ-ЛАУНЧЕР'].map((c, i) => <span key={i} style={{ animationDelay: `${150 + i * 35}ms` }}>{c}</span>)}</div>
      <div className="sweep" />
    </div>
  );
}

function LaunchScreen({ nick, world, skin, started }: { nick: string; world: string | null; skin: SkinView | null; started: boolean }) {
  return (
    <div className="launch" role="status">
      <div className="cubes" aria-hidden>{[0, 1, 2].map((i) => <i key={i} style={{ animationDelay: `${i * 0.16}s` }} />)}</div>
      <h2>{started ? 'Открываю окно игры' : 'Запускаю Minecraft'}</h2>
      <p>{skin ? <FlatHead src={skin.data} size={22} /> : null}<b>{nick}</b>{world ? <> заходит в «{world}»</> : <> идёт в главное меню</>}</p>
      <div className="lbar"><div /></div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
