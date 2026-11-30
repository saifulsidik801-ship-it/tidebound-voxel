// hud.js — everything the player reads while playing: the tide gauge with its countdown, the
// sunstone and shell tally, oxygen and footing bars, the nine-slot block bar, the objective line and
// the toasts and alerts the ocean shouts at you. The DOM lives in index.html; this file only paints it.
import { BLOCK_INFO, HOTBAR } from './world.js';
import { HIGH_LEVEL, LOW_LEVEL, Tide } from './tide.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      fill: $('tide-fill'),
      phase: $('tide-phase'),
      count: $('tide-count'),
      countLabel: $('tide-count-label'),
      clock: $('tide-clock'),
      note: $('tide-note'),
      alert: $('alert'),
      sun: $('sun-count'),
      shells: $('shell-count'),
      sunFill: $('sun-fill'),
      oxy: $('oxy-fill'),
      oxyNum: $('oxy-num'),
      hp: $('hp-fill'),
      hpNum: $('hp-num'),
      hotbar: $('hotbar'),
      objective: $('objective-text'),
      hint: $('hint'),
      toast: $('toast'),
      crosshair: $('crosshair'),
      loading: $('loading'),
    };
    this.alertTimer = 0;
    this.toastTimer = 0;
    this.lastPhase = '';
    this.buildHotbar();
  }

  /** Nine slots, each with the block's colour, name and number key. */
  buildHotbar() {
    const bar = this.el.hotbar;
    bar.innerHTML = '';
    this.slots = [];
    HOTBAR.forEach((id, i) => {
      const info = BLOCK_INFO[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.innerHTML = `<div class="swatch" style="background:${info.swatch}"></div><div class="nm">${info.name}</div><div class="key">${i + 1}</div>`;
      bar.appendChild(slot);
      this.slots.push(slot);
    });
    this.select(0);
  }

  select(index) {
    if (!this.slots) return;
    this.slots.forEach((s, i) => s.classList.toggle('on', i === index));
  }

  /** Paint one frame of state. Cheap: it writes only the values that changed. */
  update(state) {
    const { tide } = state;
    const level = tide.level;
    const h = 0.1 + ((level - LOW_LEVEL) / (HIGH_LEVEL - LOW_LEVEL)) * 0.82;
    this.el.fill.style.height = `${h * 100}%`;
    const phaseName = tide.phase;
    if (phaseName !== this.lastPhase) {
      this.el.phase.textContent = phaseName.toUpperCase();
      this.el.phase.className = phaseName;
      this.lastPhase = phaseName;
    }
    this.el.count.firstChild.nodeValue = Tide.clock(tide.timeLeft);
    const until =
      phaseName === 'rising' ? 'until high tide' :
      phaseName === 'falling' ? 'until low water' :
      phaseName === 'high' ? 'until it turns' : 'until the sea returns';
    this.el.countLabel.textContent = until;
    this.el.clock.textContent = `cycle ${Math.round(tide.elapsed % 90)}s`;
    this.el.note.textContent = tide.note;

    this.el.sun.textContent = String(state.sun);
    this.el.shells.textContent = String(state.shells);
    this.el.sunFill.style.width = `${Math.min(100, (state.sun / 12) * 100)}%`;

    const oxy = Math.max(0, Math.min(100, state.oxygen));
    this.el.oxy.style.width = `${oxy}%`;
    this.el.oxy.classList.toggle('low', oxy < 35);
    this.el.oxyNum.textContent = `${Math.round(oxy)}%`;
    const hp = Math.max(0, Math.min(100, state.health));
    this.el.hp.style.width = `${hp}%`;
    this.el.hpNum.textContent = `${Math.round(hp)}%`;

    if (state.aim) this.el.crosshair.classList.add('hit');
    else this.el.crosshair.classList.remove('hit');

    if (this.alertTimer > 0) {
      this.alertTimer -= state.dt;
      if (this.alertTimer <= 0) this.el.alert.classList.remove('on');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= state.dt;
      if (this.toastTimer <= 0) this.el.toast.classList.remove('on');
    }
  }

  /** A banner across the top: use it for the sea returning or the flats opening. */
  alert(text, calm = false, seconds = 3.2) {
    const el = this.el.alert;
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('calm', calm);
    el.classList.add('on');
    this.alertTimer = seconds;
  }

  /** A quiet line just above the hotbar, for pickups and hints. */
  toast(text) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    this.toastTimer = 2.4;
  }

  setObjective(text) {
    this.el.objective.textContent = text;
  }

  setHint(text) {
    this.el.hint.textContent = text;
  }

  /** Show or hide the whole in-play HUD (the title screen keeps it out of the way). */
  setVisible(visible) {
    const ids = ['brand', 'tide', 'loot', 'body', 'hotbar'];
    for (const id of ids) {
      const el = $(id);
      if (el) el.style.opacity = visible ? '1' : '0';
      if (el) el.style.transition = 'opacity 300ms';
    }
    this.el.crosshair.style.display = visible ? 'block' : 'none';
  }

  setLoading(text) {
    if (!this.el.loading) return;
    this.el.loading.textContent = text;
    this.el.loading.style.opacity = text ? '1' : '0';
  }
}
