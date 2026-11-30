/* world.js — TIDEBOUND procedural voxel archipelago.
   Classic script; expects global THREE (vendor/three.min.js).
   Exposes globals: World, BLOCKS, BLOCK_NAMES. */
(function (global) {
  'use strict';
  var THREE = global.THREE;
  if (!THREE) throw new Error('world.js: THREE must be loaded first');
  var SIZE = 128, MAX_Y = 32, CHUNK = 16, SEA_LOW = 7, SEA_HIGH = 9;
  var MAIN = { x: 46, z: 44 }, HILL = { x: 41, z: 38 }, SEED = 20261130;
  var BLOCKS = Object.freeze({ AIR: 0, SAND: 1, GRASS: 2, STONE: 3, PALM: 4, PLANK: 5,
    CORAL: 6, SHELL: 7, CHEST: 8, LANTERN: 9, WATER: 10, LEAVES: 11 });
  var BLOCK_NAMES = Object.freeze({ 0: 'air', 1: 'sand', 2: 'grass', 3: 'stone', 4: 'palm-wood', 5: 'plank',
    6: 'coral', 7: 'shell', 8: 'chest', 9: 'lantern', 10: 'water', 11: 'leaves' });
  var T = Object.freeze({ SAND: 0, GRASS_TOP: 1, GRASS_SIDE: 2, STONE: 3, PALM: 4, PLANK: 5, CORAL: 6, WATER: 7, SHELL: 8 });
  var TILE_FILES = ['sand.png', 'grass-top.png', 'grass-side.png', 'stone.png', 'palm-wood.png', 'planks.png', 'coral.png', 'water.png'];
  var FALLBACK = ['#d9c48d', '#79a24b', '#7d9749', '#8d8a80', '#7a5633', '#b78f5c', '#c96a6a', '#2f8fa3'];

  // assets sit in game/assets; resolve relative to this script so page location does not matter
  var SCRIPT_SRC = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
  var ASSET_BASE = '../assets/';
  try { if (SCRIPT_SRC) ASSET_BASE = new URL('../assets/', SCRIPT_SRC).href; } catch (e) { /* default */ }

  // ---- seeded RNG + value noise ------------------------------------------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(x, y, seed) {
    var h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 362437);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function valueNoise(x, y, seed) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm(x, y, seed, octaves) {
    var amp = 0.5, sum = 0, norm = 0;
    for (var i = 0; i < octaves; i++) { sum += valueNoise(x * Math.pow(2, i), y * Math.pow(2, i), seed + i * 131) * amp; norm += amp; amp *= 0.5; }
    return sum / norm;
  }
  function smoothstep(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  // ---- faces (corner order: bottom-left, bottom-right, top-right, top-left) ----
  var FACES = [
    { d: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
    { d: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
    { d: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
    { d: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
    { d: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
    { d: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] }
  ];
  function tileRect(tile) { var col = tile % 3, row = (tile / 3) | 0; return [col / 3, 1 - (row + 1) / 3, (col + 1) / 3, 1 - row / 3]; }
  function tileFor(id, dy) {
    switch (id) {
      case BLOCKS.SAND: return T.SAND;
      case BLOCKS.GRASS: return dy > 0 ? T.GRASS_TOP : dy < 0 ? T.SAND : T.GRASS_SIDE;
      case BLOCKS.STONE: return T.STONE;
      case BLOCKS.PALM: return T.PALM;
      case BLOCKS.PLANK: return T.PLANK;
      case BLOCKS.CORAL: return T.CORAL;
      case BLOCKS.SHELL: return T.SHELL;
      case BLOCKS.WATER: return T.WATER;
      default: return T.STONE;
    }
  }

  // ---- merged geometry accumulator ---------------------------------------
  function MeshBucket(hasUV) { this.hasUV = hasUV; this.pos = []; this.nor = []; this.uvs = []; this.idx = []; this.count = 0; }
  MeshBucket.prototype.quad = function (x, y, z, face, rect) {
    var d = face.d, base = this.count;
    for (var i = 0; i < 4; i++) {
      var c = face.c[i];
      this.pos.push(x + c[0], y + c[1], z + c[2]); this.nor.push(d[0], d[1], d[2]);
      if (this.hasUV) this.uvs.push((i === 0 || i === 3) ? rect[0] : rect[2], i < 2 ? rect[1] : rect[3]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); this.count += 4;
  };
  MeshBucket.prototype.geometry = function () {
    if (!this.count) return null;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.hasUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  };
  function prepTexture(tex, repeat) {
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // ---- World --------------------------------------------------------------
  function World() {
    this.size = SIZE; this.maxY = MAX_Y; this.seaLevelLow = SEA_LOW; this.seaLevelHigh = SEA_HIGH;
    this.blocks = new Uint8Array(SIZE * SIZE * MAX_Y); this.heights = new Float32Array(SIZE * SIZE);
    this.chunks = new Map(); this.chestPositions = []; this.barSites = []; this.houses = [];
    this.crabs = []; this.gulls = []; this.time = 0;
    this.spawnPoint = { x: MAIN.x, y: 16, z: MAIN.z };
    this.group = new THREE.Group(); this.group.name = 'world';
    this.waterGroup = new THREE.Group(); this.waterGroup.name = 'water';
    this.creatureGroup = new THREE.Group(); this.creatureGroup.name = 'creatures';
    this.group.add(this.waterGroup); this.group.add(this.creatureGroup);
    this.ready = this._boot();
  }
  World.prototype._boot = async function () {
    await this._loadAssets(); this._generate(); this._buildAllChunks(); this._buildCreatures(); return this;
  };

  // ---- assets: 3x3 atlas, tileable water, chest face ----------------------
  World.prototype._loadAssets = async function () {
    var loader = new THREE.TextureLoader();
    var images = await Promise.all(TILE_FILES.map(function (file) {
      return new Promise(function (resolve) {
        loader.load(ASSET_BASE + file, function (tex) { resolve(tex.image || null); }, undefined, function () { resolve(null); });
      });
    }));
    var canvas = document.createElement('canvas'); canvas.width = canvas.height = 768;
    var ctx = canvas.getContext('2d');
    for (var i = 0; i < 9; i++) {
      var x = (i % 3) * 256, y = ((i / 3) | 0) * 256;
      if (images[i]) ctx.drawImage(images[i], x, y, 256, 256);
      else { ctx.fillStyle = FALLBACK[i] || '#888'; ctx.fillRect(x, y, 256, 256); }
    }
    ctx.fillStyle = '#efe4cb'; ctx.fillRect(512, 512, 256, 256);      // shell tile
    ctx.strokeStyle = '#d99aa4'; ctx.lineWidth = 7;
    for (var s = 1; s <= 5; s++) { ctx.beginPath(); ctx.arc(640, 640, s * 20, 0.2, Math.PI * 1.8); ctx.stroke(); }
    ctx.strokeStyle = '#c9868f'; ctx.lineWidth = 3;
    for (var a = 0; a < 8; a++) {
      var ang = a * Math.PI / 4;
      ctx.beginPath(); ctx.moveTo(640 + Math.cos(ang) * 18, 640 + Math.sin(ang) * 18);
      ctx.lineTo(640 + Math.cos(ang) * 96, 640 + Math.sin(ang) * 96); ctx.stroke();
    }
    this.atlas = prepTexture(new THREE.CanvasTexture(canvas));

    var wc = document.createElement('canvas'); wc.width = wc.height = 256;
    var wctx = wc.getContext('2d');
    if (images[7]) wctx.drawImage(images[7], 0, 0, 256, 256);
    else { wctx.fillStyle = '#2f8fa3'; wctx.fillRect(0, 0, 256, 256); }
    this.waterTexture = prepTexture(new THREE.CanvasTexture(wc), true); this.waterTexture.repeat.set(1, 3);

    var cc = document.createElement('canvas'); cc.width = cc.height = 128;   // chest face
    var cx = cc.getContext('2d');
    cx.fillStyle = '#6d4425'; cx.fillRect(0, 0, 128, 128);
    cx.strokeStyle = '#54341a'; cx.lineWidth = 2;
    for (var py = 16; py < 128; py += 24) { cx.beginPath(); cx.moveTo(0, py); cx.lineTo(128, py); cx.stroke(); }
    cx.fillStyle = '#c99a3a'; cx.fillRect(0, 52, 128, 24);
    cx.fillStyle = '#f0cf72'; cx.fillRect(50, 44, 28, 40);
    cx.fillStyle = '#3d2410'; cx.beginPath(); cx.arc(64, 58, 5, 0, Math.PI * 2); cx.fill(); cx.fillRect(61, 60, 6, 12);
    this.chestTexture = prepTexture(new THREE.CanvasTexture(cc));

    this.materials = {
      solid: new THREE.MeshLambertMaterial({ map: this.atlas }),
      water: new THREE.MeshLambertMaterial({ map: this.atlas, transparent: true, opacity: 0.78, depthWrite: false }),
      leaves: new THREE.MeshLambertMaterial({ color: 0x3f8f43 }),
      lantern: new THREE.MeshBasicMaterial({ color: 0xffd27a }),
      chest: new THREE.MeshLambertMaterial({ map: this.chestTexture })
    };
  };

  // ---- block access -------------------------------------------------------
  World.prototype._hi = function (x, z) { return z * SIZE + x; };
  World.prototype._getRaw = function (x, y, z) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || y < 0 || y >= MAX_Y) return 0;
    return this.blocks[(y * SIZE + z) * SIZE + x];
  };
  World.prototype._setRaw = function (x, y, z, id) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || y < 0 || y >= MAX_Y) return false;
    var i = (y * SIZE + z) * SIZE + x;
    if (this.blocks[i] === id) return false;
    this.blocks[i] = id; return true;
  };
  World.prototype.getBlock = function (x, y, z) { return this._getRaw(Math.floor(x), Math.floor(y), Math.floor(z)); };
  World.prototype.isSolid = function (x, y, z) { var id = this.getBlock(x, y, z); return id !== 0 && id !== BLOCKS.WATER; };
  World.prototype.setBlock = function (x, y, z, id) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (!this._setRaw(x, y, z, id)) return;
    var cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), keys = [cx + ':' + cz];
    if (x % CHUNK === 0) keys.push((cx - 1) + ':' + cz);
    if (x % CHUNK === CHUNK - 1) keys.push((cx + 1) + ':' + cz);
    if (z % CHUNK === 0) keys.push(cx + ':' + (cz - 1));
    if (z % CHUNK === CHUNK - 1) keys.push(cx + ':' + (cz + 1));
    for (var i = 0; i < keys.length; i++) { var p = keys[i].split(':'); this._rebuildChunk(Number(p[0]), Number(p[1])); }
  };
  World.prototype.worldHeight = function (x, z) {
    x = Math.floor(x); z = Math.floor(z);
    for (var y = MAX_Y - 1; y >= 0; y--) if (this.isSolid(x, y, z)) return y;
    return 0;
  };
  World.prototype._heightAt = function (x, z) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE) return 0;
    return Math.round(this.heights[this._hi(x, z)]);
  };

  // ---- generation ---------------------------------------------------------
  World.prototype._generate = function () {
    var rnd = mulberry32(SEED), x, z, y, i, h;
    for (z = 0; z < SIZE; z++) {                                    // islands + seabed
      for (x = 0; x < SIZE; x++) {
        var n1 = fbm(x * 0.035, z * 0.035, 101, 3), n2 = fbm(x * 0.085 + 31.7, z * 0.085 + 12.3, 202, 3);
        h = 4 + Math.floor(n2 * 3.4) + Math.round(smoothstep(0.56, 0.74, n1) * 8);
        var md = Math.hypot(x - MAIN.x, z - MAIN.z);
        if (md < 30) h = Math.max(h, 8 + Math.round(smoothstep(30, 6, md) * 9 + n2 * 2));
        var hd = Math.hypot(x - HILL.x, z - HILL.z);
        if (hd < 11) h = Math.max(h, Math.round(22 - hd * 1.15));
        this.heights[this._hi(x, z)] = h;
      }
    }
    var guard = 0;                                                  // twelve tidal flats
    while (this.barSites.length < 12 && guard++ < 6000) {
      var bx = 10 + Math.floor(rnd() * (SIZE - 20)), bz = 10 + Math.floor(rnd() * (SIZE - 20));
      if (Math.hypot(bx - MAIN.x, bz - MAIN.z) < 27 || this.heights[this._hi(bx, bz)] > SEA_LOW) continue;
      var close = false;
      for (i = 0; i < this.barSites.length; i++) if (Math.hypot(this.barSites[i].x - bx, this.barSites[i].z - bz) < 14) close = true;
      if (!close) this.barSites.push({ x: bx, z: bz });
    }
    var k = 0;                                                      // guaranteed spread
    while (this.barSites.length < 12) {
      var ang = this.barSites.length * 1.9 + k * 0.7, rad = 44 + (k % 4) * 4;
      var fx = clamp(Math.round(MAIN.x + Math.cos(ang) * rad), 8, SIZE - 9);
      var fz = clamp(Math.round(MAIN.z + Math.sin(ang) * rad), 8, SIZE - 9);
      var near = false;
      for (i = 0; i < this.barSites.length; i++) if (Math.hypot(this.barSites[i].x - fx, this.barSites[i].z - fz) < 10) near = true;
      if (!near) this.barSites.push({ x: fx, z: fz });
      k++;
    }
    for (i = 0; i < this.barSites.length; i++) {
      var site = this.barSites[i];
      for (var dz = -5; dz <= 5; dz++) {
        for (var dx = -5; dx <= 5; dx++) {
          var d = Math.hypot(dx, dz), tx = site.x + dx, tz = site.z + dz;
          if (d > 5 || tx < 1 || tz < 1 || tx >= SIZE - 1 || tz >= SIZE - 1) continue;
          var idx = this._hi(tx, tz), target = d < 3 ? 8 : 8 - Math.round((d - 3) * 0.8);
          if (this.heights[idx] < target) this.heights[idx] = target;
        }
      }
    }
    for (z = 0; z < SIZE; z++) {                                    // fill columns, flood to high tide
      for (x = 0; x < SIZE; x++) {
        h = this._heightAt(x, z);
        for (y = 0; y <= h; y++) {
          var id;
          if (y === h) id = h >= 10 ? BLOCKS.GRASS : BLOCKS.SAND;
          else if (h >= 10) id = y > h - 3 ? BLOCKS.SAND : BLOCKS.STONE;
          else id = y > h - 2 ? BLOCKS.SAND : BLOCKS.STONE;
          this._setRaw(x, y, z, id);
        }
        for (y = h + 1; y <= SEA_HIGH; y++) this._setRaw(x, y, z, BLOCKS.WATER);
      }
    }
    this._buildVillage(); this._buildWaterfall(); this._plantPalms(rnd);
    this._scatterReef(rnd); this._scatterShells(rnd); this._placeChests();
    var h0 = this.houses[0] || { x: MAIN.x, z: MAIN.z };
    var sx = Math.round(h0.x - 4), sz = Math.round(h0.z + 3), sy = this.worldHeight(sx, sz) + 1;
    if (sy <= SEA_HIGH) { sx = MAIN.x; sz = MAIN.z; sy = this.worldHeight(sx, sz) + 1; }
    this.spawnPoint = { x: sx, y: sy, z: sz };
  };
  World.prototype._box = function (x0, y0, z0, x1, y1, z1, id) {
    for (var y = y0; y <= y1; y++) for (var z = z0; z <= z1; z++) for (var x = x0; x <= x1; x++) this._setRaw(x, y, z, id);
  };
  World.prototype._post = function (x, z, topY, id) { for (var y = topY; y > this._heightAt(x, z); y--) this._setRaw(x, y, z, id); };

  // ---- village, docks, boats ---------------------------------------------
  World.prototype._buildVillage = function () {
    for (var i = 0; i < 6; i++) {
      var ang = -0.95 + (i / 5) * 1.9, rad = 20 + (i % 3) * 2;
      this.houses.push(this._house(Math.round(MAIN.x + Math.cos(ang) * rad), Math.round(MAIN.z + Math.sin(ang) * rad), i));
    }
    for (var b = 0; b < 2; b++) this._boat(this.houses[b].dockEnd + 2, this.houses[b].z + 4);
  };
  World.prototype._house = function (cx, cz, index) {
    var floorY = Math.max(this._heightAt(cx, cz) + 1, SEA_LOW + 3), P = BLOCKS.PLANK, L = BLOCKS.PALM;
    var posts = [[-2, -2], [2, -2], [-2, 2], [2, 2], [0, -2], [0, 2], [-2, 0]];
    for (var p = 0; p < posts.length; p++) this._post(cx + posts[p][0], cz + posts[p][1], floorY - 1, L);
    this._box(cx - 2, floorY, cz - 2, cx + 2, floorY, cz + 2, P);
    for (var y = floorY + 1; y <= floorY + 2; y++) {                 // walls, east doorway
      for (var dx = -2; dx <= 2; dx++) {
        for (var dz = -2; dz <= 2; dz++) {
          if (Math.abs(dx) !== 2 && Math.abs(dz) !== 2) continue;
          if (!(dx === 2 && dz === 0)) this._setRaw(cx + dx, y, cz + dz, P);
        }
      }
    }
    this._box(cx - 3, floorY + 3, cz - 3, cx + 3, floorY + 3, cz + 3, L);
    this._post(cx + 3, cz + 1, floorY + 1, L);                       // lantern post
    this._setRaw(cx + 3, floorY + 2, cz + 1, BLOCKS.LANTERN);
    var len = 5 + (index % 3) * 2;                                   // dock east
    for (var i = 0; i < len; i++) {
      var wx = cx + 3 + i;
      this._setRaw(wx, floorY, cz, P); this._setRaw(wx, floorY, cz + 1, P);
      if (i % 3 === 0) { this._post(wx, cz, floorY - 1, L); this._post(wx, cz + 1, floorY - 1, L); }
    }
    return { x: cx, z: cz, floorY: floorY, dockEnd: cx + 3 + len };
  };
  World.prototype._boat = function (x, z) {
    var y = SEA_HIGH - 1, P = BLOCKS.PLANK, L = BLOCKS.PALM;
    for (var dx = 0; dx < 4; dx++) for (var dz = 0; dz < 3; dz++) {
      if (dx === 0 || dx === 3 || dz === 0 || dz === 2) this._setRaw(x + dx, y, z + dz, P);
    }
    for (var m = 1; m <= 3; m++) this._setRaw(x + 1, y + m, z + 1, L);
    this._setRaw(x + 2, y + 2, z + 1, P); this._setRaw(x + 2, y + 3, z + 1, P); this._setRaw(x + 1, y + 3, z + 1, P);
  };

  // ---- waterfall ----------------------------------------------------------
  World.prototype._buildWaterfall = function () {
    var wx = HILL.x + 2, wz = HILL.z, top = this.worldHeight(wx, wz), poolY = SEA_HIGH + 1, y;
    for (var dz = -3; dz <= 3; dz++) {
      for (var dx = -3; dx <= 3; dx++) {
        var d = Math.hypot(dx, dz);
        if (d > 3.4) continue;
        for (y = poolY + 1; y <= top; y++) this._setRaw(wx + dx, y, wz + dz, 0);
        this._setRaw(wx + dx, poolY, wz + dz, d < 2.6 ? BLOCKS.WATER : BLOCKS.STONE);
      }
    }
    for (y = poolY + 1; y < top; y++) this._setRaw(wx, y, wz, BLOCKS.WATER);
    var height = Math.max(2, top - poolY);
    this.waterfallMat = new THREE.MeshBasicMaterial({ map: this.waterTexture, transparent: true,
      opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, height), this.waterfallMat);
    mesh.position.set(wx + 0.55, poolY + height / 2, wz); mesh.rotation.y = Math.PI / 2; this.group.add(mesh);
  };

  // ---- palms, reefs, shells, chests --------------------------------------
  World.prototype._plantPalms = function (rnd) {
    var placed = 0, guard = 0;
    while (placed < 26 && guard++ < 1500) {
      var x = 8 + Math.floor(rnd() * (SIZE - 16)), z = 8 + Math.floor(rnd() * (SIZE - 16));
      if (this._heightAt(x, z) < 10) continue;
      var blocked = false;
      for (var v = 0; v < this.houses.length; v++) if (Math.abs(this.houses[v].x - x) < 4 && Math.abs(this.houses[v].z - z) < 4) blocked = true;
      if (blocked) continue;
      var ty = this._heightAt(x, z) + 1, trunk = 4 + Math.floor(rnd() * 3);
      for (var t = 0; t < trunk; t++, ty++) this._setRaw(x, ty, z, BLOCKS.PALM);
      this._canopy(x, ty, z); placed++;
    }
  };
  World.prototype._canopy = function (x, y, z) {
    var L = BLOCKS.LEAVES;
    this._setRaw(x, y, z, L); this._setRaw(x, y + 1, z, L);
    this._setRaw(x + 1, y, z, L); this._setRaw(x - 1, y, z, L); this._setRaw(x, y, z + 1, L); this._setRaw(x, y, z - 1, L);
    this._setRaw(x + 1, y - 1, z + 1, L); this._setRaw(x - 1, y - 1, z + 1, L);
    this._setRaw(x + 1, y - 1, z - 1, L); this._setRaw(x - 1, y - 1, z - 1, L);
  };
  World.prototype._scatterReef = function (rnd) {
    var placed = 0, guard = 0;
    while (placed < 40 && guard++ < 2000) {
      var x = 4 + Math.floor(rnd() * (SIZE - 8)), z = 4 + Math.floor(rnd() * (SIZE - 8)), h = this._heightAt(x, z);
      if (h < 2 || h > 6 || this._getRaw(x, h + 1, z) !== BLOCKS.WATER) continue;
      this._setRaw(x, h + 1, z, BLOCKS.CORAL); placed++;
    }
  };
  World.prototype._scatterShells = function (rnd) {
    var placed = 0, guard = 0;
    while (placed < 25 && guard++ < 1500) {
      var x = 4 + Math.floor(rnd() * (SIZE - 8)), z = 4 + Math.floor(rnd() * (SIZE - 8)), h = this._heightAt(x, z);
      if (h < 7 || h > 9 || this._getRaw(x, h, z) !== BLOCKS.SAND) continue;
      this._setRaw(x, h + 1, z, BLOCKS.SHELL); placed++;
    }
  };
  World.prototype._placeChests = function () {
    for (var i = 0; i < this.barSites.length; i++) {
      var s = this.barSites[i], y = this.worldHeight(s.x, s.z) + 1;
      this._setRaw(s.x, y, s.z, BLOCKS.CHEST); this.chestPositions.push({ x: s.x, y: y, z: s.z });
    }
  };

  // ---- chunk meshing (only exposed faces) --------------------------------
  World.prototype._visible = function (id, nb) {
    if (id === BLOCKS.WATER) return nb === 0;
    return nb === 0 || nb === BLOCKS.WATER;
  };
  World.prototype._buildAllChunks = function () {
    var n = SIZE / CHUNK;
    for (var cz = 0; cz < n; cz++) for (var cx = 0; cx < n; cx++) this._rebuildChunk(cx, cz);
  };
  World.prototype._rebuildChunk = function (cx, cz) {
    if (cx < 0 || cz < 0 || cx >= SIZE / CHUNK || cz >= SIZE / CHUNK) return;
    var key = cx + ':' + cz, old = this.chunks.get(key), o;
    if (old) {
      for (o = 0; o < old.length; o++) { if (old[o].parent) old[o].parent.remove(old[o]); old[o].geometry.dispose(); }
      this.chunks.delete(key);
    }
    var solid = new MeshBucket(true), water = new MeshBucket(true), leaves = new MeshBucket(false),
        lantern = new MeshBucket(false), chest = new MeshBucket(true);
    var x0 = cx * CHUNK, z0 = cz * CHUNK, x, y, z, f;
    for (y = 0; y < MAX_Y; y++) {
      for (z = z0; z < z0 + CHUNK; z++) {
        for (x = x0; x < x0 + CHUNK; x++) {
          var id = this._getRaw(x, y, z);
          if (!id) continue;
          var bucket = id === BLOCKS.WATER ? water : id === BLOCKS.LEAVES ? leaves :
                       id === BLOCKS.LANTERN ? lantern : id === BLOCKS.CHEST ? chest : solid;
          for (f = 0; f < 6; f++) {
            var face = FACES[f], ny = y + face.d[1];
            if (ny < 0 || !this._visible(id, this._getRaw(x + face.d[0], ny, z + face.d[2]))) continue;
            bucket.quad(x, y, z, face, bucket.hasUV ? (id === BLOCKS.CHEST ? [0, 0, 1, 1] : tileRect(tileFor(id, face.d[1]))) : null);
          }
        }
      }
    }
    var specs = [[solid, this.materials.solid, this.group], [water, this.materials.water, this.waterGroup],
                 [leaves, this.materials.leaves, this.group], [lantern, this.materials.lantern, this.group],
                 [chest, this.materials.chest, this.group]];
    var meshes = [];
    for (var s = 0; s < specs.length; s++) {
      var geo = specs[s][0].geometry();
      if (!geo) continue;
      var mesh = new THREE.Mesh(geo, specs[s][1]);
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      if (specs[s][0] === water) mesh.renderOrder = 2;
      specs[s][2].add(mesh); meshes.push(mesh);
    }
    this.chunks.set(key, meshes);
  };

  // ---- creatures: crabs on the flats, gulls above the islands ------------
  World.prototype._buildCreatures = function () {
    var crabMat = new THREE.MeshLambertMaterial({ color: 0x9c3f2c }), crabDark = new THREE.MeshLambertMaterial({ color: 0x7a2f22 });
    var bodyGeo = new THREE.BoxGeometry(0.52, 0.24, 0.66), legGeo = new THREE.BoxGeometry(0.36, 0.06, 0.06);
    var clawGeo = new THREE.BoxGeometry(0.18, 0.12, 0.14), i, k, side, cl;
    for (i = 0; i < 6; i++) {
      var g = new THREE.Group(); g.add(new THREE.Mesh(bodyGeo, crabMat));
      var legs = [];
      for (k = 0; k < 3; k++) {
        for (side = -1; side <= 1; side += 2) {
          var leg = new THREE.Mesh(legGeo, crabDark);
          leg.position.set(side * 0.36, -0.03, -0.2 + k * 0.2); leg.rotation.z = side * 0.3;
          g.add(leg); legs.push(leg);
        }
      }
      for (cl = -1; cl <= 1; cl += 2) {
        var claw = new THREE.Mesh(clawGeo, crabMat);
        claw.position.set(cl * 0.18, 0.02, 0.38); g.add(claw);
      }
      var site = this.barSites[i % this.barSites.length], radius = 1.4 + (i % 3) * 0.8, angle = i * 1.7;
      g.position.set(site.x + Math.cos(angle) * radius, 0, site.z + Math.sin(angle) * radius);
      this.creatureGroup.add(g);
      this.crabs.push({ g: g, legs: legs, site: site, angle: angle, radius: radius, speed: (i % 2 ? 1 : -1) * (0.5 + i * 0.12), phase: i * 1.3 });
    }
    var gullMat = new THREE.MeshLambertMaterial({ color: 0xf2f2ea }), wingMat = new THREE.MeshLambertMaterial({ color: 0xd8dde0 });
    var beakMat = new THREE.MeshLambertMaterial({ color: 0xe0a33c });
    var gullBody = new THREE.BoxGeometry(0.5, 0.34, 0.95), wingGeo = new THREE.BoxGeometry(1.25, 0.05, 0.4);
    var beakGeo = new THREE.BoxGeometry(0.12, 0.1, 0.2);
    wingGeo.translate(0.62, 0, 0);
    var centers = [MAIN, { x: 22, z: 24 }, { x: 104, z: 88 }, { x: 28, z: 102 }, { x: 102, z: 28 }];
    for (i = 0; i < 5; i++) {
      var gg = new THREE.Group(); gg.add(new THREE.Mesh(gullBody, gullMat));
      var beak = new THREE.Mesh(beakGeo, beakMat); beak.position.set(0, 0, 0.56); gg.add(beak);
      var wl = new THREE.Mesh(wingGeo, wingMat), wr = new THREE.Mesh(wingGeo, wingMat);
      wl.position.set(-0.18, 0.08, 0); wl.rotation.y = Math.PI; wr.position.set(0.18, 0.08, 0);
      gg.add(wl); gg.add(wr); this.creatureGroup.add(gg);
      this.gulls.push({ g: gg, wings: [wl, wr], center: centers[i], radius: 7 + i * 2.4, alt: 17 + i * 1.3, speed: 0.28 + i * 0.05, angle: i * 1.1, phase: i * 0.9 });
    }
  };

  // ---- per-frame update ---------------------------------------------------
  World.prototype.update = function (dt, tideLevel) {
    this.time += dt; var t = this.time, i, c, l;
    this.waterGroup.position.y = ((tideLevel === undefined || tideLevel === null) ? SEA_HIGH : tideLevel) - SEA_HIGH;
    for (i = 0; i < this.crabs.length; i++) {
      c = this.crabs[i]; c.angle += dt * c.speed * 0.55;
      var cxp = c.site.x + Math.cos(c.angle) * c.radius, czp = c.site.z + Math.sin(c.angle) * c.radius;
      c.g.position.set(cxp, this.worldHeight(cxp, czp) + 0.14 + Math.sin(t * 9 + c.phase) * 0.02, czp);
      c.g.rotation.y = -c.angle;
      for (l = 0; l < c.legs.length; l++) c.legs[l].rotation.x = Math.sin(t * 13 + c.phase + l * 0.9) * 0.45;
    }
    for (i = 0; i < this.gulls.length; i++) {
      var gu = this.gulls[i], flap = 0.15 + 0.5 * Math.abs(Math.sin(t * 7 + gu.phase));
      gu.angle += dt * gu.speed * 0.6;
      gu.g.position.set(gu.center.x + Math.cos(gu.angle) * gu.radius, gu.alt + Math.sin(t * 1.4 + gu.phase) * 1.1, gu.center.z + Math.sin(gu.angle) * gu.radius);
      gu.g.rotation.y = -gu.angle; gu.wings[0].rotation.z = flap; gu.wings[1].rotation.z = -flap;
    }
    if (this.waterfallMat) {
      this.waterTexture.offset.y = (this.waterTexture.offset.y - dt * 0.85) % 1;
      this.waterfallMat.opacity = 0.55 + 0.18 * Math.sin(t * 5.5);
    }
    if (this.materials && this.materials.lantern) {
      this.materials.lantern.color.setHSL(0.09, 0.9, 0.56 + 0.07 * Math.sin(t * 11) + 0.03 * Math.sin(t * 27));
    }
  };

  World.SIZE = SIZE; World.CHUNK = CHUNK; World.BLOCKS = BLOCKS;
  global.BLOCKS = BLOCKS; global.BLOCK_NAMES = BLOCK_NAMES; global.World = World;
})(typeof window !== 'undefined' ? window : this);
