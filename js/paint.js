// Ateliê: desenhar cada camada da personagem por cima de um molde.
import { W, H, SLOTS, Character } from './character.js';

const $ = (s) => document.querySelector(s);
const COLORS = ['#221d33', '#ffffff', '#e2566b', '#ff9b54', '#f7c948', '#57b894', '#5b9be0', '#8f7ad6', '#f59bb6', '#fddcc6', '#b87850', '#5b3a2c'];
const FACE = new Set(['mouth', 'mouthOpen', 'eyes', 'eyesClosed', 'brows']);

let avatar, rec, onClose, slot = 'hairFront', tool = 'brush', color = COLORS[0], size = 10, ghost = true, mirror = false;
let layers = {}, dirty = new Set(), undo = [], redo = [], view = { s: 1, x: 0, y: 0 }, ghostCv = null, cv, g, penSeen = false, raf = 0, ready = false;

const blank = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
const copy = (c) => { const n = blank(); n.getContext('2d').drawImage(c, 0, 0); return n; };
const layer = () => (layers[slot] ??= blank());

function makeGhost() {
  // Molde: a personagem parada e de frente, sem a camada que está sendo desenhada.
  const base = new Character({ config: rec.config, base: true, hidden: {} });
  for (const s of SLOTS) if (s.id !== slot && layers[s.id]) base.setLayer(s.id, layers[s.id]);
  if (slot === 'eyesClosed') base.p = { ...base.p, eyeL: 0, eyeR: 0 };
  if (slot === 'mouthOpen') base.p = { ...base.p, mouth: 0.8 };
  ghostCv = blank(); base.draw(ghostCv.getContext('2d'));
}

function redraw() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0; if (!avatar) return;
    const d = devicePixelRatio;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(view.s * d, 0, 0, view.s * d, view.x * d, view.y * d);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    if (ghost && ghostCv) { g.globalAlpha = 0.28; g.drawImage(ghostCv, 0, 0); g.globalAlpha = 1; }
    if (mirror) { g.strokeStyle = 'rgba(255,77,106,.5)'; g.lineWidth = 2 / view.s; g.setLineDash([10, 8]); g.beginPath(); g.moveTo(500, 0); g.lineTo(500, H); g.stroke(); g.setLineDash([]); }
    if (layers[slot]) g.drawImage(layers[slot], 0, 0);
  });
}

function fit() {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio;
  cv.width = r.width * d; cv.height = r.height * d;
  const b = FACE.has(slot) ? [280, 400, 440, 370] : slot === 'body' ? [120, 780, 760, 730] : [130, 60, 740, 1130];
  const s = Math.min(r.width / b[2], r.height / b[3]) * 0.96;
  view = { s, x: r.width / 2 - (b[0] + b[2] / 2) * s, y: r.height / 2 - (b[1] + b[3] / 2) * s };
  redraw();
}

function snapshot() { undo.push({ slot, c: layers[slot] ? copy(layers[slot]) : blank() }); if (undo.length > 12) undo.shift(); redo = []; buttons(); }
function swap(from, to) {
  const s = from.pop(); if (!s) return;
  to.push({ slot: s.slot, c: layers[s.slot] ? copy(layers[s.slot]) : blank() });
  layers[s.slot] = s.c; dirty.add(s.slot);
  if (slot !== s.slot) setSlot(s.slot);
  buttons(); redraw();
}

function dot(a, b, w) {
  const c = layer().getContext('2d');
  c.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over';
  c.strokeStyle = color; c.lineCap = c.lineJoin = 'round'; c.lineWidth = w;
  for (const m of mirror ? [0, 1] : [0]) {
    const X = (x) => (m ? W - x : x);
    c.beginPath(); c.moveTo(X(a.mx), a.my); c.quadraticCurveTo(X(a.x), a.y, X(b.mx), b.my); c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
}

function fill(px, py) {
  const c = layer().getContext('2d', { willReadFrequently: true }), im = c.getImageData(0, 0, W, H), d = new Uint32Array(im.data.buffer), b = im.data;
  const x0 = Math.floor(px), y0 = Math.floor(py); if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
  const o = (y0 * W + x0) * 4, R = b[o], G = b[o + 1], B = b[o + 2], A = b[o + 3];
  const same = (i) => { const k = i * 4; if (A < 40) return b[k + 3] < 140; return Math.abs(b[k + 3] - A) < 90 && Math.abs(b[k] - R) + Math.abs(b[k + 1] - G) + Math.abs(b[k + 2] - B) < 90; };
  const seen = new Uint8Array(W * H), st = [y0 * W + x0]; seen[st[0]] = 1;
  while (st.length) {
    const i = st.pop(), x = i % W;
    for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (n >= 0 && n < W * H && !seen[n] && same(n)) { seen[n] = 1; st.push(n); }
  }
  const [r, gg, bb] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), v = (255 << 24 | bb << 16 | gg << 8 | r) >>> 0;
  // A tinta entra um pouquinho por baixo do traço, para não sobrar uma bordinha branca.
  const under = blank(), uc = under.getContext('2d'), ui = uc.createImageData(W, H), ud = new Uint32Array(ui.data.buffer);
  for (let i = 0; i < seen.length; i++) if (seen[i]) { for (const n of [i, i - 1, i + 1, i - W, i + W, i - 2, i + 2, i - 2 * W, i + 2 * W]) if (n >= 0 && n < ud.length) ud[n] = v; if (A >= 40) d[i] = 0; }
  uc.putImageData(ui, 0, 0); c.putImageData(im, 0, 0);
  c.globalCompositeOperation = 'destination-over'; c.drawImage(under, 0, 0); c.globalCompositeOperation = 'source-over';
}

// ---------- toques ----------
const pts = new Map();
let stroke = null, pinch = null, move = null;
const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.s, y: (e.clientY - r.top - view.y) / view.s }; };
const pair = () => { const [a, b] = [...pts.values()], r = cv.getBoundingClientRect(); return { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };

function down(e) {
  cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.pointerType === 'pen') penSeen = true;
  if (pts.size === 2) {
    if (stroke) { stroke = null; swap(undo, redo); redo.pop(); buttons(); } // era zoom, não um risco
    pinch = { ...pair(), view: { ...view }, m: move && { ...move } };
    return;
  }
  if (pts.size > 2) return;
  const p = toCanvas(e);
  if (tool === 'move') { snapshot(); move = { src: copy(layer()), x: p.x, y: p.y, k: 1, dx: 0, dy: 0 }; return; }
  if (penSeen && e.pointerType === 'touch') return; // com caneta, o dedo só mexe na folha
  if (tool === 'fill') { snapshot(); fill(p.x, p.y); if (mirror) fill(W - p.x, p.y); changed(); return; }
  snapshot(); stroke = { ...p, mx: p.x, my: p.y }; dot(stroke, stroke, width(e)); redraw();
}
const width = (e) => size * (e.pointerType === 'pen' ? 0.35 + (e.pressure || 0.5) * 1.3 : 1);
function moveEv(e) {
  if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pts.size >= 2) {
    const n = pair(), k = n.d / pinch.d;
    if (move) { // aumenta/diminui o desenho em volta dos dedos
      const cx = (pinch.x - view.x) / view.s, cy = (pinch.y - view.y) / view.s;
      move.k = pinch.m.k * k; move.dx = cx + (n.x - pinch.x) / view.s - (cx - pinch.m.dx) * k; move.dy = cy + (n.y - pinch.y) / view.s - (cy - pinch.m.dy) * k; bake();
    } else {
      const s = Math.max(0.15, Math.min(8, pinch.view.s * k)), q = s / pinch.view.s;
      view = { s, x: n.x - (pinch.x - pinch.view.x) * q, y: n.y - (pinch.y - pinch.view.y) * q }; redraw();
    }
    return;
  }
  if (move && pts.size === 1 && !pinch) { const p = toCanvas(e); move.dx = p.x - move.x; move.dy = p.y - move.y; bake(); return; }
  if (!stroke) return;
  for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
    const p = toCanvas(q), n = { ...p, mx: (stroke.x + p.x) / 2, my: (stroke.y + p.y) / 2 };
    dot(stroke, n, width(q)); stroke = n;
  }
  redraw();
}
function bake() { const c = layer().getContext('2d'); c.clearRect(0, 0, W, H); c.drawImage(move.src, move.dx, move.dy, W * move.k, H * move.k); redraw(); }
function up(e) {
  pts.delete(e.pointerId);
  if (pts.size) return;
  if (stroke || move) changed();
  stroke = pinch = move = null;
}
function changed() { dirty.add(slot); redraw(); buttons(); }
function wheel(e) {
  e.preventDefault(); const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, k = e.deltaY < 0 ? 1.12 : 0.89;
  view = { s: view.s * k, x: mx - (mx - view.x) * k, y: my - (my - view.y) * k }; redraw();
}

// ---------- interface ----------
function setSlot(id) {
  slot = id; makeGhost();
  document.querySelectorAll('#p-slots button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === id));
  document.querySelector(`#p-slots [data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  fit();
}
function setTool(t) { tool = t; document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t)); }
function setColor(c) {
  color = c; $('#p-color').value = c;
  document.querySelectorAll('#p-colors button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === c));
  if (tool === 'eraser' || tool === 'move') setTool('brush');
}
function buttons() { $('#p-undo').disabled = !undo.length; $('#p-redo').disabled = !redo.length; }
const empty = (c) => { const d = c.getContext('2d').getImageData(0, 0, W, H).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return false; return true; };

function setup() {
  if (ready) return; ready = true;
  cv = $('#p-canvas'); g = cv.getContext('2d');
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', moveEv);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', wheel, { passive: false });
  for (const s of SLOTS) { const b = document.createElement('button'); b.textContent = s.name; b.dataset.id = s.id; b.onclick = () => setSlot(s.id); $('#p-slots').append(b); }
  for (const c of COLORS) { const b = document.createElement('button'); b.dataset.c = c; b.style.setProperty('--c', c); b.className = 'swatch'; b.setAttribute('aria-label', 'Cor ' + c); b.onclick = () => setColor(c); $('#p-colors').append(b); }
  document.querySelectorAll('[data-tool]').forEach((b) => { b.onclick = () => setTool(b.dataset.tool); });
  $('#p-color').oninput = (e) => setColor(e.target.value);
  $('#p-size').oninput = (e) => { size = +e.target.value; $('#p-size-dot').style.setProperty('--d', Math.min(40, size * 0.6 + 3) + 'px'); };
  $('#p-undo').onclick = () => swap(undo, redo); $('#p-redo').onclick = () => swap(redo, undo);
  $('#p-ghost').onclick = (e) => { ghost = !ghost; e.currentTarget.setAttribute('aria-pressed', ghost); redraw(); };
  $('#p-mirror').onclick = (e) => { mirror = !mirror; e.currentTarget.setAttribute('aria-pressed', mirror); redraw(); };
  $('#p-clear').onclick = () => { if (layers[slot]) { snapshot(); layers[slot] = blank(); changed(); } };
  $('#p-import').onclick = () => $('#p-file').click();
  $('#p-file').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const im = await createImageBitmap(f).catch(() => null); if (!im) return alert('Não consegui abrir essa imagem.');
    snapshot(); const k = Math.min(W / im.width, H / im.height);
    layer().getContext('2d').drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
    setTool('move'); changed();
  };
  $('#p-done').onclick = close;
  addEventListener('resize', () => avatar && fit());
}

export function openPaint(av, done) {
  setup(); avatar = av; rec = av.rec; onClose = done; layers = {}; dirty = new Set(); undo = []; redo = [];
  for (const s of SLOTS) if (av.images[s.id]) { const c = blank(); c.getContext('2d').drawImage(av.images[s.id], 0, 0, W, H); layers[s.id] = c; }
  $('#paint').hidden = false; setTool('brush'); setColor(color); buttons(); setSlot(slot);
}

async function close() {
  const done = onClose, av = avatar; $('#p-done').disabled = true;
  try {
    rec.layers ??= {};
    for (const id of dirty) {
      const c = layers[id];
      if (!c || empty(c)) { delete rec.layers[id]; av.setLayer(id, null); } else { rec.layers[id] = await new Promise((ok) => c.toBlob(ok, 'image/png')); av.setLayer(id, c); }
    }
  } finally { $('#p-done').disabled = false; }
  $('#paint').hidden = true; avatar = null; layers = {}; undo = []; redo = []; ghostCv = null; pts.clear();
  done?.();
}
