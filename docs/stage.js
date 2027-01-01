// 3D 舞台：鏡頭、光線、倒木、蛹室、畫面更新。遊戲流程在 game.js
import * as THREE from './vendor/three.module.min.js';
import { makeEnv } from './env.js';
import { makeForest } from './forest.js';
import { makeCave } from './cave.js';
import { makePost, LEVELS } from './post.js';
import { makeBeetle } from './beetles.js';
import { makeLarva, makePupa } from './brood.js';
import { makeFx } from './fx.js';
import { makeFoe } from './foes.js';

const $ = s => document.querySelector(s), pick = a => a[Math.random() * a.length | 0], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, T = globalThis.__test || {};      // __test：只給自動測試用

// ---------- 3D 舞台 ----------
export const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
export const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, .1, 60);

const sun = new THREE.DirectionalLight('#ffe6bd', 3.5); sun.position.set(3, 8, 4); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = .02;
const rim = new THREE.DirectionalLight('#dfe9b8', 1.5); rim.position.set(-3.5, 3.2, -6); const fill = new THREE.DirectionalLight('#cfe2ff', .9); fill.position.set(-5, 2.4, 6); scene.add(sun, rim, fill);       // 從背後打的輪廓光，把蟲和背景分開
scene.environment = await makeEnv(renderer);                               // 真實森林的光：硬殼和眼睛會映出樹林
const [forest, cave] = await Promise.all([makeForest(renderer), makeCave(renderer)]); scene.add(forest.group, cave.group);       // 兩個場景：倒木、土裡的蛹室

// 碎屑粒子
const N = 70, dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).fill(-99), 3)), new THREE.PointsMaterial({ color: '#e2bb80', size: .09, transparent: true, opacity: .9 }));
dust.frustumCulled = false; scene.add(dust); const dv = Array.from({ length: N }, () => new THREE.Vector3());
export function burst(x, y, z = 0) { const p = dust.geometry.attributes.position; for (let i = 0; i < N; i++) { p.setXYZ(i, x, y, z); dv[i].set((Math.random() - .5) * 6, 1 + Math.random() * 5, (Math.random() - .5) * 6); } }

// 給外面讀寫的狀態。slow：時間倍率（慢動作）；shake：鏡頭震動；punch：重擊瞬間的鏡頭衝擊，會自己消退
export const S = { tick: () => {}, clock: 0, shake: 0, slow: 1, punch: 0, reaim: null };
let W = 0, H = 0, lift = 0, view = { d: 7, a: 0, e: .42, tx: 0, ty: .4, w: 6, h: 4 }, goal = { ...view }, ease = 1, drag = 0;
export function size() { W = innerWidth; H = innerHeight; if (!W || !H) return; const p = ratio(); renderer.setPixelRatio(p); renderer.setSize(W, H, false); post?.size(W * p, H * p); cam.aspect = W / H; frame(); }
// 下方面板蓋住多少，就把畫面往上推多少；並依可見區域寬高決定距離
function frame() {
  const p = $('.panel'), h = p ? Math.min(p.offsetHeight, H * .7) : 0, vis = H - h;
  lift += (h / 2 - lift) * .15; if (calm) lift = h / 2;
  cam.setViewOffset(W, H, 0, lift, W, H);
  if (ease < 1) for (const k of ['w', 'h', 'e', 'a', 'tx', 'ty']) view[k] += (goal[k] - view[k]) * (calm ? 1 : ease);
  const f = Math.tan(cam.fov * Math.PI / 360), need = Math.max(view.w / (2 * f * W / H), view.h / (2 * f * vis / H));
  view.d += (need - view.d) * .12;
  const a = view.a + drag; cam.position.set(view.tx + Math.sin(a) * view.d * Math.cos(view.e), view.ty + Math.sin(view.e) * view.d, Math.cos(a) * view.d * Math.cos(view.e));
  if (S.shake > 0 && !calm) cam.position.add(new THREE.Vector3((Math.random() - .5) * S.shake, (Math.random() - .5) * S.shake, 0));
  S.shake *= .88; S.punch *= .9; cam.lookAt(view.tx, view.ty, 0); cam.updateProjectionMatrix();
}
// 鏡頭：w、h 要看到的寬高，a 方位、e 仰角、tx ty 注視點，free 可以用手指轉。帶 ease（每格靠近的比例，如 .06）就平滑移過去，不帶就直接切換
export function look({ ease: k = 1, ...o }) { goal = { tx: 0, ...goal, ...o }; ease = k; if (k >= 1) view = { ...view, ...goal }; else view.free = goal.free; drag = 0; }
// 畫質：從最好的開始，畫面跟不上就自動降一級，並記住這台手機適合哪一級
const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'), QK = 'pupaepop-gfx';
let lv = 0, win = [], sum = 0, skip = 1, prev = null, locked = false; try { lv = clamp(+localStorage[QK] || 0, 0, LEVELS.length - 1); } catch {} if (T.level !== undefined) lv = T.level;
let post = hdr ? makePost(renderer) : null; if (post) { post.level(LEVELS[lv]); if (!post.test()) { LEVELS.forEach(l => { l.ms = 0; }); post.level(LEVELS[lv]); if (!post.test()) post = null; } }
if (T.nopost) post = null;
const ratio = () => Math.min(devicePixelRatio || 1, LEVELS[lv].dpr);
function quality(l) { lv = l; const q = LEVELS[l]; post?.level(q); sun.shadow.mapSize.set(q.sh, q.sh); sun.shadow.map?.dispose(); sun.shadow.map = null; forest.level(l); cave.level?.(l); size(); }
// 每 1.3 秒看一次畫面時間的中位數。手機省電模式會鎖在 30 格：降了也不會變快，就還原並停止調整
function watch(ms) {
  if (T.level !== undefined || locked || document.hidden || ms > 5000) return;
  win.push(ms); sum += ms; if (sum < 1300 || win.length < 6) return;
  const m = win.sort((a, b) => a - b)[win.length >> 1]; win = []; sum = 0; if (skip) { skip--; return; }
  if (prev && m > 30 && m < 37 && m > prev.m * .92) { locked = true; quality(prev.l); }
  else if (m > 26 && lv < LEVELS.length - 1) { prev = { m, l: lv }; skip = 1; quality(Math.min(LEVELS.length - 1, lv + (m > 60 ? 2 : 1))); }
  else { prev = null; return; }
  try { localStorage[QK] = lv; } catch {}
}
addEventListener('resize', () => { size(); if (S.reaim && $('.moves')) S.reaim(); });
let px = null; const gl = $('#gl');
gl.addEventListener('webglcontextlost', e => e.preventDefault()); gl.addEventListener('webglcontextrestored', () => location.reload());       // 手機切到背景太久，繪圖資源被收走：重新整理就好，進度都在
gl.onpointerdown = e => { px = e.clientX; }; addEventListener('pointermove', e => { if (px !== null && view.free) { drag -= (e.clientX - px) * .008; px = e.clientX; } }); addEventListener('pointerup', () => { px = null; });

export const tweens = new Set();
export const anim = (d, f) => new Promise(r => tweens.add({ t: 0, d, f, r }));
export const wait = d => anim(d, () => {});
let last = performance.now(), was = last;
function loop(now) {
  requestAnimationFrame(loop);
  const real = Math.min(.05 * (T.speed || 1), (now - last) / 1000 * (T.speed || 1)), dt = real * S.slow; was = last; last = now; S.clock += dt;
  for (const w of [...tweens]) { w.t += dt; w.f(Math.min(1, w.t / w.d)); if (w.t >= w.d) { tweens.delete(w); w.r(); } }
  S.tick(dt); fx.update(dt, cam); const p = dust.geometry.attributes.position;
  for (let i = 0; i < N; i++) if (p.getY(i) > -20) { dv[i].y -= 13 * dt; p.setXYZ(i, p.getX(i) + dv[i].x * dt, p.getY(i) + dv[i].y * dt, p.getZ(i) + dv[i].z * dt); }
  p.needsUpdate = true;
  if (gl.style.visibility !== 'hidden') {
    frame(); if (T.still) return; if (forest.group.visible) forest.update(S.clock, cam, ratio()); else cave.update?.(S.clock);
    if (post) { const k = Math.min(3.6, view.w * .5) + .2; post.focus.set(view.d - k, view.d + k * .95, 3.2, 10); post.render(scene, cam, S.clock, calm ? 0 : S.punch); } else renderer.render(scene, cam);
    watch(now - was);
  }
}

const cache = {};
export const beetle = id => cache[id] ||= makeBeetle(id);
export const foeOf = id => cache[id] ||= makeFoe(id);
export const bare = o => { o.traverse(x => { if (x.isMesh && x.userData.m) x.material = x.userData.m; }); o.position.set(0, 0, 0); return o; };
export const model = (k, kind = 'kabuto') => k === 'pupa' ? cache['pupa-' + kind] ||= makePupa(kind) : cache[k + '-' + kind] ||= makeLarva(k === 'prepupa', kind);
const shown = new THREE.Group(); scene.add(shown);
export function put(...o) { shown.clear(); for (const x of o) shown.add(x); }
export function place(where) {
  const c = where === 'cave', o = c ? cave : forest; cave.group.visible = c; forest.group.visible = rim.visible = fill.visible = !c; scene.background = c ? cave.background : null; scene.environmentIntensity = o.env;
  sun.position.set(...o.sun.pos); sun.intensity = o.sun.intensity; sun.color.set(o.sun.color); if (post) post.out.expo.value = c ? 1.35 : 1.32;
}
export const fx = makeFx(scene);                                          // 特效：火花、木屑、塵土
quality(lv); place('log');
if (T.level === undefined && globalThis.__test) T.gfx = () => lv;
export const run = () => requestAnimationFrame(loop);
