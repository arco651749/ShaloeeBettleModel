// 寫實甲蟲 3D 模型：全部用程式產生，不需要下載模型檔。
// 座標：頭朝 +Z、上方 +Y、腳底 y=0，身體(不含角)長約 2 單位。
import * as THREE from './vendor/three.module.min.js';
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------- 細微刻點 / 樹皮用的凹凸貼圖 ----------
export function noiseTex(size, paint, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  paint(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  return t;
}
export const pits = noiseTex(256, (g, s) => {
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
export function geo(pos, uv, idx, cols) {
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
export const add = (parent, g, m, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
};
export const mir = (pts, s) => pts.map(([x, y, z]) => [x * s, y, z]);
export const both = f => { f(1); f(-1); };
export const mix = (a, b, t) => a + (b - a) * t;
export const bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

// ---------- 立體雜訊、磨損貼圖 ----------
export const h3 = (i, j, k) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
export function n3(x, y, z) {                                  // 平滑雜訊 -1~1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = t => t * t * (3 - 2 * t), a = f(x - i), b = f(y - j), c = f(z - k);
  const q = m => mix(mix(h3(i, j, m), h3(i + 1, j, m), a), mix(h3(i, j + 1, m), h3(i + 1, j + 1, m), a), b);
  return mix(q(k), q(k + 1), c) * 2 - 1;
}
// 殼面反光不均勻：細刮痕、油潤與霧面交錯（綠色頻道 = 粗糙度）
export const wear = noiseTex(256, (g, s) => {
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
export const smin = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * .25; };
export function boxOf(ps, m) { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of ps) for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], p[i] - m); b[i + 3] = Math.max(b[i + 3], p[i] + m); } return b; }
// 沿曲線、粗細漸變；flat 沿 up 方向壓扁
export function curve(pts, radii, { flat = 1, up = [0, 1, 0], n = 16, k = .04 } = {}) {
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
export function ball(c, r, { k = .05, rot } = {}) {             // rot：繞 z 軸、再繞 y 軸轉
  const m = Math.max(...r), [az, ay] = rot || [0, 0], cz = Math.cos(az), sz = Math.sin(az), cy = Math.cos(ay), sy = Math.sin(ay);
  return { k, box: boxOf([c], m), d(x, y, z) {
    x -= c[0]; y -= c[1]; z -= c[2];
    if (rot) { let u = x * cy - z * sy; z = x * sy + z * cy; x = u; u = x * cz + y * sz; y = y * cz - x * sz; x = u; }
    const a = Math.hypot(x / r[0], y / r[1], z / r[2]), b = Math.hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2);
    return b < 1e-6 ? -Math.min(...r) : a * (a - 1) / b;
  } };
}
// 沿 z 軸一片片的超橢圓斷面：w 半寬、t 上高、b 下深、y 中心高
export function sect({ z0, z1, w, t, b, y = () => 0, p = 2.2, e = 2.4, r0 = .5, r1 = .5, k = .05, mod }) {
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
export const paint = (g, c) => { const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
export function merge(gs, flip) {
  const pos = [], nor = [], uv = [], cols = [], idx = [], f = flip ? -1 : 1;
  for (const g of gs) {
    const o = pos.length / 3, { position: p, normal: n, uv: t, color: c } = g.attributes, I = g.index.array;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) * f, p.getY(i), p.getZ(i)); nor.push(n.getX(i) * f, n.getY(i), n.getZ(i)); uv.push(t.getX(i), t.getY(i)); c ? cols.push(c.getX(i), c.getY(i), c.getZ(i)) : cols.push(1, 1, 1); }
    for (let i = 0; i < I.length; i += 3) flip ? idx.push(o + I[i], o + I[i + 2], o + I[i + 1]) : idx.push(o + I[i], o + I[i + 1], o + I[i + 2]);
  }
  const g = new THREE.BufferGeometry(), A = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  A('position', pos, 3); A('normal', nor, 3); A('uv', uv, 2); A('color', cols, 3); g.setIndex(idx); return g;
}
export const shift = (g, x, y, z) => g.translate(x, y, z);
// 細毛：每根 [位置, 方向, 長度, 粗細]，末端微微下垂
export function fur(list, color, droop = .25) {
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
export const R = (a, b) => a + Math.random() * (b - a);

// 翻過圓木邊緣再掉下去（圓木半徑 2.7、頂端 y=0）。s 秒數、c 身體中心離樹皮多高、a0 起點角度、spin 離開後轉多快
// 先沿樹皮滑到側邊，再往外彈開、落下。傳回身體中心的 y、z 和傾斜角；全程都在樹幹外面
export const EDGE = .55;
export function tumble(s, c, a0 = 0, spin = 1) {
  const R0 = 2.7 + c, u = Math.min(1, s / EDGE), a = a0 + (1.05 - a0) * u * u, r = R0 + Math.sin(u * Math.PI) * .15, t = Math.max(0, s - EDGE);
  return { y: Math.cos(a) * r - 2.7 + 1.1 * t - 6.5 * t * t, z: Math.sin(a) * r + 3 * t, roll: a + spin * (1.3 * t + 1.6 * t ** 3) };
}

// 不穿模：找出模型每個零件最外側的點，每格檢查有沒有陷進圓木，有就沿樹幹半徑方向往外推
const DIRS = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) DIRS.push([x, y, z]);
const extremes = g => g.userData.ext ||= (() => {
  const p = g.attributes.position, best = DIRS.map(() => [-1e9, 0]);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); DIRS.forEach((d, k) => { const v = d[0] * x + d[1] * y + d[2] * z; if (v > best[k][0]) best[k] = [v, i]; }); }
  return [...new Set(best.map(b => b[1]))].map(i => new THREE.Vector3().fromBufferAttribute(p, i));
})();
export function solid(root) {
  const parts = [], seen = new Set(), M = new THREE.Matrix4(), v = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Quaternion();
  root.traverse(o => { if (!o.isMesh || o.userData.soft) return; const key = o.geometry.uuid + o.parent.uuid + o.position.toArray(); if (seen.has(key)) return; seen.add(key); parts.push([o, extremes(o.geometry)]); });
  const shown = o => { for (; o && o !== root; o = o.parent) if (!o.visible) return false; return true; };
  // c：身體中心離腳底多高。站著時腳爪可以抓進樹皮一點點，翻倒時就要整隻在外面
  return (g, c, sink) => {
    g.updateMatrixWorld(true); q.copy(g.quaternion); up.set(0, 1, 0).applyQuaternion(q);
    const cy = g.position.y + c + 2.7, cz = g.position.z, l = Math.hypot(cy, cz) || 1, ny = cy / l, nz = cz / l, k = Math.min(1, Math.max(0, (.97 - up.y * ny - up.z * nz) / .3)), R = 2.77 - (.07 + sink) * (1 - k * k * (3 - 2 * k)); let s = 0;
    for (const [o, pts] of parts) {
      if (!shown(o)) continue;
      for (let i = 0, n = o.isInstancedMesh ? o.count : 1; i < n; i++) {
        if (o.isInstancedMesh) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); } else M.copy(o.matrixWorld);
        for (const p of pts) { v.copy(p).applyMatrix4(M); const y = v.y + 2.7, r2 = y * y + v.z * v.z; if (r2 < R * R) { const b = y * ny + v.z * nz; s = Math.max(s, Math.sqrt(b * b - r2 + R * R) - b); } }
      }
    }
    return s ? up.set(0, ny * s, nz * s) : null;
  };
}
