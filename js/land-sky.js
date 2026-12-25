// Times of day, the sandstorm, and the sand that streams past in it.
import * as THREE from "three";

// sun: [direction x, height, direction z]. fog is exp2 density.
const MOODS = {
  dawn: { sun: [-0.3, 0.22, -0.95], light: "#ffc6ac", power: 2.7, hemiSky: "#c6c0ce", hemiGround: "#967060", fill: 1.45, haze: "#cfb7ac", fog: 0.0017, top: "#8e97ac", glow: "#ffcab0", disc: 1, moon: 0.45, dust: "#e3b99c", dustDark: "#8f6450" },
  morning: { sun: [-0.78, 0.36, -0.42], light: "#ffdcae", power: 3.6, hemiSky: "#d9d3c2", hemiGround: "#a8703f", fill: 1.15, haze: "#dcc6a0", fog: 0.00125, top: "#a9b3b0", glow: "#ffe3b0", disc: 1, moon: 0.34, dust: "#ecc48c", dustDark: "#a06c3c" },
  noon: { sun: [-0.45, 1.15, -0.25], light: "#fff1da", power: 2.6, hemiSky: "#e8e3d2", hemiGround: "#b89064", fill: 1.75, haze: "#ded7c2", fog: 0.0031, top: "#c3c6bc", glow: "#fff3d8", disc: 0.6, moon: 0.12, dust: "#e6d3ae", dustDark: "#ac8a62" },
  gold: { sun: [-0.92, 0.23, -0.2], light: "#ffb772", power: 3.8, hemiSky: "#c9c2ba", hemiGround: "#a5744c", fill: 1.55, haze: "#dab68a", fog: 0.0014, top: "#98999c", glow: "#ffc070", disc: 1, moon: 0.3, dust: "#eeb46c", dustDark: "#8e522a" },
  storm: { sun: [-0.7, 0.5, -0.5], light: "#ecb888", power: 2.1, hemiSky: "#d6b590", hemiGround: "#92603c", fill: 1.95, haze: "#c49c72", fog: 0.0038, top: "#96795f", glow: "#d9a874", disc: 0, moon: 0, dust: "#c4915f", dustDark: "#6e4a2e" },
  dusk: { sun: [-0.55, 0.25, 0.8], light: "#ffa884", power: 3.7, hemiSky: "#c0bfd6", hemiGround: "#9c7260", fill: 2.15, haze: "#c8a498", fog: 0.0016, top: "#6b7290", glow: "#ffa468", disc: 1, moon: 0.6, dust: "#bd8a76", dustDark: "#5e3e3a" }
};
const NUM = ["power", "fill", "fog", "disc", "moon"], COL = ["light", "hemiSky", "hemiGround", "haze", "top", "glow", "dust", "dustDark"];
const make = m => { const o = { sun: new THREE.Vector3(...m.sun).normalize() }; for (const k of NUM) o[k] = m[k]; for (const k of COL) o[k] = new THREE.Color(m[k]); return o; };
const STORM_HAZE = new THREE.Color("#c39a6e"), STORM_FOG = 0.027;

export function buildSky({ scene, sun, hemi, sky, moons, dust, SUN, WIND, streaks: N }) {
  const cur = make(MOODS.morning), from = make(MOODS.morning), to = make(MOODS.morning);
  let k = 1, dur = 0, dirty = true, shown = -1;
  // the title has its own low sun, so the light can run along the worm's back. Let go, it eases back to the hour of the day
  const low = new THREE.Vector3(), LOW = new THREE.Color("#ffb468"), GLOW = new THREE.Color("#ffc47c"); let lean = 0, held = false;
  const lowSun = d => { held = !!d; if (d) { low.copy(d).normalize(); lean = 1; } dirty = true; };
  const copy = (a, b) => { a.sun.copy(b.sun); for (const n of NUM) a[n] = b[n]; for (const n of COL) a[n].copy(b[n]); };

  function mood(name, seconds = 0) {
    const m = MOODS[name];
    if (!m) return;
    copy(from, cur); copy(to, make(m)); dur = seconds; k = seconds > 0 ? 0 : 1; if (k === 1) copy(cur, to); dirty = true;
  }

  // streaming sand: long thin streaks and a few broad soft sheets, wrapped in a box round the camera
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(N * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  g.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = N;
  const su = { uOff: { value: new THREE.Vector2() }, uT: { value: 0 }, uS: { value: 0 }, uC: { value: new THREE.Color() }, uW: { value: WIND } };
  const streaks = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: su, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 seed;uniform vec2 uOff,uW;uniform float uT,uS;varying vec2 q;varying float a,big,tone;
      void main(){
        big=step(.93,seed.w);
        vec3 box=vec3(64.,18.,64.);
        float sp=.75+.5*fract(seed.w*17.);
        vec3 p=seed.xyz*box;p.xz+=uOff*sp;
        p.y+=sin(uT*1.7+seed.x*40.)*.6;p.xz+=vec2(sin(uT*.9+seed.y*50.),cos(uT*1.1+seed.z*50.))*.8;
        vec3 c=cameraPosition-vec3(0.,4.,0.);
        p=mod(p-c+box*.5,box)-box*.5+c;
        vec3 dir=normalize(vec3(uW.x,sin(uT*2.3+seed.z*30.)*.07,uW.y));
        vec3 view=p-cameraPosition;float d=length(view);
        vec3 side=normalize(cross(dir,view));
        float len=mix(.16+.75*pow(fract(seed.w*7.),2.),8.,big),wid=mix(.016+.032*fract(seed.w*31.),3.4,big);
        p+=dir*position.x*len+side*position.y*wid;
        q=position.xy;tone=fract(seed.w*53.);
        a=uS*smoothstep(1.5,mix(4.,12.,big),d)*(1.-smoothstep(24.,31.,d))*mix(.6,.3,big);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `uniform vec3 uC;uniform float uT;varying vec2 q;varying float a,big,tone;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){
        float s=(1.-q.x*q.x)*(1.-q.y*q.y);
        float k=a*s*s;
        float roll=0.;
        if(big>.5){roll=n(q*vec2(3.,2.)+tone*40.+vec2(uT*1.1,0.))*.65+n(q*vec2(8.,5.)+tone*17.+vec2(uT*2.3,0.))*.35;k*=smoothstep(.32,.75,roll)*1.9;}
        if(k<.004)discard;
        gl_FragColor=vec4(uC*mix(.72+.62*tone,.55+.95*roll*tone+.25*roll,big),k);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  streaks.frustumCulled = false; streaks.renderOrder = 6; streaks.visible = false; scene.add(streaks);

  function update(dt, cam, storm) {
    const s = Math.min(1, Math.max(0, storm));
    if (k < 1) {
      k = Math.min(1, k + dt / dur);
      const e = k * k * (3 - 2 * k);
      cur.sun.lerpVectors(from.sun, to.sun, e).normalize();
      for (const n of NUM) cur[n] = from[n] + (to[n] - from[n]) * e;
      for (const n of COL) cur[n].lerpColors(from[n], to[n], e);
      dirty = true;
    }
    if (!held && lean > 0) { lean = Math.max(0, lean - dt / 2.4); dirty = true; }
    streaks.visible = s > 0.01;
    if (streaks.visible) {
      su.uS.value = Math.min(1, s * 1.15); su.uT.value = (su.uT.value + dt) % 1000;
      const o = su.uOff.value; o.x = (o.x + WIND.x * 26 * dt) % 6400; o.y = (o.y + WIND.y * 26 * dt) % 6400;
    }
    if (!dirty && s === shown) return;
    dirty = false; shown = s;
    const w = lean * lean * (3 - 2 * lean);
    SUN.copy(cur.sun).lerp(low, w).normalize();
    sun.color.copy(cur.light).lerp(LOW, w); sun.intensity = (cur.power + (5.4 - cur.power) * w) * (1 - 0.68 * s);
    hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround); hemi.intensity = cur.fill * (1 - 0.1 * s) * (1 + 0.15 * w);
    const haze = scene.fog.color.copy(cur.haze).lerp(STORM_HAZE, s * 0.85);
    scene.fog.density = cur.fog * Math.pow(STORM_FOG / cur.fog, s) * (1 - 0.4 * w);
    const u = sky.material.uniforms;
    u.haze.value.copy(haze); u.top.value.copy(cur.top).lerp(haze, Math.min(1, s * 1.3)); u.glow.value.copy(cur.glow).lerp(GLOW, w).lerp(haze, s); u.near.value = w; u.disc.value = (cur.disc + (1 - cur.disc) * w) * Math.max(0, 1 - s * 3); u.murk.value = Math.min(1, s * 1.4);
    for (const m of moons.children) m.material.opacity = cur.moon * Math.max(0, 1 - s * 4);
    const du = dust.uniforms;
    du.c.value.copy(cur.dust).lerp(haze, s * 0.5); du.dark.value.copy(cur.dustDark).lerp(haze, s * 0.5); du.haze.value.copy(haze); du.fogD.value = scene.fog.density;
    su.uC.value.copy(haze).multiplyScalar(1.12);
  }

  return { mood, lowSun, update, thin(k) { g.instanceCount = Math.round(N * k); } };
}
