// Expressões: cada uma tem um parâmetro próprio (0..1) para malhas exclusivas dela, mais ajustes
// em outros parâmetros (somar, multiplicar ou substituir, como no formato .exp3.json).
import { clamp, rid, newParam } from './engine.js';

export const EASES = {
  suave: (t) => t * t * (3 - 2 * t), linear: (t) => t, entra: (t) => t * t, sai: (t) => 1 - (1 - t) ** 2, elastica: (t) => (t >= 1 ? 1 : 1 - Math.cos(t * Math.PI * 2.5) * (1 - t) ** 2),
};
export const EASE_NAMES = { suave: 'Suave', linear: 'Constante', entra: 'Começa devagar', sai: 'Termina devagar', elastica: 'Elástica' };

const S = (param, v, mode = 'set') => ({ param, v, mode });
// Biblioteca inicial: usa só os parâmetros padrão. A artista refina com malhas próprias depois.
export const LIBRARY = [
  ['Feliz', '😊', [S('ParamMouthForm', 0.8), S('ParamEyeLSmile', 0.5), S('ParamEyeRSmile', 0.5)]],
  ['Muito feliz', '😄', [S('ParamMouthForm', 1), S('ParamMouthOpenY', 0.5, 'add'), S('ParamEyeLSmile', 1), S('ParamEyeRSmile', 1), S('ParamCheek', 0.6)]],
  ['Alegre', '😁', [S('ParamMouthForm', 1), S('ParamBrowLY', 0.4), S('ParamBrowRY', 0.4)]],
  ['Triste', '🙁', [S('ParamMouthForm', -0.7), S('ParamBrowLAngle', -0.6), S('ParamBrowRAngle', -0.6), S('ParamEyeLOpen', 0.75, 'mul'), S('ParamEyeROpen', 0.75, 'mul')]],
  ['Muito triste', '😢', [S('ParamMouthForm', -1), S('ParamBrowLAngle', -1), S('ParamBrowRAngle', -1), S('ParamEyeLOpen', 0.55, 'mul'), S('ParamEyeROpen', 0.55, 'mul'), S('ParamEyeBallY', -0.5)]],
  ['Chorando', '😭', [S('ParamMouthForm', -1), S('ParamMouthOpenY', 0.4, 'add'), S('ParamBrowLAngle', -1), S('ParamBrowRAngle', -1), S('ParamEyeLOpen', 0.2, 'mul'), S('ParamEyeROpen', 0.2, 'mul')]],
  ['Irritado', '😠', [S('ParamMouthForm', -0.5), S('ParamBrowLAngle', 0.8), S('ParamBrowRAngle', 0.8), S('ParamBrowLY', -0.5), S('ParamBrowRY', -0.5)]],
  ['Furioso', '😡', [S('ParamMouthForm', -1), S('ParamMouthOpenY', 0.6, 'add'), S('ParamBrowLAngle', 1), S('ParamBrowRAngle', 1), S('ParamBrowLY', -1), S('ParamBrowRY', -1), S('ParamEyeLOpen', 0.8, 'mul'), S('ParamEyeROpen', 0.8, 'mul')]],
  ['Surpreso', '😮', [S('ParamMouthOpenY', 0.7, 'add'), S('ParamMouthForm', -0.2), S('ParamBrowLY', 1), S('ParamBrowRY', 1), S('ParamEyeBallForm', -0.5)]],
  ['Assustado', '😨', [S('ParamMouthOpenY', 0.5, 'add'), S('ParamMouthForm', -0.8), S('ParamBrowLY', 1), S('ParamBrowRY', 1), S('ParamBrowLAngle', -0.8), S('ParamBrowRAngle', -0.8), S('ParamEyeBallForm', -1)]],
  ['Envergonhado', '😳', [S('ParamCheek', 1), S('ParamMouthForm', 0.2), S('ParamEyeBallY', -0.6), S('ParamBrowLAngle', -0.4), S('ParamBrowRAngle', -0.4)]],
  ['Apaixonado', '😍', [S('ParamCheek', 0.8), S('ParamMouthForm', 1), S('ParamEyeLSmile', 0.6), S('ParamEyeRSmile', 0.6)]],
  ['Confuso', '😕', [S('ParamBrowLY', 0.7), S('ParamBrowRY', -0.5), S('ParamMouthForm', -0.3), S('ParamAngleZ', 8, 'add')]],
  ['Desconfiado', '🤨', [S('ParamEyeLOpen', 0.5, 'mul'), S('ParamEyeROpen', 0.5, 'mul'), S('ParamBrowLY', -0.4), S('ParamBrowRY', 0.4), S('ParamMouthForm', -0.3), S('ParamEyeBallX', 0.6)]],
  ['Sonolento', '😪', [S('ParamEyeLOpen', 0.35, 'mul'), S('ParamEyeROpen', 0.35, 'mul'), S('ParamBrowLY', -0.3), S('ParamBrowRY', -0.3), S('ParamAngleZ', -6, 'add')]],
  ['Piscando', '😉', [S('ParamEyeROpen', 0), S('ParamEyeRSmile', 1), S('ParamMouthForm', 0.8)]],
  ['Rindo', '😆', [S('ParamMouthForm', 1), S('ParamMouthOpenY', 0.8, 'add'), S('ParamEyeLOpen', 0), S('ParamEyeROpen', 0), S('ParamEyeLSmile', 1), S('ParamEyeRSmile', 1)]],
  ['Sorriso de olhos fechados', '☺️', [S('ParamMouthForm', 1), S('ParamEyeLOpen', 0), S('ParamEyeROpen', 0), S('ParamEyeLSmile', 1), S('ParamEyeRSmile', 1)]],
  ['Língua para fora', '😛', [S('ParamTongue', 1), S('ParamMouthOpenY', 0.4, 'add'), S('ParamMouthForm', 0.5)]],
];

// Partes do rosto que podem continuar com a câmera mesmo com a expressão ligada (e.track).
export const TRACK_GROUPS = {
  cabeca: ['Cabeça e corpo', /^Param(Angle|BodyAngle|Body)/],
  olhos: ['Olhos (abrir e piscar)', /^ParamEye[LR](Open|Smile)/],
  olhar: ['Olhar (pupilas)', /^ParamEyeBall/],
  sobrancelhas: ['Sobrancelhas', /^ParamBrow/],
  boca: ['Boca', /^Param(Mouth|Jaw|[AIUEO]$|Tongue)/],
};
export const tracked = (e, pid) => (e.track || []).some((g) => TRACK_GROUPS[g]?.[1].test(pid));

let n = 0;
// Cria a expressão e o parâmetro exclusivo dela (EXP_...). Devolve a expressão.
export function addExpression(model, name, icon = '🙂', set = []) {
  const base = 'EXP_' + (name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '') || 'Expr'); let pid = base;
  while (model.params.some((p) => p.id === pid)) pid = base + ++n;
  model.params.push({ ...newParam(pid, 'Expressão: ' + name, 0, 1, 0, 'expressões'), exp: true });
  const e = { id: 'e-' + rid(), name, icon, param: pid, set: set.map((s) => ({ ...s })), intensity: 1, fadeIn: 0.25, fadeOut: 0.3, ease: 'suave', key: '', priority: 0, hold: 0, sound: null, trigger: null, thumb: '', color: '#ffd23f' };
  model.expressions.push(e); return e;
}
export function duplicateExpression(model, e) {
  const c = addExpression(model, e.name + ' (cópia)', e.icon, e.set);
  Object.assign(c, { intensity: e.intensity, fadeIn: e.fadeIn, fadeOut: e.fadeOut, ease: e.ease, priority: e.priority, hold: e.hold, sound: e.sound, color: e.color });
  if (e.over) c.over = JSON.parse(JSON.stringify(e.over).replaceAll(JSON.stringify(e.param), JSON.stringify(c.param)));
  // copia as malhas exclusivas: chaves no parâmetro da original passam para o da cópia
  for (const o of [...model.meshes, ...model.deformers]) if (o.keys[e.param]) o.keys[c.param] = structuredClone(o.keys[e.param]);
  return c;
}
export function deleteExpression(model, e) {
  model.expressions = model.expressions.filter((x) => x !== e);
  model.params = model.params.filter((p) => p.id !== e.param);
  for (const o of [...model.meshes, ...model.deformers]) delete o.keys[e.param];
  for (const m of model.motions) m.events = (m.events || []).filter((v) => v.ref !== e.id);
}

// Estado ao vivo: quais expressões estão ligadas e com que força.
export class ExpressionState {
  constructor() { this.w = new Map(); this.queue = null; }
  // on(id, { hold: segundos (0 = fica), intensity }); toggle troca liga/desliga.
  on(e, o = {}) { const s = this.w.get(e.id) || { w: 0, t: 0, from: 0 }; s.target = 1; s.from = s.w; s.t = 0; const hold = o.hold ?? e.hold; s.until = hold ? performance.now() / 1000 + hold : 0; s.k = o.intensity ?? 1; this.w.set(e.id, s); }
  off(e) { const s = this.w.get(e.id); if (s && s.target) { s.target = 0; s.from = s.w; s.t = 0; } }
  toggle(e, o) { (this.active(e) ? this.off(e) : this.on(e, o)); }
  active(e) { return !!this.w.get(e.id)?.target; }
  clear() { for (const s of this.w.values()) { if (s.target) { s.target = 0; s.from = s.w; s.t = 0; } } this.queue = null; }
  weight(e) { return this.w.get(e.id)?.w || 0; }
  // Sequência: [{ id, dur }] uma depois da outra (Feliz -> Surpreso -> Triste ...).
  play(model, steps) { this.clear(); this.queue = { steps, i: -1, left: 0, model }; }
  update(model, dt) {
    const now = performance.now() / 1000;
    if (this.queue) {
      const q = this.queue; q.left -= dt;
      if (q.left <= 0) { const prev = q.steps[q.i]; if (prev) { const e = model.expressions.find((x) => x.id === prev.id); if (e) this.off(e); } q.i++; const st = q.steps[q.i]; if (!st) this.queue = null; else { const e = model.expressions.find((x) => x.id === st.id); if (e) this.on(e, { intensity: st.intensity }); q.left = st.dur || 1.5; } }
    }
    for (const e of model.expressions) {
      const s = this.w.get(e.id); if (!s) continue;
      if (s.target && s.until && now > s.until) { s.target = 0; s.from = s.w; s.t = 0; }
      const dur = s.target ? e.fadeIn : e.fadeOut; s.t += dt; const k = dur > 0 ? clamp(s.t / dur, 0, 1) : 1, ease = EASES[e.ease] || EASES.suave;
      s.w = s.from + (s.target - s.from) * ease(k);
      if (!s.target && k >= 1) this.w.delete(e.id);
    }
  }
  // Aplica nos valores (no lugar). Ordem: prioridade baixa primeiro; "substituir" das altas vence.
  // opt.live: a câmera está vendo o rosto (as partes em e.track ficam com ela); opt.k: força geral.
  apply(model, params, values, opt = {}) {
    const list = model.expressions.filter((e) => this.w.has(e.id)).sort((a, b) => (a.priority || 0) - (b.priority || 0));
    for (const e of list) {
      const s = this.w.get(e.id), w = clamp(s.w * (e.intensity ?? 1) * (s.k ?? 1) * (opt.k ?? 1), 0, 2);
      values[e.param] = clamp(Math.max(values[e.param] ?? 0, w), 0, 1);
      for (const st of e.set) {
        const p = params.get(st.param); if (!p || (opt.live && tracked(e, st.param))) continue; const v = values[st.param] ?? p.def;
        const out = st.mode === 'add' ? v + st.v * w : st.mode === 'mul' ? v * (1 + (st.v - 1) * w) : v + (st.v - v) * Math.min(1, w);
        values[st.param] = clamp(out, p.min, p.max);
      }
    }
  }
}
