// 効果音とBGM（WebAudioで合成）
export class Audio {
  constructor() {
    this.ctx = null; this.sfxOn = true; this.bgmOn = true; this.lastCoin = 0;
    this.bgmTimer = null;
  }
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
      this.bgmGain = this.ctx.createGain(); this.bgmGain.gain.value = 0.16; this.bgmGain.connect(this.master);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  tone(freq, start, dur, type = 'sine', vol = 0.3, dest, slide) {
    const c = this.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, start);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(dest || this.master);
    o.start(start); o.stop(start + dur + 0.05);
  }
  noise(start, dur, vol = 0.2) {
    const c = this.ctx; if (!c) return;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource(); s.buffer = buf;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.master); s.start(start);
  }
  play(name) {
    if (!this.sfxOn || !this.ensure()) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'click': this.tone(880, t, 0.06, 'triangle', 0.15); break;
      case 'open': this.tone(660, t, 0.07, 'triangle', 0.14); this.tone(990, t + 0.05, 0.08, 'triangle', 0.12); break;
      case 'close': this.tone(700, t, 0.06, 'triangle', 0.1, null, 500); break;
      case 'build': this.noise(t, 0.18, 0.25); this.tone(523, t + 0.08, 0.1, 'square', 0.08); this.tone(784, t + 0.16, 0.14, 'square', 0.08); break;
      case 'remove': this.noise(t, 0.25, 0.22); this.tone(300, t, 0.2, 'sawtooth', 0.06, null, 120); break;
      case 'coin': {
        if (t - this.lastCoin < 0.09) return; this.lastCoin = t;
        this.tone(1318, t, 0.07, 'square', 0.06); this.tone(1760, t + 0.06, 0.16, 'square', 0.06); break;
      }
      case 'error': this.tone(220, t, 0.12, 'square', 0.1); this.tone(180, t + 0.1, 0.16, 'square', 0.1); break;
      case 'whistle': this.tone(1046, t, 0.32, 'sine', 0.16); this.tone(1318, t, 0.32, 'sine', 0.1); this.tone(1046, t + 0.36, 0.5, 'sine', 0.14); this.tone(1318, t + 0.36, 0.5, 'sine', 0.09); break;
      case 'fanfare': {
        const n = [523, 659, 784, 1046];
        n.forEach((f, i) => this.tone(f, t + i * 0.09, 0.22, 'square', 0.07));
        this.tone(1046, t + 0.36, 0.5, 'triangle', 0.14); this.tone(1318, t + 0.36, 0.5, 'triangle', 0.1);
        break;
      }
      case 'popup': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, t + i * 0.07, 0.3, 'triangle', 0.12)); break;
    }
  }
  // やさしいオルゴール風BGM
  startBgm() {
    if (!this.bgmOn || !this.ensure() || this.bgmTimer) return;
    const prog = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [0, 4, 7], [-3, 0, 4], [5, 9, 12], [2, 5, 9], [7, 11, 14]];
    const scale = [0, 2, 4, 7, 9, 12, 14, 16];
    const base = 392; // G4
    const hz = s => base * Math.pow(2, s / 12);
    let bar = 0;
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const melody = [];
    for (let b = 0; b < 8; b++) { const row = []; for (let k = 0; k < 8; k++) row.push(rnd() < 0.62 ? scale[Math.floor(rnd() * scale.length)] : null); melody.push(row); }
    const beat = 0.3;
    const schedule = () => {
      if (!this.bgmOn) return;
      const t0 = this.ctx.currentTime + 0.05;
      const ch = prog[bar % prog.length];
      this.tone(hz(ch[0] - 12), t0, beat * 7.5, 'sine', 0.22, this.bgmGain);
      for (let k = 0; k < 8; k++) {
        const ct = ch[k % 3] + (k >= 4 ? 12 : 0);
        this.tone(hz(ct - 12), t0 + k * beat, beat * 1.6, 'triangle', 0.08, this.bgmGain);
        const m = melody[bar % melody.length][k];
        if (m !== null) this.tone(hz(m + 12), t0 + k * beat, beat * 2.2, 'sine', 0.16, this.bgmGain);
      }
      bar++;
    };
    schedule();
    this.bgmTimer = setInterval(schedule, beat * 8 * 1000);
  }
  stopBgm() { clearInterval(this.bgmTimer); this.bgmTimer = null; }
}
