// Diagnóstico do rig: só aponta, nunca corrige nem apaga nada.
import { Evaluator } from './engine.js';

const area = (p, a, b, c) => (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]);
// Devolve [{ kind, level: 'erro' | 'aviso', text, obj?, param?, value? }]
export function diagnose(M) {
  const out = [], add = (level, kind, text, x = {}) => out.push({ level, kind, text, ...x }), P = new Map(M.params.map((p) => [p.id, p])), objs = [...M.meshes, ...M.deformers], ids = new Set(objs.map((o) => o.id));
  for (const o of M.meshes) {
    const seen = new Map(); let same = 0, flat = 0; for (let i = 0; i < o.verts.length; i += 2) { const k = Math.round(o.verts[i] * 2) + ',' + Math.round(o.verts[i + 1] * 2); if (seen.has(k)) same++; else seen.set(k, i); } if (same) add('aviso', 'pontos', `${o.name}: ${same} ponto(s) em cima de outro`, { obj: o.id });
    for (let i = 0; i < o.tris.length; i += 3) if (Math.abs(area(o.verts, o.tris[i], o.tris[i + 1], o.tris[i + 2])) < 0.05) flat++; if (flat) add('aviso', 'triangulos', `${o.name}: ${flat} triângulo(s) sem área`, { obj: o.id });
    if (!o.tris.length) add('erro', 'malha', `${o.name}: está sem malha e não aparece`, { obj: o.id }); if (!M.textures.some((t) => t.id === o.tex) && !o.path) add('erro', 'imagem', `${o.name}: a imagem não existe mais`, { obj: o.id });
    for (const m of o.mask || []) if (!M.meshes.some((x) => x.id === m)) add('erro', 'recorte', `${o.name}: o recorte aponta para uma peça apagada`, { obj: o.id });
  }
  for (const o of objs) { if (o.parent && !ids.has(o.parent)) add('erro', 'ligacao', `${o.name}: está dentro de um deformador apagado`, { obj: o.id }); for (const k of Object.keys(o.keys || {})) if (!P.has(k)) add('aviso', 'ligacao', `${o.name}: tem chaves de um parâmetro que não existe (${k})`, { obj: o.id }); }
  // dobras: compara cada triângulo com a pose de repouso, em cada chave de cada parâmetro
  const ev = new Evaluator(M), V = ev.defaults(), rest = new Map(ev.run(V).map((r) => [r.mesh.id, Float64Array.from(r.pts)])), moved = new Map(), stops = new Map(M.params.map((p) => [p.id, new Set()]));
  for (const o of objs) for (const [k, q] of Object.entries(o.keys || {})) for (const v of q.at) stops.get(k)?.add(v);
  for (const p of M.params) for (const v of stops.get(p.id)) {
    if (Math.abs(v - p.def) < 1e-6) continue; for (const r of ev.run({ ...V, [p.id]: v })) {
      const a = rest.get(r.mesh.id), b = r.pts, T = r.mesh.tris; let flip = 0, big = 0, tot = 0, far = 0; for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i] - b[i])); if (far > 0.01) { if (!moved.has(p.id)) moved.set(p.id, new Set()); moved.get(p.id).add(r.mesh.id); } else continue;
      for (let i = 0; i < T.length; i += 3) { const s = area(a, T[i], T[i + 1], T[i + 2]), q = area(b, T[i], T[i + 1], T[i + 2]); if (Math.abs(s) < 1) continue; tot++; if (s * q < 0 && Math.abs(q) > Math.abs(s) * 0.02) flip++; else if (Math.abs(q) > Math.abs(s) * 8) big++; }
      const where = { obj: r.mesh.id, param: p.id, value: v }; if (flip && flip < tot) add('erro', 'dobra', `${r.mesh.name}: ${flip} de ${tot} triângulos viram do avesso em ${p.name} = ${+v.toFixed(2)}`, where); else if (flip) add('aviso', 'espelhada', `${r.mesh.name}: a peça inteira vira espelhada em ${p.name} = ${+v.toFixed(2)}`, where); if (big) add('aviso', 'esticada', `${r.mesh.name}: ${big} triângulo(s) esticam mais de 8 vezes em ${p.name} = ${+v.toFixed(2)}`, where);
    }
  }
  // física e expressões
  const drives = new Map(); for (const ph of M.physics) {
    for (const i of ph.inputs) if (!P.has(i.param)) add('aviso', 'fisica', `Física ${ph.name}: a entrada ${i.param} não existe`); if (ph.on === false) continue;
    for (const o of ph.outputs) { if (!P.has(o.param)) { add('erro', 'fisica', `Física ${ph.name}: a saída ${o.param} não existe`); continue; } if (drives.has(o.param) && drives.get(o.param) !== ph) add('aviso', 'conflito', `${P.get(o.param).name}: recebe de duas físicas (${drives.get(o.param).name} e ${ph.name})`, { param: o.param }); drives.set(o.param, ph); if (!moved.has(o.param) && !M.physics.some((q) => q !== ph && q.inputs.some((i) => i.param === o.param))) add('aviso', 'semefeito', `Física ${ph.name}: ${P.get(o.param).name} não move nenhuma peça ainda (faltam chaves)`, { param: o.param }); }
    if (ph.inputs.some((i) => ph.outputs.some((o) => o.param === i.param))) add('aviso', 'conflito', `Física ${ph.name}: usa a própria saída como entrada`);
  }
  for (const t of M.tracking?.map || []) if (t.on !== false && drives.has(t.param)) add('aviso', 'conflito', `${P.get(t.param)?.name || t.param}: a câmera e a física ${drives.get(t.param).name} mexem no mesmo parâmetro`, { param: t.param });
  for (const e of M.expressions) for (const s of e.set || []) if (!P.has(s.param)) add('aviso', 'expressao', `Expressão ${e.name}: usa um parâmetro que não existe (${s.param})`);
  out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'erro' ? -1 : 1)); out.influence = moved; return out;
}
