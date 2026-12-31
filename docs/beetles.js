// 寫實甲蟲 3D 模型：全部用程式產生，不需要下載模型檔。
// 座標：頭朝 +Z、上方 +Y、腳底 y=0，身體(不含角)長約 2 單位。
import * as THREE from './vendor/three.module.min.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- 細微刻點 / 樹皮用的凹凸貼圖 ----------
function noiseTex(size, paint, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  paint(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  return t;
}
const pits = noiseTex(256, (g, s) => {
  g.fillStyle = '#b0b0b0'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 1500; i++) {
    const v = 90 + Math.random() * 60 | 0;
    g.fillStyle = `rgba(${v},${v},${v},.55)`;
    g.beginPath(); g.arc(Math.random() * s, Math.random() * s, .7 + Math.random() * 1.2, 0, 7); g.fill();
  }
}, 2.2);

export function shell(color, o = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: .38, clearcoat: .75, clearcoatRoughness: .22,
    bumpMap: pits, bumpScale: .6, ...o });
}

// ---------- 幾何工具 ----------
// 超橢球：p 控制俯視輪廓、q 控制側面輪廓 (<1 較方)；fn 可再變形、col 上頂點色
export function blob(rx, ry, rz, { p = 1, q = 1, fn, col, su = 72, sv = 40 } = {}) {
  const pos = [], uv = [], idx = [], cols = [], v = V();
  for (let j = 0; j <= sv; j++) {
    const a = -Math.PI / 2 + Math.PI * j / sv, ca = Math.max(0, Math.cos(a)) ** q, sa = spow(Math.sin(a), q);
    for (let i = 0; i < su; i++) {
      const b = Math.PI * 2 * i / su;
      v.set(rx * ca * spow(Math.sin(b), p), ry * sa, rz * ca * spow(Math.cos(b), p));
      const n = V(v.x / rx, v.y / ry, v.z / rz);
      if (fn) fn(v, n);
      pos.push(v.x, v.y, v.z); uv.push(v.x, v.z + v.y * .5);
      if (col) { const c = new THREE.Color(col(n, v)); cols.push(c.r, c.g, c.b); }
    }
  }
  for (let j = 0; j < sv; j++) for (let i = 0; i < su; i++) {
    const a = j * su + i, b = j * su + (i + 1) % su, c = a + su, d = b + su;
    idx.push(a, b, d, a, d, c);
  }
  return geo(pos, uv, idx, cols);
}
function geo(pos, uv, idx, cols) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (cols && cols.length) g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// 沿曲線的管子，半徑可漸變；flat 讓截面變扁
export function tube(pts, radii, { flat = 1, n = 36, s = 14, col } = {}) {
  const cv = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : V(...p)), false, 'centripetal');
  const pos = [], uv = [], idx = [], cols = [];
  let side = null;
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = cv.getPoint(t), tan = cv.getTangent(t);
    if (!side) side = V().crossVectors(Math.abs(tan.y) > .9 ? V(0, 0, 1) : V(0, 1, 0), tan).normalize();
    else side.addScaledVector(tan, -side.dot(tan)).normalize();
    const up = V().crossVectors(tan, side);
    const f = t * (radii.length - 1), k = Math.min(radii.length - 2, f | 0), u = f - k;
    let r = radii[k] * (1 - u) + radii[k + 1] * u;
    if (i === 0 || i === n) r *= .25;                       // 圓頭收尾
    else if (i === n - 1) r *= .8;
    for (let j = 0; j < s; j++) {
      const a = Math.PI * 2 * j / s, w = c.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r * flat);
      pos.push(w.x, w.y, w.z); uv.push(t * 2, j / s);
      if (col) { const q = new THREE.Color(col(t)); cols.push(q.r, q.g, q.b); }
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) {
    const a = i * s + j, b = i * s + (j + 1) % s; idx.push(a, b, b + s, a, b + s, a + s);
  }
  for (const [o, d] of [[0, 1], [n * s, 0]]) for (let j = 1; j < s - 1; j++) d ? idx.push(o, o + j + 1, o + j) : idx.push(o, o + j, o + j + 1);
  return geo(pos, uv, idx, cols);
}
const add = (parent, g, m, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
};
const mir = (pts, s) => pts.map(([x, y, z]) => [x * s, y, z]);
const both = f => { f(1); f(-1); };
const mix = (a, b, t) => a + (b - a) * t;
const bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

// ---------- 立體雜訊、磨損貼圖 ----------
const h3 = (i, j, k) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
function n3(x, y, z) {                                  // 平滑雜訊 -1~1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k);
  const q = m => mix(mix(h3(i, j, m), h3(i + 1, j, m), a), mix(h3(i, j + 1, m), h3(i + 1, j + 1, m), a), b);
  return mix(q(k), q(k + 1), c) * 2 - 1;
}
// 殼面反光不均勻：細刮痕、油潤與霧面交錯（綠色頻道 = 粗糙度）
const wear = noiseTex(256, (g, s) => {
  g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = 6 + Math.random() * 26, v = Math.random() < .5 ? 255 : 130;
    for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) {
      const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); q.addColorStop(0, `rgba(${v},${v},${v},.13)`); q.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = q; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 1800; i++) { const v = Math.random() < .5 ? 255 : 120; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.fillRect(Math.random() * s, Math.random() * s, 1, 1 + Math.random() * 2); }
}, 1.3);

// ---------- 雕塑：把許多圓潤的形狀融成一張連續表面（角、頭、背板、蛹） ----------
const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * .25; };
function boxOf(ps, m) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of ps) for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], p[i] - m); b[i + 3] = Math.max(b[i + 3], p[i] + m); } return b; }
// 沿曲線、粗細漸變；flat 沿 up 方向壓扁
function curve(pts, radii, { flat = 1, up = [0, 1, 0], n = 16, k = .04 } = {}) {
  const cv = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal'), P = [], g = 1 / flat - 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = cv.getPoint(t), f = t * (radii.length - 1), j = Math.min(radii.length - 2, f | 0), u = f - j;
    P.push([c.x, c.y, c.z, mix(radii[j], radii[j + 1], u * u * (3 - 2 * u) * .5 + u * .5)]);
  }
  for (let i = 0; i <= n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], w = i && i < n ? .5 : 1; for (let j = 0; j < 4; j++) P[i][4 + j] = (b[j] - a[j]) * w; }
  return { k, box: boxOf(P, Math.max(...radii)), d(x, y, z) {
    let m = 1e9, T = 0;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
      const ex = x - a[0] - dx * t, ey = y - a[1] - dy * t, ez = z - a[2] - dz * t, q = ex * ex + ey * ey + ez * ez;
      if (q < m) { m = q; T = i + t; }
    }
    let i, a, b, tx, ty, tz, ex, ey, ez, r;               // 在平滑曲線上再校正一次最近點，角的表面才沒有節節的稜
    for (let k = 0; k < 2; k++) {
      i = Math.min(n - 1, T | 0); const t = T - i, h = t * t * (3 - 2 * t), h1 = t * (1 - t) * (1 - t), h2 = t * t * (t - 1), d0 = 6 * t * (1 - t), d1 = (1 - t) * (1 - 3 * t), d2 = t * (3 * t - 2); a = P[i]; b = P[i + 1];
      ex = x - (a[0] + (b[0] - a[0]) * h + a[4] * h1 + b[4] * h2); ey = y - (a[1] + (b[1] - a[1]) * h + a[5] * h1 + b[5] * h2); ez = z - (a[2] + (b[2] - a[2]) * h + a[6] * h1 + b[6] * h2); r = a[3] + (b[3] - a[3]) * h + a[7] * h1 + b[7] * h2;
      if (k) break;
      tx = (b[0] - a[0]) * d0 + a[4] * d1 + b[4] * d2; ty = (b[1] - a[1]) * d0 + a[5] * d1 + b[5] * d2; tz = (b[2] - a[2]) * d0 + a[6] * d1 + b[6] * d2;
      T = Math.min(n, Math.max(0, T + (ex * tx + ey * ty + ez * tz) / (tx * tx + ty * ty + tz * tz)));
    }
    if (g) { const w = (ex * up[0] + ey * up[1] + ez * up[2]) * g; ex += up[0] * w; ey += up[1] * w; ez += up[2] * w; }
    return Math.sqrt(ex * ex + ey * ey + ez * ez) - r;
  } };
}
function ball(c, r, { k = .05, rot } = {}) {             // rot：繞 z 軸、再繞 y 軸轉
  const m = Math.max(...r), [az, ay] = rot || [0, 0], cz = Math.cos(az), sz = Math.sin(az), cy = Math.cos(ay), sy = Math.sin(ay);
  return { k, box: boxOf([c], m), d(x, y, z) {
    x -= c[0]; y -= c[1]; z -= c[2];
    if (rot) { let u = x * cy - z * sy; z = x * sy + z * cy; x = u; u = x * cz + y * sz; y = y * cz - x * sz; x = u; }
    const a = Math.hypot(x / r[0], y / r[1], z / r[2]), b = Math.hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2);
    return b < 1e-6 ? -Math.min(...r) : a * (a - 1) / b;
  } };
}
// 沿 z 軸一片片的超橢圓斷面：w 半寬、t 上高、b 下深、y 中心高
function sect({ z0, z1, w, t, b, y = () => 0, p = 2.2, e = 2.4, r0 = .5, r1 = .5, k = .05, mod }) {
  const M = Math.max(...[0, .2, .4, .6, .8, 1].map(u => Math.max(w(u), t(u), b(u)))) * 1.1;
  return { k, box: [-M, -M, z0, M, M * 1.2, z1], d(x, yy, z) {
    const u = Math.min(1, Math.max(0, (z - z0) / (z1 - z0))), cap = Math.max(.02, (1 - Math.max(0, (r0 - u) / r0, (u - 1 + r1) / r1) ** e) ** (1 / e));
    const dy = yy - y(u), W = w(u) * cap, H = (dy > 0 ? t(u) : b(u)) * cap;
    return ((Math.abs(x / W) ** p + Math.abs(dy / H) ** p) ** (1 / p) - 1) * Math.min(W, H) + Math.max(0, z0 - z, z - z1) + (mod ? mod(x, dy, z, u) : 0);
  } };
}
export function sculpt(prims, { h = .016, col, mod } = {}) {
  const B = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const q of prims) if (!q.cut) for (let i = 0; i < 3; i++) { B[i] = Math.min(B[i], q.box[i] - h * 3); B[i + 3] = Math.max(B[i + 3], q.box[i + 3] + h * 3); }
  const nx = Math.ceil((B[3] - B[0]) / h) + 1, ny = Math.ceil((B[4] - B[1]) / h) + 1, nz = Math.ceil((B[5] - B[2]) / h) + 1;
  const F = new Float32Array(nx * ny * nz).fill(9), join = (f, d, q) => q.cut ? -smin(-f, d, q.k) : smin(f, d, q.k);
  for (const q of prims) {
    const m = q.k + h * 3, lo = [0, 1, 2].map(i => Math.max(0, Math.floor((q.box[i] - m - B[i]) / h))), hi = [nx, ny, nz].map((n, i) => Math.min(n - 1, Math.ceil((q.box[i + 3] + m - B[i]) / h)));
    q.m = m;
    for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
      const a = i + nx * (j + ny * k); F[a] = join(F[a], q.d(B[0] + i * h, B[1] + j * h, B[2] + k * h), q);
    }
  }
  const at = (x, y, z) => {
    let f = 9;
    for (const q of prims) { const b = q.box, m = q.m; if (x < b[0] - m || y < b[1] - m || z < b[2] - m || x > b[3] + m || y > b[4] + m || z > b[5] + m) continue; f = join(f, q.d(x, y, z), q); }
    return mod ? f + mod(x, y, z) : f;
  };
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], uv = [], idx = [], cols = [], nor = [], sx = [1, nx, nx * ny];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], v8 = new Array(8), e = h * .4;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = i + nx * (j + ny * k); let s = 0;
    for (let c = 0; c < 8; c++) { v8[c] = F[a + (c & 1) + (c >> 1 & 1) * nx + (c >> 2) * sx[2]]; if (v8[c] < 0) s++; }
    if (!s || s === 8) continue;
    let X = 0, Y = 0, Z = 0, n = 0;
    for (const [p, q] of E) if (v8[p] < 0 !== v8[q] < 0) { const t = v8[p] / (v8[p] - v8[q]); X += mix(p & 1, q & 1, t); Y += mix(p >> 1 & 1, q >> 1 & 1, t); Z += mix(p >> 2, q >> 2, t); n++; }
    X = B[0] + (i + X / n) * h; Y = B[1] + (j + Y / n) * h; Z = B[2] + (k + Z / n) * h;
    let gx, gy, gz;
    for (let r = 0; r < 2; r++) {                         // 貼回真正的表面，並取得平滑法線
      gx = (at(X + e, Y, Z) - at(X - e, Y, Z)) / (2 * e); gy = (at(X, Y + e, Z) - at(X, Y - e, Z)) / (2 * e); gz = (at(X, Y, Z + e) - at(X, Y, Z - e)) / (2 * e);
      const g2 = gx * gx + gy * gy + gz * gz || 1; if (r) break;
      const t = Math.max(-h, Math.min(h, at(X, Y, Z) / Math.sqrt(g2))) / Math.sqrt(g2); X -= gx * t; Y -= gy * t; Z -= gz * t;
    }
    const g = Math.hypot(gx, gy, gz) || 1; id[a] = pos.length / 3; pos.push(X, Y, Z); nor.push(gx / g, gy / g, gz / g); uv.push(X, Z + Y * .5);
    if (col) { const c = new THREE.Color(col(X, Y, Z, [gx / g, gy / g, gz / g])); cols.push(c.r, c.g, c.b); }
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = i + nx * (j + ny * k), s = F[a] < 0;
    for (let q = 0; q < 3; q++) {
      if (F[a + sx[q]] < 0 === s) continue;
      const u = sx[(q + 1) % 3], w = sx[(q + 2) % 3], A = id[a], b = id[a - u], c = id[a - u - w], d = id[a - w];
      if (A < 0 || b < 0 || c < 0 || d < 0) continue;
      s ? idx.push(A, b, c, A, c, d) : idx.push(A, c, b, A, d, c);
    }
  }
  const g = geo(pos, uv, idx, cols); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}

// ---------- 合併：同材質的零件併成一個 mesh，手機才跑得動 ----------
const paint = (g, c) => { const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
function merge(gs, flip) {
  const pos = [], nor = [], uv = [], cols = [], idx = [], f = flip ? -1 : 1;
  for (const g of gs) {
    const o = pos.length / 3, { position: p, normal: n, uv: t, color: c } = g.attributes, I = g.index.array;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) * f, p.getY(i), p.getZ(i)); nor.push(n.getX(i) * f, n.getY(i), n.getZ(i)); uv.push(t.getX(i), t.getY(i)); c ? cols.push(c.getX(i), c.getY(i), c.getZ(i)) : cols.push(1, 1, 1); }
    for (let i = 0; i < I.length; i += 3) flip ? idx.push(o + I[i], o + I[i + 2], o + I[i + 1]) : idx.push(o + I[i], o + I[i + 1], o + I[i + 2]);
  }
  const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  A('position', pos, 3); A('normal', nor, 3); A('uv', uv, 2); A('color', cols, 3); g.setIndex(idx); return g;
}
const shift = (g, x, y, z) => g.translate(x, y, z);
// 細毛：每根 [位置, 方向, 長度, 粗細]，末端微微下垂
function fur(list, color, droop = .25) {
  const pos = [], uv = [], idx = [], cols = [], base = new THREE.Color(color), a = V(), b = V(), d = V(), c = new THREE.Color();
  for (const [p, dir, len, r] of list) {
    d.set(...dir).normalize(); a.crossVectors(d, Math.abs(d.y) > .9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(); b.crossVectors(d, a);
    const o = pos.length / 3, l = .75 + Math.random() * .5; c.copy(base).multiplyScalar(l);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
      const k = i * .55, R = r * (1 - k * .5), A = j * 2.094, u = Math.cos(A) * R, w = Math.sin(A) * R;
      pos.push(p[0] + d.x * len * k + a.x * u + b.x * w, p[1] + d.y * len * k - droop * len * k * k + a.y * u + b.y * w, p[2] + d.z * len * k + a.z * u + b.z * w); uv.push(0, 0); cols.push(c.r, c.g, c.b);
    }
    pos.push(p[0] + d.x * len, p[1] + d.y * len - droop * len, p[2] + d.z * len); uv.push(0, 0); cols.push(c.r, c.g, c.b);
    for (let j = 0; j < 3; j++) { const n = (j + 1) % 3; idx.push(o + j, o + n, o + n + 3, o + j, o + n + 3, o + j + 3, o + j + 3, o + n + 3, o + 6); }
  }
  return geo(pos, uv, idx, cols);
}
const R = (a, b) => a + Math.random() * (b - a);

// ---------- 翅鞘 ----------
// u：前→後，沿中縫 (j=0) 往外側包到腹側的反折緣
function elytron({ z0, L, W, H, yb, ex = 1, ey = 1, m = .42, e = 2.3, front = .86, rel = () => 0, col, nu = 110, nv = 56 }) {
  const pos = [], uv = [], idx = [], cols = [], n = nv + 2;
  for (let i = -1; i <= nu; i++) {
    const t = Math.max(0, i) / nu, u = 1 - (1 - t) ** 1.75, q = Math.max(0, (u - m) / (1 - m)), qh = Math.max(0, (u - .3) / .7);
    const w = W * (.8 + .13 * Math.sqrt(smooth(-.01, .1, u)) + .07 * smooth(0, .5, u)) * (1 - .015 * bell(u, .3, .2)) * Math.max(0, 1 - q ** e) ** (1 / e), h = H * (front + (1 - front) * smooth(0, .34, u)) * Math.max(0, 1 - qh ** 2.5) ** (1 / 1.75);
    const z = z0 - L * u, lip = i < 0 ? .86 : 1;
    for (let j = -1; j <= nv; j++) {
      const f = Math.max(0, j) / nv * 1.86, s = Math.sin(Math.min(f, Math.PI / 2)), c = Math.cos(Math.min(f, Math.PI / 2)), k = Math.max(0, f - Math.PI / 2) / .29;
      let x = w * s ** ex * (1 - .13 * k * k), y = yb + h * Math.max(0, c) ** ey - .05 * k * Math.min(1, w / W * 1.4);
      const r = i < 0 ? 0 : rel(x, u, c, x / (w || 1)) * Math.min(1, (1 - u) * 9); y += r * c ** .5; x += r * s * (1 - c);
      if (j < 0) y -= .05 * Math.min(1, w / W * 1.4);
      pos.push(x * (i < 0 ? .95 : 1), yb + (y - yb) * lip, z - (i < 0 ? .012 : 0)); uv.push(x + h * (1 - c) * .4, z);
      const cc = new THREE.Color(col(x, u, x / (w || 1), k, z)); cols.push(cc.r, cc.g, cc.b);
    }
  }
  for (let i = 0; i <= nu; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n); }
  return geo(pos, uv, idx, cols);
}

// 長戟大兜蟲的橄欖黃翅鞘與黑斑：畫在貼圖上，斑點邊緣才夠細
function hercMap(E) {
  const c = document.createElement('canvas'), w = c.width = 512, h = c.height = 1024, g = c.getContext('2d'), blot = (x, y, r, f, wob = .3) => {
    const a0 = Math.random() * 6, q = Math.random() * 6; g.fillStyle = f; g.beginPath();
    for (let i = 0; i <= 26; i++) { const a = i / 26 * 6.2832, k = r * (1 + wob * (.55 * Math.sin(a * 2 + a0) + .3 * Math.sin(a * 3 + q) + .2 * Math.sin(a * 5 + a0 * 2))); g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k * 1.12); } g.fill(); };
  g.fillStyle = '#7f7136'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { const x = Math.random() * w, y = Math.random() * h, r = 14 + Math.random() * 46, q = g.createRadialGradient(x, y, 0, x, y, r), k = ['120,104,44', '92,84,36', '146,126,64', '104,84,34'][i % 4]; q.addColorStop(0, `rgba(${k},.3)`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 5000; i++) { g.fillStyle = i % 3 ? 'rgba(50,42,14,.22)' : 'rgba(190,172,106,.16)'; g.fillRect(Math.random() * w, Math.random() * h, 1.6, 2.4); }
  const S = w / .8;                                       // 1 單位 = 640 像素
  for (const [x, u, r] of [[.17, .2, .036], [.36, .27, .028], [.27, .4, .04], [.43, .47, .026], [.13, .52, .022], [.3, .61, .036], [.44, .15, .018], [.2, .73, .028], [.37, .74, .019], [.1, .33, .012], [.25, .11, .014], [.5, .34, .012], [.29, .85, .015], [.4, .6, .01], [.18, .62, .009], [.33, .5, .009]]) { blot(x * S, (1 - (1 - u)) * E.L * S, r * S * 1.12, 'rgba(34,24,8,.45)'); blot(x * S, u * E.L * S, r * S, '#0d0905', .22); }
  for (let i = 0; i < 26; i++) blot(R(.05, .6) * S, R(.05, 1.2) * S, R(1.5, 4), 'rgba(16,11,5,.85)');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(1 / .8, S / h); t.offset.set(0, 1 - E.z0 * S / h); return t;
}

// ---------- 各品種 ----------
// y：身體離地高；e：翅鞘；pr：前胸背板；hz：頭的位置；legs：腿根的 z
const P = {
  kabuto: { y: .43, hz: .9, hy: -.02, body: '#1d0b06', tip: '#0d0504', pron: '#2c110a', leg: '#1a0a06', hair: '#a8672a', rough: .5, coat: .32, coatR: .38,
    e: { z0: .4, L: 1.27, W: .555, H: .375, yb: -.03, ex: 1, ey: .92 }, wing: .4, foot: 1 },
  titanus: { y: .42, hz: .82, hy: .0, body: '#140e0b', tip: '#0c0807', pron: '#17100d', leg: '#0b0908', hair: '#8a5a24', rough: .44, coat: .55, coatR: .28,
    e: { z0: .3, L: 1.3, W: .525, H: .355, yb: -.03, ex: .95, ey: .84, m: .5, e: 2.2, front: .88 }, wing: .3, foot: 1 },
  siva: { y: .44, hz: .84, hy: -.01, body: '#0f0b0a', tip: '#080606', pron: '#110c0b', leg: '#0f0b0a', hair: '#8a5a24', rough: .24, coat: .95, coatR: .1,
    e: { z0: .32, L: 1.3, W: .6, H: .39, yb: -.03, ex: 1, ey: .92, m: .5, e: 2.1, front: .87 }, wing: .4, foot: 1.03 },
  hercules: { y: .47, hz: .94, hy: -.09, body: '#090706', tip: '#060404', pron: '#0a0807', leg: '#0a0807', hair: '#c98a34', rough: .4, coat: .55, coatR: .26,
    e: { z0: .4, L: 1.3, W: .575, H: .4, yb: -.03, ex: 1, ey: .9 }, wing: .4, foot: 1.04 },
};

export function makeBeetle(id) {
  const c = P[id], root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), siva = id === 'siva', stag = id === 'titanus' || siva, herc = id === 'hercules', kab = id === 'kabuto';
  root.add(body); body.position.y = c.y; head.position.set(0, c.hy, c.hz); body.add(head);
  const opt = { roughness: c.rough, clearcoat: c.coat, clearcoatRoughness: c.coatR, roughnessMap: wear, vertexColors: true };
  const mBody = shell('#ffffff', { ...opt, bumpScale: .5 }), mLeg = shell('#ffffff', { ...opt, roughness: c.rough * .9, bumpScale: .4 });
  const mEye = new THREE.MeshPhysicalMaterial({ color: '#160b06', roughness: .12, clearcoat: 1, clearcoatRoughness: .05 });
  const mHair = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: .7, side: THREE.DoubleSide });
  const cB = new THREE.Color(c.body), cP = new THREE.Color(c.pron), cT = new THREE.Color(c.tip), furs = [], hfurs = [];
  const E = c.e, zr = E.z0 - E.L;

  // 胸、腹：腹節一圈圈，後端露出臀板
  const belly = sculpt([
    sect({ z0: zr + .005, z1: E.z0 + .06, w: u => E.W * .93 * mix(.86, 1, smooth(0, .4, u)), t: u => E.H * mix(.45, .62, u), b: u => mix(.13, .24, smooth(0, .7, u)) * (stag ? .95 : 1), y: () => E.yb - .03, p: 2.2, r0: .55, r1: .2,
      mod: (x, dy, z) => z < -.05 ? .012 * bell(((z + 9) / .155) % 1, .5, .11) : 0 }),
    sect({ z0: -.02, z1: .86, w: () => E.W * .74, t: () => .1, b: () => stag ? .22 : .25, y: () => -.06, p: 2.4, r0: .3, r1: .3 })],
    { h: .028, col: (x, y, z) => cB.clone().lerp(new THREE.Color('#6b3214'), y > .03 && z < E.z0 - .16 ? .5 : 0) });
  add(body, belly, mBody);
  for (let i = 0; i < 200; i++) { const z = R(-.1, .8), s = Math.random() < .5 ? 1 : -1; furs.push([[s * R(.2, E.W * .72), R(-.2, -.1), z], [s * R(.4, 1), -.45, R(-.6, .4)], R(.05, .1), .002]); }
  for (let i = 0; i < 90; i++) { const a = R(-1.2, 1.2); furs.push([[Math.sin(a) * E.W * .42, R(-.1, .02), zr + .07 * Math.abs(a)], [Math.sin(a) * .6, -.25, -1], R(.025, .05), .002]); }

  // 翅鞘：左右兩片，可以打開
  const mEly = shell('#ffffff', { ...opt, side: THREE.DoubleSide, emissive: '#e9d3a0', emissiveIntensity: 0, bumpScale: .55, ...(kab ? { roughness: .56, clearcoat: .22, clearcoatRoughness: .45, sheen: .2, sheenRoughness: .45, sheenColor: new THREE.Color('#a8562a') } : {}), ...(herc ? { roughness: .5, clearcoat: .4, map: hercMap(E) } : {}) });
  mEly.onBeforeCompile = q => {                          // 剛羽化的乳白色也要有明暗，看得出弧度與縱溝
    q.fragmentShader = q.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 upV = normalize((viewMatrix * vec4(.35, .85, .4, 0.)).xyz); float lit = dot(normal, upV) * .5 + .5;
      totalEmissiveRadiance *= mix(vec3(.3, .22, .14), vec3(1.), lit * lit) * (.75 + .25 * abs(dot(normal, normalize(vViewPosition))));`);
  };
  const col = (x, u, r, k) => {
    if (kab) { const q = new THREE.Color('#38130a').lerp(new THREE.Color('#150704'), Math.max(smooth(.6, 1, r) * .75, smooth(.75, 1, u) * .6, (1 - smooth(.008, .03, x)) * .8)); return q.multiplyScalar(1 + .14 * n3(x * 9, u * 9, 2) + .1 * n3(x * 30, u * 24, 5)).lerp(cT, k * .7); }
    if (stag) return new THREE.Color('#1a120e').multiplyScalar(1 + .2 * n3(x * 12, u * 10, 1));
    let b = Math.max(1 - smooth(.012, .026, x + .008 * n3(u * 30, 0, 0)), smooth(.968, .988, r + .008 * n3(u * 22, 1, 1)), smooth(.955, .985, u), 1 - smooth(.0, .025, u - .02 * n3(x * 14, 3, 3)), k);
    return new THREE.Color('#fff').lerp(new THREE.Color('#0b0806'), Math.min(1, b));
  };
  const rel = (x, u, cc, r) => {                         // 中縫、縱溝、肩瘤、外緣
    let y = -.012 * bell(x, 0, .009) + .005 * bell(x, .024, .012) - .006 * bell(x, .05, .01) + (stag ? .008 : .02) * bell(u, .1, .055) * bell(r, .72, .13) + .012 * bell(u, .84, .05) * bell(r, .5, .2) - .008 * bell(r, .975, .012);
    if (stag && !siva) y += .0008 * Math.cos(x * 70) * smooth(.06, .12, x) * smooth(.98, .8, r) * smooth(0, .1, u);
    if (kab) y += .003 * Math.cos(x * 46) * smooth(.06, .14, x) * smooth(.95, .7, r) * smooth(.04, .2, u) + .0015 * n3(x * 28, u * 26, 1);
    return y;
  };
  const eg = elytron({ ...E, rel, col });
  const ely = [1, -1].map(s => {
    const piv = new THREE.Group(), o = [.16 * s, E.yb + E.H * .72, E.z0 - .05]; piv.position.set(...o); piv.userData.o = o; body.add(piv);
    const g = shift(merge([eg], s < 0), .002 * s, 0, 0); add(piv, g, mEly, -o[0], -o[1], -o[2]); return piv;
  });
  // 後翅（平常收起來）
  const mWing = new THREE.MeshPhysicalMaterial({ color: '#c99a5c', transparent: true, opacity: .42, roughness: .3, side: THREE.DoubleSide, iridescence: .5, clearcoat: .6, depthWrite: false });
  const mVein = new THREE.MeshStandardMaterial({ color: '#5a2c12', roughness: .55 });
  const wg = (() => {                                    // 膜翅：前緣硬、後緣有波浪
    const pos = [], uv = [], idx = [], nx = 44, ny = 14;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
      const t = i / nx, v = j / ny, x = t * 1.95, lead = .26 * Math.sin(t * 2.2) - .1 * t ** 3, ch = (.3 + .52 * Math.sin(Math.PI * Math.min(1, t * .95 + .07))) * Math.max(0, 1 - t ** 6) ** .5;
      pos.push(x, .05 * Math.sin(t * 3) + .02 * Math.sin(v * 14 + t * 5) * v - .06 * v * v, -(-lead + ch * v * (1 + .03 * Math.sin(t * 30)))* 1); uv.push(t, v);
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j; idx.push(a, a + ny + 1, a + 1, a + 1, a + ny + 1, a + ny + 2); }
    const g = geo(pos, uv, idx), p = g.attributes.position, at = (i, j) => { const a = i * (ny + 1) + j; return [p.getX(a), p.getY(a) + .004, p.getZ(a)]; };
    const line = (f, r) => tube(Array.from({ length: 9 }, (_, i) => at(...f(i / 8).map(Math.round))), r, { n: 20, s: 5 });
    return [g, merge([line(t => [t * 42, 0], [.024, .018, .012, .005]), line(t => [t * 40, 1 + t * 2], [.016, .01, .004]), line(t => [t * 34, 1 + t * 8], [.013, .008, .003]), line(t => [t * 26, 2 + t * 11], [.012, .007, .003]), line(t => [t * 15, 3 + t * 10], [.01, .006, .003]), line(t => [22 + t * 8, t * 7], [.007, .004])])];
  })();
  const wings = [1, -1].map(s => {
    const piv = new THREE.Group(); piv.position.set(.2 * s, E.yb + E.H * .62, .24); body.add(piv); piv.visible = false;
    add(piv, merge([wg[0]], s < 0), mWing).castShadow = false; add(piv, merge([wg[1]], s < 0), mVein); return piv;
  });
  // 小盾片
  const sy = E.yb + E.H * (E.front || .86);
  add(body, sculpt([{ k: .01, box: [-.13, -.04, -.12, .13, .04, .08], d: (x, y, z) => Math.max(Math.hypot(Math.max(0, Math.abs(x) - .085 * smooth(-.12, .03, z)), Math.max(0, Math.abs(z + .02) - .075)) - .022, Math.abs(y + 2.2 * (x * x + z * z)) - .014) }], { h: .011, col: () => cB }), mBody, 0, sy - .004, E.z0 + .0);

  // 前胸背板（兜蟲的胸角直接從背板長出來）
  const pz0 = E.z0 - .015, pz1 = stag ? .85 : .95, groove = (x, dy, z) => .012 * bell(z, pz0 + .035, .011) + .01 * bell(z, pz1 - .035, .011);
  const pw = kab ? u => .535 * (1 - .36 * smooth(.3, 1.05, u) - .02 * smooth(.25, 0, u)) : herc ? u => .55 * (1 - .36 * smooth(.3, 1, u) - .03 * smooth(.25, 0, u))  : siva ? u => .6 * (1 - .13 * smooth(.45, 1, u) - .16 * smooth(.4, 0, u)) : u => .545 * (1 - .05 * smooth(.5, 1, u) - .07 * smooth(.35, 0, u));
  const pt = kab ? u => .35 * (1 - .3 * smooth(.3, 1, u)) : herc ? u => .42 * (1 - .22 * smooth(.45, 1, u)) : u => .355 * (1 - .2 * smooth(.45, 1, u) - .06 * smooth(.25, 0, u));
  const pr = [sect({ z0: pz0, z1: pz1, w: pw, t: pt, b: () => stag ? .19 : .2, y: () => E.yb + (stag ? .005 : .01), p: stag ? 2.3 : 2.15, r0: stag ? .2 : .14, r1: stag ? .3 : .46, mod: groove })];
  if (siva) both(s => pr.push(curve(mir([[.5, -.01, .56], [.62, -.02, .53], [.7, -.03, .47]], s), [.075, .04, .01], { k: .06, n: 6 }), curve(mir([[.46, -.01, .78], [.55, -.01, .82], [.6, -.015, .84]], s), [.07, .035, .01], { k: .06, n: 5 })));     // 胸側尖刺
  if (kab) { pr.push(curve([[0, .22, .62], [0, .36, .78], [0, .46, .95]], [.15, .06, .044], { k: .13 })); both(s => pr.push(curve(mir([[0, .455, .94], [.05, .51, 1.03], [.115, .555, 1.1]], s), [.046, .034, .011], { k: .05, n: 8 }))); }
  if (herc) {
    pr.push(curve([[0, .15, .55], [0, .3, .95], [0, .405, 1.45], [0, .375, 2.05], [0, .22, 2.6], [0, .06, 2.9]], [.27, .165, .098, .078, .064, .03], { k: .2, n: 34, flat: 1.12 }));
    both(s => { pr.push(curve(mir([[.05, .35, 1.2], [.17, .37, 1.32], [.22, .36, 1.38]], s), [.06, .035, .01], { k: .04, n: 8 })); pr.push(curve(mir([[.02, .1, 2.82], [.055, .035, 2.9]], s), [.03, .012], { k: .02, n: 4 })); });
  }
  add(body, sculpt(pr, { h: herc ? .0165 : .0155, col: (x, y, z) => cP.clone().lerp(cT, kab ? smooth(.36, .5, y) * .7 + smooth(.3, .52, Math.abs(x)) * .5 : 0).multiplyScalar(1 + .16 * n3(x * 9, y * 9, z * 9)), mod: (x, y, z) => (stag ? .0002 : .0007) * n3(x * 34, y * 34, z * 34) + (stag ? .007 * bell(x, 0, .05) * smooth(.2, .33, y) : 0) }), mBody);
  if (herc) for (let i = 0; i < 1100; i++) {             // 胸角下方的金色絨毛
    const t = Math.random() ** .85, z = 1.02 + t * 1.55, yc = z < 1.45 ? mix(.31, .405, smooth(.95, 1.45, z)) : mix(.405, .24, smooth(1.45, 2.7, z) ** 1.1), r = mix(.135, .066, smooth(0, .6, t)), a = R(-.75, .75);
    furs.push([[Math.sin(a) * r * .8, yc - Math.cos(a) * r * 1.0, z], [Math.sin(a) * .7, -1, R(.1, .7)], R(.045, .085) * (1 - t * .35), .0036]);
  }
  add(body, fur(furs, c.hair), mHair);

  // 頭、角、大顎
  const hp = [], hw = stag ? .43 : .2, ez = stag ? .16 : .13, ey = stag ? .05 : 0, bits = [], T = (pts, r, o) => bits.push(paint(tube(pts, r, { s: 9, ...o }), c.body));
  if (!stag) {
    hp.push(ball([0, -.02, .06], [.215, .15, .2]), ball([0, -.065, .24], [.13, .06, .12], { k: .08 }));
    both(s => hp.push(curve(mir([[.12, -.03, .16], [.2, -.02, .19]], s), [.05, .025], { k: .05, n: 4 }), curve(mir([[.05, -.07, .32], [.075, -.06, .37]], s), [.04, .025], { k: .03, n: 4 })));   // 眼前的小突起、兩尖的唇基
  }
  if (kab) {
    hp.push(curve([[0, -.01, .1], [0, .09, .42], [0, .27, .84], [0, .58, 1.15]], [.155, .088, .072, .08], { k: .12, n: 22, flat: 1.08 }));
    both(s => hp.push(curve(mir([[0, .56, 1.13], [.15, .72, 1.25], [.31, .9, 1.29]], s), [.076, .06, .046], { k: .05, n: 12 }), curve(mir([[.28, .87, 1.285], [.345, 1.02, 1.28], [.345, 1.15, 1.2]], s), [.045, .036, .011], { k: .045, n: 10 }), curve(mir([[.28, .87, 1.285], [.42, .93, 1.31], [.555, .955, 1.25]], s), [.045, .036, .011], { k: .045, n: 10 })));
  }
  if (herc) {
    hp.push(curve([[0, -.02, .1], [0, -.06, .5], [0, -.03, 1.0], [0, .13, 1.45], [0, .4, 1.72]], [.15, .088, .07, .052, .014], { k: .12, n: 30, flat: 1.15 }));
    hp.push(curve([[0, -.02, .84], [0, .1, .87]], [.05, .014], { k: .05, n: 4 }), curve([[0, .06, 1.25], [0, .19, 1.22]], [.045, .012], { k: .05, n: 4 }), curve([[0, .21, 1.53], [0, .29, 1.48]], [.035, .01], { k: .04, n: 4 }));
  }
  if (siva) {
    hp.push(sect({ z0: -.1, z1: .42, w: u => .45 * (1 - .1 * smooth(.35, 0, u) - .14 * smooth(.6, 1, u)), t: u => .26 * (1 - .4 * smooth(.35, 1, u)), b: () => .17, p: 2.2, r0: .3, r1: .4, k: .05, mod: (x, dy, z) => .07 * bell(x, 0, .22) * smooth(.14, .4, z) * (dy > 0 ? 1 : 0) }), ball([0, -.03, .43], [.15, .05, .07], { k: .05 }));
    both(s => {
      hp.push(curve(mir([[.36, .02, .05], [.5, .02, .03], [.585, .01, -.03]], s), [.095, .05, .012], { k: .06, n: 6 }));                       // 眼後尖刺
      hp.push(curve(mir([[.27, .03, .26], [.41, .05, .55], [.485, .09, .95], [.45, .14, 1.36], [.31, .17, 1.69], [.12, .17, 1.88]], s), [.165, .115, .085, .075, .066, .014], { flat: .85, k: .06, n: 40 }));
      hp.push(curve(mir([[.4, .05, .6], [.29, .07, .69], [.2, .085, .74]], s), [.095, .055, .012], { flat: .85, k: .05, n: 8 }));
      for (const [x, y, z, l] of [[.42, .15, 1.4, .1], [.36, .16, 1.55, .1], [.26, .17, 1.7, .08]]) hp.push(curve(mir([[x, y, z], [x - l - .04, y + .01, z + .03]], s), [.052, .01], { flat: .85, k: .035, n: 4 }));
    });
  }
  if (stag && !siva) {
    hp.push(sect({ z0: -.1, z1: .4, w: u => .47 * (1 - .06 * smooth(.4, 0, u) - .1 * smooth(.62, 1, u)), t: u => .275 * (1 - .22 * smooth(.45, 1, u)), b: () => .17, p: 2.35, r0: .3, r1: .4, k: .05, mod: (x, dy, z) => .055 * bell(x, 0, .19) * smooth(.12, .4, z) * (dy > 0 ? 1 : 0) }));
    hp.push(ball([0, -.03, .41], [.13, .05, .07], { k: .05 }));
    both(s => {
      hp.push(curve(mir([[.29, .03, .25], [.41, .02, .55], [.43, .03, .88], [.37, .08, 1.22], [.25, .16, 1.46], [.135, .23, 1.58]], s), [.17, .135, .108, .088, .06, .015], { flat: .95, k: .06, n: 30 }));
      hp.push(curve(mir([[.38, .02, .6], [.27, .03, .68], [.155, .05, .69]], s), [.11, .07, .015], { flat: .9, k: .05, n: 8 }));        // 基部大內齒
      for (const [x, z, l] of [[.355, .84, .045], [.355, .93, .05], [.345, 1.02, .05], [.325, 1.11, .045], [.295, 1.2, .04]]) hp.push(curve(mir([[x, .025 + .1 * smooth(.88, 1.35, z), z], [x - l - .035, .04 + .1 * smooth(.88, 1.35, z), z + .012]], s), [.042, .01], { flat: .8, k: .03, n: 3 }));
      hp.push(curve(mir([[.24, .15, 1.42], [.15, .15, 1.42]], s), [.042, .009], { flat: .8, k: .035, n: 3 }));
      hp.push(curve(mir([[.4, 0, .06], [.47, 0, .2]], s), [.06, .035], { flat: .7, k: .05, n: 4 }));
    });
  }
  add(head, sculpt(hp, { h: .0145, col: (x, y, z) => cB.clone().lerp(cT, smooth(.3, 1.1, z) * .8).multiplyScalar(1 + .15 * n3(x * 10, y * 10, z * 10)), mod: (x, y, z) => .0005 * n3(x * 36, y * 36, z * 36) }), mBody);
  both(s => {
    add(head, blob(.05, .052, .06, { su: 24, sv: 16 }), mEye, s * hw * (stag ? 1.03 : .96), ey, ez - .02);
    // 觸角：柄節、念珠狀鞭節、三片鰓葉
    const x0 = hw * .82, q = p => mir(p, s), st = stag ? .06 : 0;
    T(q([[x0, -.06, ez + .06], [x0 + .1 + st, -.05, ez + .14], [x0 + .18 + st, -.05, ez + .2]]), [.014, .017, .024], { n: 12 });
    const beads = Array.from({ length: 15 }, (_, i) => i % 2 ? .012 : .019); T(q([[x0 + .18 + st, -.05, ez + .2], [x0 + .2 + st, -.055, ez + .28], [x0 + .16 + st, -.06, ez + .36]]), beads, { n: 30 });
    for (let k = 0; k < 3; k++) { const a = .25 + k * .22, l = stag ? .085 : .12, px = x0 + .155 + st, pz = ez + .355 + (stag ? k * .02 : 0); T(q([[px, -.06, pz], [px - Math.sin(a) * l * .5, -.062, pz + Math.cos(a) * l * .55], [px - Math.sin(a) * l, -.065, pz + Math.cos(a) * l]]), [.014, .026, .016], { n: 8, flat: .5 }); }
    // 小顎鬚、下唇鬚
    T(q([[.08, -.12, .22], [.13, -.15, .32], [.115, -.17, .4]]), [.013, .016, .019, .01], { n: 14 }); T(q([[.04, -.12, .24], [.06, -.16, .33]]), [.011, .013, .008], { n: 8 });
  });
  add(head, merge(bits), mLeg);
  for (let i = 0; i < 260; i++) hfurs.push([[R(-.08, .08), -.1, R(.2, stag ? .42 : .33)], [R(-.3, .3), -.35, 1], R(.05, .1), .003]);       // 刷狀口器，舔樹液用
  add(head, fur(hfurs, '#b8752c'), mHair);

  // 六隻腳：腿節、脛節、五節跗節、雙爪
  const legs = [], Y = -c.y, k = c.foot, fur6 = [];
  const LG = [ // 根、膝、踝、爪基（身體座標，右側）
    [[.24, -.13, .64], [.62, .0, .86], [.9, Y + .1, 1.2], [1.0, Y + .022, 1.55]],
    [[.27, -.14, .16], [.76, .0, .2], [1.12, Y + .1, .06], [1.42, Y + .022, -.04]],
    [[.25, -.14, -.16], [.68, .02, -.42], [.98, Y + .11, -.88], [1.16, Y + .022, -1.26]]];
  LG.forEach(([o, kn, an, fo], i) => {
    let G = []; const t3 = (a, b, t, up = 0) => a.map((v, n) => mix(v, b[n], t) + (n === 1 ? up : 0)), rl = p => p.map((v, n) => (v - o[n]) * (n ? 1 : k)), f = ps => ps.map(rl);
    const add1 = (ps, r, op, cl = c.leg) => G.push(paint(tube(f(ps), r, op), cl)), K = stag ? .82 : 1;
    add1([o, t3(o, kn, .5, .025), kn], [.085 * K, .112 * K, .1 * K, .062 * K], { n: 22, s: 14, flat: .72 }, c.body);
    add1([t3(kn, o, .06), kn, t3(kn, an, .05)], [.05 * K, .058 * K, .046 * K], { n: 8, s: 12 });
    const out = [an[2] - kn[2], 0, -(an[0] - kn[0])], ol = Math.hypot(out[0], out[2]); out[0] /= ol; out[2] /= ol; if (out[0] * (i ? -1 : 1) + (i === 2 ? 0 : 0) < 0 && i !== 0) { out[0] *= -1; out[2] *= -1; } if (i === 0 && out[0] < 0) { out[0] *= -1; out[2] *= -1; }
    add1([kn, t3(kn, an, .5, .03), an], i ? [.036 * K, .044 * K, .05 * K, .06 * K] : [.036 * K, .05 * K, .06 * K, .062 * K], { n: 24, s: 12, flat: .75 });
    const spike = (t, l, sg, r = .026, dn = .35) => { const b = t3(kn, an, t, .03 * Math.sin(t * 3.1)), dx = (an[0] - kn[0]) / ol, dz = (an[2] - kn[2]) / ol; add1([b, [b[0] + sg * out[0] * l * .6 + dx * l * .3, b[1] - l * dn * .4, b[2] + sg * out[2] * l * .6 + dz * l * .3], [b[0] + sg * out[0] * l + dx * l * .8, b[1] - l * dn, b[2] + sg * out[2] * l + dz * l * .8]], [r, r * .6, .003], { n: 6, s: 7 }); };
    if (i) { spike(.48, .075, 1); spike(.52, .055, -1, .02); if (!stag) spike(.74, .06, 1, .022); for (const [l, sg] of [[.1, 1], [.085, -1], [.06, .35]]) spike(.97, l, sg, .025, .5); }
    else { for (const [t, l] of stag ? [[.4, .04], [.55, .045], [.7, .05], [.83, .06], [.97, .1]] : [[.48, .08], [.72, .1], [.95, .13]]) spike(t, l, 1, .036, .1); spike(.95, .08, -1, .02, .4); }
    const shank = G; G = [];
    const bend = t => t3(an, fo, t, -.02 * Math.sin(Math.PI * Math.min(1, t * 1.05)) * .7);
    for (let n = 0; n < 5; n++) { const a = bend(n / 5 * .98), b = bend((n + 1) / 5 * .98 - .015), q = n === 4 ? .8 : 1; add1([a, t3(a, b, .5), b], [.012, .017 * q, .021 * q, .024 * q], { n: 8, s: 8 }); for (const e of [1, -1]) add1([[b[0], b[1] - .005, b[2]], [b[0] + (b[0] - a[0]) * .5 + e * out[0] * .022, b[1] - .008, b[2] + (b[2] - a[2]) * .5 + e * out[2] * .022]], [.009, .002], { n: 2, s: 5 }); }
    const e0 = bend(.96), dx = fo[0] - an[0], dz = fo[2] - an[2], dl = Math.hypot(dx, dz), D = [dx / dl, dz / dl];
    both(e => add1([e0, [e0[0] + D[0] * .045 - D[1] * .04 * e, e0[1] + .022, e0[2] + D[1] * .045 + D[0] * .04 * e], [e0[0] + D[0] * .095 - D[1] * .062 * e, Y + .002, e0[2] + D[1] * .095 + D[0] * .062 * e]], [.016, .013, .003], { n: 9, s: 7 }));
    for (let n = 0; n < 46; n++) { const t = R(.1, .98), b = t3(kn, an, t, .02), e = Math.random() < .5 ? 1 : -1; fur6.push([rl([b[0] + out[0] * .03 * e, b[1], b[2] + out[2] * .03 * e]), [out[0] * e + dx, -.4, out[2] * e + dz], R(.04, .07), .0024, i]); }
    const A = rl(an), hair = fur(fur6.filter(x => x[4] === i), c.hair), lg = merge(shank), ft = shift(merge(G), -A[0], -A[1], -A[2]), F = rl(fo).map((v, n) => v - A[n]);
    both(s => { const g = new THREE.Group(); g.position.set(o[0] * s, o[1], o[2]); body.add(g); add(g, s > 0 ? lg : merge([lg], 1), mLeg); add(g, s > 0 ? hair : merge([hair], 1), mHair).castShadow = false; const ankle = new THREE.Group(); ankle.position.set(A[0] * s, A[1], A[2]); g.add(ankle); add(ankle, s > 0 ? ft : merge([ft], 1), mLeg); legs.push({ g, ankle, s, i, ph: (i + (s > 0 ? 0 : 1)) % 2 * Math.PI, shin: V(A[0] * s, A[1], A[2]), foot: V(F[0] * s, F[1], F[2]) }); });
  });

  root.userData = { id, body, head, ely, wings, legs, mEly, y: c.y };
  return root;
}
// 倒木是半徑 2.7 的圓柱，離中線越遠地面越低，樹皮稜線約高出 .085；ground 可換成別的地形
const LOG = 2.7, onLog = (x, z) => Math.sqrt(Math.max(.5, LOG * LOG - Math.min(z * z, 4))) - LOG + .085;
const eu = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), pt = V(), base = V(), ax = V(), mw = new THREE.Matrix4();
// 姿勢更新：walk 0~1 走路、open 0~1 展翅、crouch 壓低、nod 頭角上挑
export function poseBeetle(b, t, { walk = 0, open = 0, crouch = 0, nod = 0, ground = onLog } = {}) {
  const u = b.userData; let bob = Math.sin(t * 2) * .008 - crouch * .1 + walk * .015 * Math.sin(t * 26), pitch = crouch * .1 - nod * .35;
  u.body.rotation.x = pitch;
  u.head.rotation.x = Math.sin(t * 1.3) * .03 + crouch * .16 - nod * .3;
  b.updateWorldMatrix(true, false); mw.copy(b.matrixWorld); const m = mw.elements, plant = ground && m[5] > .6 ? Math.max(0, 1 - Math.max(0, m[13]) * 2.5) : 0;      // 被挑飛、翻倒時腳就放鬆
  if (plant) bob += ground(m[12], m[14] * .5) * plant;                                  // 身體跟著地面高低
  u.body.position.y = u.y + bob;
  // 把關節 v（相對於 o 點，o 離地原高 h）轉到「地面 + 原高」：先問那個位置的地面多高，再決定俯仰角
  const aim = (v, q, o, dy, out) => {
    let a = 0; const d = Math.hypot(v.x, v.z), R0 = Math.hypot(d, v.y), a0 = Math.asin(v.y / R0); ax.set(-v.z / d, 0, v.x / d);
    for (let k = 0; k < 3; k++) {
      pt.copy(v).applyAxisAngle(ax, a).applyQuaternion(q).add(o);
      const wz = pt.z * Math.cos(pitch) + pt.y * Math.sin(pitch), gy = plant ? ground(m[0] * pt.x + m[8] * wz + m[12], m[2] * pt.x + m[10] * wz + m[14]) * plant : 0;
      a = Math.asin(Math.max(-.98, Math.min(.98, (v.y + Math.max(-1, Math.min(.6, gy + dy(pt.z)))) / R0))) - a0;
    }
    return out.setFromAxisAngle(ax, a);
  };
  for (const l of u.legs) {
    const w = Math.sin(t * 13 + l.ph), step = walk * Math.max(0, Math.cos(t * 13 + l.ph)) * .25;
    q0.setFromEuler(eu.set(0, walk * w * .28, l.s * step));
    aim(l.shin, q0, l.g.position, z => Math.sin(pitch) * z - bob, q1); l.g.quaternion.copy(q0).multiply(q1);
    // 跗節另外彎，讓腳爪貼著地面
    pt.copy(l.shin).applyQuaternion(l.g.quaternion).add(l.g.position); base.copy(pt); const rise = base.y - l.g.position.y - l.shin.y;
    aim(l.foot, q0, base, z => Math.sin(pitch) * z - bob - rise, q1); l.ankle.quaternion.copy(l.g.quaternion).invert().multiply(q0).multiply(q1);
  }
  [1, -1].forEach((s, i) => {
    const e = u.ely[i], o = e.userData.o; e.position.set(o[0] + s * open * .1, o[1] + open * .07, o[2] - open * .13); e.rotation.set(open * .5, -s * open * 1.05, s * open * .35, 'YXZ');               // 往外張、往上抬
    u.wings[i].visible = open > .25;
    u.wings[i].rotation.set(0, -s * (1 - open) * 1.2, s * open * (Math.sin(t * 70) * .35 + .15));
  });
}

// ---------- 幼蟲、前蛹、蛹 ----------
// 半透明的皮膚：邊緣薄、會透光；自發光跟著頂點色走
function flesh(color, o = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: .46, clearcoat: .3, clearcoatRoughness: .38, bumpMap: pits, bumpScale: .3, vertexColors: true, ...o });
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float thin = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition)));
      totalEmissiveRadiance *= vColor * (.55 + 1.9 * thin * thin);`);
  };
  return m;
}
// 沿身體曲線的皮：半徑隨位置 t 與角度 a 變化（a=0 背、π 腹）
function skin(cv, rad, col, n = 300, s = 72) {
  const pos = [], uv = [], idx = [], cols = [], x = V(1, 0, 0);
  const ring = (t, a) => { const c = cv(t), e = .001, d = cv(Math.min(1, t + e)).sub(cv(Math.max(0, t - e))).normalize(), up = V().crossVectors(d, x), r = rad(t, a); return c.addScaledVector(x, Math.sin(a) * r).addScaledVector(up, Math.cos(a) * r * (Math.cos(a) < 0 ? .9 : 1)); };
  for (let i = 0; i <= n; i++) { const t = (1 - Math.cos(Math.PI * i / n)) / 2 * .5 + i / n * .5; for (let j = 0; j < s; j++) { const a = Math.PI * 2 * j / s, p = ring(t, a), c = new THREE.Color(col(t, a)); pos.push(p.x, p.y, p.z); uv.push(t * 3, j / s * 2); cols.push(c.r, c.g, c.b); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) { const a = i * s + j, b = i * s + (j + 1) % s; idx.push(a, b + s, b, a, a + s, b + s); }
  const g = geo(pos, uv, idx, cols); g.userData.ring = ring; return g;
}

export function makeLarva(pre) {                       // pre = true 是前蛹：變黃、變皺、身體伸直
  const g = new THREE.Group(), span = pre ? 2.3 : 4.3, Rd = pre ? 1.05 : .7, N = 12;
  const m = flesh('#ffffff', { emissive: pre ? '#6b3c10' : '#6a5a40', emissiveIntensity: .32, roughness: pre ? .5 : .42 });
  const cv = t => { const a = -span / 2 + span * t; return V(0, Math.sin(a) * Rd * 1.05, -Math.cos(a) * Rd); };
  const env = t => (pre ? .37 : .4) * (1 + .1 * Math.sin(t * Math.PI) + (pre ? 0 : .06) * smooth(.4, .15, t)) * (1 - .3 * smooth(.72, 1, t)) * (1 + (pre ? .02 : .1) * bell(t, .12, .13)) * Math.max(0, 1 - ((.11 - Math.min(t, .11)) / .11) ** 2.3) ** .5 * Math.max(0, 1 - (Math.max(0, t - .955) / .045) ** 2 * .6);
  const rad = (t, a) => {
    const back = .5 + .5 * Math.cos(a), sw = smooth(.27, .2, t);                      // sw：尾端圓鼓、沒有皺褶
    const seg = t * N, f = seg - Math.floor(seg), k = Math.abs(Math.sin(Math.PI * seg));
    let r = 1 - (pre ? .15 : .13) * (1 - k ** .55) * (1 - sw * .75);
    r -= (pre ? .05 : .042) * (bell(f, .34 + .03 * Math.sin(a * 3), .045) + bell(f, .68, .05)) * smooth(.3, .75, back) * (1 - sw);        // 每節背面再分三褶
    r += .035 * bell(Math.abs(a > Math.PI ? 2 * Math.PI - a : a), 1.95, .28) * k * (1 - sw);           // 側邊的肉褶
    r += (pre ? .016 : .009) * n3(Math.cos(a) * 5, Math.sin(a) * 5, t * 60) + (pre ? .009 : .004) * n3(Math.cos(a) * 14, Math.sin(a) * 14, t * 150);
    r -= .03 * bell(t, .03, .02) * bell(Math.cos(a), -.3, .25);
    return env(t) * r;
  };
  const W0 = new THREE.Color(pre ? '#d9b878' : '#ecd6b6'), W1 = new THREE.Color(pre ? '#b98242' : '#b59a6a'), G0 = new THREE.Color(pre ? '#a8743a' : '#5f5a55'), G1 = new THREE.Color(pre ? '#7d4e24' : '#1f1a18');
  const col = (t, a) => {
    const k = Math.abs(Math.sin(Math.PI * t * N)), back = Math.cos(a), q = W0.clone().lerp(W1, (1 - k ** .6) * .75);
    q.lerp(W1, .25 * (.5 + .5 * n3(back * 4, Math.sin(a) * 4, t * 22)));
    const rear = smooth(.36, .13, t + .03 * n3(back * 3, Math.sin(a) * 3, t * 12)); q.lerp(G0, rear * (pre ? .4 : .85));
    q.lerp(G1, (pre ? .4 : .68) * smooth(.35, .15, t) * smooth(.0, .06, t) * smooth(-.1, .5, .4 + n3(back * 2.4, Math.sin(a) * 2.4, t * 14)));    // 透出來的黑色腸道
    q.lerp(G0, .28 * bell(back, 1, .05) * smooth(.95, .7, t));                       // 背血管
    return q;
  };
  const sk = skin(cv, rad, col), ring = sk.userData.ring; add(g, sk, m);

  // 頭殼：蛻裂線、大顎、觸角
  const a1 = span / 2, H = new THREE.Group(), e = cv(1), k0 = pre ? .06 : .1; H.position.set(0, e.y + Math.cos(a1) * k0, e.z + Math.sin(a1) * k0); g.add(H); H.rotation.x = pre ? .7 : 2.0;
  const hd = shell('#ffffff', { roughness: .52, clearcoat: .3, clearcoatRoughness: .35, vertexColors: true, roughnessMap: wear });
  const h0 = new THREE.Color('#4a1a09'), h1 = new THREE.Color('#2a0d05');
  const hp = [ball([0, 0, 0], [.255, .225, .21]), ball([0, .05, .1], [.17, .13, .12]), ball([0, -.07, .19], [.12, .06, .07], { k: .04 }), ball([0, -.1, .26], [.085, .035, .05], { k: .02 })];
  both(s => hp.push(ball([s * .16, -.09, .13], [.075, .07, .08], { k: .04 })));
  add(H, sculpt(hp, { h: .016, col: (x, y, z) => h0.clone().lerp(h1, smooth(.12, .3, z) * .8 + .25 * n3(x * 12, y * 12, z * 12)), mod: (x, y, z) => .006 * bell(Math.abs(x) - Math.max(0, z) * .55, 0, .008) * smooth(0, .1, y) + .004 * n3(x * 20, y * 20, z * 20) }), hd);
  const jaw = []; both(s => { jaw.push(curve(mir([[.15, -.1, .16], [.155, -.13, .28], [.06, -.145, .37]], s), [.07, .055, .016], { flat: .8, k: .02, n: 10 }), curve(mir([[.13, -.13, .27], [.05, -.14, .3]], s), [.035, .012], { k: .03, n: 4 })); });
  add(H, sculpt(jaw, { h: .013, col: () => '#0d0503' }), hd);
  const small = [], hairs = []; both(s => { small.push(paint(tube(mir([[.18, -.04, .13], [.25, -.03, .22], [.25, -.05, .32]], s), [.02, .016, .02, .014, .017, .007], { n: 20, s: 8 }), '#8a4a1c'), paint(tube(mir([[.08, -.16, .16], [.1, -.2, .24]], s), [.022, .014, .006], { n: 8, s: 8 }), '#8a4a1c')); });
  add(H, merge(small), hd);
  const hh = []; for (let i = 0; i < 90; i++) { const a = R(0, 6.28), b = R(-.2, 1.2), d = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]; hh.push([[d[0] * .245, d[1] * .23, d[2] * .215], d, R(.05, .1), .0026]); }
  add(H, fur(hh, '#a8642a'), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide }));

  // 胸足三對：各三節、末端尖爪
  const L = [], C = V(); both(s => { for (let i = 0; i < 3; i++) {
    const t = .935 - i * .068, p = ring(t, Math.PI - s * .55), c = cv(t), out = p.clone().sub(c).normalize(), d = cv(t + .01).sub(cv(t - .01)).normalize(), sl = pre ? .75 : 1;
    const at = (o, f, x) => { const q = p.clone().addScaledVector(out, o * sl).addScaledVector(d, f); q.x += s * x; return q; };
    L.push(paint(tube([at(-.05, 0, 0), at(.09, -.01, .05), at(.17, .0, .07)], [.075, .06, .046, .05], { n: 16, s: 12 }), pre ? '#b5742f' : '#b8702c'), paint(tube([at(.16, 0, .07), at(.27, .035, .05), at(.33, .06, .03)], [.044, .046, .03, .034], { n: 14, s: 10 }), '#9a5420'), paint(tube([at(.32, .058, .03), at(.41, .1, -.01), at(.47, .15, -.03)], [.03, .024, .004], { n: 12, s: 8 }), '#4a1c0a'));
    for (let k = 0; k < 34; k++) { const o = R(.03, .4), a = R(0, 6.28), q = at(o, o * .15, .05); hairs.push([[q.x + Math.cos(a) * .035, q.y + Math.sin(a) * .035, q.z], [Math.cos(a), Math.sin(a) + out.y * .6, out.z], R(.04, .08), .0024]); }
  } });
  add(g, merge(L), hd);

  // 氣孔：C 形的褐色環
  const S = []; both(s => { for (let i = 0; i < N; i++) { if (i === 10) continue; const t = (i + (i ? .5 : .95)) / N; if (t > .97) continue; const a = s * 1.5, p = ring(t, a), c = cv(t), o = p.clone().sub(c).normalize(), d = cv(t + .01).sub(cv(t - .01)).normalize(), w = V().crossVectors(o, d).normalize(), r = i < 2 ? .036 : .03; p.addScaledVector(o, -.004);
    S.push(paint(tube(Array.from({ length: 9 }, (_, j) => { const b = .5 + j / 8 * 5.3; return p.clone().addScaledVector(d, Math.cos(b) * r * .75).addScaledVector(w, Math.sin(b) * r); }), [.011, .014, .011], { n: 20, s: 7 }), '#7a3a14'));
    const dot = blob(.018, .018, .018, { su: 10, sv: 6 }); dot.translate(p.x - o.x * .01, p.y - o.y * .01, p.z - o.z * .01); S.push(paint(dot, '#b98a55')); } });
  add(g, merge(S), hd);
  // 全身細毛，尾端腹面最密
  const hr = (t, a, l, w = .0024) => { const p = ring(t, a), o = p.clone().sub(cv(t)).normalize(); hairs.push([[p.x, p.y, p.z], [o.x + R(-.35, .35), o.y + R(-.35, .35), o.z + R(-.35, .35)], l, w]); };
  for (let i = 0; i < (pre ? 500 : 900); i++) hr(R(.03, .97), R(0, 6.28), R(.035, .1));
  for (let i = 0; i < 320; i++) hr(R(.01, .1), Math.PI + R(-1.3, 1.3), R(.04, .09), .003);
  add(g, fur(hairs, pre ? '#a86f34' : '#b98a4e', .1), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide })).castShadow = false;
  return g;
}

export function makePupa(kind = 'kabuto') {           // 角或大顎依品種不同                           // 直立、腹面朝 +Z
  const g = new THREE.Group(), ab = new THREE.Group(); g.add(ab); ab.position.y = .1;
  const o = { roughness: .4, clearcoat: .42, clearcoatRoughness: .3, bumpScale: .25 };
  const m = flesh('#ffffff', { ...o, emissive: '#8a4210', emissiveIntensity: .16 }), m2 = flesh('#ffffff', { ...o, emissive: '#7a3508', emissiveIntensity: .14 }), dk = flesh('#ffffff', { ...o, roughness: .25, emissive: '#301004', emissiveIntensity: .1 });
  const A = new THREE.Color('#a9561a'), Bc = new THREE.Color('#c67c37'), D = new THREE.Color('#6a2f0e'), K = new THREE.Color('#4a200c');
  const tone = (x, y, z) => A.clone().lerp(Bc, .5 + .55 * n3(x * 3.1, y * 3.1, z * 3.1 + 7)).lerp(D, .22 * smooth(.1, .8, n3(x * 9, y * 9, z * 9)));
  // 腹部：一節節收窄，節間凹、背面有橫皺，末端有小尾突
  const T = 1.42, N = 7, cv = t => V(0, .14 - t * (T + .14), -.02 - .17 * Math.sin(t * 2.5) + t * t * .22);
  const rad = (t, a) => {
    const q = t * N, k = Math.abs(Math.sin(Math.PI * q)), f = q - Math.floor(q), sd = Math.abs(Math.sin(a));
    return (.53 * Math.max(0, 1 - t ** 2.5) ** .62 + .03 * (1 - t)) * (.9 + .105 * k ** .5) * (.84 + .16 * sd * sd) * (1 - .014 * bell(f, .72, .05) * (1 - sd * .4) + .012 * bell(Math.abs(Math.cos(a)), 0, .22) * k + .005 * n3(Math.cos(a) * 9, Math.sin(a) * 9, t * 40)) * smooth(-.05, .05, t) * mix(.88, 1, smooth(.02, .24, t));
  };
  add(ab, skin(cv, rad, (t, a) => { const k = Math.abs(Math.sin(Math.PI * t * N)); return tone(Math.sin(a) * .5, -t * T, Math.cos(a) * .5).lerp(D, (1 - k ** .45) * .62 + smooth(.8, 1, t) * .3); }, 220, 64), m);
  const sp = []; both(s => { for (let i = 0; i < N - 1; i++) { const t = (i + .5) / N, p = V(s * rad(t, Math.PI / 2) * .93, 0, -.12).add(cv(t)), b = blob(.026, .036, .026, { su: 14, sv: 10 }); b.translate(p.x, p.y, p.z); sp.push(paint(b, '#5a2810')); } const u = tube([[s * .035, -T + .05, .02], [s * .06, -T - .045, .03]], [.03, .008], { n: 6, s: 8 }); sp.push(paint(u, '#7a3c14')); });
  add(ab, merge(sp), dk);

  // 胸、頭、角：一整塊融在一起；翅芽與腳貼在外面
  const near = (ps, x, y, z) => { let d = 1; for (const p of ps) { const b = p.box; if (x > b[0] - .1 && y > b[1] - .1 && z > b[2] - .1 && x < b[3] + .1 && y < b[4] + .1 && z < b[5] + .1) d = Math.min(d, p.d(x, y, z)); } return .75 * smooth(.085, .0, d); };   // 縫隙裡較暗
  const hornC = (x, y, z) => { const c = tone(x, y, z); return c.lerp(D, smooth(1.12, 1.5, y) * .55).lerp(K, smooth(1.36, 1.56, y) * .35 + .3 * bell(y, .56, .035)); };
  const q = [ball([0, .28, -.05], [.5, .4, .37], { k: .1 }), ball([0, .06, .12], [.4, .5, .27], { k: .08 }), ball([0, .68, -.03], [.45, .27, .345], { k: .05 }), ball([0, .69, .25], [.225, .2, .2], { k: .035 }), ball([0, .54, .4], [.1, .09, .07], { k: .05 })];
  if (kind === 'kabuto') { q.push(curve([[0, .78, .32], [0, 1.0, .5], [0, 1.28, .55]], [.165, .115, .125], { k: .09, n: 14 }), curve([[0, .86, .0], [0, .98, .14]], [.13, .06], { k: .1, n: 5 })); both(s => q.push(curve(mir([[.02, 1.27, .55], [.14, 1.4, .56], [.25, 1.47, .53]], s), [.112, .098, .062], { k: .045, n: 8 }))); }
  if (kind === 'hercules') q.push(curve([[0, .76, .34], [0, .96, .56], [0, 1.24, .66], [0, 1.42, .64]], [.15, .1, .085, .06], { k: .07, n: 16 }), curve([[0, .82, .0], [0, 1.12, .14], [0, 1.45, .28], [0, 1.68, .36]], [.2, .13, .105, .075], { k: .1, n: 18 }));
  if (kind === 'titanus' || kind === 'siva') both(s => q.push(ball([s * .17, .7, .3], [.14, .15, .16], { k: .05 }), curve(mir([[.15, .66, .44], [.27, .48, .6], [.25, .24, .65], [.1, .08, .63]], s), [.1, .085, .07, .045], { k: .04, n: 16 }), curve(mir([[.26, .46, .61], [.15, .4, .65]], s), [.055, .035], { k: .03, n: 5 })));     // 鍬形蟲：大顎往下收在胸前
  both(s => q.push(ball([s * .15, .57, .42], [.055, .075, .05], { k: .025 }), curve(mir([[.19, .62, .34], [.28, .575, .31], [.35, .55, .24]], s), [.035, .03, .036], { k: .02, n: 8 })));
  const w = [], l = [], q0 = q.slice(0, 5);
  const drawBody = () => add(g, sculpt(q, { h: .021, col: (x, y, z) => hornC(x, y, z).lerp(K, near([...l, ...w], x, y, z)), mod: (x, y, z) => .003 * n3(x * 13, y * 13, z * 13) + (y > .9 && y < 1.3 ? .003 * n3(x * 8, y * 46, z * 8) : 0) + (z < .1 && y > .35 && y < .95 ? .0016 * n3(x * 30, y * 30, z * 30) : 0) }), m);
  // 翅芽：鞘翅芽在外、後翅芽從下緣露出，表面有淺縱脈
  both(s => {
    const pad = (c, r, rz, ry, vein) => { const b = ball(c, r, { k: .012, rot: [rz * s, ry * s] }); const d0 = b.d; b.d = (x, y, z) => d0(x, y, z) + vein * Math.cos(((x - c[0]) * s * .8 - (y - c[1]) * .25 + (z - c[2]) * -.6) * 70); return b; };
    w.push(pad([s * .385, -.06, .2], [.215, .6, .1], .2, .72, .002), pad([s * .33, -.3, .19], [.165, .48, .07], .26, .62, .0015));
  });
  // 收起來的腳：腿節、脛節折疊，跗節朝中央往下
  both(s => {
    const J = (a, r, k = .016) => l.push(curve(mir(a.map(([x, y, z]) => [x * .95, y, z - .055]), s), r.map(v => v * 1.22), { k, n: 10, flat: .72, up: [0, 0, 1] }));
    const tar = (a, b, r = .046) => { const n = 5, pts = Array.from({ length: n * 2 + 1 }, (_, i) => a.map((v, j) => mix(v, b[j], i / n / 2) - (j === 2 ? .062 : 0))); for (let i = 0; i < n; i++) l.push(curve(mir([pts[i * 2], pts[i * 2 + 2]], s), [r * (1 - i * .07), r * (1.12 - i * .07)], { k: .008, n: 2 })); };
    J([[.33, .5, .22], [.47, .36, .33]], [.075, .072]); J([[.48, .36, .36], [.32, .43, .46], [.21, .42, .49]], [.055, .066, .052]); tar([.18, .39, .49], [.055, .08, .47]);
    J([[.36, .28, .3], [.52, .1, .34]], [.07, .07]); J([[.52, .1, .38], [.36, .16, .45], [.22, .11, .47]], [.055, .066, .05]); tar([.19, .07, .47], [.065, -.27, .43]);
    J([[.26, -.1, .3], [.4, -.27, .32]], [.065, .06]); J([[.4, -.27, .34], [.29, -.29, .4], [.19, -.36, .41]], [.05, .058, .045]); tar([.165, -.4, .41], [.06, -.72, .33], .042);
  });
  drawBody();
  add(g, sculpt(w, { h: .018, col: (x, y, z) => tone(x, y, z).lerp(Bc, .25).lerp(D, smooth(-.35, -.72, y) * .45).lerp(K, near(l, x, y, z)) }), m2);
  add(g, sculpt(l, { h: .0155, col: (x, y, z, n) => tone(x * 1.4, y * 1.4, z).lerp(Bc, .3).lerp(K, Math.max(.7 * smooth(.25, -.7, n[2]), .8 * near([...q0, ...w], x, y, z))) }), m);
  const ey = []; both(s => { const b = blob(.036, .046, .03, { su: 24, sv: 16 }); b.translate(s * .2, .7, .348); ey.push(paint(b, '#35160a')); }); add(g, merge(ey), dk);
  g.userData = { ab, mats: [m, m2, dk] };
  return g;
}
