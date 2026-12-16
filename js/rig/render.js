// Desenho do modelo com WebGL: malhas com textura, opacidade, modos de mistura e máscaras (recorte).
// Usado pelo editor de rig e pela personagem no Estúdio VTuber.

const VS = `attribute vec2 p; attribute vec2 uv; uniform mat3 M; varying vec2 v;
void main() { vec3 q = M * vec3(p, 1.0); gl_Position = vec4(q.xy, 0.0, 1.0); v = uv; }`;
const FS = `precision mediump float; varying vec2 v; uniform sampler2D T; uniform float op; uniform float cut; uniform vec3 tint; uniform vec3 scr;
void main() { vec4 c = texture2D(T, v); if (cut > 0.0 && c.a < cut) discard; vec3 m = c.rgb * tint; gl_FragColor = vec4(m + scr * c.a - m * scr, c.a) * op; }`;

export class RigRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, stencil: true, antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('Este aparelho não tem WebGL, que o rig precisa para desenhar.');
    this.gl = gl; this.tex = new Map(); this.bufs = new Map();
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    this.pr = pr; gl.useProgram(pr);
    this.loc = { p: gl.getAttribLocation(pr, 'p'), uv: gl.getAttribLocation(pr, 'uv'), M: gl.getUniformLocation(pr, 'M'), op: gl.getUniformLocation(pr, 'op'), cut: gl.getUniformLocation(pr, 'cut'), tint: gl.getUniformLocation(pr, 'tint'), scr: gl.getUniformLocation(pr, 'scr') };
    gl.enableVertexAttribArray(this.loc.p); gl.enableVertexAttribArray(this.loc.uv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
  }
  // img: ImageBitmap ou canvas
  setTexture(id, img) {
    const gl = this.gl; let t = this.tex.get(id);
    if (!t) { t = gl.createTexture(); this.tex.set(id, t); }
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  dropTexture(id) { const t = this.tex.get(id); if (t) this.gl.deleteTexture(t); this.tex.delete(id); }
  resize(w, h) { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
  buf(mesh) {
    const gl = this.gl; let b = this.bufs.get(mesh.id);
    if (!b) { b = { p: gl.createBuffer(), uv: gl.createBuffer(), ix: gl.createBuffer(), uvRef: null, triRef: null, n: 0 }; this.bufs.set(mesh.id, b); }
    if (b.uvRef !== mesh.uv) { gl.bindBuffer(gl.ARRAY_BUFFER, b.uv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.uv), gl.STATIC_DRAW); b.uvRef = mesh.uv; }
    if (b.triRef !== mesh.tris) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ix); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.tris), gl.STATIC_DRAW); b.triRef = mesh.tris; b.n = mesh.tris.length; }
    return b;
  }
  // Libera o que pertence a malhas apagadas.
  prune(meshes) { const ids = new Set(meshes.map((m) => m.id)); for (const [id, b] of this.bufs) if (!ids.has(id)) { const gl = this.gl; gl.deleteBuffer(b.p); gl.deleteBuffer(b.uv); gl.deleteBuffer(b.ix); this.bufs.delete(id); } }

  // list: saída de Evaluator.run. m: [a, b, c, d, e, f] de modelo para pixels do canvas (como setTransform).
  // o: { bg: [r,g,b,a] ou null, only: Set de ids (os outros ficam apagados), dim: 0..1 para os outros }
  draw(list, m, o = {}) {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height; if (this.lost) return;
    gl.viewport(0, 0, W, H); gl.useProgram(this.pr);
    const bg = o.bg || [0, 0, 0, 0]; gl.clearColor(bg[0] * bg[3], bg[1] * bg[3], bg[2] * bg[3], bg[3]); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    // pixels -> espaço de recorte
    const [a, b, c, d, e, f] = m, sx = 2 / W, sy = -2 / H;
    gl.uniformMatrix3fv(this.loc.M, false, [a * sx, b * sy, 0, c * sx, d * sy, 0, e * sx - 1, f * sy + 1, 1]);
    gl.enable(gl.BLEND); gl.uniform3f(this.loc.tint, 1, 1, 1);
    const byId = new Map(list.map((x) => [x.mesh.id, x]));
    for (const it of list) {
      const mesh = it.mesh; let op = it.op; if (op <= 0.002 || !mesh.tris.length) continue;
      const tex = this.tex.get(mesh.tex); if (!tex) continue;
      if (o.only && !o.only.has(mesh.id)) op *= o.dim ?? 0.35;
      const masks = (mesh.mask || []).map((id) => byId.get(id)).filter(Boolean);
      if (masks.length) {
        gl.enable(gl.STENCIL_TEST); gl.clear(gl.STENCIL_BUFFER_BIT); gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.uniform1f(this.loc.cut, 0.5);
        gl.uniform3f(this.loc.tint, 1, 1, 1); gl.uniform3f(this.loc.scr, 0, 0, 0); for (const mk of masks) this.mesh(mk, 1);
        gl.colorMask(true, true, true, true); gl.stencilFunc(mesh.maskInvert ? gl.NOTEQUAL : gl.EQUAL, 1, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      }
      gl.uniform1f(this.loc.cut, 0); const mu = it.mul || [1, 1, 1], sc = it.scr || [0, 0, 0]; gl.uniform3f(this.loc.tint, mu[0], mu[1], mu[2]); gl.uniform3f(this.loc.scr, sc[0], sc[1], sc[2]);
      if (mesh.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE); else if (mesh.blend === 'multiply') gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.mesh(it, op);
      if (masks.length) gl.disable(gl.STENCIL_TEST);
    }
  }
  mesh(it, op) {
    const gl = this.gl, mesh = it.mesh, b = this.buf(mesh), tex = this.tex.get(mesh.tex); if (!tex) return;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1f(this.loc.op, op);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.p); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(it.pts), gl.DYNAMIC_DRAW); gl.vertexAttribPointer(this.loc.p, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.uv); gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.ix); gl.drawElements(gl.TRIANGLES, b.n, gl.UNSIGNED_SHORT, 0);
  }
  destroy() { for (const id of [...this.tex.keys()]) this.dropTexture(id); this.prune([]); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

// Matriz que encaixa o modelo (w x h) num quadro W x H, centralizado, com margem.
export function fit(mw, mh, W, H, pad = 0.04) { const k = Math.min(W / mw, H / mh) * (1 - pad * 2); return [k, 0, 0, k, (W - mw * k) / 2, (H - mh * k) / 2]; }
