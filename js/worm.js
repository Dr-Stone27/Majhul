// The worm. The body is modelled straight in blender/worm.py (ring plates with overlapping, chipped
// lips) and bent along the frame chain on the graphics card. Low on the ground it turns into the
// dunes' own sand. There is no plate: `open` lifts the hide's own lip at the hooked ring.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLSL_H, GLSL_FULL, GLSL_SWELL, noises, glslColour, height, rng } from "./world.js";
import { level, solid } from "./level.js";

export const LIP = 19.2, REIN = 0.95; // where the raised edge is held open, a good three metres ahead of the rider, and how far each hook is from the middle: held in front, like reins
const HOOK = 20, NF = 361, LIFT = 0.8, TILE = 44 / 6, TAU = Math.PI * 2;
const url = n => new URL("../assets/" + n, import.meta.url).href;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const taper = s => { const f = s / 180; return (0.93 + 0.07 * Math.min(1, f * 12)) * (f > 0.55 ? 1 - Math.pow(Math.min(1, (f - 0.55) / 0.45), 1.7) * 0.86 : 1); };
// how far the whole pattern slides so that the hooked lip lands a metre in front of plateAt
const slide = s => ss(2, HOOK, s) * (1 - ss(HOOK + 2, HOOK + 30, s));

let cache = null, pending = null;
function load() {
  return pending ||= (async () => {
    const tl = new THREE.TextureLoader(), tex = n => tl.loadAsync(url(n)).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = level.n > 1 ? 8 : 4; return t; });
    const [gltf, nmap, dmap] = await Promise.all([new GLTFLoader().loadAsync(url(!level.worm ? "worm_lite.glb" : "worm.glb")), tex("worm_n.jpg"), tex("worm_d.jpg")]);
    const geo = {}; gltf.scene.traverse(o => { if (o.isMesh) geo[o.name] = o.geometry; });
    const plain = (g, k) => { for (const n of ["position", "normal"]) { const a = g.attributes[n], out = new Float32Array(a.count * 3), m = n === "position" ? k : 1; for (let i = 0; i < a.count; i++) out.set([a.getX(i) * m, a.getY(i) * m, a.getZ(i) * m], i * 3); g.setAttribute(n, new THREE.BufferAttribute(out, 3)); } g.computeBoundingSphere(); return g; };
    plain(geo.lips, 20); plain(geo.tooth, 2);
    const d = geo.tooth.attributes._data, col = new Float32Array(d.count * 3), a = new THREE.Color("#6e4a30"), b = new THREE.Color("#e9dcbb"), c = new THREE.Color();
    for (let i = 0; i < d.count; i++) { c.copy(a).lerp(b, d.getX(i)); col.set([c.r, c.g, c.b], i * 3); }
    geo.tooth.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const body = [geo.near, geo.mid, geo.tail];
    cache = { geo, body, nmap, dmap, foot: footing([geo.near, geo.mid]) };
    return cache;
  })();
}

// the hide's own triangles sorted by where they are, (metres back, angle), so feet can stand on them
const CS = 0.5, CA = 0.1, NS = 240, NA = 40;
function footing(chunks) {
  const cells = Array.from({ length: NS * NA }, () => []), tri = [];
  for (const g of chunks) {
    const P = g.attributes.position, D = g.attributes._data, I = g.index.array;
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]], x = v.map(i => P.getX(i) * 200), y = v.map(i => P.getY(i) * 4);
      const det = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2]); if (Math.abs(det) < 1e-7) continue;
      const x0 = Math.max(0, Math.floor(Math.min(...x) / CS)), x1 = Math.min(NS - 1, Math.floor(Math.max(...x) / CS)), y0 = Math.max(0, Math.floor((Math.min(...y) + 2) / CA)), y1 = Math.min(NA - 1, Math.floor((Math.max(...y) + 2) / CA));
      if (x0 > x1 || y0 > y1) continue;
      const id = tri.length; tri.push([x[0], x[1], x[2], y[0], y[1], y[2], 1 / det, ...v.map(i => P.getZ(i) * 10), ...v.map(i => D.getX(i))]);
      for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) cells[i * NA + j].push(id);
    }
  }
  return { cells, tri };
}

// ---------------------------------------------------------------- shaders
let dot = null;
function grain() {
  if (dot) return dot;
  const n = 16, a = new Uint8Array(n * n * 4).fill(255); for (let i = 0; i < n * n; i++) a[i * 4 + 3] = 255 * Math.max(0, 1 - Math.hypot((i % n) / (n - 1) - 0.5, Math.floor(i / n) / (n - 1) - 0.5) * 2);
  dot = new THREE.DataTexture(a, n, n); dot.needsUpdate = true; dot.magFilter = THREE.LinearFilter; return dot;
}

// ---------------------------------------------------------------- shaders
const BEND = `
attribute vec4 _data;
uniform highp sampler2D uFrames; uniform float uOpen, uShift, uLen, uLenK, uRk;
vec3 gRound;
void bend(out vec3 pos, out vec3 nor, out vec2 hide, out float gap){
  float s0=position.x*200., th=position.y*4., r=position.z*10.*uRk;
  float sm=s0*uLenK, S=sm+uShift*smoothstep(2.,${HOOK}.,sm)*(1.-smoothstep(${HOOK + 2}.,${HOOK + 30}.,sm));
  float ct=cos(th), st=sin(th);
  vec3 n=normal; float x=abs(th*7.), ds=s0-${HOOK}.;
  float across=pow(clamp(1.-x*x/7.5625,0.,1.),1.25), t=clamp((1.5-ds)/1.45,0.,1.);
  if(_data.x>.001){ r+=uOpen*${LIFT}*_data.x*uRk; n.x+=uOpen*${LIFT}*across*6.*t*(1.-t)/1.45*.8; }
  gap=uOpen*across*(1.-smoothstep(.5,1.7,abs(ds)));
  float f=clamp(S/uLen,0.,1.)*${NF - 1}.; int i=int(min(floor(f),${NF - 2}.)); float k=f-float(i);
  vec3 p=mix(texelFetch(uFrames,ivec2(i,0),0).xyz,texelFetch(uFrames,ivec2(i+1,0),0).xyz,k);
  vec3 u=normalize(mix(texelFetch(uFrames,ivec2(i,1),0).xyz,texelFetch(uFrames,ivec2(i+1,1),0).xyz,k));
  vec3 b=normalize(mix(texelFetch(uFrames,ivec2(i,2),0).xyz,texelFetch(uFrames,ivec2(i+1,2),0).xyz,k));
  vec3 fw=cross(b,u), out_=u*ct+b*st, round_=b*ct-u*st;
  gRound=round_; pos=p+out_*r;
  nor=normalize(out_*n.z+round_*n.y-fw*n.x);
  hide=vec2(th/6.2831853*6., s0/${TILE.toFixed(5)});
}`;

const FRAG = `
uniform sampler2D uHideN, uHideD; uniform float uBury, uRk; uniform vec2 uStill;
uniform vec3 cA, cB, cLee, cHide, cTop, cCrack;
varying vec3 vWP; varying vec2 vHide; varying vec4 vData; varying float vGap;
float sandW, fleshW; vec3 wnOut; float glowW;
vec3 duneNormal(vec2 p,float h0,vec4 sw,float d0,float dist){float e=max(.12,dist*.0018);vec3 n=normalize(vec3(h0-H(p+vec2(e,0.)),e,h0-H(p+vec2(0.,e))));
 if(sw.r+sw.b+sw.g>.002){float e2=max(.34,dist*.0022);vec2 px=p+vec2(e2,0.),pz=p+vec2(0.,e2);vec2 g=vec2(swellH(px,swellAt(px),0.)-d0,swellH(pz,swellAt(pz),0.)-d0)/e2;g/=1.+.6*length(g);n=normalize(vec3(n.x/n.y-g.x,1.,n.z/n.y-g.y));}
 return n;}
`;
// colour: hide first, then sand drifted over it, then the dunes themselves where it meets the ground
const COLOR = `
  vec2 wp=vWP.xz; float dist=length(cameraPosition-vWP);
  vec4 hd=texture2D(uHideD,vHide); vec4 big=texture2D(uHideD,vHide*vec2(.3333333,.29)+vec2(.37,.61));
  vec3 nt=texture2D(uHideN,vHide).xyz*2.-1.; vec3 nb=texture2D(uHideN,vHide*vec2(.3333333,.29)+vec2(.37,.61)).xyz*2.-1.;
  float farK=smoothstep(25.,110.,dist);
  nt=normalize(vec3(nt.xy*1.25+nb.xy*(.45+.5*farK),nt.z));
  float ao=hd.g*mix(1.,big.g,.6);
  vec3 faceDir=vec3(gl_FrontFacing?1.:-1.);
  vec3 Ng=normalize((vec4(normalize(vNormal)*faceDir.x,0.)*viewMatrix).xyz);
  // tangent frame from how the texture runs across the screen
  vec3 q0=dFdx(vWP), q1=dFdy(vWP); vec2 s0=dFdx(vHide), s1=dFdy(vHide);
  vec3 q1p=cross(q1,Ng), q0p=cross(Ng,q0); vec3 Tn=q1p*s0.x+q0p*s1.x, Bn=q1p*s0.y+q0p*s1.y;
  float det=dot(q0,cross(q1,Ng)); float inv=inversesqrt(max(max(dot(Tn,Tn),dot(Bn,Bn)),1e-12))*sign(det);
  vec3 hideN=normalize(Tn*inv*nt.x+Bn*inv*nt.y+Ng*nt.z);

  float tone=clamp(((hd.b-.5)*1.5+(big.b-.5)*1.1*(1.-.7*farK)+(vData.w-.5)*.25*(1.-farK))+.5-.1*farK,0.,1.);
  float face=smoothstep(.25,.75,hd.r);
  vec3 col=mix(cHide,cTop,clamp(face*.55+(tone-.5)*1.3,0.,1.));
  col*=.78+.5*tone;
  col=mix(cCrack,col,smoothstep(.12,.8,ao));
  float up=clamp(hideN.y,0.,1.), upG=clamp(Ng.y,0.,1.);
  // on the move the sand streams over the hide. Seen close (uStill.x) it lies on the hide and only creeps back, or the folds would flicker between sand and flesh
  vec2 hp=mix(wp,vHide*${TILE.toFixed(4)}-vec2(0.,uStill.y),uStill.x);
  float p1=vn(hp/3.1), p2=vn(hp/.85+17.), p3=vn(hp/.27);
  vec3 dustCol=mix(cA,cB,vn(hp/47.)*.7+vn(hp/9.)*.3);
  // a film of dust on whatever faces the sky
  col=mix(col,dustCol*.82,(1.-.45*farK)*smoothstep(.35,1.,up)*clamp(.05+.55*p1+.25*p3-.15*face,0.,.6));
  // sand lying in the hollows and in tongues behind each lip
  float lie=smoothstep(.78,1.04, vData.z*smoothstep(.45,.7,p1)*.45+upG*.62+(1.-hd.r)*.34+(1.-ao)*.12+(p1-.5)*.75+(p2-.5)*.35+(p3-.5)*.14);
  lie*=smoothstep(.45,.75,upG)*LIECUT;
  // and where the hide comes down to the ground it becomes the ground
  float h0=H(wp); vec4 sw=swellAt(wp); float sw0=swellH(wp,sw,0.); float above=vWP.y-h0-sw0-uBury;
  float edge=above+uStill.x*.8+(p1-.5)*1.0+(p2-.5)*.55+(p3-.5)*.18+(hd.r-.45)*.55+(1.-upG)*-.1;
  float bury=1.-smoothstep(.25,1.05,edge);
  float veil=(1.-smoothstep(.5,2.1,edge))*smoothstep(.3,.9,upG);
  col=mix(col,dustCol*.9,veil*.55);
  sandW=clamp(max(bury,lie),0.,1.);
  vec3 sandN=Ng;
  if(bury>.001)sandN=normalize(mix(Ng,duneNormal(wp,h0,sw,sw0,dist),clamp(bury*1.3,0.,1.))); // the ground's slope, only where the ground reaches
  float lee=smoothstep(.02,.28,dot(sandN.xz,W1));
  float near=1.-smoothstep(18.,120.,dist);
  float churn=min(1.,sw.g)*bury; float rip=mix(.35,1.,bury)*(1.-smoothstep(.08,.6,churn));
  vec2 rp=mix(hp,wp,step(.5,bury)); float ph=dot(rp,W1)*5.4+vn(rp/2.7)*4.+vn(rp/11.)*10.;
  vec3 sc=mix(dustCol,cLee,lee*.55);
  sc=mix(sc,cB*.97,churn*.3); sc*=1.+cos(ph)*.07*near*(1.-lee)*rip;
  sc*=.965+.07*fract(sin(dot(floor(rp*38.),vec2(12.9898,78.233)))*43758.5453)*near;
  sandN.xz+=W1*sin(ph)*.13*near*(1.-lee)*rip;
  float fine=1.-smoothstep(6.,60.,dist); float pf=dot(rp,W1)*19.+vn(rp/1.3)*5.+vn(rp/5.)*13.; float cf=sin(pf);
  sandN.xz+=W1*(cf*.46+sin(pf*2.+.8)*.14)*fine*(1.-lee)*rip; sc*=1.+cf*.045*fine*(1.-lee)*rip;
  sandN.xz+=W1*cos(dot(wp,W1)*.85+vn(wp/21.)*7.)*.06*(1.-smoothstep(120.,520.,dist));
  if(churn>.01){ // the same clods and grit as the torn sand beside it
    float cl=1.-smoothstep(25.,110.,dist),grit=1.-smoothstep(8.,45.,dist); vec2 q=vec2(wp.x*.8+wp.y*.6,wp.y*.8-wp.x*.6); float a=vn(q/.9+11.),b=vn(wp/2.6+5.),c=vn(q/.28);
    sc*=1.+churn*((b-.5)*.08+(a-.5)*.09*cl+(c-.5)*.14*grit);
    sandN.xz+=churn*(vec2(vn(q/.55)-.5,vn(q/.55+31.)-.5)*.28*cl+vec2(c-.5,vn(q/.28+9.)-.5)*.3*grit); }
  sandN=normalize(sandN);
`;
const BODY_COLOR = `
#define LIECUT (1.-smoothstep(.0,.25,vData.x))
` + COLOR + `
  // wet flesh: the gap under the lifted lip, and the underside of the lip itself
  fleshW=max(smoothstep(.25,.75,vData.y)*smoothstep(.02,.14,vGap), gl_FrontFacing?0.:1.);
  float streak=vn(vec2(vHide.x*46.,vHide.y*9.))*.6+vn(vec2(vHide.x*130.,vHide.y*22.))*.4;
  vec3 flesh=mix(vec3(.022,.006,.004),vec3(.16,.035,.022),smoothstep(.3,.8,streak));
  col*=(1.-.55*smoothstep(.5,1.,vData.y)*(1.-fleshW))*(1.-.38*vData.z*(1.-sandW)*(1.-.6*farK));
  // the hooked lip is worn bare and darker, where hooks have scraped it for years
  col*=1.-.22*smoothstep(.1,.7,vData.x)*(1.-sandW);
  sandW*=1.-fleshW;
  col=mix(col,flesh,fleshW);
  col=mix(col,sc,sandW);
  wnOut=normalize(mix(mix(hideN,Ng,fleshW*.7),sandN,sandW));
  diffuseColor.rgb=col;
`;
// mouth: x how raw, y crease, z glow from below
const HEAD_COLOR = `
#define LIECUT 1.
` + COLOR + `
  float raw=vData.x, deep=smoothstep(.02,.5,vData.z);
  vec3 gum=mix(vec3(.13,.042,.028),vec3(.24,.085,.055),vn(vec2(vHide.x*31.,vHide.y*13.)));
  gum=mix(gum,vec3(.016,.004,.003),smoothstep(.0,.25,vData.z));
  col=mix(col*(1.-.6*vData.y),gum*(.45+.75*ao)*(1.-.5*vData.y),smoothstep(.05,.75,raw));
  fleshW=smoothstep(.2,.8,raw); sandW*=1.-smoothstep(.1,.6,raw)*(1.-bury);
  col=mix(col,sc,sandW);
  wnOut=normalize(mix(hideN,sandN,sandW));
  glowW=vData.z;
  diffuseColor.rgb=col;
`;

// ---------------------------------------------------------------- the quick hide, for levels 1 and 2
// The same steps as COLOR with the costly part, where the dunes are and which way they slope, worked out at the corners of the
// mesh. Five reads for a pixel instead of about 170.
const LIGHT_OUT = `
varying vec3 vNw,vTw;varying vec2 vDn;varying vec4 vUp;uniform float uBury;
void ground(vec3 p){vec2 q=p.xz;float h=H(q);vec4 s=swellAt(q),sx=swellAt(q+vec2(1.1,0.)),sz=swellAt(q+vec2(0.,1.1));vec2 g=(vec2(sx.r-sx.b,sz.r-sz.b)-s.r+s.b)/1.1;
 vDn=vec2(h-H(q+vec2(.6,0.)),h-H(q+vec2(0.,.6)))/.6-g/(1.+.6*length(g));vUp=vec4(p.y-h-s.r+s.b-uBury,vn(q/47.)*.7+vn(q/9.)*.3,vn(q/11.)*10.,vn(q/5.)*13.);}
`;
const LIGHT_FRAG = `
uniform sampler2D uHideN, uHideD; uniform vec2 uStill; uniform vec3 cA, cB, cLee, cHide, cTop, cCrack;
varying vec3 vWP; varying vec2 vHide; varying vec4 vData; varying float vGap; varying vec3 vNw,vTw; varying vec2 vDn; varying vec4 vUp;
float sandW, fleshW, glowW; vec3 wnOut;
`;
const LIGHT_COLOR = head => `
  vec2 wp=vWP.xz; float dist=length(cameraPosition-vWP), farK=smoothstep(25.,110.,dist), side=gl_FrontFacing?1.:-1.;
  vec4 hd=texture2D(uHideD,vHide), big=texture2D(uHideD,vHide*vec2(.3333333,.29)+vec2(.37,.61)); vec3 nt=texture2D(uHideN,vHide).xyz*2.-1.;
  float step1=${head ? "0." : "clamp(max(vData.y,vData.z*1.2),0.,1.)"}; hd=mix(hd,vec4(.5,.8,.55,hd.a),step1*.75); big=mix(big,vec4(.5,.85,.55,big.a),step1*.75); nt=normalize(mix(nt,vec3(0.,0.,1.),step1*.7)); // the front edge of a ring: too few corners to carry the pattern, which would smear
  float ao=hd.g*mix(1.,big.g,.6); vec3 Ng=normalize(vNw)*side, Tn=normalize(vTw), hideN=normalize((Tn*nt.x+cross(Ng,Tn)*nt.y)*1.6+Ng*nt.z);
  float tone=clamp(((hd.b-.5)*1.5+(big.b-.5)*1.1*(1.-.7*farK)+(vData.w-.5)*.25*(1.-farK))+.5-.1*farK,0.,1.), face=smoothstep(.25,.75,hd.r);
  vec3 col=mix(cHide,cTop,clamp(face*.55+(tone-.5)*1.3,0.,1.))*(.78+.5*tone); col=mix(cCrack,col,smoothstep(.12,.8,ao));
  float up=clamp(hideN.y,0.,1.), upG=clamp(Ng.y,0.,1.);
  vec2 hp=mix(wp,vHide*${TILE.toFixed(4)}-vec2(0.,uStill.y),uStill.x); vec4 na=vn4(hp/3.1), nb=vn4(hp/.62+17.); float p1=na.r, p2=nb.r, p3=nb.g; vec3 dustCol=mix(cA,cB,mix(vUp.y,.5,uStill.x));
  col=mix(col,dustCol*.82,(1.-.45*farK)*smoothstep(.35,1.,up)*clamp(.05+.55*p1+.25*p3-.15*face,0.,.6));
  float lie=smoothstep(.78,1.04, vData.z*smoothstep(.45,.7,p1)*.45+upG*.62+(1.-hd.r)*.34+(1.-ao)*.12+(p1-.5)*.75+(p2-.5)*.35+(p3-.5)*.14)*smoothstep(.45,.75,upG)${head ? "" : "*(1.-smoothstep(.0,.25,vData.x))"};
  float edge=vUp.x+uStill.x*.8+(p1-.5)*1.0+(p2-.5)*.55+(p3-.5)*.18+(hd.r-.45)*.55-(1.-upG)*.1-step1*.45, bury=1.-smoothstep(.25,1.05,edge);
  col=mix(col,dustCol*.9,(1.-smoothstep(.5,2.1,edge))*smoothstep(.3,.9,upG)*.55);
  sandW=clamp(max(bury,lie),0.,1.);
  vec3 sandN=normalize(mix(Ng,normalize(vec3(vDn.x,1.,vDn.y)),clamp(bury*1.3,0.,1.)));
  float lee=smoothstep(.02,.28,dot(sandN.xz,W1)), near=1.-smoothstep(10.,45.,dist), fine=(1.-smoothstep(6.,34.,dist))*(1.-lee), ph=dot(hp,W1)*5.4+na.g*4.+vUp.z*(1.-uStill.x), cf=sin(dot(hp,W1)*19.+na.b*5.+vUp.w*(1.-uStill.x))*fine;
  vec3 sc=mix(dustCol,cLee,lee*.55)*(1.+(cos(ph)*.07*near*(1.-lee)+cf*.045)*(.5-.42*bury));
  sandN.xz+=W1*(sin(ph)*.13*near*(1.-lee)+cf*.46)*(.4-.34*bury)+(nb.ba-.5)*.3*near*bury; sandN=normalize(sandN);
` + (head ? `
  float raw=vData.x; vec3 gum=mix(mix(vec3(.13,.042,.028),vec3(.24,.085,.055),hd.b),vec3(.016,.004,.003),smoothstep(.0,.25,vData.z));
  col=mix(col*(1.-.6*vData.y),gum*(.45+.75*ao)*(1.-.5*vData.y),smoothstep(.05,.75,raw));
  fleshW=smoothstep(.2,.8,raw); sandW*=1.-smoothstep(.1,.6,raw)*(1.-bury); glowW=vData.z;
  col=mix(col,sc,sandW); wnOut=normalize(mix(hideN,sandN,sandW));` : `
  fleshW=smoothstep(.25,.75,vData.y)*smoothstep(.02,.14,vGap); // only where a lip is lifted: with fewer corners, a dark underside would show as specks along every ring
  col*=(1.-.4*smoothstep(.5,1.,vData.y)*(1.-fleshW))*(1.-.38*vData.z*(1.-sandW)*(1.-.6*farK))*(1.-.22*smoothstep(.1,.7,vData.x)*(1.-sandW));
  sandW*=1.-fleshW; col=mix(col,mix(vec3(.022,.006,.004),vec3(.16,.035,.022),smoothstep(.3,.8,hd.b)),fleshW);
  col=mix(col,sc,sandW); wnOut=normalize(mix(mix(hideN,Ng,fleshW*.7),sandN,sandW));`) + `
  diffuseColor.rgb=col;`;
function lightHide(uniforms, head) {
  const m = solid({ side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    const decl = "#include <common>\nvarying vec3 vWP;varying vec2 vHide;varying vec4 vData;varying float vGap;\n" + GLSL_H + GLSL_SWELL + LIGHT_OUT;
    s.vertexShader = head
      ? "#define USE_UV\n" + s.vertexShader.replace("#include <common>", decl + "attribute vec4 _data;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;vHide=uv/${TILE.toFixed(5)};vData=_data;vGap=0.;vNw=normalize(mat3(modelMatrix)*normal);vTw=mat3(modelMatrix)*vec3(-position.z,0.,position.x)+vec3(.0001,0.,0.);ground(vWP);`)
      : s.vertexShader.replace("#include <common>", decl + BEND)
        .replace("#include <beginnormal_vertex>", "vec3 bP,bN;bend(bP,bN,vHide,vGap);vec3 objectNormal=bN;")
        .replace("#include <begin_vertex>", "vec3 transformed=bP;vWP=bP;vData=_data;vNw=bN;vTw=gRound;ground(bP);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + glslColour(false) + LIGHT_FRAG)
      .replace("#include <color_fragment>", LIGHT_COLOR(head))
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(wnOut,0.)).xyz);")
      .replace("#include <emissivemap_fragment>", head ? "totalEmissiveRadiance+=vec3(1.,.24,.05)*(glowW*glowW*.42+fleshW*.03)*(1.-sandW);" : "");
  };
  m.customProgramCacheKey = () => head ? "light-head" : "light-body";
  return m;
}

function material(uniforms, head) {
  if (!level.hide) return lightHide(uniforms, head);
  const m = solid({ roughness: 0.93, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    const decl = "#include <common>\nvarying vec3 vWP;varying vec2 vHide;varying vec4 vData;varying float vGap;\n";
    s.vertexShader = head
      ? s.vertexShader.replace("#include <common>", decl + "attribute vec4 _data;attribute vec2 uv;\n".replace("attribute vec2 uv;", ""))
        .replace("#include <begin_vertex>", `#include <begin_vertex>\nvWP=(modelMatrix*vec4(position,1.)).xyz;vHide=uv/${TILE.toFixed(5)};vData=_data;vGap=0.;`)
      : s.vertexShader.replace("#include <common>", decl + BEND)
        .replace("#include <beginnormal_vertex>", "vec3 bP,bN;bend(bP,bN,vHide,vGap);vec3 objectNormal=bN;")
        .replace("#include <begin_vertex>", "vec3 transformed=bP;vWP=bP;vData=_data;");
    if (head) s.vertexShader = "#define USE_UV\n" + s.vertexShader;
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\n" + GLSL_FULL + GLSL_SWELL + FRAG)
      .replace("#include <color_fragment>", head ? HEAD_COLOR : BODY_COLOR)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness,.34,fleshW*(1.-sandW));")
      .replace("#include <normal_fragment_maps>", "normal=normalize((viewMatrix*vec4(wnOut,0.)).xyz);")
      .replace("#include <emissivemap_fragment>", head ? "totalEmissiveRadiance+=vec3(1.,.22,.035)*glowW*glowW*.42*(1.-sandW);" : "");
  };
  m.customProgramCacheKey = () => head ? "worm-head" : "worm-body";
  return m;
}

// The light down a worm's throat. There is one, always lit, and it goes to the second worm while there is one: when the number of
// lights changes, everything in the picture has to be rebuilt, and a phone stops dead while it does that.
let ember = null, first = null, second = null;

export class Worm {
  static load() { return load(); } // models and textures, once
  constructor(scene, { length = 180, R = 7, swell } = {}) {
    if (first) second = this; else first = this;
    this.swell = swell || { uSwN: { value: null }, uSwF: { value: null }, uWN: { value: new THREE.Vector3() }, uWF: { value: new THREE.Vector3() }, uSwOn: { value: 0 } }; // how far the land has raised its sand
    this.length = length; this.R = R; this.open = 0; this.shift = 0;
    this.group = new THREE.Group(); scene.add(this.group);
    this.mouth = new THREE.Group(); this.group.add(this.mouth);
    this.edge = [-1, 1].map(() => { const o = new THREE.Object3D(); this.group.add(o); return o; });
    this.F = { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), b: new THREE.Vector3() };
    this.frames = new THREE.DataTexture(new Float32Array(NF * 3 * 4), NF, 3, THREE.RGBAFormat, THREE.FloatType);
    if (cache) this.#build(); else load().then(() => { this.#build(); if (this.last) this.update(...this.last); });
  }
  #build() {
    const { geo, body, nmap, dmap } = cache, k = this.R / 7, C = h => ({ value: new THREE.Color(h) });
    const u = this.uniforms = {
      ...this.swell,
      uFrames: { value: this.frames }, uOpen: { value: 0 }, uShift: { value: 0 }, uLen: { value: this.length }, uLenK: { value: this.length / 180 }, uRk: { value: k },
      uHideN: { value: nmap }, uHideD: { value: dmap }, ...noises(), uBury: { value: 0 }, uStill: { value: new THREE.Vector2() },
      cA: C("#bd8a5a"), cB: C("#d5b083"), cLee: C("#a9683c"), cHide: C("#55432f"), cTop: C("#8e7052"), cCrack: C("#30241a")
    };
    // raise burial.value (metres) if the land heaps sand up round the worm
    this.burial = u.uBury; this.still = u.uStill.value; // still.x 1: the sand lies on the hide, still.y: how far it has crept back
    const skin = this.skin = material(u, false), depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    depth.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\n" + BEND).replace("#include <begin_vertex>", "vec3 transformed,bN;vec2 hd;float gp;bend(transformed,bN,hd,gp);"); };
    depth.customProgramCacheKey = () => "worm-depth";
    for (const g of body) { const m = new THREE.Mesh(g, skin); m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); }

    const lips = new THREE.Mesh(geo.lips, material(u, true)); lips.scale.setScalar(k); lips.castShadow = lips.receiveShadow = true; this.mouth.add(lips);
    // rows of needle teeth: [radius, forward, how many, length, tilt forward]
    const rows = !level.worm ? [[6.0, 1.3, 40, 2.6, 0.75], [5.5, 1.0, 44, 2.0, 0.38], [5.0, -0.6, 38, 1.8, 0], [4.2, -3.2, 26, 1.5, -0.15]] : [[6.0, 1.3, 58, 2.5, 0.75], [5.5, 1.0, 66, 1.9, 0.38], [5.3, 0.35, 62, 1.7, 0.12], [5.0, -1.1, 54, 1.6, -0.05], [4.45, -2.7, 46, 1.45, -0.12], [3.8, -4.5, 38, 1.25, -0.2], [3.05, -6.5, 30, 1.0, -0.25]];
    const tm = solid({ vertexColors: true, roughness: 0.32 });
    const teeth = new THREE.InstancedMesh(geo.tooth, tm, rows.reduce((a, r) => a + r[2], 0));
    const M = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), at = new THREE.Vector3(), c = new THREE.Color(); let i = 0;
    rows.forEach(([r, fwd, n, len, tilt], q) => { for (let j = 0; j < n; j++) {
      const a = (j + (q % 2) * 0.5 + (rng() - 0.5) * 0.45) / n * TAU, ca = Math.cos(a), sa = Math.sin(a), l = len * (0.55 + rng() * 0.7) * (j % 3 ? 0.8 : 1.15);
      y.set(-ca + (rng() - 0.5) * 0.3, tilt + (rng() - 0.5) * 0.3, -sa + (rng() - 0.5) * 0.3).normalize(); z.set(0, -1, 0).addScaledVector(y, y.y).normalize(); x.crossVectors(y, z);
      at.set(ca * r, fwd + (rng() - 0.5) * 0.35, sa * r);
      M.makeBasis(x, y, z).scale(at.clone().set(l * (0.75 + rng() * 0.4), l, l * 0.9)).setPosition(at);
      teeth.setMatrixAt(i, M); teeth.setColorAt(i++, c.setScalar(Math.max(0.1, 1 - q * 0.14) * (0.8 + rng() * 0.25)).multiply(new THREE.Color(1, 1 - q * 0.04, 1 - q * 0.08)));
    } });
    teeth.scale.setScalar(k); teeth.castShadow = level.worm; this.mouth.add(teeth);
    if (!ember && level.hide) { ember = new THREE.PointLight("#ff6a20", 16, 8 * k, 1.6); this.group.parent.add(ember); }
    // sand running off the lips when the head is up
    const n = level.n < 2 ? 160 : 420, pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3).fill(-9999), 3));
    const pour = this.pour = new THREE.Points(pg, new THREE.PointsMaterial({ color: "#c9a071", size: 0.16, map: grain(), transparent: true, opacity: 0.75, alphaTest: 0.05, depthWrite: false }));
    pour.frustumCulled = false; pour.userData = { v: new Float32Array(n * 3), life: new Float32Array(n), t: 0 }; this.group.add(pour);
  }
  // metres back on the model for a point s metres back on the worm
  #rest(s) { const k = this.length / 180; let x = s; for (let i = 0; i < 18; i++) x = x + (s - (x + this.shift * slide(x))) * 0.8; return x / k; }
  // distance out from the centre line, on the hide as it is now
  surface(s, a = 0) {
    const k = this.R / 7, x = this.#rest(s), i = Math.floor(x / CS), j = Math.floor((a + 2) / CA);
    let h = 0;
    if (cache && i >= 0 && i < NS && j >= 0 && j < NA) for (const id of cache.foot.cells[i * NA + j]) {
      const t = cache.foot.tri[id], p = ((t[4] - t[5]) * (x - t[2]) + (t[2] - t[1]) * (a - t[5])) * t[6], q = ((t[5] - t[3]) * (x - t[2]) + (t[0] - t[2]) * (a - t[5])) * t[6], o = 1 - p - q;
      if (p >= -1e-3 && q >= -1e-3 && o >= -1e-3) h = Math.max(h, p * t[7] + q * t[8] + o * t[9] + this.open * LIFT * (p * t[10] + q * t[11] + o * t[12]));
    }
    return h ? h * k : this.R * 1.016 * taper(x);
  }
  // frame(s, out): s metres back from the mouth -> centre p, forward t, up u, side b
  update(frame, open = 0.5, plateAt = LIP) {
    this.last = [frame, open, plateAt];
    this.open = Math.max(0, Math.min(1, open)); this.shift = plateAt - 1 - HOOK * this.length / 180;
    const F = this.F, D = this.frames.image.data;
    for (let i = 0; i < NF; i++) {
      frame(i / (NF - 1) * this.length, F);
      D.set([F.p.x, F.p.y, F.p.z, 1], i * 4); D.set([F.u.x, F.u.y, F.u.z, 0], (NF + i) * 4); D.set([F.b.x, F.b.y, F.b.z, 0], (2 * NF + i) * 4);
    }
    this.frames.needsUpdate = true;
    if (this.uniforms) { this.uniforms.uOpen.value = this.open; this.uniforms.uShift.value = this.shift; }
    frame(0, F); this.mouth.position.copy(F.p); this.mouth.quaternion.setFromRotationMatrix(M4.makeBasis(F.b, F.t, F.u.clone().negate()));
    // where his hooks bite: on the lip itself
    const lipS = plateAt - 0.95;
    this.edge.forEach((o, e) => { const a = (e ? 1 : -1) * REIN / 7; frame(lipS, F); const r = this.surface(lipS, a); o.position.copy(F.p).addScaledVector(F.u, Math.cos(a) * r).addScaledVector(F.b, Math.sin(a) * r); });
    if (ember && (this === second || !second?.group.visible)) ember.position.set(0, -8 * this.R / 7, 0).applyQuaternion(this.mouth.quaternion).add(this.mouth.position);
    if (this.pour) this.#sand();
  }
  #sand() {
    const P = this.pour, a = P.geometry.attributes.position.array, { v, life } = P.userData, now = performance.now() / 1000, dt = Math.min(0.05, now - (P.userData.t || now)); P.userData.t = now;
    const m = this.mouth.position, raised = m.y - height(m.x, m.z) > 4; P.visible = raised; if (!raised || !dt) return;
    this.mouth.updateMatrix(); const p = new THREE.Vector3(), k = this.R / 7;
    for (let i = 0; i < life.length; i++) {
      life[i] -= dt;
      if (life[i] <= 0) {
        const th = Math.floor(Math.random() * 14) * 0.449 + Math.random() * 0.06; p.set(Math.cos(th) * 6.9 * k, 0.8, Math.sin(th) * 6.9 * k).applyMatrix4(this.mouth.matrix);
        a.set([p.x, p.y, p.z], i * 3); v.set([(Math.random() - 0.5) * 0.5, -Math.random() * 2, (Math.random() - 0.5) * 0.5], i * 3); life[i] = 0.3 + Math.random() * 1.6;
      } else { v[i * 3 + 1] -= 9 * dt; for (let q = 0; q < 3; q++) a[i * 3 + q] += v[i * 3 + q] * dt; }
    }
    P.geometry.attributes.position.needsUpdate = true;
  }
  // stand something on the back: s metres from the mouth, a = angle round the body from the top
  place(obj, frame, s, a = 0, lift = 0) {
    const F = { p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3(), b: new THREE.Vector3() };
    frame(s, F);
    const up = F.u.clone().multiplyScalar(Math.cos(a)).addScaledVector(F.b, Math.sin(a)), side = new THREE.Vector3().crossVectors(up, F.t);
    obj.position.copy(F.p).addScaledVector(up, this.surface(s, a) + lift);
    obj.quaternion.setFromRotationMatrix(M4.makeBasis(side, up, F.t));
    return F;
  }
}
const M4 = new THREE.Matrix4();

