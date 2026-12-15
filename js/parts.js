// Partes prontas da personagem (desenho vetorial). Espaço de 1000 x 1500, rosto centrado em x = 500.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function mix(a, b, t) {
  const x = hex(a), y = hex(b);
  return '#' + x.map((v, i) => Math.round(lerp(v, y[i], t)).toString(16).padStart(2, '0')).join('');
}
const INK = '#2a1730';
const line = (c) => mix(c, INK, 0.62);
const shade = (c, t = 0.2) => mix(c, '#5a2a6a', t);
const light = (c, t = 0.4) => mix(c, '#ffffff', t);

export function scaleAt(ctx, x, y, sx, sy) { ctx.translate(x, y); ctx.scale(sx, sy); ctx.translate(-x, -y); }
function paint(ctx, fill, stroke, lw = 6) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = ctx.lineCap = 'round'; ctx.stroke(); }
}
function ellipse(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); }
export function heartPath(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.9);
  ctx.bezierCurveTo(x - s * 1.5, y - s * 0.1, x - s * 0.8, y - s * 1.1, x, y - s * 0.35);
  ctx.bezierCurveTo(x + s * 0.8, y - s * 1.1, x + s * 1.5, y - s * 0.1, x, y + s * 0.9);
  ctx.closePath();
}

// ---------- cabelo ----------
function hairFill(ctx, cfg, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, light(cfg.hair, 0.1)); g.addColorStop(0.5, cfg.hair);
  g.addColorStop(1, cfg.tips || shade(cfg.hair, 0.16));
  return g;
}

function hairBack(ctx, ch) {
  const cfg = ch.cfg, st = cfg.hairBack, s = ch.back.x * 1.5, b = ch.bob.x;
  if (st === 'nenhum') return;
  const ink = line(cfg.hair), dark = { ...cfg, hair: shade(cfg.hair, 0.2) };
  const cap = (yEnd, flare, waves) => {
    const xr = 735 + flare + s, xl = 265 - flare + s, n = 5, step = (xr - xl) / n, h3 = (yEnd - 540) / 3;
    ctx.beginPath();
    ctx.moveTo(500, 238);
    ctx.bezierCurveTo(690, 238, 752, 360, 748, 540);
    if (waves) for (let i = 1; i <= 3; i++) {
      const y = 540 + h3 * i, k = i / 3;
      ctx.quadraticCurveTo(800 + flare * k + s * k * 0.8, y - h3 * 0.5, i < 3 ? 738 + flare * k + s * k : xr, y);
    } else ctx.bezierCurveTo(752, 700, 750 + flare + s * 0.5, yEnd - 160, xr, yEnd);
    for (let i = 0; i < n; i++) {
      const x = xr - step * i;
      ctx.quadraticCurveTo(x - step * 0.25, yEnd + 34 + b, x - step * 0.55, yEnd + (i % 2 ? 46 : 30) + b);
      ctx.quadraticCurveTo(x - step * 0.75, yEnd + 5, x - step, yEnd - (i === n - 1 ? 0 : 14));
    }
    if (waves) for (let i = 2; i >= 0; i--) {
      const k = i / 3;
      ctx.quadraticCurveTo(200 - flare * k + s * k * 0.8, 540 + h3 * (i + 0.5), 262 - flare * k + s * k, 540 + h3 * i);
    } else ctx.bezierCurveTo(250 - flare + s * 0.5, yEnd - 160, 248, 700, 252, 540);
    ctx.bezierCurveTo(248, 360, 310, 238, 500, 238);
    ctx.closePath();
    paint(ctx, hairFill(ctx, dark, 300, yEnd + 40), ink);
  };
  const tail = (x, y, dir, len, w) => {
    const tx = x + dir * 95 + s * 1.3, ty = y + len + b * 2;
    ctx.beginPath();
    ctx.moveTo(x - dir * 12, y - 26);
    ctx.bezierCurveTo(x + dir * (w + 70), y - 70, x + dir * (w + 110) + s * 0.4, y + len * 0.5, tx + dir * 10, ty);
    ctx.quadraticCurveTo(tx - dir * 16, ty - 50, tx - dir * 32, ty - 64);
    ctx.quadraticCurveTo(tx - dir * 44, ty - 30, tx - dir * 66, ty - 14);
    ctx.bezierCurveTo(x + dir * 20 + s * 0.5, y + len * 0.62, x + dir * 16, y + len * 0.3, x - dir * 12, y + 34);
    ctx.closePath();
    paint(ctx, hairFill(ctx, cfg, y, y + len), ink);
    ctx.beginPath();
    ctx.moveTo(x + dir * 30, y + 10);
    ctx.bezierCurveTo(x + dir * (w + 40), y + 30, x + dir * (w + 50) + s * 0.4, y + len * 0.5, tx - dir * 18, ty - 90);
    ctx.globalAlpha = 0.45; paint(ctx, null, ink, 4); ctx.globalAlpha = 1;
  };
  if (st === 'longo') cap(1090, 22, false);
  else if (st === 'ondulado') cap(1010, 30, true);
  else if (st === 'curto') cap(745, -22, false);
  else if (st === 'marias') { cap(690, -40, false); tail(282, 400, -1, 600, 62); tail(718, 400, 1, 600, 62); }
  else if (st === 'rabo') { tail(590, 290, 1, 720, 150); cap(690, -40, false); }
}

// Mechas da direita para a esquerda: [ponta x, y, encontro com a próxima x, y]
const BANGS = {
  reta: { r: [716, 735], n: [672, 468], t: [[642, 516, 606, 478], [574, 520, 538, 480], [500, 516, 462, 480], [426, 520, 394, 478], [358, 516, 328, 468]], l: [284, 735] },
  lado: { r: [718, 700], n: [676, 440], t: [[668, 566, 606, 420], [556, 520, 520, 400], [424, 530, 440, 440], [346, 560, 326, 480]], l: [282, 720] },
  cortina: { r: [722, 740], n: [688, 620], t: [[664, 590, 506, 338], [336, 590, 312, 620]], l: [278, 740] },
  pontas: { r: [730, 660], n: [684, 480], t: [[656, 560, 620, 450], [576, 530, 552, 446], [512, 572, 462, 446], [410, 532, 392, 450], [346, 566, 318, 478]], l: [268, 650] },
  nenhum: { r: [712, 560], n: [672, 420], t: [[620, 350, 500, 330], [380, 350, 328, 420]], l: [288, 560] },
};

function hairFront(ctx, ch) {
  const cfg = ch.cfg, B = BANGS[cfg.hairFront] || BANGS.reta, s = ch.front.x * 1.2, b = ch.bob.x, yaw = ch.yawN, ink = line(cfg.hair);
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(268, 540);
    ctx.bezierCurveTo(244, 330, 332, 226, 500, 226);
    ctx.bezierCurveTo(668, 226, 756, 330, 732, 540);
    const tip = (fx, fy, tx, ty, nx, ny, sw) => {
      const X = tx + s * sw, Y = ty + b * sw * 0.5;
      ctx.quadraticCurveTo(lerp(fx, X, 0.5) + 12, lerp(fy, Y, 0.62), X, Y);
      ctx.quadraticCurveTo(lerp(X, nx, 0.45) - 8, lerp(Y, ny, 0.4), nx, ny);
    };
    tip(732, 540, B.r[0], B.r[1], B.n[0], B.n[1], 1.5);
    let [fx, fy] = B.n;
    for (const t of B.t) { tip(fx, fy, t[0] - yaw * 5, t[1], t[2] - yaw * 5, t[3], 0.7); fx = t[2]; fy = t[3]; }
    const X = B.l[0] + s * 1.5, Y = B.l[1] + b * 0.7;
    ctx.quadraticCurveTo(lerp(fx, X, 0.5) + 4, lerp(fy, Y, 0.6), X, Y);
    ctx.quadraticCurveTo(264, lerp(540, Y, 0.5), 268, 540);
    ctx.closePath();
  };
  path(); paint(ctx, hairFill(ctx, cfg, 250, 720), ink);
  ctx.save(); ctx.clip();
  ctx.globalAlpha = 0.5; ctx.strokeStyle = light(cfg.hair, 0.75); ctx.lineCap = 'round'; // brilho
  for (const [a0, a1, w] of [[1.14, 1.42, 20], [1.47, 1.53, 12], [1.6, 1.8, 16]]) {
    ctx.lineWidth = w; ctx.beginPath(); ctx.ellipse(500 + yaw * 14, 470, 178, 138, 0, Math.PI * a0, Math.PI * a1); ctx.stroke();
  }
  ctx.globalAlpha = 0.35; ctx.strokeStyle = ink; ctx.lineWidth = 4; // fios
  for (const t of B.t) {
    ctx.beginPath(); ctx.moveTo(t[2] - yaw * 5, t[3]);
    ctx.quadraticCurveTo(lerp(t[2], 500, 0.12), t[3] - 50, lerp(t[2], 500, 0.3), t[3] - 95); ctx.stroke();
  }
  ctx.restore();
}

// ---------- rosto ----------
function head(ctx, ch) {
  const c = ch.cfg.skin, ink = line(c), y = ch.yawN, pi = ch.pitchN;
  for (const s of [-1, 1]) {
    const k = clamp(1 - 0.9 * y * s, 0.1, 1.3);
    ellipse(ctx, 500 + s * 203 - y * 16, 565 + pi * 12, 26 * k, 40, s * 0.15); paint(ctx, c, ink, 5);
  }
  const cx = y * 20, cy = -pi * 8;
  ctx.beginPath();
  ctx.moveTo(296, 470);
  ctx.bezierCurveTo(296, 270, 704, 270, 704, 470);
  ctx.bezierCurveTo(706 + y * 4, 610, 650 + cx, 672 + cy, 566 + cx, 728 + cy);
  ctx.quadraticCurveTo(500 + cx, 772 + cy, 434 + cx, 728 + cy);
  ctx.bezierCurveTo(350 + cx, 672 + cy, 294 + y * 4, 610, 296, 470);
  ctx.closePath();
  paint(ctx, c, ink, 6);
  ctx.save(); ctx.clip();
  const g = ctx.createLinearGradient(0, 440, 0, 560); // sombra da franja
  g.addColorStop(0, shade(c, 0.22)); g.addColorStop(1, shade(c, 0.22) + '00');
  ctx.fillStyle = g; ctx.fillRect(280, 260, 440, 300);
  ctx.restore();
  blush(ctx, 0.45, y * 20, -pi * 18);
  const nx = 500 + y * 34, ny = 640 - pi * 28;
  ctx.beginPath(); ctx.moveTo(nx - 3 + y * 4, ny - 5); ctx.quadraticCurveTo(nx + 5 + y * 6, ny + 2, nx - 3, ny + 6);
  ctx.globalAlpha = 0.7; paint(ctx, null, ink, 4.5); ctx.globalAlpha = 1;
}

function blush(ctx, a, dx = 0, dy = 0) {
  for (const s of [-1, 1]) {
    const x = 500 + s * 132 + dx, y = 640 + dy;
    const g = ctx.createRadialGradient(x, y, 2, x, y, 46);
    g.addColorStop(0, `rgba(255,92,110,${0.6 * a})`); g.addColorStop(1, 'rgba(255,92,110,0)');
    ctx.save(); scaleAt(ctx, x, y, 1, 0.6); ctx.fillStyle = g; ctx.fillRect(x - 50, y - 50, 100, 100); ctx.restore();
  }
}
function freckles(ctx, ch) {
  ctx.fillStyle = mix(ch.cfg.skin, '#9a4a20', 0.55);
  for (const s of [-1, 1]) for (const [x, y] of [[92, 634], [112, 626], [130, 638], [106, 646], [146, 628]]) { ellipse(ctx, 500 + s * x, y, 3.6, 3.2); ctx.fill(); }
}

// Olho em coordenadas próprias: centro 0,0 e lado de fora = +x.
const EYES = { redondo: { o: -2, h: 1, w: 1 }, gatinho: { o: -20, h: 0.88, w: 1.07 }, gentil: { o: 14, h: 0.94, w: 1.03 } };
function eye(ctx, ch, s, open) {
  const p = ch.p, cfg = ch.cfg, ink = mix(line(cfg.hair), '#1d1020', 0.55), E = EYES[cfg.eyes] || EYES.redondo;
  const em = p.emotion, ew = p.emo;
  if (em === 'surpresa') open = lerp(open, 1.18, ew);
  if (em === 'triste') open = lerp(open, Math.min(open, 0.75), ew);
  if (em === 'brava') open = lerp(open, Math.min(open, 0.8), ew);
  ctx.scale(E.w, 1);
  if (em === 'feliz' && ew > 0.5) {
    ctx.beginPath(); ctx.moveTo(-46, 22); ctx.quadraticCurveTo(0, -56, 48, 18); paint(ctx, null, ink, 13);
    return;
  }
  if (open < 0.16) {
    ctx.beginPath(); ctx.moveTo(-46, 8); ctx.quadraticCurveTo(4, 44, 50, 4 + E.o * 0.4); paint(ctx, null, ink, 12);
    ctx.beginPath(); ctx.moveTo(44, 12 + E.o * 0.4); ctx.lineTo(60, 18 + E.o * 0.6); ctx.moveTo(30, 22); ctx.lineTo(42, 34); paint(ctx, null, ink, 6);
    return;
  }
  const up = lerp(26, -84 * E.h, open), low = lerp(30, 72, Math.min(1, open)), oy = 4 + E.o * open;
  const inner = em === 'brava' ? up + 34 * ew : up, outer = em === 'triste' ? up + 30 * ew : up;
  const upper = () => ctx.bezierCurveTo(-40, inner, 34, outer + E.o * 0.5, 50, oy);
  ctx.beginPath(); ctx.moveTo(-46, 12); upper(); ctx.bezierCurveTo(40, low, -32, low, -46, 12); ctx.closePath();
  ctx.save(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip();
  ctx.save();
  ctx.translate(s * p.gazeX * 13 - 1, -p.gazeY * 11 + 1);
  if (em === 'amor' && ew > 0.4) {
    heartPath(ctx, 0, 2, 36 * ew); paint(ctx, '#ff4f74', '#a81f48', 5);
    ellipse(ctx, -14 * s, -12, 7, 9, 0.4); ctx.fillStyle = '#fff'; ctx.fill();
  } else {
    const k = em === 'surpresa' ? lerp(1, 0.62, ew) : 1;
    ctx.scale(k, k);
    const g = ctx.createLinearGradient(0, -48, 0, 46);
    g.addColorStop(0, mix(cfg.eye, '#150a20', 0.6)); g.addColorStop(0.45, cfg.eye); g.addColorStop(1, light(cfg.eye, 0.6));
    ellipse(ctx, 0, 0, 34, 46); paint(ctx, g, mix(cfg.eye, '#150a20', 0.7), 5);
    ellipse(ctx, 0, -2, 14, 21); ctx.fillStyle = mix(cfg.eye, '#100818', 0.85); ctx.fill();
    ctx.globalAlpha = 0.55; ellipse(ctx, 0, 27, 20, 11); ctx.fillStyle = light(cfg.eye, 0.75); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff'; // o brilho fica do mesmo lado nos dois olhos
    ellipse(ctx, -13 * s, -19, 11, 14, 0.3 * s); ctx.fill();
    ellipse(ctx, 14 * s, 16, 5.5, 6.5); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(60,30,90,.18)'; ctx.fillRect(-60, -90, 130, 90 + up * 0.5);
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(-48, 14); upper(); paint(ctx, null, ink, 11);
  ctx.beginPath(); ctx.moveTo(46, oy - 2); ctx.quadraticCurveTo(58, oy - 2, 66, oy - 14); ctx.moveTo(40, oy - 14); ctx.quadraticCurveTo(54, oy - 18, 60, oy - 30); paint(ctx, null, ink, 7);
  ctx.beginPath(); ctx.moveTo(42, oy + 14); ctx.bezierCurveTo(32, low * 0.86, 4, low * 0.8, -14, low * 0.77); ctx.globalAlpha = 0.6; paint(ctx, null, ink, 4); ctx.globalAlpha = 1;
}

function brows(ctx, ch) {
  const p = ch.p, c = mix(ch.cfg.hair, INK, 0.5);
  for (const s of [-1, 1]) {
    let up = s < 0 ? p.browL : p.browR, tilt = 0; // tilt > 0: ponta de dentro sobe (triste)
    if (p.emotion === 'brava') { tilt = -20 * p.emo; up = lerp(up, -0.6, p.emo); }
    if (p.emotion === 'triste') tilt = 18 * p.emo;
    if (p.emotion === 'surpresa') up = lerp(up, 1.3, p.emo);
    if (up < 0) tilt += up * 10;
    ctx.save(); ctx.translate(500 + s * 98, 470 - up * 20); ctx.scale(s, 1);
    ctx.beginPath(); ctx.moveTo(-38, 8 - tilt); ctx.quadraticCurveTo(4, -14 - tilt * 0.2, 44, 8 + tilt * 0.4); paint(ctx, null, c, 9);
    ctx.restore();
  }
}

function mouth(ctx, ch) {
  const p = ch.p, ink = mix(line(ch.cfg.skin), '#7a1830', 0.3), em = p.emotion;
  let m = p.mouth, sm = p.smile;
  if (em === 'feliz' || em === 'amor') { sm = lerp(sm, 1, p.emo); m = Math.max(m, 0.4 * p.emo); }
  if (em === 'triste') sm = lerp(sm, -0.9, p.emo);
  if (em === 'brava') sm = lerp(sm, -0.6, p.emo);
  if (em === 'surpresa') { m = Math.max(m, 0.5 * p.emo); sm = lerp(sm, 0, p.emo); }
  const w = 30 + sm * 12 - (em === 'surpresa' ? 10 * p.emo : 0) + m * 4, cy = 688;
  if (m < 0.07) {
    ctx.beginPath(); ctx.moveTo(500 - w, cy - sm * 12); ctx.quadraticCurveTo(500, cy + sm * 34, 500 + w, cy - sm * 12); paint(ctx, null, ink, 6);
    return;
  }
  const d = 14 + m * 62, t = -sm * 8;
  ctx.beginPath(); ctx.moveTo(500 - w, cy + t);
  ctx.quadraticCurveTo(500, cy + t + sm * 8 - (1 - Math.abs(sm)) * 14, 500 + w, cy + t);
  ctx.bezierCurveTo(500 + w * 0.95, cy + d, 500 - w * 0.95, cy + d, 500 - w, cy + t); ctx.closePath();
  paint(ctx, null, ink, 12);
  ctx.save(); ctx.fillStyle = '#8e2340'; ctx.fill(); ctx.clip();
  ellipse(ctx, 500, cy + d * 0.82, w * 0.75, d * 0.36); ctx.fillStyle = '#ff8592'; ctx.fill();
  if (sm > 0.1) { ctx.fillStyle = '#fff'; ctx.fillRect(500 - w, cy - 24, w * 2, 27 + m * 5); }
  ctx.restore();
}

function tears(ctx, ch) {
  for (const s of [-1, 1]) {
    const k = (ch.time * 0.8 + (s > 0 ? 0.4 : 0)) % 1, x = 500 + s * 112, y = 612 + k * 100;
    ctx.globalAlpha = (1 - k) * ch.p.emo;
    ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.bezierCurveTo(x + 18, y + 4, x + 12, y + 20, x, y + 20); ctx.bezierCurveTo(x - 12, y + 20, x - 18, y + 4, x, y - 18);
    paint(ctx, '#bfe6ff', '#4a93cf', 4);
  }
}

// ---------- corpo e roupa ----------
function body(ctx, ch) {
  scaleAt(ctx, 500, 1510, 1, 1.05);
  const cfg = ch.cfg, c = cfg.outfitColor, a = cfg.accent, sk = cfg.skin, ink = line(c), o = cfg.outfit, sway = ch.back.x * 0.3;
  const torso = () => {
    ctx.beginPath(); ctx.moveTo(440, 838);
    ctx.bezierCurveTo(390, 868, 318, 872, 272, 916); ctx.bezierCurveTo(222, 968, 196, 1200, 180, 1510);
    ctx.lineTo(820, 1510); ctx.bezierCurveTo(804, 1200, 778, 968, 728, 916); ctx.bezierCurveTo(682, 872, 610, 868, 560, 838);
    ctx.quadraticCurveTo(500, 900, 440, 838); ctx.closePath();
  };
  const neck = () => {
    ctx.beginPath(); ctx.moveTo(452, 690); ctx.lineTo(448, 826); ctx.quadraticCurveTo(440, 850, 400, 866); ctx.lineTo(500, 990); ctx.lineTo(600, 866);
    ctx.quadraticCurveTo(560, 850, 552, 826); ctx.lineTo(548, 690); ctx.closePath(); paint(ctx, sk, line(sk), 5);
    ctx.beginPath(); ctx.moveTo(451, 720); ctx.lineTo(549, 720); ctx.lineTo(549, 770); ctx.quadraticCurveTo(500, 840, 451, 770); ctx.closePath();
    ctx.fillStyle = shade(sk, 0.28); ctx.fill();
  };
  const arms = (col = ink) => {
    ctx.beginPath(); ctx.moveTo(318, 1090); ctx.quadraticCurveTo(306, 1300, 318, 1510); ctx.moveTo(682, 1090); ctx.quadraticCurveTo(694, 1300, 682, 1510); paint(ctx, null, col, 5);
  };
  const g = ctx.createLinearGradient(0, 840, 0, 1500); g.addColorStop(0, light(c, 0.08)); g.addColorStop(1, shade(c, 0.22));

  if (o === 'vestido') {
    torso(); paint(ctx, sk, line(sk)); arms(line(sk)); neck();
    ctx.beginPath(); ctx.moveTo(368, 900); ctx.quadraticCurveTo(430, 1010, 500, 985); ctx.quadraticCurveTo(570, 1010, 632, 900);
    ctx.bezierCurveTo(660, 980, 680, 1100, 664, 1230); ctx.quadraticCurveTo(720, 1380, 750 + sway, 1510); ctx.lineTo(250 + sway, 1510);
    ctx.quadraticCurveTo(280, 1380, 336, 1230); ctx.bezierCurveTo(320, 1100, 340, 980, 368, 900); ctx.closePath();
    paint(ctx, g, ink);
    for (const s of [-1, 1]) { // manguinhas bufantes
      ellipse(ctx, 500 + s * 218, 965, 66, 78, s * -0.35); paint(ctx, light(c, 0.15), ink);
      ctx.beginPath(); ctx.moveTo(500 + s * 190, 1032); ctx.quadraticCurveTo(500 + s * 238, 1052, 500 + s * 278, 1010); paint(ctx, null, ink, 20); paint(ctx, null, a, 11);
    }
    ctx.beginPath(); ctx.moveTo(338, 1222); ctx.quadraticCurveTo(500, 1262, 662, 1222); ctx.lineTo(666, 1262); ctx.quadraticCurveTo(500, 1302, 334, 1262); ctx.closePath(); paint(ctx, a, ink, 5);
    bow(ctx, 500, 1000, 46, a, sway);
    return;
  }
  torso(); paint(ctx, g, ink); arms(); neck();
  if (o === 'camiseta') {
    ctx.beginPath(); ctx.moveTo(404, 852); ctx.quadraticCurveTo(500, 985, 596, 852); ctx.lineTo(640, 872); ctx.lineTo(620, 1010); ctx.lineTo(380, 1010); ctx.lineTo(360, 872); ctx.closePath();
    ctx.fillStyle = light(c, 0.05); ctx.fill();
    ctx.beginPath(); ctx.moveTo(404, 852); ctx.quadraticCurveTo(500, 985, 596, 852); paint(ctx, null, ink, 24); paint(ctx, null, a, 13);
    heartPath(ctx, 500, 1160, 62); paint(ctx, a, ink);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(500 + s * 184, 1200); ctx.lineTo(500 + s * 296, 1180); paint(ctx, null, ink, 5); }
  } else if (o === 'marinheiro') {
    const col = c === '#ffffff' ? '#2f4674' : '#ffffff';
    ctx.beginPath(); ctx.moveTo(430, 836); ctx.quadraticCurveTo(340, 850, 296, 900); ctx.quadraticCurveTo(300, 980, 330, 1030); ctx.quadraticCurveTo(440, 1020, 500, 1070);
    ctx.quadraticCurveTo(560, 1020, 670, 1030); ctx.quadraticCurveTo(700, 980, 704, 900); ctx.quadraticCurveTo(660, 850, 570, 836); ctx.quadraticCurveTo(548, 930, 500, 985); ctx.quadraticCurveTo(452, 930, 430, 836); ctx.closePath();
    paint(ctx, col, ink);
    ctx.beginPath(); ctx.moveTo(318, 908); ctx.quadraticCurveTo(322, 966, 344, 1006); ctx.quadraticCurveTo(440, 1000, 500, 1044); ctx.quadraticCurveTo(560, 1000, 656, 1006); ctx.quadraticCurveTo(678, 966, 682, 908);
    paint(ctx, null, a === '#ffffff' ? light(c, 0.2) : a, 8);
    bow(ctx, 500, 1066, 74, a, sway);
  } else if (o === 'moletom') {
    ctx.beginPath(); ctx.moveTo(446, 822); ctx.bezierCurveTo(350, 820, 322, 890, 342, 930); ctx.bezierCurveTo(390, 1000, 460, 1010, 500, 1024); ctx.bezierCurveTo(540, 1010, 610, 1000, 658, 930); ctx.bezierCurveTo(678, 890, 650, 820, 554, 822);
    ctx.quadraticCurveTo(572, 890, 500, 960); ctx.quadraticCurveTo(428, 890, 446, 822); ctx.closePath(); paint(ctx, light(c, 0.16), ink);
    for (const s of [-1, 1]) {
      const x = 500 + s * 44, e = x + s * 6 + sway * 1.6;
      ctx.beginPath(); ctx.moveTo(x, 990); ctx.quadraticCurveTo(x + sway, 1070, e, 1150); paint(ctx, null, ink, 13); paint(ctx, null, a, 7);
      ellipse(ctx, e, 1156, 8, 13); paint(ctx, a, ink, 4);
    }
    ctx.beginPath(); ctx.moveTo(390, 1330); ctx.lineTo(610, 1330); ctx.lineTo(650, 1460); ctx.lineTo(350, 1460); ctx.closePath(); paint(ctx, shade(c, 0.1), ink, 5);
  } else { // jaqueta
    ctx.beginPath(); ctx.moveTo(424, 850); ctx.quadraticCurveTo(500, 960, 576, 850); ctx.lineTo(606, 1510); ctx.lineTo(394, 1510); ctx.closePath(); paint(ctx, a, line(a), 5);
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(500 + s * 60, 830); ctx.quadraticCurveTo(500 + s * 128, 842, 500 + s * 150, 880); ctx.lineTo(500 + s * 120, 1010); ctx.lineTo(500 + s * 78, 1060); ctx.quadraticCurveTo(500 + s * 100, 940, 500 + s * 60, 830); ctx.closePath(); paint(ctx, shade(c, 0.2), ink);
      ctx.beginPath(); ctx.moveTo(500 + s * 78, 1060); ctx.quadraticCurveTo(500 + s * 92, 1280, 500 + s * 98, 1510); paint(ctx, null, ink, 7);
      ctx.beginPath(); ctx.moveTo(500 + s * 246, 960); ctx.quadraticCurveTo(500 + s * 278, 1180, 500 + s * 288, 1510); paint(ctx, null, a, 14);
    }
  }
}

function bow(ctx, x, y, r, c, sway = 0) {
  const ink = line(c);
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + s * r * 0.3 + sway, y + r * 0.8, x + s * r * 0.75 + sway, y + r * 1.6); ctx.lineTo(x + s * r * 0.2 + sway, y + r * 1.4); ctx.closePath(); paint(ctx, shade(c, 0.15), ink, 5);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + s * r * 0.4, y - r * 0.9, x + s * r * 1.4, y - r * 0.9, x + s * r * 1.3, y); ctx.bezierCurveTo(x + s * r * 1.4, y + r * 0.8, x + s * r * 0.4, y + r * 0.6, x, y); paint(ctx, c, ink, 5);
    ctx.beginPath(); ctx.moveTo(x + s * r * 0.35, y - r * 0.02); ctx.lineTo(x + s * r * 0.8, y - r * 0.16); paint(ctx, null, ink, 4);
  }
  ellipse(ctx, x, y, r * 0.27, r * 0.32); paint(ctx, light(c, 0.2), ink, 5);
}

// ---------- acessórios ----------
function halo(ctx, ch) {
  ellipse(ctx, 500, 180 + Math.sin(ch.time * 2) * 6, 130, 30);
  ctx.globalAlpha = 0.3; paint(ctx, null, '#ffe27a', 44); ctx.globalAlpha = 1;
  paint(ctx, null, '#f2b632', 22); paint(ctx, null, '#fff0a8', 11);
}

// Ficam atrás da franja
function ears(ctx, ch) {
  const acc = ch.acc, cfg = ch.cfg, ink = line(cfg.hair), tw = Math.sin(ch.time * 0.9) > 0.96 ? Math.sin(ch.time * 40) * 0.06 : 0;
  for (const s of [-1, 1]) {
    if (acc.includes('gato')) {
      ctx.save(); ctx.translate(500 + s * 140, 300); ctx.scale(s, 1); ctx.rotate(0.12 + tw + s * ch.front.x * 0.003);
      ctx.beginPath(); ctx.moveTo(-78, 10); ctx.quadraticCurveTo(-30, -110, 62, -150); ctx.quadraticCurveTo(104, -50, 84, 66); ctx.closePath(); paint(ctx, cfg.hair, ink);
      ctx.beginPath(); ctx.moveTo(-34, 6); ctx.quadraticCurveTo(0, -76, 48, -108); ctx.quadraticCurveTo(70, -40, 58, 40); ctx.closePath(); ctx.fillStyle = '#ffb3bf'; ctx.fill(); ctx.restore();
    }
    if (acc.includes('coelho')) {
      ctx.save(); ctx.translate(500 + s * 92, 270); ctx.scale(s, 1); ctx.rotate(0.14 + tw + s * ch.back.x * 0.006);
      ctx.beginPath(); ctx.moveTo(-40, 20); ctx.bezierCurveTo(-74, -110, -40, -205, 8, -205); ctx.bezierCurveTo(60, -205, 74, -100, 44, 30); ctx.closePath(); paint(ctx, '#fff7f4', '#8a5f6c');
      ctx.beginPath(); ctx.moveTo(-18, 10); ctx.bezierCurveTo(-42, -96, -20, -166, 8, -166); ctx.bezierCurveTo(36, -166, 44, -80, 22, 10); ctx.closePath(); ctx.fillStyle = '#ffb9c6'; ctx.fill(); ctx.restore();
    }
    if (acc.includes('chifres')) {
      const c = cfg.accent;
      ctx.save(); ctx.translate(500 + s * 130, 280); ctx.scale(s, 1);
      ctx.beginPath(); ctx.moveTo(-36, 14); ctx.bezierCurveTo(-20, -60, 20, -70, 34, -130); ctx.bezierCurveTo(74, -70, 60, 0, 36, 34); ctx.closePath(); paint(ctx, c, line(c));
      ctx.beginPath(); ctx.moveTo(-10, -26); ctx.lineTo(48, -12); ctx.moveTo(12, -58); ctx.lineTo(52, -48); ctx.globalAlpha = 0.5; paint(ctx, null, line(c), 5); ctx.restore();
    }
  }
}

function extra(ctx, ch) {
  const a = ch.cfg.accent, ink = line(a), acc = ch.acc, sway = ch.back.x * 0.3;
  if (acc.includes('fones')) {
    ctx.beginPath(); ctx.arc(500, 470, 246, Math.PI * 1.02, Math.PI * 1.98); paint(ctx, null, ink, 40); paint(ctx, null, a, 28);
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.roundRect(500 + s * 248 - 38, 440, 76, 136, 34); paint(ctx, shade(a, 0.12), ink);
      ctx.beginPath(); ctx.roundRect(500 + s * 258 - 18, 468, 36, 80, 18); paint(ctx, light(a, 0.35), ink, 4);
    }
  }
  if (acc.includes('coroa')) {
    ctx.beginPath(); ctx.moveTo(392, 262); ctx.lineTo(372, 140); ctx.lineTo(444, 198); ctx.lineTo(500, 112); ctx.lineTo(556, 198); ctx.lineTo(628, 140); ctx.lineTo(608, 262); ctx.quadraticCurveTo(500, 292, 392, 262); ctx.closePath();
    paint(ctx, '#ffd34d', '#8a5a10');
    for (const [x, y, c] of [[500, 236, a], [430, 230, '#fff'], [570, 230, '#fff']]) { ellipse(ctx, x, y, 12, 15); paint(ctx, c, '#8a5a10', 4); }
  }
  if (acc.includes('laco')) {
    if (ch.cfg.hairBack === 'marias') { bow(ctx, 272, 392, 50, a, sway); bow(ctx, 728, 392, 50, a, sway); }
    else { ctx.save(); ctx.translate(640, 290); ctx.rotate(0.45); bow(ctx, 0, 0, 66, a, sway); ctx.restore(); }
  }
  if (acc.includes('flor')) {
    ctx.save(); ctx.translate(690, 372); ctx.rotate(0.2);
    for (let i = 0; i < 5; i++) { ctx.rotate(Math.PI * 2 / 5); ellipse(ctx, 0, -32, 23, 29); paint(ctx, a, ink, 5); }
    ellipse(ctx, 0, 0, 16, 16); paint(ctx, '#ffd34d', '#8a5a10', 4); ctx.restore();
  }
}

function glasses(ctx, ch) {
  const c = ch.cfg.accent === '#ffffff' ? '#33303f' : mix(ch.cfg.accent, INK, 0.35);
  for (const s of [-1, 1]) {
    ellipse(ctx, 500 + s * 98, 566, 74 * (1 - 0.22 * Math.max(0, ch.yawN * s)), 70); paint(ctx, 'rgba(220,240,255,.16)', c, 8);
  }
  ctx.beginPath(); ctx.moveTo(474, 560); ctx.quadraticCurveTo(500, 546, 526, 560); paint(ctx, null, c, 8);
}

export const drawPart = { hairBack, hairFront, head, body, brows, mouth, eye, extra, ears, halo, glasses, freckles, blush, tears };
