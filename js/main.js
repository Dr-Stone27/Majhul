// The renderer, the camera, the hands on the controls. The story is in game.js.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildWorld, height, WIND } from "./world.js";
import { Worm } from "./worm.js";
import { driver, prophet, raider, child, loadPeople } from "./people.js";
import { loadProps } from "./props.js";
import { Ride } from "./ride.js";
import { createGame } from "./game.js";
import { UI } from "./words.js";
import { $, touch, hands as follow, edges } from "./ui.js";
import { level, choose, remember, LIMIT } from "./level.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, v = (x, y, z) => new THREE.Vector3(x, y, z);
let renderer; const lite = choose().lite;
try { renderer = new THREE.WebGLRenderer({ canvas: $("#c"), antialias: true }); } catch (e) { $("#load").textContent = "This browser can't show 3D. Try Chrome, Safari or Firefox with graphics acceleration on."; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
await Promise.all([Worm.load(), loadPeople(), loadProps()]).catch(e => { $("#load").textContent = "The desert didn't load. Reload the page."; throw e; });
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.1, 6000), world = buildWorld(scene), worm = new Worm(scene, { swell: world.swellUniforms });

// the stage: the highest sharp crest near the start, seen along its edge
let O = { h: -1 }; for (let x = -700; x < 700; x += 7) for (let z = -700; z < 700; z += 7) { const h = height(x, z); if (h > O.h && h > height(x + WIND.x * 6, z + WIND.y * 6) + 1.6 && h > height(x - WIND.x * 6, z - WIND.y * 6)) O = { h, x, z }; }
for (let k = 0; k < 60; k++) { const s = (k - 30) * 0.2, x = O.x + WIND.x * s, z = O.z + WIND.y * s, h = height(x, z); if (h > O.h) O = { h, x, z }; }
const side = v(WIND.x, 0, WIND.y), away = v(WIND.y, 0, -WIND.x), at = (r, d) => { const p = v(O.x, 0, O.z).addScaledVector(side, r).addScaledVector(away, d); p.y = height(p.x, p.z); return p; };
const face = d => Math.atan2(d.x, d.z);

// ---------- the cast on the crest, for Extras ----------
const cast = new THREE.Group(); cast.visible = false; scene.add(cast);
const drv = driver(); scene.add(drv);
const P = { driver: drv, prophet: prophet(), raider: raider(), child: child() };
const spots = { driver: [-4.6, 1.2, 0.12, true], prophet: [-1.3, 2.4, 0.12], child: [-2.65, 1.5, 0.3], raider: [0.55, 1.6, -0.45] };
function stageCast() { for (const [k, [r, d, turn, back]] of Object.entries(spots)) { const p = P[k]; if (k !== "driver") cast.add(p); p.position.copy(at(r, d)); p.position.y -= 0.06; p.rotation.set(0, face(back ? away : away.clone().negate()) + turn, 0); p.visible = true; p.userData.body?.rotation.set(0, 0, 0); } drv.rest?.(); }
const base = at(-25, 106), wd = away.clone().multiplyScalar(-0.62).addScaledVector(side, 0.78).normalize(), wb = v(0, 1, 0).cross(wd).normalize();
const arc = [[29, 23], [20, 32], [7, 35], [-5, 29], [-11, 14], [-13, -8], [-14, -50], [-14, -122]].map(([a, y]) => base.clone().addScaledVector(wd, a).add(v(0, y, 0))), pts = new THREE.CatmullRomCurve3(arc, false, "centripetal").getSpacedPoints(180);
let T = 0;
const breach = (s, o) => { const i = Math.min(179, Math.floor(s)), f = s - i, k = Math.max(0, 1 - s / 85); o.p.lerpVectors(pts[i], pts[i + 1], f); if (!calm) { o.p.addScaledVector(wb, Math.sin(T * 0.5 - s * 0.03) * 2.4 * k * k); o.p.y += Math.sin(T * 0.7) * 0.7 * k; } o.t.subVectors(pts[Math.max(0, i - 1)], pts[Math.min(180, i + 2)]).normalize(); o.b.copy(wb); o.u.crossVectors(o.t, o.b).normalize(); return o; };

const ride = new Ride(scene, world, worm, drv); ride.calm = calm;
const ctl = new OrbitControls(cam, renderer.domElement); Object.assign(ctl, { enableDamping: true, dampingFactor: 0.08, enablePan: false, maxPolarAngle: 1.62, minDistance: 1.6, maxDistance: 160, enabled: false });
const views = {
  all: () => ({ t: at(-1.6, 6).setY(O.h + 1.15), p: at(-3.4, -8.6).setY(O.h + 0.95) }),
  driver: () => { const b = P.driver.position; return { t: b.clone().add(v(0, 1.0, 0)), p: b.clone().addScaledVector(away, -3.7).addScaledVector(side, -1.1).add(v(0, 1.45, 0)) }; },
  prophet: () => one("prophet", 1.0, 3.9, 0.9), raider: () => one("raider", 0.95, 3.7, -0.8), child: () => one("child", 0.66, 2.7, 0.7),
  worm: () => ({ t: base.clone().add(v(0, 19, 0)).addScaledVector(side, 9), p: at(9, 4).add(v(0, 4, 0)) })
};
function one(k, h, d, s) { const b = P[k].position; return { t: b.clone().add(v(0, h, 0)), p: b.clone().addScaledVector(away, -d).addScaledVector(side, s).add(v(0, h + 0.25, 0)) }; }

let shot = "ride", fly = null, camT = 0, titleY = 0, endShot = null;
const look = v(0, 0, 0), dummy = new THREE.PerspectiveCamera();
const fov = f => { cam.up.set(0, 1, 0); if (cam.fov !== f) { cam.fov = f; cam.updateProjectionMatrix(); } };
// words sit on the left of the screen, so the picture's centre moves over to leave them room
let cover = 0, raise = 0;
function frameOffset(dt) {
  const p = $("#panel"), w = W, h = H, k = p.className, solid = !p.hidden && k === "extras", want = upright.matches ? 0 : p.hidden || k === "pause" ? ($("#song").classList.contains("on") ? 0.16 * w : 0) : solid ? p.getBoundingClientRect().width : k === "ask" ? 0 : 0.34 * w;
  cover = solid || shot === "cast" ? want : cover + (want - cover) * Math.min(1, dt * 1.8);
  const up = p.hidden && $("#song").classList.contains("on") ? 0.055 * h : !p.hidden && k === "title" ? 0.03 * h : 0; raise += (up - raise) * Math.min(1, dt * 1.8);
  if (cover > 1 || raise > 1) cam.setViewOffset(w, h, -cover / 2, raise, w, h); else cam.clearViewOffset();
}
// one shot glides into the next: the new camera is mixed in over the old one, both moving with the driver
let mix = null; const focus = v(0, 0, 0);
function glide() { mix = calm ? null : { off: cam.position.clone().sub(focus), q: cam.quaternion.clone(), fov: cam.fov, k: 0 }; }
function mixIn(dt) {
  if (!mix) return; mix.k += dt / 2.4; if (mix.k >= 1) { mix = null; return; }
  const e = mix.k * mix.k * (3 - 2 * mix.k), p = cam.position.clone(), q = cam.quaternion.clone(); cam.position.copy(focus).add(mix.off).lerp(p, e); cam.quaternion.copy(mix.q).slerp(q, e);
  cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + (world.swell?.(cam.position.x, cam.position.z) || 0) + 1.2); cam.fov = mix.fov + (cam.fov - mix.fov) * e; cam.updateProjectionMatrix();
}
const fill = new THREE.DirectionalLight("#c9c4d6", 0); scene.add(fill, fill.target); // sky light on the faces, last scene only
const stage = {
  crest: O, side, away, driver: drv,
  ride(soft) { if (soft) glide(); else mix = null; shot = "ride"; fill.intensity = 0; cast.visible = false; ctl.enabled = false; ride.group.visible = true; worm.group.visible = true; drv.visible = true; drv.userData.body?.rotation.set(0, 0, 0); ride.camSet = false; if (!soft) world.clearDust(); world.setShadow(70); camT = 0; },
  cast() { shot = "cast"; fill.intensity = 0; cast.visible = true; ride.group.visible = false; worm.group.visible = true; ctl.enabled = true; world.clearDust(); world.setShadow(26); fov(38); stageCast(); this.view("all", true); },
  view(id, now) { const a = views[id](); a.p.y = Math.max(a.p.y, height(a.p.x, a.p.z) + 0.4); if (now || calm) { cam.position.copy(a.p); ctl.target.copy(a.t); fly = null; } else fly = { ...a, p0: cam.position.clone(), t0: ctl.target.clone(), k: 0 }; },
  foot() { shot = "foot"; fill.intensity = 0; cast.visible = false; ctl.enabled = false; ride.group.visible = false; worm.group.visible = false; world.clearDust(); world.setShadow(30); fov(46); camT = 0; },
  // behind the driver, facing where the worm comes from, with room on the side it will pass
  footCamera(dt, d, under, rate = 2.5, beside) {
    if (beside) { // round to the side, low, to see the stake go in and strike
      const p = d.clone().addScaledVector(away, -2.3).addScaledVector(side, -4.4).add(v(0, 1.35, 0)), t = d.clone().addScaledVector(away, 1.1).add(v(0, 0.72, 0)), g = camT++ ? 1 - Math.exp(-dt * 1.8) : 1;
      p.y = Math.max(p.y, height(p.x, p.z) + 0.8); cam.position.lerp(p, g); look.lerp(t, g); cam.lookAt(look); return;
    }
    const f = under ? v(-Math.sin(under.head), 0, -Math.cos(under.head)) : away, r = under ? v(Math.cos(under.head), 0, -Math.sin(under.head)) : side;
    const p = d.clone().addScaledVector(f, under ? -11 : -7.5).addScaledVector(r, under ? 2.5 : -3.4).add(v(0, under ? 5 : 3.1, 0));
    const t = d.clone().addScaledVector(f, under ? 10 : 9).addScaledVector(r, under ? -4.5 : 0).add(v(0, under ? 0.3 : 0.8, 0));
    p.y = Math.max(p.y, height(p.x, p.z) + 1);
    const g = camT++ ? 1 - Math.exp(-dt * rate) : 1; cam.position.lerp(p, g); look.lerp(t, g); cam.lookAt(look);
  },
  quiet() { shot = "quiet"; fill.intensity = 1.5; fill.target.position.copy(O); fill.position.copy(O).addScaledVector(away, -6).addScaledVector(side, -5).add(v(0, 5, 0)); cast.visible = false; ride.group.visible = false; worm.group.visible = false; ctl.enabled = false; world.clearDust(); world.setShadow(26); fov(40); camT = 0; }
};

const seat = new THREE.Object3D();
let blind = false; // tests can run the game without drawing it
const game = createGame({ scene, world, worm, ride, cam, stage, calm, params: new URLSearchParams(location.search) });

function frame(dt) {
  T += dt; game.update(dt);
  const live = !game.paused; ride.shut = game.state === "title"; // the raw plate stays closed on the title
  if (shot === "ride") {
    const s = game.state;
    if (s === "ride") {
      const f = ride.render(live ? dt : 0, cam);
      // the cables are cut: stand well back and watch the ship come down
      if (game.end) { const h = game.ship?.position || f, p = v(h.x - 190, 0, h.z + 110); p.y = height(p.x, p.z) + 24; const g0 = height(h.x, h.z); for (let k = 0.15; k < 0.95; k += 0.08) p.y = Math.max(p.y, g0 + Math.min(110, (height(h.x + (p.x - h.x) * k, h.z + (p.z - h.z) * k) + 4 - g0) / k)); /* nothing between you and where it lands */ if (!endShot) endShot = cam.position.clone(); endShot.lerp(p, 1 - Math.exp(-dt * 0.9)); cam.position.copy(endShot); look.lerp(v(h.x, h.y + 40, h.z), 1 - Math.exp(-dt * 1.6)); fov(50); const q = game.end - 5.3; if (q > 0 && q < 1.6 && !calm) { const s = (1.6 - q) ** 2 * 0.35; cam.position.y += Math.sin(q * 60) * s; cam.position.x += Math.sin(q * 47) * s; } cam.lookAt(look); world.dustMat.uniforms.see.value = 0; }
      else { endShot = null; look.copy(f); focus.copy(f); mixIn(dt); }
      world.update(live ? dt : 0, cam, f);
    } else {
      // title, verses: the worm going about its day, seen from a way off
      const f = ride.render(dt, dummy).clone(); if (!calm) camT += dt;
      if (s === "title") { // the driver close, the prophet and the rest behind on the same back
        fov(30); const fx = Math.sin(ride.head), fz = Math.cos(ride.head), sway = calm ? 0 : Math.sin(camT * 0.13) * 0.5;
        // it rides on the hide with him: over the back at that spot, clear of any fold or dune between them, whatever the body is doing
        const p = v(f.x + fx * 5.8 + fz * (1.75 + sway), 0, f.z + fz * 5.8 - fx * (1.75 + sway)), solid = (x, z, s) => { worm.place(seat, ride.frame, s); return Math.max(seat.position.y, height(x, z) + (world.swell?.(x, z) || 0)); };
        const under = solid(p.x, p.z, 15.8); let g = Math.max(under + 0.8, f.y + 0.95); for (const k of [0.35, 0.55, 0.75]) g = Math.max(g, f.y + 0.3 + (solid(f.x + (p.x - f.x) * k, f.z + (p.z - f.z) * k, 21.6 - 5.8 * k) + 0.2 - f.y - 0.3) / k);
        titleY = camT > 0.05 ? titleY + (g - f.y - titleY) * Math.min(1, dt * 3) : g - f.y; p.y = Math.max(f.y + titleY, under + 0.45);
        focus.copy(f); fill.intensity = 1.7; fill.target.position.copy(f); fill.position.set(f.x + fx * 6 + fz * 5, f.y + 5, f.z + fz * 6 - fx * 5); cam.position.copy(p); look.set(f.x - fx * 3 - fz * 0.95, f.y + 1.35, f.z - fz * 3 + fx * 0.95); cam.lookAt(look); world.dustMat.uniforms.see.value = 0.35; world.update(dt, cam, f);
      } else {
      fov(36); fill.intensity = 0;
      const a = ride.head + Math.PI * 0.72 + Math.sin(camT * 0.05) * 0.25, p = v(f.x + Math.sin(a) * 52, 0, f.z + Math.cos(a) * 52); p.y = Math.max(height(p.x, p.z) + 3, f.y + 17); for (let k = 0.1; k < 0.95; k += 0.1) p.y = Math.max(p.y, f.y + 2 + (height(f.x + (p.x - f.x) * k, f.z + (p.z - f.z) * k) + 4.5 - f.y - 2) / k);
      p.y = titleY = camT ? titleY + (p.y - titleY) * Math.min(1, dt * 2) : p.y;
      let g = -1e9; for (let i = 0; i < 9; i++) { const r = i ? 9 : 0, b = i * Math.PI / 4, x = p.x + Math.sin(b) * r, z = p.z + Math.cos(b) * r; g = Math.max(g, height(x, z) + (world.swell?.(x, z) || 0)); }
      if (p.y < g + 3) p.y = titleY = g + 3; // a dune can rise faster than the camera follows: never under the sand
      focus.copy(f); cam.position.copy(p); look.set(f.x, f.y + 1, f.z); cam.lookAt(look); world.dustMat.uniforms.see.value = 0.6; world.update(dt, cam, f); }
    }
  } else if (shot === "foot") focus.copy(drv.position), world.update(live ? dt : 0, cam, game.foot.to);
  else if (shot === "quiet") {
    camT += calm ? 0 : dt; const d = drv.position, k = Math.min(1, camT / 20), n = Math.min(1, Math.max(0, (camT - 6) / 5)), e = n * n * (3 - 2 * n); // comes in close as the child turns
    cam.position.copy(d).addScaledVector(away, -6.4 + k + e * 1.0).addScaledVector(side, -1.4 + e * 1.9).add(v(0, 2.3 - e * 0.65, 0)); cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.6);
    look.copy(d).addScaledVector(away, 5 - e * 4.6).addScaledVector(side, 0.7 + e * 0.05).add(v(0, 0.8 + e * 0.35, 0)); cam.lookAt(look); world.update(dt, cam, d);
  } else {
    worm.update(breach, 0.55, 30);
    const q = new THREE.Quaternion(), w = side.clone().multiplyScalar(4.2 * (1 + Math.sin(T * 0.7) * 0.25));
    for (const p of Object.values(P)) { p.wind?.copy(w).applyQuaternion(p.getWorldQuaternion(q).invert()); if (!calm && p !== drv) (p.drum || p.live)?.(T); p.tick?.(calm ? 1 : T); }
    if (fly) { fly.k = Math.min(1, fly.k + dt / 1.1); const e = fly.k * fly.k * (3 - 2 * fly.k); cam.position.lerpVectors(fly.p0, fly.p, e); ctl.target.lerpVectors(fly.t0, fly.t, e); if (fly.k === 1) fly = null; }
    ctl.update(); cam.position.y = Math.max(cam.position.y, height(cam.position.x, cam.position.z) + 0.3); world.update(dt, cam, at(-2, 2), away);
  }
  frameOffset(dt);
  const state = game.paused ? "paused" : game.state; if (state !== document.body.dataset.state) { document.body.dataset.state = state; if (!game.inPlay && (keys.size || fingers.size)) letGo(); }
  if (!blind) renderer.render(scene, cam);
}

// ---------- how sharp, and how often ----------
// sharp: 1 is every point the screen has, up to two each way. gap: the least time between two pictures, so the chip has time left over for the phone's own screens.
// The light picture is timed once the desert stands (settle). After that both watch themselves: when pictures come late, something is given up within a second or two.
const few = world.few, late = () => !lite ? 2.1 : gap < 30 ? 1.45 : 1.2; // a 90 Hz screen can only show 45 or 90, and 45 is fine
let sharp = few && !lite ? 0.8 : 1, gap = lite ? 1000 / 30 : few ? 1000 / 60 : 0, shade = true;
const most = () => Math.min(devicePixelRatio, W * H > 1.4e6 ? 1.5 : 2), least = lite ? 0.5 : 0.7;
const shadows = on => { shade = on; world.sun.shadow.intensity = on ? 1 : 0; renderer.shadowMap.autoUpdate = on; }; // the number of lights and shaders stays the same, so nothing has to be rebuilt
const softer = to => { const was = sharp; sharp = to; size(); return () => { sharp = was; size(); }; };
let sum = 0, seen = 0, top = 0, fresh = 0, tried = null, stuck = false, slower = 0, misses = 0, good = 0, goes = 0; const given = []; // given: how to take back each thing given up
function giveUp(mean) {
  const low = lite ? 0.5 / most() : 0.45;
  if (lite && gap < 30) { const was = gap, had = sharp; gap = 1000 / 30; if (slower > sharp) { sharp = slower; size(); } return () => { gap = was; sharp = had; size(); }; } // half as many pictures leave time for sharper ones
  const soften = () => { tried = mean; return softer(Math.max(low, sharp * Math.min(0.85, Math.max(0.6, Math.sqrt((gap || 17) * 1.1 / mean))))); };
  if (sharp > low * 1.02 && !stuck) return soften();
  if (shade) { shadows(false); return () => shadows(true); }
  if (sharp > low * 1.02 && misses < 2) { stuck = false; return soften(); } // the first try may have been judged on a mixed second: once more
  if (!lite) { if (level.score > LIMIT / 3) remember(); if (gap < 30) { const was = gap; gap = 1000 / 30; return () => { gap = was; }; } } // this device gets the light picture from the next visit
}
function pace(ms) {
  if (fresh > 0) { fresh--; return; } // just back from somewhere else
  ms = Math.min(ms, 1000); sum += ms; seen++; top = Math.max(top, ms); if (sum < 1000 || seen < 5) return;
  const mean = (sum - top) / (seen - 1), due = Math.max(gap, 1000 / 60); sum = seen = top = 0; // one long stop is a hiccup, not the pace
  if (tried) { const helped = mean < tried * 0.93; tried = null; if (!helped) { stuck = true; if (++misses < 2) given.pop()?.(); } } // softer made no difference, so it isn't the points: put it back
  if (mean > due * late()) { good = 0; const back = giveUp(mean); if (back) given.push(back); }
  else if (mean < due * 1.12 && given.length && ++good >= 20 && goes < 2) { good = 0; goes++; stuck = false; given.pop()(); } // smooth for a good while: try having it back
}
const back = () => { fresh = 8; sum = seen = top = 0; };
// Draw the opening scene a few times, to the end, and see how long the chip takes. It should take a little over half the time there is, so the phone has the rest.
function settle() {
  const gl = renderer.getContext(), px = new Uint8Array(4), run = (r, n) => { softer(r / most()); const draw = k => { for (let i = 0; i < k; i++) renderer.render(scene, cam); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; draw(1); const a = performance.now(); draw(n); return (performance.now() - a) / n; };
  const was = sharp, rough = run(1, 1), n = rough > 25 ? 2 : 6; const best = r => n > 2 ? Math.min(run(r, n), run(r, n)) : run(r, n), one = best(1), half = best(0.5), dots = Math.max(0.01, (one - half) / 0.75), rest = Math.max(0, one - dots);
  level.time = { one: +one.toFixed(1), half: +half.toFixed(1) }; sharp = was;
  if (!lite) { if (one > 24 && !/[?&]picture=/.test(location.search)) { if (remember()) { location.reload(); return false; } } size(); return true; } // even at its softest it would crawl: start again with the light one
  const fits = ms => Math.sqrt(Math.max(0, ms - rest) / dots);
  slower = Math.min(1, Math.max(0.55, fits(18)) / most()); // how sharp it can be at 30 a second
  if (fits(9.5) >= 1.1) { gap = 1000 / 60; sharp = Math.min(1, fits(9.5) / most()); }
  else { if (fits(18) < 0.6) shadows(false); sharp = slower; }
  size(); return true;
}
// The size comes from the page's own box, not the window: phones report the window late when they turn, or before their bars have moved.
let W = innerWidth, H = innerHeight, drawn = "";
function size() { const b = $("#stage").getBoundingClientRect(), w = W = Math.round(b.width) || innerWidth, h = H = Math.round(b.height) || innerHeight; edges(w, h); follow(); const now = [w, h, sharp, devicePixelRatio].join(); if (now === drawn) return; drawn = now;
  renderer.setPixelRatio(Math.max(least, sharp * most())); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); world.dustMat.uniforms.scale.value = h * renderer.getPixelRatio() * 0.9; }

// ---------- hands ----------
const I = game.input, keys = new Set(), fingers = new Map();
const hands = () => {
  let steer = 0, hold = keys.has("d"); for (const k of keys) if (k !== "d") steer = k === "r" ? 1 : -1; // both arrows down: the one pressed last
  for (const f of fingers.values()) { if (f.kind === "steer") steer = f.value; else hold = true; }
  if (hold && !I.hold) I.pressed = true;
  I.steer = steer; I.hold = hold; $("#b-hold").classList.toggle("down", hold);
};
const letGo = () => { keys.clear(); fingers.clear(); restKnob(); $("#b-hold").classList.remove("down"); game.drop(); };
const K = { ArrowLeft: "l", ArrowRight: "r", a: "l", d: "r", " ": "d" };
addEventListener("keydown", e => {
  if (e.repeat && !game.inPlay && (e.key === " " || e.key === "Enter")) { e.preventDefault(); return; } // still held from the ride: not an answer to the panel
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Escape") { e.preventDefault(); if (game.paused) game.resume(); else if (game.inPlay) { letGo(); game.pause(); } return; }
  if (!game.inPlay || e.target.matches("input")) return;
  if (e.target.matches("button") && (e.key === " " || e.key === "Enter")) return;
  game.wake(); const k = K[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (k || /^(s|S|ArrowUp)$/.test(e.key)) follow(false);
  if (k) { e.preventDefault(); if (!e.repeat || k !== "d") keys.add(k); hands(); } // an arrow still held from before the ride counts. Space has to be pressed again
  else if ((e.key === "s" || e.key === "S" || e.key === "ArrowUp") && !e.repeat) { e.preventDefault(); ride.shout(); }
});
addEventListener("keyup", e => { const k = K[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k && keys.delete(k)) hands(); });
const pad = $("#touch"), knob = $("#knob");
addEventListener("pointerdown", e => { if (e.pointerType === "touch") follow(true); }, true);
pad.addEventListener("touchstart", e => e.preventDefault(), { passive: false }); // no swipe back, zoom or magnifier while steering
pad.addEventListener("pointerdown", e => {
  if (!game.inPlay) return; e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch {} game.wake();
  const steer = game.state === "ride" && e.clientX < W / 2;
  fingers.set(e.pointerId, { kind: steer ? "steer" : "hold", x: e.clientX, y: e.clientY, value: 0 });
  if (steer) { knob.classList.add("held"); knob.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; knob.firstElementChild.style.transform = "translateX(0)"; } // the stick comes to the thumb
  hands();
});
pad.addEventListener("pointermove", e => { const f = fingers.get(e.pointerId); if (!f || f.kind !== "steer") return; const reach = 56; let dx = e.clientX - f.x; if (Math.abs(dx) > reach) { f.x = e.clientX - Math.sign(dx) * reach; dx = Math.sign(dx) * reach; knob.style.transform = `translate(${f.x}px,${f.y}px)`; } // the stick follows a thumb that slides past its end, so turning back is felt at once
  f.value = Math.abs(dx) < 6 ? 0 : dx / reach; knob.firstElementChild.style.transform = `translateX(${dx}px)`; hands(); });
const lift = e => { const f = fingers.get(e.pointerId); if (!f) return; fingers.delete(e.pointerId); if (f.kind === "steer") restKnob(); hands(); };
function restKnob() { const k = $("#knob"); k.classList.remove("held"); k.style.transform = k.firstElementChild.style.transform = ""; }
pad.addEventListener("pointerup", lift); pad.addEventListener("pointercancel", lift); pad.addEventListener("lostpointercapture", lift);
pad.addEventListener("contextmenu", e => e.preventDefault());
const shout = $("#b-shout"); shout.textContent = UI.shout;
shout.addEventListener("pointerdown", e => { e.preventDefault(); game.wake(); ride.shout(); });
shout.addEventListener("click", e => { if (!e.detail) ride.shout(); });
const pb = $("#b-pause"); pb.setAttribute("aria-label", UI.pause); pb.onclick = () => { letGo(); game.pause(); };
addEventListener("blur", () => { letGo(); game.pause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { letGo(); game.pause(); } });
// a phone held upright: ask for it to be turned, and stop the clock
const upright = matchMedia("(orientation: portrait) and (max-width: 600px)");
$("#turn .name").append(UI.title, Object.assign(document.createElement("span"), { lang: "ar", dir: "rtl", textContent: UI.titleAr }));
$("#turn h2").textContent = UI.turn; $("#turn h2+p").textContent = UI.turnWhy; $("#turn .best").textContent = UI.best;
const turned = () => { const u = upright.matches; $("#turn").hidden = !u; document.body.classList.toggle("upright", u); if (u) { letGo(); game.pause(); } };
// Android can fill the screen and turn itself sideways, even with the rotation lock on. iPhones don't allow either from a page
const canTurn = !!(document.documentElement.requestFullscreen && screen.orientation?.lock && Math.min(screen.width, screen.height) < 600);
const wide = async () => { if (!canTurn || !touch()) return; try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" }); await screen.orientation.lock("landscape"); } catch {} };
const turnIt = $("#turn button"); turnIt.textContent = UI.turnIt; turnIt.hidden = !canTurn; turnIt.onclick = wide;
$("#panel").addEventListener("click", e => { if (e.target.matches?.(".btn.main")) wide(); });
upright.addEventListener("change", turned);

size(); addEventListener("resize", size); window.visualViewport?.addEventListener("resize", size); new ResizeObserver(size).observe($("#stage"));
const again = () => { for (const ms of [0, 150, 500, 1200]) setTimeout(size, ms); }; addEventListener("orientationchange", again); screen.orientation?.addEventListener?.("change", again);
// Everything the story will show is built and drawn once now, behind "Loading the desert". Left until it is needed, each new thing stops a phone for a moment in the middle of a ride.
await game.warm(async () => {
  blind = true; frame(1 / 60); blind = false; const was = []; scene.traverse(o => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
  await Promise.race([renderer.compileAsync(scene, cam), new Promise(r => setTimeout(r, 8000))]); renderer.render(scene, cam);
  for (const [o, a, b] of was) { o.visible = a; o.frustumCulled = b; }
}).catch(e => console.warn("warm-up", e)); // only a head start: the game runs without it
game.boot(); turned(); frame(1 / 60); let going = true; try { going = settle(); } catch (e) { console.warn("settle", e); size(); }
if (going) $("#load").textContent = "";
let last = performance.now(), manual = !going;
document.addEventListener("visibilitychange", back); addEventListener("focus", back); addEventListener("orientationchange", back);
renderer.setAnimationLoop(n => {
  if (manual || gap && n - last < gap - 3) return; // not time for the next one yet
  const ms = n - last; last = n; if (game.inPlay && !game.paused) pace(ms); tell?.(ms); frame(Math.min(0.05, Math.max(0, ms / 1000)));
});
// ?speed writes the real numbers in the corner, for a picture of the screen
let tell = null; if (/[?&]speed/.test(location.search)) {
  const box = document.body.appendChild(document.createElement("pre")); box.style.cssText = "position:fixed;right:72px;top:12px;z-index:99;margin:0;padding:6px 10px;font:12px/1.35 ui-monospace,monospace;color:#fff;background:#000b;pointer-events:none;white-space:pre-wrap;max-width:46vw"; let t = 0, k = 0, worst = 0;
  tell = ms => { t += ms; k++; worst = Math.max(worst, ms); if (t < 1000) return; const s = renderer.getDrawingBufferSize(new THREE.Vector2()); box.textContent = `${(k * 1000 / t).toFixed(0)} a second (aim ${gap ? Math.round(1000 / gap) : "screen"}), longest ${worst.toFixed(0)} ms\n${lite ? "light" : "full"} (${level.why}), ${s.x}x${s.y}, shadows ${shade ? "on" : "off"}\nchip ${level.score.toFixed(3)}, scene ${level.time?.one ?? "?"} / ${level.time?.half ?? "?"} ms\n${level.chip}`; t = k = worst = 0; };
}
// for testing: run the game forward by hand
window.__game = { level, picture: () => ({ lite, sharp, ratio: renderer.getPixelRatio(), gap, shade, given: given.length, stuck, goes }), pace, settle, THREE, height, world, worm, ride, cam, renderer, scene, game, step(seconds = 1 / 60, live, unseen = false) { manual = true; blind = unseen; const n = Math.max(1, Math.round(seconds * 60)); for (let i = 0; i < n; i++) frame(1 / 60); blind = false; if (live) { manual = false; last = performance.now(); } } };
