type Sfx = 'click' | 'place' | 'remove' | 'research' | 'warn' | 'impact' | 'good' | 'error' | 'launch';

class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private broomGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = localStorage.getItem('staubwerk.muted') === '1' || new URLSearchParams(location.search).has('mute');
  private lastPlay = new Map<Sfx, number>();

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let n = 0; n < len; ++n) {
      data[n] = Math.random() * 2 - 1;
    }
    this.startAmbient();
    this.startBroom();
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem('staubwerk.muted', m ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
    }
  }

  private startAmbient() {
    const ctx = this.ctx;
    if (!ctx || !this.master) {
      return;
    }
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    for (const f of [55, 82.4, 110.3]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + Math.random() * 0.05;
      const lg = ctx.createGain();
      lg.gain.value = 1.5;
      lfo.connect(lg);
      lg.connect(o.detune);
      o.connect(filter);
      o.start();
      lfo.start();
    }
    filter.connect(g);
    g.connect(this.master);
  }

  private startBroom() {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) {
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 0.6;
    this.broomGain = ctx.createGain();
    this.broomGain.gain.value = 0;
    src.connect(bp);
    bp.connect(this.broomGain);
    this.broomGain.connect(this.master);
    src.start();
  }

  broom(active: boolean, intensity = 1) {
    if (!this.ctx || !this.broomGain) {
      return;
    }
    this.broomGain.gain.setTargetAtTime(active ? 0.12 * intensity : 0, this.ctx.currentTime, 0.04);
  }

  play(sfx: Sfx) {
    if (this.muted) {
      return;
    }
    this.ensure();
    const ctx = this.ctx;
    const out = this.master;
    if (!ctx || !out) {
      return;
    }
    const now = ctx.currentTime;
    const last = this.lastPlay.get(sfx) ?? 0;
    if (now - last < 0.05) {
      return;
    }
    this.lastPlay.set(sfx, now);
    const tone = (freq: number, start: number, dur: number, type: OscillatorType, vol: number, slide?: number) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, now + start);
      if (slide) {
        o.frequency.exponentialRampToValueAtTime(slide, now + start + dur);
      }
      g.gain.setValueAtTime(0, now + start);
      g.gain.linearRampToValueAtTime(vol, now + start + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      o.connect(g);
      g.connect(out);
      o.start(now + start);
      o.stop(now + start + dur + 0.05);
    };
    const burst = (dur: number, freq: number, vol: number) => {
      if (!this.noise) {
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq, now);
      f.frequency.exponentialRampToValueAtTime(60, now + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f);
      f.connect(g);
      g.connect(out);
      src.start(now);
      src.stop(now + dur);
    };
    switch (sfx) {
      case 'click':
        tone(1200, 0, 0.04, 'square', 0.04);
        break;
      case 'place':
        tone(180, 0, 0.12, 'triangle', 0.25, 90);
        burst(0.12, 1800, 0.12);
        break;
      case 'remove':
        tone(140, 0, 0.15, 'triangle', 0.2, 280);
        break;
      case 'research':
        [523, 659, 784, 1047].forEach((f, n) => tone(f, n * 0.09, 0.5, 'sine', 0.12));
        break;
      case 'good':
        tone(660, 0, 0.18, 'sine', 0.12);
        tone(990, 0.08, 0.25, 'sine', 0.1);
        break;
      case 'warn':
        tone(440, 0, 0.15, 'square', 0.06);
        tone(440, 0.22, 0.15, 'square', 0.06);
        break;
      case 'error':
        tone(160, 0, 0.12, 'square', 0.06, 120);
        break;
      case 'impact':
        burst(1.2, 900, 0.5);
        tone(60, 0, 0.8, 'sine', 0.4, 30);
        break;
      case 'launch':
        burst(2.5, 600, 0.3);
        break;
    }
  }
}

export const audio = new Audio();
