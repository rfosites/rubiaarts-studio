// Motor de rigging 2D: modelo, parâmetros, keyforms, deformadores (warp e rotação), IK e avaliação.
// Sem DOM: roda igual no editor, no Estúdio VTuber e nos testes.
//
// Coordenadas: tudo em pixels do "espaço do modelo" (o tamanho da arte original, origem no canto superior esquerdo).
// Cada objeto (malha ou deformador) guarda a forma de repouso e, por parâmetro, uma lista de keyforms.
// Keyforms são DIFERENÇAS em relação ao repouso e somam entre parâmetros diferentes (como os
// "blend shapes"); dentro de um mesmo parâmetro, interpolam em linha reta entre as chaves vizinhas.
// O valor padrão de cada parâmetro é sempre uma chave implícita com diferença zero.

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const rid = () => Math.random().toString(36).slice(2, 10);

// Parâmetros padrão. Os IDs seguem os nomes usados pela comunidade Live2D, para exportar movimentos e expressões.
export const STD_PARAMS = [
  ['ParamAngleX', 'Cabeça: virar', -30, 30, 0, 'cabeça'], ['ParamAngleY', 'Cabeça: subir e descer', -30, 30, 0, 'cabeça'], ['ParamAngleZ', 'Cabeça: inclinar', -30, 30, 0, 'cabeça'],
  ['ParamEyeLOpen', 'Olho esquerdo: abrir', 0, 1, 1, 'olhos'], ['ParamEyeLSmile', 'Olho esquerdo: sorriso', 0, 1, 0, 'olhos'], ['ParamEyeROpen', 'Olho direito: abrir', 0, 1, 1, 'olhos'], ['ParamEyeRSmile', 'Olho direito: sorriso', 0, 1, 0, 'olhos'],
  ['ParamEyeBallX', 'Pupilas: lado', -1, 1, 0, 'olhos'], ['ParamEyeBallY', 'Pupilas: cima e baixo', -1, 1, 0, 'olhos'], ['ParamEyeBallForm', 'Pupilas: tamanho', -1, 1, 0, 'olhos'],
  ['ParamBrowLY', 'Sobrancelha esq.: altura', -1, 1, 0, 'sobrancelhas'], ['ParamBrowRY', 'Sobrancelha dir.: altura', -1, 1, 0, 'sobrancelhas'], ['ParamBrowLAngle', 'Sobrancelha esq.: ângulo', -1, 1, 0, 'sobrancelhas'], ['ParamBrowRAngle', 'Sobrancelha dir.: ângulo', -1, 1, 0, 'sobrancelhas'], ['ParamBrowLForm', 'Sobrancelha esq.: forma', -1, 1, 0, 'sobrancelhas'], ['ParamBrowRForm', 'Sobrancelha dir.: forma', -1, 1, 0, 'sobrancelhas'],
  ['ParamMouthForm', 'Boca: triste a sorriso', -1, 1, 0, 'boca'], ['ParamMouthOpenY', 'Boca: abrir', 0, 1, 0, 'boca'], ['ParamJawOpen', 'Mandíbula', 0, 1, 0, 'boca'],
  ['ParamA', 'Fonema A', 0, 1, 0, 'boca'], ['ParamI', 'Fonema I', 0, 1, 0, 'boca'], ['ParamU', 'Fonema U', 0, 1, 0, 'boca'], ['ParamE', 'Fonema E', 0, 1, 0, 'boca'], ['ParamO', 'Fonema O', 0, 1, 0, 'boca'], ['ParamTongue', 'Língua para fora', 0, 1, 0, 'boca'],
  ['ParamCheek', 'Bochechas coradas', 0, 1, 0, 'rosto'],
  ['ParamBodyAngleX', 'Corpo: virar', -10, 10, 0, 'corpo'], ['ParamBodyAngleY', 'Corpo: frente e trás', -10, 10, 0, 'corpo'], ['ParamBodyAngleZ', 'Corpo: inclinar', -10, 10, 0, 'corpo'], ['ParamBreath', 'Respiração', 0, 1, 0, 'corpo'],
  ['ParamHairFront', 'Cabelo da frente: balanço', -1, 1, 0, 'física'], ['ParamHairSide', 'Cabelo do lado: balanço', -1, 1, 0, 'física'], ['ParamHairBack', 'Cabelo de trás: balanço', -1, 1, 0, 'física'],
];
export const newParam = (id, name, min = -1, max = 1, def = 0, group = 'meus') => ({ id, name, min, max, def, group });

export function newModel(name = 'Minha personagem', w = 1000, h = 1500) {
  return {
    id: Date.now().toString(36) + rid().slice(0, 4), kind: 'rig', version: 1, name, w, h, created: Date.now(), updated: Date.now(), thumb: '',
    params: STD_PARAMS.map((p) => newParam(...p)),
    parts: [{ id: 'p-root', name: 'Personagem', parent: null, visible: true, opacity: 1, open: true }],
    textures: [], // { id, name, x, y, w, h }: posição da imagem no modelo; os pixels ficam no banco (media)
    meshes: [], deformers: [], physics: [], expressions: [], motions: [], ik: [], audio: [],
    lipsync: { mode: 'vowel', gain: 1, smooth: 0.5, delay: 0, gate: 0.02, vis: { ...VISEME_DEFAULTS } },
    tracking: defaultTracking(), auto: { blink: true, breath: true, blinkEvery: 4 },
  };
}

// Abertura da boca e forma para cada vogal (fonemas). Editável por modelo.
export const VISEME_DEFAULTS = { A: { open: 1, form: 0.1 }, I: { open: 0.35, form: 0.9 }, U: { open: 0.3, form: -0.7 }, E: { open: 0.55, form: 0.5 }, O: { open: 0.8, form: -0.5 }, N: { open: 0, form: 0 } };

export function defaultTracking() {
  const m = (src, param, a, b, c, d, on = true) => ({ src, param, in: [a, b], out: [c, d], on });
  return {
    smooth: 0.5,
    map: [m('yaw', 'ParamAngleX', -30, 30, -30, 30), m('pitch', 'ParamAngleY', -30, 30, -30, 30), m('roll', 'ParamAngleZ', -30, 30, -30, 30), m('yaw', 'ParamBodyAngleX', -30, 30, -10, 10), m('roll', 'ParamBodyAngleZ', -30, 30, -10, 10),
      m('eyeL', 'ParamEyeLOpen', 0, 1, 0, 1), m('eyeR', 'ParamEyeROpen', 0, 1, 0, 1), m('gazeX', 'ParamEyeBallX', -1, 1, -1, 1), m('gazeY', 'ParamEyeBallY', -1, 1, -1, 1),
      m('mouth', 'ParamMouthOpenY', 0, 1, 0, 1), m('mouth', 'ParamJawOpen', 0, 1, 0, 1), m('smile', 'ParamMouthForm', -1, 1, -1, 1), m('browL', 'ParamBrowLY', -1, 1, -1, 1), m('browR', 'ParamBrowRY', -1, 1, -1, 1),      m('cheek', 'ParamCheek', 0, 1, 0, 1), m('tongue', 'ParamTongue', 0, 1, 0, 1)],
  };
}

// ---------- objetos ----------
export function newMesh(name, tex, verts, tris, extra = {}) {
  return { id: 'm-' + rid(), name, part: 'p-root', parent: null, tex, verts: [...verts], tris: [...tris], z: 500, opacity: 1, blend: 'normal', visible: true, mask: [], maskInvert: false, keys: {}, ...extra };
}
export function newWarp(name, rect, cols = 3, rows = 3, extra = {}) {
  return { id: 'd-' + rid(), type: 'warp', name, parent: null, rect: { ...rect }, cols, rows, keys: {}, ...extra };
}
export function newRot(name, x, y, extra = {}) {
  return { id: 'd-' + rid(), type: 'rot', name, parent: null, x, y, len: 80, dir: -Math.PI / 2, keys: {}, ...extra };
}
export function warpRest(d) { // pontos de repouso da grade, em ordem linha a linha
  const { x, y, w, h } = d.rect, out = new Float64Array((d.cols + 1) * (d.rows + 1) * 2); let k = 0;
  for (let j = 0; j <= d.rows; j++) for (let i = 0; i <= d.cols; i++) { out[k++] = x + (w * i) / d.cols; out[k++] = y + (h * j) / d.rows; }
  return out;
}
// Tamanho do vetor de diferença de cada objeto.
export const formSize = (o) => (o.type === 'warp' ? (o.cols + 1) * (o.rows + 1) * 2 : o.type === 'rot' ? 0 : o.verts.length);
export const emptyForm = (o) => (o.type === 'rot' ? { a: 0, x: 0, y: 0, s: 0 } : { d: new Array(formSize(o)).fill(0), op: 0, z: 0 });

// ---------- keyforms ----------
// o.keys[paramId] = { at: [valores em ordem], forms: [forma, ...] }
export function keyIndex(o, p, v, eps = 1e-4) { const k = o.keys[p.id]; return k ? k.at.findIndex((x) => Math.abs(x - v) < eps * Math.max(1, p.max - p.min)) : -1; }
export function addKey(o, p, v) {
  v = clamp(v, p.min, p.max);
  let k = o.keys[p.id]; if (!k) k = o.keys[p.id] = { at: [p.def], forms: [emptyForm(o)] };
  const i = keyIndex(o, p, v); if (i >= 0) return k.forms[i];
  // a forma nova começa igual ao que se vê agora (interpolada), para não "pular"
  const f = sampleKey(o, k, v), at = [...k.at, v].sort((a, b) => a - b), pos = at.indexOf(v);
  k.at.splice(pos, 0, v); k.forms.splice(pos, 0, f); return f;
}
export function removeKey(o, p, v) {
  const k = o.keys[p.id], i = keyIndex(o, p, v); if (!k || i < 0) return false;
  k.at.splice(i, 1); k.forms.splice(i, 1);
  if (!k.at.length || (k.at.length === 1 && Math.abs(k.at[0] - p.def) < 1e-6 && isZero(k.forms[0]))) delete o.keys[p.id];
  return true;
}
const isZero = (f) => (f.d ? f.d.every((x) => !x) && !f.op && !f.z && isIdT(f.t) : !f.a && !f.x && !f.y && !f.s);
// Transformação de um keyform (malhas e warps): posição, rotação (graus), escala, inclinação. Ausente = identidade.
export const T0 = () => ({ x: 0, y: 0, r: 0, sx: 1, sy: 1, kx: 0, ky: 0 });
const T_ADD = ['x', 'y', 'r', 'kx', 'ky'], T_MUL = ['sx', 'sy'];
export const isIdT = (t) => !t || (T_ADD.every((k) => !t[k]) && T_MUL.every((k) => (t[k] ?? 1) === 1));
export function lerpT(a, b, u) { if (!a && !b) return undefined; const A = a || T0(), B = b || T0(), o = {}; for (const k of [...T_ADD, ...T_MUL]) { const d = T_MUL.includes(k) ? 1 : 0, x = A[k] ?? d; o[k] = x + ((B[k] ?? d) - x) * u; } return o; }
// Matriz linear 2x2 [a, b, c, d] (x' = a x + b y; y' = c x + d y) = Rotação · Inclinação · Escala.
export function linT(t) { const r = (t.r * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), m00 = t.sx, m01 = t.kx * t.sy, m10 = t.ky * t.sx, m11 = t.sy; return [c * m00 - s * m10, c * m01 - s * m11, s * m00 + c * m10, s * m01 + c * m11]; }
// Pivô (no espaço de repouso do objeto): o.pivot, ou o centro da forma de repouso.
export function pivotOf(o) { if (o.pivot) return o.pivot; if (o.type === 'warp') return [o.rect.x + o.rect.w / 2, o.rect.y + o.rect.h / 2]; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const v = o.verts; for (let i = 0; i < v.length; i += 2) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); } return [(x0 + x1) / 2, (y0 + y1) / 2]; }
export function applyT(o, t, p) { if (isIdT(t)) return null; const L = linT(t), [px, py] = pivotOf(o); for (let i = 0; i < p.length; i += 2) { const x = p[i] - px, y = p[i + 1] - py; p[i] = px + t.x + L[0] * x + L[1] * y; p[i + 1] = py + t.y + L[2] * x + L[3] * y; } return L; }
// Troca o pivô da peça (q no espaço de repouso; null = centro) sem mexer no desenho: a posição de cada keyform é
// compensada por (L - 1)·(novo - antigo). Exato em cada keyform e em cada ponto da grade 2D; entre eles muda só o arco do giro.
export function setPivot(m, o, q) {
  if (o.type === 'rot') return; const P = [...pivotOf(o)], old = o.pivot; if (q) o.pivot = [q[0], q[1]]; else delete o.pivot;
  const N = pivotOf(o), dx = N[0] - P[0], dy = N[1] - P[1]; if (!dx && !dy) { if (q && old) o.pivot = old; return; }
  const par = new Map(m.params.map((p) => [p.id, p])), wOf = (id) => par.get(id)?.weight ?? 1, off = (t) => { const L = linT(t); return [(L[0] - 1) * dx + L[1] * dy, L[2] * dx + (L[3] - 1) * dy]; };
  const at = (pid, v) => { const k = o.keys[pid]; if (!k) return T0(); const [i, u] = seg(k.at, v); return lerpT(null, lerpT(k.forms[i].t, u ? k.forms[i + 1].t : null, u ? ease(par.get(pid), u) : 0), wOf(pid)) || T0(); };
  // primeiro as combinações: elas dependem dos keyforms de cada parâmetro ainda sem compensação
  for (const c of Object.values(o.combo || {})) c.forms.forEach((f, n) => {
    const a = at(c.a, c.ax[n % c.ax.length]), b = at(c.b, c.bx[Math.floor(n / c.ax.length)]), t = f.t || T0(), S = {}; for (const k of T_ADD) S[k] = a[k] + b[k] + (t[k] || 0); for (const k of T_MUL) S[k] = a[k] * b[k] * (t[k] ?? 1);
    const s = off(S), oa = off(a), ob = off(b), x = s[0] - oa[0] - ob[0], y = s[1] - oa[1] - ob[1]; if (Math.abs(x) + Math.abs(y) > 1e-9) f.t = { ...t, x: t.x + x, y: t.y + y };
  });
  for (const pid in o.keys) { const w = wOf(pid); if (w) for (const f of o.keys[pid].forms) if (!isIdT(f.t)) { const [x, y] = off(lerpT(null, f.t, w)); f.t.x += x / w; f.t.y += y / w; } }
}
function lerpForm(a, b, t) {
  if (a.d) { const d = new Array(a.d.length); for (let i = 0; i < d.length; i++) d[i] = a.d[i] + (b.d[i] - a.d[i]) * t; const o = { d, op: a.op + (b.op - a.op) * t, z: a.z + (b.z - a.z) * t }, tt = lerpT(a.t, b.t, t); if (tt) o.t = tt; for (const c of ['mc', 'sc']) if (a[c] || b[c]) o[c] = [0, 1, 2].map((j) => (a[c]?.[j] || 0) + ((b[c]?.[j] || 0) - (a[c]?.[j] || 0)) * t); return o; }
  return { a: a.a + (b.a - a.a) * t, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, s: a.s + (b.s - a.s) * t };
}
function seg(at, v) { // índice e fração entre as chaves vizinhas
  if (at.length === 1 || v <= at[0]) return [0, 0];
  const n = at.length - 1; if (v >= at[n]) return [n, 0];
  let i = 0; while (v > at[i + 1]) i++; return [i, (v - at[i]) / (at[i + 1] - at[i])];
}
export function sampleKey(o, k, v) { const [i, t] = seg(k.at, v); return t ? lerpForm(k.forms[i], k.forms[i + 1], t) : structuredClone(k.forms[i]); }

// ---------- interpolação: linear, suave, bézier (curva própria) e degrau ----------
export const INTERP = { linear: 'Linear', smooth: 'Suave', bezier: 'Bézier (curva própria)', step: 'Degrau (sem meio-termo)' };
export function bezierY(c, x) { // curva cúbica de (0,0) a (1,1) com alças c = [x1, y1, x2, y2]
  const [x1, y1, x2, y2] = c, B = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3; let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (B(x1, x2, t) < x) lo = t; else hi = t; } return B(y1, y2, t);
}
export function ease(p, t) {
  if (!p || !t || t === 1) return t; const m = p.interp;
  return m === 'smooth' ? t * t * (3 - 2 * t) : m === 'step' ? 0 : m === 'bezier' ? bezierY(p.curve || [0.42, 0, 0.58, 1], t) : t;
}
// Parâmetro cíclico (Repeat): o valor dá a volta entre mínimo e máximo.
export function wrapValue(p, v) { if (!p?.repeat) return v; const r = p.max - p.min; return r > 0 ? p.min + ((((v - p.min) % r) + r) % r) : v; }
const COLS = ['mc', 'sc']; // cores Multiply e Screen (diferenças por canal), opcionais em cada forma
function addForm(acc, a, b, t, w) {
  if (acc.d) {
    const ad = a.d, bd = b?.d, d = acc.d;
    if (b) for (let j = 0; j < d.length; j++) d[j] += (ad[j] + (bd[j] - ad[j]) * t) * w; else for (let j = 0; j < d.length; j++) d[j] += ad[j] * w;
    acc.op += (b ? a.op + (b.op - a.op) * t : a.op) * w; acc.z += (b ? a.z + (b.z - a.z) * t : a.z) * w;
    if (a.t || b?.t) { const v = lerpT(a.t, b?.t, b ? t : 0), T = (acc.T ||= T0()); for (const k of T_ADD) T[k] += v[k] * w; for (const k of T_MUL) T[k] *= 1 + (v[k] - 1) * w; }
    for (const c of COLS) if (a[c] || b?.[c]) { const A = a[c] || [0, 0, 0], Bc = b?.[c] || [0, 0, 0]; acc[c] ||= [0, 0, 0]; for (let j = 0; j < 3; j++) acc[c][j] += (b ? A[j] + (Bc[j] - A[j]) * t : A[j]) * w; }
  } else for (const c of ['a', 'x', 'y', 's']) acc[c] += (b ? a[c] + (b[c] - a[c]) * t : a[c]) * w;
}
// Soma as diferenças de todos os parâmetros num acumulador.
// params (opcional): Map id -> parâmetro, para interpolação, Repeat e peso (blend shape).
function accumulate(o, values, acc, params) {
  for (const pid in o.keys) {
    const k = o.keys[pid], p = params?.get(pid); let v = values[pid]; if (v === undefined) continue; v = wrapValue(p, v);
    const [i, t0] = seg(k.at, v), t = ease(p, t0), a = k.forms[i], b = t0 ? k.forms[i + 1] : null;
    addForm(acc, a, b, t, p?.weight ?? 1);
  }
  // combinações de dois parâmetros (quatro cantos e pontos intermediários): correção somada por cima
  for (const cid in o.combo || {}) {
    const c = o.combo[cid], pa = params?.get(c.a), pb = params?.get(c.b), va = values[c.a], vb = values[c.b]; if (va === undefined || vb === undefined) continue;
    const [i, ta0] = seg(c.ax, wrapValue(pa, va)), [j, tb0] = seg(c.bx, wrapValue(pb, vb)), ta = ease(pa, ta0), tb = ease(pb, tb0), n = c.ax.length, F = (x, y) => c.forms[y * n + x];
    const w00 = (1 - ta) * (1 - tb), w10 = ta * (1 - tb), w01 = (1 - ta) * tb, w11 = ta * tb;
    addForm(acc, F(i, j), null, 0, w00); if (ta0) addForm(acc, F(i + 1, j), null, 0, w10); if (tb0) addForm(acc, F(i, j + 1), null, 0, w01); if (ta0 && tb0) addForm(acc, F(i + 1, j + 1), null, 0, w11);
  }
  return acc;
}

// Opacidade por parâmetro: o.opk = { paramId: { at: [valores], v: [0..1] } }. Multiplica a opacidade global do objeto.
export function paramOpacity(o, values, params) {
  let r = 1; for (const pid in o.opk || {}) { const k = o.opk[pid], p = params?.get(pid), x = values[pid]; if (!k.at.length || x === undefined || !p) continue; const [i, t0] = seg(k.at, wrapValue(p, x)), t = k.smooth === false ? t0 : t0 * t0 * (3 - 2 * t0); r *= t0 ? k.v[i] + (k.v[i + 1] - k.v[i]) * t : k.v[i]; }
  return clamp(r, 0, 1);
}
export function setOpacityKey(o, pid, at, v) {
  const k = ((o.opk ||= {})[pid] ||= { at: [], v: [] }), i = k.at.findIndex((x) => Math.abs(x - at) < 1e-4); v = clamp(v, 0, 1);
  if (i >= 0) { k.v[i] = v; return k; } let j = 0; while (j < k.at.length && k.at[j] < at) j++; k.at.splice(j, 0, at); k.v.splice(j, 0, v); return k;
}

// ---------- avaliação ----------
// Monta o estado de cada deformador e devolve uma função que leva pontos (no espaço de repouso
// de um deformador) até o espaço final do modelo.
export class Evaluator {
  constructor(model) { this.model = model; this.cache = new Map(); this.rebuild(); }
  rebuild() {
    const m = this.model; this.defs = new Map(m.deformers.map((d) => [d.id, d])); this.meshById = new Map(m.meshes.map((x) => [x.id, x]));
    this.paramById = new Map(m.params.map((p) => [p.id, p])); this.partById = new Map(m.parts.map((p) => [p.id, p]));
  }
  defaults() { const v = {}; for (const p of this.model.params) v[p.id] = p.def; return v; }

  // values: { paramId: valor }. Calcula deformadores e malhas.
  run(values) {
    const m = this.model, st = new Map(); this.values = values; this.state = st;
    for (const d of m.deformers) {
      if (d.type === 'warp') { const acc = accumulate(d, values, { d: new Array(formSize(d)).fill(0), op: 0, z: 0 }, this.paramById), r = warpRest(d); for (let i = 0; i < r.length; i++) r[i] += acc.d[i]; const L = applyT(d, acc.T, r); st.set(d.id, { pts: r, T: acc.T || null, L }); }
      else { const acc = accumulate(d, values, { a: 0, x: 0, y: 0, s: 0 }, this.paramById); st.set(d.id, { a: acc.a, x: d.x + acc.x, y: d.y + acc.y, s: 1 + acc.s }); }
    }
    for (const ik of m.ik || []) solveIK(this, ik, values);
    // malhas
    const out = [];
    for (const mesh of m.meshes) {
      const acc = accumulate(mesh, values, { d: new Array(mesh.verts.length).fill(0), op: 0, z: 0 }, this.paramById);
      const p = new Float64Array(mesh.verts.length); for (let i = 0; i < p.length; i++) p[i] = mesh.verts[i] + acc.d[i];
      const L = applyT(mesh, acc.T, p); // transformação dos keyforms (posição, rotação, escala, inclinação) em torno do pivô
      const local = mesh.parent ? Float64Array.from(p) : p; // antes dos deformadores: o editor converte arrastos com isso
      if (mesh.skin?.bones?.length) this.skin(mesh, p); else if (mesh.parent) this.toModel(mesh.parent, p);
      let op = clamp(mesh.opacity + acc.op, 0, 1) * paramOpacity(mesh, values, this.paramById), vis = mesh.visible, part = this.partById.get(mesh.part);
      for (let d = this.defs.get(mesh.parent), g = 0; d && g++ < 64; d = this.defs.get(d.parent)) { op *= (d.opacity ?? 1) * (d.opk ? paramOpacity(d, values, this.paramById) : 1); }
      while (part) { op *= part.opacity; vis = vis && part.visible; part = this.partById.get(part.parent); }
      const col = (base, dc, lo) => (base || dc ? [0, 1, 2].map((j) => clamp((base?.[j] ?? lo) + (dc?.[j] ?? 0), 0, 1)) : null);
      out.push({ mesh, pts: p, local, T: acc.T || null, L, op: vis ? op : 0, z: mesh.z + acc.z, mul: col(mesh.mul, acc.mc, 1), scr: col(mesh.scr, acc.sc, 0) });
    }
    glue(m, out);
    out.sort((a, b) => a.z - b.z); this.drawList = out; return out;
  }
  // Skinning: cada vértice segue vários ossos (deformadores de rotação) com pesos; o que sobra do peso segue o pai.
  skin(mesh, p) {
    const B = mesh.skin.bones.filter((b) => this.defs.has(b)), nb = mesh.skin.bones.length, W = mesh.skin.w, n = p.length / 2, outs = B.map((b) => this.toModel(b, Float64Array.from(p))), base = mesh.parent ? this.toModel(mesh.parent, Float64Array.from(p)) : Float64Array.from(p);
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, sw = 0;
      mesh.skin.bones.forEach((b, j) => { const k = B.indexOf(b); if (k < 0) return; const w = W[i * nb + j] || 0; x += outs[k][i * 2] * w; y += outs[k][i * 2 + 1] * w; sw += w; });
      const r = Math.max(0, 1 - sw); p[i * 2] = x + base[i * 2] * r; p[i * 2 + 1] = y + base[i * 2 + 1] * r;
    }
  }
  // Leva pontos do espaço de repouso do deformador `id` até o espaço do modelo (no lugar).
  toModel(id, p) {
    let d = this.defs.get(id), guard = 0;
    while (d && guard++ < 64) { applyDeformer(d, this.state.get(d.id), p); d = this.defs.get(d.parent); }
    return p;
  }
  // Posição atual (no modelo) dos controles de um deformador, para desenhar e editar.
  handles(id) {
    const d = this.defs.get(id), s = this.state?.get(id); if (!d || !s) return null;
    if (d.type === 'warp') { const p = Float64Array.from(s.pts); if (d.parent) this.toModel(d.parent, p); return p; }
    const len = d.len || 80, r = (d.dir ?? -Math.PI / 2) + (s.a * Math.PI) / 180, p = Float64Array.from([s.x, s.y, s.x + Math.cos(r) * len * s.s, s.y + Math.sin(r) * len * s.s]); if (d.parent) this.toModel(d.parent, p); return p;
  }
  // Jacobiano (2x2) do caminho até o modelo, num ponto local: para converter arrasto da tela em diferença local.
  jacobian(parent, x, y) {
    if (!parent) return [1, 0, 0, 1];
    const e = 0.5, p = Float64Array.from([x, y, x + e, y, x, y + e]); this.toModel(parent, p);
    return [(p[2] - p[0]) / e, (p[4] - p[0]) / e, (p[3] - p[1]) / e, (p[5] - p[1]) / e]; // [a b; c d] em linhas: dx' = a dx + b dy
  }
  toLocal(parent, x, y, dx, dy) { const [a, b, c, d] = this.jacobian(parent, x, y), det = a * d - b * c || 1e-9; return [(d * dx - b * dy) / det, (-c * dx + a * dy) / det]; }
}

export function applyDeformer(d, s, p) {
  if (!s) return;
  if (d.type === 'rot') {
    const r = (s.a * Math.PI) / 180, c = Math.cos(r) * s.s, n = Math.sin(r) * s.s;
    for (let i = 0; i < p.length; i += 2) { const x = p[i] - d.x, y = p[i + 1] - d.y; p[i] = s.x + x * c - y * n; p[i + 1] = s.y + x * n + y * c; }
    return;
  }
  // warp: interpolação bilinear na grade deformada; fora dela, continua em linha reta a partir da borda
  const { x: rx, y: ry, w, h } = d.rect, C = d.cols, R = d.rows, g = s.pts, row = C + 1;
  for (let k = 0; k < p.length; k += 2) {
    const u = ((p[k] - rx) / w) * C, v = ((p[k + 1] - ry) / h) * R;
    const i = clamp(Math.floor(u), 0, C - 1), j = clamp(Math.floor(v), 0, R - 1), fu = u - i, fv = v - j;
    const a = (j * row + i) * 2, b = a + 2, c = a + row * 2, e = c + 2;
    const x0 = g[a] + (g[b] - g[a]) * fu, y0 = g[a + 1] + (g[b + 1] - g[a + 1]) * fu, x1 = g[c] + (g[e] - g[c]) * fu, y1 = g[c + 1] + (g[e + 1] - g[c + 1]) * fu;
    p[k] = x0 + (x1 - x0) * fv; p[k + 1] = y0 + (y1 - y0) * fv;
  }
}

// ---------- Glue: prende vértices de duas malhas (no espaço final), como o Glue do Cubism ----------
// m.glue = [{ id, a, b, pairs: [[ia, ib], ...], w: 0..1 (0 = a segue b, 1 = b segue a, 0.5 = meio a meio) }]
function glue(m, out) {
  if (!m.glue?.length) return; const by = new Map(out.map((x) => [x.mesh.id, x]));
  for (const g of m.glue) {
    const A = by.get(g.a), B = by.get(g.b); if (!A || !B) continue; const w = g.w ?? 0.5;
    for (const [ia, ib] of g.pairs) { for (const c of [0, 1]) { const va = A.pts[ia * 2 + c], vb = B.pts[ib * 2 + c]; if (va === undefined || vb === undefined) continue; const mid = vb + (va - vb) * w; A.pts[ia * 2 + c] = mid; B.pts[ib * 2 + c] = mid; } }
  }
}
// Pesos automáticos de skinning: mais perto do osso (segmento pivô-ponta) = mais peso. Vértices em espaço do modelo (repouso).
export function autoSkin(m, mesh, boneIds, falloff = 2) {
  const ev = new Evaluator(m); ev.run(ev.defaults()); const segs = boneIds.map((id) => ev.handles(id)), n = mesh.verts.length / 2, w = [];
  const dseg = (px, py, h) => { const [ax, ay, bx, by] = h, dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(px - ax - dx * t, py - ay - dy * t); };
  for (let i = 0; i < n; i++) { const ds = segs.map((h) => 1 / (dseg(mesh.verts[i * 2], mesh.verts[i * 2 + 1], h) + 4) ** falloff), s = ds.reduce((a, b) => a + b, 0) || 1; for (const d of ds) w.push(+(d / s).toFixed(4)); }
  mesh.skin = { bones: [...boneIds], w }; return mesh.skin;
}
// Acha os pares de vértices próximos (em repouso) entre duas malhas.
export function gluePairs(m, a, b, dist = 6) {
  const ev = new Evaluator(m), l = ev.run(ev.defaults()), A = l.find((x) => x.mesh.id === a.id), B = l.find((x) => x.mesh.id === b.id), pairs = []; if (!A || !B) return pairs;
  for (let i = 0; i < A.pts.length / 2; i++) { let best = -1, bd = dist * dist; for (let j = 0; j < B.pts.length / 2; j++) { const d = (A.pts[i * 2] - B.pts[j * 2]) ** 2 + (A.pts[i * 2 + 1] - B.pts[j * 2 + 1]) ** 2; if (d < bd) { bd = d; best = j; } } if (best >= 0) pairs.push([i, best]); }
  return pairs;
}

// ---------- IK de dois ossos ----------
// ik = { id, name, a: osso 1 (deformador de rotação), b: osso 2 (filho de a), x, y: alvo de repouso (modelo),
//        tx, ty: parâmetros que somam ao alvo (pixels), weight: parâmetro opcional 0..1, bend: 1 | -1, on }
// Ossos são deformadores de rotação com dir (direção de repouso, radianos) e len (comprimento).
export function solveIK(ev, ik, values) {
  if (ik.on === false) return;
  const A = ev.defs.get(ik.a), B = ev.defs.get(ik.b), sa = ev.state.get(ik.a), sb = ev.state.get(ik.b);
  if (!A || !B || !sa || !sb || B.parent !== A.id) return;
  const w = clamp(ik.weight ? values[ik.weight] ?? 1 : 1, 0, 1); if (!w) return;
  const t = Float64Array.from([(ik.x ?? 0) + (values[ik.tx] ?? 0), (ik.y ?? 0) + (values[ik.ty] ?? 0)]);
  if (A.parent) inverseTo(ev, A.parent, t); // alvo no espaço onde o osso 1 gira
  const l1 = Math.hypot(B.x - A.x, B.y - A.y) || 1, l2 = B.len || 80, r1 = Math.atan2(B.y - A.y, B.x - A.x), r2 = B.dir ?? -Math.PI / 2;
  const dx = t[0] - sa.x, dy = t[1] - sa.y, d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const al = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), th1 = Math.atan2(dy, dx) - (ik.bend === -1 ? -al : al);
  const ex = sa.x + Math.cos(th1) * l1, ey = sa.y + Math.sin(th1) * l1, th2 = Math.atan2(t[1] - ey, t[0] - ex);
  const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x)), deg = 180 / Math.PI, fa = wrap(th1 - r1) * deg, fb = wrap(th2 - r2 - (th1 - r1)) * deg;
  sa.a += (fa - sa.a) * w; sb.a += (fb - sb.a) * w;
}

// ---------- utilidades do modelo ----------
export function findParam(m, id) { return m.params.find((p) => p.id === id); }
export function objectById(m, id) { return m.meshes.find((x) => x.id === id) || m.deformers.find((x) => x.id === id); }
export function childrenOf(m, id) { return [...m.deformers.filter((d) => d.parent === id), ...m.meshes.filter((x) => x.parent === id)]; }
// Evita ciclos ao trocar o pai de um deformador.
export function canParent(m, obj, parentId) { let p = parentId, g = 0; while (p && g++ < 99) { if (p === obj.id) return false; p = m.deformers.find((d) => d.id === p)?.parent; } return true; }
// Ao colocar um objeto dentro de um deformador, converte a forma de repouso para o espaço dele,
// para que nada se mexa na tela. Só é exato com o deformador em repouso (como no Cubism).
export function reparent(m, obj, parentId) {
  if (!canParent(m, obj, parentId)) return false;
  const ev = new Evaluator(m), piv = obj.pivot; ev.run(ev.defaults());
  const pts = obj.type === 'warp' ? warpRest(obj) : obj.type === 'rot' ? Float64Array.from([obj.x, obj.y]) : Float64Array.from(obj.verts);
  if (obj.parent) ev.toModel(obj.parent, pts); // agora em espaço do modelo
  if (parentId) inverseTo(ev, parentId, pts);
  if (obj.type === 'warp') { const xs = [], ys = []; for (let i = 0; i < pts.length; i += 2) { xs.push(pts[i]); ys.push(pts[i + 1]); } const x = Math.min(...xs), y = Math.min(...ys); obj.rect = { x, y, w: Math.max(...xs) - x || 1, h: Math.max(...ys) - y || 1 }; }
  else if (obj.type === 'rot') { obj.x = pts[0]; obj.y = pts[1]; }
  else obj.verts = Array.from(pts);
  if (piv) { const q = Float64Array.from(piv); if (obj.parent) ev.toModel(obj.parent, q); if (parentId) inverseTo(ev, parentId, q); obj.pivot = [...q]; }
  obj.parent = parentId || null; return true;
}
// Inversa numérica (Newton) do caminho até o modelo: espaço do modelo -> espaço de repouso de `id`.
export function inverseTo(ev, id, pts) {
  for (let k = 0; k < pts.length; k += 2) {
    const tx = pts[k], ty = pts[k + 1]; let x = tx, y = ty;
    for (let it = 0; it < 12; it++) {
      const q = Float64Array.from([x, y]); ev.toModel(id, q); const ex = q[0] - tx, ey = q[1] - ty; if (Math.abs(ex) + Math.abs(ey) < 1e-3) break;
      const [a, b, c, d] = ev.jacobian(id, x, y), det = a * d - b * c || 1e-9; x -= (d * ex - b * ey) / det; y -= (-c * ex + a * ey) / det;
    }
    pts[k] = x; pts[k + 1] = y;
  }
  return pts;
}
// Remove referências a um parâmetro apagado.
export function dropParam(m, pid) {
  m.params = m.params.filter((p) => p.id !== pid);
  for (const o of [...m.meshes, ...m.deformers]) { delete o.keys[pid]; if (o.opk) delete o.opk[pid]; for (const c in o.combo || {}) if (o.combo[c].a === pid || o.combo[c].b === pid) delete o.combo[c]; }
  for (const p of m.params) if (p.link && !m.params.some((q) => q !== p && q.link === p.link)) delete p.link;
  for (const e of m.expressions) e.set = e.set.filter((s) => s.param !== pid);
  m.tracking.map = m.tracking.map.filter((t) => t.param !== pid);
  for (const ph of m.physics) { ph.inputs = ph.inputs.filter((i) => i.param !== pid); ph.outputs = ph.outputs.filter((o) => o.param !== pid); }
  for (const mo of m.motions) delete mo.tracks[pid];
}
// Ajusta as formas guardadas quando a malha ganha ou perde vértices.
export function remapMeshForms(mesh, map) { // map[iNovo] = { i: índice antigo } ou { tri: [i,j,k], w: [a,b,c] }
  if (mesh.skin) { const nb = mesh.skin.bones.length, W = mesh.skin.w, w = []; for (const m of map) for (let b = 0; b < nb; b++) w.push(m.i !== undefined ? W[m.i * nb + b] || 0 : m.tri.reduce((s, v, k) => s + (W[v * nb + b] || 0) * m.w[k], 0)); mesh.skin.w = w; }
  for (const f of [...Object.values(mesh.keys).flatMap((k) => k.forms), ...Object.values(mesh.combo || {}).flatMap((c) => c.forms)]) {
    const old = f.d, d = [];
    for (const m of map) {
      if (m.i !== undefined) d.push(old[m.i * 2], old[m.i * 2 + 1]);
      else { let x = 0, y = 0; m.tri.forEach((v, k) => { x += old[v * 2] * m.w[k]; y += old[v * 2 + 1] * m.w[k]; }); d.push(x, y); }
    }
    f.d = d;
  }
}
