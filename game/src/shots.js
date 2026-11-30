#!/usr/bin/env node
/* shots.js — headless screenshot staging for TIDEBOUND (Playwright + tiny static server).
   Usage: node game/src/shots.js [cover|title|hightide|treasure|1|2|3|4] */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

let chromium;
let executablePath;
try {
  ({ chromium } = require('playwright'));
} catch (err) {
  try {
    ({ chromium } = require('/home/hatch/workspace/makefun/gca-shots/node_modules/playwright-core'));
    executablePath = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
  } catch (fallbackErr) {
    console.error("ERROR: missing module 'playwright' (and the VM's playwright-core fallback). Install with:");
    console.error('  npm install --no-save playwright && npx playwright install chromium');
    process.exit(1);
  }
}

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const GAME_DIR = path.join(REPO_ROOT, 'game');
const SHOTS_DIR = path.join(REPO_ROOT, 'screenshots');
const VIEWPORT = { width: 1280, height: 720 };
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8'
};

// Runs inside the page, so it must be self-contained.
function stageShot(shot) {
  const T = window.__tidebound;
  if (!T) throw new Error('window.__tidebound is missing');
  const world = T.world;
  const player = T.player;
  const camera = T.camera;
  const WATER = (window.BLOCKS && window.BLOCKS.WATER) || 10;

  const air = (x, y, z) => world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) === 0;
  const place = (x, z) => {
    const y = world.worldHeight(x, z) + 1.05;
    T.teleport(x, y, z);
    return y;
  };
  const aim = (tx, ty, tz) => {
    const dx = tx - player.position.x;
    const dz = tz - player.position.z;
    const dy = ty - (player.position.y + 1.6);
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz) || 1e-4);
  };

  if (shot === 'title') return 'title';

  T.startGame();

  if (shot === 'cover') {
    T.setTide('low');
    T.setSunstones(0);
    const houses = world.houses || [];
    let cx = world.spawnPoint.x;
    let cz = world.spawnPoint.z;
    if (houses.length) {
      cx = 0; cz = 0;
      for (const h of houses) { cx += h.x; cz += h.z; }
      cx /= houses.length;
      cz /= houses.length;
    }
    const baseH = world.worldHeight(cx, cz);
    let best = null;
    let bestScore = -1e9;
    for (let r = 14; r <= 30; r += 2) {
      for (let a = 0; a < 24; a++) {
        const ang = (a * Math.PI) / 12;
        const x = cx + Math.cos(ang) * r;
        const z = cz + Math.sin(ang) * r;
        if (x < 6 || z < 6 || x > 122 || z > 122) continue;
        const h = world.worldHeight(Math.floor(x), Math.floor(z));
        const feet = h + 1.05;
        const eye = feet + 1.6;
        if (!air(x, feet + 0.5, z) || !air(x, eye, z)) continue;
        let clear = 0;
        for (let s = 1; s <= 16; s++) {
          const t = s / 16;
          if (t > 0.9) continue;
          const id = world.getBlock(
            Math.floor(x + (cx - x) * t),
            Math.floor(eye + (baseH + 2.2 - eye) * t),
            Math.floor(z + (cz - z) * t)
          );
          if (id === 0 || id === WATER) clear++;
        }
        const score = clear * 2 + (h - baseH) * 0.6 - Math.abs(r - 22) * 0.25;
        if (score > bestScore) { bestScore = score; best = { x, z, y: feet }; }
      }
    }
    if (!best) best = { x: world.spawnPoint.x, z: world.spawnPoint.z, y: world.worldHeight(world.spawnPoint.x, world.spawnPoint.z) + 1.05 };
    T.teleport(best.x, best.y, best.z);
    aim(cx, baseH + 2.2, cz);
    player.pitch -= 0.02;
    camera.fov = 76;
    camera.updateProjectionMatrix();
    return 'cover';
  }

  if (shot === 'hightide') {
    T.setTide('high');
    const hhouses = world.houses || [];
    let vx = world.spawnPoint.x;
    let vz = world.spawnPoint.z;
    if (hhouses.length) {
      vx = 0; vz = 0;
      for (const h of hhouses) { vx += h.x; vz += h.z; }
      vx /= hhouses.length;
      vz /= hhouses.length;
    }
    let best = null;
    let bestScore = -1e9;
    for (let x = 8; x < 120; x += 2) {
      for (let z = 8; z < 120; z += 2) {
        const h = world.worldHeight(x, z);
        if (h < 9) continue;
        let flooded = 0;
        for (let a = -9; a <= 9; a += 3) {
          for (let b = -9; b <= 9; b += 3) {
            if (world.worldHeight(x + a, z + b) <= 7) flooded++;
          }
        }
        const score = flooded * 2 - Math.hypot(x - vx, z - vz) * 0.15;
        if (score > bestScore) { bestScore = score; best = { x, z }; }
      }
    }
    if (!best) best = { x: world.spawnPoint.x, z: world.spawnPoint.z };
    place(best.x, best.z);

    const dirs = [[10, 0], [-10, 0], [0, 10], [0, -10], [7, 7], [-7, -7], [7, -7], [-7, 7]];
    let lowDir = dirs[0];
    let lowH = Infinity;
    for (const d of dirs) {
      const hh = world.worldHeight(best.x + d[0], best.z + d[1]);
      if (hh < lowH) { lowH = hh; lowDir = d; }
    }
    player.yaw = Math.atan2(-lowDir[0], -lowDir[1]);
    player.pitch = -0.17;
    camera.fov = 76;
    camera.updateProjectionMatrix();
    return 'hightide';
  }

  // treasure: pick the most open approach to any chest
  T.setTide('low');
  T.setSunstones(11);
  const chests = world.chestPositions || [];
  let pick = null;
  for (const c of chests) {
    for (let k = 0; k < 12; k++) {
      const ang = (k * Math.PI) / 6;
      const px = c.x + 0.5 + Math.cos(ang) * 3.1;
      const pz = c.z + 0.5 + Math.sin(ang) * 3.1;
      const gy = world.worldHeight(Math.floor(px), Math.floor(pz)) + 1.05;
      const eyeY = gy + 1.6;
      if (!air(px, gy + 0.4, pz) || !air(px, eyeY, pz)) continue;

      let blocked = false;
      for (let s = 1; s <= 12; s++) {
        const t = s / 12;
        if (t > 0.85) continue;
        const id = world.getBlock(
          Math.floor(px + (c.x + 0.5 - px) * t),
          Math.floor(eyeY + (c.y + 0.5 - eyeY) * t),
          Math.floor(pz + (c.z + 0.5 - pz) * t)
        );
        if (id !== 0 && id !== WATER) { blocked = true; break; }
      }
      if (blocked) continue;

      const score = Math.abs(gy - c.y) + Math.abs(px - c.x) * 0.01;
      if (!pick || score < pick.score) pick = { c, x: px, y: gy, z: pz, score };
    }
  }
  if (pick) {
    T.teleport(pick.x, pick.y, pick.z);
    aim(pick.c.x + 0.5, pick.c.y + 0.55, pick.c.z + 0.5);
    camera.fov = 56;
    camera.updateProjectionMatrix();
  }
  return 'treasure';
}

const SHOTS = [
  { key: 'cover', file: '1-cover.jpg', wait: 2000 },
  { key: 'title', file: '2-title.jpg', wait: 2200 },
  { key: 'hightide', file: '3-hightide.jpg', wait: 2500 },
  { key: 'treasure', file: '4-treasure.jpg', wait: 2200 }
];
const ALIASES = {
  '1': 'cover', cover: 'cover',
  '2': 'title', title: 'title',
  '3': 'hightide', high: 'hightide', hightide: 'hightide',
  '4': 'treasure', treasure: 'treasure'
};

function startServer() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url || '/').split('?')[0]);
    const safe = path.normalize(rel === '/' ? '/index.html' : rel).replace(/^([/\\])+/, '');
    const file = path.join(GAME_DIR, safe);
    if (!file.startsWith(GAME_DIR + path.sep)) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('not found: ' + rel);
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function snap(page, file) {
  const target = path.join(SHOTS_DIR, file);
  await page.screenshot({ path: target, type: 'jpeg', quality: 70 });
  const bytes = fs.statSync(target).size;
  console.log(`${file}: ${target} (${bytes} bytes)`);
  if (bytes > 256 * 1024) {
    console.warn(`WARNING: ${file} is ${(bytes / 1024).toFixed(1)} KiB, over the 256 KiB budget`);
  }
}

(async () => {
  const arg = process.argv[2];
  const only = arg ? ALIASES[arg.toLowerCase()] : null;
  if (arg && !only) {
    console.error(`Unknown shot "${arg}". Use cover, title, hightide, treasure (or 1-4).`);
    process.exit(1);
  }
  const selected = only ? SHOTS.filter((s) => s.key === only) : SHOTS;

  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const server = await startServer();
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  console.log(`Serving ${GAME_DIR} at ${base}`);

  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--no-sandbox',
      '--disable-dev-shm-usage'
    ]
  });

  try {
    for (const shot of selected) {
      const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
      const page = await context.newPage();
      page.on('console', (msg) => {
        if (msg.type() === 'error') console.log(`[page console] ${msg.text()}`);
      });
      page.on('pageerror', (err) => console.log(`[page error] ${err.message}`));

      await page.goto(`${base}/index.html`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(
        () => window.__tidebound && typeof window.__tidebound.startGame === 'function',
        null,
        { timeout: 90000 }
      );
      await page.evaluate(stageShot, shot.key);
      await page.waitForTimeout(shot.wait);
      await snap(page, shot.file);
      await context.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }

  console.log('Done.');
  process.exit(0);
})().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
