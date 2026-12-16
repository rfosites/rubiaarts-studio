// Arte: desenho com camadas e animação quadro a quadro.
import { perf } from './perf.js';
import { db, persistStorage, uid } from './db.js';
import { Doc, BRUSHES, BLENDS, newWork, newLayer, deleteWork, mk, sizeError, resizeWork } from './engine.js';
import { $, el, icon, toast, ask, confirmBox, deliver, slug, store, artDay, offline, dims } from './ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cv = $('#view'), ed = $('#ed');
let g, doc = null, work = null, view = { s: 1, x: 0, y: 0, r: 0 }, raf = 0, playing = null, onionImg = [], openLayer = false;
const opt = Object.assign({ tool: 'brush', brush: 'lapis', color: '#221d33', sizes: {}, opacity: 1, eraser: 40, shape: 'linha', stab: 0.35, mirror: false, grid: false, persp: false, onion: 1, finger: true, press: 1, fast: true, recent: ['#221d33', '#c81f42', '#5b9be0', '#ffd23f'] }, store.get('arte', {}));
const keep = () => store.set('arte', opt);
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
  const s = doc.live; if (!opt.fast || !stroke?.raw || !s || s.shape || s.erase || doc.L.lock || doc.L.clip || !['ink', 'grain', 'round'].includes(s.b.tip)) return null;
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
  if (playing) { g.drawImage(playing.imgs[playing.i], 0, 0, w, h); return; }
  for (const o of onionImg) { g.globalAlpha = o.a; g.drawImage(o.c, 0, 0, w, h); } g.globalAlpha = 1;
  g.drawImage(doc.comp, 0, 0);
  guides(); if (doc.float) handles(); if (lasso?.length) { path(lasso); g.lineWidth = 2 / view.s; g.strokeStyle = '#c81f42'; g.setLineDash([8 / view.s, 6 / view.s]); g.stroke(); g.setLineDash([]); }
  if (hover && !stroke && ['brush', 'eraser'].includes(opt.tool)) { g.beginPath(); g.arc(hover.x, hover.y, size() / 2, 0, 7); g.lineWidth = 1.5 / view.s; g.strokeStyle = 'rgba(34,29,51,.7)'; g.stroke(); }
}
let chk; function checker() { if (!chk) { const c = mk(40, 40), q = c.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, 40, 40); q.fillStyle = '#dcdfe4'; q.fillRect(0, 0, 20, 20); q.fillRect(20, 20, 20, 20); chk = g.createPattern(c, 'repeat'); } return chk; }
function path(l) { g.beginPath(); l.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); }
function guides() {
  const w = doc.w, h = doc.h; g.lineWidth = 1 / view.s;
  if (opt.grid) { g.strokeStyle = 'rgba(47,127,208,.45)'; g.beginPath(); for (const k of [1 / 3, 2 / 3]) { g.moveTo(w * k, 0); g.lineTo(w * k, h); g.moveTo(0, h * k); g.lineTo(w, h * k); } g.stroke(); g.strokeStyle = 'rgba(200,31,66,.4)'; g.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9); }
  if (opt.persp) { const y = h * 0.45; g.strokeStyle = 'rgba(200,31,66,.6)'; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.strokeStyle = 'rgba(47,127,208,.35)'; g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.beginPath(); for (const x of [w * -0.15, w * 1.15]) for (let i = -9; i <= 9; i++) { g.moveTo(x, y); g.lineTo(x < 0 ? w * 1.3 : w * -0.3, y + i * h * 0.17); } g.stroke(); g.restore(); }
  if (opt.mirror) { g.strokeStyle = 'rgba(200,31,66,.6)'; g.setLineDash([10 / view.s, 8 / view.s]); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); g.setLineDash([]); }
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
const two = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, r: Math.atan2(b.y - a.y, b.x - a.x) }; };

function down(e) {
  if (playing) { stop(); return; }
  cv.setPointerCapture(e.pointerId); rect = null; const s = spot(e); if (e.pointerType === 'pen') { pen = true; if (pts.size) { pts.clear(); pinch = null; if (stroke) cancelStroke(); } }
  pts.set(e.pointerId, s); const p = { ...toDoc(s), p: pressure(e) };
  if (e.pointerType === 'touch') {
    tap = { n: Math.max(pts.size, tap?.n || 0), t: tap?.t || performance.now(), moved: tap?.moved || false };
    if (pts.size >= 2) { if (stroke) cancelStroke(); lasso = null; drag = null; pinch = { ...two(), v: { ...view }, f: doc.float && { ...doc.float } }; return; }
    if (pen || !opt.finger) { pinch = { x: s.x, y: s.y, one: true, v: { ...view } }; if (!doc.float) return; pinch = null; }
  }
  const barrel = e.buttons & 2, rubber = e.buttons & 32; let t = barrel ? 'pick' : rubber ? 'eraser' : opt.tool;
  if (doc.float) return grab(p);
  if (t === 'pick') { stroke = { pick: true }; return pickAt(p); }
  if (!doc.L.visible) return toast('Esta camada está escondida. Toque no olho dela para mostrar.');
  if (doc.L.locked) return toast('Esta camada está travada.');
  if (t === 'fill') { doc.fill(p.x, p.y, opt.color); used(); changed(); return draw(); }
  if (t === 'text') return addText(p);
  if (t === 'lasso') { lasso = [p]; return; }
  if (t === 'liquify') { if (doc.L.lock) return toast('Esta camada está travada.'); doc.liqBegin(); stroke = { liq: true, last: p, s: { ...p }, raw: p, trail: [] }; liqAt(p, p); return draw(); }
  if (t === 'move') { if (doc.lift()) floatBar(); else toast('Esta camada está vazia.'); return draw(); }
  const erase = t === 'eraser';
  stroke = { s: { ...p }, raw: p, trail: [{ x: p.x, y: p.y, t: e.timeStamp }], used: !erase };
  doc.begin({ brush: erase ? 'nanquim' : opt.brush, color: opt.color, size: size(), opacity: opt.opacity, erase, mirror: opt.mirror, shape: t === 'shape' ? opt.shape : null }, { ...p }); draw();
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
    const p = { ...toDoc(spot(q)), p: pressure(q) }; stroke.raw = p; const k = doc.live?.shape ? 1 : 1 - opt.stab * 0.88; // estabilizador
    stroke.s = { x: stroke.s.x + (p.x - stroke.s.x) * k, y: stroke.s.y + (p.y - stroke.s.y) * k, p: stroke.s.p + (p.p - stroke.s.p) * Math.max(k, 0.4) }; doc.extend({ ...stroke.s });
    stroke.trail.push({ x: p.x, y: p.y, t: q.timeStamp }); perf.input(q.timeStamp); if (stroke.trail.length > 24) stroke.trail.shift();
  }
  hover = null;
}
function up(e) {
  if (!pts.delete(e.pointerId)) return;
  if (e.pointerType === 'touch' && !pts.size && tap) { const t = tap; tap = null; if (t.n >= 2 && !t.moved && performance.now() - t.t < 350) { pinch = null; doUndo(t.n === 2); return; } }
  if (pinch) { if (!pts.size) pinch = null; else if (!pinch.one) pinch = { one: true, v: { ...view }, ...[...pts.values()][0] }; return; }
  drag = null;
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
  const b = $('#floatbar'); b.hidden = !doc.float; if (!doc.float) return; const f = () => doc.float, upd = () => { doc.drawFloat(); draw(); };
  doc.float.home = { x: f().x, y: f().y, sx: f().sx, sy: f().sy, rot: f().rot };
  b.replaceChildren(el('button', { className: 'primary', onclick: () => drop(true) }, 'Aplicar'), el('button', { onclick: () => drop(false) }, 'Cancelar'), el('button', { onclick: () => { f().sx *= -1; upd(); } }, 'Espelhar'), el('button', { onclick: () => { f().sy *= -1; upd(); } }, 'Virar'),
    isAnim() && !doc.L.fixed ? el('button', { onclick: tween }, icon('wand'), 'Animar até aqui') : '');
}
function drop(ok) { doc.drop(ok); $('#floatbar').hidden = true; if (ok) changed(); draw(); }
const EASE = { suave: ['Suave (começa e termina devagar)', (t) => t * t * (3 - 2 * t)], acelera: ['Acelera (caindo, saindo)', (t) => t * t], freia: ['Freia (chegando)', (t) => 1 - (1 - t) ** 2], igual: ['Sempre igual (robô, trem)', (t) => t], passa: ['Passa do ponto e volta', (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2], quica: ['Quica no final', (t) => { const n = 7.5625, d = 2.75; return t < 1 / d ? n * t * t : t < 2 / d ? n * (t -= 1.5 / d) * t + 0.75 : t < 2.5 / d ? n * (t -= 2.25 / d) * t + 0.9375 : n * (t -= 2.625 / d) * t + 0.984375; }] };
async function tween() {
  const r = await ask('Animar até aqui', (c) => { const n = el('input', { type: 'number', min: 2, max: 48, value: 8 }), s = el('select', {}, Object.entries(EASE).map(([k, v]) => el('option', { value: k }, v[0]))); return [el('p', { css: 'margin-top:10px' }, 'O app cria os quadros entre a posição original e a posição em que você deixou o desenho.'), el('label', { className: 'f' }, 'Quantos quadros?', n), el('label', { className: 'f' }, 'Tipo de movimento', s), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c({ n: clamp(+n.value || 8, 2, 48), e: s.value }) }, 'Criar movimento'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!r || !doc.float) return; const to = { ...doc.float }, a = to.home, rest = doc.rest, li = doc.layer, at = doc.frame, fn = EASE[r.e][1]; doc.drop(false); $('#floatbar').hidden = true;
  const made = [];
  for (let i = 1; i <= r.n; i++) {
    const t = fn(i / r.n), fr = { id: Math.random().toString(36).slice(2, 9), hold: 1 }; made.push(fr); work.frames.splice(at + i, 0, fr); const m = (k) => a[k] + (to[k] - a[k]) * t; doc.rest = rest; doc.float = { img: to.img, x: m('x'), y: m('y'), sx: m('sx'), sy: m('sy'), rot: m('rot') };
    const key = doc.key(at + i, li); doc.drawFloat(doc.own(key).getContext('2d')); doc.touch(key);
  }
  doc.float = doc.rest = null; const ids = new Set(made.map((f) => f.id));
  doc.entry({ undo: () => { work.frames = work.frames.filter((f) => !ids.has(f.id)); }, redo: () => work.frames.splice(at + 1, 0, ...made) });
  await go(at); await thumbs(); changed(); toast(r.n + ' quadros criados. Toque em Assistir!');
}
async function addText(p) {
  const r = await ask('Texto', (c) => { const t = el('textarea', { placeholder: 'Escreva aqui' }), s = el('select', {}, [['900 {s}px system-ui', 'Forte'], ['500 {s}px system-ui', 'Simples'], ['italic 800 {s}px Georgia, serif', 'Título'], ['700 {s}px "Comic Sans MS", "Coming Soon", cursive', 'Balão de fala']].map(([v, n]) => el('option', { value: v }, n))); return [t, el('label', { className: 'f' }, 'Estilo', s), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c({ t: t.value.trim(), f: s.value }) }, 'Colocar'), el('button', { onclick: () => c() }, 'Cancelar'))]; });
  if (!r?.t) return; const s = Math.round(doc.h * 0.07), font = r.f.replace('{s}', s), m = mk(8, 8).getContext('2d'), lines = r.t.split('\n'); m.font = font; const c = mk(Math.max(...lines.map((l) => m.measureText(l).width)) + s * 0.4, lines.length * s * 1.2 + s * 0.3), q = c.getContext('2d'); q.font = font; q.fillStyle = opt.color; q.textAlign = 'center'; q.textBaseline = 'middle'; lines.forEach((l, i) => q.fillText(l, c.width / 2, s * (0.75 + i * 1.2)));
  doc.place(c); doc.float.x = p.x; doc.float.y = p.y; doc.drawFloat(); floatBar(); draw();
}

// ---------- mudanças, salvamento ----------
let saveT, dirty = false, edits = 0;
function changed() { dirty = true; edits++; $('#saved').textContent = '…'; buttons(); clearTimeout(saveT); since ||= Date.now(); saveT = setTimeout(save, clamp(since + 15000 - Date.now(), 50, 900)); if (isAnim()) stale.add(work.frames[doc.frame]); later(); }
// Miniaturas só quando a caneta descansa, para não travar o próximo traço.
let since = 0, idleT; const stale = new Set();
function later() { clearTimeout(idleT); idleT = setTimeout(async () => { if (stroke) return later(); layerThumb(); for (const f of [...stale]) { stale.delete(f); const i = work.frames.indexOf(f); if (i >= 0) await thumb(i); } }, 300); }
async function save() {
  clearTimeout(saveT); if (!doc) return; if (stroke || doc.float) { saveT = setTimeout(save, 1500); return; }
  const n = edits; try { await doc.flush(); since = 0; if (n === edits) dirty = false; $('#saved').textContent = dirty ? '…' : 'Salvo'; } catch (e) { console.error(e); dirty = true; $('#saved').textContent = 'Não salvo'; toast('Não consegui salvar. O tablet pode estar sem espaço.', 6000); }
}
async function doUndo(back) { if (doc.float) return drop(false); const e = await (back ? doc.undo() : doc.redo()); if (!e) return toast(back ? 'Nada para desfazer' : 'Nada para refazer', 1200); if (e.key && e.f !== doc.frame && work.frames[e.f] && !e.key.startsWith('fixo')) await go(e.f); else { doc.frame = clamp(doc.frame, 0, work.frames.length - 1); await doc.ensure(doc.frame); doc.refresh(); } if (e.undo) { side(); await thumbs(); } changed(); onion(); draw(); }
function buttons() { const u = $('#b-undo'), r = $('#b-redo'); if (u) { u.disabled = !doc.undoL.length; r.disabled = !doc.redoL.length; } }
function used() { const c = opt.color; if (opt.recent[0] !== c) { opt.recent = [c, ...opt.recent.filter((x) => x !== c)].slice(0, 16); keep(); recents(); } }

// ---------- quadros ----------
async function go(i) { if (doc.float) drop(true); i = (i + work.frames.length) % work.frames.length; await doc.ensure(i); doc.frame = i; doc.refresh(); document.querySelectorAll('.fr').forEach((b, k) => b.classList.toggle('on', k === i)); document.querySelectorAll('.fr')[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); await onion(); layerThumb(); frameInfo(); draw(); }
async function onion() {
  onionImg = []; if (!isAnim() || !opt.onion) return; const f = doc.frame, l = []; for (let k = 1; k <= opt.onion; k++) { if (f - k >= 0) l.push([f - k, '#e0304e', 0.34 / k]); if (f + k < work.frames.length) l.push([f + k, '#2f7fd0', 0.26 / k]); }
  const out = []; for (const [i, col, a] of l) { const c = await doc.render(i, { w: Math.min(doc.w, 960), paper: false, moving: true }), q = c.getContext('2d'); q.globalCompositeOperation = 'source-atop'; q.globalAlpha = 0.72; q.fillStyle = col; q.fillRect(0, 0, c.width, c.height); out.push({ c, a }); } if (f === doc.frame) onionImg = out; draw();
}
async function addFrame(copy) {
  const f = { id: Math.random().toString(36).slice(2, 9), hold: 1 }, at = doc.frame + 1, src = work.layers.map((L, l) => (L.fixed ? null : doc.peek(doc.key(doc.frame, l)))); work.frames.splice(at, 0, f);
  if (copy) work.layers.forEach((L, l) => { if (src[l]) { const k = doc.key(at, l); doc.own(k).getContext('2d').drawImage(src[l], 0, 0); doc.touch(k); } });
  doc.entry({ undo: () => { work.frames = work.frames.filter((x) => x !== f); }, redo: () => work.frames.splice(at, 0, f) }); timeline(); await go(at); await thumb(at); changed();
}
async function delFrame() { if (work.frames.length < 2) return toast('A animação precisa de pelo menos um quadro.'); const i = doc.frame, [f] = work.frames.splice(i, 1); doc.entry({ undo: () => work.frames.splice(i, 0, f), redo: () => { work.frames = work.frames.filter((x) => x !== f); } }); doc.frame = Math.min(i, work.frames.length - 1); timeline(); await go(doc.frame); await thumbs(); changed(); }
async function shift(d) { const i = doc.frame, j = i + d; if (j < 0 || j >= work.frames.length) return; const sw = () => { [work.frames[i], work.frames[j]] = [work.frames[j], work.frames[i]]; }; sw(); doc.entry({ undo: sw, redo: sw }); timeline(); await go(j); await thumb(i); await thumb(j); changed(); }
async function thumb(i) { const b = document.querySelectorAll('.fr')[i]; if (!b || !work.frames[i]) return; const c = await doc.render(i, { w: 62 * 2 * doc.w / doc.h }); b.querySelector('canvas')?.replaceWith(c); }
async function thumbs() { if (!isAnim()) return; timeline(); for (let i = 0; i < work.frames.length; i++) { await thumb(i); doc.evict(); } }
function frameInfo() { const t = $('#f-info'); if (!t) return; const total = work.frames.reduce((a, f) => a + f.hold, 0); t.textContent = `${doc.frame + 1}/${work.frames.length} | ${(total / work.fps).toFixed(1)} s`; $('#f-hold').textContent = 'Segurar ' + work.frames[doc.frame].hold; }
function hold(d) { const f = work.frames[doc.frame]; f.hold = clamp(f.hold + d, 1, 48); document.querySelectorAll('.fr span')[doc.frame].textContent = doc.frame + 1 + (f.hold > 1 ? ' ×' + f.hold : ''); frameInfo(); changed(); }
function timeline() {
  const t = $('#time'); t.hidden = !isAnim(); if (t.hidden) return; const b = (n, l, f, txt) => el('button', { label: l, onclick: f }, icon(n), txt || '');
  t.replaceChildren(el('div', { className: 'row' }, el('button', { id: 'b-play', className: 'primary', onclick: () => (playing ? stop() : play()) }, icon('play'), 'Assistir'), b('left', 'Quadro anterior', () => go(doc.frame - 1)), b('right', 'Próximo quadro', () => go(doc.frame + 1)), b('plus', 'Novo quadro', () => addFrame(false), 'Novo'), b('copy', 'Duplicar quadro', () => addFrame(true), 'Duplicar'), b('trash', 'Apagar quadro', delFrame),
    el('button', { onclick: () => hold(-1), label: 'Segurar menos' }, '−'), el('b', { id: 'f-hold' }), el('button', { onclick: () => hold(1), label: 'Segurar mais' }, '+'), b('undo', 'Mover quadro para trás', () => shift(-1)), b('redo', 'Mover quadro para frente', () => shift(1)),
    el('button', { pressed: opt.onion, onclick: (e) => { opt.onion = (opt.onion + 1) % 4; keep(); e.currentTarget.setAttribute('aria-pressed', !!opt.onion); e.currentTarget.lastChild.textContent = opt.onion ? 'Papel vegetal ' + opt.onion : 'Papel vegetal'; onion().then(draw); } }, icon('onion'), opt.onion ? 'Papel vegetal ' + opt.onion : 'Papel vegetal'),
    el('select', { css: 'width:auto;min-height:40px;padding:4px 8px', onchange: (e) => { work.fps = +e.target.value; frameInfo(); changed(); } }, FPS.map((n) => el('option', { value: n, selected: n === work.fps }, n + ' por segundo'))), el('span', { id: 'f-info', className: 'soft' }), el('button', { onclick: addAudio }, icon('music'), 'Áudio')),
  el('div', { id: 'tracks', className: 'row' }),
  el('div', { id: 'frames' }, work.frames.map((f, i) => el('button', { className: 'fr' + (i === doc.frame ? ' on' : ''), onclick: () => go(i), label: 'Quadro ' + (i + 1) }, mk(8, 8), el('span', {}, i + 1 + (f.hold > 1 ? ' ×' + f.hold : '')))))); frameInfo(); tracksUI();
}
// ---------- trilhas de áudio da animação: várias faixas, volume, silenciar, atraso; tocam junto e vão para o vídeo ----------
let actx = null, voices = [], waves = new Map();
const AC = () => (actx ??= new AudioContext());
async function addAudio() {
  const i = el('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac', multiple: true }); i.onchange = async () => {
    for (const f of i.files) { try { await AC().decodeAudioData(await f.arrayBuffer()); } catch { toast('Não consegui abrir ' + f.name + '. Tente MP3, WAV, OGG, FLAC ou M4A.', 6000); continue; } const id = uid(); await db.put('media', { id, blob: f, name: f.name }); (work.audio ||= []).push({ id, name: f.name, at: 0, vol: 1, mute: false }); }
    changed(); tracksUI();
  }; i.click();
}
async function buffer(tr) { if (!waves.has(tr.id)) { const r = await db.get('media', tr.id); waves.set(tr.id, r ? await AC().decodeAudioData(await r.blob.arrayBuffer()).catch(() => null) : null); } return waves.get(tr.id); }
const animMs = () => work.frames.reduce((a, f) => a + (1000 / work.fps) * f.hold, 0);
async function tracksUI() {
  const box = $('#tracks'); if (!box) return; const l = work.audio || []; box.hidden = !l.length; if (!l.length) return box.replaceChildren();
  box.replaceChildren(...await Promise.all(l.map(async (tr) => {
    const c = mk(240, 34), g = c.getContext('2d'), b = await buffer(tr); c.style.cssText = 'width:160px;height:24px;border-radius:6px;background:#edf3f6';
    if (b) { const d = b.getChannelData(0), n = 240, k = Math.floor(d.length / n), spp = b.duration * 1000 / n; g.fillStyle = tr.mute ? '#aaa' : '#c81f42'; for (let x = 0; x < n; x++) { let m = 0; for (let j = x * k; j < (x + 1) * k; j += 8) m = Math.max(m, Math.abs(d[j])); g.fillRect(x, 17 - m * 15, 1, Math.max(1, m * 30)); } g.fillStyle = '#221d33'; const ms = animMs(); for (let t = 0; t < b.duration * 1000; t += ms) g.fillRect(t / spp, 0, 1, 34); }
    const upd = () => { changed(); tracksUI(); };
    return el('span', { className: 'row', css: 'gap:4px;border:2px solid #c9d3da;border-radius:10px;padding:2px 6px;flex:none' }, c, el('small', { css: 'max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, tr.name),
      el('button', { label: 'Começar antes', onclick: () => { tr.at = Math.max(0, +(tr.at - 1 / work.fps).toFixed(3)); upd(); } }, '◂'), el('small', {}, `+${Math.round(tr.at * work.fps)}q`), el('button', { label: 'Começar depois (1 quadro)', onclick: () => { tr.at = +(tr.at + 1 / work.fps).toFixed(3); upd(); } }, '▸'),
      el('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: tr.vol, label: 'Volume', css: 'width:70px', onchange: (e) => { tr.vol = +e.target.value; changed(); } }),
      el('button', { pressed: tr.mute, label: 'Silenciar', onclick: () => { tr.mute = !tr.mute; upd(); } }, 'Mudo'), el('button', { label: 'Tirar', onclick: async () => { work.audio = work.audio.filter((x) => x !== tr); await db.del('media', tr.id); upd(); } }, '×'));
  })));
}
async function startVoices() {
  stopVoices(); const c = AC(); await c.resume(); const t0 = c.currentTime + 0.05, from = frameStart(doc.frame) / 1000;
  for (const tr of work.audio || []) { if (tr.mute) continue; const b = await buffer(tr); if (!b) continue; const s = c.createBufferSource(), g = c.createGain(); g.gain.value = tr.vol; s.buffer = b; s.connect(g).connect(c.destination); const off = from - tr.at; if (off < b.duration) { s.start(t0 + Math.max(0, -off), Math.max(0, off)); voices.push(s); } }
}
function stopVoices() { for (const v of voices) try { v.stop(); } catch {} voices = []; }
const frameStart = (i) => work.frames.slice(0, i).reduce((a, f) => a + (1000 / work.fps) * f.hold, 0);
// Mistura as faixas num AudioBuffer só, do tamanho pedido (para o vídeo).
async function mixAudio(seconds) {
  const l = (work.audio || []).filter((t) => !t.mute); if (!l.length) return null; const rate = 48000, oc = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * rate)), rate);
  for (const tr of l) { const b = await buffer(tr); if (!b) continue; const s = oc.createBufferSource(), g = oc.createGain(); g.gain.value = tr.vol; s.buffer = b; s.connect(g).connect(oc.destination); s.start(tr.at); }
  return oc.startRendering();
}
async function audioEnd() { let e = 0; for (const tr of work.audio || []) { if (tr.mute) continue; const b = await buffer(tr); if (b) e = Math.max(e, tr.at + b.duration); } return e; }

async function play() {
  if (doc.float) drop(true); const imgs = []; $('#hint').hidden = false; for (let i = 0; i < work.frames.length; i++) { $('#hint').textContent = `Preparando ${i + 1}/${work.frames.length}`; imgs.push(await doc.render(i, { w: Math.min(doc.w, 960) })); doc.evict(); } $('#hint').hidden = true; await doc.ensure(doc.frame);
  playing = { imgs, i: 0 }; $('#b-play').replaceChildren(icon('stop'), 'Parar'); doc.frame = 0; await startVoices(); let n = performance.now(); const p = playing;
  const tick = (t) => { if (playing !== p) return; const ms = 1000 / work.fps * work.frames[p.i].hold; if (t - n >= ms) { n = t - n > ms * 3 ? t : n + ms; p.i = (p.i + 1) % imgs.length; if (!p.i && work.audio?.length) startVoices(); draw(); } requestAnimationFrame(tick); }; requestAnimationFrame(tick); draw();
}
function stop() { stopVoices(); playing = null; const b = $('#b-play'); b?.replaceChildren(icon('play'), 'Assistir'); doc.refresh(); draw(); }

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
function side() {
  const s = $('#side'), y = s.scrollTop, sv = el('canvas', { id: 'sv' }), hue = el('input', { id: 'hue', type: 'range', min: 0, max: 359, label: 'Matiz', oninput: (e) => { hsv[0] = +e.target.value; setColor(toHex(hsv), true); } });
  const pickSV = (e) => { if (!e.buttons) return; const r = sv.getBoundingClientRect(); hsv[1] = clamp((e.clientX - r.left) / r.width, 0, 1); hsv[2] = 1 - clamp((e.clientY - r.top) / r.height, 0, 1); setColor(toHex(hsv), true); }; sv.onpointerdown = (e) => { sv.setPointerCapture(e.pointerId); pickSV(e); }; sv.onpointermove = pickSV;
  s.replaceChildren(sv, hue, el('div', { className: 'pal', id: 'recent' }), el('div', { className: 'pal' }, PAL.map(sw)),
    el('h3', {}, 'Pincéis'), el('div', { className: 'brushes' }, Object.entries(BRUSHES).map(([id, b]) => el('button', { pressed: id === opt.brush, onclick: () => { opt.brush = id; setTool('brush'); side(); } }, samples[id] ??= sample(id), b.name))),
    el('h3', {}, 'Camadas', el('button', { label: 'Nova camada', onclick: addLayer }, icon('plus'))), el('div', { id: 'layers' }));
  layersUI(); recents(); colorUI(); s.scrollTop = y;
}
function layersUI() {
  const box = $('#layers'), L = doc.L, upd = () => { doc.refresh(); draw(); layersUI(); changed(); }, b = (n, p, f) => el('button', { pressed: p, onclick: f }, n);
  const list = work.layers.map((l, i) => el('div', { className: 'lay' + (i === doc.layer ? ' on' : '') + (l.clip ? ' clip' : ''), onclick: () => { if (i === doc.layer) openLayer = !openLayer; if (doc.float) drop(true); doc.layer = i; layersUI(); } }, el('button', { label: l.visible ? 'Esconder' : 'Mostrar', onclick: (e) => { e.stopPropagation(); l.visible = !l.visible; upd(); } }, icon(l.visible ? 'eye' : 'off')), small(i), el('div', { css: 'min-width:0' }, el('b', {}, l.name), el('small', {}, [l.fixed && isAnim() && 'igual em todos', l.clip && 'recortada', l.lock && 'alfa travado', l.locked && 'travada', l.blend !== 'source-over' && BLENDS.find((x) => x[0] === l.blend)[1], l.opacity < 1 && Math.round(l.opacity * 100) + '%'].filter(Boolean).join(', ')))));
  if (openLayer) list[doc.layer] = el('div', {}, list[doc.layer], el('div', { className: 'lopt' }, el('div', { className: 'row' }, b(icon('up'), false, () => swapL(1)), b(icon('down'), false, () => swapL(-1)), b('Nome', false, renameL), b(icon('copy'), false, dupL), b(icon('trash'), false, delL)),
    el('div', { className: 'row' }, b('Recortar na de baixo', L.clip, () => { L.clip = !L.clip; upd(); }), b('Travar alfa', L.lock, () => { L.lock = !L.lock; upd(); }), b('Travar', L.locked, () => { L.locked = !L.locked; upd(); }), b('Juntar com a de baixo', false, mergeL), isAnim() && b('Igual em todos os quadros', L.fixed, fixL)),
    el('select', { onchange: (e) => { L.blend = e.target.value; upd(); } }, BLENDS.map(([v, n]) => el('option', { value: v, selected: v === L.blend }, n))), el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: L.opacity, label: 'Opacidade', oninput: (e) => { L.opacity = +e.target.value; doc.refresh(); draw(); }, onchange: upd })));
  box.replaceChildren(...list.reverse());
}
function small(i) { const c = mk(92, 72), q = c.getContext('2d'), s = doc.peek(doc.key(doc.frame, i)), k = Math.min(92 / doc.w, 72 / doc.h); if (s) q.drawImage(s, (92 - doc.w * k) / 2, (72 - doc.h * k) / 2, doc.w * k, doc.h * k); return c; }
function layerThumb() { const l = document.querySelectorAll('.lay canvas'), n = work.layers.length; l.forEach((c, k) => c.replaceWith(small(n - 1 - k))); }
const snap = () => [...work.layers]; function layEntry(before) { const after = snap(), set = (l) => () => { work.layers = [...l]; doc.layer = clamp(doc.layer, 0, l.length - 1); }; doc.entry({ undo: set(before), redo: set(after) }); }
function afterL() { doc.refresh(); draw(); layersUI(); changed(); onion(); }
function addLayer() { if (work.layers.length >= 24) return toast('O limite é de 24 camadas.'); const b = snap(); work.layers.splice(doc.layer + 1, 0, newLayer('Camada ' + (work.layers.length + 1))); doc.layer++; layEntry(b); afterL(); }
function swapL(d) { const i = doc.layer, j = i + d; if (j < 0 || j >= work.layers.length) return; const b = snap(); [work.layers[i], work.layers[j]] = [work.layers[j], work.layers[i]]; doc.layer = j; layEntry(b); afterL(); }
async function renameL() { const L = doc.L, n = await ask('Nome da camada', (c) => { const i = el('input', { type: 'text', value: L.name, maxLength: 30, css: 'margin-top:12px' }); return [i, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(i.value.trim()) }, 'Salvar'))]; }); if (n) { L.name = n; afterL(); } }
async function allKeys(l) { const out = []; const fixed = work.layers[l].fixed || !isAnim(); for (let f = 0; f < (fixed ? 1 : work.frames.length); f++) { const k = doc.key(f, l); await doc.load(k); out.push([f, k]); } return out; }
async function dupL() { const b = snap(), i = doc.layer, L = newLayer(doc.L.name + ' cópia'), keys = await allKeys(i); Object.assign(L, { ...doc.L, id: L.id, name: L.name }); work.layers.splice(i + 1, 0, L); for (const [f, k] of keys) { const s = doc.peek(k); if (s) { const n = doc.key(f, i + 1); doc.own(n).getContext('2d').drawImage(s, 0, 0); doc.touch(n); } } doc.layer = i + 1; layEntry(b); afterL(); }
function delL() { if (work.layers.length < 2) return toast('O desenho precisa de pelo menos uma camada.'); const b = snap(); work.layers.splice(doc.layer, 1); doc.layer = Math.max(0, doc.layer - 1); layEntry(b); afterL(); toast('Camada apagada. Dá para desfazer.'); }
async function mergeL() {
  const i = doc.layer; if (!i) return toast('Não há camada embaixo.'); const A = work.layers[i - 1], B = work.layers[i]; if (!!A.fixed !== !!B.fixed && isAnim()) return toast('Só dá para juntar camadas do mesmo tipo.');
  const keys = await allKeys(i), b = snap(), M = { ...newLayer(A.name), fixed: A.fixed, clip: A.clip, blend: A.blend, opacity: 1 }; await allKeys(i - 1);
  for (const [f, k] of keys) { const ka = doc.key(f, i - 1), s = doc.peek(k), a = doc.peek(ka), nk = ka.split('.')[0] + '.' + M.id, q = doc.own(nk).getContext('2d'); if (a) { q.globalAlpha = A.opacity; q.drawImage(a, 0, 0); } if (s) { q.globalAlpha = B.opacity; q.globalCompositeOperation = B.clip ? 'source-atop' : B.blend; q.drawImage(s, 0, 0); } q.globalAlpha = 1; q.globalCompositeOperation = 'source-over'; doc.touch(nk); }
  work.layers.splice(i - 1, 2, M); doc.layer = i - 1; layEntry(b); afterL();
}
async function fixL() { const L = doc.L, i = doc.layer, cur = doc.peek(doc.key()); L.fixed = !L.fixed; const k = doc.key(doc.frame, i); if (cur && !work.cells[k]) { doc.own(k).getContext('2d').drawImage(cur, 0, 0); doc.touch(k); } await doc.ensure(doc.frame); afterL(); thumbs(); }

// ---------- barra de cima e ferramentas ----------
const TOOLS = [['brush', 'Pincel'], ['eraser', 'Borracha'], ['fill', 'Balde'], ['pick', 'Conta-gotas'], ['lasso', 'Laço: selecionar e mover'], ['move', 'Mover e transformar'], ['liquify', 'Caneta mágica (liquify): empurrar, inchar, encolher'], ['shape', 'Formas'], ['text', 'Texto']];
function setTool(t) { if (doc.float) drop(true); if (t === 'liquify' && opt.tool === 'liquify') { const l = ['empurrar', 'inchar', 'encolher']; opt.liq = l[(l.indexOf(opt.liq || 'empurrar') + 1) % 3]; } if (t === 'liquify') toast('Caneta mágica: ' + (opt.liq || 'empurrar') + ' (toque de novo para trocar; a força é a opacidade)', 2200); if (t === 'shape' && opt.tool === 'shape') { const l = ['linha', 'retangulo', 'elipse']; opt.shape = l[(l.indexOf(opt.shape) + 1) % 3]; } opt.tool = t; keep(); document.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.t === t)); if (t === 'shape') toast({ linha: 'Linha', retangulo: 'Retângulo', elipse: 'Elipse' }[opt.shape] + ' (toque de novo para trocar)', 1800); sliders(); draw(); }
function sliders() { const a = $('#s-size'); if (!a) return; a.value = Math.sqrt(size()); $('#n-size').textContent = size(); $('#s-op').value = opt.opacity; $('#n-op').textContent = Math.round(opt.opacity * 100) + '%'; }
function chrome() {
  $('#tools').replaceChildren(...TOOLS.map(([id, n]) => el('button', { data: { t: id }, pressed: opt.tool === id, label: n, onclick: () => setTool(id) }, icon(id))), el('div', { className: 'now' }),
    el('label', { className: 'vs' }, 'Grossura', el('input', { id: 's-size', type: 'range', min: 1, max: 17.5, step: 0.1, oninput: (e) => { const v = Math.max(1, Math.round(e.target.value ** 2)); if (opt.tool === 'liquify') opt.liqSize = v; else if (opt.tool === 'eraser') opt.eraser = v; else opt.sizes[opt.brush] = v; sliders(); }, onchange: keep }), el('span', { id: 'n-size' })),
    el('label', { className: 'vs' }, 'Opacidade', el('input', { id: 's-op', type: 'range', min: 0.05, max: 1, step: 0.01, oninput: (e) => { opt.opacity = +e.target.value; sliders(); }, onchange: keep }), el('span', { id: 'n-op' })));
  $('#top').replaceChildren(el('button', { label: 'Voltar', onclick: leave }, icon('left')), el('input', { type: 'text', value: work.name, label: 'Nome do trabalho', maxLength: 40, oninput: (e) => { work.name = e.target.value.trim() || 'Sem título'; changed(); } }), el('span', { id: 'saved' }, 'Salvo'),
    el('button', { id: 'b-undo', label: 'Desfazer', onclick: () => doUndo(true) }, icon('undo')), el('button', { id: 'b-redo', label: 'Refazer', onclick: () => doUndo(false) }, icon('redo')), el('button', { label: 'Ajustar à tela', onclick: fit }, icon('full')), el('span', { className: 'sp' }),
    el('button', { onclick: () => { const n = !ed.classList.contains('open'); if (innerWidth > 820) ed.classList.toggle('focus'); else ed.classList.toggle('open', n); requestAnimationFrame(keepView); }, label: 'Mostrar ou esconder painéis' }, icon('layers')), !work.cut && !work.vt && el('button', { onclick: resizeMenu, label: 'Mudar o tamanho' }, `${work.w} x ${work.h}`), el('button', { onclick: settings }, icon('gear'), 'Guias'), el('button', { onclick: () => $('#f-img').click() }, icon('plus'), 'Imagem'), el('button', { className: 'primary', onclick: exportMenu }, icon('export'), 'Exportar')); buttons(); sliders();
}
function settings() {
  return ask('Guias e caneta', (c) => { const t = (k, n, f) => el('button', { pressed: opt[k], onclick: (e) => { opt[k] = !opt[k]; keep(); e.currentTarget.setAttribute('aria-pressed', opt[k]); f?.(); draw(); } }, n), r = (k, n, a, b) => el('label', { className: 'f' }, n, el('input', { type: 'range', min: a, max: b, step: 0.05, value: opt[k], css: 'width:100%', oninput: (e) => { opt[k] = +e.target.value; keep(); } }));
    return [el('div', { className: 'row' }, t('mirror', 'Simetria'), t('grid', 'Regra dos terços'), t('persp', 'Perspectiva de 2 pontos'), t('finger', 'Desenhar com o dedo'), t('fast', 'Caneta sem atraso', () => toast('Feche e abra o desenho para valer por completo. Desligue só se a tela piscar.', 5000))), r('stab', 'Estabilizador do traço', 0, 1), r('press', 'Leveza da caneta (mais = não precisa apertar)', 0.4, 2.5),
      el('label', { className: 'f' }, 'Papel', el('div', { className: 'row', css: 'margin-top:6px' }, [['#ffffff', 'Branco'], ['#f5ecd9', 'Creme'], ['#8d94a0', 'Cinza'], ['#221d33', 'Escuro'], ['none', 'Transparente']].map(([v, n]) => el('button', { onclick: () => { work.paper = v; changed(); draw(); thumbs(); } }, n)))),
      el('p', { className: 'soft', css: 'margin-top:14px;font-size:14px' }, 'Gestos: dois dedos movem, giram e dão zoom. Toque com dois dedos desfaz, com três refaz. Com a S Pen, o botão lateral pega a cor do desenho.'), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c() }, 'Pronto'))]; });
}

// ---------- exportar ----------
async function psd() { await new Promise((ok, no) => { if (window.agPsd) return ok(); const s = el('script', { src: 'vendor/ag-psd.js', onload: ok, onerror: () => no(new Error('Não consegui carregar o módulo PSD.')) }); document.head.append(s); }); return window.agPsd; }
const PB = { 'source-over': 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', 'soft-light': 'soft light', lighter: 'linear dodge', color: 'color' };
async function exportMenu() {
  if (doc.float) drop(true); const k = await ask('Exportar', (c) => { const b = (id, n, d) => el('button', { css: 'width:100%;justify-content:flex-start;margin-top:8px;text-align:left', onclick: () => c(id) }, el('span', {}, n, el('small', { css: 'display:block;font-weight:500' }, d)));
    return [isAnim() && b('video', 'Vídeo', 'Para YouTube, Instagram e TikTok'), isAnim() && b('gif', 'GIF animado', 'Repete sozinho, sem som'), b('png', isAnim() ? 'PNG deste quadro' : 'PNG', 'Imagem em qualidade total'), b('pngt', 'PNG sem fundo', 'Só o desenho, transparente'), b('psd', 'PSD com camadas', 'Abre no Clip Studio, Photoshop, ibisPaint e Live2D'), isAnim() && b('zip', 'Todos os quadros em PNG', 'Arquivo .zip'), work.vt && b('vt', 'Usar no Estúdio VTuber', 'Vira uma personagem que se mexe com a câmera')]; }); if (!k) return;
  const name = slug(work.name), png = (c) => new Promise((ok) => c.toBlob(ok, 'image/png')), say = (t) => { $('#hint').hidden = !t; $('#hint').textContent = t || ''; };
  try {
    if (k === 'png' || k === 'pngt') return await deliver(await png(await doc.render(doc.frame, { paper: k === 'png' })), name + '.png');
    if (k === 'psd') { say('Montando o PSD…'); await doc.ensure(doc.frame); const a = await psd(), kids = work.layers.map((L, i) => ({ name: L.name, opacity: L.opacity, hidden: !L.visible, clipping: !!L.clip, blendMode: PB[L.blend], canvas: doc.peek(doc.key(doc.frame, i)) || undefined })); if (work.paper !== 'none') { const p = mk(doc.w, doc.h), q = p.getContext('2d'); q.fillStyle = work.paper; q.fillRect(0, 0, doc.w, doc.h); kids.unshift({ name: 'Papel', canvas: p }); } const buf = a.writePsd({ width: doc.w, height: doc.h, children: kids, canvas: await doc.render(doc.frame) }); say(); return await deliver(new Blob([buf], { type: 'image/vnd.adobe.photoshop' }), name + '.psd'); }
    if (k === 'vt') return await toVtuber();
    if (k === 'zip') { const { zipSync } = await import('../vendor/fflate.js'), files = {}; for (let i = 0; i < work.frames.length; i++) { say(`Quadro ${i + 1}/${work.frames.length}`); files[`${name}-${String(i + 1).padStart(3, '0')}.png`] = new Uint8Array(await (await png(await doc.render(i, { paper: work.paper !== 'none' }))).arrayBuffer()); doc.evict(); } say(); return await deliver(new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' }), name + '.zip'); }
    const frames = [], lo = Math.max(doc.w, doc.h), sh = Math.min(doc.w, doc.h), w = Math.max(2, doc.w * (k === 'gif' ? Math.min(1, 560 / doc.w, 800 / doc.h) : Math.min(1, 1920 / lo, 1080 / sh))); for (let i = 0; i < work.frames.length; i++) { say(`Quadro ${i + 1}/${work.frames.length}`); const c = await doc.render(i, { w: Math.round(w / 2) * 2 }); if (work.paper === 'none') { const q = c.getContext('2d'); q.globalCompositeOperation = 'destination-over'; q.fillStyle = '#fff'; q.fillRect(0, 0, c.width, c.height); } frames.push({ canvas: c, ms: 1000 / work.fps * work.frames[i].hold }); doc.evict(); }
    if (k === 'gif') { say('Montando o GIF…'); await new Promise((r) => setTimeout(r, 30)); const { makeGif } = await import('./gif.js'); const b = makeGif(frames); say(); return await deliver(b, name + '.gif'); }
    say('Gerando o vídeo…'); const b = await filmFrames(frames); say(); await deliver(b, name + (b.type.includes('mp4') ? '.mp4' : '.webm'));
  } catch (e) { console.error(e); toast('Não consegui exportar. ' + (e.message || ''), 6000); } finally { say(); doc.ensure(doc.frame).then(() => { doc.refresh(); draw(); }); }
}
async function filmFrames(frames) {
  const { canFilm, makeFilm } = await import('./film.js'); if (!canFilm()) throw new Error('Abra pelo Chrome atualizado para gerar vídeo.');
  const c = mk(frames[0].canvas.width, Math.round(frames[0].canvas.height / 2) * 2), q = c.getContext('2d'), total = frames.reduce((a, f) => a + f.ms, 0), aEnd = await audioEnd(), seconds = aEnd ? Math.max(total / 1000, aEnd) : Math.max(1, Math.ceil(3000 / total)) * total / 1000; // com áudio: dura o áudio; sem áudio: repete até ter 3 segundos
  const audio = aEnd ? await mixAudio(seconds) : null;
  return makeFilm({ canvas: c, seconds, audio, fps: work.fps % 15 ? 24 : 30, onProgress: (p) => { $('#hint').textContent = `Gerando o vídeo ${Math.round(p * 100)}%`; }, draw: (t) => { let k = (t * 1000 + 0.5) % total, i = 0; while (k >= frames[i].ms && i < frames.length - 1) k -= frames[i++].ms; q.drawImage(frames[i].canvas, 0, 0, c.width, c.height); } });
}
async function toVtuber() {
  await doc.ensure(0); const layers = {}; for (const [i, L] of work.layers.entries()) { const c = L.slot && doc.peek(doc.key(0, i)); if (!c) continue; const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); let any = false; for (let k = 3; k < data.length; k += 64) if (data[k]) { any = true; break; } if (any) layers[L.slot] = await new Promise((ok) => c.toBlob(ok, 'image/png')); }
  if (!Object.keys(layers).length) return toast('Desenhe pelo menos uma parte primeiro.'); const { DEFAULT_CONFIG } = await import('./character.js'), old = work.avatar && await db.get('avatars', work.avatar);
  const rec = old || { id: 'a' + work.id, type: 'char', config: { ...DEFAULT_CONFIG, acc: [] }, hidden: {}, base: false, created: Date.now(), view: { x: 0, y: 0, scale: 1 } }; Object.assign(rec, { name: work.name.slice(0, 24), layers, thumb: (await doc.render(0, { w: 160 })).toDataURL() }); await db.put('avatars', rec); work.avatar = rec.id; await save(); const s = JSON.parse(localStorage.getItem('vt-settings') || '{}'); localStorage.setItem('vt-settings', JSON.stringify({ ...s, lastAvatar: rec.id })); location.href = 'estudio.html';
}
$('#f-img').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    if (/\.psd$/i.test(f.name)) { const a = await psd(), p = a.readPsd(await f.arrayBuffer(), { skipThumbnail: true }); await fromPsd(p, f.name.replace(/\.psd$/i, '')); return; }
    const im = await createImageBitmap(f), k = Math.min(1, doc.w * 1.5 / im.width), c = mk(im.width * k, im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); addLayer(); doc.L.name = 'Imagem'; doc.place(c, Math.min(1, doc.w / c.width, doc.h / c.height)); floatBar(); layersUI(); draw();
  } catch (x) { console.error(x); toast('Não consegui abrir esse arquivo. ' + (x.message || ''), 5000); }
};
async function fromPsd(p, name) {
  if (p.width * p.height > 17e6) throw new Error('O PSD é grande demais (limite de 4096 x 4096).'); const flat = []; const walk = (l, hid) => l?.forEach((x) => (x.children ? walk(x.children, hid || x.hidden) : x.canvas && flat.push([x, hid || x.hidden]))); walk(p.children); if (flat.length > 24) toast('O PSD tem mais de 24 camadas. Abri as 24 primeiras.', 5000);
  const inv = Object.fromEntries(Object.entries(PB).map(([a, b]) => [b, a])), use = flat.slice(0, 24); const w = newWork({ name, w: p.width, h: p.height, paper: 'none', layers: use.length ? use.map(([x, h]) => newLayer(x.name || 'Camada', { visible: !h, opacity: x.opacity ?? 1, clip: !!x.clipping, blend: inv[x.blendMode] || 'source-over' })) : [newLayer('Imagem')] });
  if (doc) await save(); const d = new Doc(w); (use.length ? use : [[p]]).forEach(([x], i) => { if (x.canvas) { const k = d.key(0, i); d.own(k).getContext('2d').drawImage(x.canvas, x.left || 0, x.top || 0); d.touch(k); } }); await d.flush(); location.href = 'arte.html?id=' + w.id;
}

// ---------- abrir ----------
let back = 'arte.html';
async function leave() { if (doc.float) drop(true); await save(); if (dirty && !await confirmBox('Sair sem salvar?', 'O último desenho não foi salvo.', 'Sair mesmo assim')) return; location.href = back; }
async function open(w) {
  opt.tool = 'brush'; work = w; document.body.classList.add('editing'); $('#start').hidden = true; ed.hidden = false; g = cv.getContext('2d', { alpha: false, desynchronized: opt.fast }); doc = new Doc(w); hsv = toHsv(opt.color); chrome(); await doc.purge(); if (w.start != null) doc.layer = w.start; await doc.ensure(0); timeline(); side(); doc.refresh(); fit();
  cv.onpointerdown = down; cv.onpointermove = move; cv.addEventListener('pointerrawupdate', raw); cv.onpointerup = cv.onpointercancel = up; cv.onpointerleave = () => { hover = null; draw(); };
  cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = spot(e), k = e.deltaY < 0 ? 1.12 : 0.89; view = { ...view, s: view.s * k, x: p.x - (p.x - view.x) * k, y: p.y - (p.y - view.y) * k }; draw(); }, { passive: false }); cv.oncontextmenu = (e) => e.preventDefault();
  addEventListener('resize', () => requestAnimationFrame(keepView)); document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save(); }); addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  addEventListener('keydown', (e) => { if (e.target.matches('input,textarea,select') || document.querySelector('dialog[open]')) return; const k = e.key.toLowerCase(); if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); doUndo(!e.shiftKey); } else if ((e.ctrlKey || e.metaKey) && k === 'y') doUndo(false); else if (k === 'b') setTool('brush'); else if (k === 'e') setTool('eraser'); else if (k === 'g') setTool('fill'); else if (k === 'i') setTool('pick'); else if (k === 'l') setTool('lasso'); else if (k === 'v') setTool('move'); else if (k === ' ' && isAnim()) { e.preventDefault(); playing ? stop() : play(); } else if (k === 'arrowleft' && isAnim()) go(doc.frame - 1); else if (k === 'arrowright' && isAnim()) go(doc.frame + 1); else if (k === '[' || k === ']') { const v = clamp(Math.round(size() * (k === ']' ? 1.15 : 0.87)) + (k === ']' ? 1 : 0), 1, 306); if (opt.tool === 'eraser') opt.eraser = v; else opt.sizes[opt.brush] = v; sliders(); draw(); } });
  artDay(); if (isAnim()) { await thumbs(); await go(0); } window.__arte = { doc, get work() { return work; }, opt, go, play, exportMenu, get view() { return view; }, setTool, filmFrames, addFrame };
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
    el('h2', {}, 'Meus trabalhos'), list.length ? el('div', { className: 'works', css: 'margin-top:14px' }, list.map((w) => el('div', { className: 'work' }, el('a', { className: 'btn', href: 'arte.html?id=' + w.id }, el('img', { className: 'pic', src: w.thumb || 'icons/icon-192.png', alt: '' }), el('span', { className: 'cap' }, w.name, el('small', {}, w.type === 'anim' ? `${w.frames.length} quadros, ${w.w} x ${w.h}` : `${w.w} x ${w.h}`))), el('button', { className: 'danger', css: 'width:100%;margin-top:6px', onclick: async () => { if (await confirmBox('Apagar ' + w.name + '?', 'Não dá para desfazer.')) { await deleteWork(w); startPage(); } } }, 'Apagar')))) : el('p', { className: 'soft', css: 'margin-top:8px' }, 'Nada por aqui ainda. Escolha um formato acima.')));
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
