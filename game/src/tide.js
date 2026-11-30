// tide.js — the twist, as a clock. Water rises and falls on a 90 second cycle in four phases
// (LOW hold, RISING, HIGH hold, FALLING) between two tide marks; the sea surface, its foam and the
// underwater fog are driven from that one number, and so is the danger every low place is in.
const THREE = globalThis.THREE;

/** The two tide marks, in block heights: low water at 4.0, high water at 8.0. */
export const LOW_LEVEL = 4.0;
export const HIGH_LEVEL = 8.0;

/** One full cycle, in seconds, split into the four phases. */
export const CYCLE = 90;
export const PHASES = [
  { id: 'low', label: 'LOW', seconds: 12, verb: 'the flats are open' },
  { id: 'rising', label: 'RISING', seconds: 33, verb: 'the sea returns' },
  { id: 'high', label: 'HIGH', seconds: 10, verb: 'the sea is at your door' },
  { id: 'falling', label: 'FALLING', seconds: 35, verb: 'the flats bare again' },
];

const smoothstep = (t) => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};

/**
 * The tide clock. `level` is the water surface height, `phase` one of low/rising/high/falling,
 * `timeLeft` the seconds until the next phase begins, `progress` how far the whole cycle is.
 */
export class Tide {
  constructor() {
    this.reset(0.32);
  }

  /** Start the cycle at a given fraction (shots use this to stage low or high water). */
  reset(progress = 0.32) {
    this.elapsed = progress * CYCLE;
    this.cycles = 0;
    this.level = LOW_LEVEL;
    this.risingPrev = 0;
    this.compute();
  }

  compute() {
    let t = this.elapsed % CYCLE;
    if (t < 0) t += CYCLE;
    let acc = 0;
    this.phase = 'low';
    this.phaseProgress = 0;
    this.timeLeft = PHASES[0].seconds;
    this.next = PHASES[1].id;
    for (let i = 0; i < PHASES.length; i++) {
      const p = PHASES[i];
      if (t < acc + p.seconds) {
        this.phase = p.id;
        this.phaseIndex = i;
        this.phaseProgress = (t - acc) / p.seconds;
        this.timeLeft = acc + p.seconds - t;
        this.next = PHASES[(i + 1) % PHASES.length].id;
        break;
      }
      acc += p.seconds;
    }
    if (this.phase === 'low') this.level = LOW_LEVEL;
    else if (this.phase === 'high') this.level = HIGH_LEVEL;
    else if (this.phase === 'rising') this.level = LOW_LEVEL + (HIGH_LEVEL - LOW_LEVEL) * smoothstep(this.phaseProgress);
    else this.level = HIGH_LEVEL - (HIGH_LEVEL - LOW_LEVEL) * smoothstep(this.phaseProgress);
    // How fast the water is climbing, in blocks per second, for the current and the sweep effect.
    this.rate = (this.level - (this.prevLevel === undefined ? this.level : this.prevLevel)) * 60;
    this.prevLevel = this.level;
  }

  update(dt) {
    const before = this.phase;
    this.elapsed += dt;
    this.compute();
    if (before === 'falling' && this.phase === 'low') this.cycles++;
  }

  /** Jump straight to a phase of the cycle, for staged screenshots. */
  setPhase(name) {
    const starts = { low: 0.0, rising: 0.02, high: 0.5, falling: 0.62 };
    const at = starts[name];
    if (at === undefined) return;
    this.elapsed = at * CYCLE + (name === 'rising' ? 0.55 * PHASES[1].seconds : name === 'falling' ? 0.5 * PHASES[3].seconds : 0);
    this.compute();
  }

  get isRising() {
    return this.phase === 'rising';
  }

  /** 0 when the sea is low, 1 when it is high: used for tint and HUD urgency. */
  get height01() {
    return (this.level - LOW_LEVEL) / (HIGH_LEVEL - LOW_LEVEL);
  }

  /** A short HUD line describing what the tide is about to do. */
  get note() {
    switch (this.phase) {
      case 'low':
        return 'Treasure flats open. Break the chests, lay planks, then climb.';
      case 'rising':
        return 'Water climbing. Anything below the high mark is about to be sea.';
      case 'high':
        return 'Full tide. Only the stilt decks and the high ground stay dry.';
      default:
        return 'The sea is draining away. The flats will be bare in seconds.';
    }
  }

  /** Seconds as m:ss. */
  static clock(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
}

/**
 * The sea: a scrolling painted water surface at the tide level, a faster foam sheet above it, and an
 * opaque deep-water plate below the sea bed so the world never reads as an empty void.
 */
export class Sea {
  constructor(scene, textures) {
    this.group = new THREE.Group();
    this.group.name = 'sea';
    scene.add(this.group);
    const waterTex = textures.water;
    const baseTex = waterTex.clone();
    baseTex.wrapS = baseTex.wrapT = THREE.RepeatWrapping;
    baseTex.repeat.set(30, 30);
    baseTex.needsUpdate = true;
    this.baseTex = baseTex;
    const foamTex = waterTex.clone();
    foamTex.wrapS = foamTex.wrapT = THREE.RepeatWrapping;
    foamTex.repeat.set(54, 54);
    foamTex.needsUpdate = true;
    this.foamTex = foamTex;

    this.deep = new THREE.Mesh(
      new THREE.PlaneGeometry(760, 760),
      new THREE.MeshBasicMaterial({ color: 0x0d5f6b })
    );
    this.deep.rotation.x = -Math.PI / 2;
    this.deep.position.y = 1.1;
    this.group.add(this.deep);

    this.surface = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 520),
      new THREE.MeshLambertMaterial({
        map: baseTex, color: 0xc6f6f0, transparent: true, opacity: 0.82,
        side: THREE.DoubleSide, depthWrite: false,
      })
    );
    this.surface.rotation.x = -Math.PI / 2;
    this.surface.renderOrder = 2;
    this.group.add(this.surface);

    this.foam = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 520),
      new THREE.MeshBasicMaterial({
        map: foamTex, color: 0xeafcff, transparent: true, opacity: 0.22,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      })
    );
    this.foam.rotation.x = -Math.PI / 2;
    this.foam.renderOrder = 3;
    this.group.add(this.foam);

    this.level = LOW_LEVEL;
    this.time = 0;
  }

  /** Move the sea surface and foam sheets to the tide level. */
  setLevel(level) {
    this.level = level;
    this.surface.position.y = level;
    this.foam.position.y = level + 0.045;
  }

  update(dt, level) {
    this.time += dt;
    this.setLevel(level);
    this.baseTex.offset.x = (this.baseTex.offset.x + dt * 0.012) % 1;
    this.baseTex.offset.y = (this.baseTex.offset.y + dt * 0.007) % 1;
    this.foamTex.offset.x = (this.foamTex.offset.x - dt * 0.035) % 1;
    this.foamTex.offset.y = (this.foamTex.offset.y + dt * 0.02) % 1;
    const swell = 1 + Math.sin(this.time * 0.5) * 0.008;
    this.foam.scale.set(swell, swell, 1);
    this.surface.material.opacity = 0.78 + Math.sin(this.time * 0.7) * 0.03;
  }
}
