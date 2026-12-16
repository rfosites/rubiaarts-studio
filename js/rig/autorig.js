// Rig automático (modelo de partida): lê os nomes das camadas e a posição de cada peça e monta
// deformadores, chaves e física para os parâmetros padrão. É um ponto de partida: a artista
// refina cada forma depois, no editor. Nomes aceitos em português e inglês.
import { addKey, findParam, newRot, newWarp, warpRest, reparent } from './engine.js';
import { addPhysics } from './physics.js';
import { typeOf, fold, library } from './keywords.js';
import { rigObject } from './objrig.js';

const HAIR = new Set(['cabelo', 'franja', 'mecha', 'rabo', 'tranca']);
const KIND = { sobrancelha: 'brow', iris: 'iris', olho: 'eye', lingua: 'tongue', boca: 'mouth', bochecha: 'cheek', nariz: 'nose', orelha: 'ear', rosto: 'face' };
// Tipo da peça para o rig automático, pela biblioteca central de palavras-chave (keywords.js).
export function kindOf(name) {
  const t = typeOf(name); if (!t) return 'body';
  if (HAIR.has(t.id)) { const n = fold(name); return /tras|atras|back|costa/.test(n) ? 'hairBack' : /lado|side|lateral/.test(n) || ['rabo', 'tranca', 'mecha'].includes(t.id) ? 'hairSide' : 'hairFront'; }
  return KIND[t.id] || (t.phys ? 'obj:' + t.id : 'body');
}
const HEAD = new Set(['face', 'eye', 'iris', 'brow', 'mouth', 'tongue', 'cheek', 'nose', 'ear', 'hairFront', 'hairSide', 'hairBack']);
const FEATURES = new Set(['eye', 'iris', 'brow', 'mouth', 'tongue', 'cheek', 'nose']);

function box(meshes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const m of meshes) for (let i = 0; i < m.verts.length; i += 2) { const x = m.verts[i], y = m.verts[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return meshes.length ? { x: x0, y: y0, w: x1 - x0 || 1, h: y1 - y0 || 1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, x1, y1 } : null;
}
const pad = (b, k) => ({ x: b.x - b.w * k, y: b.y - b.h * k, w: b.w * (1 + 2 * k), h: b.h * (1 + 2 * k) });

function warpKey(m, d, pid, v, fn) {
  const p = findParam(m, pid); if (!p) return; const f = addKey(d, p, v), r = warpRest(d), C = d.cols, R = d.rows;
  for (let j = 0, k = 0; j <= R; j++) for (let i = 0; i <= C; i++, k += 2) { const [dx, dy] = fn(i / C, j / R, r[k], r[k + 1]); f.d[k] += dx; f.d[k + 1] += dy; }
}
function meshKey(m, mesh, pid, v, fn, op = 0) {
  const p = findParam(m, pid); if (!p) return; const f = addKey(mesh, p, v);
  for (let i = 0; i < mesh.verts.length; i += 2) { const [dx, dy] = fn(mesh.verts[i], mesh.verts[i + 1]); f.d[i] += dx; f.d[i + 1] += dy; }
  f.op += op;
}
const S = Math.sin, PI = Math.PI;

// Devolve um resumo do que foi feito.
export function autoRig(m) {
  // começa limpo: tudo volta para a raiz, sem deformadores nem chaves
  for (const x of m.meshes) if (x.parent) reparent(m, x, null);
  m.deformers = []; m.physics = []; m.ik = []; for (const x of m.meshes) x.keys = {};
  const partName = (id) => { const out = []; let p = m.parts.find((q) => q.id === id), g = 0; while (p && g++ < 20) { out.push(p.name); p = m.parts.find((q) => q.id === p.parent); } return out.join(' '); };
  const kinds = new Map(m.meshes.map((x) => { let k = kindOf(x.name); if (k === 'body') k = kindOf(x.name + ' ' + partName(x.part)); return [x, k]; }));
  const of = (...k) => m.meshes.filter((x) => k.includes(kinds.get(x)));
  const all = box(m.meshes); if (!all) throw new Error('O modelo não tem peças.');
  const done = [];
  const add = (d) => { m.deformers.push(d); return d; };

  // corpo
  const rotBody = add(newRot('Corpo: girar', all.cx, all.y1 - all.h * 0.04, { len: all.h * 0.25 }));
  const pb = findParam(m, 'ParamBodyAngleZ'); if (pb) { addKey(rotBody, pb, -10).a = 4; addKey(rotBody, pb, 10).a = -4; }
  const warpBody = add(newWarp('Corpo', pad(all, 0.04), 4, 4, { parent: rotBody.id }));
  const W = all.w, H = all.h;
  for (const s of [-1, 1]) {
    warpKey(m, warpBody, 'ParamBodyAngleX', s * 10, (u, v) => [s * W * 0.035 * (1 - v) * (0.5 + 0.5 * S(PI * u)), 0]);
    warpKey(m, warpBody, 'ParamBodyAngleY', s * 10, (u, v) => [0, -s * H * 0.012 * (1 - v)]);
  }
  warpKey(m, warpBody, 'ParamBreath', 1, (u, v) => [(u - 0.5) * W * 0.012 * S(PI * v), -H * 0.006 * (1 - v)]);
  done.push('corpo (virar, inclinar, respiração)');

  const headMeshes = m.meshes.filter((x) => HEAD.has(kinds.get(x)));
  let face = box(of('face')) || box(of('eye', 'iris', 'brow', 'mouth', 'nose'));
  if (!face || !headMeshes.length) { for (const x of m.meshes) reparent(m, x, warpBody.id); return { done, hint: 'Não achei peças de rosto pelos nomes (rosto, olho, boca, cabelo...). Renomeie as camadas e rode de novo, ou monte à mão.' }; }
  if (!of('face').length) face = { ...face, y: face.y - face.h * 0.6, h: face.h * 2, x: face.x - face.w * 0.3, w: face.w * 1.6, y1: face.y1 + face.h * 0.4 };

  // cabeça
  const head = box(headMeshes);
  const rotHead = add(newRot('Cabeça: inclinar', face.cx, face.y1 - face.h * 0.05, { parent: warpBody.id, len: face.h * 0.6 }));
  const pz = findParam(m, 'ParamAngleZ'); if (pz) { addKey(rotHead, pz, -30).a = 12; addKey(rotHead, pz, 30).a = -12; }
  const warpHead = add(newWarp('Cabeça', pad(head, 0.06), 4, 4, { parent: rotHead.id }));
  const hw = head.w, hh = head.h;
  for (const s of [-1, 1]) {
    warpKey(m, warpHead, 'ParamAngleX', s * 30, (u, v) => [s * hw * 0.06 * S(PI * u) * (0.6 + 0.4 * S(PI * v)), 0]);
    warpKey(m, warpHead, 'ParamAngleY', s * 30, (u, v) => [0, -s * hh * 0.045 * S(PI * v) * (0.6 + 0.4 * S(PI * u))]);
  }
  done.push('cabeça (virar, subir e descer, inclinar)');
  const feat = box(of(...FEATURES)), warpFace = feat && add(newWarp('Rosto: detalhes', pad(feat, 0.2), 3, 3, { parent: warpHead.id }));
  if (warpFace) for (const s of [-1, 1]) { warpKey(m, warpFace, 'ParamAngleX', s * 30, (u) => [s * face.w * 0.07 * (0.7 + 0.3 * S(PI * u)), 0]); warpKey(m, warpFace, 'ParamAngleY', s * 30, (u, v) => [0, -s * face.h * 0.05 * (0.7 + 0.3 * S(PI * v))]); }

  // cabelo
  const hairWarp = (kind, name, pid, parent, para) => {
    const l = of(kind), b = box(l); if (!b) return null;
    const d = add(newWarp(name, pad(b, 0.05), 3, 3, { parent: parent.id }));
    for (const s of [-1, 1]) { warpKey(m, d, pid, s, (u, v) => [s * b.w * 0.09 * v ** 1.5, -Math.abs(s) * b.h * 0.01 * v]); if (para) warpKey(m, d, 'ParamAngleX', s * 30, () => [s * para * hw, 0]); }
    for (const x of l) reparent(m, x, d.id); return d;
  };
  const hf = hairWarp('hairFront', 'Franja', 'ParamHairFront', warpHead, 0.03), hs = hairWarp('hairSide', 'Cabelo do lado', 'ParamHairSide', warpHead, 0.015), hb = hairWarp('hairBack', 'Cabelo de trás', 'ParamHairBack', rotHead, -0.035);
  if (hf) addPhysics(m, 'cabeloFrente'); if (hs) addPhysics(m, 'cabeloLado'); if (hb) addPhysics(m, 'cabeloTras');
  if (hf || hs || hb) done.push('cabelo com física');

  // acessórios e roupas com física própria (laço, brinco, capa, cauda...): um parâmetro e um balanço para cada tipo e lado
  const lib = library(), objs = new Map();
  for (const x of m.meshes) { const k = kinds.get(x); if (!k.startsWith('obj:') || x.parent) continue; const b = box([x]), inHead = b.cy < face.y1 + face.h * 0.3 && b.cx > head.x - head.w * 0.2 && b.cx < head.x1 + head.w * 0.2, side = Math.abs(b.cx - face.cx) < face.w * 0.15 ? '' : b.cx > face.cx ? 'L' : 'R', key = k + side; if (!objs.has(key)) objs.set(key, { t: lib.find((q) => 'obj:' + q.id === k), side, list: [], inHead }); objs.get(key).list.push(x); }
  for (const [, g] of objs) {
    if (!g.t) continue; const base = 'Param' + g.t.id[0].toUpperCase() + g.t.id.slice(1) + (g.side || ''), name = g.t.name + (g.side ? (g.side === 'L' ? ' esquerdo(a)' : ' direito(a)') : '') + ': balanço';
    for (const x of g.list) reparent(m, x, g.inHead ? warpHead.id : warpBody.id);
    rigObject(m, { id: base, name, meshes: g.list, motion: 'balanco', phys: g.t.phys, group: 'objetos', type: g.t.id });
    done.push(name.toLowerCase() + ' com física');
  }

  // peças no lugar
  for (const x of m.meshes) {
    const k = kinds.get(x); if (x.parent) continue;
    reparent(m, x, FEATURES.has(k) && warpFace ? warpFace.id : HEAD.has(k) ? warpHead.id : warpBody.id);
  }

  // olhos, por lado. "L" = olho esquerdo da personagem = lado direito da tela.
  for (const side of ['L', 'R']) {
    const pick = (k) => of(k).filter((x) => (box([x]).cx > face.cx) === (side === 'L'));
    const eyes = pick('eye'), iris = pick('iris'), eb = box([...eyes, ...iris]);
    if (eb) {
      const line = eb.y + eb.h * 0.65, close = (x, y) => [0, line + (y - line) * 0.08 - y], smile = (x, y) => { const u = (x - eb.x) / eb.w; return [0, line - eb.h * 0.14 * S(PI * u) + (y - line) * 0.1 - y]; };
      for (const x of eyes) { meshKey(m, x, `ParamEye${side}Open`, 0, close); meshKey(m, x, `ParamEye${side}Smile`, 1, smile); }
      for (const x of iris) {
        meshKey(m, x, `ParamEye${side}Open`, 0, close, -1); meshKey(m, x, `ParamEye${side}Smile`, 1, smile, -1);
        for (const s of [-1, 1]) { meshKey(m, x, 'ParamEyeBallX', s, () => [s * eb.w * 0.16, 0]); meshKey(m, x, 'ParamEyeBallY', s, () => [0, -s * eb.h * 0.14]); }
      }
      done.push(`olho ${side === 'L' ? 'esquerdo' : 'direito'} (abrir, sorriso${iris.length ? ', pupilas' : ''})`);
    }
    const brows = pick('brow'), bb = box(brows);
    if (bb) for (const x of brows) for (const s of [-1, 1]) {
      meshKey(m, x, `ParamBrow${side}Y`, s, () => [0, -s * face.h * 0.035]);
      const a = ((side === 'L' ? 1 : -1) * s * 12 * PI) / 180, c = Math.cos(a), n = Math.sin(a);
      meshKey(m, x, `ParamBrow${side}Angle`, s, (px, py) => { const dx = px - bb.cx, dy = py - bb.cy; return [bb.cx + dx * c - dy * n - px, bb.cy + dx * n + dy * c - py]; });
    }
    if (bb) done.push(`sobrancelha ${side === 'L' ? 'esquerda' : 'direita'}`);
  }
  // boca
  const mouth = of('mouth', 'tongue'), mb = box(mouth);
  if (mb) {
    const extra = Math.max(mb.h * 1.2, face.h * 0.06);
    for (const x of mouth) {
      meshKey(m, x, 'ParamMouthOpenY', 1, (px, py) => [-(px - mb.cx) * 0.12, ((py - mb.y) / mb.h) * extra]);
      for (const s of [-1, 1]) meshKey(m, x, 'ParamMouthForm', s, (px) => { const u = Math.abs((px - mb.cx) / (mb.w / 2)); return [0, -s * face.h * 0.022 * u * u + s * face.h * 0.006]; });
    }
    done.push('boca (abrir, sorriso e tristeza)');
  }
  for (const x of of('tongue')) { x.opacity = 0; meshKey(m, x, 'ParamTongue', 1, () => [0, face.h * 0.01], 1); }
  for (const x of of('cheek')) { x.opacity = 0; meshKey(m, x, 'ParamCheek', 1, () => [0, 0], 1); }
  if (of('cheek').length) done.push('bochechas coradas');
  return { done, hint: '' };
}
