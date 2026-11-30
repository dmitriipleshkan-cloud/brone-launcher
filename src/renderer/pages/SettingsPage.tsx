import { useEffect, useState } from 'react';
import { api, duration, timeAgo, type Settings, type Stats } from '../api.ts';
import { Icon, Toggle } from '../ui.tsx';

// Credits photos: any image dropped into src/renderer/assets/credits/ is bundled and shown, in file name order.
const PHOTOS = Object.entries(import.meta.glob('../assets/credits/*.{jpg,jpeg,png,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>)
  .sort(([a], [b]) => a.localeCompare(b)).map(([, url]) => url);

const DAY = 86400_000;
const WEEKDAY = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export function SettingsPage({ settings, save }: { settings: Settings; save: (p: Partial<Settings>) => Promise<void> }) {
  const [info, setInfo] = useState<{ version: string; dataDir: string } | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => { void api.info().then(setInfo); void api.stats().then(setStats); }, []);

  // the last 14 days, oldest first
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * DAY);
    const key = d.toISOString().slice(0, 10);
    return { key, ms: stats?.days[key] || 0, label: WEEKDAY[d.getDay()], today: i === 13 };
  });
  const peak = Math.max(...days.map((d) => d.ms), 1);
  const week = days.slice(7).reduce((s, d) => s + d.ms, 0);

  return (
    <div className="page">
      <div className="page-head"><div><h1>Настройки</h1><div className="sub">Лаунчер и твоя статистика. Настройки графики и звука — в самой игре.</div></div></div>
      <div className="form">
        <div className="section first">{Icon.clock}Статистика</div>
        <div className="card stats">
          <div className="nums">
            <div><b>{stats ? duration(stats.totalMs) : '—'}</b><span>наиграно всего</span></div>
            <div><b>{stats ? duration(week) : '—'}</b><span>за неделю</span></div>
            <div><b>{stats?.sessions ?? '—'}</b><span>{stats && stats.sessions % 10 === 1 && stats.sessions % 100 !== 11 ? 'запуск' : 'запусков'}</span></div>
            <div><b>{stats?.longestMs ? duration(stats.longestMs) : '—'}</b><span>самая долгая игра</span></div>
          </div>
          <div className="chart" aria-label="Время в игре за 14 дней">
            {days.map((d) => (
              <div key={d.key} className={`col${d.today ? ' today' : ''}`} title={`${new Date(d.key).toLocaleDateString('ru')}: ${d.ms ? duration(d.ms) : 'не играл'}`}>
                <div className="barv"><div style={{ height: `${d.ms ? Math.max(6, (d.ms / peak) * 100) : 0}%` }} /></div>
                <span>{d.label}</span>
              </div>
            ))}
          </div>
          <div className="faint chart-cap">{stats?.lastPlayed ? `Последняя игра — ${timeAgo(stats.lastPlayed)}` : 'Сыграй — и здесь появится твоё время в игре'}</div>
        </div>

        <div className="section">{Icon.settings}Лаунчер</div>
        <div className="card">
          <div className="field">
            <div className="l"><b>Прятать лаунчер во время игры</b><span>Вернётся сам, когда закроешь игру</span></div>
            <Toggle on={settings.closeOnLaunch} onChange={(v) => save({ closeOnLaunch: v })} label="Прятать лаунчер" />
          </div>
          <div className="field">
            <div className="l"><b>Папка лаунчера</b><span className="path">{info?.dataDir}</span></div>
            <button className="btn ghost" onClick={() => api.openDataDir()}>{Icon.folder}Открыть</button>
          </div>
          <div className="field">
            <div className="l"><b>Лог последней игры</b><span>Пригодится, если игра вылетела</span></div>
            <button className="btn ghost" onClick={() => api.openLog()}>Открыть</button>
          </div>
          <div className="field">
            <div className="l"><b>Версия</b><span>Броне-лаунчер {info?.version} · обновляется сам</span></div>
          </div>
        </div>

        <div className="credits">
          <div className="section">Создатели</div>
          {PHOTOS.length > 0 && <div className="photos">{PHOTOS.map((src) => <img key={src} src={src} alt="" loading="lazy" />)}</div>}
          <div className="names">
            <div><b>Александр Сергиенко</b><span>ничего не делал</span></div>
            <div><b>Крутые пацаны</b><span>моральная поддержка</span></div>
          </div>
          <div className="faint legal">Игра: Horizon — Minecraft Java Edition на Rust (open source, MIT). Моды, шейдеры и ресурс-паки — их авторов (horizonmc.info, Modrinth). Minecraft — товарный знак Mojang и Microsoft; лаунчер с ними не связан.</div>
        </div>
      </div>
    </div>
  );
}
