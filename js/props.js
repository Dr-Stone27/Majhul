// Things in the desert that aren't people or worms: thumper, rock walls, the ship, cables.
// Shapes are built by blender/props.py into assets/props.glb; materials and movement are here.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { height, GLSL_H, GLSL_FULL, glslColour, noises, WIND } from "./world.js";
import { level, solid } from "./level.js";

const geo = {}, tex = {}, WINDX = WIND.x, WINDZ = WIND.y;
export async function loadProps() {
  if (geo.rock0) return;
  const url = f => new URL("../assets/" + f, import.meta.url).href, tl = new THREE.TextureLoader();
  const [gltf, places] = await Promise.all([new GLTFLoader().loadAsync(url("props.glb")), new GLTFLoader().loadAsync(url("places.glb")), ...["rock", "rock_n", "hull", "hull_n"].map(async k => {
    const t = tex[k] = await tl.loadAsync(url("props_" + k + ".jpg")); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; // numbers, not colours: left undecoded
  })]);
  for (const { scene } of [gltf, places]) { scene.updateMatrixWorld(true); scene.traverse(o => {
    if (!o.isMesh) return;
    const g = new THREE.BufferGeometry(), src = o.geometry, n = src.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = src.attributes.normal && new Float32Array(n * 3), col = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(o.matrixWorld); v.toArray(pos, i * 3);
      if (nor) v.fromBufferAttribute(src.attributes.normal, i).normalize().toArray(nor, i * 3); // the ship carries none: it is shaded flat
      const c = src.attributes.color; col[i * 3] = c.getX(i) ** 2; col[i * 3 + 1] = c.getY(i) ** 2; col[i * 3 + 2] = c.getZ(i) ** 2; // stored as square roots
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); if (nor) g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.userData = o.userData;
    g.setIndex(src.index); g.computeBoundingSphere(); geo[o.name] = g;
  }); }
  for (let k = 0; k < 4; k++) { geo["rock" + k].boundingSphere.set(new THREE.Vector3(0, 0.4, 0), 2.2); geo["skirt" + k] = skirtGeo(geo["rock" + k]); }
}

const std = o => solid({ vertexColors: true, roughness: 0.9, metalness: 0, ...o });
function part(name, mat, cast = true) { const m = new THREE.Mesh(geo[name], mat); m.castShadow = m.receiveShadow = cast; return m; }
let softTex;
function soft() { // a round soft dot, for glows and dust
  if (softTex) return softTex;
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = Math.hypot(x / (N - 1) * 2 - 1, y / (N - 1) * 2 - 1); d.set([255, 255, 255, 255 * Math.max(0, 1 - r) ** 2], (y * N + x) * 4); }
  softTex = new THREE.DataTexture(d, N, N); softTex.magFilter = softTex.minFilter = THREE.LinearFilter; softTex.needsUpdate = true; return softTex;
}

// ---------------- thumper ----------------
let thumpMat, ragMat;
export function thumper() {
  thumpMat ||= std({ roughness: 0.75 }); ragMat ||= solid({ color: "#7a2f1f", roughness: 1, side: THREE.DoubleSide });
  const g = new THREE.Group(), body = new THREE.Group(), shake = new THREE.Group(), striker = part("thumper_striker", thumpMat);
  shake.add(part("thumper_body", thumpMat), striker); body.add(shake); g.add(body);
  // a strip of cloth tied under the guide ring, so the wind shows
  const rg = new THREE.PlaneGeometry(0.42, 0.055, 9, 1); rg.translate(0.21, 0, 0);
  const rag = new THREE.Mesh(rg, ragMat), flat = rg.attributes.position.array.slice(); rag.position.set(0.04, 1.23, 0); rag.rotation.y = -0.5; rag.castShadow = true; shake.add(rag);
  g.beat = 0;
  g.plant = k => { g.planted = k = Math.min(1, Math.max(0, k)); body.position.y = -0.42 * k; body.rotation.z = 0.05 * (1 - k); };
  g.tick = t => {
    const T = 1.1, p = ((t % T) + T) % T / T; // the strike is at p = 0
    g.beat = Math.exp(-p * 7);
    const up = p < 0.08 ? Math.sin(p / 0.08 * Math.PI) * 0.035 : p < 0.74 ? (x => x * x * (3 - 2 * x))(Math.min(1, (p - 0.08) / 0.6)) : p < 0.89 ? 1 + Math.sin((p - 0.74) / 0.15 * Math.PI) * 0.05 : 1 - ((p - 0.89) / 0.11) ** 2;
    striker.position.y = up * (p < 0.08 ? 1 : 0.17); striker.rotation.y = up * (p < 0.08 ? 0 : 0.7);
    const hit = Math.exp(-p * 16);
    shake.position.set(Math.sin(t * 90) * 0.006 * hit, -0.018 * hit, Math.cos(t * 77) * 0.006 * hit);
    const a = rg.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { const x = flat[i]; a[i + 2] = Math.sin(x * 17 - t * 9) * x * 0.14; a[i + 1] = flat[i + 1] * (1 - x) - x * x * 0.55 + Math.sin(x * 11 - t * 7) * x * 0.05; }
    rg.attributes.position.needsUpdate = true; rg.computeVertexNormals();
  };
  g.plant(0); g.tick(0.5);
  return g;
}

// ---------------- rocks ----------------
const NOISE = noises;
let rockMat, skirtMat;
function makeRockMats() {
  if (rockMat) return;
  rockMat = std({ roughness: 1 });
  rockMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, NOISE(), { uRock: { value: tex.rock }, uRockN: { value: tex.rock_n } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;varying vec3 vWN;")
      .replace("#include <begin_vertex>", `vec3 transformed=vec3(position);
        if(transformed.y<0.)transformed.y*=55./length(modelMatrix[1].xyz); // the root goes 55 m down, whatever the height
        vWP=(modelMatrix*vec4(transformed,1.)).xyz;
        vWN=normalize(mat3(modelMatrix)*(objectNormal/vec3(dot(modelMatrix[0].xyz,modelMatrix[0].xyz),dot(modelMatrix[1].xyz,modelMatrix[1].xyz),dot(modelMatrix[2].xyz,modelMatrix[2].xyz))));`);
    if (!level.stone) { // two sides of stone and its beds: nine reads instead of about 300
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + glslColour(false) + "varying vec3 vWP;varying vec3 vWN;uniform sampler2D uRock,uRockN;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          vec3 wp=vWP,wn=normalize(vWN);float dist=length(cameraPosition-wp),near=1.-smoothstep(60.,420.,dist),wall=1.-smoothstep(.45,.85,abs(wn.y));
          vec2 w=pow(abs(wn.xz),vec2(4.));w/=w.x+w.y+.0001;float gx=wn.x<0.?-1.:1.,gz=wn.z<0.?-1.:1.,sh=vn(vec2(wp.y*.03,5.))*6.;
          vec2 k=vec2(1./21.,2./21.),ua=vec2(-wp.z*gx+sh,wp.y)*k,ub=vec2(wp.x*gz+sh+13.,wp.y)*k;
          vec3 t=texture2D(uRock,ua).rgb*w.x+texture2D(uRock,ub).rgb*w.y,na=texture2D(uRockN,ua).rgb*2.-1.,nb=texture2D(uRockN,ub).rgb*2.-1.;
          vec4 q=vn4(vec2((wp.x*.6+wp.z*.8)*.34+(wp.x*.8-wp.z*.6)*.11,wp.y*.11)),big=vn4(vec2((wp.x*.83+wp.z*.56)*.42,wp.y*.05));
          float yb=wp.y+big.b*5.;vec4 beds=vn4(vec2(yb*.23,31.)),thin=vn4(vec2(yb*.75,7.));
          diffuseColor.rgb*=mix(vec3(1.),t*t*4.,.75);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*vec3(1.12,.98,.85),.18);
          diffuseColor.rgb*=mix(vec3(1.),vec3(1.2,1.16,1.06),smoothstep(.55,.72,beds.r)*.8)*mix(vec3(1.),vec3(.78,.7,.66),smoothstep(.56,.7,beds.g)*.6);
          diffuseColor.rgb*=(.8+.3*smoothstep(.36,.6,thin.r))*(.84+.24*smoothstep(.38,.6,q.r)*wall)*(.86+.24*abs(big.r*2.-1.));
          wn+=(vec3(0.,na.y,-gx*na.x)*w.x+vec3(gz*nb.x,nb.y,0.)*w.y)*.95*(.4+.6*near)*wall+vec3(q.g-.5,(thin.g-.5)*.7,q.b-.5)*.7*wall;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.33,.16),smoothstep(.45,.85,wn.y)*.25);wn=normalize(wn);`)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(.16,.11,.07)*(1.-max(0.,wn.y));")
        .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(wn,0.)).xyz);");
      return;
    }
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + GLSL_FULL + `varying vec3 vWP;varying vec3 vWN;
      // flutes run up the face (they depend mostly on x,z); beds lie flat (they depend on height)
      float flu(vec3 p){vec2 q=p.xz+vec2(vn(vec2(p.y*.11,3.)),vn(vec2(p.y*.11,9.)))*1.7;
        float a=vn(vec2(q.x*.83+q.y*.56,q.y*.83-q.x*.56)*.42),b=vn(vec2(q.x*.34-q.y*.94,q.x*.94+q.y*.34)*1.35);
        return (1.-pow(1.-abs(a*2.-1.),3.))*.8+abs(b*2.-1.)*.22;}
      // slabs and joints a few metres across, which the triangles are too big to carry
      float slab(vec3 p){vec2 q=vec2((p.x*.6+p.z*.8)*.34+(p.x*.8-p.z*.6)*.11,p.y*.11);q.x+=vn(q*1.9)*.7;
        float a=vn(q),b=vn(q*vec2(2.7,3.4)+17.);return smoothstep(.42,.56,a)*.65+smoothstep(.43,.57,b)*.35;}
      float bedh(vec3 p){float y=p.y+vn(p.xz*.045)*4.;float a=vn(vec2(y*.62,7.)),b=vn(vec2(y*2.3,13.));
        return smoothstep(.34,.62,a)*.7+smoothstep(.4,.6,b)*.22*vn(p.xz*.13);}
      uniform sampler2D uRock,uRockN;
      // one side's worth of stone: colour as a factor, and its relief turned into world space
      void stone(vec2 uv,vec2 dx,vec2 dy,vec3 T,vec3 B,float w,inout vec3 c,inout vec3 bump){
        if(w<.02)return;vec3 t=textureGrad(uRock,uv,dx,dy).rgb,n=textureGrad(uRockN,uv,dx,dy).rgb*2.-1.;
        c+=t*t*4.*w;bump+=(T*n.x+B*n.y)*w;}
      void cliff(vec3 p,vec3 px,vec3 py,vec3 n,float size,out vec3 c,out vec3 bump){
        vec3 w=pow(abs(n),vec3(5.));w/=w.x+w.y+w.z;vec3 g=vec3(n.x<0.?-1.:1.,n.y<0.?-1.:1.,n.z<0.?-1.:1.);
        c=vec3(0.);bump=vec3(0.);vec2 k=vec2(1./size,2./size);
        // a gentle sideways drift with height, so the same block doesn't stand squarely on itself
        float sh=vn(vec2(p.y*k.y*.45,5.))*.35;
        stone(vec2(-p.z*g.x,p.y)*k+vec2(sh,0.),vec2(-px.z*g.x,px.y)*k,vec2(-py.z*g.x,py.y)*k,vec3(0.,0.,-g.x),vec3(0.,1.,0.),w.x,c,bump);
        stone(vec2(p.x*g.z,p.y)*k+vec2(sh+.37,0.),vec2(px.x*g.z,px.y)*k,vec2(py.x*g.z,py.y)*k,vec3(g.z,0.,0.),vec3(0.,1.,0.),w.z,c,bump);
        stone(vec2(p.x,-p.z*g.y)*k,vec2(px.x,-px.z*g.y)*k,vec2(py.x,-py.z*g.y)*k,vec3(1.,0.,0.),vec3(0.,0.,-g.y),w.y,c,bump);
        float W=(w.x<.02?0.:w.x)+(w.y<.02?0.:w.y)+(w.z<.02?0.:w.z);c/=W;bump/=W;}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 wp=vWP;vec3 wn=normalize(vWN);float dist=length(cameraPosition-wp);
        float wall=1.-smoothstep(.45,.85,abs(wn.y));
        float near=1.-smoothstep(60.,420.,dist),close=1.-smoothstep(8.,60.,dist);
        float f0=flu(wp),b0=bedh(wp);
        float e=.3+dist*.0025;
        vec3 gr=vec3(flu(wp+vec3(e,0.,0.))-f0,bedh(wp+vec3(0.,e,0.))-b0,flu(wp+vec3(0.,0.,e))-f0)/e;
        gr.y*=.42;gr.xz*=1.2;
        float mid=1.-smoothstep(25.,160.,dist),k0=.5;
        if(mid>.001){k0=slab(wp);gr+=vec3(slab(wp+vec3(.35,0.,0.))-k0,slab(wp+vec3(0.,.35,0.))-k0,slab(wp+vec3(0.,0.,.35))-k0)/.35*.9*mid;}
        vec3 tg=(gr-wn*dot(gr,wn))*(.45+.3*near)*wall;tg/=1.+length(tg)*.45;
        vec3 c1,n1,c2=vec3(1.),n2=vec3(0.);float fine=1.-smoothstep(30.,170.,dist);vec3 face=wn;
        vec3 warp=vec3(vn(wp.yz*.07),0.,vn(wp.xy*.07))*3.;
        vec3 p1=wp+warp;cliff(p1,dFdx(p1),dFdy(p1),face,34.,c1,n1);
        vec3 p2=wp.zyx*vec3(1.,1.,-1.)+warp+vec3(13.,5.,7.),x2=dFdx(p2),y2=dFdy(p2);if(fine>.001){cliff(p2,x2,y2,face.zyx*vec3(1.,1.,-1.),8.3,c2,n2);n2=vec3(-n2.z,n2.y,n2.x);}
        diffuseColor.rgb*=mix(vec3(1.),c1,.55)*mix(vec3(1.),c2,.42*fine);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1)))*vec3(1.12,.98,.85),.18); // bleached and dusty, as in DESIGN.md
        wn-=tg;
        wn+=n1*.85+n2*.7*fine;
        diffuseColor.rgb*=clamp(1.-dot(tg,vec3(.45,.75,.35))*.5,.72,1.28); // so the relief still shows in shadow
        diffuseColor.rgb*=1.+(k0-.5)*.12*mid*wall;
        // beds of sandstone: pale, rusty and dark courses, a few metres thick
        float yb=wp.y+vn(wp.xz*.035)*5.,s1=vn(vec2(yb*.23,31.)),s2=vn(vec2(yb*.9,47.));
        diffuseColor.rgb*=mix(vec3(1.),vec3(1.2,1.16,1.06),smoothstep(.55,.72,s1)*.8)*mix(vec3(1.),vec3(.78,.7,.66),smoothstep(.56,.7,s2)*.6+smoothstep(.62,.45,s1)*.25);
        if(wall>.001){float crack=1.-smoothstep(0.,.035,abs(vn(vec2((wp.x*.7+wp.z*.71)*.16+vn(wp.xz*.2)*.6,wp.y*.018))-.5));
        float crack2=1.-smoothstep(0.,.03,abs(vn(vec2((wp.x*.71-wp.z*.7)*.11,wp.y*.03+vn(wp.xz*.09)*2.))-.5));
        diffuseColor.rgb*=(.93+.13*b0)*(.89+.15*f0*wall);
        diffuseColor.rgb*=1.-max(crack,crack2*.7)*.2*wall*(.4+.6*near);}
        float grain=close>.001?vn(vec2(wp.x+wp.z,wp.y*1.6)*3.1)-.5:0.,pit=vn(vec2(wp.x-wp.z,wp.y)*1.1)-.5;
        diffuseColor.rgb*=1.+grain*.14*close+pit*.08*near;
        wn+=vec3(grain,pit,-grain)*.25*close;
        float ledge=smoothstep(.45,.85,wn.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.33,.16),ledge*.45*vn(wp.xz*.4));
        wn=normalize(wn);`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(.16,.11,.07)*(1.-max(0.,wn.y)); // light thrown back up by the sand")
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(wn,0.)).xyz);");
  };
  // the sand banked against the foot: it follows the real dunes, with the same colours and ripples as the ground
  skirtMat = sandLike("attribute float aT,aFoot;", `
        float R=length(modelMatrix[0].xyz);
        vec2 dir=normalize((mat3(modelMatrix)*vec3(position.x,0.,position.z)).xz);
        float wide=R*.65+7.,d=aFoot*R*.8+aT*(wide+(1.-aFoot)*R*.6);
        vec2 wxz=modelMatrix[3].xz+dir*d;
        float wind=max(0.,-dot(dir,W1));
        float top=(1.6+R*.13)*(1.+wind*1.1)*(.6+.8*vn(wxz*.07));
        float q=1.-aT;
        float y=H(wxz)+top*q*q*q+.06-.7*smoothstep(.8,1.,aT);
        vB=dir*(-3.*top*q*q/(wide));`);
}
// Sand that leans on something: the ground's own colours and ripples on a shape of its own. `at` works out wxz, y, and vB, the slope that is added to the sand's
function sandLike(decl, at) {
  const mat = solid({ roughness: 1, metalness: 0 }); mat.customProgramCacheKey = () => "sand" + at.length;
  mat.onBeforeCompile = s => {
    const C = h => ({ value: new THREE.Color(h) });
    Object.assign(s.uniforms, NOISE(), { cA: C("#bd8a5a"), cB: C("#d5b083"), cLee: C("#a9683c") });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + GLSL_H + decl + "varying vec3 vWP;varying vec2 vB;varying vec3 vK;")
      .replace("#include <begin_vertex>", `${at}
        vWP=vec3(wxz.x,y,wxz.y);${!level.sand ? "float h0=H(wxz);vB-=vec2(h0-H(wxz+vec2(.6,0.)),h0-H(wxz+vec2(0.,.6)))/.6;vK=vec3(vn(wxz/47.)*.7+vn(wxz/9.)*.3,vn(wxz/6.5)*9.+vn(wxz/19.)*14.,mix(.28,1.15,smoothstep(.22,.68,vn(wxz/17.+3.)*.65+vn(wxz/5.3+8.)*.35)));" : "vK=vec3(0.);"}
        vec3 transformed=(inverse(modelMatrix)*vec4(vWP,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + glslColour(level.sand) + "varying vec3 vWP,vK;varying vec2 vB;uniform vec3 cA,cB,cLee;")
      .replace("#include <color_fragment>", !level.sand ? `
        vec2 wp=vWP.xz;float dist=length(cameraPosition-vWP);vec3 wn=normalize(vec3(-vB.x,1.,-vB.y));
        float lee=smoothstep(.02,.28,dot(wn.xz,W1)),near=1.-smoothstep(18.,120.,dist),ph=dot(wp,W1)*9.2+vn(wp/1.9)*3.4+vK.y,fph=fwidth(ph),rip=exp(-fph*fph*.55)*vK.z*near*(1.-lee);
        vec3 col=mix(mix(cA,cB,vK.x),cLee,lee*.55)*(1.+cos(ph)*rip*.07);wn.xz+=W1*sin(ph)*rip*.1;wn=normalize(wn);
        diffuseColor.rgb=col;` : `
        vec2 wp=vWP.xz;float dist=length(cameraPosition-vWP);
        float e=max(.12,dist*.0018);float h0=H(wp);
        vec2 gr=vec2(H(wp+vec2(e,0.))-h0,H(wp+vec2(0.,e))-h0)/e+vB;
        vec3 wn=normalize(vec3(-gr.x,1.,-gr.y));
        float lee=smoothstep(.02,.28,dot(wn.xz,W1));
        float near=1.-smoothstep(18.,120.,dist);
        float ph=dot(wp,W1)*9.2+vn(wp/1.9)*3.4+vn(wp/6.5)*9.+vn(wp/19.)*14.;
        vec3 col=mix(cA,cB,vn(wp/47.)*.7+vn(wp/9.)*.3);
        float fph=fwidth(ph),rip=exp(-fph*fph*.55)*mix(.28,1.15,smoothstep(.22,.68,vn(wp/17.+3.)*.65+vn(wp/5.3+8.)*.35));
        col=mix(col,cLee,lee*.55);col*=1.+cos(ph)*rip*.07*near*(1.-lee);
        wn.xz+=W1*sin(ph)*rip*.1*near*(1.-lee);wn=normalize(wn);
        diffuseColor.rgb=col;`)
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(wn,0.)).xyz);");
  }; return mat;
}
function skirtGeo(rock) {
  const A = 64, K = 6, p = rock.attributes.position, foot = new Array(A).fill(0);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0 || y > 0.08) continue; const a = Math.floor((Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) + 1) % 1 * A); foot[a] = Math.max(foot[a], Math.hypot(p.getX(i), p.getZ(i))); }
  const f = foot.map((_, i) => { let m = 0; for (let k = -3; k <= 3; k++) m += foot[(i + k + A) % A] || 0.7; return m / 7; });
  const pos = [], nor = [], t = [], ft = [], idx = [];
  for (let k = 0; k <= K; k++) for (let j = 0; j < A; j++) { const a = (j + 0.5) / A * Math.PI * 2; pos.push(Math.cos(a), 0, Math.sin(a)); nor.push(0, 1, 0); t.push(k / K); ft.push(f[j]); }
  for (let k = 0; k < K; k++) for (let j = 0; j < A; j++) { const a = k * A + j, b = k * A + (j + 1) % A; idx.push(a, b, a + A, b, b + A, a + A); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("aT", new THREE.Float32BufferAttribute(t, 1)); g.setAttribute("aFoot", new THREE.Float32BufferAttribute(ft, 1)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  return g;
}
const hash = n => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
// r: solid radius at ground level (7.5 to 30). h: height above the group's origin (30 to 120).
// Put the origin at the ground under it: position.set(x, height(x, z), z).
export function rock({ r = 20, h = 60, seed = 1 } = {}) {
  makeRockMats();
  const n = Math.abs(Math.round(seed)), k = n % 4, g = new THREE.Group(), turn = new THREE.Group();
  const m = part("rock" + k, rockMat), s = new THREE.Mesh(geo["skirt" + k], skirtMat); s.receiveShadow = true;
  m.scale.set(r, h * (0.98 + hash(seed) * 0.04), r); s.scale.set(r, 1, r);
  turn.rotation.y = hash(seed + 5) * Math.PI * 2; turn.add(m, s); g.add(turn);
  g.radius = r; g.shape = k;
  return g;
}

// ---------------- the dead town ----------------
// Shapes from blender/places.py. A whole quarter of it is four or five draws: every house of a kind goes out together.
let clayMat, bankMat; const UP = new THREE.Vector3(0, 1, 0), HOUSE = [[5, 4], [5.2, 4.5], [5.5, 4.2], [3.6, 3.6]]; // half sizes, for the sand banked against them
function makeClay() {
  clayMat = std({ roughness: 1 });
  clayMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, NOISE());
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCP,vCN;")
      .replace("#include <fog_vertex>", `#include <fog_vertex>
        vFogDepth*=.8;vec4 cw=vec4(transformed,1.);vec3 cn=objectNormal;
        #ifdef USE_INSTANCING
        cw=instanceMatrix*cw;cn=mat3(instanceMatrix)*cn;
        #endif
        vCP=(modelMatrix*cw).xyz;vCN=mat3(modelMatrix)*cn;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + glslColour(false) + "varying vec3 vCP,vCN;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float cd=length(cameraPosition-vCP),close=1.-smoothstep(14.,70.,cd);vec3 cw3=normalize(vCN);
        vec4 n1=vn4(vec2(vCP.x+vCP.z,vCP.y*1.3)*.55),n2=vn4(vec2(vCP.x-vCP.z,vCP.y*3.4)*1.9); // patched plaster, and the straw and courses under it
        diffuseColor.rgb*=.84+.32*n1.r;diffuseColor.rgb*=1.+(n2.g-.5)*.24*close;`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(.17,.12,.08)*(1.-max(0.,cw3.y));");
  };
  bankMat = sandLike("attribute vec2 aS;", "vec2 wxz=position.xz;float y=H(wxz)+position.y;vB=aS;");
}
function many(name, mat, list) { // list: [Matrix4]
  const m = new THREE.InstancedMesh(geo[name], mat, list.length); list.forEach((q, i) => m.setMatrixAt(i, q)); m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; return m;
}
// spots: [{ x, z, turn, kind, size }] in the world. Add the group to the scene and leave its transform alone
export function town(spots) {
  if (!clayMat) makeClay(); const g = new THREE.Group(), by = [[], [], [], []], pos = [], sl = [], idx = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), N = 20, RINGS = [[-0.5, 1], [1.1, 0.62], [3.2, 0.2], [6.2, 0], [7, -0.35]];
  for (const o of spots) {
    const [hx, hz] = HOUSE[o.kind], c = Math.cos(o.turn), s = Math.sin(o.turn), size = o.size || 1; let low = 1e9, sum = 0;
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const h = height(o.x + (hx * a * c + hz * b * s) * size, o.z + (hz * b * c - hx * a * s) * size); low = Math.min(low, h); sum += h / 4; }
    const y = o.y = low * 0.6 + sum * 0.4 - 0.5; by[o.kind].push(m.compose(p.set(o.x, y, o.z), q.setFromAxisAngle(UP, o.turn), sc.setScalar(size)).clone());
    const at = pos.length / 3, tall = 1.5 + hash(o.x * 0.13 + o.z * 0.07) * 1.6;
    RINGS.forEach(([out, k], r) => { for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, u = Math.cos(a), w = Math.sin(a), e = Math.max(Math.abs(u) / hx, Math.abs(w) / hz), lx = (u / e + u * out) * size, lz = (w / e + w * out) * size, dx = u * c + w * s, dz = w * c - u * s;
      const wind = 1 + 0.9 * Math.max(0, -(dx * WINDX + dz * WINDZ)), next = RINGS[Math.min(4, r + 1)], fall = r < 4 ? tall * wind * (k - next[1]) / (next[0] - out) : 0;
      pos.push(o.x + lx * c + lz * s, tall * wind * k + (r === 4 ? -0.3 : 0.05), o.z + lz * c - lx * s); sl.push(-dx * fall, -dz * fall);
    } });
    for (let r = 0; r < 4; r++) for (let i = 0; i < N; i++) { const a = at + r * N + i, b = at + r * N + (i + 1) % N; idx.push(a, b, a + N, b, b + N, a + N); }
  }
  const rows = by.map((l, k) => { if (!l.length) return null; const h = many("house" + k, clayMat, l); g.add(h); return h; });
  const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute("aS", new THREE.Float32BufferAttribute(sl, 2)); b.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); b.setIndex(idx);
  b.computeBoundingSphere(); b.boundingSphere.radius += 60; const bank = new THREE.Mesh(b, bankMat); bank.receiveShadow = true; g.add(bank);
  // only the first n are drawn: listed from the far end, the houses you have passed cost nothing
  g.userData.keep = n => { if (g.userData.kept === n) return; g.userData.kept = n; const c = [0, 0, 0, 0]; for (let i = 0; i < n; i++) c[spots[i].kind]++; rows.forEach((h, k) => { if (h) { h.count = c[k]; h.visible = c[k] > 0; } }); b.setDrawRange(0, n * 480); bank.visible = n > 0; }; return g;
}
// one piece that moves by itself: "tower", or "post", a wind catcher
export function piece(name) { if (!clayMat) makeClay(); return part(name, clayMat); }

// ---------------- the ship that fell before ----------------
let wreckMat, wreckRound;
const rusty = m => { m.color.set("#e2b28e"); return m; };
export function wreck() { // our own ship, smaller and long dead, on its side with its belly to the wind. Origin on the ground under its middle, its length along z
  wreckMat ||= rusty(makeShipMat()); wreckRound ||= rusty(makeShipMat(true));
  const g = new THREE.Group(), body = new THREE.Group(); body.add(part("ship_hull", wreckMat), part("ship_round", wreckRound)); body.scale.setScalar(0.56); body.rotation.set(0.1, 0, 1.22, "YXZ"); body.position.set(6, 10, 2); g.add(body); return g;
}
export function ribs(list) { // [{ x, z, turn, size, sink }]: turn 0 leans toward +x
  wreckMat ||= rusty(makeShipMat()); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  return many("rib", wreckMat, list.map(o => m.compose(p.set(o.x, height(o.x, o.z) - (o.sink || 0), o.z), q.setFromAxisAngle(UP, o.turn), s.setScalar(o.size || 1)).clone()));
}

// ---------------- the ship ----------------
const BX = 40, ZS = [-44, 0, 44];
let shipMat, roundMat, lampMat;
// plating from three sides in the ship's own space, so it stays put as the ship swings and falls
function makeShipMat(round) {
  const mat = std({ roughness: 0.62, metalness: 0.35, flatShading: !round, side: THREE.DoubleSide });
  mat.customProgramCacheKey = () => "ship" + !!round;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uHull: { value: tex.hull }, uHullN: { value: tex.hull_n } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOP,vON,vAx,vAy,vAz;")
      .replace("#include <fog_vertex>", "#include <fog_vertex>\nvFogDepth*=.68;vOP=position;vON=objectNormal;vAx=normalMatrix*vec3(1.,0.,0.);vAy=normalMatrix*vec3(0.,1.,0.);vAz=normalMatrix*vec3(0.,0.,1.);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vOP,vON,vAx,vAy,vAz;uniform sampler2D uHull,uHullN;
      float rustK;vec3 bumpO;
      void plate(vec2 uv,vec3 T,vec3 B,float w,inout vec3 c){
        vec3 t=texture2D(uHull,uv).rgb,n=texture2D(uHullN,uv).rgb*2.-1.;c+=t*t*4.*w;bumpO+=(T*n.x+B*n.y)*w;}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 on=${round ? "normalize(vON)" : "normalize(cross(dFdx(vOP),dFdy(vOP)))"};if(!gl_FrontFacing)on=-on;
        // the tank's courses (13 m, joins under the hoops) each take their plating from somewhere else
        vec2 off=vOP.x<-24.?fract(floor((vOP.z+45.)/13.)*vec2(.377,.619)):vec2(0.);
        vec3 w=pow(abs(on),vec3(6.));w/=w.x+w.y+w.z;vec3 g=sign(on+1e-5),c=vec3(0.);bumpO=vec3(0.);
        const float K=1./21.;
        plate(vec2(-vOP.z*g.x,vOP.y)*K+off,vec3(0.,0.,-g.x),vec3(0.,1.,0.),w.x,c);
        plate(vec2(vOP.x*g.z,vOP.y)*K+.43+off,vec3(g.z,0.,0.),vec3(0.,1.,0.),w.z,c);
        plate(vec2(vOP.x,-vOP.z*g.y)*K+.21+off,vec3(1.,0.,0.),vec3(0.,0.,-g.y),w.y,c);
        // a second, bigger pass: whole sheets replaced, faded or scorched
        float big=texture2D(uHull,(vOP.xz+vOP.y*vec2(.71,.53))/61.+.6).g;
        diffuseColor.rgb*=mix(vec3(1.),c,.82)*mix(.8,1.16,smoothstep(.3,.72,big));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),.16)*.92;
        rustK=smoothstep(.12,.5,(c.r-c.b)/(c.r+.02));`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness-.14,.96,rustK);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metalness*(1.-rustK*.8);")
      .replace("#include <normal_fragment_maps>", "normal=normalize(normal+(vAx*bumpO.x+vAy*bumpO.y+vAz*bumpO.z)*1.1);")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        { // the desert below and the pale sky: bounce light, and the dull shine that says metal
          vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz),v=normalize(vViewPosition);
          vec3 r=(vec4(reflect(-v,normal),0.)*viewMatrix).xyz;
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(.42,.28,.16)*max(0.,dot(wn,vec3(.42,-.86,.28)));
          vec3 env=mix(vec3(.46,.27,.12),vec3(.62,.6,.52),smoothstep(-.25,.35,r.y));
          float fr=.05+.4*pow(1.-clamp(dot(normal,v),0.,1.),3.);
          totalEmissiveRadiance+=env*fr*(1.-rustK*.85)*mix(.35,1.,clamp(vColor.r*3.,0.,1.));
        }`);
  };
  return mat;
}
// Origin is on the ground below it: position.set(x, height(x, z), z). The hull hangs `alt` metres up.
export function ship({ alt = 78 } = {}) {
  shipMat ||= makeShipMat(); roundMat ||= makeShipMat(true);
  // lamps and haze-piercing glows are unlit
  lampMat ||= new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const hull = part("ship_hull", shipMat), round = part("ship_round", roundMat), lamps = part("ship_lamps", lampMat, false); body.add(hull, round, lamps);
  const rigs = [], anchors = [];
  for (const z of ZS) for (const sx of [-1, 1]) {
    const rig = part("ship_rig", shipMat); rig.position.set(sx * (BX - 6), -9, z); rig.userData.side = sx; body.add(rig); rigs.push(rig);
    const a = new THREE.Object3D(); a.position.set(0, -17.6, 0); rig.add(a); anchors.push(a);
  }
  const glow = (x, y, z, s, c, o) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft(), color: c, opacity: o, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.position.set(x, y, z); sp.scale.setScalar(s); sp.userData.o = o; body.add(sp); return sp; };
  const drives = geo.ship_lamps.userData.drives.map(([x, y, z, R]) => glow(x, y, z, R * 1.6, "#ff9a3c", 0.22));
  const beacons = geo.ship_lamps.userData.beacons.map(([x, y, z]) => glow(x, y, z, 8, "#ff5a2a", 0.9));

  // dust dragged up from the ground underneath
  const M = 420, dp = new Float32Array(M * 3), da = new Float32Array(M), ds = new Float32Array(M), dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(dp, 3)); dg.setAttribute("alpha", new THREE.BufferAttribute(da, 1)); dg.setAttribute("size", new THREE.BufferAttribute(ds, 1));
  const dustMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: soft() }, scale: { value: 800 } },
    vertexShader: "attribute float alpha,size;varying float a,f;uniform float scale;void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(900.,size*scale/max(1.,-m.z));a=alpha*smoothstep(4.,30.,-m.z);f=1.-exp(-pow(-m.z*.00115,2.));}",
    fragmentShader: "uniform sampler2D map;varying float a,f;void main(){float k=texture2D(map,gl_PointCoord).a*a;if(k<.004)discard;gl_FragColor=vec4(mix(vec3(.50,.30,.14),vec3(.70,.56,.36),f),k);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}"
  });
  const dust = new THREE.Points(dg, dustMat), sz = new THREE.Vector2(); dust.frustumCulled = false; dust.renderOrder = 4; g.add(dust);
  dust.onBeforeRender = (r, sc, cam) => { const rt = r.getRenderTarget(); rt ? sz.set(rt.width, rt.height) : r.getDrawingBufferSize(sz); dustMat.uniforms.scale.value = sz.y * 0.5 * cam.projectionMatrix.elements[5]; };

  let now = 0, k = 0, bed = 0; const snaps = [];
  const pose = () => {
    const t = now;
    let x = Math.sin(t * 0.071) * 4, y = alt + Math.sin(t * 0.23) * 1.4, z = Math.cos(t * 0.053) * 3, roll = Math.sin(t * 0.11) * 0.018, pitch = Math.sin(t * 0.083 + 1) * 0.01, yaw = Math.sin(t * 0.037) * 0.03;
    for (const rig of rigs) { rig.rotation.set(Math.sin(t * 0.7 + rig.position.z) * 0.015, 0, Math.sin(t * 0.55 + rig.position.x) * 0.02); rig.position.y = -9; }
    for (const s of snaps) {
      const e = Math.max(0, t - (s.t ??= t)), rig = rigs[s.i], sx = rig.userData.side, on = Math.min(1, e * 6);
      rig.rotation.z += sx * 0.7 * Math.exp(-e * 1.3) * Math.sin(e * 9); rig.rotation.x += 0.35 * Math.exp(-e * 1.6) * Math.sin(e * 7); rig.position.y -= 4 * Math.exp(-e * 3) * on;
      // the pull that was on that side is gone: it kicks up there, swings, and stays a little out of true
      roll += sx * (0.11 * Math.exp(-e * 0.7) * Math.sin(e * 2.2) + 0.025 * on);
      pitch -= Math.sign(rig.position.z) * (0.05 * Math.exp(-e * 0.8) * Math.sin(e * 2.6) + 0.008 * on);
      y += 5 * Math.exp(-e * 1.1) * Math.sin(e * 3.4); x += sx * 3 * Math.exp(-e) * Math.sin(e * 2);
    }
    if (k > 0) {
      const q = k * k, wob = Math.sin(k * 17) * (1 - k) * Math.min(1, k * 5) * 0.09;
      roll += wob + 0.5 * Math.pow(k, 1.4) + 0.07 * bed; pitch += 0.3 * q - wob * 0.6 - 0.05 * bed; yaw += 0.55 * q;
      y = y * (1 - q) + (6 - 13 * bed) * q; // it comes to rest on its side and beds down, a wreck half in the sand
      x -= 55 * k; z += 25 * q;
    }
    body.position.set(x, y, z); body.rotation.set(pitch, yaw, roll, "YXZ");
  };
  g.anchors = anchors;
  g.snap = i => { if (rigs[i] && !snaps.some(s => s.i === i)) snaps.push({ i, t: null }); };
  g.fall = (v, settle = 0) => { k = Math.min(1, Math.max(0, v)); bed = settle; pose(); };
  g.reset = () => { snaps.length = 0; k = bed = 0; pose(); };
  g.tick = t => {
    now = t; pose();
    const alive = 1 - k;
    for (let i = 0; i < drives.length; i++) drives[i].material.opacity = 0.22 * alive * (0.8 + 0.2 * Math.sin(t * 5 + i * 1.7)) * (k > 0 && Math.sin(t * 31 + i * 5) > 0.9 - k * 1.6 ? 0.15 : 1);
    for (let i = 0; i < beacons.length; i++) beacons[i].material.opacity = Math.pow(Math.max(0, Math.sin(t * 2.6 + (i % 2) * Math.PI)), 6) * 0.95 * Math.min(1, alive * 2.5);
    lamps.visible = k < 0.8;
    g.updateMatrixWorld();
    const ox = g.position.x + body.position.x, oz = g.position.z + body.position.z;
    for (let i = 0; i < M; i++) {
      const life = 5 + hash(i) * 4, p = (t / life + hash(i + 0.3)) % 1;
      const rise = p * p, a = hash(i + 0.7) * 6.283 + t * 0.12 * (1 + hash(i + 2)) + p * 2.5;
      const rad = (14 + 50 * hash(i + 1.9)) * (1 - 0.55 * Math.sin(p * 2.4)) , x = ox + Math.cos(a) * rad * 0.8, z = oz + Math.sin(a) * rad * 1.25;
      const gy = height(x, z);
      dp[i * 3] = x - g.position.x; dp[i * 3 + 1] = gy - g.position.y + 2 + rise * Math.max(0, body.position.y - 24) * (0.35 + 0.65 * hash(i + 4)); dp[i * 3 + 2] = z - g.position.z;
      ds[i] = 7 + p * 16 + hash(i + 5) * 6;
      da[i] = 0.28 * Math.min(1, p * 6) * (1 - p) * (body.position.y > 20 ? 1 : 0.4) * (0.4 + 0.6 * alive);
    }
    dg.attributes.position.needsUpdate = dg.attributes.alpha.needsUpdate = dg.attributes.size.needsUpdate = true;
  };
  g.tick(0);
  return g;
}

// ---------------- cables ----------------
let cableMat;
// World coordinates: add the mesh to the scene and leave its transform alone. Call set() every frame.
export function cable(a, b, { r = 0.45, sag = 0.03 } = {}) {
  cableMat ||= (() => {
    const m = solid({ color: "#54432f", roughness: 0.7, metalness: 0.25 });
    m.onBeforeCompile = s => { // three strands, wound
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aw;varying vec2 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=aw;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vW;")
        .replace("#include <color_fragment>", "#include <color_fragment>\nfloat st=abs(sin(vW.y*1.5+vW.x*2.6));diffuseColor.rgb*=mix(1.,.3+1.15*smoothstep(0.,.75,st),1.-smoothstep(.5,1.4,fwidth(vW.x*2.6)));");
    };
    return m;
  })();
  const N = 25, S = 8, H = 2, pos = new Float32Array(H * N * S * 3), nor = new Float32Array(pos.length), aw = new Float32Array(H * N * S * 2), idx = [];
  for (let h = 0; h < H; h++) for (let i = 0; i < N - 1; i++) for (let j = 0; j < S; j++) { const p = h * N * S + i * S + j, q = h * N * S + i * S + (j + 1) % S; idx.push(p, q, p + S, q, q + S, p + S); }
  const g = new THREE.BufferGeometry(); g.setIndex(idx);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("aw", new THREE.BufferAttribute(aw, 2));
  const mesh = new THREE.Mesh(g, cableMat); mesh.frustumCulled = false; mesh.castShadow = true;
  const pts = [0, 1].map(() => Array.from({ length: N }, () => new THREE.Vector3())), old = [0, 1].map(() => Array.from({ length: N }, () => new THREE.Vector3()));
  const seg = [0, 0], A = new THREE.Vector3(), B = new THREE.Vector3(), t = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), d = new THREE.Vector3();
  let loose = false;
  const curve = (u, out) => { out.lerpVectors(A, B, u); out.y -= 4 * u * (1 - u) * A.distanceTo(B) * sag; return out; };
  const even = Array.from({ length: N }, () => new THREE.Vector3());
  const draw = () => {
    for (let h = 0; h < H; h++) {
      if (loose) for (let k = 0; k < 3; k++) { // drawn as a curve, whatever small kinks the swing leaves
        const from = k ? even : pts[h]; let last = d.copy(from[0]).clone();
        for (let i = 0; i < N; i++) { const now = from[i].clone(); if (i && i < N - 1) even[i].copy(now).multiplyScalar(0.5).addScaledVector(last, 0.25).addScaledVector(from[i + 1], 0.25); else even[i].copy(now); last = now; }
      }
      let run = h ? seg[0] * (N - 1) : 0; x.set(1, 0, 0);
      for (let i = 0; i < N; i++) {
        const P = loose ? even : pts[h]; t.subVectors(P[Math.min(N - 1, i + 1)], P[Math.max(0, i - 1)]).normalize();
        x.addScaledVector(t, -x.dot(t)); if (x.lengthSq() < 1e-4) x.set(0, 0, 1).addScaledVector(t, -t.z); x.normalize(); y.crossVectors(t, x);
        if (i) run += P[i].distanceTo(P[i - 1]);
        const frayed = loose && i === (h ? 0 : N - 1); // the cut end splays
        for (let j = 0; j < S; j++) {
          const an = j / S * Math.PI * 2, o = (h * N * S + i * S + j), c = Math.cos(an), s = Math.sin(an), rr = frayed ? r * (j % 2 ? 2.2 : 0.3) : r;
          d.set(0, 0, 0).addScaledVector(x, c).addScaledVector(y, s);
          pos[o * 3] = P[i].x + d.x * rr; pos[o * 3 + 1] = P[i].y + d.y * rr; pos[o * 3 + 2] = P[i].z + d.z * rr;
          d.toArray(nor, o * 3); aw[o * 2] = run; aw[o * 2 + 1] = an;
        }
      }
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.aw.needsUpdate = true;
  };
  // h = 0 is the half fixed at a, h = 1 the half fixed at b
  mesh.set = (a, b, cut = false, dt = 1 / 60) => {
    A.copy(a); B.copy(b);
    if (!cut) {
      loose = false;
      for (let h = 0; h < H; h++) for (let i = 0; i < N; i++) curve((h + i / (N - 1)) / 2, pts[h][i]);
      seg[0] = pts[0][0].distanceTo(pts[0][N - 1]) / (N - 1); seg[1] = seg[0];
    } else {
      if (!loose) { // let go: each half springs back towards its own end, up and aside
        loose = true; x.subVectors(B, A).normalize(); y.set(-x.z, 0, x.x).normalize();
        for (let h = 0; h < H; h++) for (let i = 0; i < N; i++) {
          const u = h ? 1 - i / (N - 1) : i / (N - 1), back = (h ? 1 : -1) * u * u * 0.9; // u = 0 at the fixed end, 1 at the cut
          old[h][i].copy(pts[h][i]).addScaledVector(x, -back).addScaledVector(y, -(h ? -1 : 1) * Math.sin(u * 5) * u * 0.5); old[h][i].y -= Math.sin(u * 3.6) * u * 0.6;
        }
      }
      const n = Math.max(1, Math.round(dt * 120)), sd = dt / n;
      for (let s = 0; s < n && dt > 0; s++) for (let h = 0; h < H; h++) {
        const P = pts[h], O = old[h], pin = h ? N - 1 : 0, end = h ? B : A;
        for (let i = 0; i < N; i++) { if (i === pin) continue; d.subVectors(P[i], O[i]).multiplyScalar(0.992); O[i].copy(P[i]); P[i].add(d); P[i].y -= 22 * sd * sd; }
        P[pin].copy(end);
        for (let it = 0; it < 10; it++) for (let m = 0; m < N - 1; m++) {
          const i = h ? N - 2 - m : m, p = P[i], q = P[i + 1]; d.subVectors(q, p); const L = d.length() || 1, f = (L - seg[h]) / L;
          if (i === pin) q.addScaledVector(d, -f); else if (i + 1 === pin) p.addScaledVector(d, f); else { p.addScaledVector(d, f / 2); q.addScaledVector(d, -f / 2); }
        }
        // steel rope is stiff: no point may fold sharply between its neighbours
        for (const w of [2, 5]) for (let i = 0; i + w < N; i++) {
          const p = P[i], q = P[i + w]; d.subVectors(q, p); const L = d.length() || 1, min = seg[h] * w * (w === 2 ? 0.97 : 0.86); if (L >= min) continue;
          const f = (min - L) / L * 0.5; if (i !== pin) p.addScaledVector(d, i + w === pin ? -f * 2 : -f); if (i + w !== pin) q.addScaledVector(d, i === pin ? f * 2 : f);
        }
        for (let i = 0; i < N; i++) { if (i === pin) continue; const gy = height(P[i].x, P[i].z) + r * 0.6; if (P[i].y < gy) { P[i].y = gy; O[i].lerp(P[i], 0.35); } }
      }
    }
    draw(); return mesh;
  };
  return mesh.set(a, b);
}
