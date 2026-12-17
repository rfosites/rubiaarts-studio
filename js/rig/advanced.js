// Ferramentas avançadas de rigging, sem DOM (testáveis):
// Copy/Paste/Blend Form de UMA chave (keyform), espelhamento, combinações de dois parâmetros (4 cantos),
// vinculação, validação, e edição de keyframes da timeline (que é outra coisa: valores no tempo).
import { setPivot, bezierY, addKey, keyIndex, emptyForm, formSize, warpRest, clamp, sampleKey, lerpT, isIdT } from './engine.js';

const isMesh = (o) => !o.type;
// ---------- Keyform: copiar só a forma de um ponto ----------
// Propriedades que dá para escolher no "Colar especial".
export const FORM_PROPS = { t: 'Transformação (posição, rotação, escala, inclinação)', d: 'Vértices / grade', op: 'Opacidade', z: 'Ordem de desenho', mc: 'Cor Multiply', sc: 'Cor Screen', a: 'Rotação', xy: 'Posição', s: 'Escala' };
export const propsOf = (o) => (o.type === 'rot' ? ['a', 'xy', 's'] : ['t', 'd', 'op', 'z', 'mc', 'sc']);

// Forma atual de o no ponto (p, v): a chave exata, ou a interpolada (sem criar nada).
export function formAt(o, p, v) {
  if (!p) return emptyForm(o); const k = o.keys[p.id]; if (!k) return emptyForm(o);
  const i = keyIndex(o, p, v); return structuredClone(i >= 0 ? k.forms[i] : sampleKey(o, k, v));
}
export function copyForms(objs, p, v) {
  return { at: v, param: p?.id, items: objs.map((o) => ({ id: o.id, type: o.type || 'mesh', size: formSize(o), form: formAt(o, p, v) })) };
}
// Qual item do clipboard serve para o objeto: mesmo id, senão o primeiro do mesmo tipo e tamanho.
export function clipFor(clip, o) {
  const t = o.type || 'mesh', s = formSize(o);
  return clip.items.find((c) => c.id === o.id && c.size === s) || clip.items.find((c) => c.type === t && c.size === s && (t !== 'warp' || true)) || null;
}
// Espelho de uma forma (diferenças) no próprio objeto: horizontal (fx) e/ou vertical (fy).
export function mirrorForm(o, f, fx, fy) {
  f = structuredClone(f); if (!fx && !fy) return f;
  if (o.type === 'rot') { if (fx !== fy) f.a = -f.a; if (fx) f.x = -f.x; if (fy) f.y = -f.y; return f; }
  const map = mirrorMap(o, fx, fy), d = f.d, out = new Array(d.length);
  for (let i = 0; i < map.length; i++) { const j = map[i]; out[i * 2] = d[j * 2] * (fx ? -1 : 1); out[i * 2 + 1] = d[j * 2 + 1] * (fy ? -1 : 1); }
  f.d = out; if (f.t) { if (fx) { f.t.x = -f.t.x; } if (fy) f.t.y = -f.t.y; if (fx !== fy) { f.t.r = -f.t.r; f.t.kx = -f.t.kx; f.t.ky = -f.t.ky; } } return f;
}
// Para cada ponto, o ponto do lado oposto (no repouso).
export function mirrorMap(o, fx = true, fy = false) {
  const r = o.type === 'warp' ? warpRest(o) : o.verts, n = r.length / 2; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, r[i * 2]); x1 = Math.max(x1, r[i * 2]); y0 = Math.min(y0, r[i * 2 + 1]); y1 = Math.max(y1, r[i * 2 + 1]); }
  const cx = x0 + x1, cy = y0 + y1, map = [];
  for (let i = 0; i < n; i++) { const tx = fx ? cx - r[i * 2] : r[i * 2], ty = fy ? cy - r[i * 2 + 1] : r[i * 2 + 1]; let best = i, bd = Infinity; for (let j = 0; j < n; j++) { const dd = (r[j * 2] - tx) ** 2 + (r[j * 2 + 1] - ty) ** 2; if (dd < bd) { bd = dd; best = j; } } map.push(best); }
  return map;
}
// Cola em (p, v): cria a chave se faltar; só troca as propriedades escolhidas; blend: 0..1 (Blend Form).
// Nunca mexe em outras chaves nem no parâmetro.
export function pasteForm(o, p, v, src, { props = null, fx = false, fy = false, blend = 1 } = {}) {
  if (!src || src.size !== formSize(o)) return false;
  const f = addKey(o, p, v), s = mirrorForm(o, src.form, fx, fy), use = new Set(props || propsOf(o)), mix = (a, b) => a + (b - a) * blend;
  if (o.type === 'rot') { if (use.has('a')) f.a = mix(f.a, s.a); if (use.has('xy')) { f.x = mix(f.x, s.x); f.y = mix(f.y, s.y); } if (use.has('s')) f.s = mix(f.s, s.s); return true; }
  if (use.has('d')) for (let i = 0; i < f.d.length; i++) f.d[i] = mix(f.d[i], s.d[i]);
  if (use.has('t') && (s.t || f.t)) { const T = lerpT(f.t, s.t, blend); if (isIdT(T)) delete f.t; else f.t = T; }
  if (use.has('op')) f.op = mix(f.op, s.op); if (use.has('z')) f.z = mix(f.z, s.z);
  for (const c of ['mc', 'sc']) if (use.has(c) && (s[c] || f[c])) { const a = f[c] || [0, 0, 0], b = s[c] || [0, 0, 0]; f[c] = a.map((x, j) => mix(x, b[j])); }
  return true;
}
// Espelha a chave de v para o lado oposto do parâmetro (ex.: virar a cabeça para a esquerda -> direita).
export function mirrorKeyToOpposite(o, p, v) {
  const w = p.def - (v - p.def); if (w < p.min - 1e-9 || w > p.max + 1e-9 || Math.abs(w - v) < 1e-9) return false;
  return pasteForm(o, p, w, { size: formSize(o), form: formAt(o, p, v) }, { fx: true });
}
export function deleteAllKeys(o, p) { const had = !!o.keys[p.id]; delete o.keys[p.id]; for (const c in o.combo || {}) if (o.combo[c].a === p.id || o.combo[c].b === p.id) delete o.combo[c]; return had; }

// ---------- combinação de dois parâmetros: quatro cantos e pontos intermediários ----------
const comboId = (a, b) => a + '|' + b;
export function combosOf(o, pid) { return Object.values(o.combo || {}).filter((c) => c.a === pid || c.b === pid); }
// Cria a grade: mínimo, padrão, máximo + as chaves que cada parâmetro já tem no objeto. Começa sem correção.
export function makeCombo(o, pa, pb, extraA = [], extraB = []) {
  const pts = (p, ex) => [...new Set([p.min, p.def, p.max, ...(p.keysAt || []), ...ex, ...(o.keys[p.id]?.at || [])].map((x) => +x.toFixed(6)))].sort((x, y) => x - y);
  const id = comboId(pa.id, pb.id), old = o.combo?.[id], ax = pts(pa, extraA), bx = pts(pb, extraB), forms = [];
  for (const b of bx) for (const a of ax) { const oi = old ? old.bx.indexOf(b) * old.ax.length + old.ax.indexOf(a) : -1; forms.push(old && old.ax.includes(a) && old.bx.includes(b) ? old.forms[oi] : emptyForm(o)); }
  (o.combo ||= {})[id] = { a: pa.id, b: pb.id, ax, bx, forms }; return o.combo[id];
}
// Forma de correção no ponto da grade (se os dois valores estiverem exatamente nele).
export function comboTarget(o, values, active) {
  for (const c of combosOf(o, active)) {
    const i = c.ax.findIndex((x) => Math.abs(x - values[c.a]) < 1e-4), j = c.bx.findIndex((x) => Math.abs(x - values[c.b]) < 1e-4);
    if (i >= 0 && j >= 0) return { form: c.forms[j * c.ax.length + i], combo: c, i, j };
  }
  return null;
}

// ---------- vinculação (controlar juntos, sem fundir) ----------
export function linked(m, p) { return p.link ? m.params.filter((q) => q.link === p.link).sort((a, b) => (a.linkAxis ?? 9) - (b.linkAxis ?? 9)) : [p]; }
// ---------- grade 2D de dois parâmetros vinculados ----------
const near = (a, b) => Math.abs(a - b) < 1e-4;
// Posições de keyform de um parâmetro (nível do parâmetro): mín, padrão, máx, as marcadas (keysAt) e as chaves de qualquer objeto.
export function gridVals(m, p) {
  const s = new Set([p.min, p.def, p.max, ...(p.keysAt || [])]);
  for (const o of [...m.meshes, ...m.deformers]) { for (const a of o.keys[p.id]?.at || []) s.add(a); for (const c of Object.values(o.combo || {})) { if (c.a === p.id) c.ax.forEach((x) => s.add(x)); if (c.b === p.id) c.bx.forEach((x) => s.add(x)); } }
  return [...new Set([...s].map((x) => +x.toFixed(6)))].sort((a, b) => a - b);
}
export const onGrid = (m, p, v) => gridVals(m, p).some((x) => near(x, v));
export function pairCombo(o, a, b) { return o.combo?.[a.id + '|' + b.id] || o.combo?.[b.id + '|' + a.id] || null; }
// Forma do ponto (va, vb) da grade para o objeto; cria/expande a grade do objeto se o ponto existe no parâmetro.
export function gridForm(m, o, a, b, va, vb) {
  if (!onGrid(m, a, va) || !onGrid(m, b, vb)) return null;
  let c = pairCombo(o, a, b); const [A, B] = c && c.a === b.id ? [b, a] : [a, b], [vA, vB] = A === a ? [va, vb] : [vb, va];
  if (!c || !c.ax.some((x) => near(x, vA)) || !c.bx.some((x) => near(x, vB))) c = makeCombo(o, A, B, gridVals(m, A), gridVals(m, B));
  const i = c.ax.findIndex((x) => near(x, vA)), j = c.bx.findIndex((x) => near(x, vB)); return { form: c.forms[j * c.ax.length + i], combo: c };
}
// O objeto tem forma guardada neste ponto da grade?
export function hasGridData(o, a, b, va, vb) {
  const da = near(va, a.def), db = near(vb, b.def); if (da && db) return true;
  if (db) return keyIndex(o, a, va) >= 0; if (da) return keyIndex(o, b, vb) >= 0;
  const c = pairCombo(o, a, b); if (!c) return false; const [vA, vB] = c.a === a.id ? [va, vb] : [vb, va], i = c.ax.findIndex((x) => near(x, vA)), j = c.bx.findIndex((x) => near(x, vB));
  if (i < 0 || j < 0) return false; const f = c.forms[j * c.ax.length + i]; return f.d ? f.d.some((x) => x) || !isIdT(f.t) || !!f.op || !!f.z : !!(f.a || f.x || f.y || f.s);
}
// Move p para v e os vinculados na mesma proporção (cada um nos seus limites).
export function moveLinked(m, values, p, v) {
  if (linked(m, p).length === 2) { values[p.id] = v; return; } // dois vinculados = controlador 2D; os controles continuam independentes
  const r = (v - p.def) / ((v >= p.def ? p.max - p.def : p.def - p.min) || 1);
  for (const q of linked(m, p)) values[q.id] = q === p ? v : clamp(q.def + r * (r >= 0 ? q.max - q.def : q.def - q.min), q.min, q.max);
}
export function link(m, ids) { const g = 'L' + Date.now().toString(36); for (const p of m.params) if (ids.includes(p.id)) p.link = g; return g; }
export function unlink(m, p) { const g = p.link; delete p.link; const rest = m.params.filter((q) => q.link === g); if (rest.length === 1) delete rest[0].link; }

// Duplica um parâmetro com todas as chaves (novo ID).
export function duplicateParam(m, p, id, name) {
  const q = { ...structuredClone(p), id, name }; delete q.link; delete q.exp; m.params.splice(m.params.indexOf(p) + 1, 0, q);
  for (const o of [...m.meshes, ...m.deformers]) if (o.keys[p.id]) o.keys[id] = structuredClone(o.keys[p.id]);
  return q;
}
export const objectsWithKeys = (m, pid) => [...m.meshes, ...m.deformers].filter((o) => o.keys[pid] || combosOf(o, pid).length);

// ---------- validação ----------
export function validate(m, fix = false) {
  const out = [], P = new Map(m.params.map((p) => [p.id, p])), ids = new Set();
  for (const p of m.params) {
    if (ids.has(p.id)) out.push(`ID repetido: ${p.id}`); ids.add(p.id);
    if (!(p.min < p.max) || p.def < p.min || p.def > p.max) { out.push(`${p.name}: limites inválidos`); if (fix) { if (!(p.min < p.max)) p.max = p.min + 1; p.def = clamp(p.def, p.min, p.max); } }
  }
  for (const o of [...m.meshes, ...m.deformers]) {
    for (const pid of Object.keys(o.keys)) {
      const p = P.get(pid), k = o.keys[pid];
      if (!p) { out.push(`${o.name}: chave de parâmetro apagado (${pid})`); if (fix) delete o.keys[pid]; continue; }
      if (k.at.some((a) => a < p.min - 1e-9 || a > p.max + 1e-9)) { out.push(`${o.name}: chave fora dos limites de ${p.name}`); if (fix) { const keep = k.at.map((a, i) => (a >= p.min - 1e-9 && a <= p.max + 1e-9 ? i : -1)).filter((i) => i >= 0); k.at = keep.map((i) => k.at[i]); k.forms = keep.map((i) => k.forms[i]); if (!k.at.length) delete o.keys[pid]; } }
      if (o.type !== 'rot' && k.forms?.some((f) => f.d.length !== formSize(o))) { out.push(`${o.name}: forma com tamanho errado em ${p.name}`); if (fix) delete o.keys[pid]; }
    }
    for (const [cid, c] of Object.entries(o.combo || {})) if (!P.has(c.a) || !P.has(c.b)) { out.push(`${o.name}: combinação com parâmetro apagado`); if (fix) delete o.combo[cid]; }
  }
  for (const g of m.glue || []) if (!m.meshes.some((x) => x.id === g.a) || !m.meshes.some((x) => x.id === g.b)) { out.push('Glue com malha apagada'); if (fix) m.glue = m.glue.filter((x) => x !== g); }
  for (const t of m.tracking.map) if (!P.has(t.param)) out.push(`Rastreamento aponta para ${t.param}, que não existe`);
  return out;
}

// ---------- timeline: keyframes (tempo, valor), diferente de keyform ----------
// tracks: { paramId: [[t, v], ...] } em ordem de tempo.
export function keysIn(l, t0, t1) { return l.filter(([t]) => t >= t0 - 1e-6 && t <= t1 + 1e-6); }
export function copyKeys(l, t0, t1) { const k = keysIn(l, t0, t1); return k.map(([t, v, ...c]) => [t - t0, v, ...structuredClone(c)]); }
export function cutKeys(l, t0, t1) { const c = copyKeys(l, t0, t1); const rest = l.filter(([t]) => t < t0 - 1e-6 || t > t1 + 1e-6); l.splice(0, l.length, ...rest); return c; }
// mode: 'keep' (valores originais), 'clamp' (limitar ao destino), 'scale' (proporcional entre os limites)
export function pasteKeys(l, clip, at, from, to, mode = 'keep') {
  const conv = (v) => (mode === 'scale' && from ? to.min + ((v - from.min) / (from.max - from.min || 1)) * (to.max - to.min) : mode === 'clamp' ? clamp(v, to.min, to.max) : v);
  const end = at + (clip.length ? clip[clip.length - 1][0] : 0), rest = l.filter(([t]) => t < at - 1e-6 || t > end + 1e-6);
  l.splice(0, l.length, ...[...rest, ...clip.map(([t, v, ...c]) => [+(at + t).toFixed(4), +conv(v).toFixed(4), ...structuredClone(c)])].sort((a, b) => a[0] - b[0]));
}
export function moveKeys(l, t0, t1, dt, dur) { for (const k of l) if (k[0] >= t0 - 1e-6 && k[0] <= t1 + 1e-6) k[0] = +clamp(k[0] + dt, 0, dur).toFixed(4); l.sort((a, b) => a[0] - b[0]); }
// Remove keyframes que estão na reta dos vizinhos (Ramer–Douglas–Peucker).
export function simplify(l, tol = 0.01) {
  if (l.length < 3) return l.slice(); const keep = new Uint8Array(l.length); keep[0] = keep[l.length - 1] = 1;
  const rec = (a, b) => { let bi = -1, bd = tol; for (let i = a + 1; i < b; i++) { const t = (l[i][0] - l[a][0]) / (l[b][0] - l[a][0] || 1), v = l[a][1] + (l[b][1] - l[a][1]) * t, d = Math.abs(l[i][1] - v); if (d > bd) { bd = d; bi = i; } } if (bi >= 0) { keep[bi] = 1; rec(a, bi); rec(bi, b); } };
  rec(0, l.length - 1); return l.filter((_, i) => keep[i]);
}
// Motion Mirroring: troca esquerda/direita e inverte os ângulos horizontais.
const NEG = new Set(['ParamAngleX', 'ParamAngleZ', 'ParamBodyAngleX', 'ParamBodyAngleZ', 'ParamEyeBallX']);
export function mirrorMotion(m, mo) {
  const out = {}, swap = (id) => { for (const [a, b] of [['L', 'R'], ['R', 'L']]) { const re = new RegExp(`(Param\\w*?)${a}(?=[A-Z]|$)`); if (re.test(id)) { const o = id.replace(re, `$1${b}`); if (m.params.some((p) => p.id === o)) return o; } } return id; };
  for (const [id, l] of Object.entries(mo.tracks)) { const p = m.params.find((q) => q.id === id), to = swap(id); out[to] = l.map(([t, v, ...c]) => [t, NEG.has(id) && p ? p.def - (v - p.def) : v, ...structuredClone(c)]); }
  return out;
}

// ---------- bordas: vértices que estão na borda da malha (aresta usada por um triângulo só) ----------
export function boundaryVerts(mesh) {
  const c = new Map(), key = (a, b) => (a < b ? a + ',' + b : b + ',' + a), t = mesh.tris;
  for (let i = 0; i < t.length; i += 3) for (const [a, b] of [[t[i], t[i + 1]], [t[i + 1], t[i + 2]], [t[i + 2], t[i]]]) c.set(key(a, b), (c.get(key(a, b)) || 0) + 1);
  const out = new Set(); for (const [k, n] of c) if (n === 1) for (const v of k.split(',')) out.add(+v); return out;
}
// ---------- ArtPath: malha em faixa ao longo de um traço ----------
// pts: [[x, y], ...] no modelo; devolve verts (pares: lado esquerdo, lado direito) e triângulos.
export function pathStrip(pts, width) {
  const h = width / 2, l = [pts[0]]; for (const q of pts.slice(1)) if (Math.hypot(q[0] - l[l.length - 1][0], q[1] - l[l.length - 1][1]) >= Math.max(6, width * 0.6)) l.push(q);
  if (l.length < 2) l.push([pts[pts.length - 1][0] + 1, pts[pts.length - 1][1]]);
  const dirAt = (i) => { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  const ext = l.map((q, i) => { const [dx, dy] = dirAt(i); return i === 0 ? [q[0] - dx * h, q[1] - dy * h] : i === l.length - 1 ? [q[0] + dx * h, q[1] + dy * h] : q; });
  const verts = [], tris = [];
  ext.forEach((q, i) => { const [dx, dy] = dirAt(i); verts.push(q[0] - dy * h, q[1] + dx * h, q[0] + dy * h, q[1] - dx * h); });
  for (let i = 0; i < ext.length - 1; i++) { const a = i * 2; tris.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  return { verts, tris, spine: l };
}
// ---------- timeline: interpolação por keyframe (k[2]: 'l' linear, 's' suave, 'c' degrau, 'b' Bézier com alças em k[3] = [x1, y1, x2, y2]) ----------
export function sampleTrack(l, t) {
  let i = 0; while (i < l.length - 1 && l[i + 1][0] <= t) i++; const a = l[i], b = l[i + 1]; if (!b || t <= a[0]) return a[1];
  let u = (t - a[0]) / (b[0] - a[0] || 1); if (a[2] === 's') u = u * u * (3 - 2 * u); else if (a[2] === 'c') u = 0; else if (a[2] === 'b') u = bezierY(a[3], u); return a[1] + (b[1] - a[1]) * u;
}
// Sem keyframe no trecho escolhido, vale para o intervalo onde o trecho está.
export function setInterp(l, t0, t1, k) {
  let on = l.filter((x) => x[0] >= t0 - 1e-6 && x[0] <= t1 + 1e-6); if (!on.length) on = l.filter((x, i) => x[0] <= t0 && l[i + 1]?.[0] > t0);
  for (const x of on) { if (k === 'b') { x[2] = 'b'; x[3] ||= [0.42, 0, 0.58, 1]; } else { x.length = 2; if (k !== 'l') x[2] = k; } }
  return on.length;
}
// Segmentos .motion3.json: 0 linear, 1 bézier, 2 degrau.
export function motion3Segments(l) {
  const seg = [l[0][0], l[0][1]];
  for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], d = (b[0] - a[0]) / 3; if (a[2] === 's') seg.push(1, a[0] + d, a[1], b[0] - d, b[1], b[0], b[1]); else if (a[2] === 'b') { const [x1, y1, x2, y2] = a[3], T = (x) => a[0] + x * (b[0] - a[0]), V = (y) => a[1] + y * (b[1] - a[1]); seg.push(1, T(x1), V(y1), T(x2), V(y2), b[0], b[1]); } else if (a[2] === 'c') seg.push(2, b[0], b[1]); else seg.push(0, b[0], b[1]); }
  return seg;
}

// ---------- copiar parâmetros de uma camada para outra (ex.: olho esquerdo -> direito) ----------
// Parâmetros de direção: no espelho, "para a esquerda" vira "para a direita" (o valor inverte).
export const DIR_PARAMS = /^Param(AngleX|AngleZ|BodyAngleX|BodyAngleZ|EyeBallX|BodyX|HairSide|BustX)/;
// ParamEyeLOpen <-> ParamEyeROpen, ...Left <-> ...Right. Só troca se o outro existir.
export function sideSwap(id, has) {
  const s = id.replace(/Left|Right/g, (x) => (x === 'Left' ? 'Right' : 'Left')).replace(/(?<=[a-z0-9])([LR])(?=[A-Z_]|$)/g, (x) => (x === 'L' ? 'R' : 'L'));
  return s !== id && has(s) ? s : id;
}
const restOf = (o) => (o.type === 'warp' ? warpRest(o) : o.verts);
function boxOf(r) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]); } return { x0, y0, w: x1 - x0 || 1, h: y1 - y0 || 1 }; }
// Para cada ponto do destino: os pontos da origem mais perto do mesmo lugar relativo (caixa normalizada),
// com pesos pelo inverso da distância. Assim funciona entre malhas de tamanhos e quantidades de pontos diferentes.
function resampler(src, dst, mirror) {
  const a = restOf(src), b = restOf(dst), A = boxOf(a), B = boxOf(b), n = a.length / 2, out = [];
  for (let i = 0; i < b.length; i += 2) {
    let u = (b[i] - B.x0) / B.w; const v = (b[i + 1] - B.y0) / B.h; if (mirror) u = 1 - u;
    const x = A.x0 + u * A.w, y = A.y0 + v * A.h, near = [];
    for (let j = 0; j < n; j++) { const d = Math.hypot((a[j * 2] - x) / A.w, (a[j * 2 + 1] - y) / A.h); near.push([d, j]); }
    near.sort((p, q) => p[0] - q[0]); const top = near.slice(0, 4);
    if (top[0][0] < 1e-6) out.push([[top[0][1], 1]]); else { const w = top.map(([d, j]) => [j, 1 / d ** 2]), s = w.reduce((t, [, q]) => t + q, 0); out.push(w.map(([j, q]) => [j, q / s])); }
  }
  return { map: out, sx: B.w / A.w, sy: B.h / A.h };
}
// Converte uma forma da origem para o destino (mesmo tipo de objeto).
function convertForm(src, dst, f, R, mirror) {
  if (!f) return emptyForm(dst);
  if (dst.type === 'rot') { const g = structuredClone(f); if (mirror) { g.a = -(g.a || 0); g.x = -(g.x || 0); } return g; }
  const g = emptyForm(dst), sx = R.sx * (mirror ? -1 : 1);
  if (f.d) for (let i = 0; i < R.map.length; i++) { let dx = 0, dy = 0; for (const [j, w] of R.map[i]) { dx += (f.d[j * 2] || 0) * w; dy += (f.d[j * 2 + 1] || 0) * w; } g.d[i * 2] = dx * sx; g.d[i * 2 + 1] = dy * R.sy; }
  for (const k of ['op', 'z']) if (k in f) g[k] = f[k];
  for (const k of ['mc', 'sc']) if (f[k]) g[k] = [...f[k]];
  if (f.t) { const t = { ...f.t }; t.x = (t.x || 0) * sx; t.y = (t.y || 0) * R.sy; if (mirror) { t.r = -(t.r || 0); t.kx = -(t.kx || 0); t.ky = -(t.ky || 0); } if (!isIdT(t)) g.t = t; }
  return g;
}
const kindOf = (o) => (o.type === 'rot' ? 'rot' : 'shape');
// Copia as chaves de src para dst. opts: { params: [ids] (null = todos), mirror, replace (padrão true) }.
// No espelho: troca lado (L/R) do parâmetro e inverte os de direção, para o movimento ir para o lado certo.
// Devolve quantos parâmetros foram copiados. Nunca mexe em src.
export function transferKeys(model, src, dst, opts = {}) {
  if ((!src.pivot && !dst.pivot) || src.type === 'rot' || dst.type === 'rot') return copyOver(model, src, dst, opts);
  // pivôs próprios: copia em relação ao centro das duas peças e depois devolve o pivô do destino
  const s = structuredClone(src), keep = dst.pivot; setPivot(model, s, null); setPivot(model, dst, null);
  try { return src === dst && !opts.mirror ? 0 : copyOver(model, s, dst, opts); } finally { if (keep) setPivot(model, dst, keep); }
}
function copyOver(model, src, dst, { params = null, mirror = false } = {}) {
  if (src === dst && !mirror) return 0; if (kindOf(src) !== kindOf(dst)) throw new Error('Só dá para colar entre peças do mesmo tipo (malha/grade com malha/grade, rotação com rotação).');
  const P = new Map(model.params.map((p) => [p.id, p])), has = (id) => P.has(id), R = dst.type === 'rot' ? null : resampler(src, dst, mirror);
  const want = (id) => !params || params.includes(id), map = (id) => (mirror ? sideSwap(id, has) : id), flip = (id) => mirror && DIR_PARAMS.test(id);
  const flipAt = (p, v) => p.def - (v - p.def);
  let n = 0;
  for (const [pid, k] of Object.entries(src.keys)) {
    if (!want(pid) || !P.has(pid)) continue; const q = map(pid), p = P.get(q) || P.get(pid);
    let rows = k.at.map((v, i) => [flip(pid) ? flipAt(p, v) : v, convertForm(src, dst, k.forms[i], R, mirror)]).filter(([v]) => v >= p.min - 1e-9 && v <= p.max + 1e-9).sort((a, b) => a[0] - b[0]);
    if (!rows.length) continue; dst.keys[q] = { at: rows.map((r) => r[0]), forms: rows.map((r) => r[1]) }; n++;
  }
  for (const c of Object.values(src.combo || {})) {
    if (!want(c.a) && !want(c.b)) continue; const a = map(c.a), b = map(c.b), pa = P.get(a), pb = P.get(b); if (!pa || !pb) continue;
    const ax = c.ax.map((v) => (flip(c.a) ? flipAt(pa, v) : v)), bx = c.bx.map((v) => (flip(c.b) ? flipAt(pb, v) : v));
    const ia = ax.map((v, i) => i).sort((i, j) => ax[i] - ax[j]), ib = bx.map((v, i) => i).sort((i, j) => bx[i] - bx[j]), forms = [];
    for (const j of ib) for (const i of ia) forms.push(convertForm(src, dst, c.forms[j * c.ax.length + i], R, mirror));
    (dst.combo ||= {})[a + '|' + b] = { a, b, ax: ia.map((i) => ax[i]), bx: ib.map((j) => bx[j]), forms };
  }
  return n;
}
// Deformador espelhado: cópia do outro lado do modelo, com as chaves espelhadas.
export function mirrorDeformer(model, d) {
  const c = structuredClone(d); c.id = 'd-' + Math.random().toString(36).slice(2, 10); c.name = (d.name.match(/esquerd|direit/i) ? d.name.replace(/esquerd/i, '§').replace(/direit/i, 'esquerd').replace('§', 'direit') : d.name + ' (espelho)'); c.keys = {}; c.combo = {};
  if (d.pivot) c.pivot = [model.w - d.pivot[0], d.pivot[1]];
  if (d.type === 'warp') c.rect = { ...d.rect, x: model.w - d.rect.x - d.rect.w };
  else { c.x = model.w - d.x; c.dir = Math.PI - (d.dir ?? -Math.PI / 2); }
  model.deformers.push(c); transferKeys(model, d, c, { mirror: true }); return c;
}
