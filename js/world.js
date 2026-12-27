// Desert: sky, dunes, rock, moons, dust. The dune shape is one function,
// written twice (here and in GLSL) and fed by the same table, so feet and sand agree.
import * as THREE from "three";
import { buildSwell, GLSL_SWELL } from "./land-swell.js";
import { buildSky } from "./land-sky.js";
import { level, solid } from "./level.js";
export { GLSL_SWELL };

const N = 256;
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const rng = mulberry(1965);
const table = new Float32Array(N * N);
for (let i = 0; i < table.length; i++) table[i] = rng();
export const noiseTex = new THREE.DataTexture(table, N, N, THREE.RedFormat, THREE.FloatType);
noiseTex.needsUpdate = true;
// The same table again in eight bits, four different noises to a point. The chip blends between its points by itself, so one read
// does the work of four. Good enough for colour, too coarse for the height of the ground.
export const noise8 = (() => {
  const d = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) for (let k = 0; k < 4; k++) d[i * 4 + k] = table[(i + k * 9341) % (N * N)] * 255;
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapNearestFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
})();

export function vn(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const T = (a, b) => table[(b & 255) * N + (a & 255)];
  return (T(ix, iy) * (1 - u) + T(ix + 1, iy) * u) * (1 - v) + (T(ix, iy + 1) * (1 - u) + T(ix + 1, iy + 1) * u) * v;
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const WIND = new THREE.Vector2(Math.cos(0.5), Math.sin(0.5));
const WIND2 = new THREE.Vector2(Math.cos(0.95), Math.sin(0.95));

function dune(x, y, L, A, d, s) {
  const w = (vn(x / (L * 1.3) + s, y / (L * 1.3) + s) - 0.5) * L * 0.9 + (vn(x / (L * 0.4) + s * 2, y / (L * 0.4) + s * 2) - 0.5) * L * 0.16;
  const u = (x * d.x + y * d.y + w) / L, c = Math.floor(u), t = u - c;
  const a = Math.pow(t / 0.7, 1.5), b = Math.pow(Math.max(0, 1 - (t - 0.7) / 0.3), 1.35), m = Math.min(1, Math.max(0, 0.5 + 0.5 * (b - a) / 0.05));
  const prof = b * (1 - m) + a * m - 0.05 * m * (1 - m); // the crest is sharp but rounded over about two metres
  const along = (-x * d.y + y * d.x) / (L * 1.1);
  return prof * A * (0.15 + 0.85 * ss(0.15, 0.75, vn(c * 7.37 + s, along + s)));
}
export function height(x, y) {
  return dune(x, y, 260, 30, WIND, 3) + dune(x, y, 78, 5, WIND2, 17) + (vn(x / 35, y / 35) - 0.5) * 1.6 + (bumps.length ? bumpAt(x, y) : 0);
}
// Where the ground itself moves: sand that opens (below nothing) or rolls (above it). Each is { x, z, r, h }: round, h metres in the middle, nothing at r.
// Everything that stands on the sand or draws it reads the same list, so a worm goes over a ridge and a pit has real sides.
const BUMPS = 6, uBump = { value: Array.from({ length: BUMPS }, () => new THREE.Vector4(0, 0, 1, 0)) }, uBumps = { value: 0 }; let bumps = [];
export function setBumps(list) { bumps = list.filter(b => Math.abs(b.h) > 0.01).slice(0, BUMPS); uBumps.value = bumps.length; bumps.forEach((b, i) => uBump.value[i].set(b.x, b.z, b.r, b.h)); }
function bumpAt(x, y) { let q = 0; for (const b of bumps) { const k = 1 - ((x - b.x) ** 2 + (y - b.z) ** 2) / (b.r * b.r); if (k > 0) q += b.h * k * k; } return q; }
// patches of spice: the same way, as many as can be seen at once
export const SPICES = 12; const uSpice = { value: Array.from({ length: SPICES }, () => new THREE.Vector4(0, 0, 1, 0)) }, uSpices = { value: 0 };
export function setSpice(list) { uSpices.value = Math.min(SPICES, list.length); for (let i = 0; i < uSpices.value; i++) uSpice.value[i].set(list[i].x, list[i].z, list[i].r * 1.25, list[i].left); }
const GLSL_SPICE = `uniform vec4 uSpice[${SPICES}];uniform int uSpices;uniform vec3 cS;
float spiceAt(vec2 p){float y=-1.;for(int i=0;i<${SPICES};i++){if(i>=uSpices)break;vec4 b=uSpice[i];vec2 d=p-b.xy;y=max(y,(1.-dot(d,d)/(b.z*b.z))-1.6*(1.-b.w));}return y;}
vec3 spiced(vec3 col,vec2 wp,float rough,float near){float k=spiceAt(wp);if(k<-.6)return col;float s=smoothstep(-.05,.6,k+(rough-.5)*.8);vec2 g=floor(wp*7.);float h=fract(sin(dot(g,vec2(41.3,289.1)))*43758.5453);
return mix(col,cS*(.8+.4*rough),s*.86)+vec3(1.,.55,.2)*step(.985,h)*s*near*.7;}
`;
const GLSL_BUMP = `
uniform vec4 uBump[${BUMPS}];uniform int uBumps;
float bump(vec2 p){float y=0.;for(int i=0;i<${BUMPS};i++){if(i>=uBumps)break;vec4 b=uBump[i];vec2 d=p-b.xy;float k=1.-dot(d,d)/(b.z*b.z);if(k>0.)y+=b.w*k*k;}return y;}
vec2 bumpS(vec2 p){vec2 g=vec2(0.);for(int i=0;i<${BUMPS};i++){if(i>=uBumps)break;vec4 b=uBump[i];vec2 d=p-b.xy;float k=1.-dot(d,d)/(b.z*b.z);if(k>0.)g+=4.*b.w*k*d/(b.z*b.z);}return g;}
`;

export const GLSL_H = `
uniform highp sampler2D uNoise;
const vec2 W1=vec2(${WIND.x.toFixed(6)},${WIND.y.toFixed(6)});
const vec2 W2=vec2(${WIND2.x.toFixed(6)},${WIND2.y.toFixed(6)});
float T(ivec2 i){return texelFetch(uNoise,i&255,0).r;}
float vn(vec2 p){vec2 i=floor(p),f=p-i;vec2 u=f*f*f*(f*(f*6.-15.)+10.);ivec2 k=ivec2(i);
 return mix(mix(T(k),T(k+ivec2(1,0)),u.x),mix(T(k+ivec2(0,1)),T(k+ivec2(1,1)),u.x),u.y);}
float dune(vec2 p,float L,float A,vec2 d,float s){
 float w=(vn(p/(L*1.3)+s)-.5)*L*.9+(vn(p/(L*.4)+s*2.)-.5)*L*.16;
 float u=(dot(p,d)+w)/L;float c=floor(u);float t=u-c;
 float a=pow(t/.7,1.5),b=pow(max(0.,1.-(t-.7)/.3),1.35),m=clamp(.5+.5*(b-a)/.05,0.,1.);float prof=mix(b,a,m)-.05*m*(1.-m);
 float along=dot(p,vec2(-d.y,d.x))/(L*1.1);
 return prof*A*(.15+.85*smoothstep(.15,.75,vn(vec2(c*7.37+s,along+s))));}
float H0(vec2 p){return dune(p,260.,30.,W1,3.)+dune(p,78.,5.,W2,17.)+(vn(p/35.)-.5)*1.6;}
` + GLSL_BUMP + `float H(vec2 p){return H0(p)+bump(p);}
`;

// what a surface's colours are made from. The quick kind has the cheap noise and not the height of the dunes, which is worked out at the corners instead
const GLSL_QUICK = `
uniform sampler2D uNoise8;
const vec2 W1=vec2(${WIND.x.toFixed(6)},${WIND.y.toFixed(6)});
vec4 vn4(vec2 p){vec2 i=floor(p),f=p-i;return texture2D(uNoise8,(i+f*f*f*(f*(f*6.-15.)+10.)+.5)/256.);}
float vn(vec2 p){return vn4(p).r;}
` + GLSL_BUMP;
// The full kind, for what is drawn at every point: the exact noise for the height of the dunes, and for everything else the quick table, which gives the same
// value for one read instead of four. Always from its sharpest copy, so it can be asked for inside an if.
export const GLSL_FULL = GLSL_H.replace(/\bvn\(/g, "vx(") + `
uniform sampler2D uNoise8;
float vn(vec2 p){vec2 i=floor(p),f=p-i;return textureLod(uNoise8,(i+f*f*f*(f*(f*6.-15.)+10.)+.5)/256.,0.).r;}
`;
export const glslColour = full => full ? GLSL_FULL : GLSL_QUICK;
export const noises = () => ({ uNoise: { value: noiseTex }, uNoise8: { value: noise8 }, uBump, uBumps });

// The quick sand's far dunes. Their slopes are drawn into a map of the land round the camera, a strip at a time, a second or so before
// they are needed, and each pixel then reads its slope from there. Without it the crests go soft where the mesh is coarse.
function landMap() {
  const RES = 512, CELL = 3, SIZE = RES * CELL, ROWS = 12, target = () => new THREE.WebGLRenderTarget(RES, RES, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
  let shown = { rt: target(), x: 1e9, z: 1e9 }, next = { rt: target(), x: 0, z: 0 }, row = -1;
  const at = { value: new THREE.Vector3(0, 0, 1 / SIZE) }, uniforms = { uLand: { value: shown.rt.texture }, uLandAt: { value: new THREE.Vector3(1e9, 1e9, 1 / SIZE) } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...noises(), at },
    vertexShader: "varying vec2 p;uniform vec3 at;void main(){p=at.xy+position.xy*.5/at.z;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: GLSL_H + "varying vec2 p;void main(){float h=H0(p);gl_FragColor=vec4(h-H0(p+vec2(1.2,0.)),h-H0(p+vec2(0.,1.2)),0.,1.)/1.2;}" }));
  quad.frustumCulled = false; const scene = new THREE.Scene(), cam = new THREE.Camera(); scene.add(quad);
  function draw(r, c) {
    const off = Math.hypot(c.x - shown.x, c.z - shown.z), all = off > SIZE * 0.3;
    if (row < 0 && off > 90 || all && Math.hypot(c.x - next.x, c.z - next.z) > SIZE * 0.3) { next.x = Math.round(c.x / CELL) * CELL; next.z = Math.round(c.z / CELL) * CELL; row = 0; }
    if (row < 0) return;
    const rt = r.getRenderTarget(), auto = r.autoClear, sh = r.shadowMap.autoUpdate, n = all ? RES : ROWS; r.autoClear = false; r.shadowMap.autoUpdate = false;
    at.value.set(next.x, next.z, 1 / SIZE); next.rt.scissorTest = true; next.rt.scissor.set(0, row, RES, n); r.setRenderTarget(next.rt); r.render(scene, cam); r.setRenderTarget(rt); r.autoClear = auto; r.shadowMap.autoUpdate = sh;
    if ((row += n) < RES) return;
    [shown, next] = [next, shown]; row = -1; uniforms.uLand.value = shown.rt.texture; uniforms.uLandAt.value.set(shown.x, shown.z, 1 / SIZE);
  }
  return { uniforms, draw };
}

export const SUN = new THREE.Vector3(-0.78, 0.36, -0.42).normalize();
const HAZE = new THREE.Color("#dcc6a0");

export function buildWorld(scene) {
  scene.fog = new THREE.FogExp2(HAZE, 0.00115);

  // sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: SUN }, haze: { value: HAZE }, top: { value: new THREE.Color("#a9b3b0") }, glow: { value: new THREE.Color("#ffe3b0") }, disc: { value: 1 }, murk: { value: 0 }, near: { value: 0 } },
    vertexShader: "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 d;uniform vec3 sun,haze,top,glow;uniform float disc,murk,near;
      void main(){vec3 v=normalize(d);float s=max(0.,dot(v,sun));
      vec3 c=mix(haze,top,smoothstep(.06,.95,v.y));
      c=mix(c,glow,pow(s,6.)*.45);c+=glow*(pow(s,90.)*.5*disc);c+=vec3(1.,.95,.8)*smoothstep(.9994,.9997,s)*2.*disc*(1.-near);
      c+=near*(vec3(1.,.9,.66)*(smoothstep(.9997,.99996,s)*1.5+pow(s,3600.)*.7)+glow*(pow(s,420.)*.34+pow(s,40.)*.12)); // the low sun of the title, seen through a long lens: small, and soft with dust
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      // fog on solid things is laid on after tone mapping, so the low sky has to be too, or far rock shows against it
      float k=max(murk,(1.-smoothstep(.02,.3,v.y))*(1.-pow(s,24.)));
      gl_FragColor.rgb=mix(gl_FragColor.rgb,linearToOutputTexel(vec4(haze,1.)).rgb,k);
      }`
  }));
  sky.renderOrder = -10; scene.add(sky);

  // two moons: worn faces, soft at the edge
  const moonFace = o => {
    const n = 96, px = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = i / (n - 1) * 2 - 1, w = j / (n - 1) * 2 - 1, r = Math.hypot(u, w), k = (j * n + i) * 4;
      const sea = vn(u * 2.2 + o, w * 2.2 + 5) * 0.6 + vn(u * 6 + o, w * 6 + 9) * 0.4, lit = (0.8 + 0.2 * Math.sqrt(Math.max(0, 1 - r * r))) * (0.74 + 0.36 * sea) * (0.86 + 0.14 * (w - u) * 0.7);
      px[k] = px[k + 1] = px[k + 2] = Math.min(255, lit * 255); px[k + 3] = 255 * Math.min(1, Math.max(0, (0.97 - r) / 0.07));
    }
    const t = new THREE.DataTexture(px, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  const moons = new THREE.Group();
  for (const [x, y, z, r] of [[0.72, 0.29, -0.7, 105], [0.55, 0.335, -0.84, 50]]) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: "#f4e9d2", map: moonFace(x * 40), transparent: true, opacity: 0.34, fog: false, depthWrite: false }));
    m.position.set(x, y, z).normalize().multiplyScalar(3600); m.lookAt(0, 0, 0); m.renderOrder = -9; moons.add(m);
  }
  scene.add(moons);

  // light
  const sun = new THREE.DirectionalLight("#ffdcae", 3.6);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(level.shadow); sun.shadow.bias = -0.0006; sun.shadow.normalBias = level.taps ? 0.06 : 0.12;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight("#d9d3c2", "#a8703f", 1.15); scene.add(hemi);

  // sand: nested square tiles, each twice as coarse as the one inside it. Every tile sits on a lattice
  // fixed to the ground and blends into the next one at its rim, so dunes never change shape as you move.
  const CELLS = level.cells, LEVELS = CELLS < 100 ? 10 : 8, S0 = CELLS < 60 ? 0.35 : 0.25, uC = { value: new THREE.Vector2() };
  const tile = hole => {
    const n = CELLS + 1, h = CELLS / 2, p = new Float32Array(n * n * 3), nn = new Float32Array(n * n * 3), ix = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * n + i; p.set([i - h, 0, j - h], a * 3); nn[a * 3 + 1] = 1;
      const x = i - h, z = j - h, inside = x >= -hole && x + 1 <= hole && z >= -hole && z + 1 <= hole;
      if (i < CELLS && j < CELLS && !(hole && inside)) ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nn, 3)); g.setIndex(ix); return g;
  };
  const sandMat = solid({ roughness: 1, metalness: 0 });
  const C = h => ({ value: new THREE.Color(h) });
  const swell = buildSwell(height, level.relief);
  const land = !level.sand && landMap(), seat = new THREE.Vector3();
  if (!level.sand) { // the sky goes last, so it is only drawn where nothing stands in front of it. Something still has to come first and draw the raised sand
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    const first = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); first.frustumCulled = false; first.renderOrder = -20; first.onBeforeRender = (r, _, c) => { swell.draw(r); land.draw(r, c.getWorldPosition(seat)); }; scene.add(first);
    sky.renderOrder = 1; sky.material.transparent = true; sky.material.blending = THREE.NoBlending; for (const m of moons.children) m.renderOrder = 2;
  } else sky.onBeforeRender = renderer => swell.draw(renderer);
  sandMat.onBeforeCompile = !level.sand ? lightSand : s => {
    Object.assign(s.uniforms, swell.uniforms, noises(), { uC, cA: C("#bd8a5a"), cB: C("#d5b083"), cLee: C("#a9683c"), cHide: C("#85603f"), uSpice, uSpices, cS: C("#c4662c") });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + GLSL_H + GLSL_SWELL + "varying vec3 vWP;uniform vec2 uC;")
      .replace("#include <begin_vertex>", `vec3 transformed=position;
        vec2 ax=modelMatrix[0].xz,az=modelMatrix[2].xz,rel=uC-modelMatrix[3].xz;vec2 dd=abs(position.xz-vec2(dot(rel,ax),dot(rel,az))/dot(ax,ax));
        transformed.xz-=fract(position.xz*.5)*2.*clamp((max(dd.x,dd.y)-${(CELLS * 0.36).toFixed(1)})/${(CELLS * 0.1).toFixed(1)},0.,1.);
        vec2 wxz=(modelMatrix*vec4(transformed,1.)).xz;
        transformed.y=H(wxz)+swellH(wxz,swellAt(wxz),1.-smoothstep(35.,95.,distance(wxz,uC)));vWP=vec3(wxz.x,transformed.y,wxz.y);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + GLSL_FULL + GLSL_SWELL + GLSL_SPICE + "varying vec3 vWP;uniform vec3 cA,cB,cLee,cHide;uniform vec2 uC;")
      .replace("#include <color_fragment>", `
        vec2 wp=vWP.xz;float dist=length(cameraPosition-vWP);
        float e=max(.12,dist*.0018);float h0=H(wp);
        vec3 wn=normalize(vec3(h0-H(wp+vec2(e,0.)),e,h0-H(wp+vec2(0.,e))));
        float lee=smoothstep(.02,.28,dot(wn.xz,W1)); // colour follows the still dune
        // the moving sand: its slope is added to the slope of the dune
        vec4 sw=swellAt(wp);float churn=min(1.,sw.g),join=sw.a;
        float lf=1.-smoothstep(35.,95.,distance(wp,uC));
        if(sw.r+sw.b+sw.g>.002){
          float e2=max(.34,dist*.0022),d0=swellH(wp,sw,lf);
          vec2 px=wp+vec2(e2,0.),pz=wp+vec2(0.,e2);
          vec2 g=vec2(swellH(px,swellAt(px),lf)-d0,swellH(pz,swellAt(pz),lf)-d0)/e2;
          g/=1.+.6*length(g); // a steep face turned from a low sun would otherwise go blotchy
          wn=normalize(vec3(wn.x/wn.y-g.x,1.,wn.z/wn.y-g.y));
        }
        float calm=1.-smoothstep(.08,.6,churn);
        float near=1.-smoothstep(18.,120.,dist);
        float ph=dot(wp,W1)*9.2+vn(wp/1.9)*3.4+vn(wp/6.5)*9.+vn(wp/19.)*14.;
        // a ripple narrower than a few pixels is drawn as its average, or the far sand shimmers in stripes
        float fph=fwidth(ph),clear1=exp(-fph*fph*.55);
        // ripples come and go: strong where the wind combs the sand, nearly gone in the slack
        float comb=mix(.28,1.15,smoothstep(.22,.68,vn(wp/17.+3.)*.65+vn(wp/5.3+8.)*.35));
        float rp=cos(ph)*clear1*comb;
        vec3 col=mix(cA,cB,vn(wp/47.)*.7+vn(wp/9.)*.3);
        col=mix(col,cLee,lee*.55*(1.-.7*churn));
        col*=1.+rp*.07*near*(1.-lee)*calm;
        // where the lee face is too steep to hold, sand has run down it in tongues
        if(lee>.001){vec2 dn=vec2(dot(wp,vec2(-W1.y,W1.x)),dot(wp,W1));float run=vn(vec2(dn.x*.55+vn(wp/6.)*1.5,dn.y*.07))*.6+vn(vec2(dn.x*1.7,dn.y*.12+4.))*.4;
        col*=1.+(run-.5)*.2*lee*(1.-smoothstep(60.,260.,dist))*calm;}
        float px=length(fwidth(wp));
        col*=.965+.07*mix(.5,1.,1.-smoothstep(.012,.05,px))*fract(sin(dot(floor(wp*38.),vec2(12.9898,78.233)))*43758.5453)*near;
        wn.xz+=W1*sin(ph)*clear1*comb*.1*near*(1.-lee)*calm;
        float fine=(1.-smoothstep(6.,60.,dist))*calm;float pf=dot(wp,W1)*27.+vn(wp/1.1)*5.+vn(wp/5.)*13.;float fpf=fwidth(pf),clear2=exp(-fpf*fpf*.55);float cf=sin(pf)*clear2*comb*.8;
        wn.xz+=W1*(cf*.46+sin(pf*2.+.8)*.14*exp(-fpf*fpf*2.2)*comb)*fine*(1.-lee);col*=1.+cf*.045*fine*(1.-lee);
        wn.xz+=W1*cos(dot(wp,W1)*.85+vn(wp/21.)*7.)*.06*(1.-smoothstep(120.,520.,dist))*calm;
        if(churn>.01){ // freshly torn: clods, grit and darker damp-looking sand from underneath
          float face=1.-.75*smoothstep(.8,2.4,sw.r);
          float cl=(1.-smoothstep(25.,110.,dist))*face,grit=(1.-smoothstep(8.,45.,dist))*face;
          vec2 q=vec2(wp.x*.8+wp.y*.6,wp.y*.8-wp.x*.6);
          float a=vn(q/.9+11.),b=vn(wp/2.6+5.),c=vn(q/.28);
          col*=1.+churn*((b-.5)*.08+(a-.5)*.09*cl+(c-.5)*.14*grit);
          wn.xz+=churn*(vec2(vn(q/.55)-.5,vn(q/.55+31.)-.5)*.28*cl+vec2(c-.5,vn(q/.28+9.)-.5)*.3*grit);
          col=mix(col,cB*.97,churn*.3); // thrown-up dry sand is paler than what lies still
        }
        // against the hide the sand takes its colour, so there is no line where one stops
        float j=smoothstep(.08,.85,join+(vn(wp/1.6)-.5)*.5*step(.01,join));
        col=mix(col,cHide,j*.12);
        if(uSpices>0)col=spiced(col,wp,vn(wp/2.3),near);
        if(uBumps>0){float dip=bump(wp);col*=1.-.72*smoothstep(.5,11.,-dip);} // down in a pit there is less sky
        wn=normalize(wn);
        diffuseColor.rgb=col;
`)
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(wn,0.)).xyz);");
  };
  // The quick sand, for levels 1 and 2. The shape, the slope, the patches of colour and the slow bends in the ripples are worked out at the corners of
  // the mesh. That leaves each pixel the ripples themselves, the raised sand by the worm, and one shadow: three or four reads instead of 145.
  function lightSand(s) {
    Object.assign(s.uniforms, swell.uniforms, land.uniforms, noises(), { uC, cA: C("#bd8a5a"), cB: C("#d5b083"), cLee: C("#a9683c"), cHide: C("#85603f"), uSpice, uSpices, cS: C("#c4662c") });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + GLSL_H + GLSL_SWELL + "varying vec3 vWP;varying vec2 vSl;varying vec4 vK;varying float vTorn;uniform vec2 uC;")
      .replace("#include <begin_vertex>", `vec3 transformed=position;
        vec2 ax=modelMatrix[0].xz,az=modelMatrix[2].xz,rel=uC-modelMatrix[3].xz;vec2 dd=abs(position.xz-vec2(dot(rel,ax),dot(rel,az))/dot(ax,ax));
        transformed.xz-=fract(position.xz*.5)*2.*clamp((max(dd.x,dd.y)-${(CELLS * 0.36).toFixed(1)})/${(CELLS * 0.1).toFixed(1)},0.,1.);
        vec2 wxz=(modelMatrix*vec4(transformed,1.)).xz;float cell=length(ax),h0=H(wxz),e=max(.3,cell*.7);
        vSl=vec2(h0-H(wxz+vec2(e,0.)),h0-H(wxz+vec2(0.,e)))/e;
        vSl+=W1*cos(dot(wxz,W1)*.85+vn(wxz/21.)*7.)*.06*(1.-smoothstep(1.,3.,cell));
        vec4 sw=swellAt(wxz);vTorn=sw.g;
        transformed.y=h0+swellH(wxz,sw,1.-smoothstep(35.,95.,distance(wxz,uC)));vWP=vec3(wxz.x,transformed.y,wxz.y);
        vK=vec4(vn(wxz/47.)*.7+vn(wxz/9.)*.3,vn(wxz/6.5)*9.+vn(wxz/19.)*14.,vn(wxz/5.)*13.,mix(.28,1.15,smoothstep(.22,.68,vn(wxz/17.+3.)*.65+vn(wxz/5.3+8.)*.35)));`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + glslColour(false) + GLSL_SPICE + "uniform sampler2D uSwN,uLand;uniform vec3 uWN,uLandAt;uniform float uSwOn;varying vec3 vWP;varying vec2 vSl;varying vec4 vK;varying float vTorn;uniform vec3 cA,cB,cLee,cHide;")
      .replace("#include <color_fragment>", `
        vec2 wp=vWP.xz;float dist=length(cameraPosition-vWP);
        vec2 la=(wp-uLandAt.xy)*uLandAt.z,sl=mix(vSl,texture2D(uLand,la+.5).rg+(uBumps>0?bumpS(wp):vec2(0.)),smoothstep(25.,70.,dist)*(1.-smoothstep(.44,.49,max(abs(la.x),abs(la.y)))));
        vec3 wn=normalize(vec3(sl.x,1.,sl.y));
        float lee=smoothstep(.02,.28,dot(wn.xz,W1)),churn=vTorn,join=0.,face=1.;
        vec2 at=(wp-uWN.xy)*uWN.z+.5;
        if(uSwOn>.5&&max(abs(at.x-.5),abs(at.y-.5))<.49){vec4 sw=texture2D(uSwN,at);churn=sw.g;join=sw.a;face=1.-.75*smoothstep(.8,2.4,sw.r);if(sw.r+sw.b+sw.g>.002){
          float q=max(1.1,dist*.004);vec4 sx=texture2D(uSwN,at+vec2(q*uWN.z,0.)),sz=texture2D(uSwN,at+vec2(0.,q*uWN.z));
          vec2 g=vec2(sx.r-sx.b,sz.r-sz.b)-(sw.r-sw.b);g/=q;g/=1.+.6*length(g);wn=normalize(vec3(wn.x/wn.y-g.x,1.,wn.z/wn.y-g.y));
        }}
        churn=min(1.,churn);
        float calm=1.-smoothstep(.08,.6,churn),near=1.-smoothstep(18.,120.,dist),open=(1.-lee)*calm;
        vec4 nz=vn4(wp/1.9);
        float ph=dot(wp,W1)*9.2+nz.r*3.4+vK.y,fph=fwidth(ph),k1=exp(-fph*fph*.55)*vK.w;
        vec3 col=mix(cA,cB,vK.x);
        col=mix(col,cLee,lee*.55*(1.-.7*churn));
        col*=1.+cos(ph)*k1*.07*near*open;
        wn.xz+=W1*sin(ph)*k1*.1*near*open;
        float fine=(1.-smoothstep(6.,60.,dist))*open;
        if(fine>.01){float pf=dot(wp,W1)*27.+nz.g*5.+vK.z,fpf=fwidth(pf),cf=sin(pf)*exp(-fpf*fpf*.55)*vK.w*.8*fine;wn.xz+=W1*cf*.5;col*=1.+cf*.045;}
        if(lee>.02){vec2 dn=vec2(dot(wp,vec2(-W1.y,W1.x)),dot(wp,W1));vec4 run=vn4(vec2(dn.x*.8+nz.b*1.2,dn.y*.09));col*=1.+(run.r*.6+run.g*.4-.5)*.24*lee*(1.-smoothstep(60.,260.,dist))*calm;}
        col*=.965+.07*fract(sin(dot(floor(wp*38.),vec2(12.9898,78.233)))*43758.5453)*(1.-smoothstep(5.,30.,dist));
        if(churn>.01){
          vec2 q=vec2(wp.x*.8+wp.y*.6,wp.y*.8-wp.x*.6);float cl=(1.-smoothstep(20.,80.,dist))*face,grit=(1.-smoothstep(8.,45.,dist))*face;vec4 a=vn4(q/.8+11.),c=vn4(q/.3);
          col*=1.+churn*((a.b-.5)*.14*cl+(c.b-.5)*.14*grit);
          wn.xz+=churn*((a.rg-.5)*.3*cl+(c.rg-.5)*.32*grit);
          col=mix(col,cB*.97,churn*.3);
        }
        col=mix(col,cHide,smoothstep(.08,.85,join+(nz.a-.5)*.5*step(.01,join))*.12);
        if(uSpices>0)col=spiced(col,wp,nz.g,near);
        if(uBumps>0)col*=1.-.72*smoothstep(.5,11.,-bump(wp));
        wn=normalize(wn);
        diffuseColor.rgb=col;`)
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(wn,0.)).xyz);");
  }
  const sand = new THREE.Group(), turn = -Math.atan2(WIND.y, WIND.x), core = tile(0), ring = tile(CELLS / 4 - 1), ct = Math.cos(turn), st = Math.sin(turn); // rows run along the crests
  for (let k = 0; k < LEVELS; k++) { const m = new THREE.Mesh(k ? ring : core, sandMat), q = S0 * 2 ** k; m.scale.set(q, 1, q); m.rotation.y = turn; m.receiveShadow = true; m.frustumCulled = false; sand.add(m); }
  scene.add(sand);
  const layTiles = c => { uC.value.set(c.x, c.z); const u = c.x * ct - c.z * st, w = c.x * st + c.z * ct; sand.children.forEach((m, k) => { const q = S0 * 2 ** (k + 1), a = Math.round(u / q) * q, b = Math.round(w / q) * q; m.position.set(a * ct + b * st, 0, -a * st + b * ct); }); };

  // churned sand for the worm's flanks and track: the same colours as the dunes, no ripples, and it fades out at the edges
  const churned = solid({ roughness: 1, side: THREE.DoubleSide, transparent: true, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 });
  churned.onBeforeCompile = s => {
    Object.assign(s.uniforms, noises(), { cA: C("#bd8a5a"), cB: C("#d5b083") });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + glslColour(level.sand) + "varying vec3 vWP;uniform vec3 cA,cB;")
      .replace("#include <color_fragment>", "vec2 wp=vWP.xz;float cl=vn(wp/1.7)*.5+vn(wp/.6)*.3+vn(wp/5.)*.2;diffuseColor.rgb=mix(cA,cB,vn(wp/47.)*.7+vn(wp/9.)*.3)*(.82+.26*cl);diffuseColor.a=vColor.a*smoothstep(0.,.35,vColor.a+cl*.5-.3);");
  };

  // stacked sandstone, after Wadi Rum
  const rocks = [], rockMat = solid({ vertexColors: true, roughness: 1 });
  rockMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, noises());
    s.vertexShader = s.vertexShader.replace("#include <fog_vertex>", "vFogDepth=-mvPosition.z*.74;").replace("#include <common>", "#include <common>\nvarying vec3 vR;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvR=position;");
    // beds lie flat and joints run straight down, as in the near rocks
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + glslColour(level.stone) + `varying vec3 vR;
      float bd(float y){return smoothstep(.36,.6,vn(vec2(y*.075,7.)))*.65+smoothstep(.4,.6,vn(vec2(y*.27,13.)))*.35;}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float yy=vR.y+vn(vR.xz*.02)*9.,b0=bd(yy),g0=bd(yy+1.6)-b0;
        vec2 jq=vec2((vR.x*.7+vR.z*.71)*.055,(vR.x*.71-vR.z*.7)*.055);
        float joint=1.-smoothstep(0.,.05,abs(vn(vec2(jq.x+vn(jq*2.)*.5,vR.y*.006))-.5)),joint2=1.-smoothstep(0.,.045,abs(vn(vec2(jq.y*1.7,vR.y*.009+4.))-.5));
        diffuseColor.rgb*=(.78+.36*b0)*(1.-clamp(g0,-.3,.6)*.55)*(1.-max(joint,joint2)*.3);
        diffuseColor.rgb*=.92+.18*vn(vec2(jq.x*9.,vR.y*.11));`);
  };
  for (let k = 0; k < 20; k++) {
    const R = 60 + rng() * 120, HH = 90 + rng() * 150, geo = new THREE.CylinderGeometry(R * 0.72, R, HH, ...level.rock);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(), sx = rng() * 90;
    const sq = 0.55 + rng() * 0.6;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), h = y / HH + 0.5;
      const big = vn(Math.cos(a) * 2.1 + sx, Math.sin(a) * 2.1 + sx), cut = Math.abs(vn(Math.cos(a) * 6 + sx, Math.sin(a) * 6 + 9) * 2 - 1);
      const flute = big * 0.5 + Math.min(cut * 1.9, 0.62) * 0.3; // blocks with clefts between them
      const bed = h * 9 + big * 1.4 + sx, step = Math.floor(bed) + Math.min(1, (bed % 1) * 5) - big * 1.4 - sx, lump = Math.round(vn(x / 60 + sx, z / 60 + sx) * 4) / 4; // the top stands in flat blocks
      const strata = 0.1 - step * 0.02 + (Math.floor(bed) % 2 ? 0.035 : 0) + Math.pow(Math.max(0, 0.24 - h) / 0.24, 1.6) * 0.42; // steps back at each bed, and spreads at the foot
      const f = 0.62 + flute + strata;
      p.setXYZ(i, x * f, y * (0.72 + lump * 0.6) + (h > 0.95 ? lump * 14 : 0), z * f * sq);
      c.set("#96603f").lerp(new THREE.Color("#c99a6c"), vn(h * 19 + sx, 4) * 0.8).multiplyScalar(0.88 + flute * 0.18);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat); m.userData = { x: (rng() - 0.5) * 3600, z: (rng() - 0.5) * 3600, h: HH }; m.rotation.y = rng() * 6;
    scene.add(m); rocks.push(m);
  }

  // dust: four billows of torn-up sand. Ragged, soft-edged, lit from above.
  const Q = 128, cv = new Uint8Array(Q * Q * 16);
  const fbm = (x, y) => vn(x, y) * 0.5 + vn(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + vn(x * 4.3 + 13, y * 4.3 + 19) * 0.2;
  for (let k = 0; k < 4; k++) {
    const den = new Float32Array(Q * Q), o0 = 20 + k * 31;
    for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) {
      const u = x / Q * 2 - 1, w = y / Q * 2 - 1;
      const uu = u + (fbm(u * 2.3 + o0, w * 2.3) - 0.5) * 0.75, ww = w + (fbm(u * 2.3, w * 2.3 + o0) - 0.5) * 0.75;
      const body = Math.max(0, 1 - Math.hypot(uu, ww * 1.12) * 1.12), edge = Math.max(0, 1 - Math.pow(Math.hypot(u, w), 4));
      den[y * Q + x] = Math.pow(body, 0.85) * (0.3 + 1.4 * fbm(u * 3.6 + o0 + 40, w * 3.6 + 40)) * edge;
    }
    const at = (x, y) => den[Math.min(Q - 1, Math.max(0, y)) * Q + Math.min(Q - 1, Math.max(0, x))];
    for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) {
      const d = at(x, y), slope = (at(x, y - 7) - at(x, y + 7)) * 1.1 + (at(x - 7, y) - at(x + 7, y)) * 0.5;
      const lit = 0.55 + slope * 0.55 + (y / Q - 0.5) * 0.45 + (fbm(x / 9 + o0, y / 9) - 0.5) * 0.35, o = (((k >> 1) * Q + y) * Q * 2 + (k & 1) * Q + x) * 4;
      cv[o] = Math.max(0, Math.min(255, lit * 255)); cv[o + 3] = Math.min(1, d * 1.5) * 225;
    }
  }
  const puffs = new THREE.DataTexture(cv, Q * 2, Q * 2); puffs.magFilter = puffs.minFilter = THREE.LinearFilter; puffs.needsUpdate = true;
  const M = level.dust, dp = new Float32Array(M * 3).fill(-9999), dv = new Float32Array(M * 3), dl = new Float32Array(M), ds = new Float32Array(M), da = new Float32Array(M), dm = new Float32Array(M), dw = new Float32Array(M);
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(dp, 3)); dg.setAttribute("size", new THREE.BufferAttribute(ds, 1)); dg.setAttribute("alpha", new THREE.BufferAttribute(da, 1)); dg.setAttribute("shape", new THREE.BufferAttribute(new Float32Array(M).map((_, i) => i % 8 + rng() * 0.5), 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { seeA: { value: new THREE.Vector3() }, seeB: { value: new THREE.Vector3() }, see: { value: 0 }, seeR: { value: new THREE.Vector3(5, 17, 0) }, map: { value: puffs }, c: C("#ecc48c"), dark: C("#a06c3c"), haze: { value: HAZE.clone() }, scale: { value: 800 }, fogD: { value: 0.00115 } },
    // the sprite is pulled towards the eye by part of its own size, so the ground doesn't slice it
    vertexShader: "attribute float size,alpha,shape;varying float a,f;varying vec4 turn;varying vec2 cell;uniform vec3 seeA,seeB,seeR;uniform float see,scale,fogD;float off(vec3 p,vec3 t){vec3 d=t-cameraPosition;float q=dot(p-cameraPosition,d)/dot(d,d),k=clamp(q,0.,1.);return length(p-cameraPosition-d*k)+seeR.z*smoothstep(.95,1.3,q);}void main(){float q0=floor(shape),h0=mod(q0,4.),t0=(fract(shape*7.31)-.5)*1.3,cs=cos(t0)*1.1,sn=sin(t0)*1.1,fx=q0>3.5?-1.:1.;turn=vec4(fx*cs,-fx*sn,-sn,-cs);cell=vec2(mod(h0,2.),floor(h0/2.));vec4 m=modelViewMatrix*vec4(position,1.);float z=max(1.,-m.z);gl_PointSize=min(" + (level.n < 2 ? "420." : "900.") + ",size*1.18*scale/z);a=alpha*smoothstep(1.5,9.,-m.z);f=1.-exp(-pow(-m.z*fogD,2.));a*=mix(1.,.12+.88*smoothstep(seeR.x,seeR.y,min(off(position,seeA),off(position,seeB))),see);m.xyz*=1.-min(.35,size*.3/z);gl_Position=projectionMatrix*m;}",
    fragmentShader: "varying float a,f;varying vec4 turn;varying vec2 cell;uniform sampler2D map;uniform vec3 c,dark,haze;void main(){vec2 p=gl_PointCoord-.5;p=vec2(dot(turn.xy,p),dot(turn.zw,p));p=clamp(p+.5,.008,.992);vec4 t=texture2D(map,(p+cell)*.5);float k=t.a*a;if(k<.004)discard;gl_FragColor=vec4(mix(mix(dark,c,t.r),haze,f),k);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"
  });
  const dust = new THREE.Points(dg, dustMat); dust.frustumCulled = false; dust.renderOrder = 5; scene.add(dust);
  let di = 0;
  const air = buildSky({ scene, sun, hemi, sky, moons, dust: dustMat, SUN, WIND, streaks: level.streaks });

  return {
    sand, sun, dustMat, churned, spray: level.spray, // how much loose sand is thrown up. air() turns it down
    sky: { dir: SUN, disc: sky.material.uniforms.disc }, // where the sun is, and how much of it can be seen: for light.js
    rich: level.n > 3, bodies: [], // worms in the sand: { frame, length, R, slipAt(s), on }. The land swells round them.
    storm: 0, mood: air.mood, lowSun: air.lowSun, // see BUILD.md
    swell: swell.at, swellUniforms: swell.uniforms,
    puff(x, y, z, vx, vy, vz, size, life, alpha) {
      const i = di; di = (di + 1) % M;
      dw[i] = Math.max(0, swell.at(x, z)); // born on the raised sand, not under it
      dp.set([x, y + dw[i], z], i * 3); dv.set([vx, vy, vz], i * 3); dl[i] = dm[i] = life; ds[i] = size; da[i] = 0; dust.userData[i] = alpha;
    },
    air(k) { this.spray = level.spray * k; air.thin(k); }, // 1: all the dust and streaming sand this level has
    clearDust() { dl.fill(0); da.fill(0); },
    update(dt, cam, focus, view) {
      sky.position.copy(cam.position); moons.position.copy(cam.position);
      layTiles(view ? focus : cam.position);
      air.update(dt, cam, this.storm);
      swell.update(this.bodies);
      sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN, 200);
      for (const r of rocks) {
        // rock stays on the horizon: it wraps round far away and never comes closer than 620 m
        const w = 3600, wrap = (v, c) => v + Math.round((c - v) / w) * w, cx = cam.position.x, cz = cam.position.z;
        let x = wrap(r.userData.x, cx) - cx, z = wrap(r.userData.z, cz) - cz; const d = Math.hypot(x, z) || 1, k = Math.max(1, (620 + r.userData.h * 0.8) / d); x *= k; z *= k;
        if (view && x * view.x + z * view.z > Math.hypot(x, z) * 0.62) { x *= 1.9; z *= 1.9; }
        r.position.set(cx + x, r.userData.h * 0.22, cz + z);
      }
      for (let i = 0; i < M; i++) if (dl[i] > 0) {
        dl[i] -= dt; const k = i * 3, q = 1 - Math.max(0, dl[i]) / dm[i];
        dv[k + 1] -= dv[k + 1] * 1.1 * dt + 1.4 * dt; dv[k] *= 1 - 1.1 * dt; dv[k + 2] *= 1 - 1.1 * dt;
        dp[k] += (dv[k] + WIND.x * 2) * dt; dp[k + 1] = Math.max(dp[k + 1] + dv[k + 1] * dt, height(dp[k], dp[k + 2]) + dw[i] * 0.6 + ds[i] * 0.12); dp[k + 2] += (dv[k + 2] + WIND.y * 2) * dt;
        ds[i] += dt * (1.2 + ds[i] * 0.5); da[i] = dust.userData[i] * Math.min(1, q * 9) * Math.pow(1 - q, 0.8);
      } else da[i] = 0;
      dg.attributes.position.needsUpdate = dg.attributes.size.needsUpdate = dg.attributes.alpha.needsUpdate = true;
    },
    setShadow(r) { const c = sun.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 480; c.updateProjectionMatrix(); }
  };
}
