// The sand that moves with a worm. Each frame every body's path is drawn, seen from above, as a
// ribbon into two height maps: a fine one round the worm and a coarse one that holds the long track.
// Both windows move only by whole texels, and every value in them belongs to a place on the ground,
// so nothing crawls. The sand shader adds the map to the dune before it works out its normals.
//   r: sand raised (m)   g: how churned   b: sand cut down (m)   a: under or against the hide
import * as THREE from "three";

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bell = x => Math.exp(-x * x);

// lateral offsets of the ribbon's points, metres, + along frame().b
const FULL = [1, 2, 3, 3.8, 4.5, 5.2, 6, 7, 8, 9, 10, 11, 12.2, 13.5, 15, 17, 19.5, 23], LITE = [2, 3.6, 4.8, 6.2, 7.6, 9.2, 11, 13.5, 17, 23];
const AHEAD = 32;       // the bow swell reaches this far past the mouth
const TLAT = [-19, -13, -10, -8, -6.5, -5, -3.5, -1.8, 0, 1.8, 3.5, 5, 6.5, 8, 10, 13, 19];
const TN = 160, TSTEP = 3, TLIFE = 390; // the track settles over this many metres

export function buildSwell(height, few, lite) {
  const half = lite ? LITE : FULL, LAT = [...half.map(v => -v).reverse(), 0, ...half], STEP = lite ? 4 : 2.5;
  const RES = few ? 256 : 512;
  const target = () => new THREE.WebGLRenderTarget(RES, RES, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  const win = [{ rt: target(), size: 288, c: new THREE.Vector2() }, { rt: target(), size: 1024, c: new THREE.Vector2() }];
  const uniforms = {
    uSwN: { value: win[0].rt.texture }, uSwF: { value: win[1].rt.texture },
    uWN: { value: new THREE.Vector3(0, 0, 1 / win[0].size) }, uWF: { value: new THREE.Vector3(0, 0, 1 / win[1].size) },
    uSwOn: { value: 0 }
  };

  const uW = { value: new THREE.Vector3() };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uW }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: "attribute vec4 v;uniform vec3 uW;varying vec4 k;void main(){k=v;gl_Position=vec4((position.xz-uW.xy)*uW.z*2.,0.,1.);}",
    fragmentShader: "varying vec4 k;void main(){gl_FragColor=k;}"
  });
  const scene = new THREE.Scene(), cam = new THREE.Camera();
  const ribbon = (rows, cols) => {
    const g = new THREE.BufferGeometry(), ix = [];
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("v", new THREE.BufferAttribute(new Float32Array(rows * cols * 4), 4).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j; ix.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols); }
    g.setIndex(ix);
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); return m;
  };

  const states = new Map();
  const F = { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), b: new THREE.Vector3() };
  function stateFor(body) {
    let S = states.get(body);
    if (S) return S;
    const rows = Math.ceil((body.length + AHEAD) / STEP) + 1;
    S = {
      rows, mesh: ribbon(rows, LAT.length), track: ribbon(TN + 1, TLAT.length), pts: [], dist: 0, head: null,
      sec: Array.from({ length: rows }, () => ({ x: 0, z: 0, bx: 1, bz: 0 }))
    };
    states.set(body, S); return S;
  }

  // the worm and the swell ahead of it
  function shapeBody(body, S) {
    const P = S.mesh.geometry.attributes.position.array, V = S.mesh.geometry.attributes.v.array, R = body.R, cols = LAT.length;
    for (let i = 0; i < S.rows; i++) {
      const s = Math.min(body.length, -AHEAD + i * STEP), on = Math.max(0, s), q = Math.max(0, -s);
      body.frame(on, F);
      const bl = Math.hypot(F.b.x, F.b.z) || 1, bx = F.b.x / bl, bz = F.b.z / bl;
      const tl = Math.hypot(F.t.x, F.t.z) || 1, cx = F.p.x + F.t.x / tl * q, cz = F.p.z + F.t.z / tl * q;
      const sec = S.sec[i]; sec.x = cx; sec.z = cz; sec.bx = bx; sec.bz = bz;
      const taper = on > 100 ? Math.max(0.1, 1 - Math.pow((on - 100) / 80, 1.7) * 0.86) : 1;
      const rad = R * 1.05 * taper, cy = F.p.y, roll = (F.u.x * bx + F.u.z * bz) * rad;
      const slip = body.slipAt ? body.slipAt(on) : 0, ends = 1 - smooth(body.length - 14, body.length, s);
      const amp = Math.min(3.0, Math.max(0, Math.abs(slip) - 0.7) * 0.27) * Math.sqrt(taper) * smooth(-10, 8, s) * ends;
      for (let j = 0; j < cols; j++) {
        const d = LAT[j], ad = Math.abs(d), sg = Math.sign(d), x = cx + bx * d, z = cz + bz * d, h = height(x, z), k = i * cols + j;
        // the sand meets the hide at dm, further out on the side the worm has rolled its riders to
        const dm = Math.max(3.75 * taper, roll * sg + 3.05 * taper);
        const meet = cy + Math.sqrt(Math.max(0, rad * rad - dm * dm));
        const low = 1 - smooth(3, 10, cy - h); // a body lifted clear leaves the sand alone
        const e = Math.max(-3.5, Math.min(3.4, meet - h));
        const out = 1 - smooth(dm, dm + 11 * taper + 3, ad), collar = 0.22 * bell((ad - dm - 0.6) / 1.8) * taper;
        let rise = (Math.max(0, e) * out * out + collar) * ends, cut = Math.max(0, -e) * (1 - smooth(dm, dm + 5, ad)) * ends;
        let churn = (1 - smooth(dm + 1.5, dm + 8, ad)) * ends, core = (1 - smooth(dm - 0.5, dm + 1.3, ad)) * ends;
        if (amp > 0 && sg === Math.sign(slip)) {
          const dc = dm + 4.6, w = ad < dc ? Math.pow(smooth(dm - 1.5, dc, ad), 1.25) : Math.exp(-Math.pow((ad - dc) / 3.1, 1.35)); // a peaked crest, like a breaking wave
          rise += amp * w; churn = Math.max(churn, smooth(dm - 1, dm + 1, ad) * (1 - smooth(dc + 3, dc + 8, ad)) * Math.min(1, amp / 1.5));
        }
        if (q > 0) { // ahead of the mouth: a rounded heap pushed along
          const bow = 2.5 * bell((q - 6) / 11) * (1 - smooth(20, AHEAD, q)) * bell(d / (7.5 + q * 0.28));
          const join = 1 - smooth(0, 12, q);
          rise = Math.max(rise * join, bow); cut *= join; core *= 1 - smooth(0, 5, q);
          churn = Math.max(churn * join, Math.min(1, bow * 0.75));
        }
        rise *= low; churn *= low; cut *= low; core *= low;
        if (j === 0 || j === cols - 1 || i === 0 || i === S.rows - 1) rise = churn = cut = core = 0;
        P[k * 3] = x; P[k * 3 + 2] = z;
        V[k * 4] = rise; V[k * 4 + 1] = churn; V[k * 4 + 2] = cut; V[k * 4 + 3] = core;
      }
    }
    S.mesh.geometry.attributes.position.needsUpdate = S.mesh.geometry.attributes.v.needsUpdate = true;
  }

  // what is left behind: two broken ridges round a sunken middle, laid once and then only settling
  function shapeTrack(body, S) {
    body.frame(Math.min(body.length, 150), F);
    const head = S.sec[Math.round(AHEAD / STEP)];
    if (S.head && Math.hypot(head.x - S.head.x, head.z - S.head.z) > 25) { S.pts.length = 0; S.head = null; } // moved by hand: start clean
    if (S.head) S.dist += Math.hypot(head.x - S.head.x, head.z - S.head.z);
    S.head = { x: head.x, z: head.z };
    const bl = Math.hypot(F.b.x, F.b.z) || 1, bx = F.b.x / bl, bz = F.b.z / bl, last = S.pts[0];
    const now = () => {
      const slip = body.slipAt ? body.slipAt(150) : 0, throwUp = Math.min(1.6, Math.abs(slip) * 0.16);
      return {
        x: F.p.x, z: F.p.z, bx, bz, at: S.dist,
        v: TLAT.map((o, j) => {
          const a = Math.abs(o), side = Math.sign(o) === Math.sign(slip) ? throwUp : 0, edge = j === 0 || j === TLAT.length - 1;
          return edge ? [0, 0, 0] : [1.15 * bell((a - 5.2) / 2.3) + side * bell((a - 8.5) / 3.5), 1 - smooth(6.5, 12, a), 0.7 * bell(a / 3)];
        })
      };
    };
    if (!last || Math.hypot(F.p.x - last.x, F.p.z - last.z) > TSTEP) { S.pts.unshift(now()); if (S.pts.length > TN) S.pts.pop(); }
    const P = S.track.geometry.attributes.position.array, V = S.track.geometry.attributes.v.array, cols = TLAT.length, live = now();
    for (let i = 0; i <= TN; i++) {
      const pt = i === 0 ? live : S.pts[Math.min(i - 1, S.pts.length - 1)], age = S.dist - pt.at;
      const fade = 1 - smooth(30, TLIFE, age), churn = 1 - smooth(140, TLIFE, age), wide = 1 + Math.min(0.7, age / 420);
      const end = i >= S.pts.length || i === TN ? 0 : 1;
      for (let j = 0; j < cols; j++) {
        const k = i * cols + j, o = TLAT[j] * wide, v = pt.v[j];
        P[k * 3] = pt.x + pt.bx * o; P[k * 3 + 2] = pt.z + pt.bz * o;
        V[k * 4] = v[0] * fade * end; V[k * 4 + 1] = v[1] * churn * end; V[k * 4 + 2] = v[2] * fade * end; V[k * 4 + 3] = 0;
      }
    }
    S.track.geometry.attributes.position.needsUpdate = S.track.geometry.attributes.v.needsUpdate = true;
  }

  const bounds = new THREE.Box2(), pt = new THREE.Vector2(), mid = new THREE.Vector2();
  let dirty = false, cleared = false, live = [];

  function update(bodies) {
    live = bodies.filter(b => b.on);
    for (const [body, S] of states) if (!body.on) { S.mesh.visible = S.track.visible = false; S.pts.length = 0; S.head = null; }
    if (!live.length) { if (!cleared) dirty = true; uniforms.uSwOn.value = 0; return; }
    for (const body of live) { const S = stateFor(body); S.mesh.visible = S.track.visible = true; shapeBody(body, S); shapeTrack(body, S); }
    const first = states.get(live[0]);
    for (let n = 0; n < 2; n++) {
      bounds.makeEmpty();
      for (const c of first.sec) bounds.expandByPoint(pt.set(c.x, c.z));
      if (n) for (const c of first.pts) bounds.expandByPoint(pt.set(c.x, c.z));
      bounds.getCenter(mid);
      const w = win[n], q = w.size / RES;
      w.c.set(Math.round(mid.x / q) * q, Math.round(mid.y / q) * q);
    }
    uniforms.uWN.value.set(win[0].c.x, win[0].c.y, 1 / win[0].size);
    uniforms.uWF.value.set(win[1].c.x, win[1].c.y, 1 / win[1].size);
    uniforms.uSwOn.value = 1; dirty = true; cleared = false;
  }

  // drawn from inside the main render (the first thing in it), which is where the renderer is to hand
  const oldClear = new THREE.Color();
  function draw(renderer) {
    if (!dirty) return;
    dirty = false; cleared = !live.length;
    const rt = renderer.getRenderTarget(), auto = renderer.autoClear, alpha = renderer.getClearAlpha(), shadow = renderer.shadowMap.autoUpdate;
    renderer.getClearColor(oldClear); renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0x000000, 0);
    for (const w of win) { uW.value.set(w.c.x, w.c.y, 1 / w.size); renderer.setRenderTarget(w.rt); renderer.clear(); renderer.render(scene, cam); }
    renderer.setRenderTarget(rt); renderer.setClearColor(oldClear, alpha); renderer.autoClear = auto; renderer.shadowMap.autoUpdate = shadow;
  }

  // the same shape read on the CPU, for people and dust that land on it
  function at(x, z) {
    let best = 0;
    for (const body of live) {
      const S = states.get(body);
      if (!S) continue;
      let n = -1, nd = 900;
      for (let i = 0; i < S.rows; i++) { const c = S.sec[i], d = (x - c.x) ** 2 + (z - c.z) ** 2; if (d < nd) { nd = d; n = i; } }
      if (n >= 0) {
        const c = S.sec[n], d = (x - c.x) * c.bx + (z - c.z) * c.bz, V = S.mesh.geometry.attributes.v.array, cols = LAT.length;
        if (d > LAT[0] && d < LAT[cols - 1]) {
          let j = 1; while (LAT[j] < d) j++;
          const f = (d - LAT[j - 1]) / (LAT[j] - LAT[j - 1]), a = (n * cols + j - 1) * 4, b = a + 4;
          const v = V[a] - V[a + 2] + (V[b] - V[b + 2] - V[a] + V[a + 2]) * f;
          if (Math.abs(v) > Math.abs(best)) best = v;
          continue;
        }
      }
      for (const p of S.pts) {
        const dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz > 100) continue;
        const d = Math.abs(dx * p.bx + dz * p.bz), v = 1.15 * bell((d - 5.2) / 2.3) * (1 - smooth(30, TLIFE, S.dist - p.at));
        if (v > best) best = v;
        break;
      }
    }
    return best;
  }

  return { uniforms, update, draw, at };
}

// for any shader that already has GLSL_H: how far the sand is raised at a point
export const GLSL_SWELL = `
uniform sampler2D uSwN,uSwF;uniform vec3 uWN,uWF;uniform float uSwOn;
vec4 swellAt(vec2 p){
 if(uSwOn<.5)return vec4(0.);
 vec2 a=(p-uWN.xy)*uWN.z,b=(p-uWF.xy)*uWF.z;
 float n=1.-smoothstep(.42,.49,max(abs(a.x),abs(a.y)));
 vec4 f=texture2D(uSwF,b+.5)*(1.-smoothstep(.45,.495,max(abs(b.x),abs(b.y))));
 return n>0.?mix(f,texture2D(uSwN,a+.5),n):f;
}
// torn, lumpy sand, fixed to the ground so the worm ploughs through it
float lumps(vec2 p,vec4 s,float fade){
 if(s.g<.004)return 0.;
 vec2 q=p+(vec2(vn(p/4.3+19.),vn(p/4.3+41.))-.5)*5.; // bent, so the clods never line up in rows
 float big=vn(q/3.9+7.)-.5,patchy=smoothstep(.25,.75,vn(p/9.+2.)),mid=1.-abs(2.*vn(vec2(q.x*.8+q.y*.6,q.y*.8-q.x*.6)/1.9+3.)-1.)-.62;
 return s.g*(1.-.82*s.a)*fade*(big*.6+mid*.22*patchy)*(.5+.5*min(1.,s.r))*(1.-.85*smoothstep(.8,2.4,s.r)); // the wave face slides smooth
}
float swellH(vec2 p,vec4 s,float fade){return s.r-s.b+lumps(p,s,fade);}
`;
