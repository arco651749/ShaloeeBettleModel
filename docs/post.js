// 鏡頭後製：高動態畫面 → 接觸陰影 → 景深 → 光暈 → 調色。畫質分級，跑不動就自動降
import * as THREE from './vendor/three.module.min.js';
import { quad } from './env.js';

const DEPTH = `uniform sampler2D tD; uniform vec2 nf; float vz(vec2 u) { float d = texture2D(tD, u).x; return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }
  uniform vec4 fo; float coc(float z) { return clamp((z - fo.y) / fo.w, 0., 1.) - clamp((fo.x - z) / fo.z, 0., 1.); }`;
export const LEVELS = [{ dpr: 2.25, ms: 4, ao: 12, dof: 30, sh: 2048 }, { dpr: 1.8, ms: 4, ao: 9, dof: 22, sh: 2048 }, { dpr: 1.5, ms: 4, ao: 0, dof: 16, sh: 1024 }, { dpr: 1.2, ms: 2, ao: 0, dof: 10, sh: 1024 }, { dpr: 1, ms: 0, ao: 0, dof: 0, sh: 1024 }];

export function makePost(renderer) {
  const hf = o => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }), px = { value: new THREE.Vector2() }, nf = { value: new THREE.Vector2() }, fo = { value: new THREE.Vector4(5, 14, 4, 12) };
  let L = LEVELS[0], main, w = 4, h = 4; const half = hf(), blur = hf(), ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), mips = Array.from({ length: 5 }, () => hf()), ups = Array.from({ length: 4 }, () => hf());
  const tD = { value: null }, tC = { value: null }, t = { value: null }, s = { value: new THREE.Vector2() }, b = { value: null };
  const down = quad(`uniform sampler2D tC; uniform vec2 s; varying vec2 vUv; ${DEPTH} void main() {
    vec4 c = vec4(0.); for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 1 || i == 3 ? .5 : -.5, i > 1 ? .5 : -.5) * s; vec3 k = min(texture2D(tC, vUv + o).rgb, vec3(24.)); float q = 1. / (1. + max(k.r, max(k.g, k.b))); c += vec4(k, 1.) * q; }
    gl_FragColor = vec4(c.rgb / c.a, coc(vz(vUv)) * .5 + .5); }`, { tC, tD, nf, fo, s });
  // 景深：黃金角螺旋取樣，前景不會糊到對焦的蟲身上
  const dof = quad(`uniform sampler2D t; uniform vec2 px; uniform float rad; varying vec2 vUv; void main() {
    vec4 c0 = texture2D(t, vUv); float z0 = c0.a * 2. - 1., s0 = abs(z0); vec3 c = c0.rgb; float n = 1., a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.283;
    for (int i = 0; i < TAPS; i++) { float r = sqrt((float(i) + .5) / float(TAPS)); a += 2.39996; vec4 k = texture2D(t, vUv + vec2(cos(a), sin(a)) * r * rad * px); float z = k.a * 2. - 1., q = abs(z); if (z > z0) q = min(q, s0 * 1.5);
      float m = smoothstep(r - .18, r + .06, q); c += mix(c / n, k.rgb, m); n += 1.; }
    gl_FragColor = vec4(c / n, c0.a); }`, { t, px, rad: { value: 9 } }, { defines: { TAPS: 30 } });
  // 接觸陰影：只看深度，讓腳邊、關節和樹皮縫隙沉下去
  const occ = quad(`varying vec2 vUv; uniform vec2 pj; ${DEPTH} vec3 P(vec2 u) { float z = vz(u); return vec3((u * 2. - 1.) * pj * z, -z); }
    void main() { vec3 p = P(vUv), n = normalize(cross(dFdx(p), dFdy(p))); float R = .5, sr = R / (pj.y * 2. * -p.z), a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.283, o = 0.;
      if (-p.z > 24.) { gl_FragColor = vec4(1.); return; }
      for (int i = 0; i < TAPS; i++) { float k = (float(i) + .5) / float(TAPS), an = a + k * 6.283 * 3.; vec3 v = P(vUv + vec2(cos(an) * pj.y / pj.x, sin(an)) * sr * k) - p; float vv = dot(v, v), f = max(R * R - vv, 0.); o += f * f * f * max((dot(v, n) - .012) / (vv + .003), 0.); }
      gl_FragColor = vec4(max(0., 1. - o * 5. / (pow(R, 6.) * float(TAPS)) * .34)); }`, { tD, nf, fo, pj: { value: new THREE.Vector2() } }, { defines: { TAPS: 12 } });
  const pre = quad(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main() { vec3 c = vec3(0.); for (int i = 0; i < 4; i++) c += min(texture2D(t, vUv + vec2(i == 1 || i == 3 ? 1. : -1., i > 1 ? 1. : -1.) * px).rgb, vec3(16.)) * .25;
    float l = max(c.r, max(c.g, c.b)), k = clamp(l - .75, 0., 1.); gl_FragColor = vec4(c * max(l - 1.25, k * k * .5) / max(l, .001), 1.); }`, { t, px });
  const dn = quad(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main() { vec3 c = texture2D(t, vUv).rgb * .5; for (int i = 0; i < 4; i++) c += texture2D(t, vUv + vec2(i == 1 || i == 3 ? 1. : -1., i > 1 ? 1. : -1.) * px).rgb * .125; gl_FragColor = vec4(c, 1.); }`, { t, px });
  const up = quad(`uniform sampler2D t, b; uniform vec2 px; varying vec2 vUv; void main() { vec3 c = vec3(0.); for (int i = 0; i < 8; i++) { float a = float(i) * .7854; c += texture2D(t, vUv + vec2(cos(a), sin(a)) * px * (i % 2 == 0 ? 1.4 : .9)).rgb * .125; } gl_FragColor = vec4(c * .85 + texture2D(b, vUv).rgb, 1.); }`, { t, b, px });
  const out = quad(`uniform sampler2D tC, tB, tG, tA; uniform vec2 apx, res; uniform float time, punch, useA, useB, expo; uniform vec3 lo, hi; varying vec2 vUv; ${DEPTH}
    vec3 aces(vec3 c) { c = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c; }
    vec3 shot(vec2 u) { vec3 c = texture2D(tC, u).rgb;
      if (useA > .5) { float a = 0.; for (int i = 0; i < 4; i++) a += texture2D(tA, u + vec2(i == 1 || i == 3 ? 1. : -1., i > 1 ? 1. : -1.) * apx).r * .25; c *= mix(vec3(a * a * .4 + a * .6), vec3(1.), clamp(dot(c, vec3(.25)), 0., .55)); }
      if (useB > .5) { float k = abs(coc(vz(u))); c = mix(c, texture2D(tB, u).rgb, smoothstep(.04, .3, k)); } return c; }
    void main() { vec2 u = vUv, d = u - .5; vec3 c;
      if (punch > .02) { c = vec3(0.); for (int i = 0; i < 6; i++) { float k = 1. - punch * .07 * float(i) / 5.; c += shot(.5 + d * k) / 6.; } c.r = mix(c.r, shot(.5 + d * (1. - punch * .012)).r, .5); c.b = mix(c.b, shot(.5 + d * (1. + punch * .012)).b, .5); } else c = shot(u);
      c += texture2D(tG, u).rgb * (.075 + punch * .12); c *= expo * (1. - dot(d, d) * .5);
      c = aces(c * 1.1); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.1) + mix(lo, hi, smoothstep(0., .8, l)); c = clamp(c, 0., 1.); c = mix(c, c * c * (3. - 2. * c), .16);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .018; gl_FragColor = vec4(c, 1.); }`,
    { tC, tD, nf, fo, tB: { value: blur.texture }, tG: { value: null }, tA: { value: ao.texture }, apx: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() }, time: { value: 0 }, punch: { value: 0 }, useA: { value: 1 }, useB: { value: 1 }, expo: { value: 1.12 }, lo: { value: new THREE.Vector3(-.004, .002, .006) }, hi: { value: new THREE.Vector3(.012, .004, -.012) } });

  const size = (W, H) => {
    w = Math.max(8, W | 0); h = Math.max(8, H | 0); main?.depthTexture?.dispose(); main?.dispose();
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: L.ms, depthTexture: dt }); tD.value = dt;
    half.setSize(w >> 1, h >> 1); blur.setSize(w >> 1, h >> 1); ao.setSize(w >> 1, h >> 1); mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 2)), Math.max(2, h >> (i + 2)))); ups.forEach((m, i) => m.setSize(mips[i].width, mips[i].height));
  };
  const pass = (q, src, dst) => { t.value = src.texture; px.value.set(1 / src.width, 1 / src.height); q.draw(renderer, dst); };
  const api = {
    // 開場先自我檢查：這台手機真的畫得出來嗎？畫不出來就回傳 false，改用普通畫法
    test() {
      const gl = renderer.getContext(), t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), c = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha(), b = new Uint8Array(4); for (let i = 0; i < 8 && gl.getError(); i++);
      size(32, 32); renderer.setClearColor('#ffffff', 1); api.render(new THREE.Scene(), new THREE.PerspectiveCamera(), 0, 0, t); renderer.readRenderTargetPixels(t, 1, 1, 1, 1, b); renderer.setClearColor(c, a); renderer.setRenderTarget(null); t.dispose();
      return !gl.getError() && b[0] > 60 && b[1] > 60;
    },
    size, level(l) { L = l; if (l.dof) { dof.m.defines.TAPS = l.dof; dof.m.needsUpdate = true; } if (l.ao) { occ.m.defines.TAPS = l.ao; occ.m.needsUpdate = true; } }, focus: fo.value, out: out.u,
    render(scene, cam, clock, punch, to = null) {
      renderer.setRenderTarget(main); renderer.clear(); renderer.render(scene, cam); tC.value = main.texture; nf.value.set(cam.near, cam.far);
      const useB = L.dof > 0; s.value.set(1 / w, 1 / h); down.draw(renderer, half);
      if (useB) { dof.u.rad.value = half.height * .013; pass(dof, half, blur); }
      if (L.ao) { occ.u.pj.value.set(cam.projectionMatrixInverse.elements[0], cam.projectionMatrixInverse.elements[5]); occ.draw(renderer, ao); }
      pass(pre, useB ? blur : half, mips[0]); for (let i = 1; i < mips.length; i++) pass(dn, mips[i - 1], mips[i]);
      let last = mips[4]; for (let i = 3; i >= 0; i--) { b.value = mips[i].texture; pass(up, last, ups[i]); last = ups[i]; }
      out.u.tG.value = last.texture; out.u.useA.value = L.ao ? 1 : 0; out.u.useB.value = useB ? 1 : 0; out.u.apx.value.set(1 / ao.width, 1 / ao.height); out.u.time.value = clock; out.u.punch.value = punch; out.draw(renderer, to);
    },
  };
  return api;
}
