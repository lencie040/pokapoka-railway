// 画面UI（HUD・メニュー・ウィンドウ・建設ツール・チュートリアル）
import { el, fmtMoney, fmtShort, fmtNum, clamp } from './util.js';
import {
  MAN, OKU, TRAINS, TRAIN_ORDER, STATION_LEVELS, FACILITIES, FACILITY_ORDER, FACILITY_RADIUS, COMBOS, RESEARCH,
  CAMPAIGNS, SCALES, LANDMARKS, GOALS, TIPS, FARE_LEVELS, SEASONS, WEEK_SEC,
} from './data.js';
import { N, idx, inb, townRadius } from './world.js';
import { OCC, BTYPES } from './game.js';
import { stationTiles, buildPolyline, keyTiles } from './track.js';
import { stationModel, facilityModel } from './models.js';

const TRAIN_ICON = { steam: '🚂', diesel: '🚃', commuter: '🚃', express: '🚆', scenic: '🚞', limited: '🚄', bullet: '🚅', maglev: '🚝' };

export function faceSVG(look = {}, secretary = false) {
  const hairC = ['#5b3a29', '#2d2a32', '#8a5a3b', '#c9823b', '#3b4a6b', '#a33b3b'][look.hair ?? 0];
  const skinC = ['#ffe0c4', '#f6d0a8', '#e8b98d'][look.skin ?? 0];
  const bgC = ['#ffe9c4', '#d8f0ff', '#e5f7dc', '#ffe0ea', '#efe3ff', '#fff3c4'][look.bg ?? 0];
  const hatC = ['#1f2a5a', '#1f2a5a', '#c0392b', '#2e7d32'][look.hat ?? 0];
  const uni = secretary ? '#1f2a5a' : ['#1f2a5a', '#2e5e8a', '#5a3d1f', '#3d5a2e'][(look.hat ?? 0)];
  const hat = secretary || (look.hat ?? 0) > 0;
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
  <rect width="100" height="100" fill="${secretary ? 'none' : bgC}"/>
  <path d="M16 104 Q18 76 50 73 Q82 76 84 104Z" fill="${uni}"/>
  <path d="M42 74 L50 86 L58 74Z" fill="#fff"/>
  ${secretary ? '<path d="M44 78 L50 90 L56 78 L50 82Z" fill="#e2457a"/>' : '<rect x="47" y="76" width="6" height="14" fill="#c0392b"/>'}
  <rect x="43" y="60" width="14" height="16" rx="4" fill="${skinC}"/>
  <ellipse cx="50" cy="47" rx="29" ry="29" fill="${hairC}"/>
  ${secretary ? `<ellipse cx="22" cy="62" rx="8" ry="16" fill="${hairC}"/><ellipse cx="78" cy="62" rx="8" ry="16" fill="${hairC}"/>` : ''}
  <ellipse cx="50" cy="50" rx="22.5" ry="23.5" fill="${skinC}"/>
  <path d="M27 46 Q29 24 50 23 Q71 24 73 46 Q66 34 54 37 Q50 31 46 37 Q34 34 27 46Z" fill="${hairC}"/>
  <ellipse cx="41" cy="52" rx="3.6" ry="4.6" fill="#3a2a22"/><circle cx="42.4" cy="50.4" r="1.4" fill="#fff"/>
  <ellipse cx="59" cy="52" rx="3.6" ry="4.6" fill="#3a2a22"/><circle cx="60.4" cy="50.4" r="1.4" fill="#fff"/>
  <ellipse cx="35" cy="59" rx="4.2" ry="2.5" fill="#ff8fa3" opacity=".55"/><ellipse cx="65" cy="59" rx="4.2" ry="2.5" fill="#ff8fa3" opacity=".55"/>
  <path d="M45 62 Q50 66.5 55 62" stroke="#a0522d" stroke-width="2.2" fill="none" stroke-linecap="round"/>
  ${hat ? `<path d="M23 37 Q50 12 77 37 L75 41 Q50 33 25 41Z" fill="${hatC}"/><rect x="25" y="37.5" width="50" height="5.5" rx="2.5" fill="#141a38"/><circle cx="50" cy="28" r="4.3" fill="#ffd34d" stroke="#c99a1a" stroke-width="1"/>` : ''}
</svg>`;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.root = document.getElementById('ui');
    this.mode = null;
    this.sel = null;
    this.stAxis = 0;
    this.cache = {};
    this.popupQueue = [];
    this.modal = false;
    this.toastTimer = 0;
    this.build();
    this.bindInput();
  }
  get g() { return this.app.game; }
  get r() { return this.app.renderer; }
  sfx(n) { this.app.audio.play(n); }

  // ===== 画面の骨組み =====
  build() {
    const R = this.root;
    R.innerHTML = '';
    this.hudL = el('div', { id: 'hud-left', class: 'panel' });
    this.hudR = el('div', { id: 'hud-right', class: 'panel' });
    this.goalEl = el('div', { id: 'goal', class: 'panel', onclick: () => this.openData('goals') });
    this.menu = el('div', { id: 'menu', class: 'panel' });
    this.palette = el('div', { id: 'palette', class: 'panel' });
    this.modebar = el('div', { id: 'modebar', class: 'panel' });
    this.info = el('div', { id: 'info', class: 'panel' });
    this.toasts = el('div', { id: 'toasts' });
    this.sec = el('div', { id: 'sec' });
    this.winlayer = el('div', { id: 'winlayer', onclick: (e) => { if (e.target === this.winlayer) this.closeWindow(); } });
    this.popup = el('div', { id: 'popup' });
    this.tooltip = el('div', { id: 'tooltip' });
    R.append(this.hudL, this.hudR, this.goalEl, this.toasts, this.sec, this.info, this.palette, this.modebar, this.menu, this.winlayer, this.popup);
    document.body.appendChild(this.tooltip);
    // HUD 左
    this.hudL.innerHTML = `<div class="company"><span>🚃</span><span class="cn"></span></div><div class="scale"></div>
      <div class="date"><span class="season"></span><span class="dt"></span></div><div class="weekbar"><i></i></div>
      <div class="speeds"><button data-s="0" title="一時停止 (Space)">⏸</button><button data-s="1" title="ふつう (1)">▶</button><button data-s="2" title="はやい (2)">▶▶</button><button data-s="4" title="とてもはやい (3)">▶▶▶</button></div>`;
    this.hudL.querySelectorAll('.speeds button').forEach(b => b.addEventListener('click', () => { this.setSpeed(+b.dataset.s); }));
    this.hudR.innerHTML = `<div class="money"><span class="coin">円</span><span class="mv"></span></div>
      <div class="row"><span class="chip pop">❤ <span class="pv"></span></span><span class="chip loan" style="display:none"></span></div>
      <div class="row"><span class="chip res" style="display:none"></span></div>`;
    this.hudR.querySelector('.res').addEventListener('click', () => this.openResearch());
    // メニュー
    const items = [
      ['build', '🏗️', '建設', () => this.togglePalette()],
      ['routes', '🚃', '路線', () => this.openRoutes()],
      ['staff', '👷', '社員', () => this.openStaff()],
      ['research', '🔬', '研究', () => this.openResearch()],
      ['ads', '📣', '宣伝', () => this.openAds()],
      ['finance', '💴', '経営', () => this.openFinance()],
      ['data', '📖', 'データ', () => this.openData()],
      ['settings', '⚙️', '設定', () => this.openSettings()],
    ];
    this.menuBtns = {};
    for (const [id, ic, lb, fn] of items) {
      const b = el('button', { onclick: () => { this.sfx('click'); fn(); } }, el('span', { class: 'ic' }, ic), el('span', { class: 'lb' }, lb));
      this.menuBtns[id] = b;
      this.menu.appendChild(b);
    }
    // 秘書
    this.sec.innerHTML = `<div class="face" title="秘書のみどり">${faceSVG({ hair: 2, skin: 0 }, true)}</div><div class="bubble panel"><div class="close">✕</div><div class="nm">秘書 みどり</div><div class="msg"></div></div>`;
    this.sec.querySelector('.close').addEventListener('click', () => this.hideBubble());
    this.sec.querySelector('.face').addEventListener('click', () => this.sayTip());
    this.hideGame();
  }

  hideGame() { for (const e of [this.hudL, this.hudR, this.goalEl, this.menu, this.sec, this.toasts]) e.style.display = 'none'; }
  showGame() { for (const e of [this.hudL, this.hudR, this.goalEl, this.menu, this.sec, this.toasts]) e.style.display = ''; }

  bindGame(game) {
    if (this.offs) this.offs.forEach(f => f());
    this.closeAll();
    this.sel = null;
    this.warned = {};
    this.offs = [
      game.on('toast', t => this.toast(t)),
      game.on('sfx', n => this.sfx(n)),
      game.on('goal', gl => this.onGoal(gl)),
      game.on('combo', ({ combo, station }) => this.popupShow({ ribbon: 'コンボ発見！', icon: '✨', t1: `『${combo.name}』`, t2: `${station.name}で ${combo.need.map(t => FACILITIES[t].icon + FACILITIES[t].name).join(' ＋ ')}<br>${combo.desc} お店の売上 +${Math.round(combo.bonus * 100)}%！<br>ボーナス 200万円 ＆ 人気度アップ`, sfx: 'fanfare' })),
      game.on('research', def => this.popupShow({ ribbon: '研究完了！', icon: '🔬', t1: def.name, t2: def.desc, sfx: 'fanfare' })),
      game.on('scaleUp', sc => this.popupShow({ ribbon: '会社が成長しました！', icon: '🏢', t1: `「${sc.name}」になりました`, t2: `社員の上限が${sc.staff}人に、借入限度額が${fmtMoney(sc.loan)}になりました。`, sfx: 'fanfare' })),
      game.on('monthReport', m => this.toast({ icon: '📊', text: `${m.month}月の収支 <b class="${m.profit >= 0 ? 'plus' : 'minus'}">${m.profit >= 0 ? '+' : ''}${fmtMoney(m.profit)}</b>（乗客${fmtNum(m.pax)}人）` })),
      game.on('yearReport', rep => this.yearReport(rep)),
      game.on('week', () => this.onWeek()),
      game.on('newMonth', () => this.onNewMonth()),
      game.on('stations', () => this.refreshInfo()),
      game.on('trains', () => this.refreshInfo()),
      game.on('staff', () => this.refreshInfo()),
    ];
    this.showGame();
    this.renderGoal();
    this.tutorial(true);
  }

  // ===== 入力 =====
  bindInput() {
    const cv = this.r.canvas;
    cv.addEventListener('pointerdown', e => { this.down = { x: e.clientX, y: e.clientY, t: performance.now(), b: e.button, type: e.pointerType }; this.app.audio.ensure(); });
    window.addEventListener('pointerup', e => {
      const d = this.down; this.down = null;
      if (!d || !this.g || this.app.inTitle) return;
      if (e.target !== cv) return;
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (moved < 8 && performance.now() - d.t < 700) {
        if (d.b === 0) this.onClick(e.clientX, e.clientY, d.type);
        else if (d.b === 2 && this.mode) this.cancelMode();
      }
    });
    cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { this.mouse = { x: e.clientX, y: e.clientY }; this.hoverDirty = true; } });
    cv.addEventListener('pointerleave', () => { this.mouse = null; this.hoverDirty = true; });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    this.r.labelLayer.addEventListener('click', e => {
      const lab = e.target.closest('.st-label');
      if (lab && this.g && !this.app.inTitle) {
        const st = this.g.station(+lab.dataset.station);
        if (!st) return;
        if (this.mode) { this.modeClickStation(st); return; }
        this.select({ type: 'station', id: st.id });
      }
    });
    window.addEventListener('keydown', e => {
      if (!this.g || this.app.inTitle) return;
      if (e.target.tagName === 'INPUT') return;
      if (e.key === 'Escape') { if (this.popup.classList.contains('open')) this.closePopup(); else if (this.winOpen) this.closeWindow(); else if (this.mode) this.cancelMode(); else if (this.palette.classList.contains('open')) this.togglePalette(false); else this.select(null); }
      else if (e.key === ' ') { e.preventDefault(); this.setSpeed(this.app.speed === 0 ? (this.lastSpeed || 1) : 0); }
      else if (e.key === '1') this.setSpeed(1);
      else if (e.key === '2') this.setSpeed(2);
      else if (e.key === '3') this.setSpeed(4);
      else if ((e.key === 'r' || e.key === 'R') && this.mode?.type === 'station') { this.stAxis ^= 1; this.hoverDirty = true; this.sfx('click'); }
    });
  }

  setSpeed(s) {
    if (s > 0) this.lastSpeed = s;
    this.app.speed = s;
    this.sfx('click');
  }

  // ===== 毎フレーム =====
  update(dt) {
    const g = this.g;
    if (!g || this.app.inTitle) return;
    const s = g.s;
    const set = (k, node, v, html = false) => { if (this.cache[k] !== v) { this.cache[k] = v; if (html) node.innerHTML = v; else node.textContent = v; } };
    set('cn', this.hudL.querySelector('.cn'), s.companyName);
    set('scale', this.hudL.querySelector('.scale'), SCALES[s.scale].name);
    const se = SEASONS[g.season()];
    set('season', this.hudL.querySelector('.season'), se.icon);
    set('dt', this.hudL.querySelector('.dt'), `${s.time.year}年目 ${s.time.month}月 第${s.time.week}週`);
    this.hudL.querySelector('.weekbar i').style.width = (s.time.t / WEEK_SEC * 100).toFixed(1) + '%';
    const sp = String(this.app.speed);
    if (this.cache.sp !== sp) { this.cache.sp = sp; this.hudL.querySelectorAll('.speeds button').forEach(b => b.classList.toggle('on', b.dataset.s === sp)); }
    set('mv', this.hudR.querySelector('.mv'), fmtMoney(s.money));
    this.hudR.querySelector('.money').classList.toggle('neg', s.money < 0);
    set('pv', this.hudR.querySelector('.pv'), `人気 ${Math.round(s.popularity)}`);
    const loanEl = this.hudR.querySelector('.loan');
    if (s.loan > 0) { loanEl.style.display = ''; set('loan', loanEl, `借入 ${fmtShort(s.loan)}`); } else loanEl.style.display = 'none';
    const resEl = this.hudR.querySelector('.res');
    const rs = s.research.current;
    if (rs) {
      const def = RESEARCH.find(r => r.id === rs.id);
      resEl.style.display = '';
      set('res', resEl, `🔬 ${def.name} ${Math.min(99, Math.floor(rs.progress / def.work * 100))}%`);
    } else resEl.style.display = 'none';
    if (this.hoverDirty) { this.hoverDirty = false; this.onHover(); }
    // トースト
    this.toastTimer -= dt;
  }

  onWeek() {
    const g = this.g;
    if (this.winOpen && this.winLive) this.refreshWindow();
    this.refreshInfo();
    // 満員警告
    for (const st of g.s.stations) {
      if (!st._served) continue;
      const cap = STATION_LEVELS[st.level].cap;
      if (st.waiting >= cap * 0.97 && (!this.warned[st.id] || g.s.time.weeks - this.warned[st.id] > 12)) {
        this.warned[st.id] = g.s.time.weeks;
        this.toast({ icon: '😣', text: `${st.name}が満員です！列車を増やすか、増結しましょう。`, big: true });
      }
    }
  }
  onNewMonth() {
    const g = this.g;
    if (g.s.goalIdx >= 6 && Math.random() < 0.35 && !this.bubbleOpen) this.sayTip();
  }

  // ===== トースト・秘書・ポップアップ =====
  toast({ icon = '💬', text, big = false }) {
    const t = el('div', { class: 'toast' + (big ? ' big' : '') }, el('span', { class: 'ic' }, icon), el('span', { html: text }));
    this.toasts.prepend(t);
    while (this.toasts.children.length > 5) this.toasts.lastChild.remove();
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, big ? 6500 : 4500);
    if (big) this.sfx('popup');
  }

  say(text, persist = false) {
    const b = this.sec.querySelector('.bubble');
    b.querySelector('.msg').innerHTML = text;
    b.classList.add('open');
    this.bubbleOpen = true;
    clearTimeout(this.bubbleTimer);
    if (!persist) this.bubbleTimer = setTimeout(() => this.hideBubble(), 11000);
  }
  hideBubble() { this.sec.querySelector('.bubble').classList.remove('open'); this.bubbleOpen = false; }
  sayTip() {
    if (this.g && this.g.s.goalIdx < 6) { this.tutorial(true); return; }
    this.say(TIPS[Math.floor(Math.random() * TIPS.length)]);
  }

  popupShow(p) {
    this.popupQueue.push(p);
    if (!this.popup.classList.contains('open')) this.nextPopup();
  }
  nextPopup() {
    const p = this.popupQueue.shift();
    if (!p) { this.popup.classList.remove('open'); this.updateModal(); return; }
    this.popup.innerHTML = '';
    const box = el('div', { class: 'box panel' },
      el('div', { class: 'ribbon' }, p.ribbon),
      el('div', { class: 'big' }, p.icon),
      el('div', { class: 't1' }, p.t1),
      el('div', { class: 't2', html: p.t2 || '' }),
      el('button', { class: 'btn', onclick: () => this.closePopup() }, 'OK'));
    const cols = ['#ff6b6b', '#feca57', '#48dbfb', '#1dd1a1', '#ff9ff3', '#5f27cd'];
    for (let n = 0; n < 36; n++) {
      const c = el('i', { class: 'confetti' });
      c.style.left = Math.random() * 100 + '%'; c.style.background = cols[n % cols.length];
      c.style.animationDelay = (Math.random() * 0.6) + 's'; c.style.animationDuration = (1.4 + Math.random()) + 's';
      box.appendChild(c);
    }
    this.popup.appendChild(box);
    this.popup.classList.add('open');
    this.sfx(p.sfx || 'popup');
    this.updateModal();
  }
  closePopup() { this.sfx('click'); this.nextPopup(); }

  onGoal(gl) {
    this.goalEl.classList.remove('done'); void this.goalEl.offsetWidth; this.goalEl.classList.add('done');
    if (gl.reward) this.popupShow({ ribbon: '目標達成！', icon: '🎯', t1: gl.text, t2: `ごほうび：<b>${fmtMoney(gl.reward)}</b>`, sfx: 'fanfare' });
    else { this.toast({ icon: '🎯', text: `目標達成：${gl.text}`, big: true }); }
    this.renderGoal();
    this.tutorial();
  }

  renderGoal() {
    const gl = this.g.currentGoal();
    if (!gl) { this.goalEl.innerHTML = '<div class="ttl">目標</div><div class="txt">すべての目標を達成！🎉</div>'; return; }
    this.goalEl.innerHTML = `<div class="ttl">いまの目標</div><div class="txt">${gl.text}</div>${gl.reward ? `<div class="rw">ごほうび ${fmtMoney(gl.reward)}</div>` : ''}`;
  }

  tutorial(force = false) {
    const g = this.g; const s = g.s;
    const step = s.goalIdx;
    for (const b of Object.values(this.menuBtns)) b.classList.remove('hl');
    if (step >= 6) { if (s.tutorial < 6) { s.tutorial = 6; this.say('開業おめでとうございます、社長！🎉<br>駅の上の数字は<b>待っているお客さん</b>です。満員になる前に列車を増やしたり<b>増結</b>しましょう。駅のそばに<b>お店</b>を建てると売上が増えますよ！'); } return; }
    if (!force && s.tutorial === step) return;
    s.tutorial = step;
    const msgs = [
      ['build', `ようこそ、<b>${s.companyName}</b>へ！わたしは秘書のみどりです。<br>まずは町の近くに<b>駅</b>を建てましょう。下の<b>「建設」</b>→<b>「駅を建てる」</b>を選んでください。家が多い場所ほどお客さんが集まります！`],
      ['build', 'いいですね！次は<b>別の町</b>にもうひとつ駅を建てましょう。少し離れているほど運賃が高くなりますよ。'],
      ['build', '駅と駅を<b>線路</b>でつなぎます。<b>「建設」→「線路をつなぐ」</b>で、2つの駅を順番にクリックしてください。地形に合わせて自動でルートを作ります。'],
      ['routes', '線路ができました！次は下の<b>「路線」</b>から<b>「新しい路線を作る」</b>を選び、停まる駅を順番にクリックしましょう。'],
      ['routes', 'あとは<b>列車</b>を買えば開業です！「路線」から列車を買いましょう。最初は蒸気機関車「ポッポ号」がおすすめです。'],
      [null, '列車が走り出しました！🚂 お客さんを運ぶとお金がもらえます。駅のそばに<b>お店</b>を建ててみましょう（「建設」→「お店・施設」）。'],
    ];
    const [hl, msg] = msgs[Math.min(step, msgs.length - 1)];
    if (hl) this.menuBtns[hl].classList.add('hl');
    this.say(msg, true);
  }

  // ===== 建設パレット =====
  togglePalette(force) {
    const open = force ?? !this.palette.classList.contains('open');
    if (!open) { this.palette.classList.remove('open'); return; }
    this.cancelMode();
    this.renderPalette(this.paletteTab || 'main');
    this.palette.classList.add('open');
  }
  renderPalette(tab) {
    this.paletteTab = tab;
    const g = this.g;
    const P = this.palette; P.innerHTML = '';
    const tabs = el('div', { class: 'tabs' },
      el('button', { class: 'btn blue small', onclick: () => { this.togglePalette(false); this.setMode('station'); } }, '🚉 駅を建てる'),
      el('button', { class: 'btn blue small', onclick: () => { this.togglePalette(false); this.setMode('track'); } }, '🛤️ 線路をつなぐ'),
      el('button', { class: 'btn ' + (tab === 'fac' ? 'yellow' : 'blue') + ' small', onclick: () => this.renderPalette('fac') }, '🏪 お店・施設'),
      el('button', { class: 'btn red small', onclick: () => { this.togglePalette(false); this.setMode('demolish'); } }, '🧹 撤去'),
      el('button', { class: 'btn gray small', style: { flex: '0 0 auto' }, onclick: () => this.togglePalette(false) }, '✕'));
    P.appendChild(tabs);
    if (tab === 'fac') {
      const items = el('div', { class: 'items' });
      for (const t of FACILITY_ORDER) {
        const d = FACILITIES[t];
        const unlocked = g.facilityUnlocked(t);
        const res = d.research ? RESEARCH.find(r => r.id === d.research) : null;
        items.appendChild(el('div', {
          class: 'item' + (unlocked ? '' : ' locked'), title: d.desc,
          onclick: () => {
            if (!unlocked) { this.toast({ icon: '🔒', text: `研究「${res.name}」で建てられるようになります。` }); this.sfx('error'); return; }
            if (!g.s.stations.length) { this.toast({ icon: '🚉', text: 'まずは駅を建てましょう。お店は駅のそばに建てられます。' }); this.sfx('error'); return; }
            this.togglePalette(false); this.setMode('facility', { ftype: t });
          },
        }, unlocked ? null : el('span', { class: 'lock' }, '🔒'), el('div', { class: 'ic' }, d.icon), el('div', { class: 'nm' }, d.name + (d.size > 1 ? '（大）' : '')),
        el('div', { class: 'pr' }, fmtMoney(d.cost)), el('div', { class: 'tag' }, unlocked ? (d.spend ? `売上◎` : d.catch ? '利用圏UP' : '魅力UP') : res.name)));
      }
      P.appendChild(items);
    } else {
      P.appendChild(el('div', { class: 'muted', style: { padding: '4px 6px' } }, '何を建設しますか？ 駅は' + fmtMoney(STATION_LEVELS[1].cost) + '、線路は1マス' + fmtMoney(6 * MAN) + '〜（橋・トンネルは高め）です。'));
    }
  }

  // ===== モード =====
  setMode(type, opts = {}) {
    this.cancelMode(true);
    this.select(null);
    this.mode = { type, ...opts };
    if (type === 'route') { this.mode.stops = []; this.mode.loop = false; }
    if (type === 'track') this.mode.from = null;
    this.r.setGridVisible(type === 'station' || type === 'facility');
    this.renderModebar();
    this.hoverDirty = true;
    this.sfx('open');
  }
  cancelMode(silent = false) {
    if (!this.mode) return;
    this.mode = null;
    this.modebar.classList.remove('open');
    this.tooltip.style.display = 'none';
    this.r.setGridVisible(false);
    this.r.clearOverlay();
    this.pending = null;
    if (!silent) this.sfx('close');
  }
  renderModebar() {
    const m = this.mode, g = this.g;
    const B = this.modebar; B.innerHTML = '';
    const close = el('button', { class: 'btn gray small', onclick: () => this.cancelMode() }, '✕ やめる');
    if (m.type === 'station') {
      B.append(el('span', { class: 'msg' }, '🚉 駅を建てる場所を選んでください'),
        el('button', { class: 'btn blue small', onclick: () => { this.stAxis ^= 1; this.hoverDirty = true; this.refreshGhostTouch(); } }, '↻ 向きを変える (R)'));
    } else if (m.type === 'track') {
      const from = m.from ? g.station(m.from) : null;
      B.append(el('span', { class: 'msg' }, from ? `🛤️ ${from.name}からつなぐ駅を選んでください` : '🛤️ つなぐ駅を2つ順番に選んでください'));
      if (from) B.append(el('button', { class: 'btn gray small', onclick: () => { m.from = null; this.renderModebar(); this.hoverDirty = true; } }, '選び直す'));
    } else if (m.type === 'facility') {
      const d = FACILITIES[m.ftype];
      B.append(el('span', { class: 'msg' }, `${d.icon} ${d.name}（${fmtMoney(d.cost)}）を建てる場所を選んでください（駅から${FACILITY_RADIUS}マス以内）`));
    } else if (m.type === 'demolish') {
      B.append(el('span', { class: 'msg' }, '🧹 撤去するもの（駅・お店・線路）を選んでください'));
    } else if (m.type === 'route') {
      B.append(el('span', { class: 'msg' }, m.stops.length ? '🚃 次に停まる駅を選んでください' : '🚃 路線の始発駅を選んでください'));
      const chips = el('div', { class: 'stops' });
      m.stops.forEach((id, n) => chips.append(el('span', { class: 'chip' }, (n ? '→ ' : '') + g.station(id).name)));
      if (m.loop) chips.append(el('span', { class: 'chip' }, '→ ' + g.station(m.stops[0]).name + '（環状）'));
      B.append(chips);
      if (m.stops.length) B.append(el('button', { class: 'btn gray small', onclick: () => { if (m.loop) m.loop = false; else m.stops.pop(); this.routeLegsCache = null; this.renderModebar(); this.hoverDirty = true; } }, '↶ 1つ戻す'));
      B.append(el('button', { class: 'btn small', disabled: m.stops.length < 2, onclick: () => this.finishRoute() }, '✔ 完成'));
    }
    if (this.pending) B.append(el('button', { class: 'btn yellow small', onclick: () => this.confirmPending() }, this.pending.label));
    B.append(close);
    B.classList.add('open');
  }

  onHover() {
    if (!this.mode) { this.tooltip.style.display = 'none'; return; }
    if (!this.mouse && !this.touchHover) { this.r.clearOverlay(); this.tooltip.style.display = 'none'; this.drawModeBase(); return; }
    const pt = this.touchHover || this.mouse;
    const p = this.r.pickGround(pt.x, pt.y);
    this.r.clearOverlay();
    this.drawModeBase();
    if (!p || !inb(p.i, p.j)) { this.tooltip.style.display = 'none'; return; }
    const g = this.g, m = this.mode;
    let tip = null, ng = false;
    const O = this.r.overlay;
    if (m.type === 'station') {
      const chk = g.checkStation(p.i, p.j, this.stAxis);
      const ghost = this.r.ghostModel(stationModel(1).geom, chk.ok);
      ghost.position.set(p.i + 0.5, 0, p.j + 0.5); ghost.rotation.y = this.stAxis ? Math.PI / 2 : 0;
      O.add(ghost);
      for (const k of stationTiles({ i: p.i, j: p.j, axis: this.stAxis })) O.add(this.r.tileQuad(k % N, (k / N) | 0, chk.ok ? 0x6dff8a : 0xff5a5a, 0.35));
      O.add(this.r.ring(p.i + 0.5, p.j + 0.5, STATION_LEVELS[1].radius, 0x3a97e6, 0.6));
      tip = chk.ok ? `駅を建設：${fmtMoney(chk.cost)}${chk.demolish ? `（立ち退き${chk.demolish}軒）` : ''}<br><span style="font-weight:700">利用圏の家 約${this.estimateCatch(p.i, p.j)}人</span>` : chk.reason;
      ng = !chk.ok;
      this.hoverTile = p;
    } else if (m.type === 'facility') {
      const d = FACILITIES[m.ftype];
      const i0 = d.size > 1 ? Math.round(p.x - 1) : p.i, j0 = d.size > 1 ? Math.round(p.z - 1) : p.j;
      const chk = g.checkFacility(m.ftype, i0, j0);
      const ghost = this.r.ghostModel(facilityModel(m.ftype).geom, chk.ok);
      ghost.position.set(i0 + d.size / 2, 0, j0 + d.size / 2);
      O.add(ghost);
      for (let b = 0; b < d.size; b++) for (let a = 0; a < d.size; a++) O.add(this.r.tileQuad(i0 + a, j0 + b, chk.ok ? 0x6dff8a : 0xff5a5a, 0.35));
      if (chk.station) for (const k of stationTiles(chk.station)) O.add(this.r.tileQuad(k % N, (k / N) | 0, 0xffd34d, 0.55));
      tip = chk.ok ? `${d.name}：${fmtMoney(chk.cost)}<br><span style="font-weight:700">${chk.station.name}のお店になります</span>` : chk.reason;
      ng = !chk.ok;
      this.hoverTile = { i: i0, j: j0 };
    } else if (m.type === 'track') {
      const st = this.stationAt(p.i, p.j);
      if (st) for (const k of stationTiles(st)) O.add(this.r.tileQuad(k % N, (k / N) | 0, 0x3a97e6, 0.5));
      if (m.from && st && st.id !== m.from) {
        const key = m.from + '_' + st.id + '_' + g.s.money;
        if (this.pvKey !== key) { this.pvKey = key; this.pv = g.previewTrack(m.from, st.id); }
        const pv = this.pv;
        if (pv.ok) {
          O.add(this.r.ribbonMesh(buildPolyline(pv.tiles), 0.34, pv.afford ? 0xffb020 : 0xff5a5a, 0.11, 0.9));
          tip = `${st.name}まで：<b>${fmtMoney(pv.cost)}</b>` + (pv.bridges ? `　🌉橋${pv.bridges}` : '') + (pv.tunnels ? `　⛰️トンネル${pv.tunnels}` : '') + (pv.demolish ? `　🏠立ち退き${pv.demolish}` : '') + (pv.newTiles === 0 ? '<br>すでにつながっています' : '') + (pv.afford ? '' : '<br>お金が足りません');
          ng = !pv.afford;
        } else { tip = pv.reason; ng = true; }
      } else if (st) tip = m.from ? '選び直すにはもう一度クリック' : `${st.name}から線路をつなぐ`;
    } else if (m.type === 'route') {
      const st = this.stationAt(p.i, p.j);
      if (st) {
        for (const k of stationTiles(st)) O.add(this.r.tileQuad(k % N, (k / N) | 0, 0x3a97e6, 0.5));
        if (m.stops.length && !m.stops.includes(st.id)) {
          const legs = g.computeLegs([m.stops[m.stops.length - 1], st.id], false);
          if (legs) { O.add(this.r.ribbonMesh(legs[0].curve.pts, 0.22, 0xffffff, 0.12, 0.7)); tip = `${st.name}を追加`; }
          else { tip = `${st.name}へは線路がつながっていません`; ng = true; }
        } else if (m.stops.length >= 2 && st.id === m.stops[0] && !m.loop) tip = 'クリックで環状線にする';
        else if (!m.stops.length) tip = `${st.name}から出発`;
      }
    } else if (m.type === 'demolish') {
      const k = idx(p.i, p.j);
      const o = g.occKind[k];
      if (o === OCC.STATION) {
        const st = g.station(g.occId[k]);
        for (const kk of stationTiles(st)) O.add(this.r.tileQuad(kk % N, (kk / N) | 0, 0xff5a5a, 0.55));
        tip = `${st.name}を撤去`;
      } else if (o === OCC.FACILITY) {
        const f = g.facility(g.occId[k]);
        for (let b = 0; b < f.size; b++) for (let a = 0; a < f.size; a++) O.add(this.r.tileQuad(f.i + a, f.j + b, 0xff5a5a, 0.55));
        tip = `${FACILITIES[f.type].name}を撤去`;
      } else if (g.trackBits[k]) {
        const segs = g.segmentAtTile(k);
        if (segs.length) {
          const sg = segs[0];
          const tiles = new Set(); for (const e of sg.edges) for (const t of keyTiles(e)) tiles.add(t);
          for (const t of tiles) O.add(this.r.tileQuad(t % N, (t / N) | 0, 0xff5a5a, 0.4));
          tip = `線路（${g.station(sg.a)?.name ?? '?'}〜${g.station(sg.b)?.name ?? '?'}）を撤去`;
        }
      }
    }
    if (tip && (pt === this.mouse || this.touchHover)) {
      const T = this.tooltip;
      T.innerHTML = tip;
      T.classList.toggle('ng', ng);
      T.style.display = 'block';
      const touch = pt !== this.mouse;
      const w = T.offsetWidth, h = T.offsetHeight;
      let x = pt.x + (touch ? 10 : 16), y = touch ? pt.y - h - 24 : pt.y + 14;
      if (x + w > window.innerWidth - 8) x = pt.x - w - 12; // 右にはみ出すならカーソルの左側へ
      if (y + h > window.innerHeight - 8) y = pt.y - h - 12;
      T.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x)) + 'px';
      T.style.top = Math.max(8, y) + 'px';
    } else this.tooltip.style.display = 'none';
  }

  estimateCatch(i, j) {
    const g = this.g; const R = STATION_LEVELS[1].radius;
    let c = 0;
    for (let b = Math.floor(j - R); b <= j + R; b++) for (let a = Math.floor(i - R); a <= i + R; a++) {
      if (!inb(a, b) || (a - i) ** 2 + (b - j) ** 2 > R * R) continue;
      const bd = g.bMap.get(idx(a, b)); if (bd) c += BTYPES[bd.t].cap;
    }
    return fmtNum(c);
  }

  drawModeBase() {
    const m = this.mode, g = this.g, O = this.r.overlay;
    if (!m) return;
    if (m.type === 'facility') {
      for (const st of g.s.stations) {
        const R = FACILITY_RADIUS;
        const q = this.r.tileQuad(st.i - R, st.j - R, 0xffe9a0, 0.13, 2 * R + 1);
        O.add(q);
      }
    }
    if (m.type === 'track' && m.from) {
      const st = g.station(m.from);
      if (st) for (const k of stationTiles(st)) O.add(this.r.tileQuad(k % N, (k / N) | 0, 0xffd34d, 0.7));
    }
    if (m.type === 'route' && m.stops.length) {
      const key = m.stops.join(',') + m.loop;
      if (this.routeLegsKey !== key) { this.routeLegsKey = key; this.routeLegsCache = m.stops.length >= 2 ? g.computeLegs(m.stops, m.loop) : []; }
      for (const l of this.routeLegsCache || []) O.add(this.r.ribbonMesh(l.curve.pts, 0.26, 0xff7a3c, 0.12, 0.9));
      for (const id of m.stops) { const st = g.station(id); for (const k of stationTiles(st)) O.add(this.r.tileQuad(k % N, (k / N) | 0, 0xffd34d, 0.7)); }
    }
    if (m.type === 'demolish') { /* なし */ }
    if (this.pending && this.pending.draw) this.pending.draw(O);
  }

  stationAt(i, j) {
    if (!inb(i, j)) return null;
    const k = idx(i, j);
    if (this.g.occKind[k] === OCC.STATION) return this.g.station(this.g.occId[k]);
    return null;
  }

  onClick(x, y, ptype) {
    const g = this.g;
    if (this.palette.classList.contains('open') && !this.mode) this.togglePalette(false);
    if (!this.mode) {
      const tid = this.r.pickTrain(x, y);
      if (tid) { this.select({ type: 'train', id: tid }); return; }
      const p = this.r.pickGround(x, y);
      if (!p || !inb(p.i, p.j)) { this.select(null); return; }
      const k = idx(p.i, p.j);
      const o = g.occKind[k];
      if (o === OCC.STATION) this.select({ type: 'station', id: g.occId[k] });
      else if (o === OCC.FACILITY) this.select({ type: 'facility', id: g.occId[k] });
      else if (o === OCC.LANDMARK) this.select({ type: 'landmark', id: g.occId[k] });
      else if (o === OCC.BUILDING) this.select({ type: 'town', id: g.bMap.get(k).town });
      else this.select(null);
      return;
    }
    const m = this.mode;
    const p = this.r.pickGround(x, y);
    if (!p || !inb(p.i, p.j)) return;
    const touch = ptype === 'touch' || ptype === 'pen';
    if (m.type === 'station') {
      if (touch && (!this.touchHover || this.hoverTile?.i !== p.i || this.hoverTile?.j !== p.j)) { this.touchHover = { x, y }; this.hoverDirty = true; this.setPending('ここに建てる', () => this.placeStationAt(p.i, p.j)); return; }
      this.placeStationAt(p.i, p.j);
    } else if (m.type === 'facility') {
      const d = FACILITIES[m.ftype];
      const i0 = d.size > 1 ? Math.round(p.x - 1) : p.i, j0 = d.size > 1 ? Math.round(p.z - 1) : p.j;
      if (touch && (!this.touchHover || this.hoverTile?.i !== i0 || this.hoverTile?.j !== j0)) { this.touchHover = { x, y }; this.hoverDirty = true; this.setPending('ここに建てる', () => this.placeFacilityAt(m.ftype, i0, j0)); return; }
      this.placeFacilityAt(m.ftype, i0, j0);
    } else if (m.type === 'track' || m.type === 'route') {
      const st = this.stationAt(p.i, p.j);
      if (st) this.modeClickStation(st, touch, x, y);
      else if (m.type === 'track' && m.from) { m.from = null; this.pending = null; this.renderModebar(); this.hoverDirty = true; }
    } else if (m.type === 'demolish') {
      this.demolishAt(p.i, p.j);
    }
  }

  setPending(label, fn, draw) {
    this.pending = { label, fn, draw };
    this.renderModebar();
  }
  confirmPending() {
    const p = this.pending; this.pending = null; this.touchHover = null;
    if (p) p.fn();
    if (this.mode) this.renderModebar();
  }
  refreshGhostTouch() { if (this.touchHover) this.hoverDirty = true; }

  placeStationAt(i, j) {
    const res = this.g.placeStation(i, j, this.stAxis);
    if (!res.ok) { this.toast({ icon: '⚠️', text: res.reason }); this.sfx('error'); return; }
    this.toast({ icon: '🚉', text: `${res.station.name}ができました！` });
    this.cancelMode(true);
    this.touchHover = null;
    this.select({ type: 'station', id: res.station.id });
  }
  placeFacilityAt(type, i, j) {
    const res = this.g.placeFacility(type, i, j);
    if (!res.ok) { this.toast({ icon: '⚠️', text: res.reason }); this.sfx('error'); return; }
    const st = this.g.station(res.facility.station);
    this.toast({ icon: FACILITIES[type].icon, text: `${st ? st.name + 'に' : ''}${FACILITIES[type].name}がオープン！` });
    this.cancelMode(true);
    this.touchHover = null;
    this.select({ type: 'facility', id: res.facility.id });
  }

  modeClickStation(st, touch = false, x, y) {
    const m = this.mode, g = this.g;
    if (m.type === 'track') {
      if (!m.from || m.from === st.id) { m.from = m.from === st.id ? null : st.id; this.pending = null; this.sfx('click'); this.renderModebar(); this.hoverDirty = true; return; }
      if (touch && this.pendingStation !== st.id) {
        this.pendingStation = st.id;
        this.touchHover = { x, y }; this.hoverDirty = true;
        this.setPending('この駅までつなぐ', () => this.modeClickStation(st, false));
        return;
      }
      this.pendingStation = null; this.touchHover = null;
      const res = g.buildTrack(m.from, st.id);
      if (!res.ok) { this.toast({ icon: '⚠️', text: res.reason }); this.sfx('error'); return; }
      this.toast({ icon: '🛤️', text: `${g.station(m.from).name}〜${st.name}を線路でつなぎました！（${fmtMoney(res.seg.cost)}）` });
      m.from = st.id;
      this.pvKey = null;
      this.renderModebar(); this.hoverDirty = true;
      if (g.s.goalIdx >= 3 && g.s.routes.length === 0) setTimeout(() => this.cancelMode(true), 200);
    } else if (m.type === 'route') {
      if (m.stops.length >= 2 && st.id === m.stops[0] && !m.loop) {
        if (m.stops.length < 3) { this.toast({ icon: '⚠️', text: '環状線には3駅以上必要です' }); return; }
        const legs = g.computeLegs([m.stops[m.stops.length - 1], st.id], false);
        if (!legs) { this.toast({ icon: '⚠️', text: '線路がつながっていません' }); this.sfx('error'); return; }
        m.loop = true; this.sfx('click'); this.renderModebar(); this.hoverDirty = true; return;
      }
      if (m.stops.includes(st.id)) {
        if (m.stops[m.stops.length - 1] === st.id) { m.stops.pop(); m.loop = false; this.renderModebar(); this.hoverDirty = true; }
        return;
      }
      if (m.loop) return;
      if (m.stops.length) {
        const legs = g.computeLegs([m.stops[m.stops.length - 1], st.id], false);
        if (!legs) { this.toast({ icon: '⚠️', text: `${st.name}へは線路がつながっていません` }); this.sfx('error'); return; }
      }
      m.stops.push(st.id);
      this.sfx('click');
      this.renderModebar(); this.hoverDirty = true;
    }
  }

  finishRoute() {
    const m = this.mode;
    const res = this.g.createRoute(m.stops, m.loop);
    if (!res.ok) { this.toast({ icon: '⚠️', text: res.reason }); this.sfx('error'); return; }
    this.cancelMode(true);
    this.toast({ icon: '🚃', text: `「${res.route.name}」ができました！` });
    this.openBuyTrain(res.route.id);
  }

  demolishAt(i, j) {
    const g = this.g; const k = idx(i, j);
    const o = g.occKind[k];
    if (o === OCC.STATION) {
      const st = g.station(g.occId[k]);
      this.confirm(`${st.name}を撤去しますか？`, 'つながっている線路も撤去されます。建設費の一部が戻ってきます。', () => {
        const r = g.removeStation(st.id);
        if (!r.ok) { this.toast({ icon: '⚠️', text: r.reason }); this.sfx('error'); }
      });
    } else if (o === OCC.FACILITY) {
      const f = g.facility(g.occId[k]);
      this.confirm(`${FACILITIES[f.type].name}を撤去しますか？`, '建設費の3割が戻ってきます。', () => g.removeFacility(f.id));
    } else if (g.trackBits[k]) {
      const segs = g.segmentAtTile(k);
      if (!segs.length) return;
      const sg = segs[0];
      this.confirm('この線路を撤去しますか？', `${g.station(sg.a)?.name ?? ''}〜${g.station(sg.b)?.name ?? ''}の線路です。`, () => {
        const r = g.removeSegment(sg.id);
        if (!r.ok) { this.toast({ icon: '⚠️', text: r.reason }); this.sfx('error'); }
      });
    }
  }

  // ===== 選択・情報パネル =====
  select(sel) {
    this.sel = sel;
    if (!this.mode) this.r.clearOverlay();
    if (!sel) { this.info.classList.remove('open'); return; }
    this.sfx('click');
    this.renderInfo();
    this.info.classList.add('open');
  }
  refreshInfo() { if (this.sel && this.info.classList.contains('open')) this.renderInfo(); }

  renderInfo() {
    const g = this.g, s = this.sel;
    const I = this.info;
    const scroll = I.scrollTop;
    I.innerHTML = '';
    const head = (ic, t) => el('div', { class: 'head' }, el('span', {}, ic), el('span', {}, t), el('span', { class: 'x', onclick: () => this.select(null) }, '✕'));
    const body = el('div', { class: 'body' });
    const kv = (k, v) => el('div', { class: 'kv' }, el('span', {}, k), el('b', { html: String(v) }));
    if (!this.mode) this.r.clearOverlay();
    const O = this.r.overlay;
    if (s.type === 'station') {
      const st = g.station(s.id);
      if (!st) { this.select(null); return; }
      const lv = STATION_LEVELS[st.level], next = STATION_LEVELS[st.level + 1];
      I.append(head('🚉', st.name), body);
      const cap = lv.cap * (st.master ? 1 + (g.staffById(st.master)?.service || 0) * 0.01 : 1);
      body.append(kv('種類', `${lv.name}（Lv${st.level}）`));
      body.append(el('div', {}, kv('待っている人', st._served ? `${Math.floor(st.waiting)} / ${Math.floor(cap)}人` : '未開業（路線と列車が必要）'), el('div', { class: 'bar ' + (st.waiting / cap > 0.85 ? 'pink' : st.waiting / cap > 0.55 ? 'orange' : '') }, el('i', { style: { width: clamp(st.waiting / cap * 100, 0, 100) + '%' } }))));
      body.append(kv('利用圏の人口', `約${fmtNum(st._catch * (1 + st._catchMult))}人`));
      body.append(kv('今月の乗車 / 降車', `${fmtNum(st.m.board)} / ${fmtNum(st.m.alight)}人`));
      const face = st.satisfaction > 75 ? '😄' : st.satisfaction > 55 ? '🙂' : st.satisfaction > 35 ? '😐' : '😣';
      body.append(kv('満足度', `${face} ${Math.round(st.satisfaction)}`));
      const master = st.master ? g.staffById(st.master) : null;
      body.append(el('div', { class: 'kv' }, el('span', {}, '駅長'), el('span', {}, el('b', {}, master ? master.name : 'なし'), ' ', el('button', { class: 'btn small blue', onclick: () => this.pickStaffFor('station', st.id) }, master ? '変更' : '任命'))));
      const fac = g.s.facilities.filter(f => f.station === st.id);
      if (fac.length) body.append(el('div', {}, el('div', { class: 'muted' }, 'お店・施設'), el('div', { class: 'facicons' }, ...fac.map(f => el('span', { title: FACILITIES[f.type].name }, FACILITIES[f.type].icon)))));
      if (st._combos?.length) body.append(el('div', {}, ...st._combos.map(id => el('span', { class: 'combo-tag' }, '✨' + COMBOS.find(c => c.id === id).name))));
      if (st._landmarks?.length) body.append(kv('近くの観光地', st._landmarks.map(l => LANDMARKS[l.type].icon + l.name).join('、')));
      const routes = g.s.routes.filter(r => r.stops.includes(st.id));
      body.append(kv('路線', routes.length ? routes.map(r => `<span style="color:${r.color}">●</span>${r.name}`).join('<br>') : 'なし'));
      const btns = el('div', { class: 'btnrow' });
      if (next) {
        const locked = next.research && !g.isResearched(next.research);
        btns.append(el('button', { class: 'btn yellow small', disabled: locked, title: locked ? '研究が必要です' : '', onclick: () => { const r = g.upgradeStation(st.id); if (!r.ok) { this.toast({ icon: '⚠️', text: r.reason }); this.sfx('error'); } } }, `🏗️ 改築 ${fmtShort(next.cost)}${locked ? '🔒' : ''}`));
      }
      btns.append(el('button', { class: 'btn small', onclick: () => { this.togglePalette(true); this.renderPalette('fac'); } }, '🏪 お店'));
      body.append(btns);
      O.add(this.r.ring(st.i + 0.5, st.j + 0.5, lv.radius, 0x3a97e6, 0.7));
    } else if (s.type === 'train') {
      const tr = g.train(s.id);
      if (!tr) { this.select(null); return; }
      const d = TRAINS[tr.type];
      const r = g.route(tr.route);
      const cap = g.trainCapacity(tr);
      I.append(head(TRAIN_ICON[tr.type], g.trainName(tr)), body);
      body.append(kv('種類', `${d.kind}`));
      body.append(kv('路線', `<span style="color:${r.color}">●</span>${r.name}`));
      body.append(kv('編成', `${tr.cars}両（定員${cap}人）`));
      body.append(el('div', {}, kv('乗車率', `${Math.round(tr.load / Math.max(1, cap) * 100)}%`), el('div', { class: 'bar blue' }, el('i', { style: { width: (tr.load / Math.max(1, cap) * 100) + '%' } }))));
      body.append(kv('最高速度', `${Math.round(g.trainVmax(tr) * 38)} km/h`));
      body.append(kv('今月の売上', fmtMoney(tr.m.rev)));
      body.append(kv('累計', `${fmtMoney(tr.totalRev)}（${fmtNum(tr.totalPax)}人）`));
      const drv = tr.driver ? g.staffById(tr.driver) : null;
      body.append(el('div', { class: 'kv' }, el('span', {}, '運転士'), el('span', {}, el('b', {}, drv ? drv.name : 'なし'), ' ', el('button', { class: 'btn small blue', onclick: () => this.pickStaffFor('train', tr.id) }, drv ? '変更' : '任命'))));
      body.append(el('div', { class: 'btnrow' },
        el('button', { class: 'btn yellow small', disabled: tr.cars >= d.max, onclick: () => { const r2 = g.addCar(tr.id); if (!r2.ok) { this.toast({ icon: '⚠️', text: r2.reason }); this.sfx('error'); } else this.toast({ icon: '🚃', text: `${g.trainName(tr)}を増結しました（${tr.cars}両）` }); } }, `＋増結 ${fmtShort(d.carPrice)}`),
        el('button', { class: 'btn red small', onclick: () => this.confirm(`${g.trainName(tr)}を売却しますか？`, `${fmtMoney(Math.round((d.price + (tr.cars - d.cars) * d.carPrice) * 0.4))}で売却します。`, () => { g.sellTrain(tr.id); this.select(null); }) }, '売却')));
      const rt = g.routeRT.get(r.id);
      if (rt) for (const l of rt.legs) O.add(this.r.ribbonMesh(l.curve.pts, 0.2, THREE_COLOR(r.color), 0.12, 0.85));
    } else if (s.type === 'facility') {
      const f = g.facility(s.id);
      if (!f) { this.select(null); return; }
      const d = FACILITIES[f.type];
      const st = g.station(f.station);
      I.append(head(d.icon, d.name), body);
      body.append(el('div', { class: 'muted' }, d.desc));
      body.append(kv('所属', st ? st.name : 'なし（駅が近くにありません）'));
      body.append(kv('今月の売上', fmtMoney(f.m)));
      body.append(kv('累計の売上', fmtMoney(f.total)));
      body.append(kv('維持費', fmtMoney(d.upkeep) + '/月'));
      if (st) {
        const cbs = (st._combos || []).map(id => COMBOS.find(c => c.id === id)).filter(c => c.need.includes(f.type));
        if (cbs.length) body.append(el('div', {}, ...cbs.map(c => el('span', { class: 'combo-tag' }, `✨${c.name} +${Math.round(c.bonus * 100)}%`))));
      }
      body.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn red small', onclick: () => this.confirm(`${d.name}を撤去しますか？`, '建設費の3割が戻ってきます。', () => { g.removeFacility(f.id); this.select(null); }) }, '撤去')));
    } else if (s.type === 'landmark') {
      const l = g.world.landmarks.find(x => x.id === s.id);
      const d = LANDMARKS[l.type];
      I.append(head(d.icon, l.name), body);
      body.append(el('div', { class: 'muted' }, d.desc));
      body.append(kv('観光客', `週に約${d.tourists}人`));
      const st = g.s.stations.find(x => x._landmarks?.includes(l));
      body.append(kv('最寄り駅', st ? st.name : 'なし'));
      if (!st) body.append(el('div', { class: 'muted' }, '近くに駅を作ると観光客が利用してくれます。'));
    } else if (s.type === 'town') {
      const t = g.s.towns.find(x => x.id === s.id);
      I.append(head('🏘️', t.name), body);
      body.append(kv('人口', `${fmtNum(t.pop)}人`));
      body.append(kv('建物', `${g.s.buildings.filter(b => b.town === t.id).length}軒`));
      const sts = g.s.stations.filter(st => Math.hypot(st.i - t.cx, st.j - t.cz) <= townRadius(t.pop) + 3);
      body.append(kv('駅', sts.length ? sts.map(x => x.name).join('、') : 'なし'));
      body.append(el('div', { class: 'muted' }, sts.length ? '駅があると町はどんどん発展します。' : '駅を作ると町が発展しはじめます。'));
    }
    I.scrollTop = scroll;
  }

  // ===== ウィンドウ =====
  openWindow(title, icon, render, opts = {}) {
    this.togglePalette(false);
    this.cancelMode(true);
    this.winRender = render;
    this.winLive = !!opts.live;
    this.winTabs = opts.tabs || null;
    this.winTab = opts.tab || (opts.tabs ? opts.tabs[0][0] : null);
    this.winlayer.innerHTML = '';
    const w = el('div', { class: 'win panel', style: opts.width ? { width: `min(${opts.width}px, 96vw)` } : {} });
    w.append(el('div', { class: 'whead' }, el('span', {}, icon), el('span', {}, title), el('span', { class: 'x', onclick: () => this.closeWindow() }, '✕')));
    if (this.winTabs) {
      const tabs = el('div', { class: 'wtabs' });
      for (const [id, label] of this.winTabs) tabs.append(el('button', { class: id === this.winTab ? 'on' : '', onclick: () => { this.winTab = id; this.sfx('click'); [...tabs.children].forEach(b => b.classList.toggle('on', b === tabs.children[this.winTabs.findIndex(t => t[0] === id)])); this.refreshWindow(true); } }, label));
      w.append(tabs);
    }
    this.winBody = el('div', { class: 'wbody' });
    w.append(this.winBody);
    this.winlayer.append(w);
    this.winlayer.classList.add('open');
    this.winOpen = true;
    this.refreshWindow(true);
    this.sfx('open');
    this.updateModal();
  }
  refreshWindow(reset = false) {
    if (!this.winOpen) return;
    const sc = reset ? 0 : this.winBody.scrollTop;
    this.winBody.innerHTML = '';
    this.winRender(this.winBody, this.winTab);
    this.winBody.scrollTop = sc;
  }
  closeWindow() {
    if (!this.winOpen) return;
    this.winlayer.classList.remove('open');
    this.winOpen = false;
    this.sfx('close');
    this.updateModal();
    this.tutorial();
  }
  closeAll() {
    this.winlayer.classList.remove('open'); this.winOpen = false;
    this.popup.classList.remove('open'); this.popupQueue = [];
    this.togglePalette(false); this.cancelMode(true); this.info.classList.remove('open');
    this.updateModal();
  }
  updateModal() {
    this.modal = this.winOpen || this.popup.classList.contains('open');
  }

  confirm(title, text, fn, okLabel = 'はい') {
    const prevRender = this.winOpen ? { r: this.winRender, t: this.winTab, tabs: this.winTabs, live: this.winLive, title: this.winlayer.querySelector('.whead span:nth-child(2)')?.textContent, icon: this.winlayer.querySelector('.whead span')?.textContent } : null;
    this.openWindow(title, '❓', (b) => {
      b.append(el('div', { style: { fontSize: '14px', lineHeight: 1.7 }, html: text }));
      b.append(el('div', { class: 'btnrow' },
        el('button', { class: 'btn', onclick: () => { this.closeWindow(); if (prevRender) this.openWindow(prevRender.title, prevRender.icon, prevRender.r, { tabs: prevRender.tabs, tab: prevRender.t, live: prevRender.live }); fn(); if (this.winOpen) this.refreshWindow(); } }, okLabel),
        el('button', { class: 'btn gray', onclick: () => { this.closeWindow(); if (prevRender) this.openWindow(prevRender.title, prevRender.icon, prevRender.r, { tabs: prevRender.tabs, tab: prevRender.t, live: prevRender.live }); } }, 'やめる')));
    }, { width: 420 });
  }

  act(res, okMsg) {
    if (!res.ok) { if (res.reason) this.toast({ icon: '⚠️', text: res.reason }); this.sfx('error'); return false; }
    if (okMsg) this.toast(okMsg);
    this.refreshWindow();
    return true;
  }

  // ----- 路線 -----
  openRoutes() {
    const g = this.g;
    this.openWindow('路線と列車', '🚃', (b) => {
      b.append(el('div', { class: 'btnrow' }, el('button', { class: 'btn', onclick: () => { this.closeWindow(); this.setMode('route'); } }, '＋ 新しい路線を作る')));
      if (!g.s.routes.length) {
        b.append(el('div', { class: 'muted', style: { padding: '10px', textAlign: 'center', lineHeight: 1.8 } }, g.s.segments.length ? '「新しい路線を作る」を押して、停まる駅を順番にクリックしましょう。' : 'まだ線路がありません。まずは「建設」から駅を建てて、線路でつなぎましょう。'));
        return;
      }
      for (const r of g.s.routes) {
        const trains = g.s.trains.filter(t => t.route === r.id);
        const rt = g.routeRT.get(r.id);
        b.append(el('div', { class: 'card' },
          el('div', { class: 'routebar', style: { background: r.color } }),
          el('div', { class: 'main' },
            el('div', { class: 'ttl' }, r.name, r.loop ? el('span', { class: 'chip' }, '環状') : null, rt && !rt.valid ? el('span', { class: 'chip', style: { color: '#e74c3c' } }, '不通') : null),
            el('div', { class: 'desc' }, r.stops.map(id => g.station(id)?.name).join(' → ') + (r.loop ? ' → ' + g.station(r.stops[0])?.name : '')),
            el('div', { class: 'stats' }, el('span', {}, `🚃 ${trains.length}編成`), el('span', {}, `📏 ${rt ? rt.total.toFixed(0) : '-'}マス`), el('span', {}, `💴 今月 ${fmtMoney(r.m || 0)}`)),
            trains.length ? el('div', { class: 'desc' }, trains.map(t => TRAIN_ICON[t.type] + g.trainName(t)).join('　')) : el('div', { class: 'desc', style: { color: '#e74c3c' } }, '列車がいません')),
          el('div', { class: 'act' },
            el('button', { class: 'btn small', onclick: () => this.openBuyTrain(r.id) }, '🚃 列車を買う'),
            el('button', { class: 'btn small blue', onclick: () => this.openRouteDetail(r.id) }, '詳細'))));
      }
    }, { live: true });
  }

  openRouteDetail(id) {
    const g = this.g;
    const r = g.route(id);
    this.openWindow(r.name, '🚃', (b) => {
      const rr = g.route(id);
      if (!rr) { this.closeWindow(); return; }
      b.append(el('div', { class: 'desc muted' }, rr.stops.map(x => g.station(x)?.name).join(' → ')));
      const trains = g.s.trains.filter(t => t.route === id);
      if (!trains.length) b.append(el('div', { class: 'muted' }, 'この路線には列車がいません。'));
      for (const tr of trains) {
        const d = TRAINS[tr.type];
        const cap = g.trainCapacity(tr);
        const drv = tr.driver ? g.staffById(tr.driver) : null;
        b.append(el('div', { class: 'card' },
          el('div', { class: 'ic' }, TRAIN_ICON[tr.type]),
          el('div', { class: 'main' },
            el('div', { class: 'ttl' }, g.trainName(tr), el('span', { class: 'chip' }, `${tr.cars}両`)),
            el('div', { class: 'stats' }, el('span', {}, `定員${cap}人`), el('span', {}, `乗車${tr.load}人`), el('span', {}, `今月 ${fmtMoney(tr.m.rev)}`)),
            el('div', { class: 'desc' }, `運転士：${drv ? drv.name : 'なし'}`)),
          el('div', { class: 'act' },
            el('button', { class: 'btn small yellow', disabled: tr.cars >= d.max, onclick: () => this.act(g.addCar(tr.id), { icon: '🚃', text: `${g.trainName(tr)}を増結しました` }) }, `＋増結 ${fmtShort(d.carPrice)}`),
            el('button', { class: 'btn small blue', onclick: () => this.pickStaffFor('train', tr.id, () => this.openRouteDetail(id)) }, '運転士'),
            el('button', { class: 'btn small red', onclick: () => this.confirm('売却しますか？', `${g.trainName(tr)}を売却します。`, () => g.sellTrain(tr.id)) }, '売却'))));
      }
      b.append(el('div', { class: 'btnrow' },
        el('button', { class: 'btn', onclick: () => this.openBuyTrain(id) }, '🚃 列車を買う'),
        el('button', { class: 'btn gray', onclick: () => this.openRoutes() }, '← 一覧へ'),
        el('button', { class: 'btn red', onclick: () => this.confirm(`${rr.name}を廃止しますか？`, 'この路線の列車はすべて売却されます。', () => { g.deleteRoute(id); this.openRoutes(); }) }, '路線を廃止')));
    }, { live: true });
  }

  openBuyTrain(routeId) {
    const g = this.g;
    const r = g.route(routeId);
    this.openWindow(`${r.name}に列車を買う`, '🛒', (b) => {
      for (const t of TRAIN_ORDER) {
        const d = TRAINS[t];
        const ok = g.trainUnlocked(t);
        const res = RESEARCH.find(x => x.unlockTrain === t);
        b.append(el('div', { class: 'card' + (ok ? '' : ' locked') },
          el('div', { class: 'ic' }, TRAIN_ICON[t]),
          el('div', { class: 'main' },
            el('div', { class: 'ttl' }, d.name, el('span', { class: 'chip' }, d.kind)),
            el('div', { class: 'desc' }, d.desc),
            el('div', { class: 'stats' }, el('span', {}, `⚡${d.speed}km/h`), el('span', {}, `👥${(d.locoCap === false ? d.cars - 1 : d.cars) * d.cap}人（${d.cars}両）`), el('span', {}, `💺快適さ${'★'.repeat(d.comfort)}`), el('span', {}, `運賃×${d.fare}`), el('span', {}, `維持費${fmtShort(d.upkeep)}/月`))),
          el('div', { class: 'act' }, ok
            ? el('button', { class: 'btn', disabled: g.s.money < d.price, onclick: () => { const rr = g.buyTrain(routeId, t); if (this.act(rr)) { this.toast({ icon: TRAIN_ICON[t], text: `${g.trainName(rr.train)}が${r.name}で運行開始！` }); this.closeWindow(); } } }, `${fmtMoney(d.price)}`)
            : el('span', { class: 'muted' }, `🔒 ${res.name}`))));
      }
    }, { live: true });
  }

  // ----- 社員 -----
  openStaff(tab = 'list') {
    const g = this.g;
    this.openWindow('社員', '👷', (b, tb) => {
      if (tb === 'list') {
        b.append(el('div', { class: 'muted' }, `社員 ${g.s.staff.length} / ${g.maxStaff()}人　（給料は毎月の支出になります）`));
        if (!g.s.staff.length) b.append(el('div', { class: 'muted', style: { textAlign: 'center', padding: '10px' } }, '社員がいません。「採用」タブから雇いましょう。'));
        for (const p of g.s.staff) {
          const stl = (lb, v, cls) => el('div', { class: 'statline' }, el('span', {}, lb), el('div', { class: 'bar ' + cls }, el('i', { style: { width: v + '%' } })), el('span', {}, v));
          b.append(el('div', { class: 'card' },
            el('div', { class: 'avatar', html: faceSVG(p.look) }),
            el('div', { class: 'main' },
              el('div', { class: 'ttl' }, p.name, el('span', { class: 'chip' }, `Lv${p.lv}`), el('span', { class: 'muted' }, this.g.jobLabel(p))),
              stl('運転', p.drive, 'blue'), stl('接客', p.service, 'pink'), stl('技術', p.tech, 'orange'),
              el('div', { class: 'desc' }, `給料 ${fmtMoney(p.salary)}/月`)),
            el('div', { class: 'act' },
              el('button', { class: 'btn small blue', onclick: () => this.openAssign(p.id) }, '配属'),
              el('button', { class: 'btn small yellow', onclick: () => this.openTraining(p.id) }, '研修'),
              el('button', { class: 'btn small red', onclick: () => this.confirm(`${p.name}を解雇しますか？`, 'いままでありがとう…', () => g.fire(p.id)) }, '解雇'))));
        }
      } else {
        const tiers = [
          { n: '求人誌に掲載', ic: '📰', c: 30 * MAN, d: 'ふつうの人材が見つかります。' },
          { n: '人材紹介会社', ic: '🤝', c: 300 * MAN, d: '優秀な人材が見つかります。' },
          { n: 'ヘッドハンティング', ic: '🌟', c: 1500 * MAN, d: 'とても優秀な人材が見つかります。', min: 2 },
        ];
        b.append(el('div', { class: 'muted' }, `社員 ${g.s.staff.length} / ${g.maxStaff()}人（会社が大きくなると増えます）`));
        tiers.forEach((t, i) => {
          const locked = t.min && g.s.scale < t.min;
          b.append(el('div', { class: 'card' + (locked ? ' locked' : '') }, el('div', { class: 'ic' }, t.ic),
            el('div', { class: 'main' }, el('div', { class: 'ttl' }, t.n), el('div', { class: 'desc' }, locked ? `「${SCALES[t.min].name}」になると利用できます` : t.d)),
            el('div', { class: 'act' }, el('button', { class: 'btn', disabled: locked, onclick: () => this.act(g.recruit(i)) }, fmtMoney(t.c)))));
        });
        if (g.s.candidates.length) {
          b.append(el('div', { class: 'section-title' }, '応募してきた人たち'));
          for (const p of g.s.candidates) {
            const stl = (lb, v, cls) => el('div', { class: 'statline' }, el('span', {}, lb), el('div', { class: 'bar ' + cls }, el('i', { style: { width: v + '%' } })), el('span', {}, v));
            b.append(el('div', { class: 'card' },
              el('div', { class: 'avatar', html: faceSVG(p.look) }),
              el('div', { class: 'main' }, el('div', { class: 'ttl' }, p.name), stl('運転', p.drive, 'blue'), stl('接客', p.service, 'pink'), stl('技術', p.tech, 'orange'), el('div', { class: 'desc' }, `給料 ${fmtMoney(p.salary)}/月`)),
              el('div', { class: 'act' }, el('button', { class: 'btn', onclick: () => { if (this.act(g.hire(p.id), { icon: '🎉', text: `${p.name}が入社しました！` })) { this.winTab = 'list'; this.openStaff('list'); } } }, '採用する'))));
          }
        }
      }
    }, { tabs: [['list', '社員一覧'], ['hire', '採用']], tab });
  }

  openAssign(pid) {
    const g = this.g; const p = g.staffById(pid);
    this.openWindow(`${p.name}の配属先`, '📋', (b) => {
      const list = el('div', { class: 'choice-list' });
      const labCount = g.s.staff.filter(x => x.job && x.job.kind === 'lab').length;
      list.append(el('button', { class: 'btn orange yellow', onclick: () => { if (this.act(g.assign(pid, 'lab'))) this.openStaff('list'); } }, `🔬 研究所の研究員（技術${p.tech}）　${labCount}/3人`));
      b.append(el('div', { class: 'section-title' }, `🚉 駅長にする（接客${p.service}）`));
      for (const st of g.s.stations) {
        const m = st.master ? g.staffById(st.master) : null;
        list.append(el('button', { class: 'btn blue', onclick: () => { if (this.act(g.assign(pid, 'station', st.id))) this.openStaff('list'); } }, `🚉 ${st.name}${m ? `（現在：${m.name}）` : ''}`));
      }
      for (const tr of g.s.trains) {
        const m = tr.driver ? g.staffById(tr.driver) : null;
        list.append(el('button', { class: 'btn', onclick: () => { if (this.act(g.assign(pid, 'train', tr.id))) this.openStaff('list'); } }, `${TRAIN_ICON[tr.type]} 運転士：${g.trainName(tr)}${m ? `（現在：${m.name}）` : ''}`));
      }
      if (p.job) list.append(el('button', { class: 'btn gray', onclick: () => { g.unassign(p); g.emit('staff'); this.openStaff('list'); } }, '配属を解除する'));
      b.append(list);
      b.append(el('div', { class: 'muted' }, '運転士：列車が速くなる（運転）／駅長：お店の売上・駅の定員アップ（接客）／研究員：研究が早く進む（技術）'));
      b.append(el('button', { class: 'btn gray', onclick: () => this.openStaff('list') }, '← もどる'));
    }, { width: 520 });
  }

  pickStaffFor(kind, id, back) {
    const g = this.g;
    const key = kind === 'train' ? 'drive' : 'service';
    const label = kind === 'train' ? '運転' : '接客';
    this.openWindow(kind === 'train' ? '運転士を選ぶ' : '駅長を選ぶ', '📋', (b) => {
      if (!g.s.staff.length) { b.append(el('div', { class: 'muted' }, '社員がいません。「社員」→「採用」から雇いましょう。')); b.append(el('button', { class: 'btn', onclick: () => this.openStaff('hire') }, '採用へ')); return; }
      const list = el('div', { class: 'choice-list' });
      for (const p of g.s.staff.slice().sort((a, c) => c[key] - a[key])) {
        list.append(el('button', { class: 'btn blue', onclick: () => { if (this.act(g.assign(p.id, kind, id))) { this.closeWindow(); if (back) back(); else this.refreshInfo(); } } }, `${p.name}（${label}${p[key]}）— ${g.jobLabel(p)}`));
      }
      b.append(list);
    }, { width: 480 });
  }

  openTraining(pid) {
    const g = this.g; const p = g.staffById(pid);
    this.openWindow(`${p.name}の研修`, '📚', (b) => {
      const cost = 30 * MAN * p.lv;
      b.append(el('div', { class: 'muted' }, `研修費：${fmtMoney(cost)}（レベルが上がると高くなります）`));
      const opts = [['drive', '🚃 運転研修', p.drive], ['service', '😊 接客研修', p.service], ['tech', '🔧 技術研修', p.tech]];
      for (const [k, n, v] of opts) b.append(el('button', { class: 'btn blue', onclick: () => { const r = g.trainStaff(pid, k); if (r.ok) { this.toast({ icon: '📈', text: `${p.name}の${n.slice(2, 4)}が${r.inc}上がりました！` }); this.sfx('fanfare'); this.refreshWindow(); } else this.act(r); } }, `${n}（いま${g.staffById(pid)[k]}）`));
      b.append(el('button', { class: 'btn gray', onclick: () => this.openStaff('list') }, '← もどる'));
    }, { width: 420 });
  }

  // ----- 研究 -----
  openResearch() {
    const g = this.g;
    this.openWindow('研究開発', '🔬', (b) => {
      const cur = g.s.research.current;
      const lab = g.s.staff.filter(p => p.job && p.job.kind === 'lab');
      const speed = 3 + lab.reduce((a, p) => a + p.tech * 0.15, 0);
      if (cur) {
        const d = RESEARCH.find(r => r.id === cur.id);
        b.append(el('div', { class: 'card active' }, el('div', { class: 'ic' }, '⚗️'),
          el('div', { class: 'main' }, el('div', { class: 'ttl' }, `研究中：${d.name}`), el('div', { class: 'bar orange' }, el('i', { style: { width: (cur.progress / d.work * 100) + '%' } })),
            el('div', { class: 'desc' }, `あと約${Math.ceil((d.work - cur.progress) / speed)}週　（研究員${lab.length}人・1週あたり${speed.toFixed(1)}進む）`))));
      } else b.append(el('div', { class: 'muted' }, `研究するテーマを選んでください。研究員${lab.length}人（1週あたり${speed.toFixed(1)}進む）`));
      b.append(el('div', { class: 'section-title' }, '研究できるもの'));
      const avail = RESEARCH.filter(r => g.researchAvailable(r));
      if (!avail.length) b.append(el('div', { class: 'muted' }, 'いまは研究できるものがありません。'));
      for (const r of avail) {
        b.append(el('div', { class: 'card' }, el('div', { class: 'ic' }, r.unlockTrain ? TRAIN_ICON[r.unlockTrain] : '📘'),
          el('div', { class: 'main' }, el('div', { class: 'ttl' }, r.name), el('div', { class: 'desc' }, r.desc), el('div', { class: 'stats' }, el('span', {}, `必要研究量 ${r.work}`), el('span', {}, `約${Math.ceil(r.work / speed)}週`))),
          el('div', { class: 'act' }, el('button', { class: 'btn', disabled: !!cur || g.s.money < r.cost, onclick: () => this.act(g.startResearch(r.id), { icon: '🔬', text: `「${r.name}」の研究を始めました` }) }, fmtMoney(r.cost)))));
      }
      const locked = RESEARCH.filter(r => !g.isResearched(r.id) && !g.researchAvailable(r));
      if (locked.length) {
        b.append(el('div', { class: 'section-title' }, 'まだ研究できないもの'));
        for (const r of locked) b.append(el('div', { class: 'card locked' }, el('div', { class: 'ic' }, '🔒'), el('div', { class: 'main' }, el('div', { class: 'ttl' }, r.name), el('div', { class: 'desc' }, '必要：' + (r.req || []).map(x => RESEARCH.find(y => y.id === x).name).join('、')))));
      }
      const done = RESEARCH.filter(r => g.isResearched(r.id));
      if (done.length) b.append(el('div', { class: 'section-title' }, '完了した研究'), el('div', { class: 'muted' }, done.map(r => '✅' + r.name).join('　')));
    }, { live: true });
  }

  // ----- 宣伝 -----
  openAds() {
    const g = this.g;
    this.openWindow('宣伝', '📣', (b) => {
      b.append(el('div', { class: 'muted' }, `宣伝をすると人気度が上がり、期間中はお客さんが増えます。いまの人気度：❤${Math.round(g.s.popularity)}`));
      for (const c of CAMPAIGNS) {
        const act = g.s.campaigns.find(x => x.id === c.id);
        b.append(el('div', { class: 'card' + (act ? ' active' : '') }, el('div', { class: 'ic' }, c.icon),
          el('div', { class: 'main' }, el('div', { class: 'ttl' }, c.name, act ? el('span', { class: 'chip' }, `実施中 あと${act.weeks}週`) : null), el('div', { class: 'desc' }, c.desc),
            el('div', { class: 'stats' }, el('span', {}, `人気度 +${c.pop}`), el('span', {}, `乗客 +${Math.round(c.mult * 100)}%（${c.weeks}週間）`))),
          el('div', { class: 'act' }, el('button', { class: 'btn', disabled: !!act || g.s.money < c.cost, onclick: () => this.act(g.runCampaign(c.id), { icon: c.icon, text: `${c.name}を実施しました！` }) }, fmtMoney(c.cost)))));
      }
    }, { live: true });
  }

  // ----- 経営 -----
  openFinance(tab = 'pl') {
    const g = this.g;
    this.openWindow('経営', '💴', (b, tb) => {
      const s = g.s;
      if (tb === 'pl') {
        const mo = s.stats.month;
        const rows = [
          ['運賃収入', mo.fare, 1], ['お店の売上', mo.facility, 1], ['その他の収入', mo.other, 1],
          ['列車の維持費', mo.trainUpkeep, -1], ['施設の維持費', mo.facilityUpkeep, -1], ['駅・線路の維持費', mo.infraUpkeep, -1],
          ['給料', mo.salary, -1], ['利息', mo.interest, -1], ['宣伝費', mo.ads, -1], ['研究費', mo.research, -1], ['建設費', mo.construction, -1], ['採用・研修', mo.other_exp, -1],
        ];
        let total = 0;
        const tbl = el('table', { class: 'fin' });
        for (const [n, v, sign] of rows) { if (!v) continue; total += v * sign; tbl.append(el('tr', {}, el('td', {}, n), el('td', { class: sign > 0 ? 'plus' : 'minus' }, (sign > 0 ? '+' : '-') + fmtMoney(v)))); }
        tbl.append(el('tr', { class: 'total' }, el('td', {}, '今月の合計（途中）'), el('td', { class: total >= 0 ? 'plus' : 'minus' }, (total >= 0 ? '+' : '') + fmtMoney(total))));
        b.append(el('div', { class: 'section-title' }, `${s.time.month}月の収支（第${s.time.week}週まで）`), tbl);
        const hist = s.stats.history.slice(-12);
        if (hist.length) {
          b.append(el('div', { class: 'section-title' }, '月ごとの利益（建設費を除く）'));
          const max = Math.max(1, ...hist.map(h => Math.abs(h.profit)));
          const chart = el('div', { class: 'chart', style: { marginBottom: '16px' } });
          const hasNeg = hist.some(h => h.profit < 0);
          for (const h of hist) {
            const ph = Math.abs(h.profit) / max * (hasNeg ? 48 : 95);
            const col = el('div', { class: 'col', title: `${h.mo}月 ${fmtMoney(h.profit)}` });
            col.style.justifyContent = hasNeg ? (h.profit >= 0 ? 'flex-end' : 'flex-start') : 'flex-end';
            if (hasNeg) { col.style.height = '50%'; col.style.position = 'relative'; if (h.profit < 0) col.style.top = '50%'; else col.style.top = '0'; }
            col.append(el('i', { style: { height: ph * (hasNeg ? 2 : 1) + '%', background: h.profit >= 0 ? 'linear-gradient(#7fe08f,#3fb35a)' : 'linear-gradient(#ff9a8c,#ef5b4c)' } }), el('span', { class: 'lbl' }, `${h.mo}月`));
            chart.append(col);
          }
          b.append(chart);
          const last = hist[hist.length - 1];
          b.append(el('div', { class: 'grid2' },
            el('div', { class: 'statbox' }, el('div', { class: 'k' }, '先月の収入'), el('div', { class: 'v plus' }, fmtMoney(last.income))),
            el('div', { class: 'statbox' }, el('div', { class: 'k' }, '先月の運営費'), el('div', { class: 'v minus' }, fmtMoney(last.running)))));
        }
      } else if (tb === 'fare') {
        b.append(el('div', { class: 'muted' }, '運賃の設定です。安くするとお客さんと人気度が増え、高くすると1人あたりの収入が増えます。'));
        FARE_LEVELS.forEach((f, i) => {
          b.append(el('div', { class: 'card' + (s.fareLevel === i ? ' active' : '') }, el('div', { class: 'ic' }, ['🙂', '😐', '💰'][i]),
            el('div', { class: 'main' }, el('div', { class: 'ttl' }, `運賃「${f.name}」`), el('div', { class: 'stats' }, el('span', {}, `運賃×${f.mult}`), el('span', {}, `お客さん×${f.demand}`), el('span', {}, `人気度${f.pop >= 0 ? '+' : ''}${f.pop}/月`))),
            el('div', { class: 'act' }, el('button', { class: 'btn' + (s.fareLevel === i ? ' gray' : ''), disabled: s.fareLevel === i, onclick: () => { s.fareLevel = i; this.sfx('click'); this.refreshWindow(); } }, s.fareLevel === i ? '設定中' : 'これにする'))));
        });
      } else if (tb === 'bank') {
        const max = g.maxLoan();
        b.append(el('div', { class: 'grid2' },
          el('div', { class: 'statbox' }, el('div', { class: 'k' }, '借入残高'), el('div', { class: 'v' }, fmtMoney(s.loan))),
          el('div', { class: 'statbox' }, el('div', { class: 'k' }, '借入限度額'), el('div', { class: 'v' }, fmtMoney(max)))));
        b.append(el('div', { class: 'muted' }, '利息は毎月 残高の0.4% です。会社が大きくなると限度額が増えます。'));
        const units = [500 * MAN, 2000 * MAN, 1 * OKU, 5 * OKU].filter(u => u <= max);
        b.append(el('div', { class: 'section-title' }, '借りる'), el('div', { class: 'btnrow' }, ...units.map(u => el('button', { class: 'btn blue', disabled: s.loan + u > max, onclick: () => this.act(g.borrow(u), { icon: '🏦', text: `${fmtMoney(u)}を借りました` }) }, fmtMoney(u)))));
        b.append(el('div', { class: 'section-title' }, '返す'), el('div', { class: 'btnrow' }, ...units.map(u => el('button', { class: 'btn', disabled: s.loan <= 0 || s.money < Math.min(u, s.loan), onclick: () => this.act(g.repay(u), { icon: '🏦', text: `返済しました` }) }, fmtMoney(u))), el('button', { class: 'btn yellow', disabled: s.loan <= 0 || s.money < s.loan, onclick: () => this.act(g.repay(s.loan), { icon: '🏦', text: '全額返済しました！' }) }, '全額')));
      } else if (tb === 'company') {
        const asset = g.assetValue();
        const sc = SCALES[s.scale], next = SCALES[s.scale + 1];
        b.append(el('div', { class: 'card active' }, el('div', { class: 'ic' }, '🏢'), el('div', { class: 'main' }, el('div', { class: 'ttl' }, s.companyName), el('div', { class: 'desc' }, sc.name),
          next ? el('div', {}, el('div', { class: 'muted' }, `次の規模「${next.name}」まで：資産 ${fmtMoney(asset)} / ${fmtMoney(next.min)}`), el('div', { class: 'bar' }, el('i', { style: { width: clamp(asset / next.min * 100, 0, 100) + '%' } }))) : el('div', { class: 'muted' }, '最高の規模です！'))));
        b.append(el('div', { class: 'grid2' },
          ...[['総資産', fmtMoney(asset)], ['資金', fmtMoney(s.money)], ['駅', `${s.stations.length}駅`], ['路線', `${s.routes.length}路線`], ['列車', `${s.trains.length}編成`], ['お店・施設', `${s.facilities.length}軒`], ['社員', `${s.staff.length}/${g.maxStaff()}人`], ['人気度', `❤${Math.round(s.popularity)}`]]
            .map(([k, v]) => el('div', { class: 'statbox' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v)))));
      }
    }, { tabs: [['pl', '収支'], ['fare', '運賃'], ['bank', '銀行'], ['company', '会社']], tab, live: true });
  }

  // ----- データ -----
  openData(tab = 'goals') {
    const g = this.g;
    this.openWindow('データ', '📖', (b, tb) => {
      const s = g.s;
      if (tb === 'goals') {
        GOALS.forEach((gl, i) => {
          const done = i < s.goalIdx, cur = i === s.goalIdx;
          if (i > s.goalIdx + 2) return;
          b.append(el('div', { class: 'card' + (done ? ' active' : cur ? '' : ' locked') }, el('div', { class: 'ic' }, done ? '✅' : cur ? '🎯' : '❔'),
            el('div', { class: 'main' }, el('div', { class: 'ttl' }, gl.text), gl.reward ? el('div', { class: 'desc' }, `ごほうび ${fmtMoney(gl.reward)}`) : null)));
        });
        if (s.goalIdx + 3 < GOALS.length) b.append(el('div', { class: 'muted', style: { textAlign: 'center' } }, `ほかにも目標が${GOALS.length - s.goalIdx - 3}個あります…`));
      } else if (tb === 'combo') {
        b.append(el('div', { class: 'muted' }, `発見したコンボ ${s.combosFound.length} / ${COMBOS.length}　同じ駅のそばに組み合わせのお店をそろえると発生します。`));
        const grid = el('div', { class: 'grid2' });
        for (const c of COMBOS) {
          const f = s.combosFound.includes(c.id);
          grid.append(el('div', { class: 'statbox' }, el('div', { class: 'v', style: { fontSize: '15px' } }, f ? '✨' + c.name : '？？？'),
            el('div', { class: 'k' }, f ? c.need.map(t => FACILITIES[t].icon + FACILITIES[t].name).join(' + ') : `お店${c.need.length}つの組み合わせ（${FACILITIES[c.need[0]].icon}…）`),
            f ? el('div', { class: 'k' }, `売上 +${Math.round(c.bonus * 100)}%　${c.desc}`) : null));
        }
        b.append(grid);
      } else if (tb === 'towns') {
        for (const t of s.towns.slice().sort((a, c) => c.pop - a.pop)) {
          const served = s.stations.some(st => Math.hypot(st.i - t.cx, st.j - t.cz) <= townRadius(t.pop) + 3);
          b.append(el('div', { class: 'card' }, el('div', { class: 'ic' }, t.pop > 9000 ? '🏙️' : t.pop > 3500 ? '🏢' : '🏘️'),
            el('div', { class: 'main' }, el('div', { class: 'ttl' }, t.name, served ? el('span', { class: 'chip' }, '🚉駅あり') : null), el('div', { class: 'stats' }, el('span', {}, `人口 ${fmtNum(t.pop)}人`))),
            el('div', { class: 'act' }, el('button', { class: 'btn small blue', onclick: () => { this.closeWindow(); this.r.flyTo(t.cx + 0.5, t.cz + 0.5); } }, '見る'))));
        }
        b.append(el('div', { class: 'section-title' }, '観光地'));
        for (const l of g.world.landmarks) b.append(el('div', { class: 'card' }, el('div', { class: 'ic' }, LANDMARKS[l.type].icon), el('div', { class: 'main' }, el('div', { class: 'ttl' }, l.name), el('div', { class: 'desc' }, LANDMARKS[l.type].desc)),
          el('div', { class: 'act' }, el('button', { class: 'btn small blue', onclick: () => { this.closeWindow(); this.r.flyTo(l.i + 1, l.j + 1); } }, '見る'))));
      } else {
        const ys = s.stats.yearHistory;
        b.append(el('div', { class: 'grid2' },
          ...[['運んだ乗客（累計）', fmtNum(s.stats.totalPassengers) + '人'], ['沿線の人口', fmtNum(g.totalPop()) + '人'], ['経過', `${s.time.year}年目`], ['研究', `${s.research.done.length}/${RESEARCH.length}`], ['コンボ', `${s.combosFound.length}/${COMBOS.length}`], ['線路', `${g.edges.size}区間`]]
            .map(([k, v]) => el('div', { class: 'statbox' }, el('div', { class: 'k' }, k), el('div', { class: 'v' }, v)))));
        if (ys.length) {
          b.append(el('div', { class: 'section-title' }, '年度ごとの成績'));
          const tbl = el('table', { class: 'fin' });
          for (const y of ys) tbl.append(el('tr', {}, el('td', {}, `${y.year}年目`), el('td', {}, `乗客${fmtNum(y.pax)}人`), el('td', { class: y.profit >= 0 ? 'plus' : 'minus' }, fmtMoney(y.profit))));
          b.append(tbl);
        }
      }
    }, { tabs: [['goals', '目標'], ['combo', 'コンボ図鑑'], ['towns', '町と観光地'], ['stats', '記録']], tab });
  }

  yearReport(rep) {
    const comment = rep.profit > 0 ? (rep.profit > 5 * OKU ? '大成功の1年でした！社長、さすがです！' : 'いい1年でした！この調子でいきましょう！') : '今年はちょっと苦しかったですね…。お店や列車を見直してみましょう。';
    this.openWindow(`${rep.year}年目の決算`, '📊', (b) => {
      const tbl = el('table', { class: 'fin' });
      const rows = [['運賃収入', rep.fare, 'plus'], ['お店の売上', rep.facility, 'plus'], ['その他の収入', rep.other, 'plus'], ['運営費', -rep.running, 'minus'], ['営業利益', rep.profit, rep.profit >= 0 ? 'plus' : 'minus'], ['建設・研究への投資', -(rep.construction + rep.research), 'minus']];
      for (const [n, v, c] of rows) tbl.append(el('tr', {}, el('td', {}, n), el('td', { class: c }, fmtMoney(v))));
      b.append(tbl);
      b.append(el('div', { class: 'grid2' },
        el('div', { class: 'statbox' }, el('div', { class: 'k' }, '運んだ乗客'), el('div', { class: 'v' }, fmtNum(rep.pax) + '人')),
        el('div', { class: 'statbox' }, el('div', { class: 'k' }, '沿線の人口'), el('div', { class: 'v' }, fmtNum(rep.pop) + '人'))));
      b.append(el('div', { class: 'card' }, el('div', { class: 'avatar', html: faceSVG({ hair: 2 }, true) }), el('div', { class: 'main' }, el('div', { class: 'ttl' }, '秘書 みどり'), el('div', { class: 'desc', style: { fontSize: '13px', color: '#4a3520' } }, comment))));
      b.append(el('button', { class: 'btn', onclick: () => this.closeWindow() }, '新しい年度へ！'));
    }, { width: 480 });
    this.sfx('fanfare');
  }

  // ----- 設定 -----
  openSettings() {
    const app = this.app;
    this.openWindow('設定', '⚙️', (b) => {
      const st = app.settings;
      const tgl = (label, cur, opts, fn) => el('div', { class: 'kv' }, el('b', {}, label), el('div', { class: 'tglrow' }, ...opts.map(([v, n]) => el('button', { class: 'btn small ' + (cur === v ? 'yellow on' : 'gray'), onclick: () => { fn(v); app.saveSettings(); this.refreshWindow(); } }, n))));
      b.append(tgl('画質', st.quality, [['high', '高'], ['mid', '中'], ['low', '低']], v => { st.quality = v; app.renderer.setQuality(v); }));
      b.append(tgl('昼と夜の変化', st.dayNight, [[true, 'あり'], [false, 'なし']], v => { st.dayNight = v; app.renderer.dayNight = v; }));
      b.append(tgl('効果音', st.sfx, [[true, 'ON'], [false, 'OFF']], v => { st.sfx = v; app.audio.sfxOn = v; }));
      b.append(tgl('BGM', st.bgm, [[true, 'ON'], [false, 'OFF']], v => { st.bgm = v; app.audio.bgmOn = v; if (v) app.audio.startBgm(); else app.audio.stopBgm(); }));
      b.append(el('div', { class: 'section-title' }, '操作方法'));
      b.append(el('div', { class: 'muted', style: { lineHeight: 1.8 } }, 'マウス：左ドラッグで移動、右ドラッグで回転、ホイールでズーム／スマホ：1本指で移動、2本指でズーム・回転／Space：一時停止、1・2・3：速度、R：駅の向き、Esc：キャンセル'));
      b.append(el('div', { class: 'section-title' }, 'セーブ'));
      b.append(el('div', { class: 'muted' }, '毎月自動でセーブされます（このブラウザに保存）。'));
      b.append(el('div', { class: 'btnrow' },
        el('button', { class: 'btn blue', onclick: () => { app.save(); this.toast({ icon: '💾', text: 'セーブしました' }); } }, '💾 いまセーブ'),
        el('button', { class: 'btn gray', onclick: () => this.confirm('タイトルにもどりますか？', 'セーブしてからタイトル画面にもどります。', () => { app.save(); app.toTitle(); }) }, '🏠 タイトルへ'),
        el('button', { class: 'btn red', onclick: () => this.confirm('セーブデータを消しますか？', '<b>元にもどせません。</b>タイトル画面にもどります。', () => { app.deleteSave(); app.toTitle(); }) }, '🗑️ データを消す')));
    }, { width: 520 });
  }
}

// 色文字列 → 数値
function THREE_COLOR(hex) { return parseInt(hex.replace('#', ''), 16); }
