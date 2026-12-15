// Personagem própria: desenhada em camadas no canvas, com profundidade (2.5D) e física no cabelo.
// Cada camada pode ser a versão pronta (vetor) ou um desenho/PNG feito pela usuária.
import { drawPart, scaleAt } from './parts.js';

export const W = 1000, H = 1500;

export const SLOTS = [
  { id: 'hairBack', name: 'Cabelo de trás' },
  { id: 'body', name: 'Corpo e roupa' },
  { id: 'head', name: 'Cabeça' },
  { id: 'mouth', name: 'Boca fechada' },
  { id: 'mouthOpen', name: 'Boca aberta' },
  { id: 'eyes', name: 'Olhos abertos' },
  { id: 'eyesClosed', name: 'Olhos fechados' },
  { id: 'brows', name: 'Sobrancelhas' },
  { id: 'hairFront', name: 'Franja' },
  { id: 'extra', name: 'Acessórios' },
];

export const OPTIONS = {
  hairFront: [['reta', 'Reta'], ['lado', 'De lado'], ['cortina', 'Cortina'], ['pontas', 'Pontas'], ['nenhum', 'Sem franja']],
  hairBack: [['longo', 'Longo'], ['ondulado', 'Ondulado'], ['curto', 'Curto'], ['marias', 'Maria-chiquinha'], ['rabo', 'Rabo de cavalo'], ['nenhum', 'Nenhum']],
  eyes: [['redondo', 'Redondos'], ['gatinho', 'Gatinho'], ['gentil', 'Gentis']],
  outfit: [['marinheiro', 'Marinheiro'], ['moletom', 'Moletom'], ['camiseta', 'Camiseta'], ['vestido', 'Vestido'], ['jaqueta', 'Jaqueta']],
  acc: [['gato', 'Orelhas de gato'], ['coelho', 'Orelhas de coelho'], ['chifres', 'Chifrinhos'], ['laco', 'Laço'], ['flor', 'Flor'], ['coroa', 'Coroa'], ['aureola', 'Auréola'], ['fones', 'Fones'], ['oculos', 'Óculos'], ['sardas', 'Sardas']],
};

export const COLORS = {
  skin: ['#ffe9dc', '#fddcc6', '#f3c5a3', '#dba07a', '#b87850', '#8a5436', '#5f3926', '#cfe3f5', '#d9f0d0'],
  hair: ['#2b2631', '#5b3a2c', '#a8683a', '#f0c568', '#f4efe8', '#e2566b', '#f59bb6', '#ff9b54', '#6ec5b0', '#5b9be0', '#8f7ad6', '#9aa3b5'],
  eye: ['#5a3a28', '#2f7fd0', '#2ba084', '#8a55c8', '#d9435f', '#e0932a', '#5d6b80', '#e56fae'],
  outfit: ['#2f4674', '#e2566b', '#f7c948', '#57b894', '#8f7ad6', '#ffffff', '#33303f', '#f59bb6', '#ff9b54'],
  accent: ['#e2566b', '#f7c948', '#ffffff', '#33303f', '#57b894', '#5b9be0', '#f59bb6', '#8f7ad6'],
};

export const DEFAULT_CONFIG = {
  skin: '#fddcc6', hair: '#f59bb6', tips: '', eye: '#2f7fd0', outfitColor: '#2f4674', accent: '#e2566b',
  hairFront: 'reta', hairBack: 'marias', eyes: 'redondo', outfit: 'marinheiro', acc: ['laco'],
};

export const PRESETS = [
  { name: 'Sakura', config: { ...DEFAULT_CONFIG } },
  { name: 'Luna', config: { ...DEFAULT_CONFIG, skin: '#ffe9dc', hair: '#2b2631', tips: '#8f7ad6', eye: '#8a55c8', hairFront: 'lado', hairBack: 'longo', eyes: 'gatinho', outfit: 'moletom', outfitColor: '#33303f', accent: '#8f7ad6', acc: ['gato'] } },
  { name: 'Sol', config: { ...DEFAULT_CONFIG, skin: '#b87850', hair: '#5b3a2c', tips: '#ff9b54', eye: '#e0932a', hairFront: 'cortina', hairBack: 'ondulado', eyes: 'gentil', outfit: 'vestido', outfitColor: '#f7c948', accent: '#ffffff', acc: ['flor', 'sardas'] } },
  { name: 'Kai', config: { ...DEFAULT_CONFIG, hair: '#5b9be0', eye: '#2ba084', hairFront: 'pontas', hairBack: 'curto', outfit: 'jaqueta', outfitColor: '#e2566b', accent: '#ffffff', acc: ['fones'] } },
];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
export function randomConfig() {
  const acc = [];
  if (Math.random() < 0.8) acc.push(pick(['gato', 'coelho', 'chifres', 'laco', 'flor', 'coroa', 'aureola', 'fones']));
  if (Math.random() < 0.2) acc.push('oculos');
  if (Math.random() < 0.15) acc.push('sardas');
  return {
    skin: pick(COLORS.skin.slice(0, 7)), hair: pick(COLORS.hair), tips: Math.random() < 0.4 ? pick(COLORS.hair) : '',
    eye: pick(COLORS.eye), outfitColor: pick(COLORS.outfit), accent: pick(COLORS.accent),
    hairFront: pick(OPTIONS.hairFront.slice(0, 4))[0], hairBack: pick(OPTIONS.hairBack.slice(0, 5))[0],
    eyes: pick(OPTIONS.eyes)[0], outfit: pick(OPTIONS.outfit)[0], acc,
  };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEPTH = { hairBack: -16, body: 0, head: 5, mouth: 30, mouthOpen: 30, eyes: 27, eyesClosed: 27, brows: 28, hairFront: 17, extra: 13 };

class Spring {
  constructor(k, d) { this.k = k; this.d = d; this.x = 0; this.v = 0; }
  step(target, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((target - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; }
    return this.x;
  }
}

export const NEUTRAL = { yaw: 0, pitch: 0, roll: 0, x: 0, y: 0, eyeL: 1, eyeR: 1, mouth: 0, smile: 0.35, browL: 0, browR: 0, gazeX: 0, gazeY: 0, emotion: null, emo: 0 };

export class Character {
  constructor(rec) {
    this.rec = rec;
    this.images = {};
    this.boxes = {};
    this.p = { ...NEUTRAL };
    this.front = new Spring(120, 9);
    this.back = new Spring(55, 5.5);
    this.bob = new Spring(90, 8);
    this.time = 0;
    this.yawN = 0; this.pitchN = 0;
    this.lastX = 0; this.lastY = 0;
  }
  get cfg() { return this.rec.config; }

  async load() {
    for (const s of SLOTS) {
      const blob = this.rec.layers?.[s.id];
      if (blob) this.setLayer(s.id, await createImageBitmap(blob));
    }
    return this;
  }

  // Recebe imagem/canvas na proporção W x H, ou null para voltar à versão pronta.
  setLayer(slot, img) {
    if (!img) { delete this.images[slot]; delete this.boxes[slot]; return; }
    this.images[slot] = img;
    this.boxes[slot] = [contentBox(img, 0, 500), contentBox(img, 500, 1000)];
  }

  vector(slot) { return this.rec.base !== false && !this.rec.hidden?.[slot] && !this.images[slot]; }
  bitmap(slot) { return this.rec.hidden?.[slot] ? null : this.images[slot]; }

  update(dt, pose) {
    this.time += dt;
    this.p = { ...NEUTRAL, ...pose };
    const p = this.p, t = Math.max(dt, 0.004);
    const hx = p.yaw * 1.6 + p.roll * 2.2 + p.x * 40, hy = p.pitch - p.y * 30;
    const vx = clamp((hx - this.lastX) / t, -400, 400), vy = clamp((hy - this.lastY) / t, -300, 300);
    this.lastX = hx; this.lastY = hy;
    const wind = Math.sin(this.time * 1.3) * 2.5 + Math.sin(this.time * 2.1) * 1.2;
    // O cabelo fica para trás quando a cabeça anda e "cai" quando ela inclina.
    this.front.step(-vx * 0.1 - p.roll * 0.45 + wind * 0.5, dt);
    this.back.step(-vx * 0.22 - p.roll * 1.1 + wind, dt);
    this.bob.step(vy * 0.1, dt);
  }

  // Desenha no espaço 1000 x 1500.
  draw(ctx) {
    const p = this.p, breath = Math.sin(this.time * 1.9);
    const yaw = this.yawN = clamp(p.yaw / 30, -1.35, 1.35);
    const pitch = this.pitchN = clamp(p.pitch / 28, -1.1, 1.1);

    const rot = (deg, x, y) => { ctx.translate(x, y); ctx.rotate(deg * Math.PI / 180); ctx.translate(-x, -y); };
    const bodyT = () => {
      ctx.translate(p.x * 34, breath * 2.5);
      rot(p.roll * 0.14 + p.x * 3 + p.yaw * 0.03, 500, 1500);
    };
    const layer = (slot, fn) => {
      ctx.save(); bodyT();
      if (slot !== 'body') {
        const d = DEPTH[slot];
        ctx.translate(yaw * 7, breath * 1.6 - pitch * 5);
        rot(p.roll * 0.72, 500, 770);
        ctx.translate(yaw * d, -pitch * d * 0.85);
      }
      fn(); ctx.restore();
    };
    const part = (name, slot) => layer(slot, () => drawPart[name](ctx, this));
    const slot = (id, sway = 0) => {
      if (this.vector(id)) return part(id, id);
      const img = this.bitmap(id);
      if (img) layer(id, () => {
        if (sway) ctx.transform(1, 0, sway / 900, 1, -sway / 900 * 380, 0);
        ctx.drawImage(img, 0, 0, W, H);
      });
    };

    const acc = this.acc = this.vector('extra') ? this.cfg.acc || [] : [];
    if (acc.includes('aureola')) part('halo', 'extra');
    slot('hairBack', this.back.x);
    slot('body');
    slot('head');
    if (acc.includes('sardas')) part('freckles', 'eyes');
    if (['vergonha', 'amor', 'feliz'].includes(p.emotion)) layer('eyes', () => drawPart.blush(ctx, p.emo * (p.emotion === 'vergonha' ? 1 : 0.6)));
    this.drawMouth(ctx, layer);
    this.drawEyes(ctx, layer);
    if (this.bitmap('brows')) layer('brows', () => ctx.drawImage(this.images.brows, 0, -(p.browL + p.browR) * 9, W, H));
    if (acc.includes('oculos')) part('glasses', 'eyes');
    if (acc.length) part('ears', 'extra');
    slot('hairFront', this.front.x);
    if (this.vector('brows')) part('brows', 'brows'); // por cima da franja, como nos animes, para a expressão aparecer
    slot('extra');
    if (p.emotion === 'triste' && p.emo > 0.3) part('tears', 'eyes');
  }

  drawMouth(ctx, layer) {
    const p = this.p, open = this.bitmap('mouthOpen'), closed = this.bitmap('mouth'), vec = this.vector('mouth');
    if (!open && !closed && !vec) return;
    layer('mouth', () => {
      if (open && (p.mouth > 0.12 || (!closed && !vec))) {
        const b = union(this.boxes.mouthOpen);
        scaleAt(ctx, b.cx, b.y0, 1 + p.smile * 0.06, closed || vec ? 0.45 + p.mouth * 0.65 : Math.max(0.12, p.mouth));
        ctx.drawImage(open, 0, 0, W, H);
      } else if (closed) {
        const b = union(this.boxes.mouth);
        if (!open) scaleAt(ctx, b.cx, b.y0, 1, 1 + p.mouth * 1.6);
        ctx.drawImage(closed, 0, 0, W, H);
      } else drawPart.mouth(ctx, this);
    });
  }

  drawEyes(ctx, layer) {
    const p = this.p, open = this.bitmap('eyes'), closed = this.bitmap('eyesClosed'), vec = this.vector('eyes');
    for (const side of [0, 1]) {
      const s = side ? 1 : -1;
      let o = side ? p.eyeR : p.eyeL;
      if (p.emotion === 'piscadinha' && side) o *= 1 - p.emo;
      const shut = o < 0.28 || (p.emotion === 'feliz' && p.emo > 0.5);
      layer('eyes', () => {
        scaleAt(ctx, 500 + s * 96, 560, 1 - 0.26 * Math.max(0, this.yawN * s), 1); // o olho do lado de lá fica mais estreito
        const half = (img) => ctx.drawImage(img, side * img.width / 2, 0, img.width / 2, img.height, side * 500, 0, 500, H);
        if (closed && shut) half(closed);
        else if (open) {
          const b = this.boxes.eyes[side];
          if (!closed) scaleAt(ctx, b.cx, b.cy + (b.y1 - b.y0) * 0.2, 1, Math.max(0.06, o));
          ctx.translate(p.gazeX * 4, -p.gazeY * 3);
          half(open);
        } else if (vec) { ctx.translate(500 + s * 96, 560); ctx.scale(s, 1); drawPart.eye(ctx, this, s, o); }
      });
    }
  }
}

function union([a, b]) {
  const l = [a, b].filter((v) => !v.empty);
  if (!l.length) return a;
  const x0 = Math.min(...l.map((v) => v.x0)), x1 = Math.max(...l.map((v) => v.x1)), y0 = Math.min(...l.map((v) => v.y0)), y1 = Math.max(...l.map((v) => v.y1));
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

// Caixa do que foi desenhado numa metade da camada (para saber onde fica cada olho/boca).
function contentBox(img, xa, xb) {
  const k = 5, w = (xb - xa) / k, h = H / k;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, xa / W * img.width, 0, (xb - xa) / W * img.width, img.height, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 30) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return { empty: true, x0: xa, x1: xb, y0: 560, y1: 560, cx: (xa + xb) / 2, cy: 560 };
  const r = { x0: xa + x0 * k, x1: xa + (x1 + 1) * k, y0: y0 * k, y1: (y1 + 1) * k };
  return { ...r, cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2 };
}

// Retrato parado, para miniaturas.
export function portrait(ch, size = 160, crop = [170, 110, 660]) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), k = size / crop[2];
  g.scale(k, k); g.translate(-crop[0], -crop[1]);
  const keep = ch.p; ch.p = { ...NEUTRAL }; ch.draw(g); ch.p = keep;
  return c;
}
