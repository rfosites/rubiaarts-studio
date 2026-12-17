// Rig: editor de personagem no estilo do Live2D Cubism, feito para tablet com S Pen.
// Modos: Modelar (malhas, deformadores, parâmetros e chaves), Expressões, Física e Testar (câmera e voz).
import { db, uid, persistStorage } from '../db.js';
import { $, el, icon, toast, ask, confirmBox, deliver, slug, offline } from '../ui.js';
import { settings, saveSettings } from '../settings.js';
import * as cam from '../tracker.js';
import { Evaluator, addKey, removeKey, keyIndex, findParam, newParam, newWarp, newRot, reparent, canParent, inverseTo, dropParam, remapMeshForms, childrenOf, objectById, clamp, STD_PARAMS, defaultTracking } from './engine.js';
import { delaunay, locate, nearestVertex } from './mesh.js';
import { LIBRARY, EASE_NAMES, addExpression, duplicateExpression, deleteExpression } from './expressions.js';
import { PHYS_PRESETS, addPhysics } from './physics.js';
import { RigRenderer, fit } from './render.js';
import { RigRuntime, VoiceReader, SOURCES } from './runtime.js';
import { autoRig } from './autorig.js';
import * as S from './store.js';
import * as K from './keywords.js';
import { rigObject, MOTIONS } from './objrig.js';
import { perf } from '../perf.js';
import * as A from './advanced.js';
import { applyOver, commit, texturesOf, activeLook } from './override.js';
import { History } from '../history.js';
import { alphaMask, autoMesh, uncovered } from './mesh.js';
import { versionsMenu, autoVersion } from '../backup.js';
import { diagnose } from './diag.js';
import { compsMenu } from './comps.js';
import { mapMenu } from './mapa.js';
import { panel, panelButtons, THEMES, getTheme, setTheme } from '../painel.js';
import { setOpacityKey, VISEME_DEFAULTS } from './engine.js';
import { INTERP, gluePairs, autoSkin, T0, pivotOf, setPivot, ease } from './engine.js';

const gl = $('#gl'), ov = $('#ov'), og = ov.getContext('2d'), area = $('#area');
let M = null, ev = null, R = null, rt = null, values = {}, shown = {}, list = [], DPR = 1;
let view = { x: 0, y: 0, k: 1 }, mode = 'model', tool = 'sel', sel = [], vsel = new Set(), active = null, editExp = null, curExp = null;
let H = null, ctx = null; // H: histórico gravado; ctx: expressão ou aparência em edição ({ kind, id, base })
let undoL = [], redoL = [], autoKey = false, wireAll = false, solo = false, multi = false, meshSub = 'add', bg = 'grid', needThumb = false;
let protEdge = false, pathOpt = { w: 14, color: '#3a2a3f' }, symEdit = false, formClip = null, kfClip = null;
const brush = { r: 50, s: 0.7 }, openGroups = new Set(['cabeça', 'olhos', 'boca']);
const STD = new Set(STD_PARAMS.map((p) => p[0]));

// ---------- utilidades ----------
const obj = (id) => objectById(M, id);
const isMesh = (o) => o && !o.type;
const prim = () => obj(sel[0]);
const item = (id) => list.find((x) => x.mesh.id === id);
const P = (id) => findParam(M, id);
const activeP = () => (active && P(active)) || null;
const toM = ([x, y]) => [(x - view.x) / view.k, (y - view.y) / view.k];
const toS = (x, y) => [x * view.k + view.x, y * view.k + view.y];
const num = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toString();
function busy(text) { const b = el('div', { className: 'busy' }, text); document.body.append(b); return { say: (t) => { b.textContent = t; }, done: () => b.remove() }; }
const field = (label, input) => el('label', { className: 'f' }, label, input);
function slider(label, v, min, max, step, set, fmt = (x) => num(x)) {
  let held = false; const out = el('output', {}, fmt(v)), i = el('input', { type: 'range', min, max, step, value: v, oninput: () => { if (!held) { held = true; snap(); } set(+i.value); stamp++; out.textContent = fmt(+i.value); }, onchange: () => { held = false; changed(); } });
  return el('label', { className: 'f' }, el('span', { css: 'display:flex;justify-content:space-between' }, label, out), i);
}
const select = (opts, v, on) => { const s = el('select', { onchange: () => on(s.value) }, ...opts.map(([k, t]) => el('option', { value: k, selected: k === v }, t))); return s; };
const paramOpts = (extra = []) => [...extra, ...M.params.map((p) => [p.id, p.name])];

// ---------- biblioteca ----------
async function showLib() {
  document.body.classList.remove('editing'); $('#ed').hidden = true; cam.stopCamera(); stopVoice(); const L = $('#lib'); L.hidden = false;
  history.replaceState(null, '', 'rig.html'); const models = await S.listModels();
  L.replaceChildren(el('div', { className: 'bar' }, el('a', { className: 'btn', href: 'index.html' }, icon('home'), 'Início'), el('h1', {}, 'Rig')),
    el('div', { className: 'wrap' }, el('h2', {}, 'Nova personagem'), el('p', { className: 'soft', css: 'margin-top:6px' }, 'Traga a arte separada em camadas: cada camada vira uma peça com malha. Nomes como olho, boca, sobrancelha, franja e cabelo de trás ajudam o rig automático.'),
      el('div', { className: 'new' },
        el('button', { className: 'primary', onclick: () => $('#f-art').click() }, 'PSD ou imagens', el('small', { css: 'color:inherit' }, 'Do Clip Studio, Krita, ibisPaint ou Photoshop. PNGs com fundo transparente também.')),
        el('button', { onclick: fromArte }, 'Do app Arte', el('small', {}, 'Um desenho seu, camada por camada')),
        el('button', { onclick: () => $('#f-zip').click() }, 'Abrir cópia', el('small', {}, 'Arquivo .zip exportado daqui'))),
      models.length ? el('h2', {}, 'Suas personagens') : null,
      el('div', { className: 'works' }, models.map((m) => el('div', { className: 'work card', css: 'padding:0;overflow:hidden' },
        el('button', { className: 'open', css: 'border:0;border-radius:0', onclick: () => openModel(m.id) }, el('img', { className: 'pic', src: m.thumb || 'icons/icon-192.png', alt: '' }), el('span', { className: 'cap' }, m.name, el('small', {}, `${m.meshes.length} peças, ${m.expressions.length} expressões`))),
        el('div', { className: 'acts' }, el('button', { onclick: async () => { const c = await S.duplicateModel(m); toast('Cópia criada: ' + c.name); showLib(); } }, 'Copiar'), el('button', { onclick: () => versionsMenu('avatars', m.id, { after: showLib }) }, 'Versões'), el('button', { className: 'danger', onclick: async () => { if (await confirmBox('Apagar ' + m.name + '?', 'A personagem e as imagens dela saem do tablet. Não dá para desfazer.')) { await S.deleteModel(m); showLib(); } } }, 'Apagar')))))));
}
async function fromArte() {
  const works = (await db.all('works')).filter((w) => w.type === 'draw').sort((a, b) => b.updated - a.updated);
  if (!works.length) return toast('Nenhum desenho no app Arte ainda.');
  const w = await ask('Qual desenho?', (c) => el('div', { className: 'works', css: 'margin-top:12px' }, works.map((x) => el('div', { className: 'work' }, el('button', { className: 'open', onclick: () => c(x) }, el('img', { className: 'pic', src: x.thumb || 'icons/icon-192.png', alt: '' }), el('span', { className: 'cap' }, x.name))))));
  if (w) importWith((say) => S.fromWork(w, say));
}
async function importWith(fn) {
  const b = busy('Preparando…');
  try { const { m, media } = await fn(b.say); b.say('Guardando…'); await db.putAll({ media, avatars: [m] }); b.done(); await openModel(m.id); toast(`${m.meshes.length} peças prontas. Experimente o Rig automático no painel da direita.`, 6000); }
  catch (e) { console.error(e); b.done(); toast(e.message || 'Não consegui importar.', 7000); }
}
$('#f-art').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return; if (addArt) { addArt = false; return addArtNow(fs); } const psd = fs.find((f) => /\.psd$/i.test(f.name)); importWith((say) => (psd ? S.fromPsd(psd, say) : S.fromImages(fs, say))); };
$('#f-zip').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importWith(() => S.importZip(f)); };

let addArt = false;
async function addArtNow(fs) {
  const b = busy('Trazendo a arte…'); snap();
  try { const ids = await S.addArt(M, fs, b.say), n = ids.length; sel = ids; multi = true; tool = 'xf'; const tex = await S.loadTextures(M); for (const [tid, bmp] of tex) { if (!R.tex.has(tid)) R.setTexture(tid, bmp); bmp.close(); } rebuild(); await saveNow(); b.done(); ui(); toast(n + ' peças novas. Elas ficaram selecionadas: use Transformar para posicionar.', 6000); }
  catch (e) { console.error(e); b.done(); undoL.pop(); toast(e.message || 'Não consegui trazer a arte.', 6000); }
}

// ---------- abrir ----------
function normalize(m) {
  m.parts ??= [{ id: 'p-root', name: 'Personagem', parent: null, visible: true, opacity: 1 }]; for (const k of ['meshes', 'deformers', 'physics', 'expressions', 'motions', 'ik', 'textures']) m[k] ??= [];
  m.lipsync ??= { mode: 'vowel', gain: 1, smooth: 0.5, delay: 0, gate: 0.02, vis: {} }; m.auto ??= { blink: true, breath: true, blinkEvery: 4 }; m.lipsync.vis ??= {}; for (const [k, d] of Object.entries(VISEME_DEFAULTS)) m.lipsync.vis[k] ??= { ...d }; m.seq ??= []; m.looks ??= []; m.view ??= { x: 0, y: 0, scale: 1 };
  m.tracking ??= defaultTracking();
  return m;
}
async function openModel(id) {
  const b = busy('Abrindo…');
  try {
    let m = await db.get('avatars', id); if (!m) throw new Error('Personagem não encontrada.');
    const h = await new History(id).load(); let back = false;
    // o app fechou no meio: a última etapa do histórico é mais nova que o salvamento
    if (h.savedCur && h.savedAt > (m.updated || 0) + 50) { const r = h.build(h.savedCur); if (r.id === m.id && !h.same(h.savedCur, h.capture(m))) { m = { ...r, thumb: m.thumb, updated: h.savedAt }; back = true; } }
    H = h; ctx = null; undoL = H.undo; redoL = H.redo; M = normalize(m); H.cur = H.capture(M); if (!R) R = new RigRenderer(gl);
    for (const t of [...R.tex.keys()]) R.dropTexture(t); R.prune([]);
    const tex = await S.loadTextures(M); for (const [tid, bmp] of tex) { R.setTexture(tid, bmp); bmp.close(); }
    if (tex.size < M.textures.length) toast('Algumas imagens desta personagem não estão no tablet.', 6000);
    ev = new Evaluator(M); rt = new RigRuntime(M); values = ev.defaults(); sel = []; vsel.clear(); active = null; editExp = null; curExp = null; mode = 'model'; tool = 'sel';
    $('#lib').hidden = true; $('#ed').hidden = false; document.body.classList.add('editing'); history.replaceState(null, '', 'rig.html?id=' + M.id);
    setTimeout(() => M?.id === id && !$('#ed').hidden && autoVersion('avatars', id), 5000); panels(); resize(); fitView(); ui(); b.done(); if (back) { toast('Recuperei a última alteração, que não tinha sido salva.', 5000); changed(); }
  } catch (e) { console.error(e); b.done(); toast(e.message || 'Não consegui abrir.', 6000); showLib(); }
}
async function closeModel() { leaveCtx(); await saveNow(); await gcTextures(); await H.flush(); M = null; H = null; showLib(); }
async function gcTextures() { const used = texturesOf(M); for (const e of [...undoL, ...redoL]) H.each(e, (c, k) => { if (k === 'meshes' || k === 'expressions' || k === 'looks') for (const t of M.textures) if (!used.has(t.id) && c.s.includes(t.id)) used.add(t.id); }); // o que o Desfazer ainda pode trazer de volta fica guardado
  const gone = M.textures.filter((t) => !used.has(t.id)); for (const t of gone) await db.del('media', S.texKey(M.id, t.id)); if (gone.length) { M.textures = M.textures.filter((t) => used.has(t.id)); await S.saveModel(M); } }

// ---------- salvar e desfazer ----------
let saveT;
let stamp = 0;
const tagNow = () => (ctx ? { kind: ctx.kind, id: ctx.id } : null);
// O que vai para o banco: a personagem original, com as mudanças da edição atual guardadas só na expressão/aparência.
const docOf = () => (ctx ? commit(ctx.base, M, ctx.kind, ctx.id) : M);
let snapE = null;
function changed() {
  stamp++; if (!M) return;
  const now = H.capture(docOf(), tagNow()); // mudança sem snap() antes (campos e botões simples): registra o estado anterior
  if (!(snapE && undoL[undoL.length - 1] === snapE) && H.cur && !H.same(H.cur, now)) { H.push({ ...H.cur, id: H.cur.id + 'u', tag: tagNow() }); syncTop(); }
  snapE = null; H.cur = now; H.later();
  $('#saved').textContent = 'Salvando…'; clearTimeout(saveT); saveT = setTimeout(saveNow, 1500);
}
async function saveNow() {
  if (!M) return; clearTimeout(saveT); needThumb = !ctx; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  try { await S.saveModel(docOf()); $('#saved').textContent = 'Salvo'; } catch (e) { console.error(e); $('#saved').textContent = 'Não salvou'; toast('O tablet está sem espaço para salvar.', 6000); }
}
function snap() { snapE = { ...(H.cur || H.capture(docOf())), tag: tagNow() }; snapE.id += 's' + ++H.n; H.push(snapE); syncTop(); }
function restore(e) {
  const name = M.name; M = normalize({ ...H.build(e), thumb: M.thumb }); ctx = null; editExp = null; H.cur = { ...e }; snapE = null;
  if (e.tag) enterCtx(e.tag.kind, e.tag.id); else if (active && P(active)?.exp) active = null;
  missingTex(); ev = new Evaluator(M); rt = new RigRuntime(M); R.prune(M.meshes); sel = sel.filter((id) => obj(id)); vsel.clear(); if (curExp) curExp = M.expressions.find((e) => e.id === curExp.id) || null; for (const p of M.params) values[p.id] ??= p.def; if (ctx && mode !== 'model') mode = 'model'; ui(); changed(); }
const here = (tag) => { const c = { ...H.capture(docOf()), tag }; return c; };
function undo() { if (!undoL.length) return; const e = undoL.pop(); redoL.push(here(e.tag)); restore(e); }
function redo() { if (!redoL.length) return; const e = redoL.pop(); undoL.push(here(e.tag)); restore(e); }
async function missingTex() { const need = M.textures.filter((t) => !R.tex.has(t.id)); for (const t of need) { const r = await db.get('media', S.texKey(M.id, t.id)); if (!r) continue; const b = await S.decode(r.blob); R.setTexture(t.id, b); b.close(); } if (need.length) stamp++; }

// ---------- edição isolada (expressão ou aparência) ----------
// A tela passa a mostrar uma cópia de trabalho. Ao sair, só as diferenças vão para a expressão/aparência.
function enterCtx(kind, id) {
  const t = (kind === 'exp' ? M.expressions : M.looks).find((x) => x.id === id); if (!t) return false;
  ctx = { kind, id, base: M }; M = structuredClone(applyOver(M, t.over)); ev = new Evaluator(M); rt = new RigRuntime(M); sel = sel.filter((x) => obj(x)); vsel.clear();
  if (kind === 'exp') { editExp = M.expressions.find((x) => x.id === id); active = editExp.param; values[editExp.param] = 1; } else active = null;
  for (const p of M.params) values[p.id] ??= p.def; return true;
}
function leaveCtx() {
  if (!ctx) return; const { kind, id } = ctx; M = docOf(); ctx = null; editExp = null; active = null; ev = new Evaluator(M); rt = new RigRuntime(M); R.prune(M.meshes); sel = sel.filter((x) => obj(x)); vsel.clear();
  const x = (kind === 'exp' ? M.expressions : M.looks).find((y) => y.id === id); if (kind === 'exp' && x) { curExp = x; values[x.param] = 0; } for (const p of M.params) values[p.id] ??= p.def; stamp++;
}
const ctxOf = () => ctx && (ctx.kind === 'exp' ? M.expressions : M.looks).find((x) => x.id === ctx.id);
function rebuild() { stamp++; ev.rebuild(); rt.rebuild(); }

// ---------- tela ----------
function resize() { stamp++; const r = area.getBoundingClientRect(); DPR = Math.min(2, devicePixelRatio || 1); for (const c of [gl, ov]) { c.width = Math.max(1, Math.round(r.width * DPR)); c.height = Math.max(1, Math.round(r.height * DPR)); } }
function fitView() { const r = area.getBoundingClientRect(), k = Math.min(r.width / M.w, r.height / M.h) * 0.9; view = { k, x: (r.width - M.w * k) / 2, y: (r.height - M.h * k) / 2 }; }
new ResizeObserver(() => { if (M) resize(); }).observe(area);

let last = performance.now(), look = null, voice = null, lastKey = '';
function loop(t) {
  requestAnimationFrame(loop); if (!M || $('#ed').hidden) return;
  const dt = clamp((t - last) / 1000, 0.001, 0.1); last = t;
  try {
    const t0 = performance.now(); let same = false;
    if (mode === 'model') { shown = tool === 'mesh' ? ev.defaults() : editExp ? withExp(values, editExp) : values; const key = stamp + '|' + tool + '|' + JSON.stringify(shown) + '|' + view.k + ',' + view.x + ',' + view.y + '|' + solo + sel.join(); same = !drag && key === lastKey && !needThumb; lastKey = key; if (!same) list = ev.run(shown); }
    else { const mo = moPlay && sampleMotion(moPlay.m, (performance.now() - moPlay.t0) / 1000); if (moPlay && !mo) stopMotion(); list = rt.frame(dt, { pose: mode === 'test' && !mo && cam.pose.present ? cam.pose : null, voice: mode === 'test' && !mo ? activeVoice() : null, base: mo || (mode === 'phys' ? values : {}), look: mode === 'expr' ? null : look, physics: mode !== 'expr' && M.auto.physics !== false, auto: mode === 'test' }); shown = rt.values; }
    if (needThumb && !ctx) { needThumb = false; const l = ev.run(ev.defaults()), W = gl.width, H = gl.height; R.draw(l, fit(M.w, M.h, W, H, 0.02)); const c = document.createElement('canvas'); c.width = c.height = 240; const k = Math.min(W, H); c.getContext('2d').drawImage(gl, (W - k) / 2, (H - k) / 2, k, k, 0, 0, 240, 240); M.thumb = c.toDataURL('image/webp', 0.8); if (mode === 'model') list = ev.run(shown); }
    const only = solo && mode === 'model' && sel.length ? soloSet() : null;
    if (!same) R.draw(list, [view.k * DPR, 0, 0, view.k * DPR, view.x * DPR, view.y * DPR], { only, dim: 0.25 });
    perf.frame(performance.now() - t0, same);
    overlay(); if (mode === 'test') meters(); if (mode === 'phys') drawPend(); if (moRec) recFrame();
  } catch (e) { console.error(e); }
}
requestAnimationFrame(loop);
function withExp(v, e) { const o = { ...v, [e.param]: 1 }; for (const s of e.set) { const p = P(s.param); if (p) o[s.param] = clamp(s.mode === 'add' ? (o[s.param] ?? p.def) + s.v : s.mode === 'mul' ? (o[s.param] ?? p.def) * s.v : s.v, p.min, p.max); } return o; }
function soloSet() { const out = new Set(), walk = (id) => { const o = obj(id); if (isMesh(o)) out.add(id); else for (const c of childrenOf(M, id)) walk(c.id); }; sel.forEach(walk); return out; }

// Pontos de edição de um objeto, na tela do modelo: malha = vértices; curva = grade; rotação = [pivô, ponta].
function handlesOf(o) { if (!o) return null; if (isMesh(o)) return item(o.id)?.pts || null; return ev.handles(o.id); }

function overlay() {
  const W = ov.width / DPR, H = ov.height / DPR; og.setTransform(DPR, 0, 0, DPR, 0, 0); og.clearRect(0, 0, W, H);
  const [fx, fy] = toS(0, 0); og.strokeStyle = 'rgba(34,29,51,.35)'; og.setLineDash([6, 6]); og.strokeRect(fx, fy, M.w * view.k, M.h * view.k); og.setLineDash([]);
  if (mode === 'phys') physOverlay();
  if (mode !== 'model') return;
  const on = new Set(sel), editing = ['pts', 'brush', 'mesh'].includes(tool);
  for (const it of list) {
    const sOn = on.has(it.mesh.id); if (!sOn && !wireAll) continue;
    const p = it.pts, t = it.mesh.tris; og.strokeStyle = sOn ? 'rgba(200,31,66,.75)' : 'rgba(47,127,208,.3)'; og.lineWidth = 1; og.beginPath();
    for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i] * 2, t[i + 1] * 2, t[i + 2] * 2]; og.moveTo(...toS(p[a], p[a + 1])); og.lineTo(...toS(p[b], p[b + 1])); og.lineTo(...toS(p[c], p[c + 1])); og.closePath(); }
    og.stroke();
    if (sOn && it.mesh.id === sel[0] && editing) for (let i = 0; i < p.length; i += 2) { const [x, y] = toS(p[i], p[i + 1]), s = vsel.has(i / 2); og.fillStyle = s ? '#c81f42' : '#fff'; og.strokeStyle = '#221d33'; og.fillRect(x - (s ? 4 : 3), y - (s ? 4 : 3), s ? 8 : 6, s ? 8 : 6); og.strokeRect(x - (s ? 4 : 3), y - (s ? 4 : 3), s ? 8 : 6, s ? 8 : 6); }
  }
  for (const id of sel) {
    const d = M.deformers.find((x) => x.id === id); if (!d) continue; const h = ev.handles(id); if (!h) continue; const first = id === sel[0];
    if (d.type === 'warp') {
      const C = d.cols + 1; og.strokeStyle = '#2f7fd0'; og.lineWidth = 1.5; og.beginPath();
      for (let j = 0; j <= d.rows; j++) for (let i = 0; i <= d.cols; i++) { const k = (j * C + i) * 2, [x, y] = toS(h[k], h[k + 1]); if (i) { const [px, py] = toS(h[k - 2], h[k - 1]); og.moveTo(px, py); og.lineTo(x, y); } if (j) { const [px, py] = toS(h[k - C * 2], h[k - C * 2 + 1]); og.moveTo(px, py); og.lineTo(x, y); } }
      og.stroke(); for (let k = 0; k < h.length; k += 2) { const [x, y] = toS(h[k], h[k + 1]), s = first && vsel.has(k / 2); og.fillStyle = s ? '#c81f42' : '#2f7fd0'; og.beginPath(); og.arc(x, y, s ? 6 : 5, 0, 7); og.fill(); }
    } else {
      const [x, y] = toS(h[0], h[1]), [tx, ty] = toS(h[2], h[3]); og.strokeStyle = '#2ba084'; og.lineWidth = 3; og.beginPath(); og.moveTo(x, y); og.lineTo(tx, ty); og.stroke();
      og.fillStyle = first && vsel.has(0) ? '#c81f42' : '#2ba084'; og.beginPath(); og.arc(x, y, 9, 0, 7); og.fill(); og.fillStyle = '#fff'; og.beginPath(); og.arc(x, y, 4, 0, 7); og.fill();
      og.fillStyle = first && vsel.has(1) ? '#c81f42' : '#2ba084'; og.beginPath(); og.arc(tx, ty, 7, 0, 7); og.fill();
    }
  }
  if (tool === 'xf' && sel.length) xfOverlay();
  if (lasso?.length > 1) { og.strokeStyle = '#221d33'; og.setLineDash([4, 4]); og.beginPath(); og.moveTo(...lasso[0]); for (const p of lasso) og.lineTo(...p); og.closePath(); og.stroke(); og.setLineDash([]); }
  if (tool === 'brush' && hover) { og.strokeStyle = '#c81f42'; og.lineWidth = 2; og.beginPath(); og.arc(hover[0], hover[1], brush.r, 0, 7); og.stroke(); }
}
function physOverlay() {
  let y = 14; og.font = '700 12px system-ui';
  for (const ph of M.physics) { const s = rt.phys.st.get(ph.id); if (!s?.out) continue; const k = 50 / ((ph.len || 60) * s.n), x0 = ov.width / DPR - 70; og.fillStyle = 'rgba(255,255,255,.85)'; og.fillRect(x0 - 56, y - 4, 112, 70); og.fillStyle = '#221d33'; og.fillText(ph.name, x0 - 52, y + 8); og.strokeStyle = '#c81f42'; og.lineWidth = 3; og.beginPath(); s.out.forEach(([px, py], i) => (i ? og.lineTo(x0 + px * k, y + 14 + py * k) : og.moveTo(x0 + px * k, y + 14 + py * k))); og.stroke(); y += 76; }
}

// ---------- caneta e dedos ----------
const ptrs = new Map(); let pinch = null, pan = null, drag = null, lasso = null, hover = null, penSeen = false, space = false;
const pt = (e) => { const r = ov.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
ov.addEventListener('contextmenu', (e) => e.preventDefault());
ov.onpointerdown = (e) => {
  if (!M) return; ov.setPointerCapture(e.pointerId); if (e.pointerType === 'pen') penSeen = true;
  ptrs.set(e.pointerId, pt(e));
  if (ptrs.size >= 2) { if (drag) { drag.end?.(); drag = null; } lasso = null; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: { ...view } }; return; }
  if (e.button === 1 || e.button === 2 || (e.buttons & 2) || space || tool === 'pan' || (e.pointerType === 'touch' && penSeen)) { pan = { p: pt(e), v: { ...view } }; return; }
  begin(e);
};
ov.onpointermove = (e) => {
  if (!M) return; const p = pt(e); hover = p;
  if (mode !== 'model' && !ptrs.size && (mode === 'test' || mode === 'phys') && e.pointerType !== 'touch') lookAt(p);
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, p);
  if (pinch && ptrs.size >= 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], k = clamp(pinch.v.k * d / pinch.d, 0.05, 30); view = { k, x: c[0] - (pinch.c[0] - pinch.v.x) * (k / pinch.v.k), y: c[1] - (pinch.c[1] - pinch.v.y) * (k / pinch.v.k) }; return; }
  if (pan) { view = { ...pan.v, x: pan.v.x + p[0] - pan.p[0], y: pan.v.y + p[1] - pan.p[1] }; return; }
  drag?.move(e, p);
};
ov.onpointerup = ov.onpointercancel = (e) => { if (!ptrs.delete(e.pointerId)) return; if (ptrs.size < 2) pinch = null; if (!ptrs.size) { pan = null; drag?.end?.(e); drag = null; if (mode === 'phys' && e.pointerType === 'touch') look = null; } };
ov.onpointerleave = () => { hover = null; };
ov.addEventListener('wheel', (e) => { e.preventDefault(); if (!M) return; const p = pt(e), k = clamp(view.k * (e.deltaY < 0 ? 1.1 : 0.91), 0.05, 30); view = { k, x: p[0] - (p[0] - view.x) * (k / view.k), y: p[1] - (p[1] - view.y) * (k / view.k) }; }, { passive: false });
function lookAt(p) { const r = ov.getBoundingClientRect(); look = [clamp((p[0] / r.width - 0.5) * 2.2, -1, 1), clamp((p[1] / r.height - 0.4) * 2.2, -1, 1)]; }

function begin(e) {
  const p = pt(e), m = toM(p);
  if (mode !== 'model') { if (mode === 'test' && hitAt(m)) return; lookAt(p); drag = { move: (_, q) => lookAt(q) }; return; }
  if (tool === 'sel') return pickAt(p, m, e);
  if (tool === 'rot') return placeRot(m);
  if (tool === 'xf') return startXf(m, p, e);
  if (tool === 'path') return startPath(m);
  const o = prim(); if (!o) return toast('Escolha uma peça primeiro (toque nela ou na lista).');
  if (tool === 'mesh') return meshTool(o, p, m, e);
  if (tool === 'brush') return startBrush(e, m);
  // pontos
  const h = handlesOf(o); if (!h) return;
  let best = -1, bd = 18 ** 2; for (let i = 0; i < h.length; i += 2) { const [x, y] = toS(h[i], h[i + 1]), d = (x - p[0]) ** 2 + (y - p[1]) ** 2; if (d < bd) { bd = d; best = i / 2; } }
  if (best >= 0) { if (!vsel.has(best)) { if (!multi && !e.shiftKey) vsel.clear(); vsel.add(best); } drag = startMove(o, new Map([...vsel].map((i) => [i, 1])), m); return; }
  lasso = [p]; drag = { move: (_, q) => lasso.push(q), end: () => { const poly = lasso; lasso = null; if (poly.length < 4) { if (!multi) vsel.clear(); return; } if (!multi && !e.shiftKey) vsel.clear(); for (let i = 0; i < h.length; i += 2) if (inPoly(toS(h[i], h[i + 1]), poly)) vsel.add(i / 2); } };
}
function inPoly([x, y], poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
function pickAt(p, m, e) {
  for (let i = list.length - 1; i >= 0; i--) { const it = list[i]; if (it.op < 0.05) continue; if (locate(it.pts, it.mesh.tris, m[0], m[1])) { choose(it.mesh.id, multi || e.shiftKey); return; } }
  if (!multi) { sel = []; vsel.clear(); ui(); }
}
function choose(id, add) { if (add) sel = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]; else sel = [id]; vsel.clear(); ui(); }

// Onde vai a mudança: chave do parâmetro ativo (cria se faltar) ou a forma de repouso.
function target(o) {
  const p = activeP(), q = p && !editExp ? pair2(p) : null;
  if (q && offDef(p) && offDef(q)) { const [X, Y] = A.linked(M, p); let g = A.gridForm(M, o, X, Y, curV(X), curV(Y)); if (!g && autoKey) { markHere(); g = A.gridForm(M, o, X, Y, curV(X), curV(Y)); } return g ? { form: g.form, p, combo: g.combo } : null; }
  if (p && !editExp) { const c = A.comboTarget(o, shown, p.id); if (c && Math.abs(shown[c.combo.a] - P(c.combo.a).def) > 1e-6 && Math.abs(shown[c.combo.b] - P(c.combo.b).def) > 1e-6) return { form: c.form, p, combo: c.combo }; }
  if (p && Math.abs((shown[p.id] ?? p.def) - p.def) > 1e-6) {
    const v = values[p.id] ?? (editExp ? 1 : p.def); let i = keyIndex(o, p, v);
    if (i < 0) { if (!autoKey && !editExp && !A.onGrid(M, p, v)) return null; addKey(o, p, v); i = keyIndex(o, p, v); }
    return { form: o.keys[p.id].forms[i], p };
  }
  if (M.lockRest) return { locked: true };
  return { rest: true };
}
// Move pontos (índice -> peso) por dx, dy no espaço do modelo.
function apply(o, tgt, w, dx, dy) {
  if (isMesh(o)) {
    const it = item(o.id); if (!it) return; const L = it.local, d = tgt.rest ? o.verts : tgt.form.d;
    if (protEdge) { const bv = A.boundaryVerts(o); w = new Map([...w].filter(([i]) => !bv.has(i))); }
    if (o.path) { const w2 = new Map(w); for (const [i, k] of w) if (!w2.has(i ^ 1)) w2.set(i ^ 1, k); w = w2; }
    for (const [i, k] of w) { const [lx, ly] = invL(it.L, ev.toLocal(o.parent, L[i * 2], L[i * 2 + 1], dx * k, dy * k)); d[i * 2] += lx; d[i * 2 + 1] += ly; }
  } else if (o.type === 'warp') {
    const s = ev.state.get(o.id); if (!s) return;
    if (tgt.rest) { const [lx, ly] = ev.toLocal(o.parent, o.rect.x, o.rect.y, dx, dy); o.rect.x += lx; o.rect.y += ly; return; }
    for (const [i, k] of w) { const [lx, ly] = invL(s.L, ev.toLocal(o.parent, s.pts[i * 2], s.pts[i * 2 + 1], dx * k, dy * k)); tgt.form.d[i * 2] += lx; tgt.form.d[i * 2 + 1] += ly; }
  } else {
    const h = ev.handles(o.id), s = ev.state.get(o.id); if (!h || !s) return;
    if (w.has(0)) { const [lx, ly] = ev.toLocal(o.parent, s.x, s.y, dx, dy); if (tgt.rest) { o.x += lx; o.y += ly; } else { tgt.form.x += lx; tgt.form.y += ly; } }
    else if (w.has(1)) {
      const a0 = Math.atan2(h[3] - h[1], h[2] - h[0]), a1 = Math.atan2(h[3] + dy - h[1], h[2] + dx - h[0]), da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
      if (tgt.rest) { o.dir = (o.dir ?? -Math.PI / 2) + da; const len = Math.hypot(h[2] + dx - h[0], h[3] + dy - h[1]) / Math.max(0.01, s.s); o.len = Math.max(10, len); } else tgt.form.a += (da * 180) / Math.PI;
    }
  }
}
function startMove(o, w, m0) {
  snap(); const tgt = target(o); if (!tgt || tgt.locked) { undoL.pop(); toast(tgt ? 'A forma padrão está travada (🔒 Padrão). Escolha um parâmetro ou destrave.' : 'Toque em ◆ para criar uma chave neste valor, ou ligue a chave automática.'); return null; }
  const mm = symEdit && o.type !== 'rot' ? A.mirrorMap(o) : null, w2 = mm && new Map([...w].map(([i, k]) => [mm[i], k]).filter(([i]) => !w.has(i)));
  if (tgt.rest && o.type === 'warp') hint('Na forma de repouso, a grade inteira se move. Para dobrar a grade, escolha um parâmetro.', 2500);
  let lastM = m0; return { move: (_, p) => { const m = toM(p); apply(o, tgt, w, m[0] - lastM[0], m[1] - lastM[1]); if (w2?.size && !(tgt.rest && o.type === 'warp')) apply(o, tgt, w2, -(m[0] - lastM[0]), m[1] - lastM[1]); lastM = m; }, end: () => { changed(); syncKeys(); } };
}
function startBrush(e, m0) {
  const objs = sel.map(obj).filter((o) => o && o.type !== 'rot'); if (!objs.length) return;
  snap(); const tg = objs.map((o) => [o, target(o)]).filter(([o, t]) => t && !t.locked && !(t.rest && o.type === 'warp'));
  if (!tg.length) { undoL.pop(); return toast('Toque em ◆ para criar uma chave neste valor.'); }
  let lastM = m0;
  return (drag = { move: (ev2, p) => {
    const m = toM(p), dx = m[0] - lastM[0], dy = m[1] - lastM[1], r = brush.r / view.k, pr = ev2.pointerType === 'pen' ? clamp(ev2.pressure * 1.6, 0.15, 1) : 1; lastM = m;
    for (const [o, t] of tg) { const h = handlesOf(o); if (!h) continue; const w = new Map(); for (let i = 0; i < h.length; i += 2) { const d = Math.hypot(h[i] - m[0], h[i + 1] - m[1]) / r; if (d < 1) w.set(i / 2, (1 - d * d) ** 2 * brush.s * pr); } if (w.size) { apply(o, t, w, dx, dy); if (symEdit) { const mm = A.mirrorMap(o), w2 = new Map([...w].map(([i, k]) => [mm[i], k]).filter(([i]) => !w.has(i))); if (w2.size) apply(o, t, w2, -dx, dy); } } }
  }, end: () => { changed(); syncKeys(); } });
}

// ---------- transformar várias peças de uma vez (forma de repouso) ----------
// Em repouso todo deformador é "identidade", então o espaço de cada peça é o próprio espaço do modelo.
function xfSet() { const out = new Set(), walk = (id) => { if (out.has(id)) return; const o = obj(id); if (!o) return; out.add(id); if (!isMesh(o)) for (const c of childrenOf(M, id)) walk(c.id); }; sel.forEach(walk); return [...out].map(obj); }
function xfCenter(objs) { const e0 = restEval(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const o of objs) { const h = isMesh(o) ? e0.drawList.find((d) => d.mesh.id === o.id)?.pts : e0.handles(o.id); if (!h) continue; for (let i = 0; i < h.length; i += 2) { x0 = Math.min(x0, h[i]); x1 = Math.max(x1, h[i]); y0 = Math.min(y0, h[i + 1]); y1 = Math.max(y1, h[i + 1]); } } return [(x0 + x1) / 2, (y0 + y1) / 2]; }
// fn(x, y) -> [x, y] para pontos; vec(dx, dy) -> [dx, dy] para as diferenças guardadas nas chaves
// Forma base: aplica fn (pontos) e vec (diferenças) na base de cada objeto, mantendo as chaves coerentes.
function xfApply(objs, fn, vec) {
  for (const o of objs) {
    const forms = [...Object.values(o.keys).flatMap((k) => k.forms), ...Object.values(o.combo || {}).flatMap((c) => c.forms)];
    if (o.pivot) o.pivot = fn(...o.pivot);
    if (isMesh(o)) { for (let i = 0; i < o.verts.length; i += 2) [o.verts[i], o.verts[i + 1]] = fn(o.verts[i], o.verts[i + 1]); for (const f of forms) { for (let i = 0; i < f.d.length; i += 2) [f.d[i], f.d[i + 1]] = vec(f.d[i], f.d[i + 1]); if (f.t) [f.t.x, f.t.y] = vec(f.t.x, f.t.y); } }
    else if (o.type === 'warp') {
      const r = o.rect, cs = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => fn(x, y)), xs = cs.map((c) => c[0]), ys = cs.map((c) => c[1]);
      const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x || 1, h = Math.max(...ys) - y || 1, kx = w / r.w, ky = h / r.h; o.rect = { x, y, w, h };
      for (const f of forms) { for (let i = 0; i < f.d.length; i += 2) { f.d[i] *= kx; f.d[i + 1] *= ky; } if (f.t) { f.t.x *= kx; f.t.y *= ky; } }
    } else { [o.x, o.y] = fn(o.x, o.y); for (const f of forms) [f.x, f.y] = vec(f.x, f.y); }
  }
  rebuild(); changed();
}
// ---------- Transformar com alças: grava no keyform atual (ou na base, sem parâmetro) ----------
let xfMode = 'scale', xfLock = true, xfPiv = null, xfPivSel = '';
const invL = (L, v) => { if (!L) return v; const [a, b, c, d] = L, det = a * d - b * c || 1e-9; return [(d * v[0] - b * v[1]) / det, (-c * v[0] + a * v[1]) / det]; };
const pair2 = (p) => { const l = A.linked(M, p); return l.length === 2 ? l.find((x) => x !== p) : null; };
function keyMode() { const p = activeP(); return !!(p && Math.abs((shown[p.id] ?? p.def) - p.def) > 1e-6); }
// Valor do parâmetro (ou da grade 2D) fora de qualquer keyform?
function needsKey() {
  const p = activeP(); if (!p || editExp || !offDef(p) || autoKey) return false; const q = pair2(p);
  if (q && offDef(q)) return !(A.onGrid(M, p, curV(p)) && A.onGrid(M, q, curV(q)));
  return !A.onGrid(M, p, curV(p)) && selObjs().some((o) => keyIndex(o, p, curV(p)) < 0);
}
function markHere() { const p = activeP(); for (const x of [p, pair2(p)]) if (x && offDef(x) && !A.onGrid(M, x, curV(x))) (x.keysAt ||= []).push(+curV(x).toFixed(6)); }
function createHere() {
  const p = activeP(); if (!p) return; snap(); markHere(); const q = pair2(p);
  for (const o of selObjs()) { if (q && offDef(q)) { const [X, Y] = A.linked(M, p); A.gridForm(M, o, X, Y, curV(X), curV(Y)); } else addKey(o, p, curV(p)); }
  afterEdit(`Keyform criado em ${p.name} = ${num(curV(p))}${q && offDef(q) ? ` × ${q.name} = ${num(curV(q))}` : ''}.`);
}
function xfBox() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of selObjs()) { const h = isMesh(o) ? item(o.id)?.pts : ev.handles(o.id); if (!h) continue; for (let i = 0; i < h.length; i += 2) { x0 = Math.min(x0, h[i]); x1 = Math.max(x1, h[i]); y0 = Math.min(y0, h[i + 1]); y1 = Math.max(y1, h[i + 1]); } }
  if (!isFinite(x0)) return null; if (x1 - x0 < 2) { x0 -= 1; x1 += 1; } if (y1 - y0 < 2) { y0 -= 1; y1 += 1; } return { x0, y0, x1, y1 };
}
// Uma peça só: o pivô fica salvo nela (o.pivot). Várias: pivô do grupo, só durante a seleção.
const soloPiv = () => { const o = sel.length === 1 ? obj(sel[0]) : null; return o && o.type !== 'rot' ? o : null; };
const xfState = (o) => (isMesh(o) ? item(o.id) : ev.state.get(o.id));
function pivotNow(o) { const T = xfState(o)?.T, v = pivotOf(o), q = Float64Array.from([v[0] + (T?.x || 0), v[1] + (T?.y || 0)]); if (o.parent) ev.toModel(o.parent, q); return [...q]; }
function savePivot(o, m) { // m = ponto na tela do modelo; null = centro
  snap(); if (m) { const s = xfState(o), v = pivotOf(o), q = Float64Array.from(m); if (o.parent) inverseTo(ev, o.parent, q); const d = invL(s?.L, [q[0] - v[0] - (s?.T?.x || 0), q[1] - v[1] - (s?.T?.y || 0)]); setPivot(M, o, [v[0] + d[0], v[1] + d[1]]); } else setPivot(M, o, null);
  xfPiv = null; stamp++; changed();
}
function xfPivot(b) { if (xfPivSel !== sel.join()) { xfPiv = null; xfPivSel = sel.join(); } if (xfPiv) return xfPiv; const o = soloPiv(); if (o?.pivot) return pivotNow(o); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }
function xfHandles(b) { let [X0, Y0] = toS(b.x0, b.y0), [X1, Y1] = toS(b.x1, b.y1); const grow = (a, z) => { const m = (a + z) / 2, h = Math.max(36, (z - a) / 2); return [m - h, m + h]; }; [X0, X1] = grow(X0, X1); [Y0, Y1] = grow(Y0, Y1); // peças pequenas: alças com espaço para o dedo e a caneta
  const mx = (X0 + X1) / 2, my = (Y0 + Y1) / 2; return { c: [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]], e: [[mx, Y0], [X1, my], [mx, Y1], [X0, my]], rot: [mx, Y0 - 34], piv: toS(...xfPivot(b)) }; }
function xfOverlay() {
  const b = xfBox(); if (!b) return; const H = xfHandles(b), [X0, Y0] = H.c[0], [X1, Y1] = H.c[2];
  og.strokeStyle = keyMode() ? '#c81f42' : '#221d33'; og.lineWidth = 1.5; og.setLineDash([5, 4]); og.strokeRect(X0, Y0, X1 - X0, Y1 - Y0); og.setLineDash([]);
  og.beginPath(); og.moveTo(H.e[0][0], Y0); og.lineTo(...H.rot); og.stroke();
  for (const [x, y] of H.c) { og.fillStyle = '#fff'; og.strokeStyle = '#221d33'; og.lineWidth = 2; if (xfMode === 'distort') { og.beginPath(); og.moveTo(x, y - 8); og.lineTo(x + 8, y); og.lineTo(x, y + 8); og.lineTo(x - 8, y); og.closePath(); og.fill(); og.stroke(); } else { og.fillRect(x - 7, y - 7, 14, 14); og.strokeRect(x - 7, y - 7, 14, 14); } }
  for (const [x, y] of H.e) { og.fillStyle = xfMode === 'skew' ? '#ffd23f' : '#fff'; og.fillRect(x - 6, y - 6, 12, 12); og.strokeRect(x - 6, y - 6, 12, 12); }
  og.fillStyle = '#2ba084'; og.beginPath(); og.arc(...H.rot, 9, 0, 7); og.fill();
  const [px, py] = H.piv; og.strokeStyle = '#c81f42'; og.lineWidth = 2; og.beginPath(); og.arc(px, py, 8, 0, 7); og.moveTo(px - 12, py); og.lineTo(px + 12, py); og.moveTo(px, py - 12); og.lineTo(px, py + 12); og.stroke();
}
const gApply = (G, x, y) => { const [a, b, c, d] = G.lin, [cx, cy] = G.c, X = x - cx, Y = y - cy; return [cx + a * X + b * Y + G.t[0], cy + c * X + d * Y + G.t[1]]; };
const distW = (B, i, x, y) => { const u = clamp((x - B.x0) / (B.x1 - B.x0 || 1), 0, 1), v = clamp((y - B.y0) / (B.y1 - B.y0 || 1), 0, 1); return [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v][i]; };
// Prepara onde cada objeto grava: keyform (com parâmetro) ou base. null = bloqueado (aviso já mostrado).
function xfTargets() {
  if (!keyMode()) { if (M.lockRest) { toast('A forma padrão está travada (🔒 Padrão).'); return null; } return { rest: true }; }
  const tg = selObjs().map((o) => [o, target(o)]);
  if (tg.some(([, t]) => !t || t.locked || t.rest)) { toast('O valor está entre keyforms: nada foi gravado. Toque em "Criar keyform aqui" ou leve o controle até um keyform (◆).', 5000); opts(); return null; }
  return { tg };
}
// Aplica um passo do gesto G. G: { lin, c, t, r (graus), sx, sy, kx, ky } ou { dist: { b, i, dx, dy } }.
function xfDo(G, how) {
  const W = (o, B) => { const h = handlesOf(o), w = new Map(); if (!h) return w; for (let i = 0; i < h.length; i += 2) { const k = distW(B, G.dist.i, h[i], h[i + 1]); if (k > 1e-4) w.set(i / 2, k); } return w; };
  if (how.rest) {
    if (G.dist) { for (const o of selObjs()) if (isMesh(o)) apply(o, { rest: true }, W(o, G.dist.b), G.dist.dx, G.dist.dy); stamp++; changed(); return; }
    const [a, b, c, d] = G.lin; return xfApply(xfSet(), (x, y) => gApply(G, x, y), (x, y) => [a * x + b * y, c * x + d * y]);
  }
  for (const [o, t] of how.tg) {
    if (G.dist) { if (o.type !== 'rot') apply(o, t, W(o, G.dist.b), G.dist.dx, G.dist.dy); continue; }
    if (o.type === 'rot') { const h = ev.handles(o.id), s = ev.state.get(o.id); if (!h || !s) continue; const Q = gApply(G, h[0], h[1]), [lx, ly] = ev.toLocal(o.parent, s.x, s.y, Q[0] - h[0], Q[1] - h[1]); t.form.x += lx; t.form.y += ly; t.form.a += G.r || 0; t.form.s = (1 + t.form.s) * Math.sqrt((G.sx ?? 1) * (G.sy ?? 1)) - 1; continue; }
    const T = isMesh(o) ? item(o.id)?.T : ev.state.get(o.id)?.T, pv = pivotOf(o), Pl = [pv[0] + (T?.x || 0), pv[1] + (T?.y || 0)], P = Float64Array.from(Pl); if (o.parent) ev.toModel(o.parent, P);
    const Q = gApply(G, P[0], P[1]), [lx, ly] = ev.toLocal(o.parent, Pl[0], Pl[1], Q[0] - P[0], Q[1] - P[1]), ft = (t.form.t ||= T0());
    ft.x += lx; ft.y += ly; ft.r += G.r || 0; ft.sx *= G.sx ?? 1; ft.sy *= G.sy ?? 1; ft.kx += G.kx || 0; ft.ky += G.ky || 0;
  }
  stamp++; changed();
}
const ID = [1, 0, 0, 1];
function gesture(hit, b0, piv, last, m) {
  const dx = m[0] - last[0], dy = m[1] - last[1], cx = (b0.x0 + b0.x1) / 2, cy = (b0.y0 + b0.y1) / 2;
  const ratio = (a, l, n) => (Math.abs(l - a) < 1 ? 1 : clamp((n - a) / (l - a), 0.5, 2));
  if (hit.k === 'move') return { lin: ID, c: [0, 0], t: [dx, dy] };
  if (hit.k === 'rot') { const a0 = Math.atan2(last[1] - piv[1], last[0] - piv[0]), a1 = Math.atan2(m[1] - piv[1], m[0] - piv[0]), da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), c = Math.cos(da), s = Math.sin(da); return { lin: [c, -s, s, c], c: piv, t: [0, 0], r: (da * 180) / Math.PI }; }
  const C = [[b0.x0, b0.y0], [b0.x1, b0.y0], [b0.x1, b0.y1], [b0.x0, b0.y1]];
  if (hit.k === 'c' && xfMode === 'distort') return { dist: { b: b0, i: hit.i, dx, dy } };
  if (hit.k === 'c') {
    const a = C[(hit.i + 2) % 4]; let fx = ratio(a[0], last[0], m[0]), fy = ratio(a[1], last[1], m[1]);
    if (xfLock) { const f = clamp(Math.hypot(m[0] - a[0], m[1] - a[1]) / (Math.hypot(last[0] - a[0], last[1] - a[1]) || 1), 0.5, 2); fx = fy = f; }
    if (fx <= 0.01 || fy <= 0.01) return null; return { lin: [fx, 0, 0, fy], c: a, t: [0, 0], sx: fx, sy: fy };
  }
  const i = hit.i, vert = i === 0 || i === 2; // 0 cima, 1 direita, 2 baixo, 3 esquerda
  if (xfMode === 'skew') {
    if (vert) { const ey = i === 0 ? b0.y0 : b0.y1, k = dx / (ey - cy || 1); return { lin: [1, k, 0, 1], c: [cx, cy], t: [0, 0], kx: k }; }
    const ex = i === 1 ? b0.x1 : b0.x0, k = dy / (ex - cx || 1); return { lin: [1, 0, k, 1], c: [cx, cy], t: [0, 0], ky: k };
  }
  if (vert) { const ay = i === 0 ? b0.y1 : b0.y0, f = ratio(ay, last[1], m[1]); return f > 0.01 ? { lin: [1, 0, 0, f], c: [cx, ay], t: [0, 0], sy: f } : null; }
  const ax = i === 1 ? b0.x0 : b0.x1, f = ratio(ax, last[0], m[0]); return f > 0.01 ? { lin: [f, 0, 0, 1], c: [ax, cy], t: [0, 0], sx: f } : null;
}
function startXf(m0, ps, e) {
  if (!sel.length) return pickAt(ps, m0, e);
  const b = xfBox(); if (!b) return; const H = xfHandles(b), d2 = (q) => (q[0] - ps[0]) ** 2 + (q[1] - ps[1]) ** 2, R2 = 18 ** 2; let hit = null;
  if (d2(H.piv) < 81) hit = { k: 'piv' }; else if (d2(H.rot) < R2 * 1.5) hit = { k: 'rot' };
  else { const ci = H.c.findIndex((q) => d2(q) < R2); if (ci >= 0) hit = { k: 'c', i: ci }; else { const ei = H.e.findIndex((q) => d2(q) < R2); if (ei >= 0) hit = { k: 'e', i: ei }; } }
  if (!hit) { const [X0, Y0] = H.c[0], [X1, Y1] = H.c[2]; if (ps[0] > X0 - 8 && ps[0] < X1 + 8 && ps[1] > Y0 - 8 && ps[1] < Y1 + 8) hit = { k: 'move' }; else return pickAt(ps, m0, e); }
  if (hit.k === 'piv') { drag = { move: (_, q) => { xfPiv = toM(q); xfPivSel = sel.join(); }, end: () => { const o = soloPiv(); if (o && xfPiv) savePivot(o, xfPiv); } }; return; }
  const how = xfTargets(); if (!how) return;
  snap(); const piv = xfPivot(b), b0 = { ...b }; let last = m0, any = false;
  drag = { move: (_, q) => { const m = toM(q), G = gesture(hit, b0, piv, last, m); last = m; if (G) { xfDo(G, how); any = true; } }, end: () => { if (!any) undoL.pop(); syncKeys(); } };
}
function xfTurn(deg, k = 1, flip = null) {
  if (!sel.length) return toast('Escolha as peças primeiro.'); const b = xfBox(); if (!b) return; const how = xfTargets(); if (!how) return; snap();
  const c = xfPivot(b), a = (deg * Math.PI) / 180, co = Math.cos(a) * k, si = Math.sin(a) * k, [fx, fy] = flip || [1, 1];
  xfDo({ lin: [co * fx, -si * fy, si * fx, co * fy], c, t: [0, 0], r: deg * fx * fy, sx: k * fx, sy: k * fy }, how); syncKeys();
}

// ---------- editar malha (forma de repouso; a textura acompanha) ----------
function meshTool(o, p, m, e) {
  if (!isMesh(o)) return toast('Editar malha funciona só em peças com imagem.');
  const it = item(o.id); if (!it) return;
  if (meshSub === 'tri' || meshSub === 'untri') return triTool(o, it, m); const tex = M.textures.find((t) => t.id === o.tex), near = nearestVertex(it.pts, m[0], m[1], (meshSub === 'add' ? 8 : 16) / view.k);
  if (meshSub === 'del') {
    if (near < 0) return; if (o.verts.length / 2 <= 3) return toast('A malha precisa de pelo menos 3 pontos.');
    snap(); o.custom = true; const oldV = [...it.pts], oldT = o.tris, keep = [...Array(o.verts.length / 2).keys()].filter((i) => i !== near);
    o.verts = keep.flatMap((i) => [o.verts[i * 2], o.verts[i * 2 + 1]]); o.uv = keep.flatMap((i) => [o.uv[i * 2], o.uv[i * 2 + 1]]);
    const nv = keep.flatMap((i) => [oldV[i * 2], oldV[i * 2 + 1]]); o.tris = tri(nv, (cx, cy) => !!locate(oldV, oldT, cx, cy));
    remapMeshForms(o, keep.map((i) => ({ i })));
    for (const g of M.glue || []) for (const s of [0, 1]) if ((s ? g.b : g.a) === o.id) g.pairs = g.pairs.filter((q) => q[s] !== near).map((q) => { const r = [...q]; if (r[s] > near) r[s]--; return r; });
    if (M.glue) M.glue = M.glue.filter((g) => g.pairs.length); vsel.clear(); rebuild(); changed(); return;
  }
  if (meshSub === 'add' && near < 0) {
    snap(); o.custom = true; const oldV = [...it.pts], oldT = o.tris, n = o.verts.length / 2, loc = Float64Array.from(m); if (o.parent) inverseTo(ev, o.parent, loc);
    o.verts = [...o.verts, loc[0], loc[1]]; o.uv = [...o.uv, (m[0] - tex.x) / tex.w, (m[1] - tex.y) / tex.h];
    const nv = [...oldV, m[0], m[1]], edge = avgEdge(oldV, oldT) * 2.5;
    o.tris = tri(nv, (cx, cy, t) => !!locate(oldV, oldT, cx, cy) || (t.includes(n) && maxEdge(nv, t) < edge));
    const at = locate(oldV, oldT, m[0], m[1]); remapMeshForms(o, [...[...Array(n).keys()].map((i) => ({ i })), at ? { tri: at.tri, w: at.w } : { i: nearestVertex(oldV, m[0], m[1], 1e9) }]);
    rebuild(); changed(); return;
  }
  if (near < 0) { if (meshSub === 'move') { lasso = [p]; drag = { move: (_, q) => lasso.push(q), end: () => { const poly = lasso; lasso = null; if (poly.length < 4) { if (!multi) vsel.clear(); return; } if (!multi && !e.shiftKey) vsel.clear(); for (let i = 0; i < it.pts.length; i += 2) if (inPoly(toS(it.pts[i], it.pts[i + 1]), poly)) vsel.add(i / 2); } }; } return; }
  o.custom = true;
  if (!vsel.has(near)) { if (!multi) vsel.clear(); vsel.add(near); }
  snap(); let lastM = m;
  drag = { move: (_, q) => { const mm = toM(q), dx = mm[0] - lastM[0], dy = mm[1] - lastM[1]; lastM = mm; const uv = [...o.uv]; for (const i of vsel) { const [lx, ly] = ev.toLocal(o.parent, it.local[i * 2], it.local[i * 2 + 1], dx, dy); o.verts[i * 2] += lx; o.verts[i * 2 + 1] += ly; uv[i * 2] += dx / tex.w; uv[i * 2 + 1] += dy / tex.h; } o.uv = uv; }, end: () => changed() };
}
function tri(pts, keep) { const t = delaunay(pts), out = []; for (let i = 0; i < t.length; i += 3) { const a = [t[i], t[i + 1], t[i + 2]], cx = (pts[a[0] * 2] + pts[a[1] * 2] + pts[a[2] * 2]) / 3, cy = (pts[a[0] * 2 + 1] + pts[a[1] * 2 + 1] + pts[a[2] * 2 + 1]) / 3; if (keep(cx, cy, a)) out.push(...a); } return out; }
const edgeLen = (p, a, b) => Math.hypot(p[a * 2] - p[b * 2], p[a * 2 + 1] - p[b * 2 + 1]);
const maxEdge = (p, [a, b, c]) => Math.max(edgeLen(p, a, b), edgeLen(p, b, c), edgeLen(p, c, a));
function avgEdge(p, t) { let s = 0; for (let i = 0; i < t.length; i += 3) s += edgeLen(p, t[i], t[i + 1]); return t.length ? s / (t.length / 3) : 50; }

// ---------- deformadores ----------
function commonParent(objs) { const ps = new Set(objs.map((o) => o.parent || null)); return ps.size === 1 ? [...ps][0] : null; }
function restEval() { const e = new Evaluator(M); e.run(e.defaults()); return e; }
function wrapWarp() {
  const objs = sel.map(obj).filter(Boolean); if (!objs.length) return toast('Escolha as peças que a curva vai envolver.');
  snap(); const parent = commonParent(objs), e0 = restEval(), pts = [];
  for (const o of objs) { if (isMesh(o)) pts.push(...e0.drawList.find((x) => x.mesh.id === o.id).pts); else pts.push(...e0.handles(o.id)); }
  const loc = Float64Array.from(pts); if (parent) inverseTo(e0, parent, loc);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < loc.length; i += 2) { x0 = Math.min(x0, loc[i]); x1 = Math.max(x1, loc[i]); y0 = Math.min(y0, loc[i + 1]); y1 = Math.max(y1, loc[i + 1]); }
  const w = x1 - x0 || 10, h = y1 - y0 || 10, d = newWarp('Curva ' + (M.deformers.length + 1), { x: x0 - w * 0.06, y: y0 - h * 0.06, w: w * 1.12, h: h * 1.12 }, 3, 3, { parent });
  M.deformers.push(d); for (const o of objs) if (canParent(M, o, d.id)) reparent(M, o, d.id);
  rebuild(); sel = [d.id]; vsel.clear(); tool = 'pts'; ui(); changed(); toast('Curva criada. Escolha um parâmetro, mova o controle e arraste os pontos azuis.');
}
function placeRot(m) {
  const objs = sel.map(obj).filter(Boolean); if (!objs.length) { tool = 'sel'; ui(); return toast('Escolha as peças que vão girar e depois toque no pivô.'); }
  snap(); const parent = commonParent(objs), e0 = restEval(), loc = Float64Array.from(m); if (parent) inverseTo(e0, parent, loc);
  const d = newRot('Rotação ' + (M.deformers.length + 1), loc[0], loc[1], { parent, len: 90 / view.k }); M.deformers.push(d);
  for (const o of objs) if (canParent(M, o, d.id)) reparent(M, o, d.id);
  rebuild(); sel = [d.id]; vsel.clear(); tool = 'pts'; ui(); changed(); toast('Rotação criada. Com um parâmetro ativo, arraste a ponta verde para girar.');
}
function removeObj(o) {
  snap();
  if (isMesh(o)) { M.meshes = M.meshes.filter((x) => x !== o); for (const x of M.meshes) x.mask = (x.mask || []).filter((id) => id !== o.id); }
  else { for (const c of childrenOf(M, o.id)) reparent(M, c, o.parent || null); M.deformers = M.deformers.filter((x) => x !== o); M.ik = M.ik.filter((k) => k.a !== o.id && k.b !== o.id); }
  sel = sel.filter((id) => id !== o.id); rebuild(); R.prune(M.meshes); ui(); changed();
}

// ---------- interface ----------
function ui() { stamp++; syncTop(); tools(); left(); right(); opts(); $('#ed').classList.toggle('noleft', mode !== 'model'); }
function syncTop() {
  if (!M) return; const modeBtn = (k, t) => el('button', { pressed: mode === k, onclick: () => setMode(k) }, t);
  $('#top').replaceChildren(el('button', { onclick: closeModel }, icon('left'), 'Personagens'),
    el('input', { type: 'text', value: M.name, label: 'Nome', onchange: (e) => { M.name = e.target.value.trim().slice(0, 40) || 'Sem nome'; changed(); } }),
    el('button', { label: 'Desfazer', disabled: !undoL.length, onclick: undo }, icon('undo')), el('button', { label: 'Refazer', disabled: !redoL.length, onclick: redo }, icon('redo')),
    el('span', { className: 'sp' }),
    el('div', { className: 'modes' }, modeBtn('model', 'Modelar'), modeBtn('expr', 'Expressões'), modeBtn('phys', 'Física'), modeBtn('test', 'Testar')),
    el('span', { className: 'sp' }), el('span', { id: 'saved' }, 'Salvo'),
    el('button', { className: 'drawer', onclick: () => $('#ed').classList.toggle('showL') }, icon('layers'), 'Peças'), el('button', { className: 'drawer', onclick: () => $('#ed').classList.toggle('showR') }, icon('gear'), 'Painel'),
    el('button', { onclick: screenMenu, label: 'Organizar a tela' }, icon('gear')), el('button', { onclick: exportMenu }, icon('export'), 'Exportar'), el('button', { className: 'primary', onclick: useInStudio }, icon('face'), 'Usar no VTuber'));
}
function setMode(k) {
  if (mode === k) return; if (k !== 'model') leaveCtx(); mode = k; look = null; rt.phys.reset();
  if (k !== 'test') { cam.stopCamera(); stopVoice(); }
  $('#area').className = mode === 'test' ? bg : ''; ui();
}
const TOOLS = [['sel', 'move', 'Escolher', 'V'], ['xf', 'fit', 'Transformar', 'T'], ['pts', 'pts', 'Pontos', 'A'], ['brush', 'brush', 'Deformar', 'B'], ['mesh', 'mesh', 'Malha', 'M'], ['rot', 'bone', 'Rotação', 'R'], ['path', 'brush', 'Traço', 'P'], ['pan', 'hand', 'Mão', 'H']];
function tools() {
  const t = $('#tools'); if (mode !== 'model') { t.hidden = true; return; } t.hidden = false;
  t.replaceChildren(...TOOLS.map(([k, ic, n, key]) => el('button', { pressed: tool === k, label: `${n} (${key})`, onclick: () => { tool = k; vsel.clear(); ui(); } }, icon(ic), n)), el('hr'),
    el('button', { label: 'Mostrar todas as malhas', pressed: wireAll, onclick: () => { wireAll = !wireAll; tools(); } }, icon('guide'), 'Malhas'),
    el('button', { label: 'Apagar o resto', pressed: solo, onclick: () => { solo = !solo; tools(); } }, icon('eye'), 'Foco'),
    el('button', { label: 'Encaixar na tela', onclick: fitView }, icon('fit'), 'Encaixar'));
}
function hint(t, ms) { const h = $('#hint'); h.textContent = t; h.hidden = !t; clearTimeout(hint.t); if (ms) hint.t = setTimeout(() => { h.hidden = true; }, ms); }
function opts() {
  const o = $('#opts'); o.classList.remove('banner'); o.hidden = false;
  if (mode !== 'model') { o.hidden = true; hint(''); return; }
  toolOpts(o);
  if (['pts', 'brush', 'xf'].includes(tool) && needsKey()) o.prepend(el('span', { css: 'font-size:12.5px;font-weight:800;color:#a3123a' }, '⚠ Valor entre keyforms: nada será gravado.'), el('button', { className: 'primary', onclick: createHere }, 'Criar keyform aqui'));
  if (ctx) {
    const t = ctxOf(), what = ctx.kind === 'exp' ? 'expressão' : 'aparência'; o.classList.add('banner');
    o.prepend(el('b', {}, `${t.icon || '👗'} ${t.name}`), el('button', { className: 'primary', onclick: () => setMode('expr') }, icon('check'), 'Concluir')); hint(`Tudo o que você mudar agora (forma, camadas, ordem, opacidade, imagens) vale só para esta ${what}.`);
  }
}
const edgeB = () => el('button', { pressed: protEdge, label: 'Proteger bordas: os pontos da borda da peça não se mexem', onclick: () => { protEdge = !protEdge; opts(); } }, '▢ Bordas');
const symB = () => el('button', { pressed: symEdit, label: 'Edição espelhada: o lado oposto da peça acompanha', onclick: () => { symEdit = !symEdit; opts(); } }, '⇋ Espelhar');
const lockB = () => el('button', { pressed: !!M.lockRest, label: 'Travar a forma padrão (repouso)', onclick: () => { snap(); M.lockRest = !M.lockRest; opts(); changed(); } }, M.lockRest ? '🔒 Padrão' : '🔓 Padrão');
function toolOpts(o) {
  const ak = el('button', { pressed: autoKey, onclick: () => { autoKey = !autoKey; opts(); } }, icon('key'), 'Chave automática'), ms = el('button', { pressed: multi, onclick: () => { multi = !multi; opts(); } }, 'Várias');
  const p = activeP(), where = p && Math.abs((values[p.id] ?? p.def) - p.def) > 1e-6 ? `Editando: ${p.name} = ${num(values[p.id])}` : 'Editando a forma de repouso';
  if (tool === 'brush') o.replaceChildren(el('label', {}, 'Tamanho', el('input', { type: 'range', min: 10, max: 300, value: brush.r, oninput: (e) => { brush.r = +e.target.value; } })), el('label', {}, 'Força', el('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: brush.s, oninput: (e) => { brush.s = +e.target.value; } })), symB(), lockB(), edgeB(), ak);
  else if (tool === 'mesh') o.replaceChildren(...[['add', 'Pôr ponto'], ['move', 'Mover / laço'], ['del', 'Tirar ponto'], ['tri', 'Ligar 3 pontos'], ['untri', 'Tirar triângulo']].map(([k, t]) => el('button', { pressed: meshSub === k, onclick: () => { meshSub = k; opts(); } }, t)), el('button', { onclick: () => remeshSel(1) }, icon('wand'), 'Malha automática'), el('button', { onclick: () => smoothMesh() }, 'Suavizar'));
  else if (tool === 'pts') o.replaceChildren(ms, el('button', { onclick: () => { const h = handlesOf(prim()); if (h) for (let i = 0; i < h.length / 2; i++) vsel.add(i); } }, 'Todos'), el('button', { onclick: () => vsel.clear() }, 'Nenhum'), symB(), lockB(), edgeB(), ak);
  else if (tool === 'xf') o.replaceChildren(ms, ...[['scale', 'Escala'], ['skew', 'Inclinar'], ['distort', 'Distorcer cantos']].map(([k, t]) => el('button', { pressed: xfMode === k, onclick: () => { xfMode = k; opts(); } }, t)), el('button', { pressed: xfLock, label: 'Cantos mantêm a proporção', onclick: () => { xfLock = !xfLock; opts(); } }, xfLock ? '🔒 Proporção' : '🔓 Proporção'), el('button', { onclick: () => xfTurn(-15) }, '↺ 15°'), el('button', { onclick: () => xfTurn(15) }, '↻ 15°'), el('button', { onclick: () => xfTurn(0, 1.1) }, 'Maior'), el('button', { onclick: () => xfTurn(0, 1 / 1.1) }, 'Menor'), el('button', { onclick: () => xfTurn(0, 1, [-1, 1]) }, '⇋'), el('button', { onclick: () => { const o = soloPiv(); xfPiv = null; if (o?.pivot) { savePivot(o, null); toast('Pivô de volta ao centro da peça.'); } } }, 'Pivô no centro'));
  else if (tool === 'path') o.replaceChildren(el('label', {}, 'Espessura', el('input', { type: 'range', min: 2, max: 80, value: pathOpt.w, oninput: (e) => { pathOpt.w = +e.target.value; } })), el('label', { className: 'row', css: 'gap:4px' }, 'Cor', el('input', { type: 'color', value: pathOpt.color, oninput: (e) => { pathOpt.color = e.target.value; } })), el('span', { css: 'font-size:12.5px;font-weight:700' }, 'Desenhe um traço: vira uma peça em faixa (ArtPath) que dobra pelos pontos do meio.'));
  else if (tool === 'rot') o.replaceChildren(el('span', { css: 'font-size:13.5px;font-weight:700' }, 'Toque onde fica o pivô (a junta) das peças escolhidas.'));
  else o.replaceChildren(ms, el('button', { onclick: () => { sel = M.meshes.map((x) => x.id); ui(); } }, 'Todas as peças'), el('button', { onclick: () => { sel = []; ui(); } }, 'Nenhuma'));
  hint(tool === 'xf' ? (needsKey() ? 'Valor entre keyforms: leve o controle até um ◆ ou toque em "Criar keyform aqui".' : keyMode() ? `Transformar no keyform ${activeP().name} = ${num(curV(activeP()))}: só este ponto muda.` : 'Transformar a forma base (sem parâmetro): move, gira, escala, inclina; alça redonda de cima = girar, círculo = pivô.') : tool === 'mesh' ? 'Editar malha: mostra a forma de repouso. Os pontos levam a imagem junto.' : ['pts', 'brush'].includes(tool) ? where : '');
}

// árvore de peças
const closedTree = new Set();
function left() {
  const L = $('#left'); if (mode !== 'model') return;
  const node = (o, depth) => {
    const kind = isMesh(o) ? ['m', 'IMG'] : o.type === 'warp' ? ['w', 'CURVA'] : ['r', 'GIRO'], kids = isMesh(o) ? [] : childrenOf(M, o.id).sort((a, b) => (isMesh(a) - isMesh(b)) || (b.z ?? 0) - (a.z ?? 0));
    const row = el('div', { className: 'node' + (sel[0] === o.id ? ' on' : sel.includes(o.id) ? ' sub' : '') + (isMesh(o) && !o.visible ? ' hid' : ''), css: `padding-left:${4 + depth * 14}px`, onclick: (e) => choose(o.id, multi || e.shiftKey || e.ctrlKey) },
      kids.length ? el('span', { className: 'tw', onclick: (e) => { e.stopPropagation(); closedTree.has(o.id) ? closedTree.delete(o.id) : closedTree.add(o.id); left(); } }, closedTree.has(o.id) ? '▸' : '▾') : el('span', { className: 'tw' }),
      el('span', { className: 'k ' + kind[0] }, kind[1]), el('b', {}, o.name), Object.keys(o.keys || {}).length ? el('span', { title: 'Tem chaves', css: 'color:var(--ruby);font-size:11px' }, '◆') : null,
      isMesh(o) && el('button', { label: o.visible ? 'Esconder' : 'Mostrar', onclick: (e) => { e.stopPropagation(); snap(); o.visible = !o.visible; left(); changed(); } }, icon(o.visible ? 'eye' : 'off')));
    return [row, ...(closedTree.has(o.id) ? [] : kids.flatMap((k) => node(k, depth + 1)))];
  };
  const roots = [...M.deformers.filter((d) => !d.parent), ...M.meshes.filter((x) => !x.parent).sort((a, b) => b.z - a.z)];
  L.replaceChildren(el('h3', {}, `Peças (${M.meshes.length})`, el('span', { className: 'row', css: 'gap:4px' }, el('button', { label: 'Trazer mais arte (PSD, PNG...)', onclick: () => { addArt = true; $('#f-art').click(); } }, icon('plus'), 'Arte'), el('button', { onclick: openComps }, 'Biblioteca'), el('button', { pressed: multi, onclick: () => { multi = !multi; opts(); left(); } }, 'Várias'))), ...roots.flatMap((o) => node(o, 0)));
}

// painel da direita
function right() { const r = $('#right'); r.replaceChildren(...(mode === 'model' ? modelPanel() : mode === 'expr' ? exprPanel() : mode === 'phys' ? physPanel() : testPanel()).flat().filter(Boolean)); }

function modelPanel() {
  const o = prim(), out = [];
  if (!M.deformers.length) out.push(el('div', { className: 'box', css: 'margin:0 0 12px;background:var(--note)' }, el('b', {}, 'Comece pelo rig automático'), el('p', { css: 'font-size:13.5px;margin:4px 0 8px' }, 'Ele monta cabeça, olhos, boca, sobrancelhas, corpo e cabelo com física, pelos nomes das camadas. Depois você ajusta cada forma.'), el('button', { className: 'primary', onclick: runAuto }, icon('wand'), 'Rig automático')));
  if (o) out.push(props(o));
  const ap = activeP(); if (ap && !editExp) out.push(keyBlock(ap));
  out.push(paramsBlock(), el('div', { className: 'row', css: 'margin-top:14px' }, el('button', { onclick: diagMenu }, 'Procurar problemas'), el('button', { onclick: () => openMap() }, 'Mapa de conexões')));
  return out;
}
const compX = { M: () => M, sel: () => sel.filter((id) => obj(id)), expr: () => (M.expressions.includes(curExp) ? curExp : null), clip: () => meshClip, snap, undo: () => undoL.pop(), texture: async (id, blob) => { const b = await S.decode(blob); R.setTexture(id, b); b.close(); },
  done(ids, msg) { for (const p of M.params) values[p.id] ??= p.def; rebuild(); rt.phys.reset(); if (ids.length) { mode = 'model'; sel = ids; multi = ids.length > 1; tool = 'xf'; vsel.clear(); $('#area').className = ''; } ui(); changed(); toast(msg, 6000); }, exprDone(e) { curExp = e; for (const p of M.params) values[p.id] ??= p.def; rebuild(); setMode('expr'); ui(); changed(); toast('Expressão ' + e.name + ' adicionada.'); }, useClip(c) { meshClip = c; const o = prim(); if (o && isMesh(o)) pasteMesh(o); else toast('Malha copiada. Escolha uma peça e toque em Colar malha.', 5000); ui(); } };
const openComps = () => (ctx ? toast('Conclua a edição da expressão ou aparência primeiro.') : compsMenu(compX));
function openMap() { if (ctx) return toast('Conclua a edição da expressão ou aparência primeiro.'); return mapMenu({ M: () => M, snap, done: () => { for (const p of M.params) values[p.id] ??= p.def; rebuild(); rt.phys.reset(); changed(); ui(); }, go: (o, p, kind) => { if (kind === 'fisica') return setMode('phys'); if (kind === 'expr') return setMode('expr'); setMode('model'); if (o) { sel = [o]; vsel.clear(); } if (p) active = p; ui(); } }, sel[0] ? 'o:' + sel[0] : null); }
// Organização da tela deste editor
const scr = (() => { try { return JSON.parse(localStorage.getItem('kemono-rig-tela')) || {}; } catch { return {}; } })(), keepScr = () => localStorage.setItem('kemono-rig-tela', JSON.stringify(scr)); let panL = null, panR = null;
function panels() {
  if (panL) { panL.show(); panR.show(); return; } const e = $('#ed'), turn = () => e.classList.toggle('flip', !!scr.flip), re = () => requestAnimationFrame(resize); turn();
  const mk2 = (id, key, name, own) => panel(e, $(id), scr[key] ||= {}, { name, minW: 1000, side: () => (!!scr.flip === (own === 'left') ? 'right' : 'left'), flip: (l) => { scr.flip = l !== own; turn(); panL?.show(); panR?.show(); }, save: keepScr, after: re, live: re }); panL = mk2('#left', 'l', 'Peças', 'left'); panR = mk2('#right', 'r', 'Painel', 'right');
}
function screenMenu() {
  return ask('Organizar a tela', (c) => { const box = el('div', {}), show = () => box.replaceChildren(el('p', { className: 'f', css: 'font-weight:800;margin-top:12px' }, 'Peças'), el('div', { className: 'row', css: 'margin-top:6px' }, panelButtons(panL, 'Peças', show)), el('p', { className: 'f', css: 'font-weight:800;margin-top:12px' }, 'Painel'), el('div', { className: 'row', css: 'margin-top:6px' }, panelButtons(panR, 'Painel', show)), el('div', { className: 'row', css: 'margin-top:12px' }, el('button', { pressed: !!scr.flip, onclick: () => { scr.flip = !scr.flip; keepScr(); $('#ed').classList.toggle('flip', scr.flip); panL.show(); panR.show(); show(); } }, 'Trocar os lados')), el('p', { className: 'f', css: 'font-weight:800;margin-top:12px' }, 'Tema'), el('div', { className: 'row', css: 'margin-top:6px' }, THEMES.map(([k, n]) => el('button', { pressed: getTheme() === k, onclick: () => { setTheme(k); show(); } }, n)))); show(); return [box, el('p', { className: 'soft', css: 'font-size:13px;margin-top:8px' }, 'Painel solto: arraste pela barra. Leve até a borda da tela para encaixar.'), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => { c(); re2(); } }, 'Pronto'), el('button', { onclick: () => { delete scr.flip; $('#ed').classList.remove('flip'); panL.reset(); panR.reset(); keepScr(); show(); } }, 'Voltar ao padrão'))]; }); }
const re2 = () => requestAnimationFrame(resize);
// Lista de problemas do rig. Tocar numa linha mostra o lugar; nada é corrigido sozinho.
async function diagMenu() {
  const b = busy('Examinando…'); await new Promise((r) => setTimeout(r, 30)); let L; try { L = diagnose(M); } finally { b.done(); } const erros = L.filter((x) => x.level === 'erro').length;
  const x = await ask('Problemas encontrados', (c) => [el('p', { css: 'margin-top:8px;font-size:14px' }, L.length ? `${erros} erro(s) e ${L.length - erros} aviso(s). Toque para ver no desenho. Nada é alterado.` : 'Não encontrei problemas.'), el('div', { css: 'max-height:40dvh;overflow:auto;margin-top:8px' }, L.slice(0, 200).map((q) => el('button', { css: 'display:block;width:100%;text-align:left;margin-bottom:5px;font-size:13.5px;border-left:8px solid ' + (q.level === 'erro' ? '#c81f42' : '#ffd23f'), onclick: () => c(q) }, q.text))),
    el('details', { css: 'margin-top:8px' }, el('summary', { css: 'font-weight:800' }, 'O que cada parâmetro move'), el('div', { css: 'max-height:30dvh;overflow:auto;font-size:13.5px' }, M.params.filter((p) => L.influence.has(p.id)).map((p) => el('p', { css: 'margin:4px 0' }, el('b', {}, p.name + ': '), [...L.influence.get(p.id)].map((i) => M.meshes.find((o) => o.id === i)?.name).filter(Boolean).join(', '))))), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c() }, 'Fechar'))]);
  if (!x) return; if (x.obj) { sel = [x.obj]; vsel.clear(); } if (x.param) { active = x.param; values = ev.defaults(); if (x.value != null) values[x.param] = x.value; } ui();
}
async function runAuto() {
  if (M.deformers.length && !(await confirmBox('Refazer o rig automático?', 'Os deformadores, as chaves e a física atuais serão trocados pelos do rig automático. Expressões continuam. Dá para desfazer.', 'Refazer'))) return;
  snap(); try { const r = autoRig(M); rebuild(); rt.phys.reset(); sel = []; ui(); changed(); await ask('Rig automático pronto', () => [el('p', { css: 'margin-top:8px' }, 'Montei: ' + r.done.join(', ') + '.'), r.hint && el('p', {}, r.hint), el('p', { className: 'soft' }, 'Mexa nos controles de cada parâmetro para ver. Para corrigir uma forma: toque no parâmetro, leve o controle até a chave (◆) e use Pontos ou Deformar.')]); }
  catch (e) { console.error(e); undo(); toast(e.message || 'O rig automático falhou.', 6000); }
}
function props(o) {
  const box = el('div', { className: 'box', css: 'margin:0 0 12px' }), parents = [['', 'Nenhum (raiz)'], ...M.deformers.filter((d) => d !== o && canParent(M, o, d.id)).map((d) => [d.id, (d.type === 'warp' ? 'Curva: ' : 'Giro: ') + d.name])];
  const rename = el('input', { type: 'text', value: o.name, onchange: (e) => { snap(); o.name = e.target.value.trim() || o.name; left(); changed(); } });
  box.append(el('h3', { css: 'margin:0' }, isMesh(o) ? 'Peça' : o.type === 'warp' ? 'Deformador de curva' : 'Deformador de rotação', sel.length > 1 ? el('span', { className: 'soft', css: 'font-size:12px' }, `+${sel.length - 1} escolhidas`) : null), rename,
    field('Dentro de', select(parents, o.parent || '', (v) => { snap(); if (!reparent(M, o, v || null)) toast('Não dá: isso criaria um ciclo.'); rebuild(); ui(); changed(); })));
  if (isMesh(o)) {
    const masks = (o.mask || []).map((id) => M.meshes.find((x) => x.id === id)?.name).filter(Boolean);
    box.append(opacityBlock(o),
      el('div', { className: 'row', css: 'margin-top:8px' }, el('button', { onclick: () => swapImage(o) }, icon('copy'), 'Trocar imagem')),
      field('Mistura', select([['normal', 'Normal'], ['multiply', 'Multiplicar'], ['add', 'Somar luz']], o.blend || 'normal', (v) => { snap(); o.blend = v; changed(); })),
      el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:13px;font-weight:800' }, 'Ordem'), el('button', { label: 'Para frente', onclick: () => zMove(o, 1) }, icon('up')), el('button', { label: 'Para trás', onclick: () => zMove(o, -1) }, icon('down')), el('span', { className: 'soft', css: 'font-size:12px' }, 'z ' + Math.round(o.z))),
      el('div', { className: 'row', css: 'margin-top:8px' }, el('button', { onclick: () => pickMask(o) }, 'Recorte: ' + (masks.length ? masks.join(', ').slice(0, 26) : 'nenhum')), masks.length ? el('button', { pressed: !!o.maskInvert, onclick: () => { snap(); o.maskInvert = !o.maskInvert; right(); changed(); } }, 'Inverter') : null),
      el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:13px;font-weight:800' }, 'Malha'), el('button', { onclick: () => remeshSel(0.65) }, 'Mais pontos'), el('button', { onclick: () => remeshSel(1.5) }, 'Menos pontos'), o.custom ? el('span', { className: 'soft', css: 'font-size:12px' }, 'personalizada') : el('button', { label: 'Converter em malha personalizada (protege da malha automática)', onclick: () => { snap(); o.custom = true; right(); changed(); } }, 'Tornar personalizada')),
      el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { onclick: () => { meshClip = copyMesh(o); toast('Malha copiada.'); right(); } }, 'Copiar malha'), el('button', { disabled: !meshClip, onclick: () => pasteMesh(o) }, 'Colar malha'), el('button', { onclick: () => mirrorMesh(o) }, 'Espelhar malha'), el('button', { onclick: () => dupPiece(o) }, 'Duplicar peça')),
      el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:13px;font-weight:800' }, 'Cores'), colorIn('Multiply', o.mul || [1, 1, 1], (c) => { o.mul = c; }), colorIn('Screen', o.scr || [0, 0, 0], (c) => { o.scr = c; }), el('button', { onclick: () => { snap(); delete o.mul; delete o.scr; right(); changed(); } }, 'Limpar')),
      glueBlock(o), skinBlock(o), hitBlock(o));
  } else if (o.type === 'warp') {
    const has = Object.keys(o.keys).length;
    box.append(opacityBlock(o), el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:13px;font-weight:800' }, 'Grade'), ...[2, 3, 4, 5].map((n) => el('button', { pressed: o.cols === n, disabled: !!has, onclick: () => { snap(); o.cols = o.rows = n; rebuild(); right(); changed(); } }, `${n}x${n}`))), has ? el('p', { className: 'soft', css: 'font-size:12px;margin-top:4px' }, 'A grade só muda antes de criar chaves.') : null);
  } else box.append(opacityBlock(o), el('p', { className: 'soft', css: 'font-size:12.5px;margin-top:8px' }, 'Pivô redondo: arraste para mudar a junta. Ponta: com um parâmetro ativo, gire; sem parâmetro, muda o tamanho da alça.'));
  box.append(el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:13px;font-weight:800' }, 'Parâmetros'), el('button', { disabled: !Object.keys(o.keys).length, onclick: () => transferDialog(o) }, 'Copiar para outras camadas…'), !isMesh(o) ? el('button', { onclick: () => { snap(); const c = A.mirrorDeformer(M, o); sel = [c.id]; afterEdit('Deformador duplicado do outro lado, com as chaves espelhadas.'); } }, 'Duplicar espelhado') : null));
  box.append(el('div', { className: 'row', css: 'margin-top:10px' }, el('button', { onclick: wrapWarp }, icon('curve'), 'Envolver em curva'), el('button', { onclick: () => { tool = 'rot'; ui(); } }, icon('bone'), 'Rotação'), el('button', { className: 'danger', label: 'Apagar', onclick: async () => { if (await confirmBox('Apagar ' + o.name + '?', isMesh(o) ? 'A peça sai do modelo. Dá para desfazer.' : 'O que estava dentro passa para o nível de cima. Dá para desfazer.')) removeObj(o); } }, icon('trash'))));
  return box;
}
function zMove(o, dir) { const l = [...M.meshes].sort((a, b) => a.z - b.z), i = l.indexOf(o), j = i + dir; if (j < 0 || j >= l.length) return; snap(); [o.z, l[j].z] = [l[j].z, o.z]; if (o.z === l[j].z) o.z += dir; right(); left(); changed(); }
async function pickMask(o) {
  const cur = new Set(o.mask || []), out = await ask('Recortar ' + o.name + ' por', (c) => [el('p', { className: 'soft', css: 'margin-top:6px' }, 'A peça só aparece onde estas outras estão desenhadas (como as íris dentro do branco do olho).'),
    el('div', { css: 'max-height:50dvh;overflow:auto;margin-top:10px' }, M.meshes.filter((x) => x !== o).sort((a, b) => b.z - a.z).map((x) => el('label', { css: 'display:flex;gap:8px;align-items:center;padding:6px 0;font-weight:700' }, el('input', { type: 'checkbox', checked: cur.has(x.id), onchange: (e) => (e.target.checked ? cur.add(x.id) : cur.delete(x.id)) }), x.name))),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Pronto'), el('button', { onclick: () => c(false) }, 'Cancelar'))]);
  if (!out) return; snap(); o.mask = [...cur]; right(); changed();
}
async function remeshSel(k) {
  const ms = sel.map(obj).filter(isMesh); if (!ms.length) return toast('Escolha uma peça com imagem.');
  if (ms.some((x) => Object.keys(x.keys).length || x.custom) && !(await confirmBox('Refazer a malha?', (ms.some((x) => x.custom) ? 'Há malha personalizada: ela será trocada pela automática. ' : '') + 'As formas guardadas nas chaves destas peças serão perdidas. Dá para desfazer.', 'Refazer'))) return;
  snap(); const b = busy('Refazendo a malha…');
  try { for (const x of ms) { const par = x.parent; await S.remesh(M, x, k); delete x.combo; delete x.custom; delete x.skin; if (M.glue) M.glue = M.glue.filter((g) => g.a !== x.id && g.b !== x.id); if (par) reparent(M, x, par); } rebuild(); R.prune([]); vsel.clear(); changed(); }
  catch (e) { toast(e.message); } b.done(); ui();
}

// parâmetros
function paramsBlock() {
  const o = prim(), groups = new Map(); for (const p of M.params) { if (p.exp && !(editExp && p.id === editExp.param)) continue; const g = p.group || 'meus'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
  return [el('h3', {}, 'Parâmetros', el('span', { className: 'row', css: 'gap:4px' }, el('button', { onclick: () => { for (const p of M.params) values[p.id] = p.def; active = null; right(); opts(); } }, 'Zerar'), el('button', { onclick: keywordsDialog }, 'Palavras'), el('button', { onclick: batchDialog }, 'Lote'), el('button', { onclick: validateDialog }, 'Validar'), el('button', { onclick: () => newParamDialog() }, icon('plus'), 'Novo'))),
    !o && el('p', { className: 'soft', css: 'font-size:12.5px;margin-bottom:6px' }, 'Escolha uma peça para ver e criar as chaves dela.'),
    ...pads2D(),
    el('input', { type: 'search', placeholder: 'Buscar parâmetro (nome ou ID)', css: 'width:100%;margin-bottom:6px', oninput: (e) => { const q = e.target.value.toLowerCase().trim(); for (const r of $('#right').querySelectorAll('.prm')) { const p = P(r.dataset.pid); r.hidden = !!q && !(p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)); } for (const d of $('#right').querySelectorAll('details.pg')) { const any = [...d.querySelectorAll('.prm')].some((r) => !r.hidden); d.hidden = !any; if (q) d.open = any; } } }),
    ...[...groups].map(([g, l]) => { const d = el('details', { className: 'pg', open: openGroups.has(g) || l.some((p) => p.id === active), ontoggle: () => (d.open ? openGroups.add(g) : openGroups.delete(g)) }, el('summary', {}, g), ...l.map((p) => paramRow(p, o))); return d; })];
}
function paramRow(p, o) {
  const keyed = (v) => sel.map(obj).some((x) => x && keyIndex(x, p, v) >= 0), v0 = values[p.id] ?? p.def, ats = o?.keys?.[p.id]?.at || [];
  const out = el('output', {}, num(v0)), kb = el('button', { label: 'Chave neste valor', className: keyed(v0) && Math.abs(v0 - p.def) > 1e-6 ? 'has' : '', onclick: (e) => { e.stopPropagation(); toggleKey(p); } }, '◆');
  const step = (p.max - p.min) / 300, rng = el('input', { type: 'range', min: p.min, max: p.max, step, value: v0, oninput: () => {
    let v = +rng.value; for (const a of [...ats, p.def, p.min, p.max]) if (Math.abs(v - a) < (p.max - p.min) * 0.025) v = a; A.moveLinked(M, values, p, v); out.textContent = num(v); if (p.link) for (const q of A.linked(M, p)) if (q !== p) { const r2 = $('#right').querySelector(`.prm[data-pid="${q.id}"]`); if (r2) { r2.querySelector('input[type=range]').value = values[q.id]; r2.querySelector('output').textContent = num(values[q.id]); } } kb.className = keyed(v) && Math.abs(v - p.def) > 1e-6 ? 'has' : '';
    if (active !== p.id) { active = p.id; row.parentElement?.querySelectorAll('.prm.on').forEach((x) => x.classList.remove('on')); row.classList.add('on'); } opts();
  } });
  const row = el('div', { className: 'prm' + (active === p.id ? ' on' : '') },
    el('div', { className: 'top', onclick: () => { active = active === p.id ? null : p.id; right(); opts(); } }, el('span', { title: p.id }, (p.link ? '🔗 ' : '') + (p.repeat ? '↻ ' : '') + p.name), out, kb, !p.exp ? el('button', { label: 'Editar parâmetro', onclick: (e) => { e.stopPropagation(); editParam(p); } }, '✎') : null),
    el('div', { className: 'rail' }, ats.map((a) => el('i', { css: `left:${((a - p.min) / (p.max - p.min)) * 100}%` }))), rng);
  row.dataset.pid = p.id; return row;
}
function toggleKey(p) {
  const objs = sel.map(obj).filter(Boolean), v = values[p.id] ?? p.def; if (!objs.length) return toast('Escolha uma peça primeiro.');
  if (Math.abs(v - p.def) < 1e-6) return toast('Mova o controle para longe do valor padrão e toque em ◆.');
  snap(); const has = objs.some((o) => keyIndex(o, p, v) >= 0);
  for (const o of objs) has ? removeKey(o, p, v) : addKey(o, p, v);
  active = p.id; right(); left(); opts(); changed(); toast(has ? 'Chave apagada.' : 'Chave criada. Agora arraste os pontos para dar a forma.');
}
function syncKeys() { if (mode === 'model') { right(); left(); } }
// Novo parâmetro com reconhecimento do objeto pelo nome e palavras-chave (keywords.js).
async function newParamDialog() {
  const d = { id: '', name: '', words: '', min: -1, max: 1, def: 0, group: 'objetos', auto: true, motion: 'balanco', prof: '', together: true }, chosen = new Set(); let all = false, typed = false;
  const list = el('div', { css: 'max-height:32dvh;overflow:auto;margin-top:6px;border:2px solid #dfe5e9;border-radius:12px;padding:4px 8px' }), info = el('p', { className: 'soft', css: 'font-size:12.5px;margin-top:6px' });
  const profSel = el('select', { onchange: (e) => { d.prof = e.target.value; } }), profs = K.profiles(), joinRow = el('div', { className: 'row', css: 'margin-top:6px' });
  profSel.append(el('option', { value: '' }, 'Sem física'), ...profs.map((q) => el('option', { value: q.id }, q.name)));
  const refresh = () => {
    const extra = d.words.split(',').map((w) => w.trim()).filter(Boolean), found = d.auto && (d.name || extra.length) ? K.findObjects(M, d.name, extra) : [], types = K.typesOf(d.name + ' ' + extra.join(' '));
    if (!typed && d.name) d.id = 'Param' + K.fold(d.name).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map((w) => w[0]?.toUpperCase() + w.slice(1)).join('');
    idIn.value = d.id;
    if (types[0]?.phys && !d.profTouched) { d.prof = 'tipo:' + types[0].id; profSel.value = d.prof; }
    if (found.length === 1 && found[0].score === 2 && !chosen.size) chosen.add(found[0].mesh.id);
    info.textContent = types.length ? 'Reconhecido como: ' + types.map((k) => k.name).join(', ') + '.' : d.name ? 'Nenhum tipo conhecido: escolha as peças na lista (associação manual).' : '';
    const rows = all ? M.meshes.map((mesh) => ({ mesh, why: '' })) : found;
    list.replaceChildren(...(rows.length ? rows.map(({ mesh, why }) => el('label', { css: 'display:flex;gap:8px;align-items:center;padding:4px 0;font-weight:700;font-size:14px' }, el('input', { type: 'checkbox', checked: chosen.has(mesh.id), onchange: (e) => { e.target.checked ? chosen.add(mesh.id) : chosen.delete(mesh.id); joinUI(); } }), mesh.name, el('span', { className: 'soft', css: 'font-weight:500;font-size:12px' }, [why, K.sideOf(M, mesh)].filter(Boolean).join(' · ')))) : [el('p', { className: 'soft', css: 'font-size:13px;padding:6px 0' }, d.name ? 'Nenhuma peça com esse nome ou tipo.' : 'Digite o nome do objeto.')]),
      el('button', { css: 'margin:6px 0;min-height:34px;font-size:13px', onclick: () => { all = !all; refresh(); } }, all ? 'Só as reconhecidas' : 'Mostrar todas as peças'));
    joinUI();
  };
  const joinUI = () => joinRow.replaceChildren(...(chosen.size > 1 ? [['true', 'Um parâmetro para todas juntas'], ['false', 'Um parâmetro para cada peça']].map(([v, t]) => el('button', { pressed: String(d.together) === v, onclick: () => { d.together = v === 'true'; joinUI(); } }, t)) : []));
  const idIn = el('input', { type: 'text', value: '', placeholder: 'PARAM_LACO', oninput: (e) => { d.id = e.target.value; typed = true; } });
  const r = await ask('Novo parâmetro', (c) => [
    field('Nome (o objeto que ele controla)', el('input', { type: 'text', placeholder: 'Ex.: Laço, Capa, Brinco, Pingente de Lua', oninput: (e) => { d.name = e.target.value; refresh(); } })),
    field('ID (para exportar)', idIn), field('Palavras-chave extras (separe por vírgula)', el('input', { type: 'text', placeholder: 'Ex.: lua, pendant', oninput: (e) => { d.words = e.target.value; refresh(); } })),
    el('label', { css: 'display:flex;gap:8px;align-items:center;margin-top:12px;font-weight:800;font-size:14px' }, el('input', { type: 'checkbox', checked: true, onchange: (e) => { d.auto = e.target.checked; refresh(); } }), 'Reconhecer as peças pelo nome'), info, list, joinRow,
    field('Movimento', select([['nenhum', 'Nenhum: eu crio as chaves à mão'], ...Object.entries(MOTIONS)], d.motion, (v) => { d.motion = v; })),
    field('Física', (profSel.onchange = (e) => { d.prof = e.target.value; d.profTouched = true; }, profSel)),
    el('details', {}, el('summary', { css: 'font-weight:800;font-size:13px;margin-top:10px' }, 'Faixa de valores'), el('div', { css: 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px' }, ...[['min', 'Mínimo'], ['def', 'Padrão'], ['max', 'Máximo']].map(([k, t]) => field(t, el('input', { type: 'number', step: 'any', value: d[k], oninput: (e) => { d[k] = +e.target.value; } }))))),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c('ok') }, 'Criar'), el('button', { onclick: () => c() }, 'Cancelar'))]);
  if (r !== 'ok') return;
  d.id = String(d.id || '').replace(/[^\w]/g, ''); d.name = d.name.trim();
  if (!d.name || !d.id) return toast('Dê um nome ao parâmetro.');
  if (M.params.some((x) => x.id === d.id)) return toast('Já existe um parâmetro com o ID ' + d.id + '.');
  if (!(d.min < d.max) || d.def < d.min || d.def > d.max) return toast('Os números precisam ficar: mínimo ≤ padrão ≤ máximo.');
  const meshes = [...chosen].map(obj).filter(isMesh), phys = profs.find((q) => q.id === d.prof)?.phys || null, kw = d.words.split(',').map((w) => w.trim()).filter(Boolean), type = K.typeOf(d.name)?.id || null;
  snap();
  try {
    if (!meshes.length || d.motion === 'nenhum') { M.params.push({ ...newParam(d.id, d.name, d.min, d.max, d.def, 'objetos'), objects: meshes.map((x) => x.id), keywords: kw, type }); if (phys && meshes.length) toast('A física precisa de um movimento: escolha Balançar ou Girar.'); }
    else if (d.together || meshes.length === 1) rigObject(M, { id: d.id, name: d.name, meshes, motion: d.motion, phys, keywords: kw, type });
    else meshes.forEach((x, i) => rigObject(M, { id: d.id + '_' + (i + 1), name: d.name + ' (' + K.sideOf(M, x) + ')', meshes: [x], motion: d.motion, phys, keywords: kw, type }));
  } catch (e) { undo(); return toast(e.message, 6000); }
  for (const q of M.params) values[q.id] ??= q.def; active = M.params.find((q) => q.id === d.id || q.id === d.id + '_1')?.id || null; openGroups.add('objetos'); rebuild(); rt.phys.reset(); ui(); changed();
  toast(meshes.length ? 'Pronto. Mova o controle para testar; em Física ou Testar, mexa a cabeça para ver o balanço.' : 'Parâmetro criado.', 6000);
}
async function keywordsDialog() {
  let lib = K.library(); const box = el('div', { css: 'max-height:52dvh;overflow:auto;margin-top:8px' });
  const draw = () => { lib = K.library(); const groups = [...new Set(lib.map((k) => k.group))]; box.replaceChildren(...groups.map((g) => el('div', {}, el('h3', { css: 'font-size:14px;margin:12px 0 4px' }, g), ...lib.filter((k) => k.group === g).map((k) => el('div', { className: 'setrow', css: 'grid-template-columns:110px 1fr 34px' }, el('b', { css: 'font-size:13px' }, k.name), el('input', { type: 'text', value: k.words.join(', '), onchange: (e) => { K.putType({ ...k, words: e.target.value.split(',').map((w) => w.trim()).filter(Boolean) }); } }), el('button', { label: 'Apagar tipo', onclick: () => { K.deleteType(k.id); draw(); } }, '×')))))); };
  draw();
  const add = async () => { const n = prompt('Nome do novo tipo de objeto (ex.: Pingente de Lua)'); if (!n?.trim()) return; const w = prompt('Palavras-chave, separadas por vírgula', n.trim().toLowerCase()) || ''; const ph = confirm('Este objeto balança (tem física)?'); K.putType({ name: n.trim(), group: 'Meus', words: [n.trim(), ...w.split(',').map((x) => x.trim())].filter(Boolean), phys: ph ? { chain: 2, len: 40, mobility: 0.96, delay: 0.85, accel: 1.4, gravity: 1, swing: 0.8 } : undefined }); draw(); };
  const imp = el('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (!f) return; try { toast(K.importLibrary(await f.text()) + ' tipos importados.'); draw(); } catch (er) { toast(er.message); } } });
  await ask('Palavras-chave dos objetos', (c) => [el('p', { className: 'soft', css: 'margin-top:6px;font-size:13.5px' }, 'O app reconhece o que cada camada ou parâmetro controla por estas palavras, em português e inglês. Use uma delas no nome da camada (ex.: "laço esquerdo", "cape") e o rig automático e o Novo parâmetro acham a peça sozinhos. Você sempre confirma antes de algo se mexer.'), box, imp,
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: add }, icon('plus'), 'Novo tipo'), el('button', { onclick: () => deliver(K.exportLibrary(), 'palavras-chave.json') }, 'Exportar'), el('button', { onclick: () => imp.click() }, 'Importar'), el('button', { onclick: async () => { if (await confirmBox('Voltar ao original?', 'Suas palavras e tipos novos serão apagados.', 'Voltar')) { K.resetLibrary(); draw(); } } }, 'Original'), el('button', { onclick: () => c() }, 'Fechar'))]);
}
// Curva entre dois keyforms com alças arrastáveis. d.curve = [x1, y1, x2, y2]; x de 0 a 1, y de -0,5 a 1,5 (passa do ponto).
function curveEditor(d, onDrag) {
  const W = 320, H = 220, m = 60, X = (x) => 30 + x * (W - 60), Y = (y) => H - m - y * (H - 2 * m), cv = el('canvas', { width: W * 2, height: H * 2, id: 'curve-ed', label: 'Curva de interpolação', css: `display:block;width:100%;max-width:${W}px;margin-top:8px;border-radius:10px;background:#edf3f6;touch-action:none` }), g = cv.getContext('2d');
  const C = () => d.curve || [0.42, 0, 0.58, 1], txt = el('input', { type: 'text', value: C().join(' '), oninput: (e) => { const n = e.target.value.trim().split(/[\s,;]+/).map(Number); if (n.length === 4 && n.every((x) => isFinite(x))) { d.curve = n.map((x, i) => (i % 2 ? clamp(x, -0.5, 1.5) : clamp(x, 0, 1))); draw(); } } });
  const draw = () => {
    const c = C(), bez = d.interp === 'bezier'; g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H); g.lineWidth = 1; g.strokeStyle = 'rgba(34,29,51,.25)'; g.strokeRect(X(0), Y(1), X(1) - X(0), Y(0) - Y(1));
    g.strokeStyle = '#c81f42'; g.lineWidth = 2.5; g.beginPath(); for (let i = 0; i <= 100; i++) { const y = i === 100 && d.interp !== 'step' ? 1 : ease({ interp: d.interp, curve: c }, Math.min(i / 100, 0.9999)); g[i ? 'lineTo' : 'moveTo'](X(i / 100), Y(y)); } if (d.interp === 'step') g.lineTo(X(1), Y(1)); g.stroke();
    g.globalAlpha = bez ? 1 : 0.35; g.strokeStyle = '#221d33'; g.lineWidth = 1.5; for (const [k, ax, ay] of [[0, 0, 0], [2, 1, 1]]) { g.beginPath(); g.moveTo(X(ax), Y(ay)); g.lineTo(X(c[k]), Y(c[k + 1])); g.stroke(); g.fillStyle = '#2ba084'; g.beginPath(); g.arc(X(c[k]), Y(c[k + 1]), 8, 0, 7); g.fill(); g.stroke(); } g.globalAlpha = 1;
  };
  let h = -1; const at = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height]; };
  cv.onpointerdown = (e) => { const [x, y] = at(e), c = C(), q = [0, 2].map((k) => Math.hypot(X(c[k]) - x, Y(c[k + 1]) - y)); h = Math.min(...q) > 26 ? -1 : q[0] <= q[1] ? 0 : 2; if (h >= 0) { cv.setPointerCapture(e.pointerId); onDrag(); draw(); } };
  cv.onpointermove = (e) => { if (h < 0) return; const [x, y] = at(e), c = [...C()]; c[h] = +clamp((x - 30) / (W - 60), 0, 1).toFixed(3); c[h + 1] = +clamp((H - m - y) / (H - 2 * m), -0.5, 1.5).toFixed(3); d.curve = c; txt.value = c.join(' '); draw(); };
  cv.onpointerup = cv.onpointercancel = () => { h = -1; }; draw(); return { cv, txt, draw };
}
async function editParam(p) {
  const d = p ? { ...p } : { id: 'ParamMeu' + (M.params.length + 1), name: 'Meu parâmetro', min: -1, max: 1, def: 0, group: 'meus' };
  const r = await ask(p ? 'Parâmetro' : 'Novo parâmetro', (c) => {
    const f = (k, l, t = 'text') => field(l, el('input', { type: t, value: d[k], step: 'any', oninput: (e) => { d[k] = t === 'number' ? +e.target.value : e.target.value; } }));
    let interpSel; const curve = curveEditor(d, () => { d.interp = 'bezier'; interpSel.value = 'bezier'; });
    return [f('name', 'Nome'), !p && f('id', 'ID (para exportar, sem espaços)'), el('div', { css: 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px' }, f('min', 'Mínimo', 'number'), f('def', 'Padrão', 'number'), f('max', 'Máximo', 'number')), f('group', 'Grupo'),
      field('Interpolação entre as chaves', interpSel = select(Object.entries(INTERP), d.interp || 'linear', (v) => { d.interp = v; curve.draw(); })),
      curve.cv, field('Curva Bézier (arraste as alças ou digite x1 y1 x2 y2)', curve.txt),
      el('div', { css: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, field('Peso (blend shape)', el('input', { type: 'number', step: 0.05, value: d.weight ?? 1, oninput: (e) => { d.weight = +e.target.value; } })),
        field('Prioridade no VTuber', select([['auto', 'Normal'], ['tracking', 'Câmera vence'], ['manual', 'Manual vence']], d.prio || 'auto', (v) => { d.prio = v; }))),
      el('label', { className: 'row', css: 'margin-top:8px' }, el('input', { type: 'checkbox', checked: !!d.repeat, onchange: (e) => { d.repeat = e.target.checked; } }), 'Repetir (cíclico: depois do máximo volta ao mínimo)'),
      el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c('ok') }, 'Salvar'), p && el('button', { onclick: () => c('dup') }, 'Duplicar'), p && !STD.has(p.id) && el('button', { className: 'danger', onclick: () => c('del') }, 'Apagar'), el('button', { onclick: () => c() }, 'Cancelar'))];
  });
  if (!r) return;
  if (r === 'dup') { let id = p.id + 'Copia', n = 2; while (P(id)) id = p.id + 'Copia' + n++; snap(); const q = A.duplicateParam(M, p, id, p.name + ' (cópia)'); values[q.id] = q.def; active = q.id; rebuild(); right(); changed(); return toast('Parâmetro duplicado com todas as chaves: ' + id); }
  if (r === 'del') { snap(); dropParam(M, p.id); delete values[p.id]; if (active === p.id) active = null; right(); return changed(); }
  if (!(d.min < d.max) || d.def < d.min || d.def > d.max) return toast('Os números precisam ficar: mínimo ≤ padrão ≤ máximo.');
  d.id = String(d.id).replace(/[^\w]/g, '');
  if (!p && (!d.id || M.params.some((x) => x.id === d.id))) return toast('Esse ID já existe ou está vazio.');
  const extra = { interp: d.interp || 'linear', curve: d.curve, weight: isFinite(d.weight) ? d.weight : 1, prio: d.prio || 'auto', repeat: !!d.repeat };
  snap(); if (p) Object.assign(p, { name: d.name, min: d.min, max: d.max, def: d.def, group: d.group || 'meus' }, extra); else { M.params.push(Object.assign(newParam(d.id, d.name, d.min, d.max, d.def, d.group || 'meus'), extra)); values[d.id] = d.def; active = d.id; openGroups.add(d.group || 'meus'); }
  rebuild(); right(); changed();
}

// ---------- expressões ----------
function exprPanel() {
  const e = curExp;
  return [el('h3', {}, 'Expressões', el('span', { className: 'row', css: 'gap:4px' }, el('button', { onclick: newExp }, icon('plus'), 'Nova expressão'), el('button', { onclick: fromLibrary }, 'Biblioteca'))),
    !M.expressions.length && el('p', { className: 'soft', css: 'font-size:13.5px' }, 'Cada expressão muda parâmetros (sorriso, olhos, sobrancelhas) e pode ter malhas só dela. Toque para ligar e desligar; várias juntas se combinam.'),
    el('div', { className: 'exps' }, M.expressions.map((x) => el('button', { pressed: rt.expr.active(x), className: x === e ? 'ed' : '', onclick: () => { trigger(x); curExp = x; right(); } }, el('span', { className: 'ic' }, x.icon), x.name, x.key ? el('small', {}, x.key.toUpperCase()) : null))),
    M.expressions.length ? el('div', { className: 'row', css: 'margin-top:8px' }, el('button', { onclick: () => { rt.expr.clear(); right(); } }, 'Desligar todas')) : null,
    e && expEditor(e), seqBlock(), ...looksBlock()];
}
function trigger(e, o) { const was = rt.expr.active(e); rt.expr.toggle(e, o); if (!was && e.sound) playSound(e.sound); }
async function playSound(id) { const r = await db.get('media', id); if (r) { const a = new Audio(URL.createObjectURL(r.blob)); a.onended = () => URL.revokeObjectURL(a.src); a.play().catch(() => {}); } }
async function newExp() {
  const name = await ask('Nova expressão', (c) => { const i = el('input', { type: 'text', value: '', placeholder: 'Ex.: Muito feliz', onkeydown: (e) => e.key === 'Enter' && c(i.value) }); setTimeout(() => i.focus()); return [field('Nome', i), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(i.value) }, 'Criar'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!name?.trim()) return; snap(); curExp = addExpression(M, name.trim().slice(0, 30), '🙂'); for (const p of M.params) values[p.id] ??= p.def; rebuild(); right(); changed();
}
async function fromLibrary() {
  const pick = new Set(), have = new Set(M.expressions.map((e) => e.name));
  const ok = await ask('Biblioteca de expressões', (c) => [el('p', { className: 'soft', css: 'margin-top:6px' }, 'São pontos de partida que usam os parâmetros padrão. Depois você refina com malhas próprias.'),
    el('div', { css: 'display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-top:10px' }, LIBRARY.map(([n, ic]) => el('label', { css: 'display:flex;gap:8px;align-items:center;padding:5px;font-weight:700' + (have.has(n) ? ';opacity:.45' : '') }, el('input', { type: 'checkbox', disabled: have.has(n), onchange: (e) => (e.target.checked ? pick.add(n) : pick.delete(n)) }), ic + ' ' + n))),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Adicionar'), el('button', { onclick: () => { LIBRARY.forEach(([n]) => !have.has(n) && pick.add(n)); c(true); } }, 'Todas'), el('button', { onclick: () => c(false) }, 'Cancelar'))]);
  if (!ok || !pick.size) return; snap(); for (const [n, ic, set] of LIBRARY) if (pick.has(n)) curExp = addExpression(M, n, ic, set); for (const p of M.params) values[p.id] ??= p.def; rebuild(); right(); changed();
}
function expEditor(e) {
  const modeNames = [['set', 'Igual a'], ['add', 'Somar'], ['mul', 'Multiplicar']], upd = () => changed();
  const setRows = e.set.map((s, i) => el('div', { className: 'setrow' }, select(paramOpts().filter(([id]) => !P(id)?.exp), s.param, (v) => { s.param = v; upd(); }), el('input', { type: 'number', step: 0.05, value: s.v, onchange: (ev2) => { s.v = +ev2.target.value; upd(); } }), select(modeNames, s.mode, (v) => { s.mode = v; upd(); }), el('button', { label: 'Tirar', onclick: () => { snap(); e.set.splice(i, 1); right(); upd(); } }, '×')));
  const meshCount = [...M.meshes, ...M.deformers].filter((o) => o.keys[e.param]).length + overCount(e.over);
  return el('div', { className: 'box' },
    el('div', { css: 'display:grid;grid-template-columns:64px 1fr;gap:6px' }, el('input', { type: 'text', value: e.icon, label: 'Ícone', css: 'text-align:center;font-size:22px', onchange: (ev2) => { e.icon = [...ev2.target.value.trim()].slice(0, 2).join('') || '🙂'; right(); upd(); } }), el('input', { type: 'text', value: e.name, label: 'Nome', onchange: (ev2) => { e.name = ev2.target.value.trim().slice(0, 30) || e.name; right(); upd(); } })),
    slider('Intensidade', e.intensity, 0, 1.5, 0.05, (v) => { e.intensity = v; }),
    el('div', { css: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, slider('Entrada (s)', e.fadeIn, 0, 2, 0.05, (v) => { e.fadeIn = v; }), slider('Saída (s)', e.fadeOut, 0, 2, 0.05, (v) => { e.fadeOut = v; })),
    el('div', { css: 'display:grid;grid-template-columns:1fr 1fr;gap:8px' }, field('Curva', select(Object.entries(EASE_NAMES), e.ease, (v) => { e.ease = v; upd(); })), field('Prioridade', el('input', { type: 'number', value: e.priority || 0, onchange: (ev2) => { e.priority = +ev2.target.value || 0; upd(); } }))),
    slider('Duração (0 = fica ligada)', e.hold || 0, 0, 10, 0.5, (v) => { e.hold = v; }, (v) => (v ? v + ' s' : 'fica')),
    el('div', { className: 'row', css: 'margin-top:10px' }, el('button', { onclick: (ev2) => captureKey(e, ev2.currentTarget) }, 'Atalho: ' + (e.key ? e.key.toUpperCase() : 'nenhum')), e.key ? el('button', { onclick: () => { e.key = ''; right(); upd(); } }, '×') : null,
      el('button', { onclick: () => pickSound(e) }, icon('music'), e.sound ? 'Trocar som' : 'Som'), e.sound ? el('button', { label: 'Ouvir', onclick: () => playSound(e.sound) }, icon('play')) : null, e.sound ? el('button', { onclick: async () => { await db.del('media', e.sound); e.sound = null; right(); upd(); } }, '×') : null),
    el('h3', {}, 'Ajustes nos parâmetros', el('span', { className: 'row', css: 'gap:4px' }, el('button', { onclick: () => { snap(); e.set.push({ param: 'ParamMouthForm', v: 1, mode: 'set' }); right(); upd(); } }, '+'), el('button', { onclick: () => captureSet(e) }, 'Copiar dos controles'))),
    ...setRows, !e.set.length && el('p', { className: 'soft', css: 'font-size:12.5px' }, 'Nenhum ajuste. Use + ou copie os valores que você deixou nos controles do modo Modelar.'),
    el('h3', {}, 'Edição só desta expressão'), el('p', { className: 'soft', css: 'font-size:12.5px;margin-bottom:6px' }, meshCount ? `${meshCount} mudanças guardadas só nesta expressão.` : 'Mude formas, camadas, ordem, opacidade e imagens só para esta expressão. A personagem original não muda.'),
    el('button', { className: 'primary', onclick: () => editMeshes(e) }, icon('mesh'), 'Editar esta expressão'), e.over ? el('button', { css: 'margin-left:6px', onclick: async () => { if (await confirmBox('Limpar as mudanças de camadas?', 'Volta camadas, ordem, opacidade e imagens desta expressão ao que é da personagem. As formas de malha ficam. Dá para desfazer.', 'Limpar')) { snap(); delete e.over; rebuild(); right(); upd(); } } }, 'Limpar camadas') : null,
    el('div', { className: 'row', css: 'margin-top:12px' }, el('button', { onclick: () => { snap(); curExp = duplicateExpression(M, e); rebuild(); right(); upd(); } }, icon('copy'), 'Duplicar'), el('button', { onclick: () => deliver(new Blob([JSON.stringify(S.exp3(M, e), null, 2)], { type: 'application/json' }), slug(e.name) + '.exp3.json') }, '.exp3.json'),
      el('button', { className: 'danger', onclick: async () => { if (await confirmBox('Apagar ' + e.name + '?', 'A expressão e as malhas dela saem do modelo. Dá para desfazer.')) { snap(); rt.expr.off(e); deleteExpression(M, e); curExp = null; rebuild(); right(); upd(); } } }, icon('trash'))));
}
function editMeshes(e) { rt.expr.clear(); if (!enterCtx('exp', e.id)) return; mode = 'model'; tool = sel.length ? 'pts' : 'sel'; $('#area').className = ''; ui(); toast('Escolha uma peça e deforme. Toque em Concluir quando terminar.', 5000); }
function captureSet(e) { const l = M.params.filter((p) => !p.exp && Math.abs((values[p.id] ?? p.def) - p.def) > 1e-6); if (!l.length) return toast('Todos os controles estão no padrão. Mexa neles no modo Modelar e volte.'); snap(); for (const p of l) { const s = e.set.find((x) => x.param === p.id); if (s) { s.v = values[p.id]; s.mode = 'set'; } else e.set.push({ param: p.id, v: +num(values[p.id], 3), mode: 'set' }); } right(); changed(); toast(l.length + ' ajustes copiados.'); }
function captureKey(e, b) { b.textContent = 'Aperte uma tecla…'; const f = (k) => { k.preventDefault(); removeEventListener('keydown', f, true); if (k.key === 'Escape') return right(); const key = k.key.length === 1 ? k.key.toLowerCase() : k.key; const other = M.expressions.find((x) => x !== e && x.key === key); if (other) other.key = ''; e.key = key; right(); changed(); }; addEventListener('keydown', f, true); }
let soundFor = null;
function pickSound(e) { soundFor = e; $('#f-audio').click(); }
function seqBlock() {
  if (!M.expressions.length) return null; const byId = new Map(M.expressions.map((e) => [e.id, e]));
  return [el('h3', {}, 'Sequência', el('span', { className: 'row', css: 'gap:4px' }, el('button', { onclick: () => { snap(); M.seq.push({ id: (curExp || M.expressions[0]).id, dur: 1.5 }); right(); changed(); } }, '+ Passo'), el('button', { className: 'primary', disabled: !M.seq.length, onclick: () => { rt.expr.play(M, M.seq.filter((s) => byId.has(s.id))); } }, icon('play'), 'Tocar'))),
    el('p', { className: 'soft', css: 'font-size:12.5px' }, 'Uma expressão depois da outra, com as transições de cada uma. Ex.: Feliz → Surpreso → Triste → Chorando.'),
    ...M.seq.map((s, i) => el('div', { className: 'setrow', css: 'grid-template-columns:1fr 80px 34px' }, select(M.expressions.map((e) => [e.id, e.icon + ' ' + e.name]), s.id, (v) => { s.id = v; changed(); }), el('input', { type: 'number', min: 0.2, step: 0.1, value: s.dur, onchange: (e) => { s.dur = Math.max(0.2, +e.target.value || 1); changed(); } }), el('button', { onclick: () => { snap(); M.seq.splice(i, 1); right(); changed(); } }, '×')))];
}

// ---------- física ----------
let physClip = null;
function drawPend() { // a corrente de cada grupo, ao vivo
  for (const c of document.querySelectorAll('canvas.pend')) {
    const ph = M.physics.find((x) => x.id === c.dataset.ph), s = ph && rt.phys.st.get(ph.id); if (!s) continue; const W = (c.width = c.clientWidth * DPR), H = (c.height = c.clientHeight * DPR), g = c.getContext('2d'), k = Math.min(H / (ph.len * ph.chain * 1.15 + 20), W / (ph.len * ph.chain * 1.6 + 40)), X = (x) => W / 2 + x * k, Y = (y) => 10 * DPR + y * k;
    g.fillStyle = '#f3c5c5'; g.strokeStyle = '#c81f42'; g.lineWidth = 2 * DPR; for (const w of ph.walls || []) { g.beginPath(); g.arc(X(s.p[0][0] + w.x), Y(w.y), w.r * k, 0, 7); g.fill(); g.stroke(); }
    g.strokeStyle = '#221d33'; g.lineWidth = 3 * DPR; g.beginPath(); s.p.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); s.p.forEach(([x, y], i) => { g.beginPath(); g.arc(X(x), Y(y), 5 * DPR, 0, 7); g.fillStyle = i ? '#221d33' : '#ffd23f'; g.fill(); g.stroke(); });
  }
}
function physPanel() {
  const ins = [['x', 'Movimento'], ['angle', 'Inclinação']];
  return [el('h3', {}, 'Física', select([['', '+ Grupo…'], ...Object.entries(PHYS_PRESETS).map(([k, p]) => [k, p.name])], '', (k) => { if (!k) return; snap(); addPhysics(M, k); rebuild(); rt.phys.reset(); right(); changed(); })),
    el('p', { className: 'soft', css: 'font-size:12.5px' }, 'Para dar física a um objeto (laço, capa, brinco...), crie um parâmetro para ele em Modelar → Parâmetros → Novo. Cada objeto pode ter a física dele.'),
    el('p', { className: 'soft', css: 'font-size:12.5px' }, 'Passe a caneta sobre a tela (ou arraste) para mexer a cabeça e ver o balanço. A saída de cada grupo é um parâmetro: ele precisa ter chaves nas peças (o rig automático já faz isso no cabelo).'),
    el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { pressed: M.auto.physics !== false, onclick: () => { M.auto.physics = M.auto.physics === false; right(); changed(); } }, 'Física ligada'), el('button', { onclick: () => rt.phys.reset() }, 'Recomeçar'), el('button', { pressed: rt.phys.paused, onclick: () => { rt.phys.paused = !rt.phys.paused; right(); } }, rt.phys.paused ? 'Pausada' : 'Pausar')),
    ...M.physics.map((ph) => el('div', { className: 'box' },
      el('div', { className: 'row' }, el('input', { type: 'text', value: ph.name, css: 'flex:1', onchange: (e) => { ph.name = e.target.value; changed(); } }), el('button', { pressed: ph.on !== false, onclick: () => { ph.on = ph.on === false; right(); changed(); } }, ph.on !== false ? 'Ligado' : 'Desligado')),
      slider('Elos da corrente', ph.chain, 1, 6, 1, (v) => { ph.chain = v; }), slider('Comprimento', ph.len, 10, 200, 1, (v) => { ph.len = v; }),
      slider('Mobilidade', ph.mobility, 0.5, 0.995, 0.005, (v) => { ph.mobility = v; }, (v) => num(v, 3)), slider('Atraso', ph.delay, 0, 1, 0.01, (v) => { ph.delay = v; }),
      slider('Aceleração', ph.accel, 0, 3, 0.05, (v) => { ph.accel = v; }), slider('Gravidade', ph.gravity ?? 1, 0, 2, 0.05, (v) => { ph.gravity = v; }), slider('Vento', ph.wind || 0, -1, 1, 0.05, (v) => { ph.wind = v; }),
      slider('Rigidez', ph.stiff || 0, 0, 1, 0.01, (v) => { ph.stiff = v; }), slider('Massa', ph.mass ?? 1, 0.1, 5, 0.1, (v) => { ph.mass = v; }), slider('Ângulo máximo', ph.limit || 180, 5, 180, 1, (v) => { ph.limit = v >= 180 ? 0 : v; }, (v) => (v >= 180 ? 'livre' : v + '°')),
      el('h3', {}, 'Barreiras', el('button', { label: 'Nova barreira', onclick: () => { snap(); (ph.walls ||= []).push({ x: ph.len * 0.5, y: ph.len, r: ph.len * 0.35 }); right(); changed(); } }, '+')), el('canvas', { className: 'pend', data: { ph: ph.id } }), el('p', { className: 'soft', css: 'font-size:12px' }, 'A bolinha amarela é a raiz. A corrente não atravessa as barreiras: use para o cabelo não entrar no rosto ou no ombro.'),
      ...(ph.walls || []).map((w, k) => el('div', {}, slider('Lado', w.x, -200, 200, 1, (v) => { w.x = v; }), slider('Altura', w.y, -50, 400, 1, (v) => { w.y = v; }), slider('Tamanho', w.r, 5, 200, 1, (v) => { w.r = v; }), el('button', { onclick: () => { snap(); ph.walls.splice(k, 1); right(); changed(); } }, 'Tirar barreira'))),
      el('div', { className: 'row', css: 'margin-top:8px' }, el('button', { onclick: () => { physClip = JSON.parse(JSON.stringify(ph)); right(); toast('Física copiada. Abra outro grupo e toque em Colar.'); } }, 'Copiar física'), physClip && physClip.id !== ph.id && el('button', { onclick: () => { snap(); const { id, name, outputs, inputs, on, ...c } = JSON.parse(JSON.stringify(physClip)); for (const k of ['stiff', 'mass', 'limit', 'walls']) delete ph[k]; Object.assign(ph, c); rt.phys.reset(); right(); changed(); } }, 'Colar física de ' + physClip.name)),
      el('h3', {}, 'Entradas', el('button', { onclick: () => { ph.inputs.push({ param: 'ParamAngleX', w: 0.5, kind: 'x' }); right(); changed(); } }, '+')),
      ...ph.inputs.map((i, k) => el('div', { className: 'setrow' }, select(paramOpts(), i.param, (v) => { i.param = v; changed(); }), el('input', { type: 'number', step: 0.1, value: i.w, label: 'Peso', onchange: (e) => { i.w = +e.target.value; changed(); } }), select(ins, i.kind, (v) => { i.kind = v; changed(); }), el('button', { onclick: () => { ph.inputs.splice(k, 1); right(); changed(); } }, '×'))),
      el('h3', {}, 'Saídas', el('button', { onclick: () => { ph.outputs.push({ param: M.params[0].id, w: 1, seg: ph.chain, scale: 1 }); right(); changed(); } }, '+')),
      ...ph.outputs.map((o, k) => el('div', { className: 'setrow' }, select(paramOpts(), o.param, (v) => { o.param = v; changed(); }), el('input', { type: 'number', step: 0.1, value: o.scale ?? 1, label: 'Escala', onchange: (e) => { o.scale = +e.target.value; changed(); } }), el('input', { type: 'number', min: 1, max: 6, value: o.seg, label: 'Elo', onchange: (e) => { o.seg = +e.target.value; changed(); } }), el('button', { onclick: () => { ph.outputs.splice(k, 1); right(); changed(); } }, '×'))),
      el('div', { className: 'row', css: 'margin-top:10px' }, select([['', 'Usar perfil…'], ...K.profiles().map((q) => [q.id, q.name])], '', (id) => { const q = K.profiles().find((x) => x.id === id); if (!q) return; snap(); const f = q.phys; Object.assign(ph, { chain: f.chain, len: f.len, mobility: f.mobility, delay: f.delay, accel: f.accel, gravity: f.gravity }); if (f.swing != null) for (const o of ph.outputs) o.scale = f.swing; rt.phys.reset(); right(); changed(); }), el('button', { onclick: () => { const n = prompt('Nome do perfil (fica salvo para outras personagens)', 'Física de ' + ph.name.toLowerCase()); if (n) { K.saveProfile(n, { chain: ph.chain, len: ph.len, mobility: ph.mobility, delay: ph.delay, accel: ph.accel, gravity: ph.gravity, swing: ph.outputs[0]?.scale ?? 1 }); toast('Perfil salvo.'); } } }, 'Salvar perfil'), el('button', { className: 'danger', onclick: () => { snap(); M.physics = M.physics.filter((x) => x !== ph); rt.phys.reset(); right(); changed(); } }, icon('trash'), 'Apagar grupo'))))];
}

// ---------- testar: câmera, voz e áudio ----------
let mic = null, file = null, actx = null;
const ctxA = () => (actx ??= new AudioContext());
function activeVoice() { if (file && !file.el.paused) return file.reader; return mic?.reader || null; }
async function toggleMic() {
  if (mic) { mic.stream.getTracks().forEach((t) => t.stop()); mic = null; return right(); }
  try { const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), an = ctxA().createAnalyser(); ctxA().createMediaStreamSource(stream).connect(an); await ctxA().resume(); mic = { stream, reader: new VoiceReader(an) }; }
  catch { toast('O microfone está bloqueado. Permita no cadeado ao lado do endereço.', 5000); }
  right();
}
function stopVoice() { if (mic) { mic.stream.getTracks().forEach((t) => t.stop()); mic = null; } if (file) file.el.pause(); }
async function loadAudio(f) {
  try {
    const buf = await ctxA().decodeAudioData(await f.arrayBuffer()), a = new Audio(URL.createObjectURL(f)), an = ctxA().createAnalyser(), src = ctxA().createMediaElementSource(a); src.connect(an); an.connect(ctxA().destination);
    if (file) URL.revokeObjectURL(file.el.src); file = { el: a, reader: new VoiceReader(an), name: f.name, blob: f, peaks: peaks(buf, 400) }; a.onended = () => right(); right();
  } catch (e) { console.error(e); toast('Não consegui abrir este áudio. Tente MP3, WAV, OGG, FLAC ou M4A.', 6000); }
}
function peaks(buf, n) { const d = buf.getChannelData(0), s = Math.floor(d.length / n), out = []; for (let i = 0; i < n; i++) { let m = 0; for (let j = i * s; j < (i + 1) * s; j++) m = Math.max(m, Math.abs(d[j])); out.push(m); } return out; }
$('#f-audio').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (soundFor) { const x = soundFor; soundFor = null; const id = 'rigsnd:' + uid(); if (x.sound) await db.del('media', x.sound); await db.put('media', { id, blob: f, name: f.name }); x.sound = id; right(); changed(); return; }
  loadAudio(f);
};
function meters() {

  const m = $('#voice-meter'); if (m) m.style.transform = `scaleX(${activeVoice()?.level || 0})`;
  const v = $('#vowel'); if (v) v.textContent = activeVoice()?.level > 0.08 ? 'Vogal: ' + activeVoice().vowel : 'Vogal: –';
  const w = $('#wave'); if (w && file) { const g = w.getContext('2d'), W = (w.width = w.clientWidth * DPR), H = (w.height = w.clientHeight * DPR), p = file.peaks; g.fillStyle = '#c81f42'; p.forEach((x, i) => { const h = Math.max(1, x * H * 0.9); g.fillRect((i / p.length) * W, (H - h) / 2, Math.max(1, W / p.length - 0.5), h); }); const t = file.el.duration ? file.el.currentTime / file.el.duration : 0; g.fillStyle = '#221d33'; g.fillRect(t * W - 1, 0, 2, H); }
  const s = $('#cam-st'); if (s) { const st = cam.getStatus(); s.textContent = st === 'on' ? (cam.pose.present ? 'Rosto encontrado' : 'Procurando o rosto…') : st === 'loading' ? 'Ligando…' : st === 'denied' ? 'Câmera bloqueada: permita no cadeado ao lado do endereço.' : st === 'error' ? 'A câmera falhou.' : 'Desligada'; }
}
async function teach(s) {
  if (!mic) return toast('Ligue o microfone primeiro.'); const L = M.lipsync, got = [], end = performance.now() + 2000; toast(`Fale "${s}" sem parar…`, 2000);
  while (performance.now() < end && mic) { await new Promise((r) => setTimeout(r, 60)); if (mic?.reader.level > 0.12 && mic.reader.f) got.push(mic.reader.f); }
  if (got.length < 8) return toast('Não ouvi bem. Fale mais alto e mais perto do microfone.', 4500); const mid = (i) => got.map((f) => f[i]).sort((a, b) => a - b)[got.length >> 1];
  snap(); L.cal = { ...L.cal, [s]: [Math.round(mid(0)), Math.round(mid(1))] }; right(); changed(); const left = 'AIUEO'.split('').filter((v) => !L.cal[v]); toast(left.length ? `Aprendi o ${s}. Faltam: ${left.join(', ')}.` : 'Aprendi as cinco vogais da sua voz.');
}
function testPanel() {
  const L = M.lipsync, T = M.tracking, on = cam.getStatus() === 'on' || cam.getStatus() === 'loading';
  return [el('h3', {}, 'Câmera'), el('div', { className: 'row' }, el('button', { className: on ? '' : 'primary', pressed: on, onclick: async () => { if (on) cam.stopCamera(); else await cam.startCamera(); right(); } }, icon('cam'), on ? 'Desligar câmera' : 'Ligar câmera'), on && el('button', { onclick: () => toast(cam.calibrate() ? 'Rosto centralizado.' : 'Ainda não achei o rosto.') }, 'Centralizar rosto')),
    el('p', { id: 'cam-st', className: 'soft', css: 'font-size:13px;margin-top:4px' }), el('p', { className: 'soft', css: 'font-size:12px' }, 'A imagem da câmera fica só no tablet: não é gravada nem enviada.'),
    slider('Suavidade do movimento', T.smooth ?? 0.5, 0, 1, 0.05, (v) => { T.smooth = v; }),
    el('h3', {}, 'Voz e boca'), el('div', { className: 'row' }, el('button', { pressed: !!mic, onclick: toggleMic }, icon('mic'), mic ? 'Microfone ligado' : 'Microfone'), el('button', { onclick: () => { soundFor = null; $('#f-audio').click(); } }, icon('music'), 'Abrir áudio'),
      file && el('button', { onclick: () => { if (file.el.paused) { ctxA().resume(); file.el.play(); } else file.el.pause(); right(); } }, icon(file.el.paused ? 'play' : 'stop'), file.el.paused ? 'Tocar' : 'Pausar')),
    file && el('p', { className: 'soft', css: 'font-size:12px;margin-top:4px;overflow-wrap:anywhere' }, file.name),
    file && el('canvas', { id: 'wave', onpointerdown: (e) => { const r = e.currentTarget.getBoundingClientRect(); if (file.el.duration) file.el.currentTime = ((e.clientX - r.left) / r.width) * file.el.duration; } }),
    el('div', { className: 'meter' }, el('i', { id: 'voice-meter' })), el('p', { id: 'vowel', className: 'soft', css: 'font-size:12.5px' }),
    el('div', { className: 'row', css: 'margin-top:6px' }, ...[['volume', 'Pelo volume'], ['vowel', 'Por vogais (A I U E O)']].map(([k, t]) => el('button', { pressed: L.mode === k, onclick: () => { L.mode = k; right(); changed(); } }, t))),
    slider('Sensibilidade', L.gain ?? 1, 0.2, 3, 0.05, (v) => { L.gain = v; }), slider('Ignorar ruído abaixo de', L.gate ?? 0.02, 0, 0.1, 0.005, (v) => { L.gate = v; }, (v) => num(v, 3)),
    slider('Suavidade da boca', L.smooth ?? 0.5, 0, 1, 0.05, (v) => { L.smooth = v; }), slider('Atrasar a boca (ms)', L.delay || 0, 0, 400, 10, (v) => { L.delay = v; }, (v) => v + ' ms'),
    el('details', { css: 'margin-top:8px' }, el('summary', { css: 'font-weight:800;font-size:13px' }, 'Forma da boca em cada vogal'), ...'AIUEO'.split('').map((s) => { const vs = L.vis; return el('div', { className: 'setrow', css: 'grid-template-columns:46px 1fr 1fr auto' }, el('button', { label: 'Ver a boca em ' + s, onclick: () => { rt.demo = { s, until: performance.now() + 1200 }; } }, s + ' ▸'), el('input', { type: 'number', step: 0.05, value: vs[s].open, label: 'Abertura', onchange: (e) => { vs[s].open = +e.target.value; changed(); } }), el('input', { type: 'number', step: 0.05, value: vs[s].form, label: 'Forma', onchange: (e) => { vs[s].form = +e.target.value; changed(); } }), el('button', { pressed: !!L.cal?.[s], label: 'Ensinar a minha vogal ' + s, onclick: () => teach(s) }, L.cal?.[s] ? 'Ensinada' : 'Ensinar')); }),
      L.cal && el('button', { css: 'margin-top:6px', onclick: () => { snap(); delete L.cal; right(); changed(); } }, 'Esquecer minhas vogais'), el('p', { className: 'soft', css: 'font-size:12px' }, 'Toque na letra para ver a boca. Ensinar: ligue o microfone, segure a vogal na voz por dois segundos. Depois das cinco, a leitura usa só a sua voz.'),
      el('p', { className: 'soft', css: 'font-size:12px' }, 'Abertura 0 a 1; forma -1 (triste, fechada) a 1 (sorriso, larga). A vogal é estimada pelo som: serve para a boca, não é reconhecimento de fala.')),
    ...motionsBlock(),
    el('h3', {}, 'Movimento automático'), el('div', { className: 'row' }, ...[['blink', 'Piscar'], ['breath', 'Respirar'], ['physics', 'Física']].map(([k, t]) => el('button', { pressed: M.auto[k] !== false, onclick: () => { M.auto[k] = M.auto[k] === false; right(); changed(); } }, t))),
    M.expressions.length ? [el('h3', {}, 'Expressões'), el('div', { className: 'exps' }, M.expressions.map((x) => el('button', { pressed: rt.expr.active(x), onclick: () => { trigger(x); right(); } }, el('span', { className: 'ic' }, x.icon), x.name, x.key ? el('small', {}, x.key.toUpperCase()) : null)))] : null,
    el('h3', {}, 'Fundo'), el('div', { className: 'row' }, ...[['grid', 'Xadrez'], ['green', 'Verde'], ['blue', 'Azul'], ['white', 'Branco']].map(([k, t]) => el('button', { pressed: bg === k, onclick: () => { bg = k; $('#area').className = k; right(); } }, t))),
    el('details', { css: 'margin-top:14px' }, el('summary', { css: 'font-weight:800;font-size:13px' }, 'Ligações da câmera com os parâmetros'),
      el('p', { className: 'soft', css: 'font-size:12px' }, 'Cada linha leva um sinal do rosto (entrada mín./máx.) para um parâmetro (saída mín./máx.). Inverta a saída para trocar o lado.'),
      ...T.map.map((t, i) => el('div', { className: 'maprow' }, el('input', { type: 'checkbox', checked: t.on !== false, onchange: (e) => { t.on = e.target.checked; changed(); } }), select(Object.entries(SOURCES).map(([k, v]) => [k, v[0]]), t.src, (v) => { t.src = v; changed(); }), select(paramOpts(), t.param, (v) => { t.param = v; changed(); }),
        el('div', { className: 'nums' }, ...[[t.in, 0], [t.in, 1], [t.out, 0], [t.out, 1]].map(([a, j]) => el('input', { type: 'number', step: 'any', value: a[j], onchange: (e) => { a[j] = +e.target.value; changed(); } }))), el('button', { css: 'grid-column:1/4;min-height:30px!important', onclick: () => { T.map.splice(i, 1); right(); changed(); } }, 'Tirar esta ligação'))),
      el('button', { css: 'margin-top:8px', onclick: () => { T.map.push({ src: 'yaw', param: 'ParamAngleX', in: [-30, 30], out: [-30, 30], on: true }); right(); changed(); } }, '+ Ligação')),
    el('div', { className: 'row', css: 'margin-top:16px' }, el('button', { className: 'primary', onclick: useInStudio }, icon('face'), 'Usar no Estúdio VTuber'))];
}

// ---------- movimentos: gravar o que a personagem faz, tocar de novo e exportar ----------
let moRec = null, moPlay = null, moAudio = null;
function recFrame() { const t = (performance.now() - moRec.t0) / 1000; if (t - (moRec.last ?? -1) < 1 / 30) return; moRec.last = t; for (const p of M.params) { const v = rt.values[p.id] ?? p.def; (moRec.tracks[p.id] ||= []).push([+t.toFixed(3), +v.toFixed(4)]); } }
async function toggleRec() {
  if (moRec) {
    const r = moRec; moRec = null; const dur = (performance.now() - r.t0) / 1000; if (file) file.el.pause();
    if (dur < 0.3) { right(); return toast('Gravação curta demais.'); }
    for (const [id, l] of Object.entries(r.tracks)) if (l.every(([, v]) => Math.abs(v - l[0][1]) < 1e-3) && Math.abs(l[0][1] - (P(id)?.def ?? 0)) < 1e-3) delete r.tracks[id];
    snap(); M.motions.push({ id: 'mo-' + uid(), name: 'Movimento ' + (M.motions.length + 1), dur: +dur.toFixed(3), fps: 30, tracks: r.tracks, sound: r.sound || null }); right(); changed(); return toast('Movimento gravado.');
  }
  let sound = null; if (file) { sound = 'rigsnd:' + uid(); await db.put('media', { id: sound, blob: file.blob, name: file.name }); file.el.currentTime = 0; ctxA().resume(); file.el.play(); }
  moRec = { t0: performance.now(), tracks: {}, sound }; right(); toast('Gravando: mexa-se, fale, use expressões. Toque em Parar.', 4000);
}
function sampleMotion(m, t) {
  if (t > m.dur) return null; const v = {};
  for (const [id, l] of Object.entries(m.tracks)) v[id] = A.sampleTrack(l, t);
  return v;
}
async function playMotion(m) { stopMotion(); rt.phys.reset(); moPlay = { m, t0: performance.now() }; if (m.sound) { const r = await db.get('media', m.sound); if (r) { moAudio = new Audio(URL.createObjectURL(r.blob)); moAudio.play().catch(() => {}); } } right(); }
function stopMotion() { moPlay = null; if (moAudio) { moAudio.pause(); URL.revokeObjectURL(moAudio.src); moAudio = null; } right(); }
// Formato .motion3.json do Live2D: curvas lineares por parâmetro (mesmos IDs).
function motion3(m) {
  const curves = Object.entries(m.tracks).map(([id, l]) => ({ Target: 'Parameter', Id: id, Segments: A.motion3Segments(l) }));
  const pts = Object.values(m.tracks).reduce((a, l) => a + l.length, 0);
  return { Version: 3, Meta: { Duration: m.dur, Fps: m.fps, Loop: true, AreBeziersRestricted: !Object.values(m.tracks).some((l) => l.slice(0, -1).some((k) => k[2] === 'b')), CurveCount: curves.length, TotalSegmentCount: pts - curves.length, TotalPointCount: pts + 2 * Object.values(m.tracks).reduce((a, l) => a + l.slice(0, -1).filter((k) => k[2] === 's' || k[2] === 'b').length, 0), UserDataCount: 0, TotalUserDataSize: 0 }, Curves: curves };
}
async function motionVideo(m, bgc) {
  const { canFilm, makeFilm } = await import('../film.js'); if (!canFilm()) return toast('Abra pelo Chrome atualizado para gerar vídeo.');
  const b = busy('Gerando o vídeo…');
  try {
    const H = 1080, W = Math.round((H * M.w) / M.h / 2) * 2, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), gc = document.createElement('canvas'); gc.width = W; gc.height = H;
    const r = new RigRenderer(gc); for (const [id, bmp] of await S.loadTextures(M)) { r.setTexture(id, bmp); bmp.close(); }
    const run = new RigRuntime(M); let audio = null;
    if (m.sound) { const rec = await db.get('media', m.sound); if (rec) audio = await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await rec.blob.arrayBuffer()).catch(() => null); }
    const fps = 30, k = Math.min(W / M.w, H / M.h);
    const blob = await makeFilm({ canvas: c, seconds: m.dur, fps, audio, onProgress: (q) => b.say(`Gerando o vídeo ${Math.round(q * 100)}%`), draw: (t) => { const l = run.frame(1 / fps, { base: sampleMotion(m, Math.min(t, m.dur)) || {}, auto: false }); r.draw(l, [k, 0, 0, k, (W - M.w * k) / 2, (H - M.h * k) / 2]); g.fillStyle = bgc; g.fillRect(0, 0, W, H); g.drawImage(gc, 0, 0); } });
    r.destroy(); b.done(); await deliver(blob, slug(M.name + ' ' + m.name) + '.mp4');
  } catch (e) { console.error(e); b.done(); toast('Não consegui gerar o vídeo. ' + (e.message || ''), 6000); }
}
function motionsBlock() {
  return [el('h3', {}, 'Movimentos', el('button', { className: moRec ? 'primary' : '', onclick: toggleRec }, moRec ? '■ Parar' : '● Gravar')),
    el('p', { className: 'soft', css: 'font-size:12.5px' }, 'Grava a câmera, a voz, as expressões e a física como um movimento. Se houver um áudio aberto, ele toca e fica junto.'),
    ...M.motions.map((m) => el('div', { className: 'box', css: 'padding:8px' }, el('div', { className: 'row' }, el('input', { type: 'text', value: m.name, css: 'flex:1;min-width:120px', onchange: (e) => { m.name = e.target.value || m.name; changed(); } }), el('span', { className: 'soft', css: 'font-size:12px' }, m.dur.toFixed(1) + ' s' + (m.sound ? ' · com som' : ''))),
      el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { onclick: () => (moPlay?.m === m ? stopMotion() : playMotion(m)) }, icon(moPlay?.m === m ? 'stop' : 'play'), moPlay?.m === m ? 'Parar' : 'Tocar'), el('button', { onclick: () => motionEditor(m) }, 'Timeline'), el('button', { onclick: () => deliver(new Blob([JSON.stringify(motion3(m), null, 1)], { type: 'application/json' }), slug(m.name) + '.motion3.json') }, '.motion3.json'),
        el('button', { onclick: () => motionVideo(m, { grid: '#ffffff', green: '#00ff00', blue: '#0047ff', white: '#ffffff' }[bg]) }, icon('film'), 'Vídeo'), el('button', { className: 'danger', label: 'Apagar', onclick: () => { snap(); M.motions = M.motions.filter((x) => x !== m); if (m.sound && !M.expressions.some((e) => e.sound === m.sound)) db.del('media', m.sound); right(); changed(); } }, icon('trash')))))];
}

// ---------- exportar ----------
async function exportMenu() {
  if (ctx) setMode('expr'); // exporta a personagem, não a cópia de trabalho
  const k = await ask('Exportar', (c) => [el('div', { css: 'display:grid;gap:8px;margin-top:12px' },
    el('button', { onclick: () => c('zip') }, 'Cópia do modelo (.zip)', el('small', { className: 'soft', css: 'display:block;font-weight:500' }, 'Tudo: peças, malhas, chaves, expressões e física. Abre de novo aqui, em outro tablet.')),
    el('button', { onclick: () => c('cubism') }, 'Pacote VTube Studio / Cubism (.zip)', el('small', { className: 'soft', css: 'display:block;font-weight:500' }, 'Física, nomes, expressões, movimentos, PSD com camadas e imagens. O .moc3 é feito no Cubism Editor (veja o LEIA-ME).')),
    el('button', { onclick: () => c('parts') }, 'Peças separadas (.zip de PNGs)', el('small', { className: 'soft', css: 'display:block;font-weight:500' }, sel.length ? 'Só as peças escolhidas' : 'Todas as peças, cada uma com o nome da camada')),
    el('button', { onclick: () => c('png') }, 'Imagem PNG sem fundo', el('small', { className: 'soft', css: 'display:block;font-weight:500' }, 'A pose de agora, no tamanho original')),
    el('button', { onclick: () => c('ver') }, 'Versões', el('small', { className: 'soft', css: 'display:block;font-weight:500' }, 'Guardar como está agora ou voltar a uma versão anterior')),
    el('button', { onclick: () => c('cancel') }, 'Fechar')), el('p', { className: 'soft', css: 'font-size:12.5px;margin-top:10px' }, 'O formato .moc3 do Live2D é fechado e não pode ser gerado por outros programas. As expressões saem em .exp3.json (no painel de cada uma), com os mesmos IDs de parâmetro.')]);
  if (k === 'ver') { const id = M.id; return versionsMenu('avatars', id, { before: saveNow, after: () => { location.href = 'rig.html?id=' + id; } }); }
  if (k === 'zip') { await saveNow(); const b = busy('Montando o arquivo…'); try { const blob = await S.exportZip(M); b.done(); await deliver(blob, slug(M.name) + '.rig.zip'); } catch (e) { b.done(); toast(e.message, 6000); } }
  if (k === 'cubism') {
    await saveNow(); const b = busy('Montando o pacote…');
    try { const { exportCubism } = await import('./cubism.js'), r = await exportCubism(M, motion3); b.done(); await deliver(r.blob, slug(M.name) + '-vtubestudio.zip'); toast('Pacote pronto. Falta só o .moc3, que o Cubism Editor gera: veja o LEIA-ME dentro do zip.', 8000); } catch (e) { b.done(); console.error(e); toast(e.message, 6000); }
  }
  if (k === 'parts') { const { zipSync } = await import('../../vendor/fflate.js'), files = {}, want = sel.length ? new Set(sel) : null; for (const x of M.meshes) { if (want && !want.has(x.id)) continue; const r = await db.get('media', S.texKey(M.id, x.tex)); if (r) { let n = slug(x.name) + '.png', i = 2; while (files[n]) n = slug(x.name) + '-' + i++ + '.png'; files[n] = new Uint8Array(await r.blob.arrayBuffer()); } } return deliver(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), slug(M.name) + '-pecas.zip'); }
  if (k === 'png') { const c = document.createElement('canvas'), k2 = Math.min(1, 4096 / Math.max(M.w, M.h)); c.width = M.w * k2; c.height = M.h * k2; const r = new RigRenderer(c); for (const [id, bmp] of await S.loadTextures(M)) { r.setTexture(id, bmp); bmp.close(); } r.draw(ev.run(shown), [k2, 0, 0, k2, 0, 0]); const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')); r.destroy(); await deliver(blob, slug(M.name) + '.png'); }
}
async function useInStudio() { await saveNow(); settings.lastAvatar = M.id; saveSettings(); location.href = 'estudio.html'; }

// ---------- teclado ----------
addEventListener('keydown', (e) => {
  if (!M || $('#ed').hidden || e.target.closest?.('input, textarea, select, dialog')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); return redo(); }
  if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); return saveNow(); }
  if (k === ' ') { space = true; e.preventDefault(); return; }
  if (mode !== 'model') { const x = M.expressions.find((y) => y.key && y.key === (e.key.length === 1 ? k : e.key)); if (x) { trigger(x); if (mode !== 'model') right(); } return; }
  const t = TOOLS.find((x) => x[3].toLowerCase() === k); if (t) { tool = t[0]; vsel.clear(); ui(); }
  if (k === 'delete' && sel.length) { const o = prim(); if (o) removeObj(o); }
});
addEventListener('keyup', (e) => { if (e.key === ' ') space = false; });
addEventListener('pagehide', () => { if (M) { S.saveModel(docOf()); H.flush(); } });
S.onStudio((d) => { if (ctx) S.mergeStudio(ctx.base, d); if (S.mergeStudio(M, d)) { if (!ctx) rebuild(); ui(); changed(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && M) { saveNow(); H.flush(); } });

// ---------- início ----------
persistStorage(); offline();
const q = new URLSearchParams(location.search).get('id');
if (q) openModel(q); else showLib();


// ====================== Sistema avançado de parâmetros (keyforms, vinculação, 4 cantos, Glue, timeline) ======================
const hex = (c) => '#' + c.map((x) => Math.round(clamp(x, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
const unhex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
function colorIn(label, c, set) { return el('label', { className: 'row', css: 'gap:4px;font-size:12.5px' }, label, el('input', { type: 'color', value: hex(c), onchange: (e) => { snap(); set(unhex(e.target.value)); stamp++; changed(); } })); }
const curV = (p) => values[p.id] ?? p.def, offDef = (p) => Math.abs(curV(p) - p.def) > 1e-6;
const selObjs = () => sel.map(obj).filter(Boolean);

// Painel do ponto (keyform) atual do parâmetro ativo.
function keyBlock(p) {
  const objs = selObjs(), v = curV(p), at = offDef(p), o = objs[0], box = el('div', { className: 'box', css: 'margin:0 0 12px' });
  const ki = o && at ? keyIndex(o, p, v) : -1, kf = ki >= 0 ? o.keys[p.id].forms[ki] : null;
  box.append(el('h3', { css: 'margin:0' }, `◆ ${p.name} = ${num(v)}`, el('span', { className: 'soft', css: 'font-size:12px' }, INTERP[p.interp || 'linear'])),
    el('p', { className: 'soft', css: 'font-size:12px;margin:2px 0 6px' }, 'Ponto (keyform) = a forma das peças neste valor. Copiar aqui não mexe no parâmetro nem nas outras chaves.'),
    el('div', { className: 'row' }, el('button', { disabled: !objs.length, onclick: () => { formClip = A.copyForms(objs, p, v); toast(`Forma copiada de ${objs.length} peça(s) em ${p.name} = ${num(v)}.`); right(); } }, 'Copiar forma'),
      el('button', { disabled: !formClip || !objs.length, onclick: () => pasteDo(p, {}) }, 'Colar forma'), el('button', { disabled: !formClip || !objs.length, onclick: () => pasteSpecial(p, 1) }, 'Colar especial…'), el('button', { disabled: !formClip || !objs.length, onclick: () => pasteSpecial(p, 0.5) }, 'Misturar (Blend)…')),
    el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { disabled: !objs.length || !at, onclick: () => { snap(); let n = 0; for (const x of objs) n += A.mirrorKeyToOpposite(x, p, v) ? 1 : 0; afterEdit(n ? `Espelhado para ${p.name} = ${num(p.def - (v - p.def))}.` : 'Não há lado oposto neste parâmetro.'); } }, '⇋ Espelhar p/ o outro lado'),
      el('button', { disabled: !objs.length || !at, className: 'danger', onclick: async () => { if (!(await confirmBox('Apagar este ponto?', `Tira a chave ${p.name} = ${num(v)} de ${objs.length} peça(s). As outras chaves ficam.`))) return; snap(); for (const x of objs) removeKey(x, p, v); afterEdit('Ponto apagado.'); } }, 'Apagar ponto'),
      el('button', { className: 'danger', onclick: async () => { const l = objs.length ? objs : A.objectsWithKeys(M, p.id); if (!l.length) return toast('Nenhuma peça tem chaves neste parâmetro.'); if (!(await confirmBox('Apagar todos os pontos?', `Tira todas as chaves de ${p.name} em ${l.length} peça(s)${objs.length ? ' escolhidas' : ''}. O parâmetro continua.`))) return; snap(); for (const x of l) A.deleteAllKeys(x, p); afterEdit('Pontos apagados.'); } }, 'Apagar todos')),
    el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { onclick: () => { sel = A.objectsWithKeys(M, p.id).map((x) => x.id); if (!sel.length) toast('Nenhuma peça usa este parâmetro.'); ui(); } }, 'Selecionar peças deste parâmetro'),
      el('button', { disabled: !objs.length, onclick: () => comboDialog(p) }, '4 cantos com…'), p.link ? el('button', { onclick: () => { snap(); A.unlink(M, p); right(); changed(); } }, 'Desvincular') : el('button', { onclick: () => linkDialog(p) }, '🔗 Vincular…')));
  if (kf && isMesh(o)) box.append(el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:12.5px;font-weight:800' }, 'Nesta chave:'),
    el('label', { className: 'row', css: 'gap:4px;font-size:12.5px' }, 'Opac.', el('input', { type: 'range', min: -1, max: 1, step: 0.05, value: kf.op, css: 'width:80px', onchange: (e) => { snap(); for (const x of objs) { const i = keyIndex(x, p, v); if (i >= 0 && x.keys[p.id].forms[i].d) x.keys[p.id].forms[i].op = +e.target.value; } stamp++; changed(); } })),
    el('label', { className: 'row', css: 'gap:4px;font-size:12.5px' }, 'Ordem', el('input', { type: 'number', step: 10, value: kf.z, css: 'width:64px', onchange: (e) => { snap(); kf.z = +e.target.value; stamp++; changed(); } })),
    colorIn('Multiply', (o.mul || [1, 1, 1]).map((b, j) => clamp(b + (kf.mc?.[j] || 0), 0, 1)), (c) => { kf.mc = c.map((x, j) => x - (o.mul || [1, 1, 1])[j]); }),
    colorIn('Screen', (o.scr || [0, 0, 0]).map((b, j) => clamp(b + (kf.sc?.[j] || 0), 0, 1)), (c) => { kf.sc = c.map((x, j) => x - (o.scr || [0, 0, 0])[j]); })));
  const cs = o ? A.combosOf(o, p.id) : [];
  for (const c of cs) box.append(el('div', { className: 'row', css: 'margin-top:6px;font-size:12.5px' }, el('b', {}, `4 cantos: ${P(c.a)?.name} × ${P(c.b)?.name}`), el('span', { className: 'soft' }, `${c.ax.length}×${c.bx.length} pontos`),
    el('button', { onclick: () => { values[c.a] = P(c.a).max; values[c.b] = P(c.b).max; right(); } }, 'Ir a um canto'), el('button', { className: 'danger', onclick: async () => { if (!(await confirmBox('Apagar a combinação?', 'Tira as correções dos 4 cantos desta peça. As chaves de cada parâmetro ficam.'))) return; snap(); delete o.combo[c.a + '|' + c.b]; afterEdit('Combinação apagada.'); } }, 'Apagar')));
  return box;
}
// Copiar parâmetros desta camada para outras (ex.: olho esquerdo -> direito), adaptando à malha de destino.
async function transferDialog(o) {
  const pids = [...new Set([...Object.keys(o.keys), ...Object.values(o.combo || {}).flatMap((c) => [c.a, c.b])])].filter((id) => P(id));
  const kind = (x) => (x.type === 'rot' ? 'rot' : 'shape'), dests = [...M.meshes, ...M.deformers].filter((x) => x !== o && kind(x) === kind(o));
  if (!dests.length) return toast('Não há outra camada do mesmo tipo para receber.');
  const pick = new Set(pids), to = new Set(); let mirror = /esq|left|\bL\b/i.test(o.name) || /dir|right|\bR\b/i.test(o.name);
  const list = (items, set, name) => el('div', { css: 'max-height:28dvh;overflow:auto;margin-top:6px' }, items.map((x) => el('label', { css: 'display:flex;gap:8px;align-items:center;padding:4px 0;font-weight:700' }, el('input', { type: 'checkbox', checked: set.has(x.id ?? x), onchange: (e) => (e.target.checked ? set.add(x.id ?? x) : set.delete(x.id ?? x)) }), name(x))));
  const ok = await ask('Copiar parâmetros de ' + o.name, (c) => [
    el('h3', {}, 'Parâmetros'), list(pids, pick, (id) => P(id).name + (o.keys[id] ? ` (${o.keys[id].at.length} chaves)` : ' (grade 2D)')),
    el('h3', {}, 'Para'), list(dests, to, (x) => x.name),
    el('label', { css: 'display:flex;gap:8px;align-items:center;margin-top:8px;font-weight:700' }, el('input', { type: 'checkbox', checked: mirror, onchange: (e) => { mirror = e.target.checked; } }), 'Espelhar (troca esquerda/direita e inverte a direção do movimento)'),
    el('p', { className: 'soft', css: 'font-size:12px' }, 'As chaves desses parâmetros no destino são substituídas. A malha de destino pode ter outro tamanho e outra quantidade de pontos: o movimento é adaptado. Dá para desfazer.'),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Copiar'), el('button', { onclick: () => c(false) }, 'Cancelar'))]);
  if (!ok || !pick.size || !to.size) return;
  snap(); let n = 0; try { for (const id of to) n += A.transferKeys(M, o, obj(id), { params: [...pick], mirror }); } catch (e) { return toast(e.message, 5000); }
  afterEdit(`Copiado: ${n} parâmetro(s) em ${to.size} camada(s)${mirror ? ', espelhado' : ''}.`);
}
function afterEdit(msg) { rebuild(); right(); left(); opts(); changed(); if (msg) toast(msg); }
function pasteDo(p, o) {
  const v = curV(p); if (!offDef(p)) return toast('Leve o controle até o ponto de destino (fora do valor padrão) para colar.');
  snap(); let ok = 0, bad = 0; for (const x of selObjs()) { const src = A.clipFor(formClip, x); if (src && A.pasteForm(x, P(p.id), v, src, o)) ok++; else bad++; }
  if (!ok) { undoL.pop(); return toast('As peças escolhidas não são compatíveis com a forma copiada (tipo ou número de pontos diferente).', 5000); }
  afterEdit(`Forma colada em ${ok} peça(s)` + (bad ? `; ${bad} incompatível(is) ficaram como estavam.` : '.'));
}
async function pasteSpecial(p, blend0) {
  const ks = [...new Set(selObjs().flatMap(A.propsOf))], ch = new Set(ks), st = { fx: false, fy: false, blend: blend0 };
  const r = await ask(blend0 < 1 ? 'Misturar forma (Blend Form)' : 'Colar especial', (c) => [el('p', { className: 'soft', css: 'margin-top:6px' }, `De ${P(formClip.param)?.name || 'repouso'} = ${num(formClip.at ?? 0)} para ${p.name} = ${num(curV(p))}. Escolha o que entra:`),
    ...ks.map((k) => el('label', { className: 'row' }, el('input', { type: 'checkbox', checked: true, onchange: (e) => (e.target.checked ? ch.add(k) : ch.delete(k)) }), A.FORM_PROPS[k])),
    el('label', { className: 'row' }, el('input', { type: 'checkbox', onchange: (e) => { st.fx = e.target.checked; } }), 'Espelhar na horizontal'), el('label', { className: 'row' }, el('input', { type: 'checkbox', onchange: (e) => { st.fy = e.target.checked; } }), 'Espelhar na vertical'),
    slider('Quanto da forma copiada', st.blend, 0, 1, 0.05, (v) => { st.blend = v; }, (x) => Math.round(x * 100) + '%'),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Colar'), el('button', { onclick: () => c() }, 'Cancelar'))]);
  if (r) pasteDo(p, { props: [...ch], ...st });
}
async function comboDialog(p) {
  let b = M.params.find((q) => q !== p && !q.exp && q.group === p.group)?.id || M.params.find((q) => q !== p)?.id;
  const r = await ask('Combinar dois parâmetros (4 cantos)', (c) => [el('p', { className: 'soft', css: 'margin-top:6px' }, `Cria uma grade com ${p.name} × outro parâmetro (mínimo, padrão, máximo e as chaves que já existem). Em cada canto você corrige a forma quando os dois agem juntos (ex.: cabeça virada E para cima).`),
    field('Com', select(M.params.filter((q) => q !== p && !q.exp).map((q) => [q.id, q.name]), b, (v) => { b = v; })), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Criar'), el('button', { onclick: () => c() }, 'Cancelar'))]);
  if (!r) return; const q = P(b); snap(); for (const o of selObjs()) A.makeCombo(o, p, q);
  values[p.id] = p.max; values[q.id] = q.max; afterEdit('Pronto. Os dois controles estão num canto: arraste os pontos para corrigir. Mude para outro canto e repita.');
}
async function linkDialog(p) {
  const ch = new Set([p.id]);
  const r = await ask('Vincular parâmetros', (c) => [el('p', { className: 'soft', css: 'margin-top:6px' }, 'Mover um move os outros na mesma proporção. Cada um continua com seu ID, limites e chaves. Dois vinculados ganham um controle X/Y.'),
    el('div', { css: 'max-height:40dvh;overflow:auto' }, ...M.params.filter((q) => q !== p && !q.exp).map((q) => el('label', { className: 'row' }, el('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? ch.add(q.id) : ch.delete(q.id)) }), q.name + (q.link ? ' 🔗' : '')))),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Vincular'), el('button', { onclick: () => c() }, 'Cancelar'))]);
  if (!r || ch.size < 2) return; snap(); A.link(M, [...ch]); right(); changed(); toast('Vinculados. Desvincule quando quiser.');
}
// Controlador 2D de dois parâmetros vinculados: grade nas posições dos keyforms, ponto vermelho, valores editáveis.
function pads2D() { const seen = new Set(), out = []; for (const p of M.params) { if (!p.link || seen.has(p.link)) continue; seen.add(p.link); const l = A.linked(M, p); if (l.length === 2) out.push(xyPad(l[0], l[1])); } return out; }
function xyPad(a, b) {
  const S = 200, P = 16, N = S + P * 2, cv = el('canvas', { width: N, height: N, css: `width:${N}px;height:${N}px;touch-action:none;display:block;margin:6px auto 0;background:#edf3f6;border-radius:12px` }), g = cv.getContext('2d');
  const gx = A.gridVals(M, a), gy = A.gridVals(M, b), X = (v) => P + ((v - a.min) / (a.max - a.min)) * S, Y = (v) => P + S - ((v - b.min) / (b.max - b.min)) * S, o = prim();
  const draw = () => {
    g.clearRect(0, 0, N, N); g.strokeStyle = '#9fb0bd'; g.lineWidth = 1; g.beginPath(); for (const x of gx) { g.moveTo(X(x), P); g.lineTo(X(x), P + S); } for (const y of gy) { g.moveTo(P, Y(y)); g.lineTo(P + S, Y(y)); } g.stroke();
    for (const x of gx) for (const y of gy) { const has = o && A.hasGridData(o, a, b, x, y); g.fillStyle = has ? '#221d33' : '#fff'; g.strokeStyle = '#221d33'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(x), Y(y), 5, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = '#e0173d'; g.beginPath(); g.arc(X(curV(a)), Y(curV(b)), 7, 0, 7); g.fill();
  };
  const at = (e) => { const r = cv.getBoundingClientRect(), px = ((e.clientX - r.left) * N) / r.width, py = ((e.clientY - r.top) * N) / r.height; let va = a.min + ((px - P) / S) * (a.max - a.min), vb = b.min + ((S + P - py) / S) * (b.max - b.min); for (const x of gx) if (Math.abs(X(x) - px) < 9) va = x; for (const y of gy) if (Math.abs(Y(y) - py) < 9) vb = y; return [clamp(va, a.min, a.max), clamp(vb, b.min, b.max)]; };
  const set = (e) => { const [va, vb] = at(e); values[a.id] = va; values[b.id] = vb; if (active !== a.id && active !== b.id) active = a.id; ia.value = num(va, 3); ib.value = num(vb, 3); draw(); opts(); };
  cv.onpointerdown = (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} set(e); cv.onpointermove = set; };
  cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = null; right(); };
  const numIn = (p) => el('input', { type: 'number', step: 'any', value: num(curV(p), 3), css: 'width:84px', onchange: (e) => { values[p.id] = clamp(+e.target.value || 0, p.min, p.max); if (active !== a.id && active !== b.id) active = a.id; right(); opts(); } }), ia = numIn(a), ib = numIn(b);
  draw();
  return el('div', { className: 'box', css: 'margin:0 0 10px;padding:8px' },
    el('div', { className: 'row', css: 'font-size:12.5px;font-weight:800;justify-content:space-between' }, el('span', {}, '🔗 X: ' + a.name), ia), el('div', { className: 'row', css: 'font-size:12.5px;font-weight:800;justify-content:space-between' }, el('span', {}, '↕ Y: ' + b.name), ib), cv,
    el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { onclick: () => { snap(); a.linkAxis = 1; b.linkAxis = 0; right(); changed(); } }, '⇄ Trocar eixos'),
      el('button', { onclick: () => { snap(); let n = 0; for (const p of [a, b]) if (!A.onGrid(M, p, curV(p))) { (p.keysAt ||= []).push(+curV(p).toFixed(6)); n++; } if (!n) { undoL.pop(); return toast('O ponto vermelho já está nas linhas da grade.'); } afterEdit('Linha de keyform acrescentada.'); } }, '+ Linha aqui'),
      el('button', { onclick: () => { snap(); let n = 0; for (const p of [a, b]) { const i = (p.keysAt || []).findIndex((x) => Math.abs(x - curV(p)) < 1e-4); if (i >= 0) { p.keysAt.splice(i, 1); n++; } } if (!n) { undoL.pop(); return toast('Só dá para tirar linhas criadas com "+ Linha aqui" (as chaves das peças ficam).'); } afterEdit('Linha tirada.'); } }, '− Linha'),
      el('button', { onclick: () => { snap(); A.unlink(M, a); right(); changed(); toast('Desvinculados. Os keyforms e a grade continuam guardados.'); } }, 'Desvincular')),
    el('p', { className: 'soft', css: 'font-size:11.5px;margin:4px 0 0' }, 'Cada cruzamento é um keyform (X×Y); bolinha escura = tem forma guardada na peça escolhida. Toque num cruzamento e use Transformar, Pontos ou Deformar.'));
}
async function batchDialog() {
  const ch = new Set(), d = { group: '', interp: '' };
  const r = await ask('Editar parâmetros em lote', (c) => [el('div', { css: 'max-height:36dvh;overflow:auto;margin-top:6px' }, ...M.params.filter((q) => !q.exp).map((q) => el('label', { className: 'row' }, el('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? ch.add(q.id) : ch.delete(q.id)) }), `${q.name} `, el('small', { className: 'soft' }, q.group || '')))),
    field('Mover para o grupo/pasta', el('input', { type: 'text', placeholder: 'ex.: cabeça/olhos', oninput: (e) => { d.group = e.target.value.trim(); } })),
    field('Interpolação', select([['', '(não mudar)'], ...Object.entries(INTERP)], '', (v) => { d.interp = v; })),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c('ok') }, 'Aplicar'), el('button', { onclick: () => c('link') }, '🔗 Vincular escolhidos'), el('button', { onclick: () => c() }, 'Cancelar'))]);
  if (!r || !ch.size) return;
  if (r === 'link') { if (ch.size < 2) return toast('Escolha dois ou mais.'); snap(); A.link(M, [...ch]); }
  else { snap(); for (const q of M.params) if (ch.has(q.id)) { if (d.group) { q.group = d.group; openGroups.add(d.group); } if (d.interp) q.interp = d.interp; } }
  rebuild(); right(); changed(); toast(`${ch.size} parâmetro(s) atualizados.`);
}
async function validateDialog() {
  const l = A.validate(M);
  const r = await ask('Validar modelo', (c) => [l.length ? el('ul', { css: 'max-height:40dvh;overflow:auto' }, ...l.map((t) => el('li', {}, t))) : el('p', { css: 'margin-top:8px' }, '✓ Nenhum problema encontrado nos parâmetros, chaves, combinações e Glue.'),
    el('div', { className: 'row' }, l.length ? el('button', { className: 'primary', onclick: () => c(true) }, 'Corrigir o que der') : null, el('button', { onclick: () => c('bordas') }, 'Recuperar bordas cortadas'), el('button', { onclick: () => c() }, 'Fechar'))]);
  if (r === 'bordas') return fixEdges();
  if (r) { snap(); A.validate(M, true); afterEdit('Corrigido. Dá para desfazer.'); }
}
// Glue: duas malhas escolhidas ficam presas pelos vértices que se tocam.
function glueBlock(o) {
  const mine = (M.glue || []).filter((g) => g.a === o.id || g.b === o.id), other = sel.length === 2 ? obj(sel[1]) : null;
  return el('div', { css: 'margin-top:8px' }, other && isMesh(other) ? el('button', { onclick: () => { const pairs = gluePairs(M, o, other, 8); if (!pairs.length) return toast('As duas peças não têm pontos encostados. Aproxime os pontos da borda (Editar malha) e tente de novo.', 5000); snap(); (M.glue ||= []).push({ id: uid(), a: o.id, b: other.id, pairs, w: 0.5 }); afterEdit(`Glue criado com ${pairs.length} ponto(s).`); } }, `Colar (Glue) com ${other.name}`) : null,
    ...mine.map((g) => el('div', { className: 'row', css: 'font-size:12.5px' }, `Glue com ${obj(g.a === o.id ? g.b : g.a)?.name} (${g.pairs.length} pts)`, el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: g.w, label: 'Quem segue quem', css: 'width:80px', onchange: (e) => { snap(); g.w = +e.target.value; stamp++; changed(); } }), el('button', { className: 'danger', onclick: () => { snap(); M.glue = M.glue.filter((x) => x !== g); afterEdit('Glue removido.'); } }, '×'))));
}

// ---------- editor da timeline de um movimento (keyframes: tempo e valor) ----------
async function motionEditor(mo) {
  const ids = Object.keys(mo.tracks); if (!ids.length) return toast('Este movimento não tem trilhas.');
  let pid = ids[0], t0 = 0, t1 = mo.dur, cursor = 0, pmode = 'keep', dr = null;
  const W = 640, H = 200, cv = el('canvas', { width: W, height: H, css: 'width:100%;border-radius:10px;background:#edf3f6;touch-action:none' }), g = cv.getContext('2d'), info = el('p', { className: 'soft', css: 'font-size:12.5px;margin:4px 0' });
  const tr = () => mo.tracks[pid], par = () => P(pid) || { min: -1, max: 1, def: 0 }, X = (t) => (t / mo.dur) * W, Y = (v) => H - 10 - ((v - par().min) / (par().max - par().min || 1)) * (H - 20);
  // Alças das curvas Bézier: [índice do keyframe, 0 ou 2, x, y na tela]. Trechos muito curtos não mostram alças.
  const grips = () => tr().flatMap((a, i, l) => { const b = l[i + 1]; if (a[2] !== 'b' || !b || X(b[0]) - X(a[0]) < 24) return []; return [0, 2].map((k) => [i, k, X(a[0] + a[3][k] * (b[0] - a[0])), Y(a[1] + a[3][k + 1] * (b[1] - a[1]))]); });
  const draw = () => {
    g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(200,31,66,.12)'; g.fillRect(X(t0), 0, X(t1) - X(t0), H); g.fillStyle = '#221d33'; g.fillRect(X(cursor), 0, 1.5, H);
    const l = tr(); g.strokeStyle = '#c81f42'; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= W; x += 2) { const v = A.sampleTrack(l, (x / W) * mo.dur); x ? g.lineTo(x, Y(v)) : g.moveTo(x, Y(v)); } g.stroke();
    g.fillStyle = '#221d33'; if (l.length < 200) for (const [t, v] of l) g.fillRect(X(t) - 3, Y(v) - 3, 6, 6);
    for (const [i, k, x, y] of grips()) { const a = l[k ? i + 1 : i]; g.strokeStyle = '#2ba084'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(x, y); g.stroke(); g.fillStyle = '#2ba084'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); }
    info.textContent = `${tr().length} keyframes · trecho ${t0.toFixed(2)}–${t1.toFixed(2)} s · cursor ${cursor.toFixed(2)} s` + (kfClip ? ` · copiado: ${kfClip.keys.length} de ${P(kfClip.from)?.name || kfClip.from}` : '');
  };
  const tAt = (e) => { const r = cv.getBoundingClientRect(); return clamp(((e.clientX - r.left) / r.width) * mo.dur, 0, mo.dur); };
  cv.onpointerdown = (e) => {
    cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) * (W / r.width), py = (e.clientY - r.top) * (H / r.height), l = tr();
    const k = l.findIndex(([t, v]) => Math.abs(X(t) - px) < 8 && Math.abs(Y(v) - py) < 8);
    const gr = grips().find(([, , x, y]) => Math.hypot(x - px, y - py) < 14);
    if (gr && !(k >= 0 && Math.hypot(gr[2] - px, gr[3] - py) > 7)) { snap(); dr = { i: gr[0], h: gr[1] }; } else if (k >= 0) { snap(); dr = { k }; } else { const t = tAt(e); dr = { a: t }; cursor = t; t0 = t1 = t; } draw();
  };
  cv.onpointermove = (e) => { if (!dr) return; if (dr.h !== undefined) {
    const l = tr(), a = l[dr.i], b = l[dr.i + 1], r = cv.getBoundingClientRect(), py = (e.clientY - r.top) * (H / r.height), p = par(), v = clamp(p.min + ((H - 10 - py) / (H - 20)) * (p.max - p.min), p.min, p.max), dv = b[1] - a[1];
    a[3][dr.h] = +clamp((tAt(e) - a[0]) / (b[0] - a[0] || 1), 0, 1).toFixed(4); if (Math.abs(dv) > 1e-6) a[3][dr.h + 1] = +((v - a[1]) / dv).toFixed(4);
  } else if (dr.k !== undefined) { const r = cv.getBoundingClientRect(), py = (e.clientY - r.top) * (H / r.height), p = par(); tr()[dr.k][1] = +clamp(p.min + ((H - 10 - py) / (H - 20)) * (p.max - p.min), p.min, p.max).toFixed(4); } else { const t = tAt(e); t0 = Math.min(dr.a, t); t1 = Math.max(dr.a, t); } draw(); };
  cv.onpointerup = () => { if (dr?.k !== undefined || dr?.h !== undefined) changed(); dr = null; };
  const act = (f) => () => { snap(); f(); changed(); draw(); };
  await ask('Timeline: ' + mo.name, (c) => [
    el('p', { className: 'soft', css: 'font-size:12.5px;margin-top:4px' }, 'Keyframes são valores no tempo (diferente de copiar o ponto/keyform de um parâmetro). Arraste no fundo para escolher um trecho; arraste um ponto para mudar o valor; nas curvas Bézier, arraste as alças verdes.'),
    field('Trilha (parâmetro)', select(ids.map((id) => [id, P(id)?.name || id]), pid, (v) => { pid = v; draw(); })), cv, info,
    el('div', { className: 'row' }, el('button', { onclick: () => { kfClip = { from: pid, keys: A.copyKeys(tr(), t0, t1) }; draw(); toast(`${kfClip.keys.length} keyframe(s) copiados.`); } }, 'Copiar'),
      el('button', { onclick: act(() => { kfClip = { from: pid, keys: A.cutKeys(tr(), t0, t1) }; }) }, 'Recortar'),
      el('button', { onclick: () => { if (!kfClip) return toast('Copie keyframes primeiro.'); act(() => A.pasteKeys(tr(), kfClip.keys, cursor, P(kfClip.from), par(), pmode))(); } }, 'Colar no cursor'),
      select([['keep', 'Manter valores'], ['clamp', 'Limitar ao mín/máx'], ['scale', 'Proporcional']], pmode, (v) => { pmode = v; })),
    el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { onclick: act(() => A.moveKeys(tr(), t0, t1, -0.1, mo.dur)) }, '◂ 0,1 s'), el('button', { onclick: act(() => A.moveKeys(tr(), t0, t1, 0.1, mo.dur)) }, '0,1 s ▸'),
      el('button', { onclick: act(() => { const l = tr(), k = A.simplify(l, (par().max - par().min) * 0.004); l.splice(0, l.length, ...k); }) }, 'Simplificar'),
      el('button', { onclick: act(() => { for (const id of Object.keys(mo.tracks)) { const l = mo.tracks[id], k = A.simplify(l, ((P(id)?.max ?? 1) - (P(id)?.min ?? 0)) * 0.004); l.splice(0, l.length, ...k); } }) }, 'Simplificar todas'),
      ...[['l', 'Linear'], ['s', 'Suave'], ['b', 'Bézier com alças'], ['c', 'Degrau']].map(([k, n]) => el('button', { onclick: act(() => { A.setInterp(tr(), t0, t1, k); if (k === 'b' && !grips().length) toast('Os keyframes estão muito juntos para mostrar as alças: toque em Simplificar antes.', 5000); }) }, n)),
      el('button', { className: 'danger', onclick: act(() => { const l = tr(), keep = l.filter(([t]) => t < t0 - 1e-6 || t > t1 + 1e-6); l.splice(0, l.length, ...(keep.length ? keep : [l[0]])); }) }, 'Apagar trecho')),
    el('div', { className: 'row', css: 'margin-top:6px' }, el('button', { onclick: () => { snap(); M.motions.push({ ...structuredClone(mo), id: 'mo-' + uid(), name: mo.name + ' (espelhado)', tracks: A.mirrorMotion(M, mo) }); changed(); toast('Movimento espelhado criado.'); } }, '⇋ Espelhar movimento'), el('button', { className: 'primary', onclick: () => c() }, 'Fechar'))]);
  right();
}

// ---------- ArtPath: desenhar um traço que vira peça em faixa ----------
function startPath(m0) {
  const pts = [m0]; lasso = [toS(...m0)];
  drag = { move: (_, q) => { pts.push(toM(q)); lasso.push(q); }, end: async () => {
    lasso = null; if (pts.length < 3) return toast('Traço curto demais.');
    const w = pathOpt.w, st = A.pathStrip(pts, w), xs = st.verts.filter((_, i) => !(i % 2)), ys = st.verts.filter((_, i) => i % 2), x0 = Math.floor(Math.min(...xs)) - 2, y0 = Math.floor(Math.min(...ys)) - 2, W = Math.ceil(Math.max(...xs)) - x0 + 4, H = Math.ceil(Math.max(...ys)) - y0 + 4;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.strokeStyle = pathOpt.color; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); st.spine.forEach(([x, y], i) => (i ? g.lineTo(x - x0, y - y0) : g.moveTo(x - x0, y - y0))); g.stroke();
    snap(); const media = []; const mesh = await S.addLayer(M, 'Traço ' + (M.meshes.filter((x) => x.path).length + 1), c, x0, y0, { path: true, z: Math.max(0, ...M.meshes.map((x) => x.z)) + 10 }, media); await db.putAll({ media });
    mesh.verts = st.verts; mesh.tris = st.tris; mesh.uv = st.verts.map((v, i) => (i % 2 ? (v - y0) / H : (v - x0) / W));
    const bmp = await createImageBitmap(c); R.setTexture(mesh.tex, bmp); bmp.close(); sel = [mesh.id]; tool = 'pts'; rebuild(); ui(); changed(); toast('Traço criado. Com Pontos, arraste os pontos do meio para curvar (os dois lados andam juntos).', 5000);
  } };
}
// ---------- Skinning ----------
function skinBlock(o) {
  const bones = M.deformers.filter((d) => d.type === 'rot');
  return el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:13px;font-weight:800' }, 'Skinning'), o.skin ? el('span', { className: 'soft', css: 'font-size:12px' }, `${o.skin.bones.length} osso(s)`) : null,
    el('button', { disabled: !bones.length, label: bones.length ? '' : 'Crie deformadores de rotação (ossos) primeiro', onclick: () => skinDialog(o, bones) }, o.skin ? 'Refazer pesos' : 'Ligar a ossos…'), o.skin ? el('button', { onclick: () => { snap(); delete o.skin; afterEdit('Skinning removido.'); } }, 'Tirar') : null);
}
async function skinDialog(o, bones) {
  const ch = new Set(o.skin?.bones || []), st = { f: 2 };
  const r = await ask('Skinning de ' + o.name, (c) => [el('p', { className: 'soft', css: 'margin-top:6px' }, 'Cada ponto da peça segue os ossos escolhidos, com mais peso para o osso mais perto. Bom para braços, pernas, rabos e mangas dobrando macio.'),
    ...bones.map((b) => el('label', { className: 'row' }, el('input', { type: 'checkbox', checked: ch.has(b.id), onchange: (e) => (e.target.checked ? ch.add(b.id) : ch.delete(b.id)) }), b.name)),
    slider('Transição entre ossos (maior = mais dura)', st.f, 1, 4, 0.5, (v) => { st.f = v; }),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Calcular pesos'), el('button', { onclick: () => c() }, 'Cancelar'))]);
  if (!r || !ch.size) return; snap();
  if (o.parent) reparent(M, o, null); // pesos e ossos trabalham no espaço do modelo
  autoSkin(M, o, [...ch], st.f); afterEdit('Pesos calculados. Gire os ossos (parâmetros) para ver a peça dobrar.');
}
// ---------- áreas de toque (malhas de colisão / HitAreas) ----------
function hitBlock(o) {
  return el('div', { className: 'row', css: 'margin-top:8px' }, el('span', { css: 'font-size:13px;font-weight:800' }, 'Área de toque'),
    select([['', 'Nenhuma'], ...M.expressions.map((e) => [e.id, 'Toque → ' + e.name])], o.hit?.exp || '', (v) => { snap(); if (v) o.hit = { name: o.name, exp: v }; else delete o.hit; changed(); }));
}
function hitAt(m) {
  for (let i = list.length - 1; i >= 0; i--) { const it = list[i], h = it.mesh.hit; if (!h || it.op < 0.05 || !locate(it.pts, it.mesh.tris, m[0], m[1])) continue; const e = M.expressions.find((x) => x.id === h.exp); if (e) { trigger(e, { hold: 1.5 }); toast(e.name, 900); return true; } }
  return false;
}


// ====================== Malhas personalizadas: triangulação manual, copiar/colar, espelhar, duplicar, suavizar ======================
let meshClip = null, triBuf = [], glueLost = 0;
const glueMsg = () => (glueLost ? ' O Glue saiu: nenhum ponto novo encosta na outra peça.' : '');
function triTool(o, it, m) {
  if (meshSub === 'untri') {
    const at = locate(it.pts, o.tris, m[0], m[1]); if (!at) return; if (o.tris.length <= 3) return toast('A malha precisa de pelo menos um triângulo.');
    const key = [...at.tri].sort().join(); let k = -1; for (let i = 0; i < o.tris.length; i += 3) if ([o.tris[i], o.tris[i + 1], o.tris[i + 2]].sort().join() === key) { k = i; break; }
    if (k < 0) return; snap(); o.tris = [...o.tris.slice(0, k), ...o.tris.slice(k + 3)]; o.custom = true; rebuild(); changed(); return;
  }
  const v = nearestVertex(it.pts, m[0], m[1], 18 / view.k); if (v < 0) return toast('Toque em pontos da malha (três, um de cada vez).');
  if (!triBuf.includes(v)) triBuf.push(v); vsel = new Set(triBuf); if (triBuf.length < 3) return;
  const t = triBuf; triBuf = []; vsel.clear(); const key = [...t].sort().join();
  for (let i = 0; i < o.tris.length; i += 3) if ([o.tris[i], o.tris[i + 1], o.tris[i + 2]].sort().join() === key) return toast('Esse triângulo já existe.');
  snap(); o.tris = [...o.tris, ...t]; o.custom = true; rebuild(); changed(); toast('Triângulo ligado.', 1200);
}
const texOf = (o) => M.textures.find((t) => t.id === o.tex);
function uvAt(o, oldV, oldT, oldUv, x, y) {
  const at = locate(oldV, oldT, x, y); if (at) return [0, 1].map((c) => at.tri.reduce((s, v, k) => s + oldUv[v * 2 + c] * at.w[k], 0));
  const n = nearestVertex(oldV, x, y, 1e9), t = texOf(o); return [oldUv[n * 2] + (x - oldV[n * 2]) / t.w, oldUv[n * 2 + 1] + (y - oldV[n * 2 + 1]) / t.h];
}
// Troca a geometria de repouso da malha, mantendo a imagem no lugar e as formas das chaves (reamostradas).
function setGeometry(o, verts, tris) {
  const oldV = o.verts, oldT = o.tris, oldUv = o.uv, map = [], uv = [];
  for (let i = 0; i < verts.length; i += 2) { const x = verts[i], y = verts[i + 1], at = locate(oldV, oldT, x, y); map.push(at ? { tri: at.tri, w: at.w } : { i: nearestVertex(oldV, x, y, 1e9) }); uv.push(...uvAt(o, oldV, oldT, oldUv, x, y)); }
  remapMeshForms(o, map); o.verts = verts; o.tris = tris; o.uv = uv; o.custom = true; // o Skinning é reamostrado em remapMeshForms; o Glue procura de novo os pontos encostados
  glueLost = 0; M.glue = (M.glue || []).filter((g) => { if (g.a !== o.id && g.b !== o.id) return true; const a = obj(g.a), b = obj(g.b), pairs = a && b ? gluePairs(M, a, b, 8) : []; if (!pairs.length) { glueLost++; return false; } g.pairs = pairs; return true; });
}
const bboxOf = (v) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (let i = 0; i < v.length; i += 2) { x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]); y0 = Math.min(y0, v[i + 1]); y1 = Math.max(y1, v[i + 1]); } return { x0, y0, w: x1 - x0 || 1, h: y1 - y0 || 1 }; };
function copyMesh(o) { const b = bboxOf(o.verts); return { v: o.verts.map((x, i) => (i % 2 ? (x - b.y0) / b.h : (x - b.x0) / b.w)), t: [...o.tris], name: o.name }; }
function pasteMesh(o) {
  if (!meshClip) return; snap(); const b = bboxOf(o.verts); setGeometry(o, meshClip.v.map((u, i) => (i % 2 ? b.y0 + u * b.h : b.x0 + u * b.w)), [...meshClip.t]);
  vsel.clear(); afterEdit(`Malha de ${meshClip.name} colada (encaixada no tamanho desta peça).` + glueMsg());
}
function mirrorMesh(o) { snap(); const b = bboxOf(o.verts), cx = b.x0 + b.w / 2; setGeometry(o, o.verts.map((x, i) => (i % 2 ? x : 2 * cx - x)), [...o.tris]); vsel.clear(); afterEdit('Malha espelhada (a imagem continua igual; os pontos ficaram simétricos).' + glueMsg()); }
function dupPiece(o) { snap(); const c = structuredClone(o); c.id = 'm-' + uid(); c.name = o.name + ' (cópia)'; c.z = o.z + 1; delete c.hit; M.meshes.push(c); sel = [c.id]; afterEdit('Peça duplicada (mesma imagem, malha e chaves).'); }
function smoothMesh() {
  const o = prim(); if (!isMesh(o)) return toast('Escolha uma peça com imagem.'); const n = o.verts.length / 2, nb = Array.from({ length: n }, () => new Set()), t = o.tris, tex = texOf(o);
  for (let i = 0; i < t.length; i += 3) for (const [a, b] of [[t[i], t[i + 1]], [t[i + 1], t[i + 2]], [t[i + 2], t[i]]]) { nb[a].add(b); nb[b].add(a); }
  const edge = A.boundaryVerts(o), idx = (vsel.size ? [...vsel] : [...Array(n).keys()]).filter((i) => !edge.has(i)); if (!idx.length) return toast('Nada para suavizar (as bordas ficam como estão).');
  snap(); const v = [...o.verts], uv = [...o.uv];
  for (const i of idx) { let x = 0, y = 0; for (const j of nb[i]) { x += o.verts[j * 2]; y += o.verts[j * 2 + 1]; } const k = nb[i].size || 1, dx = (x / k - o.verts[i * 2]) * 0.5, dy = (y / k - o.verts[i * 2 + 1]) * 0.5; v[i * 2] += dx; v[i * 2 + 1] += dy; uv[i * 2] += dx / tex.w; uv[i * 2 + 1] += dy / tex.h; }
  o.verts = v; o.uv = uv; o.custom = true; afterEdit(`${idx.length} ponto(s) suavizados (bordas protegidas).`);
}
// ====================== Opacidade global e por parâmetro, troca de imagem e aparências ======================
let opP = null;
function opacityBlock(o) {
  const box = el('div', {}), pct = (v) => Math.round(v * 100) + '%', pid = opP && P(opP) ? opP : activeP()?.id || Object.keys(o.opk || {})[0] || 'ParamAngleX', p = P(pid) || M.params[0];
  box.append(slider('Opacidade global', o.opacity ?? 1, 0, 1, 0.01, (v) => { o.opacity = v; }, pct));
  const d = el('details', { css: 'margin-top:6px', open: !!Object.keys(o.opk || {}).length || opacityBlock.open, ontoggle: () => { opacityBlock.open = d.open; } }, el('summary', { css: 'font-weight:800;font-size:13px' }, 'Opacidade por parâmetro' + (Object.keys(o.opk || {}).length ? ` (${Object.keys(o.opk).length})` : '')),
    el('p', { className: 'soft', css: 'font-size:12px;margin:4px 0' }, 'Aparece e some conforme o movimento. Multiplica a opacidade global: 50% aqui com 50% lá dá 25%.'),
    ...Object.entries(o.opk || {}).map(([id, k]) => el('div', { className: 'box', css: 'margin:6px 0;padding:8px' }, el('div', { className: 'row' }, el('b', { css: 'flex:1;font-size:13px' }, P(id)?.name || id), el('button', { pressed: k.smooth !== false, label: 'Transição suave entre os pontos', onclick: () => { snap(); k.smooth = k.smooth === false; right(); changed(); } }, 'Suave'), el('button', { label: 'Tirar a ligação', onclick: () => { snap(); delete o.opk[id]; if (!Object.keys(o.opk).length) delete o.opk; right(); changed(); } }, '×')),
      ...k.at.map((a, i) => el('div', { className: 'setrow', css: 'grid-template-columns:74px 1fr 34px' }, el('button', { label: 'Ir para este valor', onclick: () => { values[id] = a; stamp++; right(); } }, num(a)), slider('', k.v[i], 0, 1, 0.01, (v) => { k.v[i] = v; }, pct), el('button', { label: 'Tirar ponto', onclick: () => { snap(); k.at.splice(i, 1); k.v.splice(i, 1); if (!k.at.length) delete o.opk[id]; right(); changed(); } }, '×'))))),
    el('div', { className: 'setrow', css: 'grid-template-columns:1fr 70px;margin-top:6px' }, select(paramOpts().filter(([id]) => !P(id)?.exp), p.id, (v) => { opP = v; right(); }), el('output', { css: 'font-weight:800;text-align:right' }, num(curV(p)))),
    el('div', { className: 'row', css: 'margin-top:6px;flex-wrap:wrap' }, ...[0, 0.25, 0.5, 0.75, 1].map((v) => el('button', { label: `Gravar ${pct(v)} em ${p.name} = ${num(curV(p))}`, onclick: () => { snap(); for (const x of selObjs()) setOpacityKey(x, p.id, +curV(p).toFixed(4), v); opP = p.id; right(); changed(); } }, '◆ ' + pct(v)))));
  box.append(d); return box;
}
// Troca a imagem de uma peça mantendo posição, deformadores, chaves e física: a malha nova recebe as formas da antiga.
function swapImage(o) {
  const inp = el('input', { type: 'file', accept: 'image/*' }); inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return; const b = busy('Trocando a imagem…');
    try {
      const bmp = await S.bitmapOf(f), t0 = texOf(o), src = document.createElement('canvas'); src.width = bmp.width; src.height = bmp.height; src.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0); bmp.close();
      const tr = S.trim(src); if (!tr) throw new Error('Essa imagem está vazia.'); const c = tr.c, W = c.width, Hh = c.height, mask = alphaMask(c.getContext('2d').getImageData(0, 0, W, Hh));
      const mesh = autoMesh(mask, S.meshStep(W, Hh)), F = uvFrame(o), k = Math.min(t0.w / W, t0.h / Hh), w = W * k, h = Hh * k;
      const rest = []; for (let i = 0; i < mesh.verts.length; i += 2) rest.push(...F(0.5 + ((mesh.verts[i] / W - 0.5) * w) / t0.w, 0.5 + ((mesh.verts[i + 1] / Hh - 0.5) * h) / t0.h)); // encaixa no lugar da imagem antiga, com a posição e o giro atuais da peça
      const t = { id: 't-' + uid(), name: f.name.replace(/\.[^.]+$/, ''), x: t0.x + (t0.w - w) / 2, y: t0.y + (t0.h - h) / 2, w, h }, blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
      await db.put('media', { id: S.texKey(M.id, t.id), blob, name: t.name }); const td = await S.decode(blob); R.setTexture(t.id, td); td.close();
      snap(); M.textures = [...M.textures, t]; const uv = mesh.verts.map((v, i) => v / (i % 2 ? Hh : W)); setGeometry(o, rest, mesh.tris); o.uv = uv; o.tex = t.id; delete o.custom; vsel.clear(); b.done(); afterEdit('Imagem trocada. As chaves e a física continuam.' + glueMsg());
    } catch (e) { console.error(e); b.done(); toast(e.message || 'Não consegui abrir a imagem.', 5000); }
  }; inp.click();
}
// Peças importadas por versões antigas podiam perder a borda direita e a de baixo. Refaz só a malha que deixa desenho
// de fora, mantendo posição, chaves e pesos.
async function fixEdges() {
  const b = busy('Procurando bordas cortadas…'), todo = [];
  try {
    for (const o of M.meshes) {
      if (o.path || o.custom) continue; const t = texOf(o), r = t && await db.get('media', S.texKey(M.id, t.id)); if (!r) continue;
      const bmp = await createImageBitmap(r.blob), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0); bmp.close();
      const m = alphaMask(g.getImageData(0, 0, c.width, c.height)); if (uncovered(m, o.uv.map((v, i) => v * (i % 2 ? m.h : m.w)), o.tris) > 8) todo.push([o, m]); await new Promise((ok) => setTimeout(ok));
    }
    if (!todo.length) return toast('Nenhuma borda cortada. Malhas personalizadas não são verificadas.', 4000);
    snap(); for (const [o, m] of todo) { const F = uvFrame(o), a = autoMesh(m, S.meshStep(m.w, m.h)), v = []; for (let i = 0; i < a.verts.length; i += 2) v.push(...F(a.verts[i] / m.w, a.verts[i + 1] / m.h)); setGeometry(o, v, a.tris); o.uv = a.verts.map((x, i) => x / (i % 2 ? m.h : m.w)); delete o.custom; }
    R.prune([]); afterEdit(`Bordas recuperadas em ${todo.length} peça(s): ${todo.map(([o]) => o.name).join(', ').slice(0, 80)}.`);
  } catch (e) { console.error(e); toast(e.message || 'Não consegui verificar as bordas.', 5000); } finally { b.done(); }
}
// Onde cada ponto da imagem (u, v de 0 a 1) cai na forma de repouso: melhor encaixe plano pelos vértices atuais.
function uvFrame(o) {
  const n = o.uv.length / 2, A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], X = [0, 0, 0], Y = [0, 0, 0];
  for (let i = 0; i < n; i++) { const q = [o.uv[i * 2], o.uv[i * 2 + 1], 1]; for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) A[a][b] += q[a] * q[b]; X[a] += q[a] * o.verts[i * 2]; Y[a] += q[a] * o.verts[i * 2 + 1]; } }
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(A);
  if (Math.abs(D) < 1e-9) { const b = bboxOf(o.verts); return (u, v) => [b.x0 + u * b.w, b.y0 + v * b.h]; }
  const sol = (R) => [0, 1, 2].map((c) => det(A.map((l, i) => l.map((x, j) => (j === c ? R[i] : x)))) / D), x = sol(X), y = sol(Y);
  return (u, v) => [x[0] * u + x[1] * v + x[2], y[0] * u + y[1] * v + y[2]];
}
const overCount = (o) => (o ? Object.values(o).reduce((n, r) => n + Object.keys(r.set || {}).length + (r.add || []).length + (r.del || []).length, 0) : 0);
function wearLook(id) { (M.present ||= {}).look = id; rebuild(); right(); changed(); }
async function askName(title, v = '') { const n = await ask(title, (c) => { const i = el('input', { type: 'text', value: v, onkeydown: (e) => e.key === 'Enter' && c(i.value) }); setTimeout(() => i.focus()); return [field('Nome', i), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(i.value) }, 'Pronto'), el('button', { onclick: () => c() }, 'Cancelar'))]; }); return n?.trim().slice(0, 30); }
function editLook(l) { rt.expr.clear(); if (!enterCtx('look', l.id)) return; mode = 'model'; tool = 'sel'; $('#area').className = ''; ui(); toast('Esconda, troque, mova ou acrescente peças. Toque em Concluir quando terminar.', 5000); }
function looksBlock() {
  const cur = activeLook(M);
  return [el('h3', { css: 'margin-top:16px' }, 'Aparências', el('button', { onclick: async () => { const n = await askName('Nova aparência'); if (!n) return; snap(); const l = { id: 'l-' + uid(), name: n, icon: '👗' }; M.looks.push(l); (M.present ||= {}).look = l.id; changed(); editLook(l); } }, icon('plus'), 'Nova')),
    el('p', { className: 'soft', css: 'font-size:12.5px' }, 'Roupas, penteados, chifres e acessórios trocáveis. Cada aparência guarda só o que muda e usa o mesmo rig.'),
    el('div', { className: 'exps' }, el('button', { pressed: !cur, onclick: () => wearLook(null) }, 'Original'), ...M.looks.map((l) => el('button', { pressed: l === cur, onclick: () => wearLook(l.id) }, el('span', { className: 'ic' }, l.icon || '👗'), l.name))),
    cur && el('div', { className: 'row', css: 'margin-top:8px' }, el('button', { className: 'primary', onclick: () => editLook(cur) }, 'Editar'), el('button', { onclick: async () => { const n = await askName('Nome da aparência', cur.name); if (n) { snap(); cur.name = n; right(); changed(); } } }, 'Renomear'), el('button', { onclick: () => { snap(); const c = structuredClone(cur); c.id = 'l-' + uid(); c.name += ' (cópia)'; M.looks.push(c); wearLook(c.id); } }, icon('copy'), 'Duplicar'),
      el('button', { className: 'danger', label: 'Apagar', onclick: async () => { if (await confirmBox('Apagar ' + cur.name + '?', 'A personagem original não muda. Dá para desfazer.')) { snap(); M.looks = M.looks.filter((x) => x !== cur); wearLook(null); } } }, icon('trash')))];
}
// Leitura para testes automáticos (não altera nada).
Object.defineProperty(window, '__rig', { value: { model: () => M, item: (id) => item(id), view: () => ({ ...view }), values: () => ({ ...values }), sel: () => [...sel], doc: () => docOf(), list: () => list.map((x) => ({ id: x.mesh.id, op: x.op, z: x.z, pts: [...x.pts] })), hist: () => [undoL.length, redoL.length] } });
