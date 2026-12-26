// The ground plan of a ride he sees. Stretch after stretch, each with two ways round a block of rock: a long one, whose bend
// is too tight to steer, and a short one, where something may be waiting. No drawing here, only where things are and what happens.
// Every stretch has a shape of its own, drawn from the ride's words: the same words always give the same ride, other words another one.
// `s` is metres along a stretch, `x` metres to the right of its middle, `u` metres along a way.
const ease = k => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
export const LEAD = 175, GAP = 120, ROOM = 17, LEN = 272; // to the first stretch, open sand between two, half a way's width, how far one goes
export const PERIOD = LEN + GAP, startOf = i => LEAD + i * PERIOD;
const hash = t => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export function dice(text) { let a = hash(text); return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- the shape of one stretch ----------
// every whole metre of a way, so a place on it can be looked up at once
const even = P => { const out = []; let i = 0; for (let u = 0; u <= P.at(-1).u; u++) { while (i < P.length - 2 && P[i + 1].u < u) i++; const a = P[i], b = P[i + 1], k = Math.min(1, Math.max(0, (u - a.u) / (b.u - a.u || 1))); out.push({ s: a.s + (b.s - a.s) * k, x: a.x + (b.x - a.x) * k, h: a.h + (b.h - a.h) * k, u }); } return out; };
// the long way: out at one angle, round a bend too tight to steer, back at another. The two straights are whatever brings it back to the middle at the far end
function longWay({ a, b, wa, wb, t }) {
  const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), X = -(wa * (1 - ca) + t * (cb - ca) - wb * (1 - cb)), Z = LEN - wa * sa - t * (sa + sb) - wb * sb, d = sa * cb + ca * sb, p = (X * cb + Z * sb) / d, q = (Z * sa - X * ca) / d;
  if (p < 16 || q < 16) return null; const P = []; let s = 0, x = 0, h = 0, u = 0;
  for (const [len, k] of [[a * wa, 1 / wa], [p, 0], [(a + b) * t, -1 / t], [q, 0], [b * wb, 1 / wb]]) for (let e = 0; e < len - 0.01;) { P.push({ s, x, h, u }); const g = Math.min(1 - (u % 1 || 0) || 1, len - e); h += k * g / 2; s += Math.cos(h) * g; x += Math.sin(h) * g; h += k * g / 2; u += g; e += g; }
  P.push({ s, x: 0, h: 0, u }); return { P, bend: [a * wa + p, a * wa + p + (a + b) * t] };
}
function shortWay({ side, amp, waves, turn }) { // to the other side of the block, straight or winding
  const X = s => -(s < LEN / 2 ? ease(s / 78) : ease((LEN - s) / 78)) * (side + amp * Math.sin(6.2832 * waves * (s / LEN - 0.5) + turn)), P = []; let u = 0;
  for (let s = 0; s <= LEN; s += 1) { P.push({ s, x: X(s), h: Math.atan(X(s + 0.5) - X(s - 0.5)), u }); u += Math.hypot(1, X(s + 1) - X(s)); } return P;
}
const PLAINEST = { a: 0.86, b: 0.86, wa: 92, wb: 92, t: 50, side: 20, amp: 0, waves: 1, turn: 0, shift: 0 }, made = new Map();
export function ground(words = "") {
  if (made.has(words)) return made.get(words); const roll = dice("ground" + words), of = (lo, hi) => lo + roll() * (hi - lo); let g = null;
  for (let k = 0; k < 40 && !g; k++) g = shape(words ? { a: of(0.72, 1.02), b: of(0.72, 1.02), wa: of(76, 112), wb: of(76, 112), t: of(46, 54), side: of(15, 26), amp: roll() < 0.25 ? 0 : of(5, 11), waves: of(0.8, 1.7), turn: of(0, 6.28), shift: of(-26, 26) } : PLAINEST);
  g ||= shape(PLAINEST); if (made.size > 40) made.delete(made.keys().next().value); made.set(words, g); return g;
}
function shape(o) {
  const l = longWay(o); if (!l) return null; const g = { WAYS: { long: even(l.P), short: even(shortWay(o)) }, BEND: l.bend, PLAN: [] }; // both for a long way on the right; `side` turns them over
  g.FALL = { short: Math.round(g.WAYS.short.length / 2 + o.shift), long: Math.round((l.bend[0] + l.bend[1]) / 2) }; // where along each way a thing comes down
  g.WEAVE = [96, 180].map(u => Math.round(u + o.shift * 0.45)); // where on the short way a thing comes down on one side, and then on the other
  return rocksOf(g) ? g : null;
}
// a place along a way, straight on before it begins and after it ends
export function on(g, way, u) { const P = g.WAYS[way], n = P.length - 1; if (u < 0) return { s: u, x: 0, h: 0 }; if (u >= n) return { s: P[n].s + u - n, x: 0, h: 0 }; const i = Math.floor(u), k = u - i, a = P[i], b = P[i + 1]; return { s: a.s + (b.s - a.s) * k, x: a.x + (b.x - a.x) * k, h: a.h + (b.h - a.h) * k }; }
// the nearest place on a way: how far along, and how far to its right you are
export function near(g, way, s, x) { const P = g.WAYS[way]; let u = 0, d = 1e9; const see = i => { const e = (P[i].s - s) ** 2 + (P[i].x - x) ** 2; if (e < d) { d = e; u = i; } }; for (let i = 0; i < P.length; i += 6) see(i); see(P.length - 1); for (let i = Math.max(0, u - 6), to = Math.min(P.length - 1, u + 6); i <= to; i++) see(i); const p = P[u]; return { u, off: Math.sqrt(d), lat: (x - p.x) * Math.cos(p.h) - (s - p.s) * Math.sin(p.h), h: p.h }; }
// every rock of a stretch, for a long way on the right. False if the block between the two ways would come out too thin to read
function rocksOf(g) {
  const { WAYS, PLAN } = g, clear = (s, x) => Math.min(near(g, "long", s, x).off, near(g, "short", s, x).off), put = (s, x, r, lo) => PLAN.push({ s, x, r, lo }), across = (way, s) => WAYS[way].find(p => p.s >= s)?.x || 0;
  const mid = s => { let best = 0, b = -1; const to = across("long", s); for (let x = across("short", s); x < to; x += 1.5) { const c = clear(s, x); if (c > b) { b = c; best = x; } } return { x: best, c: b }; };
  // the block between them: the biggest that fits in the middle, then smaller ones out to each end
  const m = mid(LEN / 2), big = Math.min(21, m.c - 15); if (big < 13) return false;
  for (const q of [-1, 1]) { const e = mid(LEN / 2 + q * big * 0.8); put(LEN / 2 + q * big * 0.8, e.x, Math.min(big, e.c - 14.5), 44 + q * 2); }
  for (const q of [-1, 1]) { let s = LEN / 2 + q * big * 0.8, r = big; for (let k = 0; k < 5; k++) { let at = null; for (let d = r * 0.8; d < 60; d += 1.5) { const e = mid(s + q * d), rr = Math.min(18, e.c - 14); if (rr < 6.5) break; if (d >= (r + rr) * 0.82) { at = { s: s + q * d, x: e.x, r: rr }; break; } } if (!at) break; put(at.s, at.x, at.r, 22 + at.r); s = at.s; r = at.r; } }
  for (let k = 0; k < 4; k++) { const s = LEN / 2 + (k - 1.5) * 41, x = Math.min(across("short", s - 16), across("short", s), across("short", s + 16)); put(s, x - (ROOM + 5 + 19), 19, 36); } // the outside of the short way
  let last = null; for (let u = 48; u < WAYS.long.length - 48; u += 1) { const r = 17, p = on(g, "long", u), s = p.s - Math.sin(p.h) * (ROOM + 1 + r), x = p.x + Math.cos(p.h) * (ROOM + 1 + r); if (!last || Math.hypot(s - last.s, x - last.x) > r * 1.72) put((last = { s, x }).s, x, r, 38); } // the outside of the long way, shut right round the bend
  return PLAN.every(p => p.r > 5 && clear(p.s, p.x) - p.r > 11);
}

// ---------- what the two ways of a stretch can be. At least one always lets everybody through ----------
const KINDS = { turn: { long: "open", short: "closed" }, straight: { long: "closed", short: "clear" }, chased: { long: "open", short: "raiders" }, fought: { long: "closed", short: "raiders" }, rain: { long: "open", short: "half" }, squeeze: { long: "closed", short: "half" },
  toll: { long: "open", short: "toll" }, roll: { long: "open", short: "roll" }, weave: { long: "closed", short: "weave" } };
// where two things come down, one of the safe sides is beside the block. The ground is dealt again until a worm pressed right up to that side goes by without touching
const NEED = 11.5;
export function room(g, at) { let best = 15; for (let u = at - 26; u <= at + 32; u += 2) { const p = on(g, "short", u); for (let lat = 4; lat < best; lat += 0.25) { const s = p.s - Math.sin(p.h) * lat, x = p.x + Math.cos(p.h) * lat; if (g.PLAN.some(r => Math.hypot(s - r.s, x - r.x) < r.r * 0.86 + 6)) { best = lat; break; } } } return best; }
function roomy(form, half) { let g = null, most = 0; for (let k = 0; k < 24 && most < NEED; k++) { const a = ground(k ? form + "~" + k : form), r = room(a, a.WEAVE[half > 0 ? 1 : 0]); if (r > most) { most = r; g = a; } } return g; }
export const LANDS = ["rocks", "town", "wreck"]; // sandstone; a dead town half under the sand; an old ship lying in sand that moves
const stretch = (kind, land, side, half, show, seed, form) => ({ kind, land, side, half, show, seed, long: KINDS[kind].long, short: KINDS[kind].short, g: kind === "weave" ? roomy(form, half) : ground(form) }); // half: which side of the short way trouble comes to first, +1 for the block's side
const tools = words => { const roll = dice(words); return { roll, pick: a => a[Math.floor(roll() * a.length)], mix: a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; } }; };
export const LOOKS = [[0, 1], [1, 3], [3, 5]]; // the story's stretches in each vision
// the ride in the story, dealt afresh for everybody who plays it: an easy one first, then the rest, and always the way with something on it
export function story(words) {
  const { roll, pick, mix } = tools("story" + words), lands = mix([...LANDS]), first = pick(["straight", "turn"]), out = [];
  [first, first === "turn" ? "straight" : "turn", pick(["fought", "chased"]), pick(["squeeze", "rain"]), pick(["roll", "toll"])].forEach((kind, i) => {
    const land = lands[LOOKS.findIndex(([a, b]) => i >= a && i < b)]; let side = roll() < 0.5 ? -1 : 1; if (i > 1 && out[i - 1].side === side && out[i - 2].side === side) side = -side;
    if (kind === "toll" && land === "wreck") kind = "roll"; out.push(stretch(kind, land, side, roll() < 0.5 ? 1 : -1, "short", Math.floor(roll() * 900), i ? words + "/" + i : ""));
  });
  return Object.assign(out, { looks: LOOKS });
}
// a timed ride: the same words give everybody the same one
export function plan(words) {
  const { roll, pick, mix } = tools(words), looks = pick([[[0, 1], [1, 3], [3, 6]], [[0, 2], [2, 4], [4, 6]], [[0, 1], [1, 4], [4, 6]], [[0, 2], [2, 5], [5, 6]]]); // never more than three to remember
  // always two or three where the long way is shut and one to three where the short way is no use, so no habit gets you through
  const lands = mix([...LANDS]), bag = ["turn", "toll", pick(["squeeze", "fought"]), "weave", pick(["turn", "rain", "chased"]), pick(["straight", "fought", "squeeze", "chased"])];
  do mix(bag); while (bag[0] === "weave" || bag.some((k, i) => i && k === bag[i - 1]));
  const out = []; bag.forEach((kind, i) => {
    let side = roll() < 0.5 ? -1 : 1; if (i > 1 && out[i - 1].side === side && out[i - 2].side === side) side = -side;
    const land = lands[looks.findIndex(([a, b]) => i >= a && i < b)]; if (kind === "toll" && land === "wreck") kind = "roll"; const s = KINDS[kind].short;
    out.push(stretch(kind, land, side, roll() < 0.5 ? 1 : -1, ["half", "weave", "roll"].includes(s) || roll() < 0.55 ? "short" : "long", Math.floor(roll() * 900), words + "/" + i));
  });
  return Object.assign(out, { looks, mood: pick(["dawn", "morning", "noon", "gold", "dusk"]), at: [Math.round(roll() * 6000 - 3000), Math.round(roll() * 6000 - 3000)] });
}
// the quickest way through a stretch, for somebody who knows it all
export const quickest = t => t.short === "closed" || t.short === "toll" ? "long" : "short";
// how far the quickest ways are, from setting off to the last wall
export const far = list => LEAD + list.reduce((n, t) => n + t.g.WAYS[quickest(t)].length, 0) + GAP * (list.length - 1);

// ---------- what stands there ----------
export const rocks = t => t.g.PLAN.map((p, i) => ({ s: p.s, x: p.x, r: p.r, h: p.lo + ((t.seed * 7 + i * 29) % 34) * (p.r > 12 ? 1 : 0.5), seed: (t.seed + i) % 64 }));
// the houses of the dead town: the same ground filled with streets instead of stone. `turn` is against the way ahead
export function homes(t) {
  const roll = dice("town" + t.seed), out = []; for (const p of t.g.PLAN) {
    const ring = p.r < 9 ? [[0, 0]] : p.r < 14 ? [[-0.5, -0.42], [0.5, 0], [-0.42, 0.55]] : [[0, 0], [1, 0.16], [0.36, 0.94], [-0.62, 0.8], [-0.98, -0.14], [-0.4, -0.92], [0.55, -0.84]], far = Math.max(0, p.r - 5.5);
    for (const [a, b] of ring) { const k = roll(); if (k < 0.07 && ring.length > 3) continue; out.push({ s: p.s + a * far, x: p.x + b * far, turn: Math.floor(roll() * 4) * Math.PI / 2 + (roll() - 0.5) * 0.24, kind: k < 0.34 ? 0 : k < 0.62 ? 1 : k < 0.86 ? 2 : 3, size: 0.92 + roll() * 0.22 }); }
  } return out;
}
export const block = t => t.g.PLAN.map(p => ({ s: p.s, x: p.x, r: p.r })); // what is solid, whatever it is made of
export const inMiddle = (g, p) => near(g, "short", p.s, p.x).lat > 0 && near(g, "long", p.s, p.x).lat < 0; // between the two ways
// the frames of the old ship stand over the short way, in pairs that no longer all meet
export const frames = t => { const out = [], roll = dice("ribs" + t.seed); for (let u = 44; u <= t.g.WAYS.short.length - 44; u += 15) for (const q of [-1, 1]) { if (roll() < 0.2) continue; out.push({ u, q, size: 0.92 + roll() * 0.2, sink: roll() * 5 }); } return out; };
