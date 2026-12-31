// 音效：全部用 WebAudio 合成，沒有任何音檔、也不連網。
// 做法像擬音師：觸碰的瞬間 + 身體的重量 + 材質 + 一點點樹林的殘響。
// 每個聲音先在離線環境算好存成緩衝區，遊戲中只負責播放，把手機的力氣留給 3D。
const root = typeof window === 'undefined' ? null : window, doc = root && root.document;
const AC = root && (root.AudioContext || root.webkitAudioContext), OAC = root && (root.OfflineAudioContext || root.webkitOfflineAudioContext);
const rr = (a, b) => a + (b - a) * Math.random(), pick = a => a[Math.random() * a.length | 0], clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const hz = m => 440 * 2 ** ((m - 69) / 12), TAU = Math.PI * 2;                     // MIDI 音高轉頻率
const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const seedOf = s => { let h = 9; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x9E3779B1); return h >>> 0; };
const quiet = p => { p && p.catch && p.catch(() => {}); };

// ---------- 合成工具箱 ----------
let white, pink;
function noises(c) {                                                              // 雜訊只做一次，全部共用
  if (white) return;
  const sr = 44100, r = seeded(7), w = c.createBuffer(1, sr * 2, sr), p = c.createBuffer(1, sr * 3, sr), a = w.getChannelData(0), b = p.getChannelData(0);
  for (let i = 0; i < a.length; i++) a[i] = r() * 2 - 1;
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < b.length; i++) { const v = r() * 2 - 1; x = .99765 * x + v * .099046; y = .963 * y + v * .2965164; z = .57 * z + v * 1.0526913; b[i] = (x + y + z + v * .1848) * .25; }
  white = w; pink = p;
}
function panner(c, v) {                                                           // 舊版 Safari 沒有 StereoPanner
  if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = v; return p; }
  const p = c.createPanner(); p.panningModel = 'equalpower'; p.setPosition(v, 0, 1 - Math.abs(v)); return p;
}
// 所有時間 t 都相對於 t0；離線預先算和現場播放用的是同一套食譜
function kit(c, out, seed, t0 = 0) {
  noises(c);
  const R = seeded(seed), r = (a, b) => a + (b - a) * R(), lg = (a, b) => a * (b / a) ** R(), sides = {};
  const env = (t, v, a, d, to) => { v = Math.max(1e-5, v); const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(v * .001, t + Math.max(d, a + .004)); g.connect(to || out); return g; };
  const sweep = (p, t, f, o, d) => { p.setValueAtTime(f, t); if (o.to) p.exponentialRampToValueAtTime(o.to, t + (o.drop || d)); if (o.pts) for (const [u, q] of o.pts) p.exponentialRampToValueAtTime(q, t + u); };
  const k = {
    R, r, lg,
    side(p) { return sides[p] || (sides[p] = (n => { n.connect(out); return n; })(panner(c, p))); },
    wide() { return k.side([-.8, -.4, 0, .4, .8][R() * 5 | 0]); },
    // 有音高的聲音
    tone(t, f, d, v, o = {}) {
      t += t0; const n = c.createOscillator(); n.type = o.type || 'sine'; sweep(n.frequency, t, f, o, d);
      if (o.vib) { const l = c.createOscillator(), g = c.createGain(); l.frequency.value = o.vib[0]; g.gain.value = f * o.vib[1]; l.connect(g); g.connect(n.frequency); l.start(t); l.stop(t + d + .02); }
      n.connect(env(t, v, o.a || .002, d, o.out)); n.start(t); n.stop(t + d + .02);
    },
    // 過濾後的雜訊：空氣、摩擦、碎裂
    hiss(t, d, v, f, o = {}) {
      t += t0; const n = c.createBufferSource(), b = c.createBiquadFilter(); n.buffer = o.pink ? pink : white; n.loop = true;
      b.type = o.type || 'bandpass'; b.Q.value = o.q === undefined ? 1 : o.q; sweep(b.frequency, t, f, o, d);
      n.connect(b); b.connect(env(t, v, o.a || .001, d, o.out)); n.start(t, R() * 1.9); n.stop(t + d + .02);
    },
    // 飽和：替低音長出泛音，手機小喇叭才聽得到重量
    drive(x, v, to, beg, end) {
      const w = c.createWaveShaper(), g = c.createGain(), q = new Float32Array(513); for (let i = 0; i < 513; i++) q[i] = Math.tanh((i / 256 - 1) * x) / Math.tanh(x);
      w.curve = q; g.gain.value = v; if (end) { g.gain.setValueAtTime(v, t0 + end * .6 + (beg || 0) * .4); g.gain.linearRampToValueAtTime(0, t0 + end); } w.connect(g); g.connect(to || out); return w;
    },
    thump(t, f, to, d, v, x = 2, drop = .05, out2) { k.tone(t, f, d, 1, { to, drop, a: .0015, out: k.drive(x, v, out2, t, t + d) }); },
    // 重擊：低音層給耳機，200~900Hz 的中音層給手機喇叭，兩邊都要有份量
    slam(t, f, v, d, to) { k.thump(t, f * 3.4, f, d * 1.3, v * .42, 2, .055, to); k.thump(t, f * 6, f * 2.15, d * .8, v * .8, 3.2, .038, to); k.hiss(t + .002, d * .5, v * 1.5, f * 4.6, { pink: 1, q: .8, out: to }); },
    // 木頭：幾個不成倍數的短共鳴
    wood(t, f, v, d = .16, to) { [1, 1.58, 2.24, 3.05, 4.1].forEach((m, i) => k.tone(t, f * m * r(.985, 1.015), d / (1 + i * .45), v * [1, .7, .5, .3, .16][i], { a: .001, out: to })); k.hiss(t, .01, v * .5, Math.min(9000, f * 5), { q: .7, out: to }); },
    // 甲殼：更高、更乾、更短
    clack(t, f, v, d = .045, to) { [1, 1.47, 2.09, 2.9, 4.3].forEach((m, i) => k.tone(t, f * m * r(.98, 1.02), d / (1 + i * .3), v * [1, .8, .7, .5, .3][i], { a: .0008, out: to })); k.hiss(t, .006, v * .9, 4800, { type: 'highpass', q: .5, out: to }); },
    // 一隻小腳點一下（數量多，所以做得很省）
    leg(t, f, v, to) { k.tone(t, f * .38, .024, v * .8, { a: .001, out: to }); k.tone(t, f * .61, .015, v * .5, { a: .001, out: to }); k.hiss(t, .008, v, f * 1.5, { q: 1.6, out: to }); },
    // 一把碎屑：n 粒散在 d 秒內
    bits(t, d, n, v, f1, f2, o = {}) { for (let i = 0; i < n; i++) { const p = R() ** (o.pow || 1); k.hiss(t + p * d, r(.004, .013), v * r(.35, 1) * (o.fade ? 1 - p * .8 : 1) * (o.grow ? .15 + .85 * p : 1), lg(f1, f2), { q: o.q || 2.2, out: o.wide ? k.wide() : 0 }); } },
    // 樂器
    mar(t, f, d, v, to) { k.tone(t, f, d, v, { a: .003, out: to }); k.tone(t, f * 3.97, d * .25, v * .26, { out: to }); k.hiss(t, .012, v * .3, Math.min(8000, f * 3), { q: .8, out: to }); },
    bell(t, f, d, v, to) { k.tone(t, f, d, v, { a: .002, out: to }); k.tone(t, f * 2.004, d * .7, v * .3, { out: to }); if (f < 3200) k.tone(t, f * 4.2, d * .3, v * .16, { out: to }); },
    pad(t, f, d, v, a = .3, to) { for (const x of [.997, 1.004]) k.tone(t, f * x, d, v, { type: 'triangle', a, out: to }); },
    horn(t, f, d, v, to) {                                                        // 暖暖的號角
      t += t0; const l = c.createBiquadFilter(), g = c.createGain(), e = t + d;
      l.type = 'lowpass'; l.Q.value = .7; l.frequency.setValueAtTime(f * 1.3, t); l.frequency.linearRampToValueAtTime(Math.min(5200, f * 5.5), t + .07); l.frequency.exponentialRampToValueAtTime(f * 2.4, e);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .03); g.gain.linearRampToValueAtTime(v * .72, t + Math.max(.05, d * .55)); g.gain.linearRampToValueAtTime(0, e);
      for (const x of [-6, 0, 7]) { const n = c.createOscillator(); n.type = 'sawtooth'; n.frequency.value = f; n.detune.value = x; n.connect(l); n.start(t); n.stop(e + .02); }
      l.connect(g); g.connect(to || out);
    },
    // 大黃蜂：從左邊低低飛來、掠過、往右遠去（都卜勒效應）
    fly(d) {
      const n = 96, C = [0, 1, 2, 3].map(() => new Float32Array(n)), b = c.createBiquadFilter(), g = c.createGain(), m = c.createGain(), l = c.createOscillator(), h = c.createGain(), p = panner(c, 0);
      for (let i = 0; i < n; i++) { const u = i / (n - 1), x = (u - .54) * 5.4, e = 1 / (1 + x * x); C[0][i] = (.12 + .88 * e) * Math.min(1, u * 9, (1 - u) * 5); C[1][i] = 480 + 1900 * e; C[2][i] = 1 - .16 * Math.tanh(x * 1.2); C[3][i] = .85 * Math.tanh(x * .8); }
      b.type = 'lowpass'; b.Q.value = 1.1; b.frequency.setValueCurveAtTime(C[1], t0, d); g.gain.value = 0; g.gain.setValueCurveAtTime(C[0], t0, d); if (p.pan) p.pan.setValueCurveAtTime(C[3], t0, d);
      m.gain.value = .84; l.frequency.value = 14; h.gain.value = .16; l.connect(h); h.connect(m.gain); l.start(t0); l.stop(t0 + d);
      for (const [f, type, v] of [[106, 'sawtooth', .32], [107.6, 'sawtooth', .26], [212, 'sawtooth', .3], [318, 'triangle', .2]]) { const o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueCurveAtTime(C[2].map(x => x * f), t0, d); a.gain.value = v; o.connect(a); a.connect(b); o.start(t0); o.stop(t0 + d); }
      const w = c.createBufferSource(), a = c.createGain(); w.buffer = pink; w.loop = true; a.gain.value = .5; w.connect(a); a.connect(b); w.start(t0); w.stop(t0 + d); b.connect(m); m.connect(g); g.connect(p); p.connect(out);
    },
    don(t, v, f = 104) { k.thump(t, f * 2.6, f, .46, v * .5, 2.6, .06); k.thump(t, f * 4, f * 1.9, .22, v * .42, 2.6, .045); k.wood(t, f * 2.9, v * .26, .15); k.hiss(t, .06, v * .7, 620, { pink: 1, q: .6 }); k.hiss(t, .006, v * .4, 2600); },
    // 會循環的底：曲線以 L 為週期，頭尾各 X 秒交疊，接回去就沒有縫
    curve(g, L, X, fn, soft) {
      const n = Math.round((L + X) * 32), q = new Float32Array(n + 1);
      for (let i = 0; i <= n; i++) { const t = i / 32, w = t < X ? t / X : t > L ? 1 - (t - L) / X : 1; q[i] = fn(t % L / L) * (soft ? w : Math.sin(w * Math.PI / 2)); }
      g.setValueCurveAtTime(q, t0, L + X);
    },
    bed(L, X, src, f, q, fn, to, rate = 1, type = 'bandpass') {
      const n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = src === 'pink' ? pink : white; n.loop = true; n.playbackRate.value = rate; b.type = type; b.frequency.value = f; b.Q.value = q;
      g.gain.value = 0; k.curve(g.gain, L, X, fn); n.connect(b); b.connect(g); g.connect(to || out); n.start(t0, R() * 1.5); n.stop(t0 + L + X);
    },
    hum(L, X, f, type, cut, fn, am, to) {                                         // am: [頻率, 深度]，全部取整數週期
      const whole = x => Math.round(x * L) / L, n = c.createOscillator(), b = c.createBiquadFilter(), g = c.createGain(); n.type = type; n.frequency.value = whole(f); b.type = 'lowpass'; b.frequency.value = cut; b.Q.value = .8;
      g.gain.value = 0; k.curve(g.gain, L, X, fn, 1); n.connect(b); let last = b;
      if (am) { const m = c.createGain(), l = c.createOscillator(), h = c.createGain(); m.gain.value = 1 - am[1]; l.frequency.value = whole(am[0]); h.gain.value = am[1]; l.connect(h); h.connect(m.gain); b.connect(m); l.start(t0); l.stop(t0 + L + X); last = m; }
      last.connect(g); g.connect(to || out); n.start(t0); n.stop(t0 + L + X);
    }
  };
  return k;
}

// ---------- 聲音食譜 ----------
// d 長度（秒）、n 版本數、wet 殘響、v 音量、st 立體聲、tune 有旋律（音高不亂飄）、duck 讓背景先讓路、f 合成
const boom = (k, t, v) => {                                                       // 全場最重的一下：獨角仙的犄角撞上身體，倒木跟著震
  k.hiss(t, .009, .9 * v, 3400, { type: 'highpass', q: .5 }); k.clack(t, 820, .42 * v, .07);
  k.slam(t + .002, 92, v, .36); k.thump(t + .036, 330, 168, .24, .5 * v, 2.6, .04);
  k.wood(t + .032, 246, .62 * v, .3); k.hiss(t + .004, .22, 1.2 * v, 520, { pink: 1, q: .7 });
  k.bits(t + .06, .38, 14, .25 * v, 900, 3600, { fade: 1 });
};
const FX = {
  // 介面
  tap: { d: .12, n: 2, wet: .05, v: 1.77, f: k => { k.wood(0, 640, .6, .05); k.hiss(0, .007, .3, 2600); } },
  tick: { d: .05, n: 3, wet: 0, v: 2.26, f: k => { k.wood(0, 1080, .5, .024); } },
  ok: { d: .75, n: 1, wet: .22, v: .59, tune: 1, f: k => { k.mar(0, hz(81), .32, .6); k.mar(.1, hz(86), .55, .7); k.bell(.1, hz(98), .5, .12); k.tone(.1, hz(74), .4, .2, { type: 'triangle', a: .01 }); } },
  no: { d: .5, n: 1, wet: .1, v: 1.02, tune: 1, f: k => { [[0, 67], [.16, 64]].forEach(([t, m]) => { k.tone(t, hz(m), .26, .55, { a: .008 }); k.tone(t, hz(m) * 2, .1, .12, { a: .006 }); k.hiss(t, .02, .15, 700); }); } },
  star: { d: 1, n: 2, wet: .3, v: .75, st: 1, tune: 1, f: (k, i) => { [[86, 91, 93, 98, 103], [88, 91, 95, 98, 105]][i % 2].forEach((m, j) => k.bell(j * .06 + k.r(0, .012), hz(m), .55 - j * .04, .42, k.side([-.4, .4, -.8, .8, 0][j]))); k.hiss(.02, .6, .12, 7600, { a: .12, q: .8 }); } },
  gauge: { d: 1, n: 1, wet: .28, v: .782, st: 1, tune: 1, f: k => { k.tone(0, 147, .5, .5, { to: 294, drop: .2, type: 'triangle', a: .02 }); k.hiss(0, .5, .35, 1800, { to: 8200, drop: .22, a: .14, q: 1.4 }); [74, 81, 86, 93].forEach((m, i) => k.bell(.05 + i * .055, hz(m), .7, .36, k.side([-.4, .4, 0, 0][i]))); k.clack(.215, 2400, .16, .05); } },
  card: { d: .34, n: 2, wet: .06, v: 1.38, f: k => { k.hiss(0, .17, .5, 1500, { to: 4600, drop: .12, a: .07, q: .7 }); k.hiss(.13, .035, .8, 2600, { type: 'highpass', q: .5 }); k.tone(.13, 330, .06, .5, { to: 170 }); k.hiss(.155, .11, .25, 2400, { to: 1100, a: .012, q: .9 }); k.bits(.02, .14, 7, .2, 2200, 6000); } },
  reveal: { d: 1.7, n: 1, wet: .35, v: .695, st: 1, tune: 1, f: k => { [74, 76, 79, 81, 83, 86, 88, 91, 93, 95, 98, 100, 103].forEach((m, i) => k.bell(i * .062, hz(m), .7 - i * .018, .14 + .016 * i, k.side([-.8, -.4, 0, .4, .8][i % 5]))); k.hiss(0, 1.5, .28, 1800, { to: 9000, drop: 1, a: .75, q: .9 }); [62, 69, 74].forEach(m => k.pad(0, hz(m), 1.6, .1, .5)); } },
  // 成長
  munch: { d: .62, n: 3, wet: .05, v: 2.77, f: k => { [0, .185, .37].forEach((t, i) => { t += k.r(0, .02); k.bits(t, .1, 17, .75, 480, 2300, { q: 1.4 }); k.tone(t, 235 - i * 14, .11, .42, { to: 145, type: 'triangle', a: .012 }); k.hiss(t, .11, .8, 640, { pink: 1, q: .9, a: .012 }); }); } },
  soil: { d: .5, n: 3, wet: .06, v: 2.12, f: k => { k.thump(0, 330, 158, .15, .5, 1.8, .05); k.hiss(0, .24, 1, 400, { pink: 1, q: .7, a: .006 }); k.bits(.03, .36, 24, .36, 420, 2200, { fade: 1, q: 1.6 }); } },
  wiggle: { d: .7, n: 2, wet: .06, v: 1.3, f: k => { [0, .17, .35].forEach((t, i) => { k.tone(t, 205 + i * 22, .17, .5, { pts: [[.05, 330 + i * 20], [.12, 185]], a: .022 }); k.tone(t, 410 + i * 40, .13, .1, { pts: [[.05, 660], [.12, 370]], a: .02 }); k.hiss(t + .01, .15, .55, 620, { pink: 1, q: 1.3, a: .05 }); }); } },
  crack: { d: 1, n: 2, wet: .12, v: 1.62, f: k => {
    let t = 0; for (let g = .085; t < .56; g *= .87) { k.hiss(t, .012, .35 + t * .7, k.lg(1300, 3400), { q: 2.4 }); k.wood(t, k.r(520, 900), .1 + t * .2, .03); t += Math.max(.013, g * k.r(.6, 1.3)); }
    k.hiss(.58, .09, 1, 2300, { q: .6 }); k.thump(.58, 420, 190, .1, .5, 1.6, .03); k.clack(.585, 1250, .3, .05); k.bits(.6, .26, 18, .42, 1500, 5600, { fade: 1 }); k.hiss(.6, .32, .3, 900, { to: 420, pink: 1, a: .04 });
  } },
  evo: { d: 2.7, n: 1, wet: .35, v: .969, st: 1, tune: 1, duck: .5, f: k => {
    [50, 57, 62, 66, 69, 76].forEach((m, i) => k.pad(0, hz(m), 2.6, .13 - i * .008, .5, k.side(i % 2 ? .4 : -.4)));
    [62, 66, 69, 74, 76, 78, 81, 86, 88, 90, 93].forEach((m, i) => { k.mar(.12 + i * .085, hz(m), .7, .3, k.side([-.4, 0, .4][i % 3])); k.bell(.12 + i * .085, hz(m + 12), .8, .08); });
    k.hiss(0, 2.2, .1, 2600, { to: 8200, drop: 1.3, a: 1.1, q: .8 }); k.don(1.06, .3, 92); [86, 93, 98].forEach((m, i) => k.bell(1.08 + i * .05, hz(m), 1.4, .2, k.side([-.8, .8, 0][i])));
  } },
  emerge: { d: 2.45, n: 1, wet: .28, v: .751, st: 1, tune: 1, duck: .6, f: k => {
    [[0, .7], [.28, .55], [.42, .6], [.56, 1.1]].forEach(([t, v]) => k.don(t, v, 100));
    [[0, 62, .26], [.28, 69, .13], [.42, 74, .13], [.56, 78, 1.75]].forEach(([t, m, d]) => { k.horn(t, hz(m), d, .3); k.horn(t, hz(m - 12), d, .16, k.side(-.4)); });
    [62, 69, 74, 81].forEach((m, i) => k.horn(.56, hz(m), 1.75, .15, k.side([-.8, .8, -.4, .4][i]))); k.hiss(.56, 1.3, .4, 5600, { type: 'highpass', q: .5, a: .004 });
    [86, 90, 93, 98].forEach((m, i) => k.bell(.62 + i * .08, hz(m), 1.1, .16, k.side([.8, -.8, .4, 0][i])));
  } },
  // 對戰
  step: { d: .24, n: 4, wet: .07, v: .487, f: k => { for (let i = 0, t = 0; i < 3; i++) { k.clack(t, k.r(1350, 2100), .28 * k.r(.6, 1), .016); k.wood(t, k.r(480, 700), .4 * k.r(.7, 1), .04); t += k.r(.045, .07); } } },
  dash: { d: .8, n: 2, wet: .12, v: .911, f: k => {
    let t = 0; for (let g = .066; t < .56; g *= .93) { const p = t / .56; k.wood(t, k.r(400, 620), .22 + .4 * p, .045); k.clack(t, k.r(1300, 1900), .12 + .2 * p, .018); t += g * k.r(.85, 1.15); }
    k.hiss(0, .74, 1.7, 300, { pts: [[.46, 1350], [.72, 420]], q: 1.1, a: .46, pink: 1 }); k.hiss(.1, .6, .3, 1400, { pts: [[.36, 3400], [.58, 1500]], q: 1.2, a: .36 }); k.tone(0, 110, .66, .4, { to: 190, drop: .5, type: 'triangle', a: .42 });
  } },
  ram: { d: .85, n: 3, wet: .3, v: 2.87, duck: .6, f: k => boom(k, 0, 1) },
  lift: { d: .62, n: 2, wet: .16, v: 1.21, duck: .3, f: k => {
    k.clack(0, 720, .3, .045); k.bits(0, .16, 12, .3, 1100, 3200); k.hiss(0, .5, .9, 260, { to: 2900, drop: .36, q: 1.3, a: .3 }); k.hiss(0, .42, 1.2, 240, { to: 900, drop: .34, q: 1, a: .24, pink: 1 });
    k.tone(0, 165, .42, .5, { to: 590, drop: .33, type: 'triangle', a: .16 }); k.thump(.33, 420, 260, .11, .35, 1.6, .05); k.hiss(.33, .14, .5, 2200, { to: 4200, a: .008, q: .9 });
  } },
  grab: { d: .55, n: 3, wet: .18, v: 3.09, duck: .4, f: k => {
    k.clack(0, 640, .62, .065); k.clack(.02, 780, .52, .055); k.thump(.001, 330, 132, .19, .8, 2.4, .05); k.thump(.022, 240, 150, .13, .4, 1.8, .03); k.hiss(.004, .12, 1, 640, { pink: 1, q: .8 });
    k.bits(.03, .2, 26, .62, 850, 3900, { q: 2.4, fade: 1 }); let t = .05; for (let i = 0; i < 9; i++) { k.wood(t, k.r(560, 860), .24 * (1 - i / 11), .025); t += k.r(.012, .024); }
  } },
  clash: { d: .6, n: 3, wet: .22, v: 2.79, duck: .4, f: k => {
    k.clack(0, 1120, .7, .085); k.clack(.007, 1480, .45, .07); k.thump(0, 390, 185, .14, .62, 2, .035); k.wood(.004, 420, .42, .1); k.hiss(.002, .06, .6, 900, { pink: 1, q: .7 });
    let t = .075; for (let i = 0, g = .056; i < 8; i++, g *= .87) { k.clack(t, k.r(1200, 1750), .3 * .8 ** i, .026); k.wood(t, k.r(560, 760), .2 * .8 ** i, .035); t += g; }
  } },
  hit: { d: .5, n: 4, wet: .18, v: 2.51, duck: .35, f: k => { k.hiss(0, .006, .7, 3000, { type: 'highpass', q: .5 }); k.clack(0, 940, .22, .04); k.slam(.001, 104, .85, .24); k.wood(.006, 282, .45, .18); k.hiss(.002, .12, 1, 620, { pink: 1, q: .6 }); k.bits(.04, .16, 6, .16, 1100, 3200, { fade: 1 }); } },
  crit: { d: 1.15, n: 2, wet: .32, v: 2.58, duck: .7, f: k => {
    k.hiss(0, .04, .9, 4000, { type: 'highpass', q: .5 }); k.clack(0, 1750, .42, .07); k.hiss(.03, .06, .8, 2500, { q: .7 }); k.clack(.03, 1300, .3, .06);
    k.slam(.001, 100, .95, .3); k.wood(.006, 262, .5, .24); k.hiss(.004, .16, 1.1, 560, { pink: 1, q: .6 });
    k.thump(.03, 230, 62, .85, .42, 4, .16); k.thump(.03, 420, 148, .5, .4, 3.4, .12); k.hiss(.05, .5, .6, 260, { pink: 1, q: .8 }); k.bits(.06, .5, 16, .24, 1600, 5200, { fade: 1 }); [98, 103, 107].forEach((m, i) => k.bell(.05 + i * .035, hz(m), .4, .06));
  } },
  land: { d: .6, n: 3, wet: .2, v: 1.86, duck: .2, f: k => { [0, .018, .034].forEach(t => k.wood(t, k.r(420, 640), .24, .04)); k.slam(.045, 90, .8, .24); k.wood(.048, 214, .6, .24); k.hiss(.045, .2, 1, 400, { pink: 1, q: .7 }); k.bits(.09, .24, 9, .2, 1000, 3200, { fade: 1 }); } },
  wood: { d: .8, n: 3, wet: .22, v: 1.76, st: 1, f: k => { k.hiss(0, .022, .9, 2100, { q: .7 }); k.wood(0, 470, .6, .08); k.wood(.02, 690, .4, .065); for (let i = 0; i < 15; i++) { const p = ((i + k.R()) / 15) ** 1.25; k.wood(.045 + p * .5, k.lg(620, 2000), .42 * (1 - p * .75) * k.r(.45, 1), k.r(.03, .055), k.wide()); } k.bits(.02, .36, 16, .24, 1600, 5200, { wide: 1, fade: 1 }); } },
  miss: { d: .36, n: 3, wet: .1, v: 1.19, f: k => { k.hiss(0, .33, .9, 620, { pts: [[.12, 2300], [.31, 560]], q: 1.8, a: .12 }); k.hiss(.01, .27, 1, 340, { pts: [[.11, 760], [.25, 300]], pink: 1, a: .1, q: 1.2 }); } },
  hurt: { d: .26, n: 3, wet: .08, v: 2.03, f: k => { k.tone(0, 540, .19, .5, { pts: [[.045, 690], [.18, 340]], type: 'triangle', a: .01 }); k.tone(0, 1080, .12, .1, { pts: [[.045, 1380], [.11, 800]], a: .01 }); k.thump(0, 290, 150, .1, .45, 1.6, .04); k.hiss(0, .05, .4, 800, { pink: 1 }); } },
  charge: { d: 1.2, n: 1, wet: .2, v: .719, st: 1, tune: 1, duck: .3, f: k => {
    let t = 0; for (let g = .12; t < .98; g = Math.max(.036, g * .89)) { const p = t, f = hz(50 + p * 24); k.tone(t, f, .13, .16 + .4 * p, { type: 'triangle', a: .008 }); k.tone(t, f * 1.5, .1, .06 + .2 * p, { a: .008, out: k.wide() }); t += g; }
    k.hiss(0, 1.08, .7, 320, { to: 5200, drop: 1, q: 1.9, a: .94 }); k.tone(0, 98, 1.05, .4, { to: 294, drop: .98, type: 'triangle', a: .9 }); [86, 91, 98].forEach((m, i) => k.bell(.84 + i * .06, hz(m), .3, .2, k.side([-.4, .4, 0][i])));
  } },
  special: { d: 1.95, n: 2, wet: .32, v: 1.89, st: 1, duck: .8, f: k => {
    let t = 0; for (let g = .105; t < .56; g = Math.max(.034, g * .84)) { k.don(t, .1 + .3 * t, 96 + t * 90); t += g; }
    k.hiss(0, .645, .55, 260, { to: 5400, drop: .6, q: 1.5, a: .57 }); k.tone(0, 104, .64, .2, { to: 470, drop: .6, type: 'sawtooth', a: .56, out: k.side(-.4) }); k.tone(0, 157, .64, .17, { to: 700, drop: .6, type: 'triangle', a: .56, out: k.side(.4) });
    boom(k, .7, 1.25); k.hiss(.7, .05, .8, 3800, { type: 'highpass', q: .5 }); k.clack(.703, 1500, .4, .08); k.thump(.715, 250, 60, 1.05, .42, 4, .2); k.thump(.715, 460, 152, .62, .5, 3.6, .16); k.hiss(.72, .8, 1, 480, { to: 200, pink: 1, q: .7 }); k.hiss(.7, .75, .28, 5200, { type: 'highpass', q: .5 });
    for (let i = 0; i < 14; i++) k.wood(.78 + k.R() * .55, k.lg(560, 1900), k.r(.06, .2), .045, k.wide());
  } },
  wingopen: { d: .85, n: 2, wet: .12, v: 2.17, st: 1, f: k => {
    k.clack(0, 900, .6, .06, k.side(-.4)); k.clack(.032, 1080, .52, .055, k.side(.4)); k.thump(0, 360, 210, .07, .35, 1.6, .03); k.hiss(0, .06, .5, 1500, { a: .004 });
    let t = .085; for (let i = 0; i < 40; i++) { const p = i / 40, v = Math.sin(Math.PI * Math.min(1, p * 1.5 + .12) * .62) * (1 - p ** 2.4); k.hiss(t, .014, 1.1 * v, 520 + 260 * Math.sin(p * 9), { pink: 1, q: 1, a: .003 }); k.tone(t, 190, .014, .32 * v, { to: 150, a: .003, type: 'triangle' }); k.hiss(t, .007, .2 * v, 2800, { q: 1.2, a: .002, out: k.wide() }); t += .0165 - .0025 * Math.sin(p * 5); }
  } },
  win: { d: 2.3, n: 1, wet: .28, v: .903, st: 1, tune: 1, duck: .5, f: k => {
    [[0, .8], [.28, .5], [.56, 1]].forEach(([t, v]) => k.don(t, v)); [[0, 74, .13], [.14, 74, .13], [.28, 76, .13], [.42, 79, .13], [.56, 81, .26], [.84, 86, 1.1]].forEach(([t, m, d]) => { k.horn(t, hz(m), d, .22); k.horn(t, hz(m - 7), d, .1, k.side(-.4)); k.mar(t, hz(m), .4, .34, k.side(.4)); });
    k.don(.84, 1); [62, 69, 74, 78].forEach((m, i) => k.horn(.84, hz(m), 1.1, .1, k.side([-.8, .8, -.4, .4][i]))); [93, 98, 102, 105].forEach((m, i) => k.bell(.9 + i * .07, hz(m), .8, .15, k.side([-.8, .8, -.4, .4][i]))); k.hiss(.84, .9, .22, 6000, { type: 'highpass', q: .5 });
  } },
  lose: { d: 2.3, n: 1, wet: .3, v: .822, st: 1, tune: 1, duck: .4, f: k => {                 // 先輕輕落下，最後抬起頭：沒關係，再來一次
    [[0, 71], [.24, 69], [.48, 64], [.8, 67], [1.06, 69], [1.32, 74]].forEach(([t, m], i) => { k.mar(t, hz(m), .7, .5, k.side(i % 2 ? .4 : -.4)); k.tone(t, hz(m) / 2, .5, .16, { type: 'triangle', a: .02 }); });
    [55, 62, 67].forEach(m => k.pad(0, hz(m), 1.1, .09, .25)); [50, 57, 62, 66].forEach(m => k.pad(.8, hz(m), 1.45, .09, .45)); k.bell(1.34, hz(86), .8, .1);
  } },
  clear: { d: 3.5, n: 1, wet: .3, v: 1.07, st: 1, tune: 1, duck: .7, f: k => {
    let t = 0; for (let g = .1; t < .5; g = Math.max(.045, g * .88)) { k.don(t, .25 + .7 * t, 104); t += g; } [[.56, 1.1], [1.1, .7], [1.37, .6], [1.64, .75], [1.91, 1.2]].forEach(([u, v]) => k.don(u, v, 100));
    [[.56, 74, .25], [.83, 79, .25], [1.1, 81, .25], [1.37, 83, .25], [1.64, 81, .25], [1.91, 86, 1.45]].forEach(([u, m, d]) => { k.horn(u, hz(m), d, .24); k.horn(u, hz(m - 12), d, .14, k.side(-.4)); k.mar(u, hz(m), .5, .3, k.side(.4)); });
    [[.56, .52, [55, 62, 71]], [1.1, .52, [57, 64, 73]], [1.64, .26, [57, 69, 76]], [1.91, 1.45, [50, 57, 66, 74, 81]]].forEach(([u, d, c]) => c.forEach((m, i) => k.horn(u, hz(m), d, .1, k.side([-.8, .8, -.4, .4, 0][i]))));
    for (const u of [.56, 1.91]) k.hiss(u, 1.1, .3, 5600, { type: 'highpass', q: .5 }); [86, 90, 93, 98, 102, 105, 98, 102, 105, 110].forEach((m, i) => k.bell(1.98 + i * .1, hz(m), .8, .14, k.side([-.8, .8, -.4, .4, 0][i % 5])));
  } },
  // 對手登場
  ants: { d: 1.75, n: 2, wet: .1, v: 3.22, st: 1, f: k => {                                     // 數不清的小腳，越來越近
    for (let i = 0; i < 210; i++) { const p = k.R() ** .62, e = p < .9 ? .1 + .9 * p ** 1.7 : 1 - (p - .9) * 6; k.hiss(p * 1.6, k.r(.004, .009), .55 * e * k.r(.4, 1), k.lg(1500, 5600), { q: 2.6, out: k.wide() }); }
    for (let i = 0; i < 60; i++) { const p = k.R() ** .62, e = p < .9 ? p ** 1.8 : 1 - (p - .9) * 6; k.tone(p * 1.6, k.lg(620, 1300), .02, .3 * e, { a: .001, out: k.wide() }); } k.hiss(0, 1.7, .16, 900, { to: 2100, drop: 1.4, a: 1.35, q: .8, pink: 1 });
  } },
  spider: { d: 1.6, n: 2, wet: .16, v: 1.41, f: k => {                                       // 毛毛腳掌輕輕跳三下，再好奇地「啾？」一聲
    [0, .3, .62].forEach((t, i) => { k.thump(t, 230, 112, .15, .42 + i * .12, 1.4, .05); k.hiss(t, .1, .9 + i * .2, 420, { pink: 1, q: .7, a: .006 }); k.hiss(t + .012, .07, .1, 2600, { q: .7, a: .01 }); k.tone(t + .07, 260, .13, .07, { to: 420, a: .03 }); });
    k.tone(1.0, 900, .11, .34, { pts: [[.06, 1250], [.1, 1120]], a: .012, vib: [38, .05] }); k.tone(1.14, 1020, .24, .42, { pts: [[.1, 1420], [.2, 1980]], a: .018, vib: [34, .045] }); k.tone(1.14, 2040, .2, .07, { pts: [[.1, 2840], [.19, 3900]], a: .02 });
  } },
  centipede: { d: 1.95, n: 2, wet: .16, v: 2.46, st: 1, f: k => {                                // 一節一節的腳像波浪滾過去
    for (let w = 0; w < 7; w++) for (let i = 0; i < 15; i++) { const t = w * .238 + i * .0125 + k.r(0, .003), e = Math.sin(Math.PI * Math.min(1, (t + .2) / 1.95)) * (1 - i * .035), f = 2200 - i * 95, q = k.side([-.8, -.4, 0, .4, .8][i / 3 | 0]); k.leg(t, f * k.r(.95, 1.05), .5 * e * k.r(.7, 1), q); }
    const lo = k.drive(2, .13); k.tone(0, 116, 1.85, .8, { pts: [[.9, 138], [1.8, 104]], type: 'sawtooth', a: .6, out: lo }); k.tone(0, 174, 1.85, .4, { pts: [[.9, 207], [1.8, 156]], a: .6, vib: [6, .02], out: lo }); k.hiss(0, 1.8, .22, 420, { pink: 1, a: .8, q: 1.2 });
  } },
  mantis: { d: 1.9, n: 2, wet: .2, v: 1.5, st: 1, f: k => {                                    // 翅膀唰地張開，沙沙抖動，再兩下鐮刀劃過空氣
    k.hiss(0, .42, .8, 700, { to: 2600, a: .3, q: .8, pink: 1 }); for (let i = 0; i < 26; i++) k.hiss(.36 + i * .034 + k.r(0, .006), .03, .5 * (1 - i / 34) * k.r(.7, 1), 1900 + (i % 2) * 500, { q: 1.1, out: k.side(i % 2 ? .5 : -.5) });
    k.hiss(.3, 1.0, .3, 1500, { a: .2, q: 1.4 }); [1.3, 1.52].forEach((t, i) => { k.hiss(t, .17, .95, 1100, { to: 4600, a: .07, q: 1.3, out: k.side(i ? -.6 : .6) }); k.thump(t + .11, 190, 95, .1, .5, 1.3, .05); k.tone(t + .1, 2100, .05, .16, { to: 1300, a: .002 }); });
  } },
  hornet: { d: 1.95, n: 1, wet: .14, v: 1.62, st: 1, f: k => k.fly(1.85) },
  // 只給背景與音樂用
  _b0: { d: 1.9, n: 1, wet: .6, v: .107, f: k => { k.tone(0, 1180, .95, .5, { a: .6, pts: [[.9, 1200]] }); k.tone(.98, 2300, .12, .5, { pts: [[.06, 3300], [.11, 2500]], a: .012 }); k.tone(1.11, 3500, .1, .55, { pts: [[.05, 4100], [.09, 2900]], a: .01 }); k.tone(1.22, 2600, .34, .5, { pts: [[.1, 2050], [.3, 1750]], a: .015 }); } },
  _b1: { d: 1.5, n: 1, wet: .5, v: .337, f: k => { for (let i = 0; i < 4; i++) { k.tone(i * .29, 4300, .09, .4, { pts: [[.08, 4150]], a: .012 }); k.tone(i * .29 + .11, 5400, .12, .32, { pts: [[.1, 5150]], a: .014 }); } } },
  _b2: { d: 1.3, n: 1, wet: .5, v: .31, f: k => { for (let i = 0; i < 13; i++) k.tone(i * .07 + i * i * .0012, 5100 - i * 70, .055, .12 + .28 * Math.sin((i + 1) / 14 * Math.PI), { to: 3500 - i * 40, a: .008 }); } },
  _b3: { d: 1.9, n: 1, wet: .7, v: .104, f: k => { [[0, 640, .34], [.42, 700, .2], [.68, 610, .5]].forEach(([t, f, d]) => { k.tone(t, f, d, .5, { pts: [[d * .4, f * 1.09], [d * .95, f * .94]], a: d * .3 }); k.tone(t, f * 2, d, .05, { a: d * .3 }); }); } },
  _b4: { d: 1.4, n: 2, wet: .5, v: .316, f: k => { let t = 0; for (let i = 0; i < 9; i++) { const f = k.r(2900, 4600), d = k.r(.05, .13); k.tone(t, f, d, k.r(.2, .45), { pts: [[d * .45, f * k.r(1.05, 1.35)], [d * .95, f * k.r(.75, 1)]], a: .01, vib: k.R() > .6 ? [48, .04] : 0 }); t += d + k.r(.015, .06); } } },
  _cic: { d: 6.5, n: 1, wet: .5, v: .602, sr: 24000, f: k => { for (const [f, v] of [[4300, .5], [5200, .32]]) for (let i = 0; i < 27; i++) { const p = i / 26, e = Math.sin(Math.PI * p) ** 1.6; k.hiss(p * 6, .33, v * e * (i % 2 ? .75 : 1), f * (1 + .02 * Math.sin(i)), { q: 9, a: .13 }); } } },
  _crumb: { d: .7, n: 3, wet: .1, v: .446, f: k => { let t = 0; for (let i = 0; i < 5; i++) { k.wood(t, k.lg(380, 900), .4 * .72 ** i, .03); k.hiss(t, .014, .4 * .72 ** i, k.lg(500, 1500), { q: 1.2 }); t += k.r(.03, .13); } } },
  _don: { d: .7, n: 2, sr: 24000, f: k => k.don(0, 1, 108) },
  _shi: { d: .2, n: 2, sr: 24000, f: k => { k.thump(0, 470, 340, .11, .5, 1.5, .02); k.hiss(0, .05, .8, 1500, { q: .8, pink: 1 }); k.hiss(0, .02, .2, 3600); } },
  _ka: { d: .15, n: 2, sr: 24000, f: k => { k.wood(0, 860, .6, .055); k.clack(0, 1700, .15, .02); } },
  _blk: { d: .2, n: 2, sr: 24000, f: k => k.wood(0, 505, .7, .1) },
  _mar: { d: .8, n: 1, sr: 24000, f: k => { k.mar(0, 440, .7, .6); k.tone(0, 880, .3, .12); } },
  _flu: { d: 1, n: 1, sr: 24000, f: k => { k.tone(0, 440, .95, .42, { a: .06, vib: [5.2, .008] }); k.tone(0, 880, .8, .13, { a: .07, vib: [5.2, .008] }); k.tone(0, 1320, .5, .04, { a: .06 }); k.hiss(0, .5, .12, 1100, { a: .05, q: 2 }); } },
  _hrn: { d: .75, n: 1, sr: 24000, f: k => { k.horn(0, 147, .62, .5); k.tone(0, 147, .5, .3, { a: .02 }); } },
  _bas: { d: .7, n: 1, sr: 24000, f: k => { k.tone(0, 147, .6, .6, { type: 'triangle', a: .004 }); k.tone(0, 294, .3, .2); k.hiss(0, .015, .2, 700); } }
};
export const KINDS = Object.keys(FX).filter(k => k[0] !== '_');

// ---------- 循環的背景、音樂與翅膀 ----------
// L 循環秒數、v 音量、tc 淡入淡出的快慢、f 連續的底、seq 把預先算好的單音排進去
const X = 1, gust = (a, b, c) => u => .58 + .2 * Math.sin(TAU * (u + a)) + .12 * Math.sin(TAU * (3 * u + b)) + .08 * Math.sin(TAU * (5 * u + c));
const steps = (add, row, bar, inst, vol, m) => { for (let i = 0; i < 16; i++) { const x = row[i]; if (x !== '.' && x) add(inst, bar * 16 + i, vol * (x === x.toUpperCase() ? 1 : .55), m); } };
const tune = (add, line, inst, vol, up = 0, pan = 0) => line.forEach((bar, b) => bar.forEach((m, i) => m && add(inst, b * 16 + i * 2, vol * (i % 4 ? .82 : 1), m + up, pan)));
const BEDS = {
  forest: { L: 16, v: .391, tc: .5, f: k => {
    for (const s of [-.8, .8]) {
      const g = gust(.1 + s * .06, .4 - s * .1, .7), n = 16 * 9, w = Array.from({ length: n }, () => k.r(.35, 1)), fl = u => { const x = u * n, i = x | 0, p = x - i; return w[i % n] * (1 - p) + w[(i + 1) % n] * p; };
      k.bed(16, X, 'pink', 420, .5, u => .5 * g(u), k.side(s), s < 0 ? .83 : .91); k.bed(16, X, 'white', 3300, .55, u => .085 * g(u) ** 1.8 * fl(u), k.side(s), s < 0 ? 1.07 : .94);
    }
  } },
  cave: { L: 12, v: .291, tc: .5, f: k => {
    for (const s of [-.4, .4]) { k.bed(12, X, 'pink', 210, .6, u => .3 * gust(.2 + s * .1, .1, .5)(u), k.side(s), s < 0 ? .79 : .87, 'lowpass'); k.bed(12, X, 'pink', 330, 1.1, u => .7 * gust(.6, .3 + s * .2, .9)(u), k.side(s), s < 0 ? .71 : .77); }
    k.hum(12, X, 73.4, 'triangle', 260, u => .1 * gust(.3, .1, .2)(u), [.25, .3]); k.hum(12, X, 146.8, 'triangle', 500, u => .12 * gust(.8, .5, .1)(u), [.17, .3]); k.hum(12, X, 220, 'sine', 500, u => .08 * gust(.5, .2, .6)(u));
  } },
  hornet: { L: 2, v: .843, tc: .12, f: k => { const w = u => .8 + .2 * Math.sin(TAU * u); k.hum(2, X, 107, 'sawtooth', 1700, u => .3 * w(u), [13, .16]); k.hum(2, X, 215.5, 'sawtooth', 1900, u => .26 * w(u), [13, .16]); k.hum(2, X, 108.5, 'sawtooth', 1500, u => .24 * w(u), [9, .2]); k.hum(2, X, 214.5, 'square', 1700, u => .16 * w(u + .3), [11, .2]); k.bed(2, X, 'pink', 900, 1, () => .16); } },
  wings: { L: 2, v: 1.2, tc: .12, f: k => { k.hum(2, X, 98, 'triangle', 700, () => .16, [49, .5]); k.hum(2, X, 196, 'sawtooth', 900, () => .3, [49, .5]); k.hum(2, X, 392, 'triangle', 1200, () => .12, [49, .5]); k.bed(2, X, 'pink', 520, .8, () => .3); k.bed(2, X, 'white', 2600, .9, () => .035); } },
  ants: { L: 4, v: 1.98, tc: .15, use: ['_t'], seq: (add, r) => { for (let i = 0; i < 330; i++) add('_t', r() * 4, .5 * (.3 + .7 * r()), 0, r() * 1.6 - .8, .7 * 2.4 ** r()); } },
  centipede: { L: 3.2, v: 1.75, tc: .15, use: ['_t', '_u'], f: k => { k.hum(3.2, X, 116, 'sawtooth', 420, u => .1 + .03 * Math.sin(TAU * u), [1.25, .25]); k.hum(3.2, X, 174, 'triangle', 600, () => .06, [2.5, .3]); }, seq: (add, r) => { for (let w = 0; w < 13; w++) for (let i = 0; i < 15; i++) { const at = w * 3.2 / 13 + i * .0125 + r() * .003; add('_t', at, .3 * (.5 + .5 * r()), 0, i / 10 - .8, .95 - i * .024); add('_u', at, .32 * (.5 + .5 * r()), 0, i / 10 - .8, 1.25 - i * .03); } } },
  battle: { L: 60 / 112 * 64, bpm: 112, v: .211, tc: .4, use: ['_don', '_shi', '_ka', '_blk', '_mar', '_flu', '_bas'], seq: add => {
    for (let b = 0; b < 16; b++) {
      const fill = b % 8 === 7, brk = b === 12 || b === 14;
      steps(add, fill ? 'D..D..D.D.D.DdDD' : brk ? 'D..d..D.D.d.D.d.' : ['D.....d.D...d...', 'D.....d.D..d..d.'][b % 2], b, '_don', .72);
      steps(add, ['..s.S.ss..s.S.ss', 's.s.S.ss..ssS.s.'][b % 2], b, '_shi', .42); steps(add, b % 4 === 3 ? '....K.......K.kk' : '....K.......K...', b, '_ka', .5); steps(add, b % 2 ? '..x..x..x.x...x.' : 'x..x..x...x.x...', b, '_blk', .36);
      const n = [50, 50, 55, 57, 50, 50, 55, 57, 55, 57, 55, 57, 50, 50, 50, 57][b]; add('_bas', b * 16, .4, n); add('_bas', b * 16 + 6, .26, n); add('_bas', b * 16 + 10, .3, n + 7);
    }
    const A = [[62, 0, 62, 64, 67, 0, 69, 0], [71, 0, 69, 67, 69, 0, 0, 0], [67, 0, 69, 71, 74, 0, 71, 0], [69, 0, 67, 64, 62, 0, 0, 0], [62, 0, 62, 64, 67, 0, 69, 0], [71, 0, 69, 67, 69, 0, 0, 0], [74, 0, 71, 69, 71, 0, 69, 67], [69, 0, 0, 0, 0, 0, 0, 0],
      [74, 0, 0, 76, 74, 0, 71, 0], [69, 0, 71, 0, 74, 0, 0, 0], [76, 0, 0, 74, 71, 0, 69, 0], [71, 0, 69, 67, 69, 0, 0, 0], [], [62, 0, 64, 0, 67, 0, 0, 0], [], [69, 0, 67, 0, 69, 0, 0, 0]];
    tune(add, A, '_mar', .8, 0, -.25); tune(add, A.map((x, b) => b > 7 && b < 12 ? x : []), '_flu', .5, 0, .3); tune(add, A.map((x, b) => b > 3 && b < 8 ? x : []), '_mar', .34, 12, .4);
  } },
  boss: { L: 60 / 132 * 64, bpm: 132, v: .191, tc: .4, use: ['_don', '_shi', '_ka', '_blk', '_mar', '_hrn', '_bas'], seq: add => {
    for (let b = 0; b < 16; b++) {
      const fill = b % 4 === 3; steps(add, fill ? 'D..DD..DD.D.DDDD' : ['D..Dd..DD..Dd.d.', 'D..Dd..DD.d.D.dd'][b % 2], b, '_don', .75); steps(add, 's.ssS.sss.ssS.ss', b, '_shi', .42); steps(add, fill ? '....K.....K.K.K.' : '....K.......K..k', b, '_ka', .5); steps(add, 'x.x..x.x..x.x..x', b, '_blk', .3);
      const n = [50, 50, 48, 50, 50, 50, 53, 48, 55, 53, 50, 48, 50, 50, 48, 45][b]; for (const [i, v, u] of [[0, .42, 0], [3, .28, 0], [6, .32, 0], [8, .36, 0], [11, .28, 3], [14, .3, -2]]) add('_bas', b * 16 + i, v, n + u);
    }
    const A = [[50, 0, 50, 53, 55, 0, 53, 50], [57, 0, 55, 53, 55, 0, 0, 0], [50, 0, 50, 53, 55, 0, 57, 0], [60, 0, 57, 55, 57, 0, 0, 0]], B = [[62, 0, 0, 60, 57, 0, 55, 0], [57, 0, 60, 0, 62, 0, 0, 0], [65, 0, 0, 62, 60, 0, 57, 0], [55, 0, 53, 0, 50, 0, 0, 0]];
    tune(add, [...A, ...A, ...B, ...A], '_hrn', .5, 0, -.2); tune(add, [[], [], [], [], ...A, ...B, [], [], [], []], '_mar', .55, 12, .3);
  } }
};
// 循環用的小腳步
FX._t = { d: .03, n: 5, sr: 24000, f: k => { k.hiss(0, k.r(.006, .012), .9, k.lg(2200, 4200), { q: 2.4 }); k.tone(0, k.lg(900, 1500), .012, .25, { a: .001 }); } };
FX._u = { d: .06, n: 4, sr: 24000, f: k => k.wood(0, k.r(600, 760), .5, .032) };
const LOOPS = ['hornet', 'wings', 'ants', 'centipede'], has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// ---------- 預先算好 ----------
// 編號：單發用名稱，循環前面加 ~（大黃蜂、螞蟻、蜈蚣兩種都有）
const bank = {}, made = {};
const offline = (ch, sec, sr) => { try { return new OAC(ch, Math.ceil(sec * sr), sr); } catch { return new OAC(ch, Math.ceil(sec * 44100), 44100); } };
const render = c => new Promise((ok, no) => { c.oncomplete = e => ok(e.renderedBuffer); quiet(c.startRendering()); setTimeout(no, 30000); });
const pause = ms => new Promise(r => setTimeout(r, ms));
async function bakeFx(name) {                                                     // 32kHz 對手機喇叭綽綽有餘，也省記憶體
  const F = FX[name], set = [];
  for (let i = 0; i < F.n; i++) { const c = offline(F.st ? 2 : 1, F.d, F.sr || 32000); F.f(kit(c, c.destination, seedOf(name) + i * 977), i); set.push(await render(c)); bank[name] = set; if (i < F.n - 1) await pause(4); }
}
function lay(buf, n, src, at, vol, rate, pan) {                                    // 把單音疊進循環，超過結尾就繞回開頭
  const s = src.getChannelData(0), st = rate * src.sampleRate / buf.sampleRate, m = Math.floor((s.length - 2) / st), l = buf.getChannelData(0), r = buf.getChannelData(1), a = vol * Math.cos((pan + 1) * Math.PI / 4), b = vol * Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0, j = Math.round(at * buf.sampleRate) % n; i < m; i++) { const x = i * st, q = x | 0, v = s[q] + (s[q + 1] - s[q]) * (x - q); l[j] += v * a; r[j] += v * b; if (++j >= n) j = 0; }
}
async function bakeBed(name) {
  const B = BEDS[name], c = offline(2, B.f ? B.L + X : .1, 24000), sr = c.sampleRate, n = Math.round(B.L * sr); let buf;
  if (B.f) { B.f(kit(c, c.destination, seedOf(name))); buf = await render(c); for (let h = 0; h < 2; h++) { const d = buf.getChannelData(h); for (let i = n; i < d.length; i++) d[i - n] += d[i]; } }
  else buf = c.createBuffer(2, n, sr);
  if (B.seq) {
    for (const u of B.use) await need(u);
    const r = seeded(seedOf(name) + 5), list = [], q = B.bpm ? 15 / B.bpm : 1;
    B.seq((inst, at, vol, m, pan = 0, rate = 1) => list.push([inst, at * q + (B.bpm ? r() * .007 : 0), vol * (B.bpm ? .86 + .28 * r() : 1), m ? hz(m) / (inst === '_hrn' || inst === '_bas' ? 147 : 440) : rate * (B.bpm ? .985 + .03 * r() : 1), pan]), r);
    for (let i = 0; i < list.length; i++) { const [inst, at, vol, rate, pan] = list[i], set = bank[inst]; if (set) lay(buf, n, set[i % set.length], at, vol, rate, pan); if (i % 60 === 59) await pause(4); }
  }
  B.end = n / sr; bank['~' + name] = [buf];
}
const need = id => made[id] || (made[id] = (OAC ? (id[0] === '~' ? bakeBed(id.slice(1)) : bakeFx(id)) : Promise.reject()).catch(() => { delete made[id]; }));   // 失敗了下次再試
let baking = false;
async function bakeAll() {                                                        // 常用的先做；靜音時不做白工
  if (baking || !OAC) return; baking = true;
  try { for (const n of [...KINDS, '~forest', '~cave', '_b0', '_b1', '_b2', '_b3', '_b4', '_crumb', '_cic', '~battle', '~boss', ...LOOPS.map(l => '~' + l)]) { if (muted) break; if (!bank[n]) { await need(n); await pause(10); } } } catch { /* 沒算成就現場合成 */ }
  baking = false;
}

// ---------- 輸出鏈：總音量 → 溫和壓縮 → 軟限幅，疊再多下也不會破音 ----------
function impulse(c) {                                                             // 樹林的殘響：幾棵樹幹的早期反射，加上很快散掉的葉子
  const sr = c.sampleRate, n = sr * .75 | 0, b = c.createBuffer(2, n, sr), r = seeded(31);
  for (let h = 0; h < 2; h++) {
    const d = b.getChannelData(h); let y = 0;
    for (let i = sr * .011 | 0; i < n; i++) { const t = i / sr; y += (r() * 2 - 1 - y) * (.6 * Math.exp(-t * 4) + .08); d[i] = y * Math.exp(-t / .12) * Math.min(1, (n - i) / (sr * .05)) * .5; }
    for (let i = 0; i < 9; i++) { const t = .007 + .064 * (i + r()) / 9; d[t * sr | 0] += (r() > .5 ? .8 : -.8) * Math.exp(-t * 24); }
  }
  return b;
}
function rig(c) {
  const g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }, clip = c.createWaveShaper(), q = new Float32Array(1025), comp = c.createDynamicsCompressor(), rev = c.createConvolver();
  for (let i = 0; i < 1025; i++) { const x = (i / 512 - 1) * 2, a = Math.abs(x); q[i] = Math.sign(x) * (a < .6 ? a : .6 + .35 * Math.tanh((a - .6) / .35)); }
  clip.curve = q; clip.connect(c.destination); comp.threshold.value = -10; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .012; comp.release.value = .18;
  comp.connect(g(.5 * .62, clip));                                                // .5 配合限幅曲線的輸入範圍，.62 抵消壓縮器自動補的音量
  const master = g(1, comp), fx = g(1, master), bed = g(1, master); rev.buffer = impulse(c); rev.connect(g(1, master));
  const send = g(1, rev); send.channelCount = 1; send.channelCountMode = 'explicit';   // 單聲道進、立體聲出，省一半運算
  return { c, master, fx, bed, send, live: [] };
}

// ---------- 單發 ----------
const MAX = 24;
function drop(r, v) { const t = r.c.currentTime, i = r.live.indexOf(v); if (i >= 0) r.live.splice(i, 1); v.g.gain.setTargetAtTime(0, t, .008); try { v.s && v.s.stop(t + .05); } catch { /* 已經停了 */ } setTimeout(v.free, 90); }
function voice(r, name, o, t, to) {
  const c = r.c, F = FX[name], pw = Number.isFinite(o.power) ? clamp(o.power, 0, 1.5) : 1, set = bank[name]; if (!pw) return;
  while (r.live.length >= MAX) drop(r, r.live[0]);
  const g = c.createGain(), p = panner(c, clamp(+o.pan || 0, -1, 1)), w = F.wet ? c.createGain() : null, at = t + clamp(+o.delay || 0, 0, 30), v = { s: null, g };
  g.gain.value = F.v * pw ** .7 * (F.tune ? 1 : rr(.86, 1.06)) * (o.vol || 1); g.connect(p); p.connect(to || r.fx); if (w) { w.gain.value = F.wet * (o.wet || 1); g.connect(w); w.connect(r.send); }
  v.free = () => { const i = r.live.indexOf(v); if (i >= 0) r.live.splice(i, 1); for (const n of [v.s, g, p, w]) if (n) try { n.disconnect(); } catch { /* 已經拆了 */ } };
  if (set) { const s = v.s = c.createBufferSource(); s.buffer = pick(set); s.playbackRate.value = (o.rate || 1) * (F.tune ? 1 : rr(.955, 1.05) * (1.1 - .1 * pw)); s.connect(g); s.onended = v.free; s.start(at); }
  else { F.f(kit(c, g, Math.random() * 1e9 | 0, at), Math.random() * F.n | 0); setTimeout(v.free, (at - c.currentTime + F.d + .3) * 1000); need(name); }   // 還沒算好就現場合成
  if (F.duck) { const q = r.bed.gain; q.setTargetAtTime(1 - F.duck * Math.min(1, pw), at, .02); q.setTargetAtTime(1, at + F.d * (F.tune ? .75 : .3), .3); }
  r.live.push(v);
}

// ---------- 解鎖、靜音、切到背景 ----------
let ctx = null, out = null, muted = false, armed = false, touched = -1e9, offT = 0, birdT = 0;
const waiting = [], goal = {}, run = {}, asked = {}, EV = ['pointerdown', 'touchend', 'click', 'keydown'];
const gesture = () => { const u = root.navigator.userActivation; return (u && u.isActive) || performance.now() - touched < 900; };
const onTouch = () => { touched = performance.now(); const u = root.navigator.userActivation; if (ctx || !u || u.isActive) wake(); };   // 手指剛碰到還不算手勢，放開才算
function arm() { if (armed) return; armed = true; for (const e of EV) root.addEventListener(e, onTouch, { passive: true, capture: true }); }
function disarm() { if (!armed) return; armed = false; for (const e of EV) root.removeEventListener(e, onTouch, { capture: true }); }
function wake() {                                                                 // 瀏覽器規定要在手勢裡才能出聲
  if (!AC || muted || doc.hidden) return;
  try {
    if (!ctx) {
      ctx = new AC(); out = rig(ctx); ctx.onstatechange = onState;
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);   // 舊款 iPhone 要真的播一次才算解鎖
    }
    if (ctx.state !== 'running') quiet(ctx.resume());                             // 包含 iPhone 來電後的 interrupted
    onState();
  } catch { /* 沒聲音也能玩 */ }
  bakeAll();
}
function onState() {
  if (ctx.state !== 'running') { if (!doc.hidden) arm(); return; }                 // 被系統打斷：等下一次觸碰再接回來
  if (muted) return; disarm();
  const n = performance.now(); for (const [t, k, o] of waiting.splice(0)) if (n - t < 600) snd(k, o); sync();
}
if (doc) try {
  arm();
  const vis = () => { if (ctx) { if (doc.hidden || muted) quiet(ctx.suspend()); else wake(); } };
  doc.addEventListener('visibilitychange', vis); for (const e of ['pageshow', 'focus']) root.addEventListener(e, vis);
  setTimeout(bakeAll, 700);
} catch { /* 沒聲音也能玩 */ }

export function setMuted(on) {
  try {
    if (!!on === muted || !doc) return; muted = !!on; clearTimeout(offT);
    if (muted) { clearTimeout(birdT); birdT = 0; waiting.length = 0; arm(); if (out) { out.master.gain.setTargetAtTime(0, ctx.currentTime, .05); offT = setTimeout(() => { if (muted) quiet(ctx.suspend()); }, 400); } }
    else { if (out) out.master.gain.setTargetAtTime(1, ctx.currentTime, .08); if (ctx || gesture()) wake(); bakeAll(); }
  } catch { /* 沒聲音也能玩 */ }
}
export function snd(kind, o = {}) {
  try {
    if (muted || !AC || typeof kind !== 'string' || kind[0] === '_' || !has(FX, kind) || doc.hidden) return;
    if (!ctx || ctx.state !== 'running') { waiting.push([performance.now(), kind, o]); if (waiting.length > 6) waiting.shift(); if (ctx || gesture()) wake(); return; }
    voice(out, kind, o || {}, ctx.currentTime);
  } catch { /* 沒聲音也能玩 */ }
}

// ---------- 背景、音樂、翅膀：先記住想要什麼，解鎖後再對齊 ----------
function track(r, n, v, t, tc) {
  const c = r.c, B = BEDS[n], s = c.createBufferSource(), g = c.createGain(), lp = LOOPS.includes(n);
  s.buffer = bank['~' + n][0]; s.loop = true; s.loopStart = 0; s.loopEnd = B.end; if (lp) s.playbackRate.value = .92 + .1 * v; g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(v * B.v, t, tc);
  s.connect(g); g.connect(lp ? r.fx : r.bed); s.onended = () => { s.disconnect(); g.disconnect(); }; s.start(t, B.bpm ? 0 : Math.random() * B.L * .9); return { s, g, v, lp };
}
function sync() {
  if (!out || muted || ctx.state !== 'running') return; const t = ctx.currentTime;
  for (const n in BEDS) {
    const B = BEDS[n], v = goal[n] || 0, r = run[n];
    if (v && !r) { if (bank['~' + n]) run[n] = track(out, n, v, t, B.tc); else if (!asked[n]) { asked[n] = 1; need('~' + n).then(() => { asked[n] = 0; if (bank['~' + n]) sync(); }); } }
    else if (r && r.v !== v) { r.v = v; r.g.gain.setTargetAtTime(v * B.v, t, B.tc); if (r.lp) r.s.playbackRate.setTargetAtTime(.92 + .1 * v, t, .2); if (!v) { r.s.stop(t + B.tc * 7); delete run[n]; } }
  }
  birds();
}
function birds() {                                                                // 鳥叫、蟬聲、土粒：時間和方向都隨機，不會聽膩
  if (birdT || !(goal.forest || goal.cave)) return;
  birdT = setTimeout(() => {
    birdT = 0; if (muted || doc.hidden || ctx.state !== 'running') return;
    try {
      const t = ctx.currentTime, pan = rr(-.9, .9);
      if (goal.forest) { if (bank._cic && Math.random() < .09) voice(out, '_cic', { pan: pan * .6, vol: rr(.6, 1) }, t, out.bed); else { const b = '_b' + (Math.random() * 5 | 0), rate = rr(.92, 1.1), vol = rr(.35, 1); voice(out, b, { pan, vol, rate }, t, out.bed); if (Math.random() < .3) voice(out, b, { pan: -pan * .8, vol: vol * .5, rate: rate * rr(.95, 1.05), delay: rr(1.6, 2.6) }, t, out.bed); } }
      else voice(out, '_crumb', { pan, vol: rr(.4, 1) }, t, out.bed);
    } catch { /* 少一聲鳥叫沒關係 */ }
    birds();
  }, goal.forest ? rr(1500, 6500) : rr(4000, 12000));
}
const choose = (set, name) => { try { if (name && !set.includes(name)) return; for (const n of set) goal[n] = n === name ? 1 : 0; sync(); } catch { /* 沒聲音也能玩 */ } };
export function ambience(name) { choose(['forest', 'cave'], name); }
export function music(name) { choose(['battle', 'boss'], name); }
export function loop(name, level = 0) {
  try {
    if (!LOOPS.includes(name)) return; const v = +level > .01 ? Math.min(1, +level) : 0, w = goal[name] || 0;
    if (v === w || (v && w && Math.abs(v - w) < .03)) return; goal[name] = v; sync();       // 每一格畫面都呼叫也沒關係
  } catch { /* 沒聲音也能玩 */ }
}
// 測試用：把任何一個聲音走完整條輸出鏈，離線算成 AudioBuffer
export const _render = Object.assign(async (id, o = {}) => {
  await need(id); const c = offline(2, o.sec || (id[0] === '~' ? 10 : FX[id].d + .7), 44100), r = rig(c);
  id[0] === '~' ? track(r, id.slice(1), o.level || 1, 0, .001) : voice(r, id, o, .02); return render(c);
}, { need, bank, FX, BEDS, stat: () => ({ state: ctx && ctx.state, live: out ? out.live.length : 0, run: Object.keys(run), muted, armed, baked: Object.keys(bank).length }) });
