// Medidor de desempenho: liga com ?perf=1 no endereço (fica ligado até ?perf=0).
// Mostra quadros por segundo, tempo de cada quadro e atraso da caneta até a tela.
const on = (() => { const q = new URLSearchParams(location.search).get('perf'); if (q != null) localStorage.setItem('ra-perf', q === '1' ? '1' : ''); return !!localStorage.getItem('ra-perf'); })();
const s = { frames: 0, work: 0, worst: 0, skipped: 0, lag: [], t0: performance.now(), box: null, last: {} };
function show() {
  const now = performance.now(), dt = (now - s.t0) / 1000; if (dt < 1) return;
  const lag = s.lag.length ? s.lag.reduce((a, b) => a + b, 0) / s.lag.length : 0;
  s.last = { fps: Math.round(s.frames / dt), ms: +(s.work / Math.max(1, s.frames - s.skipped)).toFixed(1), worst: +s.worst.toFixed(1), lag: +lag.toFixed(1), mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null };
  if (on) { s.box ??= Object.assign(document.body.appendChild(document.createElement('div')), { style: 'position:fixed;right:6px;bottom:6px;z-index:99;background:#221d33;color:#fff;font:700 12px/1.4 monospace;padding:6px 9px;border-radius:9px;pointer-events:none;white-space:pre' }); s.box.textContent = `${s.last.fps} qps · quadro ${s.last.ms} ms (pior ${s.last.worst})\ncaneta→tela ${s.last.lag} ms${s.last.mem ? ' · ' + s.last.mem + ' MB' : ''}`; }
  Object.assign(s, { frames: 0, work: 0, worst: 0, skipped: 0, lag: [], t0: now });
}
export const perf = {
  on,
  frame(ms, skipped = false) { s.frames++; if (skipped) s.skipped++; else { s.work += ms; s.worst = Math.max(s.worst, ms); } show(); },
  input(ts) { s.lag.push(performance.now() - ts); if (s.lag.length > 200) s.lag.shift(); },
  get stats() { return s.last; },
};
window.__perf = perf;
