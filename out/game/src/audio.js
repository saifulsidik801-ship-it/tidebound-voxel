// audio.js — the island's voice, synthesised with WebAudio and nothing else: a surf bed that swells
// with the tide, a horn when the sea turns, clicks for breaking and placing blocks, chimes for
// sunstones and shells, and a plunging chord when the water wins. No files, no network.
export class IslandAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.seaGain = null;
    this.ready = false;
    this.muted = false;
    this.lastStep = 0;
  }

  /** Browsers want a gesture before sound; the first click or key press calls this. */
  unlock() {
    if (this.ready) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx();
    } catch (err) {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(this.ctx.destination);
    this.startSea();
    this.ready = true;
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  get now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** A looping noise bed through a lowpass, with two slow LFOs so it breathes like surf. */
  startSea() {
    const ctx = this.ctx;
    const seconds = 3;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 620;
    low.Q.value = 0.6;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 380;
    band.Q.value = 0.5;
    this.seaGain = ctx.createGain();
    this.seaGain.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain);
    lfoGain.connect(this.seaGain.gain);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.047;
    const lfo2Gain = ctx.createGain();
    lfo2Gain.gain.value = 180;
    lfo2.connect(lfo2Gain);
    lfo2Gain.connect(low.frequency);
    src.connect(low);
    low.connect(band);
    band.connect(this.seaGain);
    this.seaGain.connect(this.master);
    src.start();
    lfo.start();
    lfo2.start();
  }

  /** The surf gets louder and sharper as the water climbs. */
  setSea(level01, danger) {
    if (!this.ready || !this.seaGain) return;
    const target = 0.14 + level01 * 0.2 + danger * 0.1;
    this.seaGain.gain.setTargetAtTime(this.muted ? 0 : target, this.now, 0.6);
  }

  /** A short filtered noise burst: the sound of sand giving way. */
  burst(duration, freq, gain, type = 'lowpass') {
    if (!this.ready) return;
    const ctx = this.ctx;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.value = gain;
    g.gain.exponentialRampToValueAtTime(0.0008, this.now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start();
    src.stop(this.now + duration + 0.02);
  }

  /** One pitched note with a soft attack and a plucked decay. */
  tone(freq, when, duration, gain = 0.16, type = 'triangle') {
    if (!this.ready) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    const t = this.now + when;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  /** Breaking a block: a gritty knock, lower for rock, hollow for planks. */
  breakBlock(id) {
    this.burst(0.16, 900, 0.28);
    this.tone(150, 0, 0.12, 0.1, 'sawtooth');
    if (id === 3) this.burst(0.22, 300, 0.22);
  }

  place(id) {
    this.burst(0.08, 1400, 0.18, 'bandpass');
    this.tone(320, 0, 0.1, 0.1);
  }

  /** A sunstone chest: bright ascending arpeggio plus a shimmer. */
  chest() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, i * 0.075, 0.5, 0.14, 'triangle'));
    this.tone(1567.98, 0.3, 0.7, 0.05, 'sine');
    this.burst(0.3, 4200, 0.06, 'highpass');
  }

  shell() {
    this.tone(880, 0, 0.16, 0.09, 'sine');
    this.tone(1174.66, 0.06, 0.22, 0.06, 'sine');
  }

  /** The flood horn: two low notes, the second a little sour. */
  warn() {
    this.tone(196, 0, 0.55, 0.2, 'sawtooth');
    this.tone(174.61, 0.28, 0.8, 0.16, 'sawtooth');
    this.burst(0.7, 500, 0.1);
  }

  /** Low-water relief: a soft rising pair. */
  calm() {
    this.tone(392, 0, 0.5, 0.09, 'sine');
    this.tone(587.33, 0.12, 0.7, 0.07, 'sine');
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => this.tone(f, i * 0.12, 1.1, 0.13, 'triangle'));
    this.tone(261.63, 0, 2.2, 0.08, 'sine');
  }

  lose() {
    const notes = [392, 329.63, 261.63, 196];
    notes.forEach((f, i) => this.tone(f, i * 0.2, 1.0, 0.15, 'sawtooth'));
    this.burst(1.2, 380, 0.2);
  }

  /** Footsteps in sand, kept sparse so it never turns into a drum. */
  step(now) {
    if (now - this.lastStep < 0.33) return;
    this.lastStep = now;
    this.burst(0.09, 700, 0.07);
  }

  /** A pulse under the water when the air runs low. */
  gasp() {
    this.tone(110, 0, 0.5, 0.18, 'sine');
    this.burst(0.4, 280, 0.1);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.85, this.now, 0.1);
  }
}
