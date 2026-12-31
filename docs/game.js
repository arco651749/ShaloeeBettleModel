import * as THREE from './vendor/three.module.min.js';
import { poseBeetle } from './beetles.js';
import { poseFoe } from './foes.js';
import { S, tweens, anim, wait, beetle, foeOf, bare, model, put, place, burst, look, size, run } from './stage.js';
import { DEMO, MOVES, STAGES, ORDER, BEETLES, FOES, WAVES, QUIZ } from './data.js';

const $ = s => document.querySelector(s), ui = $('#ui');
const gl = $('#gl'), pick = a => a[Math.random() * a.length | 0];

// ---------- 存檔（只存在玩家自己的手機） ----------
const KEY = 'pupaepop-v1';
let save = { own: {}, active: null, wins: 0, wave: 0, saved: 0, cards: [], seen: [], mute: false };
try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* 無痕模式就不存 */ }
if (!save.own || typeof save.own !== 'object') save.own = {};             // 壞掉或舊版的存檔也要能開
for (const k in save.own) if (!Object.hasOwn(BEETLES, k)) delete save.own[k];
if (!Object.hasOwn(save.own, save.active)) save.active = Object.keys(save.own)[0] || null;
if (!Array.isArray(save.cards)) save.cards = [];
if (!Array.isArray(save.seen)) save.seen = [];
for (const k in save.own) if (!save.seen.includes(k)) save.seen.push(k);
if (!Number.isInteger(save.wave) || !WAVES[save.wave]) save.wave = 0;
save.wins = +save.wins || 0; save.saved = +save.saved || 0;
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 同上 */ } };
const fullSet = () => ORDER.every(s => save.cards.includes(s));

// ---------- 音效 ----------
let ac;
function snd(kind) {
  if (save.mute) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume();
    const t = ac.currentTime, tone = (f, f2, d, type = 'triangle', v = .18, at = 0) => {
      const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
      o.frequency.setValueAtTime(f, t + at); o.frequency.exponentialRampToValueAtTime(f2, t + at + d);
      g.gain.setValueAtTime(v, t + at); g.gain.exponentialRampToValueAtTime(.001, t + at + d);
      o.connect(g).connect(ac.destination); o.start(t + at); o.stop(t + at + d);
    };
    if (kind === 'tap') tone(420, 620, .09);
    if (kind === 'hit') { tone(170, 45, .3, 'square', .16); tone(900, 120, .08, 'sawtooth', .1); }
    if (kind === 'evo') [262, 330, 392, 523, 659, 784].forEach((f, i) => tone(f, f, .35, 'triangle', .13, i * .09));
    if (kind === 'win') [523, 523, 659, 784, 1047].forEach((f, i) => tone(f, f, .3, 'triangle', .15, i * .13));
    if (kind === 'lose') [392, 330, 262].forEach((f, i) => tone(f, f * .96, .35, 'triangle', .13, i * .2));
    if (kind === 'ok') [660, 880].forEach((f, i) => tone(f, f, .2, 'triangle', .15, i * .1));
    if (kind === 'no') tone(220, 160, .3);
  } catch { /* 沒聲音也能玩 */ }
}
const muteBtn = $('#mute');
const drawMute = () => { muteBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#3d2114" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="#3d2114"/>${save.mute ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M17 8.5a5 5 0 010 7M19.5 6a9 9 0 010 12"/>'}</svg>`; };
muteBtn.onclick = () => { save.mute = !save.mute; store(); drawMute(); snd('tap'); };
drawMute();

let quiet = 0;                                                             // 換畫面後短暫不收點擊，避免連點誤觸
const html = (s, hide) => { quiet = performance.now() + 350; ui.innerHTML = s; gl.style.visibility = hide ? 'hidden' : ''; };
const on = (s, f) => ui.querySelectorAll(s).forEach(b => { b.onclick = () => { if (performance.now() < quiet) return; snd('tap'); f(b.dataset.v, b); }; });
const flash = async () => { const f = $('#flash'); await anim(.18, t => { f.style.opacity = t; }); return () => anim(.7, t => { f.style.opacity = 1 - t; }); };

// 展示台上的單隻甲蟲
function pedestal(id, dark) {
  place('log'); const foe = FOES[id], b = foe ? foeOf(id) : beetle(id), h = new THREE.Group(), off = foe ? foe.mid || 0 : (2 - BEETLES[id].reach - 1) * .5;
  b.position.set(0, 0, off); b.rotation.set(0, 0, 0); h.add(b); h.rotation.y = .65; put(h);
  look({ w: foe ? 5.1 * (foe.zoom || foe.big || 1) : BEETLES[id].reach + 2.1, h: 3.3 * (foe?.big || 1), e: .42, a: 0, ty: .55, free: true });
  if (!foe) b.userData.mEly.emissiveIntensity = 0;
  b.traverse(o => { if (o.isMesh) { o.userData.m ||= o.material; o.material = dark ? shade : o.userData.m; } });
  S.tick = dt => { h.rotation.y = .65 + Math.sin(S.clock * .35) * .9; (foe ? poseFoe : poseBeetle)(b, S.clock); };
  return b;
}
const shade = new THREE.MeshBasicMaterial({ color: '#0d0f08' });

// ---------- 畫面：首頁 ----------
const trail = () => `<div class="trail" aria-label="關卡進度">${WAVES.map((w, i) => `<span class="${i < save.wave ? 'done' : i === save.wave ? 'now' : ''}">${FOES[w].name}</span>`).join('')}</div>`;
function home() {
  if (!save.active) return start();
  const b = BEETLES[save.active], st = STAGES[save.own[save.active]] || STAGES.adult; pedestal(save.active);
  const ids = Object.keys(save.own); setTimeout(() => prebuild([() => foeOf(WAVES[save.wave]), ...ids.map(i => () => beetle(i))]), 900);
  html(`<div></div><section class="panel">
    <div><h1>${b.name}</h1><span class="latin">${b.latin}</span></div>
    <div class="row"><span class="perk" style="flex:none">${fullSet() ? '全套進化：體力與三招都加強' : st.name + '卡：' + st.perk}</span></div>
    ${ids.length > 1 ? `<div class="pick">${ids.map(i => `<button data-v="${i}" class="${i === save.active ? 'on' : ''}">${BEETLES[i].name}</button>`).join('')}</div>` : ''}
    ${trail()}<button class="go" id="fight">${save.wave ? `守護樹液，迎戰${FOES[WAVES[save.wave]].name}` : '守護樹液，出發！'}</button>
    <div class="row"><button class="alt" id="dex">昆蟲圖鑑</button><button class="alt" id="cards">進化小卡 ${save.cards.length}/4</button></div></section>`);
  on('.pick button', v => { save.active = v; store(); home(); });
  on('#fight', battle); on('#dex', () => dex(save.active)); on('#cards', start);
}
function start() {
  S.tick = () => {};
  html(`<section class="start"><img class="masc" src="img/mascot.webp" alt="蛹蛹冰棒社吉祥物"><img class="logo" src="img/logo.webp" alt="PUPAE POP 蛹蛹冰棒社">
    <h1>長大後變身，保護家園！</h1>
    <p>${DEMO ? '蛹蛹會變成真正的甲蟲，守護森林的樹液。試玩版：點一張卡片，就等於掃了它的 QR Code' : '用手機相機掃描小卡上的 QR Code，蛹蛹就會變成真正的甲蟲'}</p>
    <div class="cards">${ORDER.map(s => `<button data-v="${s}" aria-label="${STAGES[s].name}卡" ${DEMO ? '' : 'disabled'}><img src="img/card-${s}.webp" alt="" style="${DEMO || save.cards.includes(s) ? '' : 'opacity:.35'}"></button>`).join('')}</div>
    ${fullSet() ? '<p><b>四張集滿了！全套進化加成已啟動</b></p>' : '<p>集滿四張，體力和三招都會加強</p>'}
    ${save.active ? '<button class="alt" id="back">回到我的甲蟲</button>' : ''}</section>`, true);
  on('.cards button', summon); on('#back', home);
}

// ---------- 掃卡 → 進化 ----------
// 一次在空檔建一個模型，避免變身時畫面頓住
const prebuild = jobs => { const f = jobs.shift(); if (f) setTimeout(() => { f(); prebuild(jobs); }, 60); };
function summon(stage) {
  tweens.clear(); $('#flash').style.opacity = 0;                           // 對戰中掃到新卡：停掉原本的流程
  const pool = Object.keys(BEETLES), fresh = pool.filter(i => !save.own[i]), id = pick(fresh.length ? fresh : pool);       // 沒有的主角優先出現
  setTimeout(() => prebuild([...ORDER.slice(ORDER.indexOf(stage), 3).map(k => () => model(k, id)), () => beetle(id)]), 800);
  html(`<section class="summon"><button aria-label="召喚"><img src="img/card-${stage}.webp" alt="${STAGES[stage].name}卡"></button><p>點卡片，召喚牠！</p></section>`, true);
  on('.summon button', async () => {
    ui.querySelector('.summon button').disabled = true;
    ui.querySelector('.summon').classList.add('spin'); snd('evo'); await wait(.95);
    const off = await flash(); if (!save.cards.includes(stage)) save.cards.push(stage); store();
    if (stage === 'adult') reveal(id, stage); else evolve(stage, id, stage);
    off();
  });
}
const OFF = { larva: -.35, prepupa: -.75, pupa: 0 };
function evolve(now, id, card) {
  const s = STAGES[now], o = model(now, id); let n = 0, kick = 0; place('cave');
  o.position.set(OFF[now], now === 'pupa' ? .12 : 0, .1); o.rotation.set(0, now === 'pupa' ? .25 : -1.15, 0); put(o);
  look({ w: 3.5, h: 3.9, e: .1, a: 0, ty: 0, free: true });
  S.tick = dt => {
    kick *= .93; const w = Math.sin(S.clock * 16) * kick;
    if (now === 'pupa') { o.userData.ab.rotation.z = w * .22; o.userData.ab.rotation.x = Math.sin(S.clock * 1.5) * .03 + Math.abs(w) * .12; o.userData.mats.forEach(m => { m.emissiveIntensity = .15 + n * .09 + kick * .12; }); }
    else { o.rotation.z = w * .1; o.rotation.x = w * .07; }
    o.scale.setScalar((now === 'larva' ? .92 + n * .05 : 1) * (1 + Math.sin(S.clock * 2.4) * .008));
  };
  html(`<div class="steps">${ORDER.map(k => `<span class="${k === now ? 'on' : ''}">${k === 'adult' ? '成蟲' : STAGES[k].name}</span>`).join('')}</div>
    <button class="tap" aria-label="${s.act}"></button>
    <section class="panel"><h2>${s.act}</h2><div class="meter"><i style="width:0"></i></div><p>${s.fact}</p></section>`);
  on('.tap', async () => {
    if (n >= 4) return; n++; kick = 1; burst(0, -1.4, .6); ui.querySelector('.meter i').style.width = n * 25 + '%';
    if (n < 4) return; await wait(.6); snd('evo'); const off = await flash(), nx = ORDER[ORDER.indexOf(now) + 1];
    nx === 'adult' ? reveal(id, card) : evolve(nx, id, card); off();
  });
}
async function reveal(id, card) {
  const b = BEETLES[id], had = save.own[id]; save.own[id] = card; save.active = id; if (!save.seen.includes(id)) save.seen.push(id); store();
  const m = pedestal(id), u = m.userData; look({ w: 4.3, h: 3.9, e: .55, ty: .75 }); let open = 0;
  S.tick = () => { m.parent.rotation.y = .65 + Math.sin(S.clock * .5) * .6; poseBeetle(m, S.clock, { open }); };
  html(`<div></div><section class="panel"><h2>羽化了！翅鞘還是乳白色的</h2><p>${STAGES.adult.fact}</p></section>`);
  u.mEly.emissiveIntensity = .85;
  await wait(1.3); await anim(2.6, t => { u.mEly.emissiveIntensity = .85 * (1 - t) ** 1.5; });
  snd('win'); await anim(.5, t => { open = t; });
  html(`<figure class="before"><img src="img/card-${card}.webp" alt="${STAGES[card].name}卡"><figcaption>小卡裡的牠，變成真甲蟲了！</figcaption></figure><section class="panel"><div><h1>${b.name}</h1><span class="latin">${b.latin}，${b.home}</span></div>
    <p>${had ? '又遇到牠了！這次換上新的卡片加成。' : b.facts[0]}</p><span class="perk">${STAGES[card].name}卡：${STAGES[card].perk}</span><button class="go" id="ok">帶牠出發</button></section>`);
  on('#ok', home); await wait(1.3); await anim(.5, t => { open = 1 - t; });
}

// ---------- 對戰 ----------
const ICON = {
  ram: '<svg viewBox="0 0 46 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h12M2 20h14M4 28h12M22 20h20M33 10l10 10-10 10"/></svg>',
  lift: '<svg viewBox="0 0 46 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 34h14C30 34 33 22 33 7M23 16L33 6l10 10"/></svg>',
  hold: '<svg viewBox="0 0 46 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 36h42M12 36V22L6 12M34 36V22l6-10M23 36V6M12 22h22"/></svg>',
};
async function battle() {
  const foeId = WAVES[save.wave], B = FOES[foeId], all = fullSet(), lap = save.saved;      // 每守住一輪，下一輪更強
  const team = [save.active, ...Object.keys(save.own).filter(i => i !== save.active).sort(() => Math.random() - .5)].slice(0, 3);   // 一場最多三隻，倒下由隊友接力
  const max = { foe: Math.round(B.hp * (1 + (team.length - 1) * .4) + lap * 12) }, hp = { ...max };
  const honest = Math.max(.45, [.85, .75, .65, .5][save.wave] - lap * .05), force = .9 * (1 + .4 * (team.length - 1));   // 越後面假動作越多；隊友越多，對手也越強
  let boost = 1, round = 0, A, me, pow;
  if (!save.seen.includes(foeId)) { save.seen.push(foeId); store(); }

  place('log'); const g = new THREE.Group(), fb = bare(foeOf(foeId)); fb.rotation.set(0, -Math.PI / 2, 0); g.add(fb);
  const foe = { g, b: fb, dir: -1, x: B.reach + .4, p: {} };
  html(`<div class="hud"><div><span id="mename"></span><b><i></i></b></div><div>${B.name}<b><i></i></b></div></div><div id="say"></div><section class="panel"><p class="tell"></p><div class="moves"></div><button class="quit" id="quit">先離開，下次再戰</button></section>`);
  on('#quit', () => { tweens.clear(); home(); });
  const bars = ui.querySelectorAll('.hud b'), say = $('#say'), tell = ui.querySelector('.tell'), mv = ui.querySelector('.moves');
  const draw = () => ['me', 'foe'].forEach((k, i) => { bars[i].firstElementChild.style.width = Math.max(0, hp[k] / max[k] * 100) + '%'; bars[i].classList.toggle('low', hp[k] / max[k] < .35); });
  const shout = (a, b = '') => { say.innerHTML = a ? `<div class="shout">${a}${b ? `<small>${b}</small>` : ''}</div>` : ''; };
  function enter(id) {
    A = BEETLES[id]; const st = STAGES[save.own[id]] || STAGES.adult, b = bare(beetle(id)), h = new THREE.Group(); b.rotation.set(0, Math.PI / 2, 0); b.userData.mEly.emissiveIntensity = 0; h.add(b);
    hp.me = max.me = A.hp + (all ? 15 : st.hp || 0); pow = m => A.pow[m] + (all || st.move === m ? 6 : 0);
    me = { g: h, b, dir: 1, x: -A.reach - .4, p: {} }; h.position.x = me.x * 1.8; put(h, g);
    const best = Math.max(pow('ram'), pow('lift'), pow('hold')); $('#mename').textContent = A.name;
    mv.innerHTML = Object.entries(MOVES).map(([k, m]) => `<button data-v="${k}" style="background:${m.color}" class="${pow(k) === best ? 'fav' : ''}">${ICON[k]}${m.name}<small>贏${MOVES[m.beats].name}</small>${pow(k) === best ? '<em>拿手</em>' : ''}</button>`).join(''); draw();
  }
  const rest = d => { const s = [me, foe].map(f => ({ f, x: f.g.position.x, y: f.g.position.y, r: f.g.rotation.z, z: f.g.position.z })); return anim(d, t => s.forEach(({ f, x, y, r, z }) => { const e = t * t * (3 - 2 * t); f.g.position.set(x + (f.x - x) * e, y * (1 - e), z * (1 - e)); f.g.rotation.z = r * (1 - e); f.p.walk = t < 1 && Math.abs(f.x - x) > .05 ? 1 : 0; f.p.crouch = f.p.nod = 0; })); };
  const fall = async (L, w) => { const x0 = L.g.position.x, y0 = L.g.position.y, r0 = L.g.rotation.z; w.p.crouch = w.p.nod = 0; await anim(1.1, t => { L.g.position.set(x0 - L.dir * t * 3, y0 + Math.sin(t * 2.4) * 2 - t * t * 5, t * 2.5); L.g.rotation.z = r0 + L.dir * t * 7; }); L.g.visible = false; };

  g.visible = true; g.position.x = foe.x * 1.9; mv.inert = true; enter(team.shift());
  const aim = () => { const wide = innerWidth > innerHeight * .9; look({ w: wide ? 11 : 6.8, h: wide ? 3.6 * (B.big || 1) : 4.1, e: .42, a: wide ? -.2 : -1.2, ty: wide && B.big ? .95 : .7, free: false }); };
  aim(); S.reaim = aim;
  if (globalThis.__test) __test.st = () => ({ me, foe, hp, max, honest });
  S.tick = () => { poseBeetle(me.b, S.clock, me.p); poseFoe(fb, S.clock + 1, foe.p); };
  shout(B.boss ? '魔王出現！' : '保護家園！', B.intro); tell.textContent = '看對手的動作，選能贏牠的招式'; await rest(1.2); await wait(1);
  while (true) {
    if (++round === 3) { boost = await quiz(hp, max); draw(); await wait(.4); }
    const keys = Object.keys(B.pow), fm = pick([...keys, keys.reduce((a, b) => B.pow[a] >= B.pow[b] ? a : b)]), hint = Math.random() < honest ? fm : pick(keys);
    foe.p.crouch = hint === 'ram' ? .2 : hint === 'lift' ? 1 : .7; foe.p.nod = hint === 'ram' ? .3 : 0;
    shout(''); tell.textContent = pick(B.tell[hint]); mv.inert = false;
    const mm = await new Promise(r => on('.moves button', r)); mv.inert = true;
    tell.textContent = `你${MOVES[mm].name}，對手${MOVES[fm].name}`;
    const res = mm === fm ? 0 : MOVES[mm].beats === fm ? 1 : -1;
    await clash(mm, fm, res);
    if (res === 0) { hp.me -= 5; hp.foe = Math.max(1, hp.foe - 5); shout('平手！', '兩邊用了一樣的招式'); }
    else if (res > 0) { const d = Math.round(pow(mm) * boost); hp.foe -= d; shout(`${MOVES[mm].name}成功！`, `${MOVES[mm].why}　-${d}`); boost = 1; }
    else { const d = Math.round(B.pow[fm] * force); hp.me -= d; shout('被反制了！', `${MOVES[fm].why}　-${d}`); }
    draw(); await wait(1.25);
    if (hp.foe <= 0) break;
    if (hp.me <= 0) { if (!team.length) break; snd('lose'); await fall(me, foe); const n = team.shift(); enter(n); shout('隊友接力！', `${A.name}上場`); snd('ok'); await rest(1); await wait(.6); continue; }
    await rest(.6);
  }
  const won = hp.foe <= 0; shout(won ? '守住了！' : '樹液被搶走了…'); snd(won ? 'win' : 'lose');
  await fall(won ? foe : me, won ? me : foe);
  const w = won ? me : foe, wx = w.g.position.x; await anim(.6, t => { w.g.position.x = wx * (1 - t) - (won ? t * .5 : 0); w.p.open = t; });
  let last4 = false; if (won) { save.wins++; save.wave++; if (save.wave >= WAVES.length) { save.wave = 0; save.saved++; last4 = true; } store(); }
  html(`<div></div><section class="panel"><h1>${last4 ? '家園守住了！' : won ? '守護成功！' : '差一點！'}</h1>${last4 ? `<p>四種對手都擋下來了，這是你第 ${save.saved} 次守住森林。下一輪對手會更強！</p>` : trail()}
    <p><b>${B.name}其實不是壞蛋：</b>${pick(B.facts)}</p>
    <button class="go" id="again">${last4 ? '挑戰下一輪' : won ? `下一關：${FOES[WAVES[save.wave]].name}` : '再試一次'}</button><div class="row"><button class="alt" id="see">看牠的圖鑑</button><button class="alt" id="hm">回首頁</button></div></section>`);
  on('#again', battle); on('#see', () => dex(foeId)); on('#hm', home);

  async function clash(mm, fm, res) {
    const at = f => (f === me ? -1 : 1) * ((f === me ? A : B).reach * .82), go = (f, m) => { f.p.walk = m === 'hold' ? 0 : 1; f.p.crouch = m === 'hold' ? 1 : m === 'lift' ? .9 : .3; f.p.nod = 0; };
    go(me, mm); go(foe, fm); const s = [me.g.position.x, foe.g.position.x];
    await anim(.32, t => { me.g.position.x = s[0] + (at(me) - s[0]) * t * t; foe.g.position.x = s[1] + (at(foe) - s[1]) * t * t; });
    snd('hit'); S.shake = .35; burst(0, .7); me.p.walk = foe.p.walk = 0;
    if (!res) { await anim(.5, t => { const j = Math.sin(t * 40) * .06; me.g.position.x = at(me) + j; foe.g.position.x = at(foe) + j; }); return; }
    const w = res > 0 ? me : foe, l = res > 0 ? foe : me, m = res > 0 ? mm : fm, d = w.dir, wx = w.g.position.x, lx = l.g.position.x;
    if (m === 'lift') {
      await anim(.22, t => { w.p.nod = -.5 * t; }); snd('hit');
      await anim(.75, t => { w.p.crouch = 0; w.p.nod = Math.min(1.3, t * 6) * (1 - t * .5); l.g.position.x = lx + d * t * 1.5; l.g.position.y = Math.sin(t * Math.PI) * 2.1; l.g.rotation.z = -d * t * Math.PI * 2; });
      l.g.rotation.z = 0; S.shake = .3; burst(l.g.position.x, .3);
    } else {
      if (m === 'hold') { await anim(.35, t => { l.g.position.x = lx + Math.sin(t * 30) * .05; }); snd('hit'); S.shake = .3; burst(0, .7); }
      await anim(.5, t => { const e = 1 - (1 - t) ** 3; w.p.crouch = .3; w.p.walk = 1; w.g.position.x = wx + d * e * .8; l.g.position.x = lx + d * e * 1.9; l.g.rotation.z = -d * Math.sin(t * Math.PI) * .45; l.g.position.y = Math.sin(t * Math.PI) * .3; });
    }
    w.p.walk = 0;
  }
}
// 樹液補給站：答對回血，下一次成功攻擊 1.5 倍；答錯不扣分，只看解說
let bag = [];
function quiz(hp, max) {
  if (!bag.length) bag = [...QUIZ].sort(() => Math.random() - .5);
  const q = bag.pop(), old = ui.querySelector('.panel'), p = document.createElement('section'); p.className = 'panel'; old.style.display = 'none'; $('#say').innerHTML = '';
  p.innerHTML = `<p class="perk">樹液補給站：答對可以補體力</p><h2>${q.q}</h2><div class="opts">${[...q.a].sort(() => Math.random() - .5).map(a => `<button data-v="${a}">${a}</button>`).join('')}</div>`; old.before(p);
  return new Promise(r => on('.opts button', (v, b) => {
    const ok = v === q.a[0]; snd(ok ? 'ok' : 'no'); if (ok) hp.me = Math.min(max.me, hp.me + 25);
    ui.querySelectorAll('.opts button').forEach(x => { x.disabled = true; if (x.dataset.v === q.a[0]) x.classList.add('ok'); }); if (!ok) b.classList.add('no');
    p.insertAdjacentHTML('beforeend', `<p><b>${ok ? '答對了！體力 +25，下一次成功攻擊 1.5 倍。' : '沒關係，記住就好。'}</b>${q.why}</p><button class="go">繼續對戰</button>`);
    p.querySelector('.go').onclick = () => { snd('tap'); quiet = performance.now() + 450; p.remove(); old.style.display = ''; r(ok ? 1.5 : 1); };
  }));
}

// ---------- 圖鑑 ----------
function dex(id, stage = 'adult') {
  const b = BEETLES[id] || FOES[id], known = save.seen.includes(id);
  if (stage === 'adult') pedestal(id, !known);
  else { place('cave'); const o = model(stage, BEETLES[id] ? id : 'kabuto'); o.scale.setScalar(1); o.rotation.set(0, 0, 0); o.position.set(0, stage === 'pupa' ? .12 : 0, .1); put(o); look({ w: 3.5, h: 3.9, e: .1, a: 0, ty: 0, free: true }); S.tick = () => { const y = o.rotation.y = Math.sin(S.clock * .5) * .5 - (stage === 'pupa' ? 0 : 1.2), k = stage === 'pupa' ? 0 : stage === 'larva' ? .4 : .8; o.position.x = Math.sin(y) * k; }; }
  html(`<div></div><section class="panel dex"><div class="pick">${[...Object.keys(BEETLES), ...WAVES].map(i => `<button data-v="${i}" class="b ${i === id && stage === 'adult' ? 'on' : ''}">${save.seen.includes(i) ? (BEETLES[i] || FOES[i]).name : '還沒遇到'}</button>`).join('')}</div>
    <div class="pick">${ORDER.slice(0, 3).map(s => `<button data-v="${s}" class="s ${s === stage ? 'on' : ''}">${STAGES[s].name}</button>`).join('')}</div>
    ${stage !== 'adult' ? `<h2>${STAGES[stage].name}</h2><p>${STAGES[stage].fact}</p>` : known ? `<div><h2>${b.name}</h2><span class="latin">${b.latin}，${b.home || b.kind}</span></div><ul class="facts">${b.facts.map(f => `<li>${f}</li>`).join('')}</ul>` : '<h2>這是誰的影子？</h2><p>在對戰中遇到牠，或掃小卡召喚牠，就能看到資料。</p>'}
    <button class="alt" id="hm">回首頁</button></section>`);
  on('.b', v => dex(v)); on('.s', v => dex(id, v)); on('#hm', home); ui.querySelectorAll('.pick .on').forEach(x => { const p = x.parentNode; p.scrollLeft = x.offsetLeft - p.offsetLeft - 40; });
}

// ---------- 開始：QR Code 網址結尾是 #larva #prepupa #pupa #adult ----------
function route() {
  const s = location.hash.slice(1);
  if (!ORDER.includes(s)) return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* 保留網址也沒關係 */ }   // 重新整理不會重複召喚
  summon(s); return true;
}
addEventListener('hashchange', route);
look({ w: 4.3, h: 3.3, e: .42, a: 0, ty: .55, d: 9 }); size(); place('log');
if (!route()) home();
run();
