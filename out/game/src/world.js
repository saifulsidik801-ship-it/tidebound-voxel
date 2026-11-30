// world.js — the archipelago itself. One seeded voxel grid holds the islands, sandbars, flats and
// every block the player can break; the stilt village, docks, palm groves, moored boats, waterfall
// curtains, treasure chests, shell beds, crabs and gulls are all generated from the same seed so a
// screenshot scene is repeatable. Blocks are meshed in 16x16 chunks with per-vertex ambient occlusion.
// three.min.js is the vendored r150 UMD build: index.html loads it as a classic script, so the
// library is the page's global.
const THREE = globalThis.THREE;

export const AIR = 0;
export const SAND = 1;
export const GRASS = 2;
export const ROCK = 3;
export const PALM = 4;
export const PLANK = 5;
export const CORAL = 6;
export const SHELL = 7;
export const CHEST = 8;
export const LANTERN = 9;
export const GOLD = 10;
export const LEAF = 11;

/** Every block the player can put down, in hotbar order. */
export const HOTBAR = [SAND, GRASS, ROCK, PALM, PLANK, CORAL, LANTERN, SHELL, GOLD];

export const BLOCK_INFO = {
  [AIR]: { name: 'Air', color: '#000000', solid: false },
  [SAND]: { name: 'Sand', color: '#e8c179', swatch: 'linear-gradient(150deg,#f6dcab,#d8a95f)' },
  [GRASS]: { name: 'Turf', color: '#6fb04a', swatch: 'linear-gradient(150deg,#a3d46a,#3f7a34)' },
  [ROCK]: { name: 'Reef rock', color: '#8c8f92', swatch: 'linear-gradient(150deg,#b9bcc0,#5c6064)' },
  [PALM]: { name: 'Palm wood', color: '#b18453', swatch: 'linear-gradient(150deg,#d3a973,#7d5a34)' },
  [PLANK]: { name: 'Planks', color: '#c9a271', swatch: 'linear-gradient(150deg,#dfc192,#8a6a3f)' },
  [CORAL]: { name: 'Coral', color: '#f2826f', swatch: 'linear-gradient(150deg,#ffc0a4,#d2564f)' },
  [SHELL]: { name: 'Shells', color: '#ffd9e2', swatch: 'linear-gradient(150deg,#fff0f4,#e59bb4)' },
  [CHEST]: { name: 'Sunstone chest', color: '#ffbe45', swatch: 'linear-gradient(150deg,#ffe08a,#c2791f)' },
  [LANTERN]: { name: 'Lantern', color: '#ffd166', swatch: 'linear-gradient(150deg,#fff0b8,#e08b2c)' },
  [GOLD]: { name: 'Sunstone', color: '#ffcf5c', swatch: 'linear-gradient(150deg,#fff3a8,#ffab2e)' },
  [LEAF]: { name: 'Palm frond', color: '#4f9c46', swatch: 'linear-gradient(150deg,#7fc464,#2c6a2f)' },
};

/** The atlas layout: 4 columns x 3 rows of 256px tiles, each padded by 8px against mip bleeding. */
export const ATLAS_COLS = 4;
export const ATLAS_ROWS = 3;
export const ATLAS_TILE = 256;
export const ATLAS_PAD = 8;
export const ATLAS_TILES = ['sand', 'grass-top', 'grass-side', 'stone', 'palm-wood', 'planks', 'coral', 'water', 'shell', 'chest', 'lantern', 'gold'];
const T_SAND = 0;
const T_GRASSTOP = 1;
const T_GRASSSIDE = 2;
const T_STONE = 3;
const T_PALM = 4;
const T_PLANK = 5;
const T_CORAL = 6;
const T_SHELL = 8;
const T_CHEST = 9;
const T_LANTERN = 10;
const T_GOLD = 11;

/** The tile each block shows on a given face: 0 top, 1 side, 2 bottom. */
const BLOCK_TILES = {
  [SAND]: [T_SAND, T_SAND, T_SAND],
  [GRASS]: [T_GRASSTOP, T_GRASSSIDE, T_SAND],
  [ROCK]: [T_STONE, T_STONE, T_STONE],
  [PALM]: [T_PALM, T_PALM, T_PALM],
  [PLANK]: [T_PLANK, T_PLANK, T_PLANK],
  [CORAL]: [T_CORAL, T_CORAL, T_CORAL],
  [SHELL]: [T_SHELL, T_SHELL, T_SHELL],
  [CHEST]: [T_CHEST, T_CHEST, T_CHEST],
  [LANTERN]: [T_LANTERN, T_LANTERN, T_LANTERN],
  [GOLD]: [T_GOLD, T_GOLD, T_GOLD],
  [LEAF]: [T_GRASSTOP, T_GRASSTOP, T_GRASSTOP],
};

export const WORLD_X = 128;
export const WORLD_Y = 40;
export const WORLD_Z = 128;
const CHUNK = 16;
const CHUNKS_X = WORLD_X / CHUNK;
const CHUNKS_Z = WORLD_Z / CHUNK;

/* ---------------------------------------------------------------- seeded noise */

/** A small fast PRNG: the whole archipelago is one deterministic draw from the seed. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** A hash of a lattice point, stable across runs. */
function hash2(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise: smooth interpolation between four lattice hashes. */
function noise2(x, z, seed) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = smooth(x - xi);
  const fz = smooth(z - zi);
  const a = hash2(xi, zi, seed);
  const b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed);
  const d = hash2(xi + 1, zi + 1, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}

/** Three octaves of value noise, centred on zero. */
function fbm(x, z, seed) {
  return (noise2(x, z, seed) - 0.5) * 1.0 + (noise2(x * 2.1, z * 2.1, seed + 7) - 0.5) * 0.5 + (noise2(x * 4.3, z * 4.3, seed + 13) - 0.5) * 0.25;
}

/* ---------------------------------------------------------------- the map */

/** Island centres: the main palm island, the lantern crag with its waterfall, a gull rock, far isles. */
const ISLANDS = [
  { x: 46, z: 46, r: 25, base: 5.0, rise: 11.5, kind: 'palm' },
  { x: 98, z: 27, r: 15, base: 5.6, rise: 12.5, kind: 'crag' },
  { x: 23, z: 103, r: 12.5, base: 4.7, rise: 7.5, kind: 'gull' },
  { x: 112, z: 90, r: 9, base: 4.3, rise: 5.5, kind: 'far' },
  { x: 11, z: 28, r: 10, base: 4.6, rise: 6.5, kind: 'far' },
  { x: 72, z: 118, r: 7.5, base: 4.1, rise: 4.0, kind: 'far' },
  { x: 122, z: 118, r: 6, base: 4.0, rise: 3.2, kind: 'far' },
];

/** Sandbar ridges: bare at low water, drowned at high water. Each is a segment with a width. */
const BARS = [
  { x1: 60, z1: 66, x2: 88, z2: 80, w: 8, crest: 5.4 },
  { x1: 28, z1: 76, x2: 14, z2: 92, w: 6, crest: 5.2 },
  { x1: 84, z1: 54, x2: 104, z2: 64, w: 5, crest: 5.1 },
  { x1: 56, z1: 96, x2: 78, z2: 106, w: 5.5, crest: 5.0 },
];

/** Distance from p to the segment a-b. */
function segDist(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const len = vx * vx + vz * vz;
  const t = len === 0 ? 0 : clamp((wx * vx + wz * vz) / len, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

/** The terrain surface (top solid block y) at a column, before any structures are built. */
export function terrainHeight(x, z, seed = 7) {
  let h = 1.4 + fbm(x * 0.07, z * 0.07, seed) * 0.9;
  for (let i = 0; i < ISLANDS.length; i++) {
    const isl = ISLANDS[i];
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.r;
    if (d >= 1.05) continue;
    const ridge = Math.pow(1 - clamp(d, 0, 1), 1.45);
    const lumps = fbm(x * 0.16 + i * 11, z * 0.16 - i * 7, seed + 31) * 1.5;
    h = Math.max(h, isl.base + ridge * isl.rise + lumps * ridge);
  }
  for (let i = 0; i < BARS.length; i++) {
    const bar = BARS[i];
    const d = segDist(x, z, bar.x1, bar.z1, bar.x2, bar.z2);
    if (d > bar.w) continue;
    const ridge = Math.pow(1 - d / bar.w, 0.7);
    h = Math.max(h, 3.1 + ridge * (bar.crest - 3.1) + fbm(x * 0.22, z * 0.22, seed + 97) * 0.45);
  }
  // A shallow reef shelf keeps the horizon busy and stops the sea looking bottomless.
  h = Math.max(h, 2.4 + fbm(x * 0.045, z * 0.045, seed + 5) * 1.1);
  return Math.floor(h);
}

/* ---------------------------------------------------------------- face meshing */

/** The six cube faces, each with an in-plane basis whose u x v is the outward normal. */
const FACES = [
  { n: [1, 0, 0], o: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], face: 1, shade: 0.93 },
  { n: [-1, 0, 0], o: [0, 0, 0], u: [0, 0, 1], v: [0, 1, 0], face: 1, shade: 0.9 },
  { n: [0, 1, 0], o: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1], face: 0, shade: 1.0 },
  { n: [0, -1, 0], o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], face: 2, shade: 0.72 },
  { n: [0, 0, 1], o: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], face: 1, shade: 0.87 },
  { n: [0, 0, -1], o: [0, 0, 0], u: [-1, 0, 0], v: [0, 1, 0], face: 1, shade: 0.9 },
];
const CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Atlas UVs for one corner of a tile. */
function tileUV(tile, cu, cv) {
  const col = tile % ATLAS_COLS;
  const row = Math.floor(tile / ATLAS_COLS);
  const a = ATLAS_PAD / (ATLAS_TILE + ATLAS_PAD * 2);
  const b = 1 - a;
  const u = (col + a + cu * (b - a)) / ATLAS_COLS;
  const vTop = (row + a + (1 - cv) * (b - a)) / ATLAS_ROWS;
  return [u, 1 - vTop];
}

/* ---------------------------------------------------------------- the world */

export class World {
  constructor(seed = 7) {
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.vox = new Uint8Array(WORLD_X * WORLD_Y * WORLD_Z);
    this.chunks = new Map();
    this.group = new THREE.Group();
    this.group.name = 'archipelago';
    this.chests = [];
    this.shells = [];
    this.glows = [];
    this.boats = [];
    this.crabs = [];
    this.gulls = [];
    this.falls = [];
    this.spawn = { x: 52.5, y: 12, z: 62.5 };
    this.village = { x: 52, z: 62, deck: 9 };
    this.time = 0;
    this.generate();
  }

  /* ---------------- grid access ---------------- */

  index(x, y, z) {
    return (y * WORLD_Z + z) * WORLD_X + x;
  }

  inside(x, y, z) {
    return x >= 0 && x < WORLD_X && y >= 0 && y < WORLD_Y && z >= 0 && z < WORLD_Z;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.vox[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  /** Set a block and remember the chunk as dirty; chunks are rebuilt once per frame at most. */
  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return;
    this.vox[this.index(x, y, z)] = id;
    this.dirtyChunk(x, z);
  }

  dirtyChunk(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.pending = this.pending || new Set();
    this.pending.add(`${cx},${cz}`);
    // A block on a chunk border also changes the neighbour's culled faces.
    if (x % CHUNK === 0 && cx > 0) this.pending.add(`${cx - 1},${cz}`);
    if (x % CHUNK === CHUNK - 1 && cx < CHUNKS_X - 1) this.pending.add(`${cx + 1},${cz}`);
    if (z % CHUNK === 0 && cz > 0) this.pending.add(`${cx},${cz - 1}`);
    if (z % CHUNK === CHUNK - 1 && cz < CHUNKS_Z - 1) this.pending.add(`${cx},${cz + 1}`);
  }

  /** The top solid block of a column, or -1 over open water. */
  topY(x, z) {
    for (let y = WORLD_Y - 1; y >= 0; y--) if (this.isSolid(x, y, z)) return y;
    return -1;
  }

  /* ---------------- generation ---------------- */

  generate() {
    this.carveSeafloor();
    this.scatterCoral();
    this.buildVillage();
    this.buildDocks();
    this.plantGroves();
    this.scatterShells();
    this.placeChests();
    this.planBoats();
    this.planCrabs();
    this.planGulls();
  }

  /** The sea bed: sand over rock, with a ragged reef shelf so no view is an empty plane. */
  carveSeafloor() {
    for (let x = 0; x < WORLD_X; x++) {
      for (let z = 0; z < WORLD_Z; z++) {
        const h = terrainHeight(x, z, this.seed);
        for (let y = 0; y <= h; y++) {
          let id = ROCK;
          if (y >= h - 2) id = SAND;
          if (y === h) {
            id = h >= 8 ? GRASS : SAND;
            if (h >= 11 && fbm(x * 0.3, z * 0.3, this.seed + 71) > 0.22) id = ROCK;
          }
          this.vox[this.index(x, y, z)] = id;
        }
      }
    }
  }

  /** A few coral fans and rock spurs on the shallow shelf. */
  scatterCoral() {
    const rnd = mulberry32(this.seed + 404);
    for (let i = 0; i < 320; i++) {
      const x = 2 + Math.floor(rnd() * (WORLD_X - 4));
      const z = 2 + Math.floor(rnd() * (WORLD_Z - 4));
      const h = this.topY(x, z);
      if (h < 2 || h > 4) continue;
      if (this.free(x, h + 1, z)) this.set(x, h + 1, z, CORAL);
    }
  }

  free(x, y, z) {
    return this.get(x, y, z) === AIR;
  }

  /** True when a block can stand on something and has two blocks of room above it. */
  standing(x, y, z) {
    return this.isSolid(x, y - 1, z) && this.free(x, y, z) && this.free(x, y + 1, z);
  }

  /** The stilt village: huts on palm-wood legs over the shallows, linked by plank decks. */
  buildVillage() {
    const { x: vx, z: vz, deck } = this.village;
    const huts = [
      { x: vx - 10, z: vz - 4, w: 7, d: 6, deck: deck },
      { x: vx + 2, z: vz - 6, w: 8, d: 7, deck: deck + 1 },
      { x: vx + 10, z: vz + 3, w: 6, d: 6, deck: deck },
      { x: vx - 3, z: vz + 8, w: 7, d: 7, deck: deck + 2 },
      { x: vx + 6, z: vz + 12, w: 6, d: 5, deck: deck },
    ];
    this.hutSites = huts;
    // The main deck: a broad plank platform the huts sit around.
    for (let x = vx - 14; x <= vx + 16; x++) {
      for (let z = vz - 8; z <= vz + 14; z++) {
        const insideHut = huts.some((h) => Math.abs(x - h.x) <= h.w / 2 + 1 && Math.abs(z - h.z) <= h.d / 2 + 1);
        if (insideHut) continue;
        this.set(x, deck, z, PLANK);
      }
    }
    // Deck legs down into the shallows, every three blocks around the rim.
    for (let x = vx - 14; x <= vx + 16; x += 3) {
      this.leg(x, deck - 1, vz - 8);
      this.leg(x, deck - 1, vz + 14);
    }
    for (let z = vz - 8; z <= vz + 14; z += 3) {
      this.leg(vx - 14, deck - 1, z);
      this.leg(vx + 16, deck - 1, z);
    }
    for (const h of huts) this.hut(h);
    // A lantern arch where the pier leaves the village, and a rail of lanterns along the deck.
    for (let z = vz - 6; z <= vz + 12; z += 6) {
      this.set(vx + 16, deck + 1, z, PALM);
      this.set(vx + 16, deck + 2, z, LANTERN);
      this.glow(vx + 16.5, deck + 2.5, z + 0.5, 2.6, 0xffca70);
    }
    // Fish drying racks and crates keep the village edge busy.
    for (let i = 0; i < 6; i++) {
      const x = vx - 12 + i * 5;
      const z = vz + 15 + (i % 2) * 2;
      this.set(x, deck + 1, z, PALM);
      this.set(x, deck + 2, z, PLANK);
      if (i % 2 === 0) this.set(x + 1, deck + 1, z, CORAL);
    }
    this.spawn = { x: vx + 4.5, y: deck + 1.2, z: vz + 6.5 };
  }

  /** A palm-wood post from the first solid block below `fromY` up to `fromY`. */
  leg(x, fromY, z) {
    let y = fromY;
    while (y > 0 && !this.isSolid(x, y, z)) y--;
    for (let yy = y + 1; yy <= fromY; yy++) this.set(x, yy, z, PALM);
  }

  /** One hut: legs, plank floor, plank walls with a door and windows, a broad frond roof. */
  hut(site) {
    const { x, z, w, d, deck } = site;
    const x0 = Math.round(x - w / 2);
    const z0 = Math.round(z - d / 2);
    for (let ix = 0; ix < w; ix++) {
      for (let iz = 0; iz < d; iz++) {
        const edge = ix === 0 || iz === 0 || ix === w - 1 || iz === d - 1;
        if (edge) this.leg(x0 + ix, deck - 1, z0 + iz);
        this.set(x0 + ix, deck, z0 + iz, PLANK);
      }
    }
    const wallTop = deck + 3;
    for (let y = deck + 1; y <= wallTop; y++) {
      for (let ix = 0; ix < w; ix++) {
        for (let iz = 0; iz < d; iz++) {
          const edge = ix === 0 || iz === 0 || ix === w - 1 || iz === d - 1;
          if (!edge) continue;
          const door = y <= deck + 2 && iz === d - 1 && ix >= Math.floor(w / 2) - 1 && ix <= Math.floor(w / 2);
          const window = y === deck + 2 && ((iz === 0 && ix > 0 && ix < w - 1) || (ix === 0 && iz > 0 && iz < d - 1));
          if (door) continue;
          if (window && (ix + iz) % 2 === 0) continue;
          this.set(x0 + ix, y, z0 + iz, PLANK);
        }
      }
    }
    // Roof: two stepped layers of planks and palm fronds, overhanging by one block.
    for (let ix = -1; ix <= w; ix++) {
      for (let iz = -1; iz <= d; iz++) {
        this.set(x0 + ix, wallTop + 1, z0 + iz, PLANK);
        if (ix > 0 && ix < w - 1 && iz > 0 && iz < d - 1) this.set(x0 + ix, wallTop + 2, z0 + iz, LEAF);
      }
    }
    for (let ix = 1; ix < w - 1; ix += 2) this.set(x0 + ix, wallTop + 3, z0 + Math.floor(d / 2), PALM);
    // A lantern by the door and a warm pool of light.
    const lx = x0 + Math.floor(w / 2);
    const lz = z0 + d - 1;
    this.set(lx, deck + 3, lz, LANTERN);
    this.glow(lx + 0.5, deck + 3.5, lz + 0.5, 3.4, 0xffc266);
    // Inside, a table and a chest if the hut is one of the two treasure huts.
    this.set(x0 + 1, deck + 1, z0 + 1, PLANK);
    this.set(x0 + 1, deck + 2, z0 + 1, LANTERN);
    this.glow(x0 + 1.5, deck + 2.5, z0 + 1.5, 2.2, 0xffc266);
  }

  /** Plank piers reaching south from the village over the flats, and west to the far sandbar. */
  buildDocks() {
    const { x: vx, z: vz } = this.village;
    this.pier(vx + 1, vz + 18, 1, 0, 26, 9);
    this.pier(vx - 14, vz + 2, 0, 1, 22, 9);
    this.pier(vx + 17, vz - 2, 1, 0, 14, 9);
    // Deck end platform where the south pier meets open water, with mooring posts and lamps.
    const endX = vx + 26;
    const endZ = vz + 18;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) this.set(endX + dx, 9, endZ + dz, PLANK);
    }
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      this.leg(endX + dx, 8, endZ + dz);
      this.set(endX + dx, 10, endZ + dz, PALM);
      this.set(endX + dx, 11, endZ + dz, LANTERN);
      this.glow(endX + dx + 0.5, 11.5, endZ + dz + 0.5, 2.8, 0xffca70);
    }
  }

  /** A plank walkway `len` blocks long, with legs and a lantern every five blocks. */
  pier(x, z, dx, dz, len, deck) {
    for (let i = 0; i < len; i++) {
      for (let s = -1; s <= 1; s++) {
        const px = x + dx * i + (dz !== 0 ? s : 0);
        const pz = z + dz * i + (dx !== 0 ? s : 0);
        this.set(px, deck, pz, PLANK);
        if (i % 5 === 0) {
          this.leg(px, deck - 1, pz);
          this.set(px - dx, deck + 1, pz - dz, PALM);
        }
      }
      if (i % 7 === 3) {
        const lx = x + dx * i + dx * 2;
        const lz = z + dz * i + dz * 2;
        this.set(lx, deck, lz, PLANK);
        this.leg(lx, deck - 1, lz);
        this.set(lx, deck + 1, lz, PALM);
        this.set(lx, deck + 2, lz, LANTERN);
        this.glow(lx + 0.5, deck + 2.5, lz + 0.5, 3.0, 0xffca70);
      }
    }
  }

  /** Palm groves on every grassy rise, leaning out over the water at the edges. */
  plantGroves() {
    const rnd = mulberry32(this.seed + 909);
    for (let i = 0; i < 700; i++) {
      const x = 3 + Math.floor(rnd() * (WORLD_X - 6));
      const z = 3 + Math.floor(rnd() * (WORLD_Z - 6));
      const h = this.topY(x, z);
      if (h < 8) continue;
      if (this.get(x, h, z) !== GRASS) continue;
      if (!this.free(x, h + 1, z) || !this.free(x, h + 2, z)) continue;
      if (Math.abs(x - this.village.x) < 20 && Math.abs(z - this.village.z) < 18) continue;
      this.palm(x, h, z, 4 + Math.floor(rnd() * 4), rnd);
    }
  }

  /** One palm: a leaning trunk of palm wood and a crown of fronds. */
  palm(x, groundY, z, height, rnd) {
    let px = x;
    let pz = z;
    const leanX = rnd() < 0.5 ? -1 : 1;
    const leanZ = rnd() < 0.5 ? -1 : 1;
    for (let i = 1; i <= height; i++) {
      if (i > 2 && i % 3 === 0) px += leanX;
      if (i > 3 && i % 4 === 0) pz += leanZ;
      this.set(px, groundY + i, pz, PALM);
    }
    const top = groundY + height + 1;
    this.set(px, top, pz, LEAF);
    const arms = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
    for (const [ax, az] of arms) {
      const long = ax !== 0 && az !== 0 ? 1 : 2;
      this.set(px + ax * long, top, pz + az * long, LEAF);
      if (long === 2) this.set(px + ax * 3, top - 1, pz + az * 3, LEAF);
      else this.set(px + ax, top - 1, pz + az, LEAF);
    }
  }

  /** Shell beds scattered on the sandbars: the small change of the flats. */
  scatterShells() {
    const rnd = mulberry32(this.seed + 1212);
    for (let i = 0; i < 300; i++) {
      const x = 3 + Math.floor(rnd() * (WORLD_X - 6));
      const z = 3 + Math.floor(rnd() * (WORLD_Z - 6));
      const h = this.topY(x, z);
      if (h < 4 || h > 6) continue;
      if (this.get(x, h, z) !== SAND) continue;
      if (!this.free(x, h + 1, z)) continue;
      if (this.chests.some((c) => Math.hypot(c.x - x, c.z - z) < 3)) continue;
      this.set(x, h + 1, z, SHELL);
      this.shells.push({ x, y: h + 1, z });
    }
  }

  /** Twelve sunstone chests: ten on the bars, two inside the village huts. */
  placeChests() {
    const spots = [
      [72, 72], [78, 75], [84, 78], [68, 68], [64, 70],
      [22, 84], [18, 88], [30, 80],
      [92, 58], [98, 61],
    ];
    for (const [x, z] of spots) {
      const h = this.topY(x, z);
      if (h < 3) continue;
      if (!this.free(x, h + 1, z)) continue;
      this.set(x, h + 1, z, CHEST);
      this.chests.push({ x, y: h + 1, z, taken: false });
      this.glow(x + 0.5, h + 1.7, z + 0.5, 2.4, 0xffcf6a);
    }
    for (const site of this.hutSites.slice(0, 2)) {
      const x = Math.round(site.x - site.w / 2) + site.w - 2;
      const z = Math.round(site.z - site.d / 2) + 1;
      this.set(x, site.deck + 1, z, CHEST);
      this.chests.push({ x, y: site.deck + 1, z, taken: false });
      this.glow(x + 0.5, site.deck + 1.7, z + 0.5, 2.4, 0xffcf6a);
    }
  }

  /** Where the moored boats float, and which way each one points. */
  planBoats() {
    const { x: vx, z: vz } = this.village;
    this.boats = [
      { x: vx - 4, z: vz + 24, rot: 0.4, scale: 1.0, sail: true },
      { x: vx + 11, z: vz + 30, rot: -0.7, scale: 0.9, sail: false },
      { x: vx + 22, z: vz + 6, rot: 1.2, scale: 1.1, sail: true },
      { x: vx - 24, z: vz + 12, rot: 0.2, scale: 0.85, sail: false },
      { x: vx - 28, z: vz + 30, rot: -1.1, scale: 1.0, sail: true },
      { x: vx + 4, z: vz + 42, rot: 2.4, scale: 0.8, sail: false },
      { x: 74, z: 92, rot: 0.9, scale: 0.95, sail: true },
      { x: 36, z: 94, rot: 2.0, scale: 0.9, sail: false },
    ];
  }

  /** Crabs patrol the flats; each keeps a home point to scuttle back to. */
  planCrabs() {
    const rnd = mulberry32(this.seed + 777);
    const homes = [[70, 71], [81, 76], [66, 67], [24, 86], [94, 60], [58, 98], [46, 56], [88, 82], [52, 40], [30, 96]];
    for (const [x, z] of homes) {
      this.crabs.push({
        x, z, y: 0, angle: rnd() * Math.PI * 2, speed: 0.5 + rnd() * 0.5,
        phase: rnd() * Math.PI * 2, home: { x, z }, timer: rnd() * 3,
      });
    }
  }

  /** Gulls wheel over the crag and the village; each has its own orbit and height. */
  planGulls() {
    const rnd = mulberry32(this.seed + 555);
    const nests = [[46, 46], [98, 27], [23, 103], [74, 80], [60, 62]];
    for (const [x, z] of nests) {
      this.gulls.push({
        cx: x, cz: z, radius: 9 + rnd() * 12, speed: 0.16 + rnd() * 0.15,
        angle: rnd() * Math.PI * 2, y: 17 + rnd() * 8, bob: rnd() * Math.PI * 2, flap: 6 + rnd() * 4,
      });
    }
  }

  /* ---------------- meshes ---------------- */

  /** Build one merged, face-culled geometry per chunk with per-vertex ambient occlusion. */
  buildMeshes(material) {
    this.material = material;
    for (let cx = 0; cx < CHUNKS_X; cx++) {
      for (let cz = 0; cz < CHUNKS_Z; cz++) this.rebuildChunk(cx, cz);
    }
  }

  rebuildChunk(cx, cz) {
    const key = `${cx},${cz}`;
    const old = this.chunks.get(key);
    if (old) {
      this.group.remove(old);
      old.geometry.dispose();
      this.chunks.delete(key);
    }
    const pos = [];
    const nor = [];
    const uv = [];
    const col = [];
    const idx = [];
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    for (let x = x0; x < x0 + CHUNK; x++) {
      for (let z = z0; z < z0 + CHUNK; z++) {
        for (let y = 0; y < WORLD_Y; y++) {
          const id = this.vox[this.index(x, y, z)];
          if (id === AIR) continue;
          const tiles = BLOCK_TILES[id];
          const tint = id === LANTERN || id === GOLD ? 1.22 : 1.0;
          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const nx = x + face.n[0];
            const ny = y + face.n[1];
            const nz = z + face.n[2];
            if (this.isSolid(nx, ny, nz)) continue;
            const base = pos.length / 3;
            for (let c = 0; c < 4; c++) {
              const cu = CORNERS[c][0];
              const cv = CORNERS[c][1];
              const px = x + face.o[0] + face.u[0] * cu + face.v[0] * cv;
              const py = y + face.o[1] + face.u[1] * cu + face.v[1] * cv;
              const pz = z + face.o[2] + face.u[2] * cu + face.v[2] * cv;
              pos.push(px, py, pz);
              nor.push(face.n[0], face.n[1], face.n[2]);
              const t = tileUV(tiles[face.face], cu, cv);
              uv.push(t[0], t[1]);
              // Ambient occlusion: darken a corner that sits in a pocket of neighbours.
              let occ = 0;
              if (this.isSolid(nx + face.u[0] * (cu ? 1 : -1), ny + face.u[1] * (cu ? 1 : -1), nz + face.u[2] * (cu ? 1 : -1))) occ++;
              if (this.isSolid(nx + face.v[0] * (cv ? 1 : -1), ny + face.v[1] * (cv ? 1 : -1), nz + face.v[2] * (cv ? 1 : -1))) occ++;
              if (occ < 2 && this.isSolid(nx + face.u[0] * (cu ? 1 : -1) + face.v[0] * (cv ? 1 : -1), ny + face.u[1] * (cu ? 1 : -1) + face.v[1] * (cv ? 1 : -1), nz + face.u[2] * (cu ? 1 : -1) + face.v[2] * (cv ? 1 : -1))) occ++;
              const shade = (0.62 + occ * 0.11) * face.shade * tint;
              col.push(shade, shade, shade);
            }
            idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
    if (idx.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = `chunk-${cx}-${cz}`;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    this.chunks.set(key, mesh);
  }

  /** Rebuild the chunks an edit touched; called once per frame by the game. */
  flushDirty() {
    if (!this.pending || this.pending.size === 0) return;
    for (const key of this.pending) {
      const [cx, cz] = key.split(',').map(Number);
      this.rebuildChunk(cx, cz);
    }
    this.pending.clear();
  }

  /* ---------------- props: boats, lanterns, waterfalls, creatures ---------------- */

  /** Build everything that is not a voxel: boats, glows, waterfall curtains, particles, animals. */
  buildProps(atlas, textures) {
    this.textures = textures;
    const plankMat = new THREE.MeshLambertMaterial({ map: textures['palm-wood'] });
    const hullMat = new THREE.MeshLambertMaterial({ map: textures.planks });
    const sailMat = new THREE.MeshLambertMaterial({ color: 0xfff1cf, side: THREE.DoubleSide });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x5a4029 });
    const crabMat = new THREE.MeshLambertMaterial({ color: 0xe4703f });
    const gullMat = new THREE.MeshLambertMaterial({ color: 0xfdf6e6 });
    const gullWing = new THREE.MeshLambertMaterial({ color: 0xd9ded6 });
    this.props = new THREE.Group();
    this.group.add(this.props);

    // Boats: a hollow hull, a mast, a cream sail, an oar and a lamp at the bow.
    const builtBoats = [];
    for (const spec of this.boats) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 5.2), hullMat);
      hull.position.y = 0.45;
      boat.add(hull);
      const bow = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 1.4), hullMat);
      bow.position.set(0, 0.5, 3.1);
      bow.rotation.x = -0.3;
      boat.add(bow);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.18, 5.5), plankMat);
      rim.position.y = 0.93;
      boat.add(rim);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.6), plankMat);
      seat.position.set(0, 0.86, -0.5);
      boat.add(seat);
      if (spec.sail) {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.4, 6), plankMat);
        mast.position.set(0, 3.0, 0.6);
        boat.add(mast);
        const sail = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 3.0), sailMat);
        sail.position.set(0, 3.3, 0.62);
        sail.rotation.y = Math.PI / 2;
        boat.add(sail);
      }
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd488 }));
      lamp.position.set(0, 1.2, 2.6);
      boat.add(lamp);
      boat.scale.setScalar(spec.scale);
      boat.position.set(spec.x + 0.5, 0, spec.z + 0.5);
      boat.rotation.y = spec.rot;
      this.props.add(boat);
      builtBoats.push({ ...spec, mesh: boat, phase: spec.x * 0.7 });
    }
    this.boats = builtBoats;

    // Waterfall curtains off the crag and the main island, with a spray burst below each.
    const waterTex = textures.water && textures.water.clone();
    if (waterTex) {
      waterTex.wrapS = waterTex.wrapT = THREE.RepeatWrapping;
      waterTex.repeat.set(1.4, 3.2);
      waterTex.needsUpdate = true;
    }
    const falls = [
      { x: 92, z: 34, top: 18, dir: -0.5, w: 4 },
      { x: 62, z: 40, top: 15, dir: 0.9, w: 2.6 },
      { x: 108, z: 22, top: 17, dir: 2.2, w: 2.0 },
    ];
    for (const f of falls) {
      const h = f.top - 3;
      const mat = new THREE.MeshLambertMaterial({
        map: waterTex || null, color: 0xbdf3ef, transparent: true, opacity: 0.78,
        side: THREE.DoubleSide, depthWrite: false,
      });
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(f.w, h, 1, 1), mat);
      curtain.position.set(f.x, 3 + h / 2, f.z);
      curtain.rotation.y = f.dir;
      this.props.add(curtain);
      this.falls.push({ mesh: curtain, mat, base: new THREE.Vector3(f.x, 3.1, f.z), w: f.w });
    }

    // Lantern haloes: additive sprites, so a cluster of huts reads as a village at dusk.
    const glowTex = makeGlowTexture();
    this.glowTex = glowTex;
    for (const g of this.glows) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: g.color, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      sprite.position.set(g.x, g.y, g.z);
      sprite.scale.setScalar(g.size);
      sprite.userData.base = g.size;
      sprite.userData.phase = g.x * 1.7 + g.z * 0.9;
      this.props.add(sprite);
      g.sprite = sprite;
    }

    this.buildCrabs(crabMat, darkMat);
    this.buildGulls(gullMat, gullWing);
    this.buildAir(atlas);
  }

  /** Small voxel crabs, each a body, two claws and a pair of eye stalks. */
  buildCrabs(bodyMat, darkMat) {
    for (const crab of this.crabs) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.26, 0.38), bodyMat);
      body.position.y = 0.18;
      g.add(body);
      const shellTop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.28), darkMat);
      shellTop.position.y = 0.34;
      g.add(shellTop);
      for (const side of [-1, 1]) {
        const claw = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.22), bodyMat);
        claw.position.set(side * 0.28, 0.2, 0.12);
        g.add(claw);
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.07), darkMat);
        eye.position.set(side * 0.1, 0.42, 0.1);
        g.add(eye);
        for (let i = 0; i < 3; i++) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.24), darkMat);
          leg.position.set(side * 0.24, 0.08, -0.1 + i * 0.12);
          leg.rotation.y = side * 0.5;
          g.add(leg);
        }
      }
      g.position.set(crab.x, 0, crab.z);
      this.props.add(g);
      crab.mesh = g;
    }
  }

  /** Gulls: a white body and two flapping wings, orbiting a nest. */
  buildGulls(bodyMat, wingMat) {
    for (const gull of this.gulls) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.9), bodyMat);
      g.add(body);
      const wingL = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.34), wingMat);
      wingL.position.set(-0.85, 0.06, 0);
      wingL.material = wingMat;
      const wingR = wingL.clone();
      wingR.position.x = 0.85;
      g.add(wingL, wingR);
      gull.mesh = g;
      gull.wingL = wingL;
      gull.wingR = wingR;
      this.props.add(g);
    }
  }

  /** Drifting plankton motes and sea spray: keeps every frame full of small motion. */
  buildAir() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const rnd = mulberry32(this.seed + 2024);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = rnd() * WORLD_X;
      positions[i * 3 + 1] = 2 + rnd() * 22;
      positions[i * 3 + 2] = rnd() * WORLD_Z;
      const warm = rnd();
      colors[i * 3] = 0.9 + warm * 0.1;
      colors[i * 3 + 1] = 0.95;
      colors[i * 3 + 2] = 0.8 + (1 - warm) * 0.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.26, map: this.glowTex, vertexColors: true, transparent: true,
      opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    this.air = new THREE.Points(geo, mat);
    this.air.frustumCulled = false;
    this.props.add(this.air);
  }

  /** Register a warm halo at a lantern. */
  glow(x, y, z, size, color) {
    this.glows.push({ x, y, z, size, color });
  }

  /* ---------------- per-frame ---------------- */

  update(dt, ctx) {
    this.time += dt;
    this.flushDirty();
    this.updateBoats(dt, ctx.tideLevel);
    this.updateCrabs(dt, ctx);
    this.updateGulls(dt);
    this.updateFalls(dt);
    this.updateGlows(dt);
    if (this.air) this.air.rotation.y += dt * 0.012;
  }

  /** Boats ride the tide: they rise with the water and roll on their moorings. */
  updateBoats(dt, tideLevel) {
    for (const boat of this.boats) {
      if (!boat.mesh) continue;
      boat.phase += dt * 0.7;
      const floatY = Math.max(2.0, tideLevel - 0.55);
      boat.mesh.position.y = floatY + Math.sin(boat.phase) * 0.09;
      boat.mesh.rotation.z = Math.sin(boat.phase * 0.8) * 0.045;
      boat.mesh.rotation.x = Math.cos(boat.phase * 0.65) * 0.035;
    }
  }

  /** Crabs scuttle sideways on dry sand and climb for the high ground as the water rises. */
  updateCrabs(dt, ctx) {
    const tideLevel = ctx.tideLevel;
    const player = ctx.player;
    for (const crab of this.crabs) {
      if (!crab.mesh) continue;
      const ground = this.topY(Math.round(crab.x), Math.round(crab.z));
      const drowned = ground + 1 <= tideLevel - 0.2;
      crab.timer -= dt;
      if (drowned || crab.timer <= 0) {
        // Flee the water (and the player) by turning toward higher, drier sand.
        let bestAngle = crab.angle;
        let bestScore = -1e9;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const px = crab.x + Math.cos(a) * 3;
          const pz = crab.z + Math.sin(a) * 3;
          const h = this.topY(Math.round(px), Math.round(pz));
          let score = h + (drowned ? 0 : 2 * Math.cos(a - crab.angle));
          if (player) score -= Math.max(0, 6 - Math.hypot(px - player.position.x, pz - player.position.z)) * 0.9;
          if (score > bestScore) {
            bestScore = score;
            bestAngle = a;
          }
        }
        crab.angle = bestAngle;
        crab.timer = 1.2 + (crab.speed % 0.7);
      }
      if (!drowned) {
        const nx = crab.x + Math.cos(crab.angle) * crab.speed * dt;
        const nz = crab.z + Math.sin(crab.angle) * crab.speed * dt;
        if (this.topY(Math.round(nx), Math.round(nz)) >= 4) {
          crab.x = nx;
          crab.z = nz;
        } else {
          crab.angle += Math.PI * 0.7;
          crab.timer = 0.6;
        }
      }
      crab.phase += dt * 9;
      const g = this.topY(Math.round(crab.x), Math.round(crab.z));
      crab.mesh.position.set(crab.x, Math.max(g + 1, tideLevel - 0.1), crab.z);
      crab.mesh.rotation.y = -crab.angle + Math.PI / 2;
      crab.mesh.position.y += Math.sin(crab.phase) * 0.03;
    }
  }

  /** Gulls circle, flap, and drift up and down over their rock. */
  updateGulls(dt) {
    for (const gull of this.gulls) {
      gull.angle += gull.speed * dt;
      const x = gull.cx + Math.cos(gull.angle) * gull.radius;
      const z = gull.cz + Math.sin(gull.angle) * gull.radius * 0.8;
      const y = gull.y + Math.sin(this.time * 0.6 + gull.bob) * 1.6;
      if (!gull.mesh) continue;
      gull.mesh.position.set(x, y, z);
      gull.mesh.rotation.y = -gull.angle;
      gull.mesh.rotation.z = Math.sin(gull.angle) * 0.25;
      const flap = Math.sin(this.time * gull.flap + gull.bob) * 0.55;
      gull.wingL.rotation.z = flap;
      gull.wingR.rotation.z = -flap;
    }
  }

  updateFalls(dt) {
    for (const fall of this.falls) {
      if (fall.mat.map) {
        fall.mat.map.offset.y = (fall.mat.map.offset.y + dt * 0.55) % 1;
      }
      fall.mesh.scale.x = 1 + Math.sin(this.time * 2.2 + fall.w) * 0.04;
    }
  }

  updateGlows(dt) {
    for (const g of this.glows) {
      if (!g.sprite) continue;
      const flicker = 0.88 + Math.sin(this.time * 3.1 + g.sprite.userData.phase) * 0.1;
      g.sprite.scale.setScalar(g.sprite.userData.base * flicker);
    }
  }

  /* ---------------- player edits ---------------- */

  /**
   * Break the block at a cell. Chests yield a sunstone, shells a shell; everything else is just
   * removed. Returns { kind, id } where kind is 'chest', 'shell', 'bedrock' or 'block'.
   */
  breakBlock(x, y, z) {
    const id = this.get(x, y, z);
    if (id === AIR) return { kind: 'none' };
    if (y <= 0) return { kind: 'bedrock' };
    this.set(x, y, z, AIR);
    if (id === CHEST) {
      const chest = this.chests.find((c) => !c.taken && c.x === x && c.y === y && c.z === z);
      if (chest) chest.taken = true;
      return { kind: 'chest', id };
    }
    if (id === SHELL) {
      // Only shells the island grew pay out; a shell you placed yourself is just a block.
      const at = this.shells.findIndex((s) => s.x === x && s.y === y && s.z === z);
      if (at < 0) return { kind: 'block', id };
      this.shells.splice(at, 1);
      return { kind: 'shell', id };
    }
    return { kind: 'block', id };
  }

  /** Put a block down if the cell is empty and would touch something solid. */
  placeBlock(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    if (!this.free(x, y, z)) return false;
    if (y >= WORLD_Y - 1) return false;
    this.set(x, y, z, id);
    return true;
  }

  /** Whether any chest is still unopened. */
  sunstonesLeft() {
    return this.chests.filter((c) => !c.taken).length;
  }
}

/** A soft radial sprite used for lantern haloes, motes and sparkles. */
export function makeGlowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grd = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,240,200,0.55)');
  grd.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}
