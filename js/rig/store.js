// Guardar, abrir, importar e exportar modelos de rig.
// O modelo fica na gaveta 'avatars' (type: 'rig'), assim aparece também no Estúdio VTuber.
// Cada textura é um PNG na gaveta 'media', com id `rigtex:<modelo>:<textura>`.
import { db } from '../db.js';
import { newModel, newMesh, rid } from './engine.js';
import { alphaMask, autoMesh } from './mesh.js';
import { History } from '../history.js';

export const texKey = (mid, tid) => `rigtex:${mid}:${tid}`;
const MAX_SIDE = 4096;

export async function listModels() { return (await db.all('avatars')).filter((a) => a.type === 'rig').sort((a, b) => (b.updated || 0) - (a.updated || 0)); }
const sync = 'BroadcastChannel' in globalThis ? new BroadcastChannel('kemono-rig') : null;
export const onStudio = (f) => sync?.addEventListener('message', (m) => m.data?.from === 'studio' && f(m.data));
// Salva e avisa o Estúdio (outra aba) para pegar as expressões e o modelo atualizados.
export async function saveModel(m) { m.updated = Date.now(); await db.put('avatars', m); sync?.postMessage({ from: 'rig', id: m.id }); }
// Ajustes que o Estúdio fez nas expressões (nome, ícone, tecla, tempos...) entram no modelo aberto.
export function mergeStudio(m, d) {
  if (!m || d.id !== m.id) return false; m.present = d.present;
  for (const x of d.expressions) { const e = m.expressions.find((y) => y.id === x.id); if (e) Object.assign(e, x); }
  return true;
}
// Alfa pré-multiplicado já na leitura: o WebGL ignora UNPACK_PREMULTIPLY_ALPHA para ImageBitmap, e sem isto a cor
// escondida nos pixels transparentes vaza na borda (contorno branco).
export const decode = (blob) => createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
export async function loadTextures(m) {
  const out = new Map();
  await Promise.all(m.textures.map(async (t) => { const r = await db.get('media', texKey(m.id, t.id)); if (r) out.set(t.id, await decode(r.blob)); }));
  return out;
}
export async function deleteModel(m) { for (const t of m.textures) await db.del('media', texKey(m.id, t.id)); await db.del('avatars', m.id); await History.drop(m.id); await db.delRange('hist', 'ver/' + m.id + '/'); }
export async function duplicateModel(m) {
  const c = structuredClone(m); c.id = Date.now().toString(36) + rid().slice(0, 4); c.name = m.name + ' (cópia)'; c.created = c.updated = Date.now();
  const media = []; for (const t of m.textures) { const r = await db.get('media', texKey(m.id, t.id)); if (r) media.push({ id: texKey(c.id, t.id), blob: r.blob, name: r.name }); }
  await db.putAll({ media, avatars: [c] }); return c;
}

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const toBlob = (c) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Falta memória para guardar a imagem.'))), 'image/png'));

// Recorta a parte visível de um canvas. Devolve { c, x, y } ou null se estiver vazio.
export function trim(src) {
  const w = src.width, h = src.height, d = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const p = 2; x0 -= p; y0 -= p; x1 += p; y1 += p; // sempre sobra margem transparente, mesmo quando o desenho encosta no fim da folha
  const c = canvasOf(x1 - x0 + 1, y1 - y0 + 1); c.getContext('2d').drawImage(src, -x0, -y0); return { c, x: x0, y: y0 };
}

// Densidade da malha automática: menor = mais pontos.
export const meshStep = (w, h, k = 1) => Math.max(10, Math.min(70, Math.sqrt(w * h) / 7)) * k;

// Cria a textura e a malha de uma camada. canvas já recortado; x, y: posição no modelo.
export async function addLayer(m, name, canvas, x, y, extra = {}, media = []) {
  const t = { id: 't-' + rid(), name, x, y, w: canvas.width, h: canvas.height };
  const mask = alphaMask(canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, t.w, t.h));
  const g = autoMesh(mask, meshStep(t.w, t.h));
  const verts = g.verts.map((v, i) => v + (i % 2 ? y : x)), uv = g.verts.map((v, i) => v / (i % 2 ? t.h : t.w));
  m.textures.push(t);
  media.push({ id: texKey(m.id, t.id), blob: await toBlob(canvas), name });
  const mesh = newMesh(name, t.id, verts, g.tris, { uv, ...extra }); m.meshes.push(mesh); return mesh;
}
// Refaz a malha automática de uma peça (perde as formas guardadas dela).
export async function remesh(m, mesh, k = 1) {
  const t = m.textures.find((x) => x.id === mesh.tex), r = await db.get('media', texKey(m.id, t.id)); if (!r) throw new Error('A imagem desta peça sumiu.');
  const bmp = await createImageBitmap(r.blob), c = canvasOf(t.w, t.h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); bmp.close();
  const mk = alphaMask(g.getImageData(0, 0, c.width, c.height)), a = autoMesh(mk, meshStep(t.w, t.h, k));
  mesh.verts = a.verts.map((v, i) => v + (i % 2 ? t.y : t.x)); mesh.uv = a.verts.map((v, i) => v / (i % 2 ? t.h : t.w)); mesh.tris = a.tris; mesh.keys = {}; mesh.parent = null;
}

async function psdLib() {
  if (!window.agPsd) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/ag-psd.js'; s.onload = ok; s.onerror = () => no(new Error('Não consegui carregar o leitor de PSD.')); document.head.append(s); });
  return window.agPsd;
}

// PSD: cada camada vira uma peça; cada grupo vira uma "parte". Camadas com recorte (clipping) viram máscara.
export async function fromPsd(file, onStep = () => {}) {
  const lib = await psdLib(), psd = lib.readPsd(await file.arrayBuffer(), { skipThumbnail: true, skipCompositeImageData: true });
  const k = Math.min(1, MAX_SIDE / Math.max(psd.width, psd.height));
  const m = newModel(file.name.replace(/\.psd$/i, '').slice(0, 40), Math.round(psd.width * k), Math.round(psd.height * k)); m.type = 'rig';
  const media = [], flat = [];
  const walk = (list, part, hidden) => {
    for (const L of list || []) {
      if (L.children) { const p = { id: 'p-' + rid(), name: L.name || 'Grupo', parent: part, visible: !(hidden || L.hidden), opacity: L.opacity ?? 1, open: true }; m.parts.push(p); walk(L.children, p.id, hidden || L.hidden); }
      else if (L.canvas && L.canvas.width && L.canvas.height) flat.push({ L, part, hidden: hidden || L.hidden });
    }
  };
  walk(psd.children, 'p-root', false);
  if (!flat.length) throw new Error('Esse PSD não tem camadas com desenho.');
  let base = null, z = 0;
  for (let i = 0; i < flat.length; i++) {
    const { L, part, hidden } = flat[i]; onStep(`Camada ${i + 1} de ${flat.length}: ${L.name || ''}`);
    let src = L.canvas; if (k < 1) { const c = canvasOf(src.width * k, src.height * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); src = c; }
    const tr = trim(src); if (!tr) continue;
    const blend = /multiply/.test(L.blendMode || '') ? 'multiply' : /linear dodge|lighten|screen|add/.test(L.blendMode || '') ? 'add' : 'normal';
    const mesh = await addLayer(m, L.name || 'Camada ' + (i + 1), tr.c, (L.left || 0) * k + tr.x, (L.top || 0) * k + tr.y, { part, z: (z += 10), opacity: L.opacity ?? 1, visible: !hidden, blend }, media);
    if (L.clipping && base) mesh.mask = [base.id]; else base = mesh;
    await new Promise((r) => setTimeout(r));
  }
  return { m, media };
}

// Várias imagens (PNG com transparência): cada uma vira uma peça, empilhadas na ordem escolhida.
export async function fromImages(files, onStep = () => {}) {
  const bmps = [];
  for (const f of files) {
    if (/\.(ipv|clip|kra|procreate)$/i.test(f.name)) throw new Error(`O arquivo ${f.name} é do formato próprio do programa, que é fechado. Lá, exporte como PSD (com camadas) ou PNG e abra aqui.`);
    try { bmps.push([f.name.replace(/\.[^.]+$/, ''), await bitmapOf(f)]); } catch { throw new Error('Não consegui abrir ' + f.name + '.'); }
  }
  if (!bmps.length) throw new Error('Nenhuma imagem.');
  const W = Math.max(...bmps.map((b) => b[1].width)), H = Math.max(...bmps.map((b) => b[1].height)), k = Math.min(1, MAX_SIDE / Math.max(W, H));
  const m = newModel(bmps.length === 1 ? bmps[0][0] : 'Minha personagem', Math.round(W * k), Math.round(H * k)); m.type = 'rig';
  const media = []; let z = 0;
  for (let i = 0; i < bmps.length; i++) {
    const [name, b] = bmps[i]; onStep(`Imagem ${i + 1} de ${bmps.length}`);
    const c = canvasOf(b.width * k, b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
    const tr = trim(c); if (tr) await addLayer(m, name, tr.c, tr.x + (m.w - c.width) / 2, tr.y + (m.h - c.height) / 2, { z: (z += 10) }, media);
  }
  return { m, media };
}

// SVG não vira ImageBitmap direto em todo navegador: passa por uma <img>.
export async function bitmapOf(f) {
  if (!/svg/i.test(f.type) && !/\.svg$/i.test(f.name)) return createImageBitmap(f);
  const url = URL.createObjectURL(f), img = new Image(); img.src = url; await img.decode(); const w = img.naturalWidth || 1000, h = img.naturalHeight || 1000, c = canvasOf(w, h); c.getContext('2d').drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url); return createImageBitmap(c);
}

// Desenho feito no app Arte: cada camada vira uma peça.
export async function fromWork(work, onStep = () => {}) {
  const k = Math.min(1, MAX_SIDE / Math.max(work.w, work.h)), m = newModel(work.name, Math.round(work.w * k), Math.round(work.h * k)); m.type = 'rig';
  const media = []; let z = 0;
  for (let i = 0; i < work.layers.length; i++) {
    const L = work.layers[i]; onStep(`Camada ${i + 1} de ${work.layers.length}`);
    const key = (L.fixed || work.type === 'draw' ? 'fixo' : work.frames[0].id) + '.' + L.id, rec = await db.get('cells', work.id + '/' + key); if (!rec) continue;
    const b = await createImageBitmap(rec.blob), c = canvasOf(work.w * k, work.h * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); const mr = L.mask && await db.get('cells', work.id + '/fixo.' + L.mask); if (mr) { const mb = await createImageBitmap(mr.blob), q = c.getContext('2d'); q.globalCompositeOperation = 'destination-out'; q.drawImage(mb, 0, 0, c.width, c.height); q.globalCompositeOperation = 'source-over'; mb.close(); }
    const tr = trim(c); if (tr) await addLayer(m, L.name, tr.c, tr.x, tr.y, { z: (z += 10), opacity: L.opacity, visible: L.visible }, media);
  }
  if (!m.meshes.length) throw new Error('Esse desenho está vazio.');
  return { m, media };
}

// ---------- arquivo de cópia (.zip): modelo + texturas ----------
export async function exportZip(m) {
  const { zipSync, strToU8 } = await import('../../vendor/fflate.js'), files = { 'modelo.rig.json': strToU8(JSON.stringify({ format: 'rubiaarts-rig', ...m })) };
  for (const t of m.textures) { const r = await db.get('media', texKey(m.id, t.id)); if (r) files[`texturas/${t.id}.png`] = new Uint8Array(await r.blob.arrayBuffer()); }
  for (const e of m.expressions) files[`expressoes/${safe(e.name)}.exp3.json`] = strToU8(JSON.stringify(exp3(m, e), null, 2));
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' });
}
export async function importZip(file) {
  const { unzipSync, strFromU8 } = await import('../../vendor/fflate.js'), z = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const j = z['modelo.rig.json']; if (!j) throw new Error('Esse .zip não é um modelo de rig do Kemono Studio.');
  const m = JSON.parse(strFromU8(j)); delete m.format; if (!m.meshes || !m.params) throw new Error('O arquivo do modelo está incompleto.');
  m.id = Date.now().toString(36) + rid().slice(0, 4); m.type = 'rig'; m.updated = Date.now();
  const media = []; for (const t of m.textures) { const b = z[`texturas/${t.id}.png`]; if (b) media.push({ id: texKey(m.id, t.id), blob: new Blob([b], { type: 'image/png' }), name: t.name }); }
  return { m, media };
}
const safe = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_') || 'expressao';
// Expressão no formato .exp3.json do Live2D (mesmos IDs de parâmetro).
export function exp3(m, e) {
  const Blend = { set: 'Overwrite', add: 'Add', mul: 'Multiply' };
  return { Type: 'Live2D Expression', FadeInTime: e.fadeIn, FadeOutTime: e.fadeOut, Parameters: [...e.set.map((s) => ({ Id: s.param, Value: s.v, Blend: Blend[s.mode] || 'Overwrite' })), { Id: e.param, Value: 1, Blend: 'Overwrite' }] };
}

// Traz mais arte para um modelo já aberto (PSD com camadas ou imagens soltas), sem mexer no que já existe.
// As peças novas entram por cima de tudo, na mesma posição do arquivo (PSD) ou no centro (imagens).
export async function addArt(m, files, onStep = () => {}) {
  const psd = files.find((f) => /\.psd$/i.test(f.name)), { m: src, media } = psd ? await fromPsd(psd, onStep) : await fromImages(files, onStep);
  const k = Math.min(m.w / src.w, m.h / src.h, 1), dx = (m.w - src.w * k) / 2, dy = (m.h - src.h * k) / 2, zTop = Math.max(0, ...m.meshes.map((x) => x.z));
  const partMap = new Map([['p-root', 'p-root']]);
  for (const p of src.parts) if (p.id !== 'p-root') { const id = 'p-' + rid(); partMap.set(p.id, id); m.parts.push({ ...p, id, parent: null }); }
  for (const p of src.parts) if (p.id !== 'p-root') m.parts.find((q) => q.id === partMap.get(p.id)).parent = partMap.get(p.parent) || 'p-root';
  const out = [], idMap = new Map();
  for (const x of src.meshes) { const t = src.textures.find((q) => q.id === x.tex), nt = { ...t, id: 't-' + rid(), x: t.x * k + dx, y: t.y * k + dy, w: t.w * k, h: t.h * k }; m.textures.push(nt); const r = media.find((q) => q.id === texKey(src.id, t.id)); out.push({ id: texKey(m.id, nt.id), blob: r.blob, name: r.name }); const nm = { ...x, id: 'm-' + rid(), tex: nt.id, part: partMap.get(x.part) || 'p-root', z: zTop + x.z, verts: x.verts.map((v, i) => v * k + (i % 2 ? dy : dx)) }; idMap.set(x.id, nm.id); m.meshes.push(nm); }
  for (const x of m.meshes) if (x.mask?.length) x.mask = x.mask.map((id) => idMap.get(id) || id);
  await db.putAll({ media: out }); return src.meshes.map((x) => idMap.get(x.id));
}
