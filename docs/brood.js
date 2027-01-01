// 幼蟲、前蛹、蛹的 3D 模型
import * as THREE from './vendor/three.module.min.js';
import { V, smooth, pits, shell, blob, geo, tube, add, mir, both, mix, bell, n3, wear, curve, ball, sculpt, paint, merge, fur, R } from './tools.js';

// ---------- 皮膚 ----------
// 微細起伏：灰階高度圖讀進來後換算成法線（rgb）加高度（a），所有皮膚共用；還沒讀到之前是平的
const NS = 512, flat = new Uint8Array(NS * NS * 4); for (let i = 0; i < flat.length; i += 4) flat.set([128, 128, 255, 170], i);
const relief = new THREE.DataTexture(flat, NS, NS); Object.assign(relief, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true });
const folds = relief.clone(); folds.repeat.set(3, 2); folds.needsUpdate = true;                 // 幼蟲用：皺紋跟著身體走
new THREE.ImageLoader().load('img/soil-skin.webp', im => {
  const c = document.createElement('canvas'); c.width = c.height = NS; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, NS, NS);
  const d = g.getImageData(0, 0, NS, NS).data, h = (x, y) => d[(((y + NS) % NS) * NS + (x + NS) % NS) * 4 + 1] / 255;
  for (let y = 0; y < NS; y++) for (let x = 0; x < NS; x++) { const u = (h(x - 1, y) - h(x + 1, y)) * 1.5, v = (h(x, y - 1) - h(x, y + 1)) * 1.5, l = 127 / Math.hypot(u, v, 1); flat.set([128 + u * l, 128 + v * l, 128 + l, h(x, y) * 255], (y * NS + x) * 4); }
  relief.needsUpdate = folds.needsUpdate = true;
});
// 蛹室裡的光只從洞口來：背對洞口的面，環境光要暗下去，並染上泥土反射的暖色
const caveLight = `vec3 wN = inverseTransformDirection(normal, viewMatrix); float op = mix(.2, 1., smoothstep(-.75, .8, wN.z * .8 + wN.y * .35));
  reflectedLight.indirectDiffuse *= mix(vec3(.36, .2, .1), vec3(1.04, .91, .76), smoothstep(-.75, .8, wN.z * .8 + wN.y * .35)); reflectedLight.indirectSpecular *= op;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularIndirect *= op;
  #endif`;
const inCave = m => { m.envMapIntensity = .5; m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', caveLight); }; m.customProgramCacheKey = () => 'cave'; return m; };
// 半透明的皮膚：光會滲進去，明暗交界和影子邊緣泛橘紅，薄的地方透光；自發光跟著膚色走
// scat 滲光的範圍（紅綠藍）、glow 透光的顏色、tri 用三方向投影貼微細起伏（蛹）、amp 起伏強度
function flesh(color, { scat = [.5, .27, .14], glow = '#ff7a35', back = .4, tri = 0, amp = .5, ...o } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: .46, clearcoat: .3, clearcoatRoughness: .3, vertexColors: true, envMapIntensity: .5, ...o });
  m.customProgramCacheKey = () => 'flesh' + tri;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { skN: { value: relief }, uScat: { value: V(...scat) }, uGlow: { value: new THREE.Color(glow) }, uSk: { value: V(back, tri, amp) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 oP, oN;').replace('#include <begin_vertex>', '#include <begin_vertex>\noP = position; oN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 oP, oN; uniform sampler2D skN; uniform vec3 uScat, uGlow, uSk; uniform mat3 normalMatrix;')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        void RE_Direct_Skin(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 E, const in vec3 cN, const in PhysicalMaterial mt, inout ReflectedLight rl) {
          RE_Direct_Physical(L, P, N, E, cN, mt, rl);
          float d = dot(N, L.direction); vec3 w = saturate((d + uScat) / (1. + uScat)); w *= w * (3. - 2. * w) * .5 + .5;
          vec3 base = L.color * BRDF_Lambert(mt.diffuseColor); rl.directDiffuse += base * max(w - saturate(d), 0.);
          rl.directDiffuse += L.color * uGlow * mt.diffuseColor * pow(saturate(dot(E, -normalize(L.direction + N * .4))), 3.) * uSk.x;
        }
        #undef RE_Direct
        #define RE_Direct RE_Direct_Skin`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap([^;]*)\) : 1\.0;/, (_, a) => `{ float sh = (directLight.visible && receiveShadow) ? getShadow(directionalShadowMap${a}) : 1.; directLight.color *= vec3(pow(sh, .55), sh, pow(sh, 1.3)) + vec3(.1, .035, .012) * (1. - sh); }`))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float thin = 1. - abs(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance *= diffuseColor.rgb * (.55 + 1.9 * thin * thin);
        totalEmissiveRadiance += diffuseColor.rgb * uGlow * pow(thin, 2.6) * saturate(.4 + .6 * normal.y) * uSk.x * .5;`)
      .replace('#include <aomap_fragment>', caveLight + (tri ? `
        { float so = .12 + .88 * smoothstep(.012, .1, dot(vColor, vec3(.2126, .7152, .0722))); reflectedLight.directSpecular *= so; reflectedLight.indirectSpecular *= so; clearcoatSpecularDirect *= so; clearcoatSpecularIndirect *= so; }` : ''));       // 縫隙裡不該有亮光
    if (tri) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `{
        vec3 n = normalize(oN), w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec3 p = oP * uSk.y;
        vec4 a = texture2D(skN, p.zy), b = texture2D(skN, p.xz), c = texture2D(skN, p.xy); vec2 A = a.xy * 2. - 1., B = b.xy * 2. - 1., D = c.xy * 2. - 1.;
        vec3 q = vec3(0., A.y, A.x) * w.x + vec3(B.x, 0., B.y) * w.y + vec3(D, 0.) * w.z; float h = a.a * w.x + b.a * w.y + c.a * w.z;
        p *= .21; float g = texture2D(skN, p.zy + .3).a * w.x + texture2D(skN, p.xz + .6).a * w.y + texture2D(skN, p.xy).a * w.z;
        normal = normalize(normal + normalMatrix * q * uSk.z); diffuseColor.rgb *= (.84 + .24 * h) * mix(vec3(.88, .8, .7), vec3(1.08, 1.07, 1.05), smoothstep(.2, .85, g)); roughnessFactor = clamp(roughnessFactor + (.6 - h) * .16, .1, 1.); }`);
    else s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', 'vec3 n0 = normal;\n#include <normal_fragment_maps>\n{ float e = smoothstep(.02, .085, vMapUv.x), h = texture2D(normalMap, vNormalMapUv).a; vec3 p = oP * 1.15, dx = dFdx(p), dy = dFdy(p); if (e < 1.) { vec3 n = normalize(oN), w = pow(abs(n), vec3(4.)); w /= w.x + w.y + w.z; vec4 a = textureGrad(skN, p.zy, dx.zy, dy.zy), b = textureGrad(skN, p.xz, dx.xz, dy.xz), c = textureGrad(skN, p.xy, dx.xy, dy.xy); vec3 q = vec3(0., a.y * 2. - 1., a.x * 2. - 1.) * w.x + vec3(b.x * 2. - 1., 0., b.y * 2. - 1.) * w.y + vec3(c.xy * 2. - 1., 0.) * w.z; normal = normalize(mix(normalize(n0 + normalMatrix * q * normalScale.x * .9), normal, e)); h = mix(a.a * w.x + b.a * w.y + c.a * w.z, h, e); } diffuseColor.rgb *= mix(vec3(.84, .77, .68), vec3(1.05), smoothstep(.1, .8, h)); roughnessFactor = clamp(roughnessFactor + (.55 - h) * .22, .1, 1.); }');
  };
  return m;
}
// 沿身體曲線的皮：半徑隨位置 t 與角度 a 變化（a=0 背、π 腹）。uv = (t, 一圈)
function skin(cv, rad, col, n = 300, s = 72) {
  const pos = [], uv = [], idx = [], cols = [], x = V(1, 0, 0), w = s + 1;
  const ring = (t, a) => { const c = cv(t), e = .001, d = cv(Math.min(1, t + e)).sub(cv(Math.max(0, t - e))).normalize(), up = V().crossVectors(d, x), r = rad(t, a); return c.addScaledVector(x, Math.sin(a) * r).addScaledVector(up, Math.cos(a) * r * (Math.cos(a) < 0 ? .9 : 1)); };
  for (let i = 0; i <= n; i++) { const t = (1 - Math.cos(Math.PI * i / n)) / 2 * .5 + i / n * .5; for (let j = 0; j <= s; j++) { const a = Math.PI * 2 * (j % s) / s, p = ring(t, a), c = new THREE.Color(col(t, a)); pos.push(p.x, p.y, p.z); uv.push(t, j / s); cols.push(c.r, c.g, c.b); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) { const a = i * w + j, b = a + 1; idx.push(a, b + w, b, a, a + w, b + w); }
  const g = geo(pos, uv, idx, cols), N = g.attributes.normal, q = V(), r = V();                                     // 接縫兩邊的法線要一致
  for (let i = 0; i <= n; i++) { q.fromBufferAttribute(N, i * w).add(r.fromBufferAttribute(N, i * w + s)).normalize(); N.setXYZ(i * w, q.x, q.y, q.z); N.setXYZ(i * w + s, q.x, q.y, q.z); }
  g.userData.ring = ring; return g;
}
// 幼蟲皮下透出來的東西：脂肪體的斑、腸道裡的黑土、背血管、從氣孔散開的氣管。橫向 = 尾到頭，縱向 = 一圈（上下緣是背）
function under(pre, N) {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#f4efe6'; g.fillRect(0, 0, W, H);
  const spot = (x, y, r, col, k = 1) => { for (const d of [-H, 0, H]) { if (y + d < -r * k || y + d > H + r * k) continue; g.save(); g.translate(x, y + d); g.scale(1, k); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, col); q.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); } };
  for (let i = 0; i < 520; i++) spot(R(0, W), R(0, H), R(5, 20), Math.random() < .5 ? `rgba(255,255,250,${R(.25, .6)})` : `rgba(${pre ? '196,140,74' : '214,184,142'},${R(.12, .34)})`, R(.7, 1.6));
  for (let i = 0; i < (pre ? 60 : 330); i++) { const t = .03 + .36 * Math.random() ** 1.25, k = smooth(.42, .2, t); spot(t * W, H * (.5 + R(-.5, .5)), R(5, 26), `rgba(${Math.random() < .5 ? '38,26,20' : '74,56,44'},${R(.1, .34) * k})`, R(.7, 1.8)); }
  g.lineCap = 'round';
  const vein = (x, y, a, l, w, al) => { g.strokeStyle = `rgba(${pre ? '120,74,34' : '128,108,92'},${al})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < 6; i++) { a += R(-.35, .35); x += Math.cos(a) * l / 6; y += Math.sin(a) * l / 6; g.lineTo(x, y); if (w > .7 && Math.random() < .5) { const [px, py] = [x, y]; g.stroke(); vein(px, py, a + R(.4, .9) * (Math.random() < .5 ? 1 : -1), l * .55, w * .6, al * .85); g.strokeStyle = `rgba(${pre ? '120,74,34' : '128,108,92'},${al})`; g.lineWidth = w; g.beginPath(); g.moveTo(px, py); } } g.stroke(); };
  for (let i = 0; i < N; i++) for (const s of [1, -1]) { const t = (i + .5) / N, y = H * (.5 - s * (.5 - 1.5 / Math.PI / 2)); spot(t * W, y, 24, `rgba(${pre ? '170,104,48' : '196,150,100'},.5)`, .9); for (let k = 0; k < 6; k++) vein(t * W, y, k * 1.05 + R(-.3, .3), R(24, 58), 1.7, .4); }
  for (let x = W * .3; x < W * .96; x += 5) spot(x, 0, 7 + 2.5 * Math.sin(x / W * N * Math.PI * 2), 'rgba(120,92,72,.2)', 1);
  { const q = g.createLinearGradient(8, 0, 74, 0); q.addColorStop(0, '#f0e8da'); q.addColorStop(1, 'rgba(240,232,218,0)'); g.fillStyle = q; g.fillRect(0, 0, 74, H); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

// 四種幼蟲的差別（依飼養者與動物園雜誌的網路資料，還沒有專家確認）
// head 頭殼 [底色, 前端, 蛻裂線]、round 頭多圓、hair 體毛多寡、spir 氣孔大小、slit 肛門開口 h 橫 v 直、rear 後半身多膨大、size 大小、plate 氣孔前的紅褐色小硬片
const LARVA = {
  kabuto:   { head: ['#3a1a0c', '#160804', '#6e3a18'], round: 0, hair: 1.35, spir: 1.25, slit: 'h', rear: 0, size: 1 },
  hercules: { head: ['#351408', '#120603', '#7a3212'], round: 0, hair: 1, spir: 1.15, slit: 'h', rear: .04, size: 1.14, plate: true },
  titanus:  { head: ['#c8692a', '#6a2a0c', '#e8a45c'], round: .04, hair: .5, spir: .8, slit: 'v', rear: 0, size: .88 },
  siva:     { head: ['#cb8a3a', '#7a4418', '#e6bc78'], round: .13, hair: .5, spir: .8, slit: 'v', rear: .2, size: .92 },
};
const skinMap = {};                                     // 皮下的紋路四種共用，省記憶體
export function makeLarva(pre, kind = 'kabuto') {      // pre = true 是前蛹：變黃、變皺、身體伸直（舊皮還在，頭的顏色和幼蟲一樣）
  const K = LARVA[kind] || LARVA.kabuto;
  const g = new THREE.Group(), span = pre ? 2.3 : 4.3, Rd = pre ? 1.05 : .7, N = 12;
  const m = flesh('#ffffff', { map: skinMap[pre] ||= under(pre, N), normalMap: folds, normalScale: new THREE.Vector2(pre ? .85 : .52, pre ? .85 : .52), clearcoatNormalMap: folds, clearcoatNormalScale: new THREE.Vector2(.28, .28), emissive: pre ? '#7a4412' : '#8a6a44', emissiveIntensity: .1, roughness: pre ? .52 : .46, clearcoat: pre ? .24 : .5, clearcoatRoughness: pre ? .42 : .27, glow: pre ? '#ff9a4a' : '#ffb488', back: .22 });
  const am = Array.from({ length: N + 2 }, (_, i) => .8 + .45 * Math.abs(n3(i * 1.7, 2, 9)));                     // 每節的皺褶深淺不同
  const cv = t => { const a = -span / 2 + span * t; return V(0, Math.sin(a) * Rd * 1.05, -Math.cos(a) * Rd); };
  const env = t => (pre ? .37 : .4) * (1 + K.rear * (pre ? .6 : 1) * smooth(.56, .22, t)) * (1 + .1 * Math.sin(t * Math.PI) + (pre ? 0 : .06) * smooth(.4, .15, t)) * (1 - .3 * smooth(.72, 1, t)) * (1 + (pre ? .02 : .1) * bell(t, .12, .13)) * Math.max(0, 1 - ((.11 - Math.min(t, .11)) / .11) ** 2.3) ** .5 * Math.max(0, 1 - (Math.max(0, t - .955) / .045) ** 2 * .6);
  const rad = (t, a) => {
    const back = .5 + .5 * Math.cos(a), sw = smooth(.27, .2, t);                      // sw：尾端圓鼓、沒有皺褶
    const seg = t * N, f = seg - Math.floor(seg), k = Math.abs(Math.sin(Math.PI * seg));
    const z = am[Math.floor(seg)] || 1;
    let r = 1 - (pre ? .165 : .14) * (1 - k ** .5) * (1 - sw * .7);
    r -= (pre ? .055 : .046) * z * (bell(f, .34 + .035 * n3(a * 2.1, seg, 1), .045) + bell(f, .68 + .03 * n3(a * 2.6, seg, 4), .05)) * smooth(.25, .75, back) * (1 - sw);        // 每節背面再分三褶
    r += .042 * z * bell(Math.abs(a > Math.PI ? 2 * Math.PI - a : a), 1.95, .28) * k * (1 - sw);           // 側邊的肉褶
    r += (pre ? .02 : .011) * n3(Math.cos(a) * 5, Math.sin(a) * 5, t * 60) + (pre ? .011 : .005) * n3(Math.cos(a) * 14, Math.sin(a) * 14, t * 150);
    r -= .03 * bell(t, .03, .02) * bell(Math.cos(a), -.3, .25);
    return env(t) * r;
  };
  const W0 = new THREE.Color(pre ? '#dcbc7c' : '#efe4d0'), W1 = new THREE.Color(pre ? '#a86a2c' : '#bd9468'), G0 = new THREE.Color(pre ? '#b98a4c' : '#85776a'), G1 = new THREE.Color(pre ? '#7d4e24' : '#40332b');
  const SL = new THREE.Color('#2a140a'), col = (t, a) => {
    const k = Math.abs(Math.sin(Math.PI * t * N)), back = Math.cos(a), f = t * N - Math.floor(t * N), q = W0.clone().lerp(W1, Math.min(1, (1 - k ** .42) * 1.15 + .4 * (bell(f, .34, .05) + bell(f, .68, .055)) * smooth(-.2, .7, back) * smooth(.2, .3, t)));
    q.lerp(W1, .16 * (.5 + .5 * n3(back * 4, Math.sin(a) * 4, t * 22))); q.lerp(W1, .3 * smooth(-.3, -.95, back) * smooth(.4, .8, t));
    const rear = smooth(.36, .13, t + .03 * n3(back * 3, Math.sin(a) * 3, t * 12)); q.lerp(G0, rear * (pre ? .4 : .8) * (1 - .55 * smooth(.07, .0, t)));
    q.lerp(G1, (pre ? .4 : .72) * smooth(.37, .15, t) * smooth(.0, .06, t) * smooth(-.1, .5, .4 + n3(back * 2.4, Math.sin(a) * 2.4, t * 14)));    // 透出來的黑色腸道
    q.lerp(G0, .28 * bell(back, 1, .05) * smooth(.95, .7, t));                       // 背血管
    if (t < .07) { const R0 = rad(t, a), d = R0 * (K.slit === 'h' ? back : Math.sin(a)); q.lerp(SL, .85 * bell(d, 0, .016) * smooth(.2, .15, R0)); q.lerp(W1, .45 * bell(Math.abs(d), .05, .025) * smooth(.24, .16, R0)); }      // 肛門開口
    return q;
  };
  const sk = skin(cv, rad, col), ring = sk.userData.ring; add(g, sk, m);

  // 頭殼：蛻裂線、大顎、觸角
  const a1 = span / 2, H = new THREE.Group(), e = cv(1), k0 = pre ? .06 : .1; H.position.set(0, e.y + Math.cos(a1) * k0, e.z + Math.sin(a1) * k0); g.add(H); H.rotation.x = pre ? .7 : 2.0;
  const hd = inCave(shell('#ffffff', { roughness: .5, clearcoat: .55, clearcoatRoughness: .24, vertexColors: true, roughnessMap: wear, bumpScale: 1.1 }));
  const [h0, h1, h2] = K.head.map(c => new THREE.Color(c)), rd = 1 + K.round;
  const hp = [ball([0, 0, 0], [.255 * (1 + K.round * .4), .225 * rd, .21 * rd]), ball([0, .05 * (1 - K.round * 2), .1], [.17 * rd, .13 * rd, .12]), ball([0, -.07, .19], [.12, .06, .07], { k: .04 }), ball([0, -.1, .26], [.085, .035, .05], { k: .02 })];
  both(s => hp.push(ball([s * .16, -.09, .13], [.075, .07, .08], { k: .04 })));
  add(H, sculpt(hp, { h: .016, col: (x, y, z) => h0.clone().lerp(h1, Math.min(1, Math.max(0, smooth(.08, .3, z) * .85 + .3 * n3(x * 9, y * 9, z * 9) + .3 * smooth(-.02, -.2, y)))).lerp(h2, .55 * bell(Math.abs(x) - Math.max(0, z) * .55, 0, .009) * smooth(0, .1, y) + .3 * smooth(-.08, -.2, z)), mod: (x, y, z) => .006 * bell(Math.abs(x) - Math.max(0, z) * .55, 0, .008) * smooth(0, .1, y) + .004 * n3(x * 20, y * 20, z * 20) }), hd);
  const jaw = []; both(s => { jaw.push(curve(mir([[.15, -.1, .16], [.155, -.13, .28], [.06, -.145, .37]], s), [.07, .055, .016], { flat: .8, k: .02, n: 10 }), curve(mir([[.13, -.13, .27], [.05, -.14, .3]], s), [.035, .012], { k: .03, n: 4 })); });
  add(H, sculpt(jaw, { h: .013, col: () => '#0d0503' }), hd);
  const small = [], hairs = []; both(s => { small.push(paint(tube(mir([[.18, -.04, .13], [.25, -.03, .22], [.25, -.05, .32]], s), [.02, .016, .02, .014, .017, .007], { n: 20, s: 8 }), '#8a4a1c'), paint(tube(mir([[.08, -.16, .16], [.1, -.2, .24]], s), [.022, .014, .006], { n: 8, s: 8 }), '#8a4a1c')); });
  add(H, merge(small), hd);
  const hh = []; for (let i = 0; i < 90; i++) { if (Math.random() > K.hair) continue; const a = R(0, 6.28), b = R(-.2, 1.2), d = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]; hh.push([[d[0] * .245, d[1] * .23, d[2] * .215], d, R(.05, .12), .002]); }
  const hairM = inCave(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, side: THREE.DoubleSide, emissive: '#5a2c08', emissiveIntensity: .35 }));
  add(H, fur(hh, '#c07a30'), hairM);

  // 胸足三對：各三節、末端尖爪
  const L = [], C = V(), am1 = (c0, c1) => { const a = new THREE.Color(c0), b = new THREE.Color(c1); return t => a.clone().lerp(b, smooth(.3, .05, t) * .6 + smooth(.62, .97, t) * .85); };
  both(s => { for (let i = 0; i < 3; i++) {
    const t = .935 - i * .068, p = ring(t, Math.PI - s * .55), c = cv(t), out = p.clone().sub(c).normalize(), d = cv(t + .01).sub(cv(t - .01)).normalize(), sl = pre ? .75 : 1;
    const at = (o, f, x) => { const q = p.clone().addScaledVector(out, o * sl).addScaledVector(d, f); q.x += s * x; return q; };
    L.push(tube([at(-.05, 0, 0), at(.09, -.01, .05), at(.17, .0, .07)], [.075, .062, .05, .044], { n: 20, s: 14, col: am1(pre ? '#c08544' : '#c78f52', '#7a3f18') }), tube([at(.155, 0, .07), at(.27, .035, .05), at(.33, .06, .03)], [.036, .048, .036, .032], { n: 18, s: 12, col: am1('#ae6c32', '#59280f') }), tube([at(.315, .058, .03), at(.41, .1, -.01), at(.475, .155, -.035)], [.026, .027, .016, .004], { n: 14, s: 10, col: am1('#6a2f12', '#1c0803') }));
    for (let k = 0; k < 34; k++) { const o = R(.03, .4), a = R(0, 6.28), q = at(o, o * .15, .05); hairs.push([[q.x + Math.cos(a) * .035, q.y + Math.sin(a) * .035, q.z], [Math.cos(a), Math.sin(a) + out.y * .6, out.z], R(.04, .08), .0024]); }
  } });
  add(g, merge(L), flesh('#ffffff', { tri: 2.6, amp: .4, roughness: .4, clearcoat: .45, clearcoatRoughness: .26, glow: '#ff9a50', back: .16 }));

  // 氣孔：C 形的褐色環
  const S = []; both(s => { for (let i = 0; i < N; i++) { if (i === 10) continue; const t = (i + (i ? .5 : .95)) / N; if (t > .97) continue; const a = s * 1.5, p = ring(t, a), c = cv(t), o = p.clone().sub(c).normalize(), d = cv(t + .01).sub(cv(t - .01)).normalize(), w = V().crossVectors(o, d).normalize(), r = (i < 2 ? .036 : .03) * K.spir; p.addScaledVector(o, -.006);
    if (K.plate && t < .94) for (const u of [-1, 1]) { const g0 = blob(.017, .017, .017, { su: 10, sv: 6 }), c0 = ring(t + .021, a + u * .085), c1 = cv(t + .021); c0.addScaledVector(c0.clone().sub(c1).normalize(), -.011); g0.translate(c0.x, c0.y, c0.z); S.push(paint(g0, '#8a3a18')); }
    S.push(paint(tube(Array.from({ length: 9 }, (_, j) => { const b = .5 + j / 8 * 5.3; return p.clone().addScaledVector(d, Math.cos(b) * r * .75).addScaledVector(w, Math.sin(b) * r); }), [.0075, .0105, .0075], { n: 20, s: 7 }), '#7d4119'));
    const dot = blob(.017, .017, .017, { su: 10, sv: 6 }); dot.translate(p.x - o.x * .009, p.y - o.y * .009, p.z - o.z * .009); S.push(paint(dot, '#c08a4e')); } });
  add(g, merge(S), hd);
  // 全身細毛，尾端腹面最密
  const hr = (t, a, l, w = .0024) => { const p = ring(t, a), o = p.clone().sub(cv(t)).normalize(); hairs.push([[p.x, p.y, p.z], [o.x + R(-.35, .35), o.y + R(-.35, .35), o.z + R(-.35, .35)], l, w]); };
  for (let i = 0; i < (pre ? 620 : 1150) * K.hair; i++) hr(R(.03, .97), R(0, 6.28), .035 + .13 * Math.random() ** 1.8, .0017);
  for (let i = 0; i < 320 * K.hair; i++) hr(R(.01, .1), Math.PI + R(-1.3, 1.3), R(.04, .1), .0022);
  add(g, fur(hairs, pre ? '#b87a34' : '#cf9a50', .12), hairM).castShadow = false;
  const out = new THREE.Group(); g.scale.setScalar(K.size); g.position.y = Math.max(0, K.size - 1); out.add(g); return out;
}

export function makePupa(kind = 'kabuto') {           // 角或大顎依品種不同                           // 直立、腹面朝 +Z
  const g = new THREE.Group(), ab = new THREE.Group(); g.add(ab); ab.position.y = .1;
  const o = { roughness: .42, clearcoat: .55, clearcoatRoughness: .3, tri: 1.25, amp: .2, scat: [.55, .22, .07] };
  const m = flesh('#ffffff', { ...o, emissive: '#c8641c', emissiveIntensity: .16, glow: '#ff9450', back: .2, sheen: .36, sheenRoughness: .42, sheenColor: '#ffb06a' }), m2 = flesh('#ffffff', { ...o, emissive: '#d0701f', emissiveIntensity: .14, glow: '#ff9c58', back: .34, roughness: .4, sheen: .36, sheenRoughness: .42, sheenColor: '#ffbe7c' }), dk = flesh('#ffffff', { ...o, roughness: .22, clearcoat: .8, emissive: '#301004', emissiveIntensity: .1 });
  const A = new THREE.Color('#884820'), Bc = new THREE.Color('#b27440'), D = new THREE.Color('#5c270c'), K = new THREE.Color('#3a1305'), Lt = new THREE.Color('#d3a066');
  const tint = new THREE.Color(...{ kabuto: [1, 1, 1], titanus: [.8, .74, .72], siva: [1.05, 1.06, 1], hercules: [1.02, 1.1, 1.05] }[kind] || [1, 1, 1]), pale = kind === 'siva' ? .62 : .34;       // 金鬼鍬的翅芽較黃、大鍬較深
  const tone = (x, y, z) => A.clone().lerp(Bc, .5 + .55 * n3(x * 3.1, y * 3.1, z * 3.1 + 7)).lerp(D, .22 * smooth(.1, .8, n3(x * 9, y * 9, z * 9))).multiply(tint);
  // 腹部：一節節收窄，節間凹、背面有橫皺，末端有小尾突
  const T = 1.42, N = 7, cv = t => V(0, .14 - t * (T + .14), -.02 - .17 * Math.sin(t * 2.5) + t * t * .22);
  const rad = (t, a) => {
    const q = t * N, k = Math.abs(Math.sin(Math.PI * q)), f = q - Math.floor(q), sd = Math.abs(Math.sin(a));
    return (.53 * Math.max(0, 1 - t ** 2.5) ** .62 + .03 * (1 - t)) * (.9 + .105 * k ** .5) * (.84 + .16 * sd * sd) * (1 - .014 * bell(f, .72, .05) * (1 - sd * .4) + .012 * bell(Math.abs(Math.cos(a)), 0, .22) * k + .005 * n3(Math.cos(a) * 9, Math.sin(a) * 9, t * 40)) * smooth(-.05, .05, t) * mix(.88, 1, smooth(.02, .24, t));
  };
  const belly = () => add(ab, skin(cv, rad, (t, a) => {
    const k = Math.abs(Math.sin(Math.PI * t * N)), c = tone(Math.sin(a) * .5, -t * T, Math.cos(a) * .5).lerp(Lt, .2 * smooth(.75, 1, k)).lerp(D, Math.min(.9, (1 - k ** .4) * .8 + smooth(.8, 1, t) * .3)).lerp(K, .6 * smooth(.3, 0, k)), e = rad(t, a), p = cv(t), z = p.z - Math.cos(a) * e;
    return z > -.05 ? c.lerp(K, .85 * gap(p.x + Math.sin(a) * e, p.y + .1, z, .1)) : c;
  }, 220, 64), m);
  const sp = []; both(s => { for (let i = 0; i < N - 1; i++) { const t = (i + .5) / N, p = V(s * rad(t, Math.PI / 2) * .93, 0, -.12).add(cv(t)), b = blob(.026, .036, .026, { su: 14, sv: 10 }); b.translate(p.x, p.y, p.z); sp.push(paint(b, '#5a2810')); } const u = tube([[s * .035, -T + .05, .02], [s * .06, -T - .045, .03]], [.03, .008], { n: 6, s: 8 }); sp.push(paint(u, '#7a3c14')); });
  add(ab, merge(sp), dk);

  // 胸、頭、角：一整塊融在一起；翅芽與腳貼在外面
  // 凹處的陰影：沿法線往外走一小段，看離周圍的表面還有多遠；越擠越暗
  const all = [], gap = (x, y, z, m) => { let d = m; for (const p of all) { const b = p.box; if (x > b[0] - m && y > b[1] - m && z > b[2] - m && x < b[3] + m && y < b[4] + m && z < b[5] + m) d = Math.min(d, p.d(x, y, z)); } return 1 - Math.max(0, d) / m; };
  const occ = (x, y, z, n) => { const a = .95 * gap(x + n[0] * .045, y + n[1] * .045, z + n[2] * .045, .045); return a > .88 ? .93 : Math.min(.93, Math.max(0, a + .5 * gap(x + n[0] * .13, y + n[1] * .13, z + n[2] * .13, .13))); };
  const hornC = (x, y, z) => { const c = tone(x, y, z); return c.lerp(D, smooth(1.12, 1.5, y) * .55).lerp(K, smooth(1.36, 1.56, y) * .35 + .3 * bell(y, .56, .035)); };
  const q = [ball([0, .28, -.05], [.5, .4, .37], { k: .1 }), ball([0, .06, .12], [.4, .5, .27], { k: .08 }), ball([0, .68, -.03], [.45, .27, .345], { k: .05 }), ball([0, .69, .25], [.225, .2, .2], { k: .035 }), ball([0, .54, .4], [.1, .09, .07], { k: .05 })];
  if (kind === 'kabuto') { q.push(curve([[0, .78, .32], [0, 1.0, .5], [0, 1.28, .55]], [.165, .115, .125], { k: .09, n: 14 }), curve([[0, .86, .0], [0, .98, .14]], [.13, .06], { k: .1, n: 5 })); both(s => q.push(curve(mir([[.02, 1.27, .55], [.14, 1.4, .56], [.25, 1.47, .53]], s), [.112, .098, .062], { k: .045, n: 8 }))); }
  if (kind === 'hercules') q.push(curve([[0, .76, .34], [0, .96, .56], [0, 1.24, .66], [0, 1.42, .64]], [.15, .1, .085, .06], { k: .07, n: 16 }), curve([[0, .82, .0], [0, 1.12, .14], [0, 1.45, .28], [0, 1.68, .36]], [.2, .13, .105, .075], { k: .1, n: 18 }));
  // 鍬形蟲：大顎往下收在胸前。大鍬長而直、內側一顆大齒；金鬼鍬粗短彎、眼後有尖突
  if (kind === 'titanus') both(s => q.push(ball([s * .17, .7, .3], [.14, .15, .16], { k: .05 }), curve(mir([[.14, .67, .44], [.25, .5, .59], [.265, .2, .66], [.15, -.07, .63]], s), [.098, .078, .068, .04], { k: .04, n: 18 }), curve(mir([[.25, .37, .64], [.14, .31, .675]], s), [.054, .03], { k: .035, n: 5 }), curve(mir([[.23, .05, .655], [.135, .03, .665]], s), [.036, .024], { k: .025, n: 4 })));
  if (kind === 'siva') both(s => q.push(ball([s * .18, .7, .3], [.15, .16, .17], { k: .05 }), curve(mir([[.15, .67, .43], [.31, .52, .57], [.33, .27, .65], [.13, .12, .64]], s), [.118, .1, .088, .045], { k: .045, n: 18 }), curve(mir([[.31, .4, .63], [.18, .4, .67]], s), [.06, .034], { k: .035, n: 5 }), curve(mir([[.29, .22, .67], [.2, .25, .7]], s), [.045, .026], { k: .025, n: 4 }), curve(mir([[.26, .73, .26], [.36, .76, .27], [.43, .75, .25]], s), [.055, .036, .02], { k: .04, n: 6 })));
  both(s => q.push(ball([s * .15, .57, .42], [.055, .075, .05], { k: .025 }), curve(mir([[.19, .62, .34], [.28, .575, .31], [.35, .55, .24]], s), [.034, .028, .046], { k: .02, n: 8 })));
  const w = [], l = [];
  const drawBody = () => add(g, sculpt(q, { h: .021, col: (x, y, z, n) => hornC(x, y, z).lerp(K, occ(x, y, z, n)), mod: (x, y, z) => .003 * n3(x * 13, y * 13, z * 13) + (y > .9 && y < 1.3 ? .003 * n3(x * 8, y * 46, z * 8) : 0) + (z < .1 && y > .35 && y < .95 ? .0016 * n3(x * 30, y * 30, z * 30) : 0) }), m);
  // 翅芽：鞘翅芽在外、後翅芽從下緣露出，表面有淺縱脈
  both(s => {
    const pad = (c, r, rz, ry, vein) => { const b = ball(c, r, { k: .012, rot: [rz * s, ry * s] }); const d0 = b.d; b.d = (x, y, z) => d0(x, y, z) + vein * Math.cos(((x - c[0]) * s * .8 - (y - c[1]) * .25 + (z - c[2]) * -.6) * 70); return b; };
    w.push(pad([s * .385, -.06, .2], [.215, .6, .1], .2, .72, .0042), pad([s * .33, -.3, .19], [.165, .48, .07], .26, .62, .003));
  });
  // 收起來的腳：腿節、脛節折疊，跗節朝中央往下
  both(s => {
    const T1 = (x, y, z, r = .024, h = .036) => l.push(ball([s * x * .95, y, z - .055], [r, h, r], { k: .024 }));
    const J = (a, r, k = .016) => l.push(curve(mir(a.map(([x, y, z]) => [x * .95, y, z - .055]), s), r.map(v => v * 1.22), { k, n: 10, flat: .72, up: [0, 0, 1] }));
    const tar = (a, b, r = .046) => { const n = 5, pts = Array.from({ length: n * 2 + 1 }, (_, i) => a.map((v, j) => mix(v, b[j], i / n / 2) - (j === 2 ? .062 : 0))); for (let i = 0; i < n; i++) l.push(curve(mir([pts[i * 2], pts[i * 2 + 2]], s), [r * (.86 - i * .05), r * (1.2 - i * .08)], { k: .006, n: 2 }));
      const e = pts[n * 2]; for (const c of [-1, 1]) l.push(curve(mir([e, [e[0] + c * .022, e[1] - .035, e[2]], [e[0] + c * .026, e[1] - .06, e[2] - .012]], s), [.021, .017, .011], { k: .008, n: 3 })); };
    J([[.33, .5, .22], [.47, .36, .33]], [.072, .086, .07]); J([[.48, .36, .36], [.32, .43, .46], [.21, .42, .49]], [.055, .066, .052]); tar([.18, .39, .49], [.055, .08, .47]); T1(.43, .455, .41); T1(.35, .487, .455); T1(.265, .487, .48);
    J([[.36, .28, .3], [.52, .1, .34]], [.066, .082, .068]); J([[.52, .1, .38], [.36, .16, .45], [.22, .11, .47]], [.055, .066, .05]); tar([.19, .07, .47], [.065, -.27, .43]); T1(.42, .195, .43, .022, .03); T1(.235, .165, .475, .02, .034);
    J([[.26, -.1, .3], [.4, -.27, .32]], [.064, .074, .06]); J([[.4, -.27, .34], [.29, -.29, .4], [.19, -.36, .41]], [.05, .058, .045]); tar([.165, -.4, .41], [.06, -.72, .33], .042); T1(.33, -.235, .385, .02, .03);
  });
  all.push(...q, ...w, ...l); drawBody(); belly();
  add(g, sculpt(w, { h: .018, col: (x, y, z, n) => tone(x, y, z).lerp(Lt, pale * smooth(-.2, .8, n[2])).lerp(D, smooth(-.35, -.72, y) * .4 + .3 * smooth(.3, -.4, n[2])).lerp(K, occ(x, y, z, n)) }), m2);
  add(g, sculpt(l, { h: .0155, col: (x, y, z, n) => tone(x * 1.4, y * 1.4, z).lerp(Lt, .5).lerp(K, Math.min(.95, .5 * smooth(.35, -.6, n[2]) + occ(x, y, z, n))) }), m);
  const ey = []; both(s => { const b = blob(.036, .046, .03, { su: 24, sv: 16 }); b.translate(s * .212, .7, .352); ey.push(paint(b, '#35160a')); }); add(g, merge(ey), dk);
  g.userData = { ab, mats: [m, m2, dk] };
  return g;
}
