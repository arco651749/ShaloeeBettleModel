// 遊戲內容都在這裡：改文字、數值、題目只要動這個檔案。
export const DEMO = true;   // true：首頁可直接點卡片試玩。正式上線改成 false，就只能掃卡片召喚。

export const MOVES = {
  ram:  { name: '衝撞', beats: 'lift', why: '還沒壓低身體，就被撞開了', color: '#c8452b' },
  lift: { name: '挑起', beats: 'hold', why: '從肚子下方撬起來，抓再緊也沒用', color: '#2f7d4f' },
  hold: { name: '抓牢', beats: 'ram',  why: '爪子緊抓樹皮，撞不動，馬上反推', color: '#2c5f9e' },
};
// 對手出招前的動作提示
// ---------- 資料還沒找齊的地方：遊戲會顯示「待補圖／待補資料」 ----------
// 找到圖後：檔案放 img/card-甲蟲-階段.webp（290×440，例如 img/card-siva-larva.webp），再把階段寫進 cards。
// 遊戲裡的立體模型照資料做好、確認過以後，把階段寫進 models。
// 照網路資料先做、還沒請專家確認的，寫在 check（顯示「待專家確認」和做了哪些特徵）；確認後刪掉 check，改寫進 models。
export const READY = {
  kabuto:   { cards: [], models: ['pupa', 'adult'], check: { larva: '頭黑褐色，毛比較多，氣孔很明顯', prepupa: '頭黑褐色，身體變黃、變皺、拉長' } },
  titanus:  { cards: [], models: ['pupa', 'adult'], check: { larva: '頭橘色，毛比較少', prepupa: '頭橘色，身體變黃、變皺、拉長' } },
  siva:     { cards: [], models: ['pupa', 'adult'], check: { larva: '頭偏黃又圓，身體後半段膨大', prepupa: '頭偏黃又圓，身體變黃、變皺、拉長' } },
  hercules: { cards: [], models: ['pupa', 'adult'], check: { larva: '頭黑褐色，體型特別大', prepupa: '頭黑褐色，體型特別大，身體變黃、變皺、拉長' } },
};
export const STAGES = {
  larva:   { name: '幼蟲', perk: '體力 +15', hp: 15, fact: '幼蟲住在腐葉土或朽木裡，每天大吃。成蟲長得多大，幾乎就看幼蟲時吃得好不好。', act: '點一點，餵牠吃腐葉土' },
  prepupa: { name: '前蛹', perk: '抓牢 +6', move: 'hold', fact: '幼蟲吃飽後會做一個光滑的小房間，叫「蛹室」。舊皮裡面，蛹的身體正在成形。', act: '點一點，幫牠把蛹室壓牢' },
  pupa:    { name: '蛹', perk: '挑起 +6', move: 'lift', fact: '蛹不吃也不喝，身體裡正在重新組裝，角、腳和翅膀都看得到形狀了。這時最怕被打擾，挖到蛹室要輕輕蓋回去。', act: '點一點，牠會扭動肚子' },
  adult:   { name: '羽化成蟲', perk: '衝撞 +6', move: 'ram', fact: '剛羽化的翅鞘是乳白色、軟軟的，要慢慢變硬、變深色。這就是「羽化」。' },
};
export const ORDER = ['larva', 'prepupa', 'pupa', 'adult'];

export const BEETLES = {
  kabuto:   { name: '獨角仙', latin: 'Trypoxylus dichotomus', home: '台灣', reach: 2.15, hp: 100, pow: { ram: 26, lift: 33, hold: 24 }, 
    facts: ['只有雄蟲有角，雌蟲沒有。', '從卵到成蟲死亡大約一年，成蟲在野外通常只活一、兩個月。', '用刷子一樣的嘴巴舔樹液，不會咬人吸血。'] },
  titanus:  { name: '扁鍬形蟲', latin: 'Dorcus titanus', home: '台灣', reach: 2.4, hp: 104, pow: { ram: 25, lift: 25, hold: 33 }, 
    facts: ['頭上的「夾子」不是角，是長得很大的大顎。', '雄蟲約 3 到 7 公分，在台灣平地就找得到。', '身體很扁，可以躲進樹縫和樹洞。'] },
  siva:     { name: '鬼豔鍬形蟲', latin: 'Odontolabis siva', home: '台灣', reach: 2.65, hp: 98, pow: { ram: 32, lift: 24, hold: 30 },
    facts: ['大型的鍬形蟲，雄蟲最長可以到 9 公分左右。', '同樣是雄蟲，大顎卻有長有短，分成三種牙型。', '夏天的 7、8 月最多，晚上會飛向燈光，也會來吃樹液。', '真正的鬼豔鍬形蟲，翅鞘亮得像鏡子一樣喔！'] },
  hercules: { name: '長戟大兜蟲', latin: 'Dynastes hercules', home: '中南美洲', reach: 2.95, hp: 108, pow: { ram: 32, lift: 31, hold: 24 }, 
    facts: ['連角一起算，最長可以到 17 公分左右。', '翅鞘乾燥時是黃綠色，空氣潮濕時會變黑。', '牠住在中南美洲。外國甲蟲不可以在台灣放生，會影響本土昆蟲。'] },
};

// 依序出場的反派。tell：出招前的動作提示
export const FOES = {
  ants:      { bye: '螞蟻大軍收隊回家了', name: '螞蟻大軍', latin: 'Formicidae', kind: '昆蟲，6 隻腳', reach: 2.1, big: 1.2, hp: 195, pow: { ram: 24, lift: 20, hold: 21 },
    intro: '一大群螞蟻聞到樹液，排隊衝過來了！',
    facts: ['螞蟻會留下氣味當路標，叫同伴一起來搬食物。', '牠們會搬走死掉的蟲和掉落的種子，是森林的清潔隊。'],
    tell: { ram: ['螞蟻排成一列，準備往前衝'], lift: ['螞蟻壓低身體，想鑽到你肚子下'], hold: ['螞蟻互相勾住，結成一團'] } },
  spider:    { bye: '跳蛛轉身走了', name: '跳蛛', latin: 'Salticidae', kind: '蛛形類，8 隻腳，不是昆蟲', reach: 2.5, big: 1.3, hp: 205, pow: { ram: 29, lift: 25, hold: 22 },
    intro: '毛茸茸的小獵人，睜著大眼睛跳過來了！',
    facts: ['牠有 8 隻眼睛，正面兩顆特別大，看東西很清楚。', '牠不結網抓蟲，是看準獵物直接跳過去。起跳前會先黏一條絲，像安全繩一樣。'],
    tell: { ram: ['蜘蛛後腳一縮，準備撲過來'], lift: ['蜘蛛身體壓得很低，毒牙往下探'], hold: ['蜘蛛八隻腳張開，牢牢踩住樹皮'] } },
  centipede: { bye: '大蜈蚣爬走了', name: '大蜈蚣', latin: 'Scolopendra subspinipes', kind: '多足類，不是昆蟲', reach: 2.5, big: 1.5, zoom: 1.9, mid: 1.5, hp: 215, pow: { ram: 26, lift: 25, hold: 32 },
    intro: '樹皮下鑽出好多隻腳，大蜈蚣來了！',
    facts: ['牠有 21 對腳，每一節身體長一對。', '頭邊的毒爪是第一對腳變成的，被咬會很痛，看到不要用手碰。'],
    tell: { ram: ['蜈蚣縮起身體，像彈簧一樣要往前衝'], lift: ['蜈蚣把頭壓低，想鑽到你下面'], hold: ['蜈蚣所有的腳都扣進樹皮'] } },
  mantis:    { bye: '魔花螳螂飛走了', name: '魔花螳螂', latin: 'Idolomantis diabolica', kind: '昆蟲，6 隻腳', reach: 2.6, big: 1.75, zoom: 1.15, ty: 1.55, hp: 225, pow: { ram: 28, lift: 26, hold: 32 },
    intro: '像一朵花突然張開！魔花螳螂擋住去路！',
    facts: ['牠是世界上最大型的螳螂之一，雌蟲可以長到大約 13 公分。', '遇到危險時，牠會舉起前腳，露出鮮豔的顏色，想把敵人嚇跑。', '牠是會模仿花的螳螂，安靜等蟲靠近，再伸出前腳抓住。', '牠住在非洲東部。外國昆蟲不可以在台灣放生，會影響本土昆蟲。'],
    tell: { ram: ['螳螂身體往前傾，準備揮出前腳'], lift: ['螳螂壓低身體，鐮刀往下面伸'], hold: ['螳螂把前腳收在胸前，等著抓住你'] } },
  hornet:    { bye: '大黃蜂飛走了', name: '大黃蜂', latin: 'Vespa mandarinia', kind: '昆蟲，6 隻腳', boss: true, reach: 2.55, big: 1.6, zoom: 1.4, hp: 240, pow: { ram: 33, lift: 30, hold: 27 },
    intro: '最強的對手！大黃蜂也想獨占樹液！',
    facts: ['牠是虎頭蜂的一種，正式名字叫中華大虎頭蜂，會聚在樹液旁趕走別的虎頭蜂。', '看到虎頭蜂或蜂窩，不揮手、不大叫，安靜離開。如果被一群追，護住頭快跑，找大人幫忙。', '牠會捕捉很多昆蟲，幫森林維持平衡。'],
    tell: { ram: ['大黃蜂往後飛高，準備俯衝'], lift: ['大黃蜂壓低身體，想從下面攻擊'], hold: ['大黃蜂降落，六隻腳抓緊樹皮'] } },
};
export const WAVES = ['ants', 'spider', 'centipede', 'mantis', 'hornet'];

// 必殺技：名字，加一句真實行為
export const SPECIALS = {
  kabuto:   { name: '犄角過肩摔', real: '真的獨角仙會把長角伸到對手肚子下，整隻撬起來甩出去' },
  titanus:  { name: '鐵顎緊鎖', real: '真的雄扁鍬形蟲會張開大顎威嚇，再用大顎夾對手' },
  siva:     { name: '長牙大剪刀', real: '真的鬼豔鍬形蟲打架時，會用又長又彎的大顎夾住對手' },
  hercules: { name: '雙角夾擊', real: '真的長戟大兜蟲會用上下兩支角，像夾子一樣把對手夾起來' },
};

// 對手絕招：體力剩一半時用一次。hurt：沒擋住扣多少（螞蟻是每一隻），back：成功時對手扣多少
export const TRICKS = {
  ants:      { name: '爬滿全身！', tip: '點螞蟻，把牠們撥下去', real: '真的螞蟻會一大群爬上去，用數量對付大塊頭', win: '全部撥下去了！', lose: '好癢好癢！', hurt: 7, back: 16, n: 5, sec: 4 },
  spider:    { name: '飛撲！', tip: '圈圈疊在一起時點一下，躲開牠', real: '真的跳蛛會先看準距離，再一口氣撲過去', win: '躲開了！', lose: '被撲到了！', hurt: 26, back: 18 },
  centipede: { name: '全身纏繞！', tip: '一直點按鈕，掙脫牠', real: '真的蜈蚣會用好多隻腳抱住獵物', win: '掙脫了！', lose: '纏得好緊！', hurt: 26, back: 20 },
  mantis:    { name: '鐮刀快斬！', tip: '圈圈疊在一起時點一下，躲開牠', real: '真的螳螂出手抓蟲，最快不到 0.1 秒', win: '躲開了！', lose: '被抓到了！', hurt: 29, back: 24 },
  hornet:    { name: '高空俯衝！', tip: '圈圈疊在一起時點一下，反擊牠', real: '真的大黃蜂很強勢，會在樹液旁趕走別的蟲', win: '反擊成功！', lose: '被撞到了！', hurt: 32, back: 28 },
};

// 獎章：mark 是獎章上的字，how 是拿到的方法
export const MEDALS = {
  special: { mark: '必', name: '必殺初體驗', how: '第一次放出必殺技' },
  aim:     { mark: '準', name: '神準時機', how: '看準時機成功 10 次' },
  tug:     { mark: '力', name: '大力士', how: '平手連打贏 5 次' },
  quiz:    { mark: '博', name: '昆蟲小博士', how: '連續答對 5 題' },
  safe:    { mark: '安', name: '全員平安', how: '帶隊友出戰，沒有人倒下就贏' },
  foes:    { mark: '探', name: '森林偵探', how: '五種對手都遇到過' },
  heroes:  { mark: '聚', name: '甲蟲大集合', how: '四種甲蟲都變身成功' },
  cards:   { mark: '卡', name: '小卡收藏家', how: '四張進化小卡都掃過' },
  home:    { mark: '守', name: '家園守護者', how: '五種對手都擋下來，守住一輪' },
  stars:   { mark: '星', name: '滿天星', how: '每一關都拿到 3 顆星' },
  level5:  { mark: '長', name: '快快長大', how: '一隻甲蟲升到 5 級' },
  level10: { mark: '王', name: '甲蟲王者', how: '一隻甲蟲升到 10 級' },
};

// ---------- 數值規則（遊戲和平衡測試共用這一份） ----------
// 三招同時出＝平手連打；衝鋒時看準時機＝會心一擊或擋下來；必殺量表滿 100 就能放必殺技
export const RULE = {
  boost: 1.5, crit: 1.5, block: .5, special: 2, quizHp: 25,
  gauge: { hit: 22, good: 10, quiz: 25, tug: 24, hurt: 12 },
  tug: { sec: 2.5, tap: .13, head: .25, dmg: .7, hurt: 10 },                // 每點一下前進多少；看準時機先領先多少；贏了的傷害倍率；輸了扣多少
};
export const LEVELS = 10, need = l => 25 + l * 15;                          // 從 l 級升下一級要的經驗
export function level(xp = 0) { let l = 1; while (l < LEVELS && xp >= need(l)) xp -= need(l++); return { l, xp, need: l < LEVELS ? need(l) : 0 }; }
export const XPMAX = Array.from({ length: LEVELS - 1 }, (_, i) => need(i + 1)).reduce((a, b) => a + b);
export const xpGain = (won, wave) => won ? 40 + wave * 10 : 20;             // 輸了也會長大
export function heroStat(id, card, all, xp) {
  const A = BEETLES[id], st = STAGES[card] || STAGES.adult, up = level(xp).l - 1, pow = {};
  for (const m in MOVES) pow[m] = A.pow[m] + up + (all || st.move === m ? 6 : 0);
  return { hp: A.hp + up * 3 + (all ? 15 : st.hp || 0), pow };
}
// 對手：隊友越多、守住越多輪，就越強；越後面假動作越多
// lost：同一關連輸幾次，對手就悄悄放輕鬆一點
export function foeStat(wave, lap, team, lost = 0) {
  const B = FOES[WAVES[wave]], k = Math.min(8, lap), t = team - 1;
  return { hp: Math.round((B.hp * (1 + t * .22) + k * 16) * (1 - Math.min(3, lost) * .08)), force: 1.8 * (1 + t * .4) + k * .05, honest: Math.max(.42, [.85, .75, .65, .55, .46][wave] - k * .05), pull: [.32, .38, .44, .47, .5][wave] + k * .015 };
}

// a[0] 是正確答案，畫面上會自動打亂
export const QUIZ = [
  { q: '甲蟲一生的順序，哪個才對？', a: ['卵、幼蟲、蛹、成蟲', '卵、蛹、幼蟲、成蟲', '幼蟲、卵、蛹、成蟲'], why: '甲蟲是「完全變態」，一定會經過蛹期。' },
  { q: '蛹在蛹室裡吃什麼？', a: ['什麼都不吃', '樹液', '腐葉土'], why: '蛹不吃不喝，靠幼蟲時存下的養分變身。' },
  { q: '鍬形蟲頭上的大夾子其實是？', a: ['大顎', '犄角', '前腳'], why: '那是特別發達的大顎，也就是嘴巴的一部分。' },
  { q: '獨角仙的哪一種有大大的角？', a: ['雄蟲', '雌蟲', '兩種都有'], why: '雄蟲用角搶地盤和搶樹液，雌蟲沒有角。' },
  { q: '獨角仙成蟲最愛吃什麼？', a: ['樹液', '樹葉', '蚊子'], why: '牠們用刷子一樣的嘴巴舔樹液。' },
  { q: '獨角仙的幼蟲吃什麼長大？', a: ['腐葉土', '新鮮花瓣', '小螞蟻'], why: '牠們吃腐爛的落葉和木屑，是森林的清潔隊。' },
  { q: '下面哪一個才是昆蟲？', a: ['大黃蜂', '蜘蛛', '蜈蚣'], why: '昆蟲有 6 隻腳。蜘蛛有 8 隻，蜈蚣更多，都不是昆蟲。' },
  { q: '螞蟻怎麼告訴同伴哪裡有食物？', a: ['留下氣味當路標', '大聲喊叫', '發出亮光'], why: '同伴聞著氣味走，所以會排成一條線。' },
  { q: '在野外看到虎頭蜂，怎麼做最安全？', a: ['不揮手、不大叫，安靜離開', '揮手趕走牠', '拿石頭丟蜂窩'], why: '揮手和拍打會讓牠以為你要攻擊。如果被一群追，就要護住頭快跑。' },
  { q: '跳蛛怎麼抓獵物？', a: ['看準了跳過去', '結網等獵物', '用尾巴刺'], why: '牠靠大眼睛看準距離，起跳前還會先黏一條安全絲。' },
  { q: '昆蟲有幾隻腳？', a: ['6 隻', '8 隻', '10 隻'], why: '昆蟲都是 6 隻腳。8 隻腳的蜘蛛不是昆蟲。' },
  { q: '挖土時不小心挖到蛹室，該怎麼辦？', a: ['輕輕蓋回去，不打擾牠', '拿出來洗乾淨', '餵牠喝水'], why: '蛹室壞掉，蛹可能無法順利羽化。' },
  { q: '剛羽化的獨角仙，翅鞘是什麼顏色？', a: ['乳白色', '深咖啡色', '綠色'], why: '剛出來又白又軟，之後才慢慢變硬變深。' },
  { q: '在野外遇到台灣長臂金龜，可以怎麼做？', a: ['看看就好，不要抓', '帶回家養', '賣給同學'], why: '牠是保育類動物，受法律保護。' },
  { q: '不想養外國甲蟲了，可以放到山上嗎？', a: ['不可以，會影響本土昆蟲', '可以，牠會很開心', '下雨天才可以'], why: '外來種可能搶食物，還會和本土甲蟲雜交，不能放生。' },
  { q: '甲蟲硬硬的翅鞘有什麼用？', a: ['保護身體和裡面的後翅', '拿來游泳', '發出亮光'], why: '真正用來飛的是藏在裡面、薄薄的後翅。' },
  { q: '成蟲的體型大小，主要由什麼時候決定？', a: ['幼蟲時吃得好不好', '成蟲喝多少樹液', '羽化後曬多久太陽'], why: '成蟲外殼硬了就不再長大，所以幼蟲時期最重要。' },
];
