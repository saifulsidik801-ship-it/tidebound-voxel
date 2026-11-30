/* tide.js — TIDEBOUND tide clock.
   A 90-second low -> rising -> high -> falling loop driving the water plane.
   Classic script: exposes global Tide. */

(function (global) {
  'use strict';

  // phase boundaries as fractions of one cycle
  var BOUNDS = [0, 0.10, 0.40, 0.60, 0.90];
  var LABELS = { low: 'Low tide', rising: 'Rising tide', high: 'High tide', falling: 'Falling tide' };
  var SNAP = { low: 0, rising: 0.25, high: 0.5, falling: 0.75 };

  function Tide(config) {
    config = config || {};
    var cycle = Number(config.cycleSeconds);
    this.cycle = (isFinite(cycle) && cycle > 0) ? cycle : 90;
    this.elapsed = 0;
    this.cyclesCompleted = 0;
    this.level = 0;
    this.phase = 'low';
    this.update(0);
  }

  // phase window for a given elapsed time
  Tide.prototype._phaseFor = function (e) {
    var f = e / this.cycle;
    if (f < 0.10 || f >= 0.90) return 'low';
    if (f < 0.40) return 'rising';
    if (f < 0.60) return 'high';
    return 'falling';
  };

  // advance the clock; level follows a cosine so the water eases in and out
  Tide.prototype.update = function (dt) {
    dt = Number(dt);
    if (!isFinite(dt) || dt < 0) dt = 0;
    this.elapsed += dt;
    while (this.elapsed >= this.cycle) {
      this.elapsed -= this.cycle;
      this.cyclesCompleted++;
    }
    var a = 2 * Math.PI * this.elapsed / this.cycle;
    this.level = 0.5 - 0.5 * Math.cos(a);   // 0 = low water, 1 = high water
    this.phase = this._phaseFor(this.elapsed);
    return this;
  };

  // force a phase for staging/debugging; snaps elapsed to that point in the cycle
  Tide.prototype.setPhase = function (name) {
    if (!Object.prototype.hasOwnProperty.call(SNAP, name)) {
      throw new Error('Tide.setPhase: unknown phase "' + name + '"');
    }
    this.elapsed = SNAP[name] * this.cycle;
    this.update(0);
    return this;
  };

  // seconds until the next phase window begins
  Tide.prototype.secondsToChange = function () {
    var e = this.elapsed, c = this.cycle;
    for (var i = 0; i < BOUNDS.length; i++) {
      var at = BOUNDS[i] * c;
      if (at > e + 1e-6) return at - e;
    }
    return c - e;
  };

  Tide.prototype.phaseLabel = function () {
    return LABELS[this.phase] || this.phase;
  };

  // world-space water plane height between the low and high marks
  Tide.prototype.waterY = function (lowY, highY) {
    return lowY + (highY - lowY) * this.level;
  };

  global.Tide = Tide;

  if (typeof module !== 'undefined' && module.exports) module.exports = Tide;
})(typeof window !== 'undefined' ? window : this);
