// 特效：火花、木屑、塵土、樹液、落葉、蓄力光點、殘影、土粒、金光
// 池子一開始就配好，之後不再配置記憶體；沒有東西活著時，每個網格都關掉，不花成本
import * as THREE from './vendor/three.module.min.js';

const { random, sqrt, sin, cos, min, max, abs, exp, PI } = Math, TAU = PI * 2, R = 2.7;
const calm = !!globalThis.matchMedia?.('(prefers-reduced-motion:reduce)').matches;      // 減少動態：量少一點、不閃光
const rr = (a, b) => a + random() * (b - a), clamp = (v, a, b) => min(b, max(a, v)), num = (v, d, a, b) => Number.isFinite(v) ? clamp(v, a, b) : d;
const NG = 420, ND = 90, NC = 240, NL = 28, NS = 72, NT = 3, TP = 22, SUB = 3, UPS = .045;          // 各池子上限
const STREAK = 0, MOTE = 1, GLINT = 2, PUFF = 3, RING = 4, FLASH = 5, CRACK = 6, CORE = 7;        // 光點的形狀
const AIR = 0, LOG = 1, CAVE = 2, PULL = 3;                                             // 碰到什麼：空氣、倒木、蛹室、蓄力

// ---------- 貼圖：紅=雲霧雜訊、綠=裂痕、藍=細絲雜訊 ----------
function atlas() {
  const n = 256, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.lineCap = 'round'; g.globalCompositeOperation = 'lighter'; const GLOWS = ['#001c00', '#004000', '#00a000'];       // 外圍淡、中間亮，像燒紅的裂縫
  const crack = (x, y, out, w, len) => {
    let a = out; while (len > 0 && w > .35) {
      const s = rr(5, 15), X = x + cos(a) * s, Y = y + sin(a) * s; for (let i = 0; i < 3; i++) { g.strokeStyle = GLOWS[i]; g.lineWidth = w * [3.6, 1.8, .7][i]; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); }
      x = X; y = Y; len -= s; w *= .87; a = out + rr(-.75, .75); if (random() < .28) crack(x, y, out + (random() < .5 ? -1 : 1) * rr(.45, 1), w * .6, len * .55);
    }
  };
  for (let i = 0; i < 9; i++) crack(128, 128, (i + rr(-.35, .35)) / 9 * TAU, rr(1.7, 3.4), rr(45, 116));
  const d = g.getImageData(0, 0, n, n), px = d.data, lat = Array.from({ length: 2 }, () => Float32Array.from({ length: 4096 }, random));
  const vn = (l, x, y, p) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), L = lat[l], i0 = i % p, i1 = (i + 1) % p, j0 = (j % p) * 64, j1 = ((j + 1) % p) * 64; return (L[i0 + j0] * (1 - a) + L[i1 + j0] * a) * (1 - b) + (L[i0 + j1] * (1 - a) + L[i1 + j1] * a) * b; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, u = x / n, v = y / n;
    px[i] = 255 * clamp((vn(0, u * 4, v * 4, 4) * .5 + vn(0, u * 8, v * 8, 8) * .27 + vn(1, u * 16, v * 16, 16) * .15 + vn(1, u * 32, v * 32, 32) * .08 - .5) * 1.55 + .5, 0, 1);
    px[i + 2] = 255 * (vn(1, u * 32, v * 32, 32) * .6 + vn(0, u * 64, v * 64, 64) * .4); px[i + 3] = 255;
  }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
}

// ---------- 面向鏡頭的光點與塵霧（同一個著色器；預乘透明度，所以能同時畫加亮與遮蓋） ----------
const VERT = `attribute vec3 iPos, iVel; attribute vec4 iA, iB, iC; uniform float uPx; varying vec2 q, e; varying vec3 vW, vSun; varying vec4 vA, vB, vC;
void main() {
  float k = iA.w, s = iA.x; vec4 mv = modelViewMatrix * vec4(iPos, 1.); vec2 c = position.xy, off; q = c; vA = iA; vB = iB; vC = iC;
  vSun = normalize(mat3(viewMatrix) * (iC.z > 1.5 && iC.z < 2.5 ? vec3(2.4, 6.2, 6.4) : vec3(3., 8., 4.)));
  if (k < .5) {                                                              // 火花：沿著螢幕上的速度方向拉長，至少一個像素寬
    vec3 v = mat3(modelViewMatrix) * iVel; float l = length(v.xy), w = max(s, uPx * -mv.z * .8); vec2 d = l > .001 ? v.xy / l : vec2(1., 0.);
    vA.z *= s / w; off = d * (w * 2. + (c.x - 1.) * .5 * (l * iC.w + w * 4.)) + vec2(-d.y, d.x) * c.y * w * 3.; e = c;
  } else { float a = iA.y, x = cos(a), y = sin(a); e = mat2(x, y, -y, x) * c; off = e * s; }
  vW = iPos + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * off.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * off.y;
  vA.z *= smoothstep(.3, 1.5, -mv.z);
  float f = 1. - min(.5, (k > 3.5 ? 1.1 : k < .5 ? .15 : 0.) / max(.1, -mv.z));  // 閃光往鏡頭拉近，才不會被甲蟲擋掉
  gl_Position = projectionMatrix * vec4((mv.xyz + vec3(off, 0.)) * f, 1.);
}`;
const FRAG = `uniform sampler2D t; varying vec2 q, e; varying vec3 vW, vSun; varying vec4 vA, vB, vC;
void main() {
  float k = vA.w, r2 = dot(q, q), r = sqrt(r2), a = vA.z, life = vC.y, sd = vC.x, dark = 0.; vec3 c = vB.rgb;
  float h = vC.z < .5 || vC.z > 2.5 ? 9. : vC.z < 1.5 ? length(vec2(vW.y + 2.7, vW.z)) - 2.7 : max((1. - length((vW - vec3(0., .35, 0.)) / vec3(1.68, 1.75, 1.55))) * 1.5, (vW.z - .45) * 2.);   // 離樹皮（或蛹室壁）多遠
  if (k > .5 && r2 > 1.) discard;
  if (k < .5) { float x = q.x * .5 + .5, g = exp(-q.y * q.y * 9.); a *= x * x * smoothstep(1., .82, x) * g; c *= 1. + 1.6 * g * x; a *= smoothstep(-.03, .03, h); }
  else if (k < 1.5) { a *= smoothstep(1., .15, r); }
  else if (k < 2.5) { a *= exp(-r2 * 70.) * 4. + exp(-r2 * 7.) * .16 * (1. - r) + exp(-abs(q.y) * 40. - r * 5.) * .6 * (1. - r); }
  else if (k < 3.5) {                                                        // 塵霧：雜訊決定濃淡，往太陽方向取樣算明暗
    vec2 u = q * .2 + vec2(sd, sd * 1.7); float n = texture2D(t, u).r, m = texture2D(t, u * 1.9 + life * .1).b, s = texture2D(t, (q + .3 * vSun.xy) * .2 + vec2(sd, sd * 1.7)).r;
    float d = (1. - r2) * (.3 + n * .95 + (m - .5) * .35); a *= smoothstep(.16 + life * .42, .95, d) * smoothstep(0., .3, h);
    float l = clamp(dot(normalize(vec3(e, sqrt(1. - r2) + .2)), vSun) * .5 + .45 + (n - s) * 2.3, 0., 1.); c *= mix(vec3(.5, .46, .44), vec3(2.7, 2.3, 1.75), l * l);
  }
  else if (k < 4.5) {                                                        // 震波：一圈亮線貼著一圈暗線，像空氣折射
    float g = atan(q.y, q.x) * .159155, n = texture2D(t, vec2(g * 2. + sd, sd)).r, m = texture2D(t, vec2(g * 2. + sd * 3., r * .12)).r, w = min(.07, mix(.02, .011, life) / vA.x), d = (r - .87 - (n - .5) * .1) / w;
    float gap = smoothstep(.2, .75, n) * (.35 + .8 * m), lit = exp(-d * d) * gap; dark = exp(-(d + 2.) * (d + 2.) * .6) * gap * a * .6; a *= (lit * .8 + exp((r - .9) * 13.) * .1 * step(d, 0.) * m) * smoothstep(1., .96, r);
  }
  else if (k < 5.5) {                                                        // 閃光：極小的白熱核心 + 不規則的光芒
    float g = atan(q.y, q.x) * .159155, y = texture2D(t, vec2(g * 3. + sd, sd * 3.)).b * .6 + texture2D(t, vec2(g + sd, sd)).r * .4; float o = (1. - r) * (1. - r);
    c = vec3(1., .93, .8) * exp(-r2 * 95.) * 9. + c * (exp(-r2 * 9.) * .55 + pow(y, 3.) * exp(-r * 4.5) * 3.4) * o;
  }
  else if (k > 6.5) { a *= exp(-r2 * 7.) * (1. - r); c *= 1. + 3. * exp(-r2 * 60.); }
  else { float g = texture2D(t, q * .5 + .5).g, edge = min(1.1, life * 7.); a *= smoothstep(edge, edge - .3, r) * smoothstep(life * .7, life * .7 + .5, g) * smoothstep(1., .45, r); c = mix(c * vec3(1., .75, .5), vec3(9., 5.6, 2.4), smoothstep(.4, .95, g) * (1. - life) * (1. - r * .6)); }
  if (a + dark < .002) discard;
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, min(1., a * (1. - vB.w) + dark));
}`;

// 光點全部畫完後，再把亮的核心補進深度（不影響彼此疊加），景深後製才不會把前景的火花當成遠方背景糊掉
const CORES = `varying vec2 q; varying vec4 vA, vB, vC; void main() {
  float k = vA.w, r = length(q); if (vA.z < .15 || (k > 2.5 && k < 4.5) || k > 5.5) discard;
  if (k < .5) { if (abs(q.y) > .52 || q.x < -.6) discard; } else if (k < 1.5) { if (r > .7) discard; } else if (k < 2.5) { if (r > .3) discard; } else if (r > .22) discard;
  gl_FragColor = vec4(0.);
}`;

// 每顆的資料：位置3 速度3 大小0 大小1 轉角 轉速 年齡 壽命 形狀 色3 濃度 阻力 重力 碰撞 種子 彈性 加亮 拖長 起點3 飄動
const W = 28, X = 0, V = 3, S0 = 6, S1 = 7, ROT = 8, SPIN = 9, AGE = 10, LIFE = 11, KIND = 12, C = 13, AL = 16, DRAG = 17, GRAV = 18, HIT = 19, SEED = 20, BNC = 21, ADD = 22, EXPO = 23, OF = 24, WAND = 27;
class Sprites {
  constructor(n, mat, order) {
    this.n = n; this.p = new Float32Array(n * W); this.on = new Uint8Array(n); this.head = 0; this.alive = 0;
    const g = new THREE.InstancedBufferGeometry(), b = this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 18), 18, 1); b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    [['iPos', 3, 0], ['iVel', 3, 3], ['iA', 4, 6], ['iB', 4, 10], ['iC', 4, 14]].forEach(([k, s, o]) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, s, o)));
    g.instanceCount = 0; this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false;
  }
  // 拿一格來用：優先找空的，滿了就蓋掉最舊的
  add(kind, x, y, z, vx, vy, vz, s0, s1, life, r, g, b, al, add) {
    let i = this.head; for (let t = 0; t < 40 && this.on[i]; t++) i = (i + 1) % this.n;
    if (this.on[i]) i = this.head; this.head = (i + 1) % this.n; if (!this.on[i]) { this.on[i] = 1; this.alive++; }
    const p = this.p, o = i * W; p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = vx; p[o + 4] = vy; p[o + 5] = vz; p[o + S0] = s0; p[o + S1] = s1; p[o + ROT] = random() * TAU; p[o + SPIN] = 0; p[o + AGE] = 0; p[o + LIFE] = life; p[o + KIND] = kind;
    p[o + C] = r; p[o + C + 1] = g; p[o + C + 2] = b; p[o + AL] = al; p[o + DRAG] = 0; p[o + GRAV] = 0; p[o + HIT] = AIR; p[o + SEED] = random(); p[o + BNC] = 0; p[o + ADD] = add; p[o + EXPO] = .03; p[o + WAND] = 0; return o;
  }
  clear() { this.on.fill(0); this.alive = 0; this.mesh.visible = false; this.mesh.geometry.instanceCount = 0; }
}

// ---------- 立體碎片：同一個方塊，在著色器裡依種子扭成薄片、尖木刺或碎粒 ----------
const WARP = `
  vec3 pp = aSeed.w > 1.5 ? mix(position, normalize(position) * .6, .8) : position; float sx = length(instanceMatrix[0].xyz), sy = max(1e-5, length(instanceMatrix[1].xyz));
  pp += (sin(pp.zxy * vec3(4.1, 6.3, 3.7) + aSeed.xyz * 40.) * .7 + sin(pp.yzx * vec3(9., 13., 8.) + aSeed.yzx * 70.) * .3) * (aSeed.w > 1.5 ? vec3(.2) : vec3(.13, .16, .17));
  if (aSeed.w < 1.5) pp.x += sign(pp.x) * smoothstep(.3, .5, abs(pp.x)) * (sin(pp.z * 11. + aSeed.y * 60.) * .12 + sin(pp.z * 27. + aSeed.z * 90. + pp.x * 4.) * .05);      // 斷口參差
  if (aSeed.w > .5 && aSeed.w < 1.5) pp.yz *= mix(1., .12, smoothstep(-.25, .5, pp.x)) * mix(1., .45, smoothstep(-.3, -.5, pp.x));   // 木刺一頭尖
  if (aSeed.w < 1.5) pp.y += (pp.x * pp.x - .08) * (aSeed.x - .35) * .8 * sx / sy;      // 樹皮微微捲曲
  vec3 transformed = pp;`;
const warp = (m, col) => { m.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSeed; varying vec3 vG;').replace('#include <begin_vertex>', WARP + '\n vG = pp * vec3(sx, sy, length(instanceMatrix[2].xyz)) + aSeed.xyz;');
  if (col) { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n if (aSeed.w > 1.5) vColor = instanceColor;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1. + .2 * sin(vG.z * 170. + sin(vG.x * 23.) * 1.7) * sin(vG.z * 71. + vG.y * 90.);'); }
}; return m; };
const LIT = 'vec3 sunV = normalize(mat3(viewMatrix) * vec3(3., 8., 4.));';
const patch = (m, code, vert) => { m.onBeforeCompile = s => { if (vert) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vert); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + LIT + code); }; return m; };

// 立體碎片的資料：位置3 速度3 四元數4 角速度3 大小3 年齡 壽命 阻力 彈性 碰撞 靜止 收尾 相位
const B = 25, BT = 24, Q = 6, AV = 10, SC = 13, BA = 16, BL = 17, BD = 18, BB = 19, BH = 20, REST = 21, OUT = 22, PH = 23;
class Solids {
  constructor(n, geo, mat, shadow) {
    this.n = n; this.p = new Float32Array(n * B); this.on = new Uint8Array(n); this.head = 0; this.alive = 0;
    const m = this.mesh = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.array.fill(0); m.setColorAt(0, new THREE.Color(1, 1, 1));
    this.seed = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); geo.setAttribute('aSeed', this.seed); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true;
  }
  add(x, y, z, vx, vy, vz, sx, sy, sz, life, r, g, b, type) {
    let i = this.head; for (let t = 0; t < 40 && this.on[i]; t++) i = (i + 1) % this.n;
    if (this.on[i]) i = this.head; this.head = (i + 1) % this.n; if (!this.on[i]) { this.on[i] = 1; this.alive++; }
    const p = this.p, o = i * B, w = 9 / (1 + sx * 5); p[o] = x; p[o + 1] = y; p[o + 2] = z; p[o + 3] = vx; p[o + 4] = vy; p[o + 5] = vz;
    qa.set(rr(-1, 1), rr(-1, 1), rr(-1, 1), rr(-1, 1)); if (qa.lengthSq() < .01) qa.set(0, 0, 0, 1); qa.normalize(); p[o + 6] = qa.x; p[o + 7] = qa.y; p[o + 8] = qa.z; p[o + 9] = qa.w;
    p[o + AV] = rr(-w, w) * 1.6; p[o + AV + 1] = rr(-w, w); p[o + AV + 2] = rr(-w, w) * 1.6; p[o + SC] = sx; p[o + SC + 1] = sy; p[o + SC + 2] = sz; p[o + BA] = 0; p[o + BL] = life; p[o + BD] = .7; p[o + BB] = .38; p[o + BH] = LOG; p[o + REST] = 0; p[o + OUT] = .45; p[o + PH] = random() * TAU; p[o + BT] = 0;
    const c = this.mesh.instanceColor.array, s = this.seed.array; c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; s[i * 4] = random(); s[i * 4 + 1] = random(); s[i * 4 + 2] = random(); s[i * 4 + 3] = type;
    this.mesh.instanceColor.needsUpdate = true; this.seed.needsUpdate = true; return o;
  }
  clear() { this.on.fill(0); this.alive = 0; this.mesh.instanceMatrix.array.fill(0); this.mesh.instanceMatrix.needsUpdate = true; this.mesh.count = 0; this.mesh.visible = false; }
}
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), nrm = new THREE.Vector3(), eye = new THREE.Vector3(-3, 4, 8), tint = new THREE.Color();
const SRGB = THREE.SRGBColorSpace, lin = c => { tint.set(c); return [tint.r, tint.g, tint.b]; };

function chipGeo() {
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 1, 4).toNonIndexed(), n = g.attributes.normal, p = g.attributes.position, c = new Float32Array(n.count * 3), bark = lin('#6a4c34'), wood = lin('#b88a56'), side = lin('#9a6e41');
  for (let i = 0; i < n.count; i++) { const k = n.getY(i) > .5 ? bark : n.getY(i) < -.5 ? wood : side, d = .86 + .28 * abs(sin(p.getX(i) * 9 + p.getZ(i) * 14)); c.set([k[0] * d, k[1] * d, k[2] * d], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g;
}
function leafGeo() {
  const pos = [], col = [], idx = [], N = 9; for (let i = 0; i <= N; i++) { const t = i / N, w = .23 * sin(PI * t ** .75) * (1 + .06 * (i % 2)) + .004; for (let j = -2; j <= 2; j++) { const u = j / 2; pos.push(t - .5, .42 * abs(u) * w - .3 * (t - .5) ** 2 + .008 * sin(t * 13 + j * 2), u * w); const k = j ? .8 + .16 * (i % 2) * (abs(j) - 1) : 1.5; col.push(k, k, k * .9); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// 每種撞擊的配方：火花數/速度、木屑數/大小、塵、餘光點、震波、閃光、往前/往上/側向的力道
const TYPE = {
  hit:     { sp: 34, sv: 8.5,  ch: 26, cs: 1.15, du: 9,  mo: 9,  ring: 1.1,  fl: 1.05, f: 1,   u: 4.8, s: 3.3 },
  ram:     { sp: 36, sv: 9.5,  ch: 36, cs: 1.3,  du: 12, mo: 10, ring: 1.25, fl: 1.05, f: 2.2, u: 4.3, s: 3.2 },
  lift:    { sp: 30, sv: 8,    ch: 36, cs: 1.25, du: 11, mo: 12, ring: 1.05, fl: 1,    f: .6,  u: 6.6, s: 2.6 },
  hold:    { sp: 20, sv: 6,    ch: 38, cs: .72,  du: 9,  mo: 8,  ring: .75,  fl: .7,   f: .2,  u: 3.7, s: 3 },
  clash:   { sp: 64, sv: 10.5, ch: 14, cs: .9,   du: 5,  mo: 10, ring: .95,  fl: 1.2,  f: .3,  u: 4.2, s: 3.3 },
  crit:    { sp: 60, sv: 10.5, ch: 38, cs: 1.3,  du: 10, mo: 16, ring: 1.45, fl: 1.35, f: 1.3, u: 5.3, s: 3.4, crack: 1 },
  special: { sp: 88, sv: 11.5, ch: 60, cs: 1.4,  du: 18, mo: 30, ring: 1.9,  fl: 1.6,  f: 1.5, u: 5.8, s: 3.8, crack: 1.35, twice: 1 },
};

export function makeFx(scene) {
  const tex = atlas(), many = calm ? .45 : 1, cnt = v => { v *= many; const n = Math.floor(v); return n + (random() < v - n ? 1 : 0); };
  const mat = new THREE.ShaderMaterial({ uniforms: { t: { value: tex }, uPx: { value: .001 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false });
  const puffs = new Sprites(ND, mat, 20), glow = new Sprites(NG, mat, 22);
  const cores = new THREE.Mesh(glow.mesh.geometry, new THREE.ShaderMaterial({ uniforms: mat.uniforms, vertexShader: VERT, fragmentShader: CORES, transparent: true, blending: THREE.NoBlending, colorWrite: false, depthWrite: true })); cores.frustumCulled = false; cores.renderOrder = 23; glow.mesh.add(cores);
  const woodM = warp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, flatShading: true, envMapIntensity: 1.15 }), true);
  const wood = new Solids(NC, chipGeo(), woodM, true); wood.mesh.customDepthMaterial = warp(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  const leaf = new Solids(NL, leafGeo(), patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, side: THREE.DoubleSide, envMapIntensity: .8 }), 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.25, 1.2, .5) * max(0., -dot(normal, sunV)) * 1.6;'), true);      // 逆光時葉子會透光
  const sap = new Solids(NS, new THREE.IcosahedronGeometry(.5, 2), patch(new THREE.MeshStandardMaterial({ color: '#7a3c05', roughness: .05, envMapIntensity: 1.5, transparent: true, opacity: .88 }), 'float th = max(0., dot(normal, normalize(vec3(-sunV.xy, sunV.z * .4)))); totalEmissiveRadiance += vec3(1.35, .5, .03) * (.06 + th * th * th * .8);', 'float st = clamp(length(instanceMatrix[1].xyz) / max(1e-5, length(instanceMatrix[0].xyz)) - 1., 0., 1.); transformed.xz *= 1. - st * .8 * smoothstep(.2, -.5, position.y);'), true);      // 透明樹液：背光面會聚光
  // 殘影帶：三條共用一個網格
  const PN = (TP - 1) * SUB + 1, tg = new THREE.BufferGeometry(), tpos = new Float32Array(NT * PN * 6), tcol = new Float32Array(NT * PN * 8), tuv = new Float32Array(NT * PN * 4), ti = [];
  for (let k = 0; k < NT; k++) for (let i = 0; i < PN - 1; i++) { const a = (k * PN + i) * 2; ti.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  for (let i = 0; i < NT * PN; i++) { tuv[i * 4 + 1] = -1; tuv[i * 4 + 3] = 1; tuv[i * 4] = tuv[i * 4 + 2] = (i % PN) / PN; }
  tg.setAttribute('position', new THREE.BufferAttribute(tpos, 3).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('col', new THREE.BufferAttribute(tcol, 4).setUsage(THREE.DynamicDrawUsage)); tg.setAttribute('uv', new THREE.BufferAttribute(tuv, 2)); tg.setIndex(ti);
  const tail = new THREE.Mesh(tg, new THREE.ShaderMaterial({ uniforms: { t: { value: tex } }, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 col; varying vec4 vC; varying vec2 vU; void main() { vC = col; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D t; varying vec4 vC; varying vec2 vU; void main() { float y = vU.y, n = texture2D(t, vec2(vU.x * .35, y * .16 + .3)).b, a = vC.a * (exp(-y * y * 60.) * .55 + (1. - y * y) * (1. - y * y) * (.1 + n * n * .75));
      gl_FragColor = vec4(vC.rgb * (1. + exp(-y * y * 60.) * vC.a * 1.5), 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * a, 0.); }` }));
  tail.frustumCulled = false; tail.visible = false; tail.renderOrder = 21;
  const trails = Array.from({ length: NT }, () => ({ get: null, on: false, n: 0, fade: 0, col: new Float32Array(3), p: new Float32Array(TP * 4) }));
  // 撞擊瞬間照亮周圍的光（一直在場景裡，亮度平常是 0，數量不變就不會重新編譯）
  const lamp = new THREE.PointLight('#ffb468', 0, 7, 1.5); lamp.position.set(0, 1.5, 1);
  const root = new THREE.Group(); root.name = 'fx'; root.add(wood.mesh, leaf.mesh, sap.mesh, puffs.mesh, tail, glow.mesh, lamp); scene?.add?.(root);
  // 前幾次真正畫圖時先把每個著色器編譯好，第一次撞擊才不會頓
  let warm = 3, envSeen = null, idle = false; const all = [wood, leaf, sap, puffs, glow];
  const pre = r => { const t = r.getRenderTarget?.(), h = (t ? t.height : r.domElement?.height) || 800; mat.uniforms.uPx.value = 2 * pxK / h; }; let pxK = .325;
  puffs.mesh.onBeforeRender = glow.mesh.onBeforeRender = pre; glow.mesh.onAfterRender = () => { if (warm > 0) warm--; };

  let last = performance.now(), clock = 0, flashAt = -9, lit = 0, litK = 1; const charge = { get: null, on: false, k: 0, acc: 0, F: 1, x: 0, y: .6, z: 0 };
  const at = p => { va.set(num(p?.x, 0, -30, 30), num(p?.y, .4, -10, 20), num(p?.z, 0, -30, 30)); return va; };
  const floorY = z => abs(z) < R ? sqrt(R * R - z * z) - R + UPS : -99;
  const opt = o => o && typeof o === 'object' ? o : {}, pow = o => num(o.power, 1, .1, 3), way = o => o.dir < 0 ? -1 : 1;

  const far = (x, y, z) => clamp((sqrt((eye.x - x) ** 2 + (eye.y - y) ** 2 + (eye.z - z) ** 2) / 9) ** .75, 1, 1.8);        // 直拿手機時鏡頭比較遠：特效跟著放大，才看得清楚
  // ---- 基本材料 ----
  function spark(x, y, z, vx, vy, vz, w, life, hot, hit = LOG) { const o = glow.add(STREAK, x, y, z, vx, vy, vz, w, w, life, 7 * hot, 3.7 * hot, 1.25 * hot, 1, 1), p = glow.p; p[o + DRAG] = 1.5; p[o + GRAV] = 9; p[o + HIT] = hit; p[o + BNC] = rr(.25, .55); p[o + EXPO] = .05; }
  function mote(x, y, z, vx, vy, vz, s, life, hit = LOG) { const o = glow.add(MOTE, x, y, z, vx, vy, vz, s, s, life, 1.9, 1.3, .55, rr(.35, .9), 1), p = glow.p; p[o + DRAG] = 1.9; p[o + GRAV] = rr(-.12, .1); p[o + HIT] = hit; p[o + WAND] = .5; }
  function puff(x, y, z, vx, vy, vz, s0, s1, life, al, c = DUST, hit = LOG) { const o = puffs.add(PUFF, x, y, z, vx, vy, vz, s0, s1, life, c[0], c[1], c[2], al, 0), p = puffs.p; p[o + DRAG] = 3.4; p[o + GRAV] = -.25; p[o + HIT] = hit; p[o + SPIN] = rr(-.7, .7); p[o + BNC] = 0; }
  const DUST = lin('#ad977a'), SOIL = lin('#5e4330');
  // 一片木屑：s 大小倍率。大片少、碎粒多，才像真的炸開
  function chip(x, y, z, vx, vy, vz, s, small) {
    const k = random(), v = rr(.75, 1.2), stay = random() < .3 ? rr(3.5, 6.5) : rr(1.3, 2.8); let o;
    if (small || k < .42) { const a = rr(.022, .06) * s; tint.setHSL(rr(.055, .09), rr(.35, .55), rr(.14, .42), SRGB); o = wood.add(x, y, z, vx, vy, vz, a * rr(.8, 1.7), a * rr(.5, 1), a * rr(.7, 1.3), stay, tint.r, tint.g, tint.b, 2); }
    else if (k < .8) { const a = rr(.12, .34) * s; o = wood.add(x, y, z, vx, vy, vz, a, a * rr(.09, .18), a * rr(.12, .26), stay, v, v * rr(.92, 1), v * rr(.8, 1), 1); }
    else { const a = rr(.09, .22) * s; o = wood.add(x, y, z, vx, vy, vz, a, a * rr(.07, .15), a * rr(.4, .8), stay, v, v * rr(.92, 1), v * rr(.82, 1), 0); wood.p[o + BD] = 1.3; }
    return o;
  }
  function spray(p, n, k, s, d, f, u, side, small) {                          // 從接觸點噴出一把木屑
    const { x, y, z } = p; for (let i = cnt(n); i > 0; i--) {
      const e = rr(.45, 1.25) * k, low = random() < .45, Y = low ? max(floorY(z) + .05, y * rr(.1, .7)) : y + rr(-.12, .12);
      chip(x + rr(-.14, .14), Y, z + rr(-.16, .16), (d * f * rr(.25, 1.7) + rr(-1.3, 1.3)) * e, (u * rr(.45, 1.25)) * e, rr(-side, side) * e, s, small);
    }
  }
  function flash(x, y, z, s, b) {                                             // 閃光一秒最多三次；減少動態時完全不閃
    const gap = clock - flashAt; if (calm || (gap < .36 && gap > .05)) return; if (gap > .05) flashAt = clock; glow.add(FLASH, x, y, z, 0, 0, 0, 1.15 * s, 1.5 * s, .085, 5.2 * b, 2.6 * b, .85 * b, 1, 1);
    lit = min(1.6, max(gap > .05 ? 0 : lit, b * s)); litK = 1; vb.copy(eye).sub(va.set(x, y, z)).normalize(); lamp.position.set(x + vb.x * .7, y + .55 + vb.y * .3, z + vb.z * .7);
  }
  const ring = (x, y, z, s, life, al, wait) => { const o = glow.add(RING, x, y, z, 0, 0, 0, .1 * s, 1.5 * s, life, 1.5, 1.3, 1.02, al, 1); glow.p[o + AGE] = -wait; };

  const fx = {
    impact(P, O) {
      const p = at(P), x = p.x, y = p.y, z = p.z, o = opt(O), w = pow(o), d = way(o), t = Object.hasOwn(TYPE, o.kind) ? TYPE[o.kind] : TYPE.hit, F = far(x, y, z), k = w ** .4 * F ** .75, n = (.45 + .55 * w) * F ** .4, sz = w ** .35 * F, up = t.u / 4;
      flash(x, y, z, t.fl * sz, min(1.5, .7 + .4 * w)); ring(x, y, z, t.ring * sz, .3 + .08 * t.ring, calm ? .22 : .46, .04); if (t.twice) ring(x, y, z, t.ring * sz * 1.35, .5, .36, .12);
      if (t.crack && !calm) { const c = glow.add(CRACK, x, y, z, 0, 0, 0, .8 * t.crack * sz, .95 * t.crack * sz, .24, 3.4, 1.25, .28, 1, 1); glow.p[c + ROT] = random() * TAU; }
      for (let i = cnt(t.sp * n); i > 0; i--) {                               // 火花：多數貼著撞擊方向，少數亂飛
        const a = random() * TAU, e = sqrt(random()), v = t.sv * k * rr(.35, 1.15); vb.set(cos(a) * e + d * t.f * .42, sin(a) * e + .32 * up, rr(-.75, .75)).normalize();
        spark(x + vb.x * .06, y + vb.y * .06, z + vb.z * .06, vb.x * v, vb.y * v, vb.z * v, rr(.0045, .011) * sz, rr(.22, .62) * (t.twice ? 1.35 : 1), rr(.55, 1.25));
      }
      va.set(x, y, z); spray(va, t.ch * n, k, t.cs * sz, d, t.f, t.u, t.s, t.cs < .8);
      if (t.crack) for (let i = cnt(3 * t.crack * n); i > 0; i--) { vb.set(eye.x - x, eye.y - y, eye.z - z).normalize(); const v = rr(4, 8.5); chip(x, y, z, vb.x * v + rr(-1.6, 1.6), vb.y * v + rr(2, 4), vb.z * v + rr(-1.6, 1.6), 1.1 * sz); }
      for (let i = cnt(t.du * n); i > 0; i--) { const s = rr(.18, .36) * sz * (.65 + .35 * t.ring); puff(x + rr(-.15, .15), max(floorY(z) + .1, y * rr(.3, 1.1)), z + rr(-.15, .15), (d * t.f * rr(0, 1.8) + rr(-1.5, 1.5)) * k, rr(.12, .62) * t.u * k, rr(-1.6, 1.6) * k, s, s * rr(2.6, 4), rr(.7, 1.4) * (t.twice ? 1.15 : 1), rr(.36, .72)); }
      for (let i = cnt(t.mo * n); i > 0; i--) mote(x + rr(-.3, .3), y + rr(-.25, .3), z + rr(-.3, .3), (rr(-1.6, 1.6) + d * t.f * .6), rr(-.2, 2) * up, rr(-1.6, 1.6), rr(.009, .024) * F, rr(1.1, 2.4) * (t.twice ? 1.5 : 1));
    },
    chips(P, O) {
      const p = at(P), x = p.x, y = p.y, z = p.z, o = opt(O), w = pow(o), d = way(o), F = far(x, y, z), k = w ** .4 * F ** .75; spray(p, 6 + 14 * w, k, w ** .35 * F, d, 1.2, 3.3, 1.9);
      for (let i = cnt(2 + 3 * w); i > 0; i--) puff(x + rr(-.15, .15), max(floorY(z) + .08, y * rr(.2, .9)), z + rr(-.15, .15), (d * rr(0, 1.4) + rr(-.6, .6)) * k, rr(.3, 1.3), rr(-.7, .7), rr(.12, .22) * F, rr(.45, .85) * F, rr(.6, 1.1), rr(.28, .5));
    },
    splash(P, O) {
      const p = at(P), x = p.x, y = p.y, z = p.z, o = opt(O), w = pow(o), F = far(x, y, z), k = w ** .4 * F ** .6;
      for (let i = cnt(12 + 20 * w); i > 0; i--) { const a = random() * TAU, e = rr(.5, 2.3) * k, u = random(), big = u > .7, s = (.014 + .074 * u ** 4) * w ** .25 * F, q = sap.add(x + cos(a) * .08, y + rr(-.03, .08), z + sin(a) * .08, cos(a) * e, rr(2, 5.4) * k * (big ? .75 : 1), sin(a) * e, s, s, s, rr(1.5, 3), 1, 1, 1, 0); sap.p[q + BB] = 0; sap.p[q + BD] = .3; }
      for (let i = cnt(4 * w); i > 0; i--) glint(x + rr(-.2, .2), y + rr(0, .4), z + rr(-.2, .2), rr(-.8, .8), rr(.6, 2.2), rr(-.8, .8), rr(.035, .06) * F, rr(.35, .7), LOG);
    },
    dust(P, O) {
      const p = at(P), x = p.x, z = p.z, o = opt(O), w = pow(o), g = floorY(z), y = g > -50 ? min(p.y, g + .5) : p.y;
      const d = o.dir ? way(o) : 0, F = far(x, y, z); for (let i = cnt(5 + 4 * w); i > 0; i--) { const s = rr(.13, .27) * w ** .35 * F, m = random() < .5 ? -1 : 1; puff(x + rr(-.16, .16), max(g + .06, y * .5 + rr(0, .1)), z + rr(-.12, .12), (d * rr(.4, 1.5) + m * rr(.2, 1.1)) * w ** .4, rr(.15, .6), rr(-.7, .7), s, s * rr(2.4, 3.8), rr(.55, 1.15), rr(.3, .55)); }
      va.set(x, max(g + .04, y * .4), z); spray(va, 2 + 3 * w, .6 * w ** .4, .8 * F, d || 1, d ? .8 : 0, 1.9, 1.1, true);
    },
    leaves(n) {
      const F = far(0, .5, 0) ** .6; for (let i = cnt(num(n, 6, 0, NL)); i > 0; i--) { const s = rr(.24, .44) * F, k = random(); tint.setHSL(k < .55 ? rr(.2, .26) : k < .85 ? rr(.11, .16) : rr(.05, .08), rr(.45, .7), rr(.26, .42), SRGB); const o = leaf.add(rr(-3.2, 3.2), rr(2.7, 4.7), rr(-1.4, 2.2), rr(-.3, .3), -1.4, rr(-.2, .2), s, s, s * rr(.75, 1.1), rr(1.6, 3.2), tint.r, tint.g, tint.b, 0); leaf.p[o + BD] = rr(1, 1.7); leaf.p[o + BB] = 0; }
    },
    charge(get, on = true) { if (on && typeof get === 'function') { charge.get = get; charge.on = true; } else charge.on = false; },
    trail(get, on = true, color) {
      if (!on) { for (const t of trails) if (!get || t.get === get) t.on = false; return; } if (typeof get !== 'function') return;
      let t = trails.find(t => t.get === get) || trails.find(t => !t.on && !t.n) || trails.find(t => !t.on) || trails[0]; if (t.get !== get) t.n = 0; t.get = get; t.on = true;
      try { tint.set(color ?? '#ffcf86'); } catch { tint.set('#ffcf86'); } t.col[0] = tint.r; t.col[1] = tint.g; t.col[2] = tint.b;
    },
    soil(P, O) {
      const p = at(P), x = p.x, y = p.y, z = p.z, o = opt(O), w = pow(o), k = w ** .4;
      for (let i = cnt(18 + 26 * w); i > 0; i--) { const a = (random() < .28 ? rr(.06, .13) : rr(.022, .06)) * w ** .25, h = random() * TAU, e = rr(.3, 2) * k; tint.setHSL(rr(.055, .08), rr(.35, .55), rr(.12, .3), SRGB); const q = wood.add(x + cos(h) * rr(0, .5), y + rr(-.05, .2), z + sin(h) * rr(0, .3), cos(h) * e, rr(1.2, 4.8) * k, sin(h) * e * .8, a * rr(.9, 1.4), a * rr(.7, 1), a * rr(.8, 1.2), rr(1.2, 2.6), tint.r, tint.g, tint.b, 2); wood.p[q + BH] = CAVE; wood.p[q + BB] = .22; }
      for (let i = cnt(2 + 3 * w); i > 0; i--) puff(x + rr(-.4, .4), y + rr(0, .25), z + rr(-.2, .2), rr(-.8, .8), rr(.3, 1.2), rr(-.4, .4), rr(.18, .3), rr(.6, 1), rr(.7, 1.3), rr(.18, .32), SOIL, CAVE);
    },
    sparkle(P, O) {
      const p = at(P), x = p.x, y = p.y, z = p.z, o = opt(O), w = pow(o), F = far(x, y, z);
      for (let i = cnt(18 + 24 * w); i > 0; i--) { const a = random() * TAU, e = rr(.2, 1.7) * w ** .4; glint(x + cos(a) * rr(0, .5), y + rr(-.3, .4), z + sin(a) * rr(0, .5), cos(a) * e, rr(.3, 1.9), sin(a) * e, (random() < .2 ? rr(.08, .12) : rr(.03, .065)) * F, rr(.7, 1.8), AIR); }
      for (let i = cnt(8 * w); i > 0; i--) mote(x + rr(-.6, .6), y + rr(-.4, .5), z + rr(-.5, .5), rr(-.7, .7), rr(.2, 1.4), rr(-.7, .7), rr(.009, .022) * F, rr(1.2, 2.6), AIR);
    },
    clear() { for (const s of all) s.clear(); for (const t of trails) { t.on = false; t.n = 0; t.get = null; } tail.visible = false; charge.on = false; charge.k = 0; charge.get = null; lit = 0; lamp.intensity = 0; },
    update(dt, camera) {
      const now = performance.now(), real = clamp((now - last) / 1000, 0, .05); last = now; dt = num(dt, 0, 0, .1); clock += max(dt, real);
      if (camera?.matrixWorld) { eye.setFromMatrixPosition(camera.matrixWorld); if (camera.fov) pxK = Math.tan(camera.fov * PI / 360); }
      const env = scene?.environment || null; if (env !== envSeen) { envSeen = env; warm = 3; }
      if (lit > 0) { litK -= max(dt, real) / .16; if (litK <= 0) lit = 0; lamp.intensity = lit > 0 ? 24 * lit * litK * litK : 0; }
      // 閃光、震波、蓄力照真實時間走，慢動作時才不會卡在畫面上
      const fast = max(dt, real); doCharge(fast); sprites(puffs, dt, fast); sprites(glow, dt, fast); solids(wood, dt, 0); solids(leaf, dt, 1); solids(sap, dt, 2); ribbons(dt);
    },
    get stats() { return { puffs: puffs.alive, glow: glow.alive, wood: wood.alive, leaf: leaf.alive, sap: sap.alive, trails: trails.filter(t => t.n).length, lamp: lamp.intensity }; },
  };
  function glint(x, y, z, vx, vy, vz, s, life, hit) { const o = glow.add(GLINT, x, y, z, vx, vy, vz, s, s, life, 4.2, 2.35, .6, 1, 1), p = glow.p; p[o + DRAG] = 1.7; p[o + GRAV] = rr(-.2, .5); p[o + HIT] = hit; p[o + WAND] = .35; }

  // ---- 蓄力：金色光點繞著圈往目標收攏，中心慢慢亮起來 ----
  function doCharge(dt) {
    if (charge.on) { try { const p = charge.get(); if (p && Number.isFinite(p.x + p.y + p.z)) { charge.x = p.x; charge.y = p.y; charge.z = p.z; } } catch { charge.on = false; } }
    charge.k = clamp(charge.k + (charge.on ? dt * 1.1 : -dt * 5), 0, 1); charge.F = far(charge.x, charge.y, charge.z); if (!charge.on) return;
    for (charge.acc += dt * (70 + 90 * charge.k) * many; charge.acc >= 1; charge.acc--) {
      const a = random() * TAU, u = rr(-.75, 1), s = sqrt(1 - u * u), d = rr(.8, 1.8) * charge.F, o = glow.add(random() < .55 ? STREAK : GLINT, 0, -50, 0, 0, 0, 0, 0, 0, rr(.45, .85), 5, 2.9, .85, 1, 1), p = glow.p, str = p[o + KIND] === STREAK;
      p[o + S0] = p[o + S1] = (str ? rr(.007, .013) : rr(.035, .075)) * charge.F; p[o + HIT] = PULL; p[o + OF] = cos(a) * s * d; p[o + OF + 1] = u * d * .8; p[o + OF + 2] = sin(a) * s * d; p[o + WAND] = rr(1.2, 2.6); p[o + EXPO] = .05;
    }
  }

  // ---- 光點與塵霧：移動、彈跳、寫進緩衝區 ----
  function sprites(P, dt, fast) {
    const m = P.mesh, g = m.geometry; const core = P === glow ? charge.k : 0; if (!P.alive && !core) { g.instanceCount = warm > 0 ? 1 : 0; m.visible = warm > 0; if (warm > 0) { P.buf.array.fill(0, 0, 18); P.buf.needsUpdate = true; } return; }
    const p = P.p, a = P.buf.array; let k = 0;
    for (let i = 0; i < P.n; i++) if (P.on[i]) {
      const o = i * W, kind = p[o + KIND], hit = p[o + HIT]; p[o + AGE] += kind >= RING || hit === PULL ? fast : dt; const t = p[o + AGE] / p[o + LIFE]; if (!(t < 1)) { P.on[i] = 0; P.alive--; continue; } if (t < 0) continue;
      if (hit === PULL) {                                                     // 螺旋收攏
        const e = 1 - t * t, w = p[o + WAND] * t * t, c = cos(w), s = sin(w), X0 = p[o], Y0 = p[o + 1], Z0 = p[o + 2], ox = p[o + OF], oz = p[o + OF + 2];
        p[o] = charge.x + (ox * c - oz * s) * e; p[o + 1] = charge.y + p[o + OF + 1] * e; p[o + 2] = charge.z + (ox * s + oz * c) * e; if (fast > 0 && Y0 > -40) { p[o + 3] = (p[o] - X0) / fast; p[o + 4] = (p[o + 1] - Y0) / fast; p[o + 5] = (p[o + 2] - Z0) / fast; }
      } else if (kind < RING) {
        const f = exp(-p[o + DRAG] * dt), w = p[o + WAND]; p[o + 4] -= p[o + GRAV] * dt; p[o + 3] *= f; p[o + 4] *= f; p[o + 5] *= f;
        if (w) { const q = clock * 1.7 + p[o + SEED] * 40; p[o + 3] += sin(q) * w * dt; p[o + 4] += sin(q * 1.31 + 2) * w * .6 * dt; p[o + 5] += cos(q * .83) * w * dt; }
        p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += p[o + 5] * dt;
        if (hit === LOG && p[o + BNC] && abs(p[o + 2]) < R) {                 // 火花碰到樹皮：彈一下、變暗
          const z = p[o + 2], y = floorY(z); if (p[o + 1] < y + .012) { p[o + 1] = y + .012; const ny = (y + R) / R, nz = z / R, vn = p[o + 4] * ny + p[o + 5] * nz; if (vn < 0) { const j = (1 + p[o + BNC]) * vn; p[o + 3] *= .7; p[o + 4] -= j * ny; p[o + 5] = (p[o + 5] - j * nz) * .7; p[o + AL] *= .72; } }
        }
      }
      p[o + ROT] += p[o + SPIN] * dt;
      const b = k++ * 18, q = kind === RING ? 1 - (1 - t) ** 3 : kind === PUFF ? 1 - (1 - t) ** 2.4 : t; let al = p[o + AL], cg = 1, cb = 1;
      if (kind === STREAK) { al *= hit === PULL ? min(1, t * 5) * (.35 + .65 * t) * (1 - t ** 8) : 1 - t * t; cg = 1 - .5 * t; cb = 1 - .8 * t; if (hit === PULL) cg = cb = 1; }
      else if (kind === MOTE) al *= min(1, t * 7) * (1 - t) ** .8 * (.72 + .28 * sin(clock * 5 + p[o + SEED] * 50));
      else if (kind === GLINT) al *= min(1, t * 8) * (1 - t) * (hit === PULL ? 1 : .45 + .55 * sin(clock * 9 + p[o + SEED] * 60) ** 2);
      else if (kind === PUFF) al *= min(1, t * 14) * (1 - t) ** 1.25;
      else if (kind === RING) al *= min(1, t * 4) * (1 - t) ** 1.4; else if (kind === FLASH) al *= (1 - t) ** 1.4; else al *= (1 - t) ** .8;
      a[b] = p[o]; a[b + 1] = p[o + 1]; a[b + 2] = p[o + 2]; a[b + 3] = p[o + 3]; a[b + 4] = p[o + 4]; a[b + 5] = p[o + 5]; a[b + 6] = p[o + S0] + (p[o + S1] - p[o + S0]) * q; a[b + 7] = p[o + ROT]; a[b + 8] = al; a[b + 9] = kind;
      a[b + 10] = p[o + C]; a[b + 11] = p[o + C + 1] * cg; a[b + 12] = p[o + C + 2] * cb; a[b + 13] = p[o + ADD]; a[b + 14] = p[o + SEED]; a[b + 15] = t; a[b + 16] = hit; a[b + 17] = p[o + EXPO];
    }
    if (core && k < P.n) {                                                    // 蓄力中心：越久越亮，輕輕呼吸
      const b = k++ * 18, e = core * core, br = .9 + .1 * sin(clock * 9); a[b] = charge.x; a[b + 1] = charge.y; a[b + 2] = charge.z; a[b + 3] = a[b + 4] = a[b + 5] = 0; a[b + 6] = (.3 + .45 * e) * br * charge.F; a[b + 7] = 0; a[b + 8] = e * (calm ? .3 : .6) * br; a[b + 9] = CORE;
      a[b + 10] = 2.2; a[b + 11] = 1.15; a[b + 12] = .35; a[b + 13] = 1; a[b + 14] = a[b + 15] = a[b + 16] = a[b + 17] = 0;
    }
    g.instanceCount = k; m.visible = k > 0 || warm > 0; if (k) { P.buf.clearUpdateRanges(); P.buf.addUpdateRange(0, k * 18); P.buf.needsUpdate = true; }
  }

  // ---- 立體碎片：翻滾、落在樹皮上彈一兩下、躺平、最後縮小消失。mode 0 木屑 1 葉子 2 樹液 ----
  function solids(P, dt, mode) {
    const m = P.mesh; if (!P.alive) { m.count = warm > 0 ? 1 : 0; m.visible = warm > 0; return; }
    const p = P.p, a = m.instanceMatrix.array; let top = 0;
    for (let i = 0; i < P.n; i++) if (P.on[i]) {
      const o = i * B, j = i * 16, cave = p[o + BH] === CAVE; let rest = p[o + REST];
      p[o + BT] += dt; if (rest) p[o + BA] += dt; const over = (p[o + BA] - p[o + BL]) / p[o + OUT]; p[o + PH] += dt * (mode === 1 ? 2.6 : 1);
      if (over >= 1 || p[o + 1] < -4.5 || !Number.isFinite(p[o + 1])) { P.on[i] = 0; P.alive--; a.fill(0, j, j + 16); continue; }
      if (rest < 1) {
        const f = exp(-p[o + BD] * dt); p[o + 4] -= (mode === 1 ? 2.1 : 12.5) * dt; p[o + 3] *= f; p[o + 4] *= f; p[o + 5] *= f;
        if (mode === 1 && !rest) { const s = p[o + PH]; p[o + 3] += cos(s) * 2.3 * dt; p[o + 5] += sin(s * .8) * 1.4 * dt; p[o + AV] = cos(s) * 1.5; p[o + AV + 1] = .9 * sin(s * .37 + i); p[o + AV + 2] = -sin(s) * 1.7; }
        p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += p[o + 5] * dt;
      }
      // 地面高度與方向
      const x = p[o], z = p[o + 2]; let gy = -99; const thick = mode === 2 ? p[o + SC + 1] * .3 : mode === 1 ? .025 : max(.006, p[o + SC + 1] * .42);
      if (cave) { if (z < .62) { const s = 1 - (x / 1.62) ** 2 - (z / 1.5) ** 2; if (s > .02) { gy = .35 - 1.72 * sqrt(s); nrm.set(-x / 2.82, (.35 - gy) / 2.96, -z / 2.4).normalize(); } else { p[o] *= .97; p[o + 3] *= -.2; } } }        // 洞口外面就讓它沿著斷面掉下去
      else if (abs(z) < R - .02) { gy = sqrt(R * R - z * z) - R; nrm.set(0, (gy + R) / R, z / R); gy += UPS; if (p[o + 1] < gy + .3) { const h = scene?.userData?.hAt; if (h) { const an = Math.atan2(z, gy + R), r = h(x, an); if (r > 2 && r < 3.4) gy = cos(an) * r - R + .03; } } }
      qa.set(p[o + Q], p[o + Q + 1], p[o + Q + 2], p[o + Q + 3]);
      if (rest < 1 && p[o + 1] < gy + thick) {
        p[o + 1] = gy + thick; const vn = p[o + 3] * nrm.x + p[o + 4] * nrm.y + p[o + 5] * nrm.z;
        if (vn < 0) {
          const e = vn < -.9 ? p[o + BB] * rr(.6, 1.25) : 0, J = (1 + e) * vn, fr = mode ? .3 : .62; p[o + 3] = (p[o + 3] - J * nrm.x) * fr; p[o + 4] -= J * nrm.y; p[o + 5] = (p[o + 5] - J * nrm.z) * fr;
          if (e) { p[o + AV] = rr(-9, 9); p[o + AV + 1] = rr(-5, 5); p[o + AV + 2] = rr(-9, 9); } else { p[o + AV] *= .6; p[o + AV + 1] *= .6; p[o + AV + 2] *= .6; rest = max(rest, .5); }
        }
        const sp = p[o + 3] ** 2 + p[o + 4] ** 2 + p[o + 5] ** 2; if (rest && (sp < .12 || p[o + BA] > .6) && (mode || cave || abs(z) < 1.75)) rest = 1; p[o + REST] = rest;
      }
      if (rest) {                                                             // 躺平：把薄的那一面轉向地面
        vb.set(0, 1, 0).applyQuaternion(qa); if (vb.dot(nrm) < 0 && mode !== 2) nrm.negate(); qb.setFromUnitVectors(vb, nrm).slerp(IDQ, exp(-11 * dt)); qa.premultiply(qb).normalize();
      } else if (mode === 2) { vb.set(p[o + 3], p[o + 4], p[o + 5]); if (vb.lengthSq() > .01) qa.setFromUnitVectors(UP, vb.normalize()); }
      else { const wx = p[o + AV], wy = p[o + AV + 1], wz = p[o + AV + 2], w = sqrt(wx * wx + wy * wy + wz * wz); if (w > .001) { qb.setFromAxisAngle(vb.set(wx / w, wy / w, wz / w), w * dt); qa.premultiply(qb).normalize(); } }
      p[o + Q] = qa.x; p[o + Q + 1] = qa.y; p[o + Q + 2] = qa.z; p[o + Q + 3] = qa.w;
      const sh = over > 0 ? (1 - over) ** 1.5 : mode === 1 ? min(1, .15 + p[o + BT] * 3) : 1; let sx = p[o + SC] * sh, sy = p[o + SC + 1] * sh, sz = p[o + SC + 2] * sh;
      if (mode === 2) { if (rest) { const e = min(1, p[o + BA] * 9); sx *= 1 + .6 * e; sz *= 1 + .6 * e; sy *= 1 - .55 * e; } else { const v = min(1.5, sqrt(p[o + 3] ** 2 + p[o + 4] ** 2 + p[o + 5] ** 2) * .24); sy *= 1 + v; sx /= sqrt(1 + v); sz /= sqrt(1 + v); } }
      const { x: qx, y: qy, z: qz, w: qw } = qa, x2 = qx + qx, y2 = qy + qy, z2 = qz + qz, xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
      a[j] = (1 - yy - zz) * sx; a[j + 1] = (xy + wz) * sx; a[j + 2] = (xz - wy) * sx; a[j + 4] = (xy - wz) * sy; a[j + 5] = (1 - xx - zz) * sy; a[j + 6] = (yz + wx) * sy; a[j + 8] = (xz + wy) * sz; a[j + 9] = (yz - wx) * sz; a[j + 10] = (1 - xx - yy) * sz; a[j + 12] = p[o]; a[j + 13] = p[o + 1]; a[j + 14] = p[o + 2]; a[j + 15] = 1; top = i + 1;
    }
    m.count = top; m.visible = top > 0 || warm > 0; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, max(1, top) * 16); m.instanceMatrix.needsUpdate = true;
  }

  // ---- 殘影帶 ----
  function ribbons(dt) {
    let any = false; const LIFE_T = .3, TF = far(0, .6, 0);
    for (let k = 0; k < NT; k++) {
      const T = trails[k], p = T.p; if (!T.on && !T.n) continue;
      for (let i = 0; i < T.n; i++) p[i * 4 + 3] += dt; while (T.n && p[(T.n - 1) * 4 + 3] > LIFE_T) T.n--;
      if (T.on) {
        let q = null; try { q = T.get(); } catch { T.on = false; }
        if (q && Number.isFinite(q.x + q.y + q.z)) { const dx = q.x - p[0], dy = q.y - p[1], dz = q.z - p[2], d = T.n ? dx * dx + dy * dy + dz * dz : 1; if (d > 9) T.n = 0; if (d > .0009) { p.copyWithin(4, 0, (TP - 1) * 4); T.n = min(TP, T.n + 1); p[3] = 0; } if (T.n) { p[0] = q.x; p[1] = q.y; p[2] = q.z; } }
      }
      T.fade = T.on ? min(1, T.fade + dt * 14) : max(0, T.fade - dt * 4.5); if (!T.on && T.fade <= 0) { T.n = 0; T.fade = 0; }
      let w = k * PN; const end = w + PN, n = T.n; any ||= n > 1;
      for (let s = 0; s < PN; s++, w++) {
        const u = min(s / SUB, max(0, n - 1)), i = min(Math.floor(u), max(0, n - 2)), f = n > 1 ? u - i : 0, i0 = max(0, i - 1) * 4, i1 = i * 4, i2 = min(max(0, n - 1), i + 1) * 4, i3 = min(max(0, n - 1), i + 2) * 4, f2 = f * f, f3 = f2 * f;
        va.set(crom(p, i0, i1, i2, i3, f, f2, f3), crom(p, i0 + 1, i1 + 1, i2 + 1, i3 + 1, f, f2, f3), crom(p, i0 + 2, i1 + 2, i2 + 2, i3 + 2, f, f2, f3)); vb.set(p[i2] - p[i1] + (p[i1] - p[i0]) * .5, p[i2 + 1] - p[i1 + 1] + (p[i1 + 1] - p[i0 + 1]) * .5, p[i2 + 2] - p[i1 + 2] + (p[i1 + 2] - p[i0 + 2]) * .5); nrm.copy(eye).sub(va); vb.cross(nrm); const L = vb.length();
        const age = clamp((p[i1 + 3] + (p[i2 + 3] - p[i1 + 3]) * f) / LIFE_T, 0, 1), wd = L > 1e-6 && n > 1 ? .11 * TF * (.3 + .7 * min(1, age * 5)) * (1 - age) ** .7 / L : 0, al = n > 1 ? T.fade * (1 - age) ** 1.7 * min(1, s / 3) : 0, v = w * 6, c = w * 8;
        tpos[v] = va.x + vb.x * wd; tpos[v + 1] = va.y + vb.y * wd; tpos[v + 2] = va.z + vb.z * wd; tpos[v + 3] = va.x - vb.x * wd; tpos[v + 4] = va.y - vb.y * wd; tpos[v + 5] = va.z - vb.z * wd;
        for (let e = 0; e < 2; e++) { tcol[c + e * 4] = T.col[0] * 2.2; tcol[c + e * 4 + 1] = T.col[1] * 2.2; tcol[c + e * 4 + 2] = T.col[2] * 2.2; tcol[c + e * 4 + 3] = al * .8; }
      }
    }
    tail.visible = any || warm > 0; if (any) { tg.attributes.position.needsUpdate = true; tg.attributes.col.needsUpdate = true; }
  }
  // 任何奇怪的輸入都不能讓遊戲停下來
  for (const k of ['impact', 'chips', 'splash', 'dust', 'leaves', 'charge', 'trail', 'soil', 'sparkle', 'clear', 'update']) { const f = fx[k]; let told = false; fx[k] = (...a) => { try { f(...a); } catch (e) { if (!told) { told = true; console.warn('fx.' + k, e); } } }; }
  return fx;
}
const UP = new THREE.Vector3(0, 1, 0), IDQ = new THREE.Quaternion();
const crom = (p, a, b, c, d, f, f2, f3) => .5 * (2 * p[b] + (p[c] - p[a]) * f + (2 * p[a] - 5 * p[b] + 4 * p[c] - p[d]) * f2 + (3 * p[b] - p[a] - 3 * p[c] + p[d]) * f3);       // 平滑曲線
