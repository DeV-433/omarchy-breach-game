// Replace the animation scheduler only in a disposable copy. Run the actual
// input, fixed-step, WebGL and persistence code with a controlled frame clock.
const { withGame, stage } = require('./browser.cjs');
const assert = require('node:assert/strict');

// Hold one real compilation open so even a cached load exercises the overlay.
function holdCompilation() {
  const compile = renderer.compileAsync.bind(renderer);
  renderer.compileAsync = (...args) => {
    renderer.compileAsync = compile;
    const ready = compile(...args);
    return new Promise(resolve => { window.finishCompile = () => resolve(ready); });
  };
}

function harness() {
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  check(!$('loading') && $('title').classList.contains('show') && state === 'title', 'ready on title');
  check(!renderer.getRenderTarget() && !blurPass.enabled, 'restore render state after warmup');
  const warmPrograms = new Set(renderer.info.programs.map(p => p.cacheKey));
  if (!DARK) {
    const luminance = color => {
      const { r, g, b } = col(color);
      return .2126*r + .7152*g + .0722*b;
    };
    // A partial palette, a colorful desktop and the monochrome White theme.
    const mono = Object.fromEntries(Object.keys(PALETTE).map(key => [key, '#444444']));
    for (const colors of [day, daylight({ ...PALETTE, bright_blue: '#3264eb', selection: '#d0d0d0' }),
      daylight({ ...mono, background: '#ffffff', foreground: '#000000', muted: '#808080' })]) {
      check(luminance(colors.sky) < luminance(colors.horizon), 'sky brightens toward horizon');
      check(luminance(colors.trim) < luminance(colors.wall) && luminance(colors.wall) < luminance(colors.deck),
        'separate cover, walls and deck');
      check(luminance(colors.deck) < .56 && luminance(colors.lamp) > luminance(colors.deck), 'reserve highlights for lights');
    }
    const gl = renderer.getContext(), pixels = new Uint8Array(4 * gl.drawingBufferWidth);
    gl.readPixels(0, Math.floor(gl.drawingBufferHeight * .2), gl.drawingBufferWidth, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i+1] + pixels[i+2];
    const average = sum / (3 * gl.drawingBufferWidth);
    check(average > 90 && average < 215, 'light arena floor avoids whiteout');
  }
  function tick(seconds = 1 / 60) {
    advanceFrame(seconds);
  }
  function key(code, key = code) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key }));
    tick();
    window.dispatchEvent(new KeyboardEvent('keyup', { code, key }));
  }
  const steps = n => { for (let i = 0; i < n && state === 'playing'; i++) update(STEP); };
  function checkTactics(mode) {
    const verify = (ok, msg) => check(ok, DIFFS[mode].name+' AI '+msg);
    const tickAI = count => { for (let i = 0; i < count; i++) updateEnemies(STEP); };
    const setup = (type, distance = 10) => {
      clearWorld();
      px = py = pz = trackX = trackZ = dashT = 0;
      invuln = 60;
      return activate(type,0,-distance);
    };
    // All runs use the same positions and a pending, different preference.
    // Check observations and decisions, independent of projectile speed.
    boxes = [];
    mapLanes();
    const gunner = setup('gunner',15);
    trackX = 6;
    gunner.fireT = 0;
    tickAI(1);
    verify(Math.abs(gunner.aimX-[0,1.254,2.376][mode]) < 1e-5, 'partial lead');
    dashT = .1;
    verify(!leadTime(15,15), 'dash cancels prediction');
    const sniper = setup('sniper',20);
    sniper.fireT = 0;
    tickAI(142);
    verify(sniper.locked && sniper.mode === 'aim', 'Lancer warns before shooting');
    const locked = sniper.aimX;
    px += 5;
    tickAI(55);
    verify(bullets.some(b => b.active) && sniper.aimX === locked, 'Lancer holds the locked shot');

    const charger = setup('charger');
    trackX = 6;
    charger.modeT = 2;
    tickAI(1);
    const committed = charger.dirX;
    verify(charger.mode === 'windup' && (committed > 0) === (mode > 0), 'charger chooses a lane');
    px = -4;
    tickAI(93);
    verify(charger.mode === 'dash' && charger.dirX === committed, 'dash never homes');
    const guard = setup('bulwark',7);
    tickAI(1);
    verify(guard.vz === 0, 'hold ground with shield');
    guard.shieldHp = 0;
    tickAI(1);
    verify(guard.vz < 0, 'withdraw after shield breaks');

    const turret = setup('turret');
    const heading = turret.beamA, dir = turret.beamDir;
    px = -6;
    tickAI(120);
    verify(turret.beamDir === dir && (turret.beamA-heading)*dir > 0 &&
      (turret.beamA-heading)*dir < .3 && Number.isNaN(turret.prevD), 'predictable turret warmup');
    for (const type of ['thumper','thumperBoss']) {
      const e = setup(type,16);
      trackX = 7;
      startRush(e);
      const landing = e.tx;
      verify(e.mode === 'rush' && (landing > .01) === (mode > 0), type+' anticipates movement');
      trackX = -7;
      tickAI(12);
      verify(e.tx === landing, 'committed landing');
      if (type === 'thumperBoss') {
        for (let i = 0; i < 180 && e.mode === 'rush'; i++) tickAI(1);
        e.hp = e.maxHp*.4;
        tickAI(75);
        verify(e.mode === 'charge' && !quakes.some(q => q.active), 'enrage respects charge warning');
      }
    }

    // A tall block separates both actors. No firing through it, but
    // both pursuers and ranged enemies must find a way around it.
    boxes = [{minX:-3,maxX:3,minZ:-6,maxZ:-4,h:5}];
    mapLanes();
    for (const type of ['drone','crawler','charger','brute','gunner','sniper','bulwark']) {
      const e = setup(type);
      e.fireT = 0;
      tickAI(1);
      verify(e.detour && !bullets.some(b => b.active), type+' respects cover');
      const ranged = ['gunner','sniper','bulwark'].includes(type);
      if (type === 'gunner' || type === 'bulwark') {
        tickAI(12);
        verify(e.charge === 0 && e.fireT >= .5, type+' reserves a visible windup');
      }
      let ready = false;
      for (let i = 0; i < 1200 && !ready; i++) {
        tickAI(1);
        ready = ranged ? bullets.some(b => b.active) : Math.hypot(e.x,e.z) < 2.3;
      }
      verify(ready, type+' navigates cover');
    }
    const boss = setup('boss');
    const cycle = BOSS_CYCLE.map(() => wardenAttack(boss,10));
    verify(cycle[0] === (mode ? 'wall' : 'fan') &&
      cycle.slice().sort().join() === BOSS_CYCLE.slice().sort().join(), 'Warden keeps the full attack rotation');
    // A second, delayed wall must still hold the Warden after the first
    // gap is cleared. A distant wall alone must not silence the turrets.
    const sentry = activate('turret',8,0);
    boss.cycle = 7; // follow the crossing with a spiral
    sentry.modeT = 2;
    boss.atkCool = 0;
    const first = laserWall(0,true,DF.shot,0);
    const second = laserWall(1.8,true,DF.shot,1);
    first.prevS = -1;
    tickAI(1);
    verify(!boss.attack && sentry.modeT > 2, 'wait for the delayed wall');
    second.warm = 0;
    second.prevS = second.speed;
    sentry.prevD = 1;
    tickAI(1);
    drawEnemies(STEP,1);
    verify(!boss.attack && !sentry.modeT && Number.isNaN(sentry.prevD) &&
      !sentry.beam.visible && !sentry.beamFloor.visible, 'quiet crossing');
    second.prevS = -1;
    tickAI(1);
    drawEnemies(STEP,1);
    verify(boss.attack && boss.tele > 0 && sentry.beam.visible, 'telegraph after the last crossing');
    tickAI(150);
    verify(Number.isNaN(sentry.prevD), 'turret previews before sweeping again');
    tickAI(24);
    verify(Number.isFinite(sentry.prevD), 'turret resumes live sweep');
    boxes[0].h = 1.15;
    mapLanes();
    const drone = setup('drone');
    tickAI(1);
    verify(!drone.detour, 'drone flies over low cover');
  }
  window.checkDifficulty = (mode, resume) => {
    const names = ['EASY','NORMAL','HARD'], next = (mode+1)%3;
    const verify = (ok, msg) => check(ok, names[mode]+' '+msg);
    const close = (actual, expected, msg) => verify(Math.abs(actual-expected[mode]) < 1e-6, msg+' got '+actual);
    const index = SETTINGS.findIndex(d => d.id === 'difficulty');
    const row = $('settings').children[index];
    const label = () => row.querySelector('b').textContent;
    const advance = () => row.querySelector('button:last-child').click();
    const freshRun = state === 'playing';
    show('help');
    if (resume) {
      verify(checkpoint.diff === mode && cfg.difficulty === next, 'checkpoint and preference survive reload');
      verify(label() === names[next]+' · NEXT RUN', 'title settings distinguish resumed difficulty');
      show('title');
      startRound();
      verify(runDiff === mode && sector === 10 && DF.name === names[mode], 'resume retains mode');
      die();
      verify(loadRuns().some(r => r.mode === mode) && $('over-stats').textContent.startsWith(names[mode]), 'results mode');
      startRound();
      verify(runDiff === next && DF.name === names[next], 'new run uses changed preference');
      return;
    }
    for (let i=0; i<3 && cfg.difficulty !== mode; i++) advance();
    verify(label() === names[mode], 'select difficulty');
    // Each resume ends by starting the next difficulty. Exercise that
    // actual new run instead of discarding it and loading another title.
    if (freshRun) show('playing');
    else {
      show('title');
      startRound();
    }
    verify(runDiff === mode && DF.name === names[mode], 'start mode');
    close(reserve, [144,96,72], 'reserve');
    show('paused');
    show('help');
    advance();
    verify(label() === names[next]+' · NEXT RUN', 'pending preference');
    show('paused');
    show('playing');
    close(buildWave(1,1).length, [3,5,7], 'opening wave');
    damagePlayer(10,0,0);
    damagePlayer(10,0,0);
    close(hp,[95,90,84],'damage and hit protection');
    close(invuln,[.6,.35,.25],'protection duration');
    const gunner = activate('gunner',px,pz-5);
    close(gunner.hp,[31.5,42,56.7],'enemy health');
    close(gunner.speed,[3.06,3.4,3.808],'enemy speed');
    gunner.fireT = 1;
    updateEnemies(STEP);
    close((1-gunner.fireT)/STEP,[.75,1,1.3],'fire rate');
    gunner.fireT = 0;
    updateEnemies(STEP);
    const shot = bullets.find(b => b.active);
    close(Math.hypot(shot.vx,shot.vy,shot.vz),[12.75,15,18],'projectile speed');
    killEnemy(gunner);
    close(score,[90,150,240],'kill score');
    hp = 10;
    sectorTime = 80;
    sectorCleared();
    close(hp,[44,30,20],'sector healing');
    close(score,[330,550,880],'combined score');
    close(emergW(),[.224,.14,.098],'last chance zone');
    for (const offset of [.08,.11,.18]) {
      ammo = 23;
      startReload();
      reloadT = (PERFECT_AT+offset)*reloadTime();
      tryPerfectReload();
      verify(overcharged === (offset < [.203,.14,.091][mode]), 'perfect reload at '+offset);
      reloading = false;
    }
    startSector(5);
    close(activate('boss',0,-8).hp,[1680,2400,3360],'Warden health');
    phase = 'fight';
    ammo = reserve = 0;
    let ticks = 0;
    while (!ammoDrops.some(d => d.active) && ticks < 800) { updateAmmo(STEP); ticks++; }
    verify(Math.abs(ticks*STEP-[3.5/1.5,3.5,3.5/.65][mode]) <= STEP+.00001, 'boss ammo timing');
    startSector(10);
    close(activate('thumperBoss',0,-8).hp,[1820,2600,3640],'Thumper health');
    verify(checkpoint.diff === mode && runDiff === mode, 'next sector retains mode');
    checkTactics(mode);
  };
  window.checkAudio = async () => {
    for (const [name, [, ms]] of Object.entries(cuts)) {
      const clip = clips[name];
      check(clip && clip.length === ms * 48, 'decoded length of ' + name);
      const pcm = clip.getChannelData(0);
      check(pcm.some(v => Math.abs(v) > .08) && pcm.every(Number.isFinite), 'usable samples in ' + name);
    }
    // Render real browser output. A connected but silent graph, inverted pan
    // or a broken fader can otherwise pass all the source-count checks.
    const renderMix = async play => {
      _audio = new OfflineAudioContext(2, 48000, 48000);
      mixer = createMixer(_audio);
      play();
      const output = await _audio.startRendering();
      const levels = [0,1].map(channel => {
        const samples = output.getChannelData(channel);
        check(samples.every(s => Number.isFinite(s) && Math.abs(s) < 1), 'finite output with headroom');
        return Math.sqrt(samples.reduce((sum, s) => sum + s*s, 0) / samples.length);
      });
      stopSceneAudio();
      _audio = mixer = null;
      return levels;
    };
    const [left, right] = await renderMix(() => playClip('rifle', .5, {pan:.8}));
    check(right > .01 && right > left * 3, 'stereo placement in rendered mix');
    cfg.spatial = SPEAKERS;
    camera.position.set(0, 8, 0);
    camera.rotation.set(0, 0, 0);
    const shot = () => worldSound(SFX.sniperFire, 4, 8, 0);
    const [farEar, nearEar] = await renderMix(shot);
    boxes.push({minX:1, maxX:2, minZ:-1, maxZ:1, h:10});
    const [, covered] = await renderMix(shot);
    boxes.pop();
    check(nearEar > farEar * 2 && covered > 0 && covered < nearEar * .8, 'world direction and cover');
    cfg.spatial = HEADPHONES;
    const [a,b] = await renderMix(() => { SFX.jumpNow(); SFX.sniperLock(); });
    check(a > .01 && Math.abs(a-b) < 1e-6, 'urgent signals stay centered');
    cfg.weapons = 0;
    const [quiet] = await renderMix(() => { SFX.rifle(); SFX.scatter(); SFX.rail(); SFX.storm(); });
    check(!quiet, 'independent weapon fader');
    cfg.weapons = 1;
    await renderMix(() => { SFX.rail(); SFX.hurt(); SFX.nova(); SFX.jumpNow(); SFX.kill(true); });
    _unlockSound();
    await _audio.resume();
    startRound();
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const ended = sources => Promise.all(sources.map(src => new Promise(resolve =>
      src.addEventListener('ended', resolve, {once:true}))));
    wallHum(.8, .5);
    const wallDone = ended([wallTone.src]);
    updateMusic();
    check(musicVoices.size && mixer.musicLevel, 'music starts');
    playClip('insert', .1, {at:2});
    const delayed = ended([[...fxVoices].at(-1).src]);
    window.dispatchEvent(new Event('blur'));
    check(state === 'paused' && !wallTone && !mixer.musicLevel && !musicVoices.size, 'pause without a draw');
    check(!deployment && !document.body.classList.contains('deploying'), 'blur cancels deployment');
    check(fxVoices.size === 2, 'pause cue survives cleanup');
    await Promise.race([Promise.all([wallDone, delayed]), wait(1000).then(() => check(false, 'sources still running'))]);
    show('playing');
    updateMusic();
    cfg.music = 0;
    updateMusic();
    check(!musicVoices.size && fxVoices.size, 'music off preserves effects');
    cfg.music = 1;
    for (const mode of [HEADPHONES, SPEAKERS, ORIGINAL]) {
      cfg.spatial = mode;
      const enemy = {active:true, audioGeneration:1, mode:'aim', modeT:0, x:0, z:3, def:{y0:0,y1:3}};
      attackWarning(enemy, SFX.sniperAim, 1.15);
      updateSpace();
      check(warnings.size === 1, 'active sniper warning');
      enemy.mode = 'approach';
      updateSpace();
      check(!warnings.size, 'lost sight cancels aim');
      attackWarning(enemy, SFX.thumpCharge, false, 1);
      check(warnings.size === 2, 'layered warning');
      const charge = [...warnings];
      check(charge.every(v => v.slot === charge[0].slot) && !!charge[0].slot === (mode !== ORIGINAL),
        'layers share a spatial path only in directional modes');
      const stopped = ended(charge.map(v => v.src));
      enemy.audioGeneration++;
      updateSpace();
      check(!warnings.size, 'recycled enemy loses its warning');
      await Promise.race([stopped, wait(500).then(() => check(false, 'canceled charge still playing'))]);
      check(!charge[0].slot?.voices.size, 'early stop frees its spatial path');
      attackWarning(enemy, SFX.chargerWind);
      enemy.stun = .5;
      updateSpace();
      check(!warnings.size, 'stun cancels a windup even before a mode change');
      enemy.stun = 0;
      enemy.modeT = .48;
      resumeWarning(enemy);
      check(warnings.size === 1 && [...warnings][0].owner.elapsed === .48, 'resume from elapsed attack time');
      stopSceneAudio();
    }
    // A fading warning can release an earlier slot between the two plays.
    // Start the reuse check with every previous panner idle.
    const retiring = mixer.slots.flatMap(slot => [...slot.voices].map(v => v.src));
    await Promise.race([ended(retiring), wait(1000).then(() => check(false, 'warning paths still busy'))]);
    cfg.spatial = HEADPHONES;
    worldSound(SFX.quakeRoll, 4, 1, -5);
    const firstPath = [...fxVoices][0].slot, oldRoom = mixer.room, impulse = mixer.impulse;
    const freed = ended([...firstPath.voices].map(v => v.src));
    stopSceneAudio();
    check(!firstPath.wet && !mixer.room, 'disconnect previous reflections immediately');
    await Promise.race([freed, wait(500).then(() => check(false, 'spatial path failed to retire'))]);
    worldSound(SFX.quakeRoll, -4, 1, -5);
    check([...fxVoices][0].slot === firstPath && firstPath.wet && mixer.impulse === impulse &&
      mixer.room !== oldRoom, 'reuse panner and impulse with a fresh room return');
    for (let i = 0; i < SPATIAL_LIMIT * 2; i++) worldSound(SFX.quakeRoll, 4, 1, -5);
    check(fxVoices.size < SPATIAL_LIMIT && [...fxVoices].every(v => v.slot), 'world saturation reserves warning paths');
    const sniper = {active:true, audioGeneration:1, mode:'aim', x:3, z:4, def:{y0:0,y1:3}};
    attackWarning(sniper, SFX.sniperAim, 1.15);
    check([...warnings][0].slot, 'sniper remains directional under load');
    SFX.jumpNow();
    for (let i = 0; i < FX_LIMIT * 2; i++) SFX.wallHit();
    check(fxVoices.size === FX_LIMIT && [...fxVoices].some(v => v.src.buffer === clips.lock),
      'bounded combat mix preserves jump warning');
    musicStep = 0;
    cfg.effects = 0;
    setVolume();
    updateMusic();
    SFX.dash();
    check(!fxVoices.size && !warnings.size && musicVoices.size, 'effects off preserves score');
    cfg.effects = 1;
    setVolume();
    SFX.die();
    const previous = [...fxVoices];
    startRound();
    check(fxVoices.size && previous.every(v => !fxVoices.has(v)), 'restart replaces death cue');
    wallHum(.8, 0);
    updateMusic();
    _muted = true;
    setVolume();
    wallHum(.8, 0);
    check(!wallTone && !fxVoices.size && !musicVoices.size, 'mute stops all sources');
    _muted = false;
    setVolume();
    SFX.tick();
    const voices = [...fxVoices].map(v => v.src);
    check(voices.length > 0, 'tick voice started');
    await Promise.race([ended(voices), wait(1000).then(() => check(false, 'tick still playing'))]);
    check(!fxVoices.size, 'finished voices released');
    localStorage.clear();
  };
  window.checkRecovery = async () => {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return;
    if (state !== 'playing') startRound();
    finishDeployment();
    tick();
    const once = name => new Promise(resolve => renderer.domElement.addEventListener(name, resolve, {once:true}));
    const lost = once('webglcontextlost');
    ext.loseContext();
    await lost;
    const at = runTime;
    key('Escape');
    check(graphicsLost && state === 'paused' && runTime === at, 'context loss freezes play');
    await new Promise(resolve => setTimeout(resolve, 50)); // Restore after the loss handler has returned.
    const restored = once('webglcontextrestored');
    ext.restoreContext();
    await restored;
    tick();
    check(!graphicsLost && state === 'paused' && shadowCached, 'repaint after context restore');
    key('Escape');
    tick();
    check(state === 'playing' && runTime > at && gl.getError() === gl.NO_ERROR, 'resume restored game');
  };
  function checkPerformance() {
    startSector(12);
    // Overwrite a full ring across the signed bit boundary. When the old
    // sparks die, only the new positions and colors should reach the GPU.
    burst(1,2,3,PALETTE.red,P_MAX,0,.01);
    burst(4,5,6,PALETTE.green,33,0,1);
    check(pCount === P_MAX, 'bounded spark ring');
    stepParticles(.02);
    const pg = particles.geometry;
    check(pCount === 33 && pg.drawRange.count === 33 && pg.attributes.position.getX(32) === 4,
      'pack live sparks in slot order');
    for (const attr of [pg.attributes.position, pg.attributes.color]) {
      check(attr.updateRanges.length === 1 && attr.updateRanges[0].count === 99, 'partial spark uploads');
    }
    stepParticles(2);
    check(!pCount && !pg.drawRange.count, 'last spark retires');

    // A dense cluster crosses cell and 32-bit word boundaries. Compare
    // against ordered all-pairs separation, including movement within a step.
    for (const [kind, count] of [['drone',40],['gunner',16],['brute',8],['charger',8]]) {
      for (let i=0; i<count; i++) activate(kind, (i%7-3)*.51, (i%11-5)*.41);
    }
    const reference = enemies.map(e => ({x:e.x, z:e.z, def:e.def}));
    for (let tick = 0; tick < 4; tick++) {
      nearbyX.fill(0); nearbyZ.fill(0);
      enemies.forEach(indexEnemy);
      for (let i = enemies.length-1; i >= 0; i--) {
        const e = enemies[i], ref = reference[i];
        for (const other of reference) separatePair(ref, other);
        separateNearby(e);
        check(e.x === ref.x && e.z === ref.z, 'ordered separation ' + i);
        indexEnemy(e, i);
      }
    }
    startSector(1);
    draw(STEP,1); render();
    draw(STEP,1); render();
    check(!renderer.shadowMap.autoUpdate, 'reuse empty arena shadows');
    const wall = { minX:px-2, maxX:px+2, minZ:pz-1, maxZ:pz-.55, h:4 };
    boxes.push(wall);
    draw(STEP,1);
    const tip = muzzleFlash.getWorldPosition(new THREE.Vector3());
    check(rig.scale.x < 1 && tip.z > wall.maxZ, 'barrel stays in front of cover');
    boxes.pop();
    const charger = activate('charger', 1, pz-5);
    charger.mode = 'windup';
    charger.modeT = .4;
    charger.pop = 0;
    activate('charger', -1, pz-5).pop = 0;
    activate('charger', 1, pz+5).pop = 0;
    draw(STEP,1);
    render();
    const shell = shellByType.charger;
    check(shell.count === 2, 'batch visible decorations and cull the one behind the camera');
    const solid = charger.solids.find(s => s.part === charger.parts.body).batch;
    check(solid.castShadow && solid.count === 3, 'retain off-camera shadow casters');
    const glow = solid.instanceColor.array;
    check(glow[0] > glow[3] && Math.abs(glow[0] - charger.body.emissive.r * charger.body.emissiveIntensity) < 1e-5,
      'windup brightness stays local to the charging instance');
    const x = charger.parts.body.position.x;
    show('paused');
    draw(STEP,0); render();
    check(renderer.shadowMap.autoUpdate, 'first paused frame captures shadows');
    draw(STEP,0); render();
    check(!renderer.shadowMap.autoUpdate && charger.parts.body.position.x === x, 'freeze windup and reuse shadows');
    show('playing');
    draw(STEP,0); render();
    check(renderer.shadowMap.autoUpdate, 'restore moving shadows on resume');
    startSector(2);
    draw(STEP,0); render();
    check(!shell.visible && !shell.count && !solid.visible && !solid.count, 'no stale instances after a sector change');
  }
  function checkFiring() {
    const button = (type, button = 0) => renderer.domElement.dispatchEvent(
      new MouseEvent(type, { button, bubbles: true }));
    const tap = () => { button('mousedown'); button('mouseup'); };
    const down = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key }));
    const up = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key }));
    const muzzle = new THREE.Vector3(), point = new THREE.Vector3();
    function verifyBeam(t, end) {
      muzzleFlash.getWorldPosition(muzzle);
      check(t.mesh.visible && point.set(0, 0, -.5).applyMatrix4(t.mesh.matrixWorld).distanceTo(muzzle) < 1e-5, 'tracer leaves barrel');
      check(point.set(0, 0, .5).applyMatrix4(t.mesh.matrixWorld).distanceTo(end) < 1e-5, 'fixed impact');
      check(muzzleLight.position.distanceTo(muzzle) < 1e-5, 'muzzle light');
    }
    _accumulator = 0;
    const before = shots, rounds = ammo, time = runTime;
    tap();
    tick(STEP / 2);
    check(shots === before + 1 && ammo === rounds - 1 && runTime === time, 'substep mouse tap');
    const beam = tracers.find(t => t.mesh.visible), end = beam.end.clone();
    verifyBeam(beam, end);
    tap();
    tick(STEP / 2);
    check(shots === before + 1, 'tap respects cooldown');
    steps(18);
    check(shots === before + 1, 'no delayed repeat');
    down('KeyF', 'f'); up('KeyF', 'f');
    tick();
    check(shots === before + 2, 'short keyboard tap');
    steps(18);
    tap();
    key('Escape');
    key('Escape');
    tick();
    check(shots === before + 2, 'pause discards pending tap');
    button('mousedown');
    tick();
    steps(16);
    button('mouseup');
    check(shots === before + 4, 'held fire repeats');
    tick();  // Present the last held shot before checking the next burst.
    down('KeyD', 'd');
    button('mousedown', 2);
    for (const kind of [null, 'scatter', 'rail', 'storm']) {
      if (kind) equip(kind);
      steps(40);
      tap();
      tick();
      const active = tracers.filter(t => t.mesh.visible && t.mat.opacity === 1);
      check(active.length === (W()?.pellets ?? 1), 'shot count ' + kind);
      const endpoints = active.map(t => t.end.clone());
      const start = muzzleFlash.getWorldPosition(new THREE.Vector3());
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: 14, movementY: -5 }));
      tick();
      active.forEach((t, i) => verifyBeam(t, endpoints[i]));
      check(start.distanceTo(muzzle) > .001, 'muzzle moved ' + kind);
    }
    up('KeyD', 'd');
    button('mouseup', 2);
  }
  function checkArena() {
    // The previous check picks a random card, which can add a second bolt.
    stats = baseStats();
    levels = {};
    hp = stats.maxHp;
    for (const layout of Object.values(LAYOUTS)) {
      buildArena(layout);
      check(coverMesh.count === boxes.length - walls.length && coverMesh.count <= coverMesh.instanceMatrix.count, 'cover capacity');
      for (const r of relays) check(!nearBox(r.x,r.z,1.8), 'relay accessible');
      for (const [x,z] of lifts) check(!nearBox(x,z,1.8), 'lift accessible');
    }
    startSector(1);
    const r = relays[2];
    const close = activate('brute', 3, r.z);
    const far = activate('brute', 0, r.z-10);
    const blocked = activate('brute', -5, r.z);
    boxes.push({ minX:-3,maxX:-2,minZ:r.z-1,maxZ:r.z+1,h:3 });
    yaw = Math.PI;
    shoot();
    boxes.pop();
    check(blocked.hp === blocked.maxHp, 'solid cover stops the pulse');
    check(r.cool && r.pulse && close.hp < close.maxHp && close.stun && far.hp === far.maxHp, 'relay blast radius');
    check(hits <= shots && !surge, 'detonation is not a pickup');
    px = r.x; pz = r.z;
    updateRelays(STEP);
    check(!surge, 'spent relay');
    updateRelays(relayCooldown);
    check(surge === 6, 'recharged pickup');
    const before = close.hp;
    stats.crit = 0;
    yaw = -Math.PI/2; pitch = 0;
    shoot();
    check(Math.abs(before-close.hp-stats.damage*1.35)<1e-6, 'surge damage');
    stats.crit = baseStats().crit;
    for (const kind of [null,'rail','scatter','storm']) {
      if (kind) equip(kind);
      sinceShot = stats.fireInterval*(W()?.rate ?? 1)*.25;
      heat = 1;
      cycleWeapon(1/60,1);
      check(coils.emissive.equals(AMMO_COLORS.cyan), 'surge color');
      check(reducedMotion.matches ? bolt.position.z === -.02 : bolt.position.z > 0, 'moving bolt');
      if (kind && !reducedMotion.matches) check(panels[kind][1].position.length() > 0, 'moving attachment ' + kind);
    }
    startSector(1);
    check(!surge && !r.cool && !r.pulse, 'reset stations');
    [px,pz] = lifts[0];
    updateJump(STEP);
    check(grounded, 'no automatic launch');
    jumpBuf = .1;
    updateJump(STEP);
    check(vy > JUMP_V && !grounded, 'boost jump');
  }
  function checkArenaEdges() {
    startSector(1);
    const turret = activate('turret', 26, -25);
    turret.modeT = 2;
    turret.beamA = 0;
    turret.beamDir = 1;
    updateEnemies(STEP);
    check(turret.beamLen > 52, 'turret reaches the opposite wall along the outside lane');
    turret.stun = .1;
    turret.prevD = 1;
    updateEnemies(STEP);
    drawEnemies(STEP,1);
    check(Number.isNaN(turret.prevD) && !turret.beam.visible && !turret.beamFloor.visible, 'stun disarms turret');
    px = 25; pz = -18;
    turret.stun = 0;
    const health = hp;
    updateEnemies(STEP);
    check(hp === health, 'crossing a disabled beam cannot cause a delayed hit');

    // A pad jump can put the player on top of a three-unit outer barrier.
    px = 22; pz = 10; py = ppy = 3.01;
    grounded = false; vy = -11;
    const crawler = activate('crawler', 23.5, 10);
    updateJump(STEP);
    check(grounded && py === 3 && crawler.active && crawler.hp === crawler.maxHp, 'no stomp through high cover');
    dropPickup(px,pz);
    hp = stats.maxHp-10;
    updatePickups(STEP);
    check(hp === stats.maxHp-10, 'no repair from below the platform');
    py = 0;
    px = 24;
    crawler.segs[0].x = px;
    crawler.segs[0].z = pz;
    crawler.x = 20;
    land(-10);
    check(!crawler.active, 'exposed crawler tail can still be stomped');
    dropPickup(px,pz);
    updatePickups(STEP);
    check(hp === stats.maxHp, 'ground repair still collected');

    startSector(1);
    const r = relays[2];
    for (let i=0; i<100; i++) {
      const spot = cacheSpot(7,20), spawn = spawnSpot(11);
      const support = clearSpotNear(r.x,r.z);
      check(!nearStation(spot.x,spot.z) && !nearStation(spawn.x,spawn.z) &&
        (!support || !nearStation(support.x,support.z)), 'stations clear of spawns');
    }
    const stunned = activate('brute', px, pz+1);
    const low = activate('crawler', 4, r.z);
    boxes.push({minX:2,maxX:3,minZ:r.z-1,maxZ:r.z+1,h:1.15});
    pulseRelay(r);
    boxes.pop();
    check(low.active && low.hp === low.maxHp, 'low cover shields a crawler from a relay');
    const hpBefore = hp;
    updateEnemies(STEP);
    check(stunned.active && stunned.stun > 0 && hp === hpBefore, 'stunned enemy cannot deal contact damage');

    equip('storm');
    heat = shellT = jamT = muzzleT = 1;
    spinRate = 25;
    sinceShot = .04;
    equip('rail');
    cycleWeapon(STEP,1);
    check(!heat && !shellT && !jamT && !spinRate && !muzzleT && bolt.position.z === -.02,
      'fresh weapon does not inherit the previous firing cycle');
  }
  function checkCombat() {
    startSector(1);
    const target = activate('gunner', px, pz-4);
    target.hp = 1000;
    stats.crit = 0;
    function shot(height) {
      yaw = 0;
      pitch = Math.atan2(height-eye,4);
      const before = target.hp;
      shoot();
      return before-target.hp;
    }
    check(shot(1) === stats.damage, 'body damage');
    check(shot(2) === 2*stats.damage && target.flinchZ < 0, 'optic damage and direction');
    stats.crit = 1;
    check(shot(2) === 3*stats.damage, 'critical does not multiply twice');
    stats.crit = baseStats().crit;
    turnDelta.set(.1,.03);
    draw(1/60,1);
    check(reducedMotion.matches ? !weaponLag.length() : weaponLag.x > 0, 'weapon inertia preference');
    check(reducedMotion.matches ? target.group.position.z === target.z : target.group.position.z < target.z, 'enemy reaction');
    for (let i=0; i<120; i++) scar(i%8,0,0,.3);
    check(scars.visible && scars.count === scarLimit, 'bounded impact marks');
    startSector(1);
    check(!scars.visible && !scars.count && !weaponLag.length(), 'clear marks and inertia');
    openUpgrade();
    check(ui.cards.children.length === 3, 'three upgrades');
    for (const b of ui.cards.children) {
      const r = b.getBoundingClientRect();
      check(r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, 'cards fit');
      check(b.querySelector('svg') && b.querySelector('.lvl').textContent.includes('→'), 'upgrade art and stats');
    }
    upgradeT = .6;
    key('ArrowRight');
    check(sel === 1 && ui.cards.children[1].classList.contains('sel'), 'select upgrade');
    const choice = choices[1].id;
    key('Space',' ');
    check(sector === 2 && levels[choice] === 1, 'apply selected upgrade');
  }
  function checkEdgeCases() {
    startRound();
    check(validCheckpoint(checkpoint), 'fresh checkpoint');
    for (const bad of [{ diff: 'map' }, { stats: { bolts: 1e12 } }, { ammo: -1 },
      { levels: { rate: '3' } }, { stats: { reload: 0 } }]) {
      check(!validCheckpoint({ ...checkpoint, ...bad }), 'invalid checkpoint ' + JSON.stringify(bad));
    }

    activate('drone', px, pz - 3);
    for (let i = 0; i < 240; i++) updateEnemies(STEP);
    check(hp < stats.maxHp, 'drone reaches stationary player');
    fireNova();
    check(hits === 0 && shots === 0, 'Nova is not a weapon hit');
    clearWorld();
    stats.pierce = 1;
    activate('drone', px, pz - 2);
    activate('drone', px, pz - 4);
    shoot();
    check(hits === 1 && shots === 1, 'one hit per piercing bolt');
    clearWorld();

    hp = stats.maxHp;
    dropPickup(px, pz);
    updatePickups(STEP);
    check(pickups.some(p => p.active), 'preserve repair at full health');
    hp--;
    updatePickups(STEP);
    check(hp === stats.maxHp && !pickups.some(p => p.active), 'collect repair when hurt');
    reserve = stats.mag * MAX_MAGS;
    dropAmmo(px, pz);
    updateAmmo(STEP);
    check(ammoDrops.some(d => d.active), 'preserve ammo at capacity');
    ammo = reserve = 0;
    startEmergency();
    updateAmmo(STEP);
    updateWeapon(STEP);
    check(!emerg && reloading && reserve > 0, 'ammo cancels emergency');

    dashT = jumpBuf = recoil = .1;
    startSector(2);
    check(!dashT && !jumpBuf && !recoil && !reloading && !novaT, 'clean sector transition');
    phase = 'fight';
    queue = [{ at: 0, type: 'sniper' }, { at: 0, type: 'sniper' }];
    for (let i = 1; i < pools.sniper.length; i++) activate('sniper', 4, 4);
    updateDirector(STEP);
    check(queue.length === 1 && markers.filter(m => m.active).length === 1, 'reserve spawn slot');
    removeEnemy(enemies[0]);
    updateDirector(STEP);
    check(!queue.length && markers.filter(m => m.active).length === 2, 'retry queued spawn');

    startSector(5);
    const boss = activate('boss', 0, -8);
    const before = score;
    killEnemy(boss);
    check(ui['banner-sub'].textContent === '+' + fmt(score - before), 'boss points match score');
    show('paused');
    tick(.1);
    check(bossBursts.index === 0 && flashT === 1, 'paused boss effects');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ' }));
    key('Escape');
    tick(STEP);
    check(grounded, 'discard pause-screen jump');
    check(bossBursts.index === 1, 'boss effects resume');
    startSector(6);
    check(!bossBursts && !pCount && !popups.some(p => p.active), 'discard old effects');
  }
  window.runChecks = stage => {
    check(state === 'title' && !runOn, 'title has no active run');
    if (stage === 'round' || stage === 'reload') {
      check(cfg.oled === (stage === 'round' ? DARK : !DARK), 'OLED default or saved preference');
      key('Slash', '?');
      check($('controls').hidden && section === 0, 'gameplay settings');
      key('Tab');
      check(section === 1 && SETTINGS[setSel].id === 'resolution', 'display settings');
      const arrows = [...document.querySelectorAll('.set-row:not([hidden]) .set-val')].map(el => el.getBoundingClientRect().left);
      check(Math.max(...arrows) - Math.min(...arrows) < 1, 'settings arrow alignment');
      const blurRow = $('settings').children[SETTINGS.findIndex(d => d.id === 'blur')];
      check(cfg.blur === (stage === 'round' ? 1 : 2) && !blurRow.hidden, 'default and saved blur');
      blurRow.querySelector(stage === 'round' ? 'button:last-child' : 'button:first-child').click();
      const row = $('settings').children[SETTINGS.findIndex(d => d.id === 'oled')];
      for (const enabled of [true, false]) {
        if (cfg.oled !== enabled) row.click();
        const base = enabled && DARK ? 0 : col(PALETTE.background).getHex();
        check(scene.background.getHex() === base && scene.fog.color.getHex() === base &&
          floorMaterial.color.getHex() === base, 'arena palette');
        if (DARK) check(bloomPass.strength === (enabled ? .46 : .7), 'bloom intensity');
        lastActivity = performance.now() - 61000;
        tick();
        check(document.body.classList.contains('idle') === enabled, 'menu dimming');
        window.dispatchEvent(new PointerEvent('pointermove'));
        check(!document.body.classList.contains('idle'), 'wake on motion');
      }
      if (cfg.oled !== (stage === 'reload' ? DARK : !DARK)) row.click();
      key('Tab');
      check(SETTINGS[setSel].id === 'volume', 'audio settings');
      key('ArrowUp');
      check(SETTINGS[setSel].id === 'spatial', 'keyboard stays in section');
      check(cfg.effects === 1 && cfg.weapons === (stage === 'round' ? 1 : .9), 'saved weapon volume');
      changeSetting(SETTINGS.findIndex(d => d.id === 'weapons'), stage === 'round' ? -1 : 1);
      $('help-tabs').lastElementChild.click();
      check(!$('controls').hidden && $('options').hidden, 'controls page');
      key('Tab');
      check(section === 0, 'cycle settings pages');
      key('Escape');
    }
    key('Space', ' ');
    check(state === 'playing', 'start');
    check(renderer.info.programs.every(p => warmPrograms.has(p.cacheKey)), 'deployment shaders already warm');
    if (reducedMotion.matches) {
      check(!deployment && camera.position.y === EYE, 'skip deployment for reduced motion');
    } else if (stage === 'round' || stage === 'restore') {
      check(deployment && camera.position.y > 5.9 && gun.position.y < -.7, 'deploy from title orbit');
      const started = runTime;
      for (let i=0; i<4; i++) tick(.1);
      check(camera.position.y > EYE && camera.position.y < 5 && runTime > started, 'live simulation during descent');
      for (let i=0; i<4; i++) tick(.1);
      check(!deployment && camera.position.y === EYE && camera.position.z === pz &&
        gun.position.y > -.3 && getComputedStyle($('title')).display === 'none', 'settle at player pose');
    } else if (stage === 'reload') {
      const before = ammo;
      key('KeyF','f');
      check(!deployment && ammo === before-1 && camera.position.y === EYE, 'immediate fire during deployment');
    }
    if (stage === 'round') {
      check(cfg.fovFit === 0, 'automatic FOV default');
      for (const aspect of [32/9, 21/9, 16/9, 16/10, 4/3, 1, 9/16, 1/4]) {
        const zoom = viewZoom(aspect, 75, 0);
        const vertical = 360 / Math.PI * Math.atan(Math.tan(75 * Math.PI / 360) / zoom);
        check(viewZoom(aspect, 75, 1) === 1, 'fixed vertical FOV');
        if (aspect > 21/9) check(zoom > 1 && zoom <= 1.14, 'ultrawide taper');
        else if (aspect >= 16/9) check(zoom === 1, 'wide horizontal expansion');
        else if (aspect >= 1) check(Math.abs(aspect / zoom - 16/9) < 1e-6, 'horizontal coverage');
        else check(vertical > 120 && vertical < 135, 'portrait distortion limit');
      }
      check(camera.zoom === viewZoom(camera.aspect, cfg.fov, 0), 'gameplay projection');
      const fit = SETTINGS.findIndex(d => d.id === 'fovFit');
      changeSetting(fit, 1);
      draw(0);
      check(camera.zoom === 1, 'live fixed FOV');
      changeSetting(fit, -1);
      draw(0);
      check(camera.zoom === gameplayZoom, 'live automatic FOV');
    }
    if (stage === 'round' || stage === 'reload') {
      const native = stage === 'round';
      check(cfg.resolution === (native ? 1 : 0), 'Native default or saved Dynamic choice');
      for (let i = 0; i < 60; i++) adaptResolution(.04);
      check(scaleIndex === (native ? 0 : 2), 'sustained slow frames');
      const ratio = Math.min(devicePixelRatio, 2) * (native ? 1 : .75);
      check(renderer.domElement.width === Math.floor(innerWidth * ratio), '3D buffer width');
      if (composer) check(composer.readBuffer.width === innerWidth * ratio, 'HDR buffer width');
      if (composer) {
        const bright = bloomPass.renderTargetBright;
        check(bright.width === Math.round(innerWidth * ratio * .6 / 2), 'bloom resolution');
        let disposals = 0;
        const count = () => disposals++;
        bright.addEventListener('dispose', count);
        sizeBuffers();
        bright.removeEventListener('dispose', count);
        check(!disposals, 'unchanged size keeps bloom buffers');
      }
    }
    const rect = id => $(id).getBoundingClientRect();
    const separate = (a, b) => a.right <= b.left || a.bottom <= b.top || b.bottom <= a.top;
    check(separate(rect('hud-left'), rect('mission')) && separate(rect('mission'), rect('hud-right')), 'HUD overlap');
    check(rect('hud-left').left === 0 && rect('mission').top === 0 && rect('hud-right').right === innerWidth,
      'top HUD reaches the screen edges');
    check(rect('vitals').left === 0 && rect('ammo').right === innerWidth &&
      rect('vitals').bottom === innerHeight && rect('ammo').bottom === innerHeight &&
      separate(rect('vitals'), rect('ammo')), 'bottom HUD stays in separate corners');
    const shift = cfg.oled && !reducedMotion.matches;
    check(getComputedStyle($('hud')).animationName === 'none' &&
      getComputedStyle($('vitals').firstElementChild).animationName === (shift ? 'hudShift' : 'none'),
      'OLED shifts only the readouts');
    check(getComputedStyle($('crosshair')).translate === 'none', 'fixed aim');
    if (stage === 'reload') check(best >= 1234, 'saved best');
    // The physical A key produces P on this simulated layout.
    key('KeyA', 'P');
    check(state === 'paused', 'layout-aware pause');
    check($('pause-stats').textContent.includes(`Sector ${sector}`) &&
      $('pause-stats').textContent.includes(`${Math.floor(nova*100)}%`), 'pause shows exact charge and sector');
    const panel = $('paused').firstElementChild.getBoundingClientRect();
    const shortcuts = [...$('pause-controls').querySelectorAll('span:not([hidden])')];
    check(panel.left >= 0 && panel.right <= innerWidth && panel.top >= 0 && panel.bottom <= innerHeight &&
      shortcuts.every(el => el.getBoundingClientRect().top === rect('pause-controls').top),
      'pause panel fits with shortcuts on one row');
    check(getComputedStyle($('reload')).visibility === 'hidden', 'pause hides combat prompts');
    key('Slash', '?');
    check(state === 'help' && getComputedStyle($('reload')).visibility === 'hidden', 'settings keep prompts hidden');
    key('Escape');
    check(state === 'paused', 'closing settings returns to pause');
    const frozen = score;
    const shadowFrame = renderer.info.render.frame;
    tick();
    check(renderer.info.render.frame === shadowFrame, 'no repeated paused GPU work');
    applySettings();
    tick();
    check(renderer.info.render.frame > shadowFrame, 'settings invalidate pause cache');
    shake = 0.5;
    tick(1);
    check(shake === 0, 'no frozen shake on pause');
    check(score === frozen, 'pause');
    key('Escape');
    check(state === 'playing', 'resume');
    shake = .5;
    tick();
    check(reducedMotion.matches ? shake === 0 : shake > 0, 'motion preference in play');
    const before = runTime;
    fpsAcc = fpsFrames = 0;
    tick(1);
    check(fpsVal === 1, 'FPS measures unclamped elapsed time');
    check(runTime > before && runTime - before <= 0.10001, 'slow frame clamp');
    if (stage === 'reload') {
      score = 420;
      hp = 37;
      startSector(5);
      check(saved.get('state',null)?.sector === 5, 'primary checkpoint');
      saved.set('state', {sector:-1});
      check(readCheckpoint()?.sector === 5, 'recover a damaged checkpoint');
      return;
    }
    if (stage === 'restore') {
      check(sector === 5 && score === 420 && hp === 37, 'sector checkpoint');
      die();
      check(!readCheckpoint(), 'both copies cleared on death');
      checkEdgeCases();
      checkCombat();
      checkArena();
      checkArenaEdges();
      checkPerformance();
      return;
    }
    key('Space', ' ');
    check(!grounded, 'jump');
    const lock = element => {
      Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: element });
      document.dispatchEvent(new Event('pointerlockchange'));
    };
    lock(null);
    lock(renderer.domElement);
    check(!lockLost, 'quick recapture should cancel pending pause');
    const heading = yaw;
    document.dispatchEvent(new PointerEvent('pointerrawupdate', {pointerType:'mouse', movementX:8}));
    const rawYaw = yaw;
    document.dispatchEvent(new MouseEvent('mousemove', {movementX:8}));
    check(rawYaw !== heading && yaw === rawYaw, 'raw and coalesced aim counted once');
    const turn = () => {
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: 50, movementY: -12 }));
      updateTurnBlur(1/60);
    };
    turn();
    check(blurPass.enabled === !reducedMotion.matches, 'mouse turn and reduced motion');
    if (!reducedMotion.matches) {
      check(blurKernel.x < 0 && blurKernel.y < 0, 'diagonal turn');
      const gl = renderer.getContext();
      const pixels = () => {
        render();
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        if (cfg.bloom && composer) {
          const target = composer.readBuffer;
          check(target.width === w && target.height === h, 'bloom keeps native drawing size');
          renderer.setRenderTarget(target);
          const supported = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
          const color = supported(gl.RGBA16F), depth = supported(gl.DEPTH_COMPONENT24);
          const expected = [4, 2].find(n => color?.includes(n) && depth?.includes(n)) ?? 0;
          check(gl.getParameter(gl.SAMPLES) === expected, 'HDR antialiasing matches device support');
          renderer.setRenderTarget(null);
        }
        const data = new Uint8Array(w * 32 * 4);
        gl.readPixels(0, Math.floor(h/2), w, 32, gl.RGBA, gl.UNSIGNED_BYTE, data);
        check(gl.getError() === gl.NO_ERROR, 'turn render');
        return data;
      };
      for (const bloom of [true, false]) {
        cfg.bloom = bloom;
        turn();
        const moving = pixels();
        check(!!screenCopy === !bloom, 'only copy the direct framebuffer');
        for (let i = 0; i < 12; i++) updateTurnBlur(1/60);
        check(!blurPass.enabled && blurKernel.z === 0, 'stop blur when stationary');
        const still = pixels();
        check(still.some((v,i) => Math.abs(v - moving[i]) > 10), 'visible blur');
      }
      cfg.bloom = true;
      applySettings();
      check(!screenCopy, 'release direct buffer');
      const radius = (hz, ads) => {
        adsK = ads;
        for (let i = 0; i < hz; i++) {
          turnDelta.x = 2.8 / hz;
          updateTurnBlur(1 / hz);
        }
        return blurKernel.z;
      };
      const hip = radius(60, 0);
      check(hip > 0 && Math.abs(radius(144, 0) - hip) < .01, 'refresh-independent blur');
      check(radius(60, 1) < hip, 'reduced blur while aiming');
      adsK = 0;
      key('Escape');
      check(state === 'paused' && !blurPass.enabled, 'no blur in menus');
      key('Escape');
      key('ArrowLeft');
      check(blurPass.enabled, 'keyboard turn');
    }
    const level = cfg.blur;
    cfg.blur = 0;
    turn();
    check(!blurPass.enabled, 'blur off');
    cfg.blur = level;
    checkFiring();
    lock(null);
    lockLostAt -= 100;
    tick();
    check(state === 'paused', 'lost pointer lock');
    key('Escape');
    for (const [n, type] of [[5, 'boss'], [10, 'thumperBoss']]) {
      startSector(n);
      phase = 'fight';
      startWave(waves);
      steps(360);
      check(bossRef?.type === type && bossRef.active, 'boss spawn ' + n);
      tick(0);
      check($('wave').hidden && !$('boss').hidden && rect('boss').height > 0, 'boss replaces wave');
      check(rect('mission').height < innerHeight * .12, 'compact boss display');
    }
    // Advance a minute of combat without making test results depend on player aim.
    const poolSizes = Object.values(pools).map(pool => pool.length);
    for (let second = 0; second < 60; second++) {
      invuln = 2;
      steps(120);
      if (second % 10 === 0) tick();
    }
    check(state === 'playing' && Object.values(pools).every((p, i) => p.length === poolSizes[i]), 'combat pools');
    score = 1234;
    die();
    check(state === 'over' && document.querySelector('#over.show'), 'game over');
    check($('title-best').textContent.includes(formatScore(best)), 'title reflects the latest record');
    const historyRows = Array.from({ length: 8 }, (_, i) => ({
      score: 123456789 - i, sector: 127, kills: 3102, acc: 100, time: 6799, date: Date.now(), mode: 1
    }));
    renderRuns($('runs-over'), historyRows, historyRows[0]);
    fitRecords();
    for (const el of [$('over').firstElementChild, $('runs-over'), $('over').querySelector('.again')]) {
      const rect = el.getBoundingClientRect();
      check(rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
        'full leaderboard and restart shortcut fit the viewport');
    }
    key('Space', ' ');
    check(state === 'playing' && score === 0 && !deployment, 'instant restart');
    tick();
    const canvas = renderer.domElement;
    check(canvas.clientWidth === innerWidth && canvas.clientHeight === innerHeight, 'canvas fit');
    check(!renderer.getContext().isContextLost(), 'WebGL context');
    // Native cycles to Dynamic. Verify that choice after the next page load.
    changeSetting(SETTINGS.findIndex(d => d.id === 'resolution'), 1);
    return { width: innerWidth, height: innerHeight, geometries: renderer.info.memory.geometries };
  };
}

const profiles = {
  ultrawide: { width: 1260, height: 540 },
  portrait: { width: 420, height: 720 },
  systems: { width: 800, height: 450 },
  fullhd: { width: 1920, height: 1080 }
};

async function runProfile(name, page, url) {
  const ready = () => page.waitForFunction(() => typeof window.runChecks === 'function');
  const reload = async () => { await page.reload(); await ready(); };
  if (name === 'systems') {
    await stage('audio', async () => {
      await page.goto(url);
      await ready();
      await page.evaluate(() => window.checkAudio());
    });
    await reload();
    for (const mode of [0,1,2]) {
      await stage(['easy','normal','hard'][mode], async () => {
        await page.evaluate(m => window.checkDifficulty(m,false), mode);
        await reload();
        await page.evaluate(m => window.checkDifficulty(m,true), mode);
      });
    }
    return;
  }

  const light = name === 'portrait';
  await page.emulateMedia({ reducedMotion: light ? 'reduce' : 'no-preference' });
  // Only the first navigation holds compilation. Reloads exercise the
  // unmodified startup sequence with the same origin and saved data.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('loaded')) window.holdFirstCompile = true;
    sessionStorage.setItem('loaded', '1');
  });
  if (light) await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype, get = gl.getExtension;
    gl.getExtension = function(name) {
      return name === 'KHR_parallel_shader_compile' ? null : get.call(this, name);
    };
  });
  const palette = light ? { mode: 'light', background: '#eff1f5', foreground: '#4c4f69', accent: '#1e66f5' } : {};
  await stage('loading', async () => {
    await page.goto(url + '#palette=' + encodeURIComponent(JSON.stringify(palette)));
    await page.waitForFunction(() => typeof window.finishCompile === 'function');
    assert.equal(await page.locator('#loading').isVisible(), true);
    assert.equal(await page.locator('#title').isVisible(), false);
    assert.equal(await page.locator('#loading i').evaluate(el =>
      getComputedStyle(el, '::before').animationName === 'none'), light);
    await page.keyboard.press('Space');
    await page.mouse.click(profiles[name].width / 2, profiles[name].height / 2);
    await page.evaluate(() => window.finishCompile());
    await ready();
  });
  for (const phase of ['round','reload','restore']) {
    await stage(phase, async () => {
      if (phase !== 'round') await reload();
      await page.evaluate(phase => window.runChecks(phase), phase);
    });
  }
  await stage('WebGL recovery', () => page.evaluate(() => window.checkRecovery()));
}

async function main() {
  const selected = process.argv.slice(2);
  if (!selected.length) selected.push('ultrawide','portrait','systems');
  for (const name of selected) assert.ok(Object.hasOwn(profiles, name), 'Unknown test profile: ' + name);
  await withGame({
    script: '(' + harness + ')();',
    beforeWarmup: 'if (window.holdFirstCompile) (' + holdCompilation + ')();',
    args: ['--autoplay-policy=no-user-gesture-required']
  }, async (newPage, url) => {
    for (const name of selected) {
      const page = await newPage(profiles[name]);
      await stage(name, () => runProfile(name, page, url));
      await page.close();
    }
  });
}

main().catch(error => { console.error(error); process.exitCode = 1; });
