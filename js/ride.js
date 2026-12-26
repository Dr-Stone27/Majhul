// The ride. The body is a chain of angles: grip keeps it in line, and a drift takes the
// grip away, so the tail swings out. The rider pays for it with his own weight on one line.
// Nothing on screen measures the drift. His body, the hide, the sand and the camera do.
import * as THREE from "three";
import { height, WIND } from "./world.js";
import { crew, crouched, prophet, child, raider } from "./people.js";

const M = 37, D = 5, R = 7, PLATE = 21, V = 26, TAIL = 24;
export const RISE = 2.6; // metres of worm showing above the sand. It is moving ground, not a train.
const EDGE = 0.37;  // half width of the open edge, radians round the body
const SAND = 0.86;  // where the still sand meets the hide, radians from the top
export const TUNE = {
  keen: 0.7,   // the tightest plain steering gets, radians a second, when a cable is close
  reach: 16,   // how near the tail has to pass to cut one, metres
  onset: 0.3, fill: 3.5,          // seconds before the lean starts to deepen, then seconds from nothing to the sand
  into: 1.25, against: 0.7,       // steering into a drift deepens it faster, against it slower
  sweet: 0.68, flat: 0.04, fall: 0.27, // best release depth, how wide the best is, how fast it dies either side
  hold: 2.1,                      // how much longer the prophet and the child hang on than a raider does
  boost: 0.6,                     // the best release adds this much of the cruising speed
  surge: 0.8, surgeT: 2.4, breath: 13 // a surge is this good a release, lasts this long, and the worm needs this many seconds to be ready again
};
const v3 = () => new THREE.Vector3(), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const turn = a => Math.atan2(Math.sin(a), Math.cos(a));
const toward = (x, to, rate, dt) => x + (to - x) * Math.min(1, dt * rate);
const frameOf = () => ({ p: v3(), t: v3(), u: v3(), b: v3() });

// One worm body: where each 5 m slice lies, and the frame function anything can stand on.
export class Chain {
  constructor(length) {
    this.length = length;
    for (const k of ["X", "Z", "A", "pA", "VX", "VZ", "roll", "slip", "acc"]) this[k] = new Float64Array(M);
    this.C = Array.from({ length: M }, v3); this.rise = RISE;
  }
  place(x, z, head, speed) {
    const dx = Math.sin(head), dz = Math.cos(head);
    for (let i = 0; i < M; i++) { this.X[i] = x - dx * i * D; this.Z[i] = z - dz * i * D; this.A[i] = this.pA[i] = head; this.VX[i] = dx * speed; this.VZ[i] = dz * speed; this.roll[i] = this.slip[i] = this.acc[i] = 0; }
    this.shape();
  }
  // head points at `head`, travels along `course`. `whip` above 1 runs a turn down the body faster than it travels.
  follow(dt, head, course, speed, whip) {
    const { X, Z, VX, VZ, A, slip, acc, pA } = this, px = X.slice(), pz = Z.slice();
    X[0] += Math.sin(course) * speed * dt; Z[0] += Math.cos(course) * speed * dt;
    A[0] = head; const rate = Math.min(1, dt * speed / D * whip);
    for (let i = M - 1; i > 0; i--) A[i] += (A[i - 1] - A[i]) * rate;
    for (let i = 1; i < M; i++) { X[i] = X[i - 1] - Math.sin(A[i]) * D; Z[i] = Z[i - 1] - Math.cos(A[i]) * D; }
    for (let i = 0; i < M; i++) {
      VX[i] = (X[i] - px[i]) / dt; VZ[i] = (Z[i] - pz[i]) / dt;
      const la = VX[i] * Math.cos(A[i]) - VZ[i] * Math.sin(A[i]), was = slip[i];
      slip[i] += (la - slip[i]) * Math.min(1, dt * 12);
      acc[i] += (clamp((slip[i] - was) / dt + speed * (A[i] - pA[i]) / dt, -60, 60) - acc[i]) * Math.min(1, dt * 8); pA[i] = A[i];
    }
  }
  rollTo(dt, target) { const r = this.roll; r[0] += (target - r[0]) * Math.min(1, dt * 3.5); for (let i = 1; i < M; i++) r[i] += (r[i - 1] * 0.985 - r[i]) * Math.min(1, dt * 14); }
  shape() {
    const { X, Z, C } = this, h = [];
    for (let i = 0; i < M; i++) { const r = i > 20 ? 1 - Math.pow((i - 20) / 16, 1.7) * 0.86 : 1; h.push((height(X[i], Z[i]) * 2 + height(X[Math.max(0, i - 1)], Z[Math.max(0, i - 1)]) + height(X[Math.min(M - 1, i + 1)], Z[Math.min(M - 1, i + 1)])) / 4 + this.rise * r - R * 1.06 * r); }
    for (let i = 0; i < M; i++) C[i].set(X[i], (h[Math.max(0, i - 2)] + h[Math.max(0, i - 1)] * 2 + h[i] * 3 + h[Math.min(M - 1, i + 1)] * 2 + h[Math.min(M - 1, i + 2)]) / 9 + (i < 3 ? (3 - i) * 0.5 : 0), Z[i]);
  }
  at(arr, s) { const c = clamp(s / D, 0, M - 1.001), i = Math.floor(c); return arr[i] + (arr[i + 1] - arr[i]) * (c - i); }
  frame = (s, o) => {
    const C = this.C, q = clamp(s / D, 0, M - 1.0001), i = Math.floor(q), f = q - i, a = C[Math.max(0, i - 1)], b = C[i], c = C[i + 1], d = C[Math.min(M - 1, i + 2)], f2 = f * f, f3 = f2 * f;
    for (const k of ["x", "y", "z"]) { o.p[k] = 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f3); o.t[k] = -0.5 * ((c[k] - a[k]) + 2 * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f + 3 * (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f2); }
    o.t.normalize(); o.b.set(0, 1, 0).cross(o.t).normalize(); o.u.crossVectors(o.t, o.b);
    const r = this.roll[i] * (1 - f) + this.roll[Math.min(M - 1, i + 1)] * f, cs = Math.cos(r), sn = Math.sin(r), ux = o.u.x, uy = o.u.y, uz = o.u.z;
    o.u.set(ux * cs + o.b.x * sn, uy * cs + o.b.y * sn, uz * cs + o.b.z * sn); o.b.set(o.b.x * cs - ux * sn, o.b.y * cs - uy * sn, o.b.z * cs - uz * sn); return o;
  };
}

export class Ride {
  constructor(scene, world, worm, driver) {
    Object.assign(this, { world, worm, driver });
    this.group = new THREE.Group(); scene.add(this.group);
    const c = this.chain = new Chain(worm.length); this.X = c.X; this.Z = c.Z; this.frame = c.frame;
    this.input = { steer: 0, drift: false };
    this.people = []; this.handlers = {}; this.obstacles = []; this.avoid = []; this.hung = []; this.cables = []; this.seek = null; this.rival = null;
    this.body = { frame: c.frame, length: worm.length, R, slipAt: s => c.slip[clamp(Math.round(s / D), 0, M - 1)], on: false }; world.bodies.push(this.body);
    const rc = this.rchain = new Chain(worm.length); this.rbody = { frame: rc.frame, length: worm.length, R, slipAt: s => rc.slip[clamp(Math.round(s / D), 0, M - 1)], on: false }; world.bodies.push(this.rbody);
    const add = (kind, i, s, a, up, down) => { const o = new THREE.Group(); o.add(up); if (down) o.add(down); this.group.add(o); const p = { kind, i, o, up, down, s, a, s0: s, a0: a, state: "on", t: 0 }; this.people.push(p); return p; };
    add("prophet", 0, 37, 0, prophet(), crouched("prophet")); add("child", 0, 40, 0.14, child(), crouched("child"));
    add("crew", 0, 34, -0.2, crew(0)); add("crew", 1, 35, 0.24, crew(1)); add("crew", 2, 43, -0.16, crew(2));
    this.pool = []; this.addRaider = () => { const n = this.pool.length, p = add("raider", n, 90, 0, raider()); p.state = "gone"; p.o.visible = false; this.pool.push(p); return p; };
    for (let i = 0; i < 6; i++) this.addRaider();
    this.reset();
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  emit(name, data = {}) { for (const f of this.handlers[name] || []) f(data); this.onsound?.(name, data); }
  reset({ x = 0, z = 0, head = Math.atan2(WIND.x, WIND.y) + 1.15, crew = [true, true, true], raiders = 4, glance = true, keepDust = false } = {}) {
    this.glances = glance; this.breath = 1; this.surging = 0; this.fed = 0;
    this.head = this.course = head; this.chain.place(x, z, head, V);
    this.alive = [0, 1, 2].map(i => crew[i] !== false);
    Object.assign(this, { t: 0, dist: 0, speed: V, open: 0.4, held: 0, depth: 0, danger: 0, quality: 0, dir: 1, yaw: 0, hook: 0, hookIn: 0, over: 0, thrown: 0, asked: 0, askedT: 9, flip: 0, turnT: 0, msg: "straight", msgT: 0, lost: null, wasDrift: false, needUp: false, lineOver: false, inSweet: false,
      lean: 0, letGo: 9, flare: 0, side: 1, close: 0, wide: 0, loose: 0, boost: 0, boostT: 0, threat: 0, lookAt: 0, glance: 0, glanceT: 0, wallow: 0, shake: 0, spray: 0, veil: 0, camSet: false, tilt: 0 });
    if (!keepDust) this.world.clearDust(); this.body.on = false; this.stopRival();
    for (const p of this.people) Object.assign(p, { s: p.s0, a: p.a0, state: p.kind === "raider" || (p.kind === "crew" && !this.alive[p.i]) ? "gone" : "on", t: 0, grip: 1, told: false, slipping: false });
    for (const o of this.obstacles) o._hit = o._near = false;
    for (let k = 0; k < raiders; k++) this.#board(this.#spare(), 62 + k * 8, k, 1);
  }
  stop() { this.body.on = false; this.stopRival(); }
  shout() { if (this.over > 0) return; if (this.glances && !this.rival && !(this.hookIn > 0) && this.hook < 3) this.glanceT = 1.05; if (!(this.hookIn > 0)) this.hookIn = 0.55; // shouting again doesn't start them over
    this.say("shout", 0.6); this.emit("shout");
    if (this.surges && this.breath >= 1 && !this.wasDrift && !this.flip && !this.bracing) { this.breath = 0; this.surging = TUNE.surgeT; this.boost = Math.max(this.boost, TUNE.surge); this.boostT = Math.max(this.boostT, TUNE.surgeT); this.wallow = 0; this.emit("surge"); } } // in a timed ride a shout on the straight makes the worm run. Before a bend (bracing) it only tells your people to hold on
  say(m, t = 2.4) { this.msg = m; this.msgT = t; }
  // breath given back, for spice or for having gone the right way. `push`: a little speed with it, and a run that is going on goes on longer
  feed(k, push = 0) {
    if (!this.surges) return; const was = this.breath; this.breath = Math.min(1, was + k); if (was < 1 && this.breath >= 1) this.emit("ready"); if (!push) return;
    if (this.surging > 0) { this.surging = Math.min(TUNE.surgeT, this.surging + push); this.boostT = Math.max(this.boostT, this.surging); } else if (this.wasDrift) this.fed = push * 2; else if (!this.over) { this.boost = Math.max(this.boost, TUNE.surge); this.boostT = Math.max(this.boostT, push * 2); }
  }

  // raiders haul themselves up off the tail
  #spare() { return this.pool.find(p => p.state === "gone") || this.addRaider(); }
  #board(p, s, k, climbed) { Object.assign(p, { state: "on", s, a0: (k % 2 ? 1 : -1) * (0.28 + (k % 3) * 0.06), grip: 1, tough: [1, 0.15, 1.45, 0.75, 1.9, 1.2][k % 6], climb: climbed, told: false, t: 0 }); p.a = p.a0; p.o.quaternion.identity(); }
  spawnRaiders(n) { for (let k = 0; k < n; k++) this.#board(this.#spare(), 88 + k * 6, k, -k * 0.35); }

  step(dt) {
    const I = this.input, c = this.chain, T = TUNE;
    if (!I.drift) this.needUp = false;
    // which way the hands are asking for, and how long ago they last asked
    const ask = Math.abs(I.steer) > 0.3 ? Math.sign(I.steer) : 0; if (ask) { this.asked = ask; this.askedT = 0; } else this.askedT += dt;
    this.flip = Math.max(0, this.flip - dt);
    const drift = I.drift && !this.over && !this.needUp && !this.flip; this.body.on = true; this.t += dt; this.msgT -= dt;
    if (this.hookIn > 0 && (this.hookIn -= dt) <= 0) { this.hook = 5; this.say("hooked", 1.6); this.emit("hooked"); } this.hook = Math.max(0, this.hook - dt);
    if (drift && !this.wasDrift) { this.dir = ask || (this.askedT < 0.6 && this.asked) || (this.rival?.phase === "charge" ? -this.rival.side : this.lane ? this.lane.side : this.asked || -this.dir); Object.assign(this, { thrown: 0, turnT: 0, lost: null, lineOver: false, inSweet: false, depth: 0, held: 0, boost: 0, boostT: 0, wallow: 0 }); this.emit("drift"); }
    // steering the other way in a drift takes it over to that side: at once if it has only just begun, otherwise the rider comes up and throws the line across
    if (drift && ask && ask !== this.dir) { if (this.held < 0.35) this.dir = ask; else if ((this.turnT += dt) > 0.12) { this.turnT = 0; this.flip = 0.26; } } else this.turnT = 0;
    if (!drift && this.wasDrift && !this.over && !this.flip) this.#release();
    this.wasDrift = drift; this.held = drift ? this.held + dt : 0;
    const into = drift && I.steer ? Math.sign(I.steer) * this.dir : 0;
    if (drift) {
      if (!this.lineOver && this.held >= 0.14) { this.lineOver = true; this.emit("throw"); }
      const along = this.lane && this.dir === this.lane.side; // round a bend between rocks it settles at its best and stays there, since the bend is longer than a drift can be held
      if (this.held > T.onset) this.depth = Math.min(along && !this.lane.out ? Math.max(T.sweet, this.depth) : 1.08, this.depth + dt / T.fill * (into > 0 ? T.into : into < 0 ? T.against : 1) * (along && this.depth >= T.sweet ? 0.5 : 1));
      if (!this.inSweet && this.depth >= T.sweet - T.flat) { this.inSweet = true; this.#crack(1); }
    } else this.depth = toward(this.depth, 0, this.flip ? 7 : 2.5, dt);
    const d = this.depth;
    // the turn: tighter the lower he goes
    // steering at something close by (a cable): plain steering turns so wide that you would circle it for ever, so it turns as tightly as it takes to get there
    let keen = this.nimble || 0.24, round = -2; if (this.seek && ask) {
      const sx = this.seek.x - this.X[0], sz = this.seek.z - this.Z[0], far = Math.hypot(sx, sz), e = turn(Math.atan2(sx, sz) - this.head);
      if (-Math.sign(e) === ask) { if (Math.abs(e) > 0.9 && far < 70) round = 1; keen = clamp(2.5 * this.speed * Math.sin(Math.min(Math.abs(e), 1.571)) / Math.max(20, far), 0.24, TUNE.keen + 0.45 * clamp((this.round - 1.2) / 2.5, 0, 1)); }
    }
    this.round = clamp((this.round || 0) + round * dt, 0, 5); // seconds spent going round it: the turn goes on tightening, so nobody is left circling
    const drive = I.steer * keen + (this.auto && !I.steer ? Math.sin(this.t * 0.45) * (this.shut ? 0.03 : 0.1) : 0), k = this.dir * Math.max(0.3 + 0.48 * d + (into > 0 ? 0.08 : into < 0 ? -0.12 : 0), into > 0 && keen > 0.24 ? keen + 0.1 : 0);
    let bent = k; if (drift && this.lane && this.dir === this.lane.side) { // between rocks a drift lies along the way: left to itself it turns twice as tightly as the bend and meets the inner wall
      const lx = this.lane.x - this.X[0], lz = this.lane.z - this.Z[0], need = -2 * this.speed * Math.sin(clamp(turn(Math.atan2(lx, lz) - this.head), -1.2, 1.2)) / Math.max(20, Math.hypot(lx, lz)) * this.dir;
      bent = this.dir * (Math.abs(k) + (clamp(need, 0.06, 0.95) - Math.abs(k)) * 0.8);
    }
    this.yaw = toward(this.yaw, drift ? bent : drive, 3.2, dt); this.head -= this.yaw * dt;
    let sd = 38, ax = 0, az = 0; for (const o of this.avoid) { const ex = this.X[0] - o.x, ez = this.Z[0] - o.z, e = Math.max(4, Math.hypot(ex, ez)); if (e < 50) { ax += ex / e ** 4; az += ez / e ** 4; } sd = Math.min(sd, e); }
    if (sd < 38) { const a = turn(Math.atan2(ax, az) - this.head); if (Math.abs(a) < 2.4 || !this.shy) this.shy = Math.sign(a) || 1; this.head += Math.min(1, Math.abs(a)) * this.shy * (1 - sd / 38) * 3.6 * dt; } else this.shy = 0; // his worm will not cross the captured one
    // speed: a drift scrubs a little, a good release pays it back with interest
    this.over = Math.max(0, this.over - dt); this.shake = Math.max(0, this.shake - dt * 1.4); this.boostT = Math.max(0, this.boostT - dt); this.wallow = Math.max(0, this.wallow - dt); this.fed = Math.max(0, this.fed - dt); this.surging = this.boost > 0 ? Math.max(0, this.surging - dt) : 0; if (!this.surging) this.breath = Math.min(1, this.breath + dt / T.breath);
    if (!this.boostT) this.boost = Math.max(0, this.boost - dt * 0.55);
    const want = this.over ? V * 0.45 : drift ? V * (0.96 - 0.12 * d) * (this.fed > 0 ? 1.34 : 1) : this.wallow ? V * 0.74 : V * (1 + T.boost * this.boost);
    this.speed = toward(this.speed, want, this.boost > 0 && !drift ? 7 : this.over ? 3 : 0.9, dt); this.dist += this.speed * dt;
    this.open = toward(this.open, this.shut ? 0.04 : drift ? 0.6 + 0.35 * d : this.glanceT > 0 ? 0.06 : 0.55, 6, dt);
    const wob = this.wallow ? Math.sin(this.t * 7) * 0.1 * this.wallow : 0;
    const rt = drift ? -this.dir * (0.07 + 0.45 * d) : this.over > 2.2 ? -this.dir * 0.55 : this.yaw * -0.3 + wob; // it tips into the turn, down on the side he leans to
    c.rollTo(dt, rt);
    this.danger = drift ? clamp((Math.abs(c.roll[0]) + EDGE - 0.45) / (SAND - 0.45), 0, 1) : toward(this.danger, 0, 6, dt);
    if (drift && this.danger >= 1) this.#grab();
    // loose: 0 gripping, 1 sliding. The head points into the turn at once; where it travels catches up slowly.
    const snap = this.wallow ? 0.6 : 1 + this.boost * 3.5;
    this.loose = toward(this.loose, drift ? 1 : 0, drift ? 5 : snap, dt); const lo = this.loose;
    this.course += turn(this.head - this.course) * Math.min(1, dt * (8 - 7.1 * lo));
    c.follow(dt, this.head, this.course, this.speed, 1 + (0.7 + 1.9 * d) * lo + this.boost * 2.2);
    this.#folk(dt); this.#rocks(dt); this.#tail(); if (this.rival) this.#rival(dt);
  }

  get C0y() { return this.chain.C[0].y; }
  // how far the tail has come round, 0 to 1
  get swing() { return clamp(Math.abs(turn(this.head - this.chain.A[TAIL])) / 0.8, 0, 1); }
  #release() {
    const T = TUNE, off = Math.max(0, Math.abs(this.depth - T.sweet) - T.flat), q = this.held < 0.3 ? 0 : clamp(1 - off / T.fall, 0, 1) * (0.35 + 0.65 * ease(this.swing));
    this.quality = q; const held = this.held;
    if (held > 0.9) this.flare = 0.35 + 0.75 * q; // time enough to see the tail come through
    if (q >= 0.25) { this.boost = q; this.boostT = 0.6 + 0.8 * q; if (q > 0.6) { this.#crack(q); this.#jolt(q * 0.3); if (this.surges && this.breath < 1) { this.breath = 1; this.emit("ready"); } } }
    else if (held > 0.6) this.wallow = 1.5;
    this.say("straight", 0.1); this.emit("release", { held, quality: q, thrown: this.thrown });
  }
  // the open edge catches the sand
  #grab() {
    this.over = 3.2; this.needUp = true; this.wasDrift = false; this.held = 0; this.depth = 0; this.danger = 1; this.boost = 0; this.shake = 1;
    this.say("thrown", 3.4); this.#burst(PLATE, -this.dir, 110, 9); this.emit("overheld");
    for (const p of this.people) if (p.state === "on" && (p.kind === "prophet" || p.kind === "child") && this.hook <= 0) this.#throw(p);
  }
  // sand torn up at the tail: the sign that the swing has arrived
  #crack(k) { const F = frameOf(), c = this.chain, n = Math.round((60 * Math.max(0.45, this.world.spray)) * k);
    for (let i = 0; i < n; i++) { const s = 110 + Math.random() * 68; c.frame(s, F); const out = Math.sign(c.at(c.slip, s)) || this.dir, x = F.p.x + F.b.x * out * (3 + Math.random() * 3), z = F.p.z + F.b.z * out * (3 + Math.random() * 3); this.world.puff(x, height(x, z) + 1, z, F.b.x * out * (6 + Math.random() * 12), 8 + Math.random() * 14, F.b.z * out * (6 + Math.random() * 12), 3 + Math.random() * 3, 1.4 + Math.random(), 0.55); } }
  // is there something down the body the swing is meant to hit? Then the drift has to show it
  #behind() { return this.people.some(p => p.kind === "raider" && p.state === "on" && p.s < 130) || (this.cables || []).some(k => !k.cut && Math.hypot(k.b.x - this.X[0], k.b.z - this.Z[0]) < 90); }
  #burst(s, side, n, up) { const F = frameOf(); this.chain.frame(s, F); for (let i = 0; i < n; i++) { const x = F.p.x + F.b.x * side * (5 + Math.random() * 6) + F.t.x * (Math.random() - 0.5) * 16, z = F.p.z + F.b.z * side * (5 + Math.random() * 6) + F.t.z * (Math.random() - 0.5) * 16; this.world.puff(x, height(x, z) + 0.8, z, this.chain.VX[4] * 0.5 + F.b.x * side * Math.random() * 9, Math.random() * up, this.chain.VZ[4] * 0.5 + F.b.z * side * Math.random() * 9, 1.5 + Math.random() * 3, 1 + Math.random(), 0.45); } }
  #jolt(k) { for (const p of this.people) if (p.state === "on" && p.kind === "raider") { p.grip -= k / p.tough; if (p.grip <= 0) this.#throw(p); } }

  #folk(dt) {
    const c = this.chain;
    for (const p of this.people) {
      p.t += dt;
      if (p.state === "air") {
        p.v.y -= 16 * dt; p.o.position.addScaledVector(p.v, dt); p.o.rotateOnAxis(p.ax, dt * 6);
        const q = p.o.position, h = height(q.x, q.z) + (this.world.swell?.(q.x, q.z) || 0);
        if (q.y < h) { p.state = "gone"; p.t = 0; for (let n = 0; n < 16; n++) this.world.puff(q.x, h + 0.4, q.z, (Math.random() - 0.5) * 9, 3 + Math.random() * 6, (Math.random() - 0.5) * 9, 1.6, 1.6, 0.6); }
        continue;
      }
      if (p.state !== "on") continue;
      const roll = -c.at(c.roll, p.s), slip = c.at(c.slip, p.s), safe = p.kind === "crew" || (p.kind !== "raider" && this.hook > 0);
      if (safe) { p.a = toward(p.a, p.a0, 2, dt); p.grip = 1; continue; }
      if (p.kind === "raider" && p.climb < 1) { p.climb = Math.min(1, p.climb + dt / 1.6); p.a = p.a0 + Math.sign(p.a0) * (1 - ease(p.climb)) * 0.8; continue; }
      // the force trying to take them off: the slide under their feet and the tilt of the hide. Small turns are nothing.
      const force = this.loose * Math.abs(slip) * 0.055 + Math.abs(roll) * 1.35, over = force - (p.kind === "raider" ? 0.56 : 0.55);
      const world = p.a + roll, dragged = Math.max(0, Math.abs(world) - 0.72) * 3; // hide turned them down into the sand
      if (over > 0 || dragged > 0) p.grip -= (Math.max(0, over) * (p.kind === "raider" ? 1 : 0.8) + dragged) * dt / (p.tough || TUNE.hold);
      else p.grip = Math.min(1, p.grip + dt * 0.18);
      if (p.kind !== "raider") { if (p.grip < 0.55 && !p.slipping) { p.slipping = true; this.emit("slipping", { kind: p.kind }); } else if (p.grip > 0.8) p.slipping = false; }
      const way = Math.sign(roll) || Math.sign(slip) || 1;
      p.a = toward(p.a, p.a0 * (p.kind === "raider" ? clamp(1 - (90 - p.s) / 60, 0.5, 1) : 1) + way * (1 - Math.max(0, p.grip)) * 0.34, 6, dt);
      if (p.grip <= 0) { this.#throw(p); continue; }
      if (p.kind === "raider") {
        if (p.grip > 0.6 && over <= 0 && !this.over) p.s = Math.max(43.5 + (p.i % 3) * 1.6, p.s - dt * (this.steals ? 2.6 : 1.7));
        if (!p.told && p.s <= 45 + (p.i % 3) * 1.6) { p.told = true; if (this.steals && this.knock("taken")) this.#throw(p); else { this.say("reached"); this.emit("reached"); } }
      }
    }
  }
  knock(by = "stones") { this.by = by; const p = this.people.find(p => p.kind === "crew" && p.state === "on"); if (p) this.#throw(p); return !!p; } // one of the three goes over the side
  #throw(p) {
    const F = frameOf(), c = this.chain; this.frame(p.s, F); const i = clamp(Math.round(p.s / D), 0, M - 1), out = Math.sign(p.a - c.roll[i]) || Math.sign(c.slip[i]) || 1;
    p.state = "air"; p.t = 0; p.grip = 0; p.ax = new THREE.Vector3(Math.random() - 0.5, 0.3, 1).normalize();
    p.v = new THREE.Vector3(c.VX[i] * 0.7, 9, c.VZ[i] * 0.7).addScaledVector(F.b, out * 13).setY(13);
    if (p.kind === "raider") { this.thrown++; if (!this.lost) this.say("raider", 2.6); this.emit("raider", { n: this.thrown }); }
    else { this.lost = p.kind; if (p.kind === "crew") this.alive[p.i] = false; this.say("lost", 3.2); this.emit("lost", { kind: p.kind, i: p.i }); }
  }

  #rocks() {
    const x = this.X[0], z = this.Z[0], hx = Math.sin(this.course), hz = Math.cos(this.course);
    for (const o of this.obstacles) {
      const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz), ahead = dx * hx + dz * hz, across = dx * hz - dz * hx;
      if (d > o.r + 60) { o._hit = o._near = false; continue; }
      if (d < o.r + 6 && !o._hit && ahead < d * 0.62) { o._hit = true; this.speed = Math.min(this.speed, V * 0.72); this.boost = 0; this.shake = Math.max(this.shake, 0.6); this.bounce = (across > 0 ? -1 : 1) * 0.55; this.#burst(2, Math.sign(across) || 1, 40, 9); this.emit("graze"); } // its side scrapes along the rock: that costs speed, not the ride
      else if (d < o.r + 6 && !o._hit) { o._hit = true; this.speed = V * 0.4; this.boost = 0; this.shake = 1; this.bounce = (across > 0 ? -1 : 1) * 1.1; this.#burst(2, Math.sign(across) || 1, 70, 12); this.#jolt(0.45); this.emit("crash"); }
      else if (!o._near && !o._hit && ahead <= 0 && d < o.r + 18) { o._near = true; this.shake = Math.max(this.shake, 0.25); const ux = -dx / d, uz = -dz / d; for (let i = 0; i < 40; i++) { const rx = o.x + ux * o.r + (Math.random() - 0.5) * 6, rz = o.z + uz * o.r + (Math.random() - 0.5) * 6; this.world.puff(rx, height(rx, rz) + 1 + Math.random() * 8, rz, ux * 4 + this.chain.VX[0] * 0.2, Math.random() * 2, uz * 4 + this.chain.VZ[0] * 0.2, 1.5 + Math.random() * 2, 1.8, 0.5); } }
    }
    if (this.bounce) { const s = this.bounce * 0.03; this.head += s; this.course += s; this.bounce = Math.abs(this.bounce) < 0.05 ? 0 : this.bounce * 0.93; } // slide off it
  }
  // a tail swinging fast parts whatever it meets
  #tail() {
    if (!this.cables.length) return; const c = this.chain, e = this.tmp ||= { d: v3(), w: v3(), p: v3() };
    this.cables.forEach((k, n) => {
      if (k.cut) return;
      for (let i = 4; i < M; i++) { // the body going past it in a drift cuts it, from the rider's feet back. So does a tail that is still swinging after one
        if (this.loose < 0.35 && (i < 9 || Math.abs(c.slip[i]) < 5)) continue;
        const px = c.X[i], pz = c.Z[i]; e.d.subVectors(k.b, k.a); const len = e.d.x * e.d.x + e.d.z * e.d.z || 1, t = clamp(((px - k.a.x) * e.d.x + (pz - k.a.z) * e.d.z) / len, 0, 1);
        e.w.copy(k.a).addScaledVector(e.d, t);
        if (Math.hypot(px - e.w.x, pz - e.w.z) < TUNE.reach && Math.abs(e.w.y - height(e.w.x, e.w.z)) < 16) { k.cut = true; for (let q = 0; q < 26; q++) this.world.puff(e.w.x, e.w.y, e.w.z, (Math.random() - 0.5) * 16, Math.random() * 10, (Math.random() - 0.5) * 16, 1.2 + Math.random() * 2, 1.1, 0.7); this.emit("cable", { i: n }); break; }
      }
    });
  }

  // another worm, ridden as well as yours
  startRival({ side = 1 } = {}) {
    const s = Math.sign(side) || 1, fx = Math.sin(this.head), fz = Math.cos(this.head), rx = -fz * s, rz = fx * s; // side +1 is on your right
    const c = this.rchain; c.rise = 1.6; c.place(this.X[0] - fx * 90 + rx * 70, this.Z[0] - fz * 90 + rz * 70, this.head, V);
    this.rbody.on = true; this.rival = { frame: c.frame, body: this.rbody, side: s, charge: 0, phase: "stalk", t: 0, head: this.head, speed: V, strikes: 0, away: 0, spray: 0 };
  }
  stopRival() { this.rival = null; this.rbody.on = false; }
  leaveRival() { if (this.rival) Object.assign(this.rival, { phase: "leave", t: 0, charge: 0 }); } // it gives up, drops back and goes under
  #rival(dt) {
    const r = this.rival, c = this.rchain, fx = Math.sin(this.head), fz = Math.cos(this.head), rx = -fz * r.side, rz = fx * r.side, x = this.X[0], z = this.Z[0];
    r.t += dt; let tx, tz, rise = 2.4, rate = 1.1;
    // drifting away from it (turning to the other side) for long enough to have swung clear
    const awayNow = this.wasDrift && this.dir === -r.side && this.held >= 0.45; if (awayNow) r.away = 0.7; else r.away = Math.max(0, r.away - dt);
    const bold = r.strikes, warn = Math.max(1.6, 2.2 - bold * 0.2), stalk = Math.max(3, 6.5 - bold * 1.4);
    if (r.phase === "stalk" || r.phase === "rise") {
      const k = r.phase === "rise" ? 1 : ease(r.t / stalk), back = 70 - 40 * k, out = 60 - 22 * k - bold * 3;
      tx = x - fx * back + rx * out; tz = z - fz * back + rz * out;
      if (r.phase === "stalk" && r.t > stalk && !this.over) { r.phase = "rise"; r.t = 0; }
      else if (r.phase === "rise") { rise = 6; if (r.t > 1.1) { r.phase = "charge"; r.t = 0; r.aim = null; r.fooled = false; this.emit("charge", { side: r.side }); } }
    }
    if (r.phase === "charge") {
      rise = 6.5; const left = Math.max(0.05, warn - r.t);
      if (!r.aim || !awayNow && !r.fooled) r.aim = { x: x + fx * (this.speed * left - 6), z: z + fz * (this.speed * left - 6) };
      if (awayNow && !r.fooled) { r.fooled = true; r.aim.x += fx * 26 + rx * 16; r.aim.z += fz * 26 + rz * 16; } // committed to where you were going
      const dx = r.aim.x - c.X[0], dz = r.aim.z - c.Z[0]; r.head = Math.atan2(dx, dz); r.speed = clamp(Math.hypot(dx, dz) / left, 12, 75); r.charge = clamp(r.t / warn, 0.01, 1);
      if (r.t >= warn) {
        r.phase = "across"; r.t = 0; r.strikes++; r.charge = 0;
        if (r.away > 0) { if (!r.fooled) r.fooled = true; this.say("straight", 0.1); this.emit("dodged"); }
        else this.#struck(r);
        r.head = this.head + r.side * (r.away > 0 ? -0.5 : 0.85); // across your line, or on past empty sand
      }
    } else if (r.phase === "across") {
      rise = r.fooled || r.away > 0 ? -15 : 4; r.speed = toward(r.speed, V * 1.1, 2, dt); // missed: it goes under, and you see the sand close over it
      if (r.t > 2.2) { r.phase = "back"; r.t = 0; }
    } else {
      if (r.phase === "leave") { tx = x - fx * 150 + rx * 90; tz = z - fz * 150 + rz * 90; rise = -16; if (r.t > 5) { this.stopRival(); return; } }
      if (r.phase === "back") { rise = r.t < 2.8 ? -15 : 0.6; /* under your body, and up again behind you */ tx = x - fx * 110 + rx * 75; tz = z - fz * 110 + rz * 75; if (r.t > 4) { r.phase = "stalk"; r.t = 0; } }
      const dx = tx - c.X[0], dz = tz - c.Z[0], along = dx * fx + dz * fz, want = Math.atan2(fx * 45 + dx - fx * along, fz * 45 + dz - fz * along);
      r.head += clamp(turn(want - r.head), -rate * dt, rate * dt); r.speed = toward(r.speed, clamp(this.speed + along * 0.55, 10, 46), 2, dt);
    }
    c.rise = toward(c.rise, rise, r.phase === "leave" ? 0.5 : 2.5, dt); c.follow(dt, r.head, r.head, r.speed, 1.3); c.rollTo(dt, clamp(c.slip[3] * 0.02, -0.3, 0.3));
  }
  #struck(r) {
    this.shake = 1; this.speed = V * 0.55; this.boost = 0; this.bounce = r.side * 0.7; this.say("straight", 0.1);
    this.chain.roll[0] += -r.side * 0.25; this.#burst(PLATE, r.side, 90, 16); this.#burst(40, r.side, 70, 16);
    this.emit("struck");
    this.#jolt(0.5);
    for (const p of this.people) if (p.state === "on" && (p.kind === "prophet" || p.kind === "child") && this.hook <= 0) p.grip -= 0.55;
    if (this.hook <= 0) { const left = this.people.filter(p => p.kind === "crew" && p.state === "on"); if (left.length) this.#throw(left[left.length - 1]); }
  }

  shape() { this.chain.shape(); if (this.rival) this.rchain.shape(); }
  render(dt, cam) {
    this.shape(); this.worm.update(this.frame, this.open);
    const W = this.worm, c = this.chain, F = frameOf(), q = new THREE.Quaternion(), local = (o, i) => { const w = new THREE.Vector3(-c.VX[i], 0, -c.VZ[i]).multiplyScalar(0.42); return w.applyQuaternion(o.getWorldQuaternion(q).invert()); };
    // his feet stay where they are on the hide, so when it tips he goes with it
    const d = this.driver; W.place(d, this.frame, PLATE + 0.62, 0); W.group.updateMatrixWorld(true); d.updateMatrixWorld(true);
    // the drift itself is animated in Blender (blender/drift.py); here it is only told how long, how deep and which way
    const h = this.held, dz = this.wasDrift, dp = this.depth; if (dz) { this.side = -this.dir; this.letGo = 0; } else this.letGo = (this.letGo ?? 9) + dt;
    this.lean = toward(this.lean, dz ? ease((h - 0.6) / 0.6) * (0.75 + 0.6 * dp) : 0, dz ? 14 : 6, dt);
    const strain = dz ? ease((this.danger - 0.62) / 0.38) : 0;
    d.ride({ anchors: W.edge.map(e => d.userData.body.worldToLocal(e.getWorldPosition(v3()))), t: this.t, held: dz ? Math.max(h, 1e-3) : 0, since: this.letGo, depth: dp, side: this.side, turn: clamp(-this.yaw / 0.24 + (this.wallow ? Math.sin(this.t * 7) * 0.5 : 0), -1, 1), strain, press: this.boost });
    d.wind.copy(local(d, 4)).add(new THREE.Vector3(c.slip[4] * -0.12, 0, 0)); if (!(this.over > 2.1)) d.tick(this.t); // thrown: once, below, when he is where he will be
    // thrown: he goes over the side, and hauls himself back up if nobody restarts the ride
    d.visible = true;
    if (this.over > 0) {
      const t = 3.2 - this.over;
      if (t < 1.1) { d.position.addScaledVector(F.u.set(Math.cos(this.head), 0, -Math.sin(this.head)), -this.dir * t * 11); d.position.y += t * 9 - t * t * 8; d.rotateZ(-this.dir * t * 7); d.tumble?.(Math.min(1, t * 2)); d.tick(this.t); }
      else if (t < 2.5) d.visible = false;
    }
    for (const p of this.people) {
      p.o.visible = p.state !== "gone"; if (p.state === "gone") continue;
      if (p.state === "on") {
        const climb = p.kind === "raider" ? p.climb : 1;
        W.place(p.o, this.frame, p.s, p.a, 0);
        if (p.kind === "raider") { const slide = 1 - p.grip; p.o.rotateZ(-Math.sign(p.a) * slide * 0.85); p.o.rotateX(slide * 0.35); }
        else if (p.kind !== "crew" && p.grip < 1) p.o.rotateZ(-Math.sign(p.a || 1) * (1 - p.grip) * 0.7);
      }
      const held = this.hook > 0 && p.down; if (p.down) { p.down.visible = !!held; p.up.visible = !held; }
      const m = held ? p.down : p.up; m.wind.copy(local(p.o, clamp(Math.round(p.s / D), 0, M - 1))); const k = p.state === "air" ? Math.min(1, p.t * 3) : p.kind === "crew" ? 0 : clamp((1 - p.grip) * 0.6, 0, 0.6);
      if (k > 0.01 || p.loose) m.tumble?.(k); else if (m.drum) m.drum(this.t); else m.live?.(this.t + p.i * 1.3, { climb: p.kind === "raider" ? p.climb : 1, near: p.kind === "raider" ? clamp((14 - Math.abs(p.s - PLATE)) / 4, 0, 1) : 0 }); // the child keeps the beat until holding on takes both hands
      p.loose = k > 0.01; m.tick(this.t + p.s);
      if (p.kind === "raider" && p.state === "on") m.position.y = Math.abs(Math.sin(this.t * 4 + p.s0 + p.i)) * 0.05 * p.grip;
    }
    this.#dust(dt); if (this.rival) this.#rivalDust(dt); this.#camera(dt, cam, strain);
    return d.position;
  }

  #dust(dt) {
    const c = this.chain, F = frameOf(), few = this.world.spray, lo = this.loose, clear = 1 - this.wide * 0.6, len = this.worm.length;
    // a wake at the head, and in a drift a wall off the side the body is sliding towards
    this.spray += dt * (260 + lo * (420 + 320 * this.depth) + this.boost * 500) * few;
    for (; this.spray > 1; this.spray--) {
      const wake = Math.random() < 0.45 - lo * 0.1, ss = wake ? Math.random() * 18 : 8 + Math.pow(Math.random(), 0.8) * (len - 12); this.frame(ss, F);
      const m = Math.min(M - 1, Math.round(ss / D)), sl = c.slip[m], a = Math.abs(sl), s = a > 2 && Math.random() < 0.9 ? Math.sign(sl) : Math.random() < 0.5 ? 1 : -1; if (!wake && a < 1.5 && Math.random() < 0.7) continue;
      const r = R * (ss > 100 ? Math.max(0.15, 1 - (ss - 100) / 90) : 1), g = r * (1.05 + Math.random() * 0.35), x = F.p.x + F.b.x * s * g, z = F.p.z + F.b.z * s * g, k = Math.random(), out = 2 + Math.min(12, a * 0.8) * (0.3 + k), rise = 2 + Math.random() * 3 + Math.min(9, a * 0.7) * k + lo * (ss < 40 ? 2 + k * 6 : 1 + k * 3); if (Math.random() > (ss < 60 ? clear + 0.1 : 1 - this.wide * 0.4)) continue;
      this.world.puff(x, height(x, z) + 0.7, z, c.VX[m] * 0.25 + F.b.x * (s * out + sl * 0.9), rise * clear, c.VZ[m] * 0.25 + F.b.z * (s * out + sl * 0.9), 2.4 + Math.random() * 3 + a * 0.12, 1.3 + Math.random() * 1.4 + lo * 0.6, (0.28 + Math.min(0.3, a * 0.03)) * (0.6 + Math.random() * 0.4));
    }
    // two walls of sand going up beyond him: tall off the outside, where the body is sliding, low and boiling on the side he leans to
    if (this.close > 0.2 && this.wasDrift) for (this.wall = (this.wall || 0) + dt * (70 + 150 * lo + 60 * this.depth) * this.close * few; this.wall > 1; this.wall--) {
      const outer = Math.random() < 0.6, s = outer ? -this.side : this.side, ss = 1 + Math.random() * (outer ? 19 : 17); this.frame(ss, F); const m = Math.min(M - 1, Math.round(ss / D)), g = R * (outer ? 0.75 + Math.random() * 0.7 : 0.7 + Math.random() * 0.6), x = F.p.x + Math.cos(this.head) * s * g, z = F.p.z - Math.sin(this.head) * s * g;
      this.world.puff(x, height(x, z) + 1 + Math.random() * 1.5, z, c.VX[m] * 0.8 + Math.cos(this.head) * s * (outer ? 3 : 1.5), outer ? 5 + Math.random() * 8 * (0.5 + lo) : 2 + Math.random() * 4, c.VZ[m] * 0.8 - Math.sin(this.head) * s * (outer ? 3 : 1.5), 2.4 + Math.random() * 3.4, 1.1 + Math.random() * 1.1, 0.2 + Math.random() * 0.2);
    }
    // the sand where the open edge is coming down: it lifts, then boils as the edge gets there
    const near = this.wasDrift ? this.danger : 0;
    if (near > 0.3) for (this.veil += dt * near * near * 260 * few; this.veil > 1; this.veil--) {
      const ss = PLATE - 3 + Math.random() * 7, s = Math.sign(c.at(c.roll, PLATE)) || -this.dir; this.frame(ss, F);
      const g = 5 + Math.random() * 2.5, x = F.p.x + F.b.x * s * g, z = F.p.z + F.b.z * s * g;
      this.world.puff(x, height(x, z) + 0.3 + Math.random(), z, c.VX[4] * 0.85 + F.b.x * s * (1 + Math.random() * 6), 1 + Math.random() * 7 * near, c.VZ[4] * 0.85 + F.b.z * s * (1 + Math.random() * 6), 1.8 + Math.random() * 2.6 * near, 0.7 + Math.random() * 0.6, 0.16 + Math.random() * 0.16);
    }
  }
  #rivalDust(dt) {
    const r = this.rival, c = this.rchain, F = frameOf(), few = this.world.spray, hot = r.phase === "charge" || r.phase === "rise";
    for (r.spray += dt * (hot ? 520 : 220) * few; r.spray > 1; r.spray--) {
      const bow = hot && Math.random() < 0.55, ss = bow ? 0 : Math.random() * 90; c.frame(ss, F);
      if (bow) F.p.addScaledVector(F.t, 6 + Math.random() * 12); // the swell running ahead of it, straight at you
      if (bow && (Math.random() < 0.45 || Math.hypot(F.p.x - this.driver.position.x, F.p.z - this.driver.position.z) < 18)) continue; // never a wall of dust in your face
      const s = Math.random() < 0.5 ? 1 : -1, g = bow ? 5 + Math.random() * 9 : R * (1 + Math.random() * 0.4), x = F.p.x + F.b.x * s * g, z = F.p.z + F.b.z * s * g;
      this.world.puff(x, height(x, z) + 0.7, z, c.VX[1] * (bow ? 0.7 : 0.25) + F.b.x * s * 5, 3 + Math.random() * (bow ? 14 : 6), c.VZ[1] * (bow ? 0.7 : 0.25) + F.b.z * s * 5, 2.5 + Math.random() * 3, 1.1 + Math.random(), 0.42);
    }
  }

  // Behind him at waist height while riding. In a drift it drops to the hide and closes in on a long lens, level with him,
  // and stays there: he is the picture and the land turns behind him. When he lets go it lifts to show the body whip straight.
  #camera(dt, cam, strain) {
    const d = this.driver, dz = this.wasDrift, F = frameOf();
    const go = (k, to, up, dn) => { this[k] = toward(this[k], to, to > this[k] ? up : dn, dt); return this[k]; };
    const near = ease(go("close", dz ? (this.narrows ? 0.36 : 1) : 0, 6, 3)), far = ease(go("wide", dz ? (this.held > 1.5 && this.#behind() ? 0.42 : 0) : !this.calm && this.flare > 0 && this.letGo > 0.4 ? 1 : 0, dz ? 2 : 3.2, 1.7)); if (!dz && this.letGo > 0.4) this.flare = Math.max(0, (this.flare || 0) - dt); // his haul back up first, then the tail coming through
    this.anchor ||= v3().copy(d.position);
    const narrow = clamp(1.7 - cam.aspect, 0, 0.9), B = this.boost * (dz ? 0 : 1), s = this.side;
    if (!this.camSet) { this.camHead = this.head; this.camY = null; this.swingSide = s; }
    // a hunter behind and to one side: he looks round at it, so you see it rise and come
    const rv = this.rival, hunted = rv ? (rv.phase === "rise" ? 0.8 : rv.phase === "charge" ? 1 : rv.phase === "across" && rv.t < 0.9 ? 0.6 : 0) : 0;
    this.threat = toward(this.threat || 0, hunted, hunted > (this.threat || 0) ? 3 : 1.6, dt);
    if (rv && hunted) { const C = this.rchain.C[2], at = turn(Math.atan2(C.x - this.anchor.x, C.z - this.anchor.z) - this.head); this.lookAt = toward(this.lookAt || 0, clamp(at, -1.9, 1.9), 3, dt); }
    const glance = (this.lookAt || 0) * ease(this.threat) * (dz ? 0.3 : 0.74);
    this.camHead += turn(this.head + glance - this.camHead) * Math.min(1, dt * (dz ? 6 : 5));
    this.swingSide = toward(this.swingSide, s, 3, dt); const w = this.swingSide;
    // he shouts over his shoulder: the camera comes round him, so you see who is hooking in and who is climbing up
    this.glanceT -= dt; const gl = this.calm ? (this.glanceT > 0 && !dz && this.over <= 0 ? 1 : 0) : ease(go("glance", this.glanceT > 0 && !dz && this.over <= 0 ? 1 : 0, 5, dz ? 9 : 4.5)), face = this.camHead + gl * 2.75;
    const hx = Math.sin(face), hz = Math.cos(face), bx = hz, bz = -hx; // b is his left
    const blend = (a, b, c) => (a + (b - a) * near) * (1 - far) + c * far;
    const th = ease(this.threat) * (1 - far);
    const back = th * 8 - gl * 1.6 + blend(7.2 + B * 2.5, 6.2, this.steals ? 15 : 25) * (1 + narrow * 0.5), tight = this.steals, off = blend(0, 0.35, tight ? -2 : -8) * w - gl * 1.6, lift = th * 3.5 + gl * 0.7 + blend(2.9 - B * 0.6, 0.7, tight ? 6 : 9); // with a way to choose just ahead, the wide shot stays behind him and looks where the worm points
    const ahead = blend(16, 0, tight ? 16 : 2), across = blend(0, 0.62, tight ? -2 : -5) * w, look = blend(1.35 - B * 0.15, 1.0, 0.5);
    // the driver himself is not in the camera while he is off the worm
    const at = this.over > 0 ? this.#spot() : (this.anchor ||= v3()).copy(d.position);
    let tx = at.x - hx * back + bx * off, tz = at.z - hz * back + bz * off, ty = at.y + lift;
    if (this.over <= 0) { // nothing solid between you and him: come in closer instead
      let pull = 1; const lx = tx - at.x, lz = tz - at.z, L2 = lx * lx + lz * lz || 1;
      for (const o of this.hung.length ? this.hung : this.obstacles) {
        const ox = o.x - at.x, oz = o.z - at.z, m = (ox * lx + oz * lz) / L2, r = o.r + 3; if (m < -0.1) continue;
        if (o.y !== undefined && Math.abs(o.y - at.y - (ty - at.y) * clamp(m, 0, 1)) > o.r + 2.5) continue; // passes overhead: not in the way
       
        const gap = Math.hypot(ox - lx * m, oz - lz * m); if (gap < r) { const hit = m - Math.sqrt((r * r - gap * gap) / L2); if (hit > 0 && hit < pull) pull = hit; }
      }
      this.pull = toward(this.pull ?? 1, Math.max(Math.min(1, 3.6 / Math.sqrt(L2)), pull), pull < (this.pull ?? 1) ? 14 : 1.8, dt); tx = at.x + lx * this.pull; tz = at.z + lz * this.pull;
      if (far > 0.05) for (let k = 0.3; k < 0.95; k += 0.12) { const gx = at.x + (tx - at.x) * k, gz = at.z + (tz - at.z) * k, y0 = at.y + 0.6; ty = Math.max(ty, Math.min(at.y + 30, y0 + (height(gx, gz) + (this.world.swell?.(gx, gz) || 0) + 2.2 - y0) / k * Math.min(1, far * 1.6))); }
    }
    let floor = height(tx, tz) + (this.world.swell?.(tx, tz) || 0) + 1.7 - 1.2 * near;
    for (const [ch, on] of [[this.chain, true], [this.rchain, !!this.rival]]) if (on) for (let i = 0; i < M; i++) { const C = ch.C[i], dist = Math.hypot(C.x - tx, C.z - tz), rr = R * (i > 20 ? 1 - Math.pow((i - 20) / 16, 1.7) * 0.86 : 1); if (dist < rr * 1.5) floor = Math.max(floor, C.y + rr * 1.1 + 1.4 - 1.2 * near - Math.max(0, dist - rr) * 0.8); }
    ty = Math.max(ty, floor);
    this.camY = this.camY == null ? ty : toward(this.camY, ty, ty > this.camY ? 14 : 5, dt);
    cam.position.set(tx, Math.max(this.camY, height(tx, tz) + 1.2 - 0.6 * near), tz);
    const lk = new THREE.Vector3(at.x + hx * ahead + bx * across, at.y + look, at.z + hz * ahead + bz * across);
    if (this.over <= 0) { // the drift is framed on his body, not his feet, a little to the side his line runs out
      const J = d.userData.joints, m = (this.mid ||= v3()).copy(J.hip).lerp(J.neck, 0.2).applyMatrix4(d.userData.body.matrixWorld).sub(d.position); (this.midAt ||= m.clone()).lerp(m, 1 - Math.exp(-dt * 9));
      lk.lerp(m.copy(this.midAt).add(at).addScaledVector(F.t.set(bx, 0, bz), -0.25 * w), near * (1 - far));
    }
    this.camSet = true;
    if (this.shake > 0 && !this.calm) { const k = this.shake * this.shake * 0.7; cam.position.x += Math.sin(this.t * 47) * k * bx; cam.position.z += Math.sin(this.t * 47) * k * bz; cam.position.y += Math.sin(this.t * 61) * k * 0.6; }
    // the horizon leans with the ground he rides on, and into the drift
    const slope = (height(at.x + bx * 7, at.z + bz * 7) - height(at.x - bx * 7, at.z - bz * 7)) / 14;
    this.tilt = toward(this.tilt, clamp(-slope * 0.28, -0.07, 0.07) + this.dir * 0.05 * near, 3, dt);
    const tl = this.calm ? 0 : this.tilt + strain * Math.sin(this.t * 33) * 0.006; cam.up.set(bx * tl, 1, bz * tl).normalize(); cam.lookAt(lk);
    const fov = blend(56 + (this.calm ? 0 : B * 15), 27, 50) + narrow * 8; if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const u = this.world.dustMat.uniforms; u.see.value = Math.max(far, near); if (far > near) u.seeR.value.set(5, 17, 0); else u.seeR.value.set(0.8, 3.2, 9); // close in, only what comes between you and him; the sand behind him stays
     u.seeA.value.copy(at); u.seeA.value.y += 0.9; if (far > near) { this.frame(39, F); u.seeB.value.copy(F.p); u.seeB.value.y += R; } else { u.seeB.value.copy(at); u.seeB.value.x += bx * w * 0.9; u.seeB.value.z += bz * w * 0.9; u.seeB.value.y += 0.7; } // dust parts between you and the people
  }
  #spot() { const F = frameOf(); this.frame(PLATE + 0.62, F); return (this.anchor ||= v3()).copy(F.p).addScaledVector(F.u, R * 1.035); }

  text(R_) { if (this.wasDrift && this.danger > 0.65) return R_.long; if (this.msgT <= 0) { this.msg = this.wasDrift ? "drift" : this.hook > 0 ? "hooked" : "straight"; } const m = R_[this.msg]; return this.msg === "raider" ? m(this.thrown) : this.msg === "lost" ? m("the " + this.lost) : m; }
}
