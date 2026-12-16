// Motor de desenho: camadas, quadros, pincéis com pressão, desfazer e salvamento.
import { db } from './db.js';

export const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const id = () => Math.random().toString(36).slice(2, 9);
const blit = (g, s, r) => g.drawImage(s, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);

export const BLENDS = [['source-over', 'Normal'], ['multiply', 'Multiplicar'], ['screen', 'Clarear'], ['overlay', 'Sobrepor'], ['soft-light', 'Luz suave'], ['lighter', 'Adicionar luz'], ['color', 'Cor']];

// size/op: quanto a pressão muda o tamanho e a opacidade (0 = nada, 1 = tudo). gap: distância entre carimbos.
export const BRUSHES = {
  lapis: { name: 'Lápis', tip: 'grain', size: 0.35, op: 0.85, gap: 0.12, flow: 0.55, def: 7 },
  nanquim: { name: 'Nanquim', tip: 'ink', size: 0.92, op: 0, def: 10 },
  caneta: { name: 'Caneta fixa', tip: 'ink', size: 0, op: 0, def: 6 },
  pincel: { name: 'Pincel', tip: 'bristle', size: 0.6, op: 0.4, gap: 0.06, flow: 0.5, def: 34 },
  tinta: { name: 'Tinta lisa', tip: 'round', size: 0.5, op: 0.6, gap: 0.07, flow: 0.7, def: 40 },
  aquarela: { name: 'Aquarela', tip: 'water', size: 0.4, op: 0.7, gap: 0.1, flow: 0.13, def: 70 },
  aerografo: { name: 'Aerógrafo', tip: 'soft', size: 0, op: 0.9, gap: 0.09, flow: 0.12, def: 120 },
  marcador: { name: 'Marcador', tip: 'flat', size: 0, op: 0, gap: 0.05, flow: 1, def: 44, opacity: 0.5 },
};

const tips = new Map();
function tip(kind, color) {
  const key = kind + color; if (tips.has(key)) return tips.get(key);
  if (tips.size > 40) tips.clear();
  const n = 128, out = [];
  const variants = kind === 'grain' || kind === 'bristle' || kind === 'water' ? 4 : 1;
  for (let v = 0; v < variants; v++) {
    const c = mk(n, n), g = c.getContext('2d'), im = g.createImageData(n, n), d = im.data, [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const hairs = Array.from({ length: 46 }, () => { const a = Math.random() * 6.3, q = Math.sqrt(Math.random()) * 0.9; return [Math.cos(a) * q, Math.sin(a) * q, 0.05 + Math.random() * 0.13]; });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, w = (y + 0.5) / n * 2 - 1, q = Math.hypot(u, w); let a = 0;
      if (kind === 'round') a = clamp((1 - q) * 14, 0, 1);
      else if (kind === 'soft') a = q < 1 ? (1 - q * q) ** 2 : 0;
      else if (kind === 'grain') a = q < 1 ? clamp((1 - q) * 4, 0, 1) * (Math.random() > 0.42 ? 0.35 + Math.random() * 0.65 : 0) : 0;
      else if (kind === 'water') a = q < 1 ? clamp((1 - q) * 6, 0, 1) * (0.55 + 0.45 * q ** 4) * (0.8 + Math.random() * 0.2) : 0;
      else if (kind === 'flat') a = Math.abs(u) < 0.34 && Math.abs(w) < 0.95 ? 1 : 0;
      else if (kind === 'bristle') for (const h of hairs) { const k = Math.hypot(u - h[0], w - h[1]) / h[2]; if (k < 1) a = Math.max(a, 1 - k * k); }
      const i = (y * n + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a * 255;
    }
    g.putImageData(im, 0, 0); out.push(c);
  }
  tips.set(key, out); return out;
}

export const newLayer = (name, extra = {}) => ({ id: id(), name, visible: true, opacity: 1, blend: 'source-over', lock: false, clip: false, fixed: false, ...extra });
export function newWork({ type = 'draw', name = 'Sem título', w = 1920, h = 1080, fps = 12, layers, paper = '#ffffff' }) {
  return { id: Date.now().toString(36) + id(), type, name, w, h, fps, paper, layers: layers || (type === 'anim' ? [newLayer('Fundo', { fixed: true }), newLayer('Animação')] : [newLayer('Esboço'), newLayer('Desenho')]), frames: [{ id: id(), hold: 1 }], cells: {}, thumb: '', created: Date.now(), updated: Date.now() };
}

export class Doc {
  constructor(work) {
    this.work = work; this.w = work.w; this.h = work.h; this.frame = 0; this.layer = work.layers.length - 1;
    this.mem = new Map(); // chave -> { c: canvas, v: versão, saved: versão salva, t: último uso }
    this.comp = mk(this.w, this.h); this.buf = mk(this.w, this.h); this.strokeC = mk(this.w, this.h); this.tmp = mk(this.w, this.h);
    this.g = Object.fromEntries(['comp', 'buf', 'strokeC', 'tmp'].map((k) => [k, this[k].getContext('2d')]));
    this.undoL = []; this.redoL = []; this.live = null; this.float = null; this.clock = 0;
    this.maxCells = clamp(Math.floor(420e6 / (this.w * this.h * 4)), 14, 90);
    this.onChange = () => {};
  }
  get full() { return { x: 0, y: 0, w: this.w, h: this.h }; }
  get L() { return this.work.layers[this.layer]; }
  key(f = this.frame, l = this.layer) { const L = this.work.layers[l]; return (L.fixed || this.work.type === 'draw' ? 'fixo' : this.work.frames[f].id) + '.' + L.id; }

  // ---------- células (uma camada em um quadro) ----------
  peek(key) { const m = this.mem.get(key); if (m) m.t = ++this.clock; return m?.c || null; }
  own(key) {
    let m = this.mem.get(key);
    if (!m) { m = { c: mk(this.w, this.h), v: 0, saved: 0, t: ++this.clock }; this.mem.set(key, m); }
    return m.c;
  }
  async load(key) {
    if (this.mem.has(key)) return this.peek(key);
    const rec = await db.get('cells', this.work.id + '/' + key); if (!rec) return null;
    const im = await createImageBitmap(rec.blob); if (this.mem.has(key)) return this.peek(key);
    this.own(key).getContext('2d').drawImage(im, 0, 0); im.close(); return this.peek(key);
  }
  async ensure(f) { await Promise.all(this.work.layers.map((_, l) => this.load(this.key(f, l)))); }
  evict() {
    if (this.mem.size <= this.maxCells) return;
    const keep = new Set(this.work.layers.map((_, l) => this.key(this.frame, l)));
    const old = [...this.mem].filter(([k, m]) => m.v === m.saved && !keep.has(k)).sort((a, b) => a[1].t - b[1].t);
    for (const [k] of old.slice(0, this.mem.size - this.maxCells)) this.mem.delete(k);
  }
  touch(key) { const m = this.mem.get(key); if (m) m.v++; this.onChange(key); }

  // ---------- composição ----------
  paint(g, f, r, { live = false, moving = false } = {}) {
    let base = null, t = this.g.tmp;
    this.work.layers.forEach((L, i) => {
      const cur = live && f === this.frame && i === this.layer && (this.live || this.float);
      const src = cur ? this.buf : this.peek(this.key(f, i));
      if (!L.clip || !i) base = L.visible ? src : null;
      if (!L.visible || !src || (moving && L.fixed)) return;
      let s = src;
      if (L.clip && i) {
        if (!base) return;
        t.globalCompositeOperation = 'copy'; t.save(); t.beginPath(); t.rect(r.x, r.y, r.w, r.h); t.clip(); blit(t, src, r); t.globalCompositeOperation = 'destination-in'; blit(t, base, r); t.restore(); t.globalCompositeOperation = 'source-over'; s = this.tmp;
      }
      g.globalAlpha = L.opacity; g.globalCompositeOperation = L.blend; blit(g, s, r);
    });
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  refresh(r = this.full) {
    r = this.clip(r); if (!r) return;
    this.g.comp.clearRect(r.x, r.y, r.w, r.h); this.paint(this.g.comp, this.frame, r, { live: true });
  }
  clip(r) {
    const x = Math.max(0, Math.floor(r.x)), y = Math.max(0, Math.floor(r.y)), x1 = Math.min(this.w, Math.ceil(r.x + r.w)), y1 = Math.min(this.h, Math.ceil(r.y + r.h));
    return x1 > x && y1 > y ? { x, y, w: x1 - x, h: y1 - y } : null;
  }
  async render(f, { w = this.w, paper = true, moving = false } = {}) {
    await this.ensure(f); const full = mk(this.w, this.h); this.paint(full.getContext('2d'), f, this.full, { moving });
    const k = w / this.w, c = mk(w, this.h * k), g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    if (paper && this.work.paper !== 'none') { g.fillStyle = this.work.paper; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(full, 0, 0, c.width, c.height); return c;
  }

  // ---------- traço ----------
  begin(o, p) { // o: { brush, color, size, opacity, erase, mirror, shape }
    const key = this.key(); this.own(key);
    const b = BRUSHES[o.brush];
    this.live = { ...o, b, key, last: p, start: p, dist: 0, r: null, todo: [], opacity: o.opacity * (b.opacity || 1), tip: b.tip === 'ink' ? null : tip(b.tip, o.color) };
    const g = this.g.buf; g.globalCompositeOperation = 'copy'; g.drawImage(this.peek(key), 0, 0); g.globalCompositeOperation = 'source-over';
    if (!o.shape) { p.mx = p.x; p.my = p.y; this.extend(p, true); }
  }
  width(p) { const { b, size } = this.live; return Math.max(0.6, size * (1 - b.size + b.size * p.p)); }
  extend(p, first) {
    const s = this.live; if (!s) return; let r;
    if (s.shape) r = this.shape(p); else if (!s.tip) r = this.ink(p); else r = this.dabs(p, first);
    if (!r) return;
    const m = s.mirror ? { x: this.w - r.x - r.w, y: r.y, w: r.w, h: r.h } : null;
    [r, m].forEach((q, i) => { const c = q && this.clip(q); if (!c) return; s.r = s.r ? union(s.r, c) : c; s.todo[i] = s.todo[i] ? union(s.todo[i], c) : c; });
  }
  // Junta o traço às camadas uma vez por quadro de tela, só na parte que mudou. Devolve as áreas mexidas.
  compose() { const l = this.live?.todo.filter(Boolean) || []; if (l.length) this.live.todo = []; for (const c of l) { this.redoBuf(c); this.refresh(c); } return l; }
  redoBuf(r) { const g = this.g.buf; g.clearRect(r.x, r.y, r.w, r.h); blit(g, this.peek(this.live.key), r); this.merge(g, r); }
  merge(g, r) {
    const s = this.live; g.globalAlpha = s.opacity; g.globalCompositeOperation = s.erase ? 'destination-out' : this.L.lock ? 'source-atop' : 'source-over';
    blit(g, this.strokeC, r); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  sides(fn) { const g = this.g.strokeC; fn(g); if (this.live.mirror) { g.save(); g.translate(this.w, 0); g.scale(-1, 1); fn(g); g.restore(); } }
  ink(p) {
    const s = this.live, a = s.last, w0 = a.lw || this.width(a), w1 = this.width(p); p.lw = w0 + (w1 - w0) * 0.6; p.mx = (a.x + p.x) / 2; p.my = (a.y + p.y) / 2;
    const n = Math.max(1, Math.ceil(Math.hypot(p.mx - a.mx, p.my - a.my) / 4)), at = (t) => [(1 - t) ** 2 * a.mx + 2 * t * (1 - t) * a.x + t * t * p.mx, (1 - t) ** 2 * a.my + 2 * t * (1 - t) * a.y + t * t * p.my];
    this.sides((g) => {
      g.strokeStyle = s.color; g.lineCap = 'round'; let q = [a.mx, a.my];
      for (let i = 1; i <= n; i++) { const e = at(i / n); g.lineWidth = w0 + (p.lw - w0) * (i / n); g.beginPath(); g.moveTo(...q); g.lineTo(...e); g.stroke(); q = e; }
    });
    s.last = p; return box([a.mx, a.x, p.mx], [a.my, a.y, p.my], Math.max(w0, p.lw) / 2 + 2);
  }
  dabs(p, first) {
    const s = this.live, a = s.last, b = s.b, d = Math.hypot(p.x - a.x, p.y - a.y), list = []; let pos = first ? 0 : s.dist;
    const step = (q) => Math.max(0.7, this.width(q) * b.gap);
    if (first) list.push(a);
    else while (pos <= d) { const t = d ? pos / d : 0, q = { x: a.x + (p.x - a.x) * t, y: a.y + (p.y - a.y) * t, p: a.p + (p.p - a.p) * t }; list.push(q); pos += step(q); }
    s.dist = first ? step(a) : pos - d; s.last = p; if (!list.length) return null;
    const texture = s.tip.length > 1;
    for (const q of list) { q.i = Math.floor(Math.random() * s.tip.length); q.r = texture && b.tip !== 'bristle' ? Math.random() * 6.3 : 0; }
    if (b.tip === 'bristle') for (const q of list) q.i = 0;
    this.sides((g) => {
      for (const q of list) {
        const w = this.width(q); g.globalAlpha = clamp(b.flow * (1 - b.op + b.op * q.p), 0, 1);
        if (q.r) { g.save(); g.translate(q.x, q.y); g.rotate(q.r); g.drawImage(s.tip[q.i], -w / 2, -w / 2, w, w); g.restore(); } else g.drawImage(s.tip[q.i], q.x - w / 2, q.y - w / 2, w, w);
      }
      g.globalAlpha = 1;
    });
    const m = Math.max(...list.map((q) => this.width(q))) * 0.75 + 2; return box(list.map((q) => q.x), list.map((q) => q.y), m);
  }
  shape(p) { // linha, retângulo e elipse: redesenha a prévia inteira
    const s = this.live, a = s.start, old = s.prev;
    if (old) this.g.strokeC.clearRect(0, 0, this.w, this.h);
    this.sides((g) => {
      g.strokeStyle = g.fillStyle = s.color; g.lineWidth = s.size; g.lineCap = g.lineJoin = 'round'; g.beginPath();
      if (s.shape === 'linha') { g.moveTo(a.x, a.y); g.lineTo(p.x, p.y); } else if (s.shape === 'retangulo') g.rect(a.x, a.y, p.x - a.x, p.y - a.y); else g.ellipse((a.x + p.x) / 2, (a.y + p.y) / 2, Math.abs(p.x - a.x) / 2, Math.abs(p.y - a.y) / 2, 0, 0, 7);
      g.stroke();
    });
    const now = box([a.x, p.x], [a.y, p.y], s.size + 2); s.prev = now; return old ? union(old, now) : now;
  }
  end() {
    const s = this.live; if (!s) return;
    if (!s.shape && !s.tip && s.last) { const e = s.last; this.extend({ x: e.x, y: e.y, p: e.p }); this.extend({ x: e.x, y: e.y, p: e.p }); }
    const r = s.r;
    if (r) { this.push(s.key, r); this.merge(this.own(s.key).getContext('2d'), r); }
    if (r) this.g.strokeC.clearRect(r.x, r.y, r.w, r.h); this.live = null;
    if (r) { this.refresh(r); this.touch(s.key); }
  }
  cancel() { const r = this.live?.r; this.g.strokeC.clearRect(0, 0, this.w, this.h); this.live = null; if (r) this.refresh(r); }

  // ---------- liquify (caneta mágica): empurra, incha ou encolhe a camada atual ----------
  // Cada toque lê só a área do pincel, amostra a imagem deslocada (bilinear) e devolve no lugar.
  // A camada inteira entra no desfazer antes do primeiro toque.
  liqBegin() { const key = this.key(); this.own(key); this.push(key); this.liq = { key, r: null }; }
  liqDab(a, b, size, force, mode) {
    const L = this.liq; if (!L) return null; const src = this.peek(L.key), R = Math.max(4, size / 2), x0 = Math.max(0, Math.floor(b.x - R)), y0 = Math.max(0, Math.floor(b.y - R)), x1 = Math.min(this.w, Math.ceil(b.x + R)), y1 = Math.min(this.h, Math.ceil(b.y + R)), w = x1 - x0, h = y1 - y0;
    if (w < 2 || h < 2) return null;
    const g = src.getContext('2d', { willReadFrequently: true }), im = g.getImageData(x0, y0, w, h), s = im.data, out = new Uint8ClampedArray(s), dx = b.x - a.x, dy = b.y - a.y, cx = b.x - x0, cy = b.y - y0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ox = x - cx, oy = y - cy, d = Math.hypot(ox, oy) / R; if (d >= 1) continue;
      const f = (1 - d * d) ** 2 * force; let sx, sy;
      if (mode === 'inchar') { sx = cx + ox * (1 - f * 0.5); sy = cy + oy * (1 - f * 0.5); } else if (mode === 'encolher') { sx = cx + ox * (1 + f * 0.5); sy = cy + oy * (1 + f * 0.5); } else { sx = x - dx * f; sy = y - dy * f; }
      sx = clamp(sx, 0, w - 1.001); sy = clamp(sy, 0, h - 1.001);
      const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy, i00 = (iy * w + ix) * 4, i10 = i00 + 4, i01 = i00 + w * 4, i11 = i01 + 4, o = (y * w + x) * 4;
      // mistura com alfa pré-multiplicado, para a borda transparente não escurecer
      const A = [s[i00 + 3] * (1 - fx) * (1 - fy), s[i10 + 3] * fx * (1 - fy), s[i01 + 3] * (1 - fx) * fy, s[i11 + 3] * fx * fy], a4 = A[0] + A[1] + A[2] + A[3];
      out[o + 3] = a4; if (a4 > 0) for (let c = 0; c < 3; c++) out[o + c] = (s[i00 + c] * A[0] + s[i10 + c] * A[1] + s[i01 + c] * A[2] + s[i11 + c] * A[3]) / a4;
    }
    im.data.set(out); g.putImageData(im, x0, y0);
    const r = { x: x0, y: y0, w, h }; L.r = L.r ? union(L.r, r) : r; this.refresh(r); return r;
  }
  liqEnd() { const L = this.liq; this.liq = null; if (L?.r) this.touch(L.key); return !!L?.r; }

  // ---------- desfazer ----------
  push(key, r = this.full) {
    const c = mk(r.w, r.h), src = this.peek(key); if (src) c.getContext('2d').drawImage(src, -r.x, -r.y);
    this.entry({ key, r, c, f: this.frame, l: this.L.id, n: r.w * r.h });
  }
  entry(e) {
    this.undoL.push(e); this.redoL = [];
    let n = this.undoL.reduce((a, q) => a + (q.n || 0), 0); while (this.undoL.length > 60 || (n > 75e6 && this.undoL.length > 5)) n -= this.undoL.shift().n || 0;
  }
  async step(from, to) {
    const e = from.pop(); if (!e) return false;
    if (e.undo) { await (from === this.undoL ? e.undo() : e.redo()); to.push(e); return e; }
    await this.load(e.key); const c = this.own(e.key), cur = mk(e.r.w, e.r.h), g = c.getContext('2d'); cur.getContext('2d').drawImage(c, -e.r.x, -e.r.y);
    g.clearRect(e.r.x, e.r.y, e.r.w, e.r.h); g.drawImage(e.c, e.r.x, e.r.y); to.push({ ...e, c: cur }); this.touch(e.key); return e;
  }
  undo() { return this.step(this.undoL, this.redoL); }
  redo() { return this.step(this.redoL, this.undoL); }

  // ---------- balde: lê o que está visível e pinta na camada atual ----------
  fill(px, py, color, tol = 40, grow = 2) {
    const W = this.w, H = this.h, x0 = Math.floor(px), y0 = Math.floor(py); if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
    const b = this.read(0, 0, W, H), o = (y0 * W + x0) * 4, R = b[o], G = b[o + 1], B = b[o + 2], A = b[o + 3], seen = new Uint8Array(W * H), st = [y0 * W + x0];
    const same = (i) => { const k = i * 4, a = b[k + 3]; if (Math.abs(a - A) > tol * 2.4) return false; return A < 12 || Math.abs(b[k] - R) + Math.abs(b[k + 1] - G) + Math.abs(b[k + 2] - B) <= tol * 2.2; };
    while (st.length) {
      let i = st.pop(); if (seen[i]) continue; const row = i - i % W; while (i > row && !seen[i - 1] && same(i - 1)) i--;
      let up = false, dn = false;
      for (const e = row + W; i < e && !seen[i] && same(i); i++) {
        seen[i] = 1;
        if (i >= W) { const k = !seen[i - W] && same(i - W); if (k && !up) st.push(i - W); up = k; }
        if (i < W * (H - 1)) { const k = !seen[i + W] && same(i + W); if (k && !dn) st.push(i + W); dn = k; }
      }
    }
    const m = mk(W, H), mg = m.getContext('2d'), im = mg.createImageData(W, H), d = new Uint32Array(im.data.buffer), v = (255 << 24 | parseInt(color.slice(5, 7), 16) << 16 | parseInt(color.slice(3, 5), 16) << 8 | parseInt(color.slice(1, 3), 16)) >>> 0;
    for (let i = 0; i < seen.length; i++) if (seen[i]) d[i] = v;
    mg.putImageData(im, 0, 0);
    const key = this.key(), g = this.own(key).getContext('2d'); this.push(key); g.globalCompositeOperation = this.L.lock ? 'source-atop' : 'source-over';
    for (let a = 0; a < (grow ? 8 : 0); a++) g.drawImage(m, Math.round(Math.cos(a * Math.PI / 4) * grow), Math.round(Math.sin(a * Math.PI / 4) * grow)); // entra por baixo do traço
    g.drawImage(m, 0, 0); g.globalCompositeOperation = 'source-over'; this.refresh(); this.touch(key);
  }
  // Lê uma cópia: ler direto da composição faz o navegador tirá-la da placa de vídeo, e o traço fica lento.
  read(x, y, w, h) { const c = mk(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(this.comp, -x, -y); return g.getImageData(0, 0, w, h).data; }
  pick(x, y) {
    const d = this.read(clamp(x, 0, this.w - 1), clamp(y, 0, this.h - 1), 1, 1); if (d[3] < 10) return this.work.paper === 'none' ? null : this.work.paper;
    const p = this.work.paper === 'none' ? [255, 255, 255] : [1, 3, 5].map((i) => parseInt(this.work.paper.slice(i, i + 2), 16)), a = d[3] / 255;
    return '#' + [0, 1, 2].map((i) => Math.round(d[i] * a + p[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
  }

  // ---------- transformar: levanta a camada (ou o laço) e solta no lugar novo ----------
  lift(poly) {
    const key = this.key(), src = this.peek(key); if (!src) return false;
    const cut = mk(this.w, this.h), cg = cut.getContext('2d'); cg.drawImage(src, 0, 0);
    if (poly) { const path = new Path2D(); poly.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y))); path.closePath(); cg.globalCompositeOperation = 'destination-in'; cg.fill(path); this.rest = mk(this.w, this.h); const g = this.rest.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-out'; g.fill(path); } else this.rest = null;
    const r = bounds(cut); if (!r) return false;
    const img = mk(r.w, r.h); img.getContext('2d').drawImage(cut, -r.x, -r.y); this.setFloat(img, r.x + r.w / 2, r.y + r.h / 2, key); return true;
  }
  place(img, scale = 1) { const key = this.key(), s = this.peek(key); this.rest = null; if (s) { this.rest = mk(this.w, this.h); this.rest.getContext('2d').drawImage(s, 0, 0); } this.setFloat(img, this.w / 2, this.h / 2, key); this.float.sx = this.float.sy = scale; this.drawFloat(); }
  setFloat(img, x, y, key) { this.float = { img, x, y, sx: 1, sy: 1, rot: 0, key }; this.drawFloat(); }
  drawFloat(g = this.g.buf) {
    const f = this.float; g.clearRect(0, 0, this.w, this.h); if (this.rest) g.drawImage(this.rest, 0, 0);
    g.save(); g.imageSmoothingQuality = 'high'; g.translate(f.x, f.y); g.rotate(f.rot); g.scale(f.sx, f.sy); g.drawImage(f.img, -f.img.width / 2, -f.img.height / 2); g.restore(); if (g === this.g.buf) this.refresh();
  }
  drop(ok = true) {
    const f = this.float; if (!f) return;
    if (ok) { this.push(f.key); this.drawFloat(this.own(f.key).getContext('2d')); }
    this.float = this.rest = null; this.refresh(); if (ok) this.touch(f.key);
  }

  // ---------- salvar ----------
  async calm() { while (this.live) await new Promise((r) => setTimeout(r, 120)); } // nunca salva no meio de um traço
  async flush(thumb = true) {
    if (this.saving) { await this.saving; } // um salvamento de cada vez
    this.saving = (async () => {
      for (const [k, m] of [...this.mem]) if (m.v !== m.saved) {
        await this.calm();
        const v = m.v, blob = await new Promise((ok) => m.c.toBlob(ok, 'image/png'));
        await db.put('cells', { id: this.work.id + '/' + k, work: this.work.id, blob }); this.work.cells[k] = 1; m.saved = v;
      }
      await db.put('works', this.work); // o desenho já está seguro; a miniatura vem depois
      await this.calm(); if (thumb) { const c = await this.render(0, { w: Math.min(360, 360 * this.w / this.h) }); this.work.thumb = c.toDataURL('image/jpeg', 0.82); }
      this.work.updated = Date.now(); await db.put('works', this.work); this.evict();
    })();
    try { await this.saving; } finally { this.saving = null; }
  }
  // Apaga do tablet o que sobrou de camadas e quadros excluídos.
  async purge() {
    const ok = new Set(); this.work.layers.forEach((L) => { ok.add('fixo.' + L.id); this.work.frames.forEach((f) => ok.add(f.id + '.' + L.id)); });
    for (const k of Object.keys(this.work.cells)) if (!ok.has(k)) { delete this.work.cells[k]; await db.del('cells', this.work.id + '/' + k); }
  }
}
// ---------- tamanho ----------
const MAX = { draw: 16.8e6, anim: 8.4e6 };
export function sizeError(w, h, type) { // texto do problema, ou null
  if (!(w >= 64 && h >= 64)) return 'O menor tamanho é 64 x 64.';
  if (w > 8000 || h > 8000) return 'Cada lado pode ter até 8000 pixels.';
  if (w * h > MAX[type]) return type === 'anim' ? 'Grande demais para animar no tablet. O limite é o 4K (3840 x 2160).' : 'Grande demais para o tablet. O limite é 4096 x 4096 ou a mesma área.';
  return null;
}
// Muda o tamanho de um trabalho salvo. scale: o desenho acompanha; senão, só a folha muda e o desenho fica no centro.
export async function resizeWork(work, w, h, scale, onStep) {
  const k = scale ? Math.min(w / work.w, h / work.h) : 1, dw = work.w * k, dh = work.h * k, keys = Object.keys(work.cells), out = [];
  for (const [i, key] of keys.entries()) {
    onStep?.(i + 1, keys.length); const rec = await db.get('cells', work.id + '/' + key); if (!rec) continue;
    const im = await createImageBitmap(rec.blob), c = mk(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh); im.close();
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/png')); if (!blob) throw new Error('Faltou memória.'); out.push({ ...rec, blob });
  }
  await db.putAll({ cells: out, works: [{ ...work, w, h, updated: Date.now() }] }); // tudo de uma vez: ou muda inteiro, ou nada muda
}
export async function deleteWork(w) { for (const k of Object.keys(w.cells)) await db.del('cells', w.id + '/' + k); await db.del('works', w.id); }

function box(xs, ys, m) { const x = Math.min(...xs) - m, y = Math.min(...ys) - m; return { x, y, w: Math.max(...xs) + m - x, h: Math.max(...ys) + m - y }; }
function union(a, b) { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; }
function bounds(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (d[i] > 2) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
