// shots.js — the staged scenes behind ?shot=cover|title|hightide|treasure and &tide=low|high.
// Each one poses the real archipelago (no mock-ups): it puts the tide at a named point of its cycle,
// drops the beachcomber somewhere worth looking at, frames a camera by hand, and fills the HUD so the
// screenshot reads at a glance. window.__shotReady is set once the first staged frame has rendered.
import { AIR, SHELL } from './world.js';

/** Read the shot parameters from the page URL. */
export function readShot() {
  try {
    const params = new URLSearchParams(window.location.search);
    return { shot: params.get('shot'), tide: params.get('tide') };
  } catch (err) {
    return { shot: null, tide: null };
  }
}

const VIEWS = {
  // The hero frame: pier in the foreground, village and palms behind, bare flats and chests to the right.
  cover: {
    tide: 'low',
    pos: [67, 17.5, 103],
    target: [55, 9.4, 76],
    fov: 48,
    player: [62.5, 10.1, 80.4],
    facing: -2.1,
    sun: 4,
    shells: 7,
    hud: true,
  },
  // The title card: a slow orbit of the village, title overlay over the live scene.
  title: {
    tide: 'low',
    pos: [84, 24, 92],
    target: [51, 9, 64],
    fov: 50,
    player: [58, 10.1, 72],
    facing: -2.4,
    sun: 0,
    shells: 0,
    hud: false,
  },
  // High water: the sea at the stilt decks, the flats gone, the flood horn up.
  hightide: {
    tide: 'high',
    pos: [44, 14.5, 78],
    target: [58, 8.4, 60],
    fov: 52,
    player: [50, 10.1, 68],
    facing: 0.6,
    sun: 6,
    shells: 12,
    hud: true,
  },
  // Low water: chests bared on the sandbar, mid-break, with the causeway behind.
  treasure: {
    tide: 'low',
    pos: [66, 8.8, 88],
    target: [77, 5.4, 74],
    fov: 50,
    player: [76.2, 6.1, 70.2],
    facing: 0.62,
    sun: 3,
    shells: 9,
    hud: true,
  },
};

/** Toggle the three overlay screens; the rest of the HUD is handled by the caller. */
function overlays(which) {
  for (const id of ['title-screen', 'win-screen', 'lose-screen']) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('on', id === `${which}-screen`);
  }
}

/** Put the avatar exactly somewhere (snapped onto the top block), velocity cleared so it holds. */
function posePlayer(player, spot, facing) {
  const ground = player.world.topY(Math.floor(spot[0]), Math.floor(spot[2]));
  const y = ground >= 0 ? Math.max(spot[1], ground + 1.02) : spot[1];
  player.position.set(spot[0], y, spot[2]);
  player.velocity.set(0, 0, 0);
  player.facing = facing;
  player.avatar.position.set(spot[0], y, spot[2]);
  player.avatar.rotation.y = facing;
  player.camYaw = facing + Math.PI;
  player.onGround = true;
  player.highlight.visible = false;
}

/**
 * Stage a screenshot scene. `ctx` carries the live game objects, `shot` one of cover/title/hightide/
 * treasure and `tideOverride` an optional 'low' or 'high' from the query string.
 */
export function stageShot(ctx, shot, tideOverride) {
  const scene = VIEWS[shot] || VIEWS.cover;
  const { world, tide, sea, player, camera, state } = ctx;

  // 1. The water. Low or high is forced; a scene otherwise picks its own mark.
  const water = tideOverride === 'low' || tideOverride === 'high' ? tideOverride : scene.tide;
  tide.setPhase(water === 'high' ? 'high' : 'low');
  sea.update(0, tide.level);

  // 2. The beachcomber, posed and held still.
  player.frozen = true;
  player.keys.clear();
  posePlayer(player, scene.player, scene.facing);
  player.inWater = player.position.y < tide.level;
  player.depth = tide.level - player.position.y;

  // 3. The camera, placed by hand so the frame is composed rather than chased.
  camera.fov = scene.fov;
  camera.updateProjectionMatrix();
  camera.position.set(scene.pos[0], scene.pos[1], scene.pos[2]);
  camera.lookAt(scene.target[0], scene.target[1], scene.target[2]);
  const view = { pos: scene.pos, target: scene.target, fov: scene.fov, tide: water, shot };

  // 4. Score and overlays, so the HUD tells a story in the still.
  state.sun = scene.sun;
  state.shells = scene.shells;
  state.oxygen = shot === 'hightide' ? 46 : 100;
  state.health = 100;
  state.mode = shot === 'title' ? 'title' : 'playing';
  overlays(shot === 'title' ? 'title' : 'none');
  ctx.hud.setVisible(scene.hud);
  ctx.hud.select(5);

  // 5. A little evidence of work: one chest already prised open, splinters and sand in the air.
  const debris = ctx.spawnDebris;
  if (shot === 'treasure' && debris) {
    for (const chest of world.chests) {
      if (chest.x === 72 && chest.z === 72 && world.get(chest.x, chest.y, chest.z) !== AIR) {
        world.set(chest.x, chest.y, chest.z, AIR);
        chest.taken = true;
        debris(chest.x + 0.5, chest.y + 0.6, chest.z + 0.5, 0xffcf6a, 34, 3.6);
      }
    }
    for (const shell of world.shells.slice(0, 2)) {
      if (world.get(shell.x, shell.y, shell.z) === SHELL) world.set(shell.x, shell.y, shell.z, AIR);
    }
    debris(76.6, 6.4, 71.4, 0xf6dfae, 20, 2.6);
  }
  if (shot === 'cover' && debris) {
    debris(63.2, 10.4, 80.4, 0xffcf6a, 14, 2.2);
  }

  // 6. HUD copy that matches the moment.
  if (shot === 'hightide') {
    ctx.hud.alert('Full tide — the flats are gone', false, 60);
    ctx.hud.setObjective('Wait for the water to fall, then run the flats for sunstones.');
    state.oxygen = 46;
  } else if (shot === 'treasure') {
    ctx.hud.alert('Low water — chests bared', true, 60);
    ctx.hud.setObjective('Break the sunstone chests open. Twelve of them, then you are free.');
  } else if (shot === 'cover') {
    ctx.hud.setObjective('Break open 12 sunstone chests on the flats before the sea takes them back.');
  } else {
    ctx.hud.alert('The tide is the clock', true, 60);
  }
  ctx.hud.update({
    dt: 0.016,
    tide,
    sun: state.sun,
    shells: state.shells,
    oxygen: state.oxygen,
    health: state.health,
    aim: null,
  });

  return { shot, tide: water, view };
}

/** Tell the screenshot harness the staged frame has been drawn. */
export function markShotReady() {
  window.__shotReady = true;
}
