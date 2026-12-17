// Monta um arquivo WebM (VP9 + Opus) com os pedaços do WebCodecs. Tudo na memória.
const num = (n, len) => { const o = []; for (let i = 0; i < len; i++) { o.unshift(n % 256); n = Math.floor(n / 256); } return o; };
const uint = (n) => { let l = 1; while (n >= 256 ** l) l++; return num(n, l); };
const flt = (v) => [...new Uint8Array(new Float64Array([v]).buffer)].reverse();
const str = (s) => [...new TextEncoder().encode(s)];
const size = (n) => { let l = 1; while (n >= 2 ** (7 * l) - 1) l++; const b = num(n, l); b[0] |= 128 >> (l - 1); return b; };
const idOf = (id) => uint(id);
const bytes = (d) => (d instanceof Uint8Array ? d : Uint8Array.from(d));
function tag(id, ...kids) { const l = kids.flat().map(bytes), n = l.reduce((a, b) => a + b.length, 0); return [Uint8Array.from([...idOf(id), ...size(n)]), ...l]; }
const one = (parts) => { const o = new Uint8Array(parts.reduce((a, b) => a + b.length, 0)); let p = 0; for (const b of parts) { o.set(b, p); p += b.length; } return o; };
const el = (id, data) => one(tag(id, [data]));

export class WebM {
  constructor({ width, height, audio = null }) { this.v = { width, height }; this.a = audio; this.blocks = []; this.priv = null; }
  add(c, track, meta) {
    const d = new Uint8Array(c.byteLength); c.copyTo(d); this.blocks.push({ t: c.timestamp / 1000, end: (c.timestamp + (c.duration || 0)) / 1000, key: c.type === 'key', track, d });
    const x = meta?.decoderConfig?.description; if (track === 2 && x && !this.priv) this.priv = new Uint8Array(x.buffer ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x.slice(0));
  }
  addVideoChunk(c, m) { this.add(c, 1, m); }
  addAudioChunk(c, m) { this.add(c, 2, m); }
  finalize() {
    const L = this.blocks.sort((a, b) => a.t - b.t || a.track - b.track), end = L.reduce((a, b) => Math.max(a, b.end), 0);
    const tracks = [el(0xae, one([el(0xd7, [1]), el(0x73c5, [1]), el(0x83, [1]), el(0x9c, [0]), el(0x86, str('V_VP9')), el(0xe0, one([el(0xb0, uint(this.v.width)), el(0xba, uint(this.v.height))]))]))];
    if (this.a) {
      const rate = this.a.sampleRate, head = this.priv || Uint8Array.from([...str('OpusHead'), 1, this.a.numberOfChannels, 0, 0, rate & 255, (rate >> 8) & 255, (rate >> 16) & 255, 0, 0, 0, 0]);
      tracks.push(el(0xae, one([el(0xd7, [2]), el(0x73c5, [2]), el(0x83, [2]), el(0x9c, [0]), el(0x86, str('A_OPUS')), el(0x63a2, head), el(0xe1, one([el(0xb5, flt(rate)), el(0x9f, [this.a.numberOfChannels])]))])));
    }
    const groups = []; for (const b of L) { const g = groups.at(-1); if (!g || (b.track === 1 && b.key && b.t > g.t) || b.t - g.t > 30000) groups.push({ t: Math.floor(b.t), l: [b] }); else g.l.push(b); }
    const clusters = groups.map((g) => one(tag(0x1f43b675, [el(0xe7, uint(g.t)), ...g.l.map((b) => { const r = Math.round(b.t - g.t); return el(0xa3, one([Uint8Array.from([128 | b.track, (r >> 8) & 255, r & 255, b.key ? 128 : 0]), b.d])); })])));
    const info = el(0x1549a966, one([el(0x2ad7b1, uint(1e6)), el(0x4489, flt(end)), el(0x4d80, str('Kemono Studio')), el(0x5741, str('Kemono Studio'))]));
    const head = el(0x1a45dfa3, one([el(0x4286, [1]), el(0x42f7, [1]), el(0x42f2, [4]), el(0x42f3, [8]), el(0x4282, str('webm')), el(0x4287, [4]), el(0x4285, [2])]));
    return new Blob([head, ...tag(0x18538067, [info, el(0x1654ae6b, one(tracks)), ...clusters])], { type: 'video/webm' });
  }
}
