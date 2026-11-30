/* player.js — TIDEBOUND first-person controller.
   Pointer-lock look, voxel AABB collision, mining/placing, hotbar, health + oxygen.
   Classic script: exposes global Player (needs global THREE and BLOCKS). */

(function (global) {
  'use strict';
  var THREE = global.THREE;
  if (!THREE) throw new Error('player.js: THREE must be loaded first');

  var HALF = 0.3;          // player half-width
  var HEIGHT = 1.8;        // full body height
  var EYE = 1.6;           // eye height above feet
  var WALK = 6;            // blocks per second on land
  var SWIM = 3;            // blocks per second submerged
  var GRAVITY = 22;
  var WATER_GRAVITY = 7;
  var JUMP = 8.0;          // clears one block comfortably
  var SWIM_UP = 3.6;
  var MAX_OXYGEN = 100;
  var MAX_HEALTH = 100;
  var REACH = 6;

  // key alias lists so main.js can pass either a key map or a Set of codes
  var KEYS = {
    forward: ['KeyW', 'w', 'ArrowUp'],
    back: ['KeyS', 's', 'ArrowDown'],
    left: ['KeyA', 'a', 'ArrowLeft'],
    right: ['KeyD', 'd', 'ArrowRight'],
    jump: ['Space', ' ']
  };

  function held(input, action) {
    if (!input) return false;
    if (input[action] === true) return true;
    var keys = (input.keys && typeof input.keys !== 'function') ? input.keys : input;
    if (!keys) return false;
    var codes = KEYS[action], i;
    if (typeof keys.has === 'function') {
      if (keys.has(action)) return true;
      for (i = 0; i < codes.length; i++) if (keys.has(codes[i])) return true;
      return false;
    }
    if (keys[action] === true) return true;
    for (i = 0; i < codes.length; i++) if (keys[codes[i]] === true) return true;
    return false;
  }

  function Player(world, startPosition) {
    this.world = world;
    var sp = startPosition || (world && world.spawnPoint) || { x: 0, y: 20, z: 0 };
    this.position = new THREE.Vector3(sp.x, sp.y, sp.z);
    this.velocity = new THREE.Vector3();
    this.startPosition = this.position.clone();

    this.yaw = 0;
    this.pitch = 0;
    this.sensitivity = 0.0022;

    this.onGround = false;
    this.inWater = false;
    this.headUnderwater = false;

    this.health = MAX_HEALTH;
    this.oxygen = MAX_OXYGEN;
    this.isDead = false;

    this.selectedSlot = 0;
    this.inventory = [];
    for (var i = 0; i < 9; i++) this.inventory.push({ blockId: 0, count: 0 });
    var B = global.BLOCKS || {};
    var starter = [[B.SAND, 12], [B.GRASS, 8], [B.PLANK, 16], [B.PALM, 10]];
    for (var s = 0; s < starter.length; s++) {
      if (starter[s][0]) this.inventory[s] = { blockId: starter[s][0], count: starter[s][1] };
    }

    this.camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.08, 500);
    this.camera.rotation.order = 'YXZ';
    this.onChestClick = null;      // main.js sets this; receives {x,y,z}
    this.canvas = null;
    this.locked = false;
    this._bindings = null;
  }

  // ---- pointer lock, look, mouse actions, hotbar keys ---------------------
  Player.prototype.attach = function (canvas) {
    var self = this;
    this.canvas = canvas;

    var onMove = function (e) {
      if (!self.locked) return;
      self.yaw -= e.movementX * self.sensitivity;
      self.pitch -= e.movementY * self.sensitivity;
      var lim = Math.PI / 2 - 0.02;
      self.pitch = Math.max(-lim, Math.min(lim, self.pitch));
    };
    var onLock = function () {
      self.locked = document.pointerLockElement === canvas;
    };
    var onDown = function (e) {
      if (!self.locked) return;
      if (e.button === 0) { self.mine(); e.preventDefault(); }
      else if (e.button === 2) { self.place(); e.preventDefault(); }
    };
    var onClick = function () {
      if (!self.locked && canvas.requestPointerLock) canvas.requestPointerLock();
    };
    var onKey = function (e) {
      var m = /^(?:Digit)?([1-9])$/.exec(e.code || '') || /^([1-9])$/.exec(e.key || '');
      if (m) self.selectedSlot = Number(m[1]) - 1;
    };
    var onContext = function (e) { e.preventDefault(); };

    canvas.addEventListener('click', onClick);
    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('contextmenu', onContext);
    document.addEventListener('pointerlockchange', onLock);
    document.addEventListener('mousemove', onMove);
    document.addEventListener('keydown', onKey);
    this._bindings = { onMove: onMove, onLock: onLock, onDown: onDown, onClick: onClick, onKey: onKey, onContext: onContext };
    return this;
  };

  // ---- inventory ----------------------------------------------------------
  Player.prototype.addBlock = function (id, n) {
    if (!id) return false;
    n = n === undefined ? 1 : n;
    var i;
    for (i = 0; i < this.inventory.length; i++) {
      if (this.inventory[i].blockId === id && this.inventory[i].count > 0) {
        this.inventory[i].count += n; return true;
      }
    }
    for (i = 0; i < this.inventory.length; i++) {
      if (this.inventory[i].count <= 0) { this.inventory[i] = { blockId: id, count: n }; return true; }
    }
    return false;
  };
  Player.prototype.getSelectedBlock = function () {
    var slot = this.inventory[this.selectedSlot];
    return slot && slot.count > 0 ? slot.blockId : 0;
  };

  // ---- health / oxygen ----------------------------------------------------
  Player.prototype.takeDamage = function (n) {
    if (this.isDead) return;
    this.health = Math.max(0, this.health - (n || 0));
    if (this.health <= 0) { this.health = 0; this.isDead = true; }
  };
  Player.prototype.heal = function (n) {
    this.health = Math.min(MAX_HEALTH, this.health + (n || 0));
    if (this.health > 0) this.isDead = false;
  };
  Player.prototype.sweptByTide = function (pushDirection, damage) {
    if (pushDirection) {
      this.velocity.x += (pushDirection.x || 0) * 5;
      this.velocity.z += (pushDirection.z || 0) * 5;
      this.velocity.y = Math.max(this.velocity.y, 3.5);
    }
    this.takeDamage(damage === undefined ? 12 : damage);
  };

  // ---- collision helpers --------------------------------------------------
  Player.prototype._aabbRange = function () {
    var p = this.position, e = 1e-4;
    return {
      x0: Math.floor(p.x - HALF + e), x1: Math.floor(p.x + HALF - e),
      y0: Math.floor(p.y + e), y1: Math.floor(p.y + HEIGHT - e),
      z0: Math.floor(p.z - HALF + e), z1: Math.floor(p.z + HALF - e)
    };
  };
  Player.prototype._collides = function () {
    var r = this._aabbRange();
    for (var y = r.y0; y <= r.y1; y++)
      for (var z = r.z0; z <= r.z1; z++)
        for (var x = r.x0; x <= r.x1; x++)
          if (this.world.isSolid(x, y, z)) return true;
    return false;
  };
  Player.prototype._moveAxis = function (axis, amount) {
    if (!amount) return;
    this.position[axis] += amount;
    if (!this._collides()) return;
    if (axis === 'y') {
      if (amount < 0) {
        this.position.y = Math.ceil(this.position.y - 1e-6);
        this.onGround = true;
      } else {
        this.position.y = Math.floor(this.position.y + HEIGHT) - HEIGHT - 1e-4;
      }
      this.velocity.y = 0;
    } else {
      if (amount > 0) this.position[axis] = Math.floor(this.position[axis] + HALF) - HALF - 1e-4;
      else this.position[axis] = Math.ceil(this.position[axis] - HALF) + HALF + 1e-4;
      this.velocity[axis] = 0;
    }
    if (this._collides()) this.position[axis] -= amount;   // safety
  };

  // ---- voxel DDA raycast --------------------------------------------------
  Player.prototype._raycast = function (maxDist) {
    maxDist = maxDist || REACH;
    var ox = this.position.x, oy = this.position.y + EYE, oz = this.position.z;
    var cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    var sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    var dx = -sy * cp, dy = sp, dz = -cy * cp;
    var x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    var stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    var stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
    var stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    var tDeltaX = dx ? Math.abs(1 / dx) : Infinity;
    var tDeltaY = dy ? Math.abs(1 / dy) : Infinity;
    var tDeltaZ = dz ? Math.abs(1 / dz) : Infinity;
    var tMaxX = dx ? (stepX > 0 ? (x + 1 - ox) : (ox - x)) / Math.abs(dx) : Infinity;
    var tMaxY = dy ? (stepY > 0 ? (y + 1 - oy) : (oy - y)) / Math.abs(dy) : Infinity;
    var tMaxZ = dz ? (stepZ > 0 ? (z + 1 - oz) : (oz - z)) / Math.abs(dz) : Infinity;
    var nx = 0, ny = 0, nz = 0, t = 0;

    for (var i = 0; i < 128; i++) {
      if (this.world.isSolid(x, y, z)) {
        return { x: x, y: y, z: z, id: this.world.getBlock(x, y, z), normal: [nx, ny, nz] };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX; nx = -stepX; ny = 0; nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY; nx = 0; ny = -stepY; nz = 0;
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; nx = 0; ny = 0; nz = -stepZ;
      }
      if (t > maxDist) break;
    }
    return null;
  };

  Player.prototype._intersectsBlock = function (bx, by, bz) {
    var p = this.position;
    return bx < p.x + HALF && bx + 1 > p.x - HALF &&
           by < p.y + HEIGHT && by + 1 > p.y &&
           bz < p.z + HALF && bz + 1 > p.z - HALF;
  };

  // ---- mining / placing ---------------------------------------------------
  Player.prototype.mine = function () {
    var hit = this._raycast(REACH);
    if (!hit) return null;
    var B = global.BLOCKS || {};
    if (hit.id === B.CHEST) {                       // chests are collected, not broken
      if (typeof this.onChestClick === 'function') this.onChestClick({ x: hit.x, y: hit.y, z: hit.z });
      return hit;
    }
    this.world.setBlock(hit.x, hit.y, hit.z, 0);
    this.addBlock(hit.id, 1);
    return hit;
  };
  Player.prototype.place = function () {
    var hit = this._raycast(REACH);
    if (!hit || !hit.normal) return null;
    var bx = hit.x + hit.normal[0], by = hit.y + hit.normal[1], bz = hit.z + hit.normal[2];
    if (this.world.getBlock(bx, by, bz) !== 0) return null;
    if (this._intersectsBlock(bx, by, bz)) return null;
    var id = this.getSelectedBlock();
    if (!id) return null;
    this.world.setBlock(bx, by, bz, id);
    var slot = this.inventory[this.selectedSlot];
    slot.count--;
    if (slot.count <= 0) { slot.count = 0; slot.blockId = 0; }
    return { x: bx, y: by, z: bz, id: id };
  };

  // ---- frame update -------------------------------------------------------
  Player.prototype.update = function (dt, input, waterLevel) {
    dt = Math.max(0, Math.min(dt || 0, 0.1));
    var level = (waterLevel === undefined || waterLevel === null) ? this.world.seaLevelHigh : waterLevel;
    var feet = this.position.y;
    this.inWater = feet + 0.6 < level;
    this.headUnderwater = feet + EYE < level;

    // desired horizontal movement, relative to yaw
    var fwd = (held(input, 'forward') ? 1 : 0) - (held(input, 'back') ? 1 : 0);
    var str = (held(input, 'right') ? 1 : 0) - (held(input, 'left') ? 1 : 0);
    var speed = this.headUnderwater ? SWIM * 0.9 : (this.inWater ? SWIM : WALK);
    var mx = 0, mz = 0;
    if (fwd || str) {
      var sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      mx = -sy * fwd + cy * str;
      mz = -cy * fwd - sy * str;
      var len = Math.hypot(mx, mz);
      mx = mx / len * speed; mz = mz / len * speed;
    }
    this.velocity.x = mx;
    this.velocity.z = mz;

    // jump / swim up
    if (held(input, 'jump')) {
      if (this.inWater) this.velocity.y = SWIM_UP;
      else if (this.onGround) this.velocity.y = JUMP;
    }

    // gravity, weaker in water
    this.velocity.y -= (this.inWater ? WATER_GRAVITY : GRAVITY) * dt;
    if (this.inWater) this.velocity.y = Math.max(this.velocity.y, -4);
    this.velocity.y = Math.max(this.velocity.y, -30);

    // integrate with per-axis collision resolution
    this.onGround = false;
    this._moveAxis('x', this.velocity.x * dt);
    this._moveAxis('z', this.velocity.z * dt);
    this._moveAxis('y', this.velocity.y * dt);

    // oxygen and drowning damage
    if (this.headUnderwater) {
      this.oxygen -= 14 * dt;
      if (this.oxygen <= 0) { this.oxygen = 0; this.takeDamage(12 * dt); }
    } else {
      this.oxygen = Math.min(MAX_OXYGEN, this.oxygen + 30 * dt);
    }

    // camera follows eye
    this.camera.position.set(this.position.x, this.position.y + EYE, this.position.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  };

  Player.prototype.eyePosition = function () {
    return new THREE.Vector3(this.position.x, this.position.y + EYE, this.position.z);
  };

  global.Player = Player;
  if (typeof module !== 'undefined' && module.exports) module.exports = Player;
})(typeof window !== 'undefined' ? window : this);
