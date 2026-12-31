// 土裡的蛹室：幼蟲壓實抹平的內壁、崩碎的洞口、外面是腐植土、草根、腐葉、木屑、小石子和菌絲
// 洞口朝 +Z，動物放在原點；外圍的土往鏡頭方向微微翹起，左右轉 60 度也看不到邊
import * as THREE from './vendor/three.module.min.js';
import { V, n3, smooth, mix, bell, tube, merge, paint, geo } from './tools.js';
import { load, quad } from './env.js';

// 固定的亂數：每次長得一樣，好調整構圖
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, R = (a, b) => a + rnd() * (b - a);

// 高度圖在顯示卡上轉成法線（xyz）加凹處陰影（a），檔案小、解析度完整
function relief(r, tex, amp) {
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  const q = quad(`uniform sampler2D t; uniform float a; varying vec2 vUv;
    float h(float x, float y) { return texture2D(t, vUv + vec2(x, y) / 1024.).g; }
    void main() {
      float A = h(-1., 1.), B = h(0., 1.), C = h(1., 1.), D = h(-1., 0.), F = h(1., 0.), G = h(-1., -1.), H = h(0., -1.), I = h(1., -1.), s = 0.;
      vec3 n = normalize(vec3((A + 2. * D + G - C - 2. * F - I) * a, (G + 2. * H + I - A - 2. * B - C) * a, 1.));
      for (int i = 0; i < 12; i++) { float k = float(i) * 2.4, r = 4. + float(i) * 1.6; s += h(cos(k) * r, sin(k) * r); }
      gl_FragColor = vec4(n * .5 + .5, clamp(1. + (h(0., 0.) - s / 12.) * 2.2, 0., 1.)); }`, { t: { value: tex }, a: { value: amp } });
  const old = r.getRenderTarget(); q.draw(r, rt); r.setRenderTarget(old); q.m.dispose(); tex.dispose();
  return rt.texture;
}

// ---------- 洞的形狀 ----------
const C = V(0, .35, 0), RX = 1.68, RZ = 1.55, RY = s => s > 0 ? 1.96 : 1.96 - .26 * smooth(0, -.8, s), NA = 164, NI = 60, NL = 11, NO = 54, NR = NI + NL + NO;
const rimZ = a => { const s = Math.sin(a); return .04 + .74 * smooth(.25, 1, s) + .46 * smooth(.3, 1, -s) + .1 * n3(Math.cos(a) * 2.2, s * 2.2, 3) + .05 * n3(Math.cos(a) * 6, s * 6, 5); };
function wall(a, th) {                                                       // 底部墊高，動物剛好躺在土上
  const x = Math.sin(th) * Math.cos(a), y = Math.sin(th) * Math.sin(a), z = -Math.cos(th);
  const k = 1 + .055 * n3(x * 1.7 + 4, y * 1.7, z * 1.7) + .022 * n3(x * 4.2, y * 4.2 + 8, z * 4.2) + .007 * n3(x * 11, y * 11, z * 11 + 3);
  return V(C.x + x * RX * k, C.y + y * RY(y) * k, z * RZ * k);
}
function profile(a) {                                                       // 某個角度從洞底中心到最外圍的一條剖面線
  const P = [], t1 = Math.acos(Math.max(-.95, -rimZ(a) / RZ));
  for (let i = 0; i < NI; i++) P.push(wall(a, t1 * (i / NI) ** .85));
  const p = wall(a, t1), T = p.clone().sub(wall(a, t1 - .02)).normalize(), N = p.clone().sub(C).setZ(0).normalize(); N.addScaledVector(T, -N.dot(T)).normalize();
  const cs = Math.cos(a), sn = Math.sin(a), rho = .13 + .05 * n3(cs * 5, sn * 5, 9) + .035 * n3(cs * 13, sn * 13, 2);
  for (let i = 0; i < NL; i++) { const b = i / NL * 1.62; P.push(p.clone().addScaledVector(N, rho * (1 - Math.cos(b))).addScaledVector(T, rho * Math.sin(b))); }
  const E = p.clone().addScaledVector(N, rho).addScaledVector(T, rho), d = E.clone().sub(C).setZ(0), r0 = d.length(); d.normalize();
  for (let i = 0; i <= NO; i++) {
    const s = (i / NO) ** 2.5, r = r0 + (17 - r0) * s, u = r - r0, x = C.x + d.x * r, y = C.y + d.y * r, k = smooth(0, .7, u);
    P.push(V(x, y, mix(.55, E.z, Math.exp(-u / 1.3)) + .046 * u * u + k * (.2 * n3(x * .8, y * .8, 1) + .1 * n3(x * 2.1, y * 2.1, 6) + .035 * n3(x * 5.5, y * 5.5, 2))));
  }
  return P;
}

// 三個方向投影貼圖：不管牆面朝哪都不會拉長。k 0 = 抹平的內壁、1 = 鬆土
function soilMat(tex) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9, envMapIntensity: .62 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { cW: { value: tex.wall }, cC: { value: tex.crumb }, nW: { value: tex.wallN }, nC: { value: tex.crumbN } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aux; varying vec3 vAux, vP, vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux = aux; vP = position; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vAux, vP, vN; uniform sampler2D cW, cC, nW, nC; vec3 gN; float gA;
      void tri(sampler2D c, sampler2D n, float k, vec3 N, vec3 w, float amt, float soft, inout vec3 col, inout vec3 nor, inout float ao) {
        vec3 p = vP * k, dx = dFdx(p), dy = dFdy(p);
        if (w.x > .01) { vec2 u = p.zy, a = dx.zy, b = dy.zy; vec4 t = textureGrad(n, u, a, b); vec3 q = t.xyz * 2. - 1.; q.xy *= soft; col += textureGrad(c, u, a, b).rgb * w.x * amt; nor += vec3(q.z * N.x, q.y + N.y, q.x + N.z) * w.x * amt; ao += t.a * w.x * amt; }
        if (w.y > .01) { vec2 u = p.xz, a = dx.xz, b = dy.xz; vec4 t = textureGrad(n, u, a, b); vec3 q = t.xyz * 2. - 1.; q.xy *= soft; col += textureGrad(c, u, a, b).rgb * w.y * amt; nor += vec3(q.x + N.x, q.z * N.y, q.y + N.z) * w.y * amt; ao += t.a * w.y * amt; }
        if (w.z > .01) { vec2 u = p.xy, a = dx.xy, b = dy.xy; vec4 t = textureGrad(n, u, a, b); vec3 q = t.xyz * 2. - 1.; q.xy *= soft; col += textureGrad(c, u, a, b).rgb * w.z * amt; nor += vec3(q.x + N.x, q.y + N.y, q.z * N.z) * w.z * amt; ao += t.a * w.z * amt; }
      }`)
      .replace('#include <map_fragment>', `{
        vec3 N = normalize(vN), w = pow(abs(N), vec3(5.)), c = vec3(0.), n = vec3(0.); w /= w.x + w.y + w.z; float ao = 0.;
        if (vAux.x < .98) tri(cW, nW, .42, N, w, 1. - vAux.x, 1. - .72 * vAux.y, c, n, ao);
        if (vAux.x > .02) tri(cC, nC, .36, N, w, vAux.x, 1., c, n, ao);
        diffuseColor.rgb *= c; gN = normalize(n); gA = ao; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.88, .54, vAux.y), 1., vAux.x) + (1. - gA) * .3; roughnessFactor = min(roughnessFactor, 1.);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAux.z * gA; reflectedLight.indirectSpecular *= vAux.z * vAux.z * gA;');
  };
  return m;
}

// 不規則的小土塊：細分的二十面體往外推凹凸，法線直接算
function clod(detail, s, amp, squash = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, v = V(), a = V(), b = V(), q = V();
  const f = (d, o) => { const r = 1 + amp * n3(d.x * 1.6 + s, d.y * 1.6, d.z * 1.6) + amp * .55 * n3(d.x * 3.7, d.y * 3.7 + s, d.z * 3.7); return o.set(d.x * r, d.y * r * squash, d.z * r); };
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); a.set(0, 1, 0); if (Math.abs(v.y) > .8) a.set(1, 0, 0); a.cross(v).normalize(); b.crossVectors(v, a);
    const e = .06, P = f(v, V()), A = f(q.copy(v).addScaledVector(a, e).normalize(), V()).sub(P), B = f(q.copy(v).addScaledVector(b, e).normalize(), V()).sub(P), N = A.cross(B).normalize(); if (N.dot(v) < 0) N.negate();
    p.setXYZ(i, P.x, P.y, P.z); n.setXYZ(i, N.x, N.y, N.z); uv.setXY(i, uv.getX(i) * .55, uv.getY(i) * .28);
  }
  return g;
}

export async function makeCave(renderer) {
  const rep = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }, sr = { ...rep, colorSpace: THREE.SRGBColorSpace }, raw = { ...rep, generateMipmaps: false, minFilter: THREE.LinearFilter };
  const [crumb, wallC, ch, wh, leafT] = await Promise.all([load('img/soil-crumb.webp', sr), load('img/soil-wall.webp', sr), load('img/soil-crumb-h.webp', raw), load('img/soil-wall-h.webp', raw), load('img/soil-leaf.webp', { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 })]);
  const tex = { crumb, wall: wallC, crumbN: relief(renderer, ch, 1.5), wallN: relief(renderer, wh, 1.1) }, group = new THREE.Group();
  const add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; group.add(o); return o; };
  seed = 7;

  // 洞壁和外面的土：一整張連續的表面
  const pos = [], col = [], aux = [], idx = [], uv = [], grid = [], c = new THREE.Color();
  for (let j = 0; j < NA; j++) grid.push(profile(j / NA * Math.PI * 2));
  for (let i = 0; i <= NR; i++) for (let j = 0; j < NA; j++) {
    const p = grid[j][i]; pos.push(p.x, p.y, p.z); uv.push(0, 0);
    const k = smooth(NI - 3, NI + 6, i + 2.5 * n3(p.x * 5, p.y * 5, p.z * 5)), deep = smooth(NI, 0, i), r = Math.hypot(p.x, p.y * .85);
    const lump = .5 + .5 * n3(p.x * 1.3, p.y * 1.3, p.z * 1.3 + 5), wet = smooth(.1, .7, n3(p.x * 1.5 + 3, p.y * 1.5, p.z * 1.5) + .35 * n3(p.x * 6, p.y * 6, p.z * 6));
    c.setRGB(1, 1, 1).multiplyScalar(mix(mix(1.6, 1, wet * .7) * mix(1, .9, deep), mix(1.9, .8, smooth(1.7, 5, r)) * mix(.72, 1.2, lump), k)); if (i === NI - 1 || i === NI) c.multiplyScalar(.92);
    const under = 1 - .5 * bell(Math.hypot(p.x, (p.y + 1.35) * 1.4, p.z - .1), 0, .75); c.multiplyScalar(mix(under, 1, .4)); c.r *= mix(.95, 1.06, k); c.b *= mix(1.08, .86, k);
    col.push(c.r, c.g, c.b); aux.push(k, wet, mix(mix(.95, .5, deep), 1, k) * under);
  }
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * NA + j, b = i * NA + (j + 1) % NA; idx.push(a, b + NA, b, a, a + NA, b + NA); }
  const g = geo(pos, uv, idx, col), nr = g.attributes.normal; g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 3)); add(g, soilMat(tex));
  // 表面上的一點：v 0~1 內壁、1~2 洞口邊、2~3 外面；a 是角度
  const spot = (v, a) => {
    const i = Math.min(NR - 1, v < 1 ? v * NI : v < 2 ? NI + (v - 1) * NL : NI + NL + (v - 2) * NO) | 0, j = ((Math.round(a / Math.PI / 2 * NA) % NA) + NA) % NA, q = i * NA + j;
    return { p: grid[j][i].clone(), n: V(nr.getX(q), nr.getY(q), nr.getZ(q)) };
  };

  // 土粒：大塊的細一點、小顆的省一點
  const cm = new THREE.MeshStandardMaterial({ map: crumb, normalMap: tex.crumbN, normalScale: new THREE.Vector2(.8, .8), roughness: .95, envMapIntensity: .4 });
  cm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvec2 sh = instanceMatrix[3].xy * 2.7 + instanceMatrix[3].z; vMapUv += sh; vNormalMapUv += sh;'); };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = V();
  const scatter = (geom, mat, list) => { const o = new THREE.InstancedMesh(geom, mat, list.length); list.forEach(([p, s, tint], i) => { Q.setFromEuler(E.set(R(0, 6.3), R(0, 6.3), R(0, 6.3))); S.set(s * R(.75, 1.25), s * R(.7, 1.1), s * R(.75, 1.25)); o.setMatrixAt(i, M.compose(p, Q, S)); o.setColorAt(i, c.set('#ffffff').lerp(new THREE.Color('#ffb878'), R(0, .5)).multiplyScalar(tint)); }); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o); return o; };
  const put = (v, a, s, sink = .35) => { const q = spot(v, a); return [q.p.addScaledVector(q.n, s * sink), s, R(.8, 1.9)]; };
  const small = [], big = [];
  for (let i = 0; i < 250; i++) small.push(put(R(.93, 2.22), R(0, 6.3), .022 + .1 * rnd() ** 2.4));
  for (let i = 0; i < 90; i++) small.push(put(R(.55, .98), -Math.PI / 2 + R(-.75, .75), .014 + .045 * rnd() ** 2, .5));
  for (let i = 0; i < 150; i++) small.push(put(R(2.1, 2.62), R(0, 6.3), .03 + .13 * rnd() ** 2.2));
  for (let i = 0; i < 30; i++) { const a = R(0, 6.3), k = Math.abs(Math.sin(a)); big.push(put(R(1.3, 2.2), a, R(.07, .1) + .1 * k * rnd(), .1)); }
  for (let i = 0; i < 36; i++) { const a = R(0, 6.3), v = R(2.2, 2.66), k = v > 2.45 ? 1 : .35 + .65 * Math.abs(Math.sin(a)); big.push(put(v, a, .1 + R(.03, .22) * k, .05)); }
  const cs = scatter(clod(1, 3, .5), cm, small); scatter(clod(2, 11, .55), cm, big);
  // 小石子：圓潤、灰褐色
  const peb = []; for (let i = 0; i < 20; i++) { const q = put(R(1.4, 2.6), R(0, 6.3), R(.035, .12), .3); q[2] = R(.5, 1.2); peb.push(q); }
  scatter(clod(2, 5, .3, .75), new THREE.MeshStandardMaterial({ map: wallC, color: '#d8d2c8', envMapIntensity: .4, roughness: .55, bumpMap: crumb, bumpScale: .8 }), peb);

  // 草根、木屑、菌絲：合成一個 mesh
  const parts = [], rootC = () => new THREE.Color(['#b08a5a', '#8d6438', '#c9a878', '#6e4a2a'][rnd() * 4 | 0]).multiplyScalar(R(.35, .8));
  const root = (v, a, dv, da, n, r, lift, kid = 0) => {                    // 沿著土面爬，偶爾浮起來
    const pts = []; for (let i = 0; i < n; i++) { const q = spot(Math.min(2.7, Math.max(.6, v)), a), up = lift * (.35 + Math.abs(n3(i * .7, a * 3, v * 5))); pts.push(q.p.addScaledVector(q.n, up).add(V(R(-.02, .02), R(-.02, .02), 0))); v += dv + R(-.03, .03); a += da + R(-.05, .05); if (kid && rnd() < .5) root(v, a, R(-.05, .05), R(-.07, .07), 5, r * .4, lift * .8); }
    parts.push(paint(tube(pts, [r, r * .85, r * .7, r * .25], { n: n * 3, s: r > .012 ? 6 : 3 }), rootC()));
  };
  for (let i = 0; i < 12; i++) root(R(1.8, 2.45), R(0, 6.3), R(-.05, .05), R(.03, .09) * (rnd() < .5 ? 1 : -1), 9, R(.01, .026), R(.03, .08), 1);
  for (let i = 0; i < 9; i++) {                                            // 從洞口上緣垂下來的細根
    const q = spot(R(1.1, 1.9), Math.PI / 2 + R(-1.15, 1.15)), l = R(.25, .75), x = R(-.12, .12), pts = [q.p.clone().addScaledVector(q.n, -.05)]; for (let k = 1; k < 7; k++) pts.push(q.p.clone().add(V(x * k / 3 + R(-.03, .03), -l * (k / 6) ** 1.2 + .04, .05 + R(-.02, .03))));
    parts.push(paint(tube(pts, [.011, .009, .006, .002], { n: 18, s: 4 }), rootC()));
  }
  // 木屑：一絲絲裂開的碎木片
  const chip = (o, d, up, L, w) => {
    const s = V().crossVectors(d, up).normalize(), P = [], U = [], I = [], K = [], n = 12, m = 14, base = new THREE.Color(['#8a6238', '#6b4626', '#a57c4a'][rnd() * 3 | 0]), ends = Array.from({ length: m }, () => [R(0, .16), R(0, .22)]), z = R(0, 99);
    for (let i = 0; i <= n; i++) for (let j = 0; j < m; j++) { const b = j / m * Math.PI * 2, t = mix(ends[j][0], 1 - ends[j][1], i / n) - .5, k = i === 0 || i === n ? .55 : 1, f = 1 + .22 * n3(j * 1.7, i * .18, z), x = Math.sign(Math.cos(b)) * Math.abs(Math.cos(b)) ** .5 * w * f * k, y = Math.sin(b) * w * .34 * f * k, q = o.clone().addScaledVector(d, t * L).addScaledVector(s, x).addScaledVector(up, y + .04 * L * (t * 2) ** 2); P.push(q.x, q.y, q.z); U.push(0, 0); const e = base.clone().multiplyScalar(.3 + .6 * Math.abs(n3(j * 2.3, i * .25, z + 9)) + .25 * rnd()); K.push(e.r, e.g, e.b); }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; I.push(a, b, b + m, a, b + m, a + m); }
    for (const [o2, f] of [[0, 1], [n * m, 0]]) for (let j = 1; j < m - 1; j++) f ? I.push(o2, o2 + j + 1, o2 + j) : I.push(o2, o2 + j, o2 + j + 1);
    parts.push(geo(P, U, I, K));
  };
  for (let i = 0; i < 15; i++) { const q = spot(i < 5 ? R(1.5, 2.1) : R(2.1, 2.6), R(0, 6.3)), d = V(R(-1, 1), R(-1, 1), R(-.25, .25)); d.addScaledVector(q.n, -d.dot(q.n) * .8).normalize(); const up = q.n.clone().addScaledVector(d, -q.n.dot(d)).normalize(); chip(q.p.addScaledVector(q.n, .03), d, up, R(.25, .8), R(.03, .075)); }
  // 菌絲：雪白的細線往外分岔
  const white = [], myc = (p0, a0) => { const go = (v, a, h, n, r) => { const pts = []; for (let i = 0; i < n; i++) { const q = spot(Math.min(2.6, Math.max(.5, v)), a); pts.push(q.p.addScaledVector(q.n, .012)); v += Math.sin(h) * .05; a += Math.cos(h) * .035; h += R(-.35, .35); if (r > .003 && rnd() < .55) go(v, a, h + R(.4, .9) * (rnd() < .5 ? 1 : -1), n - 1, r * .72); } if (pts.length > 2) white.push(paint(tube(pts, [r, r * .8, r * .35], { n: pts.length * 2, s: 3 }), new THREE.Color('#e6dcc8').multiplyScalar(R(.6, 1)))); }; for (let i = 0; i < 4; i++) go(p0, a0, R(0, 6.3), 6, .006); };
  myc(1.9, 2.5); myc(2.15, 5.6); myc(1.3, 3.9);
  const thinM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, side: THREE.DoubleSide, envMapIntensity: .4 }), thin = add(merge(parts), thinM), web = add(merge(white), thinM, false);

  // 腐葉：葉脈和蟲洞都在貼圖裡，邊緣捲起來、半埋在土裡
  const lp = [], lu = [], li = [], lc = [], leaf = (v, a, s, roll, tilt, k, br) => {
    const q = spot(v, a), nx = 7, ny = 9, o = lp.length / 3, B = new THREE.Matrix4(), t = V(Math.cos(roll), Math.sin(roll), 0), n = q.n.clone().add(V(Math.cos(tilt) * .45, Math.sin(tilt) * .45, .1)).normalize(); t.addScaledVector(n, -t.dot(n)).normalize(); B.makeBasis(V().crossVectors(t, n), t, n).setPosition(q.p.addScaledVector(q.n, s * .1));
    const cu = R(.15, .5), cv = R(-.35, .35), z = R(0, 50);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = i / nx * 2 - 1, y = j / ny * 2 - 1, w = V(x * s * .5, y * s * .5, s * (cu * x * x * .5 + cv * y * y * .4 + .07 * n3(x * 2 + z, y * 2, 3) + .05 * Math.abs(x) * Math.sin(y * 14))).applyMatrix4(B); lp.push(w.x, w.y, w.z); lu.push((i / nx * .98 + .01 + k % 2) / 2, (j / ny * .98 + .01 + (k >> 1)) / 2); lc.push(br, br, br); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const e = o + j * (nx + 1) + i; li.push(e, e + 1, e + nx + 2, e, e + nx + 2, e + nx + 1); }
  };
  [[2.12, .55, 1.0, 2.2, 0, 0], [2.06, 2.55, .8, .6, 2, 1], [2.2, 4.1, 1.15, 5.2, 1, 2], [2.1, 5.35, .85, 1.2, 4, 3], [2.32, 1.5, 1.2, 4, 3, 2], [2.36, 3.3, 1.3, 2.8, 5, 0], [2.4, 6.1, 1.2, .4, 1, 1], [2.42, 4.75, 1.3, 3.7, 2, 0], [2.02, 4.72, .5, 2.5, 5, 2], [2.46, 2.2, 1.4, 5.7, 0, 3], [2.48, .95, 1.4, 1.9, 2, 1], [2.52, 5.5, 1.6, 3, 3, 2]].forEach(l => leaf(...l, R(.35, .7)));
  add(geo(lp, lu, li, lc), new THREE.MeshStandardMaterial({ map: leafT, alphaTest: .5, side: THREE.DoubleSide, vertexColors: true, roughness: .62, bumpMap: leafT, bumpScale: 1.5, envMapIntensity: .4 }));

  // 光裡飄著的微塵
  const ND = 34, dp = new Float32Array(ND * 3), d0 = Array.from({ length: ND }, () => [R(-1.6, 1.6), R(-1.3, 2.2), R(-.6, 1.9), R(0, 6.3), R(.3, 1)]);
  const dot = document.createElement('canvas'); dot.width = dot.height = 32; { const x = dot.getContext('2d'), q = x.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(.35, '#fff8'); q.addColorStop(1, '#fff0'); x.fillStyle = q; x.fillRect(0, 0, 32, 32); }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)), new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), color: '#ffd9a0', size: .035, transparent: true, opacity: .32, depthWrite: false, blending: THREE.AdditiveBlending })); dust.frustumCulled = false; group.add(dust);
  // 從右上方斜照進來的光：一片很淡的光幕，邊緣柔、有細條紋
  const ray = document.createElement('canvas'); ray.width = 128; ray.height = 256; { const x = ray.getContext('2d'), im = x.createImageData(128, 256); for (let j = 0; j < 256; j++) for (let i = 0; i < 128; i++) { const u = i / 127 * 2 - 1, v = j / 255, k = Math.max(0, 1 - u * u) ** 1.6 * smooth(0, .28, v) * smooth(1, .45, v) * (.62 + .38 * n3(i * .09, 3, 1) + .18 * n3(i * .27, 8, j * .004)); im.data.set([255, 226, 178, Math.max(0, k) * 255], (j * 128 + i) * 4); } x.putImageData(im, 0, 0); }
  const rayM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(ray), color: '#ffcf94', transparent: true, opacity: .1, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), axis = V(3.9, 6, 5.4).normalize(), side = V(), face = V(), mid = axis.clone().multiplyScalar(1.15).add(V(-.1, 0, -.4));
  const rays = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 6.6), rayM); rays.frustumCulled = false; rays.renderOrder = 5; group.add(rays);              // 不比深度，才不會和土面切出一條硬邊
  rays.onBeforeRender = (r, s, cam) => { side.crossVectors(axis, face.setFromMatrixPosition(cam.matrixWorld).sub(mid)).normalize(); rays.matrixWorld.makeBasis(side, axis, face.crossVectors(side, axis)).setPosition(mid); };      // 繞著光的方向轉，永遠面對鏡頭

  const update = t => { rayM.opacity = .095 + .016 * Math.sin(t * .6) + .012 * Math.sin(t * 1.7); d0.forEach(([x, y, z, p, v], i) => dp.set([x + .12 * Math.sin(t * .21 * v + p), y + .16 * Math.sin(t * .13 * v + p * 2), z + .1 * Math.cos(t * .17 * v + p)], i * 3)); dust.geometry.attributes.position.needsUpdate = true; }; update(0);

  // 畫質降級：先省細東西的影子，再減少小土粒
  const level = l => { cs.castShadow = thin.castShadow = l < 2; cs.count = l < 3 ? small.length : small.length * .55 | 0; dust.visible = web.visible = l < 3; };

  // 補光：動物背後一團柔光，把輪廓從暗處襯出來；前下方一盞很弱的反射光
  const back = new THREE.PointLight('#ffbe88', 2.2, 5, 1.5); back.position.set(.1, .5, -.95);
  const low = new THREE.PointLight('#ffd9b0', 3.6, 7, 2); low.position.set(1.1, -.7, 2.1); group.add(back, low);
  return { group, background: new THREE.Color('#130c07'), sun: { pos: [3.9, 6, 5.4], intensity: 3.9, color: '#ffe2b8' }, env: 1, update, level };
}
