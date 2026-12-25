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
export const cost = (n, m, sharp, air = 1, shade = true) => { const c = COST[n], dots = m.size * sharp ** 2; return c.ride[0] + (m.small ? 0 : c.wide) + c.ride[1] * dots - (shade ? 0 : c.shade) - (1 - air) * (c.dust[0] + c.dust[1] * dots); };
export const opening = (n, m, sharp) => COST[n].open[0] + COST[n].open[1] * m.size * sharp ** 2;

// points each way for one of the page's own: what a screen should have, what will do, and the least. A bigger screen is seen from further off.
export function marks(w, h, dpr) {
  const small = Math.min(w, h) < 600, far = small ? 1 : w * h > 1.4e6 ? 0.75 : 0.85, top = Math.min(dpr, w * h > 1.4e6 ? 1.5 : 2);
  return { size: w * h / 1e6, small, top, good: Math.min(top, 1.35 * far), fair: Math.min(top, 1.1 * far), least: 0.5 };
}
// The highest level a chip can draw at 60 a second, on this screen, sharp enough. slow: how many times slower it is than that Mac.
export const budget = (slow, m) => { for (let n = 4; n > 1; n--) if (slow * cost(n, m, m.good) <= 12.5) return n; return 1; }; // three quarters of the time there is, so it doesn't run hot

// Every step from the best this level can look to the least, in the order things are missed least: sharpness beyond what the eye needs, some dust,
// more sharpness, more dust, half the pictures (which pays for sharpness again), and shadows last of all, because they stand the rider on the worm.
export function ladder(n, m) {
  const steps = [], add = (sharp, air, shade, gap) => steps.push({ sharp, air, shade, gap, load: cost(n, m, sharp, air, shade) / gap });
  for (let s = m.top; s > m.good * 1.04; s *= 0.88) add(s, 1, true, FULL);
  add(m.good, 1, true, FULL); add(m.good, 0.6, true, FULL);
  for (let s = m.good * 0.9; s > m.fair * 1.03; s *= 0.9) add(s, 0.6, true, FULL);
  add(m.fair, 0.6, true, FULL); add(m.fair, 0.35, true, FULL);
  const from = steps.at(-1).load; let s = m.top; while (s > m.least && cost(n, m, s, 0.6) / HALF > from * 0.95) s *= 0.94;
  for (; s > m.least * 1.05; s *= 0.88) add(s, s > m.fair ? 0.6 : 0.35, true, HALF);
  add(m.least, 0.35, true, HALF); add(m.least, 0.35, false, HALF);
  return steps;
}

export class Pace {
  // change(step): make it so. weak(): this level is more than the device can do at 60 a second
  constructor(n, m, { change, weak }) { Object.assign(this, { n, m, change, weak, steps: ladder(n, m), at: 0, tick: FULL, slow: 0, wait: 40, sure: 20, roof: 0, roofT: 0 }); this.back(); }
  get step() { return this.steps[this.at]; }
  back() { this.skip = 8; this.sum = this.count = this.top = this.calm = 0; } // just back from somewhere else
  go(i) { i = Math.max(0, Math.min(this.steps.length - 1, i)); if (i === this.at && this.set) return false; this.set = true; this.at = i; this.sum = this.count = this.top = 0; this.skip = 3; this.change(this.step); return true; }
  // should this chip keep up with that step, even in the heaviest moments? As far as the opening scene can tell
  fits(s) { return this.slow * s.load <= (s.gap < 17 ? 0.9 : 0.75); }
  #first(ok) { const i = this.steps.findIndex(ok); this.go(i < 0 ? this.steps.length - 1 : i); }
  title() { this.#first(s => this.slow * opening(this.n, this.m, s.sharp) <= s.gap * 0.8); } // the opening scene is lighter than any ride, so it can be sharper
  start() { if (!this.fits(this.step) || this.step.gap > 17) this.#first(s => this.fits(s)); }
  // the page has changed size: about the same work as before. At its best it stays at its best, if that still fits
  resize(m) { const was = this.step, best0 = !this.at, far = x => Math.abs(Math.log(x.load / was.load)) + (x.gap === was.gap ? 0 : 1); this.m = m; this.steps = ladder(this.n, m); let best = 0; this.steps.forEach((s, i) => { if (best0 ? !this.fits(this.steps[best]) && this.fits(s) : far(s) < far(this.steps[best])) best = i; }); this.at = best; this.back(); this.roof = 0; this.trial = null; this.change(this.step); }
  // the least time there can be between two pictures on this screen, at or above the time asked for: a 90 Hz screen can only show 45 or 90, and 45 is fine
  get due() { let d = this.tick; while (d < this.step.gap - 3.4) d += this.tick; return Math.max(d, FULL); }
  // one picture took ms
  frame(ms) {
    if (this.skip > 0) { this.skip--; return; }
    ms = Math.min(ms, 1000); this.sum += ms; this.count++; this.top = Math.max(this.top, ms); this.roofT -= ms / 1000;
    if (this.sum < (this.trial ? 500 : 900) || this.count < 5) return;
    const secs = this.sum / 1000, mean = (this.sum - this.top) / (this.count - 1), due = this.due; this.sum = this.count = this.top = 0; // one long stop is a hiccup, not the pace
    if (mean > due * 1.15) return this.#down(mean, due);
    this.last = 0; this.calm = mean < due * 1.07 ? this.calm + secs : 0;
    if (this.trial) { if ((this.trial.left -= secs) <= 0) this.trial = null; return; }
    // smooth for a while: have a step back. Soon, if the opening scene says it will fit. Later, and only to see, if it says it won't
    const top = this.roofT > 0 ? this.roof : 0, i = this.at - 1; if (i < top) return;
    if (this.calm < (this.steps[i].gap !== this.step.gap ? this.sure : this.fits(this.steps[i]) ? 5 : 15)) return; // going from 30 a second to 60 and back shows, so it has to be sure
    this.trial = { from: this.at, left: 1.5 }; this.calm = 0; this.go(i);
  }
  #down(mean, due) {
    this.calm = 0;
    if (this.trial) { const { from } = this.trial; this.trial = null; this.roof = from; this.roofT = this.wait; this.wait = Math.min(600, this.wait * 2); this.last = 0; if (this.steps[from].gap !== this.step.gap) this.sure = Math.min(600, this.sure * 2); return this.go(from); } // that was too much: back, and leave it for a while
    // fewer points made no difference, so it isn't the points: go on to something else
    const s = this.step, held = this.last && mean > this.last * 0.93, over = Math.min(1.6, mean / due), n = this.steps.length - 1; let i = this.at + 1; this.last = mean; if (i > n) return;
    if (held && this.steps[i].gap === s.gap && this.steps[i].shade === s.shade) { i = this.steps.findIndex((x, q) => q > this.at && (x.gap !== s.gap || x.shade !== s.shade)); if (i < 0) i = n; }
    else while (i < n && this.steps[i].load > s.load / over * 0.97 && this.steps[i].gap === s.gap) i++;
    this.go(i); this.roof = i; this.roofT = 8; if (this.step.gap === s.gap) return;
    this.last = 0; if (this.told) this.sure = Math.min(600, this.sure * 2); else { this.told = true; this.weak?.(); }
  }
}
