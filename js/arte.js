// Arte: desenho com camadas e animação quadro a quadro.
import { perf } from './perf.js';
import { db, persistStorage, uid } from './db.js';
import { Doc, BRUSHES, BLENDS, newWork, newLayer, deleteWork, mk, sizeError, resizeWork } from './engine.js';
import { EASE, MARKS, ASPECTS, CAM0, startOf, ticks, frameAt, rangeOf, camBox, camAt, camMoves, shoot, outSize, moveFrames, voice, heard } from './frames.js';
import { ADJ0, RANGES, isFlat, curveLUT, adjust, region, grow as growSel, feather, combine, invert } from './cores.js';
import { versionsMenu, autoVersion, duplicateWork } from './backup.js';
import { openMedia, schedule } from './importar.js';
import { panel } from './painel.js';
import { isMine, loadBrushes, editBrush, shareBrushes, importBrushes, runKey, keysMenu, applyLayout, layoutMenu } from './ajustes.js';
import { $, el, icon, toast, ask, confirmBox, deliver, slug, store, artDay, offline, dims } from './ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cv = $('#view'), ed = $('#ed');
let g, doc = null, work = null, view = { s: 1, x: 0, y: 0, r: 0 }, raf = 0, playing = null, onionImg = [], openLayer = false;
const opt = Object.assign({ tool: 'brush', brush: 'lapis', color: '#221d33', sizes: {}, opacity: 1, eraser: 40, shape: 'linha', stab: 0.35, mirror: false, grid: false, persp: false, onion: 1, finger: true, press: 1, tilt: 0.5, fast: true, recent: ['#221d33', '#c81f42', '#5b9be0', '#ffd23f'] }, store.get('arte', {}));
const keep = () => store.set('arte', opt); loadBrushes(opt);
const size = () => (opt.tool === 'liquify' ? opt.liqSize || 90 : opt.tool === 'eraser' ? opt.eraser : opt.sizes[opt.brush] || BRUSHES[opt.brush].def);
const isAnim = () => work?.type === 'anim';

const FPS = [6, 8, 12, 15, 24, 30];

// ---------- tela ----------
let whole = true, tailBox = null, painted = 0;
function draw() { whole = true; if (!raf) raf = requestAnimationFrame(paint); } // redesenha tudo
function drawStroke(now) { if (now && performance.now() - painted > 5) paint(); else if (!raf) raf = requestAnimationFrame(paint); } // só onde a caneta passou
function screenBox(r, m) { // área do desenho -> pixels da tela
  const d = devicePixelRatio, c = Math.cos(view.r) * view.s * d, s = Math.sin(view.r) * view.s * d, q = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => [x * c - y * s + view.x * d, x * s + y * c + view.y * d]), X = q.map((p) => p[0]), Y = q.map((p) => p[1]);
  return [Math.floor(Math.min(...X)) - m, Math.floor(Math.min(...Y)) - m, Math.ceil(Math.max(...X)) + m, Math.ceil(Math.max(...Y)) + m];
}
const join = (a, b) => (a && b ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : a || b);
function paint() {
  cancelAnimationFrame(raf); raf = 0; if (!doc) return; painted = performance.now(); try { paintNow(); } finally { perf.frame(performance.now() - painted); }
}
function paintNow() {
  const areas = doc.compose(), tail = tip(), nb = tail && screenBox(tail.box, 3), all = whole || playing || !doc.live; whole = false;
  if (all) { scene(); if (tail) drawTip(tail); tailBox = nb; return; }
  let b = join(tailBox, nb); for (const r of areas) b = join(b, screenBox(r, 3)); tailBox = nb; if (!b) return;
  g.setTransform(1, 0, 0, 1, 0, 0); g.save(); g.beginPath(); g.rect(b[0], b[1], b[2] - b[0], b[3] - b[1]); g.clip(); scene(); if (tail) drawTip(tail); g.restore();
}
// Ponta do traço: liga a linha já desenhada até a caneta, e um pouco à frente dela, para não parecer atrasada. Não entra no desenho.
function tip() {
  const s = doc.live; if (!opt.fast || !stroke?.raw || !s || doc.sel || s.shape || s.erase || doc.onMask || doc.L.lock || doc.L.clip || !['ink', 'grain', 'round'].includes(s.b.tip)) return null;
  const a = s.last, r = stroke.raw, H = stroke.trail, n = H.at(-1), o = H.find((q) => n.t - q.t < 30) || n, dt = n.t - o.t; let x = r.x, y = r.y;
  if (dt > 4) { const vx = (n.x - o.x) / dt, vy = (n.y - o.y) / dt, k = Math.min(12, 22 / view.s / (Math.hypot(vx, vy) || 1)); x += vx * k; y += vy * k; }
  const from = s.b.tip === 'ink' ? { x: a.mx ?? a.x, y: a.my ?? a.y } : a, lw = s.b.tip === 'ink' ? a.lw || doc.width(a) : doc.width(a) * 0.9, X = [from.x, a.x, r.x, x], Y = [from.y, a.y, r.y, y], m = lw / 2 + 1;
  return { from, a, r, x, y, lw, color: s.color, op: s.opacity * (s.b.tip === 'ink' ? 1 : s.b.tip === 'grain' ? 0.5 : 0.8), box: { x: Math.min(...X) - m, y: Math.min(...Y) - m, w: Math.max(...X) - Math.min(...X) + 2 * m, h: Math.max(...Y) - Math.min(...Y) + 2 * m } };
}
function drawTip(t) {
  g.save(); g.beginPath(); g.rect(0, 0, doc.w, doc.h); g.clip(); g.globalAlpha = t.op; g.strokeStyle = t.color; g.lineWidth = t.lw; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.moveTo(t.from.x, t.from.y); g.quadraticCurveTo(t.a.x, t.a.y, (t.a.x + t.r.x) / 2, (t.a.y + t.r.y) / 2); g.lineTo(t.r.x, t.r.y); g.lineTo(t.x, t.y); g.stroke(); g.restore();
}
function scene() {
  const d = devicePixelRatio, w = doc.w, h = doc.h;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#8d949c'; g.fillRect(0, 0, cv.width, cv.height);
  const c = Math.cos(view.r) * view.s * d, s = Math.sin(view.r) * view.s * d; g.setTransform(c, s, -s, c, view.x * d, view.y * d);
  g.imageSmoothingEnabled = view.s * d < 2.5; g.imageSmoothingQuality = view.s * d < 0.5 ? 'medium' : 'low';
  if (work.paper === 'none') { g.fillStyle = checker(); g.fillRect(0, 0, w, h); } else { g.fillStyle = work.paper; g.fillRect(0, 0, w, h); }
  if (playing) return playScene(w, h);
  for (const o of onionImg) { g.globalAlpha = o.a; g.drawImage(o.c, 0, 0, w, h); } g.globalAlpha = 1;
  g.drawImage(doc.comp, 0, 0);
  guides(); selScene(); if (doc.float) handles(); if (lasso?.length) { path(lasso); g.lineWidth = 2 / view.s; g.strokeStyle = '#c81f42'; g.setLineDash([8 / view.s, 6 / view.s]); g.stroke(); g.setLineDash([]); }
  if (hover && !stroke && ['brush', 'eraser'].includes(opt.tool)) { g.beginPath(); g.arc(hover.x, hover.y, size() / 2, 0, 7); g.lineWidth = 1.5 / view.s; g.strokeStyle = 'rgba(34,29,51,.7)'; g.stroke(); }
}
let chk; function checker() { if (!chk) { const c = mk(40, 40), q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, 40, 40); q.fillStyle = '#dcdfe4'; q.fillRect(0, 0, 20, 20); q.fillRect(20, 20, 20, 20); chk = g.createPattern(c, 'repeat'); } return chk; }
function path(l) { g.beginPath(); l.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); }
function guides() {
  const w = doc.w, h = doc.h; g.lineWidth = 1 / view.s;
  if (opt.grid) { g.strokeStyle = 'rgba(47,127,208,.45)'; g.beginPath(); for (const k of [1 / 3, 2 / 3]) { g.moveTo(w * k, 0); g.lineTo(w * k, h); g.moveTo(0, h * k); g.lineTo(w, h * k); } g.stroke(); g.strokeStyle = 'rgba(200,31,66,.4)'; g.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9); }
  if (opt.persp) { const y = h * 0.45; g.strokeStyle = 'rgba(200,31,66,.6)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.strokeStyle = 'rgba(47,127,208,.35)'; g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.beginPath(); for (const x of [w * -0.15, w * 1.15]) for (let i = -9; i <= 9; i++) { g.moveTo(x, y); g.lineTo(x < 0 ? w * 1.3 : w * -0.3, y + i * h * 0.17); } g.stroke(); g.restore(); }
  if (opt.mirror) { g.strokeStyle = 'rgba(200,31,66,.6)'; g.setLineDash([10 / view.s, 8 / view.s]); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); g.setLineDash([]); }
  if (opt.trail && trailPts.length) { g.lineWidth = 2 / view.s; g.strokeStyle = '#8f7ad6'; g.beginPath(); trailPts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); for (const [x, y, now, mark] of trailPts) { g.beginPath(); g.arc(x, y, (now ? 7 : mark ? 6 : 4) / view.s, 0, 7); g.fillStyle = now ? '#ffd23f' : mark ? '#c81f42' : '#8f7ad6'; g.fill(); g.stroke(); } }
  if (camOn && isAnim()) camGuide();
}
function corners() { const f = doc.float, c = Math.cos(f.rot), s = Math.sin(f.rot), a = f.img.width / 2 * f.sx, b = f.img.height / 2 * f.sy, at = (x, y) => ({ x: f.x + x * c - y * s, y: f.y + x * s + y * c }); return { box: [at(-a, -b), at(a, -b), at(a, b), at(-a, b)], rot: at(0, -b - Math.sign(b || 1) * 46 / view.s), top: at(0, -b) }; }
function handles() {
  const k = corners(), q = 1 / view.s; g.lineWidth = 2 * q; g.strokeStyle = '#2f7fd0'; path(k.box); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(k.top.x, k.top.y); g.lineTo(k.rot.x, k.rot.y); g.stroke();
  for (const p of [...k.box, k.rot]) { g.beginPath(); g.arc(p.x, p.y, 9 * q, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke(); }
}
function fit() {
  rect = null;  const r = cv.getBoundingClientRect(), d = devicePixelRatio; if (!r.width) return; cv.width = r.width * d; cv.height = r.height * d;
  const s = Math.min(r.width / doc.w, r.height / doc.h) * 0.94; view = { s, r: 0, x: (r.width - doc.w * s) / 2, y: (r.height - doc.h * s) / 2 }; draw();
}
function keepView() { rect = null; const r = cv.getBoundingClientRect(), d = devicePixelRatio; cv.width = r.width * d; cv.height = r.height * d; draw(); }

// ---------- entrada: caneta, dedo e mouse ----------
const pts = new Map(); let stroke = null, pinch = null, lasso = null, drag = null, hover = null, pen = false, tap = null;
let rect = null; const spot = (e) => { const r = rect ||= cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
function toDoc(p) { const x = p.x - view.x, y = p.y - view.y, c = Math.cos(-view.r), s = Math.sin(-view.r); return { x: (x * c - y * s) / view.s, y: (x * s + y * c) / view.s }; }
const pressure = (e) => (e.pointerType === 'pen' ? clamp((e.pressure || 0.01) ** (1 / opt.press), 0.02, 1) : 0.6);
// 0 = caneta em pé ou na posição comum de escrever, 1 = bem deitada
const lean = (e) => { if (e.pointerType !== 'pen') return 0; let a = e.altitudeAngle; if (a === undefined) { const q = Math.PI / 180, x = Math.tan((e.tiltX || 0) * q), y = Math.tan((e.tiltY || 0) * q); a = Math.PI / 2 - Math.atan(Math.hypot(x, y)); } return clamp((0.87 - a) / 0.6, 0, 1); };
const two = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, r: Math.atan2(b.y - a.y, b.x - a.x) }; };

function down(e) {
  if (playing) { stop(); return; }
  cv.setPointerCapture(e.pointerId); rect = null; const s = spot(e); if (e.pointerType === 'pen') { pen = true; if (pts.size) { pts.clear(); pinch = null; if (stroke) cancelStroke(); } }
  pts.set(e.pointerId, s); const p = { ...toDoc(s), p: pressure(e), t: lean(e) };
  if (e.pointerType === 'touch') {
    tap = { n: Math.max(pts.size, tap?.n || 0), t: tap?.t || performance.now(), moved: tap?.moved || false };
    if (pts.size >= 2) { if (stroke) cancelStroke(); lasso = null; drag = null; camDrag = null; if (sd?.drag) sd = null; pinch = { ...two(), v: { ...view }, f: doc.float && { ...doc.float } }; return; }
    if (pen || !opt.finger) { pinch = { x: s.x, y: s.y, one: true, v: { ...view } }; if (!doc.float) return; pinch = null; }
  }
  const barrel = e.buttons & 2, rubber = e.buttons & 32; let t = barrel ? 'pick' : rubber ? 'eraser' : opt.tool;
  if (doc.float) return grab(p);
  if (adj) return; if (t === 'select') return selDown(p);
  if (camOn && isAnim()) { camDrag = { p, c: camNow() }; return; }
  if (t === 'pick') { stroke = { pick: true }; return pickAt(p); }
  if (!doc.L.visible) return toast('Esta camada está escondida. Toque no olho dela para mostrar.');
  if (doc.L.locked) return toast('Esta camada está travada.');
  if (t === 'fill') { doc.fill(p.x, p.y, opt.color); used(); changed(); return draw(); }
  if (t === 'text') return addText(p);
  if (t === 'lasso') { lasso = [p]; return; }
  if (t === 'liquify') { if (doc.alphaLock) return toast('Esta camada está travada.'); doc.liqBegin(); stroke = { liq: true, last: p, s: { ...p }, raw: p, trail: [] }; liqAt(p, p); return draw(); }
  if (t === 'move') { if (doc.lift()) floatBar(); else toast('Esta camada está vazia.'); return draw(); }
  const erase = t === 'eraser';
  stroke = { s: { ...p }, raw: p, trail: [{ x: p.x, y: p.y, t: e.timeStamp }], used: !erase };
  doc.begin({ brush: erase && !opt.softEr ? 'nanquim' : opt.brush, color: opt.color, size: size(), opacity: opt.opacity, erase, lean: opt.tilt, mirror: opt.mirror, shape: t === 'shape' ? opt.shape : null }, { ...p }); draw();
}
function move(e) {
  const s = spot(e); if (!pts.has(e.pointerId)) { if (e.pointerType !== 'touch') { hover = toDoc(s); draw(); } return; }
  const o = pts.get(e.pointerId); if (tap && Math.hypot(s.x - o.x, s.y - o.y) > 3) tap.moved = true; pts.set(e.pointerId, s);
  if (pinch) {
    if (pinch.one) { view = { ...pinch.v, x: pinch.v.x + s.x - pinch.x, y: pinch.v.y + s.y - pinch.y }; return draw(); }
    if (pts.size < 2) return; const n = two(), k = n.d / pinch.d, r = n.r - pinch.r;
    if (pinch.f) { const f = doc.float, a = toDoc(n), b = toDoc(pinch); Object.assign(f, { x: pinch.f.x + a.x - b.x, y: pinch.f.y + a.y - b.y, sx: pinch.f.sx * k, sy: pinch.f.sy * k, rot: pinch.f.rot + r }); doc.drawFloat(); return draw(); }
    const z = clamp(pinch.v.s * k, 0.04, 24), q = z / pinch.v.s, rr = Math.abs(r) < 0.12 && !pinch.turn ? 0 : (pinch.turn = true, r), c = Math.cos(rr) * q, sn = Math.sin(rr) * q, dx = pinch.v.x - pinch.x, dy = pinch.v.y - pinch.y;
    view = { s: z, r: pinch.v.r + rr, x: n.x + dx * c - dy * sn, y: n.y + dx * sn + dy * c }; return draw();
  }
  const evs = e.getCoalescedEvents?.() || []; const list = evs.length ? evs : [e];
  if (drag) return dragFloat({ ...toDoc(s) });
  if (sd?.drag) { if (sd.k === 'livre') for (const q of list) sd.pts.push(toDoc(spot(q))); else sd.pts[1] = toDoc(s); return draw(); }
  if (camDrag) { const p = toDoc(s); camDrag.on = true; return setCam({ x: camDrag.c.x + (p.x - camDrag.p.x) / doc.w, y: camDrag.c.y + (p.y - camDrag.p.y) / doc.h }); }
  if (lasso) { for (const q of list) lasso.push(toDoc(spot(q))); return draw(); }
  if (!stroke) return; if (stroke.pick) return pickAt(toDoc(s));
  if (stroke.liq) { for (const q of list) { const p = { ...toDoc(spot(q)), p: pressure(q) }; if (Math.hypot(p.x - stroke.last.x, p.y - stroke.last.y) < Math.max(1.5, size() * 0.06)) continue; liqAt(stroke.last, p); stroke.last = p; perf.input(q.timeStamp); } return draw(); }
  if (stroke.direct) return; feed(list); drawStroke();
}
// Chrome entrega a caneta antes do movimento comum (pointerrawupdate): desenha na hora, sem esperar o próximo quadro.
function liqAt(a, b) { doc.liqDab(a, b, size(), clamp(opt.opacity * (0.35 + 0.65 * (b.p ?? 1)), 0.05, 1), opt.liq || 'empurrar'); }
function raw(e) {
  if (!opt.fast || !stroke || stroke.pick || stroke.liq || pinch || drag || lasso || !pts.has(e.pointerId) || e.pointerType === 'touch') return;
  const l = e.getCoalescedEvents?.() || []; stroke.direct = true; pts.set(e.pointerId, spot(e)); feed(l.length ? l : [e]); drawStroke(true);
}
function feed(list) {
  for (const q of list) {
    const p = { ...toDoc(spot(q)), p: pressure(q), t: lean(q) }; stroke.raw = p; const k = doc.live?.shape ? 1 : 1 - opt.stab * 0.88; // estabilizador
    stroke.s = { x: stroke.s.x + (p.x - stroke.s.x) * k, y: stroke.s.y + (p.y - stroke.s.y) * k, p: stroke.s.p + (p.p - stroke.s.p) * Math.max(k, 0.4), t: (stroke.s.t || 0) + (p.t - (stroke.s.t || 0)) * 0.3 }; doc.extend({ ...stroke.s });
    stroke.trail.push({ x: p.x, y: p.y, t: q.timeStamp }); perf.input(q.timeStamp); if (stroke.trail.length > 24) stroke.trail.shift();
  }
  hover = null;
}
function up(e) {
  if (!pts.delete(e.pointerId)) return;
  if (e.pointerType === 'touch' && !pts.size && tap) { const t = tap; tap = null; if (t.n >= 2 && !t.moved && performance.now() - t.t < 350) { pinch = null; doUndo(t.n === 2); return; } }
  if (pinch) { if (!pts.size) pinch = null; else if (!pinch.one) pinch = { one: true, v: { ...view }, ...[...pts.values()][0] }; return; }
  drag = null; if (sd?.drag) return selClose(); if (camDrag) { const moved = camDrag.on; camDrag = null; if (moved) setCam({}, true); return; }
  if (lasso) { const l = lasso; lasso = null; if (l.length > 8 && doc.lift(l)) floatBar(); else toast('Faça uma volta em torno de um desenho desta camada.'); return draw(); }
  if (stroke?.liq) { stroke = null; if (doc.liqEnd()) { used(); changed(); } return draw(); }
  if (stroke) { const s = stroke; stroke = null; if (s.pick) return; if (!doc.live?.shape && opt.stab > 0.05) doc.extend({ ...s.raw }); doc.end(); if (s.used) used(); changed(); draw(); }
}
function cancelStroke() { stroke = null; doc.cancel(); draw(); }
function pickAt(p) { const c = doc.pick(Math.floor(p.x), Math.floor(p.y)); if (c) setColor(c); }
function grab(p) {
  const k = corners(), near = (q) => Math.hypot(q.x - p.x, q.y - p.y) * view.s < 30, f = { ...doc.float };
  if (near(k.rot)) drag = { t: 'rot', f, a: Math.atan2(p.y - f.y, p.x - f.x) }; else if (k.box.some(near)) drag = { t: 'size', f, d: Math.hypot(p.x - f.x, p.y - f.y) }; else drag = { t: 'move', f, p };
}
function dragFloat(p) {
  const f = doc.float, d = drag; if (!f) return;
  if (d.t === 'move') { f.x = d.f.x + p.x - d.p.x; f.y = d.f.y + p.y - d.p.y; } else if (d.t === 'rot') { let r = d.f.rot + Math.atan2(p.y - f.y, p.x - f.x) - d.a; const q = Math.PI / 4; if (Math.abs(r / q - Math.round(r / q)) < 0.06) r = Math.round(r / q) * q; f.rot = r; } else { const k = Math.max(0.02, Math.hypot(p.x - f.x, p.y - f.y) / d.d); f.sx = d.f.sx * k; f.sy = d.f.sy * k; }
  doc.drawFloat(); draw();
}

// ---------- transformar e assistente de movimento ----------
function floatBar() {
  const b = $('#floatbar'); b.hidden = !doc.float; selBar(); if (!doc.float) return; const f = () => doc.float, upd = () => { doc.drawFloat(); draw(); };
  doc.float.home = { x: f().x, y: f().y, sx: f().sx, sy: f().sy, rot: f().rot };
  b.replaceChildren(el('button', { className: 'primary', onclick: () => drop(true) }, 'Aplicar'), el('button', { onclick: () => drop(false) }, 'Cancelar'), el('button', { onclick: () => { f().sx *= -1; upd(); } }, 'Espelhar'), el('button', { onclick: () => { f().sy *= -1; upd(); } }, 'Virar'),
    isAnim() && !doc.L.fixed ? el('button', { onclick: tween }, icon('wand'), 'Animar até aqui') : '');
}
function drop(ok) { doc.drop(ok); $('#floatbar').hidden = true; selBar(); if (ok) changed(); draw(); }
async function tween() {
  const r = await ask('Animar até aqui', (c) => { const n = el('input', { type: 'number', min: 2, max: 48, value: 8 }), s = el('select', {}, Object.entries(EASE).map(([k, v]) => el('option', { value: k }, v[0]))); return [el('p', { css: 'margin-top:10px' }, 'O app cria os quadros entre a posição original e a posição em que você deixou o desenho.'), el('label', { className: 'f' }, 'Quantos quadros?', n), el('label', { className: 'f' }, 'Tipo de movimento', s), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c({ n: clamp(+n.value || 8, 2, 48), e: s.value }) }, 'Criar movimento'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!r || !doc.float) return; const to = { ...doc.float }, a = to.home, rest = doc.rest, li = doc.layer, at = doc.frame, fn = EASE[r.e][1]; doc.drop(false); $('#floatbar').hidden = true;
  const made = [];
  for (let i = 1; i <= r.n; i++) {
    const t = fn(i / r.n), fr = { id: Math.random().toString(36).slice(2, 9), hold: 1 }; made.push(fr); work.frames.splice(at + i, 0, fr); const m = (k) => a[k] + (to[k] - a[k]) * t; doc.rest = rest; doc.float = { img: to.img, x: m('x'), y: m('y'), sx: m('sx'), sy: m('sy'), rot: m('rot') };
    const key = doc.key(at + i, li); doc.drawFloat(doc.own(key).getContext('2d')); doc.touch(key);
  }
  doc.float = doc.rest = null; doc.commit();
  await go(at); await thumbs(); changed(); toast(r.n + ' quadros criados. Toque em Assistir!');
}
async function addText(p) {
  const r = await ask('Texto', (c) => { const t = el('textarea', { placeholder: 'Escreva aqui' }), s = el('select', {}, [['900 {s}px system-ui', 'Forte'], ['500 {s}px system-ui', 'Simples'], ['italic 800 {s}px Georgia, serif', 'Título'], ['700 {s}px "Comic Sans MS", "Coming Soon", cursive', 'Balão de fala']].map(([v, n]) => el('option', { value: v }, n))); return [t, el('label', { className: 'f' }, 'Estilo', s), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c({ t: t.value.trim(), f: s.value }) }, 'Colocar'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!r?.t) return; const s = Math.round(doc.h * 0.07), font = r.f.replace('{s}', s), m = mk(8, 8).getContext('2d'), lines = r.t.split('\n'); m.font = font; const c = mk(Math.max(...lines.map((l) => m.measureText(l).width)) + s * 0.4, lines.length * s * 1.2 + s * 0.3), q = c.getContext('2d'); q.font = font; q.fillStyle = opt.color; q.textAlign = 'center'; q.textBaseline = 'middle'; lines.forEach((l, i) => q.fillText(l, c.width / 2, s * (0.75 + i * 1.2)));
  doc.place(c); doc.float.x = p.x; doc.float.y = p.y; doc.drawFloat(); floatBar(); draw();
}

// ---------- seleção ----------
const SELS = [['ret', 'Retângulo'], ['elip', 'Elipse'], ['livre', 'À mão livre'], ['poli', 'Ponto a ponto'], ['varinha', 'Área ligada'], ['cor', 'Mesma cor']], HOW = [['nova', 'Nova'], ['somar', 'Somar'], ['tirar', 'Tirar'], ['comum', 'Só o comum']];
let sd = null, adj = null; // sd: seleção sendo desenhada
const selKind = () => opt.selKind || 'ret';
function selShape(s) {
  g.beginPath(); const [a] = s.pts, b = s.pts.at(-1); if (s.k === 'ret') g.rect(a.x, a.y, b.x - a.x, b.y - a.y); else if (s.k === 'elip') g.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, 7); else s.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
}
function selScene() {
  if (doc.onMask) { const m = doc.live || doc.float ? doc.buf : doc.peek(doc.maskKey()); if (m) { g.globalAlpha = 0.3; g.drawImage(m, 0, 0); g.globalAlpha = 1; } }
  if (doc.sel) { g.drawImage(doc.sel.o, 0, 0); } if (!sd) return; g.lineWidth = 2 / view.s; g.strokeStyle = '#2f7fd0'; g.setLineDash([8 / view.s, 6 / view.s]); selShape(sd); g.stroke(); g.setLineDash([]); if (sd.k === 'poli') for (const p of sd.pts) { g.beginPath(); g.arc(p.x, p.y, 6 / view.s, 0, 7); g.fillStyle = '#fff'; g.fill(); g.stroke(); }
}
function selDown(p) {
  const k = selKind(); if (k === 'varinha' || k === 'cor') { if (p.x < 0 || p.y < 0 || p.x >= doc.w || p.y >= doc.h) return; const r = region(doc.read(0, 0, doc.w, doc.h), doc.w, doc.h, Math.floor(p.x), Math.floor(p.y), opt.selTol ?? 40, k === 'varinha'); for (let i = 0; i < r.length; i++) if (r[i]) r[i] = 255; return putSel(r); }
  if (k === 'poli') { if (sd && sd.pts.length > 2 && Math.hypot(sd.pts[0].x - p.x, sd.pts[0].y - p.y) * view.s < 18) return selClose(); if (sd) sd.pts.push({ x: p.x, y: p.y }); else sd = { k, pts: [{ x: p.x, y: p.y }] }; selBar(); return draw(); }
  sd = { k, pts: [{ x: p.x, y: p.y }], drag: true }; draw();
}
function selClose() {
  const s = sd; sd = null; if (!s) return; const [a] = s.pts, b = s.pts.at(-1), small = s.k === 'ret' || s.k === 'elip' ? Math.abs(b.x - a.x) < 3 || Math.abs(b.y - a.y) < 3 : s.pts.length < 3; if (small) { if ((opt.selHow || 'nova') === 'nova' && s.k !== 'poli') doc.setSel(null); selBar(); return draw(); }
  const c = mk(doc.w, doc.h), q = c.getContext('2d', { willReadFrequently: true }), old = g; g = q; try { selShape(s); } finally { g = old; } q.fill(); const d = q.getImageData(0, 0, doc.w, doc.h).data, m = new Uint8Array(doc.w * doc.h); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3]; putSel(m);
}
function putSel(m) { const r = m && combine(doc.sel?.m, m, opt.selHow || 'nova'); doc.setSel(r?.some((v) => v) ? r : null); if (m && !doc.sel) toast('Não sobrou nada selecionado.', 1500); selBar(); draw(); }
const selEdit = (fn) => { doc.setSel(fn(doc.sel.m)); if (doc.sel && !doc.sel.m.some((v) => v)) doc.setSel(null); selBar(); draw(); };
const canPaint = () => { if (!doc.L.visible) toast('Esta camada está escondida.'); else if (doc.L.locked) toast('Esta camada está travada.'); else return true; return false; };
function selPaint(how) { // apaga ou pinta dentro da seleção
  if (!doc.sel || !canPaint()) return; const k = doc.key(), q = doc.own(k).getContext('2d'); doc.push(k); if (how === 'apagar') { q.globalCompositeOperation = 'destination-out'; q.drawImage(doc.sel.c, 0, 0); } else { const c = mk(doc.w, doc.h), x = c.getContext('2d'); x.drawImage(doc.sel.c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = opt.color; x.fillRect(0, 0, doc.w, doc.h); q.globalAlpha = opt.opacity; q.globalCompositeOperation = doc.alphaLock ? 'source-atop' : 'source-over'; q.drawImage(c, 0, 0); used(); } q.globalAlpha = 1; q.globalCompositeOperation = 'source-over'; doc.refresh(); doc.touch(k); changed(); draw();
}
function selCopy() { // o que está dentro vai para uma camada nova
  const s = doc.masked(doc.peek(doc.key(doc.frame, doc.layer)), doc.L); if (!doc.sel || !s) return toast('Esta camada está vazia.'); const c = mk(doc.w, doc.h), x = c.getContext('2d'); x.drawImage(s, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(doc.sel.c, 0, 0); const name = doc.L.name, n = work.layers.length; addLayer(); if (work.layers.length === n) return; doc.L.name = (name + ' recorte').slice(0, 30); doc.commit(); const k = doc.key(), q = doc.own(k).getContext('2d'); doc.push(k); q.drawImage(c, 0, 0); doc.touch(k); doc.refresh(); afterL(); toast('Copiei para a camada ' + doc.L.name + '.', 2000);
}
function selMove() { if (canPaint()) { if (doc.lift()) { doc.setSel(null); selBar(); floatBar(); } else toast('Não há desenho desta camada dentro da seleção.'); draw(); } }
function selBar() {
  let b = $('#selbar'); if (!b) { b = el('div', { id: 'selbar' }); $('#area').append(b); } b.hidden = !!doc.float || !!adj || (opt.tool !== 'select' && !doc.sel); if (b.hidden) return; const t = (n, f, p, l) => el('button', { onclick: f, label: l || n, ...(p === undefined ? {} : { pressed: p }) }, n), x = [...b.children].map((r) => r.scrollLeft), k = selKind(), step = () => Math.max(1, Math.round(Math.min(doc.w, doc.h) / 300));
  b.replaceChildren(...[opt.tool === 'select' && el('div', { className: 'row' }, SELS.map(([v, n]) => t(n, () => { opt.selKind = v; sd = null; keep(); selBar(); draw(); }, k === v)), el('i', {}), HOW.map(([v, n]) => t(n, () => { opt.selHow = v; keep(); selBar(); }, (opt.selHow || 'nova') === v)), (k === 'varinha' || k === 'cor') && el('label', { className: 'row', css: 'font-size:13px;font-weight:700' }, 'Tolerância', el('input', { type: 'range', min: 0, max: 150, value: opt.selTol ?? 40, label: 'Tolerância', css: 'width:110px', onchange: (e) => { opt.selTol = +e.target.value; keep(); } })), sd?.k === 'poli' && sd.pts.length > 2 && el('button', { className: 'primary', onclick: selClose }, 'Fechar forma'), t('Tudo', () => putSel(new Uint8Array(doc.w * doc.h).fill(255)))),
    doc.sel && el('div', { className: 'row' }, t('Soltar', () => { doc.setSel(null); selBar(); draw(); }, undefined, 'Tirar a seleção'), t('Inverter', () => selEdit(invert)), t('Aumentar', () => selEdit((m) => growSel(m, doc.w, doc.h, step()))), t('Diminuir', () => selEdit((m) => growSel(m, doc.w, doc.h, -step()))), t('Suavizar borda', () => selEdit((m) => feather(m, doc.w, doc.h, step()))), el('i', {}), t('Mover', selMove), t('Copiar para camada nova', selCopy), t('Apagar dentro', () => selPaint('apagar')), t('Pintar dentro', () => selPaint('pintar')), t('Ajustar cores', openAdj))].filter(Boolean)); [...b.children].forEach((r, i) => { r.scrollLeft = x[i] || 0; });
}

// ---------- ajuste de cores: prévia na própria folha, só grava em Aplicar ----------
async function openAdj() {
  if (adj || !canPaint()) return; if (doc.onMask) editMask(false); if (doc.float) drop(true); if (playing) stop(); const key = doc.key(), src = await doc.load(key); if (!src) return toast('Esta camada está vazia.'); const base = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, doc.w, doc.h);
  adj = { A: ADJ0(), base, key, all: false }; doc.adj = true; doc.g.buf.putImageData(base, 0, 0); selBar(); adjPanel(); doc.refresh(); draw();
}
let adjT = 0; function preview(raw) { if (adjT) return; adjT = requestAnimationFrame(() => { adjT = 0; if (!adj) return; const im = new ImageData(new Uint8ClampedArray(adj.base.data), doc.w, doc.h); if (!raw) adjust(im.data, adj.A, doc.sel?.m); doc.g.buf.putImageData(im, 0, 0); doc.refresh(); draw(); }); }
function closeAdj() { if (!adj) return; adj = null; doc.adj = false; $('#adj')?.remove(); doc.refresh(); selBar(); draw(); }
function adjPanel() {
  $('#adj')?.remove(); const A = adj.A, r = (o, k, n, a, b, s = 1) => { const v = el('b', {}, o[k]); return el('label', {}, el('span', {}, n, v), el('input', { type: 'range', min: a, max: b, step: s, value: o[k], label: n, oninput: (e) => { o[k] = +e.target.value; v.textContent = o[k]; preview(); } })); }, sec = (n, open, ...k) => el('details', { open }, el('summary', {}, n), ...k);
  const cv2 = el('canvas', { id: 'curve', width: 256, height: 256 }), paintC = () => { const q = cv2.getContext('2d'), l = curveLUT(A.curve); q.fillStyle = '#f4f7f9'; q.fillRect(0, 0, 256, 256); q.strokeStyle = '#c9d3da'; q.beginPath(); for (const x of [64, 128, 191]) { q.moveTo(x, 0); q.lineTo(x, 256); q.moveTo(0, 256 - x); q.lineTo(256, 256 - x); } q.stroke(); q.strokeStyle = '#c81f42'; q.lineWidth = 3; q.beginPath(); l.forEach((v, i) => (i ? q.lineTo(i, 255 - v) : q.moveTo(i, 255 - v))); q.stroke(); q.lineWidth = 1; [0, 64, 128, 191, 255].forEach((x, i) => { q.beginPath(); q.arc(clamp(x, 8, 248), clamp(255 - A.curve[i], 8, 248), 8, 0, 7); q.fillStyle = '#221d33'; q.fill(); }); }; paintC();
  let ci = -1; const mv = (e) => { const b = cv2.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 255, y = 255 - (e.clientY - b.top) / b.height * 255; if (ci < 0) ci = Math.round(clamp(x, 0, 255) / 63.75); A.curve[ci] = Math.round(clamp(y, 0, 255)); paintC(); preview(); }; cv2.onpointerdown = (e) => { cv2.setPointerCapture(e.pointerId); ci = -1; mv(e); }; cv2.onpointermove = (e) => e.buttons && mv(e);
  const cmp = el('button', { label: 'Segure para ver como era' }, 'Ver antes'); cmp.onpointerdown = () => preview(true); cmp.onpointerup = cmp.onpointerleave = () => preview();
  $('#area').append(el('div', { id: 'adj' }, el('h3', {}, 'Ajustar cores', el('small', {}, doc.L.name + (doc.sel ? ', só na seleção' : ''))), el('div', { className: 'scr' }, el('select', { label: 'Quais cores mudar', onchange: (e) => { A.range = e.target.value; preview(); } }, Object.entries(RANGES).map(([k, v]) => el('option', { value: k, selected: k === A.range }, v[0]))),
    sec('Matiz e saturação', true, r(A, 'hue', 'Matiz', -180, 180), r(A, 'sat', 'Saturação', -100, 100), r(A, 'light', 'Luminosidade', -100, 100)), sec('Brilho e contraste', true, r(A, 'bright', 'Brilho', -100, 100), r(A, 'contrast', 'Contraste', -100, 100)), sec('Níveis', false, r(A, 'black', 'Preto', 0, 250), r(A, 'gamma', 'Meio', 0.2, 4, 0.05), r(A, 'white', 'Branco', 5, 255)), sec('Curvas', false, cv2),
    sec('Equilíbrio de cores', false, ...['Sombras', 'Meios', 'Luzes'].flatMap((n, i) => [el('b', { css: 'font-size:12.5px' }, n), r(A.bal, i * 3, 'Ciano a vermelho', -100, 100), r(A.bal, i * 3 + 1, 'Rosa a verde', -100, 100), r(A.bal, i * 3 + 2, 'Amarelo a azul', -100, 100)])), isAnim() && !doc.L.fixed && el('label', { className: 'row', css: 'margin-top:8px' }, el('input', { type: 'checkbox', onchange: (e) => { adj.all = e.target.checked; } }), 'Em todos os quadros desta camada')),
    el('div', { className: 'row' }, el('button', { className: 'primary', onclick: applyAdj }, 'Aplicar'), el('button', { onclick: closeAdj }, 'Cancelar'), cmp, el('button', { onclick: () => { adj.A = ADJ0(); adjPanel(); preview(); } }, 'Zerar'))));
}
async function applyAdj() {
  const { A, key, all } = adj; if (isFlat(A)) return closeAdj(); const one = (k, data) => { const q = doc.own(k).getContext('2d'), im = data || q.getImageData(0, 0, doc.w, doc.h); doc.push(k); adjust(im.data, A, doc.sel?.m); q.putImageData(im, 0, 0); doc.touch(k); }; const base = adj.base; closeAdj();
  if (!all) one(key, base); else { doc.group = newId(); $('#b-undo').disabled = true; try { const l = [...new Set(work.frames.map((_, f) => doc.key(f)))]; for (const [i, k] of l.entries()) { say(`Ajustando ${i + 1}/${l.length}`); if (!await doc.load(k)) continue; one(k); await doc.park(); if (i % 12 === 11) { await doc.flush(false); doc.evict(); } } } catch (e) { console.error(e); toast('Parei no meio por falta de espaço. Use Desfazer para voltar.', 6000); } finally { doc.group = null; say(); } await doc.ensure(doc.frame); if (isAnim()) timeline(); }
  doc.refresh(); changed(); draw();
}

// ---------- máscara da camada: guarda o que fica escondido, sem apagar o desenho ----------
function maskBar() {
  let b = $('#maskbar'); if (!b) { b = el('div', { id: 'maskbar' }); $('#area').append(b); } b.hidden = !doc?.onMask; if (b.hidden) return;
  b.replaceChildren(el('b', {}, 'Máscara de ' + doc.L.name), el('span', {}, 'O pincel esconde, a borracha mostra de novo.'), el('button', { onclick: () => maskFill('inverter') }, 'Inverter'), el('button', { onclick: () => maskFill('limpar') }, 'Mostrar tudo'), el('button', { className: 'primary', onclick: () => editMask(false) }, 'Pronto'));
}
function editMask(on) { if (doc.float) drop(true); closeAdj(); doc.maskId = on ? doc.L.id : null; maskBar(); layersUI(); doc.refresh(); draw(); }
function newMask() { // com uma seleção ativa, esconde o que está fora dela
  if (!canPaint()) return; doc.L.mask = newId(); const k = doc.maskKey(), q = doc.own(k).getContext('2d'); if (doc.sel) { q.fillStyle = '#000'; q.fillRect(0, 0, doc.w, doc.h); q.globalCompositeOperation = 'destination-out'; q.drawImage(doc.sel.c, 0, 0); q.globalCompositeOperation = 'source-over'; } doc.touch(k); doc.setSel(null); selBar(); changed(); editMask(true); if (isAnim()) thumbs();
}
function maskFill(how) { const k = doc.maskKey(), q = doc.own(k).getContext('2d'); doc.push(k); if (how === 'inverter') { q.globalCompositeOperation = 'source-out'; q.fillStyle = '#000'; q.fillRect(0, 0, doc.w, doc.h); q.globalCompositeOperation = 'source-over'; } else q.clearRect(0, 0, doc.w, doc.h); doc.touch(k); doc.refresh(); changed(); draw(); }
async function applyMask() { // o que está escondido sai de verdade, em todos os quadros
  const L = doc.L, i = doc.layer; if (!canPaint() || !L.mask) return; if (!await confirmBox('Aplicar a máscara?', 'O que está escondido será apagado do desenho. Dá para desfazer.', 'Aplicar')) return; editMask(false); doc.group = newId();
  try { const m = await doc.load(doc.maskKey(L)), seen = new Set(); let n = 0; if (m) for (let f = 0; f < work.frames.length; f++) { const k = doc.key(f, i); if (seen.has(k)) continue; seen.add(k); const c = await doc.load(k); if (!c) continue; doc.push(k); const q = c.getContext('2d'); q.globalCompositeOperation = 'destination-out'; q.drawImage(m, 0, 0); q.globalCompositeOperation = 'source-over'; doc.touch(k); await doc.park(); if (++n % 12 === 0) { await doc.flush(false); doc.evict(); } } delete L.mask; doc.commit(); } finally { doc.group = null; } await doc.ensure(doc.frame); afterL();
}

// ---------- trazer GIF e vídeo para os quadros ----------
function wav(buf, seconds) { const ch = Math.min(2, buf.numberOfChannels), n = Math.min(buf.length, Math.round(seconds * buf.sampleRate)), d = new DataView(new ArrayBuffer(44 + n * ch * 2)), s = (o, t) => [...t].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0))); s(0, 'RIFF'); d.setUint32(4, 36 + n * ch * 2, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, ch, true); d.setUint32(24, buf.sampleRate, true); d.setUint32(28, buf.sampleRate * ch * 2, true); d.setUint16(32, ch * 2, true); d.setUint16(34, 16, true); s(36, 'data'); d.setUint32(40, n * ch * 2, true); const C = Array.from({ length: ch }, (_, k) => buf.getChannelData(k)); for (let i = 0, o = 44; i < n; i++) for (const c of C) { d.setInt16(o, clamp(c[i], -1, 1) * 32767, true); o += 2; } return new Blob([d.buffer], { type: 'audio/wav' }); }
async function pour(d, li, src, from, seconds) { // desenha a mídia na camada li, um quadro por vez, sem juntar tudo na memória
  const W = d.work, { times, add } = schedule(W.frames.map((f) => f.hold), from, W.fps, seconds); for (let k = 0; k < add; k++) W.frames.push({ id: newId(), hold: 1 }); const k = Math.min(d.w / src.w, d.h / src.h), w = src.w * k, h = src.h * k;
  for (const [n, t] of times.entries()) { say(`Quadro ${n + 1}/${times.length}`); const im = await src.at(t.t), key = d.key(t.i, li), q = d.own(key).getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(im, (d.w - w) / 2, (d.h - h) / 2, w, h); d.touch(key); if (n % 10 === 9) { await d.flush(false); d.evict(); } } return times.length;
}
async function bringMotion(src, file) {
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 30), top = Math.min(60, src.dur), r = await ask(src.video ? 'Trazer o vídeo' : 'Trazer a animação', (c) => {
    const s = el('input', { type: 'number', min: 0.1, max: 60, step: 0.1, value: +top.toFixed(1) }), fps = el('select', {}, [8, 12, 15, 24, 30].map((v) => el('option', { value: v, selected: v === 12 }, v + ' por segundo'))), snd = el('input', { type: 'checkbox', checked: true }), info = el('p', { className: 'soft', css: 'font-size:14px;margin-top:8px' }), go = (how) => c({ how, s: clamp(+s.value || top, 0.1, top), fps: +fps.value, snd: snd.checked }), upd = () => { info.textContent = `Dura ${src.dur.toFixed(1)} s. Vira ${Math.max(1, Math.round(clamp(+s.value || top, 0.1, top) * (isAnim() ? work.fps : +fps.value)))} quadros.` + (src.dur > 60 ? ' O limite é de 60 segundos por vez.' : ''); }; s.oninput = fps.onchange = upd; upd();
    return [el('label', { className: 'f' }, 'Quantos segundos', s), !isAnim() && el('label', { className: 'f' }, 'Quadros', fps), src.video && el('label', { className: 'row', css: 'margin-top:10px' }, snd, 'Trazer o som'), info, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => go('quadros') }, isAnim() ? 'Numa camada nova, a partir daqui' : 'Criar uma animação nova'), el('button', { onclick: () => go('imagem') }, 'Só a primeira imagem'), el('button', { onclick: () => c() }, 'Cancelar'))];
  }); if (!r) return; if (r.how === 'imagem') return placeStill(await src.at(0), src.w, src.h, name);
  const sound = async (w, at) => { if (!src.video || !r.snd) return; let b; try { b = await AC().decodeAudioData(await file.arrayBuffer()); } catch { return toast('Trouxe a imagem. Este vídeo não tem som que eu consiga ler.', 5000); } const id = uid(); await db.put('media', { id, blob: wav(b, r.s), name }); w.media = [...(w.media || []), id]; w.audio = [...(w.audio || []), { id, name, at, vol: 1, mute: false }]; };
  if (isAnim()) { const n = work.layers.length; addLayer(); if (work.layers.length === n) return; doc.L.name = name || 'Vídeo'; const at = startOf(work, doc.frame) / work.fps, f = doc.frame; await pour(doc, doc.layer, src, f, r.s); await sound(work, at); await doc.ensure(doc.frame); side(); timeline(); afterL(); return toast('Pronto: está na camada ' + doc.L.name + '.'); }
  const k = Math.min(1, 1280 / Math.max(src.w, src.h)), w = newWork({ type: 'anim', name: name || 'Vídeo', w: Math.max(64, Math.round(src.w * k / 2) * 2), h: Math.max(64, Math.round(src.h * k / 2) * 2), fps: r.fps, layers: [newLayer('Vídeo'), newLayer('Animação')] }), d = new Doc(w); await pour(d, 0, src, 0, r.s); await sound(w, 0); d.base = d.metaOf(); await d.flush(); await save(); location.href = 'arte.html?id=' + w.id;
}
function placeStill(im, w, h, name) { const k = Math.min(1, doc.w * 1.5 / w), c = mk(w * k, h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const n = work.layers.length; addLayer(); if (work.layers.length === n) return; doc.L.name = name || 'Imagem'; doc.place(c, Math.min(1, doc.w / c.width, doc.h / c.height)); floatBar(); layersUI(); draw(); }
async function bringFile(f) { say('Abrindo…'); const src = await openMedia(f, Math.min(4096, Math.max(doc.w, doc.h))); try { say(); if (src.dur > 0) await bringMotion(src, f); else placeStill(await src.at(0), src.w, src.h, 'Imagem'); } finally { src.close(); say(); } }

// ---------- mudanças, salvamento ----------
let saveT, dirty = false, edits = 0;
function changed() { doc.commit(); dirty = true; edits++; $('#saved').textContent = '…'; buttons(); clearTimeout(saveT); since ||= Date.now(); saveT = setTimeout(save, clamp(since + 15000 - Date.now(), 50, 900)); later(); }
// Miniaturas só quando a caneta descansa, para não travar o próximo traço.
let since = 0, idleT;
function later() { clearTimeout(idleT); idleT = setTimeout(async () => { if (stroke) return later(); layerThumb(); trail(); const box = $('#frames')?.getBoundingClientRect(); if (box) for (const b of document.querySelectorAll('.fr')) { const r = b.getBoundingClientRect(); if (r.right > box.left && r.left < box.right) want.add(b.dataset.id); } pump(); }, 300); }
async function save() {
  clearTimeout(saveT); if (!doc) return; if (stroke || doc.float) { saveT = setTimeout(save, 1500); return; }
  const n = edits; try { await doc.flush(); since = 0; if (n === edits) dirty = false; $('#saved').textContent = dirty ? '…' : 'Salvo'; } catch (e) { console.error(e); dirty = true; $('#saved').textContent = 'Não salvo'; toast('Não consegui salvar. O tablet pode estar sem espaço.', 6000); }
}
async function doUndo(back) {
  if (adj) return closeAdj(); if (doc.float) return drop(false); if (doc.group) return; if (playing) stop(); doc.commit(); const e = await doc.step(back); if (!e) return toast(back ? 'Nada para desfazer' : 'Nada para refazer', 1200);
  if (e.meta != null) { if (doc.solo && !work.layers.some((L) => L.id === doc.solo)) doc.solo = null; await doc.ensure(doc.frame); doc.refresh(); changed(); side(); timeline(); if (isAnim()) await go(doc.frame, true); chrome(); return draw(); }
  const l = work.layers.findIndex((L) => e.key.endsWith('.' + L.id)), f = l < 0 || doc.key(doc.frame, l) === e.key ? -1 : work.frames.findIndex((_, i) => doc.key(i, l) === e.key); // mostra o quadro onde a mudança aconteceu
  if (f >= 0) await go(f, true); else { await doc.ensure(doc.frame); doc.refresh(); } changed(); onion(); draw();
}
function buttons() { const u = $('#b-undo'), r = $('#b-redo'); if (u) { u.disabled = !doc.undoL.length; r.disabled = !doc.redoL.length; } }
function used() { const c = opt.color; if (opt.recent[0] !== c) { opt.recent = [c, ...opt.recent.filter((x) => x !== c)].slice(0, 16); keep(); recents(); } }

// ---------- quadros ----------
const newId = () => Math.random().toString(36).slice(2, 9), fresh = () => ({ id: newId(), hold: 1 });
const sel = new Set(); let selMode = false, clip = null;
const on = () => (opt.on ??= { b: opt.onion || 1, a: opt.onion || 1, cb: '#e0304e', ca: '#2f7fd0', ob: 0.34, oa: 0.26, step: 1, what: 'todas' });
const chosen = () => { const l = work.frames.map((f, i) => i).filter((i) => sel.has(work.frames[i].id)); return l.length ? l : [doc.frame]; };
async function go(i, quiet) {
  closeAdj(); if (doc.float) drop(true); i = (i + work.frames.length) % work.frames.length; await doc.ensure(i); doc.frame = i; doc.refresh(); marksUI(true); await onion(); layerThumb(); layerRow(); frameInfo(); camBar(); if (opt.scrub && !quiet) startVoices(startOf(work, i), 1); trail(); draw();
}
function marksUI(scroll) {
  const L = document.querySelectorAll('.fr'), [a, b] = rangeOf(work); L.forEach((e, k) => { const f = work.frames[k]; if (!f) return; e.classList.toggle('on', k === doc.frame); e.classList.toggle('sel', sel.has(f.id)); e.classList.toggle('off', !!work.range && (k < a || k > b)); });
  document.querySelectorAll('.xc').forEach((c) => c.classList.toggle('on', +c.dataset.f === doc.frame && +c.dataset.l === doc.layer)); if (scroll) L[doc.frame]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const n = $('#sel-n'); if (n) n.textContent = sel.size ? sel.size + ' escolhidos' : 'Escolher';
}
async function onion() {
  if (!isAnim() || !opt.onion) { onionImg = []; return; } const O = on(), f = doc.frame, l = [], cur = doc.L;
  const add = (d, n, col, op) => { let i = f, k = 0; while (k < n) { i += d * (O.what === 'marcados' ? 1 : O.step); if (i < 0 || i >= work.frames.length) break; if (O.what === 'marcados' && !work.frames[i].mark) continue; k++; l.push([i, col, op / k]); } };
  add(-1, O.b, O.cb, O.ob); add(1, O.a, O.ca, O.oa); const out = [];
  for (const [i, col, a] of l) { const c = await doc.render(i, { w: Math.min(doc.w, 960), paper: false, moving: O.what !== 'camada', only: (L) => !L.noOnion && (O.what !== 'camada' || L === cur) }), q = c.getContext('2d'); q.globalCompositeOperation = 'source-atop'; q.globalAlpha = 0.72; q.fillStyle = col; q.fillRect(0, 0, c.width, c.height); out.push({ c, a }); if (f !== doc.frame) return; }
  onionImg = out; draw();
}
function onionMenu() {
  const O = on(), up = () => { opt.onion ||= 1; keep(); onion(); timeBar(); }, tx = (k, s) => (s < 1 ? Math.round(O[k] * 100) + '%' : O[k]);
  const r = (k, n, a, b, s = 1) => { const v = el('b', {}, tx(k, s)); return el('label', { className: 'f' }, n + ' ', v, el('input', { type: 'range', min: a, max: b, step: s, value: O[k], css: 'width:100%', oninput: (e) => { O[k] = +e.target.value; v.textContent = tx(k, s); up(); } })); };
  const c2 = (k, n) => el('label', { className: 'f' }, n, el('input', { type: 'color', value: O[k], css: 'display:block;width:70px;height:40px', oninput: (e) => { O[k] = e.target.value; up(); } }));
  return ask('Papel vegetal', (c) => [r('b', 'Quadros anteriores', 0, 8), r('a', 'Quadros seguintes', 0, 8), r('ob', 'Força dos anteriores', 0.05, 1, 0.01), r('oa', 'Força dos seguintes', 0.05, 1, 0.01), r('step', 'Distância entre eles', 1, 8), el('div', { className: 'cols' }, c2('cb', 'Cor dos anteriores'), c2('ca', 'Cor dos seguintes')),
    el('label', { className: 'f' }, 'O que mostrar', el('select', { onchange: (e) => { O.what = e.target.value; up(); } }, [['todas', 'Todas as camadas que se mexem'], ['camada', 'Só a camada atual'], ['marcados', 'Só os quadros marcados (poses)']].map(([v, n]) => el('option', { value: v, selected: v === O.what }, n)))), el('p', { className: 'soft', css: 'font-size:14px' }, 'Para tirar uma camada do papel vegetal, abra as opções dela no painel Camadas.'), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c() }, 'Pronto'))]);
}
// Trajetória: um ponto no centro do desenho da camada atual em cada quadro. Pontos juntos = movimento lento.
let trailPts = []; const centers = new Map();
function centerOf(c) {
  const t = mk(96, 96 * doc.h / doc.w), q = t.getContext('2d', { willReadFrequently: true }); q.drawImage(c, 0, 0, t.width, t.height); const d = q.getImageData(0, 0, t.width, t.height).data; let x = 0, y = 0, n = 0;
  for (let j = 3, z = 0; j < d.length; j += 4, z++) if (d[j]) { n += d[j]; x += (z % t.width + 0.5) * d[j]; y += (Math.floor(z / t.width) + 0.5) * d[j]; } return n ? [x / n / t.width * doc.w, y / n / t.height * doc.h] : null;
}
async function trail() {
  if (!isAnim() || !opt.trail || doc.L.fixed) { if (trailPts.length) { trailPts = []; draw(); } return; } const f = doc.frame, l = doc.layer, out = [];
  for (let i = Math.max(0, f - 12); i <= Math.min(work.frames.length - 1, f + 12); i++) { const k = doc.key(i, l), s = k + '#' + (doc.rev.get(k) || 0); if (!centers.has(s)) { const c = await doc.load(k); centers.set(s, c ? centerOf(c) : null); } if (centers.get(s)) out.push([...centers.get(s), i === f, !!work.frames[i].mark]); }
  if (f === doc.frame && l === doc.layer) { trailPts = out; draw(); }
}
// Troca a sequência: muda, guarda no Desfazer, redesenha.
async function reframe(list, at) { work.frames = list; for (const id of [...sel]) if (!list.some((f) => f.id === id)) sel.delete(id); doc.frame = clamp(at, 0, list.length - 1); changed(); timeline(); await go(doc.frame, true); }
async function addFrame(copy) {
  if (copy) { const old = clip; await copySel(false, true); await paste(true); clip = old; return timeBar(); }
  const at = doc.frame + 1; sel.clear(); return reframe([...work.frames.slice(0, at), fresh(), ...work.frames.slice(at)], at);
}
async function delFrame() {
  const l = chosen(), S = new Set(l), left = work.frames.filter((_, i) => !S.has(i)); sel.clear(); if (!left.length) left.push(fresh()); await reframe(left, l[0]); toast(l.length > 1 ? l.length + ' quadros apagados. Dá para desfazer.' : 'Quadro apagado. Dá para desfazer.', 1800);
}
async function moveTo(to) { const ids = chosen().map((i) => work.frames[i].id), cur = work.frames[doc.frame].id, l = moveFrames(work.frames, ids, to); if (l.every((f, i) => f === work.frames[i])) return; await reframe(l, l.findIndex((f) => f.id === cur)); }
function shift(d) { const l = chosen(); return moveTo(d < 0 ? Math.max(0, l[0] - 1) : Math.min(work.frames.length, l.at(-1) + 2)); }
async function reverse() { const l = chosen(); if (l.length < 2) return toast('Escolha dois ou mais quadros para inverter a ordem.'); const a = [...work.frames]; l.forEach((i, k) => { a[i] = work.frames[l[l.length - 1 - k]]; }); await reframe(a, doc.frame); }
async function copySel(cut, quiet) {
  const l = chosen(); clip = { frames: l.map((i) => ({ ...work.frames[i] })), src: Object.fromEntries(work.layers.map((L, k) => [L.id, Object.fromEntries(l.map((i) => [work.frames[i].id, doc.key(i, k)]))])) };
  if (cut) await delFrame(); if (!quiet) { timeBar(); toast(l.length > 1 ? `${l.length} quadros ${cut ? 'recortados' : 'copiados'}.` : `Quadro ${cut ? 'recortado' : 'copiado'}.`, 1600); }
}
// own: cópias independentes. Sem own: quadros novos ligados aos mesmos desenhos (mexer em um muda todos).
async function paste(own = true, times = 1) {
  if (!clip) return toast('Copie quadros primeiro.'); const at = chosen().at(-1) + 1, made = []; say('Colando…');
  try {
    if (own) await doc.flush(false); const puts = [], seen = new Map();
    for (let t = 0; t < times; t++) for (const f of clip.frames) {
      const n = { ...f, id: newId() }; made.push(n);
      for (const L of work.layers) {
        const k = clip.src[L.id]?.[f.id]; if (L.fixed || !k || k.startsWith('fixo.')) continue;
        if (!own) { (L.same ||= {})[n.id] = k.slice(0, k.lastIndexOf('.')); continue; }
        const s = t + '|' + k; if (seen.has(s)) { (L.same ||= {})[n.id] = seen.get(s); continue; } seen.set(s, n.id); const r = await db.get('cells', work.id + '/' + k); if (r) puts.push({ ...r, id: work.id + '/' + n.id + '.' + L.id });
      }
    }
    if (puts.length) { await db.putAll({ cells: puts }); for (const p of puts) work.cells[p.id.slice(work.id.length + 1)] = 1; }
  } catch (e) { console.error(e); for (const n of made) for (const L of work.layers) if (L.same) delete L.same[n.id]; return toast('Não consegui colar. Pode faltar espaço no aparelho.', 5000); } finally { say(); }
  sel.clear(); if (made.length > 1) made.forEach((f) => sel.add(f.id)); await reframe([...work.frames.slice(0, at), ...made, ...work.frames.slice(at)], at);
}
async function repeat() {
  const l = chosen(), n = await ask('Repetir', (c) => { const i = el('input', { type: 'number', min: 1, max: 50, value: 3 }), m = el('select', {}, el('option', { value: '' }, 'Ligados: mudar um desenho muda em todas as voltas'), el('option', { value: '1' }, 'Cópias independentes')); return [el('p', { css: 'margin-top:10px' }, `Repete ${l.length > 1 ? 'os ' + l.length + ' quadros escolhidos' : 'este quadro'} logo em seguida. Bom para caminhada, corrida e outros ciclos.`), el('label', { className: 'f' }, 'Quantas vezes a mais?', i), el('label', { className: 'f' }, 'Tipo', m), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c({ n: clamp(+i.value || 1, 1, 50), own: !!m.value }) }, 'Repetir'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!n) return; if (l.length * n.n > 1500) return toast('Seriam quadros demais (limite de 1500 por vez).'); const old = clip; await copySel(false, true); await paste(n.own, n.n); clip = old; timeBar();
}
function hold(d) { for (const i of chosen()) { const f = work.frames[i]; f.hold = clamp(f.hold + d, 1, 99); const s = document.querySelectorAll('.fr span')[i]; if (s) s.textContent = frLabel(f, i); } changed(); if (opt.byTime) timeline(); else frameInfo(); }
// Exposição própria da camada atual: repete o desenho do quadro anterior só nela.
async function holdLayer(link) {
  const L = doc.L; if (L.fixed) return toast('Esta camada já é igual em todos os quadros.'); L.same = { ...L.same };
  for (const i of chosen()) { const id = work.frames[i].id; if (link) { if (!i) continue; const p = work.frames[i - 1].id; L.same[id] = L.same[p] || p; } else delete L.same[id]; }
  if (!Object.keys(L.same).length) delete L.same; changed(); timeline(); await go(doc.frame, true);
}
async function splitLayer() { // desliga, levando uma cópia do desenho
  const L = doc.L, id = work.frames[doc.frame].id; if (!L.same?.[id]) return; const src = await doc.load(doc.key()); await doc.load(id + '.' + L.id); L.same = { ...L.same }; delete L.same[id]; if (!Object.keys(L.same).length) delete L.same; doc.commit();
  const k = doc.key(), q = doc.own(k).getContext('2d'); doc.push(k); q.clearRect(0, 0, doc.w, doc.h); if (src) q.drawImage(src, 0, 0); doc.touch(k); changed(); timeline(); await go(doc.frame, true);
}
function markMenu() {
  const f = work.frames[doc.frame]; return ask('Marcar quadro', (c) => {
    const n = el('input', { type: 'text', value: f.note || '', maxLength: 80, placeholder: 'Ex.: pé toca o chão' }), set = (m) => { for (const i of chosen()) { const q = work.frames[i]; if (m) q.mark = m; else delete q.mark; } if (n.value.trim()) f.note = n.value.trim(); else delete f.note; changed(); timeline(); c(); };
    return [el('div', { className: 'row', css: 'margin-top:12px' }, Object.entries(MARKS).map(([k, [nm, col]]) => el('button', { pressed: f.mark === k, css: 'border-bottom:6px solid ' + col, onclick: () => set(k) }, nm)), el('button', { onclick: () => set('') }, 'Sem marca')), el('label', { className: 'f' }, 'Anotação deste quadro', n), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => set(f.mark) }, 'Salvar'))];
  });
}
// Miniaturas: só as que estão à vista, uma por vez, e só quando o quadro mudou.
const ready = new Map(), want = new Set(); let eyes = null, busyT = false;
async function thumb(i) {
  const f = work.frames[i]; if (!f || !document.querySelectorAll('.fr')[i]) return; const s = doc.sig(i); let t = ready.get(f.id);
  if (t?.s !== s) { t = { s, c: await doc.render(i, { w: Math.min(400, 124 * doc.w / doc.h) }) }; ready.set(f.id, t); if (ready.size > 400) ready.delete(ready.keys().next().value); }
  const old = document.querySelectorAll('.fr')[work.frames.indexOf(f)]?.querySelector('canvas'); if (old && old !== t.c) old.replaceWith(t.c);
}
async function pump() {
  if (busyT) return; busyT = true;
  try { while (want.size) { if (stroke || playing) { await new Promise((r) => setTimeout(r, 250)); continue; } const id = want.values().next().value; want.delete(id); const i = work.frames.findIndex((f) => f.id === id); if (i >= 0) { await thumb(i); doc.evict(); } } } finally { busyT = false; }
}
async function thumbs() { if (isAnim()) timeline(); }
const inkOf = (i, l) => { const k = doc.key(i, l); return work.cells[k] || doc.mem.get(k)?.v; };
const frLabel = (f, i) => i + 1 + (f.hold > 1 ? ' ×' + f.hold : '');
function frameInfo() {
  const t = $('#f-info'); if (!t) return; const f = work.frames[doc.frame], [a, b] = rangeOf(work);
  t.textContent = `${doc.frame + 1}/${work.frames.length} | ${(startOf(work, doc.frame) / work.fps).toFixed(2)} de ${(ticks(work) / work.fps).toFixed(1)} s${work.range ? ` | trecho ${a + 1} a ${b + 1}` : ''}${f.note ? ' | ' + f.note : ''}`; $('#f-hold').textContent = 'Segurar ' + f.hold;
}
function setRange(k) {
  const [a, b] = rangeOf(work), id = work.frames[doc.frame].id, at = (x) => work.frames.findIndex((f) => f.id === x);
  if (!k) delete work.range; else if (k === 'sel') { const l = chosen(); work.range = { a: work.frames[l[0]].id, b: work.frames[l.at(-1)].id }; } else { work.range = { a: work.frames[a].id, b: work.frames[b].id, [k]: id }; if (at(work.range.a) > at(work.range.b)) work.range = { a: id, b: id }; }
  changed(); timeBar(); marksUI();
}
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2];
function timeBar() {
  const box = $('#tbar'); if (!box) return; const b = (n, l, f, txt) => el('button', { label: l, onclick: f }, icon(n), txt || ''), t = (txt, f, p, l) => el('button', { onclick: f, label: l || txt, ...(p === undefined ? {} : { pressed: p }) }, txt), y = [...box.children].map((r) => r.scrollLeft), css = 'width:auto;min-height:40px;padding:4px 8px';
  const go1 = () => [el('button', { id: 'b-play', className: 'primary', onclick: () => (playing ? stop() : play()) }, icon(playing ? 'stop' : 'play'), playing ? 'Parar' : 'Assistir'), b('left', 'Quadro anterior', () => go(doc.frame - 1)), b('right', 'Próximo quadro', () => go(doc.frame + 1))], more = t(opt.rows ? 'Menos ferramentas' : 'Mais ferramentas', () => { opt.rows = !opt.rows; keep(); timeBar(); requestAnimationFrame(keepView); }, !!opt.rows);
  const fps = el('select', { css, label: 'Quadros por segundo', onchange: (e) => { work.fps = +e.target.value; changed(); timeBar(); } }, [...new Set([...FPS, work.fps])].sort((x, z) => x - z).map((n) => el('option', { value: n, selected: n === work.fps }, n + ' por segundo'))), veg = el('button', { pressed: opt.onion, onclick: () => { opt.onion = opt.onion ? 0 : 1; keep(); timeBar(); onion().then(draw); } }, icon('onion'), 'Papel vegetal');
  const edit = () => [b('plus', 'Novo quadro vazio', () => addFrame(false), 'Novo'), b('copy', 'Duplicar', () => addFrame(true), 'Duplicar'), b('trash', 'Apagar', delFrame), t('−', () => hold(-1), undefined, 'Segurar menos'), el('b', { id: 'f-hold' }), t('+', () => hold(1), undefined, 'Segurar mais')];
  if (!opt.rows) box.replaceChildren(el('div', { className: 'row' }, go1(), edit(), veg, fps, sel.size > 0 && t(sel.size + ' escolhidos ×', () => { sel.clear(); selMode = false; timeBar(); }, true, 'Soltar a escolha'), more, el('span', { id: 'f-info', className: 'soft' })));
  else box.replaceChildren(el('div', { className: 'row' }, go1(), more, t('Sem parar', () => { opt.loop = opt.loop === false; keep(); timeBar(); }, opt.loop !== false, 'Recomeçar quando chegar ao fim'),
    el('select', { css, label: 'Velocidade de reprodução', onchange: (e) => { opt.speed = +e.target.value; keep(); if (playing) { stop(); play(); } } }, SPEEDS.map((n) => el('option', { value: n, selected: n === (opt.speed || 1) }, String(n).replace('.', ',') + '×'))),
    fps,
    t('Começo aqui', () => setRange('a')), t('Fim aqui', () => setRange('b')), sel.size > 1 && t('Só os escolhidos', () => setRange('sel')), work.range && t('Tocar tudo', () => setRange()), b('full', 'Ver em tela cheia', bigScreen), el('span', { id: 'f-info', className: 'soft' })),
  el('div', { className: 'row' }, edit(), b('undo', 'Mover para trás', () => shift(-1)), b('redo', 'Mover para frente', () => shift(1)),
    el('button', { id: 'sel-n', pressed: selMode, label: 'Escolher vários quadros: toque neles', onclick: () => { selMode = !selMode; if (!selMode) sel.clear(); timeBar(); } }, 'Escolher'), selMode && t('Todos', () => { work.frames.forEach((f) => sel.add(f.id)); timeBar(); }), t('Copiar', () => copySel(false)), t('Recortar', () => copySel(true)), clip && t('Colar', () => paste(true)), clip && t('Colar ligado', () => paste(false), undefined, 'Cola quadros que usam o mesmo desenho'), t('Repetir…', repeat), t('Inverter', reverse), t('Marcar…', markMenu), el('span', { id: 'lay-row', className: 'row' })),
  el('div', { className: 'row' }, veg, t('Ajustar', onionMenu, undefined, 'Ajustar o papel vegetal'), t('Trajetória', () => { opt.trail = !opt.trail; keep(); timeBar(); trail(); }, !!opt.trail, 'Mostra o caminho e o espaçamento do movimento'), el('button', { pressed: camOn, onclick: () => { camOn = !camOn; camBar(); timeBar(); draw(); } }, icon('cam'), 'Câmera'), el('button', { onclick: addAudio }, icon('music'), 'Áudio'), t('Ouvir ao mudar de quadro', () => { opt.scrub = !opt.scrub; keep(); timeBar(); }, !!opt.scrub),
    t('Grade de camadas', () => { opt.grade = !opt.grade; keep(); timeline(); }, !!opt.grade, 'Mostra uma linha por camada'), t('Largura pelo tempo', () => { opt.byTime = !opt.byTime; keep(); timeline(); }, !!opt.byTime), el('label', { className: 'row', css: 'font-size:13px;font-weight:700' }, 'Zoom', el('input', { type: 'range', min: 0.4, max: 2.5, step: 0.05, value: opt.tz || 1, label: 'Zoom da linha do tempo', css: 'width:110px', oninput: (e) => { opt.tz = +e.target.value; zoomT(); }, onchange: keep }))));
  [...box.children].forEach((r, i) => { r.scrollLeft = y[i] || 0; }); layerRow(); frameInfo(); marksUI();
}
function layerRow() {
  const box = $('#lay-row'); if (!box) return; const L = doc.L, linked = L.same?.[work.frames[doc.frame]?.id]; if (L.fixed) return box.replaceChildren(); const t = (n, f, l) => el('button', { onclick: f, label: l }, n);
  box.replaceChildren(el('span', { className: 'soft', css: 'font-size:13px' }, 'Nesta camada:'), ...(linked ? [t('Separar cópia', splitLayer, 'Deixa este quadro com um desenho próprio, começando por uma cópia'), t('Soltar', () => holdLayer(false), 'Volta ao desenho próprio deste quadro')] : [t('Manter o desenho anterior', () => holdLayer(true), 'Só esta camada continua com o desenho do quadro de trás')]));
}
function zoomT() { const t = $('#time'), z = opt.tz || 1; t.style.setProperty('--fh', Math.round(62 * z) + 'px'); t.style.setProperty('--fw', Math.max(26, Math.round(62 * z * clamp(doc.w / doc.h, 0.5, 2))) + 'px'); }
function timeline() {
  const t = $('#time'); t.hidden = !isAnim(); if (t.hidden) return; if (!$('#tbar')) t.replaceChildren(el('div', { id: 'tbar' }), el('div', { id: 'tracks', className: 'row' }), el('div', { id: 'frames' })); zoomT(); timeBar();
  const box = $('#frames'), x = box.scrollLeft, L = work.layers.map((l, i) => [l, i]).reverse(); eyes?.disconnect(); want.clear();
  eyes = new IntersectionObserver((es) => { for (const e of es) { const id = e.target.dataset.id; if (e.isIntersecting) want.add(id); else want.delete(id); } pump(); }, { root: box, rootMargin: '0px 200px' });
  const cols = work.frames.map((f, i) => {
    const b = el('button', { className: 'fr', label: 'Quadro ' + (i + 1) + (f.note ? ': ' + f.note : ''), data: { id: f.id } }, ready.get(f.id)?.c || mk(8, 8), el('span', {}, frLabel(f, i)), f.mark && MARKS[f.mark] && el('i', { css: 'background:' + MARKS[f.mark][1] }), work.cam?.on && work.cam.keys?.[f.id] && el('em', {}, '◆')); eyes.observe(b);
    const c = el('div', { className: 'col' }, b, opt.grade && L.map(([l, k]) => el('button', { className: 'xc' + (l.fixed ? ' fix' : l.same?.[f.id] ? ' same' : inkOf(i, k) ? ' ink' : ''), data: { f: i, l: k }, css: l.tag ? '--tag:' + l.tag : '', label: `${l.name}, quadro ${i + 1}`, onclick: async () => { if (doc.float) drop(true); doc.layer = k; layersUI(); await go(i); } }))); if (opt.byTime) c.style.setProperty('--n', f.hold); return c;
  });
  box.replaceChildren(...(opt.grade ? [el('div', { className: 'col names' }, el('div', { className: 'nh' }), L.map(([l, k]) => el('button', { className: 'nm', onclick: () => { doc.layer = k; layersUI(); marksUI(); layerRow(); } }, l.name)))] : []), ...cols); box.scrollLeft = x; marksUI(); tracksUI();
}
// Toque escolhe; arrastar (no dedo, depois de segurar) muda de lugar.
function dragFrames() {
  const box = $('#time'); let d = null; const all = () => [...document.querySelectorAll('.fr')], at = (x) => { const L = all(); for (let i = 0; i < L.length; i++) { const r = L[i].getBoundingClientRect(); if (x < r.left + r.width / 2) return i; } return L.length; }, idx = (e) => { const b = e.target.closest?.('.fr'); return b ? work.frames.findIndex((f) => f.id === b.dataset.id) : -1; };
  const line = (i) => { let l = $('#drop'); if (i == null) return l?.remove(); const L = all(), r = (L[i] || L.at(-1)).getBoundingClientRect(); if (!l) { l = el('div', { id: 'drop' }); document.body.append(l); } l.style.cssText = `left:${(i < L.length ? r.left : r.right) - 3}px;top:${r.top}px;height:${r.height}px`; };
  const lift = () => { if (!d) return; d.on = true; const id = work.frames[d.i].id; if (!sel.has(id)) { sel.clear(); d.solo = true; sel.add(id); } marksUI(); navigator.vibrate?.(15); };
  box.addEventListener('pointerdown', (e) => { const i = idx(e); if (i < 0 || e.button) return; if (playing) stop(); d = { i, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch', add: e.ctrlKey || e.metaKey, span: e.shiftKey }; if (d.touch) d.t = setTimeout(lift, 380); });
  addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return; if (!d.on) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return; if (d.touch) { clearTimeout(d.t); d = null; return; } lift(); }
    const fb = $('#frames'), r = fb.getBoundingClientRect(); if (e.clientX > r.right - 40) fb.scrollLeft += 14; if (e.clientX < r.left + 40) fb.scrollLeft -= 14; line(d.to = at(e.clientX));
  });
  addEventListener('touchmove', (e) => { if (d?.on) e.preventDefault(); }, { passive: false });
  const end = async (e, ok) => {
    if (!d || e.pointerId !== d.id) return; const q = d; d = null; clearTimeout(q.t); line(null);
    if (q.on) { if (ok && q.to != null) await moveTo(q.to); if (q.solo) sel.clear(); return marksUI(); } if (!ok) return; const id = work.frames[q.i]?.id; if (!id) return;
    if (q.span) { const [a, b] = [doc.frame, q.i].sort((x, y) => x - y); for (let i = a; i <= b; i++) sel.add(work.frames[i].id); } else if (q.add || selMode) { if (sel.has(id)) sel.delete(id); else sel.add(id); } else sel.clear(); await go(q.i); if (q.span || q.add || selMode) timeBar();
  };
  addEventListener('pointerup', (e) => end(e, true)); addEventListener('pointercancel', (e) => end(e, false)); box.addEventListener('contextmenu', (e) => e.target.closest('.fr') && e.preventDefault());
  box.addEventListener('keydown', (e) => { const i = idx(e); if (i >= 0 && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); go(i); } });
}

// ---------- câmera ----------
let camOn = false, camDrag = null; const camNow = () => camAt(work, startOf(work, doc.frame));
function camera() { return (work.cam ||= { on: true, aspect: '', keys: {} }); }
function setCam(v, done) { const c = camera(), id = work.frames[doc.frame].id; c.on = true; c.keys = { ...c.keys, [id]: { ...camNow(), ...v } }; if (done) { changed(); timeline(); camBar(); } draw(); }
function camBar() {
  let b = $('#cambar'); if (!b) { b = el('div', { id: 'cambar' }); $('#area').append(b); } b.hidden = !camOn || !isAnim(); if (b.hidden) return; const c = camNow(), C = work.cam, id = work.frames[doc.frame].id, key = C?.keys?.[id];
  const r = (n, v, a, z, s, f, txt) => { const o = el('b', {}, txt(v)); return el('label', {}, n + ' ', o, el('input', { type: 'range', min: a, max: z, step: s, value: v, label: n, oninput: (e) => { o.textContent = txt(+e.target.value); setCam(f(+e.target.value)); }, onchange: (e) => setCam(f(+e.target.value), true) })); };
  b.replaceChildren(...[r('Zoom', Math.log2(c.z), -1, 3, 0.01, (v) => ({ z: 2 ** v }), (v) => Math.round(2 ** v * 100) + '%'), r('Giro', Math.round(c.r * 180 / Math.PI), -180, 180, 1, (v) => ({ r: v * Math.PI / 180 }), (v) => v + '°'),
    el('button', { onclick: () => setCam({}, true), className: key ? '' : 'primary' }, key ? 'Posição marcada ◆' : 'Marcar posição'), key && el('button', { onclick: () => { const k = { ...C.keys }; delete k[id]; C.keys = k; changed(); timeline(); camBar(); draw(); } }, 'Tirar marca'), el('button', { onclick: () => setCam({ ...CAM0 }, true) }, 'Centralizar'),
    key && el('select', { label: 'Movimento até a próxima marca', onchange: (e) => setCam({ e: e.target.value }, true) }, Object.entries(EASE).map(([k, v]) => el('option', { value: k, selected: k === (c.e || 'suave') }, v[0]))), el('select', { label: 'Formato da tela', onchange: (e) => { const q = camera(); q.on = true; q.aspect = e.target.value; changed(); camBar(); draw(); } }, Object.entries(ASPECTS).map(([k, n]) => el('option', { value: k, selected: k === (C?.aspect || '') }, n))),
    el('button', { pressed: opt.safe !== false, onclick: () => { opt.safe = opt.safe === false; keep(); camBar(); draw(); } }, 'Áreas seguras'), C && el('button', { pressed: C.on, onclick: () => { C.on = !C.on; changed(); timeline(); camBar(); draw(); } }, C.on ? 'Câmera ligada' : 'Câmera desligada'), el('button', { onclick: () => { camOn = false; camBar(); timeBar(); draw(); } }, 'Fechar')].filter(Boolean));
}
function camGuide() {
  const B = camBox(work), c = camNow(), w = B.w / c.z, h = B.h / c.z, q = 1 / view.s, big = 1e5; g.save(); g.translate(c.x * doc.w, c.y * doc.h); g.rotate(c.r);
  g.beginPath(); g.rect(-big, -big, 2 * big, 2 * big); g.rect(-w / 2, -h / 2, w, h); g.fillStyle = 'rgba(34,29,51,.45)'; g.fill('evenodd'); g.lineWidth = 3 * q; g.strokeStyle = work.cam?.on === false ? '#8d949c' : '#ffd23f'; g.strokeRect(-w / 2, -h / 2, w, h);
  if (opt.safe !== false) { g.lineWidth = 1.5 * q; g.setLineDash([8 * q, 6 * q]); for (const k of [0.9, 0.8]) g.strokeRect(-w / 2 * k, -h / 2 * k, w * k, h * k); g.setLineDash([]); g.beginPath(); g.moveTo(-12 * q, 0); g.lineTo(12 * q, 0); g.moveTo(0, -12 * q); g.lineTo(0, 12 * q); g.stroke(); } g.restore();
}

// ---------- trilhas de áudio da animação: várias faixas, corte, volume, silenciar, isolar; tocam junto e vão para o vídeo ----------
let actx = null, voices = [], waves = new Map(), vn = 0;
const AC = () => (actx ??= new AudioContext());
async function addAudio() {
  const i = el('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac', multiple: true }); i.onchange = async () => {
    for (const f of i.files) { try { await AC().decodeAudioData(await f.arrayBuffer()); } catch { toast('Não consegui abrir ' + f.name + '. Tente MP3, WAV, OGG, FLAC ou M4A.', 6000); continue; } await putAudio(f, f.name); }
    changed(); tracksUI();
  }; i.click();
}
async function putAudio(blob, name) { const id = uid(); await db.put('media', { id, blob, name }); work.media = [...(work.media || []), id]; work.audio = [...(work.audio || []), { id, name, at: 0, vol: 1, mute: false }]; }
async function buffer(tr) { if (!waves.has(tr.id)) { const r = await db.get('media', tr.id); waves.set(tr.id, r ? await AC().decodeAudioData(await r.blob.arrayBuffer()).catch(() => null) : null); } return waves.get(tr.id); }
async function tracksUI() {
  const box = $('#tracks'); if (!box) return; const l = work.audio || []; box.hidden = !l.length; if (!l.length) return box.replaceChildren(); const now = startOf(work, doc.frame) / work.fps, x0 = box.scrollLeft;
  const rows = await Promise.all(l.map(async (tr) => {
    const c = mk(240, 34), q = c.getContext('2d'), b = await buffer(tr), a = tr.in || 0, z = Math.min(tr.out ?? Infinity, b?.duration || 0), len = z - a; c.style.cssText = 'width:160px;height:24px;border-radius:6px;background:#edf3f6';
    if (b && len > 0) { const d = b.getChannelData(0), o = Math.floor(a * b.sampleRate), k = Math.max(1, Math.floor(len * b.sampleRate / 240)); q.fillStyle = heard(l).includes(tr) ? '#c81f42' : '#aaa'; for (let x = 0; x < 240; x++) { let m = 0; for (let j = o + x * k; j < o + (x + 1) * k; j += 8) m = Math.max(m, Math.abs(d[j] || 0)); q.fillRect(x, 17 - m * 15, 1, Math.max(1, m * 30)); } const p = (now - tr.at) / len; if (p >= 0 && p <= 1) { q.fillStyle = '#221d33'; q.fillRect(p * 240 - 1, 0, 3, 34); } }
    const swap = (...n) => { work.audio = work.audio.flatMap((x) => (x === tr ? n : [x])); changed(); tracksUI(); }, upd = (v) => swap({ ...tr, ...v }), t = (n, lb, f, p) => el('button', { label: lb, onclick: f, ...(p === undefined ? {} : { pressed: !!p }) }, n), inside = b && now > tr.at + 0.01 && now < tr.at + len - 0.01, at = a + now - tr.at;
    return el('span', { className: 'row trk' }, c, el('small', { css: 'max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, b ? tr.name : tr.name + ' (sumiu)'), t('◂', 'Começar um quadro antes', () => upd({ at: Math.max(0, +(tr.at - 1 / work.fps).toFixed(4)) })), el('small', {}, `+${Math.round(tr.at * work.fps)}q`), t('▸', 'Começar um quadro depois', () => upd({ at: +(tr.at + 1 / work.fps).toFixed(4) })), t('Aqui', 'Começar no quadro atual', () => upd({ at: +now.toFixed(4) })),
      inside && t('Dividir', 'Dividir no quadro atual', () => swap({ ...tr, out: at }, { ...tr, in: at, at: +now.toFixed(4) })), inside && t('Cortar antes', 'Tirar o que vem antes do quadro atual', () => upd({ in: at, at: +now.toFixed(4) })), inside && t('Cortar depois', 'Tirar o que vem depois do quadro atual', () => upd({ out: at })),
      el('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: tr.vol, label: 'Volume', css: 'width:70px', onchange: (e) => upd({ vol: +e.target.value }) }), t('Mudo', 'Silenciar', () => upd({ mute: !tr.mute }), tr.mute), t('Só esta', 'Ouvir só esta faixa', () => upd({ solo: !tr.solo }), tr.solo), t('×', 'Tirar', () => swap()));
  })); if (box.isConnected && l === work.audio) { box.replaceChildren(...rows); box.scrollLeft = x0; }
}
// Toca as faixas a partir de um tique. Devolve o instante (relógio do áudio) em que esse tique soa, ou null sem som.
async function startVoices(from, n = Infinity) {
  stopVoices(); const l = heard(work.audio); if (!l.length) return null; const me = vn, c = AC(), sp = n === 1 ? 1 : opt.speed || 1, bufs = await Promise.all(l.map(buffer)); await Promise.race([c.resume(), new Promise((r) => setTimeout(r, 800))]); if (me !== vn || c.state !== 'running') return null;
  const t0 = c.currentTime + 0.05, a = from / work.fps; l.forEach((tr, i) => { const b = bufs[i], v = b && voice(tr, b.duration, a, a + n / work.fps); if (!v) return; const s = c.createBufferSource(), q = c.createGain(); q.gain.value = tr.vol; s.buffer = b; s.playbackRate.value = sp; s.connect(q).connect(c.destination); s.start(t0 + v.when / sp, v.off, v.dur); voices.push(s); }); return t0;
}
function stopVoices() { vn++; for (const v of voices) try { v.stop(); } catch {} voices = []; }
// Mistura as faixas num AudioBuffer só, do segundo `from` em diante (para o vídeo).
async function mixAudio(from, seconds) {
  const rate = 48000, oc = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * rate)), rate); let any = false;
  for (const tr of heard(work.audio)) { const b = await buffer(tr), v = b && voice(tr, b.duration, from, from + seconds); if (!v) continue; any = true; const s = oc.createBufferSource(), q = oc.createGain(); q.gain.value = tr.vol; s.buffer = b; s.connect(q).connect(oc.destination); s.start(v.when, v.off, v.dur); }
  return any ? oc.startRendering() : null;
}
async function audioEnd() { let e = 0; for (const tr of heard(work.audio)) { const b = await buffer(tr); if (b) e = Math.max(e, tr.at + Math.min(b.duration, tr.out ?? Infinity) - (tr.in || 0)); } return e; }

// ---------- reprodução ----------
const say = (t) => { const h = $('#hint'); h.hidden = !t; h.textContent = t || ''; };
const reel = new Map(); let reelW = 0; // quadros prontos da última reprodução: só os que mudaram são refeitos
async function play() {
  if (playing) return; if (doc.float) drop(true); const [a, b] = rangeOf(work), n = b - a + 1, w = Math.round(Math.min(doc.w, 1280, Math.sqrt(260e6 / 4 / n * doc.w / doc.h))), p = { tick: 0, list: [] }; if (w !== reelW) { reel.clear(); reelW = w; } playing = p; timeBar();
  const live = new Set(work.frames.slice(a, b + 1).map((f) => f.id)); for (const k of [...reel.keys()]) if (!live.has(k)) reel.delete(k); let last = performance.now();
  try {
    for (let i = a; i <= b; i++) {
      const f = work.frames[i], s = doc.sig(i); let r = reel.get(f.id); if (r?.s !== s) { r = { s, c: await doc.render(i, { w, paper: false, out: true }) }; reel.set(f.id, r); doc.evict(); } p.list.push(r.c); if (playing !== p) return;
      if (performance.now() - last > 60) { say(`Preparando ${i - a + 1}/${n}`); await new Promise((r2) => setTimeout(r2)); last = performance.now(); }
    }
  } catch (e) { console.error(e); playing = null; timeBar(); return toast('Não consegui preparar a animação.'); } finally { say(); }
  if (playing !== p) return; p.a = a; p.from = startOf(work, a); p.end = startOf(work, b) + work.frames[b].hold; const sp = opt.speed || 1; let wall, t0;
  const begin = async () => { wall = null; t0 = await startVoices(p.from, p.end - p.from); wall = performance.now(); }; p.tick = p.from; await begin(); if (playing !== p) return stopVoices(); p.on = true; draw();
  // O tempo vem do relógio (do áudio, quando há som), não da tela: se o aparelho engasgar, pula desenho em vez de atrasar.
  const loop = () => {
    if (playing !== p) return; requestAnimationFrame(loop); if (wall == null) return; const s = t0 != null ? actx.currentTime - t0 : (performance.now() - wall) / 1000, len = p.end - p.from; let k = Math.floor(Math.max(0, s) * work.fps * sp + 1e-6);
    if (k >= len) { if (opt.loop === false) { p.tick = p.end - 1; return stop(); } if (t0 != null) { begin(); k = 0; } else { wall += Math.floor(k / len) * len / work.fps / sp * 1000; k %= len; } }
    if (p.tick !== p.from + k) { p.tick = p.from + k; p.shown = (p.shown || 0) + 1; paint(); }
  }; requestAnimationFrame(loop);
}
function stop() { const p = playing; stopVoices(); playing = null; say(); timeBar(); if (p?.on) go(frameAt(work, p.tick), true); else { doc.refresh(); draw(); } }
function playScene(w, h) { // dentro da folha; com câmera, a moldura final ocupa a folha
  const p = playing, i = p.on ? frameAt(work, p.tick) : doc.frame, src = p.on ? p.list[i - p.a] : doc.comp; if (!src) return;
  if (!work.cam?.on) { g.drawImage(src, 0, 0, w, h); return; } const B = camBox(work), k = Math.min(w / B.w, h / B.h), W = B.w * k, H = B.h * k; g.fillStyle = '#221d33'; g.fillRect(0, 0, w, h); g.save(); g.translate((w - W) / 2, (h - H) / 2); if (work.paper === 'none') { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); } shoot(g, src, work, p.on ? p.tick : startOf(work, i), W, H); g.restore();
}
async function bigScreen() { const a = $('#area'); if (document.fullscreenElement) return document.exitFullscreen(); try { await a.requestFullscreen(); } catch { ed.classList.add('focus'); requestAnimationFrame(fit); toast('Toque no botão de painéis para voltar.'); } if (!playing) play(); }
document.addEventListener('fullscreenchange', () => requestAnimationFrame(() => { if (doc) fit(); }));

// ---------- cor ----------
let hsv = [350, 0.8, 0.8];
function toHsv(c) { const [r, q, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), m = Math.max(r, q, b), d = m - Math.min(r, q, b); let h = !d ? hsv[0] : m === r ? ((q - b) / d) % 6 * 60 : m === q ? ((b - r) / d + 2) * 60 : ((r - q) / d + 4) * 60; if (h < 0) h += 360; return [h, m ? d / m : 0, m]; }
function toHex([h, s, v]) { const f = (n) => { const k = (n + h / 60) % 6; return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255).toString(16).padStart(2, '0'); }; return '#' + f(5) + f(3) + f(1); }
function setColor(c, from) { opt.color = c; if (!from) hsv = toHsv(c); keep(); colorUI(); if (opt.tool === 'eraser' || opt.tool === 'pick') setTool('brush'); }
function colorUI() {
  const c = $('#sv'); if (!c) return; c.width = 246; c.height = 138; const q = c.getContext('2d'); q.fillStyle = `hsl(${hsv[0]} 100% 50%)`; q.fillRect(0, 0, 246, 138); let l = q.createLinearGradient(0, 0, 246, 0); l.addColorStop(0, '#fff'); l.addColorStop(1, '#fff0'); q.fillStyle = l; q.fillRect(0, 0, 246, 138); l = q.createLinearGradient(0, 0, 0, 138); l.addColorStop(0, '#0000'); l.addColorStop(1, '#000'); q.fillStyle = l; q.fillRect(0, 0, 246, 138);
  q.beginPath(); q.arc(hsv[1] * 246, (1 - hsv[2]) * 138, 8, 0, 7); q.lineWidth = 3; q.strokeStyle = hsv[2] > 0.6 ? '#221d33' : '#fff'; q.stroke(); $('#hue').value = hsv[0]; const n = $('.now'); if (n) n.style.background = opt.color;
}
const PAL = ['#ffe9dc', '#f3c5a3', '#b87850', '#5f3926', '#221d33', '#ffffff', '#c81f42', '#ff9b54', '#ffd23f', '#57b894', '#5b9be0', '#8f7ad6'];
function recents() { const p = $('#recent'); if (p) p.replaceChildren(...opt.recent.map(sw)); }
const sw = (c) => { const b = el('button', { label: 'Cor ' + c, onclick: () => setColor(c) }); b.style.setProperty('--c', c); return b; };

// ---------- painel lateral ----------
function sample(id) { const c = mk(200, 52), q = new Doc({ w: 200, h: 52, type: 'draw', layers: [newLayer('x')], frames: [{ id: 'a' }], cells: {}, id: 'x' }); q.begin({ brush: id, color: '#221d33', size: Math.min(26, BRUSHES[id].def * 0.5 + 5), opacity: 1 }, { x: 18, y: 32, p: 0.1 }); for (let i = 1; i <= 24; i++) q.extend({ x: 18 + i * 6.8, y: 26 + Math.sin(i / 3.4) * -11, p: Math.sin(i / 24 * Math.PI) }); q.end(); c.getContext('2d').drawImage(q.comp, 0, 0); return c; }
const samples = {};
async function brush() { const k = await editBrush(opt, opt.brush); if (!k) return; delete samples[k]; keep(); setTool('brush'); side(); }
function side() {
  const s = $('#side'), y = s.scrollTop, sv = el('canvas', { id: 'sv' }), hue = el('input', { id: 'hue', type: 'range', min: 0, max: 359, label: 'Matiz', oninput: (e) => { hsv[0] = +e.target.value; setColor(toHex(hsv), true); } });
  const pickSV = (e) => { if (!e.buttons) return; const r = sv.getBoundingClientRect(); hsv[1] = clamp((e.clientX - r.left) / r.width, 0, 1); hsv[2] = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); setColor(toHex(hsv), true); }; sv.onpointerdown = (e) => { sv.setPointerCapture(e.pointerId); pickSV(e); }; sv.onpointermove = pickSV;
  s.replaceChildren(sv, hue, el('div', { className: 'pal', id: 'recent' }), el('div', { className: 'pal' }, PAL.map(sw)),
    el('h3', {}, 'Pincéis'), el('div', { className: 'brushes' }, Object.entries(BRUSHES).map(([id, b]) => el('button', { pressed: id === opt.brush, onclick: () => { opt.brush = id; setTool('brush'); side(); } }, samples[id] ??= sample(id), b.name))),
    el('div', { className: 'row', css: 'gap:5px;margin-top:6px;font-size:13px' }, el('button', { onclick: brush }, isMine(opt.brush) ? 'Ajustar' : 'Criar a partir deste'), isMine(opt.brush) && el('button', { onclick: () => { const b = BRUSHES[opt.brush], k = 'meu-' + newId(); opt.brushes[k] = { ...b, name: (b.name + ' 2').slice(0, 24) }; loadBrushes(opt); opt.brush = k; keep(); side(); } }, 'Duplicar'), el('button', { onclick: () => shareBrushes(opt) }, 'Guardar em arquivo'), el('button', { onclick: () => importBrushes(opt, () => { keep(); side(); }) }, 'Abrir arquivo')),
    el('h3', {}, 'Camadas', el('button', { label: 'Nova camada', onclick: addLayer }, icon('plus'))), el('div', { id: 'layers' }));
  layersUI(); recents(); colorUI(); s.scrollTop = y;
}
function layersUI() {
  maskBar(); const box = $('#layers'), L = doc.L, upd = () => { doc.refresh(); draw(); layersUI(); changed(); }, b = (n, p, f) => el('button', { pressed: p, onclick: f }, n);
  const list = work.layers.map((l, i) => el('div', { className: 'lay' + (i === doc.layer ? ' on' : '') + (l.clip ? ' clip' : ''), data: { l: i }, css: l.tag ? 'border-left:7px solid ' + l.tag : '', onclick: () => { closeAdj(); if (i === doc.layer) openLayer = !openLayer; if (doc.float) drop(true); doc.layer = i; layersUI(); if (isAnim()) { marksUI(); layerRow(); trail(); if (opt.onion && on().what === 'camada') onion(); } } }, el('button', { label: l.visible ? 'Esconder' : 'Mostrar', onclick: (e) => { e.stopPropagation(); l.visible = !l.visible; upd(); } }, icon(l.visible ? 'eye' : 'off')), small(i), el('div', { css: 'min-width:0' }, el('b', {}, l.name), el('small', {}, [doc.solo === l.id && 'isolada', l.ref && 'referência', l.fixed && isAnim() && 'igual em todos', l.clip && 'recortada', l.mask && (doc.onMask && l === doc.L ? 'editando a máscara' : 'com máscara'), l.lock && 'alfa travado', l.locked && 'travada', l.blend !== 'source-over' && BLENDS.find((x) => x[0] === l.blend)[1], l.opacity < 1 && Math.round(l.opacity * 100) + '%'].filter(Boolean).join(', ')))));
  if (openLayer) list[doc.layer] = el('div', {}, list[doc.layer], el('div', { className: 'lopt' }, el('div', { className: 'row' }, b(icon('up'), false, () => swapL(1)), b(icon('down'), false, () => swapL(-1)), b('Nome', false, renameL), b(icon('copy'), false, dupL), b(icon('trash'), false, delL)),
    el('div', { className: 'row' }, b('Recortar na de baixo', L.clip, () => { L.clip = !L.clip; upd(); }), b('Travar alfa', L.lock, () => { L.lock = !L.lock; upd(); }), b('Travar', L.locked, () => { L.locked = !L.locked; upd(); }), b('Juntar com a de baixo', false, mergeL), isAnim() && b('Igual em todos os quadros', L.fixed, fixL)),
    el('div', { className: 'row' }, b('Ver só esta', doc.solo === L.id, () => { doc.solo = doc.solo === L.id ? null : L.id; doc.refresh(); draw(); layersUI(); }), b('Referência (não exporta)', !!L.ref, () => { if (L.ref) delete L.ref; else L.ref = true; upd(); }), isAnim() && b('Fora do papel vegetal', !!L.noOnion, () => { if (L.noOnion) delete L.noOnion; else L.noOnion = true; upd(); onion(); }), b(L.folder ? 'Pasta: ' + L.folder : 'Pôr em pasta', !!L.folder, folderL), b('Ajustar cores', false, openAdj)),
    el('div', { className: 'row' }, !L.mask && b(doc.sel ? 'Criar máscara da seleção' : 'Criar máscara', false, newMask), L.mask && b('Editar máscara', doc.onMask, () => editMask(!doc.onMask)), L.mask && b('Aplicar', false, applyMask), L.mask && b('Tirar máscara', false, () => { delete L.mask; afterL(); toast('Máscara retirada: o desenho voltou inteiro. Dá para desfazer.'); })),
    el('div', { className: 'pal', css: 'margin:0 0 8px' }, ['', '#c81f42', '#ff9b54', '#ffd23f', '#57b894', '#5b9be0', '#8f7ad6'].map((c) => { const x = el('button', { label: c ? 'Etiqueta de cor' : 'Sem etiqueta', onclick: () => { if (c) L.tag = c; else delete L.tag; upd(); if (isAnim()) timeline(); } }, c ? '' : '×'); x.style.setProperty('--c', c || '#fff'); return x; })),
    el('select', { onchange: (e) => { L.blend = e.target.value; upd(); } }, BLENDS.map(([v, n]) => el('option', { value: v, selected: v === L.blend }, n))), el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: L.opacity, label: 'Opacidade', oninput: (e) => { L.opacity = +e.target.value; doc.refresh(); draw(); }, onchange: upd })));
  const out = []; for (let i = work.layers.length - 1, cur = null; i >= 0; i--) { const f = work.layers[i].folder || null; if (f && f !== cur) out.push(folderRow(f)); cur = f; if (!f || !(opt.fold ||= {})[f]) out.push(list[i]); }
  box.replaceChildren(...out);
}
// Pasta: um nome comum a várias camadas. Esconder, travar e recolher valem para todas.
function folderRow(f) {
  const l = work.layers.filter((x) => x.folder === f), vis = l.some((x) => x.visible), lock = l.every((x) => x.locked), all = (k, v) => (e) => { e.stopPropagation(); for (const x of l) x[k] = v; doc.refresh(); draw(); layersUI(); changed(); };
  return el('div', { className: 'fold', onclick: () => { opt.fold[f] = !opt.fold[f]; keep(); layersUI(); } }, el('button', { label: vis ? 'Esconder a pasta' : 'Mostrar a pasta', onclick: all('visible', !vis) }, icon(vis ? 'eye' : 'off')), el('b', {}, (opt.fold?.[f] ? '▸ ' : '▾ ') + f + ' (' + l.length + ')'), el('button', { pressed: lock, onclick: all('locked', !lock) }, lock ? 'Travada' : 'Travar'));
}
async function folderL() {
  const L = doc.L, names = [...new Set(work.layers.map((x) => x.folder).filter(Boolean))], n = await ask('Pasta da camada', (c) => { const i = el('input', { type: 'text', value: L.folder || '', maxLength: 24, placeholder: 'Ex.: Cenário', css: 'margin-top:12px' }); return [i, names.length ? el('div', { className: 'row' }, names.map((x) => el('button', { onclick: () => c(x) }, x))) : null, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(i.value.trim() || '-') }, 'Salvar'), L.folder && el('button', { onclick: () => c('-') }, 'Tirar da pasta'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!n) return; if (n === '-') delete L.folder; else L.folder = n; afterL();
}
function small(i) { const c = mk(92, 72), q = c.getContext('2d'), s = doc.peek(doc.key(doc.frame, i)), k = Math.min(92 / doc.w, 72 / doc.h); if (s) q.drawImage(s, (92 - doc.w * k) / 2, (72 - doc.h * k) / 2, doc.w * k, doc.h * k); return c; }
function layerThumb() { document.querySelectorAll('.lay').forEach((b) => { const i = +b.dataset.l; if (work.layers[i]) b.querySelector('canvas')?.replaceWith(small(i)); }); }
function afterL() { if (doc.solo && !work.layers.some((L) => L.id === doc.solo)) doc.solo = null; doc.refresh(); draw(); layersUI(); changed(); if (isAnim()) timeline(); onion(); }
function addLayer() { if (work.layers.length >= 24) return toast('O limite é de 24 camadas.'); const f = doc.L.folder; work.layers.splice(doc.layer + 1, 0, newLayer('Camada ' + (work.layers.length + 1), f ? { folder: f } : {})); doc.layer++; afterL(); }
function swapL(d) { const i = doc.layer, j = i + d; if (j < 0 || j >= work.layers.length) return; [work.layers[i], work.layers[j]] = [work.layers[j], work.layers[i]]; doc.layer = j; afterL(); }
async function renameL() { const L = doc.L, n = await ask('Nome da camada', (c) => { const i = el('input', { type: 'text', value: L.name, maxLength: 30, css: 'margin-top:12px' }); return [i, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(i.value.trim()) }, 'Salvar'))]; }); if (n) { L.name = n; afterL(); } }
async function allKeys(l) { const out = [], seen = new Set(), fixed = work.layers[l].fixed || !isAnim(); for (let f = 0; f < (fixed ? 1 : work.frames.length); f++) { const k = doc.key(f, l); if (seen.has(k)) continue; seen.add(k); await doc.load(k); out.push([f, k]); } return out; }
async function dupL() { if (work.layers.length >= 24) return toast('O limite é de 24 camadas.'); const i = doc.layer, L = newLayer(doc.L.name + ' cópia'), keys = await allKeys(i); Object.assign(L, { ...doc.L, id: L.id, name: L.name }); if (L.same) L.same = { ...L.same }; if (L.mask) { const m = await doc.load(doc.maskKey(L)); L.mask = newId(); if (m) { doc.own(doc.maskKey(L)).getContext('2d').drawImage(m, 0, 0); doc.touch(doc.maskKey(L)); } } work.layers.splice(i + 1, 0, L); for (const [f, k] of keys) { const s = doc.peek(k); if (s) { const n = doc.key(f, i + 1); doc.own(n).getContext('2d').drawImage(s, 0, 0); doc.touch(n); } } doc.layer = i + 1; afterL(); }
function delL() { if (work.layers.length < 2) return toast('O desenho precisa de pelo menos uma camada.'); work.layers.splice(doc.layer, 1); doc.layer = Math.max(0, doc.layer - 1); afterL(); toast('Camada apagada. Dá para desfazer.'); }
async function mergeL() {
  const i = doc.layer; if (!i) return toast('Não há camada embaixo.'); const A = work.layers[i - 1], B = work.layers[i]; if (!!A.fixed !== !!B.fixed && isAnim()) return toast('Só dá para juntar camadas do mesmo tipo.');
  const M = { ...newLayer(A.name), fixed: A.fixed, clip: A.clip, blend: A.blend, opacity: 1, ...(A.folder ? { folder: A.folder } : {}) }, one = A.fixed || !isAnim(), seen = new Map();
  for (let f = 0; f < (one ? 1 : work.frames.length); f++) { const k = doc.key(f, i), ka = doc.key(f, i - 1), pair = ka + '|' + k, me = one ? 'fixo' : work.frames[f].id; if (seen.has(pair)) { (M.same ||= {})[me] = seen.get(pair); continue; } seen.set(pair, me); for (const x of [A, B]) if (x.mask) await doc.load(doc.maskKey(x)); const s = doc.masked(await doc.load(k), B), a = doc.masked(await doc.load(ka), A), nk = me + '.' + M.id, q = doc.own(nk).getContext('2d'); if (a) { q.globalAlpha = A.opacity; q.drawImage(a, 0, 0); } if (s) { q.globalAlpha = B.opacity; q.globalCompositeOperation = B.clip ? 'source-atop' : B.blend; q.drawImage(s, 0, 0); } q.globalAlpha = 1; q.globalCompositeOperation = 'source-over'; doc.touch(nk); }
  work.layers.splice(i - 1, 2, M); doc.layer = i - 1; afterL();
}
async function fixL() { const L = doc.L, i = doc.layer, cur = doc.peek(doc.key(doc.frame, i)); L.fixed = !L.fixed; const k = doc.key(doc.frame, i); if (cur && !work.cells[k]) { doc.own(k).getContext('2d').drawImage(cur, 0, 0); doc.touch(k); } await doc.ensure(doc.frame); afterL(); }

// ---------- barra de cima e ferramentas ----------
const TOOLS = [['brush', 'Pincel'], ['eraser', 'Borracha'], ['fill', 'Balde'], ['pick', 'Conta-gotas'], ['select', 'Selecionar: retângulo, elipse, área, cor'], ['lasso', 'Laço: selecionar e mover'], ['move', 'Mover e transformar'], ['liquify', 'Caneta mágica (liquify): empurrar, inchar, encolher'], ['shape', 'Formas'], ['text', 'Texto']];
function setTool(t) { if (doc.float) drop(true); if (t === 'liquify' && opt.tool === 'liquify') { const l = ['empurrar', 'inchar', 'encolher']; opt.liq = l[(l.indexOf(opt.liq || 'empurrar') + 1) % 3]; } if (t === 'liquify') toast('Caneta mágica: ' + (opt.liq || 'empurrar') + ' (toque de novo para trocar; a força é a opacidade)', 2200); if (t === 'shape' && opt.tool === 'shape') { const l = ['linha', 'retangulo', 'elipse']; opt.shape = l[(l.indexOf(opt.shape) + 1) % 3]; } opt.tool = t; sd = null; keep(); selBar(); document.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === t)); if (t === 'shape') toast({ linha: 'Linha', retangulo: 'Retângulo', elipse: 'Elipse' }[opt.shape] + ' (toque de novo para trocar)', 1800); sliders(); draw(); }
function sliders() { const a = $('#s-size'); if (!a) return; a.value = Math.sqrt(size()); $('#n-size').textContent = size(); $('#s-op').value = opt.opacity; $('#n-op').textContent = Math.round(opt.opacity * 100) + '%'; }
function chrome() {
  const hid = new Set(opt.ui?.off || []), ord = opt.ui?.ord || [], at = (k) => { const i = ord.indexOf(k); return i < 0 ? TOOLS.findIndex((t) => t[0] === k) : i; };
  $('#tools').replaceChildren(...TOOLS.filter(([k]) => !hid.has(k)).sort((a, b) => at(a[0]) - at(b[0])).map(([id, n]) => el('button', { data: { t: id }, pressed: opt.tool === id, label: n, onclick: () => setTool(id) }, icon(id))), el('div', { className: 'now' }),
    el('label', { className: 'vs' }, 'Grossura', el('input', { id: 's-size', type: 'range', min: 1, max: 17.5, step: 0.1, oninput: (e) => { const v = Math.max(1, Math.round(e.target.value ** 2)); if (opt.tool === 'liquify') opt.liqSize = v; else if (opt.tool === 'eraser') opt.eraser = v; else opt.sizes[opt.brush] = v; sliders(); }, onchange: keep }), el('span', { id: 'n-size' })),
    el('label', { className: 'vs' }, 'Opacidade', el('input', { id: 's-op', type: 'range', min: 0.05, max: 1, step: 0.01, oninput: (e) => { opt.opacity = +e.target.value; sliders(); }, onchange: keep }), el('span', { id: 'n-op' })));
  $('#top').replaceChildren(el('button', { label: 'Voltar', onclick: leave }, icon('left')), el('input', { type: 'text', value: work.name, label: 'Nome do trabalho', maxLength: 40, oninput: (e) => { work.name = e.target.value.trim() || 'Sem título'; changed(); } }), el('span', { id: 'saved' }, 'Salvo'),
    el('button', { id: 'b-undo', label: 'Desfazer', onclick: () => doUndo(true) }, icon('undo')), el('button', { id: 'b-redo', label: 'Refazer', onclick: () => doUndo(false) }, icon('redo')), el('button', { label: 'Ajustar à tela', onclick: fit }, icon('full')), el('span', { className: 'sp' }),
    el('button', { onclick: () => { const n = !ed.classList.contains('open'); if (innerWidth > 820) ed.classList.toggle('focus'); else ed.classList.toggle('open', n); requestAnimationFrame(keepView); }, label: 'Mostrar ou esconder painéis' }, icon('layers')), !work.cut && !work.vt && el('button', { onclick: resizeMenu, label: 'Mudar o tamanho' }, `${work.w} x ${work.h}`), el('button', { onclick: settings }, icon('gear'), 'Guias'), el('button', { onclick: () => $('#f-img').click() }, icon('plus'), 'Importar'), el('button', { className: 'primary', onclick: exportMenu }, icon('export'), 'Exportar')); buttons(); sliders();
}
function settings() {
  return ask('Guias e caneta', (c) => { const t = (k, n, f) => el('button', { pressed: opt[k], onclick: (e) => { opt[k] = !opt[k]; keep(); e.currentTarget.setAttribute('aria-pressed', opt[k]); f?.(); draw(); } }, n), r = (k, n, a, b) => el('label', { className: 'f' }, n, el('input', { type: 'range', min: a, max: b, step: 0.05, value: opt[k], css: 'width:100%', oninput: (e) => { opt[k] = +e.target.value; keep(); } }));
    return [el('div', { className: 'row' }, t('mirror', 'Simetria'), t('grid', 'Regra dos terços'), t('persp', 'Perspectiva de 2 pontos'), t('finger', 'Desenhar com o dedo'), t('softEr', 'Borracha com a ponta do pincel'), t('fast', 'Caneta sem atraso', () => toast('Feche e abra o desenho para valer por completo. Desligue só se a tela piscar.', 5000))), r('stab', 'Estabilizador do traço', 0, 1), r('press', 'Leveza da caneta (mais = não precisa apertar)', 0.4, 2.5), r('tilt', 'Inclinação da S Pen: deitar a caneta alarga o lápis (0 = desligado)', 0, 1),
      el('label', { className: 'f' }, 'Papel', el('div', { className: 'row', css: 'margin-top:6px' }, [['#ffffff', 'Branco'], ['#f5ecd9', 'Creme'], ['#8d94a0', 'Cinza'], ['#221d33', 'Escuro'], ['none', 'Transparente']].map(([v, n]) => el('button', { onclick: () => { work.paper = v; changed(); draw(); thumbs(); } }, n)))),
      el('p', { className: 'soft', css: 'margin-top:14px;font-size:14px' }, 'Gestos: dois dedos movem, giram e dão zoom. Toque com dois dedos desfaz, com três refaz. Com a S Pen, o botão lateral pega a cor do desenho.'), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c() }, 'Pronto'), el('button', { onclick: () => { c(); keysMenu(opt, ACTS, keep); } }, 'Atalhos de teclado'), el('button', { onclick: () => { c(); layoutMenu(opt, ed, keep, () => { sideP.use(opt.ui.p ||= {}); chrome(); if (isAnim()) timeline(); requestAnimationFrame(keepView); }, { panel: sideP, tools: TOOLS }); } }, 'Organizar a tela'), el('button', { onclick: () => { c(); versionsMenu('works', work.id, { before: save }); } }, 'Versões'))]; });
}
const grow = (k) => { const v = clamp(Math.round(size() * k) + (k > 1 ? 1 : 0), 1, 306); if (opt.tool === 'liquify') opt.liqSize = v; else if (opt.tool === 'eraser') opt.eraser = v; else opt.sizes[opt.brush] = v; sliders(); draw(); };
const ACTS = {
  undo: ['Desfazer', 'ctrl+z', () => doUndo(true)], redo: ['Refazer', 'ctrl+y', () => doUndo(false)], redo2: ['Refazer (outra tecla)', 'ctrl+shift+z', () => doUndo(false)], brush: ['Pincel', 'b', () => setTool('brush')], eraser: ['Borracha', 'e', () => setTool('eraser')], fill: ['Balde', 'g', () => setTool('fill')], pick: ['Conta-gotas', 'i', () => setTool('pick')], lasso: ['Laço', 'l', () => setTool('lasso')], move: ['Mover e transformar', 'v', () => setTool('move')], liquify: ['Caneta mágica', 'w', () => setTool('liquify')], smaller: ['Pincel menor', '[', () => grow(0.87)], bigger: ['Pincel maior', ']', () => grow(1.15)], fit: ['Ajustar à tela', '0', () => fit()], save: ['Salvar agora', 'ctrl+s', () => save()],
  select: ['Selecionar', 's', () => setTool('select')], all: ['Selecionar tudo', 'ctrl+a', () => putSel(new Uint8Array(doc.w * doc.h).fill(255))], none: ['Soltar a seleção', 'ctrl+d', () => { doc.setSel(null); selBar(); draw(); }], inv: ['Inverter a seleção', 'ctrl+i', () => doc.sel && selEdit(invert)], wipe: ['Apagar dentro da seleção', 'backspace', () => selPaint('apagar')], adj: ['Ajustar cores', 'ctrl+u', () => openAdj()],
  play: ['Assistir ou parar', 'espaço', () => (playing ? stop() : play()), 1], prev: ['Quadro anterior', 'arrowleft', () => go(doc.frame - 1), 1], next: ['Próximo quadro', 'arrowright', () => go(doc.frame + 1), 1], first: ['Primeiro quadro', 'home', () => go(0), 1], last: ['Último quadro', 'end', () => go(work.frames.length - 1), 1], add: ['Novo quadro', 'n', () => addFrame(false), 1], dup: ['Duplicar quadro', 'd', () => addFrame(true), 1], del: ['Apagar quadro', 'delete', () => delFrame(), 1], copy: ['Copiar quadros', 'ctrl+c', () => copySel(false), 1], cutF: ['Recortar quadros', 'ctrl+x', () => copySel(true), 1], paste: ['Colar quadros', 'ctrl+v', () => paste(true), 1], onion: ['Papel vegetal', 'o', () => { opt.onion = opt.onion ? 0 : 1; keep(); timeBar(); onion().then(draw); }, 1], more: ['Segurar mais', '+', () => hold(1), 1], less: ['Segurar menos', '-', () => hold(-1), 1], mark: ['Marcar quadro', 'm', () => markMenu(), 1], cam: ['Câmera', 'c', () => { camOn = !camOn; camBar(); timeBar(); draw(); }, 1],
};

// ---------- exportar ----------
async function psd() { await new Promise((ok, no) => { if (window.agPsd) return ok(); const s = el('script', { src: 'vendor/ag-psd.js', onload: ok, onerror: () => no(new Error('Não consegui carregar o módulo PSD.')) }); document.head.append(s); }); return window.agPsd; }
const PB = { 'source-over': 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', 'soft-light': 'soft light', lighter: 'linear dodge', color: 'color' };
async function exportMenu() {
  if (doc.float) drop(true); const k = await ask('Exportar', (c) => { const b = (id, n, d) => el('button', { css: 'width:100%;justify-content:flex-start;margin-top:8px;text-align:left', onclick: () => c(id) }, el('span', {}, n, el('small', { css: 'display:block;font-weight:500' }, d)));
    return [isAnim() && b('anim', 'Animação', 'MP4, WebM, GIF ou sequência de PNG'), b('png', isAnim() ? 'PNG deste quadro' : 'PNG', 'Imagem em qualidade total'), b('pngt', 'PNG sem fundo', 'Só o desenho, transparente'), b('psd', 'PSD com camadas', 'Abre no Clip Studio, Photoshop, ibisPaint e Live2D'), work.vt && b('vt', 'Usar no Estúdio VTuber', 'Vira uma personagem que se mexe com a câmera')]; }); if (!k) return;
  const name = slug(work.name), png = (c) => new Promise((ok) => c.toBlob(ok, 'image/png'));
  try {
    if (k === 'png' || k === 'pngt') return await deliver(await png(await doc.render(doc.frame, { paper: k === 'png', out: true })), name + '.png');
    if (k === 'psd') { say('Montando o PSD…'); await doc.ensure(doc.frame); const a = await psd(), kids = work.layers.map((L, i) => ({ name: L.name, opacity: L.opacity, hidden: !L.visible, clipping: !!L.clip, blendMode: PB[L.blend], canvas: doc.masked(doc.peek(doc.key(doc.frame, i)), L) || undefined })); if (work.paper !== 'none') { const p = mk(doc.w, doc.h), q = p.getContext('2d'); q.fillStyle = work.paper; q.fillRect(0, 0, doc.w, doc.h); kids.unshift({ name: 'Papel', canvas: p }); } const buf = a.writePsd({ width: doc.w, height: doc.h, children: kids, canvas: await doc.render(doc.frame) }); say(); return await deliver(new Blob([buf], { type: 'image/vnd.adobe.photoshop' }), name + '.psd'); }
    if (k === 'vt') return await toVtuber();
    if (k === 'anim') return await exportAnim();
  } catch (e) { console.error(e); toast('Não consegui exportar. ' + (e.message || ''), 6000); } finally { say(); doc.ensure(doc.frame).then(() => { doc.refresh(); draw(); }); }
}
// ---------- exportar a animação ----------
async function animOptions() {
  const o = Object.assign({ f: 'mp4', size: 1080, q: 1, fps: 0, part: 'tudo', clear: false }, opt.exp, { part: 'tudo' }), sound = heard(work.audio).length > 0;
  const r = await ask('Exportar animação', (c) => {
    const s = (k, n, l) => { const x = el('select', { onchange: () => { o[k] = typeof o[k] === 'number' ? +x.value : x.value; show(); } }, l.map(([v, t]) => el('option', { value: v, selected: String(v) === String(o[k]) }, t))); return el('label', { className: 'f', data: { k } }, n, x); }, info = el('p', { className: 'soft', css: 'font-size:14px;margin-top:8px' }), clear = el('input', { type: 'checkbox', checked: o.clear, onchange: () => { o.clear = clear.checked; } }), box = el('div', {});
    box.append(s('f', 'Formato', [['mp4', 'MP4 (YouTube, Instagram, TikTok)'], ['webm', 'WebM (sites)'], ['gif', 'GIF (repete sozinho, sem som)'], ['png', 'Sequência de PNG (.zip)']]), s('size', 'Tamanho máximo', [[9999, 'Tamanho original'], [2160, '4K'], [1440, '1440p'], [1080, '1080p'], [720, '720p'], [480, '480p'], [360, '360p']]),
      s('part', 'Trecho', [['tudo', 'Animação inteira'], ...(work.range ? [['trecho', 'Trecho entre começo e fim']] : []), ...(sel.size ? [['sel', 'Quadros escolhidos (sem som)']] : [])]), s('fps', 'Quadros por segundo do vídeo', [[0, 'Igual à animação (' + work.fps + ')'], [24, '24'], [25, '25'], [30, '30'], [60, '60']]), s('q', 'Qualidade', [[1.6, 'Máxima (arquivo maior)'], [1, 'Alta'], [0.5, 'Média'], [0.25, 'Leve']]), el('label', { className: 'row', data: { k: 'clear' }, css: 'margin-top:10px' }, clear, 'Sem fundo (transparente)'));
    const show = () => { const z = outSize(work, o.f === 'gif' ? Math.min(o.size, 540) : o.size), vid = o.f === 'mp4' || o.f === 'webm'; box.querySelectorAll('[data-k]').forEach((x) => { const k = x.dataset.k; x.style.display = (k === 'q' || k === 'fps' ? vid : k === 'clear' ? o.f === 'png' : true) ? '' : 'none'; }); info.textContent = `Sai com ${z.w} x ${z.h} pixels${work.cam?.on ? ', como a câmera vê' : ''}${sound && vid && o.part !== 'sel' ? ', com o som' : ''}.`; }; show();
    return [box, info, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, 'Exportar'), el('button', { onclick: () => { c(); play(); } }, 'Ver uma prévia'), el('button', { onclick: () => c() }, 'Cancelar'))];
  }); if (!r) return null; opt.exp = { ...o }; keep(); return o;
}
// Lista o que vai para o arquivo: um item por tique, com o quadro e o momento da câmera.
function plan(part) { const [a, b] = part === 'trecho' ? rangeOf(work) : [0, work.frames.length - 1], out = []; let t = 0; work.frames.forEach((f, i) => { const use = part === 'sel' ? sel.has(f.id) : i >= a && i <= b; for (let k = 0; k < f.hold; k++, t++) if (use) out.push({ i, t }); }); return out; }
// Gera o arquivo. Desenha um quadro por vez, sem juntar a animação inteira na memória.
async function makeAnim(o) {
  const P = plan(o.part), z = outSize(work, o.f === 'gif' ? Math.min(o.size, 540) : o.size), c = mk(z.w, z.h), q = c.getContext('2d', { willReadFrequently: o.f === 'gif' }), moves = camMoves(work); let last = { i: -1, c: null, t: -1 };
  const shot = async ({ i, t }, paper = true) => {
    if (last.i !== i) { last = { i, c: await doc.render(i, { paper: false, out: true }), t: -1 }; doc.evict(); } if (last.t === t || (last.t >= 0 && !moves)) return; last.t = t;
    q.clearRect(0, 0, z.w, z.h); if (paper) { q.fillStyle = work.paper === 'none' ? '#fff' : work.paper; q.fillRect(0, 0, z.w, z.h); } shoot(q, last.c, work, t, z.w, z.h, false);
  };
  if (o.f === 'png') {
    const { zipSync } = await import('../vendor/fflate.js'), files = {}, L = moves ? P : P.filter((p, k) => !k || P[k - 1].i !== p.i), name = slug(work.name);
    for (const [k, p] of L.entries()) { say(`Quadro ${k + 1}/${L.length}`); await shot(p, !o.clear); files[`${name}-${String(k + 1).padStart(4, '0')}.png`] = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/png'))).arrayBuffer()); }
    say('Montando o arquivo…'); return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' });
  }
  if (o.f === 'gif') {
    const L = []; for (const p of P) { const e = L.at(-1); if (e && !moves && e.i === p.i) e.ms += 1000 / work.fps; else L.push({ ...p, ms: 1000 / work.fps }); } if (L.length * z.w * z.h * 4 > 900e6) throw new Error('O GIF ficaria grande demais. Escolha um tamanho ou trecho menor.');
    const frames = []; for (const [k, p] of L.entries()) { say(`Quadro ${k + 1}/${L.length}`); await shot(p); const x = mk(z.w, z.h); x.getContext('2d', { willReadFrequently: true }).drawImage(c, 0, 0); frames.push({ canvas: x, ms: p.ms }); } say('Montando o GIF…'); await new Promise((r) => setTimeout(r, 30)); const { makeGif } = await import('./gif.js'); return makeGif(frames);
  }
  say('Gerando o vídeo…'); const { canFilm, makeFilm } = await import('./film.js'); if (!canFilm()) throw new Error('Abra pelo Chrome atualizado para gerar vídeo.');
  // animação inteira com áudio: dura até o áudio acabar. Sem áudio e curtinha: repete até ter 3 segundos.
  const from = P[0].t / work.fps, base = P.length / work.fps, all = o.part === 'tudo', aEnd = o.part === 'sel' ? 0 : await audioEnd(), seconds = !all ? base : aEnd ? Math.max(base, aEnd) : Math.max(1, Math.ceil(3 / base - 1e-6)) * base, audio = aEnd ? await mixAudio(from, seconds) : null, fps = o.fps || (work.fps < 24 ? work.fps * Math.ceil(24 / work.fps) : work.fps);
  return makeFilm({ canvas: c, seconds, audio, fps, quality: o.q, webm: o.f === 'webm', onProgress: (p) => say(`Gerando o vídeo ${Math.round(p * 100)}%`), draw: (t) => shot(P[Math.floor(t * work.fps + 1e-6) % P.length]) });
}
async function exportAnim() { const o = await animOptions(); if (!o) return; const b = await makeAnim(o); say(); await deliver(b, slug(work.name) + (o.f === 'png' ? '.zip' : '.' + o.f)); }
async function toVtuber() {
  await doc.ensure(0); const layers = {}; for (const [i, L] of work.layers.entries()) { const c = L.slot && doc.masked(doc.peek(doc.key(0, i)), L); if (!c) continue; const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); let any = false; for (let k = 3; k < data.length; k += 64) if (data[k]) { any = true; break; } if (any) layers[L.slot] = await new Promise((ok) => c.toBlob(ok, 'image/png')); }
  if (!Object.keys(layers).length) return toast('Desenhe pelo menos uma parte primeiro.'); const { DEFAULT_CONFIG } = await import('./character.js'), old = work.avatar && await db.get('avatars', work.avatar);
  const rec = old || { id: 'a' + work.id, type: 'char', config: { ...DEFAULT_CONFIG, acc: [] }, hidden: {}, base: false, created: Date.now(), view: { x: 0, y: 0, scale: 1 } }; Object.assign(rec, { name: work.name.slice(0, 24), layers, thumb: (await doc.render(0, { w: 160 })).toDataURL() }); await db.put('avatars', rec); work.avatar = rec.id; await save(); const s = JSON.parse(localStorage.getItem('vt-settings') || '{}'); localStorage.setItem('vt-settings', JSON.stringify({ ...s, lastAvatar: rec.id })); location.href = 'estudio.html';
}
$('#f-img').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (/\.psd$/i.test(f.name)) { const a = await psd(), p = a.readPsd(await f.arrayBuffer(), { skipThumbnail: true }); await fromPsd(p, f.name.replace(/\.psd$/i, '')); return; }
    await bringFile(f);
  } catch (x) { console.error(x); toast('Não consegui abrir esse arquivo. ' + (x.message || ''), 5000); }
};
async function fromPsd(p, name) {
  if (p.width * p.height > 17e6) throw new Error('O PSD é grande demais (limite de 4096 x 4096).'); const flat = []; const walk = (l, hid) => l?.forEach((x) => (x.children ? walk(x.children, hid || x.hidden) : x.canvas && flat.push([x, hid || x.hidden]))); walk(p.children); if (flat.length > 24) toast('O PSD tem mais de 24 camadas. Abri as 24 primeiras.', 5000);
  const inv = Object.fromEntries(Object.entries(PB).map(([a, b]) => [b, a])), use = flat.slice(0, 24); const w = newWork({ name, w: p.width, h: p.height, paper: 'none', layers: use.length ? use.map(([x, h]) => newLayer(x.name || 'Camada', { visible: !h, opacity: x.opacity ?? 1, clip: !!x.clipping, blend: inv[x.blendMode] || 'source-over' })) : [newLayer('Imagem')] });
  if (doc) await save(); const d = new Doc(w); (use.length ? use : [[p]]).forEach(([x], i) => { if (x.canvas) { const k = d.key(0, i); d.own(k).getContext('2d').drawImage(x.canvas, x.left || 0, x.top || 0); d.touch(k); } }); await d.flush(); location.href = 'arte.html?id=' + w.id;
}

// ---------- abrir ----------
let back = 'arte.html', sideP = null;
async function leave() { if (doc.float) drop(true); await save(); if (dirty && !await confirmBox('Sair sem salvar?', 'O último desenho não foi salvo.', 'Sair mesmo assim')) return; location.href = back; }
async function open(w) {
  opt.tool = 'brush'; work = w; document.body.classList.add('editing'); $('#start').hidden = true; ed.hidden = false; g = cv.getContext('2d', { alpha: false, desynchronized: opt.fast }); doc = new Doc(w); hsv = toHsv(opt.color); applyLayout(opt, ed); sideP = panel(ed, $('#side'), (opt.ui ||= {}).p ||= {}, { name: 'Cores e camadas', side: () => (opt.ui?.flip ? 'left' : 'right'), flip: (l) => { opt.ui.flip = l === 'left'; applyLayout(opt, ed); }, save: keep, after: () => requestAnimationFrame(keepView), live: keepView }); chrome(); await doc.loadHistory(); await doc.purge(); if (w.start != null) doc.layer = w.start; await doc.ensure(0); timeline(); side(); doc.refresh(); fit();
  cv.onpointerdown = down; cv.onpointermove = move; cv.addEventListener('pointerrawupdate', raw); cv.onpointerup = cv.onpointercancel = up; cv.onpointerleave = () => { hover = null; draw(); };
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = spot(e), k = e.deltaY < 0 ? 1.12 : 0.89; view = { ...view, s: view.s * k, x: p.x - (p.x - view.x) * k, y: p.y - (p.y - view.y) * k }; draw(); }, { passive: false }); cv.oncontextmenu = (e) => e.preventDefault();
  addEventListener('resize', () => requestAnimationFrame(keepView)); document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save(); }); addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  addEventListener('keydown', (e) => { if (e.target.matches('input:not([type=range]),textarea,select') || document.querySelector('dialog[open]')) return; if (e.target.matches('input[type=range]') && /^(arrow|home|end|page)/i.test(e.key)) return; if (e.key === ' ' && e.target.matches('button')) e.target.blur(); runKey(opt, ACTS, e, isAnim()); });
  artDay(); if (isAnim()) { dragFrames(); await go(0, true); } buttons(); selBar(); setTimeout(() => autoVersion('works', work.id), 4000); window.__arte = { doc, get work() { return work; }, opt, go, play, exportMenu, get view() { return view; }, setTool, addFrame, delFrame, paste, copySel, sel, moveTo, reverse, holdLayer, splitLayer, setCam, setRange, makeAnim, putAudio, putSel, selPaint, selCopy, selMove, newMask, editMask, applyMask, maskFill, mergeL, dupL, bringFile, sideP, openAdj, applyAdj, get adj() { return adj; }, doUndo, save, changed, hold, stop, get playing() { return playing; }, get saved() { return !dirty; } };
}
const VT = [['hairBack', 'Cabelo de trás'], ['body', 'Corpo e roupa'], ['head', 'Cabeça'], ['mouth', 'Boca fechada'], ['mouthOpen', 'Boca aberta'], ['eyes', 'Olhos abertos'], ['eyesClosed', 'Olhos fechados'], ['brows', 'Sobrancelhas'], ['hairFront', 'Franja'], ['extra', 'Acessórios']];
async function vtWork() { // molde para desenhar uma personagem de VTuber
  const w = newWork({ name: 'Minha VTuber', w: 1000, h: 1500, paper: '#ffffff', layers: [newLayer('Molde (apague no fim)', { opacity: 0.25, locked: true }), ...VT.map(([slot, name]) => newLayer(name, { slot }))] }); w.vt = true; w.start = 3; const { Character, DEFAULT_CONFIG } = await import('./character.js'), d = new Doc(w), k = d.key(0, 0); new Character({ config: { ...DEFAULT_CONFIG, acc: [] } }).draw(d.own(k).getContext('2d')); d.touch(k); await d.flush(); return w;
}
export const ANIME_LAYERS = () => [newLayer('Fundo', { fixed: true }), newLayer('Esboço (layout)', { opacity: 0.4 }), newLayer('Cor (shiage)'), newLayer('Sombra', { clip: true, blend: 'multiply', opacity: 0.6 }), newLayer('Linha (genga e douga)'), newLayer('Frente (book)', { fixed: true })];
// ---------- tamanho personalizado ----------
const SIZES = [['Full HD deitado', 1920, 1080], ['HD deitado', 1280, 720], ['4K deitado', 3840, 2160], ['Reels, TikTok e Stories', 1080, 1920], ['Post quadrado', 1080, 1080], ['Post em pé', 1080, 1350], ['Cinema', 2048, 858], ['Capa do YouTube', 1280, 720], ['Banner do YouTube', 2560, 1440], ['Foto de perfil', 800, 800], ['Figurinha', 512, 512], ['Papel A4 para imprimir', 2480, 3508], ['Papel A5 para imprimir', 1748, 2480], ['Página de mangá B5', 2079, 2953], ['Tela do Tab S7', 2560, 1600]];
const CM = 300 / 2.54; // centímetros em 300 pontos por polegada, qualidade de impressão
function sizeBox(type, W, H) { // campos de tamanho; get() devolve { w, h } em pixels, ou null se não servir
  let w = W, h = H, unit = 'px'; const kind = () => (typeof type === 'function' ? type() : type), show = (v) => (unit === 'px' ? v : +(v / CM).toFixed(2)), num = (f) => el('input', { type: 'number', inputMode: 'decimal', min: 1, step: 'any', oninput: (e) => { const v = +e.target.value; f(Math.round(unit === 'px' ? v : v * CM) || 0); model.value = ''; upd(); } });
  const a = num((v) => { w = v; }), b = num((v) => { h = v; }), box = el('div', { className: 'paper' }), msg = el('p', { className: 'soft', role: 'status', css: 'font-size:14px;margin-top:8px;min-height:42px' });
  const model = el('select', { onchange: (e) => { const s = SIZES[e.target.value]; if (s && e.target.value !== '') { [, w, h] = s; fill(); } } }, el('option', { value: '' }, 'Do meu jeito'), SIZES.map(([n, x, y], i) => el('option', { value: i }, `${n} (${x} x ${y})`)));
  const un = el('select', { onchange: (e) => { unit = e.target.value; fill(); } }, el('option', { value: 'px' }, 'Pixels'), el('option', { value: 'cm' }, 'Centímetros (300 dpi)'));
  const upd = () => { const er = sizeError(w, h, kind()), k = 84 / Math.max(w, h, 1); box.style.width = Math.max(4, w * k) + 'px'; box.style.height = Math.max(4, h * k) + 'px'; msg.textContent = er || `${w} x ${h} pixels.` + (w * h > (kind() === 'anim' ? 2.1e6 : 9e6) ? ' Tamanho pesado: use menos camadas para o tablet continuar rápido.' : ''); msg.style.color = er ? 'var(--ruby)' : ''; };
  const fill = () => { a.value = show(w); b.value = show(h); upd(); }; fill();
  return { upd, get: () => { const er = sizeError(w, h, kind()); if (er) toast(er, 5000); return er ? null : { w, h }; }, ui: [el('label', { className: 'f' }, 'Modelo', model), el('div', { className: 'size' }, el('label', { className: 'f' }, 'Largura', a), el('button', { label: 'Trocar largura e altura', onclick: () => { [w, h] = [h, w]; model.value = ''; fill(); } }, '⇄'), el('label', { className: 'f' }, 'Altura', b), el('div', { className: 'prev' }, box)), el('label', { className: 'f' }, 'Medida', un), msg] };
}
async function customWork() {
  const last = store.get('tamanho', { type: 'draw', w: 1920, h: 1080, fps: 12, paper: '#ffffff' });
  const r = await ask('Tamanho personalizado', (c) => {
    const n = el('input', { type: 'text', maxLength: 40, placeholder: 'Meu desenho' }), ty = el('select', { onchange: () => { f.hidden = ty.value !== 'anim'; s.upd(); } }, el('option', { value: 'draw', selected: last.type === 'draw' }, 'Desenho'), el('option', { value: 'anim', selected: last.type === 'anim' }, 'Animação')), fps = el('select', {}, FPS.map((x) => el('option', { value: x, selected: x === last.fps }, x + ' quadros por segundo'))), f = el('label', { className: 'f', hidden: last.type !== 'anim' }, 'Velocidade', fps);
    const pa = el('select', {}, [['#ffffff', 'Branco'], ['#f5ecd9', 'Creme'], ['#8d94a0', 'Cinza'], ['#221d33', 'Escuro'], ['none', 'Transparente']].map(([v, t]) => el('option', { value: v, selected: v === last.paper }, t))), s = sizeBox(() => ty.value, last.w, last.h);
    return [el('label', { className: 'f' }, 'Nome', n), el('label', { className: 'f' }, 'O que vai fazer?', ty), ...s.ui, f, el('label', { className: 'f' }, 'Papel', pa), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => { const z = s.get(); if (z) c({ ...z, type: ty.value, fps: +fps.value, paper: pa.value, name: n.value.trim() }); } }, 'Criar'), el('button', { onclick: () => c() }, 'Cancelar'))];
  }); if (!r) return null;
  const { name, ...keepIt } = r; store.set('tamanho', keepIt); return newWork({ ...r, name: name || (r.type === 'anim' ? 'Animação' : 'Desenho') });
}
async function resizeMenu() {
  if (doc.float) drop(true); const r = await ask('Mudar o tamanho', (c) => { const s = sizeBox(work.type, work.w, work.h), m = el('select', {}, el('option', { value: 'tudo' }, 'Aumentar ou diminuir o desenho junto'), el('option', { value: 'folha' }, 'Mudar só a folha')); return [...s.ui, el('label', { className: 'f' }, 'O que muda?', m), el('p', { className: 'soft', css: 'font-size:14px;margin-top:8px' }, 'O desenho nunca estica torto. Se a folha ficar menor que ele, o que sobrar para fora é cortado. Depois de mudar, não dá para desfazer.'), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => { const z = s.get(); if (z) c({ ...z, scale: m.value === 'tudo' }); } }, 'Mudar tamanho'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!r || (r.w === work.w && r.h === work.h)) return; const h = $('#hint'); h.hidden = false;
  try { h.textContent = 'Salvando…'; await save(); if (dirty) throw new Error('O desenho atual não foi salvo.'); await doc.purge(); await resizeWork(work, r.w, r.h, r.scale, (i, n) => { h.textContent = `Mudando o tamanho ${i}/${n}`; }); location.reload(); } catch (e) { console.error(e); h.hidden = true; toast('Não consegui mudar o tamanho. Seu desenho continua como estava.', 6000); }
}
const PRESETS = [['Ilustração', 'Deitada, 1920 x 1080', () => newWork({ name: 'Ilustração' })], ['Retrato', 'Em pé, 1440 x 1920', () => newWork({ name: 'Retrato', w: 1440, h: 1920 })], ['Quadrado', 'Para perfil e posts, 1600 x 1600', () => newWork({ name: 'Post', w: 1600, h: 1600 })], ['Página de mangá', '1400 x 2000', () => newWork({ name: 'Página de mangá', w: 1400, h: 2000, layers: [newLayer('Nome (rascunho)'), newLayer('Quadros'), newLayer('Arte-final'), newLayer('Retícula', { blend: 'multiply' }), newLayer('Balões')] })],
  ['Animação', '1280 x 720, 12 quadros por segundo', () => newWork({ type: 'anim', name: 'Animação', w: 1280, h: 720 })], ['Animação em pé', 'Para Reels e TikTok, 720 x 1280', () => newWork({ type: 'anim', name: 'Animação', w: 720, h: 1280 })], ['Corte de anime', 'Camadas de estúdio japonês, 1280 x 720', () => { const w = newWork({ type: 'anim', name: 'Corte', w: 1280, h: 720, layers: ANIME_LAYERS() }); w.start = 4; return w; }], ['Personagem VTuber', 'Camadas prontas para o Estúdio', vtWork]];
async function create(fn) { const w = await fn(); await db.put('works', w); location.href = 'arte.html?id=' + w.id; }
async function startPage() {
  const list = (await db.all('works')).filter((w) => !w.cut).sort((a, b) => b.updated - a.updated), s = $('#start'); s.hidden = false;
  s.replaceChildren(el('div', { className: 'bar' }, el('a', { className: 'btn', href: 'index.html' }, icon('home'), 'Início'), el('h1', {}, 'Arte')), el('div', { className: 'wrap' }, el('h2', {}, 'Começar algo novo'), el('div', { className: 'new' }, el('button', { className: 'primary', onclick: async () => { const w = await customWork(); if (w) create(() => w); } }, 'Personalizado', el('small', { css: 'color:inherit' }, 'Você escolhe o tamanho, em pixels ou centímetros')), PRESETS.map(([n, d, f]) => el('button', { onclick: () => create(f) }, n, el('small', {}, d))), el('button', { onclick: () => $('#f-img').click() }, 'Abrir PSD', el('small', {}, 'Continuar algo do Clip Studio ou Photoshop'))),
    el('h2', {}, 'Meus trabalhos'), list.length ? el('div', { className: 'works', css: 'margin-top:14px' }, list.map((w) => el('div', { className: 'work' }, el('a', { className: 'btn', href: 'arte.html?id=' + w.id }, el('img', { className: 'pic', src: w.thumb || 'icons/icon-192.png', alt: '' }), el('span', { className: 'cap' }, w.name, el('small', {}, w.type === 'anim' ? `${w.frames.length} quadros, ${w.w} x ${w.h}` : `${w.w} x ${w.h}`))), el('div', { className: 'row', css: 'gap:6px;margin-top:6px' }, el('button', { css: 'flex:1', onclick: async () => { await duplicateWork(w); toast('Cópia criada.'); startPage(); } }, 'Copiar'), el('button', { css: 'flex:1', onclick: () => versionsMenu('works', w.id, { after: startPage }) }, 'Versões')), el('button', { className: 'danger', css: 'width:100%;margin-top:6px', onclick: async () => { if (await confirmBox('Apagar ' + w.name + '?', 'Não dá para desfazer.')) { await deleteWork(w); startPage(); } } }, 'Apagar')))) : el('p', { className: 'soft', css: 'margin-top:8px' }, 'Nada por aqui ainda. Escolha um formato acima.')));
}
async function boot() {
  persistStorage(); offline(); const q = new URLSearchParams(location.search);
  if (q.get('cut')) { // veio do Kemono Studio: projeto.corte.tipo
    const [pid, cid, kind] = q.get('cut').split('.'), p = await db.get('projects', pid), c = p?.cuts.find((x) => x.id === cid); if (c) { back = 'kemono.html?p=' + pid + '&aba=' + (kind === 'anim' ? 'producao' : 'storyboard'); const field = kind === 'anim' ? 'animId' : 'boardId'; let w = c[field] && await db.get('works', c[field]); const dim = dims(p.format), n = p.cuts.indexOf(c) + 1;
      if (!w) { w = kind === 'anim' ? newWork({ type: 'anim', name: `Corte ${n}`, fps: 12, ...dim, layers: ANIME_LAYERS() }) : newWork({ name: `Quadro ${n}`, ...dim, layers: [newLayer('Esboço'), newLayer('Linha')] }); w.cut = pid + '.' + cid; if (kind === 'anim') { w.start = 1; const b = c.boardId && await db.get('works', c.boardId); if (b) { const im = await new Doc(b).render(0, { paper: false }), d = new Doc(w), k = d.key(0, 1); d.own(k).getContext('2d').drawImage(im, 0, 0, w.w, w.h); d.touch(k); await d.flush(); } } await db.put('works', w); c[field] = w.id; await db.put('projects', p); } return open(w); }
  }
  if (q.get('char')) { const [pid, cid] = q.get('char').split('.'), p = await db.get('projects', pid), c = p?.chars.find((x) => x.id === cid); if (c) { back = 'kemono.html?p=' + pid + '&aba=personagens'; let w = c.workId && await db.get('works', c.workId); if (!w) { w = newWork({ name: 'Ficha: ' + (c.name || 'personagem'), w: 1920, h: 1080, layers: [newLayer('Esboço'), newLayer('Cor'), newLayer('Linha')] }); w.cut = pid + '.' + cid; await db.put('works', w); c.workId = w.id; await db.put('projects', p); } return open(w); } }
  if (q.get('treino')) { const { practice } = await import('./pratica.js'), w = await practice(q.get('treino')); if (w) { history.replaceState(null, '', 'arte.html?id=' + w.id + '&de=aula'); back = 'aprender.html?aula=' + q.get('treino'); return open(w); } }
  if (q.get('novo')) { const f = { desenho: 0, animacao: 4, corte: 6, vtuber: 7 }[q.get('novo')] ?? 0, w = await PRESETS[f][2](); if (q.get('nome')) w.name = q.get('nome').slice(0, 40); await db.put('works', w); history.replaceState(null, '', 'arte.html?id=' + w.id); back = 'index.html'; return open(w); }
  const w = q.get('id') && await db.get('works', q.get('id')); if (w) { if (q.get('de') === 'inicio') back = 'index.html'; return open(w); } startPage();
}
boot().catch((e) => { console.error(e); toast('Não abriu direito: ' + e.message, 9000); });
