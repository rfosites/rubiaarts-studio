// Camada de alterações por cima da personagem: o que uma expressão (ou uma aparência) muda fica guardado
// só nela, como diferenças por objeto. A personagem original nunca é tocada.
// over = { meshes: { set: { id: {...} }, del: [id], add: [objeto] }, deformers: ..., ... }
const LISTS = ['meshes', 'deformers', 'parts', 'params', 'ik', 'glue'];
const GEO = ['verts', 'tris', 'uv', 'skin', 'path', 'rect', 'cols', 'rows']; // mudou um, guarda todos (dependem uns dos outros)
const js = JSON.stringify, clone = (x) => (x === undefined ? undefined : structuredClone(x));
const size = (o) => (o.type === 'warp' ? (o.cols + 1) * (o.rows + 1) : o.verts ? o.verts.length : 0);

function diffObj(a, b, skip) {
  const e = {}, geo = GEO.some((k) => js(a[k]) !== js(b[k]));
  if (geo) { e.geo = {}; for (const k of [...GEO, 'keys', 'combo']) if (b[k] !== undefined) e.geo[k] = clone(b[k]); }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === 'id' || GEO.includes(k) || (geo && (k === 'keys' || k === 'combo'))) continue;
    if (k === 'keys' || k === 'combo') {
      const A = a[k] || {}, B = b[k] || {}, d = {};
      for (const p of new Set([...Object.keys(A), ...Object.keys(B)])) if (p !== skip && js(A[p]) !== js(B[p])) d[p] = B[p] === undefined ? null : clone(B[p]);
      if (Object.keys(d).length) { e[k] = d; e.n = size(b); }
    } else if (js(a[k]) !== js(b[k])) { if (b[k] === undefined) (e.unset ||= []).push(k); else (e.set ||= {})[k] = clone(b[k]); }
  }
  return Object.keys(e).length ? e : null;
}
function patchObj(o, e) {
  const r = { ...o, ...(e.geo || {}), ...(e.set || {}) };
  if (e.geo) for (const k of GEO) if (e.geo[k] === undefined) delete r[k];
  for (const k of e.unset || []) delete r[k];
  for (const k of ['keys', 'combo']) if (e[k] && e.n === size(r)) { r[k] = { ...(r[k] || {}) }; for (const p in e[k]) if (e[k][p] === null) delete r[k][p]; else r[k][p] = e[k][p]; }
  return r;
}
// skip: parâmetro próprio da expressão (as formas dele já são exclusivas e ficam nas chaves da personagem).
export function diffModel(base, work, skip) {
  const over = {};
  for (const L of LISTS) {
    const A = new Map((base[L] || []).map((x) => [x.id, x])), B = new Map((work[L] || []).map((x) => [x.id, x])), r = {};
    for (const [id, b] of B) { const a = A.get(id); if (!a) (r.add ||= []).push(clone(b)); else { const d = diffObj(a, b, skip); if (d) (r.set ||= {})[id] = d; } }
    const del = [...A.keys()].filter((id) => !B.has(id)); if (del.length) r.del = del;
    if (Object.keys(r).length) over[L] = r;
  }
  return Object.keys(over).length ? over : null;
}
// Devolve um modelo novo que divide com o original tudo o que não mudou (não copia nem altera o original).
export function applyOver(model, over) {
  if (!over) return model; const m = { ...model };
  for (const L of LISTS) {
    const r = over[L]; if (!r) continue; const del = new Set(r.del || []), have = new Set();
    m[L] = (model[L] || []).filter((x) => !del.has(x.id)).map((x) => { have.add(x.id); return r.set?.[x.id] ? patchObj(x, r.set[x.id]) : x; });
    for (const x of r.add || []) if (!have.has(x.id)) m[L].push(x);
  }
  return m;
}
// Fecha a edição: junta a cópia de trabalho na personagem original. Só muda o registro da expressão ou aparência
// e as formas do parâmetro exclusivo dela.
export function commit(base, work, kind, id) {
  const list = kind === 'exp' ? 'expressions' : 'looks', t = (base[list] || []).find((x) => x.id === id); if (!t) return base;
  const doc = { ...base, name: work.name, textures: work.textures }, pid = kind === 'exp' ? t.param : null;
  if (pid) for (const L of ['meshes', 'deformers']) {
    const W = new Map(work[L].map((x) => [x.id, x]));
    doc[L] = base[L].map((o) => { const w = W.get(o.id); if (!w || GEO.some((k) => js(o[k]) !== js(w[k])) || js(o.keys[pid]) === js(w.keys[pid])) return o; const keys = { ...o.keys }; if (w.keys[pid]) keys[pid] = clone(w.keys[pid]); else delete keys[pid]; return { ...o, keys }; });
  }
  const over = diffModel(doc, work, pid), n = { ...t }; if (over) n.over = over; else delete n.over;
  doc[list] = base[list].map((x) => (x === t ? n : x)); return doc;
}
export const activeLook = (m) => (m.looks || []).find((l) => l.id === m.present?.look) || null;
// Imagens em uso, contando as que só existem dentro de uma expressão ou aparência.
export function texturesOf(m) {
  const s = new Set((m.meshes || []).map((x) => x.tex));
  for (const x of [...(m.expressions || []), ...(m.looks || [])]) { const o = x.over?.meshes; if (!o) continue; for (const a of o.add || []) s.add(a.tex); for (const e of Object.values(o.set || {})) if (e.set?.tex) s.add(e.set.tex); }
  return s;
}

// Mistura, com peso w, o que muda de B (sem a expressão) para E (com ela) na lista L que vai ser desenhada.
export function mixLists(L, B, E, w) {
  if (w <= 0) return L; w = Math.min(1, w); const by = new Map(B.map((x) => [x.mesh.id, x])), eb = new Map(E.map((x) => [x.mesh.id, x])), out = [];
  const lerp = (x, b, e, d) => (b || e ? [0, 1, 2].map((j) => (x?.[j] ?? d) + ((e?.[j] ?? d) - (b?.[j] ?? d)) * w) : x);
  for (const x of L) {
    const b = by.get(x.mesh.id), e = eb.get(x.mesh.id); if (!b) { out.push(x); continue; }
    if (!e) { if (w < 1) out.push({ ...x, op: x.op * (1 - w) }); continue; }
    if (e.mesh.uv !== b.mesh.uv || e.mesh.tris !== b.mesh.tris || e.mesh.tex !== b.mesh.tex || e.pts.length !== x.pts.length) { if (w < 1) out.push({ ...x, op: x.op * (1 - w) }); out.push({ ...e, op: e.op * w }); continue; }
    const pts = Float64Array.from(x.pts); for (let i = 0; i < pts.length; i++) pts[i] += (e.pts[i] - b.pts[i]) * w;
    out.push({ ...x, mesh: w >= 0.5 ? e.mesh : x.mesh, pts, op: Math.max(0, Math.min(1, x.op + (e.op - b.op) * w)), z: x.z + (e.z - b.z) * w, mul: lerp(x.mul, b.mul, e.mul, 1), scr: lerp(x.scr, b.scr, e.scr, 0) });
  }
  for (const e of E) if (!by.has(e.mesh.id)) out.push({ ...e, op: e.op * w });
  return out.sort((a, b) => a.z - b.z);
}
