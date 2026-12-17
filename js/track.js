// 線路：方向・経路探索・曲線
import { N, T, idx, inb } from './world.js';

// 0:E 1:SE 2:S 3:SW 4:W 5:NW 6:N 7:NE  (x右, z下)
export const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export const opp = d => (d + 4) & 7;
export const turnDiff = (a, b) => { const x = Math.abs(a - b) & 7; return Math.min(x, 8 - x); };
export const edgeKey = (a, b) => (a < b ? a * 4096 + b : b * 4096 + a);
export const keyTiles = k => [Math.floor(k / 4096), k % 4096];
export function dirBetween(a, b) {
  const ai = a % N, aj = (a / N) | 0, bi = b % N, bj = (b / N) | 0;
  const dx = bi - ai, dz = bj - aj;
  for (let d = 0; d < 8; d++) if (DIRS[d][0] === dx && DIRS[d][1] === dz) return d;
  return -1;
}

// 駅のマス（中心 ± 1, 軸方向）
export function stationTiles(st) {
  const [dx, dz] = st.axis === 0 ? [1, 0] : [0, 1];
  return [idx(st.i - dx, st.j - dz), idx(st.i, st.j), idx(st.i + dx, st.j + dz)];
}
// 駅の出口：[端のマス, 外向き方向]
export function stationPorts(st) {
  if (st.axis === 0) return [[idx(st.i - 1, st.j), 4], [idx(st.i + 1, st.j), 0]];
  return [[idx(st.i, st.j - 1), 6], [idx(st.i, st.j + 1), 2]];
}
export const axisDirs = axis => (axis === 0 ? [0, 4] : [2, 6]);

class Heap {
  constructor() { this.a = []; }
  push(n, p) { const a = this.a; a.push([p, n]); let i = a.length - 1; while (i > 0) { const pi = (i - 1) >> 1; if (a[pi][0] <= a[i][0]) break;[a[pi], a[i]] = [a[i], a[pi]]; i = pi; } }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break;[a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top[1];
  }
  get size() { return this.a.length; }
}

// 建設用経路探索：駅Aから駅Bへ、地形コストを考慮して線路を引く
// ctx: { tiles, occKind, occId, stationById, hasEdge(a,b), bridgeMult, tunnelMult }
export function findBuildPath(ctx, A, B) {
  const S = N * N * 8;
  const g = new Float32Array(S).fill(Infinity);
  const prev = new Int32Array(S).fill(-1);
  const heap = new Heap();
  const portsB = stationPorts(B);
  const goalTiles = new Map(); // portTile -> inward dir
  for (const [end, out] of portsB) {
    const [dx, dz] = DIRS[out];
    const pi = (end % N) + dx, pj = ((end / N) | 0) + dz;
    if (inb(pi, pj)) goalTiles.set(idx(pi, pj), [opp(out), end]);
  }
  const tileFactor = (k) => {
    const t = ctx.tiles[k];
    let f = 1;
    if (t === T.WATER) f = ctx.bridgeMult;
    else if (t === T.MOUNTAIN) f = ctx.tunnelMult;
    else if (t === T.FOREST) f = 1.15;
    if (ctx.occKind[k] === 1) f += 2.5; // 建物
    return f;
  };
  const passable = (k, d) => {
    const ok = ctx.occKind[k];
    if (ok === 3 || ok === 4) return false; // 施設・観光地
    if (ok === 2) {
      const st = ctx.stationById(ctx.occId[k]);
      if (!st || st === A || st === B) return false;
      const [d1, d2] = axisDirs(st.axis);
      return d === d1 || d === d2;
    }
    return true;
  };
  const enterOk = (fromK, toK, d) => {
    // 駅マスから出るときは軸方向のみ
    if (ctx.occKind[fromK] === 2) {
      const st = ctx.stationById(ctx.occId[fromK]);
      if (st && st !== A) { const [d1, d2] = axisDirs(st.axis); if (d !== d1 && d !== d2) return false; }
    }
    return passable(toK, d);
  };
  const ti = k => k % N, tj = k => (k / N) | 0;
  const hB = (k) => {
    let best = Infinity;
    for (const gk of goalTiles.keys()) {
      const dx = Math.abs(ti(k) - ti(gk)), dz = Math.abs(tj(k) - tj(gk));
      best = Math.min(best, Math.max(dx, dz) + 0.414 * Math.min(dx, dz));
    }
    return best * 0.15;
  };
  for (const [end, out] of stationPorts(A)) {
    const [dx, dz] = DIRS[out];
    const pi = (end % N) + dx, pj = ((end / N) | 0) + dz;
    if (!inb(pi, pj)) continue;
    const pk = idx(pi, pj);
    if (!passable(pk, out)) continue;
    const s = pk * 8 + out;
    const c = (ctx.hasEdge(end, pk) ? 0.15 : 1) * (tileFactor(end) + tileFactor(pk)) / 2;
    if (c < g[s]) { g[s] = c; prev[s] = -2 - end; heap.push(s, c + hB(pk)); }
  }
  let goalState = -1;
  while (heap.size) {
    const s = heap.pop();
    const k = (s / 8) | 0, d = s & 7;
    const gs = g[s];
    if (goalTiles.has(k)) {
      const [inD] = goalTiles.get(k);
      if (turnDiff(d, inD) <= 1) { goalState = s; break; }
    }
    const i = ti(k), j = tj(k);
    for (const nd of [d, (d + 1) & 7, (d + 7) & 7]) {
      const [dx, dz] = DIRS[nd];
      const a = i + dx, b = j + dz;
      if (!inb(a, b)) continue;
      const nk = idx(a, b);
      if (!enterOk(k, nk, nd)) continue;
      const len = (nd & 1) ? 1.4142 : 1;
      let c = ctx.hasEdge(k, nk) ? len * 0.15 : len * (tileFactor(k) + tileFactor(nk)) / 2;
      if (nd !== d) c += 0.3;
      const ns = nk * 8 + nd;
      const ng = gs + c;
      if (ng < g[ns]) { g[ns] = ng; prev[ns] = s; heap.push(ns, ng + hB(nk)); }
    }
  }
  if (goalState < 0) return null;
  // 復元
  const tilesPath = [];
  let s = goalState;
  const [, endB] = goalTiles.get((goalState / 8) | 0);
  tilesPath.push(endB);
  while (s >= 0) {
    tilesPath.push((s / 8) | 0);
    const p = prev[s];
    if (p <= -2) { tilesPath.push(-2 - p); break; }
    s = p;
  }
  tilesPath.reverse();
  return tilesPath;
}

// 既存の線路上で駅から駅への経路（方向転換は駅のみ、曲がりは45°まで）
// ctx: { trackBits(k), stationCenter }
export function findTrackPath(ctx, from, to, preferDir = -1) {
  const S = N * N * 8;
  const g = new Float32Array(S).fill(Infinity);
  const prev = new Int32Array(S).fill(-1);
  const heap = new Heap();
  const c0 = idx(from.i, from.j), c1 = idx(to.i, to.j);
  for (const d of axisDirs(from.axis)) {
    const s = c0 * 8 + d;
    const pen = preferDir >= 0 && d !== preferDir ? 0.001 : 0;
    g[s] = pen; heap.push(s, pen);
  }
  let goal = -1;
  while (heap.size) {
    const s = heap.pop();
    const k = (s / 8) | 0, d = s & 7;
    if (k === c1) { goal = s; break; }
    const bits = ctx.trackBits(k);
    const i = k % N, j = (k / N) | 0;
    for (const nd of [d, (d + 1) & 7, (d + 7) & 7]) {
      if (!(bits & (1 << nd))) continue;
      const [dx, dz] = DIRS[nd];
      const a = i + dx, b = j + dz;
      if (!inb(a, b)) continue;
      const nk = idx(a, b);
      const ns = nk * 8 + nd;
      const ng = g[s] + ((nd & 1) ? 1.4142 : 1);
      if (ng < g[ns]) { g[ns] = ng; prev[ns] = s; heap.push(ns, ng); }
    }
  }
  if (goal < 0) return null;
  const path = [];
  let s = goal;
  while (s >= 0) { path.push((s / 8) | 0); s = prev[s]; }
  path.reverse();
  return path;
}

// タイル列 → 滑らかな折れ線
export function tileCenter(k) { return [(k % N) + 0.5, ((k / N) | 0) + 0.5]; }

export function buildPolyline(tilesPath) {
  const pts = [];
  const n = tilesPath.length;
  const C = tilesPath.map(tileCenter);
  pts.push(C[0]);
  for (let k = 1; k < n; k++) {
    const a = [(C[k - 1][0] + C[k][0]) / 2, (C[k - 1][1] + C[k][1]) / 2];
    pts.push(a);
    if (k < n - 1) {
      const b = [(C[k][0] + C[k + 1][0]) / 2, (C[k][1] + C[k + 1][1]) / 2];
      const d1 = dirBetween(tilesPath[k - 1], tilesPath[k]);
      const d2 = dirBetween(tilesPath[k], tilesPath[k + 1]);
      if (d1 !== d2) {
        const c = C[k];
        const SEG = 6;
        for (let s = 1; s < SEG; s++) {
          const t = s / SEG, u = 1 - t;
          pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
        }
      }
    }
  }
  pts.push(C[n - 1]);
  // 重複除去
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i], q = out[out.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4) out.push(p);
  }
  return out;
}

// 折れ線に沿った位置・接線（両端は直線で延長）
export class PathCurve {
  constructor(pts) {
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.length = this.cum[this.cum.length - 1];
  }
  reversed() { return new PathCurve(this.pts.slice().reverse()); }
  at(s, out) {
    const p = this.pts, c = this.cum, n = p.length;
    if (s <= 0) {
      const tx = p[1][0] - p[0][0], tz = p[1][1] - p[0][1]; const l = Math.hypot(tx, tz) || 1;
      out.x = p[0][0] + tx / l * s; out.z = p[0][1] + tz / l * s; out.tx = tx / l; out.tz = tz / l; return out;
    }
    if (s >= this.length) {
      const tx = p[n - 1][0] - p[n - 2][0], tz = p[n - 1][1] - p[n - 2][1]; const l = Math.hypot(tx, tz) || 1;
      const e = s - this.length;
      out.x = p[n - 1][0] + tx / l * e; out.z = p[n - 1][1] + tz / l * e; out.tx = tx / l; out.tz = tz / l; return out;
    }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const seg = c[hi] - c[lo] || 1;
    const t = (s - c[lo]) / seg;
    const tx = (p[hi][0] - p[lo][0]) / seg, tz = (p[hi][1] - p[lo][1]) / seg;
    out.x = p[lo][0] + (p[hi][0] - p[lo][0]) * t;
    out.z = p[lo][1] + (p[hi][1] - p[lo][1]) * t;
    out.tx = tx; out.tz = tz;
    return out;
  }
  startTangent() { const o = {}; this.at(0.001, o); return [o.tx, o.tz]; }
  endTangent() { const o = {}; this.at(this.length - 0.001, o); return [o.tx, o.tz]; }
}
