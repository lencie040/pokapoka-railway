// 汎用ユーティリティ（乱数・ノイズ・数値整形など）

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed) { this.f = mulberry32(seed); }
  next() { return this.f(); }
  range(a, b) { return a + (b - a) * this.f(); }
  int(a, b) { return Math.floor(a + (b - a + 1) * this.f()); }
  pick(arr) { return arr[Math.floor(this.f() * arr.length)]; }
  chance(p) { return this.f() < p; }
  shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.f() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
}

// 2D バリューノイズ（滑らか補間）
export function makeNoise(seed) {
  const rnd = mulberry32(seed);
  const P = 256;
  const vals = new Float32Array(P * P);
  for (let i = 0; i < vals.length; i++) vals[i] = rnd() * 2 - 1;
  const at = (x, y) => vals[((y & (P - 1)) * P) + (x & (P - 1))];
  return function (x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };
}

export function fbm(noise, x, y, oct = 4) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    s += noise(x * f, y * f) * amp;
    norm += amp; amp *= 0.5; f *= 2.03;
  }
  return s / norm;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// 金額表示（円）
export function fmtMoney(yen) {
  const neg = yen < 0; let v = Math.abs(yen);
  let s;
  if (v >= 1e8) {
    const oku = Math.floor(v / 1e8);
    const man = Math.floor((v % 1e8) / 1e4);
    s = oku.toLocaleString('ja-JP') + '億' + (man > 0 && oku < 100 ? man.toLocaleString('ja-JP') + '万' : '') + '円';
  } else if (v >= 1e4) {
    s = Math.floor(v / 1e4).toLocaleString('ja-JP') + '万円';
  } else {
    s = Math.round(v).toLocaleString('ja-JP') + '円';
  }
  return (neg ? '-' : '') + s;
}

// 短い金額表示（浮かぶ数字など）
export function fmtShort(yen) {
  const neg = yen < 0; const v = Math.abs(yen);
  let s;
  if (v >= 1e8) s = (v / 1e8).toFixed(v >= 1e9 ? 0 : 1).replace(/\.0$/, '') + '億';
  else if (v >= 1e4) s = Math.round(v / 1e4).toLocaleString('ja-JP') + '万';
  else s = Math.round(v).toLocaleString('ja-JP') + '円';
  return (neg ? '-' : '') + s;
}

export function fmtNum(n) { return Math.round(n).toLocaleString('ja-JP'); }

export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return e;
}

export class Emitter {
  constructor() { this.h = {}; }
  on(ev, fn) { (this.h[ev] ||= []).push(fn); return () => this.off(ev, fn); }
  off(ev, fn) { const a = this.h[ev]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } }
  emit(ev, ...args) { const a = this.h[ev]; if (a) for (const fn of a.slice()) fn(...args); }
}
