// Motor de desenho: camadas, quadros, pincéis com pressão, desfazer e salvamento.
import { db } from './db.js';
import { region } from './cores.js';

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
function tip(kind, color, soft = 0) { // soft: 0 borda dura, 1 borda esfumada (só na tinta lisa)
  const key = kind + color + soft; if (tips.has(key)) return tips.get(key);
  if (tips.size > 40) tips.clear();
  const n = 128, out = [];
  const variants = kind === 'grain' || kind === 'bristle' || kind === 'water' ? 4 : 1;
  for (let v = 0; v < variants; v++) {
    const c = mk(n, n), g = c.getContext('2d'), im = g.createImageData(n, n), d = im.data, [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const hairs = Array.from({ length: 46 }, () => { const a = Math.random() * 6.3, q = Math.sqrt(Math.random()) * 0.9; return [Math.cos(a) * q, Math.sin(a) * q, 0.05 + Math.random() * 0.13]; });
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, w = (y + 0.5) / n * 2 - 1, q = Math.hypot(u, w); let a = 0;
      if (kind === 'round') a = clamp((1 - q) * (14 - 12.5 * soft), 0, 1);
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

// Em qual célula (desenho guardado) fica uma camada num quadro.
export const keyOf = (work, fr, L) => (L.fixed || work.type === 'draw' ? 'fixo' : L.same?.[fr.id] || fr.id) + '.' + L.id;
const META = ['layers', 'frames', 'fps', 'paper', 'audio', 'cam', 'range']; // o que entra no Desfazer além dos desenhos
const png = (c) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Faltou memória para guardar o desenho.'))), 'image/png'));

export class Doc {
  constructor(work) {
    this.work = work; this.w = work.w; this.h = work.h; this.frame = 0; this.layer = work.layers.length - 1;
    this.mem = new Map(); // chave -> { c: canvas, v: versão, saved: versão salva, t: último uso }
    this.comp = mk(this.w, this.h); this.buf = mk(this.w, this.h); this.strokeC = mk(this.w, this.h); this.tmp = mk(this.w, this.h);
    this.g = Object.fromEntries(['comp', 'buf', 'strokeC', 'tmp'].map((k) => [k, this[k].getContext('2d')]));
    this.undoL = []; this.redoL = []; this.sess = id(); this.n = 0; this.savedH = new Set(); this.base = this.metaOf(); this.rev = new Map(); this.solo = null; this.maskId = null; this.sel = null; this.adj = false; this.group = null; this.live = null; this.float = null; this.clock = 0;
    this.maxCells = clamp(Math.floor(420e6 / (this.w * this.h * 4)), 14, 90);
    this.onChange = () => {};
  }
  get full() { return { x: 0, y: 0, w: this.w, h: this.h }; }
  get L() { return this.work.layers[this.layer]; }
  // L.same: { quadro: quadro de origem }. Um quadro ligado mostra o mesmo desenho do outro (exposição própria de cada camada).
  // Editando a máscara, 'a folha atual' é a máscara: pincel, balde, desfazer e mover funcionam nela.
  get onMask() { return !!(this.maskId && this.L?.id === this.maskId && this.L.mask); }
  maskKey(L = this.L) { return 'fixo.' + L.mask; }
  get alphaLock() { return this.L.lock && !this.onMask; }
  masked(src, L) { const m = L.mask && this.peek(this.maskKey(L)); if (!src || !m) return src; const c = mk(this.w, this.h), g = c.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0); return c; }
  key(f, l) { if (l === undefined) { if (this.onMask) return this.maskKey(); l = this.layer; } f ??= this.frame; return keyOf(this.work, this.work.frames[f], this.work.layers[l]); }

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
  async ensure(f) { await Promise.all(this.work.layers.flatMap((L, l) => [this.load(this.key(f, l)), L.mask && this.load(this.maskKey(L))])); }
  evict() {
    if (this.mem.size <= this.maxCells) return;
    const keep = new Set(this.work.layers.flatMap((L, l) => [this.key(this.frame, l), L.mask && this.maskKey(L)]));
    const old = [...this.mem].filter(([k, m]) => m.v === m.saved && !keep.has(k)).sort((a, b) => a[1].t - b[1].t);
    for (const [k] of old.slice(0, this.mem.size - this.maxCells)) this.mem.delete(k);
  }
  touch(key) { const m = this.mem.get(key); if (m) m.v++; this.rev.set(key, (this.rev.get(key) || 0) + 1); this.onChange(key); }
  // Assinatura da aparência de um quadro: se não mudou, a imagem pronta (miniatura, reprodução) continua valendo.
  sig(f) { return this.work.paper + this.work.layers.map((L, l) => { const k = this.key(f, l); return [k, this.rev.get(k) || 0, L.visible, L.opacity, L.blend, L.clip, !!L.ref, L.mask || '', L.mask ? this.rev.get(this.maskKey(L)) || 0 : 0]; }).join(); }

  // ---------- composição ----------
  // out: imagem final (sem as camadas de referência). only: filtro de camadas.
  paint(g, f, r, { live = false, moving = false, out = false, only = null } = {}) {
    let base = null, t = this.g.tmp;
    this.work.layers.forEach((L, i) => {
      const cur = live && f === this.frame && i === this.layer && (this.live || this.float || this.adj);
      let src = cur && !this.onMask ? this.buf : this.peek(this.key(f, i));
      const on = L.visible && !(out && L.ref), hide = L.mask && (cur && this.onMask ? this.buf : this.peek(this.maskKey(L)));
      if (src && on && hide) { const n = L.clip && i ? 'mskT' : 'mskB', c = (this[n] ||= mk(this.w, this.h)), q = (this.g[n] ||= c.getContext('2d')); q.globalCompositeOperation = 'source-over'; q.clearRect(r.x, r.y, r.w, r.h); blit(q, src, r); q.globalCompositeOperation = 'destination-out'; blit(q, hide, r); src = c; }
      if (!L.clip || !i) base = on ? src : null;
      if (!on || !src || (moving && L.fixed) || (only && !only(L)) || (live && this.solo && L.id !== this.solo)) return;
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
  async render(f, { w = this.w, paper = true, moving = false, out = false, only = null } = {}) {
    await this.ensure(f); const full = mk(this.w, this.h); this.paint(full.getContext('2d'), f, this.full, { moving, out, only });
    const k = w / this.w, c = mk(w, this.h * k), g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    if (paper && this.work.paper !== 'none') { g.fillStyle = this.work.paper; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(full, 0, 0, c.width, c.height); return c;
  }

  // ---------- traço ----------
  begin(o, p) { // o: { brush, color, size, opacity, erase, mirror, shape }
    const key = this.key(); this.own(key);
    const b = BRUSHES[o.brush];
    this.live = { ...o, b, key, last: p, start: p, dist: 0, r: null, todo: [], opacity: o.opacity * (b.opacity || 1), tip: b.tip === 'ink' ? null : tip(b.tip, o.color, b.soft) };
    const g = this.g.buf; g.globalCompositeOperation = 'copy'; g.drawImage(this.peek(key), 0, 0); g.globalCompositeOperation = 'source-over';
    if (!o.shape) { p.mx = p.x; p.my = p.y; this.extend(p, true); }
  }
  // Caneta deitada: a ponta alarga e clareia, como o lado de um lápis. Só nos pincéis com textura ou borda macia.
  width(p) { const { b, size, lean } = this.live; return Math.max(0.6, size * (1 - b.size + b.size * p.p) * (lean && p.t && b.tip !== 'ink' ? 1 + 3 * lean * p.t : 1)); }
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
    const s = this.live; let ink = this.strokeC; if (this.sel) { const t = this.g.tmp; t.save(); t.beginPath(); t.rect(r.x, r.y, r.w, r.h); t.clip(); t.globalCompositeOperation = 'copy'; blit(t, ink, r); t.globalCompositeOperation = 'destination-in'; blit(t, this.sel.c, r); t.restore(); ink = this.tmp; }
    g.globalAlpha = s.opacity; g.globalCompositeOperation = s.erase ? 'destination-out' : this.alphaLock ? 'source-atop' : 'source-over';
    blit(g, ink, r); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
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
    else while (pos <= d) { const t = d ? pos / d : 0, q = { x: a.x + (p.x - a.x) * t, y: a.y + (p.y - a.y) * t, p: a.p + (p.p - a.p) * t, t: (a.t || 0) + ((p.t || 0) - (a.t || 0)) * t }; list.push(q); pos += step(q); }
    s.dist = first ? step(a) : pos - d; s.last = p; if (!list.length) return null;
    const texture = s.tip.length > 1;
    for (const q of list) { q.i = Math.floor(Math.random() * s.tip.length); q.r = texture && b.tip !== 'bristle' ? Math.random() * 6.3 : 0; }
    if (b.tip === 'bristle') for (const q of list) q.i = 0;
    this.sides((g) => {
      for (const q of list) {
        const w = this.width(q); g.globalAlpha = clamp(b.flow * (1 - b.op + b.op * q.p) * (1 - 0.55 * (s.lean || 0) * (q.t || 0)), 0, 1);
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
      const f = (1 - d * d) ** 2 * force * (this.sel ? this.sel.m[(y + y0) * this.w + x + x0] / 255 : 1); if (!f) continue; let sx, sy;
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
    this.entry({ key, r: { x: r.x, y: r.y, w: r.w, h: r.h }, c, n: r.w * r.h });
  }
  entry(e) { e.id = this.sess + ++this.n; if (this.group) e.g = this.group; this.undoL.push(e); this.redoL = []; this.trim(); }
  // Cada etapa é um pedaço de imagem (key, r, c/blob) ou o estado das camadas, quadros, câmera e áudio (meta).
  get steps() { return [...this.undoL, ...this.redoL]; }
  trim() {
    const U = this.undoL, raw = (e) => (e.c ? e.n || 0 : 0), size = (e) => e.blob?.size || e.meta?.length || 0;
    let px = U.reduce((a, e) => a + raw(e), 0), kb = U.reduce((a, e) => a + size(e), 0);
    for (const e of U) { if (px <= 75e6) break; if (e.c && e.blob) { px -= raw(e); e.c = null; } } // já está guardada: sai da memória e volta quando precisar
    while ((U.length > 300 && !(this.group || U[0].g && U[0].g === U.at(-1).g)) || ((px > 75e6 || kb > 150e6) && U.length > 5)) { const e = U.shift(); px -= raw(e); kb -= size(e); }
  }
  metaOf() { const o = {}; for (const k of META) if (this.work[k] !== undefined) o[k] = this.work[k]; return JSON.stringify(o); }
  setMeta(s) {
    const o = JSON.parse(s), lid = this.L?.id, fid = this.work.frames[this.frame]?.id; for (const k of META) if (k in o) this.work[k] = o[k]; else delete this.work[k]; this.base = s;
    const l = this.work.layers.findIndex((L) => L.id === lid), f = this.work.frames.findIndex((x) => x.id === fid); this.layer = l < 0 ? clamp(this.layer, 0, this.work.layers.length - 1) : l; this.frame = f < 0 ? clamp(this.frame, 0, this.work.frames.length - 1) : f;
  }
  // Transforma em etapa do Desfazer o que mudou nas camadas, quadros, câmera ou áudio desde a última vez.
  commit() { const now = this.metaOf(); if (now === this.base) return false; const before = this.base; this.base = now; this.entry({ meta: before }); return true; }
  step(back) {
    return (this.stepping = (this.stepping || Promise.resolve()).then(async () => { const e = await this.doStep(back), L = back ? this.undoL : this.redoL; let n = 0; while (e?.g && L.at(-1)?.g === e.g) { await this.doStep(back); if (++n % 12 === 0) { await this.park(); await this.flush(false); this.evict(); } } return e; }));
  }
  async doStep(back) {
    const from = back ? this.undoL : this.redoL, to = back ? this.redoL : this.undoL, e = from.at(-1); if (!e) return false;
    if (e.meta != null) { from.pop(); to.push({ id: this.sess + ++this.n, meta: this.metaOf(), g: e.g }); this.setMeta(e.meta); return e; }
    await this.load(e.key); const old = e.c || await createImageBitmap(e.blob); if (from.at(-1) !== e) return false; // daqui em diante sem esperas: o salvamento nunca vê a troca pela metade
    from.pop(); const c = this.own(e.key), cur = mk(e.r.w, e.r.h), g = c.getContext('2d'); cur.getContext('2d').drawImage(c, -e.r.x, -e.r.y);
    g.clearRect(e.r.x, e.r.y, e.r.w, e.r.h); g.drawImage(old, e.r.x, e.r.y); to.push({ id: this.sess + ++this.n, key: e.key, r: e.r, n: e.n, c: cur, g: e.g }); this.touch(e.key); return e;
  }
  async park() { for (const e of this.steps) if (e.c) { e.blob ||= await png(e.c); e.c = null; } } // tira as etapas da memória
  undo() { return this.step(true); }
  redo() { return this.step(false); }
  // Traz as etapas guardadas na última vez.
  async loadHistory() {
    let rows; try { rows = await db.range('hist', this.work.id + '/'); } catch (e) { console.warn(e); return; }
    const by = new Map(rows.map((r) => [r.id.slice(this.work.id.length + 1), r])), head = by.get('head'); by.delete('head'); this.savedH = new Set(by.keys()); if (!head) return;
    const near = (l) => { const o = []; for (let i = l.length - 1; i >= 0; i--) { const r = by.get(l[i]); if (!r || (r.meta == null && !r.blob)) break; o.unshift({ id: l[i], meta: r.meta, key: r.key, r: r.r, g: r.g, n: r.r ? r.r.w * r.r.h : 0, blob: r.blob, saved: true }); } return o; };
    this.undoL = near(head.undo); this.redoL = near(head.redo); if (head.base !== this.base) { this.undoL.push({ id: this.sess + ++this.n, meta: head.base }); this.redoL = []; } // o trabalho mudou por fora deste editor
  }

  // ---------- balde: lê o que está visível e pinta na camada atual ----------
  fill(px, py, color, tol = 40, grow = 2) {
    const W = this.w, H = this.h, x0 = Math.floor(px), y0 = Math.floor(py); if (x0 < 0 || y0 < 0 || x0 >= W || y0 >= H) return;
    const seen = region(this.read(0, 0, W, H), W, H, x0, y0, tol);
    const m = mk(W, H), mg = m.getContext('2d'), im = mg.createImageData(W, H), d = new Uint32Array(im.data.buffer), v = (255 << 24 | parseInt(color.slice(5, 7), 16) << 16 | parseInt(color.slice(3, 5), 16) << 8 | parseInt(color.slice(1, 3), 16)) >>> 0;
    for (let i = 0; i < seen.length; i++) if (seen[i]) d[i] = v;
    mg.putImageData(im, 0, 0);
    const n = mk(W, H), ng = n.getContext('2d'); for (let a = 0; a < (grow ? 8 : 0); a++) ng.drawImage(m, Math.round(Math.cos(a * Math.PI / 4) * grow), Math.round(Math.sin(a * Math.PI / 4) * grow)); // entra por baixo do traço
    ng.drawImage(m, 0, 0); if (this.sel) { ng.globalCompositeOperation = 'destination-in'; ng.drawImage(this.sel.c, 0, 0); }
    const key = this.key(), g = this.own(key).getContext('2d'); this.push(key); g.globalCompositeOperation = this.alphaLock ? 'source-atop' : 'source-over'; g.drawImage(n, 0, 0); g.globalCompositeOperation = 'source-over'; this.refresh(); this.touch(key);
  }
  // Lê uma cópia: ler direto da composição faz o navegador tirá-la da placa de vídeo, e o traço fica lento.
  read(x, y, w, h) { const c = mk(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(this.comp, -x, -y); return g.getImageData(0, 0, w, h).data; }
  pick(x, y) {
    const d = this.read(clamp(x, 0, this.w - 1), clamp(y, 0, this.h - 1), 1, 1); if (d[3] < 10) return this.work.paper === 'none' ? null : this.work.paper;
    const p = this.work.paper === 'none' ? [255, 255, 255] : [1, 3, 5].map((i) => parseInt(this.work.paper.slice(i, i + 2), 16)), a = d[3] / 255;
    return '#' + [0, 1, 2].map((i) => Math.round(d[i] * a + p[i] * (1 - a)).toString(16).padStart(2, '0')).join('');
  }

  // ---------- seleção: limita pincel, balde, caneta mágica, mover e ajustes ----------
  setSel(m) { // m: um byte por pixel, ou null. c: a máscara; o: véu que mostra o que ficou de fora
    if (!m) { this.sel = null; return; } const c = mk(this.w, this.h), o = mk(this.w, this.h), W = this.w, a = new ImageData(W, this.h), b = new ImageData(W, this.h), A = new Uint32Array(a.data.buffer), B = new Uint32Array(b.data.buffer);
    for (let i = 0; i < m.length; i++) { const v = m[i]; A[i] = v << 24; const x = i % W, edge = v > 127 && (x === 0 || x === W - 1 || m[i - 1] <= 127 || m[i + 1] <= 127 || !(m[i - W] > 127) || !(m[i + W] > 127)); B[i] = edge ? 0xffd07f2f : ((255 - v) * 0.3) << 24 | 0x331d22; }
    c.getContext('2d').putImageData(a, 0, 0); o.getContext('2d').putImageData(b, 0, 0); this.sel = { m, c, o };
  }

  // ---------- transformar: levanta a camada (ou o laço) e solta no lugar novo ----------
  lift(poly) {
    const key = this.key(), src = this.peek(key); if (!src) return false;
    const cut = mk(this.w, this.h), cg = cut.getContext('2d'); cg.drawImage(src, 0, 0);
    if (poly) { const path = new Path2D(); poly.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y))); path.closePath(); cg.globalCompositeOperation = 'destination-in'; cg.fill(path); this.rest = mk(this.w, this.h); const g = this.rest.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-out'; g.fill(path); } else if (this.sel) { cg.globalCompositeOperation = 'destination-in'; cg.drawImage(this.sel.c, 0, 0); this.rest = mk(this.w, this.h); const g = this.rest.getContext('2d'); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'destination-out'; g.drawImage(this.sel.c, 0, 0); } else this.rest = null;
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
  async calm() { while (this.live || this.liq) await new Promise((r) => setTimeout(r, 120)); } // nunca salva no meio de um traço
  async flush(thumb = true) {
    while (this.saving) await this.saving.catch(() => {}); // um salvamento de cada vez
    this.saving = this.write(thumb); try { await this.saving; } finally { this.saving = null; }
  }
  // Desenhos, estrutura e histórico vão juntos numa transação: depois de uma queda, o Desfazer combina com o que está na folha.
  async write(thumb) {
    const dirty = () => [...this.mem].filter(([, m]) => m.v !== m.saved), W = this.work, pre = W.id + '/';
    for (let i = 0; i < 400; i++) { // adianta um por um o que for muito, para não pesar a memória
      const e = this.steps.find((x) => x.c && !x.blob), d = dirty().filter(([, m]) => m.enc?.v !== m.v); if (!e && d.length < 3) break; await this.calm();
      if (e) e.blob = await png(e.c); else { const m = d[0][1], v = m.v, blob = await png(m.c); m.enc = { v, blob }; }
    }
    await this.calm(); // retrato do momento: daqui até o Promise.all nada espera
    const cells = dirty().map(([k, m]) => ({ k, m, v: m.v, p: m.enc?.v === m.v ? m.enc.blob : png(m.c) })), news = this.steps.filter((e) => !e.saved).map((e) => ({ e, p: e.meta != null ? null : e.blob || png(e.c) }));
    for (const c of cells) W.cells[c.k] = 1; W.updated = Date.now(); const work = JSON.parse(JSON.stringify(W)), ids = new Set(this.steps.map((e) => e.id)), head = { id: pre + 'head', undo: this.undoL.map((e) => e.id), redo: this.redoL.map((e) => e.id), base: this.metaOf() };
    if (head.base !== this.base) { head.base = this.base; Object.assign(work, JSON.parse(this.base)); } // mudança ainda no meio do gesto: entra no próximo salvamento
    await Promise.all([...cells, ...news].map(async (x) => { x.blob = await x.p; }));
    const hist = news.map(({ e, blob }) => (e.meta != null ? { id: pre + e.id, meta: e.meta, g: e.g } : { id: pre + e.id, key: e.key, r: e.r, g: e.g, blob }));
    await db.putAll({ cells: cells.map((c) => ({ id: pre + c.k, work: W.id, blob: c.blob })), works: [work], hist: [...hist, head] }, { hist: [...this.savedH].filter((i) => !ids.has(i)).map((i) => pre + i) });
    for (const c of cells) { c.m.saved = c.v; c.m.enc = null; } for (const { e, blob } of news) { e.saved = true; if (blob) e.blob = blob; } this.savedH = ids; this.trim();
    await this.calm(); if (thumb) { const c = await this.render(0, { w: Math.min(360, 360 * this.w / this.h), out: true }); W.thumb = c.toDataURL('image/jpeg', 0.82); const now = await db.get('works', W.id); if (now) await db.put('works', { ...now, thumb: W.thumb }); }
    this.evict();
  }
  // Apaga do tablet o que sobrou de camadas, quadros e áudios excluídos que o Desfazer também não usa mais.
  async purge() {
    const metas = [this.base, ...this.steps.filter((e) => e.meta != null).map((e) => e.meta)], ok = new Set(this.steps.map((e) => e.key).filter(Boolean));
    for (const s of metas) { const o = JSON.parse(s), w = { type: this.work.type }; o.layers.forEach((L) => o.frames.forEach((f) => { ok.add(keyOf(w, f, L)); ok.add('fixo.' + L.id); ok.add(f.id + '.' + L.id); })); for (const L of o.layers) if (L.mask) ok.add('fixo.' + L.mask); }
    const cells = Object.keys(this.work.cells).filter((k) => !ok.has(k)), media = (this.work.media || []).filter((m) => !metas.some((s) => s.includes('"' + m + '"')));
    if (cells.length || media.length) { for (const k of cells) delete this.work.cells[k]; if (media.length) this.work.media = this.work.media.filter((m) => !media.includes(m)); await db.putAll({ works: [this.work] }, { cells: cells.map((k) => this.work.id + '/' + k), media }); }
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
  await db.delRange('hist', work.id + '/'); // as etapas guardadas são do tamanho antigo
  await db.putAll({ cells: out, works: [{ ...work, w, h, updated: Date.now() }] }); // tudo de uma vez: ou muda inteiro, ou nada muda
}
export async function deleteWork(w) { await db.delRange('hist', 'ver/' + w.id + '/'); for (const k of Object.keys(w.cells)) await db.del('cells', w.id + '/' + k); for (const m of w.media || []) await db.del('media', m); await db.delRange('hist', w.id + '/'); await db.del('works', w.id); }

function box(xs, ys, m) { const x = Math.min(...xs) - m, y = Math.min(...ys) - m; return { x, y, w: Math.max(...xs) + m - x, h: Math.max(...ys) + m - y }; }
function union(a, b) { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }; }
function bounds(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (d[i] > 2) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
