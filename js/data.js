// ゲームデータ定義

export const MAN = 10000;      // 1万円
export const OKU = 100000000;  // 1億円

export const WEEK_SEC = 10;    // 1倍速で1週間が何秒か
export const START_MONEY = 3000 * MAN;

export const SEASONS = {
  spring: { name: '春', icon: '🌸' },
  summer: { name: '夏', icon: '🌻' },
  autumn: { name: '秋', icon: '🍁' },
  winter: { name: '冬', icon: '⛄' },
};
export function seasonOf(month) {
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  if (month >= 9 && month <= 11) return 'autumn';
  return 'winter';
}

// ---- 車両 ----
// speed: km/h, cap: 1両あたり定員, cars: 初期両数, max: 最大両数
export const TRAINS = {
  steam: {
    name: 'ポッポ号', kind: '蒸気機関車', price: 600 * MAN, upkeep: 8 * MAN, speed: 60,
    cap: 30, cars: 3, max: 5, fare: 1.0, comfort: 1, carPrice: 120 * MAN, locoCap: false,
    style: 'steam', color: 0x2b2b30, stripe: 0xc0392b, coach: 0x8e3b2f, roof: 0x3a3a3a,
    desc: 'もくもく煙をはく、はじまりの機関車。',
  },
  diesel: {
    name: 'のはら号', kind: 'ディーゼルカー', price: 1200 * MAN, upkeep: 12 * MAN, speed: 90,
    cap: 50, cars: 2, max: 4, fare: 1.0, comfort: 2, carPrice: 250 * MAN,
    style: 'round', color: 0xf2e6c9, stripe: 0xe67e22, roof: 0x9aa3a8,
    desc: '田舎道もすいすい走る、気動車。',
  },
  commuter: {
    name: 'まちかぜ', kind: '通勤電車', price: 2500 * MAN, upkeep: 20 * MAN, speed: 110,
    cap: 90, cars: 4, max: 8, fare: 1.0, comfort: 2, carPrice: 350 * MAN,
    style: 'flat', color: 0xdfe6ea, stripe: 0x27ae60, roof: 0xb8c0c4,
    desc: 'たくさん乗れる通勤の味方。',
  },
  express: {
    name: 'はしり号', kind: '急行', price: 4000 * MAN, upkeep: 30 * MAN, speed: 140,
    cap: 70, cars: 4, max: 7, fare: 1.3, comfort: 3, carPrice: 500 * MAN,
    style: 'round', color: 0xf5f0e6, stripe: 0x2c6fbb, roof: 0x8d99a0,
    desc: '速くて快適、運賃も少し高め。',
  },
  scenic: {
    name: 'ゆうひ号', kind: '観光列車', price: 5000 * MAN, upkeep: 35 * MAN, speed: 100,
    cap: 40, cars: 3, max: 5, fare: 2.0, comfort: 5, carPrice: 700 * MAN, tourism: 1.6,
    style: 'scenic', color: 0x7a1f2b, stripe: 0xd4a640, roof: 0x4a1a20,
    desc: '大きな窓の観光列車。観光地の駅で大人気。',
  },
  limited: {
    name: 'みらい', kind: '特急', price: 7000 * MAN, upkeep: 45 * MAN, speed: 170,
    cap: 60, cars: 5, max: 8, fare: 1.6, comfort: 4, carPrice: 800 * MAN,
    style: 'limited', color: 0xfafafa, stripe: 0xe74c3c, roof: 0xdedede,
    desc: '流線形の特急。遠くの町へひとっ飛び。',
  },
  bullet: {
    name: 'ほしかぜ', kind: '高速鉄道', price: 15000 * MAN, upkeep: 80 * MAN, speed: 300,
    cap: 80, cars: 6, max: 8, fare: 2.2, comfort: 4, carPrice: 1500 * MAN,
    style: 'bullet', color: 0xffffff, stripe: 0x1f5fbf, roof: 0xf0f0f0,
    desc: '時速300kmの夢の超特急。',
  },
  maglev: {
    name: 'ソラノカナタ', kind: 'リニア', price: 30000 * MAN, upkeep: 150 * MAN, speed: 500,
    cap: 70, cars: 5, max: 8, fare: 3.0, comfort: 5, carPrice: 3000 * MAN,
    style: 'maglev', color: 0xf4f6f8, stripe: 0x7d3cff, roof: 0xe6e9ee,
    desc: '浮いて走る未来の列車。',
  },
};
export const TRAIN_ORDER = ['steam', 'diesel', 'commuter', 'express', 'scenic', 'limited', 'bullet', 'maglev'];

// ---- 駅 ----
export const STATION_LEVELS = [
  null,
  { name: '小さな駅', cost: 200 * MAN, radius: 3.5, cap: 200, upkeep: 2 * MAN },
  { name: 'ふつうの駅', cost: 900 * MAN, radius: 4.5, cap: 450, upkeep: 5 * MAN, research: 'station2' },
  { name: '大きな駅', cost: 3000 * MAN, radius: 5.5, cap: 1000, upkeep: 12 * MAN, research: 'station3' },
  { name: 'ターミナル駅', cost: 9000 * MAN, radius: 6.5, cap: 2500, upkeep: 30 * MAN, research: 'station4' },
];

// ---- 線路 ----
export const TRACK_COST = 6 * MAN;          // 1マスあたり
export const TRACK_UPKEEP = 0.3 * MAN;      // 1マス/月
export const DEMOLISH_COST = 15 * MAN;      // 建物立ち退き
export const BRIDGE_MULT = [4, 2.5];        // [通常, 橋梁技術]
export const TUNNEL_MULT = [7, 4];          // [通常, トンネル技術]

// 運賃
export const FARE_BASE = 1500;
export const FARE_PER_TILE = 250;
export const FARE_LEVELS = [
  { name: '安め', mult: 0.8, demand: 1.25, pop: 0.6 },
  { name: 'ふつう', mult: 1.0, demand: 1.0, pop: 0 },
  { name: '高め', mult: 1.3, demand: 0.75, pop: -0.8 },
];

// ---- 施設 ----
// spend: 駅の乗降1人あたりの売上(円), attract: 乗客増加率, size: 1 or 2
export const FACILITIES = {
  kiosk:    { name: '売店', icon: '🏪', cost: 100 * MAN, upkeep: 2 * MAN, spend: 260, attract: 0.03, size: 1, color: 0xff8a3d, desc: '駅前の小さなお店。' },
  vending:  { name: '自販機コーナー', icon: '🥤', cost: 30 * MAN, upkeep: 0.5 * MAN, spend: 90, attract: 0.01, size: 1, color: 0xe74c3c, desc: 'ちょっとひと息。' },
  soba:     { name: '立ち食いそば', icon: '🍜', cost: 200 * MAN, upkeep: 4 * MAN, spend: 420, attract: 0.04, size: 1, color: 0x8e5a2b, desc: '急ぐ人の朝ごはん。' },
  ekiben:   { name: '駅弁屋', icon: '🍱', cost: 250 * MAN, upkeep: 4 * MAN, spend: 520, attract: 0.04, size: 1, color: 0xc0392b, desc: '旅のおともにお弁当。' },
  tea:      { name: 'お茶屋', icon: '🍵', cost: 150 * MAN, upkeep: 3 * MAN, spend: 300, attract: 0.03, size: 1, color: 0x5d8a3a, desc: '香りのよいお茶。' },
  flowerbed:{ name: '花壇', icon: '🌷', cost: 20 * MAN, upkeep: 0.2 * MAN, spend: 0, attract: 0.02, size: 1, color: 0xf06292, pop: 0.05, desc: '駅前を彩る花。人気度が少し上がる。' },
  park:     { name: '公園', icon: '🌳', cost: 120 * MAN, upkeep: 1 * MAN, spend: 0, attract: 0.06, size: 1, color: 0x4caf50, pop: 0.08, desc: '憩いの場。駅の魅力アップ。' },
  parking:  { name: '駐車場', icon: '🅿️', cost: 300 * MAN, upkeep: 2 * MAN, spend: 60, attract: 0.0, catch: 0.2, size: 1, color: 0x607d8b, desc: '駅の利用圏人口が20%増える。' },
  bus:      { name: 'バスターミナル', icon: '🚌', cost: 400 * MAN, upkeep: 3 * MAN, spend: 80, attract: 0.0, catch: 0.3, size: 1, color: 0xf1c40f, desc: '駅の利用圏人口が30%増える。' },
  ramen:    { name: 'ラーメン屋', icon: '🍥', cost: 400 * MAN, upkeep: 6 * MAN, spend: 800, attract: 0.05, size: 1, color: 0xd35400, research: 'food', desc: '行列のできる名店。' },
  cafe:     { name: 'カフェ', icon: '☕', cost: 500 * MAN, upkeep: 7 * MAN, spend: 750, attract: 0.05, size: 1, color: 0x795548, research: 'food', desc: 'おしゃれなカフェ。' },
  bakery:   { name: 'パン屋', icon: '🥐', cost: 350 * MAN, upkeep: 5 * MAN, spend: 560, attract: 0.04, size: 1, color: 0xe0a458, research: 'food', desc: '焼きたての香り。' },
  sushi:    { name: '寿司屋', icon: '🍣', cost: 800 * MAN, upkeep: 10 * MAN, spend: 1400, attract: 0.05, size: 1, color: 0x34495e, research: 'food', desc: '海辺の駅だと売上アップ。', coast: 1.5 },
  conveni:  { name: 'コンビニ', icon: '🏬', cost: 600 * MAN, upkeep: 8 * MAN, spend: 680, attract: 0.06, size: 1, color: 0x2e86de, research: 'shop', desc: 'なんでもそろう。' },
  books:    { name: '本屋', icon: '📚', cost: 450 * MAN, upkeep: 6 * MAN, spend: 560, attract: 0.04, size: 1, color: 0x16a085, research: 'shop', desc: '電車のおともに一冊。' },
  florist:  { name: '花屋', icon: '💐', cost: 300 * MAN, upkeep: 4 * MAN, spend: 480, attract: 0.04, size: 1, color: 0xff6f91, research: 'shop', desc: '色とりどりの花束。' },
  cake:     { name: 'ケーキ屋', icon: '🍰', cost: 400 * MAN, upkeep: 5 * MAN, spend: 650, attract: 0.04, size: 1, color: 0xf8a5c2, research: 'shop', desc: 'おみやげにぴったり。' },
  hotel:    { name: 'ホテル', icon: '🏨', cost: 2000 * MAN, upkeep: 25 * MAN, spend: 2200, attract: 0.10, tourists: 40, size: 1, color: 0x9b59b6, research: 'tourism', desc: '観光客を呼びこむ。' },
  ryokan:   { name: '温泉旅館', icon: '♨️', cost: 3000 * MAN, upkeep: 30 * MAN, spend: 3200, attract: 0.10, tourists: 60, size: 1, color: 0x6d4c41, research: 'tourism', desc: '山の近くだと売上アップ。', mountain: 1.5 },
  museum:   { name: '美術館', icon: '🖼️', cost: 2500 * MAN, upkeep: 20 * MAN, spend: 1100, attract: 0.08, tourists: 50, size: 1, color: 0xecf0f1, research: 'tourism', pop: 0.15, desc: '文化の香り。人気度アップ。' },
  depart:   { name: '百貨店', icon: '🛍️', cost: 10000 * MAN, upkeep: 80 * MAN, spend: 2800, attract: 0.15, size: 2, color: 0xc0392b, research: 'big', desc: '大きな駅のシンボル。' },
  wheel:    { name: '観覧車', icon: '🎡', cost: 6000 * MAN, upkeep: 40 * MAN, spend: 1500, attract: 0.15, tourists: 120, size: 2, color: 0xff7675, research: 'big', pop: 0.2, desc: 'ゆっくり回る大観覧車。' },
  amuse:    { name: '遊園地', icon: '🎢', cost: 15000 * MAN, upkeep: 100 * MAN, spend: 3600, attract: 0.2, tourists: 220, size: 2, color: 0xfdcb6e, research: 'big', pop: 0.3, desc: '家族連れでにぎわう。' },
  tower:    { name: '展望タワー', icon: '🗼', cost: 8000 * MAN, upkeep: 50 * MAN, spend: 1800, attract: 0.15, tourists: 150, size: 2, color: 0xe17055, research: 'big', pop: 0.2, desc: '街を一望できる。' },
  aquarium: { name: '水族館', icon: '🐬', cost: 12000 * MAN, upkeep: 70 * MAN, spend: 3200, attract: 0.18, tourists: 180, size: 2, color: 0x0984e3, research: 'big', desc: '海辺の駅だと売上アップ。', coast: 1.4 },
};
export const FACILITY_ORDER = ['kiosk', 'vending', 'soba', 'ekiben', 'tea', 'flowerbed', 'park', 'parking', 'bus',
  'ramen', 'cafe', 'bakery', 'sushi', 'conveni', 'books', 'florist', 'cake',
  'hotel', 'ryokan', 'museum', 'depart', 'wheel', 'amuse', 'tower', 'aquarium'];
export const FACILITY_RADIUS = 4; // 駅からこの距離以内に建てられる

// ---- コンボ ----
export const COMBOS = [
  { id: 'tabi', name: '旅のおとも', need: ['ekiben', 'tea'], bonus: 0.5, desc: 'お弁当とお茶で旅気分。' },
  { id: 'asa', name: '朝の通勤', need: ['soba', 'kiosk'], bonus: 0.4, desc: 'さっと食べてさっと買う。' },
  { id: 'hitoiki', name: 'ひと休み', need: ['vending', 'park'], bonus: 0.6, desc: 'ベンチでジュース。' },
  { id: 'hana', name: '花いっぱい', need: ['flowerbed', 'florist'], bonus: 0.6, desc: '駅前が花で満開。' },
  { id: 'gourmet', name: 'グルメ横丁', need: ['ramen', 'soba', 'sushi'], bonus: 0.8, desc: '食べ歩きの名所に。' },
  { id: 'afternoon', name: '午後のひととき', need: ['cafe', 'cake'], bonus: 0.5, desc: 'ケーキと紅茶。' },
  { id: 'dokusho', name: '読書の秋', need: ['books', 'cafe'], bonus: 0.5, desc: '本とコーヒー。' },
  { id: 'oiwai', name: 'お祝いセット', need: ['florist', 'cake'], bonus: 0.5, desc: '記念日はこの駅で。' },
  { id: 'morning', name: '焼きたて朝ごはん', need: ['bakery', 'cafe', 'conveni'], bonus: 0.6, desc: '朝の駅はいい香り。' },
  { id: 'parkride', name: 'パーク&ライド', need: ['parking', 'bus'], bonus: 0.6, desc: '乗りかえ便利な駅。' },
  { id: 'benri', name: '便利な駅前', need: ['conveni', 'bus', 'kiosk'], bonus: 0.6, desc: 'なんでもそろう駅前。' },
  { id: 'yukemuri', name: '湯けむり紀行', need: ['ryokan', 'tea', 'ekiben'], bonus: 0.8, desc: '温泉と名物弁当。' },
  { id: 'omotenashi', name: 'おもてなし', need: ['hotel', 'ekiben', 'kiosk'], bonus: 0.6, desc: '旅人にうれしい駅。' },
  { id: 'bunka', name: '文化の香り', need: ['museum', 'books', 'cafe'], bonus: 0.7, desc: '芸術の街に。' },
  { id: 'date', name: 'デートスポット', need: ['wheel', 'cafe', 'florist'], bonus: 0.8, desc: '恋人たちの聖地。' },
  { id: 'family', name: '家族でおでかけ', need: ['amuse', 'park', 'bakery'], bonus: 0.8, desc: '休日は家族でにぎわう。' },
  { id: 'tokai', name: '都会の休日', need: ['depart', 'tower'], bonus: 0.8, desc: '買い物と絶景。' },
  { id: 'umi', name: '海の幸', need: ['sushi', 'aquarium'], bonus: 0.8, desc: '見て楽しい、食べておいしい。' },
  { id: 'sweets', name: 'スイーツ巡り', need: ['cake', 'bakery', 'depart'], bonus: 0.7, desc: '甘いもの好きの楽園。' },
  { id: 'kankou', name: '観光拠点', need: ['hotel', 'bus', 'tower'], bonus: 0.7, desc: '観光客がぞくぞく。' },
];

// ---- 研究 ----
export const RESEARCH = [
  { id: 'diesel', name: 'ディーゼルカー開発', cost: 300 * MAN, work: 50, desc: '「のはら号」が買えるようになる。', unlockTrain: 'diesel' },
  { id: 'station2', name: '駅舎拡張 Ⅱ', cost: 500 * MAN, work: 60, desc: '駅を「ふつうの駅」に改築できる。' },
  { id: 'food', name: '飲食店舗', cost: 400 * MAN, work: 60, desc: 'ラーメン屋・カフェ・パン屋・寿司屋が建てられる。' },
  { id: 'bridge', name: '橋梁技術', cost: 800 * MAN, work: 80, desc: '橋の建設費が安くなる。' },
  { id: 'commuter', name: '通勤電車開発', cost: 1500 * MAN, work: 120, req: ['diesel'], desc: '「まちかぜ」が買えるようになる。', unlockTrain: 'commuter' },
  { id: 'shop', name: '商業店舗', cost: 1000 * MAN, work: 100, req: ['food'], desc: 'コンビニ・本屋・花屋・ケーキ屋が建てられる。' },
  { id: 'tunnel', name: 'トンネル技術', cost: 1200 * MAN, work: 110, req: ['bridge'], desc: 'トンネルの建設費が安くなる。' },
  { id: 'gate', name: '自動改札', cost: 1500 * MAN, work: 120, req: ['station2'], desc: '停車時間が短くなり、満足度が上がる。' },
  { id: 'express', name: '急行列車開発', cost: 3000 * MAN, work: 170, req: ['commuter'], desc: '「はしり号」が買えるようになる。', unlockTrain: 'express' },
  { id: 'station3', name: '駅舎拡張 Ⅲ', cost: 2500 * MAN, work: 170, req: ['station2'], desc: '駅を「大きな駅」に改築できる。' },
  { id: 'tourism', name: '観光施設', cost: 2500 * MAN, work: 170, req: ['shop'], desc: 'ホテル・温泉旅館・美術館が建てられる。' },
  { id: 'scenic', name: '観光列車開発', cost: 3500 * MAN, work: 200, req: ['express', 'tourism'], desc: '「ゆうひ号」が買えるようになる。', unlockTrain: 'scenic' },
  { id: 'ic', name: 'ICカード', cost: 4000 * MAN, work: 210, req: ['gate'], desc: '運賃収入+10%、人気度アップ。' },
  { id: 'limited', name: '特急列車開発', cost: 6000 * MAN, work: 260, req: ['express'], desc: '「みらい」が買えるようになる。', unlockTrain: 'limited' },
  { id: 'eco', name: '省エネ車両', cost: 5000 * MAN, work: 240, req: ['commuter'], desc: '列車の維持費が20%安くなる。' },
  { id: 'big', name: '大型施設', cost: 8000 * MAN, work: 300, req: ['tourism', 'station3'], desc: '百貨店・観覧車・遊園地・展望タワー・水族館が建てられる。' },
  { id: 'station4', name: '駅舎拡張 Ⅳ', cost: 8000 * MAN, work: 320, req: ['station3'], desc: '駅を「ターミナル駅」に改築できる。' },
  { id: 'comfort', name: 'ふかふかシート', cost: 6000 * MAN, work: 260, req: ['express'], desc: '全列車の快適さ+1。' },
  { id: 'bullet', name: '高速鉄道開発', cost: 20000 * MAN, work: 450, req: ['limited', 'tunnel'], desc: '「ほしかぜ」が買えるようになる。', unlockTrain: 'bullet' },
  { id: 'maglev', name: 'リニア開発', cost: 50000 * MAN, work: 700, req: ['bullet'], desc: '「ソラノカナタ」が買えるようになる。', unlockTrain: 'maglev' },
];

// ---- 宣伝 ----
export const CAMPAIGNS = [
  { id: 'flyer', name: 'チラシ配り', icon: '📄', cost: 20 * MAN, pop: 1, weeks: 4, mult: 0.05, desc: '駅前でチラシを配る。' },
  { id: 'poster', name: 'ポスター掲示', icon: '🖼️', cost: 60 * MAN, pop: 3, weeks: 8, mult: 0.08, desc: '町中にポスターを貼る。' },
  { id: 'radio', name: 'ラジオCM', icon: '📻', cost: 300 * MAN, pop: 6, weeks: 8, mult: 0.12, desc: '朝の番組でCMを流す。' },
  { id: 'web', name: 'ネット広告', icon: '💻', cost: 800 * MAN, pop: 9, weeks: 12, mult: 0.15, desc: '若い人に届く。' },
  { id: 'tv', name: 'テレビCM', icon: '📺', cost: 2500 * MAN, pop: 16, weeks: 12, mult: 0.25, desc: '全国に知れわたる。' },
  { id: 'mascot', name: 'ゆるキャラ作成', icon: '🧸', cost: 6000 * MAN, pop: 25, weeks: 24, mult: 0.3, desc: '会社のマスコットが大人気に。' },
];

// ---- 会社の規模 ----
export const SCALES = [
  { min: 0, name: 'ちいさな鉄道会社', staff: 4, loan: 3000 * MAN },
  { min: 1 * OKU, name: '町の鉄道会社', staff: 6, loan: 8000 * MAN },
  { min: 5 * OKU, name: '地方の鉄道会社', staff: 9, loan: 3 * OKU },
  { min: 20 * OKU, name: '中堅の鉄道会社', staff: 12, loan: 10 * OKU },
  { min: 80 * OKU, name: '大手の鉄道会社', staff: 16, loan: 30 * OKU },
  { min: 300 * OKU, name: '日本有数の鉄道会社', staff: 20, loan: 100 * OKU },
  { min: 1000 * OKU, name: '伝説の鉄道会社', staff: 24, loan: 300 * OKU },
];

// ---- 名前 ----
export const TOWN_NAMES = ['桜ヶ丘', '港町', '山吹', '青葉台', '白浜', '紅葉谷', '星見野', '若葉', '月見坂', '風見', '鈴蘭', '緑川', '朝日町', '夕凪', '花園', '霞ヶ原', '虹ヶ丘', '小春'];
export const NATURE_NAMES = ['ひだまり', 'わかば', 'すずかぜ', 'こもれび', 'ほたる', 'せせらぎ', 'たんぽぽ', 'ひばり', 'あおぞら', 'つくし', 'もみじ台', 'しらかば', 'なのはな', 'あじさい', 'ふじみ', 'あさひ', 'ゆうなぎ', 'こがね', 'かすみ草', 'すみれ', 'やまびこ', 'わたげ', 'ほしぞら', 'あけぼの', 'さざなみ', 'みずほ', 'まつかぜ', 'ねむの木', 'くるみ', 'いちょう'];
export const NAME_PREFIX = ['新', '上', '下', '東', '西', '南', '北'];
export const SURNAMES = ['佐藤', '鈴木', '高橋', '田中', '伊藤', '渡辺', '山本', '中村', '小林', '加藤', '吉田', '山田', '松本', '井上', '木村', '林', '清水', '山口', '森', '池田', '橋本', '石川', '前田', '藤田', '岡田', '後藤', '長谷川', '村上', '近藤', '坂本'];
export const GIVEN_NAMES = ['はると', 'ゆうと', 'そうた', 'れん', 'みなと', 'あおい', 'ひなた', 'ゆい', 'さくら', 'めい', 'こはる', 'りん', 'たくみ', 'けんた', 'だいき', 'まこと', 'しおり', 'ちひろ', 'かなで', 'つばさ', 'ひかる', 'あかり', 'のぞみ', 'しょう', 'いぶき', 'なぎさ', 'もえ', 'こうき', 'あやね', 'ゆうき'];

// ---- 観光地 ----
export const LANDMARKS = {
  castle: { name: '桜城', icon: '🏯', tourists: 70, size: 2, desc: '春は桜に包まれる名城。' },
  onsen: { name: '湯けむり温泉', icon: '♨️', tourists: 60, size: 2, desc: '山あいの名湯。' },
  beach: { name: '白浜ビーチ', icon: '🏖️', tourists: 60, size: 2, desc: '夏は海水浴客でにぎわう。', summer: 2.0 },
  lighthouse: { name: '岬の灯台', icon: '🗼', tourists: 35, size: 1, desc: '夕日の名所。' },
  observatory: { name: '星見の丘天文台', icon: '🔭', tourists: 40, size: 1, desc: '満天の星。' },
  shrine: { name: 'もみじ神社', icon: '⛩️', tourists: 50, size: 2, desc: '秋の紅葉が見事。', autumn: 1.8 },
  windmill: { name: '風車の丘', icon: '🌾', tourists: 35, size: 1, desc: 'のどかな風景。' },
};

// ---- 路線カラー ----
export const ROUTE_COLORS = ['#e74c3c', '#2e86de', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#e84393', '#d35400', '#2c3e50', '#00a8b5', '#b33939', '#6ab04c'];

// ---- 目標 ----
// check(game) が true になったら達成
export const GOALS = [
  { id: 'g_station1', text: '最初の駅を建てよう', reward: 0, check: g => g.s.stations.length >= 1 },
  { id: 'g_station2', text: 'もうひとつ駅を建てよう', reward: 0, check: g => g.s.stations.length >= 2 },
  { id: 'g_track', text: '駅と駅を線路でつなごう', reward: 0, check: g => g.s.segments.length >= 1 },
  { id: 'g_route', text: '路線を作ろう', reward: 0, check: g => g.s.routes.length >= 1 },
  { id: 'g_train', text: '列車を走らせよう', reward: 300 * MAN, check: g => g.s.trains.length >= 1 },
  { id: 'g_pass100', text: '乗客をのべ100人運ぼう', reward: 300 * MAN, check: g => g.s.stats.totalPassengers >= 100 },
  { id: 'g_facility', text: '駅のそばにお店を建てよう', reward: 200 * MAN, check: g => g.s.facilities.length >= 1 },
  { id: 'g_profit', text: '月の収支を黒字にしよう', reward: 500 * MAN, check: g => (g.s.stats.lastMonthProfit || 0) > 0 },
  { id: 'g_research', text: '研究をひとつ完成させよう', reward: 300 * MAN, check: g => g.s.research.done.length >= 1 },
  { id: 'g_staff', text: '社員を雇おう', reward: 200 * MAN, check: g => g.s.staff.length >= 1 },
  { id: 'g_station4', text: '駅を4つにしよう', reward: 500 * MAN, check: g => g.s.stations.length >= 4 },
  { id: 'g_combo', text: 'コンボを発見しよう', reward: 500 * MAN, check: g => g.s.combosFound.length >= 1 },
  { id: 'g_pass3000', text: '乗客をのべ3,000人運ぼう', reward: 800 * MAN, check: g => g.s.stats.totalPassengers >= 3000 },
  { id: 'g_landmark', text: '観光地の近くに駅を作ろう', reward: 800 * MAN, check: g => g.landmarkStationCount() >= 1 },
  { id: 'g_lv2', text: '駅を「ふつうの駅」に改築しよう', reward: 1000 * MAN, check: g => g.s.stations.some(s => s.level >= 2) },
  { id: 'g_train5', text: '列車を5編成にしよう', reward: 1000 * MAN, check: g => g.s.trains.length >= 5 },
  { id: 'g_combo3', text: 'コンボを3つ発見しよう', reward: 1500 * MAN, check: g => g.s.combosFound.length >= 3 },
  { id: 'g_pass30k', text: '乗客をのべ3万人運ぼう', reward: 2000 * MAN, check: g => g.s.stats.totalPassengers >= 30000 },
  { id: 'g_alltowns', text: 'すべての町に駅を作ろう', reward: 3000 * MAN, check: g => g.townsServedRatio() >= 1 },
  { id: 'g_pop', text: '沿線人口を合計5万人にしよう', reward: 5000 * MAN, check: g => g.totalPop() >= 50000 },
  { id: 'g_limited', text: '特急を走らせよう', reward: 5000 * MAN, check: g => g.s.trains.some(t => ['limited', 'bullet', 'maglev'].includes(t.type)) },
  { id: 'g_lv4', text: 'ターミナル駅を作ろう', reward: 1 * OKU, check: g => g.s.stations.some(s => s.level >= 4) },
  { id: 'g_pass300k', text: '乗客をのべ30万人運ぼう', reward: 2 * OKU, check: g => g.s.stats.totalPassengers >= 300000 },
  { id: 'g_combo10', text: 'コンボを10個発見しよう', reward: 3 * OKU, check: g => g.s.combosFound.length >= 10 },
  { id: 'g_bullet', text: '高速鉄道を開業しよう', reward: 5 * OKU, check: g => g.s.trains.some(t => ['bullet', 'maglev'].includes(t.type)) },
  { id: 'g_maglev', text: 'リニアを開業しよう', reward: 10 * OKU, check: g => g.s.trains.some(t => t.type === 'maglev') },
  { id: 'g_legend', text: '伝説の鉄道会社になろう', reward: 0, check: g => g.scaleIndex() >= SCALES.length - 1 },
];

// ---- 秘書のひとこと（ランダム） ----
export const TIPS = [
  '駅のそばにお店を建てると、乗り降りするお客さんが買い物してくれますよ。',
  'お店の組み合わせで「コンボ」が発生することがあります。いろいろ試してみましょう！',
  '駅で待っているお客さんが多すぎると、満足度が下がってしまいます。列車を増やすか、増結しましょう。',
  '研究所に技術の高い社員を配属すると、研究が早く進みます。',
  '運転士を列車に任命すると、少し速く走れるようになります。',
  '駅長を任命すると、駅のお店の売上が上がります。',
  '観光地の近くに駅を作ると、観光客がたくさん来てくれます。',
  '宣伝をすると人気度が上がって、お客さんが増えますよ。',
  '町は駅のおかげでだんだん大きくなっていきます。発展が楽しみですね。',
  '橋やトンネルは高くつきます。研究で安くできますよ。',
  '季節によって観光地の人気が変わります。夏の海、秋の紅葉…！',
  '経営画面で運賃を変えられます。安くするとお客さんが増え、人気も上がります。',
  '路線の途中にある駅は、停車駅に入れなければ通過します。',
];
