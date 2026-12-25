// Which picture can this device draw? It is timed, never guessed from the phone's name. There are four levels:
//   1: weaker phones. The same desert, ride and people, with nearly every sum moved off the pixels.
//   2: middling phones. Adds what turned out to be almost free: the full worm and people, real light on cloth and sand, soft shadows, more dust.
//   3: strong phones and most laptops. Adds the full hide and rock, worked out at every point, and sharper shadows.
//   4: the strongest. Adds the full sand, a finer ground on a big screen, and all the dust.
// First a small sum on the graphics chip, before anything has loaded, says how fast it is, and budget() picks the highest level that fits
// this chip and this screen. Once the desert stands, main.js times the real thing and corrects it. Sharpness, dust and shadows then move while you play (pace.js).
import * as THREE from "three";
import { budget, marks, REFERENCE } from "./pace.js";

const small = Math.min(innerWidth, innerHeight) < 600; // a phone, held either way
// cells, rock: how finely the ground and the far rock are cut. dust: how many puffs there can be. spray: how fast they are thrown. streaks: sand streaming past in the storm.
const LEVELS = [null,
  { sheen: false, taps: false, sand: false, hide: false, worm: false, people: false, stone: false, relief: false, shadow: 1024, cells: 48, rock: [34, 14], dust: 700, spray: 0.3, streaks: 800 },
  { sheen: true, taps: true, sand: false, hide: false, worm: true, people: true, stone: false, relief: true, shadow: 1024, cells: 80, rock: [60, 22], dust: 1500, spray: 0.45, streaks: 1600 },
  { sheen: true, taps: true, sand: false, hide: true, worm: true, people: true, stone: true, relief: true, shadow: 2048, cells: 80, rock: [60, 22], dust: 2200, spray: 0.7, streaks: 2600 },
  { sheen: true, taps: true, sand: true, hide: true, worm: true, people: true, stone: true, relief: true, shadow: 2048, cells: small ? 80 : 160, rock: small ? [60, 22] : [88, 30], dust: 3200, spray: 1, streaks: 4200 }
];
export const level = { n: 0, score: 0, chip: "", why: "" };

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

// What this device turned out to manage, kept for two weeks: slow, how many times slower than the Mac in pace.js, and cap, the highest level it keeps up with.
const KEEP = "majhul-level", asked = new URLSearchParams(location.search).get("picture");
const kept = () => { try { const o = JSON.parse(localStorage.getItem(KEEP)); return o && Date.now() - o.at < 14 * 864e5 ? o : null; } catch { return null; } };
export const note = o => { if (asked) return false; try { localStorage.setItem(KEEP, JSON.stringify({ cap: 4, ...kept(), ...o, at: Date.now() })); return !!localStorage.getItem(KEEP); } catch { return false; } }; // false if the browser won't keep notes
export function choose() {
  const k = kept(), set = (n, why) => { level.n = n; level.why = why; };
  if (!k || asked || /[?&]speed/.test(location.search)) try { probe(); } catch (e) { console.warn("picture", e); }
  level.real = k?.real || 1;
  level.slow = k?.slow || (level.score || 0.12) / REFERENCE; // no score at all: a guess in the middle, and main.js corrects it
  const n = { light: 1, full: 4 }[asked] || Math.floor(+asked);
  if (n >= 1 && n <= 4) set(n, "asked for"); else set(Math.min(k?.cap || 4, budget(level.slow, marks(innerWidth, innerHeight, devicePixelRatio))), k ? "from last time" : "timed");
  Object.assign(level, LEVELS[level.n]);
  if (!level.taps) oneTap(); if (!level.sheen) paler();
  return level;
}
// shadows read from one place instead of five
function oneTap() {
  const C = THREE.ShaderChunk, a = C.shadowmap_pars_fragment, x = a.indexOf("vec2 texelSize = vec2( 1.0 ) / shadowMapSize;"), y = a.indexOf(") * 0.2;", x);
  if (x > 0 && y > 0) C.shadowmap_pars_fragment = a.slice(0, x) + "shadow = texture( shadowMap, vec3( shadowCoord.xy, shadowCoord.z ) );" + a.slice(y + 8);
}
// a solid surface: level 1 leaves out the sheen, which on sand and cloth is hardly there
export function solid(o) { if (level.sheen) return new THREE.MeshStandardMaterial(o); const { roughness, metalness, ...rest } = o; return new THREE.MeshLambertMaterial(rest); }
// ...and puts the pale part of it back with one small sum: every surface throws back a little of the sun, more when it is low, and about a twentieth of the sky. Without it everything leans orange.
const SHINE = `{vec3 tint=1./max(diffuseColor.rgb,vec3(.004)),v=normalize(vViewPosition),l=directionalLights[0].direction;float k=1.-sqrt(max(0.,.5+.5*dot(v,l))),f=.04+.96*k*k*k*k*k;
  outgoingLight+=reflectedLight.directDiffuse*(f*.5/(max(dot(normal,l),0.)+max(dot(normal,v),0.)+.02)*tint-f)+reflectedLight.indirectDiffuse*.045*(tint-1.);}
#include <opaque_fragment>`;
const paler = () => { const L = THREE.ShaderLib.lambert; L.fragmentShader = L.fragmentShader.replace("#include <opaque_fragment>", SHINE); };
