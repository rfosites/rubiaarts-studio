// Cria o trabalho de treino de uma aula, com a figura como guia travado.
import { AULAS } from './aulas.js';
import { FIGS, drawFig } from './figs.js';
import { Doc, newWork, newLayer } from './engine.js';
import { db } from './db.js';
export async function practice(id) {
  const a = AULAS.find((x) => x.id === id), T = a?.treino; if (!T?.fig) return null;
  const guide = newLayer('Guia da aula', { opacity: 0.28, locked: true }), w = newWork({ type: T.anim ? 'anim' : 'draw', name: 'Treino: ' + a.t, w: T.anim ? 960 : 1440, h: T.anim ? 640 : 960, fps: T.anim ? Math.max(6, Math.min(12, Math.round(T.anim / FIGS[T.fig].dur))) : 12, layers: [guide, newLayer('Esboço'), newLayer('Linha')] });
  if (T.anim) w.frames = Array.from({ length: T.anim }, (_, i) => ({ id: 'q' + i + Math.random().toString(36).slice(2, 6), hold: 1 }));
  const d = new Doc(w); w.frames.forEach((_, f) => { const k = d.key(f, 0); drawFig(d.own(k).getContext('2d'), T.fig, T.anim ? f / T.anim * FIGS[T.fig].dur : 0.8, w.w, w.h, false); d.touch(k); }); await d.flush(); await db.put('works', w); return w;
}
