// 場景一：森林裡的倒木。樹皮用真實照片，再加上立體起伏、苔蘚、落葉、小菇、樹液和失焦的森林背景
import * as THREE from './vendor/three.module.min.js';
import { quad, load } from './env.js';

const R = 2.7, TILE = 8.2, UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sm = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, span = (a, b) => a + rand() * (b - a);     // 固定的亂數：每次開都是同一根木頭
const h2 = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (h2(i, j) * (1 - a) + h2(i + 1, j) * a) * (1 - b) + (h2(i, j + 1) * (1 - a) + h2(i + 1, j + 1) * a) * b; };
// 苔蘚長在哪裡：兩側成片，中間的戰場只有零星幾撮
const mossAt = (x, a) => { const n = vn(x * .75 + 9, a * 2.6 + 4) * .75 + vn(x * 2.3, a * 7 + 11) * .38, side = sm(.3, .75, Math.abs(a)); return clamp((n - .74 + side * .22) * 3.1, 0, 1) * (1 - sm(1.1, .5, Math.hypot(x, (a * R - 1) * .9))); };
// 樹液的厚度：幾團黏在一起，再往下流出兩道
const POOL = [[-.3, .8, .55, .23], [.3, .78, .6, .27], [.75, .9, .3, .19], [-.75, .86, .24, .13], [.05, .55, .34, .13], [-.05, 1.02, .4, .16], [.36, 1.25, .16, .3], [.4, 1.6, .095, .32], [.42, 1.98, .15, .19], [-.52, 1.06, .12, .16], [1.12, .98, .07, .06], [.47, 2.34, .055, .065], [-1.06, .98, .06, .055]];
const pool = (x, s) => { let f = 0; for (const [cx, cs, rx, rs] of POOL) f += Math.exp(-(((x - cx) / rx) ** 2 + ((s - cs) / rs) ** 2) * 1.1); return f - .42 + (vn(x * 4.3 + 3, s * 4.3) - .5) * .2; };

export async function makeForest(renderer) {
  const rep = { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }, raw = { generateMipmaps: false, minFilter: THREE.LinearFilter }, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [map, tn, th, leafT, backT] = await Promise.all([load('img/bark.webp', { ...rep, colorSpace: THREE.SRGBColorSpace, anisotropy: aniso }), load('img/bark-n.webp', raw), load('img/bark-h.webp', raw), load('img/leaf.webp', { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 }), load('img/back.webp', { ...raw, wrapS: THREE.RepeatWrapping })]);
  // 法線、縫隙、高度合成一張
  const pk = new THREE.WebGLRenderTarget(1536, 1536, { ...rep, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: aniso });
  const q = quad('uniform sampler2D n, h; varying vec2 vUv; void main() { float x = clamp(vUv.x, .001, .999) * .5; gl_FragColor = vec4(texture2D(n, vec2(x, vUv.y)).r, texture2D(n, vec2(x + .5, vUv.y)).r, texture2D(h, vec2(x, vUv.y)).r, texture2D(h, vec2(x + .5, vUv.y)).r); }', { n: { value: tn }, h: { value: th } });
  q.draw(renderer, pk); renderer.setRenderTarget(null); const pack = { value: pk.texture };
  const D = 512, cv = document.createElement('canvas'); cv.width = cv.height = D; const g2 = cv.getContext('2d', { willReadFrequently: true }), im = th.image; g2.drawImage(im, im.width / 2, 0, im.width / 2, im.height, 0, 0, D, D); const hd = g2.getImageData(0, 0, D, D).data;
  tn.dispose(); th.dispose(); q.m.dispose();
  const hAt = (u, v) => { u = (u - Math.floor(u)) * D - .5; v = (1 - (v - Math.floor(v))) * D - .5; const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, P = (x, y) => hd[(((y + D) % D) * D + (x + D) % D) * 4]; return ((P(i, j) * (1 - a) + P(i + 1, j) * a) * (1 - b) + (P(i, j + 1) * (1 - a) + P(i + 1, j + 1) * a) * b) / 255; };
  const uvOf = (x, a) => [a * R / TILE + .31, x / TILE + .18], rAt = (x, a) => R + clamp((hAt(...uvOf(x, a)) - .6) * .5, -.2, .055) + (vn(x * .55 + 3, a * 1.7) - .5) * .05;
  const at = (x, a, up = 0, v = new THREE.Vector3()) => { const r = rAt(x, a) + up; return v.set(x, Math.cos(a) * r - R + .03, Math.sin(a) * r); };
  const lod = [], group = new THREE.Group(), sunV = { value: new THREE.Vector3(3, 8, 4).normalize() };

  // 倒木
  {
    const NX = 400, NA = 230, AM = 2.05, pos = new Float32Array((NX + 1) * (NA + 1) * 3), nor = new Float32Array(pos.length), uv = new Float32Array((NX + 1) * (NA + 1) * 2), mk = new Float32Array(uv.length), idx = new Uint32Array(NX * NA * 6), v = new THREE.Vector3(); let k = 0;
    for (let i = 0; i <= NX; i++) { const t = i / NX * 2 - 1, x = 14 * (.4 * t + .6 * t ** 3); for (let j = 0; j <= NA; j++) { const a = (j / NA * 2 - 1) * AM, n = i * (NA + 1) + j; at(x, a, 0, v); pos.set([v.x, v.y, v.z], n * 3); nor.set([0, Math.cos(a), Math.sin(a)], n * 3); uv.set(uvOf(x, a), n * 2); mk.set([mossAt(x, a), vn(x * .5 + 30, a * 1.3 + 7) * .7 + vn(x * 1.7, a * 4 + 2) * .3], n * 2); } }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; idx.set([a, b, a + 1, a + 1, b, b + 1], k); k += 6; }
    const g = new THREE.BufferGeometry(); for (const [n, d, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['mk', mk, 2]]) g.setAttribute(n, new THREE.BufferAttribute(d, s)); 
    // 三角形要朝外
    { const A = new THREE.Vector3(...pos.subarray(idx[0] * 3, idx[0] * 3 + 3)), B = new THREE.Vector3(...pos.subarray(idx[1] * 3, idx[1] * 3 + 3)), C = new THREE.Vector3(...pos.subarray(idx[2] * 3, idx[2] * 3 + 3)), n = B.sub(A).cross(C.sub(A)); if (n.y * nor[1] + n.z * nor[2] < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); const fine = g.index;
    // 省電用的粗網格：隔一格取一點，三角形剩四分之一
    const few = new Uint32Array(NX * NA / 4 * 6), flip = idx[1] < idx[2]; k = 0; for (let i = 0; i < NX; i += 2) for (let j = 0; j < NA; j += 2) { const a = i * (NA + 1) + j, b = a + 2 * (NA + 1), q = [a, b, a + 2, a + 2, b, b + 2]; if (flip) [q[1], q[2], q[4], q[5]] = [q[2], q[1], q[5], q[4]]; few.set(q, k); k += 6; }
    const coarse = new THREE.BufferAttribute(few, 1);
    const m = new THREE.MeshStandardMaterial({ map, roughness: 1, envMapIntensity: .85 });
    m.onBeforeCompile = s => {
      s.uniforms.pack = pack;
      s.vertexShader = 'attribute vec2 mk; varying vec2 vMk; varying vec3 vT, vB, vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMk = mk; vO = position; vT = normalMatrix * vec3(0., -normal.z, normal.y); vB = normalMatrix * vec3(1., 0., 0.);');
      s.fragmentShader = `uniform sampler2D pack; varying vec2 vMk; varying vec3 vT, vB, vO; float gMs, gWet, gAo; vec4 gK, gK2;\n` + s.fragmentShader
        .replace('#include <map_fragment>', `gK = texture2D(pack, vMapUv); gK2 = texture2D(pack, vMapUv * vec2(4.3, 3.1) + .37); vec3 C = texture2D(map, vMapUv).rgb;
          float lum = dot(C, vec3(.3, .6, .1)); C = mix(vec3(lum), C, 1.15) * mix(vec3(.62, .66, .72), vec3(1.62, 1.36, 1.1), vMk.y) * 1.25;              // 大範圍的明暗冷暖，看不出貼圖重複
          gAo = smoothstep(.02, .72, gK.b) * mix(.75, 1., gK2.b); C *= mix(vec3(.30, .24, .2), vec3(1.), gAo);
          gMs = smoothstep(.3, .8, vMk.x + (gK2.a - .5) * .8 - (gK.a - .55) * .8); vec3 mc = mix(vec3(.028, .05, .008), vec3(.13, .17, .03), gK2.b * gK2.b); C = mix(C, mc, gMs * .92);
          vec2 sp = vec2(vO.x, atan(vO.z, vO.y + ${(R - .03).toFixed(3)}) * ${R.toFixed(1)}) - vec2(0., .95); gWet = 1. - smoothstep(.55, 1.05, length(sp * vec2(1., .78)) + (gK2.a - .5) * .5); C *= mix(vec3(1.), vec3(.5, .4, .3), gWet);
          diffuseColor.rgb = C;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.98, .74, gK.a), .34, gWet * .8);')
        .replace('#include <normal_fragment_maps>', 'vec2 nn = (gK.rg * 2. - 1.) * mix(1.15, .5, gMs) + (gK2.rg * 2. - 1.) * mix(.38, .8, gMs); normal = normalize(normal * .9 + normalize(vT) * nn.x + normalize(vB) * nn.y);')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= gAo * mix(.55, 1., gWet); reflectedLight.directSpecular *= gAo;');
    };
    const log = new THREE.Mesh(g, m); log.receiveShadow = log.castShadow = true; group.add(log);
    lod.push(l => { log.castShadow = l < 2; g.setIndex(l < 2 ? fine : coarse); });
  }
  // 讓薄的東西（苔蘚、葉子、菇）透光，背面也不會變黑
  const soft = (m, thru, o = {}) => { m.onBeforeCompile = s => { s.uniforms.sunV = sunV; s.fragmentShader = 'uniform vec3 sunV;\n' + s.fragmentShader.replace('#include <normal_fragment_begin>', o.flat ? '#include <normal_fragment_begin>\n normal = normalize(vNormal);' : '#include <normal_fragment_begin>')
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., .93, .6) * ${thru.toFixed(2)} * (.35 + .65 * max(0., dot(-normal, normalize((viewMatrix * vec4(sunV, 0.)).xyz))));`); }; return m; };
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), Nn = new THREE.Vector3(), Cc = new THREE.Color();
  const lay = (mesh, i, x, a, up, spin, tilt, s) => { Nn.set(0, Math.cos(a), Math.sin(a)); Q.setFromUnitVectors(UP, Nn).multiply(Q2.setFromAxisAngle(UP, spin)); if (tilt) Q.multiply(Q2.setFromAxisAngle(X, tilt)); mesh.setMatrixAt(i, M4.compose(at(x, a, up, P), Q, typeof s === 'number' ? Sc.setScalar(s) : s)); };

  // 苔蘚：一株一株帶小葉的嫩莖
  {
    const p = [], n = [], c = [], put = (v, col, o) => { p.push(...v); n.push(...o); c.push(...col); };
    for (let k = 0; k < 15; k++) { const h = .12 + k / 15 * .8, an = k * 2.4, l = .34 * (1 - .45 * (k / 15)) + .06, w = .085, ca = Math.cos(an), sa = Math.sin(an), b = [ca * .02, h, sa * .02], t = [ca * l, h + .2 + .12 * (k / 15), sa * l], mx = [ca * l * .5, h + .15, sa * l * .5], L = [mx[0] - sa * w, mx[1], mx[2] + ca * w], K = [mx[0] + sa * w, mx[1], mx[2] - ca * w], f = .3 + .7 * k / 15, lo = [f * .42, f * .5, f * .3], hi = [f * 1.0, f * 1.02, f * .62], o = new THREE.Vector3(ca * .75, .8, sa * .75).normalize().toArray(); for (const [v, q] of [[b, lo], [L, lo], [t, hi], [b, lo], [t, hi], [K, lo]]) put(v, q, o); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    const MAX = 5200, m = new THREE.InstancedMesh(g, soft(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide, envMapIntensity: .8 }), .5, { flat: 1 }), MAX); let i = 0;
    for (let tries = 0; i < MAX && tries < 90000; tries++) { const x = (rand() + rand() + rand() - 1.5) * 9, a = span(-1.5, 1.5), d = mossAt(x, a); if (rand() > d * d * 1.3) continue; const lane = 1 - sm(.32, .5, Math.abs(a)); lay(m, i, x, a, -.05, rand() * 6.3, span(-.35, .35), span(.13, .25) * (.55 + .45 * d) * (1 - .45 * lane)); m.setColorAt(i, Cc.setHSL(span(.2, .285), span(.5, .78), span(.13, .27))); i++; }
    m.count = i; m.receiveShadow = true; m.frustumCulled = false; group.add(m); lod.push(l => { m.count = Math.min(i, [9e9, 9e9, 3400, 2400, 1500][l]); });
  }
  // 葉子：一張圖兩種葉
  for (const dry of [0, 1]) {
    const g = new THREE.PlaneGeometry(1, 1, 8, 12), p = g.attributes.position, u = g.attributes.uv; g.translate(0, .5, 0);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); u.setX(i, u.getX(i) * .5 + dry * .5); p.setXYZ(i, x * (dry ? .92 : 1), y, (dry ? .5 : .28) * x * x * (1 + y) - (dry ? -.34 : .2) * (y - .3) ** 2 + (dry ? .05 : .025) * Math.sin(y * 11 + x * 5)); } g.computeVertexNormals(); g.rotateX(-Math.PI / 2);
    const m = new THREE.InstancedMesh(g, soft(new THREE.MeshStandardMaterial({ map: leafT, alphaTest: .5, side: THREE.DoubleSide, roughness: dry ? .8 : .52, envMapIntensity: .8 }), dry ? .12 : .3), 24);
    for (let i = 0; i < 24; i++) { const s = i % 2 ? 1 : -1, x = (i < 10 ? span(-3.6, 3.6) : span(-10, 10)), a = s * span(.52, 1.12); lay(m, i, x, Math.hypot(x, a * R - 1) < 1.2 ? -a : a, .05, rand() * 6.3, span(-.12, .22), span(.55, 1.05)); m.setColorAt(i, Cc.setHSL(dry ? span(.02, .09) : span(.1, .24), .25, span(.62, .95))); }
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m);
  }
  // 松針、小樹枝
  {
    const g = new THREE.CylinderGeometry(.011, .006, 1, 5, 6); g.rotateX(Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + .12 * (.25 - p.getZ(i) ** 2)); g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: .6 }), 90); for (let i = 0; i < 90; i++) { const tw = i % 11 === 0, a = span(-1.05, 1.05); lay(m, i, span(-7, 7), a, .02, rand() * 6.3, span(-.06, .06), new THREE.Vector3(tw ? 3.2 : 1, tw ? 3.2 : 1, span(.6, 1.15))); m.setColorAt(i, Cc.setHSL(span(.06, .1), .55, tw ? .09 : span(.14, .3))); } m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m);
  }
  // 小菇：半透明的傘
  {
    const cap = new THREE.LatheGeometry([[0, .5], [.12, .49], [.26, .43], [.38, .31], [.46, .14], [.485, .02], [.46, .0], [.36, .1], [.2, .2], [.05, .24]].map(v => new THREE.Vector2(...v)), 44), cp = cap.attributes.position, col = [];
    for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), z = cp.getZ(i), r = Math.hypot(x, z), an = Math.atan2(z, x), st = .5 + .5 * Math.cos(an * 22), k = sm(.1, .48, r); cp.setY(i, cp.getY(i) + .012 * st * k); Cc.set('#9a5a26').lerp(new THREE.Color('#ecd3a4'), k * (.55 + .4 * st)); col.push(Cc.r, Cc.g, Cc.b); } cap.computeVertexNormals(); cap.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const st = new THREE.CylinderGeometry(.032, .05, 1, 10, 8); st.translate(0, .5, 0); const sp = st.attributes.position; for (let i = 0; i < sp.count; i++) { const y = sp.getY(i); sp.setX(i, sp.getX(i) + .13 * Math.sin(y * 2.2)); } st.computeVertexNormals();
    const at2 = [[-2.35, -.62, .62], [-2.12, -.7, .48], [-2.62, -.72, .4], [2.9, -.66, .7], [3.18, -.74, .5], [2.68, -.78, .42], [-4.9, .72, .75], [-4.6, .82, .5], [5.4, .7, .66]], n = at2.length;
    const mc = new THREE.InstancedMesh(cap, soft(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, clearcoat: .35, clearcoatRoughness: .3, side: THREE.DoubleSide }), .42), n), ms = new THREE.InstancedMesh(st, soft(new THREE.MeshStandardMaterial({ color: '#c9a77c', roughness: .5 }), .25), n);
    at2.forEach(([x, a, s], i) => { const hh = s * 1.25, spin = i * 1.9; lay(ms, i, x, a * .98, -.05, spin, 0, new THREE.Vector3(s, hh, s)); ms.getMatrixAt(i, M4); P.set(.13 * Math.sin(2.2), 1, 0).applyMatrix4(M4); Nn.set(0, Math.cos(a * .5), Math.sin(a * .5)); Q.setFromUnitVectors(UP, Nn); P.addScaledVector(Nn, -.27 * s * .8); mc.setMatrixAt(i, M4.compose(P, Q, Sc.setScalar(s * .8))); });
    for (const m of [mc, ms]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); }
  }
  // 樹液：看得到底下樹皮的琥珀色，越厚越深，邊緣像真的黏液一樣鼓起來
  {
    const NX = 150, NS = 170, x0 = -1.25, x1 = 1.25, s0 = .15, s1 = 2.6, n = (NX + 1) * (NS + 1), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), tk = new Float32Array(n), idx = [], v = new THREE.Vector3(), T = new Float32Array(n);
    for (let i = 0; i <= NX; i++) for (let j = 0; j <= NS; j++) { const x = x0 + (x1 - x0) * i / NX, s = s0 + (s1 - s0) * j / NS, f = pool(x, s), k = i * (NS + 1) + j, a = s / R; T[k] = f; const t = f > 0 ? (.05 + .05 * sm(1.15, 1.5, s)) * Math.sqrt(1 - Math.exp(-f * 2.6)) + .018 * Math.min(f, 1.4) : f * .16, r = R - .014 + t + (vn(x * .55 + 3, a * 1.7) - .5) * .05; pos.set([x, Math.cos(a) * r - R + .03, Math.sin(a) * r], k * 3); uv.set(uvOf(x, a), k * 2); tk[k] = f; }
    for (let i = 0; i < NX; i++) for (let j = 0; j < NS; j++) { const a = i * (NS + 1) + j, b = a + NS + 1; if (Math.max(T[a], T[b], T[a + 1], T[b + 1]) > -.12) idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('tk', new THREE.BufferAttribute(tk, 1)); g.setIndex(idx); g.computeVertexNormals(); if (g.attributes.normal.getY(idx[0]) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
    const m = new THREE.MeshPhysicalMaterial({ map, roughness: .07, ior: 1.52, transparent: true, envMapIntensity: 1.15, polygonOffset: true, polygonOffsetFactor: -1 });
    m.onBeforeCompile = s => { s.uniforms.pack = pack; s.uniforms.sunV = sunV;
      s.vertexShader = 'attribute float tk; varying float vK; varying vec3 vB2;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vK = tk; vB2 = normalMatrix * vec3(0., position.y + ${(R - .03).toFixed(3)}, position.z);`);
      s.fragmentShader = 'uniform sampler2D pack; uniform vec3 sunV; varying float vK; varying vec3 vB2; vec3 gGlow;\n' + s.fragmentShader
        .replace('#include <map_fragment>', `vec3 nv = normalize(vNormal); vec2 du = vMapUv + nv.xy * .012 * clamp(vK, 0., 1.); vec3 C = texture2D(map, du, 2.5).rgb * mix(.6, 1.3, texture2D(pack, du, 2.).b); float t = max(vK, 0.) * 1.25;
          vec3 tr = exp(-vec3(.42, 1.5, 6.2) * t); diffuseColor.rgb = C * vec3(1., .82, .6) * tr * mix(.8, 2.1, smoothstep(0., .7, t)) + vec3(.5, .15, .008) * (1. - exp(-t * 1.1)) * .15; gGlow = vec3(1., .37, .025) * (1. - exp(-t * .9)) * exp(-t * .55); diffuseColor.a = smoothstep(.0, .025, vK);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n vec3 L = normalize((viewMatrix * vec4(sunV, 0.)).xyz), VV = normalize(vViewPosition); vec3 Bn = normalize(vB2), Lt = normalize(L - Bn * dot(L, Bn)); float ca = clamp(dot(normal, -Lt) * 1.6 + .25, 0., 1.); reflectedLight.directDiffuse += gGlow * (.07 + 1.1 * ca * ca + .16 * pow(1. - max(dot(normal, VV), 0.), 2.));`); };
    const sap = new THREE.Mesh(g, m); sap.receiveShadow = true; sap.renderOrder = 1; group.add(sap);
  }
  // 失焦的森林：照片做的，鏡頭往下看時也能看到樹幹和透光的樹縫
  const sky = new THREE.Mesh(new THREE.SphereGeometry(45, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { t: { value: backT } }, vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); }',
    fragmentShader: `uniform sampler2D t; varying vec3 d; void main() { vec3 n = normalize(d); float u = atan(n.z, n.x) / 6.2831853 + .63, e = degrees(asin(clamp(n.y, -1., 1.))) + 27., v = clamp((e + 20.) / 68., .004, .996);
      vec2 dx = vec2(dFdx(v), dFdy(v)); vec3 c = textureLod(t, vec2(u, .5 + v * .5), 0.).rgb; c = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)) * exp2(textureLod(t, vec2(u, v * .5), 0.).g * 6.); gl_FragColor = vec4(c * 1.25 * mix(vec3(.8, .86, .72), vec3(1.), smoothstep(-20., 4., e)), 1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
 }` })); sky.frustumCulled = false; sky.renderOrder = -10; group.add(sky);
  // 漂浮的花粉與斜射的光
  const NP = 70, mp = new Float32Array(NP * 3).map((_, i) => [span(-7, 7), span(.2, 4.2), span(-4, 4)][i % 3]), ph = new Float32Array(NP).map(() => rand() * 6.3), mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); mg.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const uT = { value: 0 }, uP = { value: 1 }, motes = new THREE.Points(mg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: uT, px: uP }, vertexShader: 'attribute float ph; uniform float t, px; varying float a; void main() { vec3 p = position + vec3(sin(t * .21 + ph) * .7, sin(t * .33 + ph * 2.) * .35, cos(t * .17 + ph * 3.) * .6); vec4 m = modelViewMatrix * vec4(p, 1.); a = .35 + .65 * pow(.5 + .5 * sin(t * .9 + ph * 5.), 2.); gl_Position = projectionMatrix * m; gl_PointSize = px * (1.5 + 2.2 * fract(ph * 7.)) * 9. / -m.z; }', fragmentShader: 'varying float a; void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1.6, 1.25, .62) * a * smoothstep(1., .1, r) * .55, 1.); }' })); motes.frustumCulled = false; group.add(motes);
  const rays = new THREE.Group(); group.add(rays);
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: uT, k: { value: i * 1.7 } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float t, k; varying vec2 u; void main() { float x = abs(u.x - .5) * 2., a = pow(1. - x, 2.2) * smoothstep(0., .4, u.y) * smoothstep(1., .75, u.y) * (.6 + .4 * sin(t * .23 + k)); gl_FragColor = vec4(vec3(1., .86, .5) * a * .10, 1.); }' })); m.scale.set(span(.7, 1.5), 13, 1); m.position.set(-6 + i * 3.1, 2.4, -3.2 - (i % 2) * 1.4); m.rotation.z = -.36; rays.add(m); }
  lod.push(l => { rays.visible = l < 4; });
  return { group, level(l) { for (const f of lod) f(l); }, sun: { pos: [3, 8, 4], intensity: 3.7, color: '#ffe6bd' }, env: 1.15, update(t, cam, dpr) { uT.value = t; uP.value = dpr; rays.children.forEach(m => { m.rotation.y = Math.atan2(cam.position.x - m.position.x, cam.position.z - m.position.z); }); } };
}
