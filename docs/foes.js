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
function ants() {
  // 交錯排隊，彼此不穿插；每隻都貼著樹幹的弧度站
  const root = new THREE.Group(), team = [[0, 1.05, 1.02], [-.74, .5, .88], [.76, .42, .92], [.03, -.42, .9], [-1.42, -.35, .82], [1.4, -.48, .84], [-.7, -1.0, .88], [.74, -1.12, .86]].map(([x, z, s], i) => { const a = ant(); a.g.position.set(x, 0, z); a.x = x; a.z = z; a.yaw = -x * .1 + Math.sin(i * 5) * .1; a.g.scale.setScalar(s); a.i = i; root.add(a.g); return a; });
  const ax = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  return { root, pose(t, { walk, crouch, nod }) { const e = root.matrixWorld.elements; for (const a of team) { a.g.position.y = -drop(root, a.x, a.z); a.g.quaternion.setFromAxisAngle(ax.set(e[0], 0, e[8]).normalize(), Math.asin(Math.max(-.75, Math.min(.75, (e[2] * a.x + e[10] * a.z) / 2.7)))).multiply(q.setFromAxisAngle(Y, a.yaw)); const k = t * 16 + a.i * 1.7, w = Math.max(walk, .12 * (Math.sin(t * .9 + a.i * 2) > .3)); a.legs.forEach(l => { l.g.rotation.y = Math.sin(k + l.ph) * .3 * w; l.g.rotation.z = l.s * (crouch * .13 + Math.max(0, l.s * Math.cos(k + l.ph)) * .16 * w); }); a.b.position.y = .3 - crouch * .06; a.b.rotation.x = -nod * .3; a.h.rotation.set(.12 + Math.sin(t * 2 + a.i) * .08 - nod * .25, Math.sin(t * 1.4 + a.i * 2) * .2, 0); } } };
}

// ---------- 蜘蛛（白額高腳蛛） ----------
function spider() {
  const root = new THREE.Group(), b = new THREE.Group(), S = .82; root.add(b); b.scale.setScalar(S);
  const skin = shell('#fff', { vertexColors: true, roughness: .8, clearcoat: .05, bumpScale: 1.2 }), gloss = shell('#fff', { vertexColors: true, roughness: .22, clearcoat: .9, bumpScale: .3 }), hair = new THREE.MeshStandardMaterial({ color: '#a37a50', roughness: 1, side: THREE.DoubleSide }), spine = new THREE.MeshStandardMaterial({ color: '#2c1a10', roughness: .7, side: THREE.DoubleSide });
  // 頭胸部：扁圓，額頭一道白邊（白額高腳蛛名字的由來），背上深色放射紋
  const cara = blob(.45, .23, .48, { p: .92, su: 64, sv: 40, fn: (v, n) => { v.y -= .04 * Math.exp(-((v.x * 9) ** 2 + ((v.z + .1) * 5) ** 2)) * step(0, .5, n.y); v.x *= 1 - .24 * step(.2, 1, n.z); v.y += .03 * step(.1, .7, n.z) * step(0, .6, n.y); }, col: n => {
    const r = Math.hypot(n.x, n.z), a = Math.atan2(n.x, n.z + .2);
    return C('#7d5130').lerp(C('#4b2c18'), step(.1, .5, r) * step(.95, .6, r) * step(.2, .9, Math.sin(a * 9)) * .55).lerp(C('#3b2213'), step(.09, 0, Math.abs(n.x)) * step(.3, 0, Math.abs(n.z + .2)) * .7).lerp(C('#c9a87c'), step(.82, .97, r) * step(-.2, .1, n.y) * .8).lerp(C('#f0e2c4'), step(.8, .9, n.z) * step(.5, .2, n.y)); } });
  // 腹部：橢圓略扁，斑駁的淺褐色與成對深點
  const abd = zblob(.38, .29, .6, { su: 56, sv: 60, fn: (v, n) => { const k = 1 - .1 * n.z; v.x *= k; v.y *= k; }, col: n => {
    const ax = Math.abs(n.x), up = step(-.1, .4, n.y), m = Math.sin(n.x * 9 + Math.sin(n.z * 7) * 3) * Math.sin(n.z * 12 + Math.sin(n.x * 11) * 2), z = (n.z + 1) * 4.2, dot = Math.hypot((ax - .2 - .05 * Math.sin(z)) * 5, ((z % 1) - .5) * 1.6);
    return C('#94683f').lerp(C('#5f3d24'), step(0, .9, m) * .6).lerp(C('#4a2d1a'), up * Math.max(step(.55, .25, dot) * step(.75, .4, n.z) * .85, step(.09, .03, ax) * step(.1, .4, n.z) * .7)).lerp(C('#cbaa7c'), step(0, -.7, n.y) * .7); } });
  put(b, cara, skin, 0, .06, .3);
  const ab = new THREE.Group(); ab.position.set(0, .06, -.12); b.add(ab);
  put(ab, merge([[abd, null, 0, .02, -.62], [tube([[0, 0, .06], [0, 0, -.12]], [.1, .1], { n: 5, s: 10 }), '#5a3820'], ...[1, -1].map(s => [tube([[s * .05, -.02, -1.17], [s * .06, -.02, -1.29]], [.035, .015], { n: 6, s: 8 }), '#6b482b'])]), skin);
  // 八隻眼睛：前後兩排各四個，貼著頭部表面
  const on = (x, y) => .3 + .48 * Math.sqrt(Math.max(0, 1 - (x / .36) ** 2 - ((y - .07) / .25) ** 2)), eyes = [];
  for (const [x, y, r] of [[.055, .14, .034], [.165, .14, .046], [.075, .225, .028], [.225, .215, .034]]) both(s => eyes.push([blob(r, r, r, { su: 14, sv: 10 }), BLACK, s * x, y, on(x, y) - r * .15]));
  put(b, merge(eyes), gloss);
  const jaws = new THREE.Group(); jaws.position.set(0, 0, .7); b.add(jaws);
  put(jaws, merge([1, -1].flatMap(s => [[blob(.095, .16, .11, { su: 22, sv: 16, fn: (v, n) => { v.x *= 1 - .15 * step(0, -1, n.y); } }), '#5a2614', s * .1, -.06, .05], [tube([[s * .11, -.18, .08], [s * .1, -.25, .11], [s * .03, -.28, .08]], [.035, .026, .006], { n: 10, s: 8 }), '#1a0806']])), gloss);
  fuzz(jaws, hair, both2(s => furOn(50, .095, .16, .11, s * .1, -.06, .05, .05)));
  const skinC = (k, t) => C('#8a5f3a').lerp(C('#4a2d1a'), Math.max(step(.82, .97, t) * .75, k === 2 ? 0 : step(.13, 0, Math.abs(t - .45)) * .65)).lerp(C('#5a3a22'), k > 4 ? .6 : 0);
  both(s => { const J = mir([[.2, -.05, .62], [.3, .06, .78], [.35, .04, .95], [.32, -.12, 1.07], [.27, -.27, 1.12]], s), r = [.05, .046, .04, .042, .035]; put(b, limb(J, r, { s: 9, col: skinC }), skin); fuzz(b, hair, furLimb(J, r, 60, .06)); });
  // 八隻腳：基節、腿節、膝節、脛節、蹠節、跗節。腳尖隨樹幹弧度往下踩（見 pose）
  const legs = []; [[.4, .82, .62, 1.5, 1.42], [.16, 1.1, .3, 1.95, .62], [-.08, 1.08, -.2, 1.88, -.5], [-.28, .86, -.6, 1.5, -1.4]].forEach(([z, kx, kz, fx, fz], i) => both(s => {
    const K = [kx, .5, kz], F = [fx, -.47, fz], J = [[0, 0, 0], [kx * .18, .02, kz * .18], [kx * .86, .5, kz * .86], [kx * 1.06, .5, kz * 1.06], [...mix(K, F, .52)], [...mix(K, F, .92)], [fx * 1.1, F[1], fz * 1.1]], r = [.09, .085, .08, .072, .052, .032, .024];
    J[4][1] += .1; J[5][1] += .02;
    const g = new THREE.Group(), Q = mir(J, s); g.position.set(.3 * s, 0, z + .24); b.add(g); put(g, limb(Q, r, { s: 10, bow: .05, col: skinC }), skin); fuzz(g, hair, furLimb(Q, r, 170, .055, .05)); fuzz(g, spine, furLimb(Q, r, 12, .15, .05));
    legs.push({ g, s, i, x: s * (fx + .3) * S, z: (z + .24 + fz) * S, len: fx * S, ph: (i + (s > 0)) % 2 * Math.PI });
  }));
  fuzz(ab, hair, furOn(420, .37, .28, .6, 0, .02, -.62, .06)); fuzz(b, hair, furOn(160, .42, .22, .45, 0, .06, .28, .05));
  return { root, pose(t, { walk, crouch, nod }) { b.position.y = S * (.5 - crouch * .14 + nod * .06); b.rotation.x = -nod * .2; for (const l of legs) { const k = t * 13 + l.ph; l.g.rotation.y = Math.sin(k) * .18 * walk; l.g.rotation.z = l.s * (crouch * .07 - Math.min(.42, drop(root, l.x, l.z) / l.len) + Math.max(0, l.s * Math.cos(k)) * .15 * walk + (l.i === 0 ? nod * .5 : 0)); } jaws.rotation.x = -nod * .5 + Math.sin(t * 3) * .04; ab.rotation.x = Math.sin(t * 1.7) * .03; } };
}
const both2 = f => [...f(1), ...f(-1)];

// ---------- 蜈蚣 ----------
function centipede() {
  const root = new THREE.Group(), body = new THREE.Group(), N = 21, S = .67, GAP = .25, seg = []; root.add(body); body.scale.setScalar(S);
  const skin = shell('#fff', { vertexColors: true, roughness: .24, clearcoat: .9, bumpScale: .2 }), legM = shell('#fff', { vertexColors: true, roughness: .34, clearcoat: .6, bumpScale: .2 });
  // 背板：扁方拱形、後緣深色、兩條縱溝；側邊透出橘色
  const plate = zblob(.29, .125, .16, { p: .72, q: .42, su: 40, sv: 18, fn: (v, n) => { v.y -= .014 * step(.03, 0, Math.abs(Math.abs(v.x) - .11)) * step(.2, .8, n.y); v.y += .012 * step(.5, -1, n.z); }, col: n => C('#5e1a0e').lerp(C('#240a07'), step(-.55, -.9, n.z) * .85).lerp(C('#a8481a'), step(.8, 1, Math.abs(n.x)) * .7) });
  const S1 = merge([[plate, null], [zblob(.235, .1, .165, { su: 20, sv: 10 }), '#c07a34', 0, -.055, 0]]);
  const legC = (k, t) => C(['#c9742a', '#e09a30', '#e8a636', '#e08a2a', '#cf6420', '#1c0a06'][k]).lerp(C('#8a3a14'), step(.85, 1, t) * .6);
  const lg = [1, -1].map(s => limb(mir([[0, 0, 0], [.11, .03, .01], [.28, .13, .03], [.46, .07, .02], [.62, -.09, -.02], [.72, -.185, -.05], [.76, -.205, -.06]], s), [.05, .046, .042, .034, .025, .015, .006], { s: 7, bow: .04, col: legC }));
  // 最後一對腳特別粗長，往後拖
  const tail = [1, -1].map(s => limb(mir([[0, 0, 0], [.03, 0, -.12], [.13, .06, -.42], [.22, .05, -.7], [.27, -.02, -.94], [.29, -.1, -1.1], [.29, -.13, -1.18]], s), [.07, .07, .062, .05, .038, .022, .007], { s: 9, bow: .03, col: legC }));
  for (let i = 0; i < N; i++) {
    const g = new THREE.Group(), k = i > N - 5 ? 1 - (i - N + 5) * .06 : i === 0 ? .92 : 1; g.scale.setScalar(k); body.add(g); put(g, S1, skin);
    const legs = (i === N - 1 ? tail : lg).map((q, j) => { const l = new THREE.Group(); l.position.set((j ? -1 : 1) * (i === N - 1 ? .12 : .21), -.04, i === N - 1 ? -.08 : 0); g.add(l); put(l, q, legM); return l; }); seg.push({ g, legs });
  }
  const H = new THREE.Group(); body.add(H); const red = '#b03812', parts = [[zblob(.26, .11, .25, { p: .85, q: .7, su: 32, sv: 20, fn: (v, n) => { v.x *= 1 - .22 * step(0, 1, n.z); } }), red]];
  both(s => {
    for (const [x, z] of [[.165, .13], [.2, .09], [.16, .07], [.195, .03]]) parts.push([blob(.021, .021, .021, { su: 8, sv: 6 }), BLACK, s * x, .062, z]);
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
    let x = 0, z = 0, sx = 0; const A = .56 - w * .18;
    for (let i = 0; i < N + 2; i++) { const a = A * Math.sin(i * .4 - ph) * Math.min(1, .35 + i / 8), up = Math.max(0, 1 - i / 7) ** 1.7 * (.3 + nod * .8 - crouch * .24); P[i].set(x, .25 + up, z); sx += x; x -= Math.sin(a) * GAP; z -= Math.cos(a) * GAP; }
    const cx = sx / (N + 2), cz = 2.05; for (const p of P) { p.x -= cx; p.z += cz; p.y -= drop(root, p.x * S, p.z * S) / S; }
    const aim = (o, p, q) => { o.position.copy(p); const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z; o.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, 'YXZ'); };
    aim(H, P[0], P[0].clone().multiplyScalar(2).sub(P[1])); H.rotation.x = H.rotation.x * .6 + crouch * .1; H.rotation.y += Math.sin(t * 1.5) * .1;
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
  const root = new THREE.Group(), b = new THREE.Group(), S = .84; root.add(b); b.scale.setScalar(S);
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
