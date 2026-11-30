import { useEffect, useState } from 'react';
import { api, type Settings, type SkinView, type Model } from '../api.ts';
import { Figure, FlatSkin, Icon } from '../ui.tsx';

type Toast = (t: { kind?: 'ok' | 'err'; title: string; text?: string }) => void;

export function Skins({ settings, skins, reload, save, toast }: { settings: Settings; skins: SkinView[]; reload: () => void; save: (p: Partial<Settings>) => void; toast: Toast }) {
  const cur = skins.find((s) => s.id === settings.skinId) || skins.find((s) => s.builtin) || null;
  const model: Model = settings.skinModel || cur?.model || 'classic';
  // the figure follows the window height (not the card's, which grows with the figure)
  const calc = () => Math.max(240, Math.min(460, window.innerHeight - 330));
  const [h, setH] = useState(calc);
  useEffect(() => {
    const on = () => setH(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const pick = (s: SkinView) => save({ skinId: s.id, skinModel: null });
  const setModel = (m: Model) => {
    if (!cur) return;
    if (cur.builtin) save({ skinModel: m });
    else { void api.updateSkin(cur.id, { model: m }).then(reload); save({ skinModel: null }); }
  };
  const add = async () => {
    try {
      const s = await api.addSkin();
      if (s) { reload(); save({ skinId: s.id, skinModel: null }); toast({ kind: 'ok', title: 'Скин добавлен', text: 'Если руки выглядят толстыми, переключи на «Тонкие».' }); }
    } catch (e) { toast({ kind: 'err', title: 'Скин не подошёл', text: (e as Error).message }); }
  };
  const remove = async (s: SkinView) => {
    await api.removeSkin(s.id);
    if (settings.skinId === s.id) save({ skinId: null, skinModel: null });
    reload();
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Скины</h1><div className="sub">Скин видишь ты сам: в офлайн-режиме Horizon не передаёт его другим игрокам</div></div>
      </div>
      <div className="skins">
        <div className="card stage">
          {cur && <Figure skin={cur.data} model={model} width={280} height={h} walk />}
          <div className="nm">{cur?.name || '—'}</div>
          <div className="seg" role="radiogroup" aria-label="Руки">
            <button role="radio" aria-checked={model === 'classic'} className={model === 'classic' ? 'on' : ''} onClick={() => setModel('classic')}>Обычные руки</button>
            <button role="radio" aria-checked={model === 'slim'} className={model === 'slim' ? 'on' : ''} onClick={() => setModel('slim')}>Тонкие</button>
          </div>
          <div className="faint" style={{ fontSize: 12, marginTop: 12 }}>Покрути персонажа мышкой</div>
        </div>
        <div className="sgrid">
          {skins.map((s) => (
            <div key={s.id} className={`skin${cur?.id === s.id ? ' on' : ''}`} role="button" tabIndex={0} aria-pressed={cur?.id === s.id}
              onClick={() => pick(s)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') pick(s); }}>
              <FlatSkin src={s.data} model={cur?.id === s.id ? model : s.model} scale={3} />
              <span className="n">{s.name}</span>
              {!s.builtin && <button className="btn ghost iconbtn x danger" aria-label={`Удалить ${s.name}`} onClick={(e) => { e.stopPropagation(); void remove(s); }}>{Icon.trash}</button>}
            </div>
          ))}
          <button className="skin add" onClick={add}>{Icon.plus}<span className="n">Свой скин</span><span className="faint" style={{ fontSize: 11 }}>PNG 64×64</span></button>
        </div>
      </div>
    </div>
  );
}
