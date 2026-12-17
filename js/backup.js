// Cópia de segurança de tudo num arquivo só, versões guardadas de cada trabalho e duplicar trabalho.
import { db, uid } from './db.js';
import { el, ask, toast, deliver, confirmBox, day, store } from './ui.js';

// ---------- arquivo .zip sem compressão, montado e lido aos poucos (não junta tudo na memória) ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export const crc32 = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
export class ZipOut {
  constructor() { this.parts = []; this.dir = []; this.at = 0; }
  async add(name, blob) {
    const crc = crc32(new Uint8Array(await blob.arrayBuffer())), n = new TextEncoder().encode(name), h = new DataView(new ArrayBuffer(30)); if (this.at + blob.size > 4e9) throw new Error('A cópia passaria de 4 GB. Apague vídeos ou trabalhos antigos e tente de novo.');
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true); h.setUint32(14, crc, true); h.setUint32(18, blob.size, true); h.setUint32(22, blob.size, true); h.setUint16(26, n.length, true);
    this.dir.push({ n, crc, size: blob.size, at: this.at }); this.parts.push(h.buffer, n, blob); this.at += 30 + n.length + blob.size;
  }
  done() {
    let size = 0; const start = this.at; if (this.dir.length > 65000) throw new Error('São arquivos demais para uma cópia só.');
    for (const f of this.dir) { const h = new DataView(new ArrayBuffer(46)); h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x800, true); h.setUint16(14, 33, true); h.setUint32(16, f.crc, true); h.setUint32(20, f.size, true); h.setUint32(24, f.size, true); h.setUint16(28, f.n.length, true); h.setUint32(42, f.at, true); this.parts.push(h.buffer, f.n); size += 46 + f.n.length; }
    const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, this.dir.length, true); e.setUint16(10, this.dir.length, true); e.setUint32(12, size, true); e.setUint32(16, start, true); this.parts.push(e.buffer); return new Blob(this.parts, { type: 'application/zip' });
  }
}
export async function openZip(file) { // nome -> função que devolve o pedaço conferido
  const bad = new Error('Esse arquivo não é uma cópia de segurança do Kemono Studio, ou está incompleto.'), end = new DataView(await file.slice(-22).arrayBuffer()); if (end.byteLength < 22 || end.getUint32(0, true) !== 0x06054b50) throw bad;
  const n = end.getUint16(10, true), size = end.getUint32(12, true), start = end.getUint32(16, true), d = new DataView(await file.slice(start, start + size).arrayBuffer()), out = new Map(); let p = 0;
  for (let i = 0; i < n; i++) {
    if (d.getUint32(p, true) !== 0x02014b50 || d.getUint16(p + 10, true) !== 0) throw bad; const crc = d.getUint32(p + 16, true), len = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), at = d.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, nl)); p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    out.set(name, async (type = '') => { const b = file.slice(at + 30 + nl, at + 30 + nl + len), u = new Uint8Array(await b.arrayBuffer()); if (u.length !== len || crc32(u) !== crc) throw new Error('A cópia está danificada em "' + name + '".'); return new Blob([u], { type }); });
  } return out;
}

// ---------- registros com imagens dentro ----------
async function pack(v, put) {
  if (v instanceof Blob) return { $b: await put(v), t: v.type }; if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return { $a: await put(new Blob([v])), k: v.constructor.name };
  if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await pack(x, put)); return o; } if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = await pack(v[k], put); return o; } return v;
}
const KINDS = { ArrayBuffer: (b) => b, Uint8Array, Uint8ClampedArray, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array };
async function unpack(v, get) {
  if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await unpack(x, get)); return o; } if (!v || typeof v !== 'object') return v;
  if (typeof v.$b === 'string') return get(v.$b, v.t); if (typeof v.$a === 'string') { const b = await (await get(v.$a)).arrayBuffer(), K = KINDS[v.k]; return !K || v.k === 'ArrayBuffer' ? b : new K(b); }
  const o = {}; for (const k in v) o[k] = await unpack(v[k], get); return o;
}
const GAVETAS = ['works', 'cells', 'avatars', 'projects', 'media'], conf = () => Object.fromEntries(Object.keys(localStorage).filter((k) => /^(ra-|vt-|kemono)/.test(k)).map((k) => [k, localStorage.getItem(k)]));

export async function makeBackup({ videos = false, step = () => {} } = {}) {
  const z = new ZipOut(), list = [...GAVETAS, ...(videos ? ['videos'] : [])], count = {}; let n = 0;
  for (const s of list) {
    const keys = await db.keys(s), lines = []; count[s] = keys.length; for (const [i, k] of keys.entries()) { if (i % 10 === 0) step(`${s} ${i + 1}/${keys.length}`); const r = await db.get(s, k); if (r) lines.push(JSON.stringify(await pack(r, async (b) => { const name = 'b/' + n++; await z.add(name, b); return name; }))); }
    await z.add(s + '.jsonl', new Blob([lines.join('\n')]));
  }
  await z.add('kemono.json', new Blob([JSON.stringify({ app: 'kemono-backup', v: 1, t: Date.now(), count, conf: conf() })])); return z.done();
}
// mode 'falta': só traz o que não existe aqui. 'troca': o que tem o mesmo nome interno é substituído pelo da cópia.
export async function restoreBackup(file, { mode = 'falta', step = () => {} } = {}) {
  const z = await openZip(file), info = z.get('kemono.json') && JSON.parse(await (await z.get('kemono.json')()).text()); if (info?.app !== 'kemono-backup') throw new Error('Esse arquivo não é uma cópia de segurança do Kemono Studio.');
  const get = async (n, t) => { if (!z.has(n)) throw new Error('Falta uma parte da cópia: ' + n); return z.get(n)(t); }, rows = async (s) => (z.has(s + '.jsonl') ? (await (await z.get(s + '.jsonl')()).text()).split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const skip = new Set(), done = { works: 0, avatars: 0, projects: 0, videos: 0, kept: 0 }; const all = {}; for (const s of [...GAVETAS, 'videos']) all[s] = await rows(s); // lê o índice inteiro antes de gravar qualquer coisa
  for (const s of ['works', 'avatars', 'projects', 'videos']) { const have = new Set(await db.keys(s)); for (const r of all[s]) if (have.has(r.id) && mode !== 'troca') { skip.add(s + r.id); done.kept++; } }
  const media = new Set(await db.keys('media')); let i = 0; for (const r of all.media) { if (++i % 10 === 0) step(`Imagens e sons ${i}/${all.media.length}`); if (mode === 'troca' || !media.has(r.id)) await db.put('media', await unpack(r, get)); }
  const byWork = new Map(); for (const c of all.cells) { if (!byWork.has(c.work)) byWork.set(c.work, []); byWork.get(c.work).push(c); }
  for (const s of ['works', 'avatars', 'projects', 'videos']) for (const r of all[s]) {
    if (skip.has(s + r.id)) continue; step('Trazendo ' + (r.name || s)); const cells = []; if (s === 'works') for (const c of byWork.get(r.id) || []) cells.push(await unpack(c, get));
    const old = s === 'works' ? (await db.keys('cells')).filter((k) => k.startsWith(r.id + '/')) : [], hist = (await db.keys('hist')).filter((k) => k.startsWith(r.id + '/')); await db.putAll({ [s]: [await unpack(r, get)], ...(cells.length ? { cells } : {}) }, { hist, cells: old }); done[s]++;
  }
  if (mode === 'troca') for (const [k, v] of Object.entries(info.conf || {})) if (/^(ra-|vt-|kemono)/.test(k)) localStorage.setItem(k, v); else; else for (const [k, v] of Object.entries(info.conf || {})) if (/^(ra-|vt-|kemono)/.test(k) && localStorage.getItem(k) === null) localStorage.setItem(k, v);
  return done;
}
const wait = (t) => { const b = el('div', { css: 'position:fixed;inset:0;z-index:80;display:grid;place-items:center;background:rgba(34,29,51,.6);color:#fff;font-weight:800;font-size:18px;padding:20px;text-align:center' }, t); document.body.append(b); return { say: (x) => { b.textContent = x; }, done: () => b.remove() }; };
export async function backupMenu(after) {
  const last = store.get('backup', 0), vids = (await db.keys('videos')).length; const r = await ask('Cópia de segurança', (c) => { const v = el('input', { type: 'checkbox' }); return [el('p', { css: 'margin-top:10px' }, 'Seus trabalhos ficam só neste aparelho. Guarde uma cópia de vez em quando num pendrive, no computador ou na nuvem.'), el('p', { className: 'soft', css: 'font-size:14px;margin-top:6px' }, last ? 'Última cópia: ' + new Date(last).toLocaleString('pt-BR') : 'Você ainda não guardou nenhuma cópia.'), vids > 0 && el('label', { className: 'row', css: 'margin-top:10px' }, v, `Levar também os vídeos gravados (${vids})`), el('div', { className: 'row', css: 'margin-top:14px' }, el('button', { className: 'primary', onclick: () => c({ go: true, v: v.checked }) }, 'Guardar tudo num arquivo'), el('button', { onclick: () => c({ open: true }) }, 'Abrir uma cópia'), el('button', { onclick: () => c() }, 'Fechar'))]; });
  if (r?.go) { const b = wait('Montando a cópia…'); try { const blob = await makeBackup({ videos: r.v, step: (t) => b.say('Montando a cópia… ' + t) }); await openZip(blob); b.done(); await deliver(blob, 'kemono-copia-' + day() + '.zip'); store.set('backup', Date.now()); } catch (e) { console.error(e); b.done(); toast('Não consegui montar a cópia. ' + (e.message || ''), 7000); } }
  if (r?.open) { const i = el('input', { type: 'file', accept: '.zip,application/zip' }); i.onchange = () => i.files[0] && openBackup(i.files[0], after); i.click(); }
}
async function openBackup(file, after) {
  const mode = await ask('Abrir a cópia', (c) => [el('p', { css: 'margin-top:10px' }, 'O que fazer com os trabalhos que existem aqui e também na cópia?'), el('div', { className: 'row', css: 'margin-top:14px' }, el('button', { className: 'primary', onclick: () => c('falta') }, 'Manter os daqui e trazer só o que falta'), el('button', { className: 'danger', onclick: () => c('troca') }, 'Trocar pelos da cópia'), el('button', { onclick: () => c() }, 'Cancelar'))]); if (!mode) return;
  if (mode === 'troca' && !await confirmBox('Trocar pelos da cópia?', 'Os trabalhos que existem nos dois lugares voltam a ser como estavam na cópia. O que foi feito neles depois se perde.', 'Trocar')) return;
  const b = wait('Abrindo a cópia…'); try { const d = await restoreBackup(file, { mode, step: (t) => b.say(t) }); b.done(); await ask('Cópia aberta', (c) => [el('p', { css: 'margin-top:10px' }, `Trouxe ${d.works} desenhos e animações, ${d.avatars} personagens, ${d.projects} animes e ${d.videos} vídeos.${d.kept ? ` ${d.kept} já existiam e ficaram como estavam.` : ''}`), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c() }, 'Pronto'))]); after?.(); } catch (e) { console.error(e); b.done(); toast(e.message || 'Não consegui abrir a cópia.', 8000); }
}

// ---------- versões de um trabalho ----------
const VER = (id) => 'ver/' + id + '/';
async function partsOf(kind, rec) {
  const cells = kind === 'works' ? await db.range('cells', rec.id + '/') : [], text = JSON.stringify(rec), ids = kind === 'works' ? rec.media || [] : (await db.keys('media')).filter((k) => k.includes(rec.id + '/') || k.includes(rec.id + ':') || text.includes('"' + k + '"')), media = []; for (const i of ids) { const r = await db.get('media', i); if (r) media.push(r); } return { cells, media };
}
export const versions = async (id) => (await db.range('hist', VER(id))).sort((a, b) => b.t - a.t);
export async function saveVersion(kind, id, label, auto = false) {
  const rec = await db.get(kind, id); if (!rec) return null; const v = { id: VER(id) + Date.now().toString(36).padStart(10, '0') + Math.random().toString(36).slice(2, 5), kind, t: Date.now(), label, auto, updated: rec.updated || 0, rec, ...await partsOf(kind, rec) }; await db.put('hist', v);
  const old = (await versions(id)).filter((x) => x.auto).slice(3); for (const o of old) await db.del('hist', o.id); return v;
}
// Uma versão automática por dia de trabalho, quando algo mudou. Não guarda se o aparelho estiver ficando cheio.
export async function autoVersion(kind, id) {
  try { const rec = await db.get(kind, id), l = await versions(id), last = l[0]; if (!rec || (last && (last.updated === (rec.updated || 0) || Date.now() - last.t < 20 * 3600e3))) return; const q = await navigator.storage?.estimate?.(); if (q && q.usage > q.quota * 0.6) return; await saveVersion(kind, id, 'Automática', true); } catch (e) { console.warn('Versão automática:', e); }
}
export async function restoreVersion(v) {
  const id = v.rec.id; await saveVersion(v.kind, id, 'Antes de voltar no tempo', true); const keep = new Set(v.cells.map((c) => c.id)), cells = v.kind === 'works' ? (await db.keys('cells')).filter((k) => k.startsWith(id + '/') && !keep.has(k)) : [], hist = (await db.keys('hist')).filter((k) => k.startsWith(id + '/'));
  await db.putAll({ [v.kind]: [{ ...v.rec, updated: Date.now() }], cells: v.cells, media: v.media }, { cells, hist });
}
// before: salva o que está aberto. after: recarrega a tela.
export async function versionsMenu(kind, id, { before = async () => {}, after = () => location.reload() } = {}) {
  await before(); const l = await versions(id), mb = (v) => ([...v.cells, ...v.media].reduce((a, r) => a + (r.blob?.size || 0), 0) / 1048576).toFixed(1) + ' MB';
  const r = await ask('Versões', (c) => { const n = el('input', { type: 'text', placeholder: 'Ex.: antes de pintar', maxLength: 40 }); return [el('p', { css: 'margin-top:10px;font-size:15px' }, 'Uma versão é uma foto do trabalho inteiro. Você pode voltar a ela quando quiser.'), el('div', { className: 'row', css: 'margin-top:10px;flex-wrap:nowrap' }, n, el('button', { className: 'primary', onclick: () => c({ save: n.value.trim() || 'Versão' }) }, 'Guardar agora')),
    el('div', { css: 'max-height:44dvh;overflow:auto;margin-top:12px' }, l.length ? l.map((v) => el('div', { className: 'row', css: 'border:2px solid #c9d3da;border-radius:12px;padding:6px 8px;margin-bottom:6px;flex-wrap:nowrap' }, v.rec.thumb ? el('img', { src: v.rec.thumb, alt: '', css: 'width:64px;height:44px;object-fit:contain;background:#dfe5e9;border-radius:6px' }) : null, el('span', { css: 'flex:1;min-width:0' }, el('b', {}, v.label), el('small', { className: 'soft', css: 'display:block' }, new Date(v.t).toLocaleString('pt-BR') + ' | ' + mb(v))), el('button', { onclick: () => c({ back: v }) }, 'Voltar a esta'), el('button', { label: 'Apagar versão', onclick: () => c({ del: v }) }, '×'))) : el('p', { className: 'soft' }, 'Nenhuma versão guardada ainda.')), el('div', { className: 'row' }, el('button', { onclick: () => c() }, 'Fechar'))]; });
  if (!r) return; try {
    if (r.save) { await saveVersion(kind, id, r.save); toast('Versão guardada.'); } if (r.del && await confirmBox('Apagar esta versão?', 'O trabalho atual não muda.')) await db.del('hist', r.del.id);
    if (r.back) { if (await confirmBox('Voltar a esta versão?', 'O estado de agora fica guardado como uma versão, caso você queira voltar.', 'Voltar')) { await restoreVersion(r.back); return after(); } }
  } catch (e) { console.error(e); return toast('Não consegui. O aparelho pode estar sem espaço.', 6000); } return versionsMenu(kind, id, { after });
}

// ---------- duplicar um desenho ou animação ----------
export async function duplicateWork(w) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 9), ids = new Map((w.media || []).map((m) => [m, uid()])); let t = JSON.stringify(w); for (const [a, b] of ids) t = t.replaceAll('"' + a + '"', '"' + b + '"');
  const n = { ...JSON.parse(t), id, name: w.name + ' (cópia)', created: Date.now(), updated: Date.now() }; delete n.cut; delete n.avatar; const cells = (await db.range('cells', w.id + '/')).map((c) => ({ ...c, id: id + c.id.slice(w.id.length), work: id })), media = []; for (const [a, b] of ids) { const r = await db.get('media', a); if (r) media.push({ ...r, id: b }); }
  await db.putAll({ works: [n], cells, media }); return n;
}
