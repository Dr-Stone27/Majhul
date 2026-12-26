// Everything you hear. See BUILD.md for the contract. There are no meters in this game, so the
// music is the meter: in a drift the drums quicken and low strings crowd together as the plate nears the sand.
// The lament is not a drift sound. It belongs to the title, the child's song and the ending.
//
//   new Sound()  await start() (from a tap or key)  set(state) every frame  hit(name, data)  stop()
//   set: { mode: "title"|"foot"|"ride"|"song"|"end", threat, lean, danger, speed, storm, wide,
//          ride: 1..6, crew: 0..1 how many of his people are left to answer }
//
// Signal path:
//   wind ──────────────────────────────────────────────┐
//   bed (drone, pulse, cluster) → duck ─┐              ├→ volume → limiter → ceiling → fade → out
//   voice, warnings, effects ───────────┴→ hush ───────┘
// The wind also passes a filter that closes as he leans: the desert goes dull and you hear rope, feet and breath instead.
// Nothing is ever cut off: what belongs to a drift, or to a ride, dies away over the best part of a second.

import { SOUNDS } from "./words.js";

const ID = { dune: 825860, gale: 146914, shovel: 467301, slide: 438684, rumble: 321812, quake: 222521, sub: 428073, thump: 149966, clip: 399926, cloth: 701647, crowd: 101871, lament: 587232,
  call: 482801, answer: 527740, effort: 803168, rope: 145721, swish: 855844, skid: 268909, pour: 627070, skin: 345636 };
const cache = new Map(); // decoded recordings, shared by every Sound. Nothing is saved to disk.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : 0));
const lerp = (a, b, k) => a + (b - a) * k;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const ECHO = 0.3;
const E = 41.2; // the lament settles on E, so everything low is tuned to it

// cluster notes in semitones from E4: far apart and consonant when safe, inside two semitones at the edge
const OPEN = [-12, -5, 0, 7, 12, 19], TIGHT = [-0.9, -0.55, -0.2, 0.15, 0.55, 0.95];
export const clusterNotes = danger => OPEN.map((o, i) => lerp(o, TIGHT[i], Math.pow(clamp(danger), 0.8)));

export class Sound {
  static credits = [{ title: "Lament #5", by: "womb_affliction", licence: "CC BY 4.0", page: "https://freesound.org/s/587232/", licencePage: "https://creativecommons.org/licenses/by/4.0/", changes: "slowed, reversed, cut into fragments and grains, filtered, layered and reverberated" }];

  // context is only passed by the test page, to render offline
  // weak: a slower device. The same music and recordings with a cheaper echo and a bigger cushion, because a processor that can't finish in time leaves holes
  constructor({ context = null, volume = 0.8, weak = false } = {}) {
    this.weak = weak; this.ahead = weak ? 0.8 : 0.35; // seconds scheduled ahead
    this.ctx = context; this.offline = !!context; this.on = false; this._vol = volume; this.failed = []; this.log = []; this.lost = 0; this.thin = false;
    this.state = { mode: "title", threat: 0, lean: 0, danger: 0, speed: 0, storm: 0, wide: 0, ride: 1, crew: 1 };
    this.ready = Promise.resolve(); this.buf = {};
  }
  get volume() { return this._vol; }
  set volume(v) { this._vol = clamp(v); if (this.out) this._to(this.out.gain, this._vol, 0.08); }

  async start() {
    this.on = true;
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {} // iPhones: play even with the ring switch on silent
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) { this.on = false; return; }
      // Android phones get more time to finish each piece of sound. 24,000 samples a second is all a phone's speaker needs, for half the work
      const android = /Android/.test(navigator.userAgent); try { this.ctx = new AC(this.weak ? { latencyHint: 0.16, sampleRate: 24000 } : { latencyHint: android ? 0.08 : "interactive" }); } catch { this.ctx = new AC(); }
    }
    const c = this.ctx;
    if (!this.out) { this._build(); this.ready = this._load(); }
    if (this.offline) { this._to(this.fade.gain, 1, 0.01); this._tick(); return; }
    clearTimeout(this._off);
    const tap = c.createBufferSource(); tap.buffer = c.createBuffer(1, 1, c.sampleRate); tap.connect(c.destination); tap.start(); // unlocks iOS
    if (!this._vis) { this._vis = () => this._visible(); document.addEventListener("visibilitychange", this._vis); }
    clearInterval(this._timer); this._timer = setInterval(() => this._tick(), 50);
    await c.resume().catch(() => {});
    this._visible(); this._tick();
  }
  stop() {
    this.on = false; if (!this.out) return;
    clearInterval(this._timer); this._to(this.fade.gain, 0, 0.08);
    if (!this.offline) this._off = setTimeout(() => { if (!this.on) this.ctx.suspend(); }, 500);
  }
  _visible() {
    if (!this.on) return;
    clearTimeout(this._off);
    if (document.hidden) { this._to(this.fade.gain, 0, 0.03); this._off = setTimeout(() => this.ctx.suspend(), 200); }
    else this.ctx.resume().then(() => { this.watch = null; this._resync(); this._to(this.fade.gain, 1, 0.15); }).catch(() => {});
  }
  _resync() { const t = this.ctx.currentTime; for (const s of Object.values(this.streams)) s.next = Math.max(s.next, t); this.nextBeat = Math.max(this.nextBeat, t); this.nextDrum = Math.max(this.nextDrum, t); }

  set(state = {}) {
    const s = this.state;
    for (const k in state) if (state[k] !== undefined) s[k] = k === "mode" ? state[k] : k === "ride" ? clamp(Math.round(state[k]), 1, 6) : clamp(+state[k]);
    if (this.offline) this._tick();
  }

  // ---------- graph ----------
  _gain(v, out) { const g = this.ctx.createGain(); g.gain.value = v; if (out) g.connect(out); return g; }
  _filter(type, f, q = 0.7, out) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; this._slow(n.frequency, n.Q, n.gain, n.detune); if (out) n.connect(out); return n; }
  _osc(type, f, out) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; this._slow(o.frequency, o.detune); if (out) o.connect(out); o.start(); return o; }
  // on a weak device a moving filter or pitch is worked out 190 times a second instead of 24,000
  _slow(...params) { if (this.weak) for (const p of params) try { p.automationRate = "k-rate"; } catch {} }
  _pan(p, out) { if (!this.ctx.createStereoPanner) return this._gain(1, out); const n = this.ctx.createStereoPanner(); n.pan.value = p; this._slow(n.pan); n.connect(out); return n; }
  _shaper(fn, out) { const w = this.ctx.createWaveShaper(), n = 2049, a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = fn(i / (n - 1) * 2 - 1); w.curve = a; if (out) w.connect(out); return w; }
  _to(param, v, tc = 0.12) { if (param._v !== undefined && Math.abs(param._v - v) < 1e-4) return; param._v = v; param.setTargetAtTime(v, this.ctx.currentTime, tc); }

  _build() {
    const c = this.ctx;
    this.fade = this._gain(0, c.destination);
    // limiter, then a soft ceiling that cannot be passed: about -1.6 dBFS
    const ceil = this._shaper(x => { const a = Math.abs(x); return a < 0.6 ? x : Math.sign(x) * (0.6 + 0.26 * Math.tanh((a - 0.6) / 0.26)); }, this.fade);
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 4; lim.ratio.value = 16; lim.attack.value = 0.003; lim.release.value = 0.22;
    lim.connect(this._gain(0.72, ceil)); // takes back the compressor's built-in make-up gain
    this.out = this._gain(this._vol, lim); this.out.gain._v = this._vol;
    this.master = this._gain(1, this.out); // closes completely when the name is asked
    this.windLP = this._filter("lowpass", 18000, 0.5, this.master); this.wind = this._gain(1, this.windLP);
    this.hush = this._gain(1, this.master);
    this.duck = this._gain(1, this.hush);
    this.bed = this._gain(1, this.duck);
    this.sfx = this._gain(1, this.hush);
    this.voice = this._gain(1, this.hush);
    this.warn = this._gain(1, this.hush);

    // a made-up stone hall, so no impulse file is needed
    if (this.weak) this._echo(); else {
    const len = c.sampleRate * 2.8 | 0, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const k = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.7 - 0.5 * k); d[i] = lp * Math.pow(1 - k, 2.6) * (i < 900 ? i / 900 : 1); } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; this.verb.connect(this._gain(0.5, this.hush)); }
    this.noise = c.createBuffer(1, c.sampleRate * 11, c.sampleRate);
    { const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    // grit: single grains of sand hitting
    this.grit = c.createBuffer(1, c.sampleRate * 9, c.sampleRate);
    { const d = this.grit.getChannelData(0); let e = 0; for (let i = 0; i < d.length; i++) { if (Math.random() < 0.004) e = Math.pow(Math.random(), 3); e *= 0.93; d[i] = (Math.random() * 2 - 1) * e; } }

    // --- ground: wind (recorded and made), grit, a breathing tone ---
    this.gDune = this._gain(0, this.wind);
    this.galeLP = this._filter("lowpass", 900, 0.5, this.wind); this.gGale = this._gain(0, this.galeLP);
    this.airBP = this._filter("bandpass", 450, 0.8, this.wind); this.gAir = this._gain(0, this.airBP);
    this.gGrit = this._gain(0, this._filter("highpass", 1800, 0.7, this.wind));

    this.gBreath = this._gain(0, this.bed); // the low tone
    const breathe = this._gain(0.62, this.gBreath);
    for (const [r, v] of [[0.17, 0.26], [0.071, 0.12]]) { const g = this._gain(v); g.connect(breathe.gain); this._osc("sine", r, g); }
    const toneLP = this._filter("lowpass", 340, 2.5, breathe);
    this._osc("sawtooth", E * 2, this._gain(0.16, toneLP)); this._osc("sawtooth", E * 2 * 1.004, this._gain(0.11, toneLP)); this._osc("sine", E, this._gain(0.22, breathe));

    // the worm under you: a recorded rumble, plus a driven copy above 150 Hz for small speakers
    this.gRumble = this._gain(0, this.bed);
    this.rumbleIn = this._gain(1, this.gRumble);
    this.rumbleIn.connect(this._shaper(x => Math.tanh(x * 7), this._filter("highpass", 150, 0.7, this._filter("lowpass", 700, 0.7, this._gain(0.22, this.gRumble)))));
    this.gDrag = this._gain(0, this._filter("lowpass", 620, 0.6, this._filter("highpass", 60, 0.7, this.bed))); this.nextGroan = 0;
    // self-oscillating bass, from the third ride
    this.gSelf = this._gain(0, this.bed);
    this.selfLP = this._filter("lowpass", 170, 11, this._gain(0.3, this.gSelf));
    this._osc("sine", E, this._gain(1.6, this._shaper(x => Math.tanh(x * 4 + 0.35), this.selfLP)));
    { const g = this._gain(90); g.connect(this.selfLP.frequency); this._osc("triangle", 0.093, g); }
    // overtone singing: one low voice, a narrow filter walking up its harmonics
    this.gOver = this._gain(0, this.bed);
    this.overBP = this._filter("bandpass", E * 16, 28, this._gain(2.2, this.gOver)); this._osc("sawtooth", E * 2, this.overBP);
    const overE = this._gain(1.5, this.verb); this.gOver.connect(overE); this.nextOver = 0;
    // the large choir of the last rides
    this.gChoir = this._gain(0, this.bed);
    for (const [f, q] of [[520, 3], [950, 5]]) { const bp = this._filter("bandpass", f, q, this.gChoir); for (const n of [2, 3, 4.015]) this._osc("sawtooth", E * n, this._gain(0.11, bp)); }

    const choirE = this._gain(1.6, this.verb); this.gChoir.connect(choirE);

    // --- cluster: six low bowed strings that crowd together with the danger ---
    // a shiver over the whole cluster that deepens and quickens with danger
    this.shiver = this._gain(1, this.bed); this.shiverAmp = this._gain(0); this.shiverAmp.connect(this.shiver.gain); this.shiverLFO = this._osc("sine", 5, this.shiverAmp);
    this.gCluster = this._gain(0, this.shiver);
    this.clusterLP = this._filter("lowpass", 1400, 0.7, this.gCluster); const clusterE = this._gain(0.35, this.verb); this.gCluster.connect(clusterE);
    const sum = this._filter("highpass", 90, 0.7, this.clusterLP), body = this._filter("peaking", 310, 1.1, sum); body.gain.value = 5; // a big wooden body, no vowel in it
    this.singers = clusterNotes(0).map((n, i) => {
      const o = this._osc("sawtooth", E * 4 * 2 ** (n / 12), this._gain(0.12, body));
      if (this.weak) return o; const vib = this._gain(0.25); vib.connect(o.frequency); this._osc("sine", 4.3 + i * 0.37 + Math.random() * 0.2, vib);
      return o;
    });
    // two high voices a quarter-tone apart, only near the edge; a phone speaker carries them
    this.gEdge = this._gain(0, this.shiver); const edgeE = this._gain(0.3, this.verb); this.gEdge.connect(edgeE);
    { const bp = this._filter("bandpass", 1500, 1.6, this.gEdge); for (const n of [-0.3, 0.3]) this._osc("sawtooth", E * 32 * 2 ** (n / 12), this._gain(0.5, bp)); }
    this.cloth = this._gain(0, this.sfx);
    // what he hears close up, hanging off the line
    this.gRope = this._gain(0, this._filter("highpass", 170, 0.7, this.sfx)); this.gRope.connect(this._gain(0.12, this.verb));
    this.gSkid = this._gain(0, this._filter("highpass", 130, 0.7, this.sfx)); this.gPour = this._gain(0, this._filter("highpass", 200, 0.7, this.sfx));
    this.nextEffort = 0; this.lastShout = -99; this.lastCall = -1;

    this.layers = [[this.gBreath, [this.bed]], [this.gSelf, [this.bed]], [this.gOver, [this.bed, overE]], [this.gChoir, [this.bed, choirE]], [this.gCluster, [this.shiver, clusterE]], [this.gEdge, [this.shiver, edgeE]], [this.gRumble, [this.bed]]];
    this.streams = {}; this.nextBeat = this.nextDrum = 0; this.beat = 0;
    this.lastLament = -99; this.lastKind = ""; this.nextFar = 12; this.voices = [];
    this.overAt = -9; this.endAt = 0; this.silent = false; this.mode = ""; this.duckUntil = 0;
  }

  // the same hall made from four echoes that feed themselves, for a tenth of the work
  _echo() {
    const c = this.ctx, out = this._gain(ECHO, this.hush); this.verb = this._gain(1);
    for (const [d, p] of [[0.0531, -0.7], [0.0713, 0.7], [0.0937, -0.35], [0.1291, 0.35]]) { const l = c.createDelay(0.2), lp = this._filter("lowpass", 2400, 0.5); l.delayTime.value = d; this.verb.connect(l); l.connect(lp); lp.connect(this._gain(Math.pow(10, -3 * d / 1.9), l)); lp.connect(this._pan(p, out)); }
  }
  // a layer that has been silent for a few seconds is unplugged, so nothing is worked out that can't be heard
  _plug(t) { for (const [g, outs] of this.layers) { if (g.gain._v > 0.0005) { g._heard = t; if (g._off) { g._off = false; for (const o of outs) g.connect(o); } } else if (!g._off && t - (g._heard ?? 0) > 6) { g._off = true; g.disconnect(); } } }

  async _load() {
    await Promise.all(Object.entries(ID).map(async ([key, id]) => {
      try {
        if (!cache.has(id)) {
          const src = SOUNDS.find(s => s.id === id)?.src; if (!src) throw new Error("not listed");
          cache.set(id, fetch(src).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(a => new Promise((ok, no) => this.ctx.decodeAudioData(a, ok, no))));
        }
        const b = await cache.get(id); this.buf[key] = b;
        if (key === "lament") this.rev = this._reverse(b);
        if (key === "clip") this.clicks = this._onsets(b, 0.25);
      } catch (e) { cache.delete(id); this.failed.push(id); } // the game plays on without it
    }));
  }
  _reverse(b) { const r = this.ctx.createBuffer(1, b.length, b.sampleRate), d = r.getChannelData(0); for (let ch = 0; ch < b.numberOfChannels; ch++) { const s = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] += s[d.length - 1 - i] / b.numberOfChannels; } return r; }
  _onsets(b, level) { const d = b.getChannelData(0), out = [], gap = b.sampleRate * 0.4; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > level) { out.push(Math.max(0, i / b.sampleRate - 0.01)); i += gap | 0; } return out; }

  // ---------- one-off sounds ----------
  // a recording: from `at` seconds into it, for `dur` seconds, faded at both ends
  _play(key, { out = this.sfx, gain = 1, at = 0, dur, rate = 1, when = this.ctx.currentTime, fin = 0.01, fout = 0.12, pan = 0, lp, hp, send = 0, buffer } = {}) {
    const b = buffer || this.buf[key]; if (!b) return null;
    const c = this.ctx, src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = rate; when = Math.max(when, c.currentTime);
    at = clamp(at, 0, Math.max(0, b.duration - 0.05)); const real = Math.min(dur ?? 1e9, (b.duration - at) / rate), up = Math.min(fin, real / 2);
    const g = c.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + up);
    g.gain.setValueAtTime(gain, when + Math.max(up, real - fout)); g.gain.linearRampToValueAtTime(0, when + real);
    let head = src;
    if (lp) { const f = this._filter("lowpass", lp); head.connect(f); head = f; }
    if (hp) { const f = this._filter("highpass", hp); head.connect(f); head = f; }
    head.connect(g); g.connect(pan ? this._pan(pan, out) : out); if (send) g.connect(this._gain(send, this.verb));
    src.start(when, at); src.stop(when + real + 0.05);
    return { src, g };
  }
  // shaped noise: breath, whisper, whoosh, sand
  _breath({ out = this.sfx, gain = 0.3, when = this.ctx.currentTime, a = 0.02, d = 0.2, f = 900, f2, q = 2, pan = 0, send = 0, grit = false } = {}) {
    const c = this.ctx, src = c.createBufferSource(); src.buffer = grit ? this.grit : this.noise; when = Math.max(when, c.currentTime);
    const bp = this._filter("bandpass", f, q); if (f2) { bp.frequency.setValueAtTime(f, when); bp.frequency.exponentialRampToValueAtTime(f2, when + a + d); }
    const g = c.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + a); g.gain.setTargetAtTime(0, when + a, d / 3.5);
    src.connect(bp); bp.connect(g); g.connect(pan ? this._pan(pan, out) : out); if (send) g.connect(this._gain(send, this.verb));
    src.start(when, rnd(0, src.buffer.duration - a - d * 2)); src.stop(when + a + d * 1.6);
  }
  // a gliding tone, optionally trilled (ululation)
  _tone({ out = this.sfx, type = "sine", gain = 0.3, when = this.ctx.currentTime, a = 0.01, d = 0.4, f = 100, f2, lp, pan = 0, send = 0, trill = 0, depth = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(); when = Math.max(when, c.currentTime); o.type = type; o.frequency.setValueAtTime(f, when); if (f2) o.frequency.exponentialRampToValueAtTime(f2, when + a + d);
    const g = c.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + a); g.gain.setTargetAtTime(0, when + a + d * 0.45, d / 5);
    let head = o; if (lp) { const l = this._filter("lowpass", lp, 1); o.connect(l); head = l; }
    head.connect(g); g.connect(pan ? this._pan(pan, out) : out); if (send) g.connect(this._gain(send, this.verb));
    if (trill) { const l = c.createOscillator(), lg = this._gain(depth); l.frequency.value = trill; l.connect(lg); lg.connect(o.frequency); l.start(when); l.stop(when + a + d * 1.3); }
    o.start(when); o.stop(when + a + d * 1.3);
  }
  // one beat of the thumper: the recording, plus a knock small speakers can carry
  _thumper(when, gain = 1, out = this.bed, pan = 0) {
    this._play("thump", { out, gain: 0.75 * gain, when, dur: 1.2, fout: 0.6, rate: rnd(0.93, 1.05), pan });
    this._tone({ out, gain: 0.4 * gain, when, a: 0.004, d: 0.28, f: rnd(92, 104), f2: 44, pan });
    this._tone({ out, type: "triangle", gain: 0.17 * gain, when, a: 0.003, d: 0.11, f: rnd(200, 230), f2: 130, pan });
  }
  // a plain hand drum: skin and finger
  _drum(when, gain = 1, pan = 0, out = this.sfx) {
    if (this.buf.skin) { // a real frame drum, tuned up to a child's size
      this._play("skin", { out, gain: 0.95 * gain, when, dur: 1.3, fin: 0.002, fout: 0.8, rate: rnd(1.42, 1.5), pan, send: 0.18 });
      this._tone({ out, gain: 0.1 * gain, when, a: 0.002, d: 0.12, f: rnd(395, 415), f2: 380, pan }); this._breath({ out, gain: 0.2 * gain, when, a: 0.001, d: 0.04, f: 1700, q: 1.1, pan }); return;
    }
    const f = rnd(172, 182);
    this._tone({ out, gain: 0.45 * gain, when, a: 0.003, d: 0.34, f: f * 1.25, f2: f, pan, send: 0.15 });
    this._tone({ out, gain: 0.16 * gain, when, a: 0.002, d: 0.14, f: f * 2.3, f2: f * 2.16, pan });
    this._breath({ out, gain: 0.35 * gain, when, a: 0.001, d: 0.045, f: 1700, q: 1.1, pan });
  }
  // whispered syllables used as percussion
  _whisper(when, gain = 1, pan = rnd(-0.5, 0.5), out = this.bed) {
    const [f, q, a, d] = pick([[2600, 3, 0.004, 0.07], [1100, 5, 0.03, 0.16], [620, 4, 0.05, 0.22], [3900, 2, 0.01, 0.1], [1600, 6, 0.008, 0.09]]);
    const j = rnd(0.88, 1.14);
    this._breath({ out, gain: 1.3 * gain, when, a, d, f: f * j, f2: f * j * rnd(0.6, 1.25), q, pan, send: 0.12 });
    if (Math.random() < 0.4) this._breath({ out, gain: 0.5 * gain, when, a, d: d * 0.7, f: f * j * 2.1, q: 7, pan });
  }
  // The steersman's call: one real man's voice, and the same performance again an octave down underneath it, then the dunes giving it back.
  // First call of a drift is the long falling one. Called again soon after, it is a short bark.
  _call(t) {
    const again = t - this.lastShout < 5, takes = again ? [[6.24, 0.42], [17.47, 0.36]] : [[0.19, 1.06], [0.19, 1.06], [12.42, 1.15]]; this.lastShout = t;
    if (!this.buf.call) { this._breath({ gain: 0.7, when: t, a: 0.02, d: 0.35, f: 850, f2: 600, q: 3, send: 0.2 }); return; }
    let i = Math.random() * takes.length | 0; if (again && i === this.lastCall) i = 1 - i; this.lastCall = i;
    const [at, len] = takes[i], rate = rnd(0.97, 1.02), dur = len / rate, k = again ? 1.3 : 1, o = { out: this.voice, at, fin: 0.015, fout: again ? 0.1 : 0.25, hp: 150 };
    this._play("call", { ...o, when: t, dur, rate, gain: 3.1 * k, send: 0.22 });
    this._play("call", { ...o, when: t + 0.012, dur, rate: rate * 0.5, gain: 1.7 * k, lp: 1000 });
    for (const [d, g, p] of [[0.36, 0.42, -0.7], [0.63, 0.24, 0.75]]) this._play("call", { ...o, when: t + d, dur, rate, gain: g * k, lp: 1300, pan: p, send: 0.4 });
    this._duck(0.55, dur * 0.8);
  }
  // hide and muscle under load: a ship's rope creaking, slowed until it is as big as the worm
  _groan(when, gain = 1, dur = 2.4, pan = 0, out = this.sfx) {
    for (const [at, rate, g] of [[pick([31.5, 55]), 0.24, 0.5], [pick([36.5, 58.3]), 0.37, 0.3]]) this._play("rope", { out, when, at, dur, rate: rate * rnd(0.94, 1.06), gain: g * gain, fin: 0.25, fout: dur * 0.45, hp: 45, lp: 900, pan, send: 0.3 });
  }
  _duck(depth, dur, tc = 0.12) {
    const t = this.ctx.currentTime, p = this.duck.gain; if (t < this.duckUntil && depth > this.duckDepth && t + dur < this.duckUntil) return;
    this.duckUntil = t + dur; this.duckDepth = depth; p.cancelScheduledValues(t); p.setTargetAtTime(depth, t, tc); p.setTargetAtTime(1, t + dur, 0.6);
  }
  _unhush() { const t = this.ctx.currentTime, p = this.hush.gain; p.cancelScheduledValues(t); p.setTargetAtTime(1, t, 0.02); }

  // ---------- the voice ----------
  _voice(node, len) { if (!node) return; const t = this.ctx.currentTime; this.voices = this.voices.filter(v => v.end > t); this.voices.push({ ...node, end: t + len }); }
  _cutVoice(tc = 0.1) { const t = this.ctx.currentTime; for (const v of this.voices) { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, tc); v.src.stop(t + tc * 6); } this.voices = []; }
  _lament({ gain = 1.05, rate = 1, send = 0.45, when = this.ctx.currentTime, whole = false } = {}) {
    if (!this.buf.lament) return;
    this.lastLament = this.ctx.currentTime;
    // never quite the same cry: a little higher or lower, and not always all three phrases
    const [at, to] = whole ? [0.6, 6.2] : pick([[0.6, 6.2], [0.6, 5.3], [0.6, 3.7], [2.55, 6.2]]); rate *= rnd(0.955, 1.03);
    const len = (to - at) / rate; this.log.push({ t: +when.toFixed(2), kind: "lament", at, to, rate: +rate.toFixed(3) });
    this._voice(this._play("lament", { out: this.voice, at, dur: len, gain, rate, when, send, fin: 0.08, fout: 0.7, hp: 180, pan: whole ? 0 : rnd(-0.2, 0.2) }), len);
    this._duck(0.3, len - 0.8);
  }
  // short answers made from the same recording, never the same way twice running
  _fragment(gain = 0.7, forced) {
    const t = this.ctx.currentTime; if (!this.buf.lament) return;
    const kind = forced || pick(["slow", "reverse", "grains", "pipe"].filter(k => k !== this.lastKind)); this.lastKind = kind;
    const [a, b] = pick([[0.8, 2.3], [2.6, 3.5], [3.75, 5.0]]), at = a + rnd(0, 0.25), span = b - at, pan = rnd(-0.45, 0.45);
    this.log.push({ t: +t.toFixed(2), kind });
    let len = 2;
    if (kind === "slow") { const rate = pick([0.5, 0.594, 0.667, 0.749]) * rnd(0.99, 1.01); len = span / rate; this._voice(this._play("lament", { out: this.voice, at, dur: len, rate, gain, fin: 0.3, fout: 0.6, pan, send: 0.6, hp: 160 }), len); }
    else if (kind === "reverse") { const rate = rnd(0.72, 0.98), D = this.buf.lament.duration; len = span / rate; this._voice(this._play(null, { buffer: this.rev, out: this.voice, at: D - b, dur: len, rate, gain: gain * 0.85, fin: 0.5, fout: 0.15, pan, send: 0.7, hp: 200 }), len); }
    else if (kind === "grains") { const rate = pick([0.667, 1, 1.335, 1.498]); len = rnd(1.6, 2.6); for (let x = 0; x < len; x += rnd(0.06, 0.13)) this._voice(this._play("lament", { out: this.voice, at: at + (x / len) * span + rnd(-0.08, 0.08), dur: rnd(0.14, 0.24), rate: rate * rnd(0.99, 1.01), gain: gain * 0.6, fin: 0.06, fout: 0.08, when: t + x, pan: rnd(-0.7, 0.7), send: 0.5, hp: 220 }), x + 0.3); }
    else { // "pipe": sung into a resonant tube
      const rate = rnd(0.7, 0.85); len = span / rate; const pipe = this._gain(1); for (const n of [8, 12, 19]) { const f = this._filter("bandpass", E * n, 18, this._gain(3.2, this.voice)); pipe.connect(f); f.connect(this._gain(1.5, this.verb)); }
      this._voice(this._play("lament", { out: pipe, at, dur: len, rate, gain, fin: 0.2, fout: 0.5 }), len);
    }
    this._duck(0.55, len);
  }

  // ---------- events ----------
  hit(name, data = {}) {
    if (!this.on || !this.out) return;
    const t = this.ctx.currentTime, s = this.state, w = (s.ride - 1) / 5, side = data.side ? Math.sign(data.side) : pick([-1, 1]);
    switch (name) {
      case "shout": this._call(t); break;
      case "surge": // it gathers itself and runs: hide and sand, low, then the wind of it
        this._groan(t + 0.12, 0.9, 1.9, rnd(-0.2, 0.2)); this._play("sub", { when: t + 0.1, gain: 0.3, dur: 2.2, fout: 0.9, rate: 1.12 }); this._play("pour", { when: t + 0.15, at: 11.3, dur: 2.6, gain: 2.2, fin: 0.12, fout: 1.3, hp: 150 });
        this._breath({ when: t + 0.1, gain: 0.42, a: 0.5, d: 1.9, f: 500, f2: 2400, q: 0.7, send: 0.25 }); this._drum(t + 0.3, 0.6); this._drum(t + 0.48, 0.8); break;
      case "spice": { // the mouth goes through it: sand, and a small bright note that climbs while you keep to the line
        const f = 392 * [1, 1.125, 1.333, 1.5, 1.778, 2, 2.25, 2.667][data.n || 0]; this._play("pour", { at: 11.3, dur: 0.7, gain: 0.9, fin: 0.02, fout: 0.5, hp: 300 });
        this._tone({ gain: 0.1, a: 0.012, d: 0.7, f, send: 0.6 }); this._tone({ type: "triangle", gain: 0.035, when: t + 0.03, a: 0.01, d: 1.1, f: f * 2.005, send: 0.8 }); break; }
      case "ready": this._groan(t + 0.5, 0.35, 0.9, rnd(-0.3, 0.3)); break; // a good drift, and it is ready to run again
      case "leap": { // off the crest and down onto its back, all from recordings: a push, cloth in the air, both feet on hide, the hooks biting
        const down = t + 0.86;
        this._play("effort", { when: t + 0.02, at: 4.17, dur: 0.42, gain: 0.6, rate: 0.86, fout: 0.14, hp: 120, send: 0.05 });
        this._play("shovel", { when: t, at: 0.25, dur: 0.7, gain: 5, fout: 0.4 }); // sand kicked away
        this._play("cloth", { when: t + 0.08, at: 5, dur: 0.85, gain: 1.7, fin: 0.12, fout: 0.25 });
        this._play("swish", { when: t + 0.1, gain: 0.4, rate: 0.55, fout: 0.2 });
        this._play("thump", { when: down, dur: 0.9, gain: 0.8, fin: 0.003, fout: 0.5, rate: 0.82 }); if (this.buf.skin) this._play("skin", { when: down + 0.05, dur: 0.6, gain: 0.5, fin: 0.002, fout: 0.4, rate: 0.6, lp: 700 });
        this._play("skid", { when: down + 0.02, at: 1.2, dur: 0.9, gain: 6, rate: 0.8, fin: 0.01, fout: 0.6, hp: 130 }); this._play("pour", { when: down, at: 11.3, dur: 1.5, gain: 1.8, fin: 0.02, fout: 1, hp: 160 });
        const k = this.clicks?.length ? this.clicks : [0]; for (const [w2, p] of [[0.16, -0.3], [0.3, 0.3]]) this._play("clip", { at: pick(k), dur: 0.35, gain: 0.7, when: down + w2, rate: rnd(0.72, 0.8), pan: p });
        this._play("rope", { when: down + 0.36, at: 33.44, dur: 0.5, gain: 0.5, rate: 0.85, fin: 0.004, fout: 0.3, hp: 170, send: 0.12 });
        this._play("effort", { when: down + 0.03, at: 5.55, dur: 0.6, gain: 0.3, rate: 0.84, fin: 0.03, fout: 0.3, hp: 120 }); break;
      }
      case "hooked": {
        const k = this.clicks?.length ? this.clicks : [0];
        for (let i = 0; i < 3; i++) { const w2 = t + i * rnd(0.09, 0.16); this._play("clip", { at: pick(k), dur: 0.35, gain: 0.75, when: w2, rate: rnd(0.9, 1.1), pan: rnd(-0.6, 0.6) }); }
        // his people answer him as his call dies away. Fewer of them, a thinner answer; none, and nobody does
        if (s.mode === "ride" && s.crew > 0) for (let i = 0; i < Math.ceil(s.crew * 3); i++) this._play("answer", { when: t + 0.44 + i * rnd(0.02, 0.06), gain: 0.42, rate: [0.94, 1.03, 0.88][i] * rnd(0.98, 1.02), pan: [-0.5, 0.45, 0.05][i], hp: 160, lp: 3600, fin: 0.01, fout: 0.2, send: 0.35 });
        break;
      }
      case "drift": // the drift bites
        this._play("sub", { gain: 0.2 + w * 0.08, dur: 2.4, fout: 0.8 });
        this._play("slide", { at: rnd(0.9, 1.4), dur: 3.2, gain: 1.1, fin: 0.15, fout: 1.2, rate: rnd(0.9, 1.08), pan: rnd(-0.3, 0.3) });
        this._groan(t + 0.1, 0.8, 2.6, rnd(-0.2, 0.2)); break;
      case "throw": // the line goes over his head
        this._play("swish", { gain: 0.5, rate: rnd(0.62, 0.7), pan: side * 0.4 }); this._play("swish", { when: t + 0.13, gain: 0.32, rate: rnd(0.95, 1.1), pan: -side * 0.3 });
        this._play("effort", { when: t + 0.05, at: 4.17, dur: 0.42, gain: 0.34, rate: rnd(0.84, 0.9), fout: 0.12, hp: 120, send: 0.06 });
        this._play("rope", { when: t + 0.42, at: 33.44, dur: 0.5, gain: 0.55, rate: rnd(0.8, 0.9), fin: 0.004, fout: 0.3, hp: 170, pan: -side * 0.35, send: 0.15 }); // the line comes tight
        this._play("cloth", { at: rnd(3.5, 8), dur: 0.9, gain: 1.3, fout: 0.4 });
        break;
      case "release": {
        if (t - this.overAt < 4) break; // he was thrown; there is nothing to let go of
        const q = clamp(data.quality ?? 0.5), r = t + 0.3; // the tail arrives just behind the hands
        const k = 0.25 + q * 0.75;
        this.nextEffort = t + 1;
        this._play("swish", { when: t, gain: 0.6, rate: 0.5, pan: -side * 0.3, fout: 0.3 }); this._breath({ when: t, gain: 0.35 * k, a: 0.26, d: 0.5, f: 500, f2: 2600, q: 0.9, send: 0.2 }); // the whip on its way
        this._play("rope", { when: t + 0.05, at: 33.44, dur: 0.5, gain: 0.4, rate: 0.95, fin: 0.004, fout: 0.35, hp: 170, send: 0.15 });
        this._play("effort", { out: this.voice, when: t + 0.22, at: 5.55, dur: 0.75, gain: 0.26, rate: rnd(0.82, 0.88), fin: 0.03, fout: 0.3, hp: 120, send: 0.05 }); // he hauls himself up
        this._play("pour", { when: r, at: 11.3, dur: 2.8, gain: 3 * k, fin: 0.02, fout: 1.4, hp: 160 });
        this._play("sub", { when: r, gain: 0.5 * q * q, dur: 2.5, fout: 1, rate: 1.1 });
        this._thumper(r, 0.4 + q * 0.6, this.sfx);
        this._breath({ when: r, gain: 0.5 * k, a: 0.05, d: 1.4, f: 700, f2: 4200, q: 0.8, send: 0.3 });
        this._play("shovel", { when: r + 0.05, at: 0.25, dur: 2.5, gain: 9 * k, fout: 1 });
        if (q > 0.6) { // it went well: the world comes back bigger
          for (const n of [4, 6, 8, 12]) this._tone({ type: "sawtooth", when: r, gain: (0.05 + 0.03 * w) * q, a: 0.25, d: 3.2, f: E * n * rnd(0.997, 1.003), lp: 1500, send: 0.7, pan: rnd(-0.6, 0.6) });
          if (s.crew > 0 && !(data.thrown > 0)) for (const [p, x] of [[-0.55, 0.93], [0.5, 1.02]]) this._play("answer", { when: r + 0.7 + rnd(0, 0.05), gain: 0.34 * q, rate: x, pan: p, hp: 160, lp: 3200, fout: 0.25, send: 0.5 }); // and they shout for it
          this._drum(r + 0.36, 0.8 * q); this._drum(r + 0.54, 0.55 * q); this._drum(r + 0.72, q);
        }
        if (data.thrown > 0 && s.crew > 0) for (let i = 0; i < Math.ceil(s.crew * 3); i++) this._play("answer", { when: r + 0.45 + i * rnd(0.05, 0.12), gain: 0.42, rate: [0.94, 1.03, 0.88][i] * rnd(0.98, 1.02), pan: [-0.5, 0.45, 0.05][i], hp: 160, lp: 3600, fin: 0.01, fout: 0.3, send: 0.45 }); // raiders gone: your people cheer
        if (q > 0.85) this._tone({ type: "triangle", when: r + 0.25, gain: 0.09, a: 0.15, d: 1.8, f: E * 16, trill: 9.5, depth: 38, send: 0.9 });
        break;
      }
      case "raider": {
        for (let i = 0; i < Math.min(3, data.n || 1); i++) { const p = rnd(-0.8, 0.8), at = t + i * 0.13; this._play("crowd", { when: at, at: rnd(3, 30), dur: 0.7, gain: 0.55, rate: rnd(1, 1.15), fin: 0.02, fout: 0.55, pan: p, send: 0.5, hp: 350 }); this._play("effort", { when: at + 0.05, at: pick([11.55, 13.3]), dur: 0.8, gain: 0.3, rate: rnd(0.95, 1.12), fout: 0.5, hp: 300, lp: 2600, pan: p, send: 0.6 }); }
        break;
      }
      case "reached": // a raider at the prophet
        for (const f of [E * 6, E * 6 * 1.06, E * 6 * 1.12]) this._tone({ out: this.warn, type: "sawtooth", gain: 0.12, a: 0.02, d: 1, f, lp: 1300, send: 0.5 });
        this._play("crowd", { out: this.warn, at: rnd(3, 30), dur: 1.3, gain: 0.45, fout: 0.6 }); this._duck(0.4, 1.2); break;
      case "lost":
        this._cutVoice(); this._duck(0.25, 2.5); this._drum(t, 0.9);
        this._tone({ out: this.warn, type: "triangle", gain: 0.2, a: 0.08, d: 2.2, f: E * 12, f2: E * 8, trill: 5.5, depth: 6, send: 0.8 });
        this._breath({ out: this.warn, when: t + 0.5, gain: 0.5, a: 0.5, d: 1.2, f: 700, f2: 300, q: 3, send: 0.5 }); break;
      case "overheld": case "crash": case "struck": {
        this.overAt = name === "overheld" ? t : this.overAt; this._unhush(); this._cutVoice(0.05); this._duck(0.2, 2.2, 0.02);
        const p = name === "struck" ? side * 0.5 : 0;
        this._play("quake", { at: 0.6, dur: 3.2, gain: 0.55, fin: 0.01, fout: 1.6, pan: p });
        this._thumper(t, 1.2, this.sfx, p); this._thumper(t + 0.17, 0.7, this.sfx);
        this._tone({ gain: 0.4, a: 0.005, d: 1.3, f: 110, f2: 30 });
        this._breath({ gain: 0.8, a: 0.005, d: 1.1, f: 3000, f2: 500, q: 0.6, grit: true }); this._breath({ gain: 0.45, a: 0.01, d: 0.9, f: 900, f2: 250, q: 1 });
        this._groan(t + 0.05, 1.1, 3, p); this._play("pour", { when: t + 0.1, at: 11.3, dur: 3.5, gain: 3.4, fin: 0.05, fout: 2 });
        if (name === "overheld") this._play("effort", { when: t + 0.04, at: 11.52, dur: 0.75, gain: 0.5, rate: 0.9, fout: 0.35, hp: 120, send: 0.3 });
        break;
      }
      case "graze": // its side drags along the rock
        this._play("quake", { at: 0.6, dur: 1.4, gain: 0.3, fin: 0.01, fout: 0.9 }); this._breath({ gain: 0.6, a: 0.02, d: 0.9, f: 1800, f2: 420, q: 0.7, grit: true }); this._play("pour", { when: t + 0.05, at: 11.3, dur: 1.8, gain: 2, fin: 0.05, fout: 1.2 }); break;
      case "sight": { // the wind and the drum go; one low breath, and a slow heart
        const L = data.len || 5; this._duck(0.1, L, 0.25); this._tone({ out: this.warn, gain: 0.06, a: 0.9, d: L, f: 55, f2: 49, send: 0.5 }); this._tone({ out: this.warn, type: "triangle", gain: 0.022, a: 1.4, d: L, f: 330, f2: 311, trill: 4, depth: 3, send: 0.9 });
        for (let x = 0.5; x < L; x += 1.15) { this._thumper(t + x, 0.13, this.warn); this._thumper(t + x + 0.24, 0.08, this.warn); } break; }
      case "sightEnd": this._unhush(); this._breath({ gain: 0.3, a: 0.02, d: 1.1, f: 2600, f2: 500, q: 0.8 }); this._thumper(t, 0.35, this.sfx); break;
      case "opens": this._play("pour", { out: this.warn, at: 11.3, dur: 3.2, gain: 1.1, fin: 0.25, fout: 1.8 }); this._play("pour", { out: this.warn, when: t + 0.5, at: 4.2, dur: 2.6, gain: 0.7, fin: 0.3, fout: 1.6 }); this._play("quake", { out: this.warn, at: 0.6, dur: 2.4, gain: 0.11, fin: 0.3, fout: 1.4 }); break; // sand going, with no knock at the end of it
      case "fall": this._play("quake", { out: this.warn, at: 0.6, dur: 2.6, gain: 0.17, fin: 0.05, fout: 1.4 }); this._play("pour", { out: this.warn, when: t + 0.3, at: 11.3, dur: 2.6, gain: 0.9, fin: 0.1, fout: 1.6 }); this._thumper(t + 0.95, 0.45, this.warn); break;
      case "cable": // under tension, then gone
        this._duck(0.55, 0.8);
        this._breath({ gain: 0.9, a: 0.002, d: 0.08, f: 3200, q: 1.2 });
        for (const n of [1, 2.76, 5.4]) this._tone({ type: "sawtooth", gain: 0.2 / Math.sqrt(n), a: 0.003, d: 1.1 / Math.sqrt(n), f: 150 * n * rnd(0.96, 1.04), f2: 52 * n, lp: 2600, send: 0.4 });
        if (this.clicks) this._play("clip", { at: pick(this.clicks), dur: 0.7, gain: 0.7, rate: 0.55, send: 0.4 }); break;
      case "charge": { // about two seconds of warning, from its side
        const p = side * 0.85; this._duck(0.3, 2.2, 0.05);
        this._groan(t, 1.5, 2.2, p, this.warn); this._play("slide", { out: this.warn, at: rnd(20, 28), dur: 2.1, gain: 1, fin: 1.4, fout: 0.25, rate: 0.8, pan: p });
        this._tone({ out: this.warn, type: "sawtooth", gain: 0.3, a: 1.6, d: 0.5, f: E * 1.5, f2: E * 4, lp: 700, pan: p });
        for (const f of [E * 8, E * 8 * 1.045]) this._tone({ out: this.warn, type: "square", gain: 0.07, a: 1.5, d: 0.5, f, f2: f * 1.26, lp: 1800, pan: p, send: 0.3 });
        for (let x = 0, gap = 0.36; x < 1.9; x += gap, gap = Math.max(0.09, gap * 0.8)) { this._breath({ out: this.warn, when: t + x, gain: 0.5 + x * 0.3, a: 0.008, d: 0.08, f: 1900, q: 4, pan: p }); this._tone({ out: this.warn, when: t + x, gain: 0.16, d: 0.12, f: 210, f2: 90, pan: p }); }
        break;
      }
      case "dodged": // it goes past, and you breathe out
        this._breath({ gain: 0.8, a: 0.25, d: 0.5, f: 1800, f2: 300, q: 1.4, pan: side * 0.6 }); this._play("slide", { at: rnd(20, 30), dur: 1.6, gain: 0.8, fin: 0.2, fout: 0.8, pan: -side * 0.6 });
        this._breath({ when: t + 0.6, gain: 0.45, a: 0.25, d: 0.9, f: 600, f2: 420, q: 3, send: 0.3 }); break;
      case "thump": if (data.small) this._drum(t, 0.85); else this._thumper(t, 1, this.sfx); break; // small: the child's hand on the drum
      case "drum": { // the child's drum in the storm, from the side of the safe line; a double beat when you are on it
        const p = clamp(data.side || 0, -1, 1) * 0.9; this._drum(t, 1.25, p, this.warn); if (!p) this._drum(t + 0.17, 0.8, 0, this.warn); break; }
      case "sign": { // the worm is coming: a rise you feel before you see it
        const D = 5.5; this._duck(0.35, D, 0.6);
        this._tone({ out: this.warn, gain: 0.4, a: D * 0.85, d: 1.6, f: 27, f2: 62 });
        // no synthesiser and no monster: sand being shoved aside, hide groaning, and a flutter under your feet that grows
        this._play("skid", { out: this.warn, when: t + D * 0.2, at: 0.8, dur: D * 0.8 + 1.4, gain: 20, rate: 0.42, fin: D * 0.75, fout: 1.2, lp: 700, hp: 40, send: 0.1 });
        this._play("pour", { out: this.warn, at: 11.3, dur: D * 0.6 + 1.4, when: t + D * 0.4, gain: 4, rate: 0.7, fin: D * 0.5, fout: 1.2 });
        this._groan(t + D * 0.45, 1.5, D * 0.6, 0, this.warn);
        if (this.buf.skin) for (let x = 0; x < D; x += lerp(0.075, 0.14, x / D)) this._play("skin", { out: this.warn, when: t + x, dur: 0.22, fin: 0.004, fout: 0.15, gain: (0.05 + 0.6 * (x / D) ** 2) * rnd(0.7, 1), rate: rnd(0.62, 0.72), lp: 500, pan: rnd(-0.25, 0.25) });
        this._play("rumble", { out: this.warn, at: rnd(12, 16), dur: D + 1.2, gain: 0.9, fin: D * 0.8, fout: 1 });
        for (let x = 0, gap = 0.6; x < D; x += gap, gap = Math.max(0.07, gap * 0.87)) this._breath({ out: this.warn, when: t + x, gain: 0.12 + x / D * 0.5, a: 0.02, d: 0.12, f: 2400, q: 0.8, grit: true });
        break;
      }
      case "verse": // the child begins the song: two beats on the drum and a small high answer
        this._drum(t, 0.55); this._drum(t + 0.62, 0.45);
        this._voice(this._play("lament", { out: this.voice, when: t + 1.1, at: 2.6, dur: 1.9, rate: rnd(1.19, 1.27), gain: 0.42, fin: 0.25, fout: 0.8, send: 0.8, hp: 300 }), 3); break;
      case "name": // nothing
        this.silent = true; this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(0, t, 0.35); break;
    }
  }

  // ---------- continuous layers ----------
  // long recordings played as overlapping pieces from random places, so no loop point is ever heard
  _stream(name, key, gainNode, level, { from = 0, to, len = [6, 9], xf = 1.5, rate = [1, 1], out = gainNode, buffer, tc = 0.25 } = {}) {
    this._to(gainNode.gain, level, tc);
    const t = this.ctx.currentTime, st = this.streams[name] ||= { next: t, until: 0 };
    if (level > 0.001) st.until = t + 2;
    const b = buffer || this.buf[key]; if (!b || t >= st.until) { st.next = t; return; }
    while (st.next < t + this.ahead) {
      const L = rnd(...len), r = rnd(...rate), when = Math.max(st.next, t), end = Math.min(to ?? b.duration, b.duration) - L * r;
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain(); src.buffer = b; src.playbackRate.value = r;
      const up = new Float32Array(16).map((_, i) => Math.sin(i / 15 * Math.PI / 2)), down = up.slice().reverse();
      g.gain.value = 0; g.gain.setValueCurveAtTime(up, when, xf); g.gain.setValueCurveAtTime(down, when + L - xf, xf);
      src.connect(g); g.connect(out); src.start(when, rnd(from, Math.max(from, end))); src.stop(when + L + 0.02);
      st.next = when + L - xf;
    }
  }

  _enter(mode) {
    const t = this.ctx.currentTime, prev = this.mode; this.mode = mode;
    if (this.silent && mode !== "end") { this.silent = false; this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(1, t, 0.4); }
    if (mode === "end") { this.endAt = t; this.endSung = false; this._cutVoice(0.5); this._unhush(); }
    else if (prev === "end") this._cutVoice(0.4);
    if (mode === "title") this.nextFar = t + 6;
  }

  // is the device keeping up? Sound that was not finished in time shows as a clock that falls behind. If it keeps happening, the layers missed least go
  _watch(t) {
    if (this.ctx.state !== "running") { this.watch = null; return; } // stopped by a call or a locked screen, not slow
    const w = this.watch ||= { from: 0, least: 0, was: null }, late = performance.now() / 1000 - t; if (!w.from) { w.from = t; w.least = late; }
    w.least = Math.min(w.least, late); if (t - w.from < 4) return;
    const gone = w.was === null ? 0 : w.least - w.was; if (gone > 0.01 && gone < 1.5) this.lost += gone; w.was = w.least; w.from = 0;
    this.slip = (this.slip || 0) * 0.6 + (gone < 1.5 ? Math.max(0, gone) : 0); if (this.slip > 0.22) this.thin = true; // a slip now and then is nothing
  }

  _tick() {
    if (!this.out || !this.on) return;
    const t = this.ctx.currentTime, s = this.state; if (!this.offline) this._watch(t); const extra = this.thin ? 0 : 1;
    if (s.mode !== this.mode) this._enter(s.mode);
    const ride = s.mode === "ride", end = s.mode === "end", title = s.mode === "title", w = (s.ride - 1) / 5;
    const st = ride ? clamp((s.storm - 0.1) / 0.6) : 0, calm = 1 - st; // storm strips the music
    const step = clamp(t - (this.tickT ?? t), 0, 0.2); this.tickT = t; // quick to come, slow to go
    const ease = (k, to, up, down) => this[k] = (this[k] || 0) + (to - (this[k] || 0)) * (1 - Math.exp(-step / (to > (this[k] || 0) ? up : down)));
    const sp = ease("eSpeed", ride ? s.speed : s.mode === "song" ? s.speed * 0.6 : 0, 0.15, 0.9), lean = ease("eLean", ride ? s.lean : 0, 0.05, 0.42), dg = ease("eDanger", ride ? s.danger : 0, 0.05, 0.35), going = ride || sp > 0.04, th = ride || s.mode === "foot" ? s.threat : 0, wide = ride ? s.wide : 0;

    // ground
    const windK = end ? 0.2 : 1;
    this._stream("dune", "dune", this.gDune, (end ? 1.4 : 4.2 - sp * 1.5) * windK, { from: 8, to: 80, len: [9, 14], xf: 2.5 });
    this._to(this.galeLP.frequency, 500 + sp * 2600 + wide * 900 - st * (900 + sp * 1200) + st * 300, 0.3);
    this._stream("gale", "gale", this.gGale, ((going ? 0.03 + sp * sp * 0.26 + wide * 0.08 : 0.025) * (1 - lean * 0.45) + st * 0.3) * windK, { from: 5, to: 145, len: [7, 11], xf: 2 });
    this._to(this.airBP.frequency, 420 + sp * 500 + st * (Math.sin(t * 0.9) * 180 + Math.sin(t * 2.3) * 90), 0.15);
    const noWind = this.buf.dune ? 0 : 0.05;
    this._stream("air", null, this.gAir, this.weak && this.buf.dune && st < 0.05 ? 0 : (0.012 + noWind + sp * 0.02 + st * (0.12 + 0.05 * Math.sin(t * 1.3))) * windK, { buffer: this.noise, len: [3, 5], xf: 1 });
    this._stream("grit", null, this.gGrit, extra * (sp * sp * 0.16 + st * 0.25) * windK, { buffer: this.grit, len: [2.5, 4.5], xf: 0.6, rate: [0.8, 1.25] });

    const bedOn = end ? 0 : 1;
    this._to(this.gBreath.gain, bedOn * calm * (title ? 0.22 : s.mode === "song" ? 0.18 : 0.22 + w * 0.2), 0.6);
    const under = bedOn * (going ? (0.08 + sp * sp * 0.85 + w * 0.12) * (1 - st * 0.8) : th * 0.25);
    this._stream("rumble", "rumble", this.gRumble, under, { from: 12, to: 24, len: [3.5, 5.5], xf: 1.4, rate: [0.9, 1.1], out: this.rumbleIn });
    // the body itself, dragging through sand: a recording of something heavy being pulled, slowed until it is huge. Now and then the hide groans
    this._stream("drag", "skid", this.gDrag, going && !end ? (2 + sp * sp * 11) * (1 - st * 0.6) * (1 - lean * 0.35) : 0, { from: 0.8, to: 9, len: [4, 6.5], xf: 1.6, rate: [0.34, 0.46], tc: 0.4 });
    if (ride && t > this.nextGroan) { if (this.nextGroan > 0 && lean < 0.1 && st < 0.3 && th < 0.8) this._groan(t, rnd(0.3, 0.5), rnd(2.2, 3.4), rnd(-0.5, 0.5), this.bed); this.nextGroan = t + rnd(7, 15); }
    this._stream("cloth", "cloth", this.cloth, going ? Math.max(0, sp - 0.3) * 0.7 + lean * 0.6 + st * 0.5 : 0, { from: 1, to: 12, len: [1.5, 2.5], xf: 0.4, rate: [0.9, 1.15] });
    // he drops: the desert closes over and what is left is rope, heels dragging on hide, sand running past his head, his breath
    const low = lean * (0.45 + 0.55 * dg) * (1 - st * 0.7); this._to(this.windLP.frequency, 18000 * Math.pow(700 / 18000, low), 0.12);
    this._stream("rope", "rope", this.gRope, lean > 0.03 ? lean * (0.29 + dg * 0.6) : 0, { ...(this.ropeTo = !this.ropeTo) ? { from: 36.3, to: 42.5 } : { from: 58, to: 62.8 }, len: [1.4, 2.4], xf: 0.5, rate: [0.72 + dg * 0.16, 0.82 + dg * 0.2], tc: 0.18 });
    this._stream("skid", "skid", this.gSkid, lean > 0.03 ? lean * (3.6 + sp * 5) : 0, { from: 0.8, to: 9, len: [1.6, 2.6], xf: 0.5, rate: [0.75, 0.95], tc: 0.12 });
    this._stream("pour", "pour", this.gPour, lean > 0.03 ? lean * (0.8 + dg * 5) : 0, { from: 11.4, to: 19, len: [1.8, 3], xf: 0.6, rate: [0.85, 1.05], tc: 0.2 });
    if (lean > 0.7 && t > this.nextEffort) { // held breath going, more often as it gets worse
      if (this.nextEffort > 0) { const [at, dur] = pick([[1.55, 0.36], [2.95, 0.34], [7.24, 0.38], [8.62, 0.34]]); this._play("effort", { at, dur, gain: (at === 1.55 ? 0.95 : 0.4) * (0.6 + dg * 0.8), rate: rnd(0.8, 0.9), fin: 0.02, fout: 0.14, hp: 120, send: 0.04 }); }
      this.nextEffort = t + rnd(1, 1.5) - dg * 0.55;
    } else if (lean < 0.3 && this.nextEffort < t) this.nextEffort = 0;
    this._to(this.gSelf.gain, extra && ride && s.ride >= 3 ? calm * (0.12 + w * 0.22) : 0, 1);
    this._to(this.gOver.gain, extra && ride && s.ride >= 4 ? calm * (0.05 + w * 0.09) * (1 - dg * 0.7) : 0, 1.2);
    if (t >= this.nextOver) { this.overBP.frequency.setTargetAtTime(E * 2 * pick([6, 7, 8, 9, 10, 12]), t, 0.25); this.nextOver = t + rnd(0.9, 2.6); }
    this._to(this.gChoir.gain, ride && s.ride >= 5 ? calm * (s.ride === 6 ? 0.32 : 0.17) * (0.6 + wide * 0.4) : 0, 1.5);

    // cluster: louder and brighter with lean, tighter with danger
    const lv = bedOn * calm * clamp(lean * 1.15) * (0.5 + dg * 1.1 + w * 0.2), notes = clusterNotes(dg);
    notes.forEach((n, i) => this._to(this.singers[i].frequency, E * 4 * 2 ** (n / 12), 0.09));
    this._to(this.gCluster.gain, lv * (0.11 + dg * 0.46), 0.1);
    const near = clamp((dg - 0.35) / 0.65), shake = 0.34 * dg * dg;
    this._to(this.gEdge.gain, extra * lv * near * near * 0.9, 0.1);
    this._to(this.shiver.gain, 1 - shake, 0.1); this._to(this.shiverAmp.gain, shake, 0.1); this._to(this.shiverLFO.frequency, 5 + dg * 7, 0.2);
    this._to(this.clusterLP.frequency, 420 + dg * 3200, 0.1);

    // pulse: whispers, breath and thumper on an uneven grid. Closer threat, faster and fuller.
    const amb = ride && s.ride >= 2 ? (0.12 + w * 0.2) * calm : 0, push = end ? 0 : Math.max(th, st * 0.45, lean > 0.12 ? clamp(lean) * (0.4 + dg * 0.6) : 0);
    if (Math.max(push, amb) > 0.05) {
      if (this.nextBeat < t) this.nextBeat = t + 0.02;
      const step = 60 / lerp(62, 148, push) / 2;
      while (this.nextBeat < t + this.ahead) {
        const k = this.beat++ % 8, when = this.nextBeat + rnd(-0.012, 0.012), v = 0.2 + push * 0.55 + amb * 0.25;
        if (push > 0.05 && (k === 0 || (k === 5 && push > 0.45) || (k === 3 && push > 0.75))) this._thumper(when, (0.3 + push * 0.65) * (k ? 0.7 : 1) * (1 - st * 0.3));
        else if (s.ride >= 6 && k === 4 && ride && calm > 0.5) this._thumper(when, 0.3);
        const skin = [1, 0, 0.45, 0.7, 0, 0.55, 0.8, 0.35][k]; // a big frame drum under a drift, harder and closer as the plate nears the sand
        if (lean > 0.12 && skin && this.buf.skin) this._play("skin", { out: this.sfx, gain: skin * clamp(lean * 1.3) * (0.5 + dg * 0.6) * (1 - st * 0.4), when, dur: 0.9, fin: 0.002, fout: 0.6, rate: (k % 4 ? 0.98 : 0.78) * rnd(0.98, 1.02), pan: k % 2 ? 0.22 : -0.22, send: 0.16 });
        const beat = k % 2 === 0 ? k > 0 || push <= 0.05 : Math.random() < push * 0.9;
        if (beat && Math.random() < (extra ? 0.85 : 0.4)) this._whisper(when, v * (k % 4 === 2 ? 1.2 : 0.75));
        if (push > 0.7 && Math.random() < (push - 0.7) * 1.6) this._whisper(when + step / 2, v * 0.6);
        this.nextBeat += step;
      }
    }
    this._plug(t);
    if (title && t >= this.nextFar) { this._fragment(0.3); this.nextFar = t + rnd(17, 31); }

    // the ending: the voice alone. The only drum after it is the one the child is playing
    if (end && !this.silent) {
      if (!this.endSung && t >= this.endAt + 1.2 && (this.buf.lament || t > this.endAt + 5)) { this.endSung = true; this._lament({ gain: 0.85, rate: 0.84, send: 0.75, whole: true }); }
    }
  }
}
