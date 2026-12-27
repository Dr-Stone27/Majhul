// What moves while you play: how sharp the picture is, how much sand is in the air, whether there are shadows, and how often it is drawn.
// Nothing is drawn here. main.js says how long each picture took and is told what to change, so tests/phones.js can play it with made-up phones.

// What each level costs, in milliseconds on a MacBook's M4 Pro: [whatever the size, for each million points]. open: the opening scene, as main.js times it.
// ride: the heaviest ordinary moments. wide: more for the finer ground a big screen gets. shade, dust: the parts that go with the shadows and with the dust.
// tests/cost.mjs measures them. Do it again when the picture changes.
export const COST = [null,
  { open: [0.39, 0.22], ride: [0.5, 0.33], wide: 0.1, shade: 0.05, dust: [0.03, 0.08] },
  { open: [0.79, 0.34], ride: [0.95, 0.49], wide: 0.15, shade: 0.05, dust: [0.08, 0.06] },
  { open: [0.82, 0.63], ride: [1.15, 0.78], wide: 0.4, shade: 0.05, dust: [0.14, 0.08] },
  { open: [1.02, 0.87], ride: [1.42, 1.38], wide: 1.1, shade: 0.05, dust: [0.25, 0.12] }
];
export const REFERENCE = 0.026; // that Mac's score in level.js
const FULL = 1000 / 60, HALF = 1000 / 30;
// the two kinds of work in a picture: [what is the same however sharp it is, what the points take]
const parts = (n, m, sharp, air = 1, shade = true) => { const c = COST[n]; return [c.ride[0] + (m.small ? 0 : c.wide) - (shade ? 0 : c.shade) - (1 - air) * c.dust[0], (c.ride[1] - (1 - air) * c.dust[1]) * m.size * sharp ** 2]; };
export const cost = (...a) => { const [f, d] = parts(...a); return f + d; };
export const opening = (n, m, sharp) => COST[n].open[0] + COST[n].open[1] * m.size * sharp ** 2;
// The opening scene timed sharp and soft: how many times slower than that Mac at each kind of work. Never far from the plain answer, because a timing can be off.
export function split(n, m, sharp, ms, soft, msSoft) {
  const [f, d] = COST[n].open, k = ms / opening(n, m, sharp), near = x => Math.min(k * 2.5, Math.max(k * 0.3, x)), dots = near((ms - msSoft) / (d * m.size * (sharp ** 2 - soft ** 2)));
  return { d: dots, f: near((ms - dots * d * m.size * sharp ** 2) / f) };
}

// points each way for one of the page's own: what a screen should have, what will do, and the least. A bigger screen is seen from further off.
export function marks(w, h, dpr) {
  const small = Math.min(w, h) < 600, far = small ? 1 : w * h > 1.4e6 ? 0.75 : 0.85, top = Math.min(dpr, w * h > 1.4e6 ? 1.5 : 2);
  return { size: w * h / 1e6, small, top, good: Math.min(top, 1.35 * far), fair: Math.min(top, 1.1 * far), least: 0.5 };
}
// The highest level a chip can draw at 60 a second, on this screen, sharp enough. slow: how many times slower it is than that Mac.
export const budget = (slow, m) => { for (let n = 4; n > 1; n--) if (slow * cost(n, m, m.good) <= 12.5) return n; return 1; }; // three quarters of the time there is, so it doesn't run hot

// Every step from the best this level can look to the least, in the order things are missed least: sharpness beyond what the eye needs, some dust,
// more sharpness, more dust, half the pictures (which pays for sharpness again), and shadows last of all, because they stand the rider on the worm.
// steps.floor: on level 1, where the points have become a small part of the work. From there a softer picture is hardly faster, so nothing but a ride
// that really runs late takes it further, a step at a time, and if that doesn't help it gets this sharpness back and loses the shadows instead.
export function ladder(n, m, slow = { f: 1, d: 1 }) {
  const steps = [], work = ([f, d]) => slow.f * f + slow.d * d, add = (sharp, air, shade, gap) => { const [f, d] = parts(n, m, sharp, air, shade); steps.push({ sharp, air, shade, gap, f, d }); };
  const helps = s => { const [f, d] = parts(n, m, s, 0.35); return n > 1 || slow.d * d > 0.18 * slow.f * f; };
  for (let s = m.top; s > m.good * 1.04; s *= 0.88) add(s, 1, true, FULL);
  add(m.good, 1, true, FULL); add(m.good, 0.6, true, FULL);
  for (let s = m.good * 0.9; s > m.fair * 1.03; s *= 0.9) add(s, 0.6, true, FULL);
  add(m.fair, 0.6, true, FULL); add(m.fair, 0.35, true, FULL);
  const from = work([steps.at(-1).f, steps.at(-1).d]) / FULL; let s = m.top; while (s > m.least && work(parts(n, m, s, 0.6)) / HALF > from * 0.95) s *= 0.94;
  for (; s > m.least * 1.05; s *= 0.88) { add(s, s > m.fair ? 0.6 : 0.35, true, HALF); if (steps.floor === undefined && !helps(s)) steps.floor = steps.length - 1; }
  add(m.least, 0.35, true, HALF); steps.floor ??= steps.length - 1; add(steps[steps.floor].sharp, 0.35, false, HALF);
  return steps;
}

export class Pace {
  // change(step): make it so. weak(): this level is more than the device can do at 60 a second
  // learn(real): on level 1, how hard the rides turned out to be for this device beside what its opening scene said. Worth keeping for the next visit
  constructor(n, m, { change, weak, learn }) { Object.assign(this, { n, m, change, weak, learn, steps: ladder(n, m), at: 0, tick: FULL, real: 1, pair: { f: 0, d: 0 }, wait: 40, sure: 20, roof: 0, roofT: 0, up: n < 2 }); this.back(); }
  // how many times slower than that Mac: one number, or one for each kind of work
  set slow(x) { this.pair = x.f ? x : { f: x, d: x }; if (x.f) { const s = this.step; this.steps = ladder(this.n, this.m, x); this.at = Math.max(0, this.steps.findIndex(q => q.sharp <= s.sharp * 1.01 && q.gap >= s.gap)); } }
  // the share of its time this step should take
  load(s) { return this.real * (this.pair.f * s.f + this.pair.d * s.d) / s.gap; }
  // is there time left for something that isn't needed? [f, d]: what it costs, as in COST
  spare([f, d]) { const s = this.step; return s.gap < 17 && this.load(s) + this.real * (this.pair.f * f + this.pair.d * d * this.m.size * s.sharp ** 2) / s.gap <= 0.95; }
  #most(s) { return s.gap < 17 ? 0.9 : this.n > 1 ? 0.75 : 0.85; }
  // what really happened says more than any guess
  #real(s, load) { if (this.n > 1 || !this.pair.f) return; const was = this.real; this.real = Math.min(2, Math.max(0.25, was * load / this.load(s))); if (Math.abs(this.real / was - 1) > 0.02) this.learn?.(this.real); }
  get step() { return this.steps[this.at]; }
  back() { this.skip = 8; this.sum = this.count = this.top = this.calm = this.late = 0; } // just back from somewhere else
  go(i) { i = Math.max(0, Math.min(this.steps.length - 1, i)); if (i === this.at && this.set) return false; this.set = true; this.at = i; this.sum = this.count = this.top = this.late = 0; this.skip = 3; this.change(this.step); return true; }
  // should this chip keep up with that step, even in the heaviest moments? As far as the opening scene can tell
  fits(s) { return this.load(s) <= this.#most(s) * 1.001; }
  #first(ok) { const i = this.steps.findIndex(ok); this.go(this.n > 1 ? i < 0 ? this.steps.length - 1 : i : i < 0 ? this.steps.floor : Math.min(i, this.steps.floor)); } // shadows go only if the ride itself says so
  title() { const [f, d] = COST[this.n].open; this.#first(s => this.pair.f * f + this.pair.d * d * this.m.size * s.sharp ** 2 <= s.gap * 0.8); } // the opening scene is lighter than any ride, so it can be sharper
  start() { if (!this.fits(this.step) || this.step.gap > 17) this.#first(s => this.fits(s)); }
  // the page has changed size: about the same work as before. At its best it stays at its best, if that still fits
  resize(m) { const was = this.step, best0 = !this.at, far = x => Math.abs(Math.log(this.load(x) / this.load(was))) + (x.gap === was.gap ? 0 : 1); this.m = m; this.steps = ladder(this.n, m, this.pair.f ? this.pair : undefined); let best = 0; this.steps.forEach((s, i) => { if (best0 ? !this.fits(this.steps[best]) && this.fits(s) : far(s) < far(this.steps[best])) best = i; }); this.at = best; this.back(); this.roof = 0; this.trial = null; this.change(this.step); }
  // the least time there can be between two pictures on this screen, at or above the time asked for: a 90 Hz screen can only show 45 or 90, and 45 is fine
  get due() { let d = this.tick; while (d < this.step.gap - 3.4) d += this.tick; return Math.max(d, FULL); }
  // one picture took ms
  frame(ms) {
    if (this.skip > 0) { this.skip--; return; }
    ms = Math.min(ms, 1000); this.sum += ms; this.count++; this.top = Math.max(this.top, ms); if (ms > this.due * 1.3) this.late = (this.late || 0) + 1; this.roofT -= ms / 1000;
    if (this.sum < (this.trial ? 500 : 900) || this.count < 5) return;
    const secs = this.sum / 1000, mean = (this.sum - this.top) / (this.count - 1), due = this.due, late = this.late || 0; this.sum = this.count = this.top = this.late = 0; // one long stop is a hiccup, not the pace
    // a little late for three looks running is late too: 27 a second is not quite 30, and it shows
    const near = this.n < 2 && mean > due * 1.07 && late > 2; // pictures that really came late, not a screen with a slower beat
    this.edge = near ? (this.edge || 0) + 1 : 0;
    if (mean > due * 1.15 || near && (this.trial || this.edge > 2)) { this.edge = 0; return this.#down(mean, due); }
    this.last = 0; this.calm = mean < due * 1.07 ? this.calm + secs : 0;
    if (this.trial) { if ((this.trial.left -= secs) <= 0) { this.trial = null; if (!this.fits(this.step)) this.#real(this.step, this.#most(this.step)); this.up = this.n < 2; } return; }
    // smooth for a while: have a step back. Soon, if the opening scene says it will fit. Later, and only to see, if it says it won't
    const top = this.roofT > 0 ? this.roof : 0, i = this.step.shade ? this.at - 1 : this.steps.floor; if (i < top) return;
    if (this.calm < (this.steps[i].gap !== this.step.gap ? this.sure : this.fits(this.steps[i]) || this.up ? 5 : 15)) return; // going from 30 a second to 60 and back shows, so it has to be sure
    this.trial = { from: this.at, left: 1.5 }; this.calm = 0; this.go(i);
  }
  #down(mean, due) {
    this.calm = 0; this.up = false; if (this.load(this.step) < 1.02) this.#real(this.step, 1.02);
    if (this.trial) { const { from } = this.trial; this.trial = null; this.roof = from; this.roofT = this.wait; this.wait = Math.min(600, this.wait * 2); this.last = 0; if (this.steps[from].gap !== this.step.gap) this.sure = Math.min(600, this.sure * 2); return this.go(from); } // that was too much: back, and leave it for a while
    // fewer points made no difference, so it isn't the points: go on to something else
    const s = this.step, held = this.last && mean > this.last * 0.93, over = Math.min(this.n > 1 || s.gap < 17 ? 1.6 : 1.3, mean / due), n = this.steps.length - 1; let i = this.at + 1; this.last = mean; if (i > n) return;
    if (held && this.steps[i].gap === s.gap && this.steps[i].shade === s.shade) { i = this.steps.findIndex((x, q) => q > this.at && (x.gap !== s.gap || x.shade !== s.shade)); if (i < 0) i = n; }
    else if (this.at < this.steps.floor || this.n > 1) while (i < n && this.load(this.steps[i]) > this.load(s) / over * 0.97 && this.steps[i].gap === s.gap) i++;
    this.go(i); this.roof = i; this.roofT = 8; if (this.step.gap === s.gap) return;
    this.last = 0; if (this.told) this.sure = Math.min(600, this.sure * 2); else { this.told = true; this.weak?.(); }
  }
}
