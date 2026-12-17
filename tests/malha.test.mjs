// A malha automática cobre o desenho inteiro: nada cortado nas bordas.
import { autoMesh, uncovered } from '../js/rig/mesh.js';
import { meshStep } from '../js/rig/store.js';
let bad = 0; const ok = (n, c) => { console.log((c ? 'PASS ' : 'FALHA ') + n); if (!c) bad++; };
const mk = (w, h, f) => { const a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = f(x, y) ? 255 : 0; return { w, h, a }; };
const shapes = { círculo: [305, 305, (x, y) => Math.hypot(x - 152, y - 152) < 150], queixo: [231, 317, (x, y) => ((x - 115) / 113) ** 2 + ((y - 120) / 194) ** 2 < 1 && y > 2], 'linha fina': [400, 9, (x, y) => Math.abs(y - 4) < 2], 'folha cheia': [123, 77, () => true], 'fio diagonal': [300, 280, (x, y) => Math.abs(x - y * 1.05) < 1.5], pequeno: [9, 7, () => true], 'duas partes': [500, 200, (x, y) => Math.hypot(x - 60, y - 100) < 55 || Math.hypot(x - 440, y - 100) < 55] };
for (const [n, [w, h, f]] of Object.entries(shapes)) for (const k of [0.65, 1, 1.5]) { const m = mk(w, h, f), g = autoMesh(m, meshStep(w, h, k)), miss = uncovered(m, g.verts, g.tris); const lim = g.verts.every((v, i) => v >= 0 && v <= (i % 2 ? h : w)); ok(`${n} (densidade ${k}): ${miss} pixels fora, ${g.verts.length / 2} pontos`, miss === 0 && lim); }
console.log(bad ? `\n${bad} FALHAS` : '\nTodos os testes passaram.'); process.exit(bad ? 1 : 0);
