// 反派：螞蟻大軍、蜘蛛、蜈蚣、大黃蜂。同樣頭朝 +Z、腳底 y=0。
import * as THREE from './vendor/three.module.min.js';
import { blob, tube, shell } from './beetles.js';
const put = (p, g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const both = f => { f(1); f(-1); };
const mir = (pts, s) => pts.map(([x, y, z]) => [x * s, y, z]);
const C = c => new THREE.Color(c), BLACK = '#0a0605';
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// 極點朝前後的橢球：環紋沿著身體走，花紋才會俐落，背上也不會有極點的星狀皺摺
const zblob = (rx, ry, rz, { fn, col, ...o } = {}) => blob(rx, rz, ry, { ...o, fn: (v, n) => { v.set(v.x, -v.z, v.y); n.set(n.x, -n.z, n.y); fn && fn(v, n); }, col });
// 把多個零件烘成一個網格（各自上色），手機才跑得動。items: [幾何, 顏色|null(保留頂點色), x, y, z]
function merge(items) {
  const pos = [], nor = [], uv = [], cols = [], idx = [];
  for (const [g, color, x = 0, y = 0, z = 0] of items) {
    const base = pos.length / 3, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, k = g.attributes.color, c = color && C(color);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u.getX(i), u.getY(i));
      c ? cols.push(c.r, c.g, c.b) : cols.push(k.getX(i), k.getY(i), k.getZ(i));
    }
    for (const i of g.index.array) idx.push(i + base);
  }
  const g = new THREE.BufferGeometry(), set = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  set('position', pos, 3); set('normal', nor, 3); set('uv', uv, 2); set('color', cols, 3); g.setIndex(idx); return g;
}
// 有關節的節肢：每一節中段略粗、關節收細。r 是每個關節的半徑，col(第幾節, 節內位置)
const RING = [[-.03, .3], [0, .84], [.1, .96], [.4, 1.05], [.75, 1.03], [.95, 1], [1.02, .72], [1.05, .25]];
function limb(J, r, { s = 8, bow = 0, col = () => '#fff' } = {}) {
  const pos = [], uv = [], cols = [], idx = [], P = J.map(p => new THREE.Vector3(...p)), side = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3(), w = new THREE.Vector3();
  for (let k = 0; k < P.length - 1; k++) {
    d.subVectors(P[k + 1], P[k]); const len = d.length(); d.normalize();
    side.crossVectors(Math.abs(d.y) > .95 ? w.set(0, 0, 1) : w.set(0, 1, 0), d).normalize(); up.crossVectors(d, side);
    const base = pos.length / 3;
    RING.forEach(([t, f], i) => {
      const R = (r[k] + (r[k + 1] - r[k]) * Math.min(1, Math.max(0, t))) * f, c = C(col(k, t)), b = Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * bow * len;
      for (let j = 0; j < s; j++) { const a = Math.PI * 2 * j / s; w.copy(P[k]).addScaledVector(d, t * len).addScaledVector(side, Math.cos(a) * R).addScaledVector(up, Math.sin(a) * R + b); pos.push(w.x, w.y, w.z); uv.push(t * len * 2, j / s * .4); cols.push(c.r, c.g, c.b); }
      if (i) for (let j = 0; j < s; j++) { const a = base + (i - 1) * s + j, q = base + (i - 1) * s + (j + 1) % s; idx.push(a, q, q + s, a, q + s, a + s); }
    });
    for (let j = 1; j < s - 1; j++) { const e = base + (RING.length - 1) * s; idx.push(base, base + j + 1, base + j, e, e + j, e + j + 1); }
  }
  const g = new THREE.BufferGeometry(), set = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  set('position', pos, 3); set('uv', uv, 2); set('color', cols, 3); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// 舞台是半徑 2.7 的圓木（沿世界 X 軸）：算出模型上某點腳下的樹皮低了多少，腳才踩得到
const drop = (o, x, z) => { const e = o.matrixWorld.elements, w = Math.min(2, Math.abs(e[2] * x + e[10] * z)); return 2.7 - Math.sqrt(7.29 - w * w); };
// 一次把很多細毛合成一個網格，省效能
function fuzz(parent, mat, list) {
  const pos = []; for (const [x, y, z, dx, dy, dz, w] of list) pos.push(x - w, y, z, x + w, y, z, x + dx, y + dy, z + dz, x, y, z - w, x, y, z + w, x + dx, y + dy, z + dz);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const o = put(parent, g, mat); o.castShadow = false;
}
const furOn = (n, rx, ry, rz, cx, cy, cz, len, w = .005) => Array.from({ length: n }, () => {
  const u = Math.random() * 2 - 1, a = Math.random() * 6.283, k = Math.sqrt(1 - u * u), nx = k * Math.cos(a), ny = u, nz = k * Math.sin(a), l = len * (.6 + Math.random() * .7);
  return [cx + nx * rx * .97, cy + ny * ry * .97, cz + nz * rz * .97, nx * l, ny * l, nz * l - l * .6, w];
});
// 沿著節肢長的短毛
const furLimb = (J, r, n, len, bow = 0) => Array.from({ length: n }, () => {
  const k = 1 + Math.random() * (J.length - 2) | 0, t = Math.random(), p = mix(J[k], J[k + 1], t), a = Math.random() * 6.283, hx = Math.hypot(J[k + 1][0] - J[k][0], J[k + 1][2] - J[k][2]), R = (r[k] + (r[k + 1] - r[k]) * t) * .95, l = len * (.5 + Math.random() * .8);
  p[1] += Math.sin(Math.PI * t) * bow * hx;
  return [p[0] + Math.cos(a) * R * .5, p[1] + Math.sin(a) * R, p[2] + Math.cos(a) * R * .85, (J[k + 1][0] - J[k][0]) * .1 + Math.cos(a) * l * .5, Math.sin(a) * l, (J[k + 1][2] - J[k][2]) * .1 + Math.cos(a) * l * .8, .005];
});

// ---------- 螞蟻 ----------
let antParts;
function ant() {
  const g = new THREE.Group(), b = new THREE.Group(); g.add(b); b.position.y = .3;
  antParts ||= (() => {
    const red = '#5a1c0c', dark = '#1d0b07', legC = k => ['#4a170b', '#4a170b', '#5e210f', '#74301a', '#74301a'][k];
    const m = shell('#fff', { vertexColors: true, roughness: .34, clearcoat: .55, bumpScale: .35 });
    // 腹部：一節疊一節，節緣有淡色細邊
    const seg = n => (1 - n.z) * 2.3 + .35;
    const gaster = zblob(.19, .175, .29, { su: 26, sv: 40, fn: (v, n) => { const k = (1 + .035 * (seg(n) % 1)) * (1 + .12 * n.z * (n.z < 0 ? 1 : -.6)); v.x *= k; v.y *= k; }, col: n => C(dark).lerp(C('#6b3a1c'), step(.86, .97, seg(n) % 1) * .8).lerp(C('#3a150b'), step(.5, 1, n.z)) });
    const thorax = zblob(.092, .1, .235, { su: 20, sv: 22, fn: (v, n) => { v.multiplyScalar(1); v.x *= 1 - .3 * step(.2, -.6, n.z) + .12 * step(-.1, .6, n.z); v.y += .035 * step(0, .6, n.z) - .035 * Math.exp(-((n.z + .15) ** 2) * 40) * step(0, .6, n.y); } });
    const head = zblob(.17, .125, .19, { su: 26, sv: 22, q: .8, fn: (v, n) => { v.x *= 1 - .3 * step(-.3, 1, n.z); v.z += .05 * step(.09, 0, Math.abs(v.x)) * step(-.5, -1, n.z); } });
    const feeler = s => limb(mir([[.055, .05, .1], [.27, .2, .2], [.3, .17, .29], [.29, .1, .4], [.25, .02, .5]], s), [.014, .015, .015, .018, .014], { s: 6, col: k => k ? '#7a3219' : red });
    const jaw = s => tube(mir([[.07, -.03, .12], [.125, -.045, .22], [.09, -.05, .3], [.015, -.05, .32]], s), [.034, .036, .026, .006], { n: 10, s: 8, flat: .6 });
    return { m,
      body: merge([[gaster, null, 0, .05, -.56], [blob(.04, .085, .035, { su: 12, sv: 8 }), red, 0, .01, -.27], [tube([[0, -.02, -.2], [0, -.03, -.34]], [.03, .03], { n: 4, s: 7 }), red], [thorax, red]]),
      head: merge([[head, red], ...[1, -1].flatMap(s => [[blob(.026, .032, .036, { su: 10, sv: 7 }), BLACK, s * .145, .035, .03], [jaw(s), '#2a0e07'], [feeler(s), null]])]),
      legs: [[[.07, -.02, .05], [.26, .19, .16], [.38, -.12, .3], [.43, -.255, .37], [.47, -.265, .43]], [[.08, -.02, 0], [.31, .19, .01], [.46, -.12, .02], [.54, -.255, .03], [.61, -.265, .04]], [[.07, -.02, -.05], [.27, .22, -.19], [.45, -.1, -.4], [.53, -.255, -.53], [.57, -.265, -.61]]]
        .map(k => [1, -1].map(s => limb(mir([[0, 0, 0], ...k], s), [.036, .026, .025, .017, .011, .008], { s: 6, col: legC }))) };
  })();
  const A = antParts; put(b, A.body, A.m); const h = new THREE.Group(); h.position.set(0, .05, .36); h.rotation.x = .12; b.add(h); put(h, A.head, A.m);
  const legs = []; A.legs.forEach((pr, i) => pr.forEach((q, j) => { const l = new THREE.Group(); l.position.set((j ? -1 : 1) * .05, -.03, .13 - i * .11); b.add(l); put(l, q, A.m); legs.push({ g: l, s: j ? -1 : 1, ph: (i + j) % 2 * Math.PI }); }));
  return { g, b, h, legs };
}
// 每隻螞蟻各自決定：有自己的速度、反應時間和目的地，只會互相閃避，不共用動作
function ants() {
  const root = new THREE.Group(), pack = new THREE.Group(), R = (a, b) => a + Math.random() * (b - a), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const team = Array.from({ length: 14 }, (_, i) => { const a = ant(), s = i % 7 === 0 ? R(1.5, 1.6) : R(1, 1.3); a.g.scale.setScalar(s); pack.add(a.g);
    return Object.assign(a, { i, s, side: i % 3 - 1, speed: R(.75, 1.5), react: R(0, 1), k: R(0, 9), yaw: R(-.5, .5), v: 0, wait: 0, think: 0, rear: 0, up: 0, mode: '', x: 0, z: 0, gx: 0, gz: 0 }); });
  root.add(pack);
  // 依對戰狀態挑目的地：平常四處亂走、要衝時排隊、要鑽時壓低散開、要抓時擠成一團、進攻時正面加兩側包抄
  const goal = (a, m) => { const [x, z] = m === 'rush' ? (a.side ? [a.side * R(.9, 1.7), R(-.6, 2.4)] : [R(-.7, .7), R(-.6, 2)]) : m === 'line' ? [R(-.3, .3) + (a.i % 2 - .5) * .7, 1.2 - a.i * .3 + R(-.15, .15)] : m === 'low' ? [R(-1.6, 1.6), R(-2.4, 1.4)] : m === 'clump' ? [R(-1.15, 1.15), R(-2, 1)] : [R(-1.6, 1.6), R(-3.4, 1.2)]; a.gx = x; a.gz = z; };
  const ax = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), yq = new THREE.Quaternion(), zq = new THREE.Quaternion(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); let last = -9;
  return { root, pose(t, { walk, crouch, nod }) {
    if (Math.abs(t - last) > 1) for (const a of team) { a.x = R(-1.5, 1.5); a.z = R(-3.6, .6) ; a.mode = ''; }          // 剛登場：從後面陸續湧上來
    // 被打飛時整群不一起翻：抵消外層的旋轉和高度，改由每隻自己決定飛多高、怎麼滾
    const box = root.parent, hy = box ? box.position.y : 0; yq.copy(root.quaternion); zq.setFromAxisAngle(ax.set(0, 0, 1), box ? -box.rotation.z : 0);
    pack.quaternion.copy(yq).invert().multiply(zq).multiply(yq); pack.position.set(0, -hy, 0).applyQuaternion(zq).applyQuaternion(yq.invert());
    const dt = Math.min(.05, Math.max(0, t - last)), e = pack.matrixWorld.elements, mode = walk > .5 ? 'rush' : crouch > .9 ? 'low' : crouch > .5 ? 'clump' : nod > .1 ? 'line' : 'mill'; last = t;
    for (const a of team) {
      if (a.next !== mode) { a.next = mode; a.think = a.react * (mode === 'rush' ? .25 : .8); }
      if (a.mode !== mode && (a.think -= dt) <= 0) { a.mode = mode; a.wait = 0; goal(a, mode); }
      const dx = a.gx - a.x, dz = a.gz - a.z, d = Math.hypot(dx, dz), rush = a.mode === 'rush'; let v = 0, face = Math.sin(a.i * 2.4 + t * .7 * a.speed) * .35;
      if (d > .12 && a.wait <= 0) { const back = dz < -.15; face = Math.atan2(back ? -dx : dx, back ? -dz : dz); v = (back ? -.6 : 1) * a.speed * (rush ? 2.6 : 1.15) * Math.max(.15, Math.cos(wrap(face - a.yaw))) * Math.min(1, .35 + d); a.rear = 0; if (Math.random() < dt * .35 && !rush) a.wait = R(.15, .6); }
      else { if (a.wait <= 0) { a.wait = R(.2, 1.6) * (rush ? .2 : 1); a.rear = Math.random() < .3 ? 1 : 0; goal(a, a.mode || 'mill'); } a.wait -= dt; }
      a.v += (v - a.v) * Math.min(1, dt * 9); a.yaw += Math.max(-dt * 6, Math.min(dt * 6, wrap(face - a.yaw))) ; a.x += Math.sin(a.yaw) * a.v * dt; a.z += Math.cos(a.yaw) * a.v * dt; a.up += (a.rear - a.up) * Math.min(1, dt * 7);
      a.k += (a.v * 9 / a.s + walk * 9 * a.speed) * dt;
    }
    for (const a of team) for (const c of team) if (c.i > a.i) { const dx = c.x - a.x || .01, dz = c.z - a.z, d = Math.hypot(dx, dz), m = .36 * (a.s + c.s); if (d < m) { const f = (m - d) / d * Math.min(.5, dt * 7); a.x -= dx * f; a.z -= dz * f; c.x += dx * f; c.z += dz * f; } }
    for (const a of team) {
      let w = e[2] * a.x + e[10] * a.z; const over = w - Math.max(-1.75, Math.min(1.75, w)); a.x -= over * e[2]; a.z -= over * e[10]; w -= over;                      // 不走出樹幹邊緣
      a.g.position.set(a.x, -drop(pack, a.x, a.z), a.z); a.g.quaternion.setFromAxisAngle(ax.set(e[0], 0, e[8]).normalize(), Math.asin(w / 2.7)).multiply(q.setFromAxisAngle(Y, a.yaw));
      if (Math.abs(hy) < .02) { a.fly = Math.random() < .4 ? 0 : R(.4, 1.5); a.spin = R(-2.6, 2.6); a.out = R(-.6, .6); }
      else { const f = hy > 0 ? hy * a.fly : hy * (.6 + a.react * .6); a.g.position.y += f; a.g.position.x += f * a.out; a.g.quaternion.multiply(q.setFromAxisAngle(X, f * a.spin)); }
      const m = Math.min(1, Math.abs(a.v) * .8 + walk * .7);
      a.legs.forEach((l, i) => { l.g.rotation.y = Math.sin(a.k + l.ph) * .34 * m; l.g.rotation.z = l.s * (crouch * .13 + Math.max(0, l.s * Math.cos(a.k + l.ph)) * .18 * m + (i < 2 ? a.up * (.5 + Math.sin(t * 9 + a.i + i) * .15) : 0)); });
      a.b.position.y = .3 - crouch * .06 + a.up * .1 + Math.abs(Math.sin(a.k)) * .015 * m; a.b.rotation.x = -nod * .3 * a.react - a.up * .42;
      a.h.rotation.set(.12 + Math.sin(t * (1.5 + a.speed) + a.i) * .1 - nod * .25, Math.sin(t * (1 + a.react) + a.i * 2) * .28, 0);
    }
  } };
}

// 從幾何表面長出絨毛：顏色跟著底色、毛尖較亮，法線沿用表面，看起來才蓬鬆柔軟
function pelt(parent, items, mat) {
  const pos = [], nor = [], cols = [], A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3();
  for (const [g, n, len, { w = .007, comb = [0, -.1, -.45], keep = () => 1, tip = .22 } = {}] of items) {
    const p = g.attributes.position, m = g.attributes.normal, k = g.attributes.color, ix = g.index.array, sum = []; let area = 0;
    for (let i = 0; i < ix.length; i += 3) { A.fromBufferAttribute(p, ix[i]); B.fromBufferAttribute(p, ix[i + 1]).sub(A); D.fromBufferAttribute(p, ix[i + 2]).sub(A); sum.push(area += B.cross(D).length()); }
    for (let h = 0; h < n; h++) {
      const r = Math.random() * area; let lo = 0, hi = sum.length - 1; while (lo < hi) { const q = (lo + hi) >> 1; sum[q] < r ? lo = q + 1 : hi = q; }
      let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const i = ix[lo * 3], a = ix[lo * 3 + 1], b = ix[lo * 3 + 2], mixv = (at, o) => o.fromBufferAttribute(at, i).multiplyScalar(1 - u - v).addScaledVector(A.fromBufferAttribute(at, a), u).addScaledVector(A.fromBufferAttribute(at, b), v);
      mixv(p, P); mixv(m, N).normalize(); if (!keep(P)) continue;
      const c = C('#fff'); c.setRGB(k.getX(i), k.getY(i), k.getZ(i)); const t = c.clone().lerp(C('#fff'), tip * Math.random()), l = len * (.55 + Math.random() * .75);
      D.copy(N).add(A.set(comb[0] + Math.random() * .5 - .25, comb[1] + Math.random() * .5 - .25, comb[2] + Math.random() * .5 - .25)).normalize().multiplyScalar(l);
      B.crossVectors(D, N.y > .9 ? A.set(1, 0, 0) : A.set(0, 1, 0)).normalize().multiplyScalar(w); A.crossVectors(D, B).normalize().multiplyScalar(w);
      for (const o of [B, A]) { pos.push(P.x - o.x, P.y - o.y, P.z - o.z, P.x + o.x, P.y + o.y, P.z + o.z, P.x + D.x, P.y + D.y, P.z + D.z); for (let q = 0; q < 3; q++) { nor.push(N.x, N.y, N.z); const e = q === 2 ? t : c; cols.push(e.r, e.g, e.b); } }
    }
  }
  const g = new THREE.BufferGeometry(), set = (k, a) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); set('position', pos); set('normal', nor); set('color', cols);
  const o = put(parent, g, mat); o.castShadow = false;
}

// ---------- 蜘蛛（跳蛛） ----------
function spider() {
  const root = new THREE.Group(), b = new THREE.Group(), S = 1.85, Y = .44; root.add(b); b.scale.setScalar(S);
  const skin = shell('#fff', { vertexColors: true, roughness: .85, clearcoat: 0, bumpScale: .8 }), gloss = shell('#fff', { vertexColors: true, roughness: .06, clearcoat: 1, clearcoatRoughness: .03, bumpScale: 0 });
  const teal = shell('#fff', { vertexColors: true, roughness: .25, metalness: .45, clearcoat: .9, bumpScale: .3, iridescence: .6 }), hair = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide });
  hair.onBeforeCompile = o => { o.fragmentShader = o.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'); };     // 毛的背面不要變黑
  const WHITE = '#dfe4e2', GREY = '#5f6a6b', DARK = '#1b1a1a', SOFT = '#98a3a3';
  // 頭胸部：又高又方，正面是一張平平的白臉，頭頂深色
  const cara = blob(.47, .37, .55, { p: .78, q: .85, su: 72, sv: 48, fn: (v, n) => { v.x *= 1 - .2 * step(.1, -1, n.z); v.y -= .13 * step(.1, -1, n.z) * step(0, .6, n.y); if (v.z > .4) v.z = .4 + (v.z - .4) * .55; }, col: n => {
    const face = step(.35, .6, n.z), top = step(.52, .68, n.y + .06 * n.z);
    return C(GREY).lerp(C(SOFT), step(.2, -.5, n.y) * .7).lerp(C(WHITE), face * .95).lerp(C(WHITE), step(.3, .5, n.y) * step(.72, .55, n.y) * .7).lerp(C(DARK), top * (1 - .45 * step(-.2, -.8, n.z))).lerp(C('#12100f'), face * step(-.5, -.68, n.y)); } });
  cara.translate(0, .12, .34); put(b, cara, skin);
  const q = cara.attributes.position, faceZ = (x, y) => { let best = 9, z = 0; for (let i = 0; i < q.count; i++) if (q.getZ(i) > .45) { const d = Math.hypot(q.getX(i) - x, q.getY(i) - y); if (d < best) { best = d; z = q.getZ(i); } } return z; };
  // 八隻眼睛：正面兩大兩小，另外四隻小的在頭頂兩側
  const EYES = [[.152, .2, .128], [.355, .255, .066]], eyes = [], rims = [];
  for (const [x, y, r] of EYES) both(s => { const z = faceZ(x, y) - r * .1; rims.push([blob(r * 1.16, r * 1.16, r * .8, { su: 26, sv: 18 }), '#1a1716', s * x, y, z - r * .1]); eyes.push([blob(r, r, r, { su: 32, sv: 24 }), '#07070f', s * x, y, z + r * .18]); });
  both(s => { for (const [x, y, z, r] of [[.37, .375, .52, .022], [.36, .385, .27, .05]]) eyes.push([blob(r, r, r, { su: 14, sv: 10 }), '#07070f', s * x, y, z]); });
  put(b, merge(rims), skin); put(b, merge(eyes), gloss);
  put(b, merge(EYES.slice(0, 1).flatMap(([x, y, r]) => [1, -1].map(s => [blob(r * .2, r * .2, r * .08, { su: 12, sv: 8 }), '#fff', s * x + r * .3, y + r * .38, faceZ(x, y) + r * .9]))), new THREE.MeshBasicMaterial({ color: '#f4f8ff' }));     // 眼神光
  pelt(b, [[cara, 7000, .075, { w: .006, keep: v => !EYES.some(([x, y, r]) => v.z > .5 && Math.hypot(Math.abs(v.x) - x, v.y - y) < r * 1.22) }]], hair);
  // 藍綠色金屬光澤的大顎，毒牙收在下面
  const jaws = new THREE.Group(); jaws.position.set(0, -.12, .76); b.add(jaws);
  put(jaws, merge([1, -1].flatMap(s => [[blob(.115, .17, .11, { su: 24, sv: 18, fn: (v, n) => { v.x *= 1 - .2 * step(0, -1, n.y); }, col: n => C('#2fa79c').lerp(C('#1c5f7a'), step(.2, -.8, n.y)) }), null, s * .112, -.04, 0], [tube([[s * .11, -.17, .05], [s * .09, -.225, .07], [s * .03, -.24, .05]], [.03, .022, .006], { n: 10, s: 8 }), '#1a0806']])), teal);
  // 毛茸茸的白色觸肢
  const palps = []; both(s => { const g = new THREE.Group(); g.position.set(s * .26, -.08, .72); b.add(g); const k = limb(mir([[0, 0, 0], [.07, .05, .12], [.07, .02, .24], [.02, -.09, .33], [-.03, -.18, .35]], s), [.07, .078, .082, .085, .06], { s: 12, col: () => C(WHITE) }); put(g, k, skin); pelt(g, [[k, 2000, .095, { w: .005, comb: [0, -.2, .3] }]], hair); palps.push(g); });
  // 腹部：蓬蓬的橢圓，灰底、白邊和成對白斑
  const ab = new THREE.Group(); ab.position.set(0, .06, -.16); b.add(ab);
  const abd = zblob(.43, .37, .52, { su: 60, sv: 56, fn: (v, n) => { v.y += .04 * step(0, 1, n.y); }, col: n => {
    const ax = Math.abs(n.x), up = step(.1, .5, n.y), spot = Math.max(...[[0, .28, .22], [.3, -.12, .15], [.24, -.5, .12]].map(([x, z, r]) => step(r, r * .6, Math.hypot(ax - x, n.z - z))));
    return C(SOFT).lerp(C(GREY), up * .5).lerp(C(DARK), up * step(.62, .42, ax) * step(.62, .45, n.z) * .85).lerp(C(WHITE), up * spot).lerp(C(WHITE), step(.55, .8, n.z) * step(-.1, .3, n.y) * .8); } });
  abd.translate(0, .03, -.44); put(ab, abd, skin); pelt(ab, [[abd, 7000, .095, { w: .006 }]], hair);
  put(ab, merge([...[1, -1].map(s => [tube([[s * .05, -.04, -.9], [s * .06, -.05, -1.02]], [.04, .018], { n: 6, s: 8 }), '#5b5f5c']), [tube([[0, .03, .12], [0, .03, -.1]], [.12, .12], { n: 4, s: 10 }), '#4a4a47']]), skin);
  // 八隻粗短的腳：前腳最壯；灰白相間、腳尖深色
  const legC = (k, t) => k > 4 ? C(DARK) : C(k % 2 ? GREY : SOFT).lerp(C(WHITE), step(.35, .1, t) * .7).lerp(C('#4d504e'), step(.75, .98, t) * .6);
  const legs = []; [[.52, .42, .5, .6, .74, 1.3], [.36, .62, .2, .92, .34, 1.05], [.14, .6, -.16, .9, -.34, 1], [-.02, .52, -.44, .72, -.94, 1.08]].forEach(([z, kx, kz, fx, fz, f], i) => both(s => {
    const K = [kx, .26, kz], F = [fx, -Y + .03, fz], J = [[0, 0, 0], [kx * .22, .03, kz * .22], [kx * .82, .27, kz * .82], [kx * 1.08, .22, kz * 1.08], mix(K, F, .56), mix(K, F, .9), [fx * 1.05, F[1], fz * 1.07]], r = [.105, .125, .118, .1, .085, .06, .045].map(v => v * f * .95);
    J[4][1] += .05;
    const g = new THREE.Group(), k = limb(mir(J, s), r, { s: 12, bow: .06, col: legC }); g.position.set(.3 * s, -.02, z); b.add(g); put(g, k, skin); pelt(g, [[k, i ? 2300 : 3000, .075, { w: .005, comb: [0, -.25, 0] }]], hair);
    legs.push({ g, s, i, x: s * (fx + .3) * S, z: (z + fz) * S, len: fx * S, ph: (i + (s > 0)) % 2 * Math.PI });
  }));
  return { root, pose(t, { walk, crouch, nod }) {
    const hop = Math.abs(Math.sin(t * 6.5)) * .16 * walk; b.position.y = S * (Y - crouch * .12 + nod * .08 + hop); b.rotation.x = -nod * .2;                                  // 一跳一跳地前進
    for (const l of legs) { const k = t * 13 + l.ph; l.g.rotation.y = Math.sin(k) * .16 * walk; l.g.rotation.z = l.s * (crouch * .13 - Math.min(.62, drop(root, l.x, l.z) / l.len) + Math.max(0, l.s * Math.cos(k)) * .15 * walk + (l.i === 0 ? nod * .7 : 0)); }
    jaws.rotation.x = -nod * .4 + Math.sin(t * 3) * .03; palps.forEach((p, i) => { p.rotation.x = Math.max(0, Math.sin(t * 5 + i * 2.4)) * -.25; }); ab.rotation.x = Math.sin(t * 1.7) * .04; } };
}
const both2 = f => [...f(1), ...f(-1)];

// ---------- 蜈蚣 ----------
function centipede() {
  const root = new THREE.Group(), body = new THREE.Group(), N = 21, S = 1.72, GAP = .2, seg = []; root.add(body); body.scale.setScalar(S);
  const skin = shell('#fff', { vertexColors: true, roughness: .36, clearcoat: .55, clearcoatRoughness: .3, bumpScale: .2 }), legM = shell('#fff', { vertexColors: true, roughness: .34, clearcoat: .6, bumpScale: .2 });
  // 背板：扁方拱形、後緣深色、兩條縱溝；側邊透出橘色
  const plate = zblob(.29, .185, .15, { p: .72, q: .42, su: 40, sv: 18, fn: (v, n) => { v.y -= .014 * step(.03, 0, Math.abs(Math.abs(v.x) - .11)) * step(.2, .8, n.y); v.y += .012 * step(.5, -1, n.z); }, col: n => C('#5e1a0e').lerp(C('#240a07'), step(-.55, -.9, n.z) * .85).lerp(C('#a8481a'), step(.8, 1, Math.abs(n.x)) * .7) });
  const S1 = merge([[plate, null], [zblob(.24, .13, .15, { su: 20, sv: 10 }), '#c07a34', 0, -.075, 0]]);
  const legC = (k, t) => C(['#c9742a', '#e09a30', '#e8a636', '#e08a2a', '#cf6420', '#1c0a06'][k]).lerp(C('#8a3a14'), step(.85, 1, t) * .6);
  const lg = [1, -1].map(s => limb(mir([[0, 0, 0], [.11, .03, .01], [.28, .13, .03], [.46, .07, .02], [.62, -.09, -.02], [.72, -.185, -.05], [.76, -.205, -.06]], s), [.05, .046, .042, .034, .025, .015, .006], { s: 7, bow: .04, col: legC }));
  // 最後一對腳特別粗長，往後拖
  const tail = [1, -1].map(s => limb(mir([[0, 0, 0], [.03, 0, -.12], [.13, .06, -.42], [.22, .05, -.7], [.27, -.02, -.94], [.29, -.1, -1.1], [.29, -.13, -1.18]], s), [.07, .07, .062, .05, .038, .022, .007], { s: 9, bow: .03, col: legC }));
  for (let i = 0; i < N; i++) {
    const g = new THREE.Group(), k = i > N - 5 ? 1 - (i - N + 5) * .06 : i === 0 ? .92 : 1; g.scale.setScalar(k); body.add(g); put(g, S1, skin);
    const legs = (i === N - 1 ? tail : lg).map((q, j) => { const l = new THREE.Group(); l.position.set((j ? -1 : 1) * (i === N - 1 ? .12 : .21), -.04, i === N - 1 ? -.08 : 0); g.add(l); put(l, q, legM); return l; }); seg.push({ g, legs });
  }
  const H = new THREE.Group(); body.add(H); const red = '#b03812', parts = [[zblob(.29, .155, .27, { p: .85, q: .7, su: 32, sv: 20, fn: (v, n) => { v.x *= 1 - .22 * step(0, 1, n.z); } }), red]];
  both(s => {
    for (const [x, z] of [[.165, .13], [.2, .09], [.16, .07], [.195, .03]]) parts.push([blob(.021, .021, .021, { su: 8, sv: 6 }), BLACK, s * x * 1.1, .095, z]);
    // 觸角：一節一節、越來越細
    const cv = new THREE.CatmullRomCurve3(mir([[.09, .03, .2], [.3, .15, .5], [.52, .16, .85], [.72, .05, 1.15]], s).map(p => new THREE.Vector3(...p))), A = cv.getPoints(13).map(p => p.toArray());
    parts.push([limb(A, A.map((_, i) => .034 - i * .0019), { s: 6, col: k => C(red).lerp(C('#e0902e'), k / 13) }), null]);
    parts.push([tube(mir([[.14, -.09, -.12], [.31, -.1, .04], [.3, -.115, .24]], s), [.1, .1, .062], { n: 14, s: 12, flat: .75 }), '#a5340f']);
    parts.push([tube(mir([[.305, -.115, .2], [.26, -.12, .36], [.08, -.125, .43]], s), [.06, .04, .006], { n: 14, s: 9, col: t => C('#a5340f').lerp(C('#170604'), step(.25, .5, t)) }), null]);     // 毒爪
  });
  put(H, merge(parts), skin);
  let last = 0, ph = .7, w = 0; const P = Array.from({ length: N + 2 }, () => new THREE.Vector3());
  return { root, pose(t, { walk, crouch, nod }) {
    const dt = Math.min(.05, Math.max(0, t - last)); last = t; w += (walk - w) * Math.min(1, dt * 8); ph += dt * (w * 7 + .35);
    // 身體沿弧線等距排列，整條彎成 S 形
    let x = 0, z = 0, sx = 0; const A = .5 - w * .16;
    for (let i = 0; i < N + 2; i++) { const a = A * Math.sin(i * .4 - ph) * Math.min(1, .35 + i / 8), up = Math.max(0, 1 - i / 9) ** 1.6 * (1.15 + nod * .4 - crouch * .6 + Math.sin(t * 1.1) * .05); P[i].set(x, .25 + up, z); sx += x; x -= Math.sin(a) * GAP; z -= Math.cos(a) * GAP; }
    const cx = sx / (N + 2), cz = 1; for (const p of P) { p.x -= cx; p.z += cz; p.y -= drop(root, p.x * S, p.z * S) / S; }
    const aim = (o, p, q) => { o.position.copy(p); const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z; o.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, 'YXZ'); };
    aim(H, P[0], P[0].clone().multiplyScalar(2).sub(P[1])); H.rotation.x = H.rotation.x * .15 + .12 + crouch * .08; H.rotation.y += Math.sin(t * 1.5) * .1;
    seg.forEach((s, i) => { aim(s.g, P[i + 1], P[i]); s.legs.forEach((l, j) => { const k = ph * 2.4 - i * .75 + j * 2.6, sg = j ? -1 : 1; if (i === N - 1) l.rotation.y = -sg * (.05 + Math.sin(t * 1.3 + j) * .06); else { l.rotation.y = Math.sin(k) * (.1 + w * .3) - sg * .12; l.rotation.z = sg * Math.max(0, sg * Math.cos(k)) * .2 * w; } }); });
  } };
}

// ---------- 大黃蜂（中華大虎頭蜂） ----------
// 翅膀：半透明琥珀色薄膜，翅脈畫在貼圖上
function wingMat() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d');
  const m = g.createLinearGradient(0, 0, 0, 160); m.addColorStop(0, 'rgba(150,88,28,.72)'); m.addColorStop(.25, 'rgba(196,134,60,.45)'); m.addColorStop(1, 'rgba(214,170,104,.34)'); g.fillStyle = m; g.fillRect(0, 0, 512, 160);
  const L = (w, ...p) => { g.strokeStyle = 'rgba(74,34,12,.9)'; g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) g.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); g.stroke(); };
  L(9, 0, 34, 170, 12, 340, 14); L(5, 0, 40, 160, 34, 330, 18); L(4, 40, 40, 170, 78, 300, 72, 390, 66, 450, 60); L(4, 10, 44, 110, 100, 250, 118); L(3, 0, 50, 70, 110, 150, 140);
  L(3, 170, 34, 185, 60, 180, 70); L(3, 250, 28, 262, 50, 258, 73); L(3, 330, 18, 350, 40, 345, 70); L(3, 210, 73, 226, 96, 216, 114); L(3, 300, 72, 312, 96, 290, 112); L(3, 330, 18, 400, 24, 440, 58); L(2.5, 100, 90, 116, 112, 110, 126);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: .2, iridescence: .5, side: THREE.DoubleSide, depthWrite: false });
}
function hornet() {
  const root = new THREE.Group(), b = new THREE.Group(), S = 1.3; root.add(b); b.scale.setScalar(S);
  const skin = shell('#fff', { vertexColors: true, roughness: .4, clearcoat: .45, bumpScale: .4 }), gloss = shell('#fff', { vertexColors: true, roughness: .16, clearcoat: 1, bumpScale: .1 }), hair = new THREE.MeshStandardMaterial({ color: '#7a5630', roughness: 1, side: THREE.DoubleSide });
  const O = '#d47e14', D = '#22120b', B = '#5c2c10';
  put(b, merge([[zblob(.34, .35, .48, { su: 44, sv: 36, fn: (v, n) => { v.y += .03 * step(.1, .8, n.y) * step(-.7, .2, n.z); v.y -= .025 * Math.exp(-((n.z + .42) ** 2) * 160) * step(0, .6, n.y); v.x *= 1 - .15 * step(.4, 1, n.z); }, col: n => C(D).lerp(C(B), step(-.35, -.5, n.z) * step(.3, .6, n.y) * step(-.85, -.7, n.z) * .9) }), null, 0, .1, .1],
    ...[1, -1].map(s => [blob(.06, .045, .09, { su: 14, sv: 10 }), '#a85a18', s * .27, .3, .2]), [tube([[0, .06, .5], [0, .08, .66]], [.17, .15], { n: 5, s: 14 }), D], [tube([[0, .02, -.3], [0, .03, -.5]], [.1, .075], { n: 6, s: 12 }), D]]), skin);
  fuzz(b, hair, furOn(700, .33, .36, .47, 0, .11, .1, .07, .003));
  // 腹部：六節疊瓦，深褐底、橘黃橫帶，末節全黃
  const ab = new THREE.Group(); ab.position.set(0, .03, -.42); b.add(ab); const seg = n => (1 - n.z) * 3;
  put(ab, merge([[zblob(.39, .36, .74, { su: 48, sv: 96, fn: (v, n) => { const u = seg(n), k = (1 + .03 * (u % 1)) * (1 + .1 * step(0, .8, n.z)) * (1 - .16 * step(0, -.9, n.z)); v.x *= k; v.y *= k; v.y -= .14 * step(.2, -1, n.z); }, col: n => { const u = seg(n), f = u % 1 + .07 * Math.cos(n.x * 6) - .07; return u >= 5 ? C('#e59a20') : C('#2c140a').lerp(C('#e2921c'), u < 1 ? step(.3, .42, f) : step(.42, .52, f)).lerp(C('#4a200c'), step(.9, .97, u % 1) * .9); } }), null, 0, -.02, -.74],
    [tube([[0, -.15, -1.42], [0, -.18, -1.54], [0, -.22, -1.63]], [.026, .014, .003], { n: 8, s: 8 }), D]]), skin);
  // 頭：很大、橘黃色，複眼深褐，頰部寬
  const h = new THREE.Group(); h.position.set(0, .06, .76); b.add(h); const hp = [], he = [];
  hp.push([zblob(.4, .36, .23, { p: .9, q: .75, su: 48, sv: 30, fn: (v, n) => { v.x *= 1 - .3 * step(.1, -1, n.y); v.z += .022 * Math.exp(-((v.x * 6) ** 2 + ((v.y + .14) * 7) ** 2)) * step(0, .5, n.z); }, col: n => C(O).lerp(C('#e9a63a'), step(.6, .1, Math.hypot(n.x * 1.3, n.y + .4)) * step(0, .4, n.z) * .5).lerp(C('#a85a14'), step(-.1, -.8, n.z) * .6) }), null]);
  both(s => {
    he.push([blob(.1, .235, .14, { su: 36, sv: 28, fn: (v, n) => { v.x += s * .035 * n.y; v.x -= s * .05 * step(0, 1, n.z); v.z -= .05 * n.y; } }), '#2b1009', s * .305, .07, .085], [blob(.024, .024, .02, { su: 10, sv: 8 }), BLACK, s * .055, .255, .14]);
    hp.push([limb(mir([[.075, .06, .2], [.17, .27, .34]], s), [.034, .03], { s: 9, col: () => '#c87a1a' }), null]);
    const cv = new THREE.CatmullRomCurve3(mir([[.17, .27, .34], [.3, .3, .47], [.45, .2, .6], [.55, .04, .68]], s).map(p => new THREE.Vector3(...p))), A = cv.getPoints(10).map(p => p.toArray());
    hp.push([limb(A, A.map((_, i) => .032 - i * .0008), { s: 8, col: () => '#5a2a10' }), null]);
    hp.push([tube(mir([[.22, -.2, .06], [.2, -.33, .15], [.1, -.41, .21], [.015, -.43, .23]], s), [.085, .095, .075, .03], { n: 16, s: 12, flat: .62, col: t => C(O).lerp(C('#1c0c06'), step(.55, .75, t)) }), null]);
  });
  he.push([blob(.024, .024, .02, { su: 10, sv: 8 }), BLACK, 0, .215, .17]); put(h, merge(hp), skin); put(h, merge(he), gloss);
  // 六隻腳：深褐色，脛節以下帶橘黃
  const legC = k => [D, '#3a1c0e', '#a8601a', '#b87420', '#8a4c18'][k], legs = [];
  [[.32, [[.08, -.08, .03], [.3, .02, .2], [.42, -.34, .3], [.46, -.56, .4], [.48, -.62, .5]]], [.08, [[.1, -.08, 0], [.42, .06, .02], [.62, -.32, -.02], [.72, -.56, 0], [.8, -.62, .04]]], [-.16, [[.1, -.06, -.04], [.38, .12, -.3], [.58, -.26, -.62], [.68, -.56, -.8], [.72, -.62, -.92]]]].forEach(([z, p], i) => both(s => {
    const g = new THREE.Group(); g.position.set(.18 * s, -.13, z); b.add(g); put(g, limb(mir([[0, 0, 0], ...p], s), [.075, .06, .055, .042, .026, .016], { s: 9, bow: .03, col: legC }), skin); legs.push({ g, s, i, ph: (i + (s > 0)) % 2 * Math.PI });
  }));
  const wm = wingMat(), wings = [];
  both(s => [[1.75, .44, 0], [1.15, .32, .2]].forEach(([len, w, back]) => {
    const g = new THREE.Group(); g.position.set(s * .24, .36, .2 - back); b.add(g); const sh = new THREE.Shape(); sh.moveTo(0, .02); sh.bezierCurveTo(len * .4 * s, .07, len * .85 * s, .1, len * s, -.12); sh.bezierCurveTo(len * .98 * s, -w * .95, len * .45 * s, -w * 1.25, 0, -.07);
    const q = new THREE.ShapeGeometry(sh, 24), p = q.attributes.position, uv = q.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, Math.abs(p.getX(i)) / len, 1 - (.08 - p.getY(i)) / (w + .08));
    const o = put(g, q, wm); o.rotation.x = -Math.PI / 2; o.castShadow = false; wings.push({ g, s, back });
  }));
  return { root, pose(t, { walk, crouch, nod }) { const fly = 1 - crouch * .85; b.position.y = S * .76 + fly * (.22 + Math.sin(t * 3) * .05) + nod * .35; b.rotation.x = -.1 + walk * .3 - nod * .45 + crouch * .1; ab.rotation.x = -.05 - nod * .5 + Math.sin(t * 2.5) * .05; h.rotation.x = Math.sin(t * 1.9) * .08; h.rotation.y = Math.sin(t * 1.1) * .15; for (const w of wings) w.g.rotation.set(.12, w.s * (.4 + w.back * .6), w.s * (.2 + Math.sin(t * 90 + w.back) * .42 * Math.max(.12, fly))); legs.forEach(l => { l.g.rotation.x = fly * (.15 + l.i * .12); l.g.rotation.z = -l.s * fly * .22 + Math.sin(t * 2 + l.ph) * .03; }); } };
}

const MAKE = { ants, spider, centipede, hornet };
export function makeFoe(id) { const { root, pose } = MAKE[id](); root.userData = { id, pose }; pose(0, { walk: 0, crouch: 0, nod: 0 }); return root; }
export const poseFoe = (o, t, { walk = 0, crouch = 0, nod = 0 } = {}) => o.userData.pose(t, { walk, crouch, nod });
