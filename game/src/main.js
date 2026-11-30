// main.js — the whole run of the game: it loads the painted tiles into one atlas, builds the
// archipelago and its sea, then runs the loop that ties the tide clock, the beachcomber, the HUD, the
// sound and the rules together. Low water opens the flats; high water takes them back; twelve
// sunstones end it; the returning sea ends you.
import { World, ATLAS_TILES, ATLAS_COLS, ATLAS_ROWS, ATLAS_TILE, ATLAS_PAD, makeGlowTexture } from './world.js';
import { Tide, Sea } from './tide.js';
import { Player } from './player.js';
import { Hud } from './hud.js';
import { IslandAudio } from './audio.js';
import { readShot, stageShot, markShotReady } from './shots.js';

const THREE = globalThis.THREE;
const $ = (id) => document.getElementById(id);

const TOTAL_SUNSTONES = 12;
const SEED = 7;
const TILE_FILES = ['sand', 'grass-top', 'grass-side', 'stone', 'palm-wood', 'planks', 'coral', 'water'];

/* ---------------------------------------------------------------- renderer + scene */

const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight, false);
if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
else if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;

const scene = new THREE.Scene();
const airFog = new THREE.Fog(0xb6ece6, 78, 235);
const waterFog = new THREE.FogExp2(0x1d7f88, 0.062);
scene.fog = airFog;
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 700);
camera.position.set(60, 22, 104);

scene.add(new THREE.HemisphereLight(0xdff7ff, 0x8a7a52, 0.95));
const sun = new THREE.DirectionalLight(0xfff0cd, 1.12);
sun.position.set(78, 104, 34);
scene.add(sun);
const rim = new THREE.DirectionalLight(0x74d2e4, 0.32);
rim.position.set(-60, 42, -74);
scene.add(rim);

/** The sky: a gradient dome with a warm sun bloom, plus drifting cloud sprites. */
function buildSky() {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(330, 24, 16),
    new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(0x3aa5c9) },
        horizonColor: { value: new THREE.Color(0xffe7bf) },
        sunColor: { value: new THREE.Color(0xfff6d8) },
        sunDir: { value: new THREE.Vector3(0.52, 0.62, 0.2).normalize() },
      },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec3 vDir; uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 sunColor; uniform vec3 sunDir;' +
        'void main() { float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);' +
        'vec3 c = mix(horizonColor, topColor, pow(h, 0.72));' +
        'float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);' +
        'c += sunColor * pow(d, 22.0) * 0.6 + sunColor * pow(d, 4.0) * 0.09;' +
        'gl_FragColor = vec4(c, 1.0); }',
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  dome.position.set(64, 0, 64);
  dome.frustumCulled = false;
  dome.renderOrder = -2;
  scene.add(dome);

  const cloudTex = makeCloudTexture();
  const clouds = new THREE.Group();
  const spots = [
    [-90, 62, -40, 62, 24], [40, 74, -110, 78, 30], [150, 58, -20, 70, 26],
    [90, 66, 120, 84, 32], [-30, 55, 130, 66, 24], [200, 70, 90, 74, 28],
    [-60, 78, 70, 54, 20], [130, 82, -90, 88, 34], [10, 50, -160, 58, 22],
  ];
  for (const [x, y, z, w, h] of spots) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTex, transparent: true, opacity: 0.72, depthWrite: false, fog: false,
    }));
    sprite.position.set(64 + x, y, 64 + z);
    sprite.scale.set(w, h, 1);
    sprite.userData.drift = 0.35 + Math.random() * 0.3;
    clouds.add(sprite);
  }
  scene.add(clouds);
  return clouds;
}

/** A soft cloud puff texture, painted once into a canvas. */
function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const blobs = 14;
  for (let i = 0; i < blobs; i++) {
    const x = 40 + Math.random() * 176;
    const y = 52 + Math.random() * 38;
    const r = 22 + Math.random() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,252,244,0.35)');
    g.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

/* ---------------------------------------------------------------- texture atlas */

/** Load one painted tile. */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`could not load ${src}`));
    img.src = src;
  });
}

/** Four extra tiles are painted in code so every block in the game has a face. */
function paintIconTile(ctx, name, x, y, size) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  if (name === 'shell') {
    ctx.fillStyle = '#f4e2c4';
    ctx.fillRect(x, y, size, size);
    const g = ctx.createRadialGradient(cx, cy + size * 0.1, 4, cx, cy, size * 0.44);
    g.addColorStop(0, '#fff4f7');
    g.addColorStop(0.7, '#f7a9c4');
    g.addColorStop(1, '#d76a94');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy + size * 0.08, size * 0.4, Math.PI, 0);
    ctx.lineTo(cx + size * 0.4, cy + size * 0.32);
    ctx.lineTo(cx - size * 0.4, cy + size * 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + size * 0.3);
      ctx.lineTo(cx + i * size * 0.11, cy - size * 0.26);
      ctx.stroke();
    }
  } else if (name === 'chest') {
    ctx.fillStyle = '#6b4527';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#8d5f34';
    for (let i = 0; i < 5; i++) ctx.fillRect(x, y + i * size * 0.2 + 3, size, size * 0.16);
    ctx.fillStyle = '#f0c14a';
    ctx.fillRect(x, cy - size * 0.06, size, size * 0.12);
    ctx.fillRect(cx - size * 0.06, y, size * 0.12, size);
    ctx.fillStyle = '#fff0b0';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a4a22';
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.045, 0, Math.PI * 2);
    ctx.fill();
  } else if (name === 'lantern') {
    ctx.fillStyle = '#4a3624';
    ctx.fillRect(x, y, size, size);
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.46);
    g.addColorStop(0, '#fffdf0');
    g.addColorStop(0.45, '#ffd98a');
    g.addColorStop(1, '#c9761f');
    ctx.fillStyle = g;
    ctx.fillRect(x + size * 0.14, y + size * 0.14, size * 0.72, size * 0.72);
    ctx.strokeStyle = '#3a2a1a';
    ctx.lineWidth = 6;
    ctx.strokeRect(x + size * 0.14, y + size * 0.14, size * 0.72, size * 0.72);
    ctx.beginPath();
    ctx.moveTo(cx, y + 6);
    ctx.lineTo(cx, y + size * 0.14);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#8a5a2a';
    ctx.fillRect(x, y, size, size);
    const g = ctx.createRadialGradient(cx, cy, 3, cx, cy, size * 0.4);
    g.addColorStop(0, '#fffbe0');
    g.addColorStop(0.4, '#ffd96a');
    g.addColorStop(1, '#e08a1e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx, y + size * 0.12);
    ctx.lineTo(x + size * 0.82, cy);
    ctx.lineTo(cx, y + size * 0.88);
    ctx.lineTo(x + size * 0.18, cy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,220,0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

/** Stitch the eight painted tiles and four painted-in-code icons into a padded atlas. */
function buildAtlas(images) {
  const cell = ATLAS_TILE + ATLAS_PAD * 2;
  const c = document.createElement('canvas');
  c.width = cell * ATLAS_COLS;
  c.height = cell * ATLAS_ROWS;
  const ctx = c.getContext('2d');
  ATLAS_TILES.forEach((name, i) => {
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const x = col * cell;
    const y = row * cell;
    const img = images[name];
    if (img) {
      // Draw the tile 3x3 and clip to the cell: the padding repeats the tile's own edge pixels so
      // mip levels never bleed a neighbouring tile into a block face.
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cell, cell);
      ctx.clip();
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          ctx.drawImage(img, x + ATLAS_PAD + ox * ATLAS_TILE, y + ATLAS_PAD + oy * ATLAS_TILE, ATLAS_TILE, ATLAS_TILE);
        }
      }
      ctx.restore();
    } else {
      paintIconTile(ctx, name, x + ATLAS_PAD, y + ATLAS_PAD, ATLAS_TILE);
    }
  });
  const tex = new THREE.CanvasTexture(c);
  if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  else if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** A repeating texture made from a painted tile, for planks, trunks, sails and water. */
function tileTexture(img, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(img);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  else if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/* ---------------------------------------------------------------- debris */

/** A pooled point cloud for splinters, sand and sunstone sparks. */
class Debris {
  constructor(count = 700) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -200;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.mesh = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.3, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, blending: THREE.AdditiveBlending, map: makeGlowTexture(),
    }));
    this.mesh.frustumCulled = false;
    this.cursor = 0;
  }

  /** Burst `n` particles at a point; `color` a hex number. */
  spawn(x, y, z, color, n = 14, power = 3) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.count;
      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.5;
      this.pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.5;
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.5;
      const a = Math.random() * Math.PI * 2;
      const s = power * (0.4 + Math.random() * 0.8);
      this.vel[i * 3] = Math.cos(a) * s;
      this.vel[i * 3 + 1] = 2 + Math.random() * power;
      this.vel[i * 3 + 2] = Math.sin(a) * s;
      this.col[i * 3] = c.r;
      this.col[i * 3 + 1] = c.g;
      this.col[i * 3 + 2] = c.b;
      this.life[i] = 0.7 + Math.random() * 0.7;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }

  update(dt) {
    let touched = false;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 16 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -200;
      touched = true;
    }
    if (touched) {
      this.mesh.geometry.attributes.position.needsUpdate = true;
    }
  }

  clear() {
    for (let i = 0; i < this.count; i++) {
      this.life[i] = 0;
      this.pos[i * 3 + 1] = -200;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

/* ---------------------------------------------------------------- game state */

const state = {
  mode: 'title',
  sun: 0,
  shells: 0,
  oxygen: 100,
  health: 100,
  elapsed: 0,
  drownTimer: 0,
  sweptTimer: 0,
  lastPhase: 'low',
  shot: null,
};

const hud = new Hud();
const audio = new IslandAudio();
const tide = new Tide();
let world = null;
let sea = null;
let player = null;
let debris = null;
let clouds = null;
let blockMaterial = null;
let textures = null;
let ready = false;
const shotReq = readShot();
const shotMode = Boolean(shotReq.shot);
let shotFrames = 0;
let clock = 0;

/** Build the archipelago, the sea and the beachcomber for a fresh run. */
function newGame() {
  if (world) {
    scene.remove(world.group);
    world.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
  if (player) scene.remove(player.group);

  world = new World(SEED);
  world.buildMeshes(blockMaterial);
  world.buildProps(null, textures);
  scene.add(world.group);

  if (!sea) sea = new Sea(scene, textures);
  if (!debris) {
    debris = new Debris();
    scene.add(debris.mesh);
  }
  debris.clear();

  player = new Player(world, camera, canvas);
  player.applySlot(4, true);
  player.frozen = state.mode !== 'playing';
  player.onBreak = onBreak;
  player.onPlace = onPlace;
  player.onSelect = (index) => hud.select(index);
  scene.add(player.group);

  state.sun = 0;
  state.shells = 0;
  state.oxygen = 100;
  state.health = 100;
  state.elapsed = 0;
  state.drownTimer = 0;
  state.sweptTimer = 0;
  tide.reset(0.06);
  sea.update(0, tide.level);
  hud.select(4);
  hud.setHint('Stay above the waterline when it returns.');
}

/* ---------------------------------------------------------------- rules */

/** Breaking a block: chests pay a sunstone, shells pay a shell, everything else is just rubble. */
function onBreak(result, target) {
  audio.unlock();
  const { x, y, z } = target;
  if (result.kind === 'chest') {
    state.sun += 1;
    debris.spawn(x + 0.5, y + 0.6, z + 0.5, 0xffd166, 30, 4.2);
    audio.chest();
    hud.toast(`Sunstone ${state.sun} of ${TOTAL_SUNSTONES}`);
    hud.setObjective(
      state.sun < TOTAL_SUNSTONES
        ? `Sunstones ${state.sun} of ${TOTAL_SUNSTONES}. The tide will not wait for you.`
        : 'All twelve sunstones. Get to high ground.'
    );
    if (state.sun >= TOTAL_SUNSTONES) finish(true);
  } else if (result.kind === 'shell') {
    state.shells += 1;
    debris.spawn(x + 0.5, y + 0.6, z + 0.5, 0xffc9d8, 18, 2.8);
    audio.shell();
    hud.toast(state.shells === 1 ? 'A cowrie. Keep them.' : `${state.shells} shells`);
  } else if (result.kind === 'bedrock') {
    hud.toast('The reef rock holds.');
  } else {
    debris.spawn(x + 0.5, y + 0.5, z + 0.5, 0xe8c179, 14, 2.6);
    audio.breakBlock(result.id);
  }
}

function onPlace(x, y, z, id) {
  audio.unlock();
  audio.place(id);
  debris.spawn(x + 0.5, y + 0.5, z + 0.5, 0xfff0c8, 6, 1.4);
}

/** End the run: win with twelve sunstones, or lose to the water. */
function finish(won, reason = '') {
  if (state.mode === 'win' || state.mode === 'lose') return;
  state.mode = won ? 'win' : 'lose';
  player.frozen = true;
  if (document.pointerLockElement) document.exitPointerLock();
  const card = won ? 'win' : 'lose';
  $(`${card}-screen`).classList.add('on');
  if (won) {
    $('win-sun').textContent = String(state.sun);
    $('win-shell').textContent = String(state.shells);
    $('win-tides').textContent = String(tide.cycles);
    audio.win();
    hud.alert('The tide is kept', true, 60);
  } else {
    $('lose-sun').textContent = String(state.sun);
    $('lose-shell').textContent = String(state.shells);
    $('lose-tides').textContent = String(tide.cycles);
    $('lose-reason').textContent = reason;
    audio.lose();
    hud.alert('The sea keeps its own', false, 60);
  }
}

/* ---------------------------------------------------------------- per-frame */

/** Watch the tide turn and shout about it. */
function announce(dt) {
  if (tide.phase !== state.lastPhase) {
    state.lastPhase = tide.phase;
    if (tide.phase === 'rising') {
      hud.alert('The sea is returning — climb', false, 3.6);
      audio.warn();
      hud.setHint('Water is climbing. Get to a stilt deck or high ground.');
    } else if (tide.phase === 'low') {
      hud.alert('Low water — flats open', true, 3.4);
      audio.calm();
      hud.setHint('The flats are bare. Run out, break chests, get back.');
    } else if (tide.phase === 'high') {
      hud.alert('Full tide — the flats are drowned', false, 3.0);
      audio.warn();
      hud.setHint('Wait on the decks. The water will fall again.');
    } else {
      hud.alert('The sea is falling', true, 2.6);
      hud.setHint('The sand is coming back. Be ready to run the flats.');
    }
  }
  audio.setSea(tide.height01, state.oxygen < 40 ? 1 : 0);
}

/** Air and footing: the two ways the sea can end a run. */
function hazards(dt) {
  if (player.lastFall > 0) {
    state.health -= player.lastFall;
    player.lastFall = 0;
    if (state.health <= 0) {
      finish(false, 'You came down hard on the reef rock. Your footing gave out before the tide did.');
      return;
    }
  }
  const under = tide.level > player.position.y + 1.5;
  if (under) {
    state.oxygen -= dt * (tide.level > player.position.y + 2.4 ? 9.5 : 7.0);
  } else {
    state.oxygen = Math.min(100, state.oxygen + dt * 26);
  }
  if (state.oxygen <= 0) {
    state.oxygen = 0;
    finish(false, 'Your air ran out under the returning tide. The flats do not forgive a slow walk.');
    return;
  }

  // The sweep: standing on low ground while the sea climbs knocks you off your feet.
  const gx = Math.floor(player.position.x);
  const gz = Math.floor(player.position.z);
  const ground = world.topY(gx, gz);
  const stranded = tide.phase === 'rising' && ground >= 0 && ground < 7 && player.depth > 0.45;
  if (stranded) {
    state.sweptTimer += dt;
    let bestX = 0;
    let bestZ = 0;
    let deepest = 99;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const h = world.topY(Math.floor(player.position.x + Math.cos(a) * 6), Math.floor(player.position.z + Math.sin(a) * 6));
      if (h < deepest) {
        deepest = h;
        bestX = Math.cos(a);
        bestZ = Math.sin(a);
      }
    }
    player.sweep.set(bestX * 2.0, 0, bestZ * 2.0);
    state.health -= dt * 7;
    if (state.health <= 0) {
      finish(false, 'The returning tide knocked you off the sandbar and swept you out past the last post.');
      return;
    }
    if (state.sweptTimer > 1.2) hud.setHint('You are being swept off the flats — swim for a deck!');
  } else {
    player.sweep.set(0, 0, 0);
    state.sweptTimer = Math.max(0, state.sweptTimer - dt * 2);
    state.health = Math.min(100, state.health + dt * 4);
  }
}

/** The title screen slowly circles the village so the world is never a still image. */
function titleCamera(dt) {
  clock += dt;
  const t = clock * 0.11;
  const target = new THREE.Vector3(52, 9.5, 62);
  camera.position.set(target.x + Math.cos(t) * 40, 21 + Math.sin(t * 0.8) * 2.4, target.z + Math.sin(t) * 40);
  camera.lookAt(target);
}

/** Advance one frame of simulation. */
function update(dt) {
  clock += dt;

  if (shotMode) {
    // Staged scenes hold the tide and the beachcomber still, but the small life carries on: boats
    // roll, gulls wheel, lanterns flicker, debris settles. That is what stops a still looking dead.
    tide.setPhase(shotTide === 'high' ? 'high' : 'low');
    sea.update(dt, tide.level);
    world.update(dt, { tideLevel: tide.level, player });
    debris.update(dt);
    if (shotView) {
      camera.fov = shotView.fov;
      camera.updateProjectionMatrix();
      camera.position.set(shotView.pos[0], shotView.pos[1], shotView.pos[2]);
      camera.lookAt(shotView.target[0], shotView.target[1], shotView.target[2]);
    }
    hud.update({
      dt, tide, sun: state.sun, shells: state.shells,
      oxygen: state.oxygen, health: state.health, aim: null,
    });
    shotFrames++;
    if (shotFrames === 8) markShotReady();
    return;
  }

  if (clouds) {
    for (const cloud of clouds.children) {
      cloud.position.x += cloud.userData.drift * dt;
      if (cloud.position.x > 260) cloud.position.x = -140;
    }
  }

  if (state.mode === 'title') {
    tide.update(dt);
    sea.update(dt, tide.level);
    world.update(dt, { tideLevel: tide.level, player });
    player.update(dt, tide.level);
    applyFog(tide.level > player.position.y + 1.6);
    titleCamera(dt);
    debris.update(dt);
    hud.update({
      dt, tide, sun: state.sun, shells: state.shells,
      oxygen: 100, health: 100, aim: null,
    });
    return;
  }

  if (state.mode === 'win' || state.mode === 'lose') {
    // Let the sea and the gulls carry on behind the card; the beachcomber holds still.
    tide.update(dt * 0.6);
    sea.update(dt * 0.6, tide.level);
    world.update(dt * 0.6, { tideLevel: tide.level, player });
    player.updateCamera(dt, camera);
    debris.update(dt);
    hud.update({
      dt, tide, sun: state.sun, shells: state.shells,
      oxygen: state.oxygen, health: state.health, aim: null,
    });
    return;
  }

  // Playing.
  state.elapsed += dt;
  tide.update(dt);
  announce(dt);
  sea.update(dt, tide.level);
  player.update(dt, tide.level);
  player.updateAim();
  player.updateCamera(dt, camera);
  hazards(dt);
  world.update(dt, { tideLevel: tide.level, player });
  debris.update(dt);
  hud.update({
    dt, tide, sun: state.sun, shells: state.shells,
    oxygen: state.oxygen, health: state.health, aim: player.aim,
  });

  if (player.onGround && Math.hypot(player.velocity.x, player.velocity.z) > 1.2) audio.step(clock);
  if (tide.level > player.position.y + 1.6) applyFog(true);
  else applyFog(false);

  if (state.sun >= TOTAL_SUNSTONES) finish(true);
}

/** The staged view and tide chosen by shots.js, held for every frame of the shot. */
let shotTide = 'low';
let shotView = null;

/** Swap the fog between air and underwater so a drowning run reads immediately. */
function applyFog(underwater) {
  const want = underwater ? waterFog : airFog;
  if (scene.fog !== want) scene.fog = want;
}

/* ---------------------------------------------------------------- boot */

let last = performance.now();
let bootErrors = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    update(dt);
    renderer.render(scene, camera);
  } catch (err) {
    bootErrors++;
    if (bootErrors < 4) console.error('tidebound frame error', err);
  }
  requestAnimationFrame(frame);
}

/** Wire the buttons and the global keys. */
function bindUi() {
  const start = $('btn-start');
  if (start) {
    start.addEventListener('click', () => {
      audio.unlock();
      audio.resume();
      state.mode = 'playing';
      state.oxygen = 100;
      state.health = 100;
      tide.reset(0.08);
      player.frozen = false;
      $('title-screen').classList.remove('on');
      hud.setVisible(true);
      hud.alert('The flats are open — twelve sunstones', true, 4.2);
    });
  }
  for (const id of ['btn-again', 'btn-retry']) {
    const btn = $(id);
    if (!btn) continue;
    btn.addEventListener('click', () => {
      audio.unlock();
      newGame();
      $('win-screen').classList.remove('on');
      $('lose-screen').classList.remove('on');
      state.mode = 'playing';
      player.frozen = false;
      hud.setVisible(true);
      hud.setObjective('Break open 12 sunstone chests on the flats before the sea takes them back.');
      hud.alert('A new tide, a new archipelago', true, 3.4);
    });
  }
  window.addEventListener('keydown', (e) => {
    audio.unlock();
    if (e.code === 'KeyR' && (state.mode === 'win' || state.mode === 'lose')) {
      newGame();
      $('win-screen').classList.remove('on');
      $('lose-screen').classList.remove('on');
      state.mode = 'playing';
      player.frozen = false;
      hud.setVisible(true);
    }
  });
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });
  window.addEventListener('pointerdown', () => {
    audio.unlock();
    audio.resume();
  });
}

/** Load the tiles, build the world and start the loop. */
async function boot() {
  hud.setLoading('Charting the archipelago…');
  clouds = buildSky();
  bindUi();
  let images = {};
  try {
    const loaded = await Promise.all(TILE_FILES.map((name) => loadImage(`assets/${name}.png`).then((img) => [name, img])));
    for (const [name, img] of loaded) images[name] = img;
  } catch (err) {
    console.error('tidebound: a tile failed to load', err);
    hud.setLoading('A tile went missing — check game/assets');
    return;
  }
  textures = {
    sand: tileTexture(images.sand),
    'grass-top': tileTexture(images['grass-top']),
    'grass-side': tileTexture(images['grass-side']),
    stone: tileTexture(images.stone),
    'palm-wood': tileTexture(images['palm-wood']),
    planks: tileTexture(images.planks, 2, 2),
    coral: tileTexture(images.coral),
    water: tileTexture(images.water, 4, 4),
  };
  const atlas = buildAtlas(images);
  blockMaterial = new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true });
  newGame();
  hud.setLoading('');
  hud.setVisible(state.mode === 'playing');
  ready = true;

  if (shotMode) {
    const ctx = {
      world, tide, sea, player, camera, hud, state,
      spawnDebris: (x, y, z, color, n, power) => debris.spawn(x, y, z, color, n, power),
    };
    const staged = stageShot(ctx, shotReq.shot, shotReq.tide);
    shotTide = staged.tide;
    shotView = staged.view;
    hud.setVisible(shotReq.shot !== 'title');
    document.getElementById('loading').style.opacity = '0';
  }

  requestAnimationFrame(frame);
}

boot();
