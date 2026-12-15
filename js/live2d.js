// Modelos Live2D (.model3.json): importa .zip ou pasta, guarda no tablet e anima com a pose da câmera.
const VENDOR = new URL('../vendor/live2d/', import.meta.url).href;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let libs = null;
function script(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => fail(new Error('Não consegui carregar ' + src));
    document.head.append(s);
  });
}
function loadLibs() {
  libs ??= (async () => {
    await script(VENDOR + 'live2dcubismcore.min.js');
    await script(VENDOR + 'pixi.min.js');
    await script(VENDOR + 'cubism4.min.js');
  })().catch((e) => { libs = null; throw e; });
  return libs;
}

const norm = (p) => {
  const out = [];
  for (const s of p.replaceAll('\\', '/').split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }
  return out.join('/');
};

// Lê os arquivos escolhidos (um .zip ou vários arquivos) e devolve os registros prontos para salvar.
export async function readModelFiles(fileList) {
  const files = new Map();
  for (const f of fileList) {
    if (/\.zip$/i.test(f.name)) {
      const { unzip } = await import('../vendor/fflate.js');
      const data = new Uint8Array(await f.arrayBuffer());
      const entries = await new Promise((ok, fail) => unzip(data, (e, r) => (e ? fail(e) : ok(r))));
      for (const [name, bytes] of Object.entries(entries)) {
        if (!name.endsWith('/') && !name.startsWith('__MACOSX')) files.set(norm(name), new Blob([bytes], { type: mime(name) }));
      }
    } else files.set(norm(f.webkitRelativePath || f.name), new Blob([f], { type: mime(f.name) }));
  }
  const entry = [...files.keys()].filter((k) => /\.model3\.json$/i.test(k));
  if (!entry.length) {
    if ([...files.keys()].some((k) => /\.cmo3$|\.can3$/i.test(k))) throw new Error('Esse é o arquivo de edição do Cubism (.cmo3). No Cubism Editor, use Arquivo > Exportar para SDK e traga a pasta com o .model3.json.');
    if ([...files.keys()].some((k) => /\.moc$|model\.json$/i.test(k))) throw new Error('Esse modelo é do Cubism 2, um formato antigo que o app não abre. Procure a versão com .model3.json.');
    throw new Error('Não achei nenhum arquivo .model3.json. Escolha o .zip completo do modelo.');
  }
  const main = entry[0];
  const base = main.includes('/') ? main.slice(0, main.lastIndexOf('/') + 1) : '';
  const json = JSON.parse(await files.get(main).text());
  const find = finder(files, base);
  const R = json.FileReferences || {};
  const missing = [R.Moc, ...(R.Textures || [])].filter((p) => !p || !find(p));
  if (missing.length) throw new Error('O modelo está incompleto. Falta: ' + missing.join(', '));
  return { name: main.slice(base.length).replace(/\.model3\.json$/i, ''), main, files: [...files].map(([path, blob]) => ({ path, blob })) };
}

// Procura pelo caminho certo; se os arquivos vieram soltos (sem pastas), procura só pelo nome.
function finder(files, base) {
  const byName = new Map([...files.keys()].map((k) => [k.split('/').pop().toLowerCase(), k]));
  return (p) => files.get(norm(base + p)) || files.get(byName.get(p.split('/').pop().toLowerCase()));
}
function mime(n) {
  return /\.png$/i.test(n) ? 'image/png' : /\.jpe?g$/i.test(n) ? 'image/jpeg' : /\.webp$/i.test(n) ? 'image/webp' : /\.json$/i.test(n) ? 'application/json' : 'application/octet-stream';
}

export class Live2DAvatar {
  constructor(rec) { this.rec = rec; this.urls = []; this.pose = null; }

  async load() {
    await loadLibs();
    const PIXI = window.PIXI;
    const files = new Map(this.rec.files.map((f) => [f.path, f.blob]));
    const base = this.rec.main.includes('/') ? this.rec.main.slice(0, this.rec.main.lastIndexOf('/') + 1) : '';
    const find = finder(files, base);
    const json = JSON.parse(await files.get(this.rec.main).text());
    const R = json.FileReferences;
    // Remove o que está citado no modelo mas não veio junto, para não travar o carregamento.
    for (const k of ['Physics', 'Pose', 'UserData', 'DisplayInfo']) if (R[k] && !find(R[k])) delete R[k];
    R.Expressions = (R.Expressions || []).filter((e) => find(e.File));
    for (const g of Object.keys(R.Motions || {})) {
      R.Motions[g] = R.Motions[g].filter((m) => find(m.File)).map(({ Sound, ...m }) => m);
      if (!R.Motions[g].length) delete R.Motions[g];
    }
    json.url = 'modelo/' + this.rec.main;
    const settings = new PIXI.live2d.Cubism4ModelSettings(json);
    const cache = new Map();
    settings.resolveURL = (p) => {
      if (!cache.has(p)) { const u = URL.createObjectURL(find(p) || new Blob([])); this.urls.push(u); cache.set(p, u); }
      return cache.get(p);
    };

    this.canvas = document.createElement('canvas');
    this.renderer = new PIXI.Renderer({ view: this.canvas, width: 16, height: 16, backgroundAlpha: 0, antialias: true, preserveDrawingBuffer: true });
    this.model = await PIXI.live2d.Live2DModel.from(settings, { autoUpdate: false, autoInteract: false });
    this.stage = new PIXI.Container();
    this.stage.addChild(this.model);
    this.w = this.model.width; this.h = this.model.height;

    const im = this.model.internalModel, core = im.coreModel, raw = core._model.parameters;
    this.core = core;
    this.params = new Map();
    raw.ids.forEach((id, i) => this.params.set(id.toLowerCase().replaceAll('_', ''), { i, min: raw.minimumValues[i], max: raw.maximumValues[i], def: raw.defaultValues[i] }));
    im.eyeBlink = undefined; // quem pisca é a câmera (ou o piscar automático do app)
    im.updateNaturalMovements = () => {};
    im.updateFocus = () => this.apply(); // antes da física, para o cabelo acompanhar a cabeça
    this.expressions = (R.Expressions || []).map((e) => e.Name);
    this.motions = Object.entries(R.Motions || {}).flatMap(([group, l]) => (/^idle$/i.test(group) ? [] : l.map((m, index) => ({ group, index, name: m.File.split('/').pop().replace(/\.motion3\.json$/i, '') }))));
    return this;
  }

  // t: -1..1 (ou 0..1 nos parâmetros que só têm um lado)
  set(id, t) {
    const q = this.params.get(id.toLowerCase()); if (!q) return;
    const v = t >= 0 ? q.def + (q.max - q.def) * t : q.def + (q.def - q.min) * t;
    this.core.setParameterValueByIndex(q.i, clamp(v, q.min, q.max));
  }
  abs(id, v) {
    const q = this.params.get(id.toLowerCase()); if (!q) return;
    this.core.setParameterValueByIndex(q.i, clamp(v, q.min, q.max));
  }

  apply() {
    const p = this.pose; if (!p) return;
    const eo = p.emotion, e = p.emo || 0;
    const smile = Math.max(p.smile, ['feliz', 'amor'].includes(eo) ? e : -1);
    this.set('ParamAngleX', p.yaw / 30); this.set('ParamAngleY', p.pitch / 30); this.set('ParamAngleZ', p.roll / 30);
    this.set('ParamBodyAngleX', p.yaw / 45 + p.x * 0.4); this.set('ParamBodyAngleY', p.pitch / 60); this.set('ParamBodyAngleZ', p.roll / 45 + p.x * 0.3);
    this.set('ParamEyeBallX', p.gazeX); this.set('ParamEyeBallY', p.gazeY);
    const happy = eo === 'feliz' && e > 0.5;
    // No Live2D, "L" é o olho esquerdo da personagem, que aparece do lado direito da tela.
    this.abs('ParamEyeLOpen', happy ? 0 : p.eyeR * (eo === 'piscadinha' ? 1 - e : 1)); this.abs('ParamEyeROpen', happy ? 0 : p.eyeL);
    this.set('ParamEyeLSmile', happy ? 1 : clamp(smile, 0, 1) * 0.6); this.set('ParamEyeRSmile', happy ? 1 : clamp(smile, 0, 1) * 0.6);
    this.set('ParamMouthOpenY', p.mouth); this.set('ParamMouthForm', eo === 'triste' || eo === 'brava' ? -e : clamp(smile, -1, 1));
    const brow = eo === 'surpresa' ? e : eo === 'brava' ? -e : 0;
    this.set('ParamBrowLY', clamp(p.browR + brow, -1, 1)); this.set('ParamBrowRY', clamp(p.browL + brow, -1, 1));
    if (eo === 'vergonha' || eo === 'amor') this.set('ParamCheek', e);
    if (p.tongue) this.set('ParamTongueOut', p.tongue);
    this.set('ParamBreath', Math.sin(performance.now() / 530) * 0.5 + 0.5);
  }

  expression(name) { this.model.expression(name); }
  clearExpression() { this.model.internalModel.motionManager.expressionManager?.resetExpression(); }
  motion(m) { this.model.motion(m.group, m.index, 3); }

  update(dt, pose) { this.pose = pose; this.model.update(dt * 1000); }

  // Desenha ocupando o quadro todo do vídeo (w x h), com a posição e o tamanho escolhidos.
  draw(ctx, w, h, t) {
    if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.resize(w, h);
    const k = Math.min(h * 1.5 / this.h, w * 1.5 / this.w) * t.scale;
    this.model.scale.set(k);
    this.model.position.set(w / 2 - this.w * k / 2 + t.x * w, h * 0.06 + t.y * h - (t.scale - 1) * h * 0.25);
    this.renderer.render(this.stage);
    ctx.drawImage(this.canvas, 0, 0, w, h);
  }

  destroy() {
    this.model?.destroy({ children: true, texture: true, baseTexture: true });
    this.renderer?.destroy();
    this.urls.forEach((u) => URL.revokeObjectURL(u));
  }
}
