import { useEffect, useState } from 'react';
import { api, MODE, size, timeAgo, type Backup, type World } from '../api.ts';
import { Icon, Modal } from '../ui.tsx';

type Toast = (t: { kind?: 'ok' | 'err'; title: string; text?: string }) => void;

export function Worlds({ worlds, reload, onPlay, busy, toast }: { worlds: World[]; reload: () => void; onPlay: (w: string) => void; busy: boolean; toast: Toast }) {
  const [backups, setBackups] = useState<Backup[]>([]);
  const [working, setWorking] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<World | null>(null);
  const loadBackups = () => api.backups().then(setBackups).catch(() => setBackups([]));
  useEffect(() => { void loadBackups(); }, []);

  const backup = async (w: World) => {
    setWorking(w.folder);
    try { const b = await api.backup(w.folder); toast({ kind: 'ok', title: `Копия «${w.name}» сохранена`, text: size(b.size) }); void loadBackups(); }
    catch (e) { toast({ kind: 'err', title: 'Копия не сохранилась', text: (e as Error).message }); }
    setWorking(null);
  };
  const restore = async (b: Backup) => {
    setWorking(b.file);
    try { const name = await api.restore(b.file); toast({ kind: 'ok', title: 'Мир восстановлен', text: `Папка «${name}»` }); reload(); }
    catch (e) { toast({ kind: 'err', title: 'Не восстановилось', text: (e as Error).message }); }
    setWorking(null);
  };
  const del = async (w: World) => {
    setConfirm(null);
    try { await api.deleteWorld(w.folder); toast({ title: `«${w.name}» — в Корзине`, text: 'Вернуть можно из Корзины Windows.' }); reload(); }
    catch (e) { toast({ kind: 'err', title: 'Не удалилось', text: (e as Error).message }); }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Миры</h1><div className="sub">Одиночные миры и их резервные копии</div></div>
        <div className="grow" />
        <button className="btn ghost" onClick={() => api.openSaves()}>{Icon.folder}Папка миров</button>
      </div>

      {worlds.length === 0 ? (
        <div className="empty"><b>Миров пока нет</b>Создай мир в игре: нажми «Играть» и выбери «Одиночная игра».</div>
      ) : (
        <div className="wgrid">
          {worlds.map((w) => (
            <div key={w.folder} className="card world">
              <div className="shot" style={{ backgroundImage: w.icon ? `url(${w.icon})` : undefined }}>
                <span className={`badge${w.mode === 'hardcore' ? ' red' : ''}`}>{MODE[w.mode]}{w.cheats ? ' · читы' : ''}</span>
              </div>
              <div className="info">
                <div className="n" title={w.name}>{w.name}</div>
                <div className="m">{timeAgo(w.lastPlayed)} · {size(w.size)}{w.name !== w.folder ? ` · ${w.folder}` : ''}</div>
              </div>
              <div className="acts">
                <button className="btn gold sm" onClick={() => onPlay(w.folder)} disabled={busy || w.locked}>{Icon.play}{w.locked ? 'Открыт в игре' : 'Играть'}</button>
                <button className="btn sm iconbtn" title="Сделать копию" aria-label={`Копия ${w.name}`} onClick={() => backup(w)} disabled={working === w.folder}>{Icon.save}</button>
                <button className="btn sm iconbtn danger" title="Удалить" aria-label={`Удалить ${w.name}`} onClick={() => setConfirm(w)} disabled={w.locked}>{Icon.trash}</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="section">Резервные копии</div>
      {backups.length === 0 ? (
        <div className="faint">Копий пока нет. Кнопка {'⤓'} на карточке мира сохраняет его целиком в zip.</div>
      ) : (
        <div className="card">
          {backups.map((b) => (
            <div key={b.file} className="row">
              <div className="txt"><div className="t">{b.world}</div><div className="d">{new Date(b.createdAt).toLocaleString('ru')} · {size(b.size)}</div></div>
              <button className="btn sm" onClick={() => restore(b)} disabled={working === b.file}>{Icon.restore}Восстановить</button>
            </div>
          ))}
        </div>
      )}

      {confirm && (
        <Modal onClose={() => setConfirm(null)}>
          <h2>Удалить «{confirm.name}»?</h2>
          <p>Мир уйдёт в Корзину Windows, оттуда его можно вернуть. Чтобы не рисковать, сначала сделай копию.</p>
          <div className="foot">
            <button className="btn ghost" onClick={() => setConfirm(null)}>Отмена</button>
            <button className="btn danger" onClick={() => del(confirm)}>{Icon.trash}Удалить</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
