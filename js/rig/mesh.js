// Motor de malha: cria malhas a partir da transparência da imagem e mantém a triangulação.

// Triangulação de Delaunay (Bowyer-Watson). pts = [x0, y0, x1, y1, ...]; devolve [i, j, k, ...].
export function delaunay(pts) {
  const n = pts.length / 2; if (n < 3) return [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) { const x = pts[i * 2], y = pts[i * 2 + 1]; if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; }
  const dm = Math.max(maxX - minX, maxY - minY) * 20 + 1, mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
  const P = [...pts, mx - dm, my - dm, mx, my + dm, mx + dm, my - dm];
  const circ = (a, b, c) => {
    const ax = P[a * 2], ay = P[a * 2 + 1], bx = P[b * 2], by = P[b * 2 + 1], cx = P[c * 2], cy = P[c * 2 + 1];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)) || 1e-12;
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
    const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
    return { a, b, c, x: ux, y: uy, r: (ax - ux) ** 2 + (ay - uy) ** 2 };
  };
  let tris = [circ(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const x = P[i * 2], y = P[i * 2 + 1], edges = [], keep = [];
    for (const t of tris) { if ((x - t.x) ** 2 + (y - t.y) ** 2 <= t.r * (1 + 1e-9)) edges.push([t.a, t.b], [t.b, t.c], [t.c, t.a]); else keep.push(t); }
    const count = new Map(); for (const [a, b] of edges) { const k = a < b ? a + ',' + b : b + ',' + a; count.set(k, (count.get(k) || 0) + 1); }
    for (const [a, b] of edges) { const k = a < b ? a + ',' + b : b + ',' + a; if (count.get(k) === 1) keep.push(circ(a, b, i)); }
    tris = keep;
  }
  const out = [];
  for (const t of tris) if (t.a < n && t.b < n && t.c < n) {
    // sempre no mesmo sentido, para o desenho e o "ponto dentro do triângulo" serem previsíveis
    const cr = (P[t.b * 2] - P[t.a * 2]) * (P[t.c * 2 + 1] - P[t.a * 2 + 1]) - (P[t.b * 2 + 1] - P[t.a * 2 + 1]) * (P[t.c * 2] - P[t.a * 2]);
    if (Math.abs(cr) < 1e-9) continue; out.push(...(cr > 0 ? [t.a, t.b, t.c] : [t.a, t.c, t.b]));
  }
  return out;
}

// Máscara de transparência: { w, h, a: Uint8Array } a partir de ImageData.
export function alphaMask(img) { const a = new Uint8Array(img.width * img.height); for (let i = 0; i < a.length; i++) a[i] = img.data[i * 4 + 3]; return { w: img.width, h: img.height, a }; }
// Engorda a máscara por `r` pixels (distância de caixa, rápido) para a malha cobrir as bordas suaves.
function dilate(mask, r, th = 0) {
  const { w, h, a } = mask, row = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (a[y * w + x] > th) last = x; if (x - last <= r) row[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (a[y * w + x] > th) last = x; if (last - x <= r) row[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (row[y * w + x]) last = y; if (y - last <= r) out[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (row[y * w + x]) last = y; if (last - y <= r) out[y * w + x] = 1; } }
  return { w, h, m: out };
}
const inside = (d, x, y) => { x = Math.floor(x); y = Math.floor(y); return x >= 0 && y >= 0 && x < d.w && y < d.h && d.m[y * d.w + x] === 1; };

// Malha automática. step: distância entre vértices (px). Devolve { verts, tris } em coordenadas da imagem.
// A malha é feita numa área maior que a imagem, para o contorno passar por fora do desenho, e depois recortada no
// limite da imagem. Se ainda sobrar desenho de fora, a folga aumenta: nenhum pixel visível pode ficar sem malha.
export function autoMesh(mask, step = 40, pad = step * 0.6 + 2) {
  let best = null, miss = Infinity;
  for (let k = 0; k < 4; k++, pad *= 1.4) {
    const b = Math.ceil(pad + step + 2), w = mask.w + b * 2, h = mask.h + b * 2, a = new Uint8Array(w * h);
    for (let y = 0; y < mask.h; y++) a.set(mask.a.subarray(y * mask.w, (y + 1) * mask.w), (y + b) * w + b);
    const r = meshArea({ w, h, a }, step, pad), m = clipMesh(r.verts.map((v) => v - b), r.tris, mask.w, mask.h), n = uncovered(mask, m.verts, m.tris);
    if (n < miss) { best = m; miss = n; } if (!n) break;
  }
  return miss && miss > 8 ? rectMesh(mask.w, mask.h, Math.max(1, Math.round(mask.w / step)), Math.max(1, Math.round(mask.h / step))) : best;
}
// Recorta a malha no retângulo 0,0,w,h. Pontos iguais viram um só, para as peças vizinhas continuarem coladas.
function clipMesh(verts, tris, w, h) {
  const out = [], t = [], ids = new Map(), id = ([x, y]) => { const k = Math.round(x * 100) + ',' + Math.round(y * 100); if (!ids.has(k)) { ids.set(k, out.length / 2); out.push(x, y); } return ids.get(k); };
  const cut = (P, ax, lim, sg) => { const r = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], a = (lim - p[ax]) * sg, b = (lim - q[ax]) * sg; if (a >= 0) r.push(p); if (a * b < 0) { const [u, v] = p[0] < q[0] || (p[0] === q[0] && p[1] < q[1]) ? [p, q] : [q, p], k = (lim - u[ax]) / (v[ax] - u[ax]), c = [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k]; c[ax] = lim; r.push(c); } } return r; };
  for (let i = 0; i < tris.length; i += 3) {
    let P = [0, 1, 2].map((k) => [verts[tris[i + k] * 2], verts[tris[i + k] * 2 + 1]]); for (const c of [[0, 0, -1], [0, w, 1], [1, 0, -1], [1, h, 1]]) if (P.length) P = cut(P, ...c); if (P.length < 3) continue;
    const q = P.map(id).filter((v, k, l) => v !== l[(k + 1) % l.length]);
    for (let k = 1; k + 1 < q.length; k++) { const [a, b, c] = [q[0], q[k], q[k + 1]]; if (Math.abs((out[b * 2] - out[a * 2]) * (out[c * 2 + 1] - out[a * 2 + 1]) - (out[b * 2 + 1] - out[a * 2 + 1]) * (out[c * 2] - out[a * 2])) > 1e-3) t.push(a, b, c); }
  }
  return clean(out, t);
}
function meshArea(mask, step, pad) {
  const d = dilate(mask, pad), pts = [], h = Math.max(4, step / 2), grid = new Map(), cell = step * 0.55;
  const near = (x, y) => { const gx = Math.floor(x / cell), gy = Math.floor(y / cell); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [px, py] of grid.get(gx + i + ',' + (gy + j)) || []) if ((px - x) ** 2 + (py - y) ** 2 < cell * cell) return true; return false; };
  const add = (x, y) => { if (near(x, y)) return; pts.push(x, y); const k = Math.floor(x / cell) + ',' + Math.floor(y / cell); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([x, y]); };
  // 1) contorno: pontos de borda numa grade fina
  for (let y = 0; y <= d.h; y += h) for (let x = 0; x <= d.w; x += h) {
    const xi = Math.min(x, d.w - 1), yi = Math.min(y, d.h - 1); if (!inside(d, xi, yi)) continue;
    if (!inside(d, xi - h, yi) || !inside(d, xi + h, yi) || !inside(d, xi, yi - h) || !inside(d, xi, yi + h) || xi === 0 || yi === 0 || xi >= d.w - 1 || yi >= d.h - 1) add(xi, yi);
  }
  // 2) recheio: grade larga, deslocada a cada linha
  for (let y = step / 2, r = 0; y < d.h; y += step * 0.87, r++) for (let x = (r % 2 ? step / 2 : 0) + step / 4; x < d.w; x += step) if (inside(d, x, y)) add(x, y);
  if (pts.length < 6) return rectMesh(mask.w, mask.h, 1, 1);
  const tris = delaunay(pts), keep = [], maxE = (step * 2.6) ** 2;
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]], ax = pts[a * 2], ay = pts[a * 2 + 1], bx = pts[b * 2], by = pts[b * 2 + 1], cx = pts[c * 2], cy = pts[c * 2 + 1];
    const long = (ax - bx) ** 2 + (ay - by) ** 2 > maxE || (bx - cx) ** 2 + (by - cy) ** 2 > maxE || (cx - ax) ** 2 + (cy - ay) ** 2 > maxE;
    const hits = !long && [[(ax + bx + cx) / 3, (ay + by + cy) / 3], [(ax + bx) / 2, (ay + by) / 2], [(bx + cx) / 2, (by + cy) / 2], [(cx + ax) / 2, (cy + ay) / 2]].some(([x, y]) => inside(d, x, y));
    if (hits || touched(mask, ax, ay, bx, by, cx, cy)) keep.push(a, b, c); // basta tocar na peça: sobra transparente não aparece, buraco aparece
  }
  return clean(pts, keep);
}
// Tira vértices que ficaram sem triângulo.
export function clean(pts, tris) {
  const used = new Map(), v = [], t = [];
  for (const i of tris) { if (!used.has(i)) { used.set(i, v.length / 2); v.push(pts[i * 2], pts[i * 2 + 1]); } t.push(used.get(i)); }
  return { verts: v, tris: t, map: [...used.keys()] };
}
export function rectMesh(w, h, cols = 2, rows = 2) {
  const v = [], t = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) v.push((w * i) / cols, (h * j) / rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; t.push(a, b, d, a, d, c); }
  return { verts: v, tris: t };
}

// Passa por todos os pixels com o centro dentro do triângulo; para quando fn devolve true.
function eachPixel(w, h, ax, ay, bx, by, cx, cy, fn) {
  const D = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy), E = 1e-6; if (Math.abs(D) < 1e-9) return false;
  const y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy))), x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
  for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= y1; y++) for (let x = x0; x <= x1; x++) { const X = x + 0.5 - cx, Y = y + 0.5 - cy, u = ((by - cy) * X + (cx - bx) * Y) / D, v = ((cy - ay) * X + (ax - cx) * Y) / D; if (u >= -E && v >= -E && u + v <= 1 + E && fn(y * w + x)) return true; }
  return false;
}
const SEEN = 8; // opacidade (0 a 255) a partir da qual um pixel conta como visível
const touched = (m, ...t) => eachPixel(m.w, m.h, ...t, (i) => m.a[i] > SEEN);
// Quantos pixels visíveis ficam fora de todos os triângulos (verts em pixels da imagem).
export function uncovered(mask, verts, tris) {
  const { w, h, a } = mask, on = new Uint8Array(w * h);
  for (let i = 0; i < tris.length; i += 3) { const [p, q, r] = [tris[i] * 2, tris[i + 1] * 2, tris[i + 2] * 2]; eachPixel(w, h, verts[p], verts[p + 1], verts[q], verts[q + 1], verts[r], verts[r + 1], (k) => { on[k] = 1; }); }
  let n = 0; for (let i = 0; i < a.length; i++) if (a[i] > SEEN && !on[i]) n++; return n;
}

// Coordenadas baricêntricas do ponto em um triângulo da malha; null se estiver fora de todos.
export function locate(verts, tris, x, y) {
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]], ax = verts[a * 2], ay = verts[a * 2 + 1], bx = verts[b * 2], by = verts[b * 2 + 1], cx = verts[c * 2], cy = verts[c * 2 + 1];
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-12) continue;
    const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d, w = 1 - u - v;
    if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) return { tri: [a, b, c], w: [u, v, w] };
  }
  return null;
}
export function nearestVertex(verts, x, y, r) { let best = -1, bd = r * r; for (let i = 0; i < verts.length; i += 2) { const d = (verts[i] - x) ** 2 + (verts[i + 1] - y) ** 2; if (d < bd) { bd = d; best = i / 2; } } return best; }

// Refaz os triângulos depois de adicionar ou tirar pontos. keepFn(x, y) diz se um ponto pertence à peça.
export function retriangulate(verts, keepFn) {
  const tris = delaunay(verts), out = [];
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]], cx = (verts[a * 2] + verts[b * 2] + verts[c * 2]) / 3, cy = (verts[a * 2 + 1] + verts[b * 2 + 1] + verts[c * 2 + 1]) / 3;
    if (keepFn(cx, cy)) out.push(a, b, c);
  }
  return out;
}
