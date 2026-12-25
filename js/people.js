// The people. Bodies are built in Blender (blender/people.py) from real human shapes, one skin each, with
// soft weights on 15 bones. Here each copy gets its own skeleton, a pose solver, and cloth that moves with
// the wind. One picture holds every face, eye and head of hair; linen and hide are woven on in the shader.
import MOVES from "./moves.js";
import DRIFT from "./drift.js";
import * as THREE from "three";
import { level, solid } from "./level.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
const clamp01 = x => Math.min(1, Math.max(0, x)), ease = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const UP = v(0, 1, 0), X = v(1, 0, 0), Z = v(0, 0, 1);
const euler = (x, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "YXZ"));
const BONES = ["hip", "chest", "head", "thighL", "shinL", "footL", "thighR", "shinR", "footR", "upperL", "foreL", "handL", "upperR", "foreR", "handR"];

const mats = new Map();
export function mat(c, o = {}) { const k = c + JSON.stringify(o); if (!mats.has(k)) mats.set(k, solid({ color: c, roughness: 0.95, flatShading: true, ...o })); return mats.get(k); }
const soft = (c, o = {}) => mat(c, { flatShading: false, ...o });
// Things with a picture on them (the ropes) keep a shadow material to themselves. Sharing the common one, they had it made again in the middle of a ride.
const roped = new THREE.MeshDepthMaterial();
function mesh(g, m) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; if (m.map) o.customDepthMaterial = roped; return o; }

// ---------------------------------------------------------------- models
const models = {};
let skin, skin2, skin3, loading, weaveTex;
const load = f => new THREE.TextureLoader().loadAsync(new URL("../assets/" + f, import.meta.url).href);
// R is linen, G is hide: heights, laid on by where the point was before the body moved
const BUMP = `
  void grainBump(inout vec3 n,vec3 pos,float h,float k,float face){vec3 sx=dFdx(pos),sy=dFdy(pos),a=cross(sy,n),b=cross(n,sx);float d=dot(sx,a)*face;vec3 g=sign(d)*(dFdx(h)*a+dFdy(h)*b);n=normalize(abs(d)*n-k*g);}`;
const GRAIN = `uniform sampler2D grain;
  vec2 grainAt(vec2 q){return texture2D(grain,q).rg;}` + BUMP;
function wear(m, atlas) {
  if (!level.people) { // one read of the weave, on the side that faces the most, instead of three
    m.onBeforeCompile = s => {
      s.uniforms.grain = { value: weaveTex }; s.uniforms.faces = { value: atlas };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt,vQ;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=uv;vec3 aw=abs(normal);vQ=(aw.y>max(aw.x,aw.z)?position.xz:vec2(position.x+position.z,position.y))*mix(7.,4.2,step(.65,uv.x));");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D faces,grain;varying vec2 vAt,vQ;float woven=0.,bumpy=0.;" + BUMP)
        .replace("#include <color_fragment>", `diffuseColor.rgb*=vColor.rgb*vColor.rgb;
          if(vAt.x<.52){vec4 fc=texture2D(faces,vec2(vAt.x*2.,vAt.y));if(fc.a<.42)discard;diffuseColor.rgb*=fc.rgb;}
          else if(vAt.x<.75){float hide=step(.65,vAt.x);vec2 g=texture2D(grain,vQ).rg;woven=mix(g.r,g.g,hide);bumpy=mix(.0011,.0016,hide)*(1.-smoothstep(6.,14.,length(vViewPosition)));diffuseColor.rgb*=mix(.76,.62,hide)+woven*mix(.48,.76,hide);}`)
        .replace("#include <normal_fragment_maps>", "if(bumpy>0.)grainBump(normal,-vViewPosition,woven,bumpy,faceDirection);");
    };
    return m;
  }
  m.onBeforeCompile = s => {
    s.uniforms.grain = { value: weaveTex }; s.uniforms.faces = { value: atlas };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;varying vec3 vRest,vRestN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=uv;vRest=position;vRestN=normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D faces;varying vec2 vAt;varying vec3 vRest,vRestN;float woven=0.,bumpy=0.;" + GRAIN)
      .replace("#include <color_fragment>", `diffuseColor.rgb*=vColor.rgb*vColor.rgb; // kept as square roots
        vec4 fc=texture2D(faces,vec2(vAt.x*2.,vAt.y));
        if(vAt.x<.52){if(fc.a<.42)discard;diffuseColor.rgb*=fc.rgb;}
        else{vec3 w=pow(abs(normalize(vRestN)),vec3(4.));w/=w.x+w.y+w.z;float hide=step(.65,vAt.x),plain=step(.75,vAt.x);vec3 q=vRest*mix(7.,4.2,hide);
          vec2 g=grainAt(q.zy)*w.x+grainAt(q.xz)*w.y+grainAt(q.xy)*w.z;woven=mix(g.r,g.g,hide);bumpy=(1.-plain)*mix(.0011,.0016,hide)*(1.-smoothstep(6.,14.,length(vViewPosition)));
          diffuseColor.rgb*=mix(1.,mix(.76,.62,hide)+woven*mix(.48,.76,hide),1.-plain);}`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=roughness;if(vAt.x<.52)roughnessFactor=.7;else if(vAt.x>.85)roughnessFactor=.7;else if(vAt.x>.65)roughnessFactor=mix(.86,.55,woven*step(vAt.x,.75));")
      .replace("#include <normal_fragment_maps>", "if(bumpy>0.)grainBump(normal,-vViewPosition,woven,bumpy,faceDirection);");
  };
  return m;
}
export function loadPeople() {
  return loading ||= Promise.all([new GLTFLoader().loadAsync(new URL(!level.people ? "../assets/people_lite.glb" : "../assets/people.glb", import.meta.url).href), load("people.webp"), load("weave.webp")]).then(([g, atlas, grain]) => {
    atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; weaveTex = grain; grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.anisotropy = 4;
    skin = wear(solid({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), atlas);
    skin2 = wear(solid({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), atlas); skin2.color.setRGB(0.86, 0.83, 0.8); // the second of the crew, a shade darker
    skin3 = wear(solid({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), atlas); skin3.color.setRGB(1.7, 1.12, 1.05); // raiders: their red has to show from far down the body
    g.scene.traverse(o => {
      if (!o.isMesh) return;
      const J = {}; for (const [k, p] of Object.entries(o.userData.joints)) J[k] = v(...p);
      for (const s of "LR") { const a = J["sh" + s], b = J["wr" + s]; J["bend" + s] = J["el" + s].clone().sub(a.clone().add(b).multiplyScalar(0.5)); if (J["bend" + s].length() < 0.03) J["bend" + s].set(0, 0, -1); J["bend" + s].normalize(); }
      o.geometry.boundingSphere = new THREE.Sphere(v(0, 0.9, 0), 2.2);
      models[o.name] = { geo: o.geometry, J };
    });
  });
}

// ---------------------------------------------------------------- cloth
// A sheet hung from the body. The first rows are pinned to the chest; below them it falls under its own
// weight and leans with the wind. Folds deepen toward the hem and a wave runs down it in a gust.
const clothMats = new Map();
function clothMat() { if (!clothMats.has(0)) clothMats.set(0, (m => { m.onBeforeCompile = s => { s.uniforms.grain = { value: weaveTex };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=uv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;" + GRAIN).replace("#include <color_fragment>", "#include <color_fragment>\nfloat woven=grainAt(vAt*7.).r;diffuseColor.rgb*=.76+woven*.48;").replace("#include <normal_fragment_maps>", "grainBump(normal,-vViewPosition,woven,.0011,faceDirection);"); }; return m; })(solid({ vertexColors: true, roughness: 0.96, side: THREE.DoubleSide }))); return clothMats.get(0); }
const indexes = new Map();
function sheetIndex(rows, cols) {
  const k = rows + "x" + cols;
  if (!indexes.has(k)) { const ix = [], W = cols + 1; for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * W + j; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); } indexes.set(k, new THREE.BufferAttribute(new Uint16Array(ix), 1)); }
  return indexes.get(k);
}
const _d = v(), _s = v(), _n = v(), _p = v(), _g = v();
class Cloth {
  // pins: points in the chest's rest space, top down. widths/depths: half sizes at evenly spaced rows.
  constructor(o) {
    Object.assign(this, { rows: 14, cols: 18, arc: 1.8, offset: 0, folds: 6, seed: 0, hem: 0.05, ground: true, weight: 1, lift: 0.06, gust: 1 }, o);
    const W = this.cols + 1, n = (this.rows + 1) * W, col = new Float32Array(n * 3), uv = new Float32Array(n * 2), wide = Math.max(...this.width) * this.arc * 2;
    const a = new THREE.Color(o.colour), b = new THREE.Color(o.edge || o.colour), c = new THREE.Color();
    for (let i = 0; i <= this.rows; i++) for (let j = 0; j <= this.cols; j++) {
      const x = j / this.cols * 2 - 1, edge = o.edge && (j < 1 || j > this.cols - 1 || i > this.rows - 1);
      c.copy(edge ? b : a).multiplyScalar(1 + 0.13 * Math.sin(x * this.arc * this.folds + this.seed + i / this.rows * 2) * (i / this.rows) - 0.05 * (i % 3 === 0));
      col.set([c.r, c.g, c.b], (i * W + j) * 3); uv.set([j / this.cols * wide, i / this.rows * this.len], (i * W + j) * 2);
    }
    this.g = new THREE.BufferGeometry(); this.g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.g.setAttribute("color", new THREE.BufferAttribute(col, 3)); this.g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); this.g.setIndex(sheetIndex(this.rows, this.cols));
    this.g.boundingSphere = new THREE.Sphere(v(0, 0.9, 0), 3);
    this.mesh = mesh(this.g, clothMat());
    this.spine = Array.from({ length: this.rows + 1 }, () => v());
  }
  sample(list, q) { const x = q * (list.length - 1), i = Math.min(list.length - 2, Math.floor(x)); return list[i] + (list[i + 1] - list[i]) * (x - i); }
  update(t, wind, chest, q) { // chest: bone matrix, q: its rotation
    const P = this.g.attributes.position.array, W = this.cols + 1, wl = Math.min(3.5, wind.length()), step = this.len / this.rows, pins = this.pins;
    const side = _s.copy(X).applyQuaternion(q), back = v(0, 0, -1).applyQuaternion(q), down = v(0, -1, 0).applyQuaternion(q);
    let pinned = 0; const lens = [0]; for (let i = 1; i < pins.length; i++) lens.push(lens[i - 1] + pins[i].distanceTo(pins[i - 1]));
    const pinLen = lens[pins.length - 1];
    for (let i = 0; i <= this.rows; i++) {
      const d = i * step, p = this.spine[i];
      if (d <= pinLen + 1e-4) { let k = 0; while (k < pins.length - 2 && d > lens[k + 1]) k++; p.lerpVectors(pins[k], pins[k + 1], (d - lens[k]) / (lens[k + 1] - lens[k])).applyMatrix4(chest); pinned = i; continue; }
      const f = ease((d - pinLen) / (this.len - pinLen + 1e-4));
      _g.set(0, -this.weight, 0).addScaledVector(_p.copy(wind).setLength(wl), (0.13 + 0.14 * f) * this.gust).addScaledVector(back, this.lift * (1 - f));
      _g.y += Math.sin(t * 4.1 - d * 5 + this.seed) * 0.05 * wl * f;
      _g.normalize();
      _d.copy(down).lerp(_g, clamp01(0.45 + f * 0.8)).normalize();
      p.copy(this.spine[i - 1]).addScaledVector(_d, step);
      if (this.ground && p.y < 0.035) { p.y = 0.035; p.addScaledVector(back, step * 0.8); }
    }
    let k = 0;
    for (let i = 0; i <= this.rows; i++) {
      const u = i / this.rows, c = this.spine[i], loose = ease((u - 0.08) / 0.7);
      _d.subVectors(this.spine[Math.min(this.rows, i + 1)], this.spine[Math.max(0, i - 1)]).normalize();
      _p.copy(side).addScaledVector(_d, -side.dot(_d)).normalize(); _n.crossVectors(_p, _d); // the sheet keeps its width however it streams
      const rx = this.sample(this.width, u), rz = this.sample(this.depth, u);
      for (let j = 0; j < W; j++) {
        const s = j / this.cols * 2 - 1, a = this.offset + s * this.arc, sa = Math.sin(a), ca = Math.cos(a);
        const fold = (Math.sin(a * this.folds + this.seed + u * 2.3) * 0.034 + Math.sin(a * this.folds * 2.3 - u * 5 + this.seed) * 0.012) * loose;
        const flap = Math.sin(t * (6 + wl * 0.9) - u * 8 + s * 3 + this.seed) * (0.005 + wl * 0.007) * loose * loose;
        const rr = 1 + (fold + flap) / Math.max(0.08, rz), hang = i === this.rows ? (Math.abs(Math.sin(j * 12.9 + this.seed)) - 0.5) * this.hem : 0;
        let x = c.x + _p.x * sa * rx * rr + _n.x * ca * rz * rr - _d.x * hang;
        let y = c.y + _p.y * sa * rx * rr + _n.y * ca * rz * rr - _d.y * hang + flap;
        const z = c.z + _p.z * sa * rx * rr + _n.z * ca * rz * rr - _d.z * hang;
        if (this.ground && y < 0.02) y = 0.02 + 0.012 * Math.abs(Math.sin(j * 7.3 + i));
        P[k++] = x; P[k++] = y; P[k++] = z;
      }
    }
    this.g.attributes.position.needsUpdate = true; this.g.computeVertexNormals();
  }
}

// ---------------------------------------------------------------- the skeleton and the pose solver
const frame = (dir, pole, out = new THREE.Quaternion()) => {
  const y = dir.clone().normalize(), z = pole.clone().addScaledVector(y, -pole.dot(y));
  if (z.lengthSq() < 1e-6) z.set(0, 0, 1).addScaledVector(y, -y.z);
  z.normalize(); return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
};
const turn = (d0, p0, d1, p1) => frame(d1, p1).multiply(frame(d0, p0).invert());
function reach(a, c, l1, l2, pole) {
  const d = c.clone().sub(a), n = Math.min(Math.max(d.length(), Math.abs(l1 - l2) + 0.02), (l1 + l2) * 0.999); d.normalize();
  const x = (l1 * l1 - l2 * l2 + n * n) / (2 * n), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), q = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return [a.clone().addScaledVector(d, x).addScaledVector(q, h), a.clone().addScaledVector(d, n)];
}
const rigid = (m, at, q, from) => m.compose(at.clone().sub(from.clone().applyQuaternion(q)), q, v(1, 1, 1));

// ---------------------------------------------------------------- moves taken from real movement (js/moves.js)
const mixRow = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
function clipAt(name, t) { // t in seconds
  const M = MOVES[name], n = M.f.length, u = M.loop ? ((t / M.time) % 1 + 1) % 1 * n : clamp01(t / M.time) * (n - 1), i = Math.min(n - 1, Math.floor(u));
  return mixRow(M.f[i], M.f[M.loop ? (i + 1) % n : Math.min(n - 1, i + 1)], u - i);
}
// the driver's drift (js/drift.js, animated in blender/drift.py): hips, then a turn for each bone
const SWAP = BONES.map(n => BONES.indexOf(n.endsWith("L") ? n.slice(0, -1) + "R" : n.endsWith("R") ? n.slice(0, -1) + "L" : n));
const mirrored = a => { const o = [-a[0], a[1], a[2]]; SWAP.forEach((from, i) => { const j = 3 + from * 4; o.push(a[j], -a[j + 1], -a[j + 2], a[j + 3]); }); return o; };
function mixTurns(a, b, k, asIs) { // halfway between two whole poses, each bone by the short way round
  if (k <= 0) return a; if (k >= 1) return b; const o = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * k);
  for (let j = 3; j < a.length; j += 4) { const s = a[j] * b[j] + a[j + 1] * b[j + 1] + a[j + 2] * b[j + 2] + a[j + 3] * b[j + 3] < 0 && !asIs ? -1 : 1; for (let q = 0; q < 4; q++) o.push(a[j + q] * (1 - k) + b[j + q] * s * k); }
  return o;
}
const driftAt = (name, x) => { const f = DRIFT[name].f, n = f.length, u = DRIFT[name].loop ? ((x % 1) + 1) % 1 * n : clamp01(x) * (n - 1), i = Math.min(n - 1, Math.floor(u)); return mixTurns(f[i], f[DRIFT[name].loop ? (i + 1) % n : Math.min(n - 1, i + 1)], u - i); };
const V3 = (a, i) => v(a[i] / 1000, a[i + 1] / 1000, a[i + 2] / 1000), flat = Math.asin(MOVES.idle.f[0][13] / 1000);
// how fast the ground passes under a walking foot, in hip heights a second
const pace = name => { const M = MOVES[name], n = M.f.length; let d = 0, c = 0; for (let i = 0; i < n; i++) for (const o of [9, 24]) { const a = M.f[i], b = M.f[(i + 1) % n]; if (a[o + 1] < 75 && b[o + 1] < 75 && b[o + 2] < a[o + 2]) { d += (a[o + 2] - b[o + 2]) / 1000; c++; } } return d / Math.max(1, c) / (M.time / n); };
const R_ = G => models[G.userData.kind].J.hip.y;
const PACE = { walk: pace("walk"), jog: pace("jog") };

function figure(name, material = skin) {
  const M = models[name]; if (!M) throw new Error("people: call loadPeople() first");
  const R = M.J, G = new THREE.Group(), B = new THREE.Group(); G.add(B);
  const bones = {}, list = BONES.map(n => { const b = new THREE.Bone(); b.name = n; b.matrixAutoUpdate = false; B.add(b); return bones[n] = b; });
  const body = new THREE.SkinnedMesh(M.geo, material); body.castShadow = body.receiveShadow = true;
  body.bind(new THREE.Skeleton(list, list.map(() => new THREE.Matrix4())), new THREE.Matrix4());
  body.boundingSphere = new THREE.Sphere(v(0, 0.9, 0), 2.2); B.add(body);
  const J = {}; for (const k of ["hip", "belly", "chest", "neck", "head", "shL", "shR", "elL", "elR", "haL", "haR", "knL", "knR", "foL", "foR"]) J[k] = v();
  const cloths = [], chestQ = new THREE.Quaternion(), headQ = new THREE.Quaternion(), after = [];
  const size = R.hip.y / 0.95, ankle = R.anL.y;
  G.userData = { body: B, joints: J, cloths, kind: name };
  G.bones = bones; G.H = bones.head; G.J = J; G.size = size;
  G.wind = v(0, 0, -1.2);

  // p: { hip, up, right, look, nod, yaw, hands:[L,R], feet:[L,R], elbow:[L,R], knee:[L,R], grip:[L,R] }
  // hands may be points or functions of the shoulder. feet are ground points or { p, q }.
  G.move = p => {
    if (!p.falling) G.from = null;
    G.stood = p;
    const up = p.up.clone().normalize(), right = (p.right || X).clone(); right.addScaledVector(up, -right.dot(up)).normalize();
    chestQ.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, right.clone().cross(up)));
    const hipQ = new THREE.Quaternion().slerp(chestQ, p.pelvis ?? 0.55);
    J.hip.copy(p.hip); rigid(bones.hip.matrix, J.hip, hipQ, R.hip);
    J.belly.copy(R.chest).sub(R.hip).applyQuaternion(hipQ).add(J.hip); rigid(bones.chest.matrix, J.belly, chestQ, R.chest);
    const onChest = a => a.clone().sub(R.chest).applyQuaternion(chestQ).add(J.belly);
    J.neck.copy(onChest(R.neck)); J.chest.copy(J.belly).lerp(J.neck, 0.55);
    headQ.slerpQuaternions(chestQ, new THREE.Quaternion(), p.look ?? 0.6).multiply(euler(p.nod || 0, p.yaw || 0));
    rigid(bones.head.matrix, J.neck, headQ, R.neck); J.head.copy(R.head).sub(R.neck).applyQuaternion(headQ).add(J.neck);
    ["L", "R"].forEach((s, i) => {
      const k = i ? -1 : 1, hp = R["leg" + s].clone().sub(R.hip).applyQuaternion(hipQ).add(J.hip);
      let foot = p.feet[i]; if (foot.isVector3) foot = { p: foot, q: euler(0, k * 0.16) };
      const rk = R["kn" + s].clone().sub(R["leg" + s]), ra = R["an" + s].clone().sub(R["kn" + s]);
      const want = v(0, ankle, -0.012 * size).applyQuaternion(foot.q).add(foot.p), pole = p.knee?.[i] || v(0.25 * k, 0, 1);
      const [kn, an] = reach(hp, want, rk.length(), ra.length(), pole);
      rigid(bones["thigh" + s].matrix, hp, turn(rk, Z, kn.clone().sub(hp), pole), R["leg" + s]);
      rigid(bones["shin" + s].matrix, kn, turn(ra, Z, an.clone().sub(kn), pole), R["kn" + s]);
      rigid(bones["foot" + s].matrix, an, foot.q, R["an" + s]);
      J["kn" + s].copy(kn); J["fo" + s].copy(an);
      const sh = onChest(R["sh" + s]); J["sh" + s].copy(sh);
      const ru = R["el" + s].clone().sub(R["sh" + s]), rf = R["wr" + s].clone().sub(R["el" + s]);
      const hand = typeof p.hands[i] === "function" ? p.hands[i](sh, J) : p.hands[i], palmLen = 0.07 * size;
      const wrist = hand.clone().addScaledVector(hand.clone().sub(sh).normalize(), -palmLen), ep = p.elbow?.[i] || v(k, -0.5, -0.5);
      const [el, wr] = reach(sh, wrist, ru.length(), rf.length(), ep);
      rigid(bones["upper" + s].matrix, sh, turn(ru, R["bend" + s], el.clone().sub(sh), ep), R["sh" + s]);
      rigid(bones["fore" + s].matrix, el, turn(rf, R["bend" + s], wr.clone().sub(el), ep), R["el" + s]);
      const dir = p.grip?.[i]?.dir || wr.clone().sub(el).normalize(), palm = p.grip?.[i]?.palm || v(-k, -0.2, 0.15).applyQuaternion(chestQ);
      rigid(bones["hand" + s].matrix, wr, turn(R["fing" + s] || rf, R["palm" + s] || v(-k, -0.25, 0), dir, palm), R["wr" + s]);
      J["el" + s].copy(el); J["ha" + s].copy(wr).addScaledVector(dir.clone().normalize(), palmLen);
    });
    for (const b of list) b.matrixWorldNeedsUpdate = true;
    for (const f of after) f(chestQ);
  };
  // pose from a row of js/drift.js: every bone exactly as it was animated
  const TQ = BONES.map(() => new THREE.Quaternion());
  G.turns = a => {
    G.from = null; BONES.forEach((n, i) => TQ[i].set(a[3 + i * 4], a[4 + i * 4], a[5 + i * 4], a[6 + i * 4]).normalize()); const q = n => TQ[BONES.indexOf(n)], go = (at, from, to, Q) => R[to].clone().sub(R[from]).applyQuaternion(Q).add(at);
    J.hip.set(a[0] / 1000, a[1] / 1000, a[2] / 1000); rigid(bones.hip.matrix, J.hip, q("hip"), R.hip); chestQ.copy(q("chest")); headQ.copy(q("head"));
    J.belly.copy(go(J.hip, "hip", "chest", q("hip"))); rigid(bones.chest.matrix, J.belly, chestQ, R.chest); J.neck.copy(go(J.belly, "chest", "neck", chestQ)); J.chest.copy(J.belly).lerp(J.neck, 0.55); rigid(bones.head.matrix, J.neck, headQ, R.neck); J.head.copy(go(J.neck, "neck", "head", headQ));
    for (const s of "LR") {
      const hp = go(J.hip, "hip", "leg" + s, q("hip")), kn = go(hp, "leg" + s, "kn" + s, q("thigh" + s)), an = go(kn, "kn" + s, "an" + s, q("shin" + s)), sh = go(J.belly, "chest", "sh" + s, chestQ), el = go(sh, "sh" + s, "el" + s, q("upper" + s)), wr = go(el, "el" + s, "wr" + s, q("fore" + s));
      rigid(bones["thigh" + s].matrix, hp, q("thigh" + s), R["leg" + s]); rigid(bones["shin" + s].matrix, kn, q("shin" + s), R["kn" + s]); rigid(bones["foot" + s].matrix, an, q("foot" + s), R["an" + s]); rigid(bones["upper" + s].matrix, sh, q("upper" + s), R["sh" + s]); rigid(bones["fore" + s].matrix, el, q("fore" + s), R["el" + s]); rigid(bones["hand" + s].matrix, wr, q("hand" + s), R["wr" + s]);
      J["kn" + s].copy(kn); J["fo" + s].copy(an); J["sh" + s].copy(sh); J["el" + s].copy(el); J["ha" + s].copy(R["fing" + s]).normalize().multiplyScalar(0.07 * size).applyQuaternion(q("hand" + s)).add(wr);
    }
    G.stood = { up: UP.clone().applyQuaternion(chestQ), feet: [J.foL.clone().setY(J.foL.y - ankle), J.foR.clone().setY(J.foR.y - ankle)] };
    for (const b of list) b.matrixWorldNeedsUpdate = true; for (const f of after) f(chestQ);
  };
  // pose from a row of real movement. o can take over any part of it: hands, elbow, look...
  G.act = (a, o = {}) => {
    const h = R.hip.y, side = i => 9 + i * 15;
    G.move({ hip: V3(a, 0).multiplyScalar(h), up: V3(a, 3), right: V3(a, 6), pelvis: 0.4, look: 0.7,
      feet: [0, 1].map(i => { const toe = V3(a, side(i) + 3), q = euler(flat - Math.asin(Math.max(-1, Math.min(1, toe.y))), Math.atan2(toe.x, Math.max(0.05, toe.z))); return { p: V3(a, side(i)).multiplyScalar(h).add(v(0, ankle, 0)).sub(v(0, ankle, -0.012 * size).applyQuaternion(q)), q }; }),
      knee: [0, 1].map(i => V3(a, side(i) + 6).add(v(i ? -0.1 : 0.1, 0, 0.5))), hands: [0, 1].map(i => sh => sh.clone().addScaledVector(V3(a, side(i) + 9), h)), elbow: [0, 1].map(i => V3(a, side(i) + 12)), ...o });
  };
  G.follow = f => { after.push(f); };
  G.onChest = (obj, at, q = new THREE.Quaternion()) => { // carry a thing on the back or chest
    const local = new THREE.Matrix4().compose(at, q, v(1, 1, 1)); obj.matrixAutoUpdate = false; B.add(obj);
    after.push(() => { obj.matrix.multiplyMatrices(bones.chest.matrix, local); obj.matrixWorldNeedsUpdate = true; });
  };
  G.hang = o => { const c = new Cloth(o); cloths.push(c); B.add(c.mesh); return c; };
  G.tick = t => { if (G.extra) G.extra(t); for (const c of cloths) c.update(t, G.wind, bones.chest.matrix, chestQ); };
  G.add2 = (...a) => B.add(...a);
  return G;
}

// ---------------------------------------------------------------- poses (written for a grown man, scaled for the child)
const P3 = a => v(...a);
const POSES = {
  stand: { hip: [0, 0.94, 0], up: [0, 1, 0.01], look: 0.5, feet: [[0.14, 0, 0.03], [-0.13, 0, -0.05]], hands: [[0.3, 0.86, 0.07], [-0.3, 0.86, 0.05]] },
  drive: { hip: [0, 0.8, -0.18], up: [0, 1, 0.14], look: 0.7, feet: [[0.34, 0, 0.14], [-0.34, 0, -0.1]], hands: [[0.34, 1.02, 0.22], [-0.34, 1.02, 0.22]] },
  crouch: { hip: [0, 0.47, -0.16], up: [0, 0.72, 0.62], look: 0.75, pelvis: 0.4, feet: [[0.19, 0, 0.1], [-0.2, 0, -0.16]], hands: [[0.2, 0.36, 0.4], [-0.22, 0.34, 0.36]], knee: [[0.5, 0.1, 1], [-0.5, 0.1, 1]] },
  // one knee in the sand, a hand on the line
  kneel: { hip: [0.02, 0.5, -0.12], up: [0.06, 0.86, 0.42], look: 0.8, pelvis: 0.2, feet: [[0.16, 0, 0.24], [-0.15, 0.07, -0.5]], hands: [[0.17, 0.5, 0.42], [-0.2, 0.16, 0.3]], knee: [[0.25, 0.2, 1], [-0.12, -1, 0.5]] },
  low: { hip: [-0.03, 0.42, -0.14], up: [-0.12, 0.62, 0.72], look: 0.95, pelvis: 0.5, feet: [[0.18, 0.07, -0.44], [-0.17, 0, 0.2]], hands: [[0.24, 0.1, 0.5], [-0.12, 0.24, 0.5]], knee: [[0.15, -1, 0.5], [-0.3, 0.2, 1]] },
  lunge: { hip: [0, 0.8, 0], up: [0, 1, 0.32], right: [1, 0, -0.34], look: 0.8, feet: [[0.17, 0, 0.42], [-0.22, 0, -0.45]], hands: [[0.3, 1.32, 0.72], [-0.6, 1.3, -0.12]], knee: [[0.2, 0, 1], [-0.3, 0, 1]] },
  hold: { hip: [0, 0.945, 0], up: [0, 1, 0.02], look: 0.5, feet: [[0.12, 0, 0.02], [-0.12, 0, -0.02]], hands: [[0.25, 1.1, 0.34], [-0.25, 1.1, 0.34]], elbow: [[1, -0.3, -0.3], [-1, -0.3, -0.3]] }
};
function pose(G, o) {
  const k = G.size, p = x => Array.isArray(x) ? P3(x).multiplyScalar(k) : x;
  G.move({ hip: p(o.hip), up: P3(o.up), right: o.right && P3(o.right), look: o.look, nod: o.nod, yaw: o.yaw, pelvis: o.pelvis,
    hands: o.hands.map(p), feet: o.feet.map(p), elbow: o.elbow?.map(P3), knee: o.knee?.map(P3) });
}
// a held pose that still breathes and gives with the ground
function alive(G, o, t, k = 1) {
  const b = Math.sin(t * 1.9), s = Math.sin(t * 0.83 + 1), g = Math.sin(t * 3.1) * 0.5 + Math.sin(t * 5.3) * 0.5;
  pose(G, { ...o, hip: [o.hip[0] + s * 0.012 * k, o.hip[1] + (b * 0.006 + g * 0.006) * k, o.hip[2]], up: [o.up[0] + s * 0.035 * k, o.up[1], o.up[2] + (b * 0.012 + g * 0.012) * k], nod: (o.nod || 0) + b * 0.03 * k, yaw: (o.yaw || 0) + s * 0.16 * k });
}
// thrown: everything flails, starting from wherever he was. k 0..1 is how far gone he is.
function tumbler(G) {
  const k = ease;
  G.tumble = x => {
    const a = k(x * 2.5), J = G.J, b = G.from ||= { hip: J.hip.clone(), up: G.stood.up.clone().normalize(), feet: G.stood.feet.map(f => (f.p || f).clone()), hands: [J.haL.clone(), J.haR.clone()] };
    const w = n => Math.sin(x * 17 + n * 2.4), mix = (p, q) => p.clone().lerp(P3(q).multiplyScalar(G.size), a);
    G.move({ falling: true, hip: mix(b.hip, [0, b.hip.y / G.size + 0.08, -0.05]), up: b.up.clone().lerp(v(0.25 * w(1), 1, -0.35), a), right: v(1, 0.18 * w(3) * a, 0.3 * w(5) * a), look: 0.2, nod: -0.45 * a,
      feet: [0, 1].map(i => { const s = i ? -1 : 1; return { p: mix(b.feet[i], [s * (0.34 + 0.08 * w(i)), 0.26 + 0.18 * w(i + 2), (i ? -0.34 : 0.34) + 0.16 * w(i + 4)]), q: euler(a * 0.7 * w(i), s * 0.2) }; }),
      hands: [0, 1].map(i => { const s = i ? -1 : 1; return mix(b.hands[i], [s * (0.62 + 0.1 * w(i + 6)), 1.55 + 0.3 * w(i + 1), 0.05 + 0.3 * w(i + 3)]); }),
      elbow: [v(1, -0.2, -0.6), v(-1, -0.2, -0.6)], knee: [v(0.4, 0.2, 1), v(-0.4, 0.2, 1)] });
  };
}

// ---------------------------------------------------------------- things carried
const smoothTube = (pts, r, seg = 24, radial = 7) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, radial);
const lathe = (profile, seg = 12) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const kit = new Map(), geo = (k, f) => { if (!kit.has(k)) kit.set(k, f()); return kit.get(k); };
const steel = () => soft("#6f685e", { metalness: 0.55, roughness: 0.45 });

const merged = list => mergeGeometries(list.map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute("uv"); return q; }));

// ---------------------------------------------------------------- ropes
// Three strands laid round each other: a small striped picture, wound on at the same size however long the rope is
let hemp; const PITCH = 0.05;
const ropeMat = () => hemp ||= (() => {
  const n = 32, d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = Math.pow(Math.sin(((x + y) % n + 0.5) / n * Math.PI), 0.6), g = 70 + 185 * k; d.set([g, g * (0.94 + 0.06 * k), g * (0.86 + 0.14 * k), 255], (y * n + x) * 4); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return solid({ color: "#a98a5f", map: t, roughness: 0.95 });
})();
const wound = (pts, r, seg, closed = false) => { const c = new THREE.CatmullRomCurve3(pts, closed), g = new THREE.TubeGeometry(c, seg, r, 6, closed), uv = g.attributes.uv, L = c.getLength(); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 3, uv.getX(i) * L / PITCH); return g; };
// The hook. Its eye is at 0, the shank runs down from it, and the claw comes round towards +z with its point turned back up.
const SHANK = 0.32, BEND = 0.135;
const claw = () => {
  const pts = [v(0, -0.06, 0), v(0, -0.18, 0), v(0, -SHANK, 0)]; for (let i = 1; i <= 9; i++) { const a = i / 9 * 3.35; pts.push(v(0, -SHANK - Math.sin(a) * BEND, BEND - Math.cos(a) * BEND)); } pts.push(v(0, -SHANK + 0.115, BEND * 2 + 0.012));
  const c = new THREE.CatmullRomCurve3(pts), n = 30, g = new THREE.TubeGeometry(c, n, 1, 7), P = g.attributes.position, m = v();
  for (let i = 0; i <= n; i++) { const u = i / n, r = u < 0.6 ? 0.017 + 0.007 * u / 0.6 : 0.024 * Math.pow(1 - (u - 0.6) / 0.4, 0.75) + 0.0015; c.getPointAt(u, m); for (let q = 0; q < 8; q++) { const k = i * 8 + q; P.setXYZ(k, m.x + (P.getX(k) - m.x) * r, m.y + (P.getY(k) - m.y) * r, m.z + (P.getZ(k) - m.z) * r); } }
  return merged([g, new THREE.TorusGeometry(0.036, 0.011, 6, 16).translate(0, -0.036, 0)]);
};
const lashing = () => { const p = []; for (let i = 0; i <= 40; i++) { const a = i / 8 * TAU; p.push(v(Math.cos(a) * 0.026, -0.085 - i * 0.0026, Math.sin(a) * 0.026)); } return wound(p, 0.0095, 60); };
function hook() { const g = new THREE.Group(); g.add(mesh(geo("claw", claw), steel()), mesh(geo("lashing", lashing), ropeMat())); return g; }
const wraps = () => mergeGeometries([-1, 0, 1].map(i => { const p = []; for (let a = 0; a < 10; a++) { const x = a / 10 * TAU; p.push(v(Math.cos(x) * 0.05, i * 0.024 + Math.sin(x) * 0.008, Math.sin(x) * 0.042)); } return wound(p, 0.0135, 16, true); }));
const coiled = () => mergeGeometries([0, 1, 2, 3].map(i => { const p = [], w = 0.085 + (i % 2) * 0.018, h = 0.15 + i * 0.012; for (let a = 0; a < 12; a++) { const x = a / 12 * TAU; p.push(v((i - 1.5) * 0.02 + Math.sin(x * 2 + i) * 0.008, -h + Math.cos(x) * h, Math.sin(x) * w * (1.15 - 0.35 * Math.cos(x)))); } return wound(p, 0.0135, 22, true); }));

// A rope with weight. Its points hang between the hook (point 0) and the hand (point K), with a loose end past the hand.
// Everything is in the rider's own space, so it swings with him and lies on the hide he stands on.
const K = 12, TAIL = 6, NP = K + TAIL + 1, SUB = 2, RINGS = (NP - 1) * SUB + 1, ROUND = level.n > 1 ? 7 : 5, THICK = 0.0145;
class Rope {
  constructor(seed) {
    this.seed = seed; this.p = new Float64Array(NP * 3); this.o = new Float64Array(NP * 3); this.len = 0; this.fresh = true;
    const n = RINGS * (ROUND + 1), ix = []; for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < ROUND; j++) { const a = i * (ROUND + 1) + j, b = a + ROUND + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = this.g = new THREE.BufferGeometry(); for (const [k, w] of [["position", 3], ["normal", 3], ["uv", 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * w), w).setUsage(THREE.DynamicDrawUsage)); g.setIndex(ix);
    this.mesh = mesh(g, ropeMat()); this.mesh.frustumCulled = false;
  }
  // clear: how far a hanging hook reaches below its eye. still: how much of the wind it feels.
  // hook: where the hook's eye is held, or null when it hangs free. len: how much rope is out. ease: 0 slack to 1 bearing his weight. floor: height of the ground at x
  update(dt, { hook, hand, len, load = 0, down, wind, floor, tail = 0.095, clear = 0, still = 1, t = 0 }) {
    this.clear = clear; this.still = still; const { p, o } = this, H = K * 3; if (!dt && Math.hypot(hand.x - p[H], hand.y - p[H + 1], hand.z - p[H + 2]) > 0.01) dt = 1 / 60; // with motion turned down the clock stands still, but the hand may not
    const far = hook ? Math.hypot(hook.x - p[0], hook.y - p[1], hook.z - p[2]) : 0;
    if (this.fresh || far > 1.2 || Math.hypot(hand.x - p[H], hand.y - p[H + 1], hand.z - p[H + 2]) > 1.2) { // start again: strung out, then left to settle
      const end = hook || _g.copy(hand).addScaledVector(down, len * 0.9);
      for (let i = 0; i < NP; i++) { const k = Math.min(1, i / K), b = Math.max(0, i - K) * tail; p[i * 3] = end.x + (hand.x - end.x) * k + down.x * b; p[i * 3 + 1] = end.y + (hand.y - end.y) * k + down.y * b - Math.sin(k * 3.14) * 0.1; p[i * 3 + 2] = end.z + (hand.z - end.z) * k + down.z * b - b * 0.3; }
      o.set(p); this.len = len; this.fresh = false; for (let i = 0; i < 90; i++) this.#step(1 / 90, hook, hand, load, down, wind, floor, tail, t);
    } else if (dt > 0) {
      const n = Math.max(1, Math.ceil(dt * 100)), h = dt / n, x = p[H], y = p[H + 1], z = p[H + 2], a = _p.set(p[0], p[1], p[2]).clone(), at = v(), end = hook && v(); this.len += (len - this.len) * (1 - Math.exp(-dt * 12));
      for (let i = 1; i <= n; i++) { const k = i / n; at.set(x + (hand.x - x) * k, y + (hand.y - y) * k, z + (hand.z - z) * k); if (hook) end.lerpVectors(a, hook, k); this.#step(h, end, at, load, down, wind, floor, tail, t); }
    }
    this.#draw();
  }
  #step(h, hook, hand, load, down, wind, floor, tail, t) {
    const { p, o } = this, keep = Math.exp(-(this.still < 1 ? 10 : 2.2) * h), hh = h * h, H = K * 3, blow = Math.min(5, wind.length()) / (wind.length() || 1) * this.still;
    for (let i = 0; i < NP; i++) {
      if (i === K || (i === 0 && hook)) continue; const q = i * 3, air = i > K ? 1.7 : i === 0 ? 0.25 : 1.1 * (1 - load), g = 9.8 * (i < K && i > 0 ? 1 - 0.8 * load : 1), w = 1 + 0.55 * Math.sin(t * 7.3 - i * 0.9 + this.seed);
      for (let a = 0; a < 3; a++) { const c = p[q + a], d = a ? a === 1 ? down.y : down.z : down.x, u = a ? a === 1 ? wind.y : wind.z : wind.x; p[q + a] = c + (c - o[q + a]) * keep + (d * g + u * blow * air * w) * hh; o[q + a] = c; }
      if (i > K) { const k = (i - K) / TAIL * hh * tail / 0.095; p[q] += Math.sin(t * 5.2 - i * 1.1 + this.seed) * 26 * k; p[q + 1] += Math.sin(t * 7.9 - i * 1.5 + this.seed) * 12 * k; }
    }
    const main = this.len / K;
    for (let r = 0; r < 9; r++) {
      if (hook) { p[0] = hook.x; p[1] = hook.y; p[2] = hook.z; } p[H] = hand.x; p[H + 1] = hand.y; p[H + 2] = hand.z;
      for (let i = 0; i < NP - 1; i++) this.#tie(i, i + 1, i < K ? main : tail, hook, false);
      for (let i = 0; i < NP - 2; i++) if (i !== K - 1) this.#tie(i, i + 2, i < K ? main * 1.75 : tail * 1.3, hook, true); // it won't fold flat
      for (let i = 0; i < NP; i++) { if (i === K || (i === 0 && hook)) continue; const q = i * 3, y = floor(p[q]) + THICK + (i ? 0 : this.clear); if (p[q + 1] < y) { p[q + 1] = y; o[q] += (p[q] - o[q]) * 0.3; o[q + 2] += (p[q + 2] - o[q + 2]) * 0.3; o[q + 1] = y; } }
    }
  }
  #tie(i, j, rest, hook, apart) {
    const p = this.p, a = i * 3, b = j * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.hypot(x, y, z) || 1e-6; if (apart ? d > rest : d < rest) return;
    const wa = i === K || (i === 0 && hook) ? 0 : i === 0 ? 0.12 : 1, wb = j === K ? 0 : 1, w = wa + wb; if (!w) return; const k = (d - rest) / d / w * (apart ? 0.25 : 1);
    p[a] += x * k * wa; p[a + 1] += y * k * wa; p[a + 2] += z * k * wa; p[b] -= x * k * wb; p[b + 1] -= y * k * wb; p[b + 2] -= z * k * wb;
  }
  at(i, out) { return out.set(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]); }
  #draw() { // a smooth tube through the points, a knot at the loose end
    const { p, g } = this, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array, c = _d, was = _s, tan = _p, n = _n, b = _g; let k = 0, w = 0, L = 0; n.set(0, 0, 0);
    const at = (x, out) => { const i = Math.min(NP - 2, Math.floor(x)), f = x - i, a = Math.max(0, i - 1) * 3, q = i * 3, e = q + 3, d = Math.min(NP - 1, i + 2) * 3; const s = m => { const p0 = p[a + m], p1 = p[q + m], p2 = p[e + m], p3 = p[d + m]; return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))); }; return out.set(s(0), s(1), s(2)); };
    for (let r = 0; r < RINGS; r++) {
      const x = r / SUB; at(x, c); if (r) L += c.distanceTo(was); was.copy(c); at(Math.min(NP - 1, x + 0.25), tan); at(Math.max(0, x - 0.25), b); tan.sub(b).normalize();
      if (!r) n.set(0.3, 0.2, 1); n.addScaledVector(tan, -n.dot(tan)).normalize(); b.crossVectors(tan, n);
      const end = RINGS - 1 - r, thick = end === 0 ? 0.35 : end === 1 ? 1.5 : end === 2 ? 1.95 : end === 3 ? 1.35 : 1;
      for (let j = 0; j <= ROUND; j++) { const a = j / ROUND * TAU, u = Math.cos(a), y = Math.sin(a), nx = n.x * u + b.x * y, ny = n.y * u + b.y * y, nz = n.z * u + b.z * y; N[k] = nx; P[k++] = c.x + nx * THICK * thick; N[k] = ny; P[k++] = c.y + ny * THICK * thick; N[k] = nz; P[k++] = c.z + nz * THICK * thick; U[w++] = j / ROUND * 3; U[w++] = L / PITCH; }
    }
    for (const a of ["position", "normal", "uv"]) g.attributes[a].needsUpdate = true;
  }
}

// ---------------------------------------------------------------- the driver
function driver_() {
  const G = figure("driver"), J = G.J;
  tumbler(G);
  G.hang({ colour: "#66523f", pins: [v(0.085, 1.505, -0.085), v(0.19, 1.45, -0.125), v(0.2, 1.33, -0.16)], width: [0.05, 0.085, 0.085, 0.065], depth: [0.025, 0.035, 0.03, 0.02], arc: 1.3, len: 0.74, rows: 12, cols: 8, folds: 4, seed: 3, hem: 0.07, lift: 0.3, ground: false, gust: 0.6 });
  G.hang({ colour: "#7a6348", pins: [v(-0.06, 1.53, -0.075), v(-0.11, 1.47, -0.14)], width: [0.035, 0.045, 0.05], depth: [0.02, 0.02, 0.02], arc: 1.4, len: 0.58, rows: 10, cols: 3, folds: 3, seed: 8, hem: 0.08, lift: 0.5, ground: false });
  G.hang({ colour: "#5a4a3b", pins: [v(0, 1.02, -0.11), v(0, 0.95, -0.135)], width: [0.13, 0.14, 0.14], depth: [0.03, 0.035, 0.03], arc: 1.2, len: 0.3, rows: 6, cols: 12, folds: 5, seed: 5, hem: 0.05, lift: 0.25, ground: false, gust: 0.35 });

  // Two ropes, each with a hook on the end. On the worm the hooks bite the hide and he hangs off the ropes; on foot he carries them coiled, the hooks swinging.
  const ropes = [new Rope(0.4), new Rope(2.9)], hooks = [hook(), hook()], fists = [0, 1].map(() => mesh(geo("wraps", wraps), ropeMat())), coils = [0, 1].map(() => mesh(geo("coiled", coiled), ropeMat()));
  G.add2(...ropes.map(r => r.mesh), ...hooks, ...fists, ...coils); G.ropes = ropes; G.userData.ropes = ropes;
  const rig = { how: "carry", bite: [v(), v()], load: [0, 0], dir: v(0, 0, 1), out: 0, belt: false, pull: 0 }, HANDS = ["haL", "haR"], ELBOWS = ["elL", "elR"], SHOULDERS = ["shL", "shR"], ARM = [0, 1].map(i => { const R = models.driver.J, k = "LR"[i]; return R["sh" + k].distanceTo(R["el" + k]) + R["el" + k].distanceTo(R["wr" + k]) + 0.07 * G.size; });
  const low = v(), basis = new THREE.Matrix4(), hy = v(), hz = v(), hx = v(), eye = v(), hold = v(); let ropeT = null;
  G.extra = t => {
    const dt = ropeT === null ? 0 : Math.max(0, Math.min(0.06, t - ropeT)); ropeT = t; low.set(0, -1, 0).applyQuaternion(G.getWorldQuaternion(_qw).invert());
    const { how } = rig;
    ropes.forEach((r, i) => {
      const sgn = i ? -1 : 1, ha = J[HANDS[i]], h = hooks[i], a = rig.bite[i]; hold.copy(ha); if (rig.belt) hold.copy(J.hip).add(hx.set(sgn * 0.19, 0.02, -0.02));
      fists[i].visible = how !== "carry"; coils[i].visible = how === "carry";
      fists[i].position.copy(ha); fists[i].quaternion.setFromUnitVectors(UP, hy.copy(ha).sub(J[ELBOWS[i]]).normalize());
      if (how === "ride") {
        // the shank lies along the pull, the claw goes down into the hide and the point comes back under it
        hy.copy(ha).sub(a).normalize(); hz.set(-a.x / 7, -1, 0).normalize(); hy.addScaledVector(hz, -0.16).normalize(); hz.addScaledVector(hy, -hz.dot(hy)).normalize(); hx.crossVectors(hy, hz); h.quaternion.setFromRotationMatrix(basis.makeBasis(hx, hy, hz));
        eye.copy(a).addScaledVector(hy, SHANK).addScaledVector(hz, -BEND - 0.02); h.position.copy(eye);
        const n = eye.distanceTo(ha), straight = ease((J[SHOULDERS[i]].distanceTo(ha) / ARM[i] - 0.8) / 0.12), want = rig.pull === 0 ? 0.8 : straight * rig.pull; /* sat back against them, both are nearly tight; in a lean only the one that holds the rider */ rig.load[i] += (want - rig.load[i]) * (dt ? 1 - Math.exp(-dt * 9) : 1); const q = rig.load[i];
        r.update(dt, { hook: eye, hand: ha, len: n * (1.08 - 0.11 * q), load: q, down: low, wind: G.wind, floor: x => Math.sqrt(Math.max(0, 49 - x * x)) - 7, t });
        return;
      }
      if (how === "cast") { eye.copy(ha).addScaledVector(rig.dir, rig.out); r.update(dt, { hook: eye, hand: ha, len: rig.out * 1.12, down: low, wind: G.wind, floor: () => -9, tail: 0.05, t }); }
      else r.update(dt, { hook: null, hand: hold, len: how === "loose" ? 1.5 : 0.3, down: low, wind: G.wind, floor: how === "loose" ? () => -9 : () => 0.03, tail: how === "loose" ? 0.095 : 0.008, clear: how === "loose" ? 0 : 0.46, still: how === "loose" ? 1 : 0.18, t });
      r.at(0, eye); r.at(1, hy).sub(eye); if (how === "cast") hy.copy(rig.dir).negate(); if (hy.lengthSq() < 1e-8) hy.copy(low).negate(); hy.normalize(); if (how === "carry") hy.multiplyScalar(0.3).sub(low).normalize(); /* a heavy hook hangs straight down */ if (how === "cast") hz.set(0, -1, 0.1); else hz.set(0, 0, 1); hz.addScaledVector(hy, -hz.dot(hy)); /* thrown, it comes down point first */ if (hz.lengthSq() < 0.05) hz.set(0, -1, 0).addScaledVector(hy, hy.y); hz.normalize(); hx.crossVectors(hy, hz);
      h.position.copy(eye); h.quaternion.setFromRotationMatrix(basis.makeBasis(hx, hy, hz)); coils[i].position.copy(hold).add(hx.set(sgn * 0.01, 0.03, 0)); coils[i].quaternion.setFromUnitVectors(UP, hy.lerp(low.clone().negate(), 0.7).normalize());
    });
  };
  const _qw = new THREE.Quaternion();

  // the thumper, strapped across the small of his back
  const th = new THREE.Group();
  th.add(mesh(geo("thump", () => lathe([[0, -0.3], [0.026, -0.29], [0.034, -0.27], [0.03, -0.24], [0.031, -0.1], [0.038, -0.08], [0.031, -0.06], [0.031, 0.1], [0.038, 0.12], [0.031, 0.14], [0.03, 0.24], [0.044, 0.26], [0.04, 0.3], [0.011, 0.31], [0.009, 0.42], [0, 0.43]], 10)), soft("#4a3b2b")));
  G.onChest(th, v(0, 1.065, -0.205), euler(0, 0, Math.PI / 2 + 0.22));
  th.children[0].scale.set(0.9, 0.78, 0.9);
  G.thumper = th;

  const stance = () => ({ hip: v(0, 0.8, -0.18), up: v(0, 1, 0.14), look: 0.7, feet: [v(0.34, 0, 0.14), v(-0.34, 0, -0.1)], hands: [v(0.34, 1.02, 0.22), v(-0.34, 1.02, 0.22)], knee: [v(0.35, 0.1, 1), v(-0.35, 0.1, 1)] });
  const free = (how = "carry") => { rig.how = how; rig.belt = false; th.visible = true; for (const c of G.userData.cloths) c.ground = true; };
  const flail = G.tumble;
  G.tumble = k => { free("loose"); flail(k); };
  G.rest = () => { free(); G.move(stance()); };

  // Riding, as animated in blender/drift.py. held: seconds into a drift (0 when not drifting). since: seconds since he let go.
  // depth: how far into the lean. side: which way he leans, +1 is his left. turn: -1 to 1, steering right to left. strain: 0 to 1, about to lose it.
  const way = (a, side) => side > 0 ? mirrored(a) : a, D0 = DRIFT.lean.depth[0], D1 = DRIFT.lean.depth[1], lunge = DRIFT.throw.f[0], lunged = mirrored(lunge);
  let now = null, from = null, goal = null, mixT = 0, mixFor = 0.14, wasHeld = 0, wasSide = 0, upFrom = 0, last = null;
  G.ride = ({ anchors, t = 0, held = 0, since = 9, depth = 0, side = -1, turn = 0, strain = 0, press = 0 }) => {
    const dt = last === null ? 0 : Math.max(0, Math.min(0.1, t - last)); last = t; mixT += dt;
    if (held > 0 && !(wasHeld > 0)) { from = now; goal = null; mixT = 0; mixFor = 0.15; }
    if (!(held > 0) && wasHeld > 0) { from = now; goal = null; mixT = 0; upFrom = wasHeld < 0.45 ? 9 : wasHeld < 1.05 ? 0.2 : 0; mixFor = upFrom > 1 ? 0.45 : upFrom ? 0.32 : 0.2; }
    if (held > 0 && wasHeld > 0 && side !== wasSide) { from = now; goal = null; mixT = 0; mixFor = 0.22; } // the drift changed sides as it began
    wasHeld = held; wasSide = side; let a;
    const base = () => { const s = driftAt("stance", t / DRIFT.stance.time), w = clamp01(Math.abs(turn)); return w > 0.01 ? mixTurns(s, turn > 0 ? lunged : lunge, ease(w) * 0.85) : s; };
    if (held > 0) { a = driftAt("throw", held / DRIFT.throw.time); if (held > 1.2) a = mixTurns(a, driftAt("lean", (depth - D0) / (D1 - D0)), ease((held - 1.2) / 0.3)); a = way(a, side); }
    else { const u = since + upFrom, T = DRIFT.up.time; a = u < T ? mixTurns(way(driftAt("up", u / T), side), base(), ease((u - T + 0.35) / 0.35)) : base(); }
    if (from && mixT < mixFor) { // each bone keeps going round the way it started, even if the pose it is heading for moves
      a = a.slice(); const ref = goal || from; for (let j = 3; j < a.length; j += 4) if (a[j] * ref[j] + a[j + 1] * ref[j + 1] + a[j + 2] * ref[j + 2] + a[j + 3] * ref[j + 3] < 0) for (let q = 0; q < 4; q++) a[j + q] *= -1;
      goal = a; a = mixTurns(from, a, ease(mixT / mixFor), true);
    }
    now = a; a = a.slice();
    const shake = (n, k) => { const j = 3 + BONES.indexOf(n) * 4; _qa.set(a[j], a[j + 1], a[j + 2], a[j + 3]).normalize().premultiply(euler(k * Math.sin(t * 31 + j), k * 0.6 * Math.sin(t * 23 + j), k * Math.sin(t * 27 + j * 2))); a[j] = _qa.x; a[j + 1] = _qa.y; a[j + 2] = _qa.z; a[j + 3] = _qa.w; };
    if (held > 0.9 || strain > 0) { const k = (held > 0.9 ? 0.006 : 0) + strain * 0.03; shake("chest", k); shake("head", k * 1.4); shake("thighL", k * 0.5); shake("thighR", k * 0.5); }
    a[1] -= press * 70; G.turns(a);
    rig.how = "ride"; rig.belt = false; rig.pull = held > 0.5 ? 1 : held > 0 ? 0.4 : 0; th.visible = true; for (const c of G.userData.cloths) c.ground = false;
    const L = anchors[0].x >= anchors[1].x ? 0 : 1; rig.bite[0].copy(anchors[L]); rig.bite[1].copy(anchors[1 - L]); // his left hand has the left-hand hook
  };
  const _qa = new THREE.Quaternion();

  G.walk = (speed, t) => {
    free(); const low = [0, 1].map(i => sh => sh.clone().add(v((i ? -1 : 1) * 0.1, -0.5, 0.06))), idle = clipAt("idle", t);
    const last = G.walkT ?? t, dt = Math.max(0, Math.min(0.1, t - last)); G.walkT = t; G.going = (G.going || 0) + (speed - (G.going || 0)) * (1 - Math.exp(-dt * 7));
    const go = G.going, h = R_(G), walkP = PACE.walk * h, jogP = PACE.jog * h, run = clamp01((go - walkP * 1.15) / Math.max(0.1, jogP - walkP * 1.15)), some = clamp01(go / (walkP * 0.55));
    const tw = MOVES.walk.time, tj = MOVES.jog.time; G.step = (G.step || 0) + dt * go / (walkP * tw + (jogP * tj - walkP * tw) * run); // strides, counted by the ground covered, so feet never slide
    const a = mixRow(clipAt("walk", G.step * tw), clipAt("jog", G.step * tj), run);
    G.act(mixRow(idle, a, some), some < 0.02 ? { hands: low } : {});
  };
  // down on one knee, driving the thumper in with both hands
  G.kneel = k => {
    free(); const d = ease(k * 2.2), push = ease((k - 0.35) / 0.65), mixV = (a, b) => P3(a).lerp(P3(b), d);
    G.move({ hip: mixV([0, 0.94, 0], [0, 0.55 - push * 0.04, -0.09]), up: mixV([0, 1, 0.02], [0, 1, 0.2 + push * 0.32]), look: 0.35, nod: 0.3 * d,
      feet: [{ p: mixV([0.14, 0, 0.02], [0.17, 0, 0.3]), q: euler(0, 0.1) }, { p: mixV([-0.13, 0, -0.04], [-0.13, 0.07, -0.47]), q: euler(1.25 * d, -0.05) }],
      hands: [0, 1].map(i => v((i ? -1 : 1) * 0.055, 1.16 - d * 0.16 - push * 0.3 - i * 0.04 * d, 0.3 + d * 0.16)),
      elbow: [v(1, -0.2, -0.5), v(-1, -0.2, -0.5)], knee: [v(0.25, 0, 1), v(-0.1, -0.45, 1)], pelvis: 0.3 });
    th.visible = false; rig.belt = true; // both ropes on his belt while his hands are busy
  };
  // gathers, throws both hooks ahead of him, and lands hauling on them
  const LEAP = [
    { hip: [0, 0.6, -0.05], up: [0, 0.8, 0.55], fl: [0.14, 0, 0.3], fr: [-0.14, 0.02, -0.28], pl: 0.1, pr: 0.5, hl: [0.34, 0.62, -0.12], hr: [-0.34, 0.62, -0.12], aim: [0, -0.3, -1] },
    { hip: [0, 1.04, 0.05], up: [0, 1, 0.22], fl: [0.14, 0.36, 0.06], fr: [-0.12, 0.03, -0.42], pl: 0.6, pr: 1.1, hl: [0.3, 2.0, 0.0], hr: [-0.3, 2.0, 0.0], aim: [0, 0.7, -0.6] },
    { hip: [0, 1.08, 0], up: [0, 0.6, 0.8], fl: [0.16, 0.52, -0.6], fr: [-0.16, 0.7, -0.74], pl: 1.3, pr: 1.5, hl: [0.34, 1.65, 0.85], hr: [-0.34, 1.65, 0.85], aim: [0, -0.35, 1] },
    { hip: [0, 0.6, -0.3], up: [0, 0.98, 0.16], fl: [0.32, 0, 0.18], fr: [-0.32, 0, -0.02], pl: 0, pr: 0.1, hl: [0.27, 1.0, 0.3], hr: [-0.27, 1.0, 0.3], aim: [0, -0.26, 0.97] }];
  G.leap = k => {
    free("cast"); const x = clamp01(k) * (LEAP.length - 1), n = Math.min(LEAP.length - 2, Math.floor(x)), f = ease(x - n), a = LEAP[n], b = LEAP[n + 1], m = key => P3(a[key]).lerp(P3(b[key]), f), s = key => a[key] + (b[key] - a[key]) * f;
    G.move({ hip: m("hip"), up: m("up"), look: 0.75, feet: [{ p: m("fl"), q: euler(s("pl"), 0.1) }, { p: m("fr"), q: euler(s("pr"), -0.1) }], hands: [m("hl"), m("hr")], elbow: [v(1, -0.2, -0.4), v(-1, -0.2, -0.4)], knee: [v(0.25, 0, 1), v(-0.25, 0, 1)] });
    rig.dir.copy(m("aim")).normalize(); rig.out = 0.35 + 2.3 * ease((k - 0.3) / 0.5); // swung up, then thrown ahead of him
    for (const c of G.userData.cloths) c.ground = k < 0.2;
  };
  G.rest();
  return G;
}
export function driver() { return driver_(); }

// ---------------------------------------------------------------- the others
const mantle = (G, o) => G.hang({ rows: 14, cols: 20, folds: 6, ...o });
const round = [v(0, 1.52, -0.02), v(0, 1.475, -0.045), v(0, 1.36, -0.03)];

export function prophet() {
  const G = figure("prophet"); tumbler(G);
  mantle(G, { colour: "#e8dcc4", edge: "#a4623c", pins: round, width: [0.09, 0.26, 0.27, 0.3, 0.38, 0.45], depth: [0.08, 0.16, 0.19, 0.21, 0.27, 0.34], arc: 2.35, len: 1.52, rows: 10, cols: 16, seed: 1, hem: 0.02, folds: 7, lift: 0.02 });
  // staff with a sun ring
  const st = new THREE.Group(), pale = soft("#d9c7a0", { roughness: 0.6 });
  st.add(mesh(geo("staff", () => lathe([[0, -1.08], [0.012, -1.07], [0.016, -0.2], [0.02, -0.08], [0.019, 0.08], [0.015, 0.2], [0.013, 0.98], [0.026, 1.0], [0.012, 1.03], [0, 1.04]], 7)), soft("#4a3524")));
  st.add(mesh(geo("sun", () => {
    const s = new THREE.Shape(), n = 14; for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * TAU, r = i % 2 ? (i % 4 === 1 ? 0.235 : 0.2) : 0.17; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(r, 0); }
    s.holes.push(new THREE.Path().absarc(0, 0, 0.128, 0, TAU, true));
    return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 6 }).translate(0, 1.19, -0.006);
  }), pale));
  G.add2(st);
  G.follow(() => { st.position.copy(G.J.haR); st.rotation.set(0.04, 0, 0.05); });
  G.rest = () => pose(G, { ...POSES.stand, hands: [[0.3, 0.88, 0.1], [-0.33, 1.14, 0.24]], elbow: [[1, -0.3, -0.6], [-1, -0.7, -0.3]] });
  G.live = t => { const k = G.size, a = clipAt("idle", t * 0.8).slice(); for (const i of [9, 24]) { a[i] *= 0.62; a[i + 3] *= 0.25; } /* feet under the robe */ G.act(a, { hands: [sh => { const h = G.sight || 0; return v((0.3 + 0.16 * h) * k, (0.9 + 1.0 * h) * k + Math.sin(t * 1.5) * 0.008, 0.1 + 0.26 * h); }, v(-0.33 * k, 1.14 * k, 0.24 * k)], elbow: [v(1, -0.3, -0.6), v(-1, -0.7, -0.3)], yaw: Math.sin(t * 0.37) * 0.22 }); };
  G.rest(); return G;
}

export function raider() {
  const G = figure("raider", skin3); tumbler(G);
  G.hang({ colour: "#5e2a1d", pins: [v(-0.06, 1.52, -0.09), v(-0.17, 1.47, -0.12), v(-0.16, 1.3, -0.15)], width: [0.06, 0.13, 0.17, 0.2], depth: [0.035, 0.05, 0.06, 0.07], arc: 1.35, len: 0.9, rows: 10, cols: 9, folds: 4, seed: 5, hem: 0.26, lift: 0.3, ground: true });
  G.hang({ colour: "#7a3322", pins: [v(0.04, 1.53, -0.09), v(0.08, 1.46, -0.15)], width: [0.03, 0.05, 0.055], depth: [0.015, 0.015, 0.015], arc: 1.4, len: 0.7, rows: 9, cols: 3, folds: 2, seed: 2, hem: 0.1, lift: 0.6 });
  // tooth knife, pale and curved
  const knife = new THREE.Group();
  knife.add(mesh(geo("blade", () => { const s = new THREE.Shape(); s.moveTo(-0.022, 0.05); s.quadraticCurveTo(-0.026, 0.22, 0.045, 0.36); s.quadraticCurveTo(0.05, 0.2, 0.025, 0.05); return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.004); }), soft("#f2ead6", { roughness: 0.3 })));
  knife.add(mesh(geo("haft", () => lathe([[0, -0.07], [0.022, -0.06], [0.015, -0.02], [0.018, 0.05], [0.03, 0.058], [0, 0.065]], 8)), soft("#2a1d15")));
  G.add2(knife);
  // a coil of climbing line across his back, and a grapnel on it
  const coil = new THREE.Group(), tan = soft("#a88b62");
  coil.add(mesh(geo("coil", () => merged([0, 1].map(i => new THREE.TorusGeometry(0.115 - i * 0.008, 0.0085, 4, 16).rotateZ(i * 0.7).translate(i * 0.006, i * 0.004, -i * 0.012)))), tan));
  G.onChest(coil, v(0.1, 1.24, -0.175), euler(0.1, -0.2, 0.3));
  G.follow(() => { knife.position.copy(G.J.haR); knife.quaternion.setFromUnitVectors(UP, G.J.haR.clone().sub(G.J.elR).normalize().add(v(0, 0.6, 0.6)).normalize()); });
  G.rest = () => pose(G, POSES.lunge);
  // climb 0..1 hauls up over the side; near: the driver is in reach of the knife
  G.live = (t, { climb = 1, near = 0 } = {}) => {
    if (climb < 1) { const end = MOVES.climb.f.at(-1), a = mixRow(clipAt("climb", climb * MOVES.climb.time), clipAt("guard", t), ease((climb - 0.8) / 0.2)), up = end[10] * (1 - ease((climb - 0.8) / 0.2)); for (const i of [1, 10, 25]) a[i] -= up; return G.act(a); } // comes up from below the edge
    const M = MOVES.slash, c = (t % (M.time + 0.9)), cut = near * ease(c / 0.15) * (1 - ease((c - M.time + 0.2) / 0.3)); G.act(mixRow(clipAt("guard", t), clipAt("slash", c), cut), { look: 0.8 });
  };
  G.rest(); return G;
}

function drum() {
  const d = new THREE.Group();
  d.add(mesh(geo("shell", () => merged([lathe([[0.128, -0.045], [0.142, -0.036], [0.136, 0], [0.142, 0.036], [0.132, 0.045]], 11), ...[0.042, -0.042].map(y => new THREE.TorusGeometry(0.137, 0.008, 3, 12).rotateX(Math.PI / 2).translate(0, y, 0))])), soft("#7a4a2a", { side: THREE.DoubleSide })));
  d.add(mesh(geo("head", () => lathe([[0.134, 0.044], [0.09, 0.05], [0, 0.052]], 11)), soft("#dcc69a")));
  d.add(mesh(geo("mark", () => merged([new THREE.TorusGeometry(0.088, 0.0045, 3, 20).rotateX(Math.PI / 2).translate(0, 0.051, 0), ...Array.from({ length: 14 }, (_, i) => new THREE.BoxGeometry(0.004, 0.003, 0.034).translate(0, 0.0525, 0.062).rotateY(i / 14 * TAU))])), soft("#34506b")));
  return d;
}
export function child() {
  const G = figure("child"); tumbler(G);
  const k = G.size;
  mantle(G, { colour: "#a08763", edge: "#8a7354", pins: [v(0, 0.92, -0.015), v(0, 0.895, -0.035), v(0, 0.82, -0.025)], width: [0.085, 0.2, 0.22, 0.25, 0.3, 0.34], depth: [0.075, 0.12, 0.14, 0.17, 0.2, 0.22], arc: 2.3, len: 0.9, rows: 8, cols: 14, seed: 7, hem: 0.08, folds: 6, lift: 0.1 });
  const d = drum(); G.add2(d); d.position.set(0, 0.69, 0.205); d.rotation.x = 0.85;
  const n = v(0, 1, 0).applyQuaternion(d.quaternion);
  const set = ({ beat = [0, 0], look = 0, at } = {}) => {
    const hands = [0, 1].map(i => { const s = i ? -1 : 1; return d.position.clone().add(v(s * (0.182 - beat[i] * 0.1), -0.005, -0.01)).addScaledVector(n, beat[i] * 0.13); });
    let nod = (1 - look) * 0.04 - look * 0.42, turnTo = 0;
    if (at) { const to = at.clone().sub(v(0, 1.05, 0)); nod = -Math.atan2(to.y, Math.hypot(to.x, to.z)) * look; turnTo = Math.max(-1, Math.min(1, Math.atan2(to.x, to.z))) * look; }
    G.move({ hip: v(0, 0.945 * k, 0), up: v(0, 1, 0.02 - look * 0.1), look: 0.5, nod, yaw: turnTo, feet: [v(0.085, 0, 0.012), v(-0.085, 0, -0.012)], hands, elbow: [v(1, -0.6, -0.2), v(-1, -0.6, -0.2)] });
  };
  G.rest = () => set();
  G.drum = t => { const b = i => { const p = ((t / 1.1 + i * 0.5) % 1 + 1) % 1; return p < 0.25 ? Math.sin(p / 0.25 * Math.PI) : 0; }; set({ beat: [b(0), b(1)] }); };
  G.face = (x, at) => set({ look: ease(x), at });
  G.rest(); return G;
}

let crewN = 0;
export function crew(i = 0) {
  const G = figure("crew", i % 2 ? skin2 : skin); tumbler(G);
  mantle(G, { colour: ["#7d6a50", "#6f6049"][i % 2], pins: round, width: [0.09, 0.24, 0.27, 0.31], depth: [0.09, 0.25, 0.27, 0.25], arc: 1.6, len: 0.92, rows: 9, cols: 14, seed: i * 4 + crewN++, hem: 0.14, lift: 0.3 });
  // one hand down on the line at his feet
  const held = [POSES.kneel, { ...POSES.low, yaw: -0.25 }, { ...POSES.kneel, yaw: 0.35, hands: [[0.27, 0.55, 0.34], [-0.14, 0.2, 0.45]] }][i % 3];
  G.rest = () => pose(G, held); G.live = (t, { stand } = {}) => stand ? G.act(clipAt("idle", t * 0.75 + i * 1.3)) : alive(G, held, t + i * 1.7);
  G.rest(); return G;
}

export function crouched(kind) {
  if (kind === "prophet") {
    const G = figure("prophet"); tumbler(G);
    mantle(G, { colour: "#e8dcc4", edge: "#a4623c", pins: round, width: [0.09, 0.27, 0.31, 0.38], depth: [0.08, 0.17, 0.21, 0.27], arc: 2.0, len: 1.08, rows: 9, cols: 16, seed: 1, hem: 0.03, lift: 0.3 });
    G.rest = () => pose(G, POSES.kneel); G.live = t => alive(G, POSES.kneel, t); G.rest(); return G;
  }
  const G = figure("child"); tumbler(G);
  mantle(G, { colour: "#a08763", edge: "#8a7354", pins: [v(0, 0.92, -0.015), v(0, 0.895, -0.035), v(0, 0.82, -0.025)], width: [0.085, 0.2, 0.25, 0.3], depth: [0.075, 0.12, 0.17, 0.2], arc: 2.1, len: 0.72, rows: 9, cols: 16, seed: 7, hem: 0.06, lift: 0.3 });
  G.rest = () => pose(G, POSES.crouch); G.live = t => alive(G, POSES.crouch, t); G.rest(); return G;
}

// kept for older callers
export function person(o = {}) {
  const make = { stand: prophet, drive: driver, crouch: crew, lunge: raider, hold: child };
  return (make[o.kind || o.pose] || crew)();
}
