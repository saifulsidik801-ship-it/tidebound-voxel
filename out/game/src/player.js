// player.js — a third-person beachcomber: WASD walks the avatar, the mouse orbits the camera,
// space jumps or swims, left click breaks a block and right click places the hotbar block you are
// holding. The same file owns the voxel avatar (built from boxes, so it reads as part of the world),
// the aiming ray, and the little held-block cube in its hand.
import { AIR, BLOCK_INFO, HOTBAR, WORLD_Y } from './world.js';

const THREE = globalThis.THREE;

const HALF_W = 0.31;
const HEIGHT = 1.72;
const EYE = 1.46;
const GRAVITY = 24;
const WATER_GRAVITY = 9;
const JUMP = 8.1;
const WALK = 5.6;
const SWIM = 3.8;
const REACH = 7.0;

/** A raycast through the voxel grid: returns the first solid cell and the face normal it was hit on. */
export function raycastVoxel(world, origin, dir, maxDist = REACH) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : -1;
  const stepY = dir.y > 0 ? 1 : -1;
  const stepZ = dir.z > 0 ? 1 : -1;
  const tDeltaX = Math.abs(dir.x) < 1e-6 ? Infinity : Math.abs(1 / dir.x);
  const tDeltaY = Math.abs(dir.y) < 1e-6 ? Infinity : Math.abs(1 / dir.y);
  const tDeltaZ = Math.abs(dir.z) < 1e-6 ? Infinity : Math.abs(1 / dir.z);
  let tMaxX = Math.abs(dir.x) < 1e-6 ? Infinity : ((stepX > 0 ? x + 1 - origin.x : origin.x - x) / Math.abs(dir.x));
  let tMaxY = Math.abs(dir.y) < 1e-6 ? Infinity : ((stepY > 0 ? y + 1 - origin.y : origin.y - y) / Math.abs(dir.y));
  let tMaxZ = Math.abs(dir.z) < 1e-6 ? Infinity : ((stepZ > 0 ? z + 1 - origin.z : origin.z - z) / Math.abs(dir.z));
  let normal = { x: 0, y: 0, z: 0 };
  let dist = 0;
  for (let i = 0; i < 220 && dist <= maxDist; i++) {
    if (world.isSolid(x, y, z)) return { x, y, z, normal, dist };
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      dist = tMaxX;
      tMaxX += tDeltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      dist = tMaxY;
      tMaxY += tDeltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      z += stepZ;
      dist = tMaxZ;
      tMaxZ += tDeltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }
  }
  return null;
}

/** The voxel avatar: boots, tunic, arms, satchel, sun hat and a block in its hand. */
function buildAvatar() {
  const g = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ color: 0xf2c69b });
  const tunic = new THREE.MeshLambertMaterial({ color: 0x2c9a94 });
  const cloth = new THREE.MeshLambertMaterial({ color: 0xfdf0d2 });
  const straw = new THREE.MeshLambertMaterial({ color: 0xe9c275 });
  const boot = new THREE.MeshLambertMaterial({ color: 0x6b4a32 });
  const hair = new THREE.MeshLambertMaterial({ color: 0x4a3222 });

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.22), cloth);
  legL.position.set(-0.14, 0.32, 0);
  const legR = legL.clone();
  legR.position.x = 0.14;
  const bootL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.28), boot);
  bootL.position.set(-0.14, 0.07, 0.03);
  const bootR = bootL.clone();
  bootR.position.x = 0.14;

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.6, 0.32), tunic);
  body.position.y = 0.94;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.09, 0.34), boot);
  belt.position.y = 0.68;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.3), cloth);
  collar.position.y = 1.24;

  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.54, 0.18), tunic);
  armL.position.set(-0.35, 1.02, 0);
  const armR = armL.clone();
  armR.position.x = 0.35;
  const handL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.2), skin);
  handL.position.y = -0.32;
  const handR = handL.clone();
  armL.add(handL);
  armR.add(handR);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.4), skin);
  head.position.y = 1.5;
  const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.42), hair);
  fringe.position.y = 1.68;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.05, 12), straw);
  brim.position.y = 1.74;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.22, 12), straw);
  crown.position.y = 1.85;
  const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.02), hair);
  eyes.position.set(0, 1.53, 0.21);

  const satchel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.16), boot);
  satchel.position.set(0, 0.98, -0.24);

  const held = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshLambertMaterial({ color: 0xe8c179 }));
  held.position.set(0.4, 0.72, 0.16);
  held.rotation.set(0.2, 0.4, 0.1);

  g.add(legL, legR, bootL, bootR, body, belt, collar, armL, armR, head, fringe, brim, crown, eyes, satchel, held);
  g.userData = { legL, legR, armL, armR, held, brim, crown };
  return g;
}

export class Player {
  constructor(world, camera, canvas) {
    this.world = world;
    this.camera = camera;
    this.canvas = canvas;

    this.position = new THREE.Vector3(world.spawn.x, world.spawn.y, world.spawn.z);
    this.velocity = new THREE.Vector3();
    this.facing = Math.PI;
    this.onGround = false;
    this.inWater = false;
    this.headUnder = false;
    this.depth = 0;

    this.camYaw = Math.PI * 0.82;
    this.camPitch = -0.22;
    this.camDist = 9.2;

    this.slot = 0;
    this.onBreak = null;
    this.onPlace = null;
    this.onSelect = null;
    this.locked = false;
    this.frozen = false;
    this.clock = 0;
    this.walkPhase = 0;
    this.fallPeak = this.position.y;
    this.lastFall = 0;
    this.aim = null;
    this.breakCooldown = 0;
    this.buildCooldown = 0;
    this.keys = new Set();
    this.sweep = new THREE.Vector3();

    this.avatar = buildAvatar();
    this.avatar.position.copy(this.position);
    this.avatar.rotation.y = this.facing;
    this.group = new THREE.Group();
    this.group.add(this.avatar);

    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
      new THREE.LineBasicMaterial({ color: 0xfff0bc, transparent: true, opacity: 0.75 })
    );
    this.highlight.visible = false;
    this.group.add(this.highlight);

    this.bindInput();
    this.applySlot(this.slot, true);
  }

  /* ---------------- input ---------------- */

  bindInput() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') e.preventDefault();
      this.keys.add(e.code);
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (digit) this.applySlot(Number(digit[1]) - 1);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.frozen) return;
      if (!this.locked) {
        this.canvas.requestPointerLock();
        return;
      }
      if (e.button === 0) this.hit();
      else if (e.button === 2) this.build();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (this.frozen) return;
      if (!this.locked) return;
      this.camYaw -= e.movementX * 0.0032;
      this.camPitch = Math.max(-0.95, Math.min(0.5, this.camPitch - e.movementY * 0.0026));
    });
    this.canvas.addEventListener('wheel', (e) => {
      if (this.frozen) return;
      e.preventDefault();
      const dir = e.deltaY > 0 ? 1 : -1;
      this.applySlot((this.slot + dir + HOTBAR.length) % HOTBAR.length);
    }, { passive: false });
  }

  applySlot(index, silent = false) {
    this.slot = ((index % HOTBAR.length) + HOTBAR.length) % HOTBAR.length;
    const id = HOTBAR[this.slot];
    const info = BLOCK_INFO[id];
    this.avatar.userData.held.material.color.set(info.color);
    if (!silent && this.onSelect) this.onSelect(this.slot, id);
  }

  get heldBlock() {
    return HOTBAR[this.slot];
  }

  /* ---------------- actions ---------------- */

  /** Break the block under the crosshair. */
  hit() {
    if (this.breakCooldown > 0) return;
    this.breakCooldown = 0.16;
    const target = this.pick();
    if (!target) return;
    const result = this.world.breakBlock(target.x, target.y, target.z);
    if (result.kind !== 'none' && this.onBreak) this.onBreak(result, target);
  }

  /** Place the held block against the face under the crosshair. */
  build() {
    if (this.buildCooldown > 0) return;
    this.buildCooldown = 0.18;
    const target = this.pick();
    if (!target) return;
    const x = target.x + target.normal.x;
    const y = target.y + target.normal.y;
    const z = target.z + target.normal.z;
    if (this.overlapsPlayer(x, y, z)) return;
    const placed = this.world.placeBlock(x, y, z, this.heldBlock);
    if (placed && this.onPlace) this.onPlace(x, y, z, this.heldBlock);
  }

  /** The voxel the crosshair is over, if any. */
  pick() {
    return this.aim;
  }

  /** Would a block at this cell intersect the avatar's body? */
  overlapsPlayer(x, y, z) {
    const p = this.position;
    return (
      x + 1 > p.x - HALF_W && x < p.x + HALF_W &&
      z + 1 > p.z - HALF_W && z < p.z + HALF_W &&
      y + 1 > p.y && y < p.y + HEIGHT
    );
  }

  /* ---------------- physics ---------------- */

  /** True when the avatar's box overlaps any solid voxel at this spot. */
  collides(px, py, pz) {
    const x0 = Math.floor(px - HALF_W);
    const x1 = Math.floor(px + HALF_W);
    const y0 = Math.floor(py + 0.02);
    const y1 = Math.floor(py + HEIGHT);
    const z0 = Math.floor(pz - HALF_W);
    const z1 = Math.floor(pz + HALF_W);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (this.world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  update(dt, tideLevel) {
    if (this.frozen) this.keys.clear();
    const keys = this.keys;
    this.clock += dt;
    this.breakCooldown = Math.max(0, this.breakCooldown - dt);
    this.buildCooldown = Math.max(0, this.buildCooldown - dt);

    const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const jump = keys.has('Space');
    if (keys.has('KeyQ')) this.camYaw += dt * 1.7;
    if (keys.has('KeyE')) this.camYaw -= dt * 1.7;
    if (keys.has('KeyZ')) this.camDist = Math.min(16, this.camDist + dt * 8);
    if (keys.has('KeyX')) this.camDist = Math.max(4.5, this.camDist - dt * 8);

    const p = this.position;
    this.depth = tideLevel - p.y;
    this.inWater = this.depth > 0.35;
    const swimming = this.depth > 1.0;
    this.headUnder = tideLevel > p.y + EYE;

    const speed = swimming ? SWIM : WALK;
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    let wishX = forward * sinY + strafe * cosY;
    let wishZ = forward * cosY - strafe * sinY;
    const len = Math.hypot(wishX, wishZ);
    if (len > 0.0001) {
      wishX /= len;
      wishZ /= len;
      this.facing = Math.atan2(wishX, wishZ);
    }

    // Current: while the tide climbs over the flats, the sea shoves you toward open water.
    let pushX = 0;
    let pushZ = 0;
    if (this.sweep.lengthSq() > 0.0001) {
      pushX = this.sweep.x;
      pushZ = this.sweep.z;
    }

    const accel = this.inWater ? 12 : 22;
    const targetX = wishX * speed + pushX;
    const targetZ = wishZ * speed + pushZ;
    this.velocity.x += (targetX - this.velocity.x) * Math.min(1, accel * dt);
    this.velocity.z += (targetZ - this.velocity.z) * Math.min(1, accel * dt);

    // Vertical: gravity, swimming buoyancy, jumping.
    if (this.inWater) {
      const floatTarget = tideLevel - 1.05;
      const diff = floatTarget - p.y;
      this.velocity.y += Math.max(-3.2, Math.min(3.4, diff * 5.5)) * dt * 2.2;
      if (jump) this.velocity.y += 12 * dt;
      // Shallow water still lets you scramble up onto a deck or a sandbank.
      if (jump && this.depth < 1.6) this.velocity.y = Math.max(this.velocity.y, 6.6);
      this.velocity.y -= WATER_GRAVITY * dt * 0.35;
      this.velocity.y = Math.max(-3.4, Math.min(4.2, this.velocity.y));
    } else {
      this.velocity.y -= GRAVITY * dt;
      if (jump && this.onGround) {
        this.velocity.y = JUMP;
        this.onGround = false;
      }
    }
    this.velocity.y = Math.max(-32, this.velocity.y);

    // Move one axis at a time so a wall stops you cleanly; step up onto single blocks.
    const wasGround = this.onGround;
    const dx = this.velocity.x * dt;
    const dz = this.velocity.z * dt;
    const stepX = this.moveAxis('x', dx);
    if (stepX.blocked && (wasGround || this.inWater)) {
      if (!this.collides(p.x, p.y + 1.02, p.z) && !this.collides(p.x + dx, p.y + 1.02, p.z)) {
        p.y += 1.02;
        this.moveAxis('x', dx);
      }
    }
    this.moveAxis('z', dz);
    this.moveAxis('y', this.velocity.y * dt);

    // Falling from a height costs footing; walking down a dune does not.
    if (!this.onGround) {
      this.fallPeak = Math.max(this.fallPeak, p.y);
    } else {
      if (!wasGround && !this.inWater) {
        const drop = this.fallPeak - p.y;
        if (drop > 5) this.lastFall = Math.min(45, (drop - 5) * 8);
      }
      this.fallPeak = p.y;
    }

    // Keep the walker on the map and out of the void.
    p.x = Math.max(1.2, Math.min(126.8, p.x));
    p.z = Math.max(1.2, Math.min(126.8, p.z));
    if (p.y < -2 || p.y > WORLD_Y + 6) this.respawn();

    // Avatar: position, facing and a walk cycle whose speed follows the actual pace.
    const moving = Math.hypot(this.velocity.x, this.velocity.z) > 0.4;
    this.walkPhase += dt * (moving ? Math.hypot(this.velocity.x, this.velocity.z) * 2.1 + 2 : 3);
    const swing = moving && this.onGround ? Math.sin(this.walkPhase) * 0.55 : Math.sin(this.walkPhase) * 0.08;
    const ud = this.avatar.userData;
    ud.legL.rotation.x = swing;
    ud.legR.rotation.x = -swing;
    ud.armL.rotation.x = -swing * 0.8;
    ud.armR.rotation.x = swing * 0.8 + (this.inWater ? 0.4 : 0);
    this.avatar.position.set(p.x, p.y, p.z);
    const face = this.facing;
    this.avatar.rotation.y += Math.atan2(Math.sin(face - this.avatar.rotation.y), Math.cos(face - this.avatar.rotation.y)) * Math.min(1, dt * 14);
    this.avatar.position.y += this.onGround ? Math.abs(Math.sin(this.walkPhase * 0.5)) * 0.02 : 0;

    // Held block bobs while you walk.
    ud.held.position.y = 0.72 + Math.sin(this.walkPhase * 0.9) * 0.03;
  }

  /** Move along one axis; returns whether something blocked the way. */
  moveAxis(axis, delta) {
    if (delta === 0) return { blocked: false };
    const p = this.position;
    const before = p[axis];
    p[axis] += delta;
    if (this.collides(p.x, p.y, p.z)) {
      p[axis] = before;
      if (axis === 'y') {
        if (delta < 0) this.onGround = true;
        this.velocity.y = 0;
      } else {
        this.velocity[axis] = 0;
      }
      return { blocked: true };
    }
    if (axis === 'y') {
      if (delta < 0) this.onGround = false;
      if (delta < 0 && this.collides(p.x, p.y - 0.06, p.z)) this.onGround = true;
    }
    return { blocked: false };
  }

  respawn() {
    const s = this.world.spawn;
    this.position.set(s.x, s.y, s.z);
    this.velocity.set(0, 0, 0);
  }

  /* ---------------- camera ---------------- */

  /** The crosshair ray: from the camera through the middle of the screen. */
  updateAim() {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    this.aim = raycastVoxel(this.world, this.camera.position, dir, REACH);
    if (this.aim) {
      this.highlight.visible = true;
      this.highlight.position.set(this.aim.x + 0.5, this.aim.y + 0.5, this.aim.z + 0.5);
    } else {
      this.highlight.visible = false;
    }
    return this.aim;
  }

  /** Orbit the camera around the avatar, pulling it in when a block would cut the view. */
  updateCamera(dt, camera) {
    const target = new THREE.Vector3(this.position.x, this.position.y + 1.32, this.position.z);
    const dist = this.obstructedDistance(target, this.camDist);
    const cp = Math.cos(this.camPitch);
    const desired = new THREE.Vector3(
      target.x - Math.sin(this.camYaw) * cp * dist,
      target.y - Math.sin(this.camPitch) * dist + 0.5,
      target.z - Math.cos(this.camYaw) * cp * dist
    );
    desired.y = Math.max(desired.y, 0.8);
    if (dt <= 0) camera.position.copy(desired);
    else camera.position.lerp(desired, 1 - Math.exp(-dt * 11));
    camera.lookAt(target);
  }

  /** Walk the camera boom backwards and stop at the first solid block. */
  obstructedDistance(target, wanted) {
    const cp = Math.cos(this.camPitch);
    const dir = new THREE.Vector3(-Math.sin(this.camYaw) * cp, -Math.sin(this.camPitch), -Math.cos(this.camYaw) * cp).normalize();
    const hit = raycastVoxel(this.world, target, dir, wanted);
    if (hit) return Math.max(2.2, hit.dist - 0.35);
    return wanted;
  }
}
