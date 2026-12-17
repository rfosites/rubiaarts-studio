// Biblioteca de componentes: peças com malha, chaves, deformadores, parâmetros e física, além de expressões, física e malhas avulsas.
// Cada componente é uma cópia na gaveta 'media' (id 'comp:…'). Usar um componente nunca muda o original.
import { db, uid } from '../db.js';
import { el, ask, toast, confirmBox, deliver, slug } from '../ui.js';
import { reparent, dropParam, findParam } from './engine.js';
import { addExpression } from './expressions.js';
import { texKey } from './store.js';

export const CATS = ['Olhos', 'Bocas', 'Sobrancelhas', 'Cabelos', 'Cílios', 'Orelhas', 'Acessórios', 'Roupas', 'Malhas', 'Deformadores', 'Parâmetros', 'Expressões', 'Física', 'Outros'];
const KIND = { peca: 'Peças', expr: 'Expressão', fis: 'Física', malha: 'Malha', param: 'Parâmetros' };
const uses = (text, id) => text.includes('"' + id + '"');

// Separa do modelo as peças escolhidas e tudo de que elas precisam. Não altera o modelo.
export function capture(M, ids) {
  const c = structuredClone(M), pick = new Set(), walk = (id) => { if (pick.has(id)) return; pick.add(id); for (const o of [...c.deformers, ...c.meshes]) if (o.parent === id) walk(o.id); }; ids.forEach(walk);
  for (const o of [...c.deformers, ...c.meshes]) if (pick.has(o.id) && o.parent && !pick.has(o.parent)) reparent(c, o, null); // sai do deformador que fica para trás, sem mudar de lugar
  for (const p of [...c.params]) if (p.exp) dropParam(c, p.id); // formas de expressões pertencem às expressões
  const meshes = c.meshes.filter((o) => pick.has(o.id)), deformers = c.deformers.filter((o) => pick.has(o.id)); if (!meshes.length && !deformers.length) return null;
  for (const o of meshes) { o.mask = (o.mask || []).filter((m) => pick.has(m)); delete o.hit; if (o.skin && c.deformers.some((d) => !pick.has(d.id) && uses(JSON.stringify(o.skin), d.id))) delete o.skin; }
  const text = JSON.stringify([meshes, deformers]), used = new Set(c.params.filter((p) => uses(text, p.id)).map((p) => p.id)), physics = c.physics.filter((h) => h.outputs.length && h.outputs.every((o) => used.has(o.param))); for (const h of physics) for (const i of h.inputs) used.add(i.param);
  const tex = new Set(meshes.map((o) => o.tex)); return { meshes, deformers, physics, params: c.params.filter((p) => used.has(p.id)).map((p) => { const q = { ...p }; delete q.link; return q; }), textures: c.textures.filter((t) => tex.has(t.id)), glue: (c.glue || []).filter((g) => pick.has(g.a) && pick.has(g.b)), ik: (c.ik || []).filter((k) => pick.has(k.a) && pick.has(k.b)) };
}
// Põe as peças num modelo, com identificadores novos. Parâmetros iguais são aproveitados. Devolve { ids, tex: Map antigo -> novo, skipped }.
export function insert(M, data) {
  const map = new Map(), fresh = (p) => p + uid(); for (const o of data.meshes) map.set(o.id, fresh('m-')); for (const o of data.deformers) map.set(o.id, fresh('d-')); for (const t of data.textures) map.set(t.id, fresh('t-')); for (const h of data.physics) map.set(h.id, fresh('ph-'));
  for (const p of data.params) { const q = findParam(M, p.id); if (q && (q.min !== p.min || q.max !== p.max || q.def !== p.def)) map.set(p.id, (p.id + '_' + uid()).slice(0, 60)); } // mesmo nome, faixa diferente: entra como outro parâmetro
  let t = JSON.stringify(data); for (const [a, b] of map) t = t.replaceAll('"' + a + '"', '"' + b + '"'); const D = JSON.parse(t), parts = new Set(M.parts.map((p) => p.id)), z0 = Math.min(0, ...D.meshes.map((o) => o.z)), top = Math.max(0, ...M.meshes.map((o) => o.z)) + 1;
  for (const p of D.params) if (!findParam(M, p.id)) M.params.push(p); for (const o of D.meshes) { o.z += top - z0; if (o.part && !parts.has(o.part)) o.part = M.parts[0].id; }
  const driven = new Set(M.physics.flatMap((h) => h.outputs.map((o) => o.param))), ph = D.physics.filter((h) => !h.outputs.some((o) => driven.has(o.param))); // não põe duas físicas no mesmo parâmetro
  M.textures = [...M.textures, ...D.textures]; M.deformers.push(...D.deformers); M.meshes.push(...D.meshes); M.physics.push(...ph); if (D.glue?.length) M.glue = [...(M.glue || []), ...D.glue]; if (D.ik?.length) M.ik.push(...D.ik.map((k) => ({ ...k, ...(k.id ? { id: fresh('ik-') } : {}) })));
  return { ids: D.meshes.length ? D.meshes.map((o) => o.id) : D.deformers.map((o) => o.id), tex: new Map(data.textures.map((x) => [x.id, map.get(x.id)])), skipped: D.physics.length - ph.length };
}
export function insertExpr(M, d) { let name = d.name, n = 2; while (M.expressions.some((e) => e.name === name)) name = `${d.name} ${n++}`; const e = addExpression(M, name, d.icon, structuredClone(d.set)); for (const k of ['intensity', 'fadeIn', 'fadeOut', 'ease', 'hold', 'priority']) if (d[k] !== undefined) e[k] = d[k]; return e; }
export function insertPhys(M, d) { for (const p of d.params) if (!findParam(M, p.id)) M.params.push({ ...p }); const h = { ...structuredClone(d.ph), id: 'ph-' + uid() }; M.physics.push(h); return h; }

export const listComps = async () => (await db.range('media', 'comp:')).sort((a, b) => a.name.localeCompare(b.name));
async function thumbOf(data, blobs) {
  const c = document.createElement('canvas'); c.width = c.height = 160; const L = data.meshes.map((o) => data.textures.find((t) => t.id === o.tex)).filter(Boolean); if (!L.length) return ''; const g = c.getContext('2d'), x0 = Math.min(...L.map((t) => t.x)), y0 = Math.min(...L.map((t) => t.y)), k = 150 / Math.max(Math.max(...L.map((t) => t.x + t.w)) - x0, Math.max(...L.map((t) => t.y + t.h)) - y0, 1);
  for (const o of [...data.meshes].sort((a, b) => a.z - b.z)) { const t = data.textures.find((q) => q.id === o.tex); if (!t || !blobs[t.id]) continue; const im = await createImageBitmap(blobs[t.id]); g.drawImage(im, 5 + (t.x - x0) * k, 5 + (t.y - y0) * k, t.w * k, t.h * k); im.close(); } return c.toDataURL('image/webp', 0.8);
}
async function pieceRec(M, ids) { const data = capture(M, ids); if (!data) return null; const blobs = {}; for (const t of data.textures) { const r = await db.get('media', texKey(M.id, t.id)); if (r) blobs[t.id] = r.blob; } return { kind: 'peca', data, blobs, thumb: await thumbOf(data, blobs) }; }

const b64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
export async function exportComps(list) { const out = []; for (const r of list) { const blobs = {}; for (const [k, b] of Object.entries(r.blobs || {})) blobs[k] = await b64(b); out.push({ name: r.name, cat: r.cat, kind: r.kind, data: r.data, thumb: r.thumb, blobs }); } return new Blob([JSON.stringify({ app: 'kemono-componentes', v: 1, itens: out })], { type: 'application/json' }); }
export async function importComps(text) {
  const j = JSON.parse(text); if (j?.app !== 'kemono-componentes' || !Array.isArray(j.itens)) throw new Error('Esse arquivo não é uma biblioteca do Kemono Studio.'); const out = [];
  for (const r of j.itens.slice(0, 500)) { if (!KIND[r.kind] || !r.data || (r.kind === 'peca' && !['meshes', 'deformers', 'physics', 'params', 'textures'].every((k) => Array.isArray(r.data[k])))) continue; const blobs = {}; for (const [k, s] of Object.entries(r.blobs || {})) blobs[k] = new Blob([Uint8Array.from(atob(s), (x) => x.charCodeAt(0))], { type: 'image/png' }); out.push({ id: 'comp:' + uid(), name: String(r.name || 'Componente').slice(0, 40), cat: CATS.includes(r.cat) ? r.cat : 'Outros', kind: r.kind, data: r.data, thumb: /^data:image\//.test(r.thumb) ? r.thumb : '', blobs, t: Date.now() }); }
  if (!out.length) throw new Error('Não há componentes nesse arquivo.'); await db.putAll({ media: out }); return out.length;
}
async function nameCat(title, name, cat) {
  return ask(title, (c) => { const n = el('input', { type: 'text', value: name, maxLength: 40 }), s = el('select', {}, CATS.map((x) => el('option', { value: x, selected: x === cat }, x))); return [el('label', { className: 'f' }, 'Nome', n), el('label', { className: 'f' }, 'Categoria', s), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c({ name: n.value.trim() || name, cat: s.value }) }, 'Salvar'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
}
const guess = (n) => { const t = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); for (const [re, c] of [[/cilio|lash/, 'Cílios'], [/olho|iris|pupila|eye/, 'Olhos'], [/sobranc|brow/, 'Sobrancelhas'], [/boca|mouth|dente|lingua/, 'Bocas'], [/cabelo|franja|hair|mecha/, 'Cabelos'], [/orelha|ear/, 'Orelhas'], [/roupa|camisa|saia|vestido|manga/, 'Roupas'], [/laco|chapeu|oculos|brinco|colar/, 'Acessórios']]) if (re.test(t)) return c; return 'Outros'; };

// X: { M(), sel(), expr(), clip(), snap(), undo(), texture(id, blob), done(ids, msg), useClip(clip), exprDone(e) }
export async function compsMenu(X, cat = '') {
  const M = X.M(), all = await listComps(), sel = X.sel(), cur = X.expr(), clip = X.clip();
  const r = await ask('Biblioteca', (c) => {
    const card = (q) => el('div', { className: 'comp' }, q.thumb ? el('img', { src: q.thumb, alt: '' }) : el('span', { className: 'noimg' }, KIND[q.kind]), el('b', {}, q.name), el('small', { className: 'soft' }, q.cat + ' | ' + KIND[q.kind]), el('button', { className: 'primary', onclick: () => c({ use: q }) }, 'Usar'), el('button', { onclick: () => c({ more: q }) }, 'Opções'));
    const add = [sel.length && ['peca', `Peças escolhidas (${sel.length})`], cur && ['expr', 'Expressão ' + cur.name], clip && ['malha', 'Malha copiada'], M.params.some((p) => p.group === 'meus' && !p.exp) && ['param', 'Meus parâmetros']].filter(Boolean), box = el('div', { className: 'comps' }), show = (k) => { cat = k; box.replaceChildren(...all.filter((q) => !k || q.cat === k).map(card)); tabs.replaceChildren(...['', ...CATS.filter((x) => all.some((q) => q.cat === x))].map((x) => el('button', { pressed: x === cat, onclick: () => show(x) }, x || 'Tudo'))); }, tabs = el('div', { className: 'row', css: 'margin-top:10px' }); show(all.some((q) => q.cat === cat) ? cat : '');
    return [el('p', { className: 'soft', css: 'margin-top:6px;font-size:14px' }, 'Guarde peças prontas (com malha, chaves, deformadores e física) e use em qualquer personagem. O que está guardado não muda quando você usa.'),
      el('p', { className: 'f', css: 'font-weight:800;margin-top:10px' }, 'Guardar'), el('div', { className: 'row', css: 'margin-top:6px' }, add.map(([k, n]) => el('button', { onclick: () => c({ add: k }) }, '+ ' + n)), M.physics.map((h) => el('button', { onclick: () => c({ add: 'fis', ph: h }) }, '+ Física ' + h.name)), !add.length && !M.physics.length && el('span', { className: 'soft', css: 'font-size:14px' }, 'Escolha uma ou mais peças no desenho e volte aqui.')),
      all.length ? tabs : el('p', { className: 'soft', css: 'margin-top:12px' }, 'Sua biblioteca está vazia.'), box, el('div', { className: 'row' }, el('button', { onclick: () => c({ open: 1 }) }, 'Abrir arquivo'), all.length > 0 && el('button', { onclick: () => c({ share: all }) }, 'Guardar tudo em arquivo'), el('button', { className: 'primary', onclick: () => c() }, 'Fechar'))];
  }); if (!r) return; const again = () => compsMenu(X, cat);
  try {
    if (r.add) {
      const first = M.meshes.find((o) => o.id === sel[0]) || M.deformers.find((o) => o.id === sel[0]), def = { peca: [first?.name || 'Peça', guess(first?.name || '')], expr: [cur?.name, 'Expressões'], fis: [r.ph?.name, 'Física'], malha: ['Malha', 'Malhas'], param: ['Meus parâmetros', 'Parâmetros'] }[r.add], n = await nameCat('Guardar na biblioteca', ...def); if (!n) return again(); let q;
      if (r.add === 'peca') q = await pieceRec(M, sel); else if (r.add === 'expr') { const { name, icon, set, intensity, fadeIn, fadeOut, ease, hold, priority } = cur; q = { kind: 'expr', data: structuredClone({ name, icon, set, intensity, fadeIn, fadeOut, ease, hold, priority }) }; } else if (r.add === 'fis') { const ids = new Set([...r.ph.inputs, ...r.ph.outputs].map((i) => i.param)); q = { kind: 'fis', data: structuredClone({ ph: r.ph, params: M.params.filter((p) => ids.has(p.id)) }) }; } else if (r.add === 'malha') q = { kind: 'malha', data: structuredClone(clip) }; else q = { kind: 'param', data: structuredClone(M.params.filter((p) => p.group === 'meus' && !p.exp).map(({ link, ...p }) => p)) };
      if (!q) return toast('Não há o que guardar.'); await db.put('media', { id: 'comp:' + uid(), ...n, ...q, t: Date.now() }); toast('Guardado na biblioteca.'); return compsMenu(X, n.cat);
    }
    if (r.share) return await deliver(await exportComps(r.share), 'biblioteca-kemono.json');
    if (r.open) { const i = el('input', { type: 'file', accept: '.json,application/json' }); i.onchange = async () => { try { const n = await importComps(await i.files[0].text()); toast(n > 1 ? n + ' componentes guardados.' : 'Componente guardado.'); again(); } catch (e) { toast(e instanceof SyntaxError ? 'Esse arquivo não é uma biblioteca do Kemono Studio.' : e.message, 5000); } }; i.click(); return; }
    if (r.use) return await useComp(X, r.use);
    const q = r.more, k = await ask(q.name, (c) => [el('div', { className: 'row' }, el('button', { onclick: () => c('nome') }, 'Nome e categoria'), q.kind === 'peca' && sel.length > 0 && el('button', { onclick: () => c('att') }, 'Atualizar com as peças escolhidas'), el('button', { onclick: () => c('dup') }, 'Duplicar'), el('button', { onclick: () => c('arq') }, 'Guardar em arquivo'), el('button', { className: 'danger', onclick: () => c('del') }, 'Apagar')), el('div', { className: 'row' }, el('button', { onclick: () => c() }, 'Voltar'))]);
    if (k === 'nome') { const n = await nameCat('Nome e categoria', q.name, q.cat); if (n) await db.put('media', { ...q, ...n }); } if (k === 'dup') await db.put('media', { ...q, id: 'comp:' + uid(), name: (q.name + ' 2').slice(0, 40) }); if (k === 'arq') await deliver(await exportComps([q]), slug(q.name) + '.json');
    if (k === 'att' && await confirmBox('Atualizar ' + q.name + '?', 'O que está guardado será trocado pelas peças escolhidas agora. Personagens que já usam este componente não mudam.', 'Atualizar')) await db.put('media', { ...q, ...await pieceRec(M, sel), t: Date.now() });
    if (k === 'del' && await confirmBox('Apagar ' + q.name + ' da biblioteca?', 'Personagens que já usam este componente não mudam.')) await db.del('media', q.id); return again();
  } catch (e) { console.error(e); toast(e.message || 'Não consegui usar a biblioteca.', 6000); }
}
export async function useComp(X, q) {
  const M = X.M(); if (q.kind === 'malha') return X.useClip(structuredClone(q.data)); X.snap();
  if (q.kind === 'expr') return X.exprDone(insertExpr(M, q.data)); if (q.kind === 'fis') { insertPhys(M, q.data); return X.done([], 'Física adicionada.'); } if (q.kind === 'param') { let n = 0; for (const p of q.data) if (!findParam(M, p.id)) { M.params.push({ ...p }); n++; } return X.done([], n ? n + ' parâmetros adicionados.' : 'Esta personagem já tem esses parâmetros.'); }
  const media = []; for (const t of q.data.textures) if (!q.blobs[t.id]) { X.undo(); throw new Error('Falta uma imagem neste componente.'); } const r = insert(M, q.data);
  for (const [a, b] of r.tex) { media.push({ id: texKey(M.id, b), blob: q.blobs[a], name: q.name }); } await db.putAll({ media }); for (const [a, b] of r.tex) await X.texture(b, q.blobs[a]);
  X.done(r.ids, q.name + ' entrou na personagem. Use Transformar para posicionar.' + (r.skipped ? ' A física dele ficou de fora porque esses parâmetros já têm física.' : ''));
}
