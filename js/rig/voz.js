// Vogal pela ressonância da boca (formantes F1 e F2), medida por predição linear (LPC).
// É uma estimativa para mexer a boca, não um reconhecimento de fala. Com a calibração, usa as vogais da própria pessoa.
const bark = (f) => 13 * Math.atan(0.00076 * f) + 3.5 * Math.atan((f / 7500) ** 2);
export const TEMPLATES = [ // voz grave e voz aguda (Hz)
  { A: [730, 1250], E: [480, 1900], I: [290, 2250], O: [480, 870], U: [310, 760] },
  { A: [930, 1500], E: [560, 2350], I: [340, 2750], O: [560, 1000], U: [370, 880] },
];
export function formants(td, rate) {
  const D = Math.max(1, Math.round(rate / 11025)), n = Math.floor(td.length / D), x = new Float64Array(n), hz = rate / D, P = 12; let prev = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < D; j++) s += td[i * D + j]; s /= D; x[i] = (s - 0.95 * prev) * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / (n - 1))); prev = s; }
  const r = []; for (let k = 0; k <= P; k++) { let s = 0; for (let i = k; i < n; i++) s += x[i] * x[i - k]; r.push(s); } if (r[0] < 1e-12) return null; r[0] *= 1.0005;
  let a = [1], e = r[0]; for (let i = 1; i <= P; i++) { let k = 0; for (let j = 0; j < i; j++) k += a[j] * r[i - j]; k = -k / e; const b = [...a, 0]; for (let j = 1; j <= i; j++) b[j] = (a[j] || 0) + k * (a[i - j] || 0); a = b; e *= 1 - k * k; }
  const env = [], step = 20, lo = 200; for (let f = lo; f < Math.min(3800, hz / 2 - 100); f += step) { let re = 0, im = 0; const w = 2 * Math.PI * f / hz; for (let k = 0; k <= P; k++) { re += a[k] * Math.cos(w * k); im -= a[k] * Math.sin(w * k); } env.push(-Math.log(re * re + im * im)); }
  const pk = []; for (let i = 0; i < env.length; i++) if ((i === 0 || env[i] > env[i - 1]) && env[i] >= (env[i + 1] ?? -1e9) && i < env.length - 1) pk.push(lo + i * step);
  const f1 = pk.find((f) => f < 1150); if (!f1) return null; const f2 = pk.find((f) => f > f1 + 180) ?? f1 + 450; return [f1, f2];
}
export function nearest([f1, f2], cal = null) {
  let best = 'A', d = Infinity; const full = cal && 'AIUEO'.split('').every((v) => cal[v]), sets = full ? [cal] : TEMPLATES;
  for (const T of sets) for (const v of 'AEIOU') { const q = (bark(f1) - bark(T[v][0])) ** 2 + 0.45 * (bark(f2) - bark(T[v][1])) ** 2; if (q < d) { d = q; best = v; } } return best;
}

// Lê um AnalyserNode (microfone ou arquivo): volume suavizado e vogal.
export class VoiceReader {
  constructor(analyser) { this.an = analyser; analyser.fftSize = 2048; this.td = new Float32Array(2048); this.level = 0; this.vowel = 'N'; this.f = null; this.last = []; }
  read(gate = 0.02, gain = 1, cal = null) {
    this.an.getFloatTimeDomainData(this.td); let s = 0; for (const v of this.td) s += v * v;
    const target = Math.max(0, Math.min(1, (Math.sqrt(s / this.td.length) - gate) * 9 * gain)); this.level += (target - this.level) * (target > this.level ? 0.6 : 0.25);
    if (this.level < 0.08) { this.vowel = 'N'; this.last = []; this.f = null; return this; }
    const f = formants(this.td, this.an.context.sampleRate); if (!f) return this; this.f = f;
    this.last.push(nearest(f, cal)); if (this.last.length > 5) this.last.shift(); // a mais frequente das últimas leituras: a boca não fica tremendo entre duas
    const c = {}; for (const v of this.last) c[v] = (c[v] || 0) + 1; this.vowel = this.last.reduce((a, b) => (c[b] >= c[a] ? b : a)); return this;
  }
}
