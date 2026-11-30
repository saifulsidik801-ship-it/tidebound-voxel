/* main.js — TIDEBOUND entry point. Classic script; needs global THREE + game modules.
   Load order: three.min.js, world.js, tide.js, player.js, hud.js, audio.js, main.js. */
(function () {
  'use strict';

  var THREE = window.THREE;
  if (!THREE) { console.error('TIDEBOUND: missing global THREE (load vendor/three.min.js first).'); return; }

  // ---- renderer ------------------------------------------------------------
  var container = document.getElementById('game');
  var canvas = (container && container.tagName === 'CANVAS') ? container : null;
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'game-canvas';
    (container || document.body).appendChild(canvas);
  }
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';

  var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace !== undefined) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else if ('outputEncoding' in renderer && THREE.sRGBEncoding !== undefined) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }

  // ---- scene, camera, lights ----------------------------------------------
  var SKY = 0x9fe3df;
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 45, 150);
  var camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.rotation.order = 'YXZ';
  scene.add(new THREE.HemisphereLight(0xcfefff, 0xe8d8a8, 0.95));
  var sunLight = new THREE.DirectionalLight(0xfff1c9, 1.15);
  sunLight.position.set(60, 90, 30);
  scene.add(sunLight);

  // ---- world ---------------------------------------------------------------
  var world = new World();
  scene.add(world.group);
  var SIZE = World.SIZE || world.size || 128;

  // ---- water ---------------------------------------------------------------
  function applySRGB(tex) {
    if (THREE.SRGBColorSpace !== undefined && 'colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding !== undefined && 'encoding' in tex) tex.encoding = THREE.sRGBEncoding;
    return tex;
  }
  var scriptURL = (document.currentScript && document.currentScript.src) || window.location.href;
  var waterTexture = new THREE.TextureLoader().load(new URL('../assets/water.png', scriptURL).href);
  waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
  waterTexture.repeat.set(8, 8);
  applySRGB(waterTexture);
  var waterMat = new THREE.MeshLambertMaterial({
    map: waterTexture, transparent: true, opacity: 0.72, color: 0x86e8df, depthWrite: false
  });
  var water = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(SIZE / 2, 0, SIZE / 2);
  water.renderOrder = 1;
  scene.add(water);

  // ---- sky: sun + drifting clouds -----------------------------------------
  function canvasTexture(size, draw) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    var t = new THREE.CanvasTexture(c);
    t.needsUpdate = true;
    return t;
  }
  var sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: canvasTexture(256, function (g, s) {
      var grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      grad.addColorStop(0, 'rgba(255,252,232,1)');
      grad.addColorStop(0.22, 'rgba(255,240,178,0.9)');
      grad.addColorStop(0.55, 'rgba(255,214,130,0.28)');
      grad.addColorStop(1, 'rgba(255,200,110,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
    }),
    transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: false, fog: false
  }));
  sunSprite.scale.set(120, 120, 1);
  sunSprite.position.set(-60, 130, -110);
  scene.add(sunSprite);

  var cloudTexture = canvasTexture(256, function (g, s) {
    g.clearRect(0, 0, s, s);
    var puffs = [[0.32, 0.56, 0.3], [0.5, 0.44, 0.36], [0.68, 0.54, 0.3], [0.5, 0.62, 0.34]];
    for (var i = 0; i < puffs.length; i++) {
      var p = puffs[i];
      var grd = g.createRadialGradient(p[0] * s, p[1] * s, 0, p[0] * s, p[1] * s, p[2] * s);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(0.55, 'rgba(255,255,255,0.36)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, s, s);
    }
  });
  var clouds = [];
  for (var ci = 0; ci < 13; ci++) {
    var cloudSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTexture, transparent: true, opacity: 0.5 + Math.random() * 0.28,
      depthWrite: false, fog: false
    }));
    var cw = 24 + Math.random() * 30;
    cloudSprite.scale.set(cw, cw * 0.5, 1);
    cloudSprite.position.set((Math.random() - 0.5) * 260, 38 + Math.random() * 18, (Math.random() - 0.5) * 260);
    scene.add(cloudSprite);
    clouds.push({ sprite: cloudSprite, speed: 0.5 + Math.random() * 0.9 });
  }

  // ---- particle pool -------------------------------------------------------
  var P_MAX = 240;
  var pPositions = new Float32Array(P_MAX * 3);
  var pColors = new Float32Array(P_MAX * 3);
  var pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
  var points = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: 0.17, vertexColors: true, transparent: true, opacity: 0.95,
    depthWrite: false, blending: THREE.AdditiveBlending
  }));
  points.frustumCulled = false;
  scene.add(points);
  var particles = [];
  for (var pi = 0; pi < P_MAX; pi++) {
    particles.push({ life: 0, max: 1, x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 });
  }
  var pCursor = 0;

  function emit(x, y, z, count, palette, spread, rise) {
    for (var i = 0; i < count; i++) {
      var p = particles[pCursor++ % P_MAX];
      var c = palette[(Math.random() * palette.length) | 0];
      p.life = p.max = 0.5 + Math.random() * 0.6;
      p.x = x; p.y = y; p.z = z;
      p.vx = (Math.random() - 0.5) * spread;
      p.vz = (Math.random() - 0.5) * spread;
      p.vy = rise * (0.6 + Math.random() * 0.8);
      p.r = c[0]; p.g = c[1]; p.b = c[2];
    }
  }
  function splashBurst(pos, surface) {
    emit(pos.x, Math.max(pos.y + 0.25, surface), pos.z, 26,
      [[0.72, 0.95, 1], [0.35, 0.82, 0.95], [0.9, 1, 1]], 4.5, 4.5);
  }
  function sparkleBurst(x, y, z) {
    emit(x, y, z, 30, [[1, 0.85, 0.32], [1, 0.95, 0.62], [1, 0.72, 0.2]], 3, 3.2);
  }
  function updateParticles(dt) {
    for (var i = 0; i < P_MAX; i++) {
      var p = particles[i], o = i * 3;
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= 4.5 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        var f = Math.max(0, p.life / p.max);
        pPositions[o] = p.x; pPositions[o + 1] = p.y; pPositions[o + 2] = p.z;
        pColors[o] = p.r * f; pColors[o + 1] = p.g * f; pColors[o + 2] = p.b * f;
      } else {
        pPositions[o + 1] = -999;
        pColors[o] = pColors[o + 1] = pColors[o + 2] = 0;
      }
    }
    pGeo.attributes.position.needsUpdate = true;
    pGeo.attributes.color.needsUpdate = true;
  }

  // ---- game state ----------------------------------------------------------
  var state = 'title';
  var tide = null, player = null, hud = null;
  var audio = new AudioFX();
  var sunstones = 0, totalChests = 12;
  var collected = new Set();
  var keys = new Set();
  var sweepTimer = 0, wasRising = false;
  var elapsed = 0, titleAngle = 0.55;
  var village = new THREE.Vector3(SIZE / 2, 10, SIZE / 2);
  var clock = new THREE.Clock();

  // top face of the highest water cell (cells sit one unit above the sea index)
  function waterSurfaceY() {
    return tide.waterY(world.seaLevelLow, world.seaLevelHigh) + 1;
  }
  function updateWater() {
    if (!tide) return;
    water.position.y = waterSurfaceY();
    waterMat.opacity = 0.66 + 0.05 * Math.sin(elapsed * 1.1) + tide.level * 0.05;
    waterTexture.offset.x = (elapsed * 0.008) % 1;
    waterTexture.offset.y = (elapsed * 0.005) % 1;
  }
  function updateClouds(dt) {
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      c.sprite.position.x += c.speed * dt;
      if (c.sprite.position.x > 150) c.sprite.position.x = -150;
    }
  }
  function orbitTitle(dt) {
    titleAngle += dt * 0.1;
    camera.position.set(village.x + Math.cos(titleAngle) * 34, village.y + 20, village.z + Math.sin(titleAngle) * 34);
    camera.lookAt(village.x, village.y + 2, village.z);
  }

  // ---- game flow -----------------------------------------------------------
  function startGame() {
    if (state === 'won' || state === 'lost' || !player) return;
    state = 'playing';
    hud.hideOverlays();
    audio.init();
    audio.resume();
    wasRising = tide.phase === 'rising';
    sweepTimer = 0;
    if (canvas.requestPointerLock) {
      try {
        var lock = canvas.requestPointerLock();
        if (lock && lock.catch) lock.catch(function () {});
      } catch (e) { /* pointer lock can be denied */ }
    }
  }
  function win() {
    if (state !== 'playing') return;
    state = 'won';
    audio.win();
    hud.showWin();
    if (document.exitPointerLock) document.exitPointerLock();
  }
  function lose() {
    if (state !== 'playing') return;
    state = 'lost';
    audio.lose();
    hud.showLose();
    if (document.exitPointerLock) document.exitPointerLock();
  }
  function onChestClick(pos) {
    if (state !== 'playing' || !player) return;
    var key = pos.x + ',' + pos.y + ',' + pos.z;
    if (collected.has(key)) return;
    var dx = pos.x + 0.5 - player.position.x;
    var dy = pos.y + 0.5 - (player.position.y + 1.6);
    var dz = pos.z + 0.5 - player.position.z;
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) > 6.5) return;
    collected.add(key);
    world.setBlock(pos.x, pos.y, pos.z, 0);
    sunstones++;
    audio.pickup();
    sparkleBurst(pos.x + 0.5, pos.y + 0.6, pos.z + 0.5);
    hud.toast('Sunstone ' + sunstones + '/' + totalChests);
    if (sunstones >= totalChests) win();
  }
  function higherGroundDirection() {
    var p = player.position;
    var h = function (x, z) { return world.worldHeight(x, z); };
    var gx = h(p.x + 4, p.z) - h(p.x - 4, p.z);
    var gz = h(p.x, p.z + 4) - h(p.x, p.z - 4);
    if (gx === 0 && gz === 0) { gx = world.spawnPoint.x - p.x; gz = world.spawnPoint.z - p.z; }
    var len = Math.sqrt(gx * gx + gz * gz) || 1;
    return { x: gx / len, z: gz / len };
  }
  function sweepTick(dt, surface) {
    if (tide.level < 0.55 || !player.headUnderwater) { sweepTimer = 0; return; }
    sweepTimer += dt;
    if (sweepTimer < 1.4) return;
    sweepTimer = 0;
    var dir = higherGroundDirection();
    if (player.sweptByTide) player.sweptByTide(dir, 8);
    else {
      player.velocity.x += dir.x * 6;
      player.velocity.z += dir.z * 6;
      if (player.damage) player.damage(8);
    }
    audio.splash();
    splashBurst(player.position, surface);
    hud.toast('The tide sweeps you off the flats!');
  }
  function hudState() {
    var remaining = Math.max(0, totalChests - sunstones);
    return {
      tideLevel: tide ? tide.level : 0,
      tidePhase: tide ? tide.phase : 'low',
      secondsToChange: tide ? tide.secondsToChange() : 0,
      sunstones: sunstones,
      sunstonesTotal: totalChests,
      health: player ? player.health : 100,
      oxygen: player ? player.oxygen : 100,
      underwater: player ? !!player.headUnderwater : false,
      hotbar: player ? player.inventory : [],
      selectedSlot: player ? player.selectedSlot : 0,
      objective: remaining > 0
        ? 'Collect ' + remaining + ' sunstone' + (remaining === 1 ? '' : 's') + ' before the tide takes you'
        : 'All sunstones collected!'
    };
  }

  // ---- main loop -----------------------------------------------------------
  function frame() {
    requestAnimationFrame(frame);
    var dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    if (state === 'playing') {
      tide.update(dt);
      var level = tide.waterY(world.seaLevelLow, world.seaLevelHigh);
      var surface = level + 1;
      world.update(dt, level);
      player.update(dt, keys, surface);
      if (tide.phase === 'rising' && !wasRising) {
        hud.toast('The tide is rising — head for high ground!');
        audio.tideWarn();
      }
      wasRising = tide.phase === 'rising';
      sweepTick(dt, surface);
      if (player.isDead || player.health <= 0) lose();
    } else {
      world.update(dt, tide.waterY(world.seaLevelLow, world.seaLevelHigh));
      if (state === 'title') orbitTitle(dt);
    }
    updateWater();
    updateClouds(dt);
    updateParticles(dt);
    hud.update(hudState());
    renderer.render(scene, camera);
  }

  // ---- input / resize ------------------------------------------------------
  window.addEventListener('keydown', function (e) {
    keys.add(e.code);
    if (e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', function (e) { keys.delete(e.code); });
  window.addEventListener('blur', function () { keys.clear(); });
  window.addEventListener('pointerdown', function () { audio.init(); }, { once: true });
  window.addEventListener('resize', function () {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  // ---- boot ----------------------------------------------------------------
  function boot() {
    tide = new Tide({ cycleSeconds: 90 });
    player = new Player(world, world.spawnPoint);
    player.camera = camera;
    camera.fov = 72; camera.near = 0.1; camera.far = 400;
    camera.updateProjectionMatrix();

    hud = new HUD(document.body);
    hud.onStart = startGame;
    player.attach(canvas);
    player.onChestClick = onChestClick;
    totalChests = (world.chestPositions && world.chestPositions.length) || 12;

    if (world.houses && world.houses.length) {
      var sx = 0, sz = 0;
      for (var i = 0; i < world.houses.length; i++) { sx += world.houses[i].x; sz += world.houses[i].z; }
      village.set(sx / world.houses.length, world.spawnPoint.y, sz / world.houses.length);
    } else {
      village.set(world.spawnPoint.x, world.spawnPoint.y, world.spawnPoint.z);
    }

    orbitTitle(0);
    updateWater();

    // debug hook for the screenshot script
    var debug = {
      teleport: function (x, y, z) { player.position.set(x, y, z); player.velocity.set(0, 0, 0); },
      setTide: function (which) { tide.setPhase(which === 'high' ? 'high' : 'low'); updateWater(); },
      setSunstones: function (n) { sunstones = Math.max(0, Math.min(totalChests, Math.round(n))); },
      startGame: function () { startGame(); },
      getState: function () {
        return {
          sunstones: sunstones,
          tidePhase: tide.phase,
          playerPos: { x: player.position.x, y: player.position.y, z: player.position.z }
        };
      },
      world: world,
      scene: scene,
      camera: camera
    };
    Object.defineProperty(debug, 'player', { get: function () { return player; } });
    Object.defineProperty(debug, 'tide', { get: function () { return tide; } });
    window.__tidebound = debug;

    hud.showTitle();
    clock.start();
    requestAnimationFrame(frame);
  }

  function fail(err) { console.error('TIDEBOUND: world failed to build', err); }
  if (world.ready && world.ready.then) world.ready.then(boot).catch(fail);
  else boot();
})();
