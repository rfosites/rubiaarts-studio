// Palco: fundos (cores, cenários animados, foto) e figurinhas de reação que flutuam.
import { heartPath } from './parts.js';
import { W, H } from './character.js';

export const SCENES = [['sakura', 'Sakura'], ['noite', 'Noite estrelada'], ['quarto', 'Quarto'], ['praia', 'Praia'], ['manga', 'Mangá'], ['coracoes', 'Corações']];
export const BG_COLORS = ['#00ff00', '#0047ff', '#ff00ff', '#ffffff', '#221d33', '#ffd1dc', '#bfe8ff', '#ffe9a8'];
export const FORMATS = { '9:16': [9, 16], '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5] };

export function sizeFor(format, quality) {
  const [a, b] = FORMATS[format] || FORMATS['9:16'], short = quality === 'alta' ? 1080 : 720, k = short / Math.min(a, b);
  return [Math.round(a * k / 2) * 2, Math.round(b * k / 2) * 2];
}

// Números "aleatórios" fixos, para as estrelas e pétalas não pularem a cada quadro.
const rnd = (i, s = 1) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

function gradient(g, w, h, stops) {
  const l = g.createLinearGradient(0, 0, 0, h);
  stops.forEach(([o, c]) => l.addColorStop(o, c));
  g.fillStyle = l; g.fillRect(0, 0, w, h);
}

// Parte parada de cada cenário (desenhada uma vez e guardada).
const still = {
  sakura(g, w, h) {
    gradient(g, w, h, [[0, '#bfe6f7'], [0.6, '#fdeef0'], [1, '#f9cfd8']]);
    const u = Math.min(w, h);
    g.fillStyle = '#a9d8b8'; g.beginPath(); g.moveTo(0, h * 0.82); g.quadraticCurveTo(w * 0.3, h * 0.72, w * 0.62, h * 0.8); g.quadraticCurveTo(w * 0.85, h * 0.85, w, h * 0.78); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.strokeStyle = '#7b5158'; g.lineCap = 'round';
    for (const [x0, y0, x1, y1, x2, y2, l] of [[-0.05, 0.02, 0.2, 0.1, 0.46, 0.06, 0.035], [0.12, 0.07, 0.2, 0.15, 0.24, 0.22, 0.018], [1.05, 0.1, 0.9, 0.12, 0.7, 0.04, 0.03]]) {
      g.lineWidth = l * u; g.beginPath(); g.moveTo(x0 * w, y0 * h); g.quadraticCurveTo(x1 * w, y1 * h, x2 * w, y2 * h); g.stroke();
    }
    for (let i = 0; i < 90; i++) {
      const left = i % 3, x = left ? rnd(i) * 0.5 - 0.03 : 0.68 + rnd(i) * 0.36, y = rnd(i, 2) * (left ? 0.2 : 0.15) * (left ? 1.1 - x : 1);
      g.fillStyle = ['#ffc1d1', '#ffd7e0', '#f9a8bd'][i % 3]; g.beginPath(); g.arc(x * w, y * h, u * (0.025 + rnd(i, 3) * 0.035), 0, 7); g.fill();
    }
  },
  noite(g, w, h) {
    gradient(g, w, h, [[0, '#161a3f'], [0.6, '#3a3674'], [1, '#8a5a94']]);
    const u = Math.min(w, h), x = w * 0.8, y = h * 0.14;
    g.fillStyle = 'rgba(255,240,190,.12)'; g.beginPath(); g.arc(x, y, u * 0.2, 0, 7); g.fill();
    g.fillStyle = '#fff0c2'; g.beginPath(); g.arc(x, y, u * 0.1, 0.65, 4.3); g.quadraticCurveTo(x + u * 0.01, y + u * 0.01, x + u * 0.08, y + u * 0.06); g.fill();
    g.fillStyle = '#1d1a3c';
    for (let i = 0; i < 14; i++) { const bw = w / 12, bh = h * (0.08 + rnd(i, 5) * 0.13); g.fillRect(i * w / 13 - bw * 0.2, h - bh, bw, bh); }
    g.fillStyle = '#ffd98a'; for (let i = 0; i < 60; i++) if (rnd(i, 8) > 0.35) g.fillRect(rnd(i, 6) * w, h * (0.93 + rnd(i, 7) * 0.06), u * 0.008, u * 0.011);
  },
  quarto(g, w, h) {
    const u = Math.min(w, h), fl = h * 0.84;
    g.fillStyle = '#cfe0f2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c2d5ea'; for (let x = 0; x < w; x += u * 0.14) g.fillRect(x, 0, u * 0.07, fl);
    g.fillStyle = '#c99a78'; g.fillRect(0, fl, w, h - fl); g.fillStyle = '#fff'; g.fillRect(0, fl - u * 0.025, w, u * 0.03);
    const wx = w * 0.05, wy = h * 0.09, ww = u * 0.36, wh = u * 0.42; // janela
    g.fillStyle = '#fff'; g.fillRect(wx - u * 0.02, wy - u * 0.02, ww + u * 0.04, wh + u * 0.04);
    const s = g.createLinearGradient(0, wy, 0, wy + wh); s.addColorStop(0, '#7fc4ee'); s.addColorStop(1, '#ffe1c9'); g.fillStyle = s; g.fillRect(wx, wy, ww, wh);
    g.fillStyle = '#fff'; g.fillRect(wx + ww / 2 - u * 0.008, wy, u * 0.016, wh); g.fillRect(wx, wy + wh / 2, ww, u * 0.016);
    const sx = w - u * 0.36, sy = h * 0.2; // prateleira
    g.fillStyle = '#a9744f'; g.fillRect(sx, sy, u * 0.33, u * 0.022);
    ['#e2566b', '#f7c948', '#57b894', '#8f7ad6', '#ff9b54', '#5b9be0'].forEach((c, i) => { const bh = u * (0.09 + rnd(i, 4) * 0.05); g.fillStyle = c; g.fillRect(sx + u * (0.02 + i * 0.031), sy - bh, u * 0.027, bh); });
    g.fillStyle = '#57b894'; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(sx + u * 0.275, sy - u * 0.075, u * 0.012, u * 0.05, (i - 2) * 0.45, 0, 7); g.fill(); }
    g.fillStyle = '#e2866b'; g.fillRect(sx + u * 0.25, sy - u * 0.045, u * 0.05, u * 0.045);
    g.strokeStyle = '#8a9bb5'; g.lineWidth = u * 0.005; g.beginPath(); g.moveTo(0, h * 0.02); for (let i = 0; i < 4; i++) g.quadraticCurveTo(w * (i + 0.5) / 4, h * 0.07, w * (i + 1) / 4, h * 0.02); g.stroke();
  },
  praia(g, w, h) {
    gradient(g, w, h, [[0, '#4fb3e8'], [0.55, '#bfeaf5'], [0.551, '#2b9fc4'], [0.78, '#6fd3d6'], [0.781, '#f7e0ae'], [1, '#eac888']]);
    const u = Math.min(w, h);
    g.fillStyle = 'rgba(255,245,200,.35)'; g.beginPath(); g.arc(w * 0.82, h * 0.12, u * 0.14, 0, 7); g.fill();
    g.fillStyle = '#fff3b8'; g.beginPath(); g.arc(w * 0.82, h * 0.12, u * 0.085, 0, 7); g.fill();
    g.strokeStyle = '#8a5c3c'; g.lineWidth = u * 0.035; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.02, h * 0.85); g.quadraticCurveTo(w * 0.02, h * 0.45, w * 0.15, h * 0.2); g.stroke();
    g.strokeStyle = '#2f9a6a'; for (const a of [-2.9, -2.3, -1.2, -0.5, 0.1, 0.6]) { g.lineWidth = u * 0.03; g.beginPath(); g.moveTo(w * 0.15, h * 0.2); g.quadraticCurveTo(w * 0.15 + Math.cos(a) * u * 0.15, h * 0.2 + Math.sin(a) * u * 0.15 - u * 0.04, w * 0.15 + Math.cos(a) * u * 0.27, h * 0.2 + Math.sin(a) * u * 0.2 + u * 0.07); g.stroke(); }
  },
  manga(g, w, h) {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    const r = Math.hypot(w, h), cx = w / 2, cy = h * 0.4; g.fillStyle = '#221d33';
    for (let i = 0; i < 130; i++) {
      const a = (i + rnd(i)) / 130 * Math.PI * 2, d = 0.003 + rnd(i, 2) * 0.013, in_ = Math.min(w, h) * (0.5 + rnd(i, 3) * 0.28);
      g.beginPath(); g.moveTo(cx + Math.cos(a) * in_, cy + Math.sin(a) * in_ * 1.1); g.lineTo(cx + Math.cos(a - d) * r, cy + Math.sin(a - d) * r); g.lineTo(cx + Math.cos(a + d) * r, cy + Math.sin(a + d) * r); g.fill();
    }
  },
  coracoes(g, w, h) { gradient(g, w, h, [[0, '#ffd3dc'], [1, '#ff9fb5']]); },
};

const moving = {
  sakura(g, w, h, t) {
    const u = Math.min(w, h);
    for (let i = 0; i < 26; i++) {
      const sp = 0.04 + rnd(i) * 0.05, y = ((rnd(i, 2) + t * sp) % 1.1) - 0.05, x = ((rnd(i, 3) + t * 0.02 + Math.sin(t * 0.8 + i) * 0.03) % 1.1) - 0.05;
      g.save(); g.translate(x * w, y * h); g.rotate(t * (0.5 + rnd(i, 4)) + i); g.scale(1, 0.5 + Math.sin(t * 1.5 + i) * 0.35);
      g.fillStyle = i % 2 ? '#ffb3c6' : '#ffd0db'; const s = u * (0.012 + rnd(i, 5) * 0.01);
      g.beginPath(); g.moveTo(0, -s); g.bezierCurveTo(s * 1.2, -s, s, s * 0.8, 0, s * 1.2); g.bezierCurveTo(-s, s * 0.8, -s * 1.2, -s, 0, -s); g.fill(); g.restore();
    }
  },
  noite(g, w, h, t) {
    const u = Math.min(w, h); g.fillStyle = '#fff';
    for (let i = 0; i < 80; i++) {
      g.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(t * (0.4 + rnd(i, 4)) + i)); const s = u * (0.0015 + rnd(i, 3) * 0.003);
      g.beginPath(); g.arc(rnd(i) * w, rnd(i, 2) * h * 0.75, s, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    const k = (t % 7) / 0.9; if (k < 1) { g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = u * 0.004; const x = w * (0.1 + k * 0.5), y = h * (0.05 + k * 0.16); g.beginPath(); g.moveTo(x, y); g.lineTo(x - w * 0.1, y - h * 0.032); g.stroke(); }
  },
  quarto(g, w, h, t) {
    const u = Math.min(w, h), cols = ['#ffd23f', '#ff8fa3', '#8fe0c8', '#9fc4ff'];
    for (let i = 0; i < 16; i++) {
      const s = (i + 0.5) / 4, k = s % 1, y = h * (0.02 + 0.1 * k * (1 - k)) + u * 0.012;
      g.fillStyle = cols[i % 4]; g.globalAlpha = 0.3 * (0.6 + 0.4 * Math.sin(t * 2 + i)); g.beginPath(); g.arc(s / 4 * w, y, u * 0.022, 0, 7); g.fill();
      g.globalAlpha = 1; g.beginPath(); g.arc(s / 4 * w, y, u * 0.009, 0, 7); g.fill();
    }
  },
  praia(g, w, h, t) {
    g.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 4; i++) {
      const u = Math.min(w, h), x = ((rnd(i, 2) + t * 0.006) % 1.4 - 0.2) * w, y = h * (0.08 + i * 0.08), s = u * (0.05 + rnd(i) * 0.03);
      g.beginPath(); g.arc(x, y, s, 0, 7); g.arc(x + s * 1.1, y - s * 0.3, s * 1.2, 0, 7); g.arc(x + s * 2.3, y, s * 0.9, 0, 7); g.fill();
    }
    const y = h * (0.775 + Math.sin(t * 0.9) * 0.008); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 12; x++) g.lineTo(x / 12 * w, y + Math.sin(x * 1.7 + t) * h * 0.004); g.lineTo(w, y + h * 0.012); g.lineTo(0, y + h * 0.012); g.fill();
  },
  coracoes(g, w, h, t) {
    const u = Math.min(w, h);
    for (let i = 0; i < 22; i++) {
      const y = 1.1 - ((rnd(i, 2) + t * (0.03 + rnd(i) * 0.04)) % 1.2), x = rnd(i, 3) + Math.sin(t * 0.7 + i) * 0.02;
      heartPath(g, x * w, y * h, u * (0.018 + rnd(i, 4) * 0.035)); g.fillStyle = i % 2 ? 'rgba(255,255,255,.55)' : 'rgba(240,90,130,.4)'; g.fill();
    }
  },
};

let cache = { key: '', c: null };
export function drawBackground(g, w, h, bg, t, photo) {
  if (bg.type === 'none') { g.clearRect(0, 0, w, h); return; }
  if (bg.type === 'photo' && photo) {
    const k = Math.max(w / photo.width, h / photo.height);
    g.drawImage(photo, (w - photo.width * k) / 2, (h - photo.height * k) / 2, photo.width * k, photo.height * k); return;
  }
  if (bg.type === 'color') { g.fillStyle = bg.value; g.fillRect(0, 0, w, h); return; }
  const name = still[bg.value] ? bg.value : 'sakura', key = name + w + 'x' + h;
  if (cache.key !== key) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; still[name](c.getContext('2d'), w, h); cache = { key, c };
  }
  g.drawImage(cache.c, 0, 0); moving[name]?.(g, w, h, t);
}

export function sceneThumb(name) {
  const c = document.createElement('canvas'); c.width = c.height = 150;
  const g = c.getContext('2d'); still[name](g, 150, 150); moving[name]?.(g, 150, 150, 3); return c;
}

export function drawCharacter(g, w, h, ch, t) {
  const k = Math.min(w / 900, h / 1150) * t.scale;
  g.save();
  g.translate(w / 2 + t.x * w - W / 2 * k, Math.max(h - (H - 45) * k, h * 0.02 - 60 * k) + t.y * h);
  g.scale(k, k); ch.draw(g); g.restore();
}

// ---------- figurinhas ----------
const KIND = { feliz: 'star', amor: 'heart', brava: 'anger', triste: 'drop', surpresa: 'bang', vergonha: 'heart', piscadinha: 'star' };
let parts = [];
export function burst(emotion) {
  const kind = KIND[emotion]; if (!kind) return;
  const n = kind === 'anger' || kind === 'bang' ? 3 : 12;
  for (let i = 0; i < n; i++) parts.push({ kind, x: 0.5 + (Math.random() - 0.5) * 0.75, y: 0.5 + Math.random() * 0.25, vx: (Math.random() - 0.5) * 0.12, vy: -(0.12 + Math.random() * 0.22), s: 0.028 + Math.random() * 0.035, t: -i * 0.06, life: 1.6 + Math.random() * 0.7, r: (Math.random() - 0.5) * 0.7 });
}
export function drawParticles(g, w, h, dt) {
  const u = Math.min(w, h);
  parts = parts.filter((p) => (p.t += dt) < p.life);
  for (const p of parts) {
    if (p.t < 0) continue;
    const grow = Math.min(1, p.t * 6), a = Math.min(1, (p.life - p.t) * 2.5), s = p.s * u * grow * (p.kind === 'anger' || p.kind === 'bang' ? 1.6 : 1);
    g.save(); g.globalAlpha = a; g.translate((p.x + p.vx * p.t) * w, (p.y + (p.kind === 'drop' ? 0.1 * p.t : p.vy * p.t)) * h); g.rotate(p.r); g.lineJoin = g.lineCap = 'round'; g.lineWidth = s * 0.3; g.strokeStyle = '#fff';
    const done = (c) => { g.stroke(); g.fillStyle = c; g.fill(); };
    if (p.kind === 'heart') { heartPath(g, 0, 0, s); done('#ff4d6a'); }
    else if (p.kind === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.5 : s * 1.1, b = i * Math.PI / 5 - Math.PI / 2; g.lineTo(Math.cos(b) * r, Math.sin(b) * r); } g.closePath(); done('#ffc928'); }
    else if (p.kind === 'drop') { g.beginPath(); g.moveTo(0, -s * 1.2); g.bezierCurveTo(s, 0, s * 0.8, s, 0, s); g.bezierCurveTo(-s * 0.8, s, -s, 0, 0, -s * 1.2); done('#62b8f5'); }
    else if (p.kind === 'bang') { g.beginPath(); g.moveTo(-s * 0.28, -s * 1.2); g.lineTo(s * 0.28, -s * 1.2); g.lineTo(s * 0.12, s * 0.3); g.lineTo(-s * 0.12, s * 0.3); g.closePath(); done('#ff4d6a'); g.beginPath(); g.arc(0, s * 0.8, s * 0.22, 0, 7); done('#ff4d6a'); }
    else { for (const [c, l] of [['#fff', 0.5], ['#e5304d', 0.26]]) { g.strokeStyle = c; g.lineWidth = s * l; for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2); g.beginPath(); g.moveTo(s * 0.25, s * 0.95); g.quadraticCurveTo(s * 0.25, s * 0.25, s * 0.95, s * 0.25); g.stroke(); g.restore(); } } }
    g.restore();
  }
}
