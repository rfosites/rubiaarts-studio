// Liga um parâmetro a objetos escolhidos (laço, capa, brinco, qualquer peça): cria um deformador em
// volta deles, as chaves do movimento e, se pedido, a física com o perfil do tipo do objeto.
// Usado pela janela "Novo parâmetro" e pelo rig automático.
import { Evaluator, addKey, findParam, newParam, newRot, newWarp, warpRest, reparent, inverseTo, rid } from './engine.js';

export const MOTIONS = { balanco: 'Balançar (a ponta solta mexe)', girar: 'Girar em torno do topo', x: 'Mover para os lados', y: 'Mover para cima e para baixo', esticar: 'Esticar e encolher' };

// Caixa das peças no espaço de repouso de `parent` (para o deformador novo nascer no lugar certo).
function restBox(m, meshes, parent) {
  const e = new Evaluator(m); e.run(e.defaults()); const pts = [];
  for (const x of meshes) pts.push(...e.drawList.find((d) => d.mesh.id === x.id).pts);
  const loc = Float64Array.from(pts); if (parent) inverseTo(e, parent, loc);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < loc.length; i += 2) { x0 = Math.min(x0, loc[i]); x1 = Math.max(x1, loc[i]); y0 = Math.min(y0, loc[i + 1]); y1 = Math.max(y1, loc[i + 1]); }
  return { x: x0, y: y0, w: x1 - x0 || 1, h: y1 - y0 || 1 };
}

// o: { id, name, meshes: [malhas], motion, phys: {chain,len,...} | null, group, keywords, type }
// Devolve { param, deformer, physics }.
export function rigObject(m, o) {
  const meshes = o.meshes.filter(Boolean); if (!meshes.length) throw new Error('Escolha pelo menos uma peça.');
  let p = findParam(m, o.id);
  if (!p) { p = newParam(o.id, o.name, -1, 1, 0, o.group || 'objetos'); m.params.push(p); }
  Object.assign(p, { objects: meshes.map((x) => x.id), keywords: o.keywords || [], type: o.type || null, motion: o.motion });
  const parent = meshes[0].parent || null, b = restBox(m, meshes, parent), pad = 0.08, r = { x: b.x - b.w * pad, y: b.y - b.h * pad, w: b.w * (1 + 2 * pad), h: b.h * (1 + 2 * pad) };
  let d;
  if (o.motion === 'girar') {
    d = newRot(o.name + ': girar', b.x + b.w / 2, b.y, { parent, len: Math.max(30, b.h * 0.6), dir: Math.PI / 2 });
    m.deformers.push(d); for (const x of meshes) reparent(m, x, d.id);
    addKey(d, p, -1).a = -15; addKey(d, p, 1).a = 15;
  } else {
    d = newWarp(o.name, r, 3, 3, { parent }); m.deformers.push(d); for (const x of meshes) reparent(m, x, d.id);
    const C = d.cols, R = d.rows, rest = warpRest(d);
    for (const s of [-1, 1]) {
      const f = addKey(d, p, s);
      for (let j = 0, k = 0; j <= R; j++) for (let i = 0; i <= C; i++, k += 2) {
        const u = i / C, v = j / R; let dx = 0, dy = 0;
        if (o.motion === 'x') dx = s * r.w * 0.15; else if (o.motion === 'y') dy = -s * r.h * 0.15;
        else if (o.motion === 'esticar') { dy = (rest[k + 1] - r.y) * 0.18 * s; dx = -(u - 0.5) * r.w * 0.08 * s; }
        else dx = s * r.w * 0.14 * v ** 1.5; // balanço: o topo fica preso, a ponta mexe
        f.d[k] += dx; f.d[k + 1] += dy;
      }
    }
  }
  d.param = p.id;
  let physics = null;
  if (o.phys) {
    const q = o.phys;
    physics = { id: 'ph-' + rid(), name: o.name, on: true, chain: q.chain ?? 2, len: q.len ?? 50, mobility: q.mobility ?? 0.95, delay: q.delay ?? 0.85, accel: q.accel ?? 1.4, gravity: q.gravity ?? 1, wind: 0,
      inputs: [{ param: 'ParamAngleX', w: q.head ?? 0.6, kind: 'x' }, { param: 'ParamAngleZ', w: q.head ?? 0.6, kind: 'angle' }, { param: 'ParamBodyAngleX', w: q.body ?? 0.4, kind: 'x' }, { param: 'ParamBodyAngleZ', w: q.body ?? 0.4, kind: 'angle' }].filter((i) => findParam(m, i.param)),
      outputs: [{ param: p.id, w: 1, seg: q.chain ?? 2, scale: q.swing ?? 1 }], forParam: p.id };
    m.physics = m.physics.filter((x) => x.forParam !== p.id); m.physics.push(physics);
  }
  return { param: p, deformer: d, physics };
}
