// Spice: cinnamon patches in the sand, with a shimmer standing over them. In a timed ride the worm eats what it rides through and has its breath back sooner.
// vision.js says where the patches are and which are taken. The colour in the sand is drawn by the sand itself (setSpice in world.js); the shimmer is here, one small cloud of points for all of them.
import * as THREE from "three";
import { height, setSpice, SPICES } from "./world.js";
export function createSpice(scene, world) {
  const each = Math.round(34 + 26 * Math.min(1, world.spray)), n = SPICES * each, a = new Float32Array(n * 4), slot = new Float32Array(n);
  for (let i = 0; i < n; i++) { slot[i] = Math.floor(i / each); for (let k = 0; k < 4; k++) a[i * 4 + k] = Math.random(); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); geo.setAttribute("a", new THREE.BufferAttribute(a, 4)); geo.setAttribute("slot", new THREE.BufferAttribute(slot, 1));
  const at = Array.from({ length: SPICES }, () => new THREE.Vector4()), how = Array.from({ length: SPICES }, () => new THREE.Vector2()), t = { value: 0 };
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { at: { value: at }, how: { value: how }, t, scale: world.dustMat.uniforms.scale },
    vertexShader: `attribute vec4 a;attribute float slot;uniform vec4 at[${SPICES}];uniform vec2 how[${SPICES}];uniform float t,scale;varying float k;varying float soft;
      void main(){int i=int(slot+.5);vec4 q=at[i];vec2 h=how[i];float big=step(.74,a.w),turn=a.x*6.2832+t*(.12+a.z*.3),life=fract(a.y+t*(.09+a.z*.13)),r=q.w*sqrt(a.z)*(1.+h.y*.9);
      vec3 p=vec3(q.x+sin(turn)*r,q.y+.3+life*mix(5.5,3.4,big)+h.y*(3.+a.y*5.)*(1.-big*.7),q.z+cos(turn)*r);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;
      float fade=1.-smoothstep(170.,320.,-m.z);soft=big;k=h.x*fade*(1.-h.y)*sin(life*3.1416)*mix(.65+.35*pow(.5+.5*sin(t*(3.+a.x*5.)+a.y*40.),3.),.3*(1.-h.y),big);
      gl_PointSize=k<.004?0.:clamp(mix(.2+.16*a.x,6.5,big)*scale/-m.z,mix(scale*.0046,.6,big),mix(scale*.009,190.,big));}`,
    fragmentShader: `varying float k;varying float soft;void main(){float d=length(gl_PointCoord-.5)*2.;float g=mix(1.-smoothstep(.2,1.,d),exp(-d*d*2.6)*(1.-smoothstep(.55,1.,d)),soft);gl_FragColor=vec4(mix(vec3(1.25,.8,.3),vec3(.92,.4,.1),soft),g*k);
      #include <colorspace_fragment>
      }` });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 6; points.visible = false; scene.add(points); const near = [];
  return {
    // list: { x, z, r, left (1 to 0), gone (seconds since it was taken) }. from: where whoever is looking stands, and which way
    update(list, dt, from) {
      near.length = 0; if (!list) { points.visible = false; setSpice(near); return; } t.value += dt; for (const p of list) { if (p.y === undefined) p.y = height(p.x, p.z); if (p.gone) { p.gone += dt; p.left = Math.max(0, 1 - p.gone / 0.5); } const dx = p.x - from.x, dz = p.z - from.z, ahead = dx * from.dx + dz * from.dz; if (p.gone < 1.3 && ahead > -60 && ahead < 330) near.push([ahead < 0 ? -ahead * 2 : ahead, p]); }
      near.sort((p, q) => p[0] - q[0]); near.length = Math.min(near.length, SPICES); points.visible = near.length > 0;
      for (let i = 0; i < SPICES; i++) { const p = near[i]?.[1]; if (p) { at[i].set(p.x, p.y, p.z, p.r); how[i].set(1, Math.min(1, p.gone / 1.3)); } else how[i].set(0, 0); }
      setSpice(near.map(q => q[1]));
    }
  };
}
