import * as THREE from './vendor/three.module.min.js';
import { poseBeetle } from './beetles.js';
import { poseFoe } from './foes.js';
import { solid } from './tools.js';
import { S, tweens, anim, wait, beetle, foeOf, bare, model, put, place, look, size, run, cam, fx } from './stage.js';
import { setMuted, snd, ambience, music, loop } from './sound.js';
import { DEMO, READY, MOVES, STAGES, ORDER, BEETLES, FOES, WAVES, QUIZ, SPECIALS, TRICKS, MEDALS, RULE, LEVELS, XPMAX, level, xpGain, heroStat, foeStat } from './data.js';

const $ = s => document.querySelector(s), ui = $('#ui');
const gl = $('#gl'), pick = a => a[Math.random() * a.length | 0], clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const V = (x, y = .6, z = 0) => new THREE.Vector3(x, y, z);

// ---------- 存檔（只存在玩家自己的手機） ----------
const KEY = 'pupaepop-v1';
let save = { own: {}, active: null, wins: 0, wave: 0, saved: 0, cards: [], seen: [], mute: false, xp: {}, stars: [], medals: [], tips: [], n: {} };
try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* 無痕模式就不存 */ }
// 壞掉或舊版的存檔也要能開：每一欄都檢查，看不懂的就當作沒有
{
  const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v : [], int = (v, a, b) => clamp(Math.floor(typeof v === 'object' ? 0 : +v) || 0, a, b);
  save.own = obj(save.own); for (const k in save.own) if (!Object.hasOwn(BEETLES, k)) delete save.own[k];
  if (!Object.hasOwn(save.own, save.active)) save.active = Object.keys(save.own)[0] || null;
  save.cards = arr(save.cards); save.seen = arr(save.seen); for (const k in save.own) if (!save.seen.includes(k)) save.seen.push(k);
  if (!Number.isInteger(save.wave) || !WAVES[save.wave]) save.wave = 0;
  save.wins = int(save.wins, 0, 1e6); save.saved = int(save.saved, 0, 999); save.mute = !!save.mute;
  const xp = obj(save.xp), n = obj(save.n), st = arr(save.stars); if (st.length === 4) st.splice(3, 0, 0); save.xp = {}; save.n = {};
  for (const k in BEETLES) save.xp[k] = int(xp[k], 0, XPMAX);
  for (const k of ['row', 'tug', 'aim', 'special', 'lost']) save.n[k] = int(n[k], 0, 1e6);
  save.stars = WAVES.map((_, i) => int(st[i], 0, 3)); save.medals = [...new Set(arr(save.medals).filter(k => typeof k === 'string' && Object.hasOwn(MEDALS, k)))]; save.tips = arr(save.tips).filter(k => typeof k === 'string').slice(0, 40);
}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 同上 */ } };
const fullSet = () => ORDER.every(s => save.cards.includes(s));
const first = k => { if (save.tips.includes(k)) return false; save.tips.push(k); store(); return true; };       // 新東西第一次出現才解說

// ---------- 音效開關 ----------
const muteBtn = $('#mute');
const drawMute = () => { muteBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="#3d2114" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="#3d2114"/>${save.mute ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M17 8.5a5 5 0 010 7M19.5 6a9 9 0 010 12"/>'}</svg>`; muteBtn.setAttribute('aria-pressed', save.mute); };
muteBtn.onclick = () => { save.mute = !save.mute; setMuted(save.mute); store(); drawMute(); snd('tap'); };
setMuted(save.mute); drawMute();
const buzz = ms => { if (!save.mute) try { navigator.vibrate?.(ms); } catch { /* 不支援震動就算了 */ } };         // 重擊時手機輕輕震一下

let quiet = 0;                                                             // 換畫面後短暫不收點擊，避免連點誤觸
const html = (s, hide) => { quiet = performance.now() + 350; ui.innerHTML = s; gl.style.visibility = hide ? 'hidden' : ''; };
const on = (s, f, mute) => ui.querySelectorAll(s).forEach(b => { b.onclick = () => { if (performance.now() < quiet) return; if (!mute) snd('tap'); f(b.dataset.v, b); }; });
const press = (b, f) => { b.onpointerdown = f; b.onclick = e => { if (!e.detail) f(); }; };                    // 手指一碰就算；鍵盤按下也可以
const real = (d, f = () => {}) => anim(d * S.slow, f);                     // 慢動作時用真實秒數算
const flash = async () => { const f = $('#flash'); await anim(.18, t => { f.style.opacity = t; }); return () => anim(.7, t => { f.style.opacity = 1 - t; }); };
// 換畫面或中斷時全部歸零：動畫、慢動作、鏡頭衝擊、特效、持續的聲音
const LOOPS = ['hornet', 'wings', 'ants', 'centipede'];
const halt = () => { tweens.clear(); S.slow = 1; S.punch = S.shake = 0; fx.clear(); LOOPS.forEach(k => loop(k, 0)); music(null); $('#flash').style.opacity = 0; };

// 展示台上的單隻甲蟲
function pedestal(id, dark) {
  place('log'); ambience('forest'); const foe = FOES[id], b = foe ? foeOf(id) : beetle(id), h = new THREE.Group(), off = foe ? foe.mid || 0 : (2 - BEETLES[id].reach - 1) * .5;
  b.position.set(0, 0, off); b.rotation.set(0, 0, 0); h.add(b); h.rotation.y = .65; put(h);
  look({ w: foe ? 5.1 * (foe.zoom || foe.big || 1) : BEETLES[id].reach + 2.1, h: 3.3 * (foe?.big || 1), e: .42, a: 0, ty: foe?.ty || .55, free: true });
  if (!foe) b.userData.mEly.emissiveIntensity = 0;
  b.traverse(o => { if (o.isMesh) { o.userData.m ||= o.material; o.material = dark ? shade : o.userData.m; } });
  S.tick = dt => { h.rotation.y = .65 + Math.sin(S.clock * .35) * .9; (foe ? poseFoe : poseBeetle)(b, S.clock); };
  return b;
}
const shade = new THREE.MeshBasicMaterial({ color: '#0d0f08' });

// ---------- 星星、等級 ----------
const stars = n => `<span class="stars" role="img" aria-label="${n} 顆星">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</span>`;
const lvBar = id => { const q = level(save.xp[id]); return `<div class="lv"><b>等級 ${q.l}</b><div class="meter" role="img" aria-label="${q.need ? `再 ${q.need - q.xp} 經驗就升級` : '最高等級'}"><i style="width:${q.need ? q.xp / q.need * 100 : 100}%"></i></div></div>`; };

// ---------- 獎章：先記下來，回到安靜的畫面再一起慶祝 ----------
const toast = document.createElement('div'); toast.id = 'toast'; toast.setAttribute('role', 'status'); document.body.append(toast);
let news = [], toastT;
const medal = (id, ok = true) => { if (ok && !save.medals.includes(id)) { save.medals.push(id); news.push(id); } };
const badge = (id, got = true) => `<i class="badge ${got ? '' : 'off'}" aria-hidden="true">${got ? MEDALS[id].mark : '？'}</i>`;
function award() {
  const n = save.n, top = Math.max(...Object.values(save.xp).map(x => level(x).l));
  medal('special', n.special > 0); medal('aim', n.aim >= 10); medal('tug', n.tug >= 5); medal('quiz', n.row >= 5); medal('foes', WAVES.every(w => save.seen.includes(w))); medal('heroes', Object.keys(BEETLES).every(i => save.own[i]));
  medal('cards', fullSet()); medal('home', save.saved > 0); medal('stars', save.stars.every(x => x === 3)); medal('level5', top >= 5); medal('level10', top >= LEVELS);
  if (news.length) store();
}
function cheer() {
  award(); if (!news.length) return; const m = news.splice(0);
  toast.innerHTML = `<b>獲得獎章！</b><div>${m.slice(0, 3).map(i => `<span>${badge(i)}${MEDALS[i].name}</span>`).join('')}</div>${m.length > 3 ? `<small>還有 ${m.length - 3} 個，到「獎章」看看</small>` : ''}`;
  toast.className = 'on'; snd('star'); clearTimeout(toastT); toastT = setTimeout(() => { toast.className = ''; }, 3800);
}
function medals() {
  halt(); S.tick = () => {}; ambience('forest'); const has = i => save.medals.includes(i);
  html(`<section class="start book"><h1>我的獎章</h1><p>${save.medals.length ? `已經拿到 ${save.medals.length} 個` : '每一個都有不同的拿法，慢慢來'}</p>
    <ul class="medals">${Object.entries(MEDALS).map(([i, m]) => `<li class="${has(i) ? '' : 'off'}">${badge(i, has(i))}<b>${m.name}</b><small>${m.how}</small></li>`).join('')}</ul><button class="go" id="hm">回首頁</button></section>`, true);
  on('#hm', home);
}

// ---------- 畫面：首頁 ----------
const trail = () => `<div class="trail" aria-label="關卡進度">${WAVES.map((w, i) => `<span class="${i < save.wave ? 'done' : i === save.wave ? 'now' : ''}">${FOES[w].name}${stars(save.stars[i])}</span>`).join('')}</div>`;
function home() {
  halt(); if (!save.active) return start(); award();
  const b = BEETLES[save.active], st = STAGES[save.own[save.active]] || STAGES.adult; pedestal(save.active);
  const ids = Object.keys(save.own); setTimeout(() => prebuild([() => foeOf(WAVES[save.wave]), ...ids.map(i => () => beetle(i))]), 900);
  html(`<div></div><section class="panel">
    <div class="head"><div><h1>${b.name}</h1><span class="latin">${b.latin}</span></div>${lvBar(save.active)}</div>
    <div class="row"><span class="perk" style="flex:none">${fullSet() ? '全套進化：體力與三招都加強' : st.name + '卡：' + st.perk}</span></div>
    ${ids.length > 1 ? `<div class="pick">${ids.map(i => `<button data-v="${i}" class="${i === save.active ? 'on' : ''}">${BEETLES[i].name}</button>`).join('')}</div>` : ''}
    ${trail()}<button class="go" id="fight">${save.wave ? `守護樹液，迎戰${FOES[WAVES[save.wave]].name}` : '守護樹液，出發！'}</button>
    <div class="row three"><button class="alt" id="dex">圖鑑</button><button class="alt" id="cards">小卡 ${ORDER.filter(s => save.cards.includes(s)).length}/4</button><button class="alt" id="medals">獎章 ${save.medals.length}/${Object.keys(MEDALS).length}</button></div></section>`);
  on('.pick button', v => { save.active = v; store(); home(); });
  on('#fight', battle); on('#dex', () => dex(save.active)); on('#cards', start); on('#medals', medals); cheer();
}
// 卡片圖：沒指定甲蟲用通用的四張；指定了但還沒有專屬的圖，就畫一張「待補圖」
const TINT = { larva: '#dfeee0', prepupa: '#f3dcc0', pupa: '#f7e3a8', adult: '#f3cfcf' };
function cardImg(stage, who) {
  if (!who) return `img/card-${stage}.webp`;
  if (READY[who].cards.includes(stage)) return `img/card-${who}-${stage}.webp`;
  const t = (y, size, txt) => `<text x="145" y="${y}" font-size="${size}">${txt}</text>`;
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="290" height="440" viewBox="0 0 290 440"><rect width="290" height="440" rx="14" fill="${TINT[stage]}"/><rect x="16" y="16" width="258" height="408" rx="12" fill="#fffaf0" stroke="#8a6a45" stroke-width="5" stroke-dasharray="16 11"/><g fill="#3d2114" font-family="sans-serif" font-weight="700" text-anchor="middle">${t(82, 44, STAGES[stage].name)}<circle cx="145" cy="192" r="68" fill="#f1dfb8"/>${t(224, 92, '?')}${t(322, 56, '待補圖')}${t(384, 36, BEETLES[who].name)}</g></svg>`);
}
const cardAlt = (stage, who) => who ? `${BEETLES[who].name}${STAGES[stage].name}卡${READY[who].cards.includes(stage) ? '' : '（待補圖）'}` : `${STAGES[stage].name}卡`;
const todo = (stage, who) => {
  if (!BEETLES[who] || READY[who].models.includes(stage)) return '';
  const k = READY[who].check?.[stage], n = `${BEETLES[who].name}的${STAGES[stage].name}`;
  return `<p class="todo">${k ? `待專家確認：${n}，${k}` : `待補資料：${n}。現在先用共用的樣子`}</p>`;
};
let ice = null;                                                            // 試玩版選的冰棒（哪一種蟲）
function start() {
  halt(); ambience('forest'); S.tick = () => {};
  html(`<section class="start"><img class="masc" src="img/mascot.webp" alt="蛹蛹冰棒社吉祥物"><img class="logo" src="img/logo.webp" alt="PUPAE POP 蛹蛹冰棒社">
    <h1>長大後變身，保護家園！</h1>
    <p>${DEMO ? '蛹蛹會變成真正的甲蟲，守護森林的樹液。試玩版：選買了哪一種冰，再點一張卡片，就等於掃了 QR Code。沒選就抽一隻' : '用手機相機掃描小卡上的 QR Code，蛹蛹就會變成真正的甲蟲'}</p>
    ${DEMO ? `<div class="ice">${Object.keys(BEETLES).map(i => `<button data-v="${i}" class="${i === ice ? 'on' : ''}">${BEETLES[i].name}</button>`).join('')}</div>` : ''}
    <div class="cards">${ORDER.map(s => `<button data-v="${s}" aria-label="${cardAlt(s, ice)}" ${DEMO ? '' : 'disabled'}><img src="${cardImg(s, ice)}" alt="" style="${DEMO || save.cards.includes(s) ? '' : 'opacity:.35'}"></button>`).join('')}</div>
    ${fullSet() ? '<p><b>四張集滿了！全套進化加成已啟動</b></p>' : '<p>集滿四張，體力和三招都會加強</p>'}
    ${save.active ? '<button class="alt" id="back">回到我的甲蟲</button>' : ''}</section>`, true);
  on('.cards button', v => summon(v, ice)); on('#back', home);
  on('.ice button', (v, b) => { ice = ice === v ? null : v; ui.querySelectorAll('.ice button').forEach(x => x.classList.toggle('on', ice && x === b));
    ui.querySelectorAll('.cards button').forEach(x => { x.setAttribute('aria-label', cardAlt(x.dataset.v, ice)); x.firstChild.src = cardImg(x.dataset.v, ice); }); });
}

// ---------- 掃卡 → 進化 ----------
// 一次在空檔建一個模型，避免變身時畫面頓住
const prebuild = jobs => { const f = jobs.shift(); if (f) setTimeout(() => { f(); prebuild(jobs); }, 60); };
function summon(stage, who) {                                             // who：QR Code 指定的甲蟲；沒指定就抽一隻
  halt(); ambience(null);                                                  // 對戰中掃到新卡：停掉原本的流程
  const pool = Object.keys(BEETLES), fresh = pool.filter(i => !save.own[i]), id = Object.hasOwn(BEETLES, who) ? who : pick(fresh.length ? fresh : pool);       // 沒有的主角優先出現
  setTimeout(() => prebuild([...ORDER.slice(ORDER.indexOf(stage), 3).map(k => () => model(k, id)), () => beetle(id)]), 800);
  html(`<section class="summon"><button aria-label="召喚"><img src="${cardImg(stage, who)}" alt="${cardAlt(stage, who)}"></button><p>點卡片，召喚${who ? BEETLES[id].name : '牠'}！</p></section>`, true); snd('card');
  on('.summon button', async () => {
    ui.querySelector('.summon button').disabled = true;
    ui.querySelector('.summon').classList.add('spin'); snd('evo'); await wait(.95);
    const off = await flash(); if (!save.cards.includes(stage)) save.cards.push(stage); store();
    if (stage === 'adult') reveal(id, stage); else evolve(stage, id, stage);
    off();
  });
}
const OFF = { larva: -.35, prepupa: -.75, pupa: 0 }, FEED = { larva: 'munch', prepupa: 'soil', pupa: 'wiggle' };
function evolve(now, id, card) {
  const s = STAGES[now], o = model(now, id); let n = 0, kick = 0; place('cave'); ambience('cave');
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
    <section class="panel"><h2>${s.act}</h2><div class="meter"><i style="width:0"></i></div><p>${s.fact}</p>${todo(now, id)}</section>`);
  on('.tap', async () => {
    if (n >= 4) return; n++; kick = 1; snd(FEED[now], { power: .5 + n * .12 }); fx.soil(V(0, -1.4, .6)); ui.querySelector('.meter i').style.width = n * 25 + '%';
    if (n < 4) return; snd('crack', { delay: .25 }); await wait(.6); snd('evo'); const off = await flash(), nx = ORDER[ORDER.indexOf(now) + 1];
    nx === 'adult' ? reveal(id, card) : evolve(nx, id, card); off();
  }, true);
}
async function reveal(id, card) {
  const b = BEETLES[id], had = save.own[id]; save.own[id] = card; save.active = id; if (!save.seen.includes(id)) save.seen.push(id); store();
  const m = pedestal(id), u = m.userData; look({ w: 4.3, h: 3.9, e: .55, ty: .75 }); let open = 0; snd('emerge');
  S.tick = () => { m.parent.rotation.y = .65 + Math.sin(S.clock * .5) * .6; poseBeetle(m, S.clock, { open }); };
  html(`<div></div><section class="panel"><h2>羽化了！翅鞘還是乳白色的</h2><p>${STAGES.adult.fact}</p></section>`);
  u.mEly.emissiveIntensity = .85;
  await wait(1.3); await anim(2.6, t => { u.mEly.emissiveIntensity = .85 * (1 - t) ** 1.5; });
  snd('wingopen'); snd('reveal'); loop('wings', .5); fx.sparkle(V(0, 1)); await anim(.5, t => { open = t; });
  html(`<figure class="before"><img src="${cardImg(card, id)}" alt="${cardAlt(card, id)}"><figcaption>小卡裡的牠，變成真甲蟲了！</figcaption></figure><section class="panel"><div><h1>${b.name}</h1><span class="latin">${b.latin}，${b.home}</span></div>
    <p>${had ? '又遇到牠了！這次換上新的卡片加成。' : b.facts[0]}</p><span class="perk">${STAGES[card].name}卡：${STAGES[card].perk}</span><button class="go" id="ok">帶牠出發</button></section>`);
  on('#ok', home); await wait(1.3); loop('wings', 0); await anim(.5, t => { open = 1 - t; });
}

// ---------- 對戰 ----------
const ICON = {
  ram: '<svg viewBox="0 0 46 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h12M2 20h14M4 28h12M22 20h20M33 10l10 10-10 10"/></svg>',
  lift: '<svg viewBox="0 0 46 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 34h14C30 34 33 22 33 7M23 16L33 6l10 10"/></svg>',
  hold: '<svg viewBox="0 0 46 40" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 36h42M12 36V22L6 12M34 36V22l6-10M23 36V6M12 22h22"/></svg>',
};
const ANT = '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M27 24L12 14M27 30H9M27 35L13 47M33 24l15-10M33 30h18M33 35l14 12M28 14l-6-9M32 14l6-9" fill="none" stroke="#2a120a" stroke-width="3" stroke-linecap="round"/><ellipse cx="30" cy="44" rx="9" ry="12" fill="#6b2413"/><ellipse cx="30" cy="28" rx="5.5" ry="7" fill="#8a3018"/><circle cx="30" cy="16" r="7.5" fill="#6b2413"/><ellipse cx="27" cy="40" rx="3" ry="4" fill="#fff5"/></svg>';
async function battle() {
  halt(); const foeId = WAVES[save.wave], wave = save.wave, B = FOES[foeId], all = fullSet(), G = RULE.gauge;
  const team = [save.active, ...Object.keys(save.own).filter(i => i !== save.active).sort(() => Math.random() - .5)].slice(0, 3);   // 一場最多三隻，倒下由隊友接力
  const F = foeStat(wave, save.saved, team.length, save.n.lost), max = { foe: F.hp }, hp = { ...max }, fought = [];
  let boost = 1, round = 0, gauge = 0, tricked = false, A, H, me;
  if (!save.seen.includes(foeId)) { save.seen.push(foeId); store(); }

  place('log'); ambience('forest'); music(B.boss ? 'boss' : 'battle'); const g = new THREE.Group(), fb = bare(foeOf(foeId)); fb.rotation.set(0, -Math.PI / 2, 0); g.add(fb);
  const foe = { g, b: fb, dir: -1, x: B.reach + .4, p: {}, c: { ants: 0, spider: .6, centipede: .1, mantis: .7, hornet: .8 }[foeId], sink: { spider: .3, centipede: .1, mantis: .12, hornet: .02 }[foeId] }, hum = v => { if (LOOPS.includes(foeId)) loop(foeId, v); };
  html(`<div class="hud"><div><span id="mename"></span><b><i></i></b><em class="gauge" role="img" aria-label="必殺量表"><i></i></em></div><div>${B.name}<b><i></i></b></div></div><div id="say"></div><section class="panel fight"><p class="tell"></p><div class="moves"></div><button class="quit" id="quit">先離開，下次再戰</button></section>`);
  on('#quit', home);
  const bars = ui.querySelectorAll('.hud b'), gb = ui.querySelector('.gauge'), say = $('#say'), panel = ui.querySelector('.panel'), tell = ui.querySelector('.tell'), mv = ui.querySelector('.moves');
  const draw = () => { ['me', 'foe'].forEach((k, i) => { bars[i].firstElementChild.style.width = clamp(hp[k] / max[k] * 100, 0, 100) + '%'; bars[i].classList.toggle('low', hp[k] / max[k] < .35); }); gb.firstElementChild.style.width = gauge + '%'; gb.classList.toggle('full', gauge >= 100); const b = mv.querySelector('.special'); if (b) b.hidden = gauge < 100; };
  const charged = v => { const was = gauge; gauge = Math.min(100, gauge + v); if (gauge >= 100 && was < 100) snd('gauge', { delay: .5 }); draw(); };
  const shout = (a, b = '', c = '') => { say.innerHTML = a ? `<div class="shout ${c}">${a}${b ? `<small>${b}</small>` : ''}</div>` : ''; };
  function enter(id) {
    fought.push(id); A = BEETLES[id]; H = heroStat(id, save.own[id], all, save.xp[id]); const b = bare(beetle(id)), h = new THREE.Group(); b.rotation.set(0, Math.PI / 2, 0); b.userData.mEly.emissiveIntensity = 0; h.add(b);
    hp.me = max.me = H.hp; me = { g: h, b, dir: 1, x: -A.reach - .4, p: {}, c: .5, sink: .2 }; h.position.x = me.x * 1.8; put(h, g);
    const best = Math.max(...Object.values(H.pow)); $('#mename').textContent = A.name;
    mv.innerHTML = Object.entries(MOVES).map(([k, m]) => `<button data-v="${k}" style="background:${m.color}" class="${H.pow[k] === best ? 'fav' : ''}">${ICON[k]}${m.name}<small>贏${MOVES[m.beats].name}</small>${H.pow[k] === best ? '<em>拿手</em>' : ''}</button>`).join('') + `<button data-v="special" class="special" hidden>必殺技！<b>${SPECIALS[id].name}</b></button>`; draw();
  }
  const reach = f => (f === me ? A : B).reach, at = f => -f.dir * reach(f) * .82;
  const rest = d => { const s = [me, foe].map(f => ({ f, p: f.g.position.clone(), r: f.g.rotation.clone(), k: f.g.scale.x })); return anim(d, t => s.forEach(({ f, p, r, k }) => { const e = t * t * (3 - 2 * t), far = Math.abs(f.x - p.x); f.g.position.set(mix(p.x, f.x, e), p.y * (1 - e) + (far > reach(f) * 1.6 && f.g.visible ? Math.sin(t * Math.PI) * 2.2 : 0), p.z * (1 - e)); f.g.rotation.set(r.x * (1 - e), r.y * (1 - e), r.z * (1 - e)); f.g.scale.setScalar(mix(k, 1, e)); f.p.walk = t < 1 && far > .05 ? 1 : 0; f.p.crouch = f.p.nod = f.p.open = f.p.jaw = 0; })); };
  const cine = () => { const wide = innerWidth > innerHeight * .9; panel.classList.add('cine'); return wide; };
  // 主角沒力氣了：站好，轉身沿著樹幹爬回去休息
  const retreat = async () => {
    const p = me.g.position, r = me.g.rotation, wide = cine();
    look({ w: wide ? 11 : 8.5, h: wide ? 5 : 6, e: .36, a: wide ? -.3 : -.6, tx: -1.2, ty: .7, ease: .07 }); await rest(.7); await wait(.3); const x0 = p.x; me.p.nod = -.25;
    await anim(.8, t => { me.p.walk = 1; r.y = Math.PI * t * t * (3 - 2 * t); });
    await anim(2, t => { me.p.walk = 1; p.x = x0 - 2.5 * t - 6 * t * t; });
    me.g.visible = false; me.p = {}; panel.classList.remove('cine'); aim(.09);
  };
  // 我方張開翅膀飛進場（開場、隊友接力）：從後上方滑下來，落地後收翅膀
  const flyin = async title => {
    const p = me.g.position, r = me.g.rotation, X = me.x, wide = cine(); me.g.visible = true; p.set(X - 8, 4.6, -1.6); r.z = .5; me.p.open = 1;
    look({ w: wide ? 11 : 8.5, h: wide ? 5 : 6, e: .36, a: wide ? -.3 : -.6, tx: -.8, ty: wide ? 1.1 : 1.4, ease: .09 }); shout(title, `${A.name}飛來了`); snd('wingopen'); loop('wings', .8);
    await anim(1.7, t => { const e = 1 - (1 - t) ** 2, d = 1 - t; p.set(mix(X - 8, X, e), 4.6 * d * d + .5 * Math.sin(t * Math.PI) * d + Math.sin(t * 9) * .1 * d, -1.6 * d * d); r.set(.18 * Math.sin(t * 7) * d, 0, .5 * Math.min(1, d * 2.2)); });
    p.set(X, 0, 0); r.set(0, 0, 0); loop('wings', 0); snd('land'); snd('ok'); S.shake = .2; fx.dust(V(X, .1)); fx.leaves(4); me.p.crouch = .8;
    await anim(.45, t => { me.p.open = 1 - t; me.p.crouch = .8 * (1 - t); }); panel.classList.remove('cine'); aim(.09); await rest(.3); await wait(.5);
  };
  // 對手認輸：翻身站好，轉身離開。會飛的飛走，其他的沿著樹幹爬走
  const HURRY = 1.5; let haste = 0;                                         // 落荒而逃的速度（倍）；haste：動作時鐘多走的秒數，腳步和翅膀才會一起變快
  const leave = async () => {
    const anim2 = (d, f) => { let was = 0; return anim(d / HURRY, t => { haste += (t - was) * d * (1 - 1 / HURRY); was = t; f(t); }); };
    const p = foe.g.position, r = foe.g.rotation, fly = foeId === 'hornet' || foeId === 'mantis', wide = cine();
    look({ w: wide ? 11 : 8.5, h: wide ? 5 : 6, e: .36, a: wide ? -.3 : -.6, tx: .8, ty: fly ? 1.3 : .7, ease: .07 }); await rest(.7 / HURRY); snd(foeId, { power: .5 }); await wait(.3 / HURRY);
    const x0 = p.x; hum(fly ? .8 : .4);
    if (foeId === 'ants') await anim2(2.8, () => { foe.p.leave = 1; });          // 每一隻自己掉頭
    else if (foeId === 'centipede') await anim2(3.4, t => { foe.p.walk = 1; foe.p.leave = t * 1.2 + t * t * 8; p.x = x0 + .9 * Math.min(1, t * 4); });
    else {
      await anim2(.6, t => { const e = t * t * (3 - 2 * t); r.y = Math.PI * e; foe.p.walk = fly && foeId === 'hornet' ? 0 : 1 - t * .3; if (foeId === 'hornet') p.y = .5 * e; });
      if (fly) { snd('dash'); fx.leaves(6); const y0 = p.y; await anim2(1.9, t => { foe.p.walk = 0; foe.p.leave = Math.min(1, t * 6); p.set(x0 + 11 * t * t, y0 + 1.2 * t + 4.2 * t * t, -1.6 * t * t + Math.sin(t * 7) * .15); r.z = .22 * Math.min(1, t * 3); }); }
      else await anim2(2.1, t => { foe.p.walk = 1; p.x = x0 + 2.5 * t + 7.5 * t * t; });
    }
    hum(0); foe.g.visible = false; foe.p = {}; panel.classList.remove('cine'); aim(.09);
  };

  g.visible = true; g.scale.setScalar(1); g.position.x = foe.x * 1.9; mv.inert = true; enter(team.shift());
  const aim = ease => { const wide = innerWidth > innerHeight * .9; look({ w: wide ? 11 : 6.8, h: wide ? 3.6 * (B.big || 1) : 4.1, e: .42, a: wide ? -.2 : -1.2, tx: 0, ty: wide && B.big ? B.ty || .95 : B.ty ? 1 : .7, free: false, ...(ease ? { ease } : {}) }); };
  aim(); S.reaim = () => aim();
  if (globalThis.__test) __test.st = () => ({ me, foe, hp, max, honest: F.honest, gauge, round, wave, team: team.length, clock: S.clock, slow: S.slow, fill: v => { gauge = v; draw(); } });
  // 翻滾時以身體中心為軸（c 是中心高度），翻過來背才不會陷進樹皮
  const pv = new THREE.Vector3(), pq = new THREE.Quaternion(), pivot = f => f.b.position.set(0, -f.c, 0).add(pv.set(0, f.c, 0).applyQuaternion(pq.copy(f.g.quaternion).invert())), keep = f => { const o = (f.solid ||= solid(f.b))(f.g, f.c, f.sink); if (o) f.b.position.add(o.applyQuaternion(pq.copy(f.g.quaternion).invert())); };
  S.tick = () => { pivot(me); pivot(foe); foe.g.updateMatrixWorld(true); poseBeetle(me.b, S.clock, me.p); poseFoe(fb, S.clock + 1 + haste, foe.p); if (me.g.visible) keep(me); if (foe.g.visible && foeId !== 'ants') keep(foe); };
  snd(foeId); hum(.35); me.g.visible = false; shout(B.boss ? '魔王出現！' : `${B.name}來了！`, B.intro); tell.textContent = '看對手的動作，選能贏牠的招式'; await rest(1.2); await wait(.7); await flyin('保護家園！');
  // 回合結尾：有人倒下就換隊友接力；分出勝負傳回 true
  const over = async () => {
    draw(); if (hp.foe <= 0) return true;
    if (hp.me > 0) { await rest(.6); return false; }
    if (!team.length) return true;
    snd('lose'); shout('先回去休息！', `${A.name}轉身離開了`); await retreat(); enter(team.shift()); await flyin('隊友接力！'); return false;
  };
  while (true) {
    if (!tricked && hp.foe <= max.foe / 2) { tricked = true; await trick(); await wait(1.2); if (await over()) break; }
    if (++round === 3) { const ok = await quiz(hp, max); if (ok) { boost = RULE.boost; charged(G.quiz); } draw(); await wait(.4); }
    const keys = Object.keys(B.pow), fm = pick([...keys, keys.reduce((a, b) => B.pow[a] >= B.pow[b] ? a : b)]), hint = Math.random() < F.honest ? fm : pick(keys);
    foe.p.crouch = hint === 'ram' ? .2 : hint === 'lift' ? 1 : .7; foe.p.nod = hint === 'ram' ? .3 : 0;
    shout(''); tell.textContent = gauge >= 100 && first('special') ? '量表滿了！點發亮的按鈕，一定會成功' : pick(B.tell[hint]); mv.inert = false;
    const mm = await new Promise(r => on('.moves button', r)); mv.inert = true;
    if (mm === 'special') { await special(); await wait(1.3); if (hp.foe <= 0) break; aim(.09); await rest(.7); continue; }
    tell.textContent = `你${MOVES[mm].name}，對手${MOVES[fm].name}`;
    const res = mm === fm ? 0 : MOVES[mm].beats === fm ? 1 : -1;
    const good = await charge(mm, fm);                                      // 看準時機：贏了會心一擊，輸了擋掉一半，平手先領先
    if (!res) {
      const won = await tug(F.pull, good), w = won ? me : foe, l = won ? foe : me;
      if (won) { const d = Math.round(H.pow[mm] * RULE.tug.dmg * boost); hp.foe -= d; boost = 1; shout('推贏了！', `力氣真大　-${d}`); save.n.tug++; store(); charged(G.tug); }
      else { hp.me -= RULE.tug.hurt; shout('差一點！', `下次點快一點　-${RULE.tug.hurt}`); charged(G.hurt); }
      draw(); await shove(w, l, won ? 1 : .45);
    } else {
      const won = res > 0; if (good) { S.slow = .15; S.punch = 1; buzz(30); await real(.1); S.slow = 1; }
      await strike(won ? me : foe, won ? foe : me, won ? mm : fm, good);
      if (won) { const d = Math.round(H.pow[mm] * boost * (good ? RULE.crit : 1)); hp.foe -= d; shout(good ? '會心一擊！' : `${MOVES[mm].name}成功！`, `${good ? '時機抓得真準' : MOVES[mm].why}　-${d}`, good ? 'crit' : ''); boost = 1; charged(G.hit); }
      else { const d = Math.round(B.pow[fm] * F.force * (good ? RULE.block : 1)); hp.me -= d; snd('hurt'); shout(good ? '擋下來了！' : '被反制了！', `${good ? '只受一半的傷' : MOVES[fm].why}　-${d}`); charged(G.hurt); }
    }
    draw(); await wait(1.15); if (await over()) break;
  }
  tell.textContent = ''; panel.style.visibility = 'hidden';                 // 勝負已分：提示和按鈕都收起來，免得以為還要繼續點
  const won = hp.foe <= 0; hum(0); music(null); shout(won ? '守住了！' : '樹液被搶走了…', won ? B.bye : `${A.name}回去休息了`); snd(won ? wave === WAVES.length - 1 ? 'win' : 'clear' : 'lose');
  await (won ? leave() : retreat());
  const w = won ? me : foe, wx = w.g.position.x; await anim(.6, t => { w.g.position.x = wx * (1 - t) - (won ? t * .5 : 0); w.p.open = t; });
  // 結算：星星（贏了、沒有隊友倒下、體力剩一半以上）、經驗、獎章
  const calmWin = won && fought.length === 1, got = won ? 1 + calmWin + (hp.me >= max.me / 2) : 0, ex = xpGain(won, wave), up = [], me1 = fought.at(-1); let last4 = false;
  for (const id of fought) { const a = level(save.xp[id]).l; save.xp[id] = Math.min(XPMAX, save.xp[id] + ex); if (level(save.xp[id]).l > a) up.push(id); }
  save.n.lost = won ? 0 : save.n.lost + 1;
  if (won) { save.stars[wave] = Math.max(save.stars[wave], got); save.wins++; save.wave++; if (save.wave >= WAVES.length) { save.wave = 0; save.saved++; last4 = true; } if (calmWin && team.length) medal('safe'); }
  store(); html(`<div id="say"></div><section class="panel"><div class="head"><h1>${last4 ? '家園守住了！' : won ? '守護成功！' : '差一點！'}</h1>${won ? stars(got) : ''}</div>
    <div class="grow"><b>${BEETLES[me1].name}</b>${lvBar(me1)}<b>+${ex}</b></div>${last4 ? `<p>五種對手都擋下來了，這是你第 ${save.saved} 次守住森林。下一輪對手會更強！</p>` : !won ? '<p>輸了也會長大，再試一次會更厲害！</p>' : first('stars') ? '<p>體力剩越多、隊友都平安，星星就越多。</p>' : trail()}
    <p><b>${B.name}其實不是壞蛋：</b>${pick(B.facts)}</p>
    <button class="go" id="again">${last4 ? '挑戰下一輪' : won ? `下一關：${FOES[WAVES[save.wave]].name}` : '再試一次'}</button><div class="row"><button class="alt" id="see">看牠的圖鑑</button><button class="alt" id="hm">回首頁</button></div></section>`);
  on('#again', battle); on('#see', () => dex(foeId)); on('#hm', home);
  for (let i = 0; i < got; i++) snd('star', { delay: .15 + i * .25 });
  await wait(got ? 1 : .4);
  if (up.length) { $('#say').innerHTML = `<div class="shout crit">升級了！<small>${up.map(id => `${BEETLES[id].name} 等級 ${level(save.xp[id]).l}`).join('、')}</small><small>體力 +3，力量 +1</small></div>`; snd('reveal'); fx.sparkle(V(w.g.position.x, .8)); S.punch = .5; await wait(2); $('#say').innerHTML = ''; }
  cheer();

  // 看準時機：一個圈往 p 點縮小，sec 秒後疊在一起，再多留一點寬限。每格呼叫 move(秒數)。點得準傳回 true；太早點沒有關係，只是沒加成
  async function ring(sec, p, move) {
    const r = document.createElement('button'), D = sec + .2, q = V(0); let c = 0, got = null;
    r.className = 'aim'; r.setAttribute('aria-label', '圈圈疊在一起時點一下'); r.innerHTML = '<i></i><b></b>';
    press(r, () => { if (got !== null || c < D - .72) return; got = c >= D - .5; r.classList.add(got ? 'good' : 'early'); snd(got ? 'star' : 'tick'); if (got) S.punch = .4; });      // 剛選完招式的連點不算
    const step = t => { c = t * D; move(c); q.copy(p).project(cam); r.style.cssText = `--x:${(q.x + 1) / 2 * innerWidth}px;--y:${(1 - q.y) / 2 * innerHeight}px;--s:${1 + Math.max(0, 1 - c / sec) * 2.3}`; };
    step(0); ui.append(r); r.focus({ preventScroll: true }); await anim(D, step); r.remove(); quiet = performance.now() + 450; return got === true;
  }
  // 兩邊先退後蓄力，再衝向對方撞在一起
  async function charge(mm, fm) {
    for (const [f, m] of [[me, mm], [foe, fm]]) { f.p.walk = m === 'hold' ? 0 : 1; f.p.crouch = m === 'hold' ? 1 : m === 'lift' ? .9 : .3; f.p.nod = 0; f.p.jaw = m === 'hold' ? 1 : m === 'lift' ? .8 : -.5; }
    const s = [me, foe].map(f => [f, f.g.position.x, at(f)]), C = V(0, .7); let dash = false, hit = false; hum(.7);
    if (first('ring')) { S.slow = .5; shout('看準時機！', '圈圈疊在一起時，點一下'); }                          // 第一次放慢教學
    const good = await ring(.8, C, c => {
      const e = clamp((c - .42) / .38, 0, 1) ** 2, back = Math.sin(Math.min(1, c / .42) * Math.PI / 2) * .4 * (1 - e);
      for (const [f, x, to] of s) f.g.position.x = mix(x, to, e) - f.dir * back;
      if (c > .42 && !dash) { dash = true; snd('dash'); fx.dust(V(me.g.position.x - 1, .1)); fx.dust(V(foe.g.position.x + 1, .1)); }
      if (c >= .8 && !hit) { hit = true; snd('clash'); S.shake = .35; fx.impact(C, { power: .7, dir: 1, kind: 'clash' }); }
    });
    S.slow = 1; me.p.walk = foe.p.walk = 0; hum(.35); if (good) { save.n.aim++; store(); charged(G.good); }
    return good;
  }
  // 出招成功：w 打中 l
  async function strike(w, l, m, good) {
    const d = w.dir, wx = w.g.position.x, lx = l.g.position.x;
    w.p.jaw = m === 'ram' ? -.5 : .3;                                         // 鍬形蟲：大顎夾住
    if (m === 'lift') {
      await anim(.22, t => { w.p.nod = -.5 * t; }); snd('lift', { pan: -d * .3 }); fx.impact(V(0, .5), { power: .8, dir: d, kind: 'lift' }); if (good && w === me) { snd('crit'); fx.impact(V(d * .5, .9), { power: 1.3, dir: d, kind: 'crit' }); }
      await anim(.75, t => { w.p.crouch = 0; w.p.nod = Math.min(1.3, t * 6) * (1 - t * .5); l.g.position.x = lx + d * t * 1.5; l.g.position.y = Math.sin(t * Math.PI) * 2.1; l.g.rotation.z = -d * t * Math.PI * 2; });
      l.g.rotation.z = 0; S.shake = .3; snd('wood', { pan: d * .4 }); fx.dust(V(l.g.position.x, .1)); fx.chips(V(l.g.position.x, .2), { power: .7, dir: d });
    } else {
      if (m === 'hold') { snd('grab', { pan: -d * .3 }); await anim(.35, t => { l.g.position.x = lx + Math.sin(t * 30) * .05; }); S.shake = .3; }
      snd(m === 'ram' ? 'ram' : 'hit', { pan: d * .3 }); fx.impact(V(l.g.position.x - d * .6, .7), { power: 1, dir: d, kind: m });
      if (good && w === me) { snd('crit'); fx.impact(V(l.g.position.x - d * .5, .8), { power: 1.3, dir: d, kind: 'crit' }); }
      await shove(w, l, good && w !== me ? .5 : 1);
    }
    w.p.walk = 0;
  }
  // 把 l 往後推開
  async function shove(w, l, k) {
    const d = w.dir, wx = w.g.position.x, lx = l.g.position.x;
    await anim(.5, t => { const e = 1 - (1 - t) ** 3; w.p.crouch = .3; w.p.walk = 1; w.g.position.x = wx + d * e * .8 * k; l.g.position.x = lx + d * e * 1.9 * k; l.g.rotation.z = -d * Math.sin(t * Math.PI) * .45 * k; l.g.position.y = Math.sin(t * Math.PI) * .3 * k; }); w.p.walk = 0;
  }
  // 必殺技：一定成功。蓄力慢動作 → 衝刺 → 每種甲蟲自己的招 → 重擊
  async function special() {
    const id = fought.at(-1), sp = SPECIALS[id], hero = () => V(me.g.position.x, .8), d = Math.round(Math.max(...Object.values(H.pow)) * RULE.special * boost); let x0 = me.g.position.x;
    gauge = 0; draw(); boost = 1; save.n.special++; store(); panel.classList.add('cine'); tell.textContent = sp.real; me.p.nod = foe.p.nod = foe.p.crouch = 0;
    shout(sp.name, '', 'crit'); snd('charge'); snd('wingopen', { delay: .3 }); loop('wings', .7); fx.charge(hero, true);
    look({ w: 5, h: 3.4, a: -.55, e: .2, tx: me.x + .3, ty: .75, ease: .1 }); S.slow = .35; const jaws = id === 'titanus' || id === 'siva'; if (jaws) { me.p.jaw = 1; look({ w: 5, h: 3.6, a: -1.05, e: .8, tx: me.x + 1, ty: .5, ease: .1 }); }
    await real(.95, t => { me.p.open = Math.min(1, t * 2.2); me.p.crouch = t; me.g.position.x = x0 - .4 * t; });
    fx.charge(hero, false); S.slow = 1; jaws ? look({ w: 6, h: 4.4, a: -1.0, e: .85, tx: .1, ty: .5, ease: .14 }) : aim(.12); shout(''); snd('dash'); snd('special'); fx.trail(hero, true, '#ffd76a'); x0 = me.g.position.x; const f0 = foe.g.position.x, x1 = at(foe), C = V(0, .7);
    await anim(.24, t => { me.p.walk = 1; me.p.crouch = 1 - t; me.p.open = jaws ? 1 - t : 1 - t * .55; if (jaws) { me.p.nod = (foeId === 'ants' || foeId === 'centipede' ? .1 : .5) * t; foe.p.crouch = { centipede: 1.7, mantis: .72 }[foeId] || 1; } me.g.position.x = mix(x0, at(me), t * t); foe.g.position.x = mix(f0, x1, t); });
    me.p.walk = 0; S.shake = .3; if (!jaws) fx.impact(C, { power: .9, dir: 1, kind: 'hit' }); const F3 = foe.g.position, R3 = foe.g.rotation;
    // 大顎喀一聲夾上
    const grip = { ants: .14, spider: .5, centipede: .26, mantis: .42, hornet: .46 }[foeId], bite = at(me) + .55, long = foeId === 'centipede', near = foeId === 'mantis' ? .95 : foeId === 'hornet' ? .35 : .2;
    const snap = k => { me.p.jaw = grip; me.p.open = 0; snd('clash', { power: k }); snd('grab', { power: k }); fx.impact(V(me.g.position.x + reach(me) * .8, .6), { power: k * .45, dir: 1, kind: 'hold' }); S.shake = .15 + k * .15; };
    // 衝到底：對手的頭進到兩支大顎中間
    const drive = async X => { const a = me.g.position.x; await anim(.13, t => { me.g.position.x = mix(a, bite, t); F3.x = mix(x1, X, t); }); };
    if (id === 'kabuto') {                                                    // 長角伸到肚子下，往後甩過肩
      await anim(.12, t => { me.p.nod = -.6 * t; }); snd('lift');
      await anim(.2, t => { me.p.nod = mix(-.6, 1.2, t); F3.set(mix(x1, .6, t), 1.5 * t, 0); R3.z = -.8 * t; }); S.slow = .45; look({ a: -.9, e: .3, ease: .06 });
      await anim(.52, t => { me.p.nod = 1.3 - t * .4; F3.set(mix(.6, me.x - 2.1, t), mix(1.5, 0, t * t) + Math.sin(t * Math.PI) * 1.9, 0); R3.z = mix(-.8, -Math.PI, t); });
    } else if (id === 'titanus') {                                            // 大顎夾住不放：越夾越緊三次，再扭身把對手翻倒
      const X = x1 - near; await drive(X); snap(1.1); S.slow = .4; await anim(.12, () => {}); S.slow = 1;
      for (let i = 0; i < 3; i++) { me.p.jaw = grip + .2; await anim(.13, () => {}); snap(.7 + i * .25); await anim(.2, t => { const k = Math.sin(t * Math.PI); foe.g.scale.set(1 - .05 * k, 1 + .03 * k, 1 - .13 * k); F3.set(X + Math.sin(t * 40) * .05, .06 * k, 0); R3.y = Math.sin(t * 31) * .07; me.g.position.x = bite + .08 * k; me.p.jaw = grip - .1 * k; }); }
      foe.g.scale.setScalar(1); R3.y = 0; S.slow = .6; snd('dash');
      await anim(.4, t => { const e = t * t * (3 - 2 * t); me.g.rotation.z = -.16 * Math.sin(t * Math.PI); me.g.rotation.y = -.45 * Math.sin(t * Math.PI); me.p.jaw = t > .5 ? .95 : grip; F3.set(X + 1.1 * e, .85 * Math.sin(t * Math.PI), .5 * Math.sin(t * Math.PI)); if (long) R3.x = Math.PI * e; else R3.z = -Math.PI * e; }); S.slow = 1;
    } else if (id === 'siva') {                                               // 長長的大顎像剪刀：剪住，左右甩兩下，順勢甩出去
      const X = x1 - near; await drive(X); snap(1.2); S.slow = .4; await anim(.12, t => { foe.g.scale.z = 1 - .12 * Math.sin(t * Math.PI); }); S.slow = 1; foe.g.scale.setScalar(1);
      await anim(.8, t => { const k = Math.sin(t * Math.PI * 4) * (.7 + .3 * t); me.g.rotation.y = -k * .42; F3.set(X - Math.abs(k) * .25, .16 * Math.min(1, t * 5), k * 1.15); R3.y = -k * .5; if (Math.abs(k) > .9 && S.shake < .1) { S.shake = .2; snd('grab', { power: .6 }); } });
      S.slow = .6; snd('dash'); await anim(.48, t => { me.p.jaw = t > .2 ? 1 : grip; me.g.rotation.y = .4 * Math.sin(t * Math.PI); F3.set(X + t * 2.4, .16 * (1 - t) + Math.sin(t * Math.PI) * 1.15, 0); long ? R3.set(t * Math.PI, 0, 0) : R3.set(0, t * Math.PI * 2, -t * Math.PI); });
    } else {                                                                  // 上下兩支角夾住，舉高，再往下砸
      snd('grab'); await anim(.26, t => { const e = Math.sin(t * Math.PI / 2); me.p.nod = 1.1 * e; F3.set(x1 - .5 * e, 2.1 * e, 0); R3.z = -.5 * e; });
      S.slow = .4; look({ e: .2, ease: .06 }); await anim(.2, t => { F3.x = x1 - .5 + Math.sin(t * 60) * .06; }); S.slow = 1;
      await anim(.17, t => { me.p.nod = 1.1 - 2 * t; F3.set(x1 - .5 + 1.5 * t, 2.1 * (1 - t * t), 0); R3.z = mix(-.5, -Math.PI, t); });
    }
    F3.y = 0; fx.trail(hero, false); loop('wings', 0); snd('wood', { power: 1 }); snd('hit', { power: 1 }); S.shake = .6; S.punch = 1; buzz([40, 40, 80]); const P = V(F3.x, .3); fx.impact(P, { power: 1.6, dir: 1, kind: 'special' }); fx.dust(P); fx.leaves(16);
    hp.foe -= d; draw(); S.slow = .3; await real(.2); S.slow = 1; aim(.1); shout(`${sp.name}！`, `大成功　-${d}`, 'crit'); me.p.nod = me.p.crouch = me.p.open = me.p.jaw = foe.p.crouch = 0; me.g.rotation.set(0, 0, 0); panel.classList.remove('cine');
  }
  // 對手絕招：每場一次。撥螞蟻、躲飛撲、掙脫纏繞、反擊俯衝，沿用圈圈和連打
  async function trick() {
    const M = TRICKS[foeId], F3 = foe.g.position, f0 = F3.x, m0 = me.g.position.x, k = F.force / 1.8; let ok = false, lost = 1;
    foe.p.nod = 0; mv.inert = true; panel.classList.add('cine'); shout(M.name, M.tip); tell.textContent = M.real; snd(foeId); hum(1); await wait(.9);
    if (foeId === 'ants') { await anim(.6, t => { foe.p.walk = 1; F3.x = mix(f0, m0 + 2, t); }); lost = await brush(M); ok = !lost; }
    else if (foeId === 'centipede') {
      await anim(.5, t => { foe.p.walk = 1; F3.x = mix(f0, m0 + 1.7, t); }); panel.classList.remove('cine'); fx.impact(V(m0 + .5), { power: .5, dir: -1, kind: 'hold' });
      ok = await tug(F.pull * .95, false, { a: M.name, b: M.tip, tip: '掙脫牠！', to: (f, v) => f === me ? m0 : m0 + 1.7 + v * .4 }); F3.x = m0 + 1.8;
    } else {                                                                  // 跳蛛撲過來、大黃蜂從高處俯衝
      const fly = foeId === 'hornet', cut = foeId === 'mantis', P = V(m0 + .4, .8); let go = false;
      if (first('dodge')) S.slow = .6;
      ok = await ring(1.15, P, c => {
        const w = Math.min(1, c / .6), t = clamp((c - .72) / .43, 0, 1), top = fly ? 2.3 * Math.sin(w * Math.PI / 2) : 0; foe.p.crouch = fly || cut ? 0 : w * (1 - t); foe.p.nod = cut ? (t > 0 ? t * 1.4 : -w) : fly ? t * .5 : 0;
        F3.set(mix(f0 + w * .7, m0 + reach(me) * .9, t * t), mix(top, cut ? 0 : .5, t * t) + (fly || cut ? 0 : Math.sin(t * Math.PI) * 2), 0); if (t > 0 && !go) { go = true; snd('dash', { pan: .4 }); }
      });
      S.slow = 1; const x1 = F3.x, y1 = F3.y;
      if (ok && !fly) { snd('miss'); await anim(.4, t => { const z = t * 1.9; me.g.position.set(m0 + t * .3, Math.sin(t * Math.PI) * .7 + Math.sqrt(7.29 - z * z) - 2.7, z); me.g.rotation.x = Math.asin(z / 2.7); F3.set(x1 - t * 1.1, y1 * (1 - t), 0); foe.g.rotation.z = Math.sin(t * Math.PI) * .5; }); fx.dust(V(F3.x, .1)); snd('land'); }
      else if (ok) { S.slow = .2; S.punch = 1; await real(.1); S.slow = 1; await strike(me, foe, 'lift', true); }
    }
    foe.p.walk = foe.p.crouch = foe.p.nod = 0; hum(.35); panel.classList.remove('cine');
    if (ok) { hp.foe -= M.back; S.shake = .3; if (foeId !== 'hornet') { snd('hit'); fx.impact(V(F3.x - .5, .6), { power: .8, dir: 1, kind: 'hit' }); } shout(M.win, `做得好　-${M.back}`, 'crit'); charged(G.good * 2); }
    else { const d = Math.round(M.hurt * lost * k); hp.me -= d; S.shake = .35; snd('hit'); snd('hurt'); fx.impact(V(me.g.position.x + .5, .7), { power: .8, dir: -1, kind: 'hit' }); shout(M.lose, `-${d}`); charged(G.hurt); const x = me.g.position.x; anim(.3, t => { me.g.position.x = x - Math.sin(t * Math.PI) * .5; }); }
    draw();
  }
  // 螞蟻爬上身：點一下撥掉一隻，傳回還剩幾隻
  async function brush({ n, sec }) {
    const box = document.createElement('div'), q = V(me.g.position.x, .7).project(cam), room = innerHeight - panel.offsetHeight, W = innerWidth, sx = Math.min(1.25, (W - 80) / 230), sy = Math.min(1, (room - 130) / 200); let left = n, idle = 1.5, t = sec, last = S.clock;
    box.className = 'bugs'; const cx = clamp((q.x + 1) / 2 * W, 115 * sx + 36, W - 115 * sx - 36), cy = clamp((1 - q.y) / 2 * innerHeight, 70 + 90 * sy, room - 40 - 72 * sy);
    for (const [x, y] of [[0, -80], [82, -28], [-82, -24], [48, 62], [-50, 66]].slice(0, n)) {
      const b = document.createElement('button'); b.className = 'bug'; b.setAttribute('aria-label', '撥掉螞蟻'); b.style.cssText = `left:${cx + x * sx}px;top:${cy + y * sy}px;--r:${Math.random() * 360 | 0}deg;--d:${-Math.random()}s`; b.innerHTML = ANT;
      press(b, () => { if (b.classList.contains('off')) return; b.classList.add('off'); left--; snd('tap'); snd('step'); }); box.append(b);
    }
    ui.append(box);
    while (left > 0 && t > 0) { await wait(0); const dt = S.clock - last; last = S.clock; if (left < n || (idle -= dt) <= 0) t -= dt; const j = Math.sin(S.clock * 30) * .05; me.g.position.z = j; me.g.rotation.y = j * 1.5; foe.p.walk = .6; }
    await wait(.15); box.remove(); quiet = performance.now() + 450; return left;
  }
  // 平手連打：兩邊卡住，點得快就把對手往後頂；對手也會一直頂回來
  async function tug(pull, head, { a = '平手！', b = '兩邊卡住了', tip = '把牠推回去！', to = f => at(f) } = {}) {
    const box = document.createElement('div'); box.className = 'tug'; box.innerHTML = '<div class="rope" aria-hidden="true"><i></i><b></b></div><button class="mash" aria-label="連打">連打！</button>';
    panel.classList.add('busy'); mv.after(box); const bar = box.querySelector('.rope i'), btn = box.querySelector('.mash'), r = pull * (.85 + Math.random() * .3), T = RULE.tug, fresh = first('tug');
    shout(a, b); tell.textContent = (fresh ? '一直點按鈕，' : '快點按鈕，') + tip;
    let pos = head ? T.head : 0, seen = pos, left = T.sec, idle = fresh ? 2.5 : 1, n = 0, last = S.clock;
    press(btn, () => { n++; pos = Math.min(1, pos + T.tap); S.shake = Math.max(S.shake, .07); snd('step', { power: .5 + n * .03, pan: -.2 }); if (n % 2) fx.chips(V(seen * 1.1, .25), { power: .35, dir: 1 }); btn.classList.toggle('beat'); });
    btn.focus({ preventScroll: true });
    while (left > 0 && pos < 1 && pos > -1) {
      await wait(0); const dt = S.clock - last; last = S.clock;
      if (n || (idle -= dt) <= 0) { left -= dt; pos -= r * dt; }                  // 還沒開始點，對手先等一下
      seen += (pos - seen) * Math.min(1, dt * 14); const j = Math.sin(S.clock * 38) * .03;
      for (const f of [me, foe]) { f.p.walk = .8; f.p.crouch = .5; f.g.position.x = to(f, seen) + (f === me && to.length > 1 ? 0 : seen * 1.1) + j; }
      bar.style.width = 50 + seen * 50 + '%'; box.style.setProperty('--left', clamp(left / T.sec, 0, 1));
    }
    box.remove(); panel.classList.remove('busy'); tell.textContent = ''; quiet = performance.now() + 900; snd('clash', { power: .8 }); return pos > 0;          // 還在連點的手指別誤觸「先離開」
  }
}
// 樹液補給站：答對回血，下一次成功攻擊 1.5 倍；答錯不扣分，只看解說
let bag = [];
function quiz(hp, max) {
  if (!bag.length) bag = [...QUIZ].sort(() => Math.random() - .5);
  const q = bag.pop(), old = ui.querySelector('.panel'), p = document.createElement('section'); p.className = 'panel'; old.style.display = 'none'; $('#say').innerHTML = '';
  p.innerHTML = `<p class="perk">樹液補給站：答對可以補體力</p><h2>${q.q}</h2><div class="opts">${[...q.a].sort(() => Math.random() - .5).map(a => `<button data-v="${a}">${a}</button>`).join('')}</div>`; old.before(p);
  return new Promise(r => on('.opts button', (v, b) => {
    const ok = v === q.a[0]; snd(ok ? 'ok' : 'no'); if (save.n.row < 5) save.n.row = ok ? save.n.row + 1 : 0; store(); if (ok) hp.me = Math.min(max.me, hp.me + RULE.quizHp);
    ui.querySelectorAll('.opts button').forEach(x => { x.disabled = true; if (x.dataset.v === q.a[0]) x.classList.add('ok'); }); if (!ok) b.classList.add('no');
    p.insertAdjacentHTML('beforeend', `<p><b>${ok ? `答對了！體力 +${RULE.quizHp}，下一次成功攻擊 1.5 倍。` : '沒關係，記住就好。'}</b>${q.why}</p><button class="go">繼續對戰</button>`);
    p.querySelector('.go').onclick = () => { snd('tap'); quiet = performance.now() + 450; p.remove(); old.style.display = ''; r(ok); };
  }, true));
}

// ---------- 圖鑑 ----------
function dex(id, stage = 'adult') {
  halt(); const b = BEETLES[id] || FOES[id], known = save.seen.includes(id);
  if (stage === 'adult') pedestal(id, !known);
  else { place('cave'); ambience('cave'); const o = model(stage, BEETLES[id] ? id : 'kabuto'); o.scale.setScalar(1); o.rotation.set(0, 0, 0); o.position.set(0, stage === 'pupa' ? .12 : 0, .1); put(o); look({ w: 3.5, h: 3.9, e: .1, a: 0, ty: 0, free: true }); S.tick = () => { const y = o.rotation.y = Math.sin(S.clock * .5) * .5 - (stage === 'pupa' ? 0 : 1.2), k = stage === 'pupa' ? 0 : stage === 'larva' ? .4 : .8; o.position.x = Math.sin(y) * k; }; }
  html(`<div></div><section class="panel dex"><div class="pick">${[...Object.keys(BEETLES), ...WAVES].map(i => `<button data-v="${i}" class="b ${i === id && stage === 'adult' ? 'on' : ''}">${save.seen.includes(i) ? (BEETLES[i] || FOES[i]).name : '還沒遇到'}</button>`).join('')}</div>
    <div class="pick">${ORDER.slice(0, 3).map(s => `<button data-v="${s}" class="s ${s === stage ? 'on' : ''}">${STAGES[s].name}</button>`).join('')}</div>
    ${stage !== 'adult' ? `<h2>${STAGES[stage].name}</h2><p>${STAGES[stage].fact}</p>${todo(stage, id)}` : known ? `<div><h2>${b.name}</h2><span class="latin">${b.latin}，${b.home || b.kind}</span></div><ul class="facts">${b.facts.map(f => `<li>${f}</li>`).join('')}</ul>` : '<h2>這是誰的影子？</h2><p>在對戰中遇到牠，或掃小卡召喚牠，就能看到資料。</p>'}
    <button class="alt" id="hm">回首頁</button></section>`);
  on('.b', v => dex(v)); on('.s', v => dex(id, v)); on('#hm', home); ui.querySelectorAll('.pick .on').forEach(x => { const p = x.parentNode; p.scrollLeft = x.offsetLeft - p.offsetLeft - 40; });
}

// ---------- 開始：QR Code 網址結尾是「#甲蟲-階段」，例如 #hercules-pupa ----------
// 甲蟲：kabuto titanus siva hercules；階段：larva prepupa pupa adult。只寫甲蟲就當作蛹，只寫階段就抽一隻。
function route() {
  const w = location.hash.slice(1).toLowerCase().split('-'), who = w.find(x => Object.hasOwn(BEETLES, x)), s = w.find(x => ORDER.includes(x)) || (who && 'pupa');
  if (!s) return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* 保留網址也沒關係 */ }   // 重新整理不會重複召喚
  summon(s, who); return true;
}
addEventListener('hashchange', route);
look({ w: 4.3, h: 3.3, e: .42, a: 0, ty: .55, d: 9 }); size(); place('log');
if (!route()) home();
run();
