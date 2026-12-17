// Abre imagem parada, SVG, GIF animado e vídeo do mesmo jeito: { w, h, dur, at(t), close() }.
// at(t) devolve a imagem daquele segundo, pronta para drawImage. dur 0 = imagem parada.
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// Tamanho de um SVG: width/height em números; senão, a proporção do viewBox.
export function svgSize(text, max = 2048) {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0]; if (!tag) return null; const at = (n) => new RegExp('\\s' + n + '\\s*=\\s*["\']([^"\']+)', 'i').exec(tag)?.[1], px = (v) => (/^\s*[\d.]+(px)?\s*$/.test(v || '') ? parseFloat(v) : 0), vb = (at('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  let w = px(at('width')), h = px(at('height')); if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) { if (!w && !h) { w = vb[2]; h = vb[3]; } else if (!w) w = h * vb[2] / vb[3]; else if (!h) h = w * vb[3] / vb[2]; } if (!(w > 0 && h > 0)) w = h = 512;
  const k = max / Math.max(w, h); return { w: Math.round(w * k) || 1, h: Math.round(h * k) || 1 }; // desenho vetorial: sempre vira imagem no tamanho máximo, sem perder nitidez
}
async function openSvg(file, max) {
  const text = await file.text(), z = svgSize(text, max); if (!z) throw new Error('Esse SVG não é válido.');
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement; if (root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) throw new Error('Esse SVG está danificado.');
  if (!root.getAttribute('viewBox')) { const a = parseFloat(root.getAttribute('width')), b = parseFloat(root.getAttribute('height')); if (a > 0 && b > 0) root.setAttribute('viewBox', `0 0 ${a} ${b}`); } root.setAttribute('width', z.w); root.setAttribute('height', z.h);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(doc)], { type: 'image/svg+xml' })), im = new Image();
  try { im.src = url; await im.decode(); const c = mk(z.w, z.h); c.getContext('2d').drawImage(im, 0, 0, z.w, z.h); return { ...z, dur: 0, at: async () => c, close() {} }; } catch { throw new Error('Não consegui desenhar esse SVG.'); } finally { URL.revokeObjectURL(url); }
}
async function openAnimated(file, type) { // GIF, WebP e PNG animados. null se for parado ou se o navegador não souber
  if (!('ImageDecoder' in globalThis) || !await ImageDecoder.isTypeSupported(type)) return null;
  const d = new ImageDecoder({ data: await file.arrayBuffer(), type }); await d.tracks.ready; await d.completed; const n = d.tracks.selectedTrack?.frameCount || 1; if (n < 2) { d.close(); return null; }
  const ends = []; let t = 0, w = 0, h = 0; for (let i = 0; i < n; i++) { const { image } = await d.decode({ frameIndex: i }); w = image.displayWidth; h = image.displayHeight; const ms = (image.duration || 0) / 1000; t += ms < 20 ? 100 : ms; ends.push(t / 1000); image.close(); } // menos de 20 ms: os navegadores mostram a 100 ms
  let last = -1; const c = mk(w, h), g = c.getContext('2d');
  return { w, h, dur: t / 1000, n, close: () => d.close(), async at(s) { let i = ends.findIndex((e) => s < e - 1e-6); if (i < 0) i = n - 1; if (i !== last) { const { image } = await d.decode({ frameIndex: i }); g.clearRect(0, 0, w, h); g.drawImage(image, 0, 0); image.close(); last = i; } return c; } };
}
const once = (v, ev, ms, msg) => new Promise((ok, no) => { const end = (f, x) => { clearTimeout(t); v.removeEventListener(ev, good); v.removeEventListener('error', bad); f(x); }, good = () => end(ok), bad = () => end(no, new Error(msg)), t = setTimeout(bad, ms); v.addEventListener(ev, good); v.addEventListener('error', bad); });
async function openVideo(file) {
  const url = URL.createObjectURL(file), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; const bad = 'O navegador não conseguiu abrir esse vídeo. Tente MP4 (H.264) ou WebM.';
  const close = () => { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); };
  try {
    v.src = url; if (v.readyState < 2) await once(v, 'loadeddata', 20000, bad); if (!v.videoWidth) throw new Error('Esse arquivo não tem imagem, só som.');
    if (!isFinite(v.duration)) { v.currentTime = 1e7; await once(v, 'durationchange', 8000, bad).catch(() => {}); v.currentTime = 0; await once(v, 'seeked', 8000, bad).catch(() => {}); } if (!isFinite(v.duration) || !(v.duration > 0)) throw new Error('Não consegui saber a duração desse vídeo.');
  } catch (e) { close(); throw e; }
  return { w: v.videoWidth, h: v.videoHeight, dur: v.duration, video: true, close, async at(s) { const t = Math.min(Math.max(0, s + 0.001), Math.max(0, v.duration - 0.02)); if (Math.abs(v.currentTime - t) > 1e-4) { const p = once(v, 'seeked', 15000, 'O vídeo parou de responder.'); v.currentTime = t; await p; } return v; } };
}
export async function openMedia(file, max = 2048) {
  const n = file.name.toLowerCase(), type = file.type || ({ svg: 'image/svg+xml', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska' })[n.split('.').pop()] || '';
  if (type === 'image/svg+xml') return openSvg(file, max); if (type.startsWith('video/')) return openVideo(file);
  if (['image/gif', 'image/webp', 'image/apng', 'image/png'].includes(type)) { const a = await openAnimated(file, type); if (a) return a; }
  const im = await createImageBitmap(file); return { w: im.width, h: im.height, dur: 0, at: async () => im, close: () => im.close() };
}
// Em que segundo da mídia cada quadro da animação cai. Cria só a conta: quantos quadros faltam e de quanto em quanto tempo.
export function schedule(holds, from, fps, seconds, max = 1200) {
  const times = [], need = Math.max(1, Math.round(seconds * fps)); let t = 0, i = from; for (; i < holds.length && t < need; i++) { times.push({ i, t: t / fps }); t += holds[i]; } let add = 0; while (t < need && add < max) { times.push({ i: i++, t: t / fps }); t++; add++; } return { times, add };
}
