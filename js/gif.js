// Gera um GIF animado. frames: [{ canvas, ms }]
export function makeGif(frames) {
  const w = frames[0].canvas.width, h = frames[0].canvas.height, datas = frames.map((f) => f.canvas.getContext('2d').getImageData(0, 0, w, h).data);
  const pal = palette(datas), map = new Int16Array(32768).fill(-1), out = [];
  const u16 = (v) => out.push(v & 255, v >> 8 & 255), str = (s) => { for (const c of s) out.push(c.charCodeAt(0)); };
  const near = (r, g, b) => { let m = 1e9, k = 0; for (let i = 0; i < pal.length; i++) { const p = pal[i], d = (p[0] - r) ** 2 * 2 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 3; if (d < m) { m = d; k = i; } } return k; };
  str('GIF89a'); u16(w); u16(h); out.push(0xf7, 0, 0);
  for (let i = 0; i < 256; i++) out.push(...(pal[i] || [0, 0, 0]));
  out.push(0x21, 0xff, 11); str('NETSCAPE2.0'); out.push(3, 1, 0, 0, 0);
  datas.forEach((d, n) => {
    const px = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < px.length; i++, j += 4) { const k = d[j] >> 3 << 10 | d[j + 1] >> 3 << 5 | d[j + 2] >> 3; if (map[k] < 0) map[k] = near(d[j], d[j + 1], d[j + 2]); px[i] = map[k]; }
    out.push(0x21, 0xf9, 4, 4); u16(Math.max(2, Math.round(frames[n].ms / 10))); out.push(0, 0, 0x2c); u16(0); u16(0); u16(w); u16(h); out.push(0, 8);
    const b = lzw(px); for (let i = 0; i < b.length; i += 255) { const s = b.slice(i, i + 255); out.push(s.length); for (const v of s) out.push(v); } out.push(0);
  });
  out.push(0x3b); return new Blob([new Uint8Array(out)], { type: 'image/gif' });
}

// Paleta de 256 cores por corte mediano.
function palette(datas) {
  const hist = new Map(); let total = 0; for (const d of datas) total += d.length / 4; const step = Math.max(1, Math.floor(total / 400000)) * 4;
  for (const d of datas) for (let i = 0; i < d.length; i += step) { const k = d[i] >> 3 << 10 | d[i + 1] >> 3 << 5 | d[i + 2] >> 3, e = hist.get(k); if (e) { e[3]++; e[4] += d[i]; e[5] += d[i + 1]; e[6] += d[i + 2]; } else hist.set(k, [k >> 10, k >> 5 & 31, k & 31, 1, d[i], d[i + 1], d[i + 2]]); }
  const range = (b) => { let best = [0, -1]; for (let c = 0; c < 3; c++) { let a = 99, z = -1; for (const e of b) { if (e[c] < a) a = e[c]; if (e[c] > z) z = e[c]; } if (z - a > best[1]) best = [c, z - a]; } return best; };
  let boxes = [[...hist.values()]].map((b) => ({ b, r: range(b) }));
  while (boxes.length < 256) {
    let k = -1, m = 0; boxes.forEach((x, i) => { const s = x.r[1] * Math.sqrt(x.b.length); if (x.b.length > 1 && s > m) { m = s; k = i; } }); if (k < 0) break;
    const { b, r } = boxes[k]; b.sort((p, q) => p[r[0]] - q[r[0]]); const sum = b.reduce((a, e) => a + e[3], 0); let acc = 0, cut = 0; while (cut < b.length - 1 && acc < sum / 2) acc += b[cut++][3]; cut = Math.max(1, cut);
    const p = b.slice(0, cut), q = b.slice(cut); boxes.splice(k, 1, { b: p, r: range(p) }, { b: q, r: range(q) });
  }
  return boxes.map(({ b }) => { let n = 0, r = 0, g = 0, l = 0; for (const e of b) { n += e[3]; r += e[4]; g += e[5]; l += e[6]; } return [Math.round(r / n), Math.round(g / n), Math.round(l / n)]; });
}

function lzw(px) {
  const out = []; let acc = 0, bits = 0, size = 9, next = 258, dict = new Map(); const put = (c) => { acc |= c << bits; bits += size; while (bits >= 8) { out.push(acc & 255); acc >>>= 8; bits -= 8; } };
  put(256); let cur = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = cur << 8 | px[i], f = dict.get(k); if (f !== undefined) { cur = f; continue; }
    put(cur); if (next < 4096) { if (next === 1 << size) size++; dict.set(k, next++); } else { put(256); dict = new Map(); size = 9; next = 258; }
    cur = px[i];
  }
  put(cur); put(257); if (bits) out.push(acc & 255); return out;
}
