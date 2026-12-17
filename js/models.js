// 手続き的に作る3Dモデル（ローポリ・頂点カラー）
import * as THREE from './lib/three.js';
import { TRAINS, FACILITIES } from './data.js';

const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();

export class GB {
  constructor() { this.parts = []; this.glows = []; }
  add(geo, color, p = {}, glow = false) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    tmpE.set(p.rx || 0, p.ry || 0, p.rz || 0, p.order || 'XYZ'); tmpQ.setFromEuler(tmpE);
    tmpM.compose(tmpP.set(p.x || 0, p.y || 0, p.z || 0), tmpQ, tmpS.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1));
    g.applyMatrix4(tmpM);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    (glow ? this.glows : this.parts).push(g);
    geo.dispose?.();
    return this;
  }
  // 底面中心 (x, y, z)
  box(w, h, d, color, x = 0, y = 0, z = 0, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), color, { ...o, x, y: y + h / 2, z }, o.glow); }
  cyl(rt, rb, h, color, x = 0, y = 0, z = 0, o = {}) { return this.add(new THREE.CylinderGeometry(rt, rb, h, o.seg || 10, 1, false), color, { ...o, x, y: (o.rx || o.rz) ? y : y + h / 2, z }, o.glow); }
  cone(r, h, color, x = 0, y = 0, z = 0, o = {}) { return this.add(new THREE.ConeGeometry(r, h, o.seg || 8), color, { ...o, x, y: y + h / 2, z }, o.glow); }
  sphere(r, color, x = 0, y = 0, z = 0, o = {}) { return this.add(new THREE.IcosahedronGeometry(r, o.detail ?? 0), color, { ...o, x, y, z }, o.glow); }
  // 切妻屋根（x方向に長さL、z方向に幅W、高さH）底面y
  gable(L, W, H, color, x = 0, y = 0, z = 0, o = {}) { return this.add(prismGeom(L, W, H), color, { ...o, x, y, z }, o.glow); }
  // 寄棟屋根（四角錐）
  hip(w, d, h, color, x = 0, y = 0, z = 0, o = {}) {
    return this.add(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4), color, { x, y: y + h / 2, z, ry: Math.PI / 4, sx: w, sy: h, sz: d, ...o, order: 'YXZ' }, o.glow);
  }
  merge(other, p = {}) {
    for (const [list, src] of [[this.parts, other.parts], [this.glows, other.glows]]) {
      for (const g0 of src) {
        const g = g0.clone();
        tmpE.set(p.rx || 0, p.ry || 0, p.rz || 0); tmpQ.setFromEuler(tmpE);
        tmpM.compose(tmpP.set(p.x || 0, p.y || 0, p.z || 0), tmpQ, tmpS.set(p.s ?? 1, p.s ?? 1, p.s ?? 1));
        g.applyMatrix4(tmpM); list.push(g);
      }
    }
    return this;
  }
  build() {
    const geom = this.parts.length ? THREE.mergeGeometries(this.parts) : null;
    const glow = this.glows.length ? THREE.mergeGeometries(this.glows) : null;
    for (const g of [...this.parts, ...this.glows]) g.dispose();
    geom?.computeBoundingSphere(); glow?.computeBoundingSphere();
    return { geom, glow };
  }
}

function prismGeom(L, W, H) {
  const hl = L / 2, hw = W / 2;
  const v = [];
  const tri = (a, b, c) => v.push(...a, ...b, ...c);
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  tri([-hl, 0, -hw], [-hl, 0, hw], [-hl, H, 0]);
  tri([hl, 0, hw], [hl, 0, -hw], [hl, H, 0]);
  quad([-hl, 0, hw], [hl, 0, hw], [hl, H, 0], [-hl, H, 0]);
  quad([hl, 0, -hw], [-hl, 0, -hw], [-hl, H, 0], [hl, H, 0]);
  quad([-hl, 0, -hw], [hl, 0, -hw], [hl, 0, hw], [-hl, 0, hw]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// 先端が細くなる鼻（+z方向が先端）
function noseGeom(w, h, L, tip = 0.35, taper = 0.7) {
  const g = new THREE.BoxGeometry(w, h, L, 1, 1, 1).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i), y = p.getY(i);
    if (z > 0) {
      p.setX(i, p.getX(i) * taper);
      if (y > 0) p.setY(i, -h / 2 + h * tip);
    }
  }
  g.computeVertexNormals();
  return g;
}

// ===== 共有マテリアル =====
export const MAT = {
  base: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02, flatShading: true }),
  glow: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1, emissive: new THREE.Color(0xffc870), emissiveIntensity: 0 }),
  ghostOk: new THREE.MeshBasicMaterial({ color: 0x6dff8a, transparent: true, opacity: 0.62, depthWrite: false }),
  ghostNg: new THREE.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.62, depthWrite: false }),
};

const cache = new Map();
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

// ===== 家・ビル =====
const WALLS = [0xfff4e0, 0xf3e3c8, 0xffffff, 0xe8d8c0, 0xf6e7d7, 0xdde6ea];
const ROOFS = [0xd9534f, 0x3d7ab8, 0x4f9a5a, 0x8b5a3c, 0xe67e22, 0x6c5b7b];
const GLASS = 0x3a4a5e;
const GLASS_DARK = 0x2c3748;

// ビルの窓：四面に一枚ずつ窓を並べ、ところどころ消灯させる
function windowRing(b, half, y, cols, pw, ph, seed) {
  const step = (half * 2) / cols;
  for (let face = 0; face < 4; face++) {
    for (let c = 0; c < cols; c++) {
      const off = -half + step * (c + 0.5);
      const hsh = Math.sin(seed * 12.9898 + face * 78.233 + c * 37.719 + y * 91.17) * 43758.5453;
      const lit = (hsh - Math.floor(hsh)) < 0.72;
      const col = lit ? GLASS : GLASS_DARK;
      const o = { glow: lit };
      const e = half + 0.006;
      if (face === 0) b.box(pw, ph, 0.01, col, off, y, e, o);
      else if (face === 1) b.box(pw, ph, 0.01, col, off, y, -e, o);
      else if (face === 2) b.box(0.01, ph, pw, col, e, y, off, o);
      else b.box(0.01, ph, pw, col, -e, y, off, o);
    }
  }
}

export function buildingModel(t, v) {
  return cached(`b${t}_${v}`, () => {
    const b = new GB();
    if (t === 0) {
      const wall = WALLS[v % WALLS.length], roof = ROOFS[v % ROOFS.length];
      const two = v % 3 === 1;
      const h = two ? 0.46 : 0.3;
      b.box(0.56, h, 0.44, wall, 0, 0, 0);
      b.box(0.58, 0.04, 0.46, 0xcfc3b0, 0, 0, 0);
      b.gable(0.64, 0.54, 0.22, roof, 0, h, 0);
      b.box(0.1, 0.16, 0.02, 0x7a5236, 0.14, 0, 0.225);
      for (const z of [0.226, -0.226]) {
        b.box(0.1, 0.09, 0.01, GLASS, -0.12, 0.13, z, { glow: true });
        if (two) { b.box(0.1, 0.09, 0.01, GLASS, -0.12, 0.31, z, { glow: true }); b.box(0.1, 0.09, 0.01, GLASS, 0.14, 0.31, z, { glow: true }); }
      }
      if (v % 2 === 0) b.box(0.07, 0.14, 0.07, 0x8d6e63, 0.18, h + 0.06, -0.08);
    } else if (t === 1) {
      const wall = [0xf2ede4, 0xe9e1d3, 0xdfe7ef, 0xf5e6d0][v % 4];
      const floors = 3;
      const fh = 0.2;
      b.box(0.74, fh * floors, 0.6, wall, 0, 0, 0);
      b.box(0.78, 0.04, 0.64, 0xb7aea0, 0, fh * floors, 0);
      b.box(0.16, 0.12, 0.16, 0xc8c8c8, 0.2, fh * floors + 0.04, -0.1);
      for (let f = 0; f < floors; f++) {
        const y = f * fh + 0.06;
        for (let c = -1; c <= 1; c++) {
          b.box(0.14, 0.09, 0.01, GLASS, c * 0.22, y, 0.301, { glow: true });
          b.box(0.14, 0.09, 0.01, GLASS, c * 0.22, y, -0.301, { glow: true });
        }
        if (f > 0) b.box(0.7, 0.02, 0.06, 0xffffff, 0, f * fh, 0.33);
        if (f > 0) b.box(0.7, 0.05, 0.01, [0x9fb7c9, 0xd3a5a5, 0xa5c9a5, 0xc9b79f][v % 4], 0, f * fh + 0.02, 0.36);
      }
    } else if (t === 2) {
      const body = [0x8fa3b5, 0xa7b4c2, 0xc9c1b4, 0x7d93a8][v % 4];
      const floors = 6, fh = 0.2;
      b.box(0.78, fh * floors, 0.78, body, 0, 0, 0);
      for (let f = 0; f < floors; f++) windowRing(b, 0.39, f * fh + 0.06, 4, 0.13, 0.09, v * 7 + f);
      b.box(0.82, 0.05, 0.82, 0x6b7b8a, 0, fh * floors, 0);
      b.box(0.3, 0.14, 0.3, 0xb0b0b0, -0.15, fh * floors + 0.05, 0.1);
    } else {
      const body = [0xb8c6d4, 0x9aa9b8, 0xd2d6db, 0x8796a6][v % 4];
      b.box(0.86, 0.4, 0.86, 0xc9c3b8, 0, 0, 0);
      b.box(0.88, 0.1, 0.88, GLASS, 0, 0.12, 0, { glow: true });
      const floors = 13, fh = 0.2;
      b.box(0.66, fh * floors, 0.66, body, 0, 0.4, 0);
      for (let f = 0; f < floors; f++) windowRing(b, 0.33, 0.4 + f * fh + 0.06, 3, 0.15, 0.09, v * 13 + f);
      b.box(0.5, 0.3, 0.5, body, 0, 0.4 + fh * floors, 0);
      b.cyl(0.015, 0.02, 0.5, 0xdddddd, 0, 0.7 + fh * floors, 0, { seg: 6 });
      b.sphere(0.03, 0xff4444, 0, 1.2 + fh * floors, 0, { glow: true });
    }
    return b.build();
  });
}

// ===== 木 =====
export function treeTrunkGeom() {
  return cached('trunk', () => { const b = new GB(); b.cyl(0.035, 0.05, 0.16, 0x7a5a3c, 0, 0, 0, { seg: 5 }); return b.build().geom; });
}
export function treeFoliageGeom(kind) {
  return cached('fol' + kind, () => {
    const b = new GB();
    if (kind === 0) { // 針葉樹
      b.cone(0.2, 0.3, 0xffffff, 0, 0.12, 0, { seg: 7 });
      b.cone(0.15, 0.26, 0xffffff, 0, 0.3, 0, { seg: 7 });
      b.cone(0.1, 0.2, 0xffffff, 0, 0.46, 0, { seg: 7 });
    } else { // 広葉樹
      b.sphere(0.2, 0xffffff, 0, 0.32, 0, { detail: 0 });
      b.sphere(0.13, 0xffffff, 0.1, 0.42, 0.05, { detail: 0 });
      b.sphere(0.12, 0xffffff, -0.09, 0.38, -0.06, { detail: 0 });
    }
    return b.build().geom;
  });
}

// ===== 駅 =====
// axis=0 向き（x方向に長い）。線路中心 z=±0.16
export function stationModel(level) {
  return cached('st' + level, () => {
    const b = new GB();
    const PL = level >= 3 ? 2.9 : 2.6;
    const platH = 0.09;
    const pf = 0xd6d2c8, edge = 0xf1c40f;
    for (const s of [1, -1]) {
      b.box(PL, platH, 0.18, pf, 0, 0, s * 0.39);
      b.box(PL, 0.005, 0.025, edge, 0, platH, s * 0.31);
      // ベンチ
      b.box(0.14, 0.03, 0.05, 0x8d6e63, -0.6, platH + 0.03, s * 0.42);
      b.box(0.14, 0.03, 0.05, 0x8d6e63, 0.5, platH + 0.03, s * 0.42);
    }
    const nameBoard = (x, z) => {
      b.box(0.02, 0.16, 0.02, 0x555555, x - 0.1, platH, z);
      b.box(0.02, 0.16, 0.02, 0x555555, x + 0.1, platH, z);
      b.box(0.26, 0.08, 0.02, 0xffffff, x, platH + 0.12, z, { glow: true });
    };
    if (level === 1) {
      // 小さな木造駅舎と上屋
      for (let x = -0.4; x <= 0.41; x += 0.4) b.box(0.025, 0.2, 0.025, 0x6d4c41, x, platH, 0.44);
      b.box(1.0, 0.025, 0.2, 0x8d5a3b, 0, platH + 0.2, 0.42);
      b.box(0.5, 0.26, 0.28, 0xf3e2c3, 0.95, platH, 0.52);
      b.gable(0.58, 0.36, 0.16, 0x9c3d2e, 0.95, platH + 0.26, 0.52);
      b.box(0.1, 0.07, 0.01, GLASS, 0.85, platH + 0.12, 0.661, { glow: true });
      b.box(0.1, 0.07, 0.01, GLASS, 1.05, platH + 0.12, 0.661, { glow: true });
      nameBoard(-0.9, -0.42);
      b.cyl(0.012, 0.012, 0.3, 0x444444, -1.1, platH, 0.45, { seg: 5 });
      b.sphere(0.035, 0xfff3c4, -1.1, platH + 0.32, 0.45, { glow: true });
    } else if (level === 2) {
      for (const s of [1, -1]) {
        for (let x = -1.0; x <= 1.01; x += 0.5) b.box(0.03, 0.24, 0.03, 0x7f8c8d, x, platH, s * 0.42);
        b.box(2.3, 0.03, 0.24, 0x5d7896, 0, platH + 0.24, s * 0.41);
        b.box(0.08, 0.04, 0.04, 0xfff3c4, -0.5, platH + 0.2, s * 0.41, { glow: true });
        b.box(0.08, 0.04, 0.04, 0xfff3c4, 0.5, platH + 0.2, s * 0.41, { glow: true });
      }
      b.box(1.0, 0.38, 0.32, 0xf5efe3, 0, 0, 0.62);
      b.box(1.06, 0.04, 0.38, 0x4f6d8a, 0, 0.38, 0.62);
      b.gable(1.06, 0.4, 0.14, 0x4f6d8a, 0, 0.42, 0.62);
      for (let x = -0.35; x <= 0.36; x += 0.175) b.box(0.11, 0.12, 0.01, GLASS, x, 0.16, 0.781, { glow: true });
      b.box(0.24, 0.07, 0.01, 0xffffff, 0, 0.3, 0.785, { glow: true });
      nameBoard(-0.9, -0.44); nameBoard(0.9, 0.44);
    } else if (level === 3) {
      for (const s of [1, -1]) {
        for (let x = -1.25; x <= 1.26; x += 0.5) b.box(0.03, 0.26, 0.03, 0x95a5a6, x, platH, s * 0.42);
        b.box(2.7, 0.03, 0.26, 0xdfe6e9, 0, platH + 0.26, s * 0.4);
        for (let x = -1.0; x <= 1.01; x += 0.5) b.box(0.08, 0.03, 0.04, 0xfff3c4, x, platH + 0.23, s * 0.4, { glow: true });
      }
      // 橋上駅舎
      for (const x of [-0.35, 0.35]) for (const z of [-0.5, 0.5]) b.box(0.06, 0.5, 0.06, 0xbdc3c7, x, 0, z);
      b.box(0.9, 0.32, 1.25, 0xeef2f3, 0, 0.5, 0);
      b.box(0.92, 0.1, 1.27, GLASS, 0, 0.6, 0, { glow: true });
      b.box(0.96, 0.04, 1.31, 0x2c3e50, 0, 0.82, 0);
      b.box(0.5, 0.5, 0.25, 0xeef2f3, 0, 0, 0.68);
      b.box(0.3, 0.12, 0.01, 0xffffff, 0, 0.68, 0.806, { glow: true });
      nameBoard(-1.0, -0.44); nameBoard(1.0, 0.44);
    } else {
      // ターミナル：大屋根
      for (const s of [1, -1]) for (let x = -1.3; x <= 1.31; x += 0.65) b.box(0.05, 0.3, 0.05, 0x7f8c8d, x, platH, s * 0.5);
      b.add(new THREE.CylinderGeometry(0.62, 0.62, 3.0, 14, 1, true, -Math.PI / 2, Math.PI), 0xc8d6e5, { rz: Math.PI / 2, y: 0.38, sy: 1, sx: 1, sz: 1.0 });
      b.add(new THREE.CylinderGeometry(0.6, 0.6, 3.0, 14, 1, true, -Math.PI / 2, Math.PI), 0x9fc3e6, { rz: Math.PI / 2, y: 0.38 }, true);
      for (let x = -1.4; x <= 1.41; x += 0.35) b.add(new THREE.TorusGeometry(0.62, 0.025, 4, 14, Math.PI), 0x5d6d7e, { x, y: 0.38, ry: Math.PI / 2 });
      // 駅ビル
      b.box(0.9, 0.7, 0.5, 0xe9e2d0, 0, 0, 0.82);
      for (let f = 0; f < 3; f++) b.box(0.92, 0.08, 0.52, GLASS, 0, 0.12 + f * 0.2, 0.82, { glow: true });
      b.box(0.96, 0.05, 0.56, 0x8e7d5a, 0, 0.7, 0.82);
      // 時計塔
      b.box(0.22, 0.6, 0.22, 0xd9cdb0, -0.55, 0.0, 0.82);
      b.box(0.24, 0.24, 0.24, 0xd9cdb0, -0.55, 0.6, 0.82);
      b.cyl(0.07, 0.07, 0.01, 0xffffff, -0.55, 0.72, 0.943, { rx: Math.PI / 2, seg: 12, glow: true });
      b.hip(0.3, 0.3, 0.2, 0x2e7d6b, -0.55, 0.84, 0.82);
      nameBoard(-1.2, -0.52); nameBoard(1.2, 0.52);
    }
    return b.build();
  });
}

// ===== 施設 =====
function shop(b, def, o = {}) {
  const c = def.color;
  const wall = o.wall ?? 0xfaf3e6;
  const w = o.w ?? 0.62, d = o.d ?? 0.52, h = o.h ?? 0.34;
  b.box(w, h, d, wall, 0, 0, 0);
  b.box(w + 0.02, 0.08, d + 0.02, c, 0, 0, 0);
  b.box(w + 0.04, 0.04, d + 0.04, new THREE.Color(c).multiplyScalar(0.7).getHex(), 0, h, 0);
  // ひさし
  b.add(new THREE.BoxGeometry(w * 0.9, 0.02, 0.16), c, { x: 0, y: h * 0.72, z: d / 2 + 0.07, rx: 0.35 });
  // 窓
  b.box(w * 0.7, 0.12, 0.01, GLASS, 0, 0.1, d / 2 + 0.005, { glow: true });
  // 看板
  b.box(w * 0.6, 0.1, 0.03, 0xffffff, 0, h + 0.04, d / 2 - 0.02, { glow: true });
}

export function facilityModel(type) {
  return cached('f' + type, () => {
    const def = FACILITIES[type];
    const b = new GB();
    switch (type) {
      case 'vending':
        b.box(0.7, 0.02, 0.6, 0xcfc8bb, 0, 0, 0);
        b.box(0.14, 0.26, 0.12, 0xe74c3c, -0.18, 0.02, 0);
        b.box(0.14, 0.26, 0.12, 0x2e86de, 0, 0.02, 0);
        b.box(0.14, 0.26, 0.12, 0xffffff, 0.18, 0.02, 0);
        for (const x of [-0.18, 0, 0.18]) b.box(0.1, 0.12, 0.01, 0xdff3ff, x, 0.12, 0.065, { glow: true });
        b.box(0.3, 0.04, 0.1, 0x8d6e63, 0, 0.1, 0.22);
        break;
      case 'flowerbed': {
        b.box(0.8, 0.08, 0.8, 0x8d6e63, 0, 0, 0);
        b.box(0.72, 0.02, 0.72, 0x6b4e2e, 0, 0.08, 0);
        const cols = [0xff5c8a, 0xffd23f, 0xff8c42, 0xc56cf0, 0xffffff, 0xff4d4d];
        let n = 0;
        for (let x = -0.28; x <= 0.29; x += 0.14) for (let z = -0.28; z <= 0.29; z += 0.14) {
          b.sphere(0.045, cols[n++ % cols.length], x, 0.13, z);
          b.cyl(0.01, 0.01, 0.04, 0x3d8b37, x, 0.08, z, { seg: 4 });
        }
        break;
      }
      case 'park':
        b.box(0.92, 0.03, 0.92, 0x7ccf6b, 0, 0, 0);
        b.cyl(0.14, 0.16, 0.06, 0xbdbdbd, 0, 0.03, 0, { seg: 12 });
        b.cyl(0.11, 0.11, 0.02, 0x5dade2, 0, 0.08, 0, { seg: 12 });
        b.cyl(0.02, 0.02, 0.14, 0xbdbdbd, 0, 0.08, 0, { seg: 6 });
        for (const [x, z] of [[-0.3, -0.3], [0.32, 0.28], [-0.3, 0.3]]) {
          b.cyl(0.03, 0.04, 0.14, 0x7a5a3c, x, 0.03, z, { seg: 5 });
          b.sphere(0.16, 0x4caf50, x, 0.28, z);
        }
        b.box(0.2, 0.04, 0.06, 0x8d6e63, 0.3, 0.07, -0.3);
        break;
      case 'parking': {
        b.box(0.94, 0.02, 0.94, 0x707b7c, 0, 0, 0);
        for (let x = -0.3; x <= 0.31; x += 0.3) b.box(0.02, 0.003, 0.3, 0xffffff, x - 0.15, 0.02, -0.2);
        const cc = [0xe74c3c, 0x3498db, 0xf1c40f, 0xecf0f1];
        [[-0.3, -0.2], [0.0, -0.2], [0.3, 0.22]].forEach(([x, z], i) => {
          b.box(0.14, 0.07, 0.24, cc[i], x, 0.03, z);
          b.box(0.12, 0.05, 0.13, GLASS, x, 0.1, z - 0.01, { glow: true });
        });
        b.box(0.14, 0.3, 0.02, 0x2e86de, -0.38, 0.02, 0.38);
        break;
      }
      case 'bus':
        b.box(0.94, 0.02, 0.94, 0x95a5a6, 0, 0, 0);
        b.box(0.24, 0.24, 0.62, 0xf1c40f, -0.18, 0.04, 0);
        b.box(0.25, 0.07, 0.56, GLASS, -0.18, 0.15, 0, { glow: true });
        b.box(0.25, 0.02, 0.6, 0x2c3e50, -0.18, 0.08, 0);
        for (const z of [-0.2, 0.2]) b.cyl(0.04, 0.04, 0.26, 0x222222, -0.18, 0.04, z, { rz: Math.PI / 2, seg: 8 });
        b.box(0.03, 0.24, 0.03, 0x7f8c8d, 0.3, 0.02, -0.25);
        b.box(0.03, 0.24, 0.03, 0x7f8c8d, 0.3, 0.02, 0.25);
        b.box(0.2, 0.02, 0.6, 0x2e86de, 0.25, 0.26, 0);
        b.box(0.06, 0.08, 0.06, 0xffffff, 0.35, 0.3, 0.3, { glow: true });
        break;
      case 'hotel':
        b.box(0.72, 1.1, 0.62, 0xe8dff5, 0, 0, 0);
        b.box(0.76, 0.1, 0.66, def.color, 0, 0, 0);
        for (let f = 0; f < 5; f++) for (const s of [1, -1]) b.box(0.6, 0.08, 0.01, GLASS, 0, 0.2 + f * 0.18, s * 0.311, { glow: true });
        b.box(0.76, 0.05, 0.66, 0x6c3483, 0, 1.1, 0);
        b.box(0.4, 0.14, 0.04, 0xffffff, 0, 1.15, 0.2, { glow: true });
        break;
      case 'ryokan':
        b.box(0.78, 0.04, 0.7, 0xa1887f, 0, 0, 0);
        b.box(0.62, 0.28, 0.5, 0xf4e8d0, 0, 0.04, 0);
        for (let x = -0.24; x <= 0.25; x += 0.16) b.box(0.03, 0.28, 0.01, 0x5d4037, x, 0.04, 0.251);
        b.box(0.5, 0.1, 0.01, 0xffe0a3, 0, 0.12, 0.252, { glow: true });
        b.hip(0.86, 0.72, 0.28, 0x4e4e56, 0, 0.32, 0);
        b.cyl(0.04, 0.04, 0.08, 0xff6b4a, 0.34, 0.08, 0.34, { glow: true });
        break;
      case 'museum':
        b.box(0.86, 0.06, 0.66, 0xd5d0c5, 0, 0, 0);
        b.box(0.72, 0.36, 0.46, 0xf7f5ef, 0, 0.06, -0.04);
        for (let x = -0.3; x <= 0.31; x += 0.15) b.cyl(0.03, 0.03, 0.34, 0xffffff, x, 0.06, 0.24, { seg: 8 });
        b.box(0.8, 0.04, 0.6, 0xe0dbcf, 0, 0.42, 0);
        b.gable(0.82, 0.6, 0.14, 0xe9e4d8, 0, 0.46, 0);
        b.box(0.46, 0.1, 0.01, GLASS, 0, 0.14, 0.191, { glow: true });
        break;
      case 'depart':
        b.box(1.7, 0.95, 1.5, 0xf2ebe1, 0, 0, 0);
        b.box(1.74, 0.14, 1.54, def.color, 0, 0, 0);
        for (let f = 0; f < 3; f++) for (const s of [1, -1]) {
          b.box(1.5, 0.1, 0.01, GLASS, 0, 0.25 + f * 0.24, s * 0.751, { glow: true });
          b.box(0.01, 0.1, 1.3, GLASS, s * 0.851, 0.25 + f * 0.24, 0, { glow: true });
        }
        b.box(1.78, 0.06, 1.58, 0x922b21, 0, 0.95, 0);
        b.box(0.8, 0.2, 0.06, 0xffffff, 0, 1.0, 0.5, { glow: true });
        b.box(0.4, 0.2, 0.4, 0xcccccc, -0.4, 1.0, -0.3);
        break;
      case 'wheel':
        b.box(1.8, 0.04, 1.8, 0xcfc8bb, 0, 0, 0);
        b.box(0.5, 0.2, 0.36, 0xff7675, 0, 0.04, 0.55);
        for (const s of [1, -1]) {
          b.add(new THREE.BoxGeometry(0.05, 1.3, 0.05), 0xdfe6e9, { x: 0.32, y: 0.62, z: s * 0.18, rz: 0.25 });
          b.add(new THREE.BoxGeometry(0.05, 1.3, 0.05), 0xdfe6e9, { x: -0.32, y: 0.62, z: s * 0.18, rz: -0.25 });
        }
        break;
      case 'amuse':
        b.box(1.9, 0.03, 1.9, 0x9ccc65, 0, 0, 0);
        // コースター
        b.add(new THREE.TorusGeometry(0.42, 0.03, 6, 20), 0xe84393, { x: -0.35, y: 0.5, z: -0.35 });
        for (const x of [-0.8, -0.35, 0.1]) b.box(0.04, 0.5, 0.04, 0xdfe6e9, x, 0.03, -0.35);
        b.box(1.1, 0.04, 0.06, 0xe84393, -0.35, 0.08, -0.7);
        // 売店テント
        b.box(0.3, 0.18, 0.3, 0xffffff, 0.55, 0.03, 0.55);
        b.cone(0.24, 0.18, 0xff7675, 0.55, 0.21, 0.55, { seg: 8 });
        b.box(0.3, 0.18, 0.3, 0xffffff, -0.55, 0.03, 0.55);
        b.cone(0.24, 0.18, 0x74b9ff, -0.55, 0.21, 0.55, { seg: 8 });
        for (const [x, z] of [[0.2, 0.75], [-0.2, 0.75], [0.75, 0.0]]) b.sphere(0.04, 0xfff3c4, x, 0.2, z, { glow: true });
        break;
      case 'tower':
        b.box(1.6, 0.06, 1.6, 0xcfc8bb, 0, 0, 0);
        b.cyl(0.18, 0.55, 1.2, 0xe17055, 0, 0.06, 0, { seg: 4, ry: Math.PI / 4 });
        b.cyl(0.1, 0.18, 1.0, 0xfafafa, 0, 1.26, 0, { seg: 4, ry: Math.PI / 4 });
        b.cyl(0.28, 0.24, 0.18, 0xdfe6e9, 0, 1.6, 0, { seg: 8 });
        b.cyl(0.29, 0.29, 0.08, GLASS, 0, 1.64, 0, { seg: 8, glow: true });
        b.cyl(0.05, 0.1, 0.7, 0xe17055, 0, 2.26, 0, { seg: 4 });
        b.sphere(0.05, 0xff3b3b, 0, 2.98, 0, { glow: true });
        break;
      case 'aquarium':
        b.box(1.8, 0.04, 1.7, 0xd9d2c3, 0, 0, 0);
        b.box(1.3, 0.4, 0.8, 0xe3f2fd, 0, 0.04, 0.35);
        b.box(1.32, 0.12, 0.82, GLASS, 0, 0.18, 0.35, { glow: true });
        b.add(new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0x74b9ff, { y: 0.04, z: -0.3 });
        b.add(new THREE.SphereGeometry(0.57, 14, 8, 0, Math.PI * 2, 0.9, 0.25), 0xbfe6ff, { y: 0.04, z: -0.3 }, true);
        b.box(0.5, 0.16, 0.04, 0x0984e3, 0, 0.44, 0.76, { glow: true });
        break;
      case 'ramen': shop(b, def, { wall: 0xfff1d6 }); b.box(0.06, 0.2, 0.06, 0xff3b30, 0.36, 0, 0.3, { glow: true }); break;
      case 'sushi': shop(b, def, { wall: 0xf4ead5 }); b.box(0.62, 0.04, 0.03, 0x1e3799, 0, 0.3, 0.27); break;
      case 'cafe': shop(b, def, { wall: 0xf5ecdd }); b.box(0.12, 0.08, 0.12, 0xffffff, 0.28, 0, 0.42); b.cyl(0.08, 0.08, 0.01, 0x27ae60, 0.28, 0.2, 0.42, { seg: 8 }); break;
      case 'conveni': shop(b, def, { wall: 0xffffff, w: 0.72, d: 0.56 }); break;
      case 'kiosk': shop(b, def, { w: 0.48, d: 0.4, h: 0.28 }); break;
      case 'tea': shop(b, def, { wall: 0xf2e4c4 }); b.gable(0.68, 0.58, 0.14, 0x3e5c2a, 0, 0.36, 0); break;
      case 'ekiben': shop(b, def, { wall: 0xfff4e0 }); b.gable(0.68, 0.58, 0.14, 0x7b241c, 0, 0.36, 0); break;
      case 'soba': shop(b, def, { wall: 0xf2e6d0, w: 0.5, d: 0.44 }); break;
      default: shop(b, def); break;
    }
    return b.build();
  });
}

// 回転する部品
export function facilitySpinner(type) {
  return cached('spin' + type, () => {
    const b = new GB();
    if (type === 'wheel') {
      b.add(new THREE.TorusGeometry(0.62, 0.025, 6, 24), 0xff7675, {});
      b.add(new THREE.TorusGeometry(0.4, 0.015, 4, 20), 0xffffff, {});
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * Math.PI * 2;
        b.add(new THREE.BoxGeometry(0.012, 0.62, 0.012), 0xffffff, { x: Math.cos(a) * 0.31, y: Math.sin(a) * 0.31, rz: a - Math.PI / 2 });
        const cols = [0xff7675, 0x74b9ff, 0xffeaa7, 0x55efc4];
        b.box(0.09, 0.08, 0.08, cols[k % 4], Math.cos(a) * 0.64, Math.sin(a) * 0.64 - 0.06, 0);
        b.box(0.05, 0.03, 0.082, 0xfff3c4, Math.cos(a) * 0.64, Math.sin(a) * 0.64 - 0.03, 0, { glow: true });
      }
      const r = b.build();
      return { ...r, pos: [0, 1.2, 0], axis: 'z', speed: 0.25 };
    }
    if (type === 'amuse') {
      b.cyl(0.36, 0.36, 0.04, 0xfdcb6e, 0, 0, 0, { seg: 14 });
      b.cyl(0.03, 0.03, 0.3, 0xdfe6e9, 0, 0.04, 0, { seg: 6 });
      b.cone(0.4, 0.2, 0xe84393, 0, 0.34, 0, { seg: 14 });
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2;
        b.cyl(0.008, 0.008, 0.28, 0xffffff, Math.cos(a) * 0.26, 0.04, Math.sin(a) * 0.26, { seg: 4 });
        b.box(0.07, 0.07, 0.1, [0xffffff, 0x74b9ff, 0xff7675][k % 3], Math.cos(a) * 0.26, 0.12, Math.sin(a) * 0.26, { ry: -a });
        b.sphere(0.02, 0xfff3c4, Math.cos(a) * 0.38, 0.36, Math.sin(a) * 0.38, { glow: true });
      }
      const r = b.build();
      return { ...r, pos: [0.4, 0.03, -0.1], axis: 'y', speed: 0.8 };
    }
    return null;
  });
}

// ===== 観光地 =====
export function landmarkModel(type) {
  return cached('lm' + type, () => {
    const b = new GB();
    switch (type) {
      case 'castle': {
        // 石垣（台形）
        b.add(new THREE.CylinderGeometry(0.62, 0.8, 0.32, 4, 1), 0x9e9a91, { y: 0.16, ry: Math.PI / 4 });
        b.box(0.8, 0.3, 0.66, 0xfdfdfd, 0, 0.32, 0);
        b.hip(1.0, 0.86, 0.22, 0x4a6b6b, 0, 0.6, 0);
        b.box(0.6, 0.24, 0.5, 0xfdfdfd, 0, 0.72, 0);
        b.hip(0.78, 0.66, 0.2, 0x4a6b6b, 0, 0.94, 0);
        b.box(0.4, 0.2, 0.34, 0xfdfdfd, 0, 1.06, 0);
        b.hip(0.56, 0.48, 0.24, 0x4a6b6b, 0, 1.24, 0);
        b.box(0.08, 0.06, 0.04, 0xf1c40f, 0.2, 1.42, 0, { glow: true });
        b.box(0.08, 0.06, 0.04, 0xf1c40f, -0.2, 1.42, 0, { glow: true });
        for (let f = 0; f < 3; f++) for (const s of [1, -1]) b.box([0.5, 0.36, 0.22][f], 0.06, 0.01, GLASS, 0, [0.42, 0.8, 1.12][f], s * [0.331, 0.251, 0.171][f], { glow: true });
        // 桜
        for (const [x, z] of [[-0.75, 0.7], [0.75, 0.72], [0.78, -0.72], [-0.76, -0.7]]) {
          b.cyl(0.03, 0.04, 0.14, 0x7a5a3c, x, 0, z, { seg: 5 });
          b.sphere(0.18, 0xffb7d0, x, 0.28, z);
        }
        break;
      }
      case 'onsen':
        b.box(1.8, 0.03, 1.8, 0xb0a48f, 0, 0, 0);
        b.cyl(0.45, 0.48, 0.06, 0x8d8579, 0.3, 0.0, 0.3, { seg: 10 });
        b.cyl(0.4, 0.4, 0.02, 0x7fd6d0, 0.3, 0.05, 0.3, { seg: 10, glow: true });
        b.box(0.7, 0.3, 0.5, 0xd7b98e, -0.4, 0.03, -0.4);
        b.hip(0.86, 0.64, 0.26, 0x5d4037, -0.4, 0.33, -0.4);
        b.box(0.4, 0.08, 0.01, 0xffe0a3, -0.4, 0.15, -0.149, { glow: true });
        for (const [x, z] of [[0.6, -0.5], [-0.7, 0.6]]) { b.cyl(0.03, 0.04, 0.14, 0x7a5a3c, x, 0, z, { seg: 5 }); b.cone(0.18, 0.4, 0x2e7d32, x, 0.12, z, { seg: 7 }); }
        b.box(0.05, 0.18, 0.05, 0x9e9e9e, -0.05, 0.03, 0.75);
        b.box(0.1, 0.06, 0.1, 0xffe0a3, -0.05, 0.2, 0.75, { glow: true });
        break;
      case 'beach': {
        const cols = [0xff6b6b, 0xfeca57, 0x48dbfb, 0xff9ff3];
        [[-0.5, -0.3], [0.2, -0.6], [0.5, 0.3], [-0.3, 0.5]].forEach(([x, z], i) => {
          b.cyl(0.012, 0.012, 0.3, 0xffffff, x, 0, z, { seg: 4 });
          b.cone(0.22, 0.1, cols[i], x, 0.26, z, { seg: 8 });
          b.box(0.12, 0.01, 0.26, cols[(i + 1) % 4], x + 0.15, 0.005, z + 0.05);
        });
        b.box(0.4, 0.24, 0.3, 0xffffff, 0.6, 0, -0.6);
        b.box(0.44, 0.04, 0.34, 0x0abde3, 0.6, 0.24, -0.6);
        b.box(0.3, 0.06, 0.01, 0xfff3c4, 0.6, 0.12, -0.449, { glow: true });
        break;
      }
      case 'lighthouse':
        b.cyl(0.36, 0.4, 0.06, 0xbdbdbd, 0, 0, 0, { seg: 10 });
        for (let k = 0; k < 4; k++) b.cyl(0.2 - k * 0.025, 0.22 - k * 0.025, 0.3, k % 2 ? 0xe74c3c : 0xffffff, 0, 0.06 + k * 0.3, 0, { seg: 10 });
        b.cyl(0.16, 0.16, 0.04, 0x2c3e50, 0, 1.26, 0, { seg: 10 });
        b.cyl(0.11, 0.11, 0.14, 0xfff6c2, 0, 1.3, 0, { seg: 10, glow: true });
        b.cone(0.14, 0.14, 0xc0392b, 0, 1.44, 0, { seg: 10 });
        b.box(0.24, 0.18, 0.2, 0xffffff, 0.28, 0.06, 0.2);
        b.gable(0.28, 0.24, 0.1, 0xc0392b, 0.28, 0.24, 0.2);
        break;
      case 'observatory':
        b.box(0.82, 0.04, 0.82, 0xc8c2b4, 0, 0, 0);
        b.cyl(0.3, 0.32, 0.36, 0xf5f5f5, 0, 0.04, 0, { seg: 14 });
        b.add(new THREE.SphereGeometry(0.31, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xdfe6e9, { y: 0.4 });
        b.box(0.1, 0.05, 0.3, 0x2c3e50, 0, 0.62, 0.08, { rx: -0.5 });
        b.box(0.1, 0.08, 0.01, 0xfff3c4, 0, 0.12, 0.315, { glow: true });
        break;
      case 'shrine':
        b.box(1.8, 0.02, 1.8, 0xd8cfc0, 0, 0, 0);
        b.box(0.3, 0.02, 1.4, 0xbfb6a6, 0, 0.02, 0.15);
        // 鳥居
        for (const x of [-0.26, 0.26]) b.cyl(0.035, 0.04, 0.6, 0xe53935, x, 0, 0.7, { seg: 8 });
        b.box(0.78, 0.05, 0.08, 0x222222, 0, 0.6, 0.7);
        b.box(0.68, 0.04, 0.06, 0xe53935, 0, 0.5, 0.7);
        // 本殿
        b.box(0.6, 0.28, 0.46, 0xe9e0cc, 0, 0.04, -0.45);
        b.box(0.62, 0.04, 0.48, 0x8d6e63, 0, 0.04, -0.45);
        b.gable(0.8, 0.66, 0.26, 0x37474f, 0, 0.32, -0.45, { ry: 0 });
        b.box(0.16, 0.1, 0.01, 0xffd27a, 0, 0.14, -0.219, { glow: true });
        for (const x of [-0.3, 0.3]) { b.box(0.06, 0.2, 0.06, 0xbdbdbd, x, 0.02, 0.15); b.box(0.1, 0.06, 0.1, 0xffe0a3, x, 0.2, 0.15, { glow: true }); }
        for (const [x, z] of [[-0.7, -0.6], [0.7, -0.65], [-0.72, 0.1], [0.74, 0.2]]) {
          b.cyl(0.03, 0.04, 0.14, 0x7a5a3c, x, 0, z, { seg: 5 });
          b.sphere(0.2, 0xd35400, x, 0.3, z);
        }
        break;
      case 'windmill':
        b.box(0.8, 0.03, 0.8, 0xe9d8a6, 0, 0, 0);
        b.cyl(0.14, 0.24, 0.8, 0xf5ede0, 0, 0.03, 0, { seg: 8 });
        b.cone(0.2, 0.2, 0x8e5a3c, 0, 0.83, 0, { seg: 8 });
        b.box(0.08, 0.12, 0.01, 0xfff3c4, 0, 0.1, 0.205, { glow: true });
        for (const x of [-0.3, -0.2, 0.2, 0.3]) b.cyl(0.01, 0.01, 0.12, 0x3d8b37, x, 0.03, 0.3, { seg: 4 });
        for (const x of [-0.3, -0.2, 0.2, 0.3]) b.sphere(0.03, 0xf1c40f, x, 0.16, 0.3);
        break;
    }
    return b.build();
  });
}
export function landmarkSpinner(type) {
  return cached('lspin' + type, () => {
    if (type !== 'windmill') return null;
    const b = new GB();
    b.cyl(0.04, 0.04, 0.06, 0x5d4037, 0, -0.03, 0, { rx: Math.PI / 2, seg: 8 });
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2;
      b.add(new THREE.BoxGeometry(0.1, 0.42, 0.012), 0xfaf3e0, { x: Math.cos(a) * 0.23, y: Math.sin(a) * 0.23, rz: a - Math.PI / 2 });
      b.add(new THREE.BoxGeometry(0.015, 0.44, 0.02), 0x6d4c41, { x: Math.cos(a) * 0.22, y: Math.sin(a) * 0.22, rz: a - Math.PI / 2 });
    }
    return { ...b.build(), pos: [0, 0.78, 0.2], axis: 'z', speed: 0.9 };
  });
}

// ===== トンネル入口 =====
export function portalModel() {
  return cached('portal', () => {
    const b = new GB();
    b.box(0.92, 0.56, 0.14, 0xa19a8e, 0, 0, 0);
    b.box(0.98, 0.06, 0.18, 0x8a8377, 0, 0.56, 0);
    b.box(0.64, 0.38, 0.16, 0x1b1b1f, 0, 0.0, 0.0);
    b.add(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 12, 1, false, -Math.PI / 2, Math.PI), 0x1b1b1f, { y: 0.38, rx: Math.PI / 2 });
    return b.build();
  });
}

// ===== 列車 =====
// ローカル +z が前方
export function carModel(typeId, kind) {
  return cached(`car_${typeId}_${kind}`, () => {
    const d = TRAINS[typeId];
    const b = new GB();
    const L = 0.52, W = 0.2;
    const dark = 0x2d3436;
    const bogies = (len = L) => {
      for (const z of [-len * 0.32, len * 0.32]) b.box(0.15, 0.05, 0.12, dark, 0, 0.012, z);
    };
    if (d.style === 'steam') {
      if (kind === 'loco') {
        b.box(0.17, 0.05, 0.5, 0x1e1e22, 0, 0.03, 0);
        b.cyl(0.085, 0.085, 0.32, d.color, 0, 0.17, 0.08, { rx: Math.PI / 2, seg: 12 });
        b.cyl(0.09, 0.09, 0.03, 0x444444, 0, 0.17, 0.25, { rx: Math.PI / 2, seg: 12 });
        b.cyl(0.03, 0.04, 0.1, 0x222222, 0, 0.25, 0.17, { seg: 8 });
        b.cyl(0.05, 0.03, 0.03, 0x222222, 0, 0.34, 0.17, { seg: 8 });
        b.sphere(0.035, 0xc9a227, 0, 0.26, 0.04);
        b.box(0.2, 0.22, 0.16, d.color, 0, 0.08, -0.16);
        b.box(0.22, 0.03, 0.2, 0x3a3a3a, 0, 0.3, -0.16);
        b.box(0.205, 0.06, 0.08, GLASS, 0, 0.2, -0.15, { glow: true });
        b.box(0.205, 0.02, 0.5, d.stripe, 0, 0.065, 0);
        for (const z of [-0.12, 0.0, 0.12]) for (const s of [1, -1]) b.cyl(0.055, 0.055, 0.02, 0xc0392b, s * 0.09, 0.055, z, { rz: Math.PI / 2, seg: 10 });
        b.add(new THREE.ConeGeometry(0.1, 0.08, 4), 0x777777, { x: 0, y: 0.05, z: 0.28, rx: Math.PI / 2, ry: Math.PI / 4, sx: 1, sy: 1, sz: 0.6 });
        b.box(0.04, 0.04, 0.02, 0xfff6c2, 0, 0.24, 0.27, { glow: true });
      } else {
        bogies();
        b.box(W, 0.19, L, d.coach, 0, 0.04, 0);
        b.box(W + 0.006, 0.06, L - 0.08, 0xffe9b0, 0, 0.13, 0, { glow: true });
        b.box(W - 0.02, 0.04, L, d.roof, 0, 0.23, 0);
        b.add(new THREE.CylinderGeometry(0.1, 0.1, L, 10, 1, false, -Math.PI / 2, Math.PI), d.roof, { y: 0.24, rx: Math.PI / 2, sy: 1, sx: 0.9, sz: 0.35 });
      }
      return b.build();
    }
    const isHead = kind === 'head';
    const isMid = kind === 'mid';
    const top = d.style === 'scenic' ? 0.27 : 0.25;
    if (d.style === 'bullet' || d.style === 'maglev' || d.style === 'limited') {
      const noseL = d.style === 'limited' ? 0.14 : d.style === 'bullet' ? 0.24 : 0.3;
      if (d.style === 'maglev') b.box(0.16, 0.05, L, 0x9aa5b1, 0, 0.0, 0); else bogies();
      const bodyL = isMid ? L : L - noseL;
      const bz = isMid ? 0 : -noseL / 2;
      b.box(W, 0.2, bodyL, d.color, 0, 0.045, bz);
      b.box(W + 0.004, 0.025, bodyL, d.stripe, 0, 0.08, bz);
      b.box(W + 0.006, 0.045, bodyL - 0.06, GLASS, 0, 0.15, bz, { glow: true });
      if (!isMid) {
        b.add(noseGeom(W, 0.2, noseL, 0.25, 0.65), d.color, { x: 0, y: 0.145, z: L / 2 - noseL / 2 });
        b.add(noseGeom(W * 1.02, 0.03, noseL * 0.9, 0.5, 0.65), d.stripe, { x: 0, y: 0.09, z: L / 2 - noseL / 2 - 0.01 });
        b.add(noseGeom(W * 0.8, 0.06, noseL * 0.55, 0.2, 0.6), GLASS, { x: 0, y: 0.205, z: L / 2 - noseL * 0.75 }, true);
        b.box(0.03, 0.02, 0.02, 0xfff6c2, 0.06, 0.07, L / 2 - 0.03, { glow: true });
        b.box(0.03, 0.02, 0.02, 0xfff6c2, -0.06, 0.07, L / 2 - 0.03, { glow: true });
      }
      b.box(W - 0.04, 0.012, bodyL, d.roof, 0, 0.245, bz);
      return b.build();
    }
    // flat / round / scenic
    bogies();
    b.box(W, top - 0.045, L, d.color, 0, 0.045, 0);
    b.box(W + 0.004, 0.03, L, d.stripe, 0, 0.075, 0);
    if (d.style === 'scenic') {
      b.box(W + 0.006, 0.1, L - 0.06, GLASS, 0, 0.13, 0, { glow: true });
      b.box(W + 0.004, 0.015, L, 0xd4a640, 0, 0.235, 0);
    } else {
      b.box(W + 0.006, 0.06, L - 0.08, GLASS, 0, 0.14, 0, { glow: true });
    }
    b.box(W - 0.03, 0.02, L - 0.02, d.roof, 0, top, 0);
    if (d.style === 'flat') {
      b.box(0.06, 0.025, 0.12, 0x666666, 0, top + 0.02, 0.05);
    }
    if (isHead) {
      if (d.style === 'round') {
        b.add(new THREE.CylinderGeometry(W / 2, W / 2, top - 0.045, 10, 1, false, -Math.PI / 2, Math.PI), d.color, { y: 0.045 + (top - 0.045) / 2, z: L / 2, sx: 1, sz: 0.5 });
        b.box(W * 0.8, 0.06, 0.02, GLASS, 0, 0.15, L / 2 + 0.045, { glow: true });
      } else {
        b.box(W * 0.85, 0.07, 0.01, GLASS, 0, 0.14, L / 2 + 0.002, { glow: true });
      }
      b.box(0.03, 0.02, 0.012, 0xfff6c2, 0.065, 0.07, L / 2 + (d.style === 'round' ? 0.04 : 0.004), { glow: true });
      b.box(0.03, 0.02, 0.012, 0xfff6c2, -0.065, 0.07, L / 2 + (d.style === 'round' ? 0.04 : 0.004), { glow: true });
    }
    return b.build();
  });
}

// ===== 絵文字テクスチャ =====
const emojiCache = new Map();
export function emojiTexture(emoji, bg = true) {
  const key = emoji + bg;
  if (emojiCache.has(key)) return emojiCache.get(key);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  if (bg) {
    x.fillStyle = 'rgba(255,255,255,0.95)';
    x.beginPath(); x.arc(64, 60, 52, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#e8902e'; x.lineWidth = 7; x.stroke();
    x.beginPath(); x.moveTo(50, 106); x.lineTo(64, 124); x.lineTo(78, 106); x.fillStyle = '#e8902e'; x.fill();
  }
  x.font = '64px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(emoji, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  emojiCache.set(key, t);
  return t;
}

export function softCircleTexture() {
  return cached('softcircle', () => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}
