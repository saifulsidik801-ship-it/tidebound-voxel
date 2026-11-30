/* hud.js — TIDEBOUND on-screen interface.
   Builds its own DOM (inline styles only). Classic script: exposes global HUD. */

(function (global) {
  'use strict';

  var TEAL = '#6ff2e2';
  var GOLD = '#f2c75c';
  var PANEL = {
    background: 'rgba(7,22,31,.78)',
    border: '1px solid rgba(95,224,208,.22)',
    borderRadius: '14px',
    boxShadow: '0 10px 30px rgba(0,0,0,.35)',
    backdropFilter: 'blur(8px)'
  };
  var BLOCK_COLORS = {
    1: '#e2cf8f', 2: '#6cab48', 3: '#8f8d85', 4: '#7a5431', 5: '#c39a61',
    6: '#e07c7c', 7: '#f0d9c8', 8: '#d9a93c', 9: '#ffd27a', 10: '#3d9db5', 11: '#4c9a4c'
  };
  var PHASE_LABELS = { low: 'Low tide', rising: 'Rising tide', high: 'High tide', falling: 'Falling tide' };

  function style(node, css) { for (var k in css) node.style[k] = css[k]; return node; }
  function el(tag, css, text, parent) {
    var node = document.createElement(tag);
    if (css) style(node, css);
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  function panel(css) {
    var merged = {};
    for (var k in PANEL) merged[k] = PANEL[k];
    for (var j in css) merged[j] = css[j];
    return merged;
  }
  function barTrack(parent, color) {
    var track = el('div', { width: '100%', height: '10px', borderRadius: '6px',
      background: 'rgba(255,255,255,.14)', overflow: 'hidden' }, undefined, parent);
    return el('div', { width: '0%', height: '100%', borderRadius: '6px',
      background: color, transition: 'width .15s linear, background .3s linear' }, undefined, track);
  }
  function pretty(name) {
    if (!name) return '';
    return PHASE_LABELS[name] || name.charAt(0).toUpperCase() + name.slice(1);
  }
  function button(label, onClick) {
    var b = el('button', {
      marginTop: '22px', padding: '13px 38px', fontFamily: 'inherit', fontSize: '17px',
      fontWeight: '700', letterSpacing: '.09em', textTransform: 'uppercase', color: '#04212a',
      background: 'linear-gradient(180deg,#9df6ea,#42c9c1)', border: 'none', borderRadius: '999px',
      cursor: 'pointer', boxShadow: '0 8px 24px rgba(66,201,193,.35)'
    }, label);
    b.addEventListener('mouseenter', function () { b.style.filter = 'brightness(1.08)'; });
    b.addEventListener('mouseleave', function () { b.style.filter = 'none'; });
    b.addEventListener('click', onClick);
    return b;
  }

  function HUD(parent) {
    this.parent = parent || document.body;
    this.onStart = null;
    this._buildRoot();
    this._buildTopBar();
    this._buildVitals();
    this._buildHotbar();
    this._buildCrosshair();
    this._buildToasts();
    this._buildOverlays();
  }

  HUD.prototype._buildRoot = function () {
    this.root = el('div', {
      position: 'fixed', inset: '0', zIndex: '10', pointerEvents: 'none',
      fontFamily: 'ui-sans-serif, system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      color: '#eef7f5', userSelect: 'none', WebkitUserSelect: 'none'
    }, undefined, this.parent);
  };

  // ---- top bar: tide gauge, phase, countdown, sunstones -------------------
  HUD.prototype._buildTopBar = function () {
    var wrap = el('div', panel({ position: 'fixed', top: '14px', left: '50%',
      transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: '20px',
      padding: '10px 18px', zIndex: '12', whiteSpace: 'nowrap' }), undefined, this.root);

    var tideBox = el('div', { display: 'flex', flexDirection: 'column', gap: '5px' }, undefined, wrap);
    var tideRow = el('div', { display: 'flex', alignItems: 'baseline', gap: '8px' }, undefined, tideBox);
    el('span', { fontSize: '10px', letterSpacing: '.16em', textTransform: 'uppercase',
      color: 'rgba(214,242,238,.62)' }, 'Tide', tideRow);
    this.phaseEl = el('span', { fontSize: '13px', fontWeight: '700', color: TEAL }, 'Low tide', tideRow);
    this.countdownEl = el('span', { fontSize: '12px', color: 'rgba(238,247,245,.7)' }, '9s', tideRow);

    var gauge = el('div', { position: 'relative', width: '210px', height: '12px',
      borderRadius: '7px', background: 'rgba(255,255,255,.12)',
      boxShadow: 'inset 0 1px 3px rgba(0,0,0,.45)' }, undefined, tideBox);
    this.gaugeFill = el('div', { width: '0%', height: '100%', borderRadius: '7px',
      background: 'linear-gradient(90deg,#1d6f8f,#54d6e6)',
      transition: 'width .25s linear' }, undefined, gauge);
    this.gaugeMarker = el('div', { position: 'absolute', top: '-3px', left: '-6px',
      width: '12px', height: '12px', borderRadius: '50%', background: '#c8fbff',
      border: '2px solid rgba(8,32,42,.9)', boxShadow: '0 0 10px rgba(120,240,255,.8)',
      transition: 'left .25s linear' }, undefined, gauge);

    el('div', { width: '1px', height: '30px', background: 'rgba(255,255,255,.12)' }, undefined, wrap);

    var sunRow = el('div', { display: 'flex', alignItems: 'center', gap: '8px' }, undefined, wrap);
    el('span', { width: '13px', height: '13px', transform: 'rotate(45deg)', borderRadius: '2px',
      background: 'linear-gradient(135deg,#ffe89a,#dfa92f)', border: '1px solid #b8862c',
      boxShadow: '0 0 8px rgba(242,199,92,.5)', display: 'inline-block' }, undefined, sunRow);
    el('span', { fontSize: '11px', letterSpacing: '.12em', textTransform: 'uppercase',
      color: 'rgba(214,242,238,.68)' }, 'Sunstone', sunRow);
    this.sunstoneEl = el('span', { fontSize: '15px', fontWeight: '800', color: GOLD }, '0/12', sunRow);

    this.objectiveEl = el('div', { position: 'fixed', top: '82px', left: '50%',
      transform: 'translateX(-50%)', fontSize: '12.5px', letterSpacing: '.05em',
      color: 'rgba(226,246,243,.82)', textShadow: '0 2px 8px rgba(0,0,0,.7)',
      zIndex: '11', textAlign: 'center', maxWidth: '86vw' },
      'Collect 12 sunstones before the tide takes you', this.root);
  };

  // ---- health + oxygen ----------------------------------------------------
  HUD.prototype._buildVitals = function () {
    var wrap = el('div', panel({ position: 'fixed', left: '20px', bottom: '92px',
      width: '228px', padding: '10px 12px', display: 'flex', flexDirection: 'column',
      gap: '8px', zIndex: '12' }), undefined, this.root);

    var hp = el('div', { display: 'flex', justifyContent: 'space-between',
      fontSize: '10px', letterSpacing: '.14em', textTransform: 'uppercase',
      color: 'rgba(214,242,238,.66)' }, undefined, wrap);
    el('span', {}, 'Health', hp);
    this.healthValue = el('span', { color: '#ffb3a7' }, '100', hp);
    this.healthFill = barTrack(wrap, '#59c46a');

    this.oxygenRow = el('div', { display: 'flex', flexDirection: 'column', gap: '5px',
      opacity: '0.38', transition: 'opacity .35s ease' }, undefined, wrap);
    var ox = el('div', { display: 'flex', justifyContent: 'space-between',
      fontSize: '10px', letterSpacing: '.14em', textTransform: 'uppercase',
      color: 'rgba(214,242,238,.66)' }, undefined, this.oxygenRow);
    el('span', {}, 'Oxygen', ox);
    this.oxygenValue = el('span', { color: '#9be6ff' }, '100', ox);
    this.oxygenFill = barTrack(this.oxygenRow, 'linear-gradient(90deg,#2f8fd6,#7fe6ff)');
  };

  // ---- hotbar -------------------------------------------------------------
  HUD.prototype._buildHotbar = function () {
    var wrap = el('div', { position: 'fixed', left: '50%', bottom: '18px',
      transform: 'translateX(-50%)', display: 'flex', gap: '6px', zIndex: '12' }, undefined, this.root);
    this.hotbarSlots = [];
    for (var i = 0; i < 9; i++) {
      var box = el('div', {
        position: 'relative', width: '52px', height: '52px', borderRadius: '10px',
        background: 'rgba(9,28,38,.72)', border: '2px solid rgba(255,255,255,.10)',
        boxShadow: 'none', transition: 'transform .12s ease, border-color .12s ease, box-shadow .12s ease',
        display: 'flex', alignItems: 'center', justifyContent: 'center'
      }, undefined, wrap);
      el('span', { position: 'absolute', top: '3px', left: '5px', fontSize: '9px',
        color: 'rgba(214,242,238,.5)' }, String(i + 1), box);
      var swatch = el('span', { width: '22px', height: '22px', borderRadius: '4px',
        background: 'rgba(255,255,255,.06)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.25)' }, undefined, box);
      var count = el('span', { position: 'absolute', right: '5px', bottom: '2px', fontSize: '11px',
        fontWeight: '700', color: '#f4fbf9', textShadow: '0 1px 3px rgba(0,0,0,.8)' }, '', box);
      this.hotbarSlots.push({ box: box, swatch: swatch, count: count });
    }
  };

  // ---- crosshair ----------------------------------------------------------
  HUD.prototype._buildCrosshair = function () {
    var cross = el('div', { position: 'fixed', left: '50%', top: '50%', width: '22px', height: '22px',
      transform: 'translate(-50%,-50%)', zIndex: '11', pointerEvents: 'none' }, undefined, this.root);
    el('div', { position: 'absolute', left: '2px', top: '10px', width: '18px', height: '2px', background: 'rgba(255,255,255,.88)', boxShadow: '0 0 4px rgba(0,0,0,.8)', borderRadius: '1px' }, undefined, cross);
    el('div', { position: 'absolute', left: '10px', top: '2px', width: '2px', height: '18px', background: 'rgba(255,255,255,.88)', boxShadow: '0 0 4px rgba(0,0,0,.8)', borderRadius: '1px' }, undefined, cross);
  };

  // ---- toasts -------------------------------------------------------------
  HUD.prototype._buildToasts = function () {
    this.toastStack = el('div', { position: 'fixed', top: '112px', left: '50%', transform: 'translateX(-50%)',
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', zIndex: '20',
      pointerEvents: 'none', width: 'min(520px, 90vw)' }, undefined, this.root);
  };
  HUD.prototype.toast = function (text, ms) {
    var self = this;
    var t = el('div', panel({ padding: '9px 16px', fontSize: '13.5px', color: '#f4fbf9',
      background: 'rgba(9,34,44,.9)', borderColor: 'rgba(111,242,226,.35)',
      opacity: '0', transform: 'translateY(-8px)', transition: 'opacity .35s ease, transform .35s ease',
      textAlign: 'center' }), text, this.toastStack);
    requestAnimationFrame(function () {
      t.style.opacity = '1';
      t.style.transform = 'translateY(0)';
    });
    setTimeout(function () {
      t.style.opacity = '0';
      t.style.transform = 'translateY(-8px)';
      setTimeout(function () { t.remove(); }, 420);
    }, ms || 3000);
    return self;
  };

  // ---- overlays -----------------------------------------------------------
  HUD.prototype._overlayBase = function () {
    return el('div', {
      position: 'fixed', inset: '0', display: 'none', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', textAlign: 'center', padding: '24px', zIndex: '30', pointerEvents: 'auto',
      overflowY: 'auto', background: 'radial-gradient(circle at 50% 28%, rgba(12,58,74,.94), rgba(3,12,18,.97))',
      backdropFilter: 'blur(6px)'
    }, undefined, this.root);
  };
  HUD.prototype._controlsRow = function (parent, key, action) {
    var row = el('div', { display: 'flex', alignItems: 'center', gap: '12px',
      fontSize: '13px', color: 'rgba(230,248,245,.86)' }, undefined, parent);
    el('span', { minWidth: '104px', padding: '3px 8px', borderRadius: '6px',
      background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
      fontSize: '11.5px', fontWeight: '700', color: TEAL, textAlign: 'center' }, key, row);
    el('span', {}, action, row);
    return row;
  };

  HUD.prototype._buildOverlays = function () {
    var self = this;

    // title
    this.titleOverlay = this._overlayBase();
    var titleWrap = el('div', { maxWidth: '660px', width: '100%' }, undefined, this.titleOverlay);
    el('div', { fontSize: '11px', letterSpacing: '.34em', textTransform: 'uppercase',
      color: 'rgba(154,240,230,.7)' }, 'A voxel tide survival', titleWrap);
    el('h1', { margin: '8px 0 0', fontSize: 'clamp(44px, 9vw, 88px)', fontWeight: '800',
      letterSpacing: '.16em', color: '#f7fffd', textShadow: '0 0 34px rgba(95,224,208,.35)' },
      'TIDEBOUND', titleWrap);
    var twist = el('div', panel({ margin: '20px auto 0', maxWidth: '540px', padding: '16px 20px',
      fontSize: '14px', lineHeight: '1.55', color: 'rgba(232,248,245,.9)', textAlign: 'left' }),
      undefined, titleWrap);
    el('strong', { color: GOLD }, 'The tide rises and falls. ', twist);
    el('span', {}, 'When it comes in, the low flats flood and the water pushes you off your feet. ' +
      'Collect all 12 sunstones before the tide takes you, or climb high and wait for low water.',
      twist);

    var controls = el('div', { margin: '18px auto 0', display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '8px 22px',
      maxWidth: '560px', textAlign: 'left' }, undefined, titleWrap);
    this._controlsRow(controls, 'WASD', 'Move');
    this._controlsRow(controls, 'Mouse', 'Look around');
    this._controlsRow(controls, 'Space', 'Jump / swim up');
    this._controlsRow(controls, 'Left click', 'Mine or collect chest');
    this._controlsRow(controls, 'Right click', 'Place block');
    this._controlsRow(controls, '1-9', 'Select hotbar slot');
    this._controlsRow(controls, 'M', 'Mute / unmute');
    var startBtn = button('Start', function () {
      self.hideOverlays();
      if (typeof self.onStart === 'function') self.onStart();
    });
    titleWrap.appendChild(startBtn);

    // win
    this.winOverlay = this._overlayBase();
    el('div', { fontSize: '11px', letterSpacing: '.3em', textTransform: 'uppercase',
      color: 'rgba(154,240,230,.75)' }, 'High tide survived', this.winOverlay);
    el('h2', { margin: '10px 0 0', fontSize: 'clamp(28px, 6vw, 52px)', color: '#f7fffd' },
      'You collected all 12 sunstones!', this.winOverlay);
    el('p', { margin: '14px 0 0', fontSize: '15px', color: 'rgba(232,248,245,.8)', maxWidth: '520px' },
      'The tide gives back what it takes. The flats are yours.', this.winOverlay);
    this.winOverlay.appendChild(button('Restart', function () { global.location.reload(); }));

    // lose
    this.loseOverlay = this._overlayBase();
    el('div', { fontSize: '11px', letterSpacing: '.3em', textTransform: 'uppercase',
      color: 'rgba(255,170,150,.75)' }, 'The water won', this.loseOverlay);
    el('h2', { margin: '10px 0 0', fontSize: 'clamp(28px, 6vw, 52px)', color: '#f7fffd' },
      'The tide took you...', this.loseOverlay);
    el('p', { margin: '14px 0 0', fontSize: '15px', color: 'rgba(232,248,245,.8)', maxWidth: '520px' },
      'The flats vanished under the swell. Restart and beat the clock.', this.loseOverlay);
    this.loseOverlay.appendChild(button('Restart', function () { global.location.reload(); }));
  };

  HUD.prototype.showTitle = function () { this._show(this.titleOverlay); };
  HUD.prototype.showWin = function () { this._show(this.winOverlay); };
  HUD.prototype.showLose = function () { this._show(this.loseOverlay); };
  HUD.prototype._hideAll = function () {
    this.titleOverlay.style.display = 'none'; this.winOverlay.style.display = 'none';
    this.loseOverlay.style.display = 'none';
  };
  HUD.prototype._show = function (which) { this._hideAll(); which.style.display = 'flex'; };
  HUD.prototype.hideOverlays = function () { this._hideAll(); };

  // ---- per-frame refresh --------------------------------------------------
  HUD.prototype.update = function (state) {
    state = state || {};
    var level = Math.max(0, Math.min(1, state.tideLevel || 0));
    var pct = level * 100;
    this.gaugeFill.style.width = pct + '%';
    this.gaugeMarker.style.left = 'calc(' + pct + '% - 6px)';
    this.phaseEl.textContent = pretty(state.tidePhase);
    var secs = Math.max(0, Math.ceil(state.secondsToChange || 0));
    this.countdownEl.textContent = secs + 's';
    this.sunstoneEl.textContent = (state.sunstones || 0) + '/' + (state.sunstonesTotal || 12);
    if (state.objective) this.objectiveEl.textContent = state.objective;

    var hp = Math.max(0, Math.min(100, state.health === undefined ? 100 : state.health));
    var ox = Math.max(0, Math.min(100, state.oxygen === undefined ? 100 : state.oxygen));
    this.healthFill.style.width = hp + '%';
    this.healthFill.style.background = 'hsl(' + Math.round(hp * 1.1) + ', 62%, 48%)';
    this.healthValue.textContent = Math.round(hp);
    this.oxygenFill.style.width = ox + '%';
    this.oxygenValue.textContent = Math.round(ox);
    this.oxygenRow.style.opacity = state.underwater ? '1' : '0.38';

    var inv = state.hotbar || [];
    for (var i = 0; i < this.hotbarSlots.length; i++) {
      var slot = this.hotbarSlots[i], item = inv[i];
      var has = item && item.count > 0 && item.blockId;
      slot.swatch.style.background = has ? (BLOCK_COLORS[item.blockId] || '#6b7d86') : 'rgba(255,255,255,.06)';
      slot.count.textContent = has ? String(item.count) : '';
      var sel = i === state.selectedSlot;
      slot.box.style.borderColor = sel ? TEAL : 'rgba(255,255,255,.10)';
      slot.box.style.boxShadow = sel ? '0 0 16px rgba(111,242,226,.5)' : 'none';
      slot.box.style.transform = sel ? 'translateY(-4px)' : 'none';
      slot.box.style.background = sel ? 'rgba(18,52,62,.92)' : 'rgba(9,28,38,.72)';
    }
  };

  global.HUD = HUD;
  if (typeof module !== 'undefined' && module.exports) module.exports = HUD;
})(typeof window !== 'undefined' ? window : this);
