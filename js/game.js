// ゲーム状態とシミュレーション
import {
  MAN, OKU, WEEK_SEC, START_MONEY, TRAINS, STATION_LEVELS, TRACK_COST, TRACK_UPKEEP, DEMOLISH_COST,
  BRIDGE_MULT, TUNNEL_MULT, FARE_BASE, FARE_PER_TILE, FARE_LEVELS, FACILITIES, FACILITY_RADIUS, COMBOS,
  RESEARCH, CAMPAIGNS, SCALES, NATURE_NAMES, NAME_PREFIX, SURNAMES, GIVEN_NAMES, LANDMARKS, ROUTE_COLORS, GOALS, seasonOf,
} from './data.js';
import { N, T, idx, inb, isLand, generateWorld, isRoadPattern, townRadius } from './world.js';
import {
  DIRS, edgeKey, keyTiles, dirBetween, stationTiles, stationPorts, axisDirs, findBuildPath, findTrackPath,
  buildPolyline, PathCurve,
} from './track.js';
import { RNG, Emitter, clamp, fmtMoney, fmtShort } from './util.js';

export const OCC = { NONE: 0, BUILDING: 1, STATION: 2, FACILITY: 3, LANDMARK: 4 };
export const BTYPES = [
  { id: 'house', name: '家', cap: 25 },
  { id: 'apart', name: 'アパート', cap: 90 },
  { id: 'office', name: 'ビル', cap: 230 },
  { id: 'tower', name: '高層ビル', cap: 560 },
];
export const CAR_SPACING = 0.56;
export const LAT = 0.16;
const FACILITY_MULT = 3;
const SAVE_VERSION = 1;

export class Game extends Emitter {
  constructor() {
    super();
    this.occKind = new Uint8Array(N * N);
    this.occId = new Int32Array(N * N);
    this.trackBits = new Uint8Array(N * N);
    this.edges = new Map();
    this.bMap = new Map();
    this.routeRT = new Map();
    this.usedEdges = new Set();
    this.speed = 1;
    this.rng = new RNG((Math.random() * 1e9) | 0);
    this.globalSpeedMult = 1;
  }

  // ===== 生成・ロード =====
  static newGame(seed, companyName) {
    const g = new Game();
    g.world = generateWorld(seed);
    g.s = {
      version: SAVE_VERSION, seed, companyName: companyName || 'ぽかぽか鉄道',
      time: { year: 1, month: 4, week: 1, t: 0, weeks: 0 },
      money: START_MONEY, loan: 0, popularity: 10, fareLevel: 1,
      towns: g.world.towns.map(t => ({ ...t, growth: 0 })),
      buildings: [], stations: [], facilities: [], segments: [], edges: [], routes: [], trains: [],
      staff: [], candidates: [], research: { done: [], current: null },
      campaigns: [], events: [], goalIdx: 0, combosFound: [], scale: 0, tutorial: 0,
      nextId: 1,
      stats: { totalPassengers: 0, month: emptyMonth(), year: emptyMonth(), history: [], lastMonthProfit: null, yearHistory: [] },
      flags: {},
    };
    g.rebuildIndexes();
    for (const town of g.s.towns) g.growTownBuildings(town, true);
    g.afterLoad();
    return g;
  }

  static fromSave(data) {
    const g = new Game();
    g.world = generateWorld(data.seed);
    g.s = data;
    g.rebuildIndexes();
    g.afterLoad();
    return g;
  }

  serialize() {
    this.s.edges = [...this.edges.entries()];
    return JSON.stringify(this.s);
  }

  rebuildIndexes() {
    const s = this.s;
    this.occKind.fill(0); this.occId.fill(0); this.trackBits.fill(0); this.edges.clear(); this.bMap.clear();
    for (const l of this.world.landmarks) this.fillOcc(l.i, l.j, l.size, OCC.LANDMARK, l.id);
    for (const b of s.buildings) { this.bMap.set(b.k, b); this.occKind[b.k] = OCC.BUILDING; }
    for (const st of s.stations) for (const k of stationTiles(st)) { this.occKind[k] = OCC.STATION; this.occId[k] = st.id; }
    for (const f of s.facilities) this.fillOcc(f.i, f.j, f.size, OCC.FACILITY, f.id);
    for (const [k, c] of (s.edges || [])) this.edges.set(k, c);
    for (const k of this.edges.keys()) this.setBits(k, true);
  }

  afterLoad() {
    this.stationMap = new Map(this.s.stations.map(x => [x.id, x]));
    this.rebuildAllRoutes();
    this.computeStationCache();
  }

  fillOcc(i, j, size, kind, id) {
    for (let b = j; b < j + size; b++) for (let a = i; a < i + size; a++) if (inb(a, b)) { this.occKind[idx(a, b)] = kind; this.occId[idx(a, b)] = id; }
  }

  newId() { return this.s.nextId++; }
  station(id) { return this.stationMap.get(id); }
  route(id) { return this.s.routes.find(r => r.id === id); }
  train(id) { return this.s.trains.find(t => t.id === id); }
  facility(id) { return this.s.facilities.find(f => f.id === id); }
  staffById(id) { return this.s.staff.find(x => x.id === id); }
  tile(i, j) { return this.world.tiles[idx(i, j)]; }
  isResearched(id) { return this.s.research.done.includes(id); }
  season() { return seasonOf(this.s.time.month); }

  // ===== お金 =====
  canAfford(c) { return this.s.money >= c; }
  spend(c, cat = 'construction') {
    this.s.money -= c;
    this.s.stats.month[cat] = (this.s.stats.month[cat] || 0) + c;
    this.s.stats.year[cat] = (this.s.stats.year[cat] || 0) + c;
    this.emit('money');
  }
  earn(c, cat) {
    this.s.money += c;
    this.s.stats.month[cat] = (this.s.stats.month[cat] || 0) + c;
    this.s.stats.year[cat] = (this.s.stats.year[cat] || 0) + c;
  }

  // ===== 線路ビット =====
  setBits(key, on) {
    const [a, b] = keyTiles(key);
    const d = dirBetween(a, b);
    if (d < 0) return;
    if (on) { this.trackBits[a] |= (1 << d); this.trackBits[b] |= (1 << ((d + 4) & 7)); }
    else { this.trackBits[a] &= ~(1 << d); this.trackBits[b] &= ~(1 << ((d + 4) & 7)); }
  }
  addEdge(key) {
    const c = this.edges.get(key) || 0;
    this.edges.set(key, c + 1);
    if (c === 0) this.setBits(key, true);
  }
  removeEdge(key) {
    const c = this.edges.get(key) || 0;
    if (c <= 1) { this.edges.delete(key); this.setBits(key, false); }
    else this.edges.set(key, c - 1);
  }
  hasEdge(a, b) { return this.edges.has(edgeKey(a, b)); }

  // ===== 建物 =====
  removeBuilding(k) {
    const b = this.bMap.get(k);
    if (!b) return;
    this.bMap.delete(k);
    const i = this.s.buildings.indexOf(b);
    if (i >= 0) this.s.buildings.splice(i, 1);
    this.occKind[k] = OCC.NONE;
    const town = this.s.towns.find(t => t.id === b.town);
    if (town) town.pop = Math.max(50, town.pop - BTYPES[b.t].cap * 0.3);
  }

  onGridLine(town, i, j) {
    const dx = i - town.cx, dz = j - town.cz;
    return (((dx % 4) + 4) % 4 === 0) || (((dz % 4) + 4) % 4 === 0);
  }

  freeForBuilding(i, j, town) {
    if (!inb(i, j) || i < 1 || j < 1 || i > N - 2 || j > N - 2) return false;
    const k = idx(i, j);
    if (!isLand(this.world.tiles[k])) return false;
    if (this.occKind[k] !== OCC.NONE || this.trackBits[k]) return false;
    if (this.onGridLine(town, i, j)) return false;
    for (const t of this.s.towns) if (t !== town && isRoadPattern(t, i, j)) return false;
    // 駅の出入口付近は空けておく
    for (const st of this.s.stations) {
      for (const [end, out] of stationPorts(st)) {
        const pi = (end % N) + DIRS[out][0], pj = ((end / N) | 0) + DIRS[out][1];
        if (pi === i && pj === j) return false;
      }
    }
    return true;
  }

  growTownBuildings(town, init = false) {
    const rng = init ? new RNG(this.s.seed * 31 + town.id * 7) : this.rng;
    let mine = this.s.buildings.filter(b => b.town === town.id);
    let cap = mine.reduce((a, b) => a + BTYPES[b.t].cap, 0);
    let guard = 0;
    let changed = false;
    const r = townRadius(town.pop);
    const maxType = (dist) => {
      if (town.pop > 9000 && dist <= r * 0.32) return 3;
      if (town.pop > 3500 && dist <= r * 0.5) return 2;
      if (town.pop > 1100 && dist <= r * 0.78) return 1;
      return 0;
    };
    const tryUpgrade = () => {
      const cands = mine.filter(b => b.t < maxType(Math.hypot((b.k % N) - town.cx, ((b.k / N) | 0) - town.cz)));
      if (!cands.length) return false;
      cands.sort((a, b) => Math.hypot((a.k % N) - town.cx, ((a.k / N) | 0) - town.cz) - Math.hypot((b.k % N) - town.cx, ((b.k / N) | 0) - town.cz));
      const b = cands[Math.min(cands.length - 1, Math.floor(rng.next() * Math.min(4, cands.length)))];
      cap -= BTYPES[b.t].cap; b.t++; b.v = rng.int(0, 3); cap += BTYPES[b.t].cap;
      return true;
    };
    const tryNew = () => {
      for (let tries = 0; tries < 40; tries++) {
        const ang = rng.range(0, Math.PI * 2);
        const dist = r * Math.sqrt(rng.next()) * 1.05;
        const i = Math.round(town.cx + Math.cos(ang) * dist), j = Math.round(town.cz + Math.sin(ang) * dist);
        if (!this.freeForBuilding(i, j, town)) continue;
        const k = idx(i, j);
        const b = { k, t: 0, v: rng.int(0, 5), town: town.id, r: rng.int(0, 3) };
        this.s.buildings.push(b); this.bMap.set(k, b); this.occKind[k] = OCC.BUILDING;
        mine.push(b); cap += BTYPES[0].cap;
        return true;
      }
      return false;
    };
    while (cap < town.pop - 12 && guard++ < 400) {
      changed = true;
      if (rng.chance(0.3) && tryUpgrade()) continue;
      if (!tryNew()) { if (!tryUpgrade()) break; }
    }
    town.cap = cap;
    return changed;
  }

  // ===== 駅 =====
  stationName(i, j) {
    const used = new Set(this.s.stations.map(s => s.name));
    let best = null, bd = 1e9;
    for (const t of this.s.towns) { const d = Math.hypot(t.cx - i, t.cz - j); if (d < bd) { bd = d; best = t; } }
    const tryName = n => (!used.has(n) ? n : null);
    if (best && bd < 10) {
      let n = tryName(best.name + '駅'); if (n) return n;
      const dx = i - best.cx, dz = j - best.cz;
      const dirs = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? ['東', '南', '北'] : ['西', '北', '南']) : (dz > 0 ? ['南', '東', '西'] : ['北', '西', '東']);
      for (const d of [...dirs, '中央', '新']) {
        n = tryName(d === '新' ? '新' + best.name + '駅' : best.name + d + '駅'); if (n) return n;
      }
    }
    let lm = null, ld = 1e9;
    for (const l of this.world.landmarks) { const d = Math.hypot(l.i - i, l.j - j); if (d < ld) { ld = d; lm = l; } }
    if (lm && ld < 7) { const n = tryName(lm.name + '前駅'); if (n) return n; }
    for (const nn of NATURE_NAMES) { const n = tryName(nn + '駅'); if (n) return n; }
    for (const pre of NAME_PREFIX) for (const nn of NATURE_NAMES) { const n = tryName(pre + nn + '駅'); if (n) return n; }
    return `${this.s.stations.length + 1}番駅`;
  }

  checkStation(i, j, axis) {
    const st = { i, j, axis };
    const tiles = stationTiles(st);
    let demolish = 0;
    for (const k of tiles) {
      const a = k % N, b = (k / N) | 0;
      if (Math.abs(a - (axis === 0 ? i : a)) > 1) return { ok: false, reason: 'ここには建てられません' };
      if (!inb(a, b) || a < 1 || b < 1 || a > N - 2 || b > N - 2) return { ok: false, reason: 'マップの端には建てられません' };
      const t = this.world.tiles[k];
      if (t === T.WATER) return { ok: false, reason: '水の上には建てられません' };
      if (t === T.MOUNTAIN) return { ok: false, reason: '山には建てられません' };
      const o = this.occKind[k];
      if (o === OCC.STATION || o === OCC.FACILITY || o === OCC.LANDMARK) return { ok: false, reason: 'ほかの建物と重なっています' };
      if (this.trackBits[k]) return { ok: false, reason: '線路と重なっています' };
      if (o === OCC.BUILDING) demolish++;
    }
    // 端のマス同士の行儀：両端が範囲内か
    if (axis === 0 && (i - 1 < 1 || i + 1 > N - 2)) return { ok: false, reason: 'マップの端には建てられません' };
    if (axis === 1 && (j - 1 < 1 || j + 1 > N - 2)) return { ok: false, reason: 'マップの端には建てられません' };
    const cost = STATION_LEVELS[1].cost + demolish * DEMOLISH_COST;
    if (!this.canAfford(cost)) return { ok: false, reason: 'お金が足りません', cost };
    return { ok: true, cost, demolish };
  }

  placeStation(i, j, axis) {
    const chk = this.checkStation(i, j, axis);
    if (!chk.ok) return chk;
    const st = {
      id: this.newId(), name: this.stationName(i, j), i, j, axis, level: 1, waiting: 0,
      master: null, flowWeek: 0, lostWeek: 0, genWeek: 0, satisfaction: 60,
      m: { board: 0, alight: 0, fare: 0 }, total: 0, built: this.s.time.weeks,
    };
    const tiles = stationTiles(st);
    for (const k of tiles) if (this.occKind[k] === OCC.BUILDING) this.removeBuilding(k);
    for (const k of tiles) { this.occKind[k] = OCC.STATION; this.occId[k] = st.id; }
    this.addEdge(edgeKey(tiles[0], tiles[1]));
    this.addEdge(edgeKey(tiles[1], tiles[2]));
    this.s.stations.push(st);
    this.stationMap.set(st.id, st);
    this.spend(chk.cost);
    this.assignFacilities();
    this.computeStationCache();
    this.emit('stations'); this.emit('track'); this.emit('towns');
    this.emit('sfx', 'build');
    this.emit('dust', i + 0.5, j + 0.5);
    this.checkGoals();
    return { ok: true, station: st };
  }

  upgradeStation(id) {
    const st = this.station(id);
    if (!st) return { ok: false };
    const next = STATION_LEVELS[st.level + 1];
    if (!next) return { ok: false, reason: 'これ以上改築できません' };
    if (next.research && !this.isResearched(next.research)) return { ok: false, reason: `研究「${RESEARCH.find(r => r.id === next.research).name}」が必要です` };
    if (!this.canAfford(next.cost)) return { ok: false, reason: 'お金が足りません' };
    this.spend(next.cost);
    st.level++;
    this.computeStationCache();
    this.emit('stations');
    this.emit('sfx', 'fanfare');
    this.emit('dust', st.i + 0.5, st.j + 0.5);
    this.emit('toast', { icon: '🏗️', text: `${st.name}が「${next.name}」に生まれ変わりました！` });
    this.checkGoals();
    return { ok: true };
  }

  routesUsingStation(id) { return this.s.routes.filter(r => r.stops.includes(id)); }

  removeStation(id) {
    const st = this.station(id);
    if (!st) return { ok: false };
    if (this.routesUsingStation(id).length) return { ok: false, reason: 'この駅は路線で使われています。先に路線を削除してください。' };
    const tiles = stationTiles(st);
    const ek = [edgeKey(tiles[0], tiles[1]), edgeKey(tiles[1], tiles[2])];
    if (ek.some(k => this.usedEdges.has(k))) return { ok: false, reason: 'この駅を通る路線があります。' };
    // 接続している線路も撤去
    const segs = this.s.segments.filter(sg => sg.a === id || sg.b === id);
    for (const sg of segs) {
      if (sg.edges.some(k => (this.edges.get(k) || 0) <= 1 && this.usedEdges.has(k))) return { ok: false, reason: 'この駅につながる線路が路線で使われています。' };
    }
    for (const sg of segs) this.removeSegmentRaw(sg);
    for (const k of ek) this.removeEdge(k);
    for (const k of tiles) { this.occKind[k] = OCC.NONE; this.occId[k] = 0; }
    if (st.master) { const p = this.staffById(st.master); if (p) p.job = null; }
    this.s.stations.splice(this.s.stations.indexOf(st), 1);
    this.stationMap.delete(id);
    this.earn(STATION_LEVELS[1].cost * 0.3, 'other');
    this.assignFacilities();
    this.computeStationCache();
    this.emit('stations'); this.emit('track'); this.emit('towns'); this.emit('facilities');
    this.emit('sfx', 'remove');
    return { ok: true };
  }

  // ===== 線路建設 =====
  buildCtx() {
    return {
      tiles: this.world.tiles, occKind: this.occKind, occId: this.occId,
      stationById: id => this.station(id),
      hasEdge: (a, b) => this.hasEdge(a, b),
      bridgeMult: BRIDGE_MULT[this.isResearched('bridge') ? 1 : 0],
      tunnelMult: TUNNEL_MULT[this.isResearched('tunnel') ? 1 : 0],
    };
  }

  previewTrack(aId, bId) {
    const A = this.station(aId), B = this.station(bId);
    if (!A || !B || A === B) return { ok: false, reason: '別の駅を選んでください' };
    const ctx = this.buildCtx();
    const tiles = findBuildPath(ctx, A, B);
    if (!tiles) return { ok: false, reason: '線路を引けるルートが見つかりません' };
    let cost = 0, demolish = 0, bridges = 0, tunnels = 0, newTiles = 0;
    const fac = k => {
      const t = this.world.tiles[k];
      if (t === T.WATER) return ctx.bridgeMult;
      if (t === T.MOUNTAIN) return ctx.tunnelMult;
      if (t === T.FOREST) return 1.3;
      return 1;
    };
    const seen = new Set();
    for (let n = 1; n < tiles.length; n++) {
      const a = tiles[n - 1], b = tiles[n];
      if (this.hasEdge(a, b)) continue;
      const d = dirBetween(a, b);
      const len = (d & 1) ? 1.4142 : 1;
      cost += len * TRACK_COST * (fac(a) + fac(b)) / 2;
      newTiles++;
      for (const k of [a, b]) {
        if (seen.has(k)) continue; seen.add(k);
        if (this.occKind[k] === OCC.BUILDING) demolish++;
        if (this.world.tiles[k] === T.WATER) bridges++;
        if (this.world.tiles[k] === T.MOUNTAIN) tunnels++;
      }
    }
    cost += demolish * DEMOLISH_COST;
    cost = Math.round(cost / 1000) * 1000;
    return { ok: true, tiles, cost, demolish, bridges, tunnels, newTiles, afford: this.canAfford(cost) };
  }

  buildTrack(aId, bId) {
    const p = this.previewTrack(aId, bId);
    if (!p.ok) return p;
    if (!p.afford) return { ok: false, reason: 'お金が足りません' };
    const edges = [];
    for (let n = 1; n < p.tiles.length; n++) {
      const k = edgeKey(p.tiles[n - 1], p.tiles[n]);
      edges.push(k); this.addEdge(k);
    }
    for (const k of p.tiles) if (this.occKind[k] === OCC.BUILDING) this.removeBuilding(k);
    const seg = { id: this.newId(), a: aId, b: bId, edges, cost: p.cost };
    this.s.segments.push(seg);
    this.spend(p.cost);
    this.emit('track'); this.emit('towns');
    this.emit('sfx', 'build');
    const mid = p.tiles[Math.floor(p.tiles.length / 2)];
    this.emit('dust', (mid % N) + 0.5, ((mid / N) | 0) + 0.5);
    this.rebuildAllRoutes();
    this.checkGoals();
    return { ok: true, seg };
  }

  segmentAtTile(k) {
    // そのマスを通る線路区間
    return this.s.segments.filter(sg => sg.edges.some(e => { const [a, b] = keyTiles(e); return a === k || b === k; }));
  }

  canRemoveSegment(sg) {
    for (const k of sg.edges) if ((this.edges.get(k) || 0) <= 1 && this.usedEdges.has(k)) return false;
    return true;
  }

  removeSegmentRaw(sg) {
    for (const k of sg.edges) this.removeEdge(k);
    this.s.segments.splice(this.s.segments.indexOf(sg), 1);
    this.earn(Math.round(sg.cost * 0.3), 'other');
  }

  removeSegment(id) {
    const sg = this.s.segments.find(x => x.id === id);
    if (!sg) return { ok: false };
    if (!this.canRemoveSegment(sg)) return { ok: false, reason: 'この線路は路線で使われています。先に路線を削除してください。' };
    this.removeSegmentRaw(sg);
    this.emit('track'); this.emit('sfx', 'remove');
    this.rebuildAllRoutes();
    return { ok: true };
  }

  // ===== 施設 =====
  nearestStationFor(ci, cj, maxD = FACILITY_RADIUS) {
    let best = null, bd = 1e9;
    for (const st of this.s.stations) {
      const d = Math.max(Math.abs(st.i - ci), Math.abs(st.j - cj));
      if (d <= maxD && d < bd) { bd = d; best = st; }
    }
    return best;
  }

  facilityUnlocked(type) {
    const def = FACILITIES[type];
    return !def.research || this.isResearched(def.research);
  }

  checkFacility(type, i, j) {
    const def = FACILITIES[type];
    if (!this.facilityUnlocked(type)) return { ok: false, reason: '研究が必要です' };
    let demolish = 0;
    for (let b = j; b < j + def.size; b++) for (let a = i; a < i + def.size; a++) {
      if (!inb(a, b) || a < 1 || b < 1 || a > N - 2 || b > N - 2) return { ok: false, reason: 'マップの端には建てられません' };
      const k = idx(a, b);
      if (!isLand(this.world.tiles[k])) return { ok: false, reason: 'ここには建てられません' };
      const o = this.occKind[k];
      if (o === OCC.STATION || o === OCC.FACILITY || o === OCC.LANDMARK) return { ok: false, reason: 'ほかの建物と重なっています' };
      if (this.trackBits[k]) return { ok: false, reason: '線路と重なっています' };
      if (o === OCC.BUILDING) demolish++;
    }
    const c = (def.size - 1) / 2;
    const st = this.nearestStationFor(i + c, j + c, FACILITY_RADIUS + c);
    if (!st) return { ok: false, reason: '駅の近くに建ててください' };
    const cost = def.cost + demolish * DEMOLISH_COST;
    if (!this.canAfford(cost)) return { ok: false, reason: 'お金が足りません', cost, station: st };
    return { ok: true, cost, station: st, demolish };
  }

  placeFacility(type, i, j) {
    const chk = this.checkFacility(type, i, j);
    if (!chk.ok) return chk;
    const def = FACILITIES[type];
    for (let b = j; b < j + def.size; b++) for (let a = i; a < i + def.size; a++) {
      const k = idx(a, b);
      if (this.occKind[k] === OCC.BUILDING) this.removeBuilding(k);
    }
    const f = { id: this.newId(), type, i, j, size: def.size, station: chk.station.id, m: 0, total: 0, r: this.rng.int(0, 3) };
    this.s.facilities.push(f);
    this.fillOcc(i, j, def.size, OCC.FACILITY, f.id);
    this.spend(chk.cost);
    this.assignFacilities();
    this.computeStationCache(true);
    this.emit('facilities'); this.emit('towns');
    this.emit('sfx', 'build');
    this.emit('dust', i + def.size / 2, j + def.size / 2);
    this.checkGoals();
    return { ok: true, facility: f };
  }

  removeFacility(id) {
    const f = this.facility(id);
    if (!f) return { ok: false };
    this.fillOcc(f.i, f.j, f.size, OCC.NONE, 0);
    this.s.facilities.splice(this.s.facilities.indexOf(f), 1);
    this.earn(Math.round(FACILITIES[f.type].cost * 0.3), 'other');
    this.computeStationCache();
    this.emit('facilities'); this.emit('sfx', 'remove');
    return { ok: true };
  }

  assignFacilities() {
    for (const f of this.s.facilities) {
      const c = (f.size - 1) / 2;
      const st = this.nearestStationFor(f.i + c, f.j + c, FACILITY_RADIUS + c + 1);
      f.station = st ? st.id : null;
    }
  }

  // ===== 路線 =====
  trackCtx() { return { trackBits: k => this.trackBits[k] }; }

  computeLegs(stops, loop) {
    const legs = [];
    const m = loop ? stops.length : stops.length - 1;
    let prefer = -1;
    for (let k = 0; k < m; k++) {
      const a = this.station(stops[k]), b = this.station(stops[(k + 1) % stops.length]);
      if (!a || !b) return null;
      const tiles = findTrackPath(this.trackCtx(), a, b, prefer);
      if (!tiles) return null;
      const curve = new PathCurve(buildPolyline(tiles));
      legs.push({ a: a.id, b: b.id, tiles, curve, rev: curve.reversed(), len: curve.length });
      prefer = dirBetween(tiles[tiles.length - 2], tiles[tiles.length - 1]);
    }
    return legs;
  }

  rebuildRouteRT(r) {
    const legs = this.computeLegs(r.stops, r.loop);
    const rt = { legs: legs || [], valid: !!legs, cum: [0] };
    if (legs) for (const l of legs) rt.cum.push(rt.cum[rt.cum.length - 1] + l.len);
    rt.total = rt.cum[rt.cum.length - 1];
    this.routeRT.set(r.id, rt);
    return rt;
  }

  rebuildAllRoutes() {
    this.usedEdges.clear();
    for (const r of this.s.routes) {
      const rt = this.rebuildRouteRT(r);
      for (const l of rt.legs) for (let n = 1; n < l.tiles.length; n++) this.usedEdges.add(edgeKey(l.tiles[n - 1], l.tiles[n]));
    }
  }

  checkRoute(stops, loop) {
    if (stops.length < 2) return { ok: false, reason: '駅を2つ以上選んでください' };
    const legs = this.computeLegs(stops, loop);
    if (!legs) return { ok: false, reason: '線路がつながっていない駅があります' };
    return { ok: true, legs };
  }

  createRoute(stops, loop) {
    const chk = this.checkRoute(stops, loop);
    if (!chk.ok) return chk;
    const used = new Set(this.s.routes.map(r => r.color));
    const color = ROUTE_COLORS.find(c => !used.has(c)) || ROUTE_COLORS[this.s.routes.length % ROUTE_COLORS.length];
    const a = this.station(stops[0]).name.replace(/駅$/, ''), b = this.station(stops[stops.length - 1]).name.replace(/駅$/, '');
    const name = loop ? `${a}環状線` : `${a}〜${b}線`;
    const r = { id: this.newId(), name, color, stops: stops.slice(), loop: !!loop, m: 0 };
    this.s.routes.push(r);
    this.rebuildAllRoutes();
    this.computeStationCache();
    this.emit('routes');
    this.emit('sfx', 'fanfare');
    this.checkGoals();
    return { ok: true, route: r };
  }

  deleteRoute(id) {
    const r = this.route(id);
    if (!r) return { ok: false };
    for (const tr of this.s.trains.filter(t => t.route === id)) this.sellTrain(tr.id, true);
    this.s.routes.splice(this.s.routes.indexOf(r), 1);
    this.routeRT.delete(id);
    this.rebuildAllRoutes();
    this.computeStationCache();
    this.emit('routes'); this.emit('trains');
    return { ok: true };
  }

  // ===== 列車 =====
  trainUnlocked(type) {
    if (type === 'steam') return true;
    const r = RESEARCH.find(x => x.unlockTrain === type);
    return r ? this.isResearched(r.id) : false;
  }

  trainCapacity(tr) {
    const def = TRAINS[tr.type];
    return (def.locoCap === false ? tr.cars - 1 : tr.cars) * def.cap;
  }

  buyTrain(routeId, type) {
    const r = this.route(routeId);
    const def = TRAINS[type];
    if (!r || !def) return { ok: false };
    if (!this.trainUnlocked(type)) return { ok: false, reason: '研究が必要です' };
    if (!this.canAfford(def.price)) return { ok: false, reason: 'お金が足りません' };
    const rt = this.routeRT.get(routeId);
    if (!rt || !rt.valid) return { ok: false, reason: '路線がつながっていません' };
    this.spend(def.price);
    const same = this.s.trains.filter(t => t.route === routeId);
    const vmax = def.speed / 38;
    const cycle = (r.loop ? rt.total : rt.total * 2) / vmax + r.stops.length * 3;
    const count = this.s.trains.filter(t => t.type === type).length;
    const tr = {
      id: this.newId(), type, route: routeId, cars: def.cars, driver: null, no: count + 1,
      leg: 0, dir: 1, s: 0, v: 0, state: 'dwell', dwellT: 1 + (same.length ? (cycle * same.length / (same.length + 1)) % cycle : 0),
      orient: 1, lat: LAT, onboard: [], load: 0, m: { rev: 0, pax: 0 }, totalRev: 0, totalPax: 0, built: this.s.time.weeks,
    };
    this.s.trains.push(tr);
    this.computeStationCache();
    this.emit('trains');
    this.emit('sfx', 'whistle');
    this.checkGoals();
    return { ok: true, train: tr };
  }

  addCar(id) {
    const tr = this.train(id);
    const def = TRAINS[tr.type];
    if (tr.cars >= def.max) return { ok: false, reason: 'これ以上増結できません' };
    if (!this.canAfford(def.carPrice)) return { ok: false, reason: 'お金が足りません' };
    this.spend(def.carPrice);
    tr.cars++;
    this.emit('trains');
    this.emit('sfx', 'build');
    return { ok: true };
  }

  sellTrain(id, silent = false) {
    const tr = this.train(id);
    if (!tr) return { ok: false };
    const def = TRAINS[tr.type];
    this.earn(Math.round((def.price + (tr.cars - def.cars) * def.carPrice) * 0.4), 'other');
    if (tr.driver) { const p = this.staffById(tr.driver); if (p) p.job = null; }
    this.s.trains.splice(this.s.trains.indexOf(tr), 1);
    if (!silent) { this.computeStationCache(); this.emit('trains'); this.emit('sfx', 'remove'); }
    return { ok: true };
  }

  trainName(tr) { return `${TRAINS[tr.type].name} ${tr.no}号`; }

  // 現在の区間の曲線
  legCurve(tr) {
    const rt = this.routeRT.get(tr.route);
    if (!rt || !rt.valid || !rt.legs.length) return null;
    const leg = rt.legs[Math.min(tr.leg, rt.legs.length - 1)];
    return tr.dir > 0 ? leg.curve : leg.rev;
  }

  // 車両 k の位置（out: {x,z,tx,tz,rot}）
  carPose(tr, k, out) {
    const c = this.legCurve(tr);
    if (!c) return null;
    const n = tr.cars;
    const off = tr.orient * ((n - 1) / 2 - k) * CAR_SPACING;
    c.at(tr.s + off, out);
    // 左側通行
    out.x += out.tz * tr.lat; out.z += -out.tx * tr.lat;
    out.rot = Math.atan2(out.tx, out.tz) + (tr.orient < 0 ? Math.PI : 0);
    return out;
  }

  trainVmax(tr) {
    const def = TRAINS[tr.type];
    let v = def.speed / 38;
    if (tr.driver) { const p = this.staffById(tr.driver); if (p) v *= 1 + p.drive * 0.004; }
    return v * this.globalSpeedMult;
  }

  stopIndexAt(tr) {
    // 到着駅のstops内インデックス
    const r = this.route(tr.route);
    if (tr.dir > 0) return (tr.leg + 1) % r.stops.length;
    return tr.leg;
  }

  updateTrains(dt) {
    for (const tr of this.s.trains) {
      const c = this.legCurve(tr);
      if (!c) continue;
      tr.lat += (LAT - tr.lat) * Math.min(1, dt * 2.5);
      if (tr.state === 'dwell') {
        tr.dwellT -= dt;
        if (tr.dwellT <= 0) { tr.state = 'run'; tr.v = 0; }
        continue;
      }
      const vmax = this.trainVmax(tr);
      const acc = Math.max(0.5, vmax * 0.45), dec = acc * 1.3;
      const remain = c.length - tr.s;
      const vStop = Math.sqrt(2 * dec * Math.max(0, remain));
      const target = Math.min(vmax, vStop);
      if (tr.v < target) tr.v = Math.min(target, tr.v + acc * dt); else tr.v = target;
      tr.v = Math.max(tr.v, 0.08);
      tr.s += tr.v * dt;
      if (tr.s >= c.length - 1e-3) this.arrive(tr, c);
    }
  }

  arrive(tr, curve) {
    const r = this.route(tr.route);
    const rt = this.routeRT.get(tr.route);
    const m = rt.legs.length;
    const arrIdx = this.stopIndexAt(tr);
    const st = this.station(r.stops[arrIdx]);
    const endTan = curve.endTangent();
    // 次の区間へ
    if (r.loop) { tr.leg = (tr.leg + 1) % m; }
    else if (tr.dir > 0) { if (tr.leg + 1 < m) tr.leg++; else tr.dir = -1; }
    else { if (tr.leg - 1 >= 0) tr.leg--; else tr.dir = 1; }
    const nc = this.legCurve(tr);
    const st2 = nc.startTangent();
    if (endTan[0] * st2[0] + endTan[1] * st2[1] < 0) { tr.orient *= -1; tr.lat = -tr.lat; }
    tr.s = 0; tr.v = 0; tr.state = 'dwell';
    // 乗降
    let n = 0, rev = 0;
    tr.onboard = tr.onboard.filter(g => {
      if (g.dest === st.id) { n += g.n; rev += g.n * g.fare; return false; }
      return true;
    });
    tr.load -= n;
    if (n > 0) {
      rev = Math.round(rev);
      this.earn(rev, 'fare');
      tr.m.rev += rev; tr.m.pax += n; tr.totalRev += rev; tr.totalPax += n;
      st.m.alight += n; st.m.fare += rev; st.flowWeek += n; st.total += n;
      r.m = (r.m || 0) + rev;
      this.s.stats.totalPassengers += n;
      this.s.stats.month.pax = (this.s.stats.month.pax || 0) + n;
      this.s.stats.year.pax = (this.s.stats.year.pax || 0) + n;
      this.emit('float', { x: st.i + 0.5, z: st.j + 0.5, y: 1.2, text: '+' + fmtShort(rev), kind: 'fare' });
      this.emit('sfx', 'coin');
    }
    // 乗車
    const cap = this.trainCapacity(tr);
    const free = cap - tr.load;
    const dests = this.upcomingStops(tr, r);
    let boarded = 0;
    if (free > 0 && dests.length && st.waiting >= 1) {
      const nb = Math.min(Math.floor(st.waiting), free);
      st.waiting -= nb;
      const ws = dests.map(d => (this.station(d.id)?._weight || 30));
      const wsum = ws.reduce((a, b) => a + b, 0);
      let left = nb;
      const fareLv = FARE_LEVELS[this.s.fareLevel].mult;
      const def = TRAINS[tr.type];
      const ic = this.isResearched('ic') ? 1.1 : 1;
      dests.forEach((d, i) => {
        let cnt = i === dests.length - 1 ? left : Math.round(nb * ws[i] / wsum);
        cnt = Math.min(cnt, left);
        if (cnt <= 0) return;
        left -= cnt;
        const fare = (FARE_BASE + FARE_PER_TILE * d.dist) * def.fare * fareLv * ic;
        const g = tr.onboard.find(x => x.dest === d.id);
        if (g) { g.fare = (g.fare * g.n + fare * cnt) / (g.n + cnt); g.n += cnt; } else tr.onboard.push({ dest: d.id, n: cnt, fare });
      });
      boarded = nb - left;
      tr.load += boarded;
      st.m.board += boarded; st.flowWeek += boarded;
    }
    const gate = this.isResearched('gate') ? 0.7 : 1;
    tr.dwellT = (1.0 + (n + boarded) / 160) * gate;
  }

  // 列車がこれから止まる駅（折り返しまで）と距離
  upcomingStops(tr, r) {
    const rt = this.routeRT.get(tr.route);
    const m = rt.legs.length;
    const res = [];
    if (r.loop) {
      let d = 0, leg = tr.leg;
      for (let c = 0; c < r.stops.length - 1; c++) {
        d += rt.legs[leg].len;
        res.push({ id: r.stops[(leg + 1) % r.stops.length], dist: d });
        leg = (leg + 1) % m;
      }
    } else if (tr.dir > 0) {
      let d = 0;
      for (let leg = tr.leg; leg < m; leg++) { d += rt.legs[leg].len; res.push({ id: r.stops[leg + 1], dist: d }); }
    } else {
      let d = 0;
      for (let leg = tr.leg; leg >= 0; leg--) { d += rt.legs[leg].len; res.push({ id: r.stops[leg], dist: d }); }
    }
    return res;
  }

  // ===== 駅キャッシュ（利用圏・観光・魅力） =====
  computeStationCache(checkCombos = false) {
    const sts = this.s.stations;
    const cover = new Uint8Array(N * N);
    for (const st of sts) {
      const R = STATION_LEVELS[st.level].radius;
      st._tiles = [];
      for (let b = Math.floor(st.j - R); b <= Math.ceil(st.j + R); b++) for (let a = Math.floor(st.i - R); a <= Math.ceil(st.i + R); a++) {
        if (!inb(a, b)) continue;
        if ((a - st.i) ** 2 + (b - st.j) ** 2 > R * R) continue;
        const k = idx(a, b); cover[k]++; st._tiles.push(k);
      }
    }
    const servedSet = new Set();
    for (const r of this.s.routes) if (this.s.trains.some(t => t.route === r.id)) for (const id of r.stops) servedSet.add(id);
    for (const st of sts) {
      let catchPop = 0;
      for (const k of st._tiles) { const b = this.bMap.get(k); if (b) catchPop += BTYPES[b.t].cap / cover[k]; }
      st._catch = catchPop;
      st._served = servedSet.has(st.id);
      st._attract = 0; st._catchMult = 0; st._tour = 0; st._pop = 0; st._fac = []; st._combos = [];
    }
    for (const f of this.s.facilities) {
      const st = this.station(f.station); if (!st) continue;
      const def = FACILITIES[f.type];
      st._attract += def.attract; st._catchMult += def.catch || 0; st._tour += def.tourists || 0; st._pop += def.pop || 0;
      st._fac.push(f.type);
    }
    // 観光地 → 最寄り駅
    for (const st of sts) st._landmarks = [];
    for (const l of this.world.landmarks) {
      const c = (l.size - 1) / 2;
      let best = null, bd = 1e9;
      for (const st of sts) {
        const d = Math.hypot(st.i - (l.i + c), st.j - (l.j + c));
        if (d <= STATION_LEVELS[st.level].radius + 1.5 && d < bd) { bd = d; best = st; }
      }
      if (best) { best._landmarks.push(l); let tv = LANDMARKS[l.type].tourists; const ss = this.season(); if (ss === 'summer' && LANDMARKS[l.type].summer) tv *= LANDMARKS[l.type].summer; if (ss === 'autumn' && LANDMARKS[l.type].autumn) tv *= LANDMARKS[l.type].autumn; if (ss === 'spring' && l.type === 'castle') tv *= 1.6; best._tour += tv; }
    }
    // コンボ
    for (const st of sts) {
      const set = new Set(st._fac);
      for (const cb of COMBOS) {
        if (cb.need.every(t => set.has(t))) {
          st._combos.push(cb.id);
          st._attract += 0.05;
          if (checkCombos && !this.s.combosFound.includes(cb.id)) {
            this.s.combosFound.push(cb.id);
            this.s.popularity = Math.min(100, this.s.popularity + 3);
            this.earn(200 * MAN, 'other');
            this.emit('combo', { combo: cb, station: st });
          }
        }
      }
      st._weight = st._catch * (1 + st._catchMult) * 0.035 + st._tour * 2 + 30;
    }
  }

  // ===== 時間 =====
  update(dt) {
    if (this.speed <= 0) return;
    const gdt = dt * this.speed;
    // 長いフレームは分割
    const steps = Math.ceil(gdt / 0.1);
    const h = gdt / steps;
    for (let i = 0; i < steps; i++) {
      this.updateTrains(h);
      this.s.time.t += h;
      if (this.s.time.t >= WEEK_SEC) { this.s.time.t -= WEEK_SEC; this.weekTick(); }
    }
  }

  dayPhase() {
    // 月の中での進み具合 0..1
    const t = this.s.time;
    return ((t.week - 1) + t.t / WEEK_SEC) / 4;
  }

  campaignMult() { return this.s.campaigns.reduce((a, c) => a + (CAMPAIGNS.find(x => x.id === c.id)?.mult || 0), 0); }

  weekTick() {
    const s = this.s;
    s.time.weeks++;
    this.computeStationCache(true);
    // 乗客発生
    const popMult = 0.4 + s.popularity / 50;
    const fareD = FARE_LEVELS[s.fareLevel].demand;
    const camp = 1 + this.campaignMult();
    const tourBoost = s.events.some(e => e.kind === 'tour') ? 2 : 1;
    let comfortSum = {}, comfortCnt = {};
    for (const tr of s.trains) {
      const r = this.route(tr.route); if (!r) continue;
      const cf = TRAINS[tr.type].comfort + (this.isResearched('comfort') ? 1 : 0);
      for (const id of r.stops) { comfortSum[id] = (comfortSum[id] || 0) + cf; comfortCnt[id] = (comfortCnt[id] || 0) + 1; }
    }
    for (const st of s.stations) {
      st.genWeek = 0;
      if (!st._served) { st.waiting = Math.max(0, st.waiting * 0.5); st.lostWeek = 0; st.flowWeek = 0; continue; }
      let ev = 1;
      for (const e of s.events) if (e.kind === 'festival' && e.station === st.id) ev *= 2.5;
      let gen = (st._catch * (1 + st._catchMult) * 0.035 + st._tour * tourBoost) * popMult * (1 + st._attract) * fareD * ev * camp;
      gen *= 0.85 + this.rng.next() * 0.3;
      st.genWeek = gen;
      st.waiting += gen;
      const master = st.master ? this.staffById(st.master) : null;
      const cap = STATION_LEVELS[st.level].cap * (1 + (master ? master.service * 0.01 : 0));
      st.lostWeek = 0;
      if (st.waiting > cap) { st.lostWeek = st.waiting - cap; st.waiting = cap; }
      // 満足度
      const cf = comfortCnt[st.id] ? comfortSum[st.id] / comfortCnt[st.id] : 1;
      let sat = 50 + cf * 5 + Math.min(15, st._fac.length * 2) + (master ? master.service * 0.2 : 0) + (this.isResearched('gate') ? 5 : 0)
        - (st.waiting / cap) * 15 - Math.min(15, (st.lostWeek / Math.max(1, gen)) * 40);
      st.satisfaction = clamp(st.satisfaction * 0.6 + clamp(sat, 0, 100) * 0.4, 0, 100);
    }
    // 施設の売上
    for (const f of s.facilities) {
      const st = this.station(f.station); if (!st) continue;
      const def = FACILITIES[f.type];
      if (!def.spend) continue;
      let mult = 1;
      for (const cid of st._combos) { const cb = COMBOS.find(c => c.id === cid); if (cb.need.includes(f.type)) mult += cb.bonus; }
      const master = st.master ? this.staffById(st.master) : null;
      if (master) mult += master.service * 0.01;
      if (def.coast && this.nearTile(f.i, f.j, T.WATER, 3)) mult *= def.coast;
      if (def.mountain && this.nearTile(f.i, f.j, T.MOUNTAIN, 3)) mult *= def.mountain;
      const flow = st.flowWeek + (def.tourists ? st._tour * 0.3 : 0);
      const inc = Math.round(flow * def.spend * mult * FACILITY_MULT);
      if (inc > 0) {
        this.earn(inc, 'facility');
        f.m += inc; f.total += inc;
        if (inc >= 5000) this.emit('float', { x: f.i + f.size / 2, z: f.j + f.size / 2, y: 1.0 + f.size * 0.3, text: '+' + fmtShort(inc), kind: 'shop' });
      }
    }
    for (const st of s.stations) st.flowWeek = 0;
    // 研究
    const rs = s.research.current;
    if (rs) {
      const lab = s.staff.filter(p => p.job && p.job.kind === 'lab');
      rs.progress += 3 + lab.reduce((a, p) => a + p.tech * 0.15, 0);
      const def = RESEARCH.find(r => r.id === rs.id);
      if (rs.progress >= def.work) {
        s.research.done.push(rs.id);
        s.research.current = null;
        if (rs.id === 'ic') s.popularity = Math.min(100, s.popularity + 5);
        this.emit('research', def);
        this.emit('sfx', 'fanfare');
      }
    }
    // 宣伝・イベントの残り期間
    s.campaigns = s.campaigns.filter(c => --c.weeks > 0);
    s.events = s.events.filter(e => --e.weeks > 0);
    this.globalSpeedMult = s.events.some(e => e.kind === 'typhoon') ? 0.6 : s.events.some(e => e.kind === 'snow') ? 0.75 : 1;
    // ランダムイベント
    if (s.trains.length && this.rng.chance(0.07)) this.randomEvent();
    // カレンダー
    s.time.week++;
    if (s.time.week > 4) {
      s.time.week = 1;
      this.monthEnd();
      s.time.month++;
      if (s.time.month > 12) s.time.month = 1;
      if (s.time.month === 4) { this.yearEnd(); s.time.year++; }
      this.emit('season');
      this.emit('newMonth');
    }
    this.checkGoals();
    this.emit('week');
  }

  nearTile(i, j, type, r) {
    for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) if (inb(a, b) && this.world.tiles[idx(a, b)] === type) return true;
    return false;
  }

  monthEnd() {
    const s = this.s;
    const eco = this.isResearched('eco') ? 0.8 : 1;
    let trainUp = 0; for (const tr of s.trains) { const d = TRAINS[tr.type]; trainUp += (d.upkeep + (tr.cars - d.cars) * d.upkeep * 0.15) * eco; }
    let facUp = 0; for (const f of s.facilities) facUp += FACILITIES[f.type].upkeep;
    let stUp = 0; for (const st of s.stations) stUp += STATION_LEVELS[st.level].upkeep;
    const trackUp = this.edges.size * TRACK_UPKEEP;
    let sal = 0; for (const p of s.staff) sal += p.salary;
    const interest = s.loan * 0.004;
    this.spend(Math.round(trainUp), 'trainUpkeep');
    this.spend(Math.round(facUp), 'facilityUpkeep');
    this.spend(Math.round(stUp + trackUp), 'infraUpkeep');
    this.spend(Math.round(sal), 'salary');
    if (interest > 0) this.spend(Math.round(interest), 'interest');
    // 町の成長
    const flowByTown = new Map();
    for (const st of s.stations) {
      let best = null, bd = 1e9;
      for (const t of s.towns) { const d = Math.hypot(t.cx - st.i, t.cz - st.j); if (d < bd) { bd = d; best = t; } }
      if (best && bd <= townRadius(best.pop) + 4) {
        const f = flowByTown.get(best.id) || { flow: 0, served: false, attract: 0 };
        f.flow += st.m.board + st.m.alight; f.served = f.served || st._served; f.attract += st._attract;
        flowByTown.set(best.id, f);
      }
    }
    let grew = false;
    for (const t of s.towns) {
      const f = flowByTown.get(t.id);
      let rate = 0.001;
      if (f && f.served) rate = 0.006 + Math.min(0.03, (f.flow / Math.max(300, t.pop)) * 0.05) + Math.min(0.01, f.attract * 0.01);
      for (const e of s.events) if (e.kind === 'movein' && e.town === t.id) rate += 0.02;
      t.pop += t.pop * rate + (f && f.served ? 4 : 0);
      if (this.growTownBuildings(t)) grew = true;
    }
    if (grew) this.emit('towns');
    // 社員の経験
    for (const p of s.staff) {
      p.exp += p.job ? 14 : 6;
      if (p.exp >= p.lv * 25) {
        p.exp -= p.lv * 25; p.lv++;
        p.drive += this.rng.int(1, 4); p.service += this.rng.int(1, 4); p.tech += this.rng.int(1, 4);
        if (p.job) { const key = p.job.kind === 'train' ? 'drive' : p.job.kind === 'station' ? 'service' : 'tech'; p[key] += this.rng.int(2, 4); }
        p.salary += 1 * MAN;
        this.emit('toast', { icon: '⬆️', text: `${p.name}がレベル${p.lv}になりました！` });
      }
    }
    // 人気度
    const served = s.stations.filter(st => st._served);
    const satAvg = served.length ? served.reduce((a, st) => a + st.satisfaction, 0) / served.length : 50;
    let facPop = 0; for (const f of s.facilities) facPop += FACILITIES[f.type].pop || 0;
    const d = (satAvg - 48) / 10 + FARE_LEVELS[s.fareLevel].pop + Math.min(3, facPop) - s.popularity * 0.02 + (served.length ? 0.8 : 0);
    s.popularity = clamp(s.popularity + d, 0, 100);
    // 集計
    const mo = s.stats.month;
    const income = (mo.fare || 0) + (mo.facility || 0);
    const running = (mo.trainUpkeep || 0) + (mo.facilityUpkeep || 0) + (mo.infraUpkeep || 0) + (mo.salary || 0) + (mo.interest || 0) + (mo.ads || 0);
    const profit = income + (mo.other || 0) - running;
    s.stats.lastMonthProfit = profit;
    s.stats.history.push({ y: s.time.year, mo: s.time.month, income, running, profit, pax: mo.pax || 0, construction: mo.construction || 0, money: s.money });
    if (s.stats.history.length > 36) s.stats.history.shift();
    this.emit('monthReport', { month: s.time.month, income, running, profit, pax: mo.pax || 0, detail: { ...mo } });
    // 月次リセット
    s.stats.month = emptyMonth();
    for (const st of s.stations) st.m = { board: 0, alight: 0, fare: 0 };
    for (const tr of s.trains) tr.m = { rev: 0, pax: 0 };
    for (const f of s.facilities) f.m = 0;
    for (const r of s.routes) r.m = 0;
    // 会社規模
    const sc = this.scaleIndex();
    if (sc > s.scale) {
      s.scale = sc;
      this.emit('scaleUp', SCALES[sc]);
      this.emit('sfx', 'fanfare');
    }
    this.emit('autosave');
  }

  yearEnd() {
    const s = this.s;
    const y = s.stats.year;
    const income = (y.fare || 0) + (y.facility || 0);
    const running = (y.trainUpkeep || 0) + (y.facilityUpkeep || 0) + (y.infraUpkeep || 0) + (y.salary || 0) + (y.interest || 0) + (y.ads || 0);
    const rep = { year: s.time.year, fare: y.fare || 0, facility: y.facility || 0, other: y.other || 0, running, construction: y.construction || 0, research: y.research || 0, profit: income + (y.other || 0) - running, pax: y.pax || 0, money: s.money, pop: this.totalPop(), popularity: s.popularity };
    s.stats.yearHistory.push(rep);
    s.stats.year = emptyMonth();
    this.emit('yearReport', rep);
  }

  randomEvent() {
    const s = this.s;
    const se = this.season();
    const pool = ['festival', 'fan', 'news', 'movein', 'visit', 'tour', 'investor'];
    if (se === 'summer' || se === 'autumn') pool.push('typhoon');
    if (se === 'winter') pool.push('snow');
    const kind = this.rng.pick(pool);
    const served = s.stations.filter(st => st._served);
    const festName = { spring: '桜まつり', summer: '夏祭り', autumn: '収穫祭', winter: '雪まつり' }[se];
    switch (kind) {
      case 'festival': {
        if (!served.length) return;
        const st = this.rng.pick(served);
        s.events.push({ kind, station: st.id, weeks: 3 });
        this.emit('toast', { icon: '🏮', text: `${st.name.replace(/駅$/, '')}で${festName}！しばらく乗客が増えそうです。`, big: true });
        break;
      }
      case 'fan':
        s.popularity = Math.min(100, s.popularity + 3);
        this.emit('toast', { icon: '📷', text: '鉄道ファンが写真を撮りに来ました！人気度アップ。', big: true }); break;
      case 'news':
        s.popularity = Math.min(100, s.popularity + 5);
        this.emit('toast', { icon: '📰', text: `${s.companyName}が新聞で紹介されました！人気度アップ。`, big: true }); break;
      case 'movein': {
        const t = this.rng.pick(s.towns);
        s.events.push({ kind, town: t.id, weeks: 5 });
        this.emit('toast', { icon: '📦', text: `${t.name}に新しい住民が引っ越してきました。`, big: true }); break;
      }
      case 'visit':
        if (s.research.current) { s.research.current.progress += 20; this.emit('toast', { icon: '🎒', text: '子どもたちが社会見学に来ました。研究がはかどります！', big: true }); }
        else { s.popularity = Math.min(100, s.popularity + 2); this.emit('toast', { icon: '🎒', text: '子どもたちが社会見学に来ました。', big: true }); }
        break;
      case 'tour':
        if (!this.world.landmarks.length) return;
        s.events.push({ kind, weeks: 6 });
        this.emit('toast', { icon: '🧳', text: '観光ブーム到来！観光客が増えています。', big: true }); break;
      case 'investor': {
        const amt = Math.max(100 * MAN, Math.round(this.assetValue() * 0.02 / MAN) * MAN);
        this.earn(amt, 'other');
        this.emit('toast', { icon: '💰', text: `投資家が${fmtMoney(amt)}を出資してくれました！`, big: true }); break;
      }
      case 'typhoon':
        s.events.push({ kind, weeks: 2 });
        this.emit('toast', { icon: '🌀', text: '台風が接近中…列車は徐行運転です。', big: true }); break;
      case 'snow':
        s.events.push({ kind, weeks: 2 });
        this.emit('toast', { icon: '❄️', text: '大雪です。列車は徐行運転中…', big: true }); break;
    }
  }

  // ===== 研究 =====
  researchAvailable(def) {
    if (this.isResearched(def.id)) return false;
    return (def.req || []).every(r => this.isResearched(r));
  }
  startResearch(id) {
    const def = RESEARCH.find(r => r.id === id);
    if (!def || !this.researchAvailable(def)) return { ok: false };
    if (this.s.research.current) return { ok: false, reason: 'ほかの研究を進めています' };
    if (!this.canAfford(def.cost)) return { ok: false, reason: 'お金が足りません' };
    this.spend(def.cost, 'research');
    this.s.research.current = { id, progress: 0 };
    this.emit('sfx', 'click');
    return { ok: true };
  }

  // ===== 社員 =====
  maxStaff() { return SCALES[this.s.scale].staff; }
  makeCandidate(tier) {
    const rng = this.rng;
    const lo = [4, 18, 38][tier], hi = [28, 52, 78][tier];
    const p = {
      id: this.newId(), name: rng.pick(SURNAMES) + ' ' + rng.pick(GIVEN_NAMES), lv: 1, exp: 0,
      drive: rng.int(lo, hi), service: rng.int(lo, hi), tech: rng.int(lo, hi), job: null,
      look: { hair: rng.int(0, 5), skin: rng.int(0, 2), hat: rng.int(0, 3), bg: rng.int(0, 5) },
    };
    // 得意分野
    const best = rng.pick(['drive', 'service', 'tech']);
    p[best] = Math.min(99, p[best] + rng.int(6, 16));
    p.salary = Math.round(8 + (p.drive + p.service + p.tech) * 0.12) * MAN;
    return p;
  }
  recruit(tier) {
    const cost = [30, 300, 1500][tier] * MAN;
    if (!this.canAfford(cost)) return { ok: false, reason: 'お金が足りません' };
    if (this.s.staff.length >= this.maxStaff()) return { ok: false, reason: `今の会社規模では${this.maxStaff()}人までです` };
    this.spend(cost, 'other_exp');
    this.s.candidates = [0, 1, 2].map(() => this.makeCandidate(tier));
    return { ok: true };
  }
  hire(id) {
    const c = this.s.candidates.find(x => x.id === id);
    if (!c) return { ok: false };
    if (this.s.staff.length >= this.maxStaff()) return { ok: false, reason: '社員がいっぱいです' };
    this.s.staff.push(c);
    this.s.candidates = [];
    this.emit('staff'); this.emit('sfx', 'fanfare');
    this.checkGoals();
    return { ok: true };
  }
  fire(id) {
    const p = this.staffById(id); if (!p) return { ok: false };
    this.unassign(p);
    this.s.staff.splice(this.s.staff.indexOf(p), 1);
    this.emit('staff');
    return { ok: true };
  }
  unassign(p) {
    if (!p.job) return;
    if (p.job.kind === 'train') { const tr = this.train(p.job.id); if (tr) tr.driver = null; }
    if (p.job.kind === 'station') { const st = this.station(p.job.id); if (st) st.master = null; }
    p.job = null;
  }
  assign(pid, kind, id) {
    const p = this.staffById(pid); if (!p) return { ok: false };
    this.unassign(p);
    if (kind === 'train') {
      const tr = this.train(id); if (!tr) return { ok: false };
      if (tr.driver) { const o = this.staffById(tr.driver); if (o) o.job = null; }
      tr.driver = p.id; p.job = { kind, id };
    } else if (kind === 'station') {
      const st = this.station(id); if (!st) return { ok: false };
      if (st.master) { const o = this.staffById(st.master); if (o) o.job = null; }
      st.master = p.id; p.job = { kind, id };
    } else if (kind === 'lab') {
      if (this.s.staff.filter(x => x.job && x.job.kind === 'lab').length >= 3) return { ok: false, reason: '研究所は3人までです' };
      p.job = { kind: 'lab', id: 0 };
    }
    this.emit('staff');
    return { ok: true };
  }
  jobLabel(p) {
    if (!p.job) return '待機中';
    if (p.job.kind === 'train') { const tr = this.train(p.job.id); return tr ? `運転士（${this.trainName(tr)}）` : '待機中'; }
    if (p.job.kind === 'station') { const st = this.station(p.job.id); return st ? `駅長（${st.name}）` : '待機中'; }
    return '研究員';
  }
  trainStaff(pid, stat) {
    const p = this.staffById(pid); if (!p) return { ok: false };
    const cost = 30 * MAN * p.lv;
    if (!this.canAfford(cost)) return { ok: false, reason: 'お金が足りません' };
    if (p[stat] >= 99) return { ok: false, reason: 'これ以上上がりません' };
    this.spend(cost, 'other_exp');
    const inc = this.rng.int(3, 7);
    p[stat] = Math.min(99, p[stat] + inc);
    p.exp += 5;
    this.emit('staff');
    return { ok: true, inc };
  }

  // ===== 宣伝・経営 =====
  runCampaign(id) {
    const c = CAMPAIGNS.find(x => x.id === id);
    if (!this.canAfford(c.cost)) return { ok: false, reason: 'お金が足りません' };
    if (this.s.campaigns.some(x => x.id === id)) return { ok: false, reason: 'すでに実施中です' };
    this.spend(c.cost, 'ads');
    this.s.campaigns.push({ id, weeks: c.weeks });
    this.s.popularity = Math.min(100, this.s.popularity + c.pop);
    this.emit('sfx', 'fanfare');
    return { ok: true };
  }
  maxLoan() { return SCALES[this.s.scale].loan; }
  borrow(amt) {
    if (this.s.loan + amt > this.maxLoan()) return { ok: false, reason: '借入限度額をこえています' };
    this.s.loan += amt; this.s.money += amt; this.emit('money');
    return { ok: true };
  }
  repay(amt) {
    amt = Math.min(amt, this.s.loan);
    if (!this.canAfford(amt)) return { ok: false, reason: 'お金が足りません' };
    this.s.loan -= amt; this.s.money -= amt; this.emit('money');
    return { ok: true };
  }

  // ===== 集計 =====
  assetValue() {
    const s = this.s;
    let v = s.money - s.loan;
    for (const st of s.stations) for (let l = 1; l <= st.level; l++) v += STATION_LEVELS[l].cost * 0.6;
    for (const f of s.facilities) v += FACILITIES[f.type].cost * 0.6;
    for (const tr of s.trains) v += TRAINS[tr.type].price * 0.6;
    for (const sg of s.segments) v += sg.cost * 0.6;
    return v;
  }
  scaleIndex() {
    const v = this.assetValue();
    let i = 0;
    for (let k = 0; k < SCALES.length; k++) if (v >= SCALES[k].min) i = k;
    return Math.max(i, this.s.scale || 0);
  }
  totalPop() { return this.s.towns.reduce((a, t) => a + t.pop, 0); }
  landmarkStationCount() { return this.s.stations.filter(st => st._landmarks && st._landmarks.length).length; }
  townsServedRatio() {
    let c = 0;
    for (const t of this.s.towns) if (this.s.stations.some(st => Math.hypot(st.i - t.cx, st.j - t.cz) <= townRadius(t.pop) + 3)) c++;
    return c / this.s.towns.length;
  }

  currentGoal() { return GOALS[this.s.goalIdx] || null; }
  checkGoals() {
    let g = this.currentGoal();
    let guard = 0;
    while (g && g.check(this) && guard++ < 5) {
      this.s.goalIdx++;
      if (g.reward) this.earn(g.reward, 'other');
      this.emit('goal', g);
      g = this.currentGoal();
    }
  }
}

function emptyMonth() { return { fare: 0, facility: 0, other: 0, trainUpkeep: 0, facilityUpkeep: 0, infraUpkeep: 0, salary: 0, interest: 0, construction: 0, research: 0, ads: 0, other_exp: 0, pax: 0 }; }
