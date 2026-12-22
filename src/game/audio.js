import { clamp } from './noise.js';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.75;
    this.ready = false;
    this.underwater = true;
    this.depth = 0;
    this.danger = 0;
    this.speed = 0;
    this.inVehicle = false;
    this.musicTimer = 0;
    this.chordIndex = 0;
    this.breathTimer = 2.2;
    this.heartTimer = 0;
    this.sonarTimer = 0;
  }

  init() {
    if (this.ready) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(comp);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);

      this.ambFilter = ctx.createBiquadFilter();
      this.ambFilter.type = 'lowpass';
      this.ambFilter.frequency.value = 600;
      this.ambFilter.Q.value = 0.7;
      this.ambGain = ctx.createGain();
      this.ambGain.gain.value = 0.28;
      this.ambFilter.connect(this.ambGain);
      this.ambGain.connect(this.master);

      const noiseBuf = this.makeNoise(4);
      this.noiseBuffer = noiseBuf;
      const amb = ctx.createBufferSource();
      amb.buffer = noiseBuf;
      amb.loop = true;
      amb.connect(this.ambFilter);
      amb.start();

      this.musicFilter = ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 900;
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0.12;
      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.master);

      // Continuous engine drone
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 220;
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(engFilter);
      engFilter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();

      // Scanner hum
      this.scanOsc = ctx.createOscillator();
      this.scanOsc.type = 'sine';
      this.scanOsc.frequency.value = 420;
      this.scanGain = ctx.createGain();
      this.scanGain.gain.value = 0;
      this.scanOsc.connect(this.scanGain);
      this.scanGain.connect(this.master);
      this.scanOsc.start();

      this.ready = true;
      this.startPad();
    } catch (e) {
      console.warn('Audio unavailable', e);
    }
  }

  makeNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buf;
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  tone(freq, dur = 0.2, type = 'sine', vol = 0.2, endFreq = null, delay = 0, bus = null) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = ctxGain(this.ctx);
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(bus || this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noiseBurst(dur = 0.25, freq = 900, vol = 0.25, q = 1.2, delay = 0) {
    if (!this.ready || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.4), t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  click() { this.tone(920, 0.06, 'sine', 0.1, 1400); }
  open() { this.tone(480, 0.16, 'sine', 0.1, 920); this.tone(960, 0.22, 'triangle', 0.07, 1320, 0.08); }
  close() { this.tone(820, 0.14, 'sine', 0.09, 420); }
  pickup() {
    this.tone(660, 0.12, 'sine', 0.15, 990);
    this.tone(990, 0.18, 'triangle', 0.11, 1320, 0.06);
  }
  craft() {
    [440, 554, 659, 880].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.12, f * 1.02, i * 0.09));
    this.noiseBurst(0.7, 1800, 0.12, 2.5);
    this.tone(120, 0.6, 'sawtooth', 0.07, 340);
  }
  build() {
    this.noiseBurst(0.55, 700, 0.2, 2);
    this.tone(180, 0.5, 'sawtooth', 0.1, 520);
    this.tone(720, 0.25, 'sine', 0.12, 1080, 0.35);
  }
  knife() { this.noiseBurst(0.16, 2400, 0.25, 1.8); this.tone(340, 0.12, 'triangle', 0.08, 140); }
  breakRock() { this.noiseBurst(0.42, 420, 0.34, 0.9); this.tone(90, 0.25, 'sine', 0.22, 40); }
  eat() { this.noiseBurst(0.2, 700, 0.15, 2); this.tone(380, 0.15, 'sine', 0.1, 520, 0.08); }
  drink() { this.noiseBurst(0.3, 1100, 0.14, 3); this.tone(520, 0.1, 'sine', 0.08, 740, 0.12); }
  heal() { this.tone(520, 0.3, 'sine', 0.14, 780); this.tone(780, 0.4, 'sine', 0.1, 1040, 0.18); }
  scanTick() { this.tone(820 + Math.random() * 200, 0.08, 'sine', 0.055); }
  scanDone() { [740, 988, 1244, 1480].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.12, null, i * 0.08)); }
  sonar() {
    this.tone(1240, 0.9, 'sine', 0.11, 1180);
    this.tone(1240, 0.7, 'sine', 0.04, 1180, 0.28);
  }
  hurt() { this.noiseBurst(0.3, 260, 0.38, 0.8); this.tone(110, 0.3, 'sawtooth', 0.18, 48); }
  alarm() { this.tone(660, 0.2, 'square', 0.06, 620); this.tone(520, 0.24, 'square', 0.06, 490, 0.24); }
  radio() {
    this.noiseBurst(0.18, 1600, 0.07, 2);
    this.tone(880, 0.09, 'sine', 0.09, null, 0.05);
    this.tone(1175, 0.09, 'sine', 0.09, null, 0.16);
  }
  bubble() { this.noiseBurst(0.22, 800 + Math.random() * 500, 0.07, 4); }
  splash() { this.noiseBurst(0.55, 600, 0.28, 0.7); }

  roar(deep = false) {
    if (!this.ready) return;
    const base = deep ? 52 : 88;
    this.tone(base, 2.4, 'sawtooth', 0.22, base * 0.55);
    this.tone(base * 1.5, 2.1, 'triangle', 0.15, base * 0.8, 0.1);
    this.noiseBurst(2.2, deep ? 220 : 380, 0.24, 2.5);
  }

  whaleCall() {
    this.tone(180, 3.4, 'sine', 0.11, 410);
    this.tone(270, 2.8, 'triangle', 0.05, 360, 0.8);
  }

  explosion() {
    this.noiseBurst(2.4, 120, 0.5, 0.5);
    this.tone(55, 1.8, 'sine', 0.35, 24);
  }

  startPad() {
    if (!this.ready) return;
    this.padOsc = [];
    const freqs = [110, 164.81, 220];
    freqs.forEach((f, i) => {
      const o = this.ctx.createOscillator();
      o.type = i === 1 ? 'triangle' : 'sine';
      o.frequency.value = f;
      o.detune.value = (i - 1) * 7;
      const g = this.ctx.createGain();
      g.gain.value = 0.28;
      o.connect(g);
      g.connect(this.musicFilter);
      o.start();
      this.padOsc.push(o);
    });
  }

  update(dt, state) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.underwater = state.underwater;
    this.ambFilter.frequency.setTargetAtTime(state.underwater ? Math.max(180, 780 - state.depth * 1.6) : 2200, now, 0.4);
    this.ambGain.gain.setTargetAtTime(state.paused ? 0.06 : state.underwater ? 0.3 : 0.2, now, 0.4);
    this.musicFilter.frequency.setTargetAtTime(state.underwater ? Math.max(320, 1300 - state.depth * 2.5) : 1800, now, 0.8);

    this.musicTimer -= dt;
    if (this.musicTimer <= 0 && !state.paused) {
      this.musicTimer = 7.5 + Math.random() * 4;
      const chords = [
        [110, 164.81, 220],
        [98, 146.83, 196],
        [130.81, 196, 246.94],
        [87.31, 130.81, 174.61],
      ];
      const chord = chords[this.chordIndex % chords.length];
      this.chordIndex++;
      this.padOsc.forEach((o, i) => o.frequency.setTargetAtTime(chord[i] * (state.danger > 0.5 ? 0.89 : 1), now, 2.4));
    }

    const targetEng = state.inVehicle && !state.paused ? clamp(0.03 + state.speed * 0.004, 0.03, 0.14) : 0;
    this.engineGain.gain.setTargetAtTime(targetEng, now, 0.15);
    this.engineOsc.frequency.setTargetAtTime(48 + state.speed * 3.2, now, 0.12);
    this.scanGain.gain.setTargetAtTime(state.scanning ? 0.055 : 0, now, 0.05);
    if (state.scanning) this.scanOsc.frequency.setTargetAtTime(420 + state.scanProgress * 900, now, 0.05);

    if (state.underwater && !state.paused && state.depth > 1) {
      this.breathTimer -= dt;
      if (this.breathTimer <= 0) {
        this.breathTimer = state.oxygen / Math.max(1, state.maxOxygen) < 0.3 ? 1.5 : 3.4;
        this.noiseBurst(0.65, 620, 0.06, 1.4); // inhale regulator hiss
        this.noiseBurst(0.9, 420, 0.05, 1.2, 0.8); // exhale
        if (state.onBreath) state.onBreath();
      }
    }
    if (state.lowO2 && !state.paused) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.heartTimer = 0.78;
        this.tone(52, 0.16, 'sine', 0.22, 36);
        this.tone(48, 0.14, 'sine', 0.16, 32, 0.22);
      }
    }
  }
}

function ctxGain(ctx) { return ctx.createGain(); }
