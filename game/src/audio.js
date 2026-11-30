/* audio.js — TIDEBOUND sound effects, WebAudio oscillators only (no files).
   Classic script: exposes global AudioFX. Every sound is a no-op until init(). */

(function (global) {
  'use strict';

  function AudioFX() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.volume = 0.45;
    this._bindMuteKey();
  }

  // create the context on the first user gesture; safe to call repeatedly
  AudioFX.prototype.init = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && this.ctx.resume) this.ctx.resume();
      return this;
    }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return this;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    return this;
  };
  AudioFX.prototype.resume = function () { return this.init(); };

  // short oscillator with quick attack and exponential decay (no clicks)
  AudioFX.prototype._tone = function (freq, dur, type, vol, endFreq, delay) {
    if (!this.ctx || this.muted) return;
    var t0 = this.ctx.currentTime + (delay || 0);
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  };

  // ---- sound effects ------------------------------------------------------
  AudioFX.prototype.mine = function () {
    this._tone(170, 0.12, 'square', 0.22, 75);
    this._tone(95, 0.08, 'triangle', 0.16, 60);
  };
  AudioFX.prototype.place = function () {
    this._tone(720, 0.055, 'triangle', 0.14, 470);
  };
  AudioFX.prototype.pickup = function () {
    this._tone(880, 0.12, 'sine', 0.18);
    this._tone(1320, 0.16, 'sine', 0.16, 1400, 0.085);
  };
  AudioFX.prototype.splash = function () {
    this._tone(950, 0.34, 'sawtooth', 0.13, 160);
    this._tone(620, 0.26, 'sine', 0.1, 210, 0.03);
  };
  AudioFX.prototype.win = function () {
    var notes = [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) this._tone(notes[i], 0.2, 'triangle', 0.18, null, i * 0.13);
  };
  AudioFX.prototype.lose = function () {
    var notes = [392, 329.63, 261.63];
    for (var i = 0; i < notes.length; i++) this._tone(notes[i], 0.38, 'sine', 0.16, null, i * 0.3);
  };
  AudioFX.prototype.step = function () {
    this._tone(210, 0.035, 'triangle', 0.045, 150);
  };
  AudioFX.prototype.tideWarn = function () {
    this._tone(146.83, 0.6, 'sine', 0.13, 130);
    this._tone(110, 0.7, 'sine', 0.09, 100, 0.28);
  };

  // ---- mute ---------------------------------------------------------------
  AudioFX.prototype.setMuted = function (b) {
    this.muted = !!b;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    return this;
  };
  AudioFX.prototype.toggleMute = function () {
    this.setMuted(!this.muted);
    return this.muted;
  };
  AudioFX.prototype.isMuted = function () { return this.muted; };

  AudioFX.prototype._bindMuteKey = function () {
    var self = this;
    if (typeof document === 'undefined' || !document.addEventListener) return;
    document.addEventListener('keydown', function (e) {
      if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') self.toggleMute();
    });
  };

  global.AudioFX = AudioFX;
  if (typeof module !== 'undefined' && module.exports) module.exports = AudioFX;
})(typeof window !== 'undefined' ? window : this);
