// Contas da animação quadro a quadro: tempo, intervalo, câmera. Sem tela e sem banco, para poder testar sozinho.
// "Tique" = uma exposição (1 / fps). Um quadro com hold 3 dura 3 tiques.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const EASE = { suave: ['Suave (começa e termina devagar)', (t) => t * t * (3 - 2 * t)], acelera: ['Acelera (caindo, saindo)', (t) => t * t], freia: ['Freia (chegando)', (t) => 1 - (1 - t) ** 2], igual: ['Sempre igual (robô, trem)', (t) => t], passa: ['Passa do ponto e volta', (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2], quica: ['Quica no final', (t) => { const n = 7.5625, d = 2.75; return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + 0.75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + 0.9375 : n * (t -= 2.625 / d) * t + 0.984375; }] };
export const MARKS = { key: ['Pose-chave', '#c81f42'], ext: ['Extremo', '#ff9b54'], pas: ['Passagem', '#57b894'], mid: ['Intermediário', '#5b9be0'] };
export const ASPECTS = { '': 'Igual à folha', '16:9': '16:9 (YouTube)', '9:16': '9:16 (Shorts, TikTok)', '1:1': '1:1 (quadrado)', '4:5': '4:5 (Instagram)', '4:3': '4:3 (TV antiga)', '21:9': '21:9 (cinema)' };

export const startOf = (work, i) => { let t = 0; for (let k = 0; k < i; k++) t += work.frames[k].hold; return t; };
export const ticks = (work) => startOf(work, work.frames.length);
export function frameAt(work, tick) { let t = 0; for (let i = 0; i < work.frames.length; i++) { t += work.frames[i].hold; if (tick < t) return i; } return work.frames.length - 1; }
// Intervalo de reprodução: work.range guarda os ids dos quadros, para continuar certo quando a ordem muda.
export function rangeOf(work) {
  const at = (id) => work.frames.findIndex((f) => f.id === id); let a = at(work.range?.a), b = at(work.range?.b); if (a < 0) a = 0; if (b < 0) b = work.frames.length - 1; return a <= b ? [a, b] : [b, a];
}

// ---------- câmera ----------
// Posição em fração da folha (0 a 1), zoom (1 = a moldura inteira), giro em radianos.
export const CAM0 = { x: 0.5, y: 0.5, z: 1, r: 0 };
export function camBox(work) { // moldura com zoom 1, em pixels da folha
  const m = /^(\d+):(\d+)$/.exec(work.cam?.aspect || ''), a = m ? m[1] / m[2] : work.w / work.h, w = Math.min(work.w, work.h * a); return { w, h: w / a };
}
export function camAt(work, tick) {
  const K = work.cam?.keys || {}, l = []; let t = 0; for (const f of work.frames) { if (K[f.id]) l.push([t, K[f.id]]); t += f.hold; }
  if (!l.length) return { ...CAM0 }; if (tick <= l[0][0]) return { ...CAM0, ...l[0][1] };
  for (let i = 1; i < l.length; i++) if (tick < l[i][0]) {
    const [t0, a] = l[i - 1], [t1, b] = l[i], k = (EASE[a.e] || EASE.suave)[1]((tick - t0) / (t1 - t0)), m = (n) => a[n] + (b[n] - a[n]) * k; return { x: m('x'), y: m('y'), z: clamp(a.z * (b.z / a.z) ** k, 0.05, 50), r: m('r'), e: a.e };
  }
  return { ...CAM0, ...l.at(-1)[1] };
}
export const camMoves = (work) => !!work.cam?.on && work.frames.filter((f) => work.cam.keys?.[f.id]).length > 1;
// Pinta src (a folha inteira, em qualquer tamanho) como a câmera vê, ocupando w x h.
export function shoot(g, src, work, tick, w, h, paper = true) {
  g.save(); if (paper && work.paper !== 'none') { g.fillStyle = work.paper; g.fillRect(0, 0, w, h); }
  if (!work.cam?.on) { g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); g.restore(); return; }
  const c = camAt(work, tick), k = w / camBox(work).w * c.z; g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.imageSmoothingQuality = 'high';
  g.translate(w / 2, h / 2); g.rotate(-c.r); g.scale(k, k); g.translate(-c.x * work.w, -c.y * work.h); g.drawImage(src, 0, 0, work.w, work.h); g.restore();
}
// Tamanho final do vídeo: lado menor pedido, sempre par.
export function outSize(work, short) { const b = work.cam?.on ? camBox(work) : work, k = Math.min(1, short / Math.min(b.w, b.h)), e = (v) => Math.max(2, Math.round(v * k / 2) * 2); return { w: e(b.w), h: e(b.h) }; }

// ---------- edição da sequência ----------
export function moveFrames(frames, ids, to) { // leva os escolhidos para antes da posição `to` (contada na lista atual)
  const S = new Set(ids), pick = frames.filter((f) => S.has(f.id)), before = frames.slice(0, to).filter((f) => !S.has(f.id)), after = frames.slice(to).filter((f) => !S.has(f.id)); return [...before, ...pick, ...after];
}
// Trecho de uma faixa de áudio que toca entre from e to (segundos da animação): { when, off, dur } ou null.
export function voice(tr, length, from, to = Infinity) {
  const a = tr.in || 0, b = Math.min(length, tr.out ?? length), s = Math.max(tr.at, from), e = Math.min(tr.at + b - a, to); return e - s > 0.001 ? { when: s - from, off: a + s - tr.at, dur: e - s } : null;
}
export const heard = (tracks = []) => { const solo = tracks.some((t) => t.solo); return tracks.filter((t) => !t.mute && (!solo || t.solo)); };
