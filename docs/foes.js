// 反派：螞蟻大軍、蜘蛛、蜈蚣、魔花螳螂、大黃蜂。同樣頭朝 +Z、腳底 y=0。
import * as THREE from './vendor/three.module.min.js';
import { blob, tube, spow, bell, h3, n3 } from './tools.js';
const put = (p, g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const both = f => { f(1); f(-1); };
const mir = (pts, s) => pts.map(([x, y, z]) => [x * s, y, z]);
const memo = {}, C = c => c.isColor ? c.clone() : (memo[c] ||= new THREE.Color(c)).clone(), BLACK = '#0a0605';      // 色碼只換算一次，建模快很多
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// ---------- 材質 ----------
// 微細紋理（128px、無縫）：RG＝甲殼細網紋與刻點的法線，BA＝複眼小眼面的法線。有 mipmap，拉遠自然變平、不閃爍
const micro = (() => {
  const S = 128, G = 18, P = new Float32Array(G * G * 3), h = new Float32Array(S * S), e = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) P.set([.1 + .8 * h3(i, j, 1), .1 + .8 * h3(i, j, 2), h3(i, j, 3)], (i + j * G) * 3);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * G, v = y / S * G, ci = u | 0, cj = v | 0; let a = 9, b = 9, id = 0;
    for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
      const o = ((ci + p + G) % G + (cj + q + G) % G * G) * 3, dx = ci + p + P[o] - u, dy = cj + q + P[o + 1] - v, r = dx * dx + dy * dy;
      if (r < a) { b = a; a = r; id = P[o + 2]; } else if (r < b) b = r;
    }
    a = Math.sqrt(a); b = Math.sqrt(b); h[x + y * S] = Math.min(.5, b - a) * 1.5 * (.6 + id * .7) - (id > .7 ? 1.1 * Math.exp(-a * a * 45) : 0);
    const hx = x / S * 7, hy = y / S * 8, r0 = Math.floor(hy); let m = 9;
    for (let r = r0; r < r0 + 2; r++) { const o = (r & 1) * .5, dx = hx - Math.round(hx - o) - o, dy = (hy - r) * .875; m = Math.min(m, dx * dx + dy * dy); }
    e[x + y * S] = Math.sqrt(Math.max(0, .42 - m));
  }
  const at = (f, x, y) => f[(x + S) % S + (y + S) % S * S], enc = v => 128 + 127 * Math.max(-1, Math.min(1, v));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = (x + y * S) * 4; d[k] = enc((at(h, x - 1, y) - at(h, x + 1, y)) * 1.2); d[k + 1] = enc((at(h, x, y - 1) - at(h, x, y + 1)) * 1.2);
    d[k + 2] = enc((at(e, x - 1, y) - at(e, x + 1, y)) * 3); d[k + 3] = enc((at(e, x, y - 1) - at(e, x, y + 1)) * 3);
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
})();
// 陽光從背後透過薄處：琥珀色的腳、毛尖會發亮
const GLOW = k => `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
 { float bk = saturate(.35 - .65 * dot(normal, directionalLights[0].direction)), ed = 1. - saturate(dot(normal, normalize(vViewPosition)));
 reflectedLight.directDiffuse += diffuseColor.rgb * (diffuseColor.rgb * .5 + .5) * directionalLights[0].color * (bk * .22 + ed * ed * .2) * ${k}; }
#endif`;
// 甲殼：細紋用物件座標三向投影（不需要貼圖座標、不會拉長變形）。scale 細紋密度、bump 凹凸、grain 粗糙度起伏、glow 透光、facet 改用複眼小眼面
function chitin({ scale = [5, 5, 5], bump = .5, grain = .5, glow = 0, facet, ...o } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .45, specularColor: '#ffe2c4', ...o }); if (facet) m.defines.FACET = '';
  const U = { uMicro: { value: micro }, uScale: { value: new THREE.Vector3(...scale) }, uDet: { value: new THREE.Vector3(bump, grain, glow) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP, vON; varying mat3 vNM;').replace('#include <begin_vertex>', `#include <begin_vertex>
vOP = position; vON = normal; vNM = normalMatrix;
#ifdef USE_INSTANCING
vNM = normalMatrix * mat3(instanceMatrix);
#endif
vNM /= length(vNM[0]);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP, vON; varying mat3 vNM; uniform sampler2D uMicro; uniform vec3 uScale, uDet;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
vec3 mw = abs(vON); mw *= mw; mw *= mw; mw /= mw.x + mw.y + mw.z + 1e-5; vec3 mp = vOP * uScale;
#ifdef FACET
vec2 ma = texture2D(uMicro, mp.zy).ba - .5, mb = texture2D(uMicro, mp.xz).ba - .5, mc = texture2D(uMicro, mp.xy).ba - .5;
#else
vec2 ma = texture2D(uMicro, mp.zy).rg - .5, mb = texture2D(uMicro, mp.xz).rg - .5, mc = texture2D(uMicro, mp.xy).rg - .5;
#endif
vec3 md = vec3(0., ma.y, ma.x) * mw.x + vec3(mb.x, 0., mb.y) * mw.y + vec3(mc, 0.) * mw.z;
roughnessFactor = clamp(roughnessFactor + (dot(md, md) * 5. - .08) * uDet.y, .05, 1.);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vNM * md * uDet.x * 2.);')
      .replace('#include <lights_fragment_end>', GLOW('uDet.z'));
  };
  return m;
}
// 毛：背面不要變黑（法線不翻面），並且會透光
function hairMat(glow = .8, o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, side: THREE.DoubleSide, ...o });
  m.onBeforeCompile = s => { s.uniforms.uGlow = { value: glow }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);').replace('#include <lights_fragment_end>', GLOW('uGlow')); };
  return m;
}

// ---------- 幾何 ----------
function make(P, K, I, N) {
  const g = new THREE.BufferGeometry(), set = (k, a) => g.setAttribute(k, new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), 3));
  set('position', P); set('color', K); g.setIndex(new THREE.BufferAttribute(I instanceof Uint32Array ? I : new Uint32Array(I), 1)); N ? set('normal', N) : g.computeVertexNormals(); return g;
}
// 極點朝前後的橢球：環紋沿著身體走，花紋才會俐落，背上也不會有極點的星狀皺摺
const zblob = (rx, ry, rz, { fn, col, ...o } = {}) => blob(rx, rz, ry, { ...o, fn: (v, n) => { v.set(v.x, -v.z, v.y); n.set(n.x, -n.z, n.y); fn && fn(v, n); }, col });
// 把多個零件烘成一個網格（各自上色），手機才跑得動。items: [幾何, 顏色|null(保留頂點色), x, y, z]
function merge(items) {
  let V = 0, T = 0; for (const [g] of items) { V += g.attributes.position.count; T += g.index.count; }
  const P = new Float32Array(V * 3), N = new Float32Array(V * 3), K = new Float32Array(V * 3), I = new Uint32Array(T); let v = 0, t = 0;
  for (const [g, color, x = 0, y = 0, z = 0] of items) {
    const p = g.attributes.position.array, ix = g.index.array, c = color && C(color), o = v * 3; N.set(g.attributes.normal.array, o); if (!c) K.set(g.attributes.color.array, o);
    for (let i = 0; i < p.length; i += 3) { P[o + i] = p[i] + x; P[o + i + 1] = p[i + 1] + y; P[o + i + 2] = p[i + 2] + z; if (c) { K[o + i] = c.r; K[o + i + 1] = c.g; K[o + i + 2] = c.b; } }
    for (let i = 0; i < ix.length; i++) I[t + i] = ix[i] + v;
    v += p.length / 3; t += ix.length;
  }
  return make(P, K, I, N);
}
// 環境遮蔽：旁邊的部位擋掉天光，烘進頂點色。balls: [x, y, z, 半徑, 強度]；under：朝下的面再暗一些
function ao(g, balls = [], under = .35, floor = .25) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, c = g.attributes.color.array;
  for (let i = 0; i < p.length; i += 3) {
    let o = under * Math.max(0, .1 - n[i + 1]);
    for (const [x, y, z, r, k = 1] of balls) { const dx = x - p[i], dy = y - p[i + 1], dz = z - p[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-4, q = r / d; if (q > .25) o += k * Math.min(1, q * q) * Math.max(0, (dx * n[i] + dy * n[i + 1] + dz * n[i + 2]) / d * .7 + .3); }
    const f = Math.max(floor, 1 - o); c[i] *= f; c[i + 1] *= f ** 1.12; c[i + 2] *= f ** 1.2;
  }
  return g;
}
// 顏色自然深淺：低頻雜訊
function mottle(g, k, f) { const p = g.attributes.position.array, c = g.attributes.color.array; for (let i = 0; i < p.length; i += 3) { const q = 1 + k * n3(p[i] * f, p[i + 1] * f, p[i + 2] * f); c[i] *= q; c[i + 1] *= q; c[i + 2] *= q; } return g; }
// 有關節的節肢：每一節中段略粗、關節收細、關節處較暗。r 是每個關節的半徑，col(第幾節, 節內位置)
const RING = [[-.03, .3], [0, .84], [.1, .96], [.4, 1.05], [.75, 1.03], [.95, 1], [1.02, .72], [1.05, .25]], SLIM = [[-.03, .35], [.05, .9], [.55, 1.06], [.93, .98], [1.04, .3]];
function limb(J, r, { s = 8, bow = 0, col = () => '#fff', slim = 99 } = {}) {
  const pos = [], cols = [], idx = [], P = J.map(p => new THREE.Vector3(...p)), side = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3(), w = new THREE.Vector3();
  for (let k = 0; k < P.length - 1; k++) {
    d.subVectors(P[k + 1], P[k]); const len = d.length(), ring = k < slim ? RING : SLIM; d.normalize();
    side.crossVectors(Math.abs(d.y) > .95 ? w.set(0, 0, 1) : w.set(0, 1, 0), d).normalize(); up.crossVectors(d, side);
    const base = pos.length / 3;
    ring.forEach(([t, f], i) => {
      const u = Math.min(1, Math.max(0, t)), R = (r[k] + (r[k + 1] - r[k]) * u) * f, c = C(col(k, t)).multiplyScalar(1 - .5 * step(.12, 0, t) - .4 * step(.93, 1.03, t)), b = Math.sin(Math.PI * u) * bow * len;
      for (let j = 0; j < s; j++) { const a = Math.PI * 2 * j / s; w.copy(P[k]).addScaledVector(d, t * len).addScaledVector(side, Math.cos(a) * R).addScaledVector(up, Math.sin(a) * R + b); pos.push(w.x, w.y, w.z); cols.push(c.r, c.g, c.b); }
      if (i) for (let j = 0; j < s; j++) { const a = base + (i - 1) * s + j, q = base + (i - 1) * s + (j + 1) % s; idx.push(a, q, q + s, a, q + s, a + s); }
    });
    for (let j = 1; j < s - 1; j++) { const e = base + (ring.length - 1) * s; idx.push(base, base + j + 1, base + j, e, e + j, e + j + 1); }
  }
  return make(pos, cols, idx);
}
// 疊瓦狀的腹部：每節後緣有真正的厚度、蓋在下一節上。cuts 各節分界(0 前→1 後)、R(s) 半徑、col(第幾節, 節內位置, 左右, 上下)
const LAP = [[0, 0], [.14, .2], [.35, .5], [.58, .8], [.76, .95], [.88, 1], [.96, 1], [1, .7]];
function tergum(cuts, len, R, { su = 48, lap = LAP, lip = .035, sy = .92, y = () => 0, col }) {
  const pos = [], cols = [], idx = []; let rows = 0;
  for (let i = 0; i < cuts.length - 1; i++) for (const [t, f] of lap) {
    const s = cuts[i] + (cuts[i + 1] - cuts[i]) * t, r = R(s) + lip * f * Math.min(1, R(s) * 6);
    for (let j = 0; j < su; j++) { const a = Math.PI * 2 * j / su, x = Math.sin(a), q = Math.cos(a), c = C(col(i, t, x, q)); pos.push(x * r, q * r * sy + y(s), -s * len); cols.push(c.r, c.g, c.b); }
    if (rows++) for (let j = 0; j < su; j++) { const a = (rows - 2) * su + j, b = (rows - 2) * su + (j + 1) % su; idx.push(a, b, b + su, a, b + su, a + su); }
  }
  return make(pos, cols, idx);
}
// 通過各控制點的平滑曲線（一維）
const curve1 = K => x => { let i = 0; while (i < K.length - 2 && x > K[i + 1][0]) i++; const [a, b] = [K[i], K[i + 1]], t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))), m = (p, q) => (q[1] - p[1]) / (q[0] - p[0]), h = b[0] - a[0], m0 = i ? (m(K[i - 1], a) + m(a, b)) / 2 : m(a, b), m1 = i < K.length - 2 ? (m(a, b) + m(b, K[i + 2])) / 2 : m(a, b), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * h * m0 + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * h * m1; };

// 從幾何表面長出細毛：每根一片細三角形、朝向隨機。毛根暗、毛尖亮，底色加上自然深淺；法線沿用表面，看起來才蓬鬆柔軟
// items: [幾何, 根數, 長度, { w 粗細, comb 梳毛方向, mess 凌亂, keep(x,y,z,ny) 長度倍率(0 不長), root 毛根明暗, tip 毛尖變亮, hue 毛尖顏色, vary 深淺差 }]
function hairs(items) {
  let N = 0, k = 0; for (const [, n] of items) N += n;
  const pos = new Float32Array(N * 9), nor = new Int8Array(N * 12), col = new Uint16Array(N * 12), rnd = Math.random;
  for (const [g, n, len, { w = .004, comb: [cx, cy, cz] = [0, -.1, -.45], mess = .6, keep, root = .5, tip = .3, hue: [hr, hg, hb] = [1, 1, 1], vary = .35 } = {}] of items) {
    const p = g.attributes.position.array, m = g.attributes.normal.array, c = g.attributes.color.array, ix = g.index.array, T = ix.length / 3, sum = new Float32Array(T); let area = 0, lo = 0;
    for (let t = 0; t < T; t++) { const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, d = ix[t * 3 + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[a], vy = p[d + 1] - p[a + 1], vz = p[d + 2] - p[a + 2], X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx; sum[t] = area += Math.sqrt(X * X + Y * Y + Z * Z); }
    for (let h = 0; h < n; h++) {
      const r = (h + rnd()) / n * area; while (lo < T - 1 && sum[lo] < r) lo++;                      // 分層抽樣：分布均勻，不會禿一塊
      let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const s = 1 - u - v, a = ix[lo * 3] * 3, b = ix[lo * 3 + 1] * 3, d = ix[lo * 3 + 2] * 3;
      const x = p[a] * s + p[b] * u + p[d] * v, y = p[a + 1] * s + p[b + 1] * u + p[d + 1] * v, z = p[a + 2] * s + p[b + 2] * u + p[d + 2] * v, nx = m[a] * s + m[b] * u + m[d] * v, ny = m[a + 1] * s + m[b + 1] * u + m[d + 1] * v, nz = m[a + 2] * s + m[b + 2] * u + m[d + 2] * v;
      const f = keep ? keep(x, y, z, ny) : 1; if (!f) continue;
      let dx = nx + cx + (rnd() - .5) * mess, dy = ny + cy + (rnd() - .5) * mess, dz = nz + cz + (rnd() - .5) * mess; const q = dx * nx + dy * ny + dz * nz; if (q < .25) { dx += nx * (.25 - q); dy += ny * (.25 - q); dz += nz * (.25 - q); }
      const l = len * f * (.5 + rnd() * .8) / Math.sqrt(dx * dx + dy * dy + dz * dz); dx *= l; dy *= l; dz *= l;
      const ax = rnd() - .5, ay = rnd() - .5, az = rnd() - .5; let wx = dy * az - dz * ay, wy = dz * ax - dx * az, wz = dx * ay - dy * ax; const o = w * (.7 + rnd() * .6) / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1); wx *= o; wy *= o; wz *= o;
      const i = k * 9, j = k * 12, e = 1 - vary * rnd(), t = tip * rnd(), L = 90 / Math.sqrt(dx * dx + dy * dy + dz * dz); k++;
      pos[i] = x - wx; pos[i + 1] = y - wy; pos[i + 2] = z - wz; pos[i + 3] = x + wx; pos[i + 4] = y + wy; pos[i + 5] = z + wz; pos[i + 6] = x + dx; pos[i + 7] = y + dy; pos[i + 8] = z + dz;
      nor[j] = nor[j + 4] = nx * 127; nor[j + 1] = nor[j + 5] = ny * 127; nor[j + 2] = nor[j + 6] = nz * 127; nor[j + 8] = nx * 90 + dx * L * .35; nor[j + 9] = ny * 90 + dy * L * .35; nor[j + 10] = nz * 90 + dz * L * .35;
      const E = e * 65535, r0 = (c[a] * s + c[b] * u + c[d] * v) * E, g0 = (c[a + 1] * s + c[b + 1] * u + c[d + 1] * v) * E, b0 = (c[a + 2] * s + c[b + 2] * u + c[d + 2] * v) * E, M = Math.min;
      col[j] = col[j + 4] = M(65535, r0 * root); col[j + 1] = col[j + 5] = M(65535, g0 * root); col[j + 2] = col[j + 6] = M(65535, b0 * root); col[j + 8] = M(65535, r0 + (hr * 65535 - r0) * t); col[j + 9] = M(65535, g0 + (hg * 65535 - g0) * t); col[j + 10] = M(65535, b0 + (hb * 65535 - b0) * t);
      col[j + 3] = col[j + 7] = col[j + 11] = 65535;
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.slice(0, k * 9), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(0, k * 12), 4, true)); g.setAttribute('color', new THREE.BufferAttribute(col.slice(0, k * 12), 4, true)); return g;
}
const pelt = (parent, items, mat) => { put(parent, hairs(items), mat).castShadow = false; };
// 把短剛毛併進身體的幾何（正反兩面都畫），不必多一次繪製
function bristle(g, n, len, o) {
  const f = hairs([[g, n, len, o]]).attributes, a = g.attributes, V = a.position.count, H = f.position.count, P = new Float32Array((V + H) * 3), N = new Float32Array((V + H) * 3), K = new Float32Array((V + H) * 3), t = g.index.count, I = new Uint32Array(t + H * 2);
  P.set(a.position.array); P.set(f.position.array, V * 3); N.set(a.normal.array); K.set(a.color.array); I.set(g.index.array);
  for (let i = 0; i < H; i++) for (let q = 0; q < 3; q++) { N[(V + i) * 3 + q] = f.normal.array[i * 4 + q] / 127; K[(V + i) * 3 + q] = f.color.array[i * 4 + q] / 65535; }
  for (let i = 0, k = t; i < H; i += 3) for (const q of [0, 1, 2, 0, 2, 1]) I[k++] = V + i + q;
  return make(P, K, I, N);
}
// 同一種零件一次畫完全部（實例化）：n 個、材質共用
function swarm(parent, g, m, n) { const o = new THREE.InstancedMesh(g, m, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; }
const flush = o => { o.instanceMatrix.needsUpdate = true; o.boundingBox = null; };
// 舞台是半徑 2.7 的圓木（沿世界 X 軸）：算出模型上某點腳下的樹皮低了多少，腳才踩得到
const drop = (o, x, z) => { const e = o.matrixWorld.elements, w = Math.min(2, Math.abs(e[2] * x + e[10] * z)); return 2.7 - Math.sqrt(7.29 - w * w); };

// ---------- 螞蟻 ----------
function antParts() {
  const red = '#64260f', deep = '#2f1007', legC = k => ['#481a0b', '#58220d', '#743213', '#8c441b', '#985022', '#985022', '#4c220e'][k];
  const m = chitin({ scale: [13, 13, 13], bump: .2, grain: .7, roughness: .37, glow: .45 });
  // 腹部：五節疊瓦，後緣有淡色薄邊
  const R = curve1([[0, .035], [.06, .1], [.2, .163], [.42, .186], [.62, .168], [.82, .108], [.94, .05], [1, .008]]);
  const gaster = tergum([0, .3, .55, .74, .89, 1], .56, R, { su: 22, lip: .009, sy: .93, lap: [[0, 0], [.2, .4], [.55, .8], [.84, 1], [.95, 1], [1, .5]], y: s => .012 * Math.sin(s * 3.1),
    col: (i, t, x, q) => C('#1a0c07').lerp(C('#4a1f0e'), (i ? 0 : step(.5, 0, t) * .8) + step(-.2, -.9, q) * .35).lerp(C('#7a4826'), step(.93, .985, t) * .7).lerp(C('#3a1a0c'), .3 * bell(t, .5, .25) * step(.2, .9, q)) });
  gaster.translate(0, .05, -.36);
  // 胸部：前胸隆起、中胸溝、後胸斜面
  const thorax = zblob(.092, .1, .235, { su: 22, sv: 26, fn: (v, n) => { const z = n.z, u = step(0, .6, n.y); v.x *= 1 - .36 * step(.15, -.55, z) + .2 * bell(z, .45, .3) - .3 * step(.7, 1, z); v.y += .042 * step(0, .55, z) * step(-.3, .3, n.y) - .036 * bell(z, -.08, .13) * u + .014 * bell(z, -.42, .2) * u; v.x *= 1 - .1 * bell(z, -.08, .07); },
    col: n => C(red).lerp(C(deep), .75 * bell(n.z, -.08, .06) + .6 * bell(n.z, .28, .045) * step(-.5, .3, n.y) + .5 * step(-.1, -.8, n.y) + .4 * step(.5, .95, n.y)) });
  // 腹柄：細腰加上一片直立的節
  const node = blob(.05, .088, .028, { su: 14, sv: 10, fn: (v, n) => { v.x *= 1 - .25 * step(.2, 1, n.y); } }), waist = tube([[0, -.03, -.17], [0, -.035, -.28], [0, .01, -.38]], [.034, .026, .034], { n: 7, s: 8 });
  // 頭：心形，後緣凹入；大顎三角形、內緣有齒
  const head = zblob(.17, .122, .19, { su: 30, sv: 28, q: .82, fn: (v, n) => { v.x *= 1 - .32 * step(-.3, 1, n.z) + .05 * bell(n.z, -.35, .3); v.z += .055 * step(.1, 0, Math.abs(v.x)) * step(-.5, -1, n.z); v.y += .012 * bell(Math.abs(v.x), .045, .022) * step(.1, .5, n.z) * step(0, .4, n.y); },
    col: n => C(red).lerp(C(deep), .6 * step(.55, .95, n.z) * step(.5, -.2, n.y) + .45 * step(-.2, -.9, n.y) + .4 * step(.45, .95, n.y) + .35 * bell(n.x, 0, .035) * step(.1, .4, n.y)) });
  const feeler = s => { const cv = new THREE.CatmullRomCurve3(mir([[.27, .2, .2], [.305, .175, .29], [.29, .1, .4], [.25, .02, .5]], s).map(p => new THREE.Vector3(...p))).getPoints(8).map(p => p.toArray()); return limb([mir([[.055, .05, .1]], s)[0], ...cv], [.013, .013, .012, .0125, .013, .0135, .014, .0145, .015, .012], { s: 5, slim: 0, col: k => k ? C('#8a3f1c').lerp(C('#5a2410'), k / 9) : red }); };
  const jaw = s => tube(mir([[.075, -.035, .11], [.137, -.045, .2], [.115, -.05, .275], [.02, -.052, .318]], s), [.036, .05, .042, .01], { n: 10, s: 8, flat: .45, col: t => C('#5a220e').lerp(C('#160805'), step(.35, .9, t)) });
  const teeth = s => [[.098, .25, .068, .243], [.085, .272, .058, .26], [.066, .288, .04, .275], [.046, .3, .024, .288]].map(([x, z, a, b]) => [tube([[s * x, -.05, z], [s * a, -.05, b]], [.016, .003], { n: 2, s: 4 }), '#140705']);
  const occ = [[0, .05, -.62, .2, .7], [0, .03, -.02, .11, .5]];
  const body = bristle(mottle(ao(merge([[gaster, null], [node, red, 0, .015, -.275], [waist, deep], [thorax, null]]), occ, .4), .16, 14), 260, .05, { w: .0022, comb: [0, .1, -.9], root: 1.1, tip: 1, hue: [.6, .4, .2], keep: (x, y, z) => z < -.4 ? 1 : .7 });
  const skull = bristle(ao(merge([[head, null], ...[1, -1].flatMap(s => [[blob(.027, .033, .037, { su: 10, sv: 8 }), BLACK, s * .143, .035, .03], [jaw(s), null], ...teeth(s), [feeler(s), null]])]), [[0, 0, -.2, .12, .8]], .35), 70, .035, { w: .0018, comb: [0, .2, .5], root: 1.1, tip: 1, hue: [.6, .4, .2] });
  const legs = [[[.07, -.02, .05], [.26, .19, .16], [.38, -.12, .3], [.43, -.255, .37], [.47, -.265, .43]], [[.08, -.02, 0], [.31, .19, .01], [.46, -.12, .02], [.54, -.255, .03], [.61, -.265, .04]], [[.07, -.02, -.05], [.27, .22, -.19], [.45, -.1, -.4], [.53, -.255, -.53], [.57, -.265, -.61]]]
    .map(k => [1, -1].map(s => bristle(ao(limb(mir([[0, 0, 0], ...k.slice(0, 4), mix(k[3], k[4], .5), k[4]], s), [.036, .026, .0245, .0165, .0115, .0095, .006], { s: 6, slim: 3, col: legC }), [[0, .02, 0, .08, .7]], .25), 40, .028, { w: .0016, comb: [0, -.5, 0], root: 1, tip: .8, hue: [.6, .4, .2] })));
  return { m, body, skull, legs };
}
// 每隻螞蟻各自決定：有自己的速度、反應時間和目的地，只會互相閃避，不共用動作
function ants() {
  const root = new THREE.Group(), pack = new THREE.Group(), R = (a, b) => a + Math.random() * (b - a), wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), N = 14;
  // 骨架只拿來算位置，不放進場景；實際畫面由八組實例化零件一次畫完，手機才跑得動
  const A = antParts(), bodies = swarm(pack, A.body, A.m, N), heads = swarm(pack, A.skull, A.m, N), feet = A.legs.flat().map(g => swarm(pack, g, A.m, N)), all = [bodies, heads, ...feet];
  const rig = () => {
    const g = new THREE.Group(), b = new THREE.Group(), h = new THREE.Group(), legs = []; g.add(b); b.position.y = .3; h.position.set(0, .05, .36); h.rotation.x = .12; b.add(h);
    A.legs.forEach((pr, i) => pr.forEach((q, j) => { const l = new THREE.Group(); l.position.set((j ? -1 : 1) * .05, -.03, .13 - i * .11); b.add(l); legs.push({ g: l, s: j ? -1 : 1, ph: (i + j) % 2 * Math.PI }); })); return { g, b, h, legs };
  };
  const team = Array.from({ length: N }, (_, i) => { const a = rig(), s = i % 7 === 0 ? R(1.5, 1.6) : R(1, 1.3), v = R(.78, 1.22), tone = new THREE.Color(v * R(.95, 1.12), v, v * R(.85, 1.05)); a.g.scale.setScalar(s); a.h.scale.setScalar(i % 7 === 0 ? 1.2 : R(.94, 1.05)); for (const m of all) m.setColorAt(i, tone);      // 兵蟻的頭特別大，每隻深淺不同
   
    return Object.assign(a, { i, s, side: i % 3 - 1, speed: R(.75, 1.5), react: R(0, 1), k: R(0, 9), yaw: R(-.5, .5), v: 0, wait: 0, think: 0, rear: 0, up: 0, mode: '', x: 0, z: 0, gx: 0, gz: 0 }); });
  root.add(pack);
  // 依對戰狀態挑目的地：平常四處亂走、要衝時排隊、要鑽時壓低散開、要抓時擠成一團、進攻時正面加兩側包抄
  const goal = (a, m) => { const [x, z] = m === 'leave' ? [R(-1.5, 1.5), -40] : m === 'rush' ? (a.side ? [a.side * R(.9, 1.7), R(-.6, 2.4)] : [R(-.7, .7), R(-.6, 2)]) : m === 'line' ? [R(-.3, .3) + (a.i % 2 - .5) * .7, 1.2 - a.i * .3 + R(-.15, .15)] : m === 'low' ? [R(-1.6, 1.6), R(-2.4, 1.4)] : m === 'clump' ? [R(-1.15, 1.15), R(-2, 1)] : [R(-1.6, 1.6), R(-3.4, 1.2)]; a.gx = x; a.gz = z; };
  const ax = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), yq = new THREE.Quaternion(), zq = new THREE.Quaternion(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); let last = -9;
  return { root, pose(t, { walk, crouch, nod, leave = 0 }) {
    if (Math.abs(t - last) > 1) for (const a of team) { a.x = R(-1.5, 1.5); a.z = R(-3.6, .6) ; a.mode = ''; }          // 剛登場：從後面陸續湧上來
    // 被打飛時整群不一起翻：抵消外層的旋轉和高度，改由每隻自己決定飛多高、怎麼滾
    const box = root.parent, hy = box ? box.position.y : 0; yq.copy(root.quaternion); zq.setFromAxisAngle(ax.set(0, 0, 1), box ? -box.rotation.z : 0);
    pack.quaternion.copy(yq).invert().multiply(zq).multiply(yq); pack.position.set(0, -hy, 0).applyQuaternion(zq).applyQuaternion(yq.invert()); pack.updateWorldMatrix(true, false);
    const dt = Math.min(.05, Math.max(0, t - last)), e = pack.matrixWorld.elements, mode = leave ? 'leave' : walk > .5 ? 'rush' : crouch > .9 ? 'low' : crouch > .5 ? 'clump' : nod > .1 ? 'line' : 'mill'; last = t;
    for (const a of team) {
      if (a.next !== mode) { a.next = mode; a.think = a.react * (mode === 'rush' ? .25 : .8); }
      if (a.mode !== mode && (a.think -= dt) <= 0) { a.mode = mode; a.wait = 0; goal(a, mode); }
      const dx = a.gx - a.x, dz = a.gz - a.z, d = Math.hypot(dx, dz), rush = a.mode === 'rush', home = a.mode === 'leave'; let v = 0, face = Math.sin(a.i * 2.4 + t * .7 * a.speed) * .35;
      if (d > .12 && a.wait <= 0) { const back = dz < -.15 && !home; face = Math.atan2(back ? -dx : dx, back ? -dz : dz); v = (back ? -.6 : 1) * a.speed * (rush ? 2.6 : home ? 4 : 1.15) * Math.max(.15, Math.cos(wrap(face - a.yaw))) * Math.min(1, .35 + d); a.rear = 0; if (Math.random() < dt * .35 && !rush && !home) a.wait = R(.15, .6); }
      else { if (a.wait <= 0) { a.wait = R(.2, 1.6) * (rush ? .2 : 1); a.rear = Math.random() < .3 ? 1 : 0; goal(a, a.mode || 'mill'); } a.wait -= dt; }
      a.v += (v - a.v) * Math.min(1, dt * 9); a.yaw += Math.max(-dt * 6, Math.min(dt * 6, wrap(face - a.yaw))) ; a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt; a.up += (a.rear - a.up) * Math.min(1, dt * 7);
      a.k += (a.v * 9 / a.s + walk * 9 * a.speed) * dt;
    }
    for (const a of team) for (const c of team) if (c.i > a.i) { const dx = c.x - a.x || .01, dz = c.z - a.z, d = Math.hypot(dx, dz), m = .36 * (a.s + c.s); if (d < m) { const f = (m - d) / d * Math.min(.5, dt * 7); a.x -= dx * f; a.z -= dz * f; c.x += dx * f; c.z += dz * f; } }
    for (const a of team) {
      let w = e[14] + e[2] * a.x + e[10] * a.z; const past = w - Math.max(-1.75, Math.min(1.75, w)); a.x -= past * e[2]; a.z -= past * e[10]; w -= past;                      // 不走出樹幹邊緣
      a.g.position.set(a.x, Math.sqrt(7.29 - w * w) - 2.7, a.z); a.g.quaternion.setFromAxisAngle(ax.set(e[0], 0, e[8]).normalize(), Math.asin(w / 2.7)).multiply(q.setFromAxisAngle(Y, a.yaw));
      if (Math.abs(hy) < .02) { a.fly = Math.random() < .4 ? 0 : R(.4, 1.5); a.spin = R(-2.6, 2.6); a.out = R(-.6, .6); }
      else { const f = hy > 0 ? hy * a.fly : hy * (.6 + a.react * .6); a.g.position.y += f + .6 * a.s * Math.min(1, Math.abs(f * a.spin) * 1.2); a.g.position.x += f * a.out; a.g.quaternion.multiply(q.setFromAxisAngle(X, f * a.spin)); }
      const m = Math.min(1, Math.abs(a.v) * .8 + walk * .7);
      a.legs.forEach((l, i) => { l.g.rotation.y = Math.sin(a.k + l.ph) * .34 * m; l.g.rotation.z = l.s * (crouch * .13 + Math.max(0, l.s * Math.cos(a.k + l.ph)) * .18 * m + (i < 2 ? a.up * (.5 + Math.sin(t * 9 + a.i + i) * .15) : 0)); });
      a.b.position.y = .3 - crouch * .06 + a.up * .1 + Math.abs(Math.sin(a.k)) * .015 * m; a.b.rotation.x = -nod * .3 * a.react - a.up * .42;
      a.h.rotation.set(.12 + Math.sin(t * (1.5 + a.speed) + a.i) * .1 - nod * .25, Math.sin(t * (1 + a.react) + a.i * 2) * .28, 0);
      a.g.updateMatrixWorld(true); bodies.setMatrixAt(a.i, a.b.matrixWorld); heads.setMatrixAt(a.i, a.h.matrixWorld); a.legs.forEach((l, i) => feet[i].setMatrixAt(a.i, l.g.matrixWorld));
    }
    all.forEach(flush);
  } };
}

// ---------- 蜈蚣 ----------
// 背板：一片有厚度的拱形硬片，前緣塞在前一片底下、後緣翹起；兩條縱溝、側緣有框邊
function tergite() {
  const ph = Array.from({ length: 37 }, (_, i) => -1.75 + 3.5 * i / 36), pos = [], cols = [], idx = []; both(s => { for (const d of [-.06, -.025, 0, .025, .06]) ph.push(s * (.42 + d)); for (const d of [-.05, 0, .05]) ph.push(s * (1.24 + d)); }); ph.sort((a, b) => a - b);
  const rows = [[.15, -.05, .22], [.125, -.022, .34], [.085, -.004, .62], [.03, .003, .9], [-.035, .008, 1], [-.085, .011, 1], [-.118, .014, 1], [-.137, .0155, .95], [-.147, .012, .75], [-.15, .003, .45], [-.13, -.008, .15], [-.08, -.018, .1]], W = ph.length;
  rows.forEach(([z, d, k], i) => { for (const a of ph) {
    const f = Math.abs(a), groove = bell(f, .42, .022) * step(.13, .05, z), rim = bell(f, 1.24, .04), r = d - .009 * groove - .006 * rim + .004 * n3(a * 5, z * 34, 2), x = (.286 + r) * spow(Math.sin(a), .8), y = (.152 + r) * spow(Math.cos(a), .72);
    const c = C('#4c170b').lerp(C('#7d2c10'), step(.35, 1.45, f) * .85 + .16 * bell(z, .02, .06)).lerp(C('#2a0e07'), step(-.105, -.146, z) * .8).multiplyScalar(k * (1 - .55 * groove - .35 * rim) * (1 + .13 * n3(a * 4 + 9, z * 16, 5)));
    pos.push(x, y, z - .012 * f * f * .3); cols.push(c.r, c.g, c.b);
  } if (i) for (let j = 0; j < W - 1; j++) { const a = (i - 1) * W + j; idx.push(a, a + 1, a + W + 1, a, a + W + 1, a + W); } });
  return make(pos, cols, idx);
}
function centipede() {
  const root = new THREE.Group(), body = new THREE.Group(), N = 21, S = 1.72, GAP = .2, seg = []; root.add(body); body.scale.setScalar(S);
  const skin = chitin({ scale: [2.6, 7, 13], bump: .24, grain: .7, roughness: .36, specularColor: '#ffc79a', specularIntensity: .9 }), legO = { scale: [10, 10, 10], bump: .16, grain: .6, roughness: .34, glow: .9, specularColor: '#ffdcb0' }, legM = chitin(legO), tailM = chitin(legO);      // 尾腳不是實例化，分開一份材質才不會每格切換著色器
  // 側膜：柔軟、有皺摺、顏色較淡，中間有一個氣孔；腹面一片淺色腹板
  const flank = zblob(.24, .128, .165, { q: .42, su: 36, sv: 18, fn: (v, n) => { const k = 1 + .03 * Math.sin(v.z * 74 + n.y * 5) * step(.5, .85, Math.abs(n.x)) - .05 * step(.1, .165, Math.abs(v.z)); v.x *= k; v.y *= k + .06 * step(-.5, -.9, n.y) * step(.13, .06, Math.abs(v.z)) - .03 * bell(Math.abs(v.x), .075, .018) * step(-.3, -.7, n.y); },
    col: (n, v) => C('#9a5a28').lerp(C('#6b3216'), step(.75, .98, Math.abs(n.x)) * .6 + .25 * Math.sin(n.z * 12) ** 2 * step(.6, .9, Math.abs(n.x))).lerp(C('#b67c3a'), step(-.55, -.85, n.y) * .7).lerp(C('#4a220d'), .75 * step(.085, .15, Math.abs(v.z)) + .35 * bell(Math.abs(v.x), .075, .016) * step(-.3, -.7, n.y)).multiplyScalar(1 - .75 * step(-.35, .3, n.y)) });
  const S1 = ao(merge([[tergite(), null], [flank, null, 0, -.07, 0], ...[1, -1].flatMap(s => [[blob(.058, .054, .066, { su: 12, sv: 9 }), '#7a3d16', s * .208, -.05, 0], [blob(.012, .024, .018, { su: 8, sv: 6 }), '#d09a5a', s * .246, -.018, -.062], [blob(.01, .015, .01, { su: 6, sv: 5 }), '#120604', s * .254, -.018, -.062]])]), [], .3);
  const legC = (k, t) => C(['#a5501a', '#c8741c', '#d88a24', '#d07c20', '#b8541a', '#1c0a06'][k]).lerp(C('#6a240c'), step(.8, 1, t) * .8);
  const lg = [1, -1].map(s => ao(limb(mir([[0, 0, 0], [.11, .03, .01], [.28, .13, .03], [.46, .07, .02], [.62, -.09, -.02], [.72, -.185, -.05], [.76, -.205, -.06]], s), [.048, .042, .037, .03, .022, .014, .003], { s: 8, bow: .05, col: legC }), [[s * -.02, .05, 0, .1, .9]], .3));
  // 最後一對腳特別粗長，往後拖
  const tail = [1, -1].map(s => ao(limb(mir([[0, 0, 0], [.03, 0, -.12], [.13, .06, -.42], [.22, .05, -.7], [.27, -.02, -.94], [.29, -.1, -1.1], [.29, -.13, -1.18]], s), [.07, .07, .062, .05, .038, .022, .005], { s: 12, bow: .03, col: legC }), [[0, .04, 0, .12, .8]], .3));
  // 骨架只算位置；背板、左右腳各一組實例化，一次畫完
  const plates = swarm(body, S1, skin, N), rows = lg.map(g => swarm(body, g, legM, N - 1)), ends = tail.map(g => { const o = put(body, g, tailM); o.matrixAutoUpdate = false; return o; });
  for (let i = 0; i < N; i++) {
    const g = new THREE.Group(), k = i > N - 5 ? 1 - (i - N + 5) * .06 : i === 0 ? .92 : 1; g.scale.set(k, k, k * (i % 2 ? .95 : 1.05)); plates.setColorAt(i, C('#fff').multiplyScalar((i % 2 ? .9 : 1.04) * (1 - .12 * i / N)));
    const legs = [0, 1].map(j => { const l = new THREE.Group(); l.position.set((j ? -1 : 1) * (i === N - 1 ? .12 : .21), -.04, i === N - 1 ? -.08 : 0); g.add(l); return l; }); seg.push({ g, legs });
  }
  // 頭：扁圓的頭板、中縫、眼區；底下是粗壯的顎肢（毒爪）
  const H = new THREE.Group(); body.add(H); const red = '#7a260c', deep = '#3a1005', parts = [[zblob(.29, .122, .285, { p: .84, q: .58, su: 52, sv: 34, fn: (v, n) => { v.x *= 1 - .2 * step(0, 1, n.z); v.y -= .012 * bell(n.x, 0, .05) * step(.2, .7, n.y) * step(.75, .3, n.z) + .016 * bell(Math.abs(n.x) + n.z * .25, .42, .07) * step(.2, .7, n.y) * step(.2, -.3, n.z); v.z -= .012 * step(.09, 0, Math.abs(v.x)) * step(.7, 1, n.z); v.y -= .02 * step(.35, 1, n.z) * step(0, .5, n.y); },
    col: n => C(red).lerp(C(deep), .55 * bell(n.x, 0, .05) * step(.2, .7, n.y) + .7 * step(-.5, -.95, n.z) + .6 * step(.55, 1, Math.abs(n.x)) + .5 * step(0, -.6, n.y) + .3 * step(.4, .95, n.y)).lerp(C('#94400f'), .4 * step(.3, .9, n.z) * step(0, .5, n.y)) }), null, 0, .015, 0], [zblob(.21, .08, .2, { su: 24, sv: 14 }), '#6e220b', 0, -.11, -.02]];
  const hp = parts[0][0].attributes.position, topY = (x, z) => { let m = 9, y = 0; for (let i = 0; i < hp.count; i++) if (hp.getY(i) > 0) { const d = Math.hypot(hp.getX(i) - x, hp.getZ(i) - z); if (d < m) { m = d; y = hp.getY(i); } } return y + .015; };
  both(s => {
    for (const [x, z] of [[.186, .142], [.216, .108], [.19, .088], [.224, .062]]) parts.push([blob(.0155, .0145, .0155, { su: 10, sv: 8 }), BLACK, s * x, topY(x, z) - .003, z]);
    // 觸角：十七節、越來越細，覆著細毛
    const cv = new THREE.CatmullRomCurve3(mir([[.09, .03, .2], [.3, .15, .5], [.52, .16, .85], [.72, .05, 1.15]], s).map(p => new THREE.Vector3(...p))), A = cv.getPoints(17).map(p => p.toArray());
    parts.push([bristle(limb(A, A.map((_, i) => .036 - i * .00165), { s: 8, slim: 0, col: k => C(red).lerp(C('#e39a3c'), k / 17) }), 420, .024, { w: .0014, comb: [0, 0, .5], root: 1, tip: .8, hue: [1, .7, .35] }), null]);
    parts.push([limb(mir([[.1, -.09, -.17], [.312, -.1, .1], [.326, -.11, .148], [.322, -.114, .19]], s), [.088, .1, .082, .07], { s: 18, bow: .035, col: (k, t) => C('#8c300e').lerp(C(deep), .2 + k * .25 + .4 * step(.6, 1, t)) }), null]);
    parts.push([tube(mir([[.322, -.115, .17], [.312, -.12, .29], [.215, -.128, .4], [.05, -.13, .44]], s), [.07, .06, .036, .003], { n: 22, s: 14, flat: .85, col: t => C('#74250b').lerp(C('#120403'), step(.05, .4, t)) }), null]);     // 毒爪
    for (const z of [.02, .06]) parts.push([tube([[s * .05, -.12, .15], [s * (.03 + z), -.125, .2]], [.022, .006], { n: 3, s: 5 }), '#2a0b05']);
  });
  put(H, ao(mottle(merge(parts), .16, 11), [[0, -.1, 0, .17, .5], [.27, -.1, .06, .09, .5], [-.27, -.1, .06, .09, .5]], .35), chitin({ scale: [11, 11, 11], bump: .16, grain: .7, roughness: .36, glow: .12, specularColor: '#ffd2a6' }));
  let last = 0, ph = .7, w = 0; const P = Array.from({ length: N + 2 }, () => new THREE.Vector3());
  return { root, pose(t, { walk, crouch, nod, leave = 0 }) {
    const dt = Math.min(.05, Math.max(0, t - last)); last = t; w += (walk - w) * Math.min(1, dt * 8); ph += dt * (w * 7 + .35);
    // 身體沿弧線等距排列，整條彎成 S 形
    const uy = root.matrixWorld.elements[5], go = Math.min(1, leave * 2), lift = Math.min(1, Math.max(0, (uy - .55) / .4)) * (1 - go * .8);      // 被翻倒時頭放平，才不會插進樹裡
    let x = 0, z = 0, sx = 0; const A = .5 - w * .16;
    for (let i = 0; i < N + 2; i++) { const a = A * Math.sin(i * .4 - ph) * Math.min(1, .35 + i / 8), up = Math.max(0, 1 - i / 9) ** 1.6 * (1.15 + nod * .4 - crouch * .6 + Math.sin(t * 1.1) * .05) * lift; P[i].set(x, .25 + up, z); sx += x; x -= Math.sin(a) * GAP; z -= Math.cos(a) * GAP; }
    if (leave) P.forEach((p, i) => {                                            // 離開：頭先繞半圈掉頭，後面每一節沿著同一條路跟上
      const r = .42, s = leave - i * GAP, a = Math.min(Math.PI, Math.max(0, s / r)), wave = .1 * Math.sin(i * .55 - ph);
      p.x += (r * (1 - Math.cos(a)) - r * Math.min(1, leave / 1.3) + wave - p.x) * go; p.z += ((s < 0 ? s : s < r * Math.PI ? r * Math.sin(a) : r * Math.PI - s) - p.z) * go; });
    const cx = sx / (N + 2) * (1 - go), cz = 1; for (const p of P) { p.x -= cx; p.z += cz; p.y -= drop(root, p.x * S, p.z * S) / S * uy; }
    const aim = (o, p, q) => { o.position.copy(p); const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z; o.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, 'YXZ'); };
    aim(H, P[0], P[0].clone().multiplyScalar(2).sub(P[1])); H.rotation.x = H.rotation.x * .15 + .12 + crouch * .08; H.rotation.y += Math.sin(t * 1.5) * .1;
    seg.forEach((s, i) => { aim(s.g, P[i + 1], P[i]); s.legs.forEach((l, j) => { const k = ph * 2.4 - i * .75 + j * 2.6, sg = j ? -1 : 1; if (i === N - 1) l.rotation.y = -sg * (.05 + Math.sin(t * 1.3 + j) * .06); else { l.rotation.y = Math.sin(k) * (.1 + w * .3) - sg * .12; l.rotation.z = sg * Math.max(0, sg * Math.cos(k)) * .2 * w; } });
      s.g.updateMatrixWorld(true); plates.setMatrixAt(i, s.g.matrixWorld); s.legs.forEach((l, j) => { if (i < N - 1) rows[j].setMatrixAt(i, l.matrixWorld); else { ends[j].matrix.copy(l.matrixWorld); ends[j].matrixWorldNeedsUpdate = true; } }); });
    flush(plates); rows.forEach(flush);
  } };
}

// ---------- 蜘蛛（跳蛛） ----------
function spider() {
  const root = new THREE.Group(), b = new THREE.Group(), S = 1.85, Y = .44; root.add(b); b.scale.setScalar(S);
  const skin = chitin({ roughness: .85, bump: .3, scale: [7, 7, 7] }), gloss = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .06, clearcoat: 1, clearcoatRoughness: .03 });
  const teal = chitin({ scale: [8, 8, 8], bump: .3, grain: .4, roughness: .27, metalness: .5, clearcoat: .7, clearcoatRoughness: .15, iridescence: .55, iridescenceIOR: 1.6, iridescenceThicknessRange: [100, 270], specularColor: '#ffffff' }), hair = hairMat(.85);
  const WHITE = '#dfe4e2', GREY = '#5f6a6b', DARK = '#1b1a1a', SOFT = '#98a3a3';
  // 頭胸部：又高又方，正面是一張平平的白臉，頭頂深色
  const cara = blob(.47, .37, .55, { p: .78, q: .85, su: 72, sv: 48, fn: (v, n) => { v.x *= 1 - .2 * step(.1, -1, n.z); v.y -= .13 * step(.1, -1, n.z) * step(0, .6, n.y); if (v.z > .4) v.z = .4 + (v.z - .4) * .55; }, col: n => {
    const face = step(.35, .6, n.z), top = step(.52, .68, n.y + .06 * n.z);
    return C(GREY).lerp(C(SOFT), step(.2, -.5, n.y) * .7).lerp(C(WHITE), face * .95).lerp(C(WHITE), step(.3, .5, n.y) * step(.72, .55, n.y) * .7).lerp(C(DARK), top * (1 - .45 * step(-.2, -.8, n.z))).lerp(C('#12100f'), face * step(-.5, -.68, n.y)); } });
  cara.translate(0, .12, .34); const q = cara.attributes.position, faceZ = (x, y) => { let best = 9, z = 0; for (let i = 0; i < q.count; i++) if (q.getZ(i) > .45) { const d = Math.hypot(q.getX(i) - x, q.getY(i) - y); if (d < best) { best = d; z = q.getZ(i); } } return z; };
  // 八隻眼睛：正面兩大兩小，另外四隻小的在頭頂兩側
  const EYES = [[.152, .2, .128], [.355, .255, .066]], eyes = [], rims = [];
  mottle(ao(cara, [[0, .06, -.32, .3, .6], ...EYES.flatMap(([x, y, r]) => [1, -1].map(s => [s * x, y, .86, r * 1.05, .22]))], .4), .1, 9); put(b, cara, skin);
  for (const [x, y, r] of EYES) both(s => { const z = faceZ(x, y) - r * .1; rims.push([blob(r * 1.16, r * 1.16, r * .8, { su: 24, sv: 12 }), '#1a1716', s * x, y, z - r * .1]); eyes.push([blob(r, r, r, { su: 32, sv: 22 }), '#07070f', s * x, y, z + r * .18]); });
  both(s => { for (const [x, y, z, r] of [[.37, .375, .52, .022], [.36, .385, .27, .05]]) eyes.push([blob(r, r, r, { su: 16, sv: 12 }), '#07070f', s * x, y, z]); });
  put(b, merge(rims), skin); put(b, merge(eyes), gloss);
  put(b, merge(EYES.slice(0, 1).flatMap(([x, y, r]) => [1, -1].map(s => [blob(r * .2, r * .2, r * .08, { su: 12, sv: 8 }), '#fff', s * x + r * .3, y + r * .38, faceZ(x, y) + r * .9]))), new THREE.MeshBasicMaterial({ color: '#f4f8ff' }));     // 眼神光
  // 兩層毛：底下是密密的短絨毛，上面疏疏幾根長剛毛，輪廓才柔軟
  const bare = (x, y, z) => EYES.some(([a, c, r]) => z > .5 && Math.hypot(Math.abs(x) - a, y - c) < r * 1.2) || Math.hypot(Math.abs(x) - .36, y - .385, z - .27) < .055 ? 0 : 1;
  pelt(b, [[cara, 15000, .062, { w: .0042, root: .6, tip: .3, keep: bare }], [cara, 3200, .115, { w: .0028, mess: .9, root: .6, tip: .7, vary: .6, keep: (x, y, z) => bare(x, y, z) * (z > .7 ? .55 : 1) }]], hair);
  // 藍綠色金屬光澤的大顎，根部有白毛，毒牙收在下面
  const jaws = new THREE.Group(); jaws.position.set(0, -.12, .76); b.add(jaws);
  const chel = merge([1, -1].flatMap(s => [[blob(.115, .17, .11, { su: 28, sv: 22, fn: (v, n) => { v.x *= 1 - .2 * step(0, -1, n.y); }, col: n => C('#2ba79f').lerp(C('#1c5f86'), step(.1, -.85, n.y)).lerp(C('#48a86a'), step(.3, .95, n.y) * .25) }), null, s * .112, -.04, 0], [tube([[s * .11, -.17, .05], [s * .09, -.225, .07], [s * .03, -.24, .05]], [.03, .022, .006], { n: 10, s: 8 }), '#1a0806']]));
  ao(chel, [[0, .16, 0, .14, .5]], .3); put(jaws, chel, teal); const fringe = blob(.12, .175, .115, { su: 16, sv: 12, col: () => WHITE }); pelt(jaws, [-1, 1].map(s => [fringe.clone().translate(s * .112, -.04, 0), 420, .07, { w: .003, comb: [0, -.9, .2], root: .8, keep: (x, y) => y > .06 ? 1 : 0 }]), hair);
  // 毛茸茸的白色觸肢
  const palps = []; both(s => { const g = new THREE.Group(); g.position.set(s * .26, -.08, .72); b.add(g); const k = ao(limb(mir([[0, 0, 0], [.07, .05, .12], [.07, .02, .24], [.02, -.09, .33], [-.03, -.18, .35]], s), [.07, .078, .082, .085, .06], { s: 12, col: () => C(WHITE) }), [[0, .02, 0, .1, .6]], .4); put(g, k, skin); pelt(g, [[k, 4600, .092, { w: .0038, comb: [0, -.2, .3], root: .68 }], [k, 800, .135, { w: .0024, comb: [0, -.2, .3], mess: .9, root: .8, tip: .6 }]], hair); palps.push(g); });
  // 腹部：蓬蓬的橢圓，灰底、白邊、成對白斑和後面的人字紋
  const ab = new THREE.Group(); ab.position.set(0, .06, -.16); b.add(ab);
  const abd = zblob(.43, .37, .52, { su: 60, sv: 50, fn: (v, n) => { v.y += .04 * step(0, 1, n.y); }, col: n => {
    const ax = Math.abs(n.x), up = step(.1, .5, n.y), spot = Math.max(...[[0, .28, .24], [.3, -.12, .17], [.24, -.5, .14]].map(([x, z, r]) => step(r, r * .6, Math.hypot(ax - x, n.z - z)))), chev = step(.75, .95, Math.sin((n.z * 1.1 - ax * .9) * 21)) * step(.0, -.25, n.z) * step(.42, .3, ax) * .32;
    return C(SOFT).lerp(C(GREY), up * .5).lerp(C(DARK), up * step(.62, .42, ax) * step(.62, .45, n.z) * .85).lerp(C(WHITE), up * Math.max(spot, chev)).lerp(C(WHITE), step(.55, .8, n.z) * step(-.1, .3, n.y) * .8); } });
  abd.translate(0, .03, -.44); mottle(ao(abd, [[0, .05, .2, .26, .7]], .42), .13, 8); put(ab, abd, skin); pelt(ab, [[abd, 18000, .078, { w: .0042, root: .62 }], [abd, 3800, .14, { w: .0028, mess: .9, root: .6, tip: .7, vary: .6 }]], hair);
  // 絲疣：上下兩對，末端帶細毛
  put(ab, bristle(ao(merge([...[1, -1].flatMap(s => [[tube([[s * .05, .0, -.88], [s * .062, -.005, -.97], [s * .068, -.02, -1.045]], [.042, .034, .016], { n: 8, s: 9 }), '#6d716c'], [tube([[s * .04, -.075, -.86], [s * .045, -.095, -.94], [s * .045, -.11, -1.0]], [.038, .03, .014], { n: 8, s: 9 }), '#5b5f5c']]), [tube([[0, .03, .12], [0, .03, -.1]], [.12, .12], { n: 4, s: 10 }), '#4a4a47']]), [], .3), 260, .035, { w: .0022, comb: [0, 0, -.8], root: .8, keep: (x, y, z) => z < -.8 ? 1 : 0 }), skin);
  // 八隻粗短的腳：前腳最壯；灰白相間、腳尖深色，腳底有一撮吸附用的毛刷
  const legC = (k, t) => k > 4 ? C(DARK) : C(k % 2 ? GREY : SOFT).lerp(C(WHITE), step(.35, .1, t) * .7).lerp(C('#4d504e'), step(.75, .98, t) * .6);
  const legs = []; [[.52, .42, .5, .6, .74, 1.3], [.36, .62, .2, .92, .34, 1.05], [.14, .6, -.16, .9, -.34, 1], [-.02, .52, -.44, .72, -.94, 1.08]].forEach(([z, kx, kz, fx, fz, f], i) => both(s => {
    const K = [kx, .26, kz], F = [fx, -Y + .03, fz], J = [[0, 0, 0], [kx * .22, .03, kz * .22], [kx * .82, .27, kz * .82], [kx * 1.08, .22, kz * 1.08], mix(K, F, .56), mix(K, F, .9), [fx * 1.05, F[1], fz * 1.07]], r = [.105, .125, .118, .1, .085, .06, .045].map(v => v * f * .95);
    J[4][1] += .05;
    const g = new THREE.Group(), k = mottle(ao(limb(mir(J, s), r, { s: 12, bow: .06, col: legC }), [[s * -.04, .06, 0, .17, .8]], .42), .12, 11); g.position.set(.3 * s, -.02, z); b.add(g); put(g, k, skin);
    pelt(g, [[k, i ? 6300 : 7300, .066, { w: .0036, comb: [0, -.22, 0], mess: .75, root: .74, tip: .34, vary: .3 }], [k, 700, .125, { w: .0022, comb: [0, -.15, 0], mess: 1, root: .8, tip: .7, vary: .5 }], [k, 7000, .05, { w: .0032, comb: [0, -.7, 0], mess: .7, root: .8, tip: .15, keep: (x, y) => y < F[1] + .05 ? 1 : 0 }]], hair);
    legs.push({ g, s, i, x: s * (fx + .3) * S, z: (z + fz) * S, len: fx * S, ph: (i + (s > 0)) % 2 * Math.PI });
  }));
  return { root, pose(t, { walk, crouch, nod }) {
    const hop = Math.abs(Math.sin(t * 6.5)) * .16 * walk; b.position.y = S * (Y - crouch * .12 + nod * .08 + hop); b.rotation.x = -nod * .2;                                  // 一跳一跳地前進
    for (const l of legs) { const k = t * 13 + l.ph; l.g.rotation.y = Math.sin(k) * .16 * walk; l.g.rotation.z = l.s * (crouch * .13 - Math.min(.62, drop(root, l.x, l.z) / l.len) + Math.max(0, l.s * Math.cos(k)) * .15 * walk + (l.i === 0 ? nod * .7 : 0)); }
    jaws.rotation.x = -nod * .4 + Math.sin(t * 3) * .03; palps.forEach((p, i) => { p.rotation.x = Math.max(0, Math.sin(t * 5 + i * 2.4)) * -.25; }); ab.rotation.x = Math.sin(t * 1.7) * .04; } };
}

// ---------- 大黃蜂（中華大虎頭蜂） ----------
// 翅膀：半透明琥珀色薄膜。一張圖畫顏色與翅脈，另一張紅＝翅脈浮凸、綠＝薄膜厚薄（油膜般的虹彩）
function wingMat() {
  const W = 512, H = 256, cv = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; }, [c, g] = cv(), [c2, f] = cv();
  const veins = (g, col, k) => {
    g.strokeStyle = col; g.lineCap = 'round'; const L = (w, x, y, ...p) => { g.lineWidth = w * k; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < p.length; i += 4) g.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); g.stroke(); };
    L(13, 0, 8, 160, 4, 330, 7); L(4, 330, 6, 440, 4, 508, 90); L(8, 0, 34, 170, 32, 326, 15); g.fillStyle = col; g.beginPath(); g.ellipse(340, 13, 27, 9, .04, 0, 7); g.fill();       // 前緣粗脈、翅痣
    L(6, 0, 52, 90, 76, 182, 112, 240, 128, 300, 130, 380, 134, 452, 150); L(5, 214, 28, 210, 74, 182, 112); L(4.5, 214, 62, 262, 60, 296, 66, 350, 70, 402, 58, 440, 44, 462, 14); L(4, 340, 22, 356, 46, 402, 58);
    L(4, 296, 66, 312, 92, 300, 130); L(4, 350, 68, 368, 98, 352, 133); L(4, 402, 58, 424, 92, 410, 140);
    L(5, 0, 70, 80, 130, 150, 158, 220, 182, 330, 206); L(4, 182, 112, 172, 138, 150, 158); L(4, 300, 130, 294, 160, 262, 187); L(4, 352, 133, 356, 172, 326, 205); L(4.5, 0, 90, 60, 168, 130, 206, 200, 230, 280, 236); L(3.5, 150, 158, 146, 184, 130, 206);
    if (k === 1) { g.strokeStyle = 'rgba(80,40,14,.35)'; for (let i = 0; i < 9; i++) L(1.4, 456 - i * 14, 150 + i * 9, 480 - i * 14, 160 + i * 9, 506 - i * 22, 172 + i * 9); }
  };
  const m = g.createLinearGradient(0, 0, 0, H); m.addColorStop(0, 'rgba(146,78,16,.74)'); m.addColorStop(.2, 'rgba(186,110,30,.44)'); m.addColorStop(.7, 'rgba(204,140,58,.33)'); m.addColorStop(1, 'rgba(196,136,64,.27)'); g.fillStyle = m; g.fillRect(0, 0, W, H);
  const n = g.createLinearGradient(0, 0, W, 0); n.addColorStop(0, 'rgba(120,60,14,.5)'); n.addColorStop(.25, 'rgba(120,60,14,0)'); n.addColorStop(.8, 'rgba(110,70,30,0)'); n.addColorStop(1, 'rgba(110,70,30,.3)'); g.fillStyle = n; g.fillRect(0, 0, W, H); veins(g, 'rgba(66,28,8,.94)', 1);
  f.fillStyle = '#200'; f.fillRect(0, 0, W, H); f.globalCompositeOperation = 'lighter'; for (let i = 0; i < 46; i++) { const x = Math.random() * W, y = Math.random() * H, r = 30 + Math.random() * 90, q = f.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(0,90,0,.8)'); q.addColorStop(1, 'rgba(0,0,0,0)'); f.fillStyle = q; f.fillRect(x - r, y - r, r * 2, r * 2); }
  veins(f, 'rgba(90,0,0,1)', 1.7); veins(f, 'rgba(130,0,0,1)', .8);
  const t = new THREE.CanvasTexture(c), u = new THREE.CanvasTexture(c2); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = u.anisotropy = 4;
  const w = new THREE.MeshPhysicalMaterial({ map: t, bumpMap: u, bumpScale: 1.5, transparent: true, roughness: .24, iridescence: 1, iridescenceIOR: 1.55, iridescenceThicknessRange: [160, 620], iridescenceThicknessMap: u, side: THREE.DoubleSide, forceSinglePass: true });
  // 反光處變得不透明：薄膜轉到迎光的角度會閃一下
  w.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = min(1., diffuseColor.a + dot(totalSpecular, vec3(.33)) * .7);\n#include <opaque_fragment>'); };
  return w;
}
// 翅面：前緣朝前、有弧度和縱向皺摺的網格
function wingGeo(len, w, s) {
  const nu = 30, nv = 10, pos = [], uv = [], idx = [], lead = u => .03 + .1 * Math.sin(Math.PI * Math.min(1, u * .8)) - .17 * step(.72, 1.02, u), trail = u => -w * (.18 + .95 * Math.sin(Math.PI * Math.min(1, .08 + u * .72)) ** .8) * (1 - .62 * step(.7, 1.03, u) ** 1.5);
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv, a = lead(u), b = trail(u), z = a + (b - a) * v; pos.push(s * len * (u - .012 * bell(v, .5, .4) * step(.9, 1, u)), .05 * Math.sin(Math.PI * u) + .035 * Math.sin(Math.PI * v) - .05 * u * u + .008 * Math.sin(v * 26) * step(.03, .2, u) * (1 - u * .5), z); uv.push(u, 1 - v); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; s > 0 ? idx.push(a, b, b + 1, a, b + 1, a + 1) : idx.push(a, b + 1, b, a, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function hornet() {
  const root = new THREE.Group(), b = new THREE.Group(), S = 1.3; root.add(b); b.scale.setScalar(S);
  const skin = chitin({ scale: [9, 9, 9], bump: .26, grain: .6, roughness: .4, glow: .25 }), satin = chitin({ scale: [13, 13, 8], bump: .18, grain: .7, roughness: .38 }), nap = chitin({ scale: [12, 12, 12], bump: .2, roughness: .8 }), legM = chitin({ scale: [9, 9, 9], bump: .24, roughness: .4, glow: .7 });
  const gloss = chitin({ scale: [8, 8, 8], facet: true, bump: .4, grain: .25, roughness: .22, clearcoat: .55, clearcoatRoughness: .12, iridescence: .22, iridescenceIOR: 1.5, iridescenceThicknessRange: [100, 300] }), hair = hairMat(1);
  const O = '#d47e14', D = '#2a150a', B = '#6a3312', GOLD = [.9, .56, .2];
  // 胸部：前胸領、中胸背兩條縱溝、小盾片兩個圓丘；表面密生金色短毛
  const thorax = zblob(.34, .35, .48, { su: 60, sv: 52, fn: (v, n) => { const u = step(0, .6, n.y), z = n.z; v.y += .03 * step(.1, .8, n.y) * step(-.7, .2, z); v.x *= 1 - .15 * step(.4, 1, z); const g = .03 * bell(z, -.42, .07) + .024 * bell(z, -.68, .06) + .018 * bell(z, .55 - .25 * n.y, .05) + .012 * bell(Math.abs(n.x), .3, .05) * step(-.35, -.2, z) * step(.5, .3, z); v.y -= g * u; v.x *= 1 - g * .5; v.y += .016 * bell(z, -.55, .09) * step(.03, .12, Math.abs(n.x)) * u; },
    col: n => C('#4a290f').lerp(C(D), step(-.55, -.75, n.z) + .5 * step(0, -.8, n.y)).lerp(C('#6b3f17'), .7 * step(.1, .9, n.y) * step(-.6, -.3, n.z)).lerp(C('#8a4e18'), step(.55, .75, n.z) * step(-.4, .3, n.y) * .8) });
  const th = mottle(ao(merge([[thorax, null, 0, .1, .1], ...[1, -1].map(s => [blob(.065, .045, .095, { su: 16, sv: 12 }), '#b8661c', s * .27, .31, .2]), [tube([[0, .06, .5], [0, .08, .66]], [.17, .15], { n: 5, s: 18 }), D], [tube([[0, .02, -.3], [0, .03, -.5]], [.1, .075], { n: 6, s: 14 }), D]]), [[0, .06, .8, .25, .6], [0, .02, -.5, .2, .5], [.3, -.2, .1, .14, .5], [-.3, -.2, .1, .14, .5]], .4), .14, 7);
  put(b, th, nap);
  const hinge = (x, y, z) => Math.hypot(Math.abs(x) - .27, y - .31, z - .2) < .075 || z > .6 || z < -.33 ? 0 : 1 - .45 * step(0, -.33, z);
  pelt(b, [[th, 25000, .042, { w: .0029, comb: [0, .05, -.6], mess: .7, root: .8, tip: .62, hue: GOLD, vary: .3, keep: hinge }], [th, 2600, .08, { w: .0018, comb: [0, .1, -.4], mess: 1, root: 1, tip: .9, hue: [.95, .62, .25], keep: hinge }]], hair);
  // 腹部：六節疊瓦，深褐底、橘黃橫帶，末節全黃，表面有絲緞般的短毛
  const ab = new THREE.Group(); ab.position.set(0, .03, -.42); b.add(ab);
  const R = curve1([[0, .05], [.025, .17], [.08, .285], [.18, .365], [.34, .4], [.5, .392], [.66, .345], [.8, .258], [.91, .15], [.97, .075], [1, .02]]), dip = s => -.02 - .15 * step(.45, 1.05, s);
  const belly = tergum([0, .2, .4, .58, .74, .87, 1], 1.46, R, { su: 72, lip: .02, y: dip, col: (i, t, x, q) => { const f = t + .05 * Math.cos(x * 6) - .05 + .012 * n3(x * 9, i, q * 9), y = C('#e59a24').lerp(C('#c96f12'), step(.4, -.8, q) * .6); return i === 5 ? y : C('#2a130a').lerp(y, i ? step(.4, .5, f) : step(.62, .72, f)).lerp(C('#4a200c'), step(.9, .97, t) * .85).multiplyScalar(1 - .5 * step(.1, 0, t)); } });
  put(ab, bristle(mottle(ao(merge([[belly, null, 0, 0, 0], [tube([[0, -.165, -1.42], [0, -.19, -1.54], [0, -.23, -1.63]], [.028, .014, .002], { n: 8, s: 8 }), D]]), [[0, .05, .12, .22, .7]], .42), .1, 6), 2600, .045, { w: .0015, comb: [0, 0, -1.1], root: 1, tip: .5, hue: GOLD }), satin);
  // 頭：很大、橘黃色；盾形唇基、額溝、觸角窩，頰部寬
  const h = new THREE.Group(); h.position.set(0, .06, .76); b.add(h); const hp = [], he = [];
  // 唇基：上寬下窄的盾形，只微微隆起，四周一圈淺溝；shield <1 在盾內
  const shield = v => { const y = v.y + .15, w = .2 - .07 * step(0, -.16, y); return Math.max(Math.abs(v.x) / w, y > 0 ? y / (.105 - .028 * bell(v.x, 0, .05)) : -y / .165) * .6 + Math.hypot(v.x / w, y / (y > 0 ? .125 : .18)) * .4; }, sock = v => Math.hypot(Math.abs(v.x) - .078, v.y - .055);
  hp.push([zblob(.4, .36, .23, { p: .9, q: .75, su: 84, sv: 60, fn: (v, n) => {
    v.x *= 1 - .3 * step(.1, -1, n.y); const f = step(.1, .55, n.z), r = shield(v), k = sock(v);
    v.z += f * (.012 * step(1.08, .8, r) - .011 * bell(r, 1.08, .08) - .018 * bell(k, 0, .036) + .009 * bell(k, .055, .02) - .012 * bell(v.x, 0, .016) * step(-.03, .03, v.y) * step(.26, .16, v.y) + .006 * bell(Math.abs(v.x), .03, .02) * step(-.03, .03, v.y) * step(.2, .1, v.y)); },
    col: (n, v) => { const f = step(0, .4, n.z), r = shield(v), k = sock(v); return C(O).lerp(C('#e39a2e'), step(1.05, .9, r) * f * .5).lerp(C('#a4540f'), step(-.1, -.8, n.z) * .6).lerp(C('#6a3009'), f * (.5 * bell(r, 1.08, .07) + .75 * bell(k, 0, .04) + .35 * bell(v.x, 0, .014) * step(-.02, .04, v.y) + .55 * step(1.3, 1.6, -v.y / .235) + .5 * step(-.27, -.33, v.y))).lerp(C('#4a2008'), step(.12, .06, Math.hypot(v.x * .9, v.y - .29)) * .8); } }), null]);
  both(s => {
    // 複眼：腎形，內側在觸角旁凹進去；三個單眼排成小三角
    he.push([blob(.1, .235, .14, { su: 48, sv: 40, fn: (v, n) => { v.x += s * .035 * n.y; v.x -= s * .05 * step(0, 1, n.z); v.z -= .05 * n.y; v.x += s * .03 * bell(n.y, .12, .2) * step(.2, -.9, s * n.x); }, col: n => C('#35150b').lerp(C('#120604'), step(.1, .9, n.z) * .6).lerp(C('#5a2a12'), step(.3, -.8, n.y) * .5) }), null, s * .305, .07, .085], [blob(.024, .024, .02, { su: 12, sv: 9 }), '#1a0a06', s * .055, .26, .14]);
    hp.push([limb(mir([[.075, .055, .19], [.095, .1, .22], [.17, .27, .34]], s), [.036, .032, .031], { s: 10, col: () => '#c87a1a' }), null]);
    const cv = new THREE.CatmullRomCurve3(mir([[.17, .27, .34], [.3, .3, .47], [.45, .2, .6], [.55, .04, .68]], s).map(p => new THREE.Vector3(...p))), A = cv.getPoints(11).map(p => p.toArray());
    hp.push([limb(A, A.map((_, i) => .0315 - i * .0009 - (i === 11 ? .01 : 0)), { s: 10, slim: 0, col: k => C('#6e3512').lerp(C('#3a1a0a'), k / 11).lerp(C('#b0651e'), k < 1 ? .5 : 0) }), null]);
    // 大顎：粗壯，末端黑色有齒
    const jc = t => C('#cf7a16').lerp(C('#8a430e'), .5 * step(.15, 0, t) + .35 * bell(t, .42, .07)).lerp(C('#1a0a05'), step(.48, .7, t));
    hp.push([tube(mir([[.22, -.2, .06], [.205, -.32, .15], [.11, -.405, .21], [.012, -.43, .23]], s), [.088, .098, .08, .02], { n: 22, s: 14, flat: .6, col: jc }), null]);
    for (const [x, y, z, a, c] of [[.145, -.355, .2, .095, -.325], [.1, -.375, .215, .055, -.342], [.06, -.392, .225, .022, -.362]]) hp.push([tube([[s * x, y, z], [s * a, c, z + .012]], [.028, .004], { n: 4, s: 7, flat: .7 }), '#160804']);
  });
  he.push([blob(.024, .024, .02, { su: 12, sv: 9 }), '#1a0a06', 0, .22, .175]);
  const skull = mottle(ao(merge(hp), [[.31, .07, .09, .15, .45], [-.31, .07, .09, .15, .45], [0, .02, -.2, .2, .7], [.15, -.33, .16, .1, .45], [-.15, -.33, .16, .1, .45]], .3), .09, 8); put(h, skull, skin); put(h, ao(merge(he), [], .15), gloss);
  pelt(h, [[skull, 5200, .05, { w: .0018, comb: [0, .2, .1], mess: .9, root: .9, tip: 1, hue: GOLD, vary: .4, keep: (x, y, z) => Math.abs(x) > .44 || z > .3 || y < -.24 ? 0 : z < .02 ? 1.15 : y > .16 ? .9 : .38 }]], hair);
  // 六隻腳：深褐色，脛節以下帶橘黃；跗節一節一節、末端雙爪
  const legC = k => [D, '#43200f', '#b06a1e', '#c0801f', '#b07420', '#a0661e', '#8a4c18'][k], legs = [];
  [[.32, [[.08, -.08, .03], [.3, .02, .2], [.42, -.34, .3], [.46, -.56, .4], [.48, -.62, .5]]], [.08, [[.1, -.08, 0], [.42, .06, .02], [.62, -.32, -.02], [.72, -.56, 0], [.8, -.62, .04]]], [-.16, [[.1, -.06, -.04], [.38, .12, -.3], [.58, -.26, -.62], [.68, -.56, -.8], [.72, -.62, -.92]]]].forEach(([z, p], i) => both(s => {
    const g = new THREE.Group(), e = p[4], d = [e[0] - p[3][0], 0, e[2] - p[3][2]], l = Math.hypot(d[0], d[2]), u = [d[0] / l, d[2] / l]; g.position.set(.18 * s, -.13, z); b.add(g);
    const claws = [1, -1].map(q => [tube(mir([[e[0] - u[0] * .01, e[1], e[2] - u[1] * .01], [e[0] + u[0] * .03 + u[1] * q * .022, e[1] + .012, e[2] + u[1] * .03 - u[0] * q * .022], [e[0] + u[0] * .055 + u[1] * q * .03, e[1] - .012, e[2] + u[1] * .055 - u[0] * q * .03]], s), [.011, .009, .002], { n: 5, s: 5 }), '#1c0b05']);
    const k = ao(merge([[limb(mir([[0, 0, 0], p[0], p[1], p[2], p[3], mix(p[3], e, .4), mix(p[3], e, .72), e], s), [.075, .062, .055, .042, .026, .023, .022, .02], { s: 11, bow: .03, col: legC, slim: 4 }), null], [tube(mir([p[2], mix(p[2], [p[3][0] + .03, p[3][1], p[3][2] + .04], .3)], s), [.014, .003], { n: 3, s: 5 }), '#7a3c12'], ...claws]), [[0, .06, 0, .13, .8]], .3);
    put(g, bristle(k, 520, .036, { w: .0015, comb: [0, -.8, 0], root: 1, tip: 1, hue: GOLD }), legM); legs.push({ g, s, i, ph: (i + (s > 0)) % 2 * Math.PI });
  }));
  const wm = wingMat(), wings = [];
  both(s => [[1.75, .44, 0], [1.15, .32, .2]].forEach(([len, w, back]) => { const g = new THREE.Group(); g.position.set(s * .24, .36, .2 - back); b.add(g); put(g, wingGeo(len, w, s), wm).castShadow = false; wings.push({ g, s, back }); }));
  return { root, pose(t, { walk, crouch, nod }) { const fly = 1 - crouch * .85; b.position.y = S * .76 + fly * (.22 + Math.sin(t * 3) * .05) + nod * .35; b.rotation.x = -.1 + walk * .3 - nod * .45 + crouch * .1; ab.rotation.x = -.05 - nod * .5 + Math.sin(t * 2.5) * .05; h.rotation.x = Math.sin(t * 1.9) * .08; h.rotation.y = Math.sin(t * 1.1) * .15; for (const w of wings) w.g.rotation.set(.12, w.s * (.4 + w.back * .6), w.s * (.2 + Math.sin(t * 90 + w.back) * .42 * Math.max(.12, fly))); legs.forEach(l => { l.g.rotation.x = fly * (.15 + l.i * .12); l.g.rotation.z = -l.s * fly * .22 + Math.sin(t * 2 + l.ph) * .03; }); } };
}

// ---------- 魔花螳螂 ----------
// 葉片狀的構造：沿 +Y 長出、正面朝 +Z，中間有肋、邊緣薄。wl / wr 左右寬度(u)，col(u, v, 正面?)
function frond(L, wl, wr, { t = () => .03, rib = .05, bend = () => 0, col, nu = 34, ns = 22 }) {
  const pos = [], cols = [], idx = [];
  for (let i = 0; i <= nu; i++) { const u = i / nu, k = i === 0 || i === nu ? .25 : 1; for (let j = 0; j < ns; j++) {
    const a = Math.PI * 2 * j / ns, v = spow(Math.cos(a), .8), x = v * (v > 0 ? wr(u) : wl(u)) * k, f = Math.sin(a) > 0, c = C(col(u, v, f));
    pos.push(x, u * L, Math.sin(a) * (.009 + t(u) * bell(x, 0, rib)) * k + bend(u, x)); cols.push(c.r, c.g, c.b);
  } if (i) for (let j = 0; j < ns; j++) { const p = (i - 1) * ns + j, q = (i - 1) * ns + (j + 1) % ns; idx.push(p, q, q + ns, p, q + ns, p + ns); } }
  for (let j = 1; j < ns - 1; j++) { const e = nu * ns; idx.push(0, j + 1, j, e, e + j, e + j + 1); }
  return make(pos, cols, idx);
}
function mantis() {
  const root = new THREE.Group(), b = new THREE.Group(), S = 1.3, FWD = .3; root.add(b); b.scale.setScalar(S); b.position.z = FWD;
  const petal = chitin({ scale: [6, 6, 6], bump: .07, grain: .6, roughness: .46, glow: 1, side: THREE.DoubleSide }), skin = chitin({ scale: [10, 10, 10], bump: .2, grain: .6, roughness: .52, glow: .5 }), gloss = chitin({ scale: [9, 9, 9], facet: true, bump: .25, grain: .2, roughness: .2, clearcoat: .6, clearcoatRoughness: .12 });
  const CREAM = '#e2d6b4', GREEN = '#a9b67c', BROWN = '#7d5a38', WHITE = '#f3ead8', PINK = '#dc6f86', RED = '#a80f33', NIGHT = '#130a1f', BLUE = '#2a3f9c';
  // 葉脈：從中肋斜斜往外的細線
  const vein = (u, v, n = 9) => bell(((u * n - Math.abs(v) * 1.6) % 1 + 1) % 1, .5, .07) * step(.04, .2, Math.abs(v)) + .6 * bell(v, 0, .05);
  const bark = (u, v, k = 1) => C(CREAM).lerp(C(GREEN), .5 + .4 * n3(u * 5, v * 2, k)).lerp(C(BROWN), .55 * step(.25, .7, n3(u * 7, v * 4, k + 4)) + .35 * step(.75, 1, Math.abs(v)) + .3 * vein(u, v));
  // 前胸：細長的脖子，上段左右展開成葉片狀的盾
  const th = new THREE.Group(); th.position.set(0, 1.12, .05); b.add(th);
  const NL = 1.42, wide = u => .075 + .06 * step(.2, 0, u) + .43 * step(.36, .66, u) * step(1.02, .68, u) * (1 - .1 * Math.sin(u * 60) ** 2), face = (u, v) => { const a = Math.abs(v), e = a + .07 * n3(u * 9, v * 3, 2);
    return C(NIGHT).lerp(C(BLUE), .35 * bell(e, .24, .08)).lerp(C(RED), step(.24, .4, e)).lerp(C(PINK), step(.55, .74, e) * .8).lerp(C(WHITE), step(.76, .88, e)).lerp(C(GREEN), step(.92, 1, e) * .8).lerp(C('#4a0a1c'), .35 * vein(u, v)).lerp(C(CREAM), step(.46, .3, u)); };
  put(th, ao(mottle(merge([
    [frond(NL, wide, wide, { t: u => .085 - .02 * u, rib: .085, nu: 84, ns: 56, bend: (u, x) => .5 * x * x - .03 * Math.sin(u * 3), col: (u, v, f) => f ? face(u, v) : bark(u, v, 1) }), null],
    ...[1, -1].flatMap(s => Array.from({ length: 8 }, (_, i) => { const u = .08 + i * .045; return [tube([[s * .08, u * NL, .01], [s * .115, u * NL + .012, .012]], [.014, .002], { n: 2, s: 5 }), BROWN]; }))]), .1, 5), [[0, 1.3, .2, .16, .6]], .12), petal);
  // 頭：倒三角臉、尖尖的頭冠、往兩旁突出的錐形複眼
  const h = new THREE.Group(); h.position.set(0, NL + .02, .05); th.add(h); const hp = [], he = [];
  hp.push([zblob(.21, .2, .115, { p: .9, su: 56, sv: 40, fn: (v, n) => { v.x *= 1 - .62 * step(.25, -1, n.y); v.y -= .05 * step(0, -1, n.y); v.z += .022 * bell(v.x, 0, .05) * step(0, .6, n.z) * step(-.1, .1, v.y) - .012 * bell(v.y, -.04, .015) * step(.3, .8, n.z); },
    col: (n, v) => C(CREAM).lerp(C(GREEN), .35 + .3 * n3(v.x * 9, v.y * 9, 3)).lerp(C(BROWN), .5 * step(.1, .6, n3(v.x * 14, v.y * 14, 8)) + .5 * bell(v.x, 0, .012) * step(0, .1, v.y) + .7 * bell(v.y, -.04, .014) + .6 * step(-.16, -.24, v.y) + .4 * bell(Math.abs(v.x), .1, .02) * step(-.05, .1, v.y)).lerp(C(PINK), .35 * step(.4, .9, n.z) * step(0, -.1, v.y)) }), null]);
  hp.push([tube([[0, .1, -.02], [0, .24, -.045], [0, .38, -.03], [0, .53, .03]], [.115, .07, .042, .006], { n: 26, s: 16, flat: .8, col: t => C(CREAM).lerp(C(GREEN), .35).lerp(C(BROWN), .25 + .5 * t * (.6 + .4 * Math.sin(t * 34))) }), null]);
  both(s => {
    he.push([blob(.12, .15, .1, { su: 48, sv: 40, fn: (v, n) => { const k = Math.max(0, s * n.x); v.y *= 1 - .45 * k * k; v.z *= 1 - .4 * k * k; v.x += s * .09 * k * k; v.y += s * v.x * .75; }, col: n => C('#c9bb92').lerp(C('#6d4c3c'), .65 * step(.1, .8, Math.sin(n.y * 15 + n.x * s * 7 + n3(n.x * 4, n.y * 4, 2)))).lerp(C('#120a0d'), bell(Math.hypot(n.x * s - .3, n.y + .05, n.z - .9), 0, .1) + .45 * step(.4, 1, -n.y)) }), null, s * .2, .055, .02]);
    hp.push([frond(.15, u => .035 * Math.sin(Math.PI * u) + .006, u => .05 * Math.sin(Math.PI * u) + .006, { t: () => .008, nu: 8, ns: 10, col: (u, v) => bark(u, v, 6) }).rotateZ(-s * .5), null, s * .075, .15, -.02]);
    const cv = new THREE.CatmullRomCurve3(mir([[.05, .1, .1], [.1, .3, .17], [.24, .55, .16], [.42, .74, .1]], s).map(p => new THREE.Vector3(...p))), A = cv.getPoints(16).map(p => p.toArray());
    hp.push([limb(A, A.map((_, i) => .015 - i * .0007), { s: 6, slim: 0, col: k => C(BROWN).lerp(C('#2c1a12'), k / 16) }), null], [limb(mir([[.03, -.2, .06], [.05, -.25, .08], [.045, -.295, .085]], s), [.012, .011, .006], { s: 6, slim: 0, col: () => '#a88a62' }), null], [blob(.018, .018, .016, { su: 8, sv: 6 }), '#d8a050', s * .035, .1, .108]);
  });
  put(h, ao(merge(hp), [[.24, .06, .03, .12, .4], [-.24, .06, .03, .12, .4]], .25), skin); put(h, ao(merge(he), [], .12), gloss);
  // 前腳：基節和腿節都長成花瓣；內側紅、白、藍紫，張開來嚇退敵人；邊緣一排利刺
  const arms = [], CL = .86, FL = 1.06, TL = .74;
  const inner = (u, v, k) => { const e = u + .1 * n3(u * 5, v * 3.2, k) + .045 * n3(u * 17, v * 11, k + 3) + (k === 1 ? .16 : -.2) * v * v, spot = step(.3, .5, n3(u * 13, v * 8, k + 7)); return k === 1
    ? C(NIGHT).lerp(C('#4a2f8f'), .6 * bell(e, .3, .06)).lerp(C(WHITE), step(.35, .39, e)).lerp(C(PINK), step(.42, .56, e)).lerp(C(RED), step(.5, .72, e)).lerp(C('#5a0820'), .6 * spot * step(.55, .7, e))
    : C(RED).lerp(C(PINK), step(.08, .22, e)).lerp(C(WHITE), step(.18, .34, e)).lerp(C(PINK), .5 * spot * step(.3, .2, e)).lerp(C('#4a2f8f'), .9 * step(.36, .4, e)).lerp(C(NIGHT), step(.39, .45, e)).lerp(C(BLUE), .55 * bell(e, .5, .04)).lerp(C(WHITE), step(.57, .6, e)).lerp(C(PINK), step(.64, .74, e)).lerp(C(RED), step(.7, .88, e)); };
  const petalCol = (k, out) => (u, v, f) => { if (!f) return bark(u, v, 2 + k); const a = v * out; return inner(u, v, k).lerp(C('#30081a'), .4 * vein(u, v, 11)).lerp(C(WHITE), step(.72, .84, a) * .9).lerp(C(GREEN), step(.88, 1, a) * .75); };
  both(s => {
    const lobe = (n, w, a, p) => u => (n + w * Math.sin(Math.PI * Math.min(1, u ** a)) ** p) * (1 - .06 * Math.sin(u * 40) ** 2), pick2 = (o, i) => s > 0 ? [i, o] : [o, i];
    const spikes = (L, n, x0, len, c) => Array.from({ length: n }, (_, i) => { const u = .14 + .78 * i / (n - 1), l = len * (i % 2 ? .6 : 1); return [tube([[-s * x0(u) * .85, u * L, .01], [-s * (x0(u) + l * .5), u * L + l * .22, .03], [-s * (x0(u) + l), u * L + l * .55, .035]], [.02, .013, .002], { n: 4, s: 6 }), c]; });
    const cx = new THREE.Group(), fe = new THREE.Group(), ti = new THREE.Group(); cx.position.set(s * .13, .82, .09); fe.position.y = CL; ti.position.set(0, FL, .03); th.add(cx); cx.add(fe); fe.add(ti);
    const ci = lobe(.05, .05, 1, 1), co = lobe(.07, .34, 1.4, .75), fi = lobe(.055, .07, .8, 1), fo = lobe(.07, .46, .72, .7);
    put(cx, ao(merge([[frond(CL, ...pick2(co, ci), { t: () => .055, rib: .06, nu: 80, ns: 56, bend: (u, x) => .22 * x * x, col: petalCol(1, s) }), null], ...spikes(CL, 7, ci, .06, '#3a1420'), [blob(.075, .07, .06, { su: 14, sv: 10 }), '#5a3a2a', 0, CL, 0]]), [], .1), petal);
    put(fe, ao(merge([[frond(FL, ...pick2(fo, fi), { t: u => .07 - .03 * u, rib: .07, nu: 96, ns: 60, bend: (u, x) => .3 * x * x, col: petalCol(2, s) }), null], ...spikes(FL, 13, fi, .13, '#1a0c12')]), [], .1), petal);
    // 脛節：鐮刀，內側細密的刺，末端一根大鉤；跗節細細長長
    const bow = u => -s * .1 * Math.sin(Math.PI * u), row = Array.from({ length: 12 }, (_, i) => { const u = .15 + i * .065; return [tube([[bow(u) + s * .02, u * TL, 0], [bow(u) + s * .085, u * TL + .045, .01]], [.013, .002], { n: 2, s: 5 }), '#1a0c12']; });
    put(ti, ao(merge([[tube([0, .2, .4, .6, .8, 1].map(u => [bow(u), u * TL, 0]), [.045, .05, .046, .04, .035, .026], { n: 20, s: 10, col: t => C(CREAM).lerp(C(BROWN), .5 * step(.3, .9, Math.sin(t * 21))).lerp(C(RED), .35 * step(.7, 1, t)) }), null], ...row,
      [tube([[0, TL * .97, 0], [s * .05, TL + .1, .01], [s * .13, TL + .12, .02]], [.03, .02, .003], { n: 8, s: 7 }), '#1a0c12'], [limb([[-s * .01, TL * .93, .0], [-s * .09, TL + .1, .02], [-s * .13, TL + .22, .03], [-s * .13, TL + .34, .04], [-s * .1, TL + .43, .05]], [.016, .014, .012, .011, .005], { s: 6, slim: 0, col: () => BROWN }), null]]), [], .15), skin);
    arms.push({ s, cx, fe, ti });
  });
  // 中後胸與腹部：兩側有小葉片，腹部末端往上翹
  const ab = new THREE.Group(); ab.position.set(0, 1.1, -.18); b.add(ab); put(b, ao(mottle(merge([[zblob(.17, .17, .36, { su: 32, sv: 26, col: (n) => C(CREAM).lerp(C(GREEN), .5).lerp(C(BROWN), .5 * step(0, -.8, n.y)) }), null, 0, 1.1, -.12]]), .2, 7), [], .35), skin);
  const Ra = curve1([[0, .12], [.1, .19], [.35, .27], [.6, .27], [.82, .19], [1, .06]]), lift = s => .12 * s + .24 * s * s;
  put(ab, ao(mottle(merge([[tergum([0, .15, .3, .45, .6, .74, .87, 1], 1.55, Ra, { su: 40, lip: .02, sy: .8, y: lift, col: (i, t, x, q) => C(CREAM).lerp(C(GREEN), .3 + .4 * (i % 2)).lerp(C(BROWN), .6 * step(.7, 1, t) + .35 * step(.2, -.6, q)).lerp(C(PINK), .3 * step(.5, 1, Math.abs(x)) * step(.1, -.3, q)) }), null],
    ...[1, -1].flatMap(s => [.25, .4, .54, .68, .81].map((u, i) => [frond(.24 - i * .02, k => .07 * Math.sin(Math.PI * k ** .7) + .01, k => .07 * Math.sin(Math.PI * k ** .7) + .01, { t: () => .01, nu: 10, ns: 10, col: (k, v) => bark(k, v, 9 + i) }).rotateZ(-s * 1.9).rotateY(s * .35), null, s * Ra(u) * .85, lift(u) - .08, -u * 1.55]))]), .12, 6), [], .35), skin);
  // 翅膀：前翅像淺綠色的葉子，威嚇時往上張開，露出後面的紅褐色後翅
  const wings = [];
  both(s => [[1.95, .1, .43, 0], [1.6, .12, .62, 1]].forEach(([L, wi, wo, back]) => {
    const g = new THREE.Group(); g.position.set(s * .1, 1.24 - back * .02, -.12); b.add(g); const W = (w, a) => u => w * Math.sin(Math.PI * Math.min(1, .06 + .94 * u) ** a) ** .7 + .008, o = W(wo, back ? .8 : .72), i = W(wi, .8), col = back
      ? (u, v) => C('#d9b79a').lerp(C('#b05a62'), .7 * step(.55, .05, u)).lerp(C(CREAM), .6 * step(.4, 1, u)).lerp(C('#6a3a35'), .5 * vein(u, v, 19))
      : (u, v, f) => C(WHITE).lerp(C('#c2cf98'), .55 + .3 * n3(u * 4, v * 2, 5)).lerp(C('#6f8a4a'), .75 * vein(u, v, 16)).lerp(C('#8d6a45'), .5 * step(.86, 1, Math.abs(v)) + .35 * step(.88, 1, u)).lerp(C(NIGHT), .8 * bell(Math.hypot((u - .52) * 2.4, v * s - .3), 0, .13)).multiplyScalar(f ? 1 : .85);
    const m = put(g, frond(L, ...(s > 0 ? [i, o] : [o, i]), { t: () => .008, rib: .04, nu: 90, ns: 44, bend: (u, x) => -.35 * x * x + .05 * Math.sin(u * 3), col }).rotateX(-Math.PI / 2), petal); m.castShadow = !back; wings.push({ g, s, back });
  }));
  // 四隻走路的腳：細長、腿節末端有小葉片；腳尖順著圓木低下去
  const legs = [], leaf1 = u => (.1 * Math.sin(Math.PI * u ** .8) ** .8 + .004) * (1 - .15 * Math.sin(u * 14) ** 2);
  [[.04, [[.3, .28, .3], [.72, -.42, .52], [.86, -1.06, .66], [.94, -1.1, .78]]], [-.26, [[.34, .3, -.34], [.74, -.4, -.78], [.84, -1.06, -1.12], [.88, -1.1, -1.26]]]].forEach(([z, p], i) => both(s => {
    const g = new THREE.Group(); g.position.set(s * .1, 1.06, z); b.add(g); const q = p.map(([x, y, w]) => { const f = (x + .1) * S; return [x, y - (y < -1 ? (2.7 - Math.sqrt(7.29 - f * f)) / S - .04 : 0), w]; });
    const lf = frond(.36, leaf1, leaf1, { t: () => .008, nu: 18, ns: 12, col: (u, v) => bark(u, v, 20 + i) }), d = new THREE.Vector3(...mir([q[1]], s)[0]).sub(new THREE.Vector3(...mir([q[0]], s)[0])).normalize(); lf.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d)); const at = mix(mir([q[0]], s)[0], mir([q[1]], s)[0], .58);
    put(g, ao(merge([[limb(mir([[0, 0, 0], q[0], q[1], q[2], mix(q[2], q[3], .5), q[3]], s), [.07, .054, .04, .028, .022, .007], { s: 9, bow: .025, slim: 3, col: (k, t) => C(CREAM).lerp(C(GREEN), .4).lerp(C(BROWN), .85 * step(-.1, .7, Math.sin(t * 13 + k * 2)) + (k > 2 ? .3 : 0)) }), null], [lf, null, ...at]]), [], .25), skin); legs.push({ g, s, i, ph: (i + (s > 0)) % 2 * Math.PI });
  }));
  // 三種前腳姿勢：張開威嚇、收在胸前、往前揮抓 → [基節前後, 基節外張, 腿節前後, 腿節外張, 脛節收合]
  const SHOW = [.05, -1.12, 0, .84, 2.55], FOLD = [1.95, -.3, -2.2, .1, 2.75], GRAB = [1.35, -.42, .15, .5, 1.15], A = [0, 0, 0, 0, 0]; let last = 0, sh = 1, gr = 0, w = 0;
  return { root, pose(t, { walk, crouch, nod, leave = 0 }) {
    const dt = Math.min(.05, Math.max(0, t - last)), e = Math.abs(t - last) > 1 ? 1 : Math.min(1, dt * 11); last = t; w += (walk - w) * e;
    gr += (Math.min(1, Math.max(0, nod * 1.8 - .75, (crouch - .8) * 4)) - gr) * Math.min(1, e * 2); sh += ((leave ? 0 : 1 - step(.25, .7, crouch)) - sh) * e;                          // 前揮要快，張開慢一點
    const wide2 = Math.max(0, -nod), sway = Math.sin(t * 1.35);
    b.position.y = -S * (.2 * step(.3, 1, crouch)) + Math.sin(t * 2.1) * .015; th.rotation.set(.42 + gr * .5 + .25 * step(.4, 1, crouch) - wide2 * .38 + w * .12 + Math.sin(t * 1.9) * .02, sway * .07, sway * .06); h.rotation.set(-.3 - gr * .35 + wide2 * .3, Math.sin(t * .8) * .22 * (1 - gr), -sway * .12);
    for (const a of arms) { for (let i = 0; i < 5; i++) A[i] = (FOLD[i] + (SHOW[i] - FOLD[i]) * sh) * (1 - gr) + GRAB[i] * gr; const q = Math.sin(t * 2.3 + a.s) * .035;
      a.cx.rotation.set(A[0] + q, 0, a.s * (A[1] - wide2 * .18 + q)); a.fe.rotation.set(A[2], 0, a.s * (A[3] + q + wide2 * .1)); a.ti.rotation.z = a.s * (A[4] + q); }
    const o = (.25 + sh * .75) * (1 - gr * .35) + wide2 * .15, fl = Math.min(1, leave), beat = Math.sin(t * 34); for (const g of wings) g.g.rotation.set(mix1(o * (.78 + g.back * .02) + .06 + Math.sin(t * 2.7) * .02 * o, .12, fl), -g.s * mix1(o * (.55 + g.back * .3), 1.3 - g.back * .3, fl), g.s * mix1(o * .25, .3 + beat * .75, fl), leave ? 'ZYX' : 'XYZ');       // 飛的時候以身體為軸上下拍
    ab.rotation.x = -.05 + sh * .16 + Math.sin(t * 1.7) * .03; legs.forEach(l => { const k = t * 9 + l.ph; l.g.rotation.set(Math.sin(k) * .16 * w, 0, l.s * Math.max(0, Math.cos(k)) * .12 * w + l.s * .1 * step(.3, 1, crouch)); });
  } };
}

const mix1 = (a, b, t) => a + (b - a) * t;
const MAKE = { ants, spider, centipede, mantis, hornet };
export function makeFoe(id) { const { root, pose } = MAKE[id](); root.userData = { id, pose }; pose(0, { walk: 0, crouch: 0, nod: 0 }); return root; }
export const poseFoe = (o, t, { walk = 0, crouch = 0, nod = 0, leave = 0 } = {}) => o.userData.pose(t, { walk, crouch, nod, leave });
