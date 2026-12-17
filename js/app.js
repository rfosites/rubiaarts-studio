import { db, uid, persistStorage } from './db.js';
import { settings, saveSettings, resetSettings } from './settings.js';
import * as cam from './tracker.js';
import * as mic from './audio.js';
import { Character, SLOTS, OPTIONS, COLORS, PRESETS, DEFAULT_CONFIG, NEUTRAL, randomConfig, portrait } from './character.js';
import { Live2DAvatar, readModelFiles } from './live2d.js';
import { RigAvatar } from './rig/runtime.js';
import { SCENES, BG_COLORS, FORMATS, sizeFor, drawBackground, sceneThumb, drawCharacter, burst, drawParticles } from './stage.js';
import { canRecord, recording, elapsed, prepareRecording, startRecording, stopRecording } from './recorder.js';
import { openPaint } from './paint.js';

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'pressed') e.setAttribute('aria-pressed', !!v); else if (k === 'label') e.setAttribute('aria-label', v); else if (k === 'css') e.style.cssText = v; else e[k] = v;
  }
  e.append(...kids.filter((k) => k != null && k !== false)); return e;
}
let toastT;
function toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }

const canvas = $('#stage'), ctx = canvas.getContext('2d');
let avatar = null, panel = null, editTab = 'cabelo', photo = null, emotion = null, emoUntil = 0, emo = 0, counting = false, micOff = false, loading = 0;
const isChar = () => avatar?.rec.type === 'char';

// ---------- personagem ----------
async function useAvatar(rec, quiet) {
  const ticket = ++loading;
  const next = rec.type === 'live2d' ? new Live2DAvatar(rec) : rec.type === 'rig' ? new RigAvatar(rec) : new Character(rec);
  if (rec.type !== 'char') toast('Abrindo o modelo…', 20000);
  try { await next.load(); } catch (e) { console.error(e); next.destroy?.(); toast('Não consegui abrir essa personagem. ' + (e.message || ''), 6000); return false; }
  if (ticket !== loading) { next.destroy?.(); return false; }
  avatar?.destroy?.(); avatar = next;
  rec.view ??= { x: 0, y: 0, scale: 1 };
  settings.lastAvatar = rec.id; saveSettings();
  if (rec.type === 'rig') toast(rec.name + ' está pronta!');
  if (rec.type === 'live2d') {
    toast(rec.name + ' está pronta!');
    if (!rec.thumb) { avatar.update(0.016, { ...NEUTRAL }); avatar.update(0.016, { ...NEUTRAL }); rec.thumb = live2dThumb(); await db.put('avatars', rec); }
  }
  renderEmotions(); if (!quiet) renderPanel();
  return true;
}
function live2dThumb() {
  const a = document.createElement('canvas'); a.width = 400; a.height = 500; avatar.draw(a.getContext('2d'), 400, 500, { x: 0, y: 0, scale: 1 });
  const c = document.createElement('canvas'); c.width = c.height = 160; c.getContext('2d').drawImage(a, 50, 0, 300, 300, 0, 0, 160, 160); return c.toDataURL('image/png');
}
let saveT;
function saveAvatar(now) {
  clearTimeout(saveT); const av = avatar;
  const run = async () => {
    if (av.rec.type === 'char') av.rec.thumb = portrait(av).toDataURL('image/png');
    if (av.rec.type === 'rig') { const cur = await db.get('avatars', av.rec.id).catch(() => null); if (cur && (cur.updated || 0) > (av.rec.updated || 0)) { cur.view = av.rec.view; return db.put('avatars', cur).catch((e) => console.error(e)); } }
    try { await db.put('avatars', av.rec); } catch (e) { console.error(e); toast('O tablet está sem espaço para salvar.'); }
  };
  if (now) return run(); saveT = setTimeout(run, 500);
}
const newChar = (name, config) => { const rec = { id: uid(), type: 'char', name, config: { ...config, acc: [...config.acc] }, layers: {}, hidden: {}, base: true, created: Date.now(), view: { x: 0, y: 0, scale: 1 } }; rec.thumb = portrait(new Character(rec)).toDataURL('image/png'); return rec; };

async function importModel(files) {
  if (!files.length) return;
  toast('Lendo o modelo…', 20000);
  try {
    const m = await readModelFiles(files);
    const rec = { id: uid(), type: 'live2d', created: Date.now(), ...m };
    if (await useAvatar(rec, true)) { await db.put('avatars', rec); renderPanel(); }
  } catch (e) { console.error(e); toast(e.message || 'Não consegui ler esse arquivo.', 8000); }
}

// ---------- emoções ----------
const EMOTIONS = [['feliz', 'Feliz'], ['amor', 'Amor'], ['surpresa', 'Surpresa'], ['piscadinha', 'Piscadinha'], ['vergonha', 'Vergonha'], ['triste', 'Triste'], ['brava', 'Brava']];
let exEdit = false;
const isRig = () => avatar?.rec.type === 'rig' && avatar.list_;
function renderEmotions() {
  const face = isChar() ? avatar : new Character({ config: DEFAULT_CONFIG });
  const drawn = EMOTIONS.map(([id, name]) => {
    const keep = face.p; const c = document.createElement('canvas'); c.width = 116; c.height = 100;
    const g = c.getContext('2d'); g.scale(0.235, 0.235); g.translate(-253, -375); face.p = { ...NEUTRAL, emotion: id, emo: 1 }; face.draw(g); face.p = keep;
    return el('button', { onclick: () => react(id), pressed: false }, c, name);
  });
  if (isRig()) return $('#emotions').replaceChildren(...rigExpressionButtons(), ...(avatar.rec.present?.drawn ? drawn : []));
  $('#emotions').replaceChildren(...drawn, ...(avatar?.expressions || []).map((n) => el('button', { onclick: () => avatar.expression(n), css: 'min-height:40px' }, n)),
  ...(avatar?.expressions?.length ? [el('button', { onclick: () => avatar.clearExpression(), css: 'min-height:40px' }, 'Normal')] : []),
  ...(avatar?.motions || []).slice(0, 20).map((m) => el('button', { onclick: () => avatar.motion(m), css: 'min-height:40px;word-break:break-all' }, m.name.slice(-12))));
}
// Expressões do rig: as mesmas do editor de Rigging (mesmo registro no banco), na ordem e visibilidade da apresentação.
function rigExpressionButtons() {
  const rec = avatar.rec, P = (rec.present ||= {}), list = avatar.list_(exEdit), hidden = new Set(P.hidden || []);
  const btn = (e, i) => {
    const b = el('button', { className: 'expr', pressed: avatar.isOn(e), css: `min-height:58px;${hidden.has(e.id) ? 'opacity:.45' : ''}`, label: e.name + (e.key ? ` (tecla ${e.key})` : ''),
      onclick: () => (exEdit ? editExpression(e) : (avatar.toggleExpr(e), syncPressed())) },
    el('b', { css: 'font-size:26px;line-height:1.2' }, e.icon || '🙂'), el('span', { css: 'padding:0 3px;overflow-wrap:anywhere' }, e.name), e.key ? el('small', { css: 'opacity:.6' }, e.key) : null); b.dataset.id = e.id;
    if (!exEdit) return b;
    const mv = (d) => { const ids = avatar.list_(true).map((x) => x.id), j = ids.indexOf(e.id), k = j + d; if (k < 0 || k >= ids.length) return; [ids[j], ids[k]] = [ids[k], ids[j]]; P.order = ids; savePresent(); };
    const hide = () => { P.hidden = hidden.has(e.id) ? [...hidden].filter((x) => x !== e.id) : [...hidden, e.id]; savePresent(); };
    return el('div', { css: 'display:flex;flex-direction:column;gap:2px;flex:none' }, b, el('div', { css: 'display:flex;gap:2px' },
      el('button', { label: 'Subir', onclick: () => mv(-1), disabled: i === 0, css: 'width:24px;height:28px;padding:0;font-size:12px' }, '↑'),
      el('button', { label: 'Descer', onclick: () => mv(1), disabled: i === list.length - 1, css: 'width:24px;height:28px;padding:0;font-size:12px' }, '↓'),
      el('button', { label: hidden.has(e.id) ? 'Mostrar na lista' : 'Esconder da lista (não apaga do rig)', onclick: hide, css: 'width:24px;height:28px;padding:0;font-size:12px' }, hidden.has(e.id) ? '🙈' : '👁')));
  };
  if (!rec.expressions.length) return [el('p', { css: 'font-size:11px;width:76px;text-align:center' }, 'Crie expressões no Rigging e elas aparecem aqui.')];
  return [...list.map(btn), el('button', { className: 'expr-neutral', css: 'min-height:44px', onclick: () => { avatar.clearExpression(); syncPressed(); } }, el('b', { css: 'font-size:22px' }, '😐'), 'Neutro'),
    el('button', { css: 'min-height:40px', pressed: exEdit, onclick: () => { exEdit = !exEdit; renderEmotions(); } }, exEdit ? '✓ Pronto' : '✎ Editar'),
    exEdit ? el('button', { css: 'min-height:40px', onclick: presentSettings }, '⚙ Mistura') : null,
    ...(rec.looks?.length ? [{ id: null, name: 'Original', icon: '🙂' }, ...rec.looks].map((l) => el('button', { pressed: (P.look || null) === l.id, label: 'Aparência: ' + l.name, onclick: () => { avatar.wear(l.id); savePresent(); } }, (l.icon || '👗') + ' ' + l.name)) : [])].filter(Boolean);
}
function syncPressed() { if (!isRig()) return; for (const b of $('#emotions').querySelectorAll('button.expr')) { const e = avatar.rec.expressions.find((x) => x.id === b.dataset.id); if (e) b.setAttribute('aria-pressed', avatar.isOn(e)); } }
setInterval(syncPressed, 250); // expressões com duração desligam sozinhas
const rigSync = 'BroadcastChannel' in self ? new BroadcastChannel('kemono-rig') : null;
async function savePresent(redraw = true) {
  let rec = avatar.rec; const cur = await db.get('avatars', rec.id).catch(() => null);
  if (cur && (cur.updated || 0) > (rec.updated || 0)) { // o Rigging salvou depois: junta sem perder o trabalho de lá
    cur.present = rec.present; cur.view = rec.view; for (const e of rec.expressions) { const x = cur.expressions.find((y) => y.id === e.id); if (x) for (const k of ['name', 'icon', 'intensity', 'fadeIn', 'fadeOut', 'ease', 'key', 'hold', 'track']) x[k] = e[k]; }
    if (avatar.sameArt(cur)) avatar.swap(cur); rec = cur;
  }
  rec.updated = Date.now();
  try { await db.put('avatars', rec); } catch (e) { console.error(e); toast('O tablet está sem espaço para salvar.'); }
  rigSync?.postMessage({ from: 'studio', id: rec.id, expressions: rec.expressions.map(({ id, name, icon, intensity, fadeIn, fadeOut, ease, key, hold, priority, track }) => ({ id, name, icon, intensity, fadeIn, fadeOut, ease, key, hold, priority, track })), present: rec.present });
  if (redraw) renderEmotions();
}
// Mudou no editor de Rigging (outra aba ou ao voltar para cá): pega o registro novo do banco.
async function pullRig(id) {
  if (!isRig() || (id && id !== avatar.rec.id)) return; const rec = await db.get('avatars', avatar.rec.id); if (!rec || (rec.updated || 0) <= (avatar.rec.updated || 0)) return;
  rec.view = avatar.rec.view; if (avatar.sameArt(rec)) { avatar.swap(rec); renderEmotions(); } else useAvatar(rec, true);
}
rigSync?.addEventListener('message', (m) => m.data?.from === 'rig' && pullRig(m.data.id));
addEventListener('focus', () => pullRig()); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && pullRig());
// Teclas de atalho das expressões
addEventListener('keydown', (k) => {
  if (!isRig() || k.ctrlKey || k.metaKey || k.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
  const key = k.key.length === 1 ? k.key.toLowerCase() : k.key;
  if (avatar.rec.present?.neutralKey && key === avatar.rec.present.neutralKey) { avatar.clearExpression(); syncPressed(); return k.preventDefault(); }
  const e = avatar.list_(false).find((x) => x.key && x.key === key); if (e) { k.preventDefault(); avatar.toggleExpr(e); syncPressed(); }
});
const EXP_EASES = { suave: 'Suave', linear: 'Constante', entra: 'Começa devagar', sai: 'Termina devagar', elastica: 'Elástica' };
const TRACKS = { cabeca: 'Cabeça e corpo', olhos: 'Olhos (abrir e piscar)', olhar: 'Olhar (pupilas)', sobrancelhas: 'Sobrancelhas', boca: 'Boca' };
async function editExpression(e) {
  const num = (k, lab, min, max, step, unit = '') => { const i = el('input', { type: 'range', min, max, step, value: e[k] ?? 0 }), o = el('output', {}, (+i.value).toFixed(2) + unit); i.oninput = () => { e[k] = +i.value; o.textContent = (+i.value).toFixed(2) + unit; }; return el('label', { className: 'set' }, lab, i, o); };
  const name = el('input', { type: 'text', value: e.name, oninput: () => { if (name.value.trim()) e.name = name.value.trim(); } });
  const ico = el('input', { type: 'text', value: e.icon || '', maxLength: 4, css: 'width:70px;font-size:22px;text-align:center', oninput: () => { e.icon = ico.value.trim() || '🙂'; } });
  const keyB = el('button', { onclick: () => { keyB.textContent = 'Aperte uma tecla…'; const f = (k) => { k.preventDefault(); k.stopPropagation(); removeEventListener('keydown', f, true); if (k.key === 'Escape') { keyB.textContent = e.key || 'Nenhuma'; return; } if (k.key === 'Backspace' || k.key === 'Delete') e.key = ''; else { const key = k.key.length === 1 ? k.key.toLowerCase() : k.key; for (const x of avatar.rec.expressions) if (x !== e && x.key === key) x.key = ''; e.key = key; } keyB.textContent = e.key || 'Nenhuma'; }; addEventListener('keydown', f, true); } }, e.key || 'Nenhuma');
  const ease = el('select', { onchange: () => { e.ease = ease.value; } }, ...Object.entries(EXP_EASES).map(([k, v]) => el('option', { value: k, selected: (e.ease || 'suave') === k }, v)));
  const tr = Object.entries(TRACKS).map(([k, v]) => el('label', { className: 'set' }, v, el('input', { type: 'checkbox', checked: (e.track || []).includes(k), onchange: (ev) => { e.track = ev.target.checked ? [...new Set([...(e.track || []), k])] : (e.track || []).filter((x) => x !== k); } })));
  await ask('Expressão: ' + e.name, (c) => [
    el('p', { css: 'font-size:13px;opacity:.75' }, 'Estes ajustes ficam no próprio modelo: o Rigging vê as mesmas mudanças.'),
    el('label', { className: 'set' }, 'Nome', name), el('label', { className: 'set' }, 'Ícone (emoji)', ico),
    num('intensity', 'Intensidade', 0, 1.5, 0.05), num('fadeIn', 'Entrada (s)', 0, 3, 0.05), num('fadeOut', 'Saída (s)', 0, 3, 0.05), num('hold', 'Duração (s, 0 = fica ligada)', 0, 20, 0.5),
    el('label', { className: 'set' }, 'Transição', ease), el('label', { className: 'set' }, 'Tecla de atalho', keyB),
    el('h3', {}, 'Com a câmera ligada, continuam seguindo o rosto:'), ...tr,
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Pronto'))]);
  savePresent();
}
async function presentSettings() {
  const P = avatar.rec.present ||= {};
  const k = el('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: P.exprK ?? 1 }), ko = el('output', {}, (+k.value).toFixed(2)); k.oninput = () => { P.exprK = +k.value; ko.textContent = (+k.value).toFixed(2); };
  const nk = el('button', { onclick: () => { nk.textContent = 'Aperte uma tecla…'; const f = (ev) => { ev.preventDefault(); ev.stopPropagation(); removeEventListener('keydown', f, true); P.neutralKey = ev.key === 'Escape' || ev.key === 'Backspace' ? '' : ev.key.length === 1 ? ev.key.toLowerCase() : ev.key; nk.textContent = P.neutralKey || 'Nenhuma'; }; addEventListener('keydown', f, true); } }, P.neutralKey || 'Nenhuma');
  await ask('Expressões na apresentação', (c) => [
    el('label', { className: 'set' }, 'Força de todas as expressões', k, ko),
    el('label', { className: 'set' }, 'Uma de cada vez (ligar uma desliga as outras)', el('input', { type: 'checkbox', checked: !!P.single, onchange: (ev) => { P.single = ev.target.checked; } })),
    el('label', { className: 'set' }, 'Mostrar também as reações desenhadas', el('input', { type: 'checkbox', checked: !!P.drawn, onchange: (ev) => { P.drawn = ev.target.checked; } })),
    el('label', { className: 'set' }, 'Tecla do Neutro', nk),
    el('p', { css: 'font-size:13px;opacity:.75' }, 'Sem "uma de cada vez", você pode ligar várias juntas e elas se combinam. Parâmetros marcados como "câmera" ou "manual" no Rigging seguem essa prioridade.'),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Pronto'))]);
  savePresent();
}
function react(id) { emotion = id; emo = 0; emoUntil = performance.now() + 3200; burst(id); }

// ---------- pose: câmera, voz ou parada ----------
const show = { ...NEUTRAL };
let touch = null, blinkAt = 2, blinkT = 9, clock = 0;
function nextPose(dt) {
  clock += dt;
  const live = cam.getStatus() === 'on' && cam.pose.present;
  let t;
  if (live) t = cam.pose;
  else {
    blinkT += dt; if (clock > blinkAt) { blinkT = 0; blinkAt = clock + 2 + Math.random() * 3.5; }
    const open = settings.autoBlink && blinkT < 0.2 ? Math.abs(blinkT - 0.1) / 0.1 : 1;
    const look = settings.followTouch && touch;
    t = { yaw: look ? touch.x * 26 : Math.sin(clock * 0.6) * 5, pitch: look ? -touch.y * 20 : Math.sin(clock * 0.43) * 3, roll: look ? touch.x * 4 : Math.sin(clock * 0.5) * 3, x: 0, y: 0, eyeL: open, eyeR: open, mouth: 0, smile: 0.35, browL: 0, browR: 0, gazeX: look ? touch.x : 0, gazeY: look ? -touch.y : 0, tongue: 0 };
  }
  const voice = settings.voiceMouth && !avatar?.lips ? mic.voiceLevel(settings.voiceSens) : 0; show.voice = settings.voiceMouth && avatar?.lips ? mic.voiceReader() : null; show.sens = settings.voiceSens;
  const slow = 1 - Math.exp(-dt * (live ? 24 : 7)), fast = 1 - Math.exp(-dt * 45);
  for (const k of ['yaw', 'pitch', 'roll', 'x', 'y', 'smile', 'browL', 'browR', 'gazeX', 'gazeY']) show[k] += (t[k] - show[k]) * slow;
  show.eyeL += (t.eyeL - show.eyeL) * fast; show.eyeR += (t.eyeR - show.eyeR) * fast;
  show.mouth += (Math.max(t.mouth, voice) - show.mouth) * fast; show.tongue = t.tongue;
  if (emotion) {
    const on = performance.now() < emoUntil; emo = clamp(emo + (on ? dt * 6 : -dt * 5), 0, 1);
    if (!on && emo === 0) emotion = null;
  }
  show.emotion = emotion; show.emo = emo; show.cam = live;
  return { ...show };
}

// ---------- desenho ----------
let last = performance.now(), time = 0, failed = false;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0.001, 0.1); last = now;
  if (!$('#paint').hidden) return;
  time += dt;
  const { width: w, height: h } = canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
  drawBackground(ctx, w, h, settings.background, time, photo);
  if (avatar) {
    try {
      avatar.update(dt, nextPose(dt));
      if (isChar()) drawCharacter(ctx, w, h, avatar, avatar.rec.view); else avatar.draw(ctx, w, h, avatar.rec.view);
      failed = false;
    } catch (e) { ctx.setTransform(1, 0, 0, 1, 0, 0); if (!failed) console.error(e); failed = true; }
  }
  drawParticles(ctx, w, h, dt);
  if (recording()) { const s = Math.floor(elapsed()); $('#timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  $('#mic-level').style.transform = `scaleX(${mic.micOn() ? mic.voiceLevel(settings.voiceSens) : 0})`;
  $('#status').hidden = !statusText(); if (statusText() && $('#status').textContent !== statusText()) $('#status').textContent = statusText();
}
let lost = 0;
function statusText() {
  const s = cam.getStatus();
  if (s === 'loading') return 'Ligando a câmera…';
  if (s !== 'on') return '';
  if (cam.pose.present) { lost = performance.now(); return ''; }
  return performance.now() - lost > 1200 ? 'Não estou vendo seu rosto' : '';
}

function layout() {
  const a = $('#stage-area').getBoundingClientRect(), r = canvas.width / canvas.height, b = document.body.classList.contains('clean') ? 0 : 6;
  let w = a.width - b, h = w / r; if (h > a.height - b) { h = a.height - b; w = h * r; }
  $('#stage-box').style.cssText = `width:${Math.floor(w) + b}px;height:${Math.floor(h) + b}px`;
}
function resize() {
  if (recording()) return;
  const [w, h] = sizeFor(settings.format, settings.quality);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  layout();
}
new ResizeObserver(layout).observe($('#stage-area'));

// ---------- toque no palco ----------
const pts = new Map(); let grab = null;
const at = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
const mid = () => { const l = [...pts.values()]; return l.length < 2 ? { ...l[0], d: 0 } : { x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2, d: Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) }; };
canvas.onpointerdown = (e) => {
  if (document.body.classList.contains('clean')) return cleanScreen(false);
  canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, at(e)); grab = avatar && { ...mid(), v: { ...avatar.rec.view } }; canvas.onpointermove(e);
};
canvas.onpointermove = (e) => {
  if (!pts.has(e.pointerId) || !avatar) return; pts.set(e.pointerId, at(e));
  const m = mid(), v = avatar.rec.view;
  if (pts.size === 1 && cam.getStatus() !== 'on') { touch = { x: clamp((m.x - 0.5) * 2, -1, 1), y: clamp((m.y - 0.38) * 2, -1, 1) }; return; }
  touch = null;
  v.x = clamp(grab.v.x + m.x - grab.x, -0.8, 0.8); v.y = clamp(grab.v.y + m.y - grab.y, -0.9, 0.9);
  if (m.d && grab.d) v.scale = clamp(grab.v.scale * m.d / grab.d, 0.35, 4);
};
canvas.onpointerup = canvas.onpointercancel = (e) => { if (!pts.delete(e.pointerId)) return; if (pts.size) grab = { ...mid(), v: { ...avatar.rec.view } }; else { touch = null; saveAvatar(); } };
canvas.addEventListener('wheel', (e) => { e.preventDefault(); const v = avatar.rec.view; v.scale = clamp(v.scale * (e.deltaY < 0 ? 1.07 : 0.93), 0.35, 4); saveAvatar(); }, { passive: false });

// ---------- câmera e microfone ----------
async function toggleCam() { if (cam.getStatus() === 'on') cam.stopCamera(); else { lost = performance.now(); await cam.startCamera(); } }
cam.onStatus((s, msg) => {
  $('#b-cam').setAttribute('aria-pressed', s === 'on' || s === 'loading'); $('#calib').hidden = s !== 'on';
  if (s === 'denied') toast('A câmera está bloqueada. Toque no cadeado ao lado do endereço e permita a câmera.', 7000);
  if (s === 'error') toast('A câmera não ligou. ' + (msg || ''), 6000);
  preview(); wake();
});
function preview() {
  $('#stage-box video')?.remove(); const v = cam.getVideo();
  if (settings.showCamera && cam.getStatus() === 'on' && v) { v.className = settings.mirror ? 'mirror' : ''; $('#stage-box').append(v); v.play().catch(() => {}); }
}
async function toggleMic(on = !mic.micOn()) {
  if (on) { if (!await mic.startMic()) toast('O microfone está bloqueado. Permita o microfone no cadeado ao lado do endereço.', 6000); } else mic.stopMic();
  micOff = !on; $('#b-mic').setAttribute('aria-pressed', mic.micOn());
}
let lock = null;
async function wake() { // não deixa a tela apagar durante o uso
  const need = cam.getStatus() === 'on' || recording();
  try { if (need && !lock) { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } else if (!need && lock) await lock.release(); } catch { /* sem suporte */ }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (recording()) { stopRecording(); } } else wake(); });

// ---------- gravar ----------
async function toggleRec() {
  if (recording()) return stopRecording();
  if (counting) return;
  if (!canRecord()) return toast('Este navegador não grava vídeo. Abra pelo Chrome.');
  counting = true;
  try {
    if (!mic.micOn() && !micOff) await toggleMic(true);
    const ready = prepareRecording(canvas, mic.micStream()); ready.catch(() => {});
    if (settings.countdown) { for (const n of [3, 2, 1]) { $('#count').textContent = n; $('#count').hidden = false; await new Promise((r) => setTimeout(r, 800)); } $('#count').textContent = '…'; }
    await ready; $('#count').hidden = true;
    startRecording(canvas, mic.micStream(), {
      onDone: saveVideo,
      onError: () => { recUI(); wake(); toast('O vídeo saiu sem imagem e não foi salvo. Tente gravar de novo.', 7000); },
    });
    recUI(); wake();
  } catch (e) { console.error(e); toast('Não consegui começar a gravar.'); } finally { counting = false; $('#count').hidden = true; }
}
function recUI() { const on = recording(); $('#b-rec').classList.toggle('on', on); $('#b-rec').setAttribute('aria-label', on ? 'Parar gravação' : 'Gravar vídeo'); $('#timer').hidden = !on; if (!on) resize(); }
async function saveVideo({ blob, mime, duration }) {
  recUI(); wake();
  const c = document.createElement('canvas'), k = 240 / Math.max(canvas.width, canvas.height); c.width = canvas.width * k; c.height = canvas.height * k; c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  const v = { id: uid(), blob, mime, duration, created: Date.now(), thumb: c.toDataURL('image/jpeg', 0.8) };
  try { await db.put('videos', v); toast('Vídeo salvo!'); } catch (e) { console.error(e); toast('Sem espaço para guardar no app. Use Baixar agora para não perder o vídeo.', 7000); }
  openVideo(v); if (panel === 'videos') renderPanel();
}
const stamp = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}h${z(d.getMinutes())}m${z(d.getSeconds())}`; };
import { download as save, isNative, ask } from './ui.js';
function download(blob, name) { save(blob, name); }
function openVideo(v) {
  const d = $('#player'), vid = d.querySelector('video'), name = `kemono-studio-${stamp(v.created)}.${v.mime.includes('mp4') ? 'mp4' : 'webm'}`, file = new File([v.blob], name, { type: v.mime });
  const url = vid.src = URL.createObjectURL(v.blob); const can = navigator.canShare?.({ files: [file] });
  $('#v-share').hidden = !can; $('#v-share').onclick = () => navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') toast('Não consegui compartilhar. Use Baixar.'); });
  $('#v-save').onclick = () => { download(v.blob, name); if (!isNative()) toast('O vídeo foi para a pasta Downloads.'); }; $('#v-close').onclick = () => d.close();
  d.onclose = () => { vid.pause(); vid.removeAttribute('src'); vid.load(); URL.revokeObjectURL(url); }; d.showModal();
}
function takePhoto() { canvas.toBlob((b) => { download(b, `kemono-studio-${stamp(Date.now())}.png`); if (!isNative()) toast('A foto foi para a pasta Downloads.'); }, 'image/png'); }
function cleanScreen(on) {
  document.body.classList.toggle('clean', on); layout();
  if (on) { document.documentElement.requestFullscreen?.().catch(() => {}); toast('Toque na tela para voltar.'); } else if (document.fullscreenElement) document.exitFullscreen();
}

// ---------- painéis ----------
const TITLES = { avatars: 'Personagens', edit: 'Criar personagem', bg: 'Fundo', videos: 'Meus vídeos', settings: 'Ajustes' };
function openPanel(p) { panel = panel === p ? null : p; renderPanel(true); }
async function renderPanel(top) {
  const cur = panel; $('#panel').hidden = !cur;
  document.querySelectorAll('[data-panel]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.panel === cur || (cur === 'edit' && b.dataset.panel === 'avatars')));
  if (!cur) return;
  const kids = await PANELS[cur](); if (panel !== cur) return;
  const body = $('#panel-body'), y = body.scrollTop; $('#panel-title').textContent = TITLES[cur]; body.replaceChildren(...kids.filter(Boolean)); body.scrollTop = top === true ? 0 : y;
}
const pickCard = (name, pic, pressed, onclick) => el('button', { className: 'pick', pressed, onclick }, pic, el('span', { className: 'name' }, name));
const swatches = (colors, value, set) => el('div', { className: 'swatches' }, ...colors.map((c) => el('button', { className: 'swatch', css: `--c:${c}`, pressed: c === value, label: 'Cor ' + c, onclick: () => set(c, true) })),
  el('input', { type: 'color', value: value || '#ffffff', label: 'Outra cor', oninput: (e) => set(e.target.value, false), onchange: (e) => set(e.target.value, true) }));

const PANELS = {
  async avatars() {
    const list = (await db.all('avatars')).sort((a, b) => a.created - b.created), cur = avatar?.rec;
    return [
      el('div', { className: 'grid' }, ...list.map((r) => pickCard(r.name, r.thumb ? el('img', { src: r.thumb, alt: '' }) : el('div', { className: 'ph' }, '?'), r.id === cur?.id, () => useAvatar(r)))),
      isChar() && el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => { panel = 'edit'; renderPanel(true); } }, 'Editar ' + cur.name)),
      cur?.type === 'live2d' && el('div', { className: 'row' }, el('button', { className: 'danger', onclick: removeAvatar }, 'Apagar ' + cur.name)),
      cur?.type === 'rig' && el('div', { className: 'row' }, el('a', { className: 'btn primary', href: 'rig.html?id=' + cur.id }, 'Editar ' + cur.name + ' no Rig')),
      el('h3', {}, 'Criar nova'),
      el('div', { className: 'row', css: 'margin-top:0' },
        el('button', { onclick: () => create('Nova personagem', DEFAULT_CONFIG) }, 'Começar do molde'), el('button', { onclick: () => create('Surpresa', randomConfig()) }, 'Sortear'),
        el('button', { onclick: () => create('Meu desenho', DEFAULT_CONFIG, true) }, 'Desenhar do zero')),
      el('h3', {}, 'Personagem rigada'), el('p', { css: 'margin-top:0' }, 'Monte uma personagem com a sua arte em camadas, com malhas, expressões e física.'), el('div', { className: 'row' }, el('a', { className: 'btn', href: 'rig.html' }, 'Abrir o Rig')),
      el('h3', {}, 'Modelo Live2D'), el('p', { css: 'margin-top:0' }, 'Traga o .zip do modelo (o que tem o arquivo .model3.json dentro).'),
      el('div', { className: 'row' }, el('button', { onclick: () => $('#f-model').click() }, 'Abrir .zip'), el('button', { onclick: () => $('#f-folder').click() }, 'Abrir pasta')),
    ];
  },
  async edit() {
    if (!isChar()) { panel = 'avatars'; renderPanel(); return []; }
    const rec = avatar.rec, cfg = rec.config, out = [];
    const set = (k) => (v, redraw = true) => { cfg[k] = v; saveAvatar(); if (redraw) { renderPanel(); renderEmotions(); } };
    const thumb = (patch, crop) => portrait(new Character({ config: { ...cfg, ...patch }, base: true }), 130, crop);
    const opts = (k, crop) => el('div', { className: 'grid' }, ...OPTIONS[k].map(([id, n]) => pickCard(n, thumb({ [k]: id }, crop), cfg[k] === id, () => set(k)(id))));
    const tabs = [['cabelo', 'Cabelo'], ['rosto', 'Rosto'], ['roupa', 'Roupa'], ['acc', 'Acessórios'], ['desenho', 'Desenhar']];
    out.push(el('div', { className: 'tabs' }, ...tabs.map(([id, n]) => el('button', { pressed: editTab === id, onclick: () => { editTab = id; renderPanel(true); } }, n))));
    if (rec.base === false && editTab !== 'desenho') out.push(el('p', {}, 'Esta personagem é só de desenhos seus. Em Desenhar, ligue as partes prontas para usar estas opções.'));
    if (editTab === 'cabelo') out.push(el('h3', {}, 'Cor'), swatches(COLORS.hair, cfg.hair, set('hair')),
      el('h3', {}, 'Cor das pontas'), swatches(COLORS.hair, cfg.tips, set('tips')), cfg.tips && el('div', { className: 'row' }, el('button', { onclick: () => set('tips')('') }, 'Tirar cor das pontas')),
      el('h3', {}, 'Franja'), opts('hairFront', [230, 190, 540]), el('h3', {}, 'Cabelo de trás'), opts('hairBack', [40, 180, 920]));
    if (editTab === 'rosto') out.push(el('h3', {}, 'Nome'), el('input', { type: 'text', value: rec.name, maxLength: 24, oninput: (e) => { rec.name = e.target.value.trim() || 'Sem nome'; saveAvatar(); } }),
      el('h3', {}, 'Pele'), swatches(COLORS.skin, cfg.skin, set('skin')), el('h3', {}, 'Cor dos olhos'), swatches(COLORS.eye, cfg.eye, set('eye')), el('h3', {}, 'Formato dos olhos'), opts('eyes', [320, 400, 360]));
    if (editTab === 'roupa') out.push(el('h3', {}, 'Cor da roupa'), swatches(COLORS.outfit, cfg.outfitColor, set('outfitColor')), el('h3', {}, 'Cor dos detalhes'), swatches(COLORS.accent, cfg.accent, set('accent')), el('h3', {}, 'Roupa'), opts('outfit', [110, 720, 780]));
    if (editTab === 'acc') out.push(el('div', { className: 'grid' }, ...OPTIONS.acc.map(([id, n]) => pickCard(n, thumb({ acc: [id] }, [150, 20, 700]), cfg.acc.includes(id), () => set('acc')(cfg.acc.includes(id) ? cfg.acc.filter((a) => a !== id) : [...cfg.acc, id])))),
      el('h3', {}, 'Cor dos detalhes'), swatches(COLORS.accent, cfg.accent, set('accent')));
    if (editTab === 'desenho') out.push(el('p', { css: 'margin-top:0' }, 'Desenhe cada parte por cima do molde, ou traga um PNG pronto. O que você desenhar entra no lugar da parte do app.'),
      el('div', { className: 'row' }, el('button', { className: 'primary', onclick: paintNow }, 'Abrir o ateliê')),
      el('label', { className: 'set', css: 'margin-top:12px' }, 'Usar partes prontas onde não desenhei', el('input', { type: 'checkbox', checked: rec.base !== false, onchange: (e) => { rec.base = e.target.checked; saveAvatar(); renderPanel(); renderEmotions(); } })),
      el('h3', {}, 'Mostrar'), ...SLOTS.map((s) => el('label', { className: 'set' }, s.name + (rec.layers[s.id] ? ' (desenho seu)' : ''), el('input', { type: 'checkbox', checked: !rec.hidden[s.id], onchange: (e) => { rec.hidden[s.id] = !e.target.checked; saveAvatar(); renderEmotions(); } }))));
    out.push(el('div', { className: 'row', css: 'margin-top:26px' }, el('button', { onclick: duplicate }, 'Duplicar'), el('button', { className: 'danger', onclick: removeAvatar }, 'Apagar')));
    return out;
  },
  async bg() {
    const b = settings.background, set = (type, value) => { settings.background = { type, value }; saveSettings(); renderPanel(); };
    return [el('h3', {}, 'Cenários'), el('div', { className: 'grid' }, ...SCENES.map(([id, n]) => pickCard(n, sceneThumb(id), b.type === 'scene' && b.value === id, () => set('scene', id)))),
      el('h3', {}, 'Cor lisa'), swatches(BG_COLORS, b.type === 'color' ? b.value : '', (c, done) => { settings.background = { type: 'color', value: c }; saveSettings(); if (done) renderPanel(); }), el('p', {}, 'Use o verde para trocar o fundo depois em outro app.'),
      el('div', { className: 'row' }, el('button', { pressed: b.type === 'photo', onclick: () => $('#f-photo').click() }, 'Usar uma foto'), el('button', { pressed: b.type === 'none', onclick: () => set('none') }, 'Sem fundo (só na foto)'))];
  },
  async videos() {
    const l = (await db.all('videos')).sort((a, b) => b.created - a.created);
    if (!l.length) return [el('p', {}, 'Nenhum vídeo ainda. Toque no botão vermelho para gravar o primeiro.')];
    return [el('p', { css: 'margin-top:0' }, 'Os vídeos ficam guardados só neste tablet. Baixe os que não quiser perder.'), el('div', { className: 'grid' }, ...l.map((v) => el('div', {},
      pickCard(`${Math.floor(v.duration / 60)}:${String(Math.round(v.duration % 60)).padStart(2, '0')}`, el('img', { src: v.thumb, alt: 'Vídeo de ' + new Date(v.created).toLocaleString('pt-BR') }), false, () => openVideo(v)),
      el('button', { className: 'danger', css: 'width:100%;margin-top:6px;font-size:13px', onclick: async () => { if (confirm('Apagar este vídeo?')) { await db.del('videos', v.id); renderPanel(); } } }, 'Apagar'))))];
  },
  async settings() {
    const on = (k, n, after) => el('label', { className: 'set' }, n, el('input', { type: 'checkbox', checked: settings[k], onchange: (e) => { settings[k] = e.target.checked; saveSettings(); after?.(); } }));
    const range = (k, n, min, max) => el('label', { className: 'set col' }, n, el('input', { type: 'range', min, max, step: 0.05, value: settings[k], oninput: (e) => { settings[k] = +e.target.value; saveSettings(); } }));
    const choose = (k, list) => el('div', { className: 'row', css: 'margin-top:0' }, ...list.map(([v, n]) => el('button', { pressed: settings[k] === v, onclick: () => { if (recording()) return toast('Pare a gravação primeiro.'); settings[k] = v; saveSettings(); resize(); renderPanel(); } }, n)));
    return [el('h3', {}, 'Formato do vídeo'), choose('format', Object.keys(FORMATS).map((f) => [f, { '9:16': 'Em pé 9:16', '16:9': 'Deitado 16:9', '1:1': 'Quadrado', '4:5': '4:5' }[f]])),
      el('h3', {}, 'Qualidade'), choose('quality', [['normal', 'Normal (mais leve)'], ['alta', 'Alta']]), on('countdown', 'Contagem 3, 2, 1 antes de gravar'),
      el('h3', {}, 'Rosto'), range('headSens', 'Movimento da cabeça', 0.5, 2.2), range('blinkSens', 'Sensibilidade do piscar', 0.5, 2), range('mouthSens', 'Abertura da boca', 0.5, 2.5), range('smoothing', 'Suavidade do movimento', 0, 1),
      on('linkEyes', 'Piscar os dois olhos juntos'), on('mirror', 'Modo espelho', preview), on('showCamera', 'Mostrar a câmera no canto', preview),
      el('h3', {}, 'Voz'), on('voiceMouth', 'A voz mexe a boca'), range('voiceSens', 'Sensibilidade da voz', 0.4, 3),
      el('h3', {}, 'Sem câmera'), on('autoBlink', 'Piscar sozinha'), on('followTouch', 'Olhar para o dedo'),
      el('h3', {}, 'Posição da personagem'), el('p', {}, 'Use dois dedos no palco para mover e mudar o tamanho.'),
      el('div', { className: 'row' }, el('button', { onclick: () => { avatar.rec.view = { x: 0, y: 0, scale: 1 }; saveAvatar(); } }, 'Voltar ao centro'), el('button', { onclick: () => { resetSettings(); resize(); preview(); renderPanel(); toast('Ajustes originais de volta.'); } }, 'Restaurar ajustes'))];
  },
};

async function create(name, config, scratch) {
  const rec = newChar(name, config); if (scratch) rec.base = false;
  await db.put('avatars', rec); panel = 'edit'; editTab = scratch ? 'desenho' : 'cabelo'; await useAvatar(rec); if (scratch) paintNow();
}
async function duplicate() { const r = avatar.rec; await saveAvatar(true); const c = { ...structuredClone(r), id: uid(), name: (r.name + ' 2').slice(0, 24), created: Date.now() }; await db.put('avatars', c); await useAvatar(c); toast('Cópia criada.'); }
async function removeAvatar() {
  if (!confirm(`Apagar ${avatar.rec.name}? Não dá para desfazer.`)) return;
  clearTimeout(saveT); await db.del('avatars', avatar.rec.id); let l = await db.all('avatars');
  if (!l.length) { l = [newChar(PRESETS[0].name, PRESETS[0].config)]; await db.put('avatars', l[0]); }
  panel = 'avatars'; await useAvatar(l[0]); renderPanel(true);
}
function paintNow() { if (recording()) return toast('Pare a gravação primeiro.'); openPaint(avatar, async () => { await saveAvatar(true); renderPanel(); renderEmotions(); }); }

// ---------- ligar tudo ----------
$('#b-cam').onclick = toggleCam; $('#b-mic').onclick = () => { if (recording()) return toast('O microfone não pode mudar durante a gravação.'); toggleMic(); };
$('#b-rec').onclick = toggleRec; $('#b-photo').onclick = takePhoto; $('#b-clean').onclick = () => cleanScreen(true);
$('#calib').onclick = () => toast(cam.calibrate() ? 'Pronto! Essa é a posição de frente.' : 'Ainda não achei seu rosto.');
$('#panel-close').onclick = () => { if (panel === 'edit') { panel = 'avatars'; renderPanel(true); } else openPanel(panel); };
document.querySelectorAll('[data-panel]').forEach((b) => { b.onclick = () => openPanel(b.dataset.panel); });
for (const id of ['#f-model', '#f-folder']) $(id).onchange = async (e) => { const f = [...e.target.files]; e.target.value = ''; await importModel(f); };
$('#f-photo').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const im = await createImageBitmap(f).catch(() => null); if (!im) return toast('Não consegui abrir essa foto.');
  photo = im; settings.background = { type: 'photo' }; saveSettings(); await savePhoto(f); renderPanel();
};
async function savePhoto(blob) { try { const c = await caches.open('vt-fotos'); await c.put('./foto-de-fundo', new Response(blob)); } catch (e) { console.warn(e); } }
async function readPhoto() { try { const r = await (await caches.open('vt-fotos')).match('./foto-de-fundo'); if (r) photo = await createImageBitmap(await r.blob()); } catch (e) { console.warn(e); } }
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('clean')) cleanScreen(false); });
document.addEventListener('contextmenu', (e) => { if (!e.target.closest('input')) e.preventDefault(); });

async function boot() {
  persistStorage(); resize(); readPhoto();
  let list = await db.all('avatars');
  if (!list.length) { list = PRESETS.map((p, i) => Object.assign(newChar(p.name, p.config), { created: Date.now() + i })); for (const r of list) await db.put('avatars', r); }
  const want = list.find((r) => r.id === settings.lastAvatar) || list[0];
  if (!await useAvatar(want, true)) await useAvatar(list.find((r) => r.type === 'char') || newChar('Sakura', DEFAULT_CONFIG), true);
  requestAnimationFrame(frame);
  if (!localStorage.getItem('vt-welcome')) {
    const d = $('#welcome'); d.onclose = () => localStorage.setItem('vt-welcome', '1'); d.showModal();
    $('#w-cam').onclick = () => { d.close(); toggleCam(); }; $('#w-skip').onclick = () => d.close();
  }
  if ('serviceWorker' in navigator && isSecureContext && !window.KemonoNative) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
}
boot().catch((e) => { console.error(e); toast('O app não abriu direito: ' + e.message, 10000); });

// Usado só nos testes.
window.__vt = { get avatar() { return avatar; }, cam, show, settings, react, importModel };
window.__studio = { avatar: () => avatar }; // gancho de teste
