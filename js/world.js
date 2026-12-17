// マップ生成（地形・町・観光地）
import { RNG, makeNoise, fbm } from './util.js';
import { TOWN_NAMES, LANDMARKS } from './data.js';

export const N = 64;
export const T = { GRASS: 0, WATER: 1, MOUNTAIN: 2, FOREST: 3, SAND: 4 };
export const idx = (i, j) => j * N + i;
export const inb = (i, j) => i >= 0 && j >= 0 && i < N && j < N;
export const isLand = t => t === T.GRASS || t === T.FOREST || t === T.SAND;

const N8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export function generateTerrain(seed) {
  const rng = new RNG(seed * 9973 + 17);
  const n1 = makeNoise(seed * 7 + 1), n2 = makeNoise(seed * 13 + 2), n3 = makeNoise(seed * 31 + 3), n4 = makeNoise(seed * 17 + 5), n5 = makeNoise(seed * 23 + 11);
  const tiles = new Uint8Array(N * N);
  const sea = new Uint8Array(N * N);
  const theta = rng.range(0, Math.PI * 2);
  const cx = Math.cos(theta), cz = Math.sin(theta);
  const ox = rng.range(0, 100), oz = rng.range(0, 100);

  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = i / N - 0.5, v = j / N - 0.5;
    const g = u * cx + v * cz;
    const s = g + fbm(n1, ox + i * 0.06, oz + j * 0.06, 4) * 0.42;
    const m = -g * 0.95 + fbm(n2, ox + i * 0.075, oz + j * 0.075, 4) * 0.6;
    const hill = fbm(n4, ox + i * 0.1, oz + j * 0.1, 3);
    let t = T.GRASS;
    if (s > 0.36) { t = T.WATER; sea[idx(i, j)] = 1; }
    else if (m > 0.52 || (hill > 0.4 && s < 0.1)) t = T.MOUNTAIN;
    else if (fbm(n3, ox + i * 0.09, oz + j * 0.09, 3) > 0.18) t = T.FOREST;
    tiles[idx(i, j)] = t;
  }
  // 小さな湖
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
    const k = idx(i, j);
    if (tiles[k] === T.GRASS || tiles[k] === T.FOREST) {
      if (fbm(n5, ox + i * 0.11, oz + j * 0.11, 3) > 0.36) tiles[k] = T.WATER;
    }
  }
  // ならし（孤立したマスを周囲に合わせる）
  for (let pass = 0; pass < 2; pass++) {
    const copy = tiles.slice();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = idx(i, j); const t = copy[k];
      const cnt = {};
      for (const [dx, dz] of N8) {
        const a = i + dx, b = j + dz;
        const tt = inb(a, b) ? copy[idx(a, b)] : t;
        cnt[tt] = (cnt[tt] || 0) + 1;
      }
      if ((cnt[t] || 0) <= 2) {
        let best = t, bc = -1;
        for (const [tt, c] of Object.entries(cnt)) if (c > bc) { bc = c; best = +tt; }
        tiles[k] = best;
        sea[k] = best === T.WATER && copy[k] !== T.WATER ? sea[k] : (best === T.WATER ? sea[k] : 0);
      }
    }
  }
  // 海フラグの再計算（端につながる水 = 海）
  sea.fill(0);
  const q = [];
  for (let i = 0; i < N; i++) for (const j of [0, N - 1]) { if (tiles[idx(i, j)] === T.WATER) { sea[idx(i, j)] = 1; q.push(idx(i, j)); } }
  for (let j = 0; j < N; j++) for (const i of [0, N - 1]) { const k = idx(i, j); if (tiles[k] === T.WATER && !sea[k]) { sea[k] = 1; q.push(k); } }
  while (q.length) {
    const k = q.pop(); const i = k % N, j = (k / N) | 0;
    for (const [dx, dz] of N8) {
      const a = i + dx, b = j + dz; if (!inb(a, b)) continue;
      const kk = idx(a, b);
      if (!sea[kk] && tiles[kk] === T.WATER) { sea[kk] = 1; q.push(kk); }
    }
  }
  // 川（山すそから海へ）
  const rivers = rng.int(1, 2);
  for (let r = 0; r < rivers; r++) {
    let start = -1, best = -1e9;
    for (let tries = 0; tries < 400; tries++) {
      const i = rng.int(4, N - 5), j = rng.int(4, N - 5);
      const k = idx(i, j);
      if (tiles[k] !== T.GRASS && tiles[k] !== T.FOREST) continue;
      let nearM = false;
      for (const [dx, dz] of N8) if (inb(i + dx, j + dz) && tiles[idx(i + dx, j + dz)] === T.MOUNTAIN) nearM = true;
      if (!nearM) continue;
      const g = -((i / N - 0.5) * cx + (j / N - 0.5) * cz) + rng.next() * 0.3;
      if (g > best) { best = g; start = k; }
    }
    if (start < 0) continue;
    let ci = start % N, cj = (start / N) | 0;
    const path = [];
    let ok = false;
    let lastDir = -1;
    for (let step = 0; step < 160; step++) {
      path.push(idx(ci, cj));
      let bestN = null, bs = -1e9;
      for (let d = 0; d < 8; d += 2) {
        const [dx, dz] = N8[d];
        const a = ci + dx, b = cj + dz;
        if (!inb(a, b)) continue;
        const kk = idx(a, b);
        if (tiles[kk] === T.MOUNTAIN) continue;
        if (path.includes(kk)) continue;
        let sc = ((a / N - 0.5) * cx + (b / N - 0.5) * cz) * 10 + rng.next() * 1.6 + (d === lastDir ? 0.6 : 0);
        if (sc > bs) { bs = sc; bestN = [a, b, d]; }
      }
      if (!bestN) break;
      ci = bestN[0]; cj = bestN[1]; lastDir = bestN[2];
      if (sea[idx(ci, cj)]) { ok = true; break; }
    }
    if (ok && path.length > 8) for (const k of path) { tiles[k] = T.WATER; sea[k] = 0; }
  }
  // 砂浜
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = idx(i, j);
    if (tiles[k] !== T.GRASS && tiles[k] !== T.FOREST) continue;
    for (const [dx, dz] of N8) {
      const a = i + dx, b = j + dz;
      if (inb(a, b) && sea[idx(a, b)]) { tiles[k] = T.SAND; break; }
    }
  }
  return { tiles, sea, rng };
}

function landCount(tiles, i, j, r) {
  let c = 0;
  for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) {
    if (inb(a, b) && (tiles[idx(a, b)] === T.GRASS || tiles[idx(a, b)] === T.FOREST)) c++;
  }
  return c;
}

export function generateWorld(seed) {
  const { tiles, sea, rng } = generateTerrain(seed);
  // 町
  const towns = [];
  const names = rng.shuffle(TOWN_NAMES.slice());
  for (const minDist of [12, 10, 8]) {
    const cands = [];
    for (let j = 6; j < N - 6; j++) for (let i = 6; i < N - 6; i++) {
      if (tiles[idx(i, j)] !== T.GRASS) continue;
      const lc = landCount(tiles, i, j, 3);
      if (lc >= 36) cands.push([i, j, lc + rng.next() * 8]);
    }
    rng.shuffle(cands);
    for (const [i, j] of cands) {
      if (towns.length >= 9) break;
      if (towns.some(t => Math.hypot(t.cx - i, t.cz - j) < minDist)) continue;
      towns.push({ id: towns.length + 1, name: names[towns.length], cx: i, cz: j, pop: 0 });
    }
    if (towns.length >= 7) break;
  }
  // 人口（中央に近い町ほど大きく）
  let center = null, cd = 1e9;
  for (const t of towns) { const d = Math.hypot(t.cx - N / 2, t.cz - N / 2); if (d < cd) { cd = d; center = t; } }
  for (const t of towns) t.pop = t === center ? 3200 : rng.int(5, 22) * 100;

  // 観光地
  const landmarks = [];
  const occ = new Uint8Array(N * N);
  for (const t of towns) for (let b = t.cz - 2; b <= t.cz + 2; b++) for (let a = t.cx - 2; a <= t.cx + 2; a++) if (inb(a, b)) occ[idx(a, b)] = 1;
  const near = (i, j, type, r) => {
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) if (inb(a, b) && tiles[idx(a, b)] === type) return true;
    return false;
  };
  const fits = (i, j, size, okTypes) => {
    for (let b = j; b < j + size; b++) for (let a = i; a < i + size; a++) {
      if (!inb(a, b) || a < 2 || b < 2 || a > N - 3 || b > N - 3) return false;
      const k = idx(a, b);
      if (occ[k] || !okTypes.includes(tiles[k])) return false;
    }
    return true;
  };
  const farFromLandmarks = (i, j, d) => landmarks.every(l => Math.hypot(l.i - i, l.j - j) >= d);
  const tryPlace = (type, okTypes, cond) => {
    const size = LANDMARKS[type].size;
    const cands = [];
    for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
      if (!fits(i, j, size, okTypes)) continue;
      if (!farFromLandmarks(i, j, 7)) continue;
      if (!cond(i, j)) continue;
      cands.push([i, j]);
    }
    if (!cands.length) return;
    const [i, j] = rng.pick(cands);
    landmarks.push({ id: landmarks.length + 1, type, i, j, size, name: LANDMARKS[type].name });
    for (let b = j - 1; b <= j + size; b++) for (let a = i - 1; a <= i + size; a++) if (inb(a, b)) occ[idx(a, b)] = 1;
  };
  const townDist = (i, j) => Math.min(...towns.map(t => Math.hypot(t.cx - i, t.cz - j)));
  const G = [T.GRASS], GF = [T.GRASS, T.FOREST];
  tryPlace('castle', G, (i, j) => { const d = townDist(i, j); return d >= 5 && d <= 9; });
  tryPlace('onsen', GF, (i, j) => near(i, j, T.MOUNTAIN, 2) && townDist(i, j) >= 5);
  tryPlace('beach', [T.SAND], (i, j) => true);
  tryPlace('lighthouse', [T.SAND, T.GRASS], (i, j) => near(i, j, T.WATER, 1) && townDist(i, j) >= 5);
  tryPlace('shrine', GF, (i, j) => near(i, j, T.FOREST, 2) && townDist(i, j) >= 5);
  tryPlace('observatory', GF, (i, j) => near(i, j, T.MOUNTAIN, 3) && townDist(i, j) >= 6);
  tryPlace('windmill', G, (i, j) => townDist(i, j) >= 7);

  return { seed, tiles, sea, towns, landmarks };
}

// 町の道路パターン
export function isRoadPattern(town, i, j) {
  const r = townRadius(town.pop) + 1;
  const dx = i - town.cx, dz = j - town.cz;
  if (dx * dx + dz * dz > r * r) return false;
  return (((dx % 4) + 4) % 4 === 0) || (((dz % 4) + 4) % 4 === 0);
}
export function townRadius(pop) { return 2 + Math.sqrt(Math.max(pop, 0)) / 9; }
