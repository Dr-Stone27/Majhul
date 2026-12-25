// The child's story cloth: one woven panel for each ride. The prophet is in all of them. Beside the
// prophet the thread was left out, in the shape of a person, until somebody says who the rider was.
const C = { dark: "#2a1a11", red: "#8e2f1f", rust: "#6d2a1c", bone: "#e8dcc4", camel: "#b98356", pick: "#e8a862", warp: "#94795a", gap: "#150d08", bare: "#c0a57f" };
const NAMES = Object.keys(C), ID = Object.fromEntries(NAMES.map((k, i) => [k, i])), RGB = NAMES.map(k => [1, 3, 5].map(i => parseInt(C[k].slice(i, i + 2), 16)));
export const PW = 132, PH = 52;
const MAN = ["...##...", "..####..", "..####..", "..####..", "...##...", ".######.", "########", "########", "########", "########", ".######.", ".######.", ".######.", ".######.", "########", "########", "########", "##########", "##########", "##########"];
const cache = new Map();

// a panel as a grid of coloured knots
function panel(i, filled) {
  const key = i + (filled ? "n" : ""); if (cache.has(key)) return cache.get(key);
  const G = new Uint8Array(PW * PH), p = (a, b, w, h, c) => { for (let y = Math.max(0, b); y < Math.min(PH, b + h); y++) for (let x = Math.max(0, a); x < Math.min(PW, a + w); x++) G[y * PW + x] = ID[c]; };
  cache.set(key, G);
  if (i < 0) { for (let x = 0; x < PW; x++) p(x, 0, 1, PH, x % 2 ? "gap" : "warp"); return G; }
  const ground = ["dark", "red", "dark", "rust", "dark", "red"][i], other = ground === "dark" ? "red" : "dark"; p(0, 0, PW, PH, ground);
  for (let a = 0; a < PW; a++) { const t = a % 12, h = t < 6 ? t : 11 - t; p(a, 0, 1, 1 + h, "bone"); p(a, PH - 1 - h, 1, 1 + h, "bone"); if (a % 4 < 2) { p(a, 8, 1, 1, "camel"); p(a, PH - 10, 1, 1, "camel"); } }
  const wave = (y, c, s = 0, k = 3) => { for (let a = 3; a < PW - 3; a++) { const t = (a + s) % 44, h = t < 22 ? t : 43 - t; p(a, y - (h / k | 0), 1, 6, c); } };
  const dia = (a, b, r, c) => { for (let q = -r; q <= r; q++) for (let w = -(r - Math.abs(q)); w <= r - Math.abs(q); w++) if ((Math.abs(q) + Math.abs(w)) % 3 !== 1) p(a + w, b + q, 1, 1, c); };
  if (i === 0) dia(104, 22, 11, "pick");                                                                       // the call: the sound going out
  if (i === 1) for (const [a, b, f] of [[88, 20, 1], [103, 13, -1], [116, 22, 1]]) { p(a - 1, b - 2, 3, 3, "camel"); p(a - 1, b + 1, 3, 6, "camel"); for (let q = 0; q < 5; q++) { p(a + f * (q + 1), b + 1 - (q >> 1), 1, 2, "camel"); p(a - f * (q + 1), b + 2 + (q >> 1), 1, 2, "camel"); p(a + f * (q >> 1) + 1, b + 7 + q, 2, 1, "camel"); p(a - f * q - 1, b + 7 + (q >> 1), 2, 1, "camel"); } } // men thrown
  if (i === 2) for (const c of [14, 112]) for (let r = 0; r < 27; r++) { const w = 5 + (r >> 2) * 2; p(c - (w >> 1), 11 + r, w, 1, r % 6 < 2 ? "red" : "camel"); } // two walls of rock
  if (i === 3) wave(25, "camel", 22, 4);                                                                       // the other worm
  if (i === 4) { for (let a = 5; a < PW - 6; a += 6) for (let b = 11; b < 34; b += 5) p(a + b * 2 % 6, b, 4, 1, b % 2 ? "camel" : "warp"); p(28, 11, 44, 24, ground); } // the storm stands back from them
  if (i === 5) { p(80, 11, 46, 5, "camel"); p(84, 16, 38, 2, "bone"); p(88, 10, 8, 1, "bone"); p(108, 10, 8, 1, "bone"); for (const a of [87, 98, 108, 119]) p(a, 18, 1, 18, "bone"); } // the ship and its four ropes
  wave(39, other);
  const man = (a, b, f) => MAN.forEach((l, r) => { const o = a + (l.length === 8 ? 1 : 0); [...l].forEach((q, k) => { if (q === "#") f(o + k, b + r); }); });
  man(54, 13, (a, b) => p(a, b, 1, 1, "bone")); p(67, 10, 1, 24, "bone"); dia(67, 11, 2, "bone");
  man(36, 13, (a, b) => p(a, b, 1, 1, filled ? "pick" : a % 2 ? "gap" : "bare"));
  return G;
}

const rough = new Float32Array(4096).map(() => Math.random()), K = 3; // each knot is 3 by 3, lit from the upper left
const STITCH = [1.1, 1.04, 0.9, 1.06, 1, 0.84, 0.86, 0.8, 0.68], CORD = [0.8, 1.12, 0.72, 0.8, 1.12, 0.72, 0.8, 1.12, 0.72];
// done: finished panels. now: the one on the loom, woven up to `k`. named: how many gaps are filled in.
// was: how far it was woven last time. Then only the rows woven since are drawn: a phone can't draw the whole cloth again for every picture.
export function weave(canvas, { done = 0, now = -1, k = 1, named = 0, was } = {}) {
  const W = PW * 6 * K, H = PH * K, x = canvas.getContext("2d"); if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
  const one = was !== undefined, n0 = one ? now : 0, n1 = one ? now + 1 : 6, b0 = one ? Math.max(0, Math.floor(PH * (1 - k) - 1.6)) : 0, b1 = one ? Math.min(PH, Math.ceil(PH * (1 - was)) + 1) : PH;
  const wide = (n1 - n0) * PW * K, im = x.createImageData(wide, (b1 - b0) * K), D = im.data;
  for (let n = n0; n < n1; n++) {
    const full = panel(n, n < named), loom = panel(-1), edge = n < done ? 0 : n === now ? PH * (1 - k) : PH; // woven from the bottom up
    for (let b = b0; b < b1; b++) for (let a = 0; a < PW; a++) {
      const over = b >= edge - rough[(a * 7 + n) & 4095] * 1.6, id = (over ? full : loom)[b * PW + a], c = RGB[id], cord = !over || id === ID.gap || id === ID.bare;
      const u = 0.9 + 0.2 * rough[(a * 31 + b * 57 + n * 911) & 4095] + 0.05 * Math.sin(b * 1.7 + n), S = cord ? CORD : STITCH;
      for (let s = 0; s < 9; s++) { const q = ((((b - b0) * K + (s / 3 | 0)) * wide) + ((n - n0) * PW + a) * K + s % 3) * 4, m = u * S[s]; D[q] = c[0] * m; D[q + 1] = c[1] * m; D[q + 2] = c[2] * m; D[q + 3] = 255; }
    }
  }
  x.putImageData(im, n0 * PW * K, b0 * K); return canvas;
}
