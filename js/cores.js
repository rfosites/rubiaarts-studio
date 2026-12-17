// Contas de imagem do desenho: ajuste de cores e máscara de seleção. Trabalham em vetores, sem tela, para poder testar.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------- ajuste de cores ----------
export const ADJ0 = () => ({ hue: 0, sat: 0, light: 0, bright: 0, contrast: 0, black: 0, gamma: 1, white: 255, curve: [0, 64, 128, 191, 255], bal: [0, 0, 0, 0, 0, 0, 0, 0, 0], range: 'todas' });
export const RANGES = { todas: ['Todas as cores'], vermelho: ['Só vermelhos', 0], laranja: ['Só laranjas e pele', 30], amarelo: ['Só amarelos', 60], verde: ['Só verdes', 120], ciano: ['Só cianos', 180], azul: ['Só azuis', 230], roxo: ['Só roxos', 280], rosa: ['Só rosas', 325] };
export const isFlat = (a) => JSON.stringify({ ...a, range: 'todas' }) === JSON.stringify(ADJ0());
export function curveLUT(y) { // passa suave pelos 5 pontos sem ondular (Hermite monotônico)
  const x = [0, 64, 128, 191, 255], d = [], m = []; for (let i = 0; i < 4; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i])); m.push(d[0]); for (let i = 1; i < 4; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])); m.push(d[3]);
  return Float32Array.from({ length: 256 }, (_, v) => { let i = 0; while (i < 3 && v > x[i + 1]) i++; const h = x[i + 1] - x[i], t = (v - x[i]) / h, a = t * t, b = a * t; return clamp((2 * b - 3 * a + 1) * y[i] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * y[i + 1] + (b - a) * h * m[i + 1], 0, 255); });
}
// Muda os pixels no lugar (RGBA). sel: opacidade da seleção por pixel (0 a 255) ou null.
export function adjust(d, A, sel = null) {
  const cv = curveLUT(A.curve), c = A.contrast / 100, k = c >= 0 ? 1 + c * 2 : 1 + c, lut = new Float32Array(256), span = Math.max(1, A.white - A.black); for (let v = 0; v < 256; v++) { let x = clamp((v - A.black) / span, 0, 1) ** (1 / A.gamma) * 255; x = (x - 128) * k + 128 + A.bright * 1.28; lut[v] = cv[Math.round(clamp(x, 0, 255))]; }
  const center = RANGES[A.range]?.[1], hs = A.hue || A.sat || A.light, bal = A.bal.some(Boolean), H = A.hue / 360, S = A.sat / 100, L = A.light / 100;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    if (!d[i + 3]) continue; let w = sel ? sel[p] / 255 : 1; if (!w) continue; const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    if (center !== undefined) { const mx = Math.max(r0, g0, b0), dl = mx - Math.min(r0, g0, b0); if (dl < 8) continue; let h = mx === r0 ? ((g0 - b0) / dl + 6) % 6 : mx === g0 ? (b0 - r0) / dl + 2 : (r0 - g0) / dl + 4; h = Math.abs(h * 60 - center); h = Math.min(h, 360 - h); w *= clamp((40 - h) / 20, 0, 1) * Math.min(1, dl / 40); if (!w) continue; }
    let r = lut[r0], g = lut[g0], b = lut[b0];
    if (bal) { const y = (r * 0.3 + g * 0.59 + b * 0.11) / 255, sh = (1 - y) ** 2, hi = y * y, md = 1 - sh - hi; r += (A.bal[0] * sh + A.bal[3] * md + A.bal[6] * hi) * 0.8; g += (A.bal[1] * sh + A.bal[4] * md + A.bal[7] * hi) * 0.8; b += (A.bal[2] * sh + A.bal[5] * md + A.bal[8] * hi) * 0.8; r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255); }
    if (hs) {
      const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255, dl = mx - mn; let l = (mx + mn) / 2, s = dl ? dl / (1 - Math.abs(2 * l - 1) || 1) : 0, h = !dl ? 0 : mx * 255 === r ? ((g - b) / 255 / dl + 6) % 6 : mx * 255 === g ? (b - r) / 255 / dl + 2 : (r - g) / 255 / dl + 4;
      h = (h / 6 + H + 1) % 1; s = clamp(S > 0 ? s + (1 - s) * S * Math.min(1, s * 4) : s * (1 + S), 0, 1); l = L > 0 ? l + (1 - l) * L : l * (1 + L); const C = (1 - Math.abs(2 * l - 1)) * s, n = l - C / 2;
      const X = C * (1 - Math.abs((h * 6) % 2 - 1)), z = Math.floor(h * 6) % 6, t = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][z]; r = (t[0] + n) * 255; g = (t[1] + n) * 255; b = (t[2] + n) * 255;
    }
    d[i] = Math.round(r0 + (r - r0) * w); d[i + 1] = Math.round(g0 + (g - g0) * w); d[i + 2] = Math.round(b0 + (b - b0) * w);
  }
}

// ---------- seleção: um byte por pixel (0 fora, 255 dentro) ----------
// Região parecida com a cor do ponto. contiguous: só a área ligada ao toque; senão, a folha inteira.
export function region(b, W, H, x0, y0, tol = 40, contiguous = true) {
  const o = (y0 * W + x0) * 4, R = b[o], G = b[o + 1], B = b[o + 2], A = b[o + 3], seen = new Uint8Array(W * H), st = [y0 * W + x0];
  const same = (i) => { const k = i * 4, a = b[k + 3]; if (Math.abs(a - A) > tol * 2.4) return false; return A < 12 || Math.abs(b[k] - R) + Math.abs(b[k + 1] - G) + Math.abs(b[k + 2] - B) <= tol * 2.2; };
  if (!contiguous) { for (let i = 0; i < seen.length; i++) if (same(i)) seen[i] = 1; return seen; }
  while (st.length) {
    let i = st.pop(); if (seen[i]) continue; const row = i - i % W; while (i > row && !seen[i - 1] && same(i - 1)) i--; let up = false, dn = false;
    for (const e = row + W; i < e && !seen[i] && same(i); i++) { seen[i] = 1; if (i >= W) { const k = !seen[i - W] && same(i - W); if (k && !up) st.push(i - W); up = k; } if (i < W * (H - 1)) { const k = !seen[i + W] && same(i + W); if (k && !dn) st.push(i + W); dn = k; } }
  } return seen;
}
function spread(m, w, h, r) { // maior valor num quadrado de lado 2r+1, uma direção por vez
  const pass = (s, n, step, lines, jump) => { const o = new Uint8Array(s.length); for (let l = 0; l < lines; l++) { const q = []; let a = 0; for (let i = 0; i < n + r; i++) { if (i < n) { const v = s[l * jump + i * step]; while (q.length > a && s[l * jump + q[q.length - 1] * step] <= v) q.pop(); q.push(i); } const c = i - r; if (c < 0) continue; while (q[a] < c - r) a++; o[l * jump + c * step] = s[l * jump + q[a] * step]; } } return o; };
  return pass(pass(m, w, 1, h, w), h, w, w, 1);
}
const flip = (m) => m.map((v) => 255 - v);
export function grow(m, w, h, r) { return r > 0 ? spread(m, w, h, Math.round(r)) : r < 0 ? flip(spread(flip(m), w, h, Math.round(-r))) : m; } // r negativo contrai
export function feather(m, w, h, r) { // três borrões de caixa: borda macia
  r = Math.max(1, Math.round(r)); let a = Float32Array.from(m), b = new Float32Array(a.length); const n = 2 * r + 1;
  for (let t = 0; t < 3; t++) { for (const [len, step, lines, jump] of [[w, 1, h, w], [h, w, w, 1]]) { for (let l = 0; l < lines; l++) { const o = l * jump; let s = 0; for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, len - 1) * step]; for (let i = 0; i < len; i++) { b[o + i * step] = s / n; s += a[o + Math.min(len - 1, i + r + 1) * step] - a[o + Math.max(0, i - r) * step]; } } [a, b] = [b, a]; } }
  return Uint8Array.from(a, (v) => Math.round(v));
}
export function combine(a, b, how) { if (!a || how === 'nova') return b; const o = new Uint8Array(a.length); for (let i = 0; i < o.length; i++) o[i] = how === 'somar' ? Math.max(a[i], b[i]) : how === 'tirar' ? Math.min(a[i], 255 - b[i]) : Math.min(a[i], b[i]); return o; }
export const invert = flip;
