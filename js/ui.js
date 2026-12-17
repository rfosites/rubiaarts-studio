// Pecinhas de interface usadas por todos os apps da central.
export const $ = (s, r = document) => r.querySelector(s);
export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'pressed') e.setAttribute('aria-pressed', !!v); else if (k === 'label') { e.setAttribute('aria-label', v); e.title = v; } else if (k === 'css') e.style.cssText = v; else if (k === 'data') Object.assign(e.dataset, v); else e[k] = v;
  }
  e.append(...kids.flat().filter((k) => k != null && k !== false)); return e;
}
const P = {
  home: 'm3.5 11 8.500-7.500 8.500 7.500M6 9.500V20h12V9.500M10 20v-5.500h4V20', undo: 'M8 4 3.500 8.500 8 13M4 8.500h10a6 6 0 0 1 0 12H8', redo: 'm16 4 4.500 4.500L16 13M20 8.500H10a6 6 0 0 0 0 12h6',
  brush: 'm14 6 4 4L8 20H4v-4ZM14 6l2.500-2.500a1.400 1.400 0 0 1 2 0l2 2a1.400 1.400 0 0 1 0 2L18 10', eraser: 'M8.500 20 3 14.500 14 3.500l6.500 6.500-10 10ZM8 9.500l6.500 6.500M8.500 20H21',
  fill: 'm10.500 4 8 8-7.500 7.500-8-8ZM8 1.500l2.500 2.500M3 11.500h15M20.500 15s1.500 2.200 1.500 3.500a1.500 1.500 0 0 1-3 0c0-1.300 1.500-3.500 1.500-3.500Z', pick: 'm13 7 4 4M15 9l-9.500 9.500L3 21l1-4L13.500 7.500M14 5.500l1-1a3 3 0 0 1 4.500 4.500l-1 1Z',
  select: 'M4 8V4h4M11 4h2M16 4h4v4M20 11v2M20 16v4h-4M13 20h-2M8 20H4v-4M4 13v-2',
  lasso: 'M7 15.500C4.500 14.500 3 12.500 3 10c0-3.500 4-6 9-6s9 2.500 9 6-4 6-9 6c-1 0-2-.1-3-.4M7 13.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm0 4c0 2-1 3-2.500 3.500', move: 'M12 2.500v19M2.500 12h19M9 5.500l3-3 3 3M9 18.500l3 3 3-3M5.500 9l-3 3 3 3M18.500 9l3 3-3 3',
  shape: 'M3.500 3.500h10v10h-10ZM10 13.500a5.500 5.500 0 1 0 3.500-3.500', text: 'M5 6V4h14v2M12 4v16M9 20h6', layers: 'm12 3 9 5-9 5-9-5ZM3 12.500l9 5 9-5M3 16.500l9 5 9-5', export: 'M12 15V3.500M7.500 8 12 3.500 16.500 8M4 14v6h16v-6', guide: 'M3 3h18v18H3ZM9 3v18M15 3v18M3 9h18M3 15h18',
  play: 'M7 4.500v15l12-7.500Z', stop: 'M6 6h12v12H6Z', plus: 'M12 4.500v15M4.500 12h15', copy: 'M8 8h12v12H8ZM16 8V4H4v12h4', trash: 'M4 6.500h16M9 6V3.500h6V6M6 6.500 7 20.500h10l1-14M10 10.500v6M14 10.500v6', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z', off: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12ZM4 20 20 4',
  up: 'm5 15 7-7 7 7', down: 'm5 9 7 7 7-7', left: 'm15 5-7 7 7 7', right: 'm9 5 7 7-7 7', onion: 'M9 4a6 6 0 1 0 0 12A6 6 0 0 0 9 4ZM15 8a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z', mic: 'M9 5.500a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11.500a7 7 0 0 0 14 0M12 18.500v3', music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', dice: 'M4 4h16v16H4ZM8.500 8.500v.01M15.500 15.500v.01M15.500 8.500v.01M8.500 15.500v.01M12 12v.01', book: 'M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2ZM12 6v14', film: 'M3 4h18v16H3ZM8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5', face: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8.500 10v1M15.500 10v1M8 14.500c2 2.500 6 2.500 8 0', gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5ZM8 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', star: 'm12 3 2.700 5.800 6.300.8-4.600 4.400 1.200 6.300L12 17.200l-5.600 3.100 1.200-6.300L3 9.600l6.300-.8Z', check: 'm4.500 12.500 5 5 10-11', wand: 'm4 20 11-11M17 3v4M15 5h4M19 11v3M17.500 12.500h3M8 4v3M6.500 5.500h3',
  liquify: 'M4 20c3-1 4-4 7-4s3 3 6 2 3-5 3-8M14 4c2 0 4 2 4 4M9 7a2 2 0 1 0 0 .01', mesh: 'M4 4h16v16H4ZM4 4l16 16M12 4 4 12M20 12l-8 8M12 4l8 8M4 12l8 8', bone: 'M12 12a2 2 0 1 0 0 .01M12 3v7M12 14v7M12 3a9 9 0 0 1 9 9', cam: 'M2.500 7.500A1.500 1.500 0 0 1 4 6h10a1.500 1.500 0 0 1 1.500 1.500v9A1.500 1.500 0 0 1 14 18H4a1.500 1.500 0 0 1-1.500-1.500ZM15.500 11l6-3.500v9l-6-3.500', hand: 'M8 13V5.500a1.500 1.500 0 0 1 3 0V11M11 10V4a1.500 1.500 0 0 1 3 0v6M14 10V5.500a1.500 1.500 0 0 1 3 0V14c0 4-2.500 7-6.500 7S5 18.500 4 16l-1.500-3a1.500 1.500 0 0 1 2.600-1.500L8 15', pts: 'M5 5h.01M19 5h.01M5 19h.01M19 19h.01M12 12h.01M4 4h2v2H4ZM18 4h2v2h-2ZM4 18h2v2H4ZM18 18h2v2h-2ZM11 11h2v2h-2Z', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M9 9h6v6H9Z', key: 'M12 3 20 12l-8 9-8-9Z', curve: 'M3 17C8 17 7 7 12 7s4 10 9 10M3 7h.01M21 7h.01M3 7v10M21 7v10',
};
export function icon(n) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', P[n] || P.star); s.append(p); return s; }
let tt;
export function toast(msg, ms = 3500) { let t = $('#toast'); if (!t) { t = el('div', { id: 'toast', role: 'status' }); document.body.append(t); } t.textContent = msg; requestAnimationFrame(() => t.classList.add('on')); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }
// Janela simples. build(close) devolve os elementos; o que for passado a close() vira o resultado.
export function ask(title, build) {
  return new Promise((ok) => { const d = el('dialog'); let out = null; const close = (v = null) => { out = v; d.close(); }; d.append(el('h2', {}, title), ...[build(close)].flat().filter(Boolean)); d.onclose = () => { d.remove(); ok(out); }; document.body.append(d); d.showModal(); });
}
export const confirmBox = (title, text, yes = 'Apagar') => ask(title, (c) => [el('p', { css: 'margin-top:10px' }, text), el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c(true) }, yes), el('button', { onclick: () => c(false) }, 'Cancelar'))]);
// App nativo (APK): salva pela ponte do Android em Downloads/Kemono Studio, em pedaços (vídeos grandes).
export const isNative = () => !!window.KemonoNative;
async function nativeSave(blob, name) {
  try {
    const N = window.KemonoNative, id = N.begin(name, blob.type || 'application/octet-stream'), step = 768 * 1024; if (!id) throw new Error('sem espaço');
    for (let o = 0; o < blob.size; o += step) { const b = new Uint8Array(await blob.slice(o, o + step).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); if (!N.append(id, btoa(t))) throw new Error('falha ao gravar'); }
    const r = N.finish(id); toast(r.startsWith('ERRO') ? 'Não consegui salvar. ' + r : 'Salvo em ' + r, 4500);
  } catch (e) { toast('Não consegui salvar: ' + e.message, 5000); }
}
export function download(blob, name) { if (isNative()) return nativeSave(blob, name); const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
export async function deliver(blob, name) { // oferece compartilhar ou baixar
  const file = new File([blob], name, { type: blob.type }), can = navigator.canShare?.({ files: [file] }); const url = URL.createObjectURL(blob), css = 'display:block;max-width:100%;max-height:50dvh;margin:14px auto 0;border-radius:10px;background:#c9d3da';
  await ask('Pronto!', (c) => [blob.type.startsWith('video') ? el('video', { src: url, controls: true, loop: true, css }) : blob.type.startsWith('image/') && !name.endsWith('.psd') ? el('img', { src: url, alt: '', css }) : el('p', { css: 'margin-top:10px' }, name),
    el('div', { className: 'row' }, can && el('button', { className: 'primary', onclick: () => navigator.share({ files: [file] }).catch(() => {}) }, 'Compartilhar'), el('button', { className: can ? '' : 'primary', onclick: () => { download(blob, name); if (!isNative()) toast('Foi para a pasta Downloads.'); } }, 'Baixar'), el('button', { onclick: () => c() }, 'Fechar'))]);
  URL.revokeObjectURL(url);
}
export const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'arte';
// Formato do anime -> tamanho em pixels. Aceita '16:9' e afins, ou personalizado como '1000x800'.
export function dims(f) { const m = /^(\d+)x(\d+)$/.exec(f || ''), [w, h] = m ? [+m[1], +m[2]] : { '9:16': [720, 1280], '1:1': [1080, 1080], '4:5': [1080, 1350], '4:3': [1200, 900], '21:9': [1680, 720] }[f] || [1280, 720]; return { w, h }; }
export const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('ra-' + k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem('ra-' + k, JSON.stringify(v)) };
// Marca o dia de hoje como "dia de arte".
export function artDay() { const d = store.get('days', []), t = day(); if (!d.includes(t)) store.set('days', [...d, t].slice(-400)); }
export function offline() { if ('serviceWorker' in navigator && isSecureContext && !window.KemonoNative) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e)); }
