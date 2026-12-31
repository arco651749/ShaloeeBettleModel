// 主角：四種成蟲的 3D 模型與姿勢。頭朝 +Z、腳底 y=0
import * as THREE from './vendor/three.module.min.js';
import { V, smooth, shell, blob, geo, add, mir, both, mix, bell, n3, curve, ball, sect, sculpt, merge, shift, fur, R } from './tools.js';

// ---------- 外殼的微細質感 ----------
// 兩張可無縫拼接的小貼圖，四種甲蟲共用。RG = 表面斜率、B = 粗糙度、A = 凹處（1 平、0 深）
const waves = (N, list) => {                              // 整數頻率的波疊起來：不必算雜訊，天生可以拼接
  const T = Float32Array.from({ length: N }, (_, i) => Math.sin(i / N * Math.PI * 2)), M = N - 1, H = new Float32Array(N * N);
  for (const [f0, f1, a] of list) { const q = Math.random() * 6.283, f = R(f0, f1), u = Math.round(Math.cos(q) * f), v = Math.round(Math.sin(q) * f), o = Math.random() * N | 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] += a * T[(u * x + v * y + o) & M]; }
  return H;
};
const relief = (N, H, rough, cav) => {
  const d = new Uint8Array(N * N * 4), M = N - 1;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; d[i * 4] = Math.max(0, Math.min(255, 128 + 63 * (H[y * N + (x + 1 & M)] - H[y * N + (x - 1 & M)]))); d[i * 4 + 1] = Math.max(0, Math.min(255, 128 + 63 * (H[(y + 1 & M) * N + x] - H[(y - 1 & M) * N + x])));
    d[i * 4 + 2] = Math.max(0, Math.min(255, rough[i] * 255)); d[i * 4 + 3] = Math.max(0, Math.min(255, cav[i] * 255));
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
};
let texs; const micro = () => texs ||= (() => {
  // 刻點：抖動的格子，每格一個小凹洞，外圈略微隆起；再加細紋與刮痕
  const N = 512, M = N - 1, G = 27, H = waves(N, Array.from({ length: 9 }, () => [38, 100, .11])), ro = new Float32Array(N * N).fill(.46), ca = new Float32Array(N * N).fill(1);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    if (Math.random() < .1) continue;
    const c = N / G, X = (i + R(.12, .88)) * c, Y = (j + R(.12, .88)) * c, r = R(3, 5.6), D = R(.7, 1.5), m = Math.ceil(r * 1.7);
    for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) {
      const q = Math.hypot((X | 0) + x - X, (Y | 0) + y - Y) / r; if (q > 1.7) continue;
      const k = (((Y | 0) + y) & M) * N + (((X | 0) + x) & M), h = q < 1 ? (1 - q * q) ** 1.5 : 0; H[k] += -D * h + .16 * D * bell(q, 1.15, .28); ca[k] = Math.min(ca[k], 1 - .85 * h); ro[k] += .3 * h;
    }
  }
  for (let n = 0; n < 46; n++) {                          // 樹皮刮出來的細痕
    let x = Math.random() * N, y = Math.random() * N, a = R(0, 6.28); const l = R(25, 150), b = R(-.012, .012), D = R(.25, .75);
    for (let s = 0; s < l; s++) { x += Math.cos(a); y += Math.sin(a); a += b; const k = ((y | 0) & M) * N + ((x | 0) & M), f = Math.sin(s / l * Math.PI); H[k] -= D * f; ro[k] += .3 * f; ca[k] += .12 * f; }
  }
  // 皺紋：波的零線當作摺痕，摺痕處積一點灰
  const n = 256, A = waves(n, Array.from({ length: 8 }, () => [2, 7, .38])), B = waves(n, Array.from({ length: 7 }, () => [10, 30, .4])), C = waves(n, Array.from({ length: 6 }, () => [2, 7, .4])), W = new Float32Array(n * n), r2 = new Float32Array(n * n), c2 = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { const v = Math.abs(B[i]), k = Math.exp(-v * v * 9); W[i] = A[i] * .6 - .8 * k + .3 * v; r2[i] = .5 + .11 * C[i] + .12 * k; c2[i] = 1 - .6 * k; }
  return [relief(N, H, ro, ca), relief(n, W, r2, c2)];
})();
// 從三個方向投影到表面（側面才不會拉長），同時處理遮蔽、薄邊透光
// k：[刻點, 皺紋, 粗糙度變化, 凹處變暗]；s：[皺紋 x, y, z, 刻點] 每單位重複幾次，z 比較小就會變成縱紋
function cuticle(m, { k = [.6, .4, .5, .4], s = [1, 1, 1, 1.7], warm = '#5a2410', ely = false, dust = '#4a3d2c', rim = .12 } = {}) {
  const [a, b] = micro(), u = { uPit: { value: a }, uWri: { value: b }, uK: { value: new THREE.Vector4(...k) }, uS: { value: new THREE.Vector4(...s) }, uWarm: { value: new THREE.Color(warm) }, uDust: { value: new THREE.Color(dust) }, uRim: { value: rim } };
  m.onBeforeCompile = q => {
    Object.assign(q.uniforms, u);
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aX; varying vec4 vAX; varying vec3 vOP; varying vec3 vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAX = aX; vOP = position; vON = normal;');
    const put = (at, code) => { q.fragmentShader = q.fragmentShader.replace(at, at + '\n' + code); };
    put('#include <common>', `uniform sampler2D uPit; uniform sampler2D uWri; uniform vec4 uK; uniform vec4 uS; uniform vec3 uWarm; uniform vec3 uDust; uniform float uRim; uniform mat3 normalMatrix; varying vec4 vAX; varying vec3 vOP; varying vec3 vON;
      vec4 cuTri(sampler2D t, vec3 p, vec3 w, out vec3 g) {
        vec4 a = texture2D(t, p.zy), b = texture2D(t, p.xz + .37), c = texture2D(t, p.xy + .71);
        g = 2. * (vec3(0., a.g - .502, a.r - .502) * w.x + vec3(b.r - .502, 0., b.g - .502) * w.y + vec3(c.r - .502, c.g - .502, 0.) * w.z);
        return a * w.x + b * w.y + c * w.z;
      }`);
    put('#include <color_fragment>', `vec3 cuW = pow(abs(vON), vec3(5.)); cuW /= cuW.x + cuW.y + cuW.z + 1e-5;
      vec3 cuG, cuH; vec4 cuA = cuTri(uPit, vOP * uS.w, cuW, cuG), cuB = cuTri(uWri, vOP * uS.xyz, cuW, cuH); cuH *= uS.xyz / max(uS.x, max(uS.y, uS.z));
      float cuC = (1. - cuA.a) * vAX.z * .7 + (1. - cuB.a) * .5 * min(1., uK.y * 4.);
      diffuseColor.rgb = mix(diffuseColor.rgb, uWarm, vAX.y); diffuseColor.rgb *= (1. - uK.w * cuC) * (.94 + .12 * cuB.b);
      diffuseColor.rgb = mix(diffuseColor.rgb, uDust, vAX.w * (.35 + .65 * cuC));${ely ? '\nif (!gl_FrontFacing) diffuseColor.rgb = vec3(.17, .075, .028);' : ''}`);
    put('#include <roughnessmap_fragment>', `roughnessFactor = clamp(roughnessFactor * (1. + uK.z * ((cuB.b - .5) * 1.5 + (cuA.b - .46) * 1.2)) + vAX.w * .3, .1, 1.);`);
    put('#include <normal_fragment_maps>', `vec3 cuN = normalize(vON), cuD = cuG * uK.x * vAX.z + cuH * uK.y; cuD -= cuN * dot(cuD, cuN);
      normal = normalize(normal - normalMatrix * cuD / length(normalMatrix[0]) * faceDirection);`);
    put('#include <clearcoat_normal_fragment_begin>', `#ifdef USE_CLEARCOAT
      clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, .75));
      #endif`);
    if (ely) put('#include <emissivemap_fragment>', `vec3 upV = normalize((viewMatrix * vec4(.35, .85, .4, 0.)).xyz); float lit = dot(normal, upV) * .5 + .5;
      totalEmissiveRadiance *= mix(vec3(.3, .22, .14), vec3(1.), lit * lit) * (.75 + .25 * abs(dot(normal, normalize(vViewPosition)))) * (.35 + .65 * vAX.x);`);
    // 遮蔽同時壓暗漫射與反光；掠射角補一點柔光，黑色的品種在暗處才有輪廓
    put('#include <aomap_fragment>', `float cuO = vAX.x, cuQ = min(1., cuO * 1.9); reflectedLight.indirectDiffuse *= cuO; reflectedLight.directDiffuse *= cuQ; reflectedLight.indirectSpecular *= cuO; reflectedLight.directSpecular *= cuQ;
      reflectedLight.indirectSpecular += radiance * vec3(1., .92, .82) * uRim * cuO * pow(1. - saturate(dot(geometryNormal, geometryViewDir)), 3.);
      #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= cuO; clearcoatSpecularDirect *= cuQ;
      #endif
      #ifdef USE_SHEEN
      sheenSpecularIndirect *= cuO;
      #endif`);
  };
  m.customProgramCacheKey = () => 'cuticle' + (ely ? 1 : 0); return m;
}
// 環境遮蔽：用幾十顆球代表身體各部位，估算每個頂點有多少天光被擋住
// 額外屬性 aX = [遮蔽, 薄邊透光, 刻點強弱, 積灰]；ex(x, y, z, 法線 y) 傳回 [透光, 刻點, 接縫處再壓暗的倍率]
function shade(g, balls, ox = 0, oy = 0, oz = 0, dust = 0, ex) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, N = p.length / 3, a = new Uint8Array(N * 4), K = balls.length;
  for (let i = 0; i < N; i++) {
    const x = p[i * 3] + ox, y = p[i * 3 + 1] + oy, z = p[i * 3 + 2] + oz, X = n[i * 3], Y = n[i * 3 + 1], Z = n[i * 3 + 2]; let o = 0;
    for (let k = 0; k < K; k += 4) {
      const dx = balls[k] - x, dy = balls[k + 1] - y, dz = balls[k + 2] - z, c = X * dx + Y * dy + Z * dz; if (c <= 0) continue;
      const d2 = dx * dx + dy * dy + dz * dz + 1e-6, r2 = balls[k + 3]; if (d2 > r2 * 30) continue; o += c / Math.sqrt(d2) * Math.min(1, r2 / d2);
    }
    const dn = .5 - .5 * Y, e = ex ? ex(x, y, z, Y) : [0, 1, 1], v = Math.exp(-.95 * o) * e[2];
    a[i * 4] = 255 * v * (1 - .5 * dn * dn); a[i * 4 + 1] = 255 * Math.min(1, Math.max(0, e[0])); a[i * 4 + 2] = 255 * Math.min(1, Math.max(0, e[1])); a[i * 4 + 3] = 255 * dust * (1 - v) * Math.max(0, .3 + .7 * Y);
  }
  g.setAttribute('aX', new THREE.BufferAttribute(a, 4, true)); return g;
}

// 腳與觸角用的節肢：粗細平滑變化、兩端收圓，截面可壓扁、帶縱稜；tint 是關節附近透光的顏色（ta、tb 各佔頭尾多長）
function limb(pts, rad, { n = 14, s = 10, flat = 1, rib = 0, rn = 4, cap = .7, col = '#000', tint = col, ta = 0, tb = 0 } = {}) {
  const cv = new THREE.CatmullRomCurve3(pts.map(p => V(...p)), false, 'centripetal'), pos = [], uv = [], idx = [], cols = [], A = new THREE.Color(col), B = new THREE.Color(tint), C = new THREE.Color(), up = V(), p = V(), tan = V(); let side = null, L = 1e-6;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k]));
  const ra = t => { const f = t * (rad.length - 1), k = Math.min(rad.length - 2, f | 0), u = f - k; return mix(rad[k], rad[k + 1], u * u * (3 - 2 * u)); }, e0 = Math.min(.4, rad[0] * cap / L), e1 = Math.min(.4, rad[rad.length - 1] * cap / L), m = n + 4;
  for (let i = 0; i <= m; i++) {
    const t = i === 0 ? 0 : i === 1 ? e0 * .25 : i === m ? 1 : i === m - 1 ? 1 - e1 * .25 : mix(e0, 1 - e1, (i - 2) / n), q = Math.min(1, t / e0, (1 - t) / e1), r = ra(t) * Math.max(.03, Math.sqrt(1 - (1 - q) ** 2));
    cv.getPoint(t, p); cv.getTangent(t, tan);
    if (!side) side = V().crossVectors(Math.abs(tan.y) > .92 ? V(0, 0, 1) : V(0, 1, 0), tan).normalize(); else side.addScaledVector(tan, -side.dot(tan)).normalize();
    up.crossVectors(tan, side); C.copy(A).lerp(B, Math.max(ta ? 1 - smooth(0, ta, t) : 0, tb ? smooth(1 - tb, 1, t) : 0));
    for (let j = 0; j < s; j++) { const a = Math.PI * 2 * j / s, k = r * (1 + rib * Math.cos(rn * a)), c = Math.cos(a) * k, d = Math.sin(a) * k * flat; pos.push(p.x + side.x * c + up.x * d, p.y + side.y * c + up.y * d, p.z + side.z * c + up.z * d); uv.push(t, j / s); cols.push(C.r, C.g, C.b); }
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < s; j++) { const a = i * s + j, b = i * s + (j + 1) % s; idx.push(a, b, b + s, a, b + s, a + s); }
  return geo(pos, uv, idx, cols);
}

// ---------- 翅鞘 ----------
// u：前→後，沿中縫 (j=0) 往外側包到腹側的反折緣
function elytron({ z0, L, W, H, yb, ex = 1, ey = 1, m = .42, e = 2.3, front = .86, tap = 0, rel = () => 0, col, nu = 96, nv = 50 }) {
  const pos = [], uv = [], idx = [], cols = [], n = nv + 2;
  for (let i = -1; i <= nu; i++) {
    const t = Math.max(0, i) / nu, u = 1 - (1 - t) ** 1.75, q = Math.max(0, (u - m) / (1 - m)), qh = Math.max(0, (u - .3) / .7);
    const w = W * (.8 + .13 * Math.sqrt(smooth(-.01, .1, u)) + .07 * smooth(0, .5, u)) * (1 - .015 * bell(u, .3, .2)) * (1 - tap * smooth(.35, .8, u) - (tap && .045) * smooth(.2, 0, u)) * Math.max(0, 1 - q ** e) ** (1 / e), h = H * (front + (1 - front) * smooth(0, .34, u)) * Math.max(0, 1 - qh ** 2.5) ** (1 / 1.75);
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
  g.fillStyle = '#7c6e34'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1000; i++) { const x = Math.random() * w, y = Math.random() * h, r = 14 + Math.random() * 56, q = g.createRadialGradient(x, y, 0, x, y, r), k = ['120,104,44', '84,78,32', '148,128,66', '104,80,32', '96,96,44'][i % 5]; q.addColorStop(0, `rgba(${k},.3)`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 260; i++) { const x = Math.random() * w; g.fillStyle = `rgba(${i % 2 ? '58,48,16' : '176,156,90'},${R(.03, .1)})`; g.fillRect(x, Math.random() * h, R(1, 3), R(60, 320)); }          // 縱向的淡紋
  for (let i = 0; i < 9000; i++) { g.fillStyle = i % 4 ? 'rgba(46,36,12,.26)' : 'rgba(196,178,112,.16)'; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 2.2); }
  const S = w / .8;                                       // 1 單位 = 640 像素
  for (const [x, u, r] of [[.17, .2, .036], [.36, .27, .028], [.27, .4, .04], [.43, .47, .026], [.13, .52, .022], [.3, .61, .036], [.44, .15, .018], [.2, .73, .028], [.37, .74, .019], [.1, .33, .012], [.25, .11, .014], [.5, .34, .012], [.29, .85, .015], [.4, .6, .01], [.18, .62, .009], [.33, .5, .009]]) { blot(x * S, u * E.L * S, r * S * 1.45, 'rgba(66,48,16,.22)'); blot(x * S, u * E.L * S, r * S * 1.14, 'rgba(34,24,8,.45)'); blot(x * S, u * E.L * S, r * S, '#0d0905', .22); }
  for (let i = 0; i < 26; i++) blot(R(.05, .6) * S, R(.05, 1.2) * S, R(1.5, 4), 'rgba(16,11,5,.85)');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.repeat.set(1 / .8, S / h); t.offset.set(0, 1 - E.z0 * S / h); return t;
}

// 後翅的主脈：[(沿長, 沿寬) 的路徑, 粗細]；貼圖也照著畫一次淡淡的暈
const VEIN = [
  [[[0, .02], [.3, 0], [.6, 0], [.82, .01], [.97, .06]], [.022, .024, .017, .009, .003]], [[[0, .09], [.3, .055], [.58, .05], [.64, .02]], [.016, .014, .012, .01]],
  [[[0, .16], [.25, .17], [.48, .19], [.6, .13], [.66, .04]], [.014, .012, .01, .008]], [[[.6, .13], [.74, .2], [.9, .34]], [.008, .006, .003]], [[[.48, .19], [.62, .34], [.76, .62]], [.009, .006, .003]],
  [[[0, .26], [.2, .34], [.42, .52], [.55, .84]], [.013, .01, .007, .003]], [[[.2, .34], [.33, .62], [.38, .92]], [.008, .006, .003]], [[[0, .4], [.12, .6], [.2, .94]], [.011, .008, .003]], [[[.02, .55], [.05, .75], [.07, .95]], [.007, .005, .003]]];
let wingTex; const wingMap = () => wingTex ||= (() => {
  const w = 512, h = 256, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = w; c.height = h;
  const q = g.createLinearGradient(0, 0, w, 0); q.addColorStop(0, 'rgba(150,92,44,.72)'); q.addColorStop(.35, 'rgba(186,140,84,.5)'); q.addColorStop(1, 'rgba(170,132,90,.42)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
  const e = g.createLinearGradient(0, 0, 0, h); e.addColorStop(0, 'rgba(92,46,18,.55)'); e.addColorStop(.2, 'rgba(110,60,26,.2)'); e.addColorStop(1, 'rgba(110,60,26,0)'); g.fillStyle = e; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(70,36,14,${R(.05, .2)})`; g.fillRect(R(0, w), R(0, h), R(1, 5), 1); }        // 膜上的微毛
  g.lineCap = 'round'; for (const [col, k] of [['rgba(96,48,20,.22)', 9], ['rgba(62,28,10,.8)', 1.6]]) for (const [ps] of VEIN) { const cv = new THREE.CatmullRomCurve3(ps.map(([t, v]) => V(t * w, v * h, 0))).getPoints(24); g.strokeStyle = col; g.lineWidth = k; g.beginPath(); for (const p of cv) g.lineTo(p.x, p.y); g.stroke(); }
  for (let i = 0; i < 13; i++) { const a = .64 + i * .024; g.strokeStyle = 'rgba(255,236,200,.2)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(w * a, h * .05); g.quadraticCurveTo(w * (a + .05), h * .4, w * (a - .02 + i * .008), h * .95); g.stroke(); }     // 折翅留下的摺痕
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();

// ---------- 各品種 ----------
// y：身體離地高；e：翅鞘；pr：前胸背板；hz：頭的位置；legs：腿根的 z
const P = {
  kabuto: { y: .43, hz: .9, hy: -.02, body: '#1d0b06', tip: '#0d0504', pron: '#34140b', leg: '#1a0a06', hair: '#a8672a', rough: .5, coat: .3, coatR: .4, spec: '#ffe2c8', warm: '#7a2c10', joint: '#42190a', thin: .5, dust: .3, rim: .2, mic: [.62, .11, .6, .4], ms: [2.1, 2.1, 2.1, 1.7], eic: [.5, .12, .5, .35], es: [3.4, 3.4, .7, 2.1],
    e: { z0: .4, L: 1.27, W: .555, H: .375, yb: -.03, ex: 1, ey: .92 }, wing: .4, foot: 1 },
  titanus: { y: .42, hz: .93, hy: .0, body: '#140e0b', tip: '#0c0807', pron: '#17100d', leg: '#0b0908', hair: '#8a5a24', rough: .56, coat: .2, coatR: .42, spec: '#ffdcbc', si: .9, warm: '#4a2010', joint: '#2a1309', thin: .3, dust: .3, rim: .32, mic: [.7, .1, .4, .4], ms: [2.1, 2.1, 2.1, 1.8], eic: [.7, .28, .5, .45], es: [5, 5, .5, 1.9],
    e: { z0: .3, L: 1.42, W: .525, H: .355, yb: -.03, ex: .95, ey: .84, m: .5, e: 2.2, front: .88, tap: .16 }, wing: .3, foot: 1 },
  siva: { y: .44, hz: .93, hy: -.01, body: '#0f0b0a', tip: '#080606', pron: '#110c0b', leg: '#0f0b0a', hair: '#8a5a24', rough: .53, coat: .23, coatR: .38, spec: '#ffe0c4', si: .9, warm: '#4a1f10', joint: '#2c130a', thin: .3, dust: .25, rim: .32, mic: [.55, .08, .38, .4], ms: [2.2, 2.2, 2.2, 1.9], eic: [.5, .14, .45, .35], es: [4.4, 4.4, .6, 2.1],
    e: { z0: .32, L: 1.42, W: .6, H: .39, yb: -.03, ex: 1, ey: .92, m: .5, e: 2.1, front: .87, tap: .12 }, wing: .4, foot: 1.03 },
  hercules: { y: .47, hz: .94, hy: -.09, body: '#090706', tip: '#060404', pron: '#0a0807', leg: '#0a0807', hair: '#b57a30', rough: .42, coat: .45, coatR: .3, spec: '#fff0e0', warm: '#5a2410', joint: '#30150a', thin: .25, dust: .16, rim: .2, mic: [.5, .09, .5, .35], ms: [2.2, 2.2, 2.2, 1.9], eic: [.5, .1, .45, .3], es: [2.6, 2.6, 1.1, 2],
    e: { z0: .4, L: 1.3, W: .575, H: .4, yb: -.03, ex: 1, ey: .9 }, wing: .4, foot: 1.04 },
};

export function makeBeetle(id) {
  const c = P[id], root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), siva = id === 'siva', stag = id === 'titanus' || siva, herc = id === 'hercules', kab = id === 'kabuto';
  root.add(body); body.position.y = c.y; head.position.set(0, c.hy, c.hz); body.add(head);
  const opt = { roughness: c.rough, clearcoat: c.coat, clearcoatRoughness: c.coatR, bumpMap: null, vertexColors: true, specularColor: new THREE.Color(c.spec), specularIntensity: c.si || 1 };
  const mBody = cuticle(shell('#ffffff', opt), { k: c.mic, s: c.ms, warm: c.warm, rim: c.rim }), mLeg = cuticle(shell('#ffffff', { ...opt, roughness: c.rough * .95 }), { k: [c.mic[0] * .6, c.mic[1] * 1.2, .5, .4], s: [2.6, 2.6, 2.6, 2.1], warm: c.warm, rim: c.rim });
  const mEye = cuticle(new THREE.MeshPhysicalMaterial({ color: '#1a0c06', roughness: .3, clearcoat: .6, clearcoatRoughness: .16, specularIntensity: .6, specularColor: new THREE.Color('#ffc890'), envMapIntensity: .4 }), { k: [.5, 0, .2, .3], s: [1, 1, 1, 9], rim: 0 });      // 複眼：細小的眼面讓反光碎開
  const mHair = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: .7, side: THREE.DoubleSide });
  const cB = new THREE.Color(c.body), cP = new THREE.Color(c.pron), cT = new THREE.Color(c.tip), furs = [], hfurs = [], rims = [];
  const E = c.e, zr = E.z0 - E.L;

  // 胸、腹：腹節一圈圈，後端露出臀板
  const belly = sculpt([
    sect({ z0: zr + .005, z1: E.z0 + .06, w: u => E.W * (stag ? .85 : .93) * mix(.86, 1, smooth(0, .4, u)), t: u => E.H * mix(.45, .62, u), b: u => mix(.13, .24, smooth(0, .7, u)) * (stag ? .95 : 1), y: () => E.yb - .03, p: 2.2, r0: .55, r1: .2,
      mod: (x, dy, z) => z < -.05 ? .01 * bell(((z + 9) / .155) % 1, .5, .18) : 0 }),
    sect({ z0: -.02, z1: .86, w: () => E.W * .74, t: () => .1, b: () => stag ? .22 : .25, y: () => -.06, p: 2.4, r0: .3, r1: .3 }),
    sect({ z0: E.z0 - .34, z1: E.z0 + .14, w: () => E.W * .74, t: () => E.H * .76, b: () => .2, y: () => E.yb, p: 2.3, r0: .6, r1: .25, k: .07 }),          // 中後胸：填滿前胸與翅鞘之間，露出來的是軟膜
    ...[1, -1].flatMap(s => [[.27, .62], [.27, .17], [.25, -.14]].map(([x, z]) => ball([x * s, -.15, z], [.13, .09, .1], { k: .05 })))],                    // 基節窩
    { h: .028, col: (x, y, z) => { const q = cB.clone(), up = smooth(-.02, .08, y); return z < E.z0 - .3 ? q.lerp(new THREE.Color('#43200f'), .8 * up * (1 - .5 * bell(x, 0, .16))) : q.lerp(new THREE.Color('#2c140a'), .85 * up); } });
  const mBel = add(body, belly, mBody);
  for (let i = 0; i < 200; i++) { const z = R(-.1, .8), s = Math.random() < .5 ? 1 : -1; furs.push([[s * R(.2, E.W * .72), R(-.2, -.1), z], [s * R(.4, 1), -.45, R(-.6, .4)], R(.05, .1), .002]); }
  for (let i = 0; i < 80; i++) { const a = R(-1.2, 1.2); rims.push([[Math.sin(a) * E.W * .42, R(-.1, .02), zr + .07 * Math.abs(a)], [Math.sin(a) * .6, -.25, -1], R(.025, .05), .002]); }

  // 翅鞘：左右兩片，可以打開
  const mEly = cuticle(shell('#ffffff', { ...opt, side: THREE.DoubleSide, emissive: '#e9d3a0', emissiveIntensity: 0, ...(kab ? { roughness: .47, clearcoat: .3, clearcoatRoughness: .36, sheen: .2, sheenRoughness: .45, sheenColor: new THREE.Color('#a8562a') } : {}), ...(herc ? { roughness: .5, clearcoat: .4, map: hercMap(E) } : {}) }), { k: c.eic, s: c.es, warm: c.warm, rim: c.rim, ely: true });
  const col = (x, u, r, k) => {
    if (kab) { const q = new THREE.Color('#481b0d').lerp(new THREE.Color('#1c0905'), Math.max(smooth(.55, 1, r) * .7, smooth(.72, 1, u) * .55, (1 - smooth(.006, .026, x)) * .85, smooth(.07, 0, u) * .5)); return q.multiplyScalar(1 + .2 * n3(x * 7, u * 5, 2) + .1 * n3(x * 34, u * 9, 5)).lerp(cT, k * .6); }
    if (stag) return new THREE.Color(siva ? '#120c0a' : '#150f0c').multiplyScalar((1 + .25 * n3(x * 12, u * 10, 1)) * (1 - .6 * bell(x, 0, .012)) * (1 - .4 * bell(x, .046, .01)));
    let b = Math.max(1 - smooth(.012, .026, x + .008 * n3(u * 30, 0, 0)), smooth(.968, .988, r + .008 * n3(u * 22, 1, 1)), smooth(.955, .985, u), 1 - smooth(.0, .025, u - .02 * n3(x * 14, 3, 3)), k);
    return new THREE.Color('#fff').lerp(new THREE.Color('#0b0806'), Math.min(1, b));
  };
  const rel = (x, u, cc, r) => {                         // 中縫、縱溝、肩瘤、外緣
    let y = -.014 * bell(x, 0, .007) + .006 * bell(x, .021, .011) - .008 * bell(x, .046, .008) + .005 * bell(r, .945, .02) - .005 * bell(r, .905, .016) + (stag ? .008 : .02) * bell(u, .1, .055) * bell(r, .72, .13) + .012 * bell(u, .84, .05) * bell(r, .5, .2) - .008 * bell(r, .975, .012);
    if (stag) y += .002 * n3(x * 7, u * 9, 4) + (siva ? .0005 : .0015) * Math.cos(x * 70) * smooth(.06, .12, x) * smooth(.98, .8, r) * smooth(0, .1, u);
    if (kab) y += .003 * Math.cos(x * 46) * smooth(.06, .14, x) * smooth(.95, .7, r) * smooth(.04, .2, u) + .0015 * n3(x * 28, u * 26, 1);
    return y;
  };
  const eg = elytron({ ...E, rel, col });
  const ely = [1, -1].map(s => {
    const piv = new THREE.Group(), o = [.16 * s, E.yb + E.H * .72, E.z0 - .05]; piv.position.set(...o); piv.userData.o = o; body.add(piv);
    const g = shift(merge([eg], s < 0), .002 * s, 0, 0); add(piv, g, mEly, -o[0], -o[1], -o[2]); return piv;
  });
  // 後翅（平常收起來）：前緣硬脈、中段彎折、後緣波浪，皺摺像扇骨；脈是細管，膜的顏色與細脈畫在貼圖上
  const wp = (t, v) => { const lead = .26 * Math.sin(t * 2.2) - .1 * t ** 3, ch = (.3 + .52 * Math.sin(Math.PI * Math.min(1, t * .95 + .07))) * Math.max(0, 1 - t ** 6) ** .5; return [t * 1.95, .05 * Math.sin(t * 3) + .022 * Math.sin(v * 15 + t * 5) * v - .06 * v * v + .012 * Math.sin(t * 34) * v * v * smooth(.5, .7, t), lead - ch * v * (1 + .03 * Math.sin(t * 30))]; };
  const mWing = new THREE.MeshPhysicalMaterial({ map: wingMap(), transparent: true, opacity: .8, roughness: .26, side: THREE.DoubleSide, iridescence: .9, iridescenceIOR: 1.45, iridescenceThicknessRange: [180, 460], clearcoat: .5, clearcoatRoughness: .2, depthWrite: false });
  const mVein = new THREE.MeshStandardMaterial({ color: '#4a2410', roughness: .5 });
  const wg = (() => {
    const pos = [], uv = [], idx = [], nx = 60, ny = 22;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { pos.push(...wp(i / nx, j / ny)); uv.push(i / nx, 1 - j / ny); }
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j; idx.push(a, a + ny + 1, a + 1, a + 1, a + ny + 1, a + ny + 2); }
    return [geo(pos, uv, idx), merge(VEIN.map(([ps, r]) => { const cv = new THREE.CatmullRomCurve3(ps.map(([t, v]) => V(t, v, 0))); return limb(cv.getPoints(9).map(q => { const w = wp(Math.min(.995, q.x), Math.max(0, q.y)); w[1] += .003; return w; }), r, { n: 22, s: 5 }); }))];
  })();
  const wings = [1, -1].map(s => {
    const piv = new THREE.Group(); piv.position.set(.2 * s, E.yb + E.H * .62, .24); body.add(piv); piv.visible = false;
    add(piv, merge([wg[0]], s < 0), mWing).castShadow = false; add(piv, merge([wg[1]], s < 0), mVein); return piv;
  });
  // 小盾片：兩片翅鞘根部之間的小三角，微微隆起，邊緣收進翅鞘裡
  const mScu = add(body, (() => {
    const pos = [], uv = [], idx = [], cols = [], n = 16, m = 9, N = 2 * m + 1, fr = E.front || .86, W = siva ? .118 : stag ? .108 : .1;
    for (let i = 0; i <= n; i++) for (let j = -m; j <= m; j++) {
      const u = i / n, e = j / m, z = E.z0 + .05 - .215 * u, w = W * Math.max(.002, 1 - u ** 1.9) ** .8, h = E.yb + E.H * (fr + (1 - fr) * smooth(0, .34, (E.z0 - z) / E.L));
      pos.push(e * w, h + .001 + .009 * (1 - e * e) * (1 - .5 * u) - .036 * Math.max(smooth(.8, 1, Math.abs(e)), smooth(.9, 1, u)), z); uv.push(e * w, z); cols.push(cB.r, cB.g, cB.b);
      if (i < n && j < m) { const a = i * N + j + m; idx.push(a, a + 1, a + N, a + 1, a + N + 1, a + N); }
    }
    return geo(pos, uv, idx, cols);
  })(), mBody);

  // 前胸背板（兜蟲的胸角直接從背板長出來）
  const pz0 = E.z0 - .015, pz1 = stag ? .92 : .95, groove = (x, dy, z) => .012 * bell(z, pz0 + .035, .011) + .01 * bell(z, pz1 - .035, .011);
  const pw = kab ? u => .535 * (1 - .36 * smooth(.3, 1.05, u) - .02 * smooth(.25, 0, u)) : herc ? u => .55 * (1 - .36 * smooth(.3, 1, u) - .03 * smooth(.25, 0, u))  : siva ? u => .59 * (1 - .15 * smooth(.45, 1, u) - .11 * smooth(.3, .1, u)) : u => .545 * (1 - .05 * smooth(.5, 1, u) - .07 * smooth(.35, 0, u));
  const pt = kab ? u => .35 * (1 - .3 * smooth(.3, 1, u)) : herc ? u => .42 * (1 - .22 * smooth(.45, 1, u)) : u => .355 * (1 - .2 * smooth(.45, 1, u) - .06 * smooth(.25, 0, u));
  const pr = [sect({ z0: pz0, z1: pz1, w: pw, t: pt, b: () => stag ? .19 : .2, y: () => E.yb + (stag ? .005 : .01), p: stag ? 2.3 : 2.15, r0: stag ? .2 : .14, r1: stag ? .3 : .46, mod: groove })];
  if (siva) both(s => pr.push(curve(mir([[.49, -.01, .54], [.6, -.02, .525], [.69, -.025, .49]], s), [.075, .035, .009], { k: .05, n: 6 })));     // 胸側尖刺：左右各一根，在後面三分之一處
  if (kab) { pr.push(curve([[0, .22, .62], [0, .36, .78], [0, .46, .95]], [.15, .06, .044], { k: .13 })); both(s => pr.push(curve(mir([[0, .455, .94], [.05, .51, 1.03], [.115, .555, 1.1]], s), [.046, .034, .011], { k: .05, n: 8 }))); }
  if (herc) {
    pr.push(curve([[0, .15, .55], [0, .3, .95], [0, .405, 1.45], [0, .375, 2.05], [0, .22, 2.6], [0, .06, 2.9]], [.27, .165, .098, .078, .064, .03], { k: .2, n: 34, flat: 1.12 }));
    both(s => { pr.push(curve(mir([[.05, .35, 1.2], [.17, .37, 1.32], [.22, .36, 1.38]], s), [.06, .035, .01], { k: .04, n: 8 })); pr.push(curve(mir([[.02, .1, 2.82], [.055, .035, 2.9]], s), [.03, .012], { k: .02, n: 4 })); });
  }
  const mPron = add(body, sculpt(pr, { h: herc ? .0168 : .0162, col: (x, y, z) => cP.clone().lerp(cT, kab ? smooth(.36, .5, y) * .7 + smooth(.3, .52, Math.abs(x)) * .5 : 0).multiplyScalar(1 + .16 * n3(x * 9, y * 9, z * 9)), mod: (x, y, z) => .0024 * n3(x * 7, y * 7 + 5, z * 7) + (stag ? .007 * bell(x, 0, .05) * smooth(.2, .33, y) : 0) }), mBody);
  if (herc) for (let i = 0; i < 1250; i++) {             // 胸角下方的金色絨毛
    const t = Math.random() ** .85, z = 1.02 + t * 1.55, yc = z < 1.45 ? mix(.31, .405, smooth(.95, 1.45, z)) : mix(.405, .24, smooth(1.45, 2.7, z) ** 1.1), r = mix(.135, .066, smooth(0, .6, t)), a = R(-.75, .75);
    const w = Math.sin(z * 47) * .5 + Math.sin(z * 113 + 1) * .3; furs.push([[Math.sin(a) * r * .8, yc - Math.cos(a) * r * .97, z], [Math.sin(a) * .7 + R(-.2, .2), -1, .35 + w * .45 + R(-.2, .2)], R(.03, .09) * (1 - t * .4), .0028]);
  }
  const brim = (n, z, dz, W, T, sc, lean, l0, l1) => { for (let i = 0; i < n; i++) { const a = R(-1.45, 1.45), p = stag ? 2.3 : 2.15, S = Math.sin(a), C = Math.cos(a), q = sc / (Math.abs(S) ** p + C ** p) ** (1 / p); rims.push([[S * q * W, E.yb + .01 + C * q * T, z + R(-.012, .012)], [S * lean + R(-.25, .25), C * lean, dz], R(l0, l1) * R(.5, 1), .0018]); } };
  brim(siva ? 620 : 260, pz0 + .03, -1, pw(.03), pt(.03), .87, .22, .03, .055); if (!herc) brim(stag ? 560 : 200, pz1 - (stag ? .05 : .07), 1, pw(.95), pt(.95), stag ? .8 : .72, stag ? .1 : -.25, .035, .065);      // 前胸背板前後緣露出一圈短毛
  add(body, merge([fur(furs, c.hair), fur(rims, siva ? '#b06a1e' : stag ? '#8a5218' : '#643815')]), mHair);

  // 頭、角、大顎
  const hp = [], hw = siva ? .465 : stag ? .455 : .2, ez = stag ? .36 : .13, mz = stag ? .19 : 0, ey = stag ? .05 : 0, bits = [], AN = kab ? '#30110a' : '#1c0d08', T = (pts, r, o) => bits.push(limb(pts, r, { s: 9, n: 9, col: AN, ...o }));
  if (!stag) {
    hp.push(ball([0, -.02, .06], [.215, .15, .2]), ball([0, -.065, .24], [.13, .06, .12], { k: .08 }));
    both(s => hp.push(curve(mir([[.12, -.03, .16], [.2, -.02, .19]], s), [.05, .025], { k: .05, n: 4 }), curve(mir([[.05, -.07, .32], [.075, -.06, .37]], s), [.04, .025], { k: .03, n: 4 })));   // 眼前的小突起、兩尖的唇基
  }
  both(s => { const X = hw * (stag ? 1.03 : .96); hp.push(curve(mir([[X - .07, ey - .012, ez + .09], [X + .012, ey - .008, ez + .045], [X + .05, ey - .008, ez + .004]], s), [.036, .021, .011], { k: .022, n: 5 })); });      // 眼脊：從前面切進複眼的薄板
  if (kab) {
    hp.push(curve([[0, -.01, .1], [0, .09, .42], [0, .27, .84], [0, .58, 1.15]], [.155, .088, .072, .08], { k: .12, n: 22, flat: 1.08 }));
    both(s => hp.push(curve(mir([[0, .56, 1.13], [.15, .72, 1.25], [.31, .9, 1.29]], s), [.076, .06, .046], { k: .05, n: 12 }), curve(mir([[.28, .87, 1.285], [.345, 1.02, 1.28], [.345, 1.15, 1.2]], s), [.045, .036, .011], { k: .045, n: 10 }), curve(mir([[.28, .87, 1.285], [.42, .93, 1.31], [.555, .955, 1.25]], s), [.045, .036, .011], { k: .045, n: 10 })));
  }
  if (herc) {
    hp.push(curve([[0, -.02, .1], [0, -.06, .5], [0, -.03, 1.0], [0, .13, 1.45], [0, .4, 1.72]], [.15, .088, .07, .052, .014], { k: .12, n: 30, flat: 1.15 }));
    hp.push(curve([[0, -.02, .84], [0, .1, .87]], [.05, .014], { k: .05, n: 4 }), curve([[0, .06, 1.25], [0, .19, 1.22]], [.045, .012], { k: .05, n: 4 }), curve([[0, .21, 1.53], [0, .29, 1.48]], [.035, .01], { k: .04, n: 4 }));
  }
  if (siva) {                                            // 依長牙型實照：頭又長又方，前緣中間凹進去；大顎細長光滑，小齒只在尖端
    hp.push(sect({ z0: -.1, z1: .49, w: u => .475 * (1 - .1 * smooth(.7, 1, u)), t: u => .27 * (1 - .36 * smooth(.45, 1, u)), b: () => .17, p: 2.5, r0: .25, r1: .22, k: .05, mod: (x, dy, z) => .06 * bell(x, 0, .22) * smooth(.2, .5, z) * (dy > 0 ? 1 : 0) }), ball([0, -.05, .49], [.11, .045, .07], { k: .04 }));
    both(s => {
      hp.push(ball([.33 * s, .015, .52], [.12, .115, .12], { k: .06 }));                                                                       // 前角：大顎長在這裡
      hp.push(curve(mir([[.4, .01, .17], [.51, .01, .16], [.6, .01, .165]], s), [.09, .04, .01], { k: .05, n: 6 }));                          // 眼後尖刺
      hp.push(curve(mir([[.28, .03, .57], [.44, .035, .83], [.475, .04, 1.14], [.41, .04, 1.42], [.27, .035, 1.62], [.11, .03, 1.725]], s), [.135, .092, .076, .07, .06, .022], { flat: .62, k: .05, n: 40 }));
      hp.push(curve(mir([[.33, .04, .68], [.22, .05, .71], [.14, .055, .725]], s), [.09, .062, .03], { flat: .85, k: .05, n: 8 }), curve(mir([[.22, .05, .69], [.15, .05, .655]], s), [.045, .014], { k: .03, n: 4 }));      // 基部的鈍齒
      for (const [x, y, z, l, w] of [[.33, .037, 1.5, .1, .055], [.3, .036, 1.555, .065, .04], [.175, .032, 1.655, .05, .034]]) hp.push(curve(mir([[x, y, z], [x - l - .03, y + .004, z + .012]], s), [w, .015], { flat: .85, k: .03, n: 4 }));
    });
  }
  if (stag && !siva) {                                   // 依實照：頭是寬寬的長方形，前緣內凹、兩個前角突出；大顎從頭下方伸出，像扁平的刀片，整支向下彎
    hp.push(sect({ z0: -.1, z1: .52, w: u => .468 * (1 - .05 * smooth(.3, 0, u) - .03 * smooth(.75, 1, u)), t: u => .285 * (1 - .28 * smooth(.45, 1, u)), b: () => .17, p: 2.7, r0: .28, r1: .16, k: .04, mod: (x, dy, z) => .05 * bell(x, 0, .22) * smooth(.2, .5, z) * (dy > 0 ? 1 : 0) }), ball([0, -.055, .52], [.12, .042, .08], { k: .03 }));
    both(s => hp.push(curve(mir([[.055, -.05, .55], [.08, -.045, .625]], s), [.05, .022], { flat: .8, k: .03, n: 4 })));      // 上唇兩個小尖角
    const dn = z => -.03 - .26 * smooth(.85, 1.66, z);
    both(s => {
      hp.push(curve(mir([[.29, .05, .32], [.36, .045, .43], [.405, .03, .5]], s), [.15, .115, .07], { flat: .9, k: .08, n: 6 }));            // 前角
      hp.push(curve(mir([[.31, -.04, .5], [.395, -.03, .78], [.41, dn(1.05), 1.05], [.36, dn(1.3), 1.3], [.275, dn(1.48), 1.48], [.185, dn(1.6), 1.6], [.09, dn(1.66), 1.665]], s), [.155, .138, .11, .086, .062, .044, .022], { flat: .5, k: .035, n: 30 }));
      hp.push(curve(mir([[.36, dn(.93), .93], [.255, dn(.965), .97], [.17, dn(1), 1.01]], s), [.12, .072, .02], { flat: .55, k: .04, n: 8 }));          // 大內齒
      // 內緣：一排很小的鈍突起，接一顆稍大的齒，凹進去後靠近尖端再一顆小齒
      for (const [x, z, l, w, e] of [[.335, 1.09, 0, .034, .019], [.329, 1.14, 0, .034, .019], [.321, 1.19, 0, .034, .019], [.311, 1.24, 0, .033, .019], [.299, 1.29, 0, .032, .019], [.27, 1.375, .036, .042, .018], [.185, 1.555, .034, .034, .017]]) hp.push(curve(mir([[x, dn(z), z], [x - l - .03, dn(z), z + (l > .03 ? .018 : .004)]], s), [w, e], { flat: .75, k: .02, n: 3 }));
      hp.push(curve(mir([[.4, 0, .24], [.485, 0, .4]], s), [.06, .035], { flat: .7, k: .05, n: 4 }));
    });
  }
  const mHead = add(head, sculpt(hp, { h: stag ? .0152 : .0145, col: (x, y, z) => cB.clone().lerp(cT, smooth(.3, 1.1, z) * .8).multiplyScalar(1 + .15 * n3(x * 10, y * 10, z * 10)), mod: (x, y, z) => .0024 * n3(x * 8, y * 8 + 3, z * 8) }), mBody);
  both(s => {
    add(head, blob(.05, .052, .06, { su: 24, sv: 16 }), mEye, s * hw * (stag ? 1.03 : .96), ey, ez - .02);
    // 觸角：長柄節在肘部彎折，後面六個念珠狀小節，末端是可開合的鰓葉（鍬形蟲較短、像梳子）
    const x0 = hw * .82, q = p => mir(p, s), st = stag ? .06 : 0, ax = stag ? .2 : 0, E0 = [x0 + .18 + st + ax, -.05, ez + .2];
    T(q([[x0, -.06, ez + .06], [x0 + .1 + st + ax * .5, -.045, ez + .13], E0]), [.013, .014, .018, .027, .02], { n: 14, s: 10 });
    const fun = new THREE.CatmullRomCurve3([V(...E0), V(x0 + .205 + st + ax * 1.35, -.052, ez + .27), V(x0 + .165 + st + ax * 1.7, -.06, ez + .36)]), at = t => fun.getPoint(t).toArray();
    for (let k = 0; k < 6; k++) T(q([at(k / 6), at((k + .5) / 6), at((k + .96) / 6)]), [.009, .015 + k * .0007, .017 + k * .0007, .012], { n: 5, s: 8 });
    for (let k = 0; k < (stag ? 4 : 3); k++) { const a = .2 + k * (stag ? .16 : .2), l = stag ? .07 + k * .008 : .135, px = x0 + .163 + st + ax * 1.7 - k * .004, pz = ez + .35 + k * (stag ? .02 : .009), Q = (u, w) => [px - Math.sin(a) * l * u - Math.cos(a) * w, -.06 - .004 * u, pz + Math.cos(a) * l * u - Math.sin(a) * w]; T(q([Q(0, 0), Q(.3, .006), Q(.68, .008), Q(1, 0)]), stag ? [.013, .017, .02, .016] : [.012, .024, .031, .024], { n: 9, s: 10, flat: .42, col: kab ? '#43190b' : '#281209' }); }
    // 小顎鬚四節、下唇鬚兩節
    const pal = [[.08, -.12, .2 + mz], [.125, -.15, .28 + mz], [.135, -.17, .345 + mz], [.115, -.185, .415 + mz]]; for (let k = 0; k < 3; k++) T(q([pal[k].map((v, j) => mix(v, pal[k + 1][j], -.16)), pal[k + 1].map((v, j) => mix(v, pal[k][j], -.04))]), k === 2 ? [.01, .017, .021, .013] : [.01, .015, .018, .014], { n: 7, cap: .4 });
    T(q([[.04, -.12, .24 + mz], [.053, -.149, .298 + mz]]), [.01, .013], { n: 4, cap: .4 }); T(q([[.051, -.143, .286 + mz], [.055, -.165, .345 + mz]]), [.009, .015, .009], { n: 5, cap: .4 });
  });
  add(head, merge(bits), mLeg);
  for (let i = 0; i < 380; i++) { const e = i % 2 ? 1 : -1, a = Math.random() ** .7; hfurs.push([[e * R(.008, .062) * (.6 + .4 * a), -.095 - .02 * Math.random(), R(.2, stag ? .4 : .31) + mz], [e * R(-.25, .3), -.42 - .3 * Math.random(), 1], R(.045, .1) * (.7 + .4 * a), .0026]); }       // 刷狀口器分成兩束，舔樹液用
  add(head, fur(hfurs, '#b8752c'), mHair);

  // 六隻腳：腿節、脛節、五節跗節、雙爪
  const legs = [], Y = -c.y, k = c.foot, fur6 = [];
  const LG = [ // 根、膝、踝、爪基（身體座標，右側）
    [[.24, -.13, .64], [.62, .0, .86], [.9, Y + .1, 1.2], [1.0, Y + .022, 1.55]],
    [[.27, -.14, .16], [.76, .0, .2], [1.12, Y + .1, .06], [1.42, Y + .022, -.04]],
    [[.25, -.14, -.16], [.68, .02, -.42], [.98, Y + .11, -.88], [1.16, Y + .022, -1.26]]];
  LG.forEach(([o, kn, an, fo], i) => {
    let G = []; const t3 = (a, b, t, up = 0) => a.map((v, n) => mix(v, b[n], t) + (n === 1 ? up : 0)), rl = p => p.map((v, n) => (v - o[n]) * (n ? 1 : k)), f = ps => ps.map(rl);
    const lim = (ps, r, op) => G.push(limb(f(ps), r, { col: c.leg, tint: c.joint, ...op })), K = stag ? .86 : 1, dx = an[0] - kn[0], dz = an[2] - kn[2], ol = Math.hypot(dx, dz), out = [dz / ol, 0, -dx / ol], D = [dx / ol, 0, dz / ol];
    if (out[0] * (i ? -1 : 1) < 0) { out[0] *= -1; out[2] *= -1; }
    // 轉節、腿節：中段最粗，末端有兩片包住膝關節的突緣
    lim([t3(o, kn, -.1), t3(o, kn, .22, .004)], [.08 * K, .1 * K, .078 * K], { n: 8, s: 12, flat: .85, col: c.body, tb: .3 });
    lim([t3(o, kn, .1), t3(o, kn, .5, .026), t3(o, kn, 1.03, .004)], [.07 * K, .108 * K, .116 * K, .096 * K, .068 * K, .056 * K], { n: 22, s: 16, flat: .74, rib: .025, col: c.body, ta: .1, tb: .09 });
    // 脛節：膝部細而微彎，往末端變寬，帶四條縱稜
    lim([t3(kn, o, .05, -.004), t3(kn, an, .06, .012), t3(kn, an, .5, .03), an], i ? [.034, .04, .045, .049, .055, .064].map(v => v * K) : [.036, .043, .055, .064, .073, .066].map(v => v * (stag ? .92 : 1)), { n: 26, s: 16, flat: i ? .8 : .58, rib: .075, ta: .1, tb: .06 });
    // 棘與距：基部寬、尖端微彎
    const spike = (t, l, sg, r = .026, dn = .35) => { const b = t3(kn, an, t, .03 * Math.sin(t * 3.1)), at = (u, v, w) => [b[0] + sg * out[0] * l * u + D[0] * l * v, b[1] - l * dn * w, b[2] + sg * out[2] * l * u + D[2] * l * v]; lim([at(-.1, -.12, 0), at(.55, .2, .35), at(1, .78, 1)], [r * 1.25, r * .9, r * .45, .002], { n: 8, s: 9, flat: .72, cap: .3 }); };
    if (i) { spike(.46, .075, 1); spike(.5, .055, -1, .02); if (!stag) spike(.74, .065, 1, .023); for (const [l, sg] of [[.115, 1], [.1, -1], [.07, .35], [.06, -.4]]) spike(.965, l, sg, .024, .5); }
    else { for (const [t, l] of stag ? [[.32, .07], [.45, .078], [.57, .085], [.69, .092], [.81, .1], [.955, .15]] : [[.42, .115], [.67, .14], [.95, .175]]) spike(t, l, 1, stag ? .032 : .046, .1); spike(.95, .085, -1, .02, .4); }
    const shank = G; G = [];
    // 跗節：四個短節（末端寬、下面有刺）加一個長節，末端雙爪與中間的爪間突
    const bend = t => t3(an, fo, t, -.02 * Math.sin(Math.PI * Math.min(1, t * 1.05)) * .7), J = [0, .17, .325, .475, .625, .985];
    for (let n = 0; n < 5; n++) {
      const a = bend(J[n]), b = bend(J[n + 1] - .012); lim([a, t3(a, b, .5, n === 4 ? .006 : 0), b], n === 4 ? [.01, .013, .016, .023] : [.011, .017, .025, .022], { n: 8, s: 10, ta: .35 });
      if (n < 4) for (const e of [1, -1]) lim([[b[0] - D[0] * .012 + e * out[0] * .01, b[1] - .008, b[2] - D[2] * .012 + e * out[2] * .01], [b[0] + D[0] * .03 + e * out[0] * .024, b[1] - .016, b[2] + D[2] * .03 + e * out[2] * .024]], [.008, .002], { n: 2, s: 5 });
    }
    const e0 = bend(.965), fx = fo[0] - an[0], fz = fo[2] - an[2], fl = Math.hypot(fx, fz), C = [fx / fl, fz / fl], claw = (u, v, y) => [e0[0] + C[0] * u - C[1] * v, y, e0[2] + C[1] * u + C[0] * v];
    both(e => lim([[e0[0], e0[1], e0[2]], claw(.04, .034 * e, e0[1] + .022), claw(.078, .056 * e, e0[1] + .006), claw(.096, .064 * e, Y + .002)], [.017, .015, .01, .0025], { n: 10, s: 8, cap: .3, tb: .5 }));
    lim([e0, claw(.03, 0, e0[1] + .002)], [.01, .006], { n: 2, s: 6 });
    // 剛毛沿著脛節兩側的稜排成列，腿節下緣一排短毛
    for (let n = 0; n < 60; n++) { const t = R(.12, .98), b = t3(kn, an, t, .02), e = Math.random() < .5 ? 1 : -1; fur6.push([rl([b[0] + out[0] * .035 * e, b[1], b[2] + out[2] * .035 * e]), [out[0] * e + D[0] * 1.1, -.4, out[2] * e + D[2] * 1.1], R(.03, .065), .0021, i]); }
    for (let n = 0; n < 34; n++) { const b = t3(o, kn, R(.3, .97), -.045 * K); fur6.push([rl([b[0] + out[0] * R(-.04, .04), b[1], b[2] + out[2] * R(-.04, .04)]), [R(-.2, .6), -1, R(-.4, .4)], R(.03, .055), .0021, i]); }
    G.push(fur(Array.from({ length: 22 }, () => { const b = bend(R(.05, .62)); return [rl([b[0], b[1] - .012, b[2]]), [R(-1, 1) + D[0], -.5, R(-1, 1) + D[2]], R(.02, .045), .0018]; }), c.hair));
    const A = rl(an), hair = fur(fur6.filter(x => x[4] === i), c.hair), lg = merge(shank), ft = shift(merge(G), -A[0], -A[1], -A[2]), F = rl(fo).map((v, n) => v - A[n]);
    both(s => { const g = new THREE.Group(); g.position.set(o[0] * s, o[1], o[2]); body.add(g); add(g, s > 0 ? lg : merge([lg], 1), mLeg); add(g, s > 0 ? hair : merge([hair], 1), mHair).castShadow = false; const ankle = new THREE.Group(); ankle.position.set(A[0] * s, A[1], A[2]); g.add(ankle); add(ankle, s > 0 ? ft : merge([ft], 1), mLeg); legs.push({ g, ankle, s, i, ph: (i + (s > 0 ? 0 : 1)) % 2 * Math.PI, shin: V(A[0] * s, A[1], A[2]), foot: V(F[0] * s, F[1], F[2]) }); });
  });

  // 環境遮蔽的替身球：翅鞘與腹、前胸、頭、角或大顎、六隻腳
  const bl = [], dot = (x, y, z, r) => bl.push(x, y, z, r * r), row = (pts, n, a, b, X = 0, Y0 = 0, Z = 0) => { const cv = new THREE.CatmullRomCurve3(pts.map(p => V(...p))); for (let i = 0; i < n; i++) { const t = (i + .5) / n, q = cv.getPoint(t); dot(q.x + X, q.y + Y0, q.z + Z, mix(a, b, t)); } };
  for (let i = 0; i < 6; i++) { const t = (i + .5) / 6, w = E.W * Math.sqrt(1 - Math.max(0, (t - .4) / .62) ** 2); for (const e of [-.52, 0, .52]) dot(e * w, E.yb + .03, E.z0 - E.L * t, .25 * w / E.W); }
  for (const e of [-.27, 0, .27]) for (const z of [pz0 + .16, pz1 - .15]) dot(e, E.yb + .06, z, .23);
  both(s => {
    if (stag) { dot(.24 * s, c.hy + .02, c.hz + .14 + mz, .19); row(mir(siva ? [[.28, .03, .57], [.46, .04, .95], [.43, .04, 1.36], [.11, .03, 1.72]] : [[.31, -.04, .54], [.41, -.04, .95], [.37, -.15, 1.28], [.12, -.28, 1.64]], s), 7, siva ? .11 : .14, .04, 0, c.hy, c.hz); }
    LG.forEach(([o, kn, an]) => { row(mir([o, kn], s), 4, .085, .06); row(mir([kn, an], s), 3, .04, .05); });
  });
  dot(0, c.hy, c.hz + .1 + mz, stag ? .2 : .17);
  if (kab) { row([[0, -.01, .2], [0, .09, .42], [0, .27, .84], [0, .58, 1.15]], 6, .12, .075, 0, c.hy, c.hz); row([[0, .22, .62], [0, .46, .95]], 3, .1, .05); }
  if (herc) { row([[0, .15, .7], [0, .405, 1.45], [0, .375, 2.05], [0, .06, 2.9]], 10, .18, .04); row([[0, -.02, .2], [0, -.06, .5], [0, -.03, 1], [0, .4, 1.72]], 7, .12, .04, 0, c.hy, c.hz); }
  const BL = Float32Array.from(bl);
  const tz = c.hz + (stag ? .72 : .3), dim = (k, z0, z1, z) => mix(k, 1, smooth(z0, z1, z)), eEx = (x, y, z) => [c.thin * (smooth(E.yb + .05, E.yb - .03, y) + .6 * smooth(zr + .16, zr + .02, z)), 1, dim(.03, E.z0 + .004, E.z0 - .045, z) * (1 - .45 * bell(x, 0, .012))];
  const EX = new Map([[ely[0].children[0], eEx], [ely[1].children[0], eEx], [mScu, (x, y, z) => [0, .8, .88 * dim(.3, E.z0 + .045, E.z0, z)]], [mBel, (x, y, z) => [0, .7, y > -.04 ? dim(.28, E.z0 - .1, E.z0 - .34, z) : 1]],
    [mPron, (x, y, z) => [c.thin * .6 * (y < .34 ? bell(z, pz0 + .02, .035) + .5 * bell(z, pz1 - .02, .03) : 0), (.6 + .4 * smooth(.05, .4, Math.abs(x))) * (1 - .8 * smooth(1.0, 1.5, z)), dim(.3, pz0 - .005, pz0 + .05, z) * (Math.hypot(x, y) < .33 && y < .3 ? dim(.4, pz1 + .01, pz1 - .09, z) : 1)]],
    [mHead, (x, y, z) => [0, 1 - .75 * smooth(tz, tz + .8, z), dim(.35, c.hz - .1, c.hz + (stag ? .02 : 0), z)]]]);      // 刻點往角與大顎尖端漸漸磨平；零件接縫處最暗
  body.traverse(m => { if (!m.isMesh || !(m.material === mBody || m.material === mLeg || m.material === mEly || m.material === mEye)) return; let x = 0, y = 0, z = 0; for (let q = m; q !== body; q = q.parent) { x += q.position.x; y += q.position.y; z += q.position.z; } shade(m.geometry, BL, x, y, z, c.dust, EX.get(m)); });

  // 鍬形蟲的大顎會開合：頭是一整塊，另存一份「張到最開」的形狀，兩邊各繞著顎根轉開
  if (stag) {
    const g = mHead.geometry, p = g.attributes.position, n = g.attributes.normal, P = new Float32Array(p.count * 3), N = new Float32Array(p.count * 3), W = siva ? .49 : .61;                      // 從夾緊算起，扁鍬每邊約 40 度、鬼豔約 33 度。沒有查到實測值，待專家確認
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), s = x < 0 ? -1 : 1, w = smooth(.53, .72, z) * Math.max(smooth(.08, .17, Math.abs(x)), smooth(.76, .82, z)); if (!w) continue;
      const a = s * W * w, C0 = Math.cos(a) - 1, S0 = Math.sin(a), X = x - s * .3, Z = z - .56, nx = n.getX(i), nz = n.getZ(i);
      P[i * 3] = X * C0 + Z * S0; P[i * 3 + 2] = Z * C0 - X * S0; N[i * 3] = nx * C0 + nz * S0; N[i * 3 + 2] = nz * C0 - nx * S0;
    }
    g.morphTargetsRelative = true; g.morphAttributes.position = [new THREE.BufferAttribute(P, 3)]; g.morphAttributes.normal = [new THREE.BufferAttribute(N, 3)]; mHead.updateMorphTargets();
  }
  root.userData = { id, body, head, ely, wings, legs, mEly, y: c.y, jaws: stag && mHead, jaw: 0, jt: 0 };
  return root;
}
// 倒木是半徑 2.7 的圓柱，離中線越遠地面越低，樹皮稜線約高出 .085；ground 可換成別的地形
const LOG = 2.7, onLog = (x, z) => Math.sqrt(Math.max(.5, LOG * LOG - Math.min(z * z, 4))) - LOG + .085;
const eu = new THREE.Euler(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), pt = V(), base = V(), ax = V(), mw = new THREE.Matrix4();
// 姿勢更新：walk 0~1 走路、open 0~1 展翅、crouch 壓低、nod 頭角上挑
export function poseBeetle(b, t, { walk = 0, open = 0, crouch = 0, nod = 0, jaw = 0, ground = onLog } = {}) {
  // jaw：1 張到最開、0 平常、-1 夾到底
  const u = b.userData; if (u.jaws) { u.jaw += (jaw + Math.sin(t * 1.1) * .03 + .05 - u.jaw) * (1 - Math.exp(-Math.min(.1, Math.max(0, t - u.jt)) * 22)); u.jt = t; u.jaws.morphTargetInfluences[0] = u.jaw < 0 ? u.jaw * .16 : u.jaw; }
  let bob = Math.sin(t * 2) * .008 - crouch * .1 + walk * .015 * Math.sin(t * 26), pitch = crouch * .1 - nod * .35;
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
