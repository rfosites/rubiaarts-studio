// Mapa das conexões da personagem: quem mexe em quê. Só muda o que a pessoa mandar ligar ou desligar.
import { el, ask, confirmBox } from '../ui.js';
import { addKey, canParent, reparent, findParam, objectById } from './engine.js';
import { diagnose } from './diag.js';

// nós: { id, col, name, kind, ref }. fios: { a, b, kind } (ids dos nós)
export function graph(M) {
  const N = new Map(), E = [], add = (id, col, name, kind, ref) => N.set(id, { id, col, name, kind, ref }), wire = (a, b, kind) => { if (N.has(a) && N.has(b)) E.push({ a, b, kind }); else if (N.has(a) || N.has(b)) E.push({ a, b, kind, lost: true }); };
  for (const p of M.params) if (!p.exp) add('p:' + p.id, 1, p.name, 'param', p); for (const h of M.physics) add('f:' + h.id, 0, h.name, 'fisica', h); for (const e of M.expressions) add('e:' + e.id, 0, e.name, 'expr', e); for (const m of M.motions || []) add('a:' + m.id, 0, m.name, 'anim', m);
  for (const d of M.deformers) add('o:' + d.id, 2, d.name, 'def', d); for (const o of [...M.meshes].sort((a, b) => b.z - a.z)) add('o:' + o.id, 3, o.name, 'peca', o);
  const byExp = new Map(M.expressions.map((e) => [e.param, e]));
  for (const h of M.physics) { for (const i of h.inputs) wire('p:' + i.param, 'f:' + h.id, 'entrada'); for (const o of h.outputs) wire('f:' + h.id, 'p:' + o.param, 'saida'); }
  for (const e of M.expressions) for (const s of e.set || []) wire('e:' + e.id, 'p:' + s.param, 'ajuste'); for (const m of M.motions || []) for (const k of Object.keys(m.tracks || {})) wire('a:' + m.id, 'p:' + k, 'trilha');
  for (const o of [...M.deformers, ...M.meshes]) { if (o.parent) wire('o:' + o.parent, 'o:' + o.id, 'dentro'); for (const k of Object.keys(o.keys || {})) { const e = byExp.get(k); if (e) wire('e:' + e.id, 'o:' + o.id, 'forma'); else wire('p:' + k, 'o:' + o.id, 'chave'); } for (const m of o.mask || []) wire('o:' + m, 'o:' + o.id, 'recorte'); }
  return { nodes: [...N.values()], edges: E };
}
export const SAYS = { entrada: 'alimenta', saida: 'mexe', ajuste: 'ajusta', trilha: 'anima', dentro: 'contém', forma: 'muda a forma de', chave: 'move', recorte: 'recorta' };
const bare = (id) => id.slice(2);
export function unlink(M, e) {
  const a = bare(e.a), b = bare(e.b);
  if (e.kind === 'entrada') { const h = M.physics.find((x) => x.id === b); h.inputs = h.inputs.filter((i) => i.param !== a); } else if (e.kind === 'saida') { const h = M.physics.find((x) => x.id === a); h.outputs = h.outputs.filter((o) => o.param !== b); } else if (e.kind === 'ajuste') { const x = M.expressions.find((q) => q.id === a); x.set = x.set.filter((s) => s.param !== b); } else if (e.kind === 'trilha') delete M.motions.find((m) => m.id === a).tracks[b];
  else if (e.kind === 'recorte') { const o = objectById(M, b); o.mask = o.mask.filter((m) => m !== a); } else if (e.kind === 'dentro') { const o = objectById(M, b); if (objectById(M, a)) reparent(M, o, null); else o.parent = null; }
  else { const o = objectById(M, b), pid = e.kind === 'forma' ? M.expressions.find((x) => x.id === a)?.param : a; delete o.keys[pid]; if (o.opk) delete o.opk[pid]; for (const c in o.combo || {}) if (o.combo[c].a === pid || o.combo[c].b === pid) delete o.combo[c]; }
}
// O que pode ser ligado a partir de um nó: [[tipo, texto, destinos]]
export function choices(M, n) {
  const P = M.params.filter((p) => !p.exp).map((p) => [p.id, p.name]), O = [...M.deformers, ...M.meshes], ref = n.ref;
  if (n.kind === 'param') return [['chave', 'Mover a peça ou o deformador', O.filter((o) => !o.keys[ref.id]).map((o) => [o.id, o.name])], ['entrada', 'Alimentar a física', M.physics.filter((h) => !h.inputs.some((i) => i.param === ref.id)).map((h) => [h.id, h.name])]];
  if (n.kind === 'fisica') return [['saida', 'Mexer no parâmetro', P.filter(([id]) => !ref.outputs.some((o) => o.param === id))], ['entrada2', 'Receber do parâmetro', P.filter(([id]) => !ref.inputs.some((i) => i.param === id))]]; if (n.kind === 'expr') return [['ajuste', 'Ajustar o parâmetro', P.filter(([id]) => !(ref.set || []).some((s) => s.param === id))]];
  if (n.kind === 'anim') return []; const out = [['chave2', 'Ser movido pelo parâmetro', P.filter(([id]) => !ref.keys[id])], ['dentro2', 'Ficar dentro do deformador', M.deformers.filter((d) => d !== ref && d.id !== ref.parent && canParent(M, ref, d.id)).map((d) => [d.id, d.name])]]; if (n.kind === 'peca') out.push(['recorte2', 'Aparecer só dentro da peça', M.meshes.filter((o) => o !== ref && !(ref.mask || []).includes(o.id)).map((o) => [o.id, o.name])]); return out;
}
const keyUp = (o, p) => { for (const v of new Set([p.min, p.def, p.max])) addKey(o, p, v); }; // formas neutras: nada muda na tela até deformar
export function link(M, n, kind, to) {
  const r = n.ref; if (kind === 'chave') keyUp(objectById(M, to), r); else if (kind === 'chave2') keyUp(r, findParam(M, to)); else if (kind === 'entrada') M.physics.find((h) => h.id === to).inputs.push({ param: r.id, w: 0.5, kind: 'x' }); else if (kind === 'entrada2') r.inputs.push({ param: to, w: 0.5, kind: 'x' }); else if (kind === 'saida') r.outputs.push({ param: to, w: 1, seg: r.chain, scale: 1 });
  else if (kind === 'ajuste') (r.set ||= []).push({ param: to, v: findParam(M, to).max, mode: 'set' }); else if (kind === 'dentro2') return reparent(M, r, to); else if (kind === 'recorte2') r.mask = [...(r.mask || []), to]; return true;
}
const COLS = ['Quem comanda', 'Parâmetros', 'Deformadores', 'Peças'], PAINT = { fisica: '#57b894', expr: '#ff9b54', anim: '#8f7ad6', param: '#ffd23f', def: '#5b9be0', peca: '#f0a3b4' }, W = 178, GAP = 70, RH = 34;
// X: { M(), snap(), done() (o modelo mudou), go(objeto|null, parametro|null) }
export async function mapMenu(X, start = null) {
  let cur = start, all = false, find = '';
  const go = await ask('Mapa de conexões', (c) => {
    const box = el('div', { className: 'mapa' }), info = el('div', { className: 'mapinfo' });
    const edit = (fn) => { X.snap(); fn(); X.done(); show(); };
    const show = () => {
      const M = X.M(), G = graph(M), bad = new Map(); for (const d of diagnose(M)) for (const id of [d.obj && 'o:' + d.obj, d.param && 'p:' + d.param]) if (id && (d.level === 'erro' || !bad.has(id))) bad.set(id, d); if (!G.nodes.some((n) => n.id === cur)) cur = null;
      const linked = new Set(G.edges.flatMap((e) => [e.a, e.b])), near = new Set(cur ? [cur, ...G.edges.filter((e) => e.a === cur || e.b === cur).flatMap((e) => [e.a, e.b])] : []), nodes = G.nodes.filter((n) => (all || linked.has(n.id) || n.id === cur) && (!find || near.has(n.id) || n.name.toLowerCase().includes(find))), pos = new Map(), rows = [0, 0, 0, 0]; for (const n of nodes) pos.set(n.id, [n.col * (W + GAP) + 8, 34 + rows[n.col]++ * (RH + 6)]);
      const H = 50 + Math.max(...rows, 1) * (RH + 6), NS = 'http://www.w3.org/2000/svg', s = (t, a, ...k) => { const x = document.createElementNS(NS, t); for (const [q, v] of Object.entries(a)) x.setAttribute(q, v); x.append(...k); return x; }, svg = s('svg', { width: 4 * W + 3 * GAP + 16, height: H, role: 'img', 'aria-label': 'Mapa de conexões' });
      COLS.forEach((t, i) => svg.append(s('text', { x: i * (W + GAP) + 8, y: 20, class: 'h' }, t)));
      for (const e of G.edges) { const a = pos.get(e.a), b = pos.get(e.b); if (!a || !b) continue; const hot = e.a === cur || e.b === cur, back = b[0] < a[0], same = a[0] === b[0], x1 = a[0] + (back ? 0 : W), x2 = b[0] + (back || same ? W : 0), y1 = a[1] + RH / 2, y2 = b[1] + RH / 2, d = same ? 34 : back ? -GAP * 0.6 : GAP * 0.6; svg.append(s('path', { d: `M${x1} ${y1}C${x1 + d} ${y1} ${x2 + (same ? 34 : -d)} ${y2} ${x2} ${y2}`, class: 'w' + (hot ? ' hot' : cur ? ' dim' : ''), ...(e.kind === 'entrada' || e.kind === 'recorte' ? { 'stroke-dasharray': '5 4' } : {}) })); }
      for (const n of nodes) { const [x, y] = pos.get(n.id), b = bad.get(n.id), g = s('g', { transform: `translate(${x} ${y})`, class: 'n' + (n.id === cur ? ' on' : '') + (cur && !near.has(n.id) ? ' dim' : '') + (b ? (b.level === 'erro' ? ' err' : ' war') : ''), tabindex: 0, role: 'button', 'data-n': n.id }, s('rect', { width: W, height: RH, rx: 9, fill: PAINT[n.kind] }), s('text', { x: 9, y: 22 }, (b ? '⚠ ' : '') + (n.name.length > 20 ? n.name.slice(0, 19) + '…' : n.name)), s('title', {}, n.name + (b ? ': ' + b.text : ''))); g.onclick = () => { cur = cur === n.id ? null : n.id; show(); }; g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); g.onclick(); } }; svg.append(g); }
      const l = box.scrollLeft, t = box.scrollTop; box.replaceChildren(svg); box.scrollLeft = l; box.scrollTop = t; const n = G.nodes.find((x) => x.id === cur), name = (id) => G.nodes.find((x) => x.id === id)?.name || 'algo apagado (' + bare(id) + ')';
      if (!n) return info.replaceChildren(el('p', { className: 'soft', css: 'font-size:14px' }, 'Toque num item para ver e mudar as ligações dele. Vermelho: erro. Amarelo: aviso. Nada muda sozinho.'));
      const b = bad.get(cur); info.replaceChildren(...[el('div', { className: 'row', css: 'margin:0' }, el('b', { css: 'flex:1' }, n.name), n.kind !== 'anim' && el('button', { onclick: () => c(n) }, 'Ir até ele no editor')), b && el('p', { css: 'color:var(--ruby);font-weight:700;font-size:14px' }, b.text),
        ...G.edges.filter((e) => e.a === cur || e.b === cur).map((e) => el('div', { className: 'lig' }, el('span', { css: e.lost ? 'color:var(--ruby)' : '' }, `${name(e.a)} ${SAYS[e.kind]} ${name(e.b)}`), el('button', { label: `Desligar: ${name(e.a)} ${SAYS[e.kind]} ${name(e.b)}`, onclick: async () => { if (['chave', 'forma', 'trilha'].includes(e.kind) && !await confirmBox('Desligar?', 'As formas ou a animação guardadas nesta ligação saem junto. Dá para desfazer no editor.', 'Desligar')) return; edit(() => unlink(M, e)); } }, 'Desligar'))),
        ...choices(M, n).filter(([, , l]) => l.length).map(([k, t, l]) => { const x = el('select', { label: t, onchange: () => x.value && edit(() => link(M, n, k, x.value)) }, el('option', { value: '' }, '+ ' + t + '…'), l.map(([v, q]) => el('option', { value: v }, q))); return x; })].filter(Boolean));
    }; show();
    return [el('div', { className: 'row', css: 'margin-top:10px' }, el('input', { type: 'text', placeholder: 'Procurar', label: 'Procurar', css: 'flex:1;min-width:140px;width:auto', oninput: (e) => { find = e.target.value.trim().toLowerCase(); show(); } }), el('button', { pressed: false, onclick: (e) => { all = !all; e.currentTarget.setAttribute('aria-pressed', all); show(); } }, 'Mostrar os sem ligação'), el('button', { className: 'primary', onclick: () => c() }, 'Fechar')), box, info];
  });
  if (go) X.go(['def', 'peca'].includes(go.kind) ? go.ref.id : null, go.kind === 'param' ? go.ref.id : null, go.kind);
}
