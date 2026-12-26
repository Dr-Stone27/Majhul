// The prophet's sight. A row of stretches, each with two ways round a block of rock (course.js says where and what).
// He shows one way through each, with nobody at the head of the worm, and what happens there: it may be a way that lives or one that dies.
// Then it is gone, and you ride. Nothing on the way says which is which: what can fall stands on both sides, whether it falls or not.
import * as THREE from "three";
import { height, setBumps } from "./world.js";
import * as Props from "./props.js";
import { Chain } from "./ride.js";
import { createSpice } from "./spice.js";
import { GAP, LEN, ROOM, startsOf, on as onWay, near as nearWay, rocks, homes, frames, quickest, block as solidIn, inMiddle } from "./course.js";
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), toward = (a, b, r, dt) => a + (b - a) * Math.min(1, r * dt);
export const SPEED = { hand: 1.5, run: 100, white: 0.3 };
const SEATS = [[34, -0.2], [35, 0.24], [43, -0.16]], SPLIT = 40, LATE = 6, DROP = 62, ABOARD = 56; // where the three sit; metres in when a way is chosen; how far off a thing starts to fall; how far in raiders jump on

export function createSight({ scene, world, ride, second, bodyOf, rock, stone, things, hit, raider, crew }) {
  const spice = createSpice(scene, world), ghost = new Chain(185); let S = null; const F = { p: v(), t: v(), u: v(), b: v() }, eye = v(), look = v(), at = v();
  const startOf = i => S.starts[i], gapOf = i => S.list[i].gap || GAP; // open sand before a stretch
  const spot = (s, x) => ({ x: S.x + S.dx * s - S.dz * x, z: S.z + S.dz * s + S.dx * x }); // s metres along the ride, x metres to the right
  const where = () => { const dx = ride.X[0] - S.x, dz = ride.Z[0] - S.z; return { s: dx * S.dx + dz * S.dz, x: -dx * S.dz + dz * S.dx }; };
  const on = (i, way, u) => onWay(S.list[i].g, way, u), near = (i, way, s, x) => nearWay(S.list[i].g, way, s, x), G = i => S.list[i].g; // every stretch has its own shape
  const place = (i, way, u, lat = 0) => { const t = S.list[i], p = on(i, way, u); return spot(startOf(i) + p.s - Math.sin(p.h) * lat, t.side * (p.x + Math.cos(p.h) * lat)); }; // lat: metres off the middle of a way, + to the long side
  const outHead = () => -wrap(ride.head - S.head); // how far it points to the right of straight on

  // ---------- the places ----------
  function build(list) {
    S = { list, starts: startsOf(list), n: list.length, x: ride.X[0], z: ride.Z[0], dx: Math.sin(ride.head), dz: Math.cos(ride.head), head: ride.head, phase: "ride", t: 0, cur: 0, way: null, asked: 0, sets: [], ghostly: 0, todo: [], splits: [] };
    S.spice = list.flatMap((t, i) => (t.spice || []).map(p => ({ i, way: p.way, r: 7.5, left: 1, gone: 0, ...(p.way ? place(i, p.way, p.u, p.lat) : spot(startOf(i) + p.s, p.x)), s: startOf(i) + (p.way ? on(i, p.way, p.u).s : p.s) })));
    S.rows = list.map((t, i) => t.run ? S.spice.filter(p => p.i === i && !p.way) : null); S.lone = list.map((t, i) => (t.lone || []).map(r => ({ s: startOf(i) + r.s, x: r.x, r: r.r * 0.86 })));
    list.forEach((t, i) => { for (const r of t.lone || []) S.todo.push([i, { ...r, plain: true }]); S.sets.push({ stand: [], fall: [], stones: [], rolls: [], pits: [], waves: [], ran: {} });
      if (t.land === "town") S.todo.push([i, "town"], [i, "towers"], [i, "posts"]); else if (t.land === "wreck") S.todo.push([i, "ship"], [i, "ribs"], ...rocks(t).filter(r => !inMiddle(t.g, r)).map(r => [i, { ...r, h: 9 + r.h * 0.17 }]));
      else S.todo.push(...rocks(t).map(r => [i, r]), [i, "long"], [i, "short"]); });
    make(list[0].land === "rocks" ? 26 : 99, 0); // the first stretch now, the rest a few at a time while his hand goes up
    return S;
  }
  const solid = (i, list, o) => { o.userData.blocks = list.map(p => { const q = spot(startOf(i) + p.s, S.list[i].side * p.x), b = { x: q.x, z: q.z, r: p.r * 0.86 }; ride.obstacles.push(b); return b; }); }; // gone when what it belongs to is gone
  function make(k, only) {
    while (k-- > 0 && S.todo.length) {
      if (only !== undefined && S.todo[0][0] > only) return; const [i, r] = S.todo.shift(), set = S.sets[i], t = S.list[i], mid = spot(startOf(i) + LEN / 2, 0);
      if (r.s !== undefined) { const p = spot(startOf(i) + r.s, (r.plain ? 1 : t.side) * r.x); set.stand.push(rock(p.x, p.z, r.r, r.h, r.seed)); }
      else if (r === "town") { const h = homes(t).sort((a, b) => b.s - a.s), g = Props.town(h.map(h => ({ ...h, ...spot(startOf(i) + h.s, t.side * h.x), turn: S.head + h.turn }))); g.userData.at = mid; set.town = { g, h, i }; things.add(g); set.stand.push(g); solid(i, solidIn(t), g); }
      else if (r === "ship") { const m = solidIn(t).filter(p => inMiddle(t.g, p)), x = m.reduce((n, p) => Math.max(n, p.r) === p.r ? p.x : n, 0), p = spot(startOf(i) + LEN / 2, t.side * m.reduce((n, q) => n + q.x * q.r, 0) / m.reduce((n, q) => n + q.r, 0)), g = Props.wreck(); g.position.set(p.x, height(p.x, p.z), p.z); g.rotation.y = S.head; things.add(g); set.stand.push(g); solid(i, m, g); }
      else if (r === "ribs") { const g = Props.ribs(frames(t).map(f => { const p = place(i, "short", f.u, f.q * (ROOM + 3.5)), h = S.head - t.side * on(i, "short", f.u).h; return { ...p, turn: h + (f.q * t.side > 0 ? 0 : Math.PI), size: f.size, sink: f.sink }; })); g.userData.at = mid; things.add(g); set.stand.push(g); }
      else if (r === "towers") for (const way of ["long", "short"]) stand(i, way, G(i).FALL[way], way === "long" ? 1 : -1, "tower");
      else if (r === "posts") for (const u of [G(i).FALL.short, ...G(i).WEAVE]) for (const q of [-1, 1]) stand(i, "short", u, q, "post");
      else stand(i, r, G(i).FALL[r], r === "long" ? 1 : -1, "rock");
    }
  }
  // a thing that can come down across a way: a leaning rock over both ways, or the town's towers. The same everywhere, so it gives nothing away
  function stand(i, way, u, q, what) {
    const t = S.list[i], p = place(i, way, u, q * (ROOM + (what === "post" ? 2.6 : 5))); let T;
    if (what === "rock") { T = rock(p.x, p.z, 9, 58, i + (way === "long" ? 1 : 2), true); T.position.y -= 2.4; }
    else { T = new THREE.Group(); const m = Props.piece(what), size = what === "tower" ? 1.28 : 1.06; m.scale.setScalar(size); m.rotation.y = S.head; T.add(m); T.position.set(p.x, height(p.x, p.z) - 0.8, p.z); things.add(T); }
    const along = S.head - t.side * on(i, way, u).h; T.userData.fall = { way, i, u, q, what, k: 0, on: false, axis: v(Math.sin(along), 0, Math.cos(along)).multiplyScalar(-t.side * q) }; S.sets[i].fall.push(T); lean(T, 0);
  }
  const lean = (T, k) => { const f = T.userData.fall; f.k = k; T.quaternion.setFromAxisAngle(f.axis, (f.what === "rock" ? 0.06 : f.what === "tower" ? 0.03 : 0.02) + 1.47 * k * k); };
  const puffs = (n, x, z, wide, up, big) => { for (let j = 0; j < n; j++) { const px = x + (Math.random() - 0.5) * wide, pz = z + (Math.random() - 0.5) * wide; world.puff(px, height(px, pz) + 1.5, pz, (Math.random() - 0.5) * 16, 3 + Math.random() * up, (Math.random() - 0.5) * 16, big + Math.random() * big, 2.2 + Math.random() * 1.8, 0.55); } };
  const block = (o, i) => { o.mine = i; ride.obstacles.push(o); };

  // ---------- what can happen on a way. `quiet`: only seen, and put back afterwards ----------
  // the whole way shut: something tall comes down across it, or the sand opens under all of it
  function shut(i, way, quiet) { if (S.list[i].land === "wreck") return open1(i, way, G(i).FALL[way], 0, 27, 19, quiet); topple(S.sets[i].fall.find(T => T.userData.fall.way === way && T.userData.fall.what !== "post"), quiet); }
  // one half of the short way shut
  function half(i, u, q, quiet) { const land = S.list[i].land; if (land === "wreck") open1(i, "short", u, q * 12, 14.5, 15, quiet); else if (land === "town") topple(S.sets[i].fall.find(T => T.userData.fall.what === "post" && T.userData.fall.u === u && T.userData.fall.q === q), quiet); else tumble(i, u, q, quiet); }
  function topple(T, quiet) { const f = T.userData.fall; if (f.on) return; Object.assign(f, { on: true, t: 0, quiet }); hit("fall"); }
  // a rock off the top of the wall
  function tumble(i, u, q, quiet) { const t = S.list[i], set = S.sets[i]; if (set.rolls.some(b => b.u === u)) return; const from = place(i, "short", u, q * (ROOM + 14)), to = place(i, "short", u, q * 10), m = stone(7.6, 12, t.seed + Math.round(u)); things.add(m); set.rolls.push({ u, m, from, to, y0: height(from.x, from.z) + 46, t: 0, len: 1.05, quiet, r: 7, spin: 2.6 }); hit("fall"); }
  // the sand gives way and runs down into itself
  function open1(i, way, u, lat, r, deep, quiet) { const set = S.sets[i]; if (set.pits.some(p => p.u === u && p.way === way)) return; const p = place(i, way, u, lat); set.pits.push({ way, u, lat, ...p, r, deep, t: 0, quiet, h: 0 }); hit("opens"); }
  // a ridge of sand rolls down the way toward you, high on one side and low on the other
  function rise(i, q, quiet) { const set = S.sets[i]; if (set.waves.length) return; set.waves.push({ q, u: G(i).FALL.short + 66, t: 0, quiet }); hit("opens"); }
  // stones onto the worm's back as it goes by: they take somebody with them
  function stones(i, frame, quiet) { const t = S.list[i], set = S.sets[i], town = t.land === "town"; if (set.stones.length) return; for (let k = 0; k < 4; k++) { const m = stone(1.5 + (k % 3) * 0.7, 2.6 + (k % 2) * 1.4, t.seed + k); things.add(m); const w = place(i, "short", G(i).FALL.short + 6 + k * 5, -(ROOM + (town ? 1 : 4))); set.stones.push({ m, from: w, y0: height(w.x, w.z) + (town ? 15 : 34) + k * 3, t: -k * 0.13, len: 0.95, seat: 33 + k * 4, frame, quiet, done: false }); } hit("fall"); }
  function throwOne(by, quiet) { if (quiet) knock(); else { ride.shake = Math.max(ride.shake, 0.6); ride.knock(by); } }
  const ground = [];
  function moveThings(dt) {
    ground.length = 0; S.sets.forEach((set, i) => {
      for (const T of set.fall) { const f = T.userData.fall; if (!f.on || f.k >= 1) continue; f.t += dt; lean(T, Math.min(1, f.t / (f.what === "post" ? 0.8 : 0.95)));
        if (f.k >= 1) { for (const l of f.what === "post" ? [f.q * 6, f.q * 14] : [-13, -4, 5, 14]) { const p = place(i, f.way, f.u, l); puffs(22, p.x, p.z, 18, 13, 6); if (!f.quiet && f.what !== "post") block({ x: p.x, z: p.z, r: 8 }, i); } if (!f.quiet) { if (f.what === "post") { const p = place(i, f.way, f.u, f.q * 10); block({ x: p.x, z: p.z, r: 7 }, i); } ride.shake = Math.max(ride.shake, f.what === "post" ? 0.5 : 0.8); } } }
      for (const b of set.rolls) { if (b.done) continue; b.t += dt; const k = Math.min(1, b.t / b.len), x = b.from.x + (b.to.x - b.from.x) * k, z = b.from.z + (b.to.z - b.from.z) * k, g = height(b.to.x, b.to.z) - 1.5; b.m.position.set(x, b.y0 + (g + 5 - b.y0) * k * k, z); b.m.rotation.x = b.spin * k; b.m.rotation.z = b.spin * k * 0.6;
        if (k >= 1) { b.done = true; puffs(26, b.to.x, b.to.z, 22, 10, 4); if (!b.quiet) { block({ x: b.to.x, z: b.to.z, r: b.r }, i); ride.shake = Math.max(ride.shake, 0.5); } } }
      for (const p of set.pits) { p.t += dt; const k = ease(p.t / 1.1); p.h = -p.deep * k; ground.push({ x: p.x, z: p.z, r: p.r * (0.45 + 0.55 * k), h: p.h });
        if (p.t < 1.6) for (let j = 0; j < 2; j++) { const a = Math.random() * 6.283, d = p.r * (0.85 + Math.random() * 0.3), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d; world.puff(x, height(x, z) + 1, z, -Math.cos(a) * 6, 2 + Math.random() * 5, -Math.sin(a) * 6, 2 + Math.random() * 2, 1.2, 0.34); }
        if (!p.quiet && !p.set && p.t > 0.75) { p.set = true; ride.shake = Math.max(ride.shake, 0.5); if (p.lat) block({ x: p.x, z: p.z, r: 8 }, i); else for (const l of [-13, -4, 5, 14]) { const c = place(i, p.way, p.u, l); block({ x: c.x, z: c.z, r: 8 }, i); } } }
      for (const w of set.waves) { w.t += dt; w.u -= 15 * dt; const k = ease(w.t / 1.1) * (1 - ease((w.t - 6.5) / 1.5)); w.h = 13 * k; if (k > 0) for (const l of [4, 14, 25]) ground.push({ ...place(i, "short", w.u, w.q * l), r: 15, h: w.h * (l > 10 ? 0.82 : 0.8) });
        if (k > 0.1) for (let j = 0; j < 4; j++) { const l = w.q * (-2 + Math.random() * 30), c = place(i, "short", w.u + 1, l), x = c.x, z = c.z; world.puff(x, height(x, z) + 0.5, z, S.dx * 5 + (Math.random() - 0.5) * 4, 4 + Math.random() * 4, S.dz * 5 + (Math.random() - 0.5) * 4, 1.6 + Math.random() * 1.8, 1.1, 0.42); } } // it smokes off the crest, blown back
      for (const q of set.stones) { if (q.done) continue; q.t += dt; q.m.visible = q.t > 0; if (q.t <= 0) continue; const k = Math.min(1, q.t / q.len); q.frame(q.seat, F); q.m.position.set(q.from.x + (F.p.x - q.from.x) * k, q.y0 + (F.p.y + 7 - q.y0) * k * k, q.from.z + (F.p.z - q.from.z) * k); q.m.rotation.x = q.t * 5; q.m.rotation.z = q.t * 3;
        if (k >= 1) { q.done = true; q.m.visible = false; for (let j = 0; j < 14; j++) world.puff(F.p.x, F.p.y + 7, F.p.z, (Math.random() - 0.5) * 12, 2 + Math.random() * 8, (Math.random() - 0.5) * 12, 1.5 + Math.random() * 2, 1.1, 0.5); if (q === set.stones[2]) throwOne(S.list[i].land === "town" ? "bricks" : "stones", q.quiet); } }
    });
    setBumps(ground);
  }
  function putBack(all) { // what was only seen stands again; after a fall, everything from this stretch on
    S.sets.forEach((set, i) => { if (all && i < S.cur) return;
      for (const T of set.fall) { const f = T.userData.fall; if (f.on && (f.quiet || all)) { f.on = false; lean(T, 0); } }
      const stay = q => !(q.quiet || all); for (const b of set.rolls) if (!stay(b)) things.remove(b.m); set.rolls = set.rolls.filter(stay); set.pits = set.pits.filter(stay); set.waves = set.waves.filter(stay);
      if (set.stones.length && !stay(set.stones[0])) { for (const q of set.stones) things.remove(q.m); set.stones = []; }
      if (all) { set.ran = {}; for (let k = ride.obstacles.length - 1; k >= 0; k--) if (ride.obstacles[k].mine === i) ride.obstacles.splice(k, 1); }
    });
  }
  // only the stretches you could see are drawn
  // the houses behind whoever is looking are let go, row by row
  function thin() { for (const set of S.sets) if (set.town?.g.visible) { const { g, h, i } = set.town, from = (S.phase === "run" ? S.at === i ? on(i, S.list[i].show, S.u).s : -1e9 : where().s - startOf(i)) - 92; let n = h.length; while (n && h[n - 1].s < from) n--; g.userData.keep(n); } }
  // the one before goes once it is well behind you
  function show() { const seen = S.phase === "run" ? S.at : -1, past = S.cur < S.n && where().s > startOf(S.cur) - gapOf(S.cur) + 45; S.sets.forEach((set, i) => { const yes = seen >= 0 ? i === seen || i === seen + 1 : i >= S.cur - (past ? 0 : 1) && i <= S.cur + 1; if (set.yes === yes && set.count === set.stand.length) return; set.yes = yes; set.count = set.stand.length; for (const o of set.stand) o.visible = yes; for (const o of set.fall) o.visible = yes; }); }

  // ---------- the worm in the vision, and who is on it ----------
  const cast = new THREE.Group(); scene.add(cast); cast.visible = false; let mates = null, thieves = null;
  function people() { if (mates) return; mates = [0, 1, 2].map(i => crew(i)); thieves = [0, 1, 2].map(() => raider()); cast.add(...mates, ...thieves); }
  function knock() { if (S.gone) return; const m = mates[1]; S.gone = { m, p: m.position.clone(), v: v(S.dx * 26 - S.dz * 9 * -S.list[S.at].side, 12, S.dz * 26 + S.dx * 9 * -S.list[S.at].side), t: 0 }; }
  function drawFolk(w, dt) {
    const t = performance.now() / 1000; cast.visible = true;
    mates.forEach((m, i) => { m.visible = ride.alive[i] !== false || i === 1; if (S.gone?.m === m) { const g = S.gone; m.position.copy(g.p); m.rotateX(dt * 6); m.tumble?.(Math.min(1, g.t * 3)); m.visible = g.p.y > height(g.p.x, g.p.z); } else { w.place(m, ghost.frame, SEATS[i][0], SEATS[i][1], 0); m.live?.(t + i * 1.7); } m.tick?.(t); });
    thieves.forEach((m, i) => { const c = clamp((S.jump - i * 0.16) / 0.7, 0, 1); m.visible = S.jump > i * 0.16; if (!m.visible) return; w.place(m, ghost.frame, 92 + i * 7 - S.jump * 3, (i % 2 ? 1 : -1) * (0.3 + (1 - ease(c)) * 0.8), 0); m.live?.(t + i, { climb: c, near: 0 }); m.tick?.(t); });
  }
  const body = () => bodyOf(ghost.frame);
  const first = on => { const b = body(), i = world.bodies.indexOf(b); world.bodies.splice(i, 1); if (on) world.bodies.unshift(b); else world.bodies.push(b); b.on = on; cast.visible = false; }; // the raised sand is drawn round the first worm in the list
  function lay(i, way, u, lat) { const t = S.list[i]; for (let k = 0; k < ghost.X.length; k++) { const q = u - k * 5, p = place(i, way, q, lat(q)), g = place(i, way, q + 3, lat(q + 3)); ghost.X[k] = p.x; ghost.Z[k] = p.z; ghost.A[k] = Math.atan2(g.x - p.x, g.z - p.z); } ghost.shape(); }

  // ---------- the vision: one glimpse for each stretch ----------
  function phase(p) { S.phase = p; S.t = 0; document.body.dataset.sight = p; }
  function begin(a, b) { people(); S.a = a; S.b = b; phase("hand"); hit("sight", { len: SPEED.hand + (b - a) * 3 }); }
  function glimpse(i) { const t = S.list[i]; putBack(); Object.assign(S, { at: i, u: -30, gt: 0, hold: 0, gone: null, jump: 0, done: false, eyeY: undefined, cut: true, does: t[t.show] }); S.phase = "run"; make(999); show(); first(false); first(true); }
  const flash = () => { const w = document.querySelector("#white"); w.classList.remove("go"); void w.offsetWidth; w.classList.add("go"); };
  function look1(dt) { // one glimpse, frame by frame
    const i = S.at, t = S.list[i], way = t.show, does = S.does, u = S.u, { FALL, WEAVE, BEND } = t.g; S.gt += dt; let speed = SPEED.run, hold = 0;
    if (does === "closed") { if (u > FALL[way] - 88) { shut(i, way, true); speed = 62; } if (u > FALL[way] - 21) { speed = 0; hold = 0.8; } }
    else if (does === "half") { if (u > FALL.short - 92) { half(i, FALL.short, t.half, true); speed = 62; } if (u > FALL.short + 46) hold = 0.01; }
    else if (does === "weave") { WEAVE.forEach((w, k) => { if (u > w - 74) half(i, w, k ? -t.half : t.half, true); }); if (u > WEAVE[0] - 80) speed = 58; if (u > WEAVE[1] + 40) hold = 0.01; }
    else if (does === "roll") { const w = S.sets[i].waves[0]; if (u > FALL.short - 104) { rise(i, t.half, true); speed = 50; } if (w && w.u < u - 36) knock(); if (S.gone && S.gone.t > 0.9) hold = 0.01; }
    else if (does === "toll") { if (u > FALL.short - 22) { stones(i, ghost.frame, true); speed = 34; } if (S.gone && S.gone.t > 0.85) hold = 0.01; }
    else if (does === "raiders") { if (u > ABOARD + 40) { if (!S.jump) hit("sign"); S.jump += dt; speed = 42; } if (S.jump > 1.5) hold = 0.01; }
    else if (u > (way === "long" ? BEND[1] + 34 : LEN - 60)) hold = 0.01;
    S.u += (S.pace = S.gt < dt * 1.5 ? speed : toward(S.pace, speed, speed ? 5 : 30, dt)) * dt; if (hold) S.hold += dt;
    const free = q => t.half * (does === "half" ? -8 * ease((q - 44) / 50) * ease((LEN - 40 - q) / 50) : does === "roll" ? 5 * ease((q - 20) / 50) : does === "weave" ? -8 * ease((q - 20) / 50) + 16 * ease((q - WEAVE[0] - 14) / 52) - 8 * ease((q - WEAVE[1] - 14) / 40) : 0); lay(i, way, S.u, free);
    if (S.gone) { const g = S.gone; g.t += dt; g.v.y -= 16 * dt; g.p.addScaledVector(g.v, dt); }
    if (S.pace > 5) for (let j = 0; j < 5; j++) { const q = Math.random() < 0.5 ? -1 : 1, s = Math.random() * 40; ghost.frame(s, F); world.puff(F.p.x + F.b.x * q * 8, height(F.p.x, F.p.z) + 1, F.p.z + F.b.z * q * 8, F.b.x * q * 6, 3 + Math.random() * 7, F.b.z * q * 6, 4 + Math.random() * 4, 1.4, 0.36); }
    if (hold && S.hold >= hold) { flash(); if (i + 1 < S.b) glimpse(i + 1); else over(); }
  }
  function over() { first(false); phase("white"); }
  const busy = () => !!S && S.phase !== "ride";
  function step(dt) {
    if (!S) return; S.t += dt; make(3); moveThings(dt); show(); thin(); sprinkle(dt);
    if (S.phase === "hand") { if (S.t > SPEED.hand) { flash(); glimpse(S.a); S.t = 0; document.body.dataset.sight = "run"; } }
    else if (S.phase === "run") look1(dt);
    else if (S.phase === "white" && S.t > SPEED.white) { putBack(); phase("ride"); hit("sightEnd"); }
  }
  function skip() { if (S && S.phase !== "ride" && S.phase !== "white") { flash(); over(); } }

  // ---------- riding it ----------
  // The worm knows rock: it settles into the way it is asked for. It will not do the tight bend for you, and says nothing about what waits.
  function help(steer, dt) {
    if (!S || S.phase !== "ride") return; if (S.cur >= S.n) { ride.lane = null; return; }
    const i = S.cur, t = S.list[i], { BEND } = t.g, slack = ride.surging > 0 || ride.boost > 0.5 && ride.breath < 1 ? 0.3 : 1, // running, it hardly turns: across a way there is no time to change sides
      w = where(), s = w.s - startOf(i), x = w.x * t.side, out = outHead() * t.side, drifting = ride.wasDrift, ask = Math.abs(steer) > 0.3 ? Math.sign(steer) * t.side : 0;
    // what the hands say close to the block chooses the way. A tap out on the open sand is only steering, and a choice fades once the hands are off
    if (ask && s > -62 && s < LATE && !drifting) { S.asked = ask; S.askT = 0; } else if (!ask && S.asked && s < LATE && (S.askT += dt) > 0.7) S.asked = 0; ride.nimble = 0.46; ride.lane = null; ride.bracing = false; ride.narrows = s > -20 && s < LEN;
    const turn = (want, rate, most) => { ride.head -= clamp(wrap(want - out) * rate, -most, most) * dt * t.side; };
    // to a heading, without a fight: once the worm points further round than it can go, the hand stops adding to it and it eases back
    const settle = (want, rate, most, back = 0.55) => { if (ask && wrap(want - out) * ask < 0) { ride.nimble = 0.04; most = Math.min(most, back); } turn(want, rate, most); }; // back: how fast it may ease back. Between rocks there is less room for it
    if (s < SPLIT && !S.way) {
      if (s < -70) { if (t.gap) ride.nimble = 0.72; // with spice to ride for, it answers the hand sooner out here
        // open sand: held to one side it settles, instead of swinging off across the desert
        const q = Math.sign(x) || 1, edge = clamp((44 - Math.abs(x)) / 32, -0.6, drifting ? 1.15 : 0.7); if (out * q > edge) turn(edge * q, 4, 1.5); else if (!ask && !drifting) { // hands off, it keeps to the middle and goes round a lone rock on the nearer side
          let to = 0; for (const r of S.lone[i]) { const d = r.s - w.s; if (d > -12 && d < 105) { const clear = r.r + 15; if (Math.abs(w.x - r.x) < clear + 6 || Math.abs(r.x) < clear) to = (r.x + (w.x >= r.x ? clear : -clear)) * t.side; break; } }
          turn(clamp((to - x) / (to ? 34 : 70), -0.5, 0.5), to ? 1.6 : 0.8, to ? 0.7 : 0.4); } return;
      }
      if (drifting) return; const points = x + Math.tan(clamp(out, -1, 1)) * (SPLIT - s) > 1 ? "long" : "short"; if (s < LATE) S.lean = null; else S.lean ||= S.asked ? (S.asked > 0 ? "long" : "short") : points; // too late to change sides now
      const way = S.lean || (S.asked ? (S.asked > 0 ? "long" : "short") : s > -40 ? points : null);
      if (!way) { if (Math.abs(x) > 12) turn(clamp(-x / 60, -0.3, 0.3), 1, 0.5); return; }
      const p = on(i, way, Math.max(0, s) + 36); settle(Math.atan2(p.x - x, Math.max(16, p.s - s)), 2.6, S.asked ? 1.15 : 0.8); return;
    }
    if (!S.way) return; const way = S.way, g = near(i, way, s, x); S.lat = g.lat; S.along = g.u; ride.bracing = way === "long" && g.u > BEND[0] - 80 && g.u < BEND[1] - 20;
    if (way === "long" && g.u > BEND[0] - 40 && g.u < BEND[1] + 14) { // the bend: a drift lies along it, plain steering is too wide
      const p = place(i, "long", g.u + 36, g.u < BEND[1] - 30 ? -8 : -2); ride.lane = Object.assign(S.lane ||= {}, { x: p.x, z: p.z, side: -t.side, out: g.u > BEND[1] - 18 }); if (g.u > BEND[0] - 6 && g.u < BEND[1] - 6) { ride.nimble = 0; if (S.easy && !drifting && ask < 0) turn(on(i, way, g.u + 12).h - clamp(g.lat / 26, -0.4, 0.4), 4, 1.5); return; } if (drifting) return; // twice too wide in the story, and steering is enough
    }
    if (drifting) return; const ahead = on(i, way, g.u + 26), wide = way === "short" ? 9.5 : 8; let want = Math.atan2(ahead.x - on(i, way, g.u).x, ahead.s - on(i, way, g.u).s);
    const soon = way === "short" ? g.lat + Math.sin(wrap(out - on(i, way, g.u).h)) * ride.speed * 0.4 : g.lat, over = Math.abs(soon) - wide; // on the narrow way it looks a moment ahead: with the stick held right over it settles beside the rock, not in it
    if (ask * g.lat < -1) turn(want + ask * Math.max(0.52 * (0.25 + 0.75 * slack), Math.min(0.5, over / 14)), 3.4 * (0.4 + 0.6 * slack), 1.3); // going across to the other side: all of it is the hand
    else if (over > 0) settle(want - Math.sign(soon) * Math.min(0.5, over / 14), 3, 1.1, 0.8); else if (!ask) turn(want - (way === "long" ? g.lat / 60 : 0), 2.4, 0.9); else settle(want + ask * 0.5 * (0.25 + 0.75 * slack) * (1 - clamp((ask * soon - wide + 3) / 3, 0, 1)), 3.4 * (0.4 + 0.6 * slack), 1.3, 0.8); // pressed to one side it goes across to that side, however the way itself is turning
  }
  // the worm's mouth goes through a patch of spice: it is eaten. Says how many were taken this moment
  function taste() {
    if (!S || S.phase !== "ride") return 0; let n = 0; const x = ride.X[0], z = ride.Z[0]; for (const p of S.spice) if (!p.gone && (p.x - x) ** 2 + (p.z - z) ** 2 < 56) { p.gone = 0.001; n++; } return n;
  }
  const row = () => { const l = S?.rows[S.cur]; if (!l || l.told || !l.every(p => p.gone)) return false; return l.told = true; }; // all of it on a long run, once
  const ahead = () => { if (!S || S.phase !== "ride") return 1e9; const s = where().s; let d = 1e9; for (const p of S.spice) if (!p.gone && !p.way && p.s > s) d = Math.min(d, p.s - s); return d; }; // how far to the next patch on open sand
  const near_ = () => !S || S.cur >= S.n || gapOf(S.cur) < 200 || where().s > startOf(S.cur) - 122; // a long run is over, and it is time to look again
  function sprinkle(dt) {
    if (!S) return spice.update(null, dt); if (S.phase === "run") { const p = place(S.at, S.list[S.at].show, S.u - 40); spice.update(S.spice, dt, { ...p, dx: S.dx, dz: S.dz }); } else spice.update(S.spice, dt, { x: ride.X[0], z: ride.Z[0], dx: S.dx, dz: S.dz });
  }
  // Past the last wall the desert is open again, and swinging wide there is no fall.
  // What the ride comes to. Says "fell", "left", "passed" (one more stretch) or "done"
  function ridden(dt) {
    if (!S || S.phase !== "ride" || S.cur >= S.n) return ""; const i = S.cur, t = S.list[i], { BEND, FALL, WEAVE } = t.g, set = S.sets[i], w = where(), s = w.s - startOf(i), x = w.x * t.side;
    if (!S.way) { if (Math.abs(x) > 105) return "left"; if (s > SPLIT) { S.way = near(i, "long", s, x).off < near(i, "short", s, x).off ? "long" : "short"; } return ""; }
    const g = near(i, S.way, s, x), does = t[S.way]; S.along = g.u; const out = s > LEN - 55 && g.off > ROOM + 4; if (g.off > ROOM + 26 && !out) return "left"; if (ride.wasDrift && S.way === "long" && g.u > BEND[0] - 30) S.drifted = (S.drifted || 0) + dt;
    if (does === "closed" && g.u > FALL[S.way] - DROP) shut(i, S.way);
    if (does === "half" && g.u > FALL.short - DROP) half(i, FALL.short, t.half);
    if (does === "weave") WEAVE.forEach((w, k) => { if (g.u > w - (k ? 66 : 54)) half(i, w, k ? -t.half : t.half); });
    if (does === "roll") { if (g.u > FALL.short - 66) rise(i, t.half); const q = set.waves[0]; if (q && !q.met && q.u < g.u + 2) { q.met = true; q.high = g.lat * q.q > -4.5; } if (q?.high && !q.took && q.u < g.u - 34) { q.took = true; throwOne("roll"); } }
    if (does === "toll" && g.u > FALL.short + 2) stones(i, ride.frame);
    if (does === "raiders" && g.u > ABOARD && !set.ran.raid) { set.ran.raid = true; return "raid"; }
    if (s > LEN - 4 || out) { S.was = S.way; S.cur++; S.way = null; S.asked = 0; S.drifted = 0; S.lat = 0; return S.cur === S.n ? "done" : "passed"; }
    return "";
  }
  // why a ride ended
  function why() {
    if (!S || !S.way) return "stone"; const t = S.list[S.cur], { BEND, FALL, WEAVE } = t.g, does = t[S.way], u = S.along, sand = t.land === "wreck";
    if (does === "closed" && u > FALL[S.way] - DROP + 6) return sand ? "sank" : "fell"; if (does === "half" && u > FALL.short - 34 && u < FALL.short + 30) return sand ? "opened" : "under"; if (does === "weave" && WEAVE.some((w, k) => u > w - 34 && u < w + 24)) return "both";
    if (S.way === "long" && u > BEND[0] - 30 && u < BEND[1] + 20) return S.drifted > 0.5 ? "crash" : "wide"; return "stone";
  }
  // back on the sand before the stretch you fell in
  function again() { putBack(true); S.way = null; S.asked = 0; S.drifted = 0; const w = where(); let s = startOf(S.cur) - 92, x0 = 0;
    if (gapOf(S.cur) > 200 && w.s < s - 16) { s = Math.max(startOf(S.cur) - gapOf(S.cur) + 4, w.s - 74); const r = S.lone[S.cur].find(r => r.s > s - 8 && r.s < s + 110); if (r) x0 = r.x + (r.x > 0 ? -1 : 1) * (r.r + 15); } // on a long run: a little way back, with a clear line past the next rock
    const p = spot(s, x0); return { x: p.x, z: p.z, head: S.head }; }
  const open = () => !!S && S.phase === "ride" && S.cur < S.n && !S.way && near_() && where().s - startOf(S.cur) < -14 && !ride.wasDrift; // out on open sand, where he can look again

  // ---------- the camera ----------
  function camera(cam, dt) {
    if (S.phase === "hand") {
      const k = ease(S.t / SPEED.hand); ride.frame(48.5, F); eye.copy(F.p).addScaledVector(F.u, 7).addScaledVector(F.b, 3.4).add(v(0, 3 + 1.2 * k, 0)); eye.y = Math.max(eye.y, height(eye.x, eye.z) + 3);
      ride.frame(30, F); look.copy(F.p).addScaledVector(F.u, 7).add(v(0, 1.2 + 1.2 * k, 0)); set(cam, eye, look, 46, 0.8); return ride.driver.position;
    }
    const i = S.at, way = S.list[i].show, does = S.does, { FALL } = G(i), close = does === "toll" ? ease((S.u - FALL.short + 60) / 40) : 0, tail = does === "raiders" ? 1 : 0;
    const back = 52 + close * 24 + tail * 76, up = 30 - close * 12 - tail * 15, fore = 26 - close * 62 - tail * 86, p = place(i, way, S.u - back, tail * 3), q = place(i, way, S.u + fore), y = Math.max(height(p.x, p.z), height((p.x + q.x) / 2, (p.z + q.z) / 2) - 6) + up;
    S.eyeY = S.cut || S.eyeY === undefined ? y : toward(S.eyeY, y, 4, dt); S.cut = false; eye.set(p.x, S.eyeY, p.z); look.set(q.x, height(q.x, q.z) + 7, q.z); set(cam, eye, look, 54 - close * 16 - tail * 6); return at.set(q.x, height(q.x, q.z), q.z);
  }
  function set(cam, p, l, fov, len = 0) { // each shot grows out of the last over `len` seconds
    if (S.shot !== S.phase) { S.shot = S.phase; S.from = { p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.fov }; }
    cam.position.copy(p); cam.up.set(0, 1, 0); cam.lookAt(l); const e = len ? ease(S.t / len) : 1; if (e < 1) { cam.position.lerp(S.from.p, 1 - e); cam.quaternion.slerp(S.from.q, 1 - e); cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 2); fov = S.from.f + (fov - S.from.f) * e; }
    if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; cam.updateProjectionMatrix(); } world.dustMat.uniforms.see.value = 0; }
  function warm(x, z) { people(); cast.visible = true; [...mates, ...thieves].forEach((m, i) => { m.visible = true; m.position.set(x, height(x, z), z + i * 2); m.quaternion.identity(); }); for (const r of [7.6, 2]) { const m = stone(r, r * 1.6, r); m.position.set(x + 12, height(x + 12, z) + 6, z); things.add(m); }
    const at = (o, d) => { o.position.set(x + d, height(x + d, z), z); things.add(o); }; at(Props.piece("tower"), 24); things.add(Props.town([0, 1, 2, 3].map(kind => ({ x: x + 40, z: z + kind * 12, turn: 0, kind })))); at(Props.wreck(), 60); things.add(Props.ribs([{ x: x + 30, z: z + 9, turn: 0 }])); } // drawn once before play, so the first vision doesn't stop for it
  // the ride goes on without him: what stands is left behind for the game to clear away
  function leave() { if (!S) return; if (S.phase === "run") first(false); for (let k = ride.obstacles.length - 1; k >= 0; k--) if (ride.obstacles[k].mine !== undefined) ride.obstacles.splice(k, 1); for (const o of things.children) { o.visible = true; o.userData.keep?.(o.userData.blocks && S.sets.find(q => q.town?.g === o)?.town.h.length || 0); } clear(); }
  function clear() { setBumps([]); spice.update(null, 0); ride.nimble = 0; ride.lane = null; ride.bracing = false; ride.narrows = false; ride.steals = false; if (S) { if (S.phase === "run") first(false); S = null; } cast.visible = false; document.body.dataset.sight = ""; }
  return { warm, leave, taste, row, ahead, near: near_, build, begin, step, help, busy, ridden, why, again, open, camera, clear, skip, drawFolk, people, where: () => S && where(), get now() { return S; }, ghost, get spice() { if (!S) return { got: 0, of: 0 }; let got = 0; for (const p of S.spice) if (p.gone) got++; return { got, of: S.spice.filter(p => !p.way || p.way === quickest(S.list[p.i])).length }; }, get shows() { return !!S && S.phase === "run"; }, get hand() { return !S ? 0 : S.phase === "hand" ? ease(S.t / 0.8) : S.phase === "run" ? 1 : 0; },
    get knots() { return S.list.slice(1).map((_, i) => +((startOf(i + 1) + 60) / (startOf(S.n - 1) + LEN + 60)).toFixed(3)); }, get done() { if (!S) return 0; const w = where(); return clamp((w.s + 60) / (startOf(S.n - 1) + LEN + 60), 0, 1); }, get guide() { return S && S.phase === "ride" && S.way === "long" ? { u: S.along || 0, drifted: S.drifted > 1, bend: G(S.cur).BEND, side: -S.list[S.cur].side } : null; } };
}
