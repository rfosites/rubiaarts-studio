// Guarda o app no tablet para abrir sem internet.
// Código do app: busca a versão nova e usa a guardada se não houver rede. Bibliotecas: sempre a guardada.
const APP = 'vt-app-20', LIB = 'vt-lib-1';
const APP_FILES = ['./', 'index.html', 'arte.html', 'kemono.html', 'aprender.html', 'estudio.html', 'rig.html', 'css/rig.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'css/app.css', 'css/arte.css', 'css/base.css', 'js/app.js', 'js/arte.js', 'js/audio.js', 'js/aulas.js', 'js/character.js', 'js/db.js', 'js/engine.js', 'js/figs.js', 'js/film.js', 'js/gif.js', 'js/kemono.js', 'js/live2d.js', 'js/paint.js', 'js/parts.js', 'js/pratica.js', 'js/recorder.js', 'js/settings.js', 'js/stage.js', 'js/tracker.js', 'js/ui.js', 'js/rig/app.js', 'js/rig/autorig.js', 'js/rig/engine.js', 'js/rig/expressions.js', 'js/rig/mesh.js', 'js/rig/physics.js', 'js/rig/render.js', 'js/rig/runtime.js', 'js/rig/store.js', 'js/rig/keywords.js', 'js/rig/objrig.js', 'js/rig/advanced.js', 'js/rig/cubism.js', 'js/rig/override.js', 'js/rig/voz.js', 'js/history.js', 'js/perf.js', 'js/frames.js', 'js/webm.js', 'js/ajustes.js', 'js/cores.js', 'js/backup.js', 'js/rig/diag.js', 'js/importar.js', 'js/painel.js', 'js/rig/comps.js', 'js/rig/mapa.js'];
const LIB_FILES = ['vendor/fflate.js', 'vendor/ag-psd.js', 'vendor/mp4-muxer.mjs', 'vendor/live2d/live2dcubismcore.min.js', 'vendor/live2d/pixi.min.js', 'vendor/live2d/cubism4.min.js', 'vendor/mediapipe/vision_bundle.mjs', 'vendor/mediapipe/face_landmarker.task', 'vendor/mediapipe/wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await (await caches.open(APP)).addAll(APP_FILES.map((f) => new Request(f, { cache: 'reload' })));
    const lib = await caches.open(LIB);
    for (const f of LIB_FILES) if (!await lib.match(f)) await lib.add(f);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (/^vt-(app|lib)-/.test(k) && k !== APP && k !== LIB) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(url.pathname.includes('/vendor/') ? library(e.request) : fresh(e.request));
});
async function library(req) {
  const c = await caches.open(LIB), hit = await c.match(req); if (hit) return hit;
  const r = await fetch(req); if (r.status === 200) await c.put(req, r.clone()); return r;
}
async function fresh(req) {
  const c = await caches.open(APP), hit = await c.match(req, { ignoreSearch: true });
  const net = fetch(req, { cache: 'no-cache' }).then((r) => { if (r.status === 200) c.put(req, r.clone()); return r; });
  if (!hit) return net;
  net.catch(() => {});
  return Promise.race([net.catch(() => hit), new Promise((ok) => setTimeout(() => ok(hit), 2500))]);
}
