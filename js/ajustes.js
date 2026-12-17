// Personalização do ateliê: pincéis próprios, atalhos de teclado e organização da tela.
import { panelButtons, THEMES, getTheme, setTheme } from './painel.js';
import { BRUSHES } from './engine.js';
import { el, ask, toast, deliver, confirmBox } from './ui.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), num = (v, a, b, d) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);
const TIPS = { ink: 'Nanquim (linha lisa)', grain: 'Lápis (granulado)', bristle: 'Cerdas', round: 'Tinta', water: 'Aquarela', soft: 'Aerógrafo', flat: 'Marcador (chato)' };
const newKey = () => 'meu-' + Math.random().toString(36).slice(2, 8);
export const isMine = (id) => id.startsWith('meu-');
// Confere os valores: um arquivo importado estragado não pode quebrar o desenho.
export function cleanBrush(b) {
  if (!b || !Object.hasOwn(TIPS, b.tip)) return null;
  return { name: String(b.name || 'Meu pincel').slice(0, 24), tip: b.tip, size: num(b.size, 0, 1, 0.5), op: num(b.op, 0, 1, 0), def: Math.round(num(b.def, 1, 306, 12)), opacity: num(b.opacity, 0.05, 1, 1), ...(b.tip === 'ink' ? {} : { gap: num(b.gap, 0.02, 1, 0.1), flow: num(b.flow, 0.02, 1, 0.6), soft: num(b.soft, 0, 1, 0) }) };
}
export function loadBrushes(opt) {
  for (const k of Object.keys(BRUSHES)) if (isMine(k)) delete BRUSHES[k];
  for (const [k, b] of Object.entries(opt.brushes || {})) { const c = isMine(k) && cleanBrush(b); if (c) BRUSHES[k] = c; } if (!BRUSHES[opt.brush]) opt.brush = 'lapis';
}
// id: pincel de partida. Os prontos nunca são alterados: viram uma cópia sua.
export async function editBrush(opt, id) {
  const mine = isMine(id), b = { gap: 0.1, flow: 0.6, soft: 0, opacity: 1, ...BRUSHES[id] }; if (!mine) b.name = 'Meu ' + b.name.toLowerCase();
  const r = await ask(mine ? 'Ajustar pincel' : 'Novo pincel', (c) => {
    const n = el('input', { type: 'text', value: b.name, maxLength: 24, oninput: () => { b.name = n.value; } }), box = el('div', {}), t = el('select', { onchange: () => { b.tip = t.value; show(); } }, Object.entries(TIPS).map(([k, v]) => el('option', { value: k, selected: k === b.tip }, v)));
    const s = (k, l, a, z, st = 0.01) => { const o = el('b', {}), w = () => { o.textContent = z > 1.5 ? b[k] : Math.round(b[k] * 100) + '%'; }; w(); return el('label', { className: 'f' }, l + ' ', o, el('input', { type: 'range', min: a, max: z, step: st, value: b[k], css: 'width:100%', oninput: (e) => { b[k] = +e.target.value; w(); } })); };
    const show = () => box.replaceChildren(s('def', 'Grossura inicial', 1, 306, 1), s('opacity', 'Opacidade máxima', 0.05, 1), s('size', 'Pressão muda a grossura', 0, 1), ...(b.tip === 'ink' ? [] : [s('op', 'Pressão muda a força', 0, 1), s('flow', 'Tinta por toque', 0.02, 1), s('gap', 'Espaço entre os toques', 0.02, 1), ...(b.tip === 'round' ? [s('soft', 'Suavidade da borda', 0, 1)] : [])])); show();
    return [el('label', { className: 'f' }, 'Nome', n), el('label', { className: 'f' }, 'Ponta', t), box, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c('ok') }, 'Salvar'), mine && el('button', { className: 'danger', onclick: () => c('del') }, 'Apagar'), el('button', { onclick: () => c() }, 'Cancelar'))];
  });
  if (!r) return null; opt.brushes ||= {};
  if (r === 'del') { if (!await confirmBox('Apagar este pincel?', 'Os desenhos feitos com ele não mudam.')) return null; delete opt.brushes[id]; loadBrushes(opt); return opt.brush; }
  const k = mine ? id : newKey(); opt.brushes[k] = cleanBrush(b); delete opt.sizes[k]; opt.brush = k; loadBrushes(opt); return k;
}
export function shareBrushes(opt) { const l = Object.values(opt.brushes || {}); if (!l.length) return toast('Crie um pincel seu primeiro.'); return deliver(new Blob([JSON.stringify({ app: 'kemono-pinceis', v: 1, pinceis: l }, null, 1)], { type: 'application/json' }), 'pinceis-kemono.json'); }
export const readBrushes = (text) => { const j = JSON.parse(text); return (j?.app === 'kemono-pinceis' && Array.isArray(j.pinceis) ? j.pinceis : []).slice(0, 100).map(cleanBrush).filter(Boolean); };
export function importBrushes(opt, done) {
  const i = el('input', { type: 'file', accept: '.json,application/json' }); i.onchange = async () => {
    let l = []; try { l = readBrushes(await i.files[0].text()); } catch {} if (!l.length) return toast('Esse arquivo não é um conjunto de pincéis do Kemono Studio.', 5000);
    opt.brushes ||= {}; for (const b of l) opt.brushes[newKey()] = b; loadBrushes(opt); done(); toast(l.length > 1 ? l.length + ' pincéis importados.' : 'Pincel importado.');
  }; i.click();
}

// ---------- atalhos ----------
export const combo = (e) => { const k = e.key === ' ' ? 'espaço' : e.key.toLowerCase(); return [(e.ctrlKey || e.metaKey) && 'ctrl', e.altKey && 'alt', e.shiftKey && (k.length > 1 || /[a-z]/.test(k)) && 'shift', k].filter(Boolean).join('+'); };
// acts: { id: [nome, tecla padrão, função, só em animação] }
export const keyOfAct = (opt, acts, id) => opt.keys?.[id] ?? acts[id][1];
export function runKey(opt, acts, e, anim) { const k = combo(e); for (const id of Object.keys(acts)) if (keyOfAct(opt, acts, id) === k && (!acts[id][3] || anim)) { e.preventDefault(); acts[id][2](); return true; } return false; }
export function keysMenu(opt, acts, keep) {
  return ask('Atalhos de teclado', (c) => {
    const box = el('div', { css: 'max-height:55dvh;overflow:auto;margin-top:10px' }); let wait = null;
    const show = () => box.replaceChildren(...Object.entries(acts).map(([id, a]) => el('div', { className: 'row', css: 'justify-content:space-between;margin-bottom:4px;flex-wrap:nowrap' }, el('span', {}, a[0]), el('button', { className: wait === id ? 'primary' : '', onclick: () => { wait = id; show(); box.querySelector('.primary')?.focus(); } }, wait === id ? 'Aperte a tecla…' : keyOfAct(opt, acts, id) || 'sem tecla'))));
    box.addEventListener('keydown', (e) => {
      if (!wait || ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); const k = e.key === 'Escape' ? null : ['Backspace', 'Delete'].includes(e.key) ? '' : combo(e);
      if (k !== null) { opt.keys ||= {}; if (k) for (const id of Object.keys(acts)) if (id !== wait && keyOfAct(opt, acts, id) === k) opt.keys[id] = ''; opt.keys[wait] = k; keep(); } wait = null; show();
    }); show();
    return [el('p', { className: 'soft', css: 'font-size:14px;margin-top:8px' }, 'Toque num atalho e aperte a tecla nova. Backspace deixa sem tecla. Cada tecla serve para uma coisa só.'), box, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => c() }, 'Pronto'), el('button', { onclick: () => { delete opt.keys; wait = null; keep(); show(); } }, 'Voltar ao padrão'))];
  });
}

// ---------- organização da tela ----------
const UI0 = { flip: false, top: false, side: 266, thin: false }, copy = (o) => JSON.parse(JSON.stringify(o));
const order = (u, tools) => { const o = u.ord || [], at = (k) => { const i = o.indexOf(k); return i < 0 ? tools.findIndex((t) => t[0] === k) : i; }; return [...tools].sort((a, b) => at(a[0]) - at(b[0])); };
export function applyLayout(opt, ed) { const u = { ...UI0, ...opt.ui }; ed.classList.toggle('flip', u.flip); ed.classList.toggle('time-top', u.top); ed.classList.toggle('thin', u.thin); ed.style.setProperty('--side', clamp(u.side, 200, 460) + 'px'); }
export function layoutMenu(opt, ed, keep, after, { panel: P, tools } = {}) {
  return ask('Organizar a tela', (c) => {
    const box = el('div', {}), up = () => { applyLayout(opt, ed); after(); keep(); show(); };
    const guard = async () => { const n = await ask('Nome da organização', (k) => { const x = el('input', { type: 'text', value: 'Organização ' + (Object.keys(opt.layouts || {}).length + 1), maxLength: 24, css: 'margin-top:12px' }); return [x, el('div', { className: 'row' }, el('button', { className: 'primary', onclick: () => k(x.value.trim()) }, 'Salvar'))]; }); if (n) { (opt.layouts ||= {})[n] = copy({ ui: opt.ui, grade: !!opt.grade, byTime: !!opt.byTime, tz: opt.tz || 1 }); up(); } };
    const show = () => {
      const u = (opt.ui = { ...UI0, ...opt.ui }), t = (k, n) => el('button', { pressed: u[k], onclick: () => { u[k] = !u[k]; up(); } }, n), L = opt.layouts || {};
      box.replaceChildren(...[el('div', { className: 'row', css: 'margin-top:12px' }, t('flip', 'Ferramentas à direita (canhoto)'), t('top', 'Linha do tempo em cima'), t('thin', 'Botões menores')), el('label', { className: 'f' }, 'Largura do painel lateral', el('input', { type: 'range', min: 200, max: 460, step: 2, value: u.side, css: 'width:100%', oninput: (e) => { u.side = +e.target.value; if (u.p) delete u.p.dw; applyLayout(opt, ed); P?.show(); }, onchange: up })),
        P && el('p', { className: 'f' }, 'Painel de cores e camadas'), P && el('div', { className: 'row', css: 'margin-top:6px' }, panelButtons(P, 'Painel', up)), P && el('p', { className: 'soft', css: 'font-size:13px;margin-top:4px' }, 'Solto, arraste pela barra de cima. Leve até a borda da tela para encaixar daquele lado. Numa tela estreita ele vira gaveta.'),
        el('p', { className: 'f' }, 'Tema'), el('div', { className: 'row', css: 'margin-top:6px' }, THEMES.map(([k, n]) => el('button', { pressed: getTheme() === k, onclick: () => { setTheme(k); show(); } }, n))),
        tools && el('p', { className: 'f' }, 'Barra de ferramentas'), tools && el('div', { css: 'margin-top:6px' }, order(u, tools).map(([k, n], i, l) => el('div', { className: 'row', css: 'margin:0 0 4px;flex-wrap:nowrap' }, el('button', { css: 'flex:1;justify-content:flex-start;min-height:36px;font-size:13.5px', pressed: !(u.off || []).includes(k), onclick: () => { u.off = (u.off || []).includes(k) ? u.off.filter((x) => x !== k) : [...(u.off || []), k]; if (u.off.length >= tools.length) u.off.pop(); up(); } }, n.split(':')[0]), ...[[-1, '↑', 'Subir '], [1, '↓', 'Descer ']].map(([d, t2, a]) => el('button', { css: 'min-height:36px', label: a + n.split(':')[0], disabled: !l[i + d], onclick: () => { const o = l.map((x) => x[0]); [o[i], o[i + d]] = [o[i + d], o[i]]; u.ord = o; up(); } }, t2))))),
        el('p', { className: 'f' }, 'Minhas organizações'), el('div', { className: 'row' }, Object.keys(L).map((n) => el('span', { className: 'row', css: 'gap:2px' }, el('button', { onclick: () => { Object.assign(opt, copy(L[n])); up(); } }, n), el('button', { label: 'Apagar ' + n, onclick: () => { delete L[n]; up(); } }, '×'))), el('button', { onclick: guard }, '+ Guardar a atual'))].filter(Boolean));
    }; show();
    return [box, el('div', { className: 'row', css: 'margin-top:14px' }, el('button', { className: 'primary', onclick: () => c() }, 'Pronto'), el('button', { onclick: () => { opt.ui = { ...UI0 }; up(); } }, 'Voltar ao padrão'))];
  });
}
