// 起動・タイトル・セーブ・メインループ
import { Game } from './game.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { Audio } from './audio.js';
import { el } from './util.js';
import { N } from './world.js';

const SAVE_KEY = 'pokapoka-railway-save-v1';
const SET_KEY = 'pokapoka-railway-settings-v1';

class App {
  constructor() {
    this.audio = new Audio();
    this.settings = Object.assign({ quality: defaultQuality(), dayNight: true, sfx: true, bgm: true }, safeParse(localStorage.getItem(SET_KEY)) || {});
    this.renderer = new Renderer(document.getElementById('view'), document.getElementById('labels'));
    this.renderer.setQuality(this.settings.quality);
    this.renderer.dayNight = this.settings.dayNight;
    this.audio.sfxOn = this.settings.sfx;
    this.audio.bgmOn = this.settings.bgm;
    this.speed = 1;
    this.ui = new UI(this);
    this.toTitle();
    this.last = performance.now();
    this.fpsT = 0; this.frames = 0;
    requestAnimationFrame(t => this.loop(t));
    document.getElementById('loading')?.remove();
    window.addEventListener('beforeunload', () => { if (this.game && !this.inTitle) this.save(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.game && !this.inTitle) this.save(); });
  }

  saveSettings() { localStorage.setItem(SET_KEY, JSON.stringify(this.settings)); }

  // ===== タイトル =====
  toTitle() {
    this.inTitle = true;
    this.ui.closeAll();
    this.ui.hideGame();
    this.titleSeed = (Math.random() * 1e6) | 0;
    this.previewSeed(this.titleSeed);
    this.renderer.autoOrbit = true;
    this.renderer.hideLabels = true;
    this.showTitleScreen();
  }

  previewSeed(seed) {
    this.titleSeed = seed;
    this.game = Game.newGame(seed, '');
    this.renderer.setGame(this.game);
    const c = this.renderer.controls;
    c.target.set(N / 2, 0, N / 2);
    this.renderer.camera.position.set(N / 2 + 44, 52, N / 2 + 50);
    c.update();
  }

  showTitleScreen() {
    document.getElementById('title')?.remove();
    const hasSave = !!localStorage.getItem(SAVE_KEY);
    const t = el('div', { id: 'title' },
      el('div', { class: 'logo' }, el('div', { class: 'l1', html: 'ぽかぽか<em>鉄道</em><br>カンパニー' }), el('div', { class: 'l2' }, '🚃 鉄道会社けいえいシミュレーション')),
      el('div', { class: 'buttons' },
        el('button', { class: 'btn', onclick: () => { this.audio.play('click'); this.showNewGame(); } }, '🚉 はじめから'),
        el('button', { class: 'btn blue', disabled: !hasSave, onclick: () => { this.audio.play('click'); this.loadGame(); } }, '📂 つづきから')),
      el('div', { class: 'foot' }, '線路をつないで、町を育てて、みんなに愛される鉄道会社をめざそう！'));
    document.getElementById('ui').appendChild(t);
  }

  showNewGame() {
    const t = document.getElementById('title');
    t.innerHTML = '';
    const input = el('input', { value: 'ぽかぽか鉄道', maxlength: 14 });
    const box = el('div', { id: 'newgame', class: 'panel' },
      el('h2', {}, '🏢 新しい会社をつくる'),
      el('label', {}, '会社の名前'), input,
      el('label', {}, '土地（うしろに見えているマップではじめます）'),
      el('div', { class: 'btnrow' },
        el('button', { class: 'btn yellow', onclick: () => { this.audio.play('click'); this.previewSeed((Math.random() * 1e6) | 0); } }, '🎲 別の土地にする')),
      el('div', { class: 'btnrow' },
        el('button', { class: 'btn gray', onclick: () => this.showTitleScreen() }, 'もどる'),
        el('button', { class: 'btn', onclick: () => this.startNew(input.value.trim() || 'ぽかぽか鉄道') }, 'この土地ではじめる！')));
    t.appendChild(box);
    setTimeout(() => input.focus(), 50);
  }

  startNew(name) {
    this.game = Game.newGame(this.titleSeed, name);
    this.begin();
    this.audio.play('whistle');
    this.save();
  }

  loadGame() {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return;
    try {
      this.game = Game.fromSave(JSON.parse(raw));
    } catch (e) {
      console.error(e);
      alert('セーブデータを読みこめませんでした。');
      return;
    }
    this.begin();
  }

  begin() {
    document.getElementById('title')?.remove();
    this.inTitle = false;
    this.speed = 1;
    const g = this.game;
    this.renderer.setGame(g);
    this.renderer.autoOrbit = false;
    this.renderer.hideLabels = false;
    // いちばん大きな町（または最初の駅）を映す
    let fx = N / 2, fz = N / 2;
    if (g.s.stations.length) { fx = g.s.stations[0].i + 0.5; fz = g.s.stations[0].j + 0.5; }
    else { const t = g.s.towns.slice().sort((a, b) => b.pop - a.pop)[0]; if (t) { fx = t.cx + 0.5; fz = t.cz + 0.5; } }
    const c = this.renderer.controls;
    c.target.set(fx, 0, fz);
    this.renderer.camera.position.set(fx + 12, 20, fz + 16);
    c.update();
    this.ui.bindGame(g);
    g.on('autosave', () => this.save());
    this.audio.startBgm();
  }

  save() {
    if (!this.game || this.inTitle) return;
    try { localStorage.setItem(SAVE_KEY, this.game.serialize()); } catch (e) { console.warn('save failed', e); }
  }
  deleteSave() { localStorage.removeItem(SAVE_KEY); }

  loop(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.game && !this.inTitle) {
      this.game.speed = this.ui.modal ? 0 : this.speed;
      this.game.update(dt);
    }
    this.renderer.update(dt);
    this.ui.update(dt);
    requestAnimationFrame(t => this.loop(t));
  }
}

function safeParse(s) { try { return JSON.parse(s); } catch { return null; } }
function defaultQuality() {
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
  return mobile ? 'mid' : 'high';
}

try {
  window.app = new App();
} catch (e) {
  console.error(e);
  const l = document.getElementById('loading');
  if (l) l.innerHTML = '<div>😢 起動できませんでした</div><div style="font-size:14px">WebGLに対応したブラウザでお試しください。</div>';
}
