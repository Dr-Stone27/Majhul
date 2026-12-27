// Sunlight, laid over the picture once it is drawn: a halo round the sun, and light that spills past whatever stands in front of it.
// It only adds light, so the colours of the sand and the hide stay as they are. Dark things keep most of their dark, so the rider still stands out.
// Levels 3 and 4 only. With the sun behind you, or hidden by a storm, it does no work at all.
import * as THREE from "three";

export const LIGHT = [0.1, 0.4]; // what it takes: milliseconds on the Mac in pace.js, [whatever the size, for each million points]
const V = "varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}", HALO = 0.16, SPILL = 0.95;

export function createLight(renderer, cam, sky, sun) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; scene.add(quad);
  const pass = (code, uniforms, more) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: "varying vec2 u;" + code, uniforms, depthTest: false, depthWrite: false, ...more });
  const none = () => ({ value: null }), at = { value: new THREE.Vector2() }, wide = { value: 1 };
  // what is bright: all of it for the halo (rgb), and only the sky right round the sun for the light that spills (a)
  const pick = pass(`uniform sampler2D t;uniform vec2 s,px;uniform float wide;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++)c+=texture2D(t,u+px*(vec2(float(i&1),float(i>>1))*2.-1.)).rgb;c*=.25;
    float l=dot(c,vec3(.3,.59,.11)),d=length((u-s)*vec2(wide,1.));gl_FragColor=vec4(c*smoothstep(.66,.98,l),smoothstep(.54,.76,l)*(exp(-d*d*26.)+.22*exp(-d*d*3.)));}`, { t: none(), s: at, px: { value: new THREE.Vector2() }, wide });
  // drawn out in lines away from the sun
  const spill = pass("uniform sampler2D t;uniform vec2 s;uniform float reach;void main(){vec2 d=(s-u)*reach/12.;float a=0.,w=1.,n=0.;for(int i=0;i<12;i++){a+=texture2D(t,u+d*float(i)).a*w;n+=w;w*=.93;}gl_FragColor=vec4(texture2D(t,u).rgb,a/n);}", { t: none(), s: at, reach: { value: 1 } });
  const soft = pass("uniform sampler2D t;uniform vec2 d;void main(){vec4 c=texture2D(t,u)*.227;c+=(texture2D(t,u+d*1.385)+texture2D(t,u-d*1.385))*.316;c+=(texture2D(t,u+d*3.231)+texture2D(t,u-d*3.231))*.0703;gl_FragColor=c;}", { t: none(), d: { value: new THREE.Vector2() } });
  // a grain far too fine to see keeps the halo from showing rings
  const add = pass(`uniform sampler2D t,g,r;uniform vec3 sun;uniform float k;void main(){float l=dot(texture2D(t,u).rgb,vec3(.3,.59,.11));vec3 b=texture2D(g,u).rgb*${HALO}+mix(sun,vec3(1.),.35)*texture2D(r,u).a*${SPILL};
    b=min(b*k*mix(.5,1.,smoothstep(.04,.4,l)),.95);b+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.*step(.002,b.g);gl_FragColor=vec4(max(b,0.),1.);}`, { t: none(), g: none(), r: none(), sun: { value: new THREE.Color() }, k: { value: 0 } },
    { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor });
  const fine = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float"), size = new THREE.Vector2(), to = new THREE.Vector3(), p = new THREE.Vector3();
  let W = 0, H = 0, full, a, b, c, d, eased = 0;
  const fit = () => {
    renderer.getDrawingBufferSize(size); if (size.x === W && size.y === H) return; W = size.x; H = size.y; for (const x of [full, a, b, c, d]) x?.dispose();
    const part = n => new THREE.WebGLRenderTarget(Math.max(2, Math.round(W / n)), Math.max(2, Math.round(H / n)), { depthBuffer: false, type: fine ? THREE.HalfFloatType : THREE.UnsignedByteType });
    full = new THREE.FramebufferTexture(W, H); a = part(4); b = part(4); c = part(8); d = part(8);
  };
  const run = (m, out) => { quad.material = m; renderer.setRenderTarget(out); renderer.render(scene, flat); };
  const blur = (from, out, x, y) => { soft.uniforms.t.value = from.texture; soft.uniforms.d.value.set(x, y); run(soft, out); };

  // how: 0 to 1. dt eases it in and out, so it never blinks
  return {
    get shown() { return eased; },
    draw(how, dt = 1, warm) {
      cam.getWorldDirection(to); const ahead = Math.min(1, Math.max(0, (to.dot(sky.dir) - 0.25) / 0.4)); eased += (how - eased) * Math.min(1, dt * 1.5);
      const k = eased * ahead * ahead * (3 - 2 * ahead) * Math.min(1, sky.disc.value * 1.4); if (k < 0.004 && !warm) return false;
      fit(); const clear = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.copyFramebufferToTexture(full);
      p.copy(cam.position).addScaledVector(sky.dir, 1000).project(cam); at.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5); wide.value = W / H;
      pick.uniforms.t.value = full; pick.uniforms.px.value.set(1 / W, 1 / H); run(pick, a);
      spill.uniforms.t.value = a.texture; spill.uniforms.reach.value = 0.92; run(spill, b); spill.uniforms.t.value = b.texture; spill.uniforms.reach.value = 0.25; run(spill, a); // twice, so the steps don't show
      const y = 1 / 1080, x = y * H / W; blur(a, c, 8 * x, 0); blur(c, d, 0, 8 * y); blur(d, c, 20 * x, 0); blur(c, d, 0, 20 * y);
      const u = add.uniforms; u.t.value = full; u.g.value = d.texture; u.r.value = a.texture; u.sun.value.copy(sun.color); u.k.value = warm ? 0 : k; run(add, null);
      renderer.autoClear = clear; return true;
    }
  };
}
