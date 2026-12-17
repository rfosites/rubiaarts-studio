// Painéis que soltam, encaixam, mudam de tamanho e se escondem. O estado fica em S: { m: 'preso' | 'solto' | 'fora', x, y, w, h }.
import { el } from './ui.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Mantém o painel solto inteiro na tela, com a barra sempre alcançável.
export function fitBox(s, W, H) { const w = clamp(s.w || 300, 200, Math.max(200, Math.min(620, W - 16))), h = clamp(s.h || 460, 160, Math.max(160, H - 70)); return { w, h, x: clamp(s.x ?? W - w - 24, 4, Math.max(4, W - w - 4)), y: clamp(s.y ?? 80, 4, Math.max(4, H - h - 40)) }; }

// o: { name, minW, side(): 'left' | 'right', flip(lado), save(), after() }
export function panel(ed, node, S, o) {
  const bar = el('div', { className: 'pbar' }), edge = el('div', { className: 'pedge', role: 'separator', label: 'Largura do painel ' + o.name }), size = el('div', { className: 'psize', label: 'Tamanho do painel ' + o.name }), tab = el('button', { className: 'ptab', onclick: () => set('preso') }, o.name), wide = () => innerWidth > (o.minW || 820);
  const set = (m) => { S.m = m; show(); o.save(); o.after?.(); };
  function show() {
    const on = wide(), m = on ? S.m || 'preso' : 'preso'; node.classList.toggle('solto', m === 'solto'); node.classList.toggle('fora', m === 'fora'); bar.hidden = size.hidden = m !== 'solto'; tab.hidden = m !== 'fora'; edge.hidden = !on || m !== 'preso'; const L = o.side() === 'left'; tab.classList.toggle('l', L);
    if (m === 'solto') { const b = fitBox(S, innerWidth, innerHeight); node.style.cssText = `left:${b.x}px;top:${b.y + 38}px;width:${b.w}px;height:${b.h - 38}px`; bar.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px`; size.style.cssText = `left:${b.x + b.w - 26}px;top:${b.y + b.h - 26}px`; } else { node.style.cssText = on && S.dw ? `width:${S.dw}px` : ''; requestAnimationFrame(place); }
  }
  function place() { if (edge.hidden) return; const r = node.getBoundingClientRect(); if (!r.width) { edge.style.display = 'none'; return; } edge.style.cssText = `left:${(o.side() === 'left' ? r.right : r.left) - 7}px;top:${r.top}px;height:${r.height}px`; }
  const drag = (h, start, move, end) => { let a = null; h.addEventListener('pointerdown', (e) => { if (e.target.closest('button') && e.target !== h) return; e.preventDefault(); h.setPointerCapture(e.pointerId); a = { x: e.clientX, y: e.clientY, s: start() }; }); h.addEventListener('pointermove', (e) => { if (a) move(a.s, e.clientX - a.x, e.clientY - a.y, e); }); const up = (e) => { if (!a) return; a = null; end?.(e); o.save(); o.after?.(); }; h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up); };
  drag(bar, () => fitBox(S, innerWidth, innerHeight), (b, dx, dy, e) => { Object.assign(S, { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h }); Object.assign(S, fitBox(S, innerWidth, innerHeight)); bar.classList.toggle('gruda', e.clientX < 26 || e.clientX > innerWidth - 26); show(); }, (e) => { bar.classList.remove('gruda'); const L = e.clientX < 26, R = e.clientX > innerWidth - 26; if (L || R) { o.flip?.(L ? 'left' : 'right'); set('preso'); } });
  drag(size, () => fitBox(S, innerWidth, innerHeight), (b, dx, dy) => { Object.assign(S, fitBox({ ...b, w: b.w + dx, h: b.h + dy }, innerWidth, innerHeight)); S.x = b.x; S.y = b.y; show(); });
  drag(edge, () => node.getBoundingClientRect().width, (w, dx) => { S.dw = Math.round(clamp(w + (o.side() === 'left' ? dx : -dx), 200, Math.min(620, innerWidth * 0.5))); node.style.width = S.dw + 'px'; place(); o.live?.(); });
  bar.append(el('b', {}, '⋮⋮ ' + o.name), el('button', { onclick: () => set('preso') }, 'Encaixar'), el('button', { label: 'Esconder ' + o.name, onclick: () => set('fora') }, '×')); for (const x of [bar, edge, size, tab]) x.dataset.of = node.id; ed.append(bar, edge, size, tab); addEventListener('resize', () => show()); new ResizeObserver(place).observe(node); show();
  return { set, show, use(n) { S = n; show(); }, get mode() { return S.m || 'preso'; }, reset() { for (const k of Object.keys(S)) delete S[k]; show(); } };
}
export const panelButtons = (p, name, after) => [['preso', 'Encaixado'], ['solto', 'Solto'], ['fora', 'Escondido']].map(([m, n]) => el('button', { pressed: p.mode === m, label: name + ': ' + n, onclick: () => { p.set(m); after(); } }, n));
export const THEMES = [['', 'Claro'], ['escuro', 'Escuro'], ['contraste', 'Alto contraste']];
export const getTheme = () => localStorage.getItem('kemono-tema') || '';
export function setTheme(t) { if (t) localStorage.setItem('kemono-tema', t); else localStorage.removeItem('kemono-tema'); document.documentElement.dataset.theme = t; }
