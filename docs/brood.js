// 幼蟲、前蛹、蛹的 3D 模型
import * as THREE from './vendor/three.module.min.js';
import { V, smooth, pits, shell, blob, geo, tube, add, mir, both, mix, bell, n3, wear, curve, ball, sculpt, paint, merge, fur, R } from './tools.js';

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
