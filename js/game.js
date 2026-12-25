// The story: title, verses, the walk, six rides, the ending. It reads rides.js, listens to the
// Ride, and never assumes a part is finished: anything optional is called with ?. 
import * as THREE from "three";
import { height, WIND } from "./world.js";
import { Worm } from "./worm.js";
import { driver, prophet, raider, child, crew } from "./people.js";
import * as Props from "./props.js";
import { Sound } from "./sound.js";
import { level } from "./level.js";
import { RIDES } from "./rides.js";
import { UI, RIDE_NAMES, GOALS, BEFORE, AFTER, LAST, CREW_END, LINES, LOSS, GONE, SLIPPING } from "./words.js";
import { $, el, button, panel, line, verse, fade, drum, extras, hush, touch, song, hud, cloth, pointer, thumb, buzz, canFill } from "./ui.js";

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const say = (key, side) => { let s = LINES[key]; if (Array.isArray(s)) s = s[touch() ? 1 : 0]; return s.replaceAll("{side}", side || "").replaceAll("{away}", side === "left" ? "right" : "left"); };
const sideName = s => s > 0 ? "right" : "left";
const KEY = "nameless-driver";
const RISE = 2.6, R = 7;

// a worm lying along a heading, for the parts of the story the Ride doesn't drive
function straight(o) {
  return (s, out) => {
    const dx = Math.sin(o.head), dz = Math.cos(o.head), x = o.x - dx * s, z = o.z - dz * s, taper = s > 100 ? Math.max(0.14, 1 - Math.pow((s - 100) / 80, 1.7) * 0.86) : 1;
    out.p.set(x, height(x, z) + (o.rise - R * 1.06) * taper, z); out.t.set(dx, 0, dz); out.b.set(dz, 0, -dx); out.u.set(0, 1, 0); return out;
  };
}

// the captured worm: hauled up in the middle, head hanging, twisting to get away. Its lie is worked out every 3 m.
function hang(at, head) {
  const N = 62, S = 3, P = Array.from({ length: N }, () => v(0, 0, 0)), dx = Math.sin(head), dz = Math.cos(head), o = { sink: 0, at, under: [], top: 0 };
  o.pose = (t, k) => {
    let lift = 0, along = 0; const up = [], far = [];
    for (let i = N - 1; i >= 0; i--) { // from the tail to the mouth
      const s = i * S, w = 1 - s / 84, a = w <= 0 ? 0 : w < 0.68 ? 1.02 * Math.sin(Math.PI * w / 0.68) : -(0.85 + 0.12 * Math.sin(t * 0.9)) * ease((w - 0.68) / 0.3);
      up[i] = lift; far[i] = along; lift += Math.sin(a * k) * S; along += Math.cos(a * k) * S;
    }
    for (let i = 0; i < N; i++) {
      const s = i * S, free = clamp(1 - s / 84, 0, 1), m = far[i] - far[8], taper = s > 100 ? Math.max(0.14, 1 - Math.pow((s - 100) / 80, 1.7) * 0.86) : 1;
      const side = (Math.sin(t * 1.15 - s * 0.055) * 5.5 * free + Math.sin(t * 0.7 + s * 0.03) * 2 * free) * (0.3 + 0.7 * k), x = at.x + dx * m + dz * side, z = at.z + dz * m - dx * side;
      P[i].set(x, height(x, z) * (1 - free * k) + at.y * free * k + (3 - R * 1.06) * taper + up[i] - o.sink, z);
      // it heaves up off the sand as you go beneath, so two worms never pass through each other
      let near = 1e9; for (const q of o.under) near = Math.min(near, Math.hypot(q.x - x, q.z - z));
      if (near < 60) P[i].y += ease((60 - near) / 38) * k * Math.max(0, o.top + R + 9 - P[i].y);
    }
  };
  o.frame = (s, q) => {
    const f = clamp(s / S, 0, N - 1.001), i = Math.floor(f), g = f - i, a = P[i], b = P[i + 1], c = P[Math.max(0, i - 1)], d = P[Math.min(N - 1, i + 2)];
    q.p.lerpVectors(a, b, g);
    q.t.set((c.x - b.x) * (1 - g) + (a.x - d.x) * g, (c.y - b.y) * (1 - g) + (a.y - d.y) * g, (c.z - b.z) * (1 - g) + (a.z - d.z) * g).normalize();
    q.b.set(0, 1, 0).cross(q.t).normalize(); q.u.crossVectors(q.t, q.b); return q;
  };
  return o;
}

export function createGame({ scene, world, worm, ride, cam, stage, calm, params }) {
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = { ride: 0, cp: 0, alive: [true, true, true], walked: false, sound: true, cuts: [], ...load() };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };

  const sound = new Sound({ weak: level.n < 3 }); let started = false;
  const wake = () => { if (save.sound && !started) { started = true; sound.volume = 1; sound.start()?.catch?.(() => { started = false; }); } };
  const hit = (n, d) => { buzz(n); if (save.sound && started) sound.hit?.(n, d); };
  const setSound = on => { save.sound = on; keep(); if (on) wake(); else if (started) { sound.stop?.(); started = false; } };

  const G = { state: "boot", T: 0, clock: 0, paused: false, beat: null, i: 0, n: 0, dist: 0 };
  const input = { steer: 0, hold: false, wasHold: false, pressed: false };
  const learned = new Set();

  // ---------- the desert's own bodies ----------
  const bodyOf = (frame, len = worm.length) => world.bodies?.find(b => b.frame === frame) || (world.bodies?.push({ frame, length: len, R, slipAt: () => 0, on: false }), world.bodies?.at(-1));
  const rideBody = () => bodyOf(ride.frame);
  const coming = { x: 0, z: 0, head: 0, rise: -3 }, comingFrame = straight(coming);
  let other = null, otherRider = null, held = null, captive = null; // the second worm: the rival's, or the captured one
  const second = () => { if (!other) { other = new Worm(scene, { swell: world.swellUniforms }); otherRider = raider(); scene.add(otherRider); } return other; };
  const hideSecond = () => { if (other) { other.group.visible = false; otherRider.visible = false; } if (held) { if (held.body) held.body.on = false; } };

  // ---------- things a ride puts in the desert ----------
  const things = new THREE.Group(); scene.add(things);
  let omen = null, ship = null, cables = [], pass = null, storm = 0, stormNow = 0, rivalOn = false;
  let behind = []; // what a finished ride leaves standing, until it is out of sight behind you
  function leaveBehind() { for (const o of things.children) if (o !== omen && !behind.includes(o)) behind.push(o); pass = null; if (omen) omen.userData.going = true; }
  function tidy(dt) {
    const fx = Math.sin(ride.head), fz = Math.cos(ride.head);
    for (const o of behind) { const dx = o.position.x - ride.X[0], dz = o.position.z - ride.Z[0]; if (dx * fx + dz * fz > -60 || Math.hypot(dx, dz) < 450) continue; o.traverse(q => q.geometry?.dispose()); things.remove(o); const k = ride.obstacles.indexOf(o.userData.block); if (k >= 0) ride.obstacles.splice(k, 1); }
    behind = behind.filter(o => o.parent);
    if (omen) { const u = omen.userData; u.far += ((u.going ? 2600 : 560) - u.far) * Math.min(1, dt * (u.going ? 0.12 : 0.6)); if (u.going && u.far > 2100) { things.remove(omen); omen = null; } }
  }
  // the ship, always as far off as the haze will show it
  function seeShip(dir, from = 560) { omen = Props.ship(); omen.rotation.y = dir + Math.PI / 2; Object.assign(omen.userData, { dir, far: from, y: height(ride.X[0], ride.Z[0]) }); things.add(omen); followOmen(0); }
  function clearThings() {
    things.traverse(o => o.geometry?.dispose()); things.clear(); behind = []; omen = null; ship = null; cables = []; pass = null; if (ride.obstacles) ride.obstacles.length = 0; if (ride.cables) ride.cables.length = 0;
    if (rivalOn) { ride.stopRival?.(); rivalOn = false; } hideSecond(); held = null; if (ride.avoid) ride.avoid.length = ride.hung.length = 0;
  }
  function addRock(x, z, r, h, seed) {
    const m = Props.rock({ r, h, seed }); let low = height(x, z); for (let a = 0; a < 6.28; a += 0.63) low = Math.min(low, height(x + Math.cos(a) * r, z + Math.sin(a) * r)); // on a slope it stands in the sand, not on it
    m.position.set(x, low - 0.4, z); things.add(m);
    ride.obstacles?.push(m.userData.block = { x, z, r: (m.radius || r) * 0.86 });
  }
  function buildPass(o) {
    let x = ride.X[0], z = ride.Z[0], h = ride.head, s = 0; const path = [], arc = o.radius * o.angle, len = o.lead + arc + o.out, step = 6;
    for (; s <= len; s += step) { path.push({ x, z, h, s }); if (s >= o.lead && s < o.lead + arc) h -= o.dir * step / o.radius; x += Math.sin(h) * step; z += Math.cos(h) * step; }
    // the outside of a bend stands closed: twice the rocks, broad ones and tall ones by turns, so from afar there is only one way to see
    path.forEach((p, i) => { if (p.s < o.lead - 20 || i % 2) return; for (const k of [-1, 1]) { const bent = k === -o.dir && p.s >= o.lead - 14 && p.s < o.lead + arc + 14; if (i % 4 && !bent) continue; const n = bent ? i + 2 : i * 2 + k + 2, r = (bent ? 15 : 12) + (n * 7) % 5, off = (o.wall + r) * k; addRock(p.x - Math.cos(p.h) * off, p.z + Math.sin(p.h) * off, r, 38 + (n * 13) % 46, n); } });
    pass = { path, len, step, entry: path[Math.floor((o.lead - 20) / step)], exit: path.at(-1), inside: false, at: 0, bend: o.lead, end: o.lead + arc, side: o.dir, drifted: 0, start: G.dist };
  }
  function buildShip(far = 380) {
    const h = omen?.userData.dir ?? ride.head, f = v(Math.sin(h), 0, Math.cos(h)), rt = v(-Math.cos(h), 0, Math.sin(h));
    if (omen) { things.remove(omen); omen = null; }
    const at = v(ride.X[0], 0, ride.Z[0]).addScaledVector(f, far); at.y = height(at.x, at.z);
    ship = Props.ship(); ship.position.copy(at); ship.rotation.y = h + Math.PI / 2; things.add(ship); ship.updateMatrixWorld(true);
    const hull = ship.anchors?.length >= 4 ? ship.anchors : [v(-30, 80, 14), v(30, 80, 14), v(-30, 80, -14), v(30, 80, -14)];
    let spotOf;
    const ground = [[-62, -44], [62, -44], [-62, 44], [62, 44]], free = hull.map((_, i) => i); // each cable runs from the hook nearest above it
    cables = ground.map(([side, along], i) => {
      const b = at.clone().addScaledVector(rt, side).addScaledVector(f, along); b.y = height(b.x, b.z);
      const spot = spotOf = n => hull[n].isVector3 ? ship.localToWorld(hull[n].clone()) : hull[n].getWorldPosition(v()), rig = free.sort((p, q) => spot(p).distanceToSquared(b) - spot(q).distanceToSquared(b)).shift(), a = spot(rig);
      const mesh = Props.cable?.(a, b); if (mesh) things.add(mesh);
      const c = { a, b, rig, node: hull[rig].isVector3 ? null : hull[rig], cut: !!save.cuts[i] }; if (c.cut) { mesh?.set?.(a, b, true); ship.snap?.(rig); }
      return Object.assign(c, { mesh });
    });
    if (ride.cables) ride.cables.push(...cables);
    // the captured worm, head up under the hull
    held = hang(at, h + Math.PI); held.pose(0, 1);
    captive ||= bodyOf((s, q) => held ? held.frame(s, q) : q); held.body = captive; second();
    const mid = hull.map((_, i) => i).filter(i => !cables.some(c => c.rig === i));
    held.slings = mid.slice(0, 2).map((rig, i) => { const q = { rig, node: hull[rig].isVector3 ? null : hull[rig], a: spotOf(rig), b: v(), s: 24, cut: false }; q.mesh = Props.cable?.(q.a, q.a.clone().setY(q.a.y - 5)); if (q.mesh) things.add(q.mesh); return q; });
    held.slings.sort((p, q) => (q.a.x - p.a.x) * f.x + (q.a.z - p.a.z) * f.z); // far hook to the tail side
    held.slings.forEach((q, i) => { q.s = i ? 17 : 33; });
    drawSecond(0);
  }

  // ---------- title, extras, verses ----------
  const mood = (m, s = 0) => world.mood?.(m, s);
  function backdrop(m, at) {
    clearThings(); mood(m); storm = stormNow = 0; world.storm = 0; G.song = null; song();
    ride.reset({ x: at[0], z: at[1], crew: [...save.alive], raiders: 0 }); ride.input.steer = 0; ride.input.drift = false; ride.auto = true;
    stage.ride();
  }
  function title() {
    const n = save.ride, there = save.walking && !save.cp ? 0 : n; // the desert behind the title is the one you'll ride into
    G.state = "title"; G.paused = false; line(); hud(); fade(false); hush(); backdrop(there ? RIDES[there].mood : "morning", RIDES[there].at);
    const has = save.ride > 0 || save.cp > 0 || save.walking; let sure = false;
    const fresh = button(has ? UI.again : UI.play, () => { if (has && !sure) { sure = true; fresh.textContent = UI.sure; return; } wake(); Object.assign(save, { ride: 0, cp: 0, cuts: [], alive: [true, true, true], walking: true }); keep(); sing(0); }, has ? "" : "main");
    const snd = button(save.sound ? UI.soundOn : UI.soundOff, () => { setSound(!save.sound); snd.textContent = save.sound ? UI.soundOn : UI.soundOff; });
    panel("title", el("h1", {}, UI.title, " ", el("span", { lang: "ar", dir: "rtl", textContent: UI.titleAr })), el("p", { className: "under", textContent: UI.under }), el("p", { textContent: UI.premise }),
      el("div", { className: "row" }, has && button(UI.cont, () => { wake(); sing(save.ride); }, "main") || "", fresh, snd, button(UI.extras, openExtras)), canFill && el("p", { className: "tip", textContent: UI.full }), cloth({ done: save.done ? 6 : n, known: save.done }));
  }
  function openExtras() { G.state = "extras"; stage.cast(); extras({ view: stage.view, back: () => { hush(); title(); } }); }

  function sing(n) {
    const here = G.state === "title"; G.state = "verse"; G.n = n; line(); hud(); fade(false); G.paused = false;
    if (save.ride !== n) { save.ride = n; save.cp = 0; save.cuts = []; keep(); }
    if (here) mood(RIDES[n].mood, 5); else backdrop(RIDES[n].mood, RIDES[n].at);
    if (n === 5 && !omen) seeShip(ride.head, 1500);
    hit("verse", { ride: n });
    const go = button(save.cp ? UI.cont : UI.ride, () => { wake(); n === 0 && save.walking && !save.cp ? cut(walk) : start(save.cp); }, "main");
    go.dataset.focus = "";
    panel("verse", el("h2", { textContent: RIDE_NAMES[n] }), verse(BEFORE[n]), el("div", { className: "row" }, go, el("p", { className: "goal", textContent: GOALS[n] })), cloth({ done: n, now: n }));
  }
  // a cut to black and up again, for the two places the story really does move somewhere else
  function cut(then) { G.state = "cut"; panel(); fade(true); setTimeout(() => { if (G.state === "cut") { then(); fade(false); } }, 650); }

  // One ride runs into the next. You never let go of the worm: the child finishes one verse and begins
  // another over the riding, the light goes round, and the next trouble comes out of the same dunes.
  const SONG = { after: 0.8, name: 5.4, first: 7, second: 10.4, goal: 13.8, end: 15.6 };
  function onward() {
    const was = G.n, n = was + 1; leaveBehind();
    Object.assign(save, { ride: n, cp: 0, cuts: [] });
    Object.assign(G, { n, i: 0, beat: null, wait: 0, note: "", noteT: 0, raidersLeft: 0, retry: false, song: 0, was, sung: "" });
    ride.glances = n !== 2 && n !== 4; if (RIDES[n].beats[0]?.cp) mark(); mood(RIDES[n].mood, 13); line();
  }
  function carryOn(dt) {
    const t = G.song += dt, n = G.n, now = t < SONG.after ? "" : t < SONG.name - 0.5 ? "after" : t < SONG.first ? "name" : t < SONG.second ? "first" : t < SONG.goal ? "second" : "goal";
    if (now !== G.sung) {
      G.sung = now;
      if (now === "after") { hit("verse", { ride: n }); song({ lines: AFTER[G.was], done: n }); }
      if (now === "name") { hit("sign"); song({ name: RIDE_NAMES[n], done: n, now: n }); if (n === 5) buildShip(620); } // built while the sand still hides it
      if (now === "first") { if (n === 5) storm = 0; song({ name: RIDE_NAMES[n], lines: BEFORE[n].slice(0, 2), done: n, now: n }); }
      if (now === "second") song({ name: RIDE_NAMES[n], lines: BEFORE[n].slice(2), done: n, now: n });
      if (now === "goal") song();
    }
    if (t > SONG.end) { G.song = null; G.wait = 99; }
    return now === "goal" ? GOALS[n] : "";
  }

  // ---------- the walk ----------
  const thumper = Props.thumper(); thumper.visible = false; scene.add(thumper);
  const foot = {};
  function walk() {
    G.state = "foot"; G.clock = 0; panel(); clearThings(); mood("dawn"); hush();
    const o = stage.crest, dir = stage.away; // walk to the crest, facing the open desert
    Object.assign(foot, { step: "walk", t: 0, k: 0, walk: 0, from: v(o.x - dir.x * 13, 0, o.z - dir.z * 13), to: v(o.x, 0, o.z), dir, beat: 0, leap: 0, warn: 0 });
    coming.head = Math.atan2(dir.x, dir.z) + Math.PI - 0.32; coming.rise = -3;
    thumper.visible = false; thumper.plant?.(0); drivee().rest?.(); stage.foot(); place(0);
    skip.hidden = !save.walked; skip.onclick = () => { save.walking = false; keep(); skip.hidden = true; thumper.visible = false; bodyOf(comingFrame).on = false; start(0); };
  }
  const skip = $("#skip"); skip.textContent = UI.skip;
  const drivee = () => stage.driver;
  function place(walking) {
    const d = drivee(), p = foot.from.clone().lerp(foot.to, foot.walk); p.y = height(p.x, p.z) - 0.05;
    d.position.copy(p); d.rotation.set(0, Math.atan2(foot.dir.x, foot.dir.z), 0); d.visible = true;
    if (walking) d.walk?.(2, G.clock); else if (foot.step === "walk") d.walk?.(0, G.clock);
    d.wind?.set(WIND.x * 4, 0, WIND.y * 4).applyQuaternion(d.quaternion.clone().invert()); d.tick?.(G.clock);
  }
  // where the head has to be for the plate to draw level: s is how far the head is past you
  const past = () => (foot.to.x - coming.x) * -Math.sin(coming.head) + (foot.to.z - coming.z) * -Math.cos(coming.head);
  function aimWorm() { const h = coming.head, lateral = 11; coming.x = foot.to.x - Math.sin(h) * 250 - Math.cos(h) * lateral; coming.z = foot.to.z - Math.cos(h) * 250 + Math.sin(h) * lateral; coming.rise = -3; foot.told = false; }
  function updateFoot(dt) {
    const f = foot, press = input.pressed; f.t += dt; G.clock += dt;
    let walking = false;
    thumb(f.step === "walk" || f.step === "plant" ? UI.hold : f.step === "coming" && past() > 6 && past() < 54 ? UI.tap : "", f.step === "coming" ? "tap" : "");
    if (f.step === "walk") { line(say("walk")); if (input.hold) { walking = true; f.walk = Math.min(1, f.walk + dt / 6.5); } if (f.walk >= 1) { f.step = "plant"; f.t = 0; thumper.visible = true; const p = f.to.clone().addScaledVector(f.dir, 0.7); p.y = height(p.x, p.z) - 0.1; thumper.position.copy(p); } }
    else if (f.step === "plant") { line(say("plant")); f.k = clamp(f.k + (input.hold ? dt / 1.8 : -dt), 0, 1); drivee().kneel?.(f.k); thumper.plant?.(f.k); if (f.k >= 1) { f.step = "listen"; f.t = 0; f.beat = Math.floor(G.clock / 1.1); drivee().kneel?.(0); } }
    else {
      const n = Math.floor(G.clock / 1.1); if (n !== f.beat) { f.beat = n; hit("thump"); for (let i = 0; i < 6; i++) world.puff(thumper.position.x + Math.random() - 0.5, thumper.position.y + 0.1, thumper.position.z + Math.random() - 0.5, (Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3, 0.3, 0.8, 0.3); }
      thumper.tick?.(G.clock);
      if (f.step === "listen") { line(say("listen")); if (f.t > 6) { f.step = "coming"; f.t = 0; aimWorm(); } }
      else if (f.step === "coming") {
        const speed = 22; coming.x += Math.sin(coming.head) * speed * dt; coming.z += Math.cos(coming.head) * speed * dt;
        const s = past(); coming.rise = -3 + (RISE + 3) * ease((s + 120) / 120); if (s > -120 && !f.told) { f.told = true; hit("sign"); }
        const ready = s > 6 && s < 54;
        f.warn -= dt; line(ready ? say(input.hold && !press ? "release" : "leap") : f.warn > 0 ? say("soon") : say("coming"));
        if (press && ready) { f.step = "leap"; f.t = 0; f.p0 = drivee().position.clone(); hit("leap"); line(); }
        else if (press && s <= 6) f.warn = 1.6;
        if (s >= 54) { f.step = "missed"; f.t = 0; }
        for (let i = 0; i < 3; i++) { const x = coming.x + (Math.random() - 0.5) * 16, z = coming.z + (Math.random() - 0.5) * 16; world.puff(x, height(x, z) + 1, z, (Math.random() - 0.5) * 8, 4 + Math.random() * 6, (Math.random() - 0.5) * 8, 3, 2, 0.4); }
      } else if (f.step === "missed") {
        line(say("missed")); coming.x += Math.sin(coming.head) * 22 * dt; coming.z += Math.cos(coming.head) * 22 * dt; coming.rise = Math.max(-3, coming.rise - dt * 2);
        if (f.t > 3) { f.step = "coming"; f.t = 0; aimWorm(); }
      } else if (f.step === "leap") {
        coming.x += Math.sin(coming.head) * 22 * dt; coming.z += Math.cos(coming.head) * 22 * dt;
        const k = clamp(f.t / 0.9, 0, 1), d = drivee(), top = v(); worm.group.updateMatrixWorld(true);
        const F = worm.place(d, comingFrame, 21.6, 0); top.copy(d.position); d.position.lerpVectors(f.p0, top, ease(k)); d.position.y += Math.sin(k * Math.PI) * 3.5; d.leap?.(k); d.tick?.(G.clock);
        if (f.t > 1.3) { save.walked = true; save.walking = false; keep(); thumper.visible = false; bodyOf(comingFrame).on = false; start(0, { x: coming.x, z: coming.z, head: coming.head }); return; }
      }
    }
    if (f.step !== "leap") place(walking);
    const under = f.step === "coming" || f.step === "missed" || f.step === "leap";
    worm.group.visible = under; bodyOf(comingFrame).on = under; if (under) worm.update(comingFrame, f.step === "leap" ? 0.5 : 0.35);
    stage.footCamera(dt, drivee().position, under ? coming : null, f.step === "leap" ? 9 : 2.5, f.step === "plant" || f.step === "listen");
  }

  // ---------- the rides ----------
  let cpState = null, told = null;
  function start(cp = 0, from) {
    const n = G.n, data = RIDES[n], here = G.state === "verse"; panel(); skip.hidden = true; line(); fade(false); hush();
    G.state = "ride"; G.paused = false; G.song = null; song(); storm = here ? 0 : (stormNow = world.storm = 0);
    ride.glances = n !== 2 && n !== 4; // no looking back between rocks or in the storm
    if (!here) { // after a loss, or straight off the crest. From a verse you are already riding, so nothing moves
      clearThings(); mood(data.mood, from ? 4 : 0);
      const at = from || cpState?.[n]?.[cp] || { x: data.at[0], z: data.at[1], head: undefined };
      ride.reset({ x: at.x, z: at.z, ...(at.head === undefined ? {} : { head: at.head }), crew: [...save.alive], raiders: 0, glance: ride.glances });
    }
    ride.auto = false; ride.input.steer = 0; ride.input.drift = false; stage.ride(here || !!from);
    Object.assign(G, { retry: false, stale: input.hold, i: cp, beat: null, wait: 0, clock: 0, dist: 0, last: [ride.X[0], ride.Z[0]], raidersLeft: 0, lost: null, lostT: 0, note: "", noteT: 0, end: 0, landed: false });
    if (n === 5) buildShip(here ? 560 : 380);
    keep();
  }
  // ride 1: the ship itself, far off to the north, always as far away
  function followOmen(dt) {
    if (!omen) return; const u = omen.userData; u.y += (height(ride.X[0], ride.Z[0]) - u.y) * Math.min(1, dt * 0.25);
    omen.position.set(ride.X[0] + Math.sin(u.dir) * u.far, u.y + 14, ride.Z[0] + Math.cos(u.dir) * u.far); omen.tick?.(G.T);
  }
  function begin(b) {
    G.retry = false; G.beat = b; const f = { used: new Set(), t: 0, on: 0 }; G.f = f;
    if (b.cp) { save.cp = G.i; keep(); cpState ||= {}; (cpState[G.n] ||= {})[G.i] = { x: ride.X[0], z: ride.Z[0], head: ride.head }; }
    if (b.storm !== undefined) storm = b.storm;
    if (b.raiders) { G.raidersLeft = b.raiders; ride.spawnRaiders?.(b.raiders); hit("sign"); }
    if (b.pass) buildPass(b.pass);
    if (b.rival) { rivalOn = true; ride.startRival?.({ side: b.rival }); second(); hit("sign"); }
    if (b.norival) { rivalOn = false; ride.leaveRival(); }
    if (b.ship && !ship) buildShip();
    if (b.turn) { f.target = ride.head - b.turn; seeShip(f.target); }
    if (b.leg) {
      f.target = ride.head - b.leg; f.off = 0; f.beat = 0;
      if (b.wall) { const h = ride.head, x = ride.X[0] + Math.sin(h) * 190, z = ride.Z[0] + Math.cos(h) * 190; for (let k = -3; k <= 1; k++) { const o = k * 24 * Math.sign(b.leg); addRock(x - Math.cos(h) * o, z + Math.sin(h) * o, 15, 44 + (k + 3) * 9 % 26, k + 9); } }
    }
  }
  const mark = () => { save.cp = G.i; keep(); cpState ||= {}; (cpState[G.n] ||= {})[G.i] = { x: ride.X[0], z: ride.Z[0], head: ride.head }; };
  const done = () => { line(); G.beat = null; G.i++; G.wait = 0; if (RIDES[G.n].beats[G.i]?.cp) mark(); }; // what is done stays done
  function lose(why) {
    if (G.state !== "ride" || G.lost) return;
    G.lost = why; G.lostT = 0; line(LOSS[why]); if (pass && G.beat?.until === "pass") { G.tries ||= {}; G.tries[G.i] = (G.tries[G.i] || 0) + 1; }
  }
  const bearing = (x, z) => wrap(Math.atan2(x - ride.X[0], z - ride.Z[0]) - ride.head); // positive is to the left

  function updateRide(dt) {
    const data = RIDES[G.n], I = ride.input;
    I.steer = G.lost || G.end ? 0 : input.steer; G.stale &&= input.hold; I.drift = !G.lost && !G.end && !G.stale && input.hold;
    pick(); for (let k = Math.ceil(dt * 120), i = 0; i < k; i++) ride.step(dt / k);
    const moved = Math.hypot(ride.X[0] - G.last[0], ride.Z[0] - G.last[1]); if (moved < 20) G.dist += moved; G.last = [ride.X[0], ride.Z[0]]; // a jump is a reset, not travel
    status(); if (G.lost || G.end) pointer(); G.clock += dt; G.noteT -= dt; tidy(dt); followOmen(dt);
    if (G.lost) { G.lostT += dt; if (G.lostT > 1.4) fade(true, LOSS[G.lost]); if (G.lostT > 2.8) { const why = G.lost; start(save.cp); G.retry = true; G.lastLoss = why; fade(false); } return; }
    if (!G.end && G.n === 5 && cables.length && cables.every(q => q.cut)) G.end = 0.001; // came back to a save made while it was falling
    if (G.end) { thumb(); return updateFall(dt); }

    let text = ""; cue = "";
    if (G.song !== null) text = carryOn(dt);
    else if (!G.beat) {
      const b = data.beats[G.i];
      if (!b) return G.n === 5 ? undefined : onward();
      G.wait += dt; if (G.wait >= (G.retry ? Math.min(2.5, b.after || 0) : b.after || 0)) begin(b);
    }
    const b = G.beat, f = G.f;
    if (b) {
      f.t += dt; const u = b.until;
      if (b.say) {
        if (b.say === "north") text = facing(0.5) ? say(I.drift ? "letgo" : "northon") : say("north", sideName(-wrap(f.target - ride.head)));
        else if (b.say === "hard") text = say("hard", sideName(-wrap(f.target - ride.head)));
        else if (b.say === "rock") text = guide(I, dt);
        else if (b.say === "beside") text = f.t < 5 ? say("beside") : "";
        else if (b.say === "ship") text = f.t < 9 || !cables.some(c => c.cut) ? say("ship") : "";
        else if (b.say === "drum") { const e = -wrap(f.target - ride.head); text = Math.abs(e) < 0.25 ? say("drumon") : say("drum", sideName(e)); }
        else text = say(b.say);
        if ((b.say === "steer" || b.say === "shout" || b.say === "lean") && learned.has(b.say) && f.t > 6 && f.t < 14) text = "";
      }
      if (!u) done();
      else if (u === "steer") { if (Math.abs(I.steer) > 0.4) { f.on += dt; f.used.add(Math.sign(I.steer)); } if (f.used.size > 1 || f.on > 2.5) { learned.add("steer"); done(); } }
      else if (u === "north") { if (f.t > 40 && !I.drift && facing(0.45)) done(); }
      else if (u === "raiders") { if (b.limit && f.t > b.limit) lose("reached"); else if (G.raidersLeft <= 0) done(); }
      else if (u === "pass") {
        const p = pass, near = q => Math.hypot(q.x - ride.X[0], q.z - ride.Z[0]);
        if (near(p.entry) < 45) p.inside = true;
        let at = 0; p.path.forEach((q, i) => { if (near(q) < near(p.path[at])) at = i; }); p.at = at;
        if (p.inside && at >= p.path.length - 2) done(); // out from between the last rocks
        else if (G.dist - p.start > p.len * 1.5 + 60) lose("missed");
      }
      else if (u === "dodge") { if (b.limit && f.t > b.limit) done(); }
      else if (u === "leg") {
        const err = wrap(f.target - ride.head), side = Math.abs(err) < 0.25 ? 0 : -Math.sign(err);
        f.beat -= dt; if (f.beat <= 0) { f.beat = side ? (b.wall ? 0.42 : 0.7) : 1.1; drum(side); hit("drum", { side }); }
        if (side) { f.on = 0; f.off += dt; } else f.on += dt;
        if (b.wall && f.t > b.within) { if (Math.abs(err) > 0.6) lose("storm"); else done(); }
        else if (f.on > (b.wall ? 0.6 : 2.2)) done(); else if (!b.wall && f.off > b.within) lose("storm");
      }
      else if (u === "cables") {
        const left = cables.filter(c => !c.cut).length;
        if (4 - left >= b.n) done();
        else if (ship) { const d = Math.hypot(ship.position.x - ride.X[0], ship.position.z - ride.Z[0]), a = bearing(ship.position.x, ship.position.z); if (d > 190 && Math.abs(a) > 1.2) text = say("turnback", sideName(-a)); else if (b.n === 4 && !text) text = say("cut3"); }
      }
    }
    // things that outrank the lesson
    if (ride.rival?.charge > 0 || G.chargeT > 0) { text = say("charge", sideName(G.chargeSide)); G.chargeT -= dt; }
    if (G.noteT > 0) text = G.note;
    if (I.drift && (ride.danger !== undefined ? ride.danger > 0.72 : ride.held > 2.9)) text = say("letgo");
    if (!G.lost) line(text);
    const lesson = text && b && G.song === null ? b.say : ""; thumb(UI.drift, cue && text ? cue : lesson === "lean" ? (I.steer ? "drift" : "steer") : lesson === "steer" || lesson === "shout" ? lesson : "");
    drawSecond(dt); show(target());
  }
  // between the rocks: which way, then shout, then drift, each said when it is time to do it
  let cue = "";
  function guide(I, dt) {
    const p = pass; if (!p) return ""; const s = p.at * p.step, side = sideName(p.side), left = Math.abs(wrap(p.exit.h - ride.head)), held = ride.hook > 0 || ride.hookIn > 0;
    if (I.drift && s > p.bend - 45) p.drifted += dt;
    if (s < p.bend - 25) {
      if (I.drift) return say("wait"); // turning now would only take you into the wall
      if (s > p.bend - 80 && !held) { cue = "shout"; return say("brace"); }
      return say("rock", side);
    }
    if (left < 0.2 || s > p.end + 6) return I.drift ? say("letgo") : say("through");
    cue = "drift"; if (I.drift && ride.dir !== p.side) { cue = "steer"; return say("other_way", side); } return I.drift ? say("round") : say("bend", side);
  }
  // what went wrong between the rocks, so the next try is a better one
  const rockLoss = () => { const p = pass; return !p || G.beat?.until !== "pass" ? "crash" : p.at * p.step < p.bend - 15 ? "early" : p.drifted < 0.5 ? "wide" : "crash"; };
  function status() {
    if (G.end) return hud(); // nothing over the picture while the ship comes down
    const beats = RIDES[G.n].beats, N = beats.length, left = G.raidersLeft;
    hud({ crew: ride.alive.map(Boolean), goal: G.song !== null ? "" : left > 0 && G.beat?.raiders ? UI.raidersLeft(left) : GOALS[G.n], ropes: G.n === 5 && cables.length ? cables.map(c => c.cut).sort((a, b) => b - a) : null,
      along: G.end ? 1 : G.song !== null ? 0 : +(clamp((G.i + (G.beat ? 0.5 : 0)) / (N - 0.5), 0, 1)).toFixed(3), knots: beats.map((b, i) => b.cp && i ? +(i / (N - 0.5)).toFixed(3) : 0).filter(Boolean) });
  }
  // the thing to head for just now, or nothing
  const spotAt = v();
  function target() {
    const b = G.beat, u = b?.until; if (!b || G.lost || G.end || ride.over > 0) return null;
    const ahead = (dir, d, up) => spotAt.set(ride.X[0] + Math.sin(dir) * d, ride.C0y + up, ride.Z[0] + Math.cos(dir) * d);
    if (u === "north") return omen ? spotAt.copy(omen.position).setY(omen.position.y + 118) : null;
    if (u === "leg") return ahead(G.f.target, 42, 9);
    if (u === "pass" && pass) { const p = pass.inside ? wayOn(54) : pass.entry; return spotAt.set(p.x, height(p.x, p.z) + (pass.inside ? 10 : 16), p.z); } // it leads you round
    if (u === "cables") return ride.seek && spotAt.copy(ride.seek).setY(ride.seek.y + 15);
    return null;
  }
  // the cable to go for: the nearest, and it stays that one unless another is a good deal nearer, so the mark doesn't jump about
  const lane = {}, wayOn = far => pass.path[Math.min(pass.path.length - 1, pass.at + Math.round(far / pass.step))];
  function pick() { let best = null, d = 1e9; ride.narrows = !!pass && G.beat?.until === "pass"; ride.lane = ride.narrows && pass.inside ? Object.assign(lane, wayOn(40), { side: pass.side, out: Math.abs(wrap(pass.exit.h - ride.head)) < 0.2 || pass.at * pass.step > pass.end }) : null;
    if (ride.narrows && pass.inside && (G.tries?.[G.i] || 0) >= 2) { ride.seek = wayOn(42); return; } // twice lost here: the worm answers the hands more tightly
    if (!G.lost && !G.end) for (const c of cables) if (!c.cut) { const e = Math.hypot(c.b.x - ride.X[0], c.b.z - ride.Z[0]) - (c.b === ride.seek ? 30 : 0); if (e < d) { d = e; best = c.b; } } ride.seek = best; }
  const eye = v();
  function show(p) {
    if (!p) return pointer(); const w = $("#stage").clientWidth, h = $("#stage").clientHeight, m = 44; cam.updateMatrixWorld(); eye.copy(p).applyMatrix4(cam.matrixWorldInverse); const back = eye.z > -1;
    eye.applyMatrix4(cam.projectionMatrix); let x = eye.x, y = eye.y; if (back) { x = -x; y = -Math.abs(y) - 1; }
    const over = Math.max(Math.abs(x) / (1 - 2 * m / w), Math.abs(y) / (1 - 2 * m / h)), edge = back || over > 1; if (edge && over > 0) { x /= over; y /= over; }
    const far = Math.hypot(p.x - ride.X[0], p.z - ride.Z[0]); pointer({ far: G.beat?.until === "leg" || far < 60 ? "" : Math.round(far / 10) * 10 + " m", x: (x + 1) / 2 * w, y: Math.max(edge && !touch() ? m : 92, Math.min(touch() && Math.abs(x) * w / 2 > w / 2 - 250 ? h - (edge ? 190 : 215) : h, (1 - y) / 2 * h)), edge, turn: Math.atan2(-y * h, x * w) });
  }
  function drawSecond(dt = 1 / 60) {
    if (ship) { ship.tick?.(G.T); for (const c of cables) { c.node?.getWorldPosition(c.a); c.mesh?.set?.(c.a, c.b, c.cut, dt); } }
    if (held?.pose) {
      const F = { p: v(), t: v(), u: v(), b: v() };
      held.under = [0, 11, 22, 36, 50, 66, 84, 104].map(s => { ride.frame(s, F); return { x: F.p.x, z: F.p.z }; }); ride.frame(21.6, F); held.top = F.p.y + R;
      held.pose(G.T, 1 - ease((G.end - 1.1) / 1.9));
      for (const q of held.slings) { held.frame(q.s, F); q.node?.getWorldPosition(q.a); if (!q.cut) q.b.copy(F.p).addScaledVector(F.u, R * 0.8); if (G.end > 1.1 && !q.cut) { q.cut = true; ship?.snap?.(q.rig); } q.mesh?.set?.(q.a, q.b, q.cut, dt); }
      ride.avoid.length = ride.hung.length = 0; if (!G.end) for (let s = 0; s < worm.length - 30; s += 7) { held.frame(s, F); const o = { x: F.p.x, y: F.p.y, z: F.p.z, r: R }; ride.hung.push(o); if (F.p.y - height(F.p.x, F.p.z) < 12) ride.avoid.push(o); }
    }
    if (held) { const w = second(); w.group.visible = true; for (const m of w.group.children) if (m.isMesh) m.castShadow = world.rich; w.update(held.frame, 0.1, 21); if (held.body) held.body.on = held.sink < 20; return; }
    const r = ride.rival; if (!r) { if (other) hideSecond(); return; }
    const w = second(); w.group.visible = true; for (const m of w.group.children) if (m.isMesh) m.castShadow = true; w.update(r.frame, r.charge ? 0.6 : 0.35, 21); const b = bodyOf(r.frame); if (b) b.on = true;
    otherRider.visible = true; w.place(otherRider, r.frame, 21.6, 0); otherRider.live?.(G.T); otherRider.tick?.(G.T);
  }

  // ---------- what the Ride tells us ----------
  const facing = a => Math.abs(wrap(G.f.target - ride.head)) < a;
  const live = () => G.state === "ride" && !G.lost && !G.end;
  const met = u => live() && G.beat?.until === u;
  const listen = (name, fn) => ride.on(name, d => { if (G.state === "ride" || G.state === "foot") hit(name, d); if (live()) fn?.(d || {}); });
  listen("shout", () => { learned.add("shout"); if (met("shout")) done(); });
  listen("hooked"); listen("drift"); listen("throw");
  listen("release", ({ held: h = 1, quality }) => { if (h >= 0.7 && met("lean")) { learned.add("lean"); done(); } else if (h >= 0.7 && met("north") && facing(0.6)) done(); else if (h < 0.7 && (met("lean") || met("north"))) { G.note = say("longer"); G.noteT = 1.8; } });
  listen("raider", () => { G.raidersLeft--; });
  listen("reached", () => lose("reached"));
  listen("lost", ({ kind, i }) => {
    if (kind === "prophet" || kind === "child") return lose(kind);
    if (kind === "crew") { const k = save.alive[i] ? i : save.alive.indexOf(true); if (k >= 0) save.alive[k] = false; keep(); G.note = GONE; G.noteT = 3.5; }
  });
  listen("slipping", ({ kind }) => { G.note = SLIPPING[kind]; G.noteT = 1.6; });
  listen("overheld", () => lose("overheld"));
  listen("graze"); listen("crash", () => lose(rockLoss()));
  listen("charge", ({ side = 1 }) => { G.chargeSide = side; G.chargeT = 2; });
  listen("struck", () => lose("struck"));
  listen("dodged", () => { G.chargeT = 0; if (met("dodge")) done(); });
  listen("cable", ({ i }) => {
    const c = cables[i]; if (!c) return; c.cut = true; save.cuts[i] = true; keep(); ship?.snap?.(c.rig);
    G.note = say("cut"); G.noteT = 2.5; if (cables.every(q => q.cut)) { G.end = 0.001; line(); hit("sign"); }
  });

  // ---------- the ending ----------
  function updateFall(dt) {
    G.end += dt; line(); ride.input.drift = false;
    const k = clamp((G.end - 0.8) / 4.8, 0, 1); ship?.fall?.(k, 1 - Math.exp(-Math.max(0, G.end - 5.6) * 1.1)); if (held) held.sink = 26 * ease((G.end - 4) / 6);
    if (held && G.end > 5 && G.end < 9) for (let i = 0; i < 6; i++) { const x = held.at.x + (Math.random() - 0.5) * 80, z = held.at.z + (Math.random() - 0.5) * 80; world.puff(x, height(x, z) + 2, z, (Math.random() - 0.5) * 10, 5 + Math.random() * 8, (Math.random() - 0.5) * 10, 8, 3, 0.4); }
    if (ship && G.end > 5.3 && !G.landed) {
      G.landed = true; hit("crash"); const c = ship.position;
      for (let i = 0; i < 150; i++) { const a = Math.random() * 6.283, r = 12 + Math.random() * 60, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, out = 10 + Math.random() * 26; world.puff(x, height(x, z) + 2, z, Math.cos(a) * out, 4 + Math.random() * 22, Math.sin(a) * out, 9 + Math.random() * 13, 3.5 + Math.random() * 3, 0.55); }
    }
    drawSecond(dt);
    if (G.end > 10.5) fade(true); if (G.end > 12) quiet();
  }
  const scenery = new THREE.Group(); scene.add(scenery);
  const kid = child(), them = prophet(); let mates = [];
  function quiet() {
    G.state = "quiet"; G.clock = 0; clearThings(); mood("dusk"); line(); panel(); fade(false); hush();
    scenery.clear(); const o = stage.crest, d = drivee(), side = stage.side, away = stage.away;
    const put = (p, r, f, turn) => { const q = v(o.x, 0, o.z).addScaledVector(side, r).addScaledVector(away, f); q.y = height(q.x, q.z) - 0.05; p.position.copy(q); p.rotation.set(0, Math.atan2(away.x, away.z) + turn, 0); p.visible = true; };
    put(d, -0.75, 0, 0.12); d.walk?.(0, 0);
    put(kid, 0.55, 0.15, 0); put(them, 2.6, 3.6, 0.35); scenery.add(kid, them);
    mates = save.alive.map((a, i) => { if (!a) return null; const m = (quiet.crew ||= [])[i] ||= crew(i); put(m, -2.6 - i * 1.3, 0.5 - i * 0.7, 0.2); scenery.add(m); m.live?.(i * 1.7, { stand: true }); return m; }).filter(Boolean);
    stage.quiet(); quiet.asked = false; G.drumT = 0;
  }
  function updateQuiet(dt) {
    G.clock += dt; const t = G.clock, drumming = t < 7, d0 = drivee();
    for (const p of [kid, them, drivee(), ...mates]) { p.wind?.set(WIND.x * 0.9, 0, WIND.y * 0.9).applyQuaternion(p.quaternion.clone().invert()); p.tick?.(calm ? 1 : t); }
    if (!calm) { them.live?.(t); mates.forEach((m, i) => m.live?.(t + i * 1.7, { stand: true })); d0.walk?.(0, t); }
    if (drumming) { kid.drum?.(t); const n = Math.floor((t - 0.275) / 0.55); if (n !== G.drumT && t > 0.8) { G.drumT = n; hit("thump", { small: true }); } } // one beat as each hand comes down
    const k = ease((t - 7.5) / 1.6), front = Math.atan2(stage.away.x, stage.away.z), d = drivee(), to = stage.side.clone().negate().addScaledVector(stage.away, -0.75);
    kid.rotation.y = front + wrap(Math.atan2(to.x, to.z) - front) * k; // turns to the driver, and looks up
    if (k > 0) { kid.updateMatrixWorld(true); kid.face?.(k, kid.worldToLocal(d.position.clone().add(v(0, 1.62, 0)))); }
    if (G.state === "quiet" && t > 10 && !quiet.asked) { quiet.asked = true; ask(); }
  }
  function ask() {
    const box = el("input", { id: "name", type: "text", autocomplete: "off", spellcheck: false, dir: "auto", required: true }); box.dataset.focus = ""; box.autocapitalize = "words"; box.onblur = () => scrollTo(0, 0); box.enterKeyHint = "done";
    const web = cloth({ done: 6 }); box.oninput = () => { const c = [...box.value]; if (c.length > 24) box.value = c.slice(0, 24).join(""); ok.disabled = !box.value.trim(); web.fill(Math.min(6, [...box.value.trim()].length)); };
    const ok = el("button", { type: "submit", className: "btn main", textContent: UI.mine, disabled: true });
    const form = el("form", { onsubmit: e => { e.preventDefault(); const n = box.value.trim().replace(/\s+/g, " "); if (n) finish(n); } }, el("label", { htmlFor: "name", textContent: UI.yourName }), box, ok);
    panel("ask", el("h2", { className: "asks", textContent: UI.asks }), form, web);
  }
  function finish(name) {
    G.state = "last"; hit("name", { name }); hit("verse", { last: true });
    Object.assign(save, { ride: 0, cp: 0, cuts: [], name, done: true, walking: false });
    const n = save.alive.filter(Boolean).length; save.alive = [true, true, true]; keep();
    panel("verse last", verse(LAST(name)), el("div", { className: "row" }, button(UI.quit, () => cut(() => { scenery.clear(); title(); }), "main"), el("p", { className: "goal", textContent: CREW_END[n] })), cloth({ done: 6, known: true }));
  }

  // ---------- pause ----------
  const playing = () => G.state === "ride" || G.state === "foot" || G.state === "quiet";
  function pause() {
    if (G.paused || !playing() || G.state === "quiet") return;
    G.paused = true; drop(); if (started) sound.stop?.();
    const snd = button(save.sound ? UI.soundOn : UI.soundOff, () => { save.sound = !save.sound; keep(); snd.textContent = save.sound ? UI.soundOn : UI.soundOff; });
    panel("pause", el("h2", { textContent: UI.paused }), el("div", { className: "stack" },
      button(UI.resume, resume, "main"),
      button(UI.restart, () => { G.paused = false; rejoin(); if (G.state === "foot") walk(); else { save.cp = 0; save.cuts = []; cpState = null; start(0); } }),
      snd, button(UI.quit, () => { G.paused = false; skip.hidden = true; thumper.visible = false; bodyOf(comingFrame).on = false; rejoin(); title(); })));
  }
  const rejoin = () => { if (started) { started = false; wake(); } };
  function resume() { if (!G.paused) return; G.paused = false; panel(); rejoin(); }
  const drop = () => { input.steer = 0; input.hold = false; input.pressed = false; };

  function update(dt) {
    G.T += dt;
    if (G.paused) return;
    if (G.state === "foot") updateFoot(dt);
    else if (G.state === "ride") updateRide(dt);
    else if (G.state === "quiet" || G.state === "ask" || G.state === "last") updateQuiet(dt);
    else if (G.state !== "extras") for (let k = Math.ceil(dt * 120), i = 0; i < k; i++) ride.step(dt / k);
    if (G.state !== "ride") { hud(); pointer(); }
    input.pressed = false;
    // where the desert should be and how thick the air is
    stormNow += clamp(storm - stormNow, -dt * 0.25, dt * 0.25); world.storm = stormNow;
    const rb = rideBody(); if (rb) rb.on = G.state === "ride" || G.state === "title" || G.state === "verse";
    if (started) sound.set?.({ ride: G.n + 1, mode: G.state === "ride" && G.song !== null && !["", "goal"].includes(G.sung) ? "song" : G.state === "title" || G.state === "extras" ? "title" : G.state === "foot" ? "foot" : G.state === "ride" ? (G.end ? "end" : "ride") : G.state === "verse" || G.state === "last" ? "song" : "end",
      threat: G.state === "ride" && (G.raidersLeft > 0 || ride.rival || ship) ? 1 : G.state === "foot" && foot.step === "coming" ? 1 : 0,
      lean: clamp((ride.lean || 0) / 1.3, 0, 1), danger: clamp(ride.danger ?? (ride.held - 1.5) / 2.7, 0, 1), speed: G.state === "ride" ? clamp((ride.speed || 0) / 40, 0, 1) : 0, storm: stormNow, wide: clamp(ride.wide || 0, 0, 1), crew: G.state === "ride" ? ride.alive.filter(Boolean).length / Math.max(1, ride.alive.length) : 0 });
  }

  // every thing a ride can bring in, stood in the desert at once for main.js to draw, then taken away again
  async function warm(draw) {
    G.T ||= 0; G.end ||= 0; // nothing has run yet, and the hanging worm moves by the clock
    backdrop(RIDES[0].mood, RIDES[0].at); scenery.add(kid, them); [0, 1, 2].forEach(i => scenery.add((quiet.crew ||= [])[i] ||= crew(i)));
    try { buildShip(); drawSecond(0); seeShip(ride.head, 900); addRock(ride.X[0] + 60, ride.Z[0], 14, 40, 3); await draw(); }
    finally { scenery.clear(); clearThings(); }
  }

  // ?ride=3 opens at the third ride
  function boot() {
    const n = parseInt(params.get("ride"), 10);
    if (n >= 1 && n <= 6) { save.walking = n === 1 && !save.walked; if (save.ride !== n - 1) { save.ride = n - 1; save.cp = 0; save.cuts = []; } G.n = n - 1; sing(n - 1); }
    else title();
  }
  Object.assign(G, { warm, boot, update, pause, resume, drop, wake, input, save, sound, title, sing, start, walk, lose, quiet, foot, coming });
  return Object.defineProperties(G, {
    pass: { get: () => pass }, ship: { get: () => ship }, cables: { get: () => cables },
    inPlay: { get: () => !G.paused && (G.state === "ride" || G.state === "foot") }
  });
}
