// Which picture can this device draw? It is timed, never guessed from the phone's name.
//   full:  computers, iPhones and strong Androids. Nothing about it changes here.
//   light: the same desert, ride and people, drawn for about a tenth of the work (see BUILD.md).
// First a small sum on the graphics chip, before anything has loaded, picks one of the two. Then, once the desert
// is standing, measure() times the real thing and settles how sharp it is and how many times a second it is drawn.
import * as THREE from "three";

export const LIMIT = 0.3; // see probe()
export const level = { lite: false, score: 0, chip: "", why: "" };
const asked = new URLSearchParams(location.search).get("picture"), KEEP = "majhul-picture";
// This device was too slow for the full picture: give it the light one for the next two weeks. False if the browser won't keep notes.
export const remember = () => { try { localStorage.setItem(KEEP, String(Date.now())); return !!localStorage.getItem(KEEP); } catch { return false; } };

// How many milliseconds the chip takes over 65,536 points of the kind of sum the sand is made of. A MacBook's M4 Pro: 0.03. An iPhone of the last few years: up to about 0.25.
function probe() {
  const c = document.createElement("canvas"); c.width = c.height = 4;
  const gl = c.getContext("webgl2", { antialias: false, depth: false, powerPreference: "high-performance" }); if (!gl) return;
  const info = gl.getExtension("WEBGL_debug_renderer_info"); level.chip = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const part = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }, p = gl.createProgram();
  gl.attachShader(p, part(gl.VERTEX_SHADER, "#version 300 es\nvoid main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}"));
  gl.attachShader(p, part(gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;uniform highp sampler2D t;uniform float k;out vec4 o;
    float T(ivec2 i){return texelFetch(t,i&63,0).r;}
    float n(vec2 p){vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);ivec2 q=ivec2(i);return mix(mix(T(q),T(q+ivec2(1,0)),u.x),mix(T(q+ivec2(0,1)),T(q+ivec2(1,1)),u.x),u.y);}
    void main(){vec2 p=gl_FragCoord.xy*.13+k;float a=0.;for(int i=0;i<24;i++){a+=n(p);p=p*1.07+a*.01;}o=vec4(fract(a)*.01);}`));
  gl.linkProgram(p); gl.useProgram(p);
  const tex = (w, d) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, w, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return x; };
  const to = tex(256, null), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0);
  const d = new Uint8Array(64 * 64 * 4); let s = 7; for (let i = 0; i < d.length; i++) d[i] = (s = s * 16807 % 2147483647) >> 8; tex(64, d);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); // each layer adds to the last: phone chips skip any that would only be painted over
  gl.viewport(0, 0, 256, 256); const k = gl.getUniformLocation(p, "k"), px = new Uint8Array(4);
  const run = n => { const a = performance.now(); for (let i = 0; i < n; i++) { gl.uniform1f(k, i * 3.7); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - a; };
  run(1); // building the program isn't part of it
  // a chip that was asleep starts slow, so it is kept busy for a moment and its best time is the one that counts
  let n = 1, best = 1e9; const end = performance.now() + 260;
  do { const ms = run(n); best = Math.min(best, ms / n); if (ms < 14) n = Math.min(1024, n * 2); } while (performance.now() < end);
  level.score = best; gl.getExtension("WEBGL_lose_context")?.loseContext();
}

export function choose() {
  try { probe(); } catch (e) { console.warn("picture", e); }
  let kept = 0; try { kept = Date.now() - +localStorage.getItem(KEEP) < 14 * 864e5; } catch {}
  const set = (lite, why) => { level.lite = lite; level.why = why; };
  if (asked === "light" || asked === "full") set(asked === "light", "asked for");
  else if (kept) set(true, "the full picture was too slow here before");
  else set(level.score > LIMIT, "timed"); // no score at all: leave it to measure()
  if (level.lite) { oneTap(); paler(); }
  return level;
}
// shadows read from one place instead of five
function oneTap() {
  const C = THREE.ShaderChunk, a = C.shadowmap_pars_fragment, x = a.indexOf("vec2 texelSize = vec2( 1.0 ) / shadowMapSize;"), y = a.indexOf(") * 0.2;", x);
  if (x > 0 && y > 0) C.shadowmap_pars_fragment = a.slice(0, x) + "shadow = texture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) );" + a.slice(y + 8);
}
// a solid surface: the light picture leaves out the sheen, which on sand and cloth is hardly there
export function solid(o) { if (!level.lite) return new THREE.MeshStandardMaterial(o); const { roughness, metalness, ...rest } = o; return new THREE.MeshLambertMaterial(rest); }
// ...and puts the pale part of it back with one small sum: every surface throws back a little of the sun, more when it is low, and about a twentieth of the sky. Without it everything leans orange.
const SHINE = `{vec3 tint=1./max(diffuseColor.rgb,vec3(.004)),v=normalize(vViewPosition),l=directionalLights[0].direction;float k=1.-sqrt(max(0.,.5+.5*dot(v,l))),f=.04+.96*k*k*k*k*k;
  outgoingLight+=reflectedLight.directDiffuse*(f*.5/(max(dot(normal,l),0.)+max(dot(normal,v),0.)+.02)*tint-f)+reflectedLight.indirectDiffuse*.045*(tint-1.);}
#include <opaque_fragment>`;
const paler = () => { const L = THREE.ShaderLib.lambert; L.fragmentShader = L.fragmentShader.replace("#include <opaque_fragment>", SHINE); };
