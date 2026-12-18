// Boot (generate the world behind a loading screen), game loop, autosave.
(function () {
  const C = SNOW.CONFIG;
  const state = SNOW.state;
  const W = SNOW.world;
  const loadingText = document.getElementById('loading-text');

  // Your own clearing: × combo × treasure-collection bonus
  SNOW.earn = function (amount, x, z) {
    amount *= SNOW.ads.mult() * SNOW.combo.mult * SNOW.treasures.bonus() * SNOW.staffBonus('agent') * SNOW.gadgets.mult() * SNOW.legacy.payMult() * SNOW.business.mult() * SNOW.events.earnMult(x, z);
    SNOW.combo.onClear();
    SNOW.feel.onEarn(amount);
    state.money += amount;
    state.totalEarned += amount;
    SNOW.finance.income('you', amount, x, z);
    SNOW.ui.addEarning(amount, x, z);
    SNOW.quests.onEarn(amount);
  };
  // workers' earnings: no big floater / coins
  SNOW.earnQuiet = function (amount, x, z, member) {
    amount *= SNOW.ads.mult() * SNOW.treasures.bonus() * SNOW.staffBonus('agent') * SNOW.gadgets.mult() * SNOW.legacy.payMult() * SNOW.business.mult() * SNOW.events.quietMult();
    state.money += amount;
    state.totalEarned += amount;
    SNOW.finance.income(member ? 'crew' : 'bonus', amount, x, z, member);
    SNOW.quests.onEarn(amount);
  };

  function step(msg, fn) {
    return new Promise(resolve => {
      loadingText.textContent = msg;
      // two frames so the message actually paints before the heavy work
      requestAnimationFrame(() => requestAnimationFrame(() => { fn(); resolve(); }));
    });
  }

  async function boot() {
    const t0 = performance.now();
    SNOW.portal.loadingStart();
    // wait (briefly) for the game site's SDK, so its cloud save can be read
    await Promise.race([SNOW.portal.ready, new Promise(r => setTimeout(r, 5000))]);
    await step('Mapping the town…', () => SNOW.buildTerrain());
    await step('Dropping 4,194,304 tiles of snow…', () => { SNOW.snow.generate(); SNOW.treasures.place(); });
    await step('Building the world…', () => { W.buildGround(); W.buildProps(); });
    let hadSave = false;
    await step('Loading your progress…', () => {});
    hadSave = await SNOW.load();
    SNOW.snow.recount();
    SNOW.treasures.afterLoad();
    SNOW.permits.afterLoad();
    SNOW.legacy.afterLoad(hadSave);
    SNOW.bootMs = Math.round(performance.now() - t0);

    W.resize();
    W.applyQuality(W.quality);
    SNOW.player.init();
    SNOW.business.init(); // also builds the depot at your rank's stage
    SNOW.facilities.init();
    SNOW.ui.init();
    SNOW.workers.sync();
    SNOW.quests.refresh();
    SNOW.gadgets.init();
    SNOW.unlocks.apply();
    SNOW.goals.init();
    if (SNOW.legacy.startedWinter) setTimeout(() => SNOW.goals.winterStarted(), 600);
    SNOW.contracts.refreshHud(); SNOW.finance.refreshHud(true);
    if (state.layoutMoved) setTimeout(() => SNOW.ui.toast('🏙️ Station Hill, Uptown and Westbrook Village have been rebuilt as real towns, with fresh snow to clear!', true), 2500);
    if (state.refunded) SNOW.ui.toast('Upgrades are now per machine! Your old Warm Boots / Better Grip were refunded: +' + SNOW.ui.fmt(state.refunded), true);
    SNOW.ui.showHint(false); // the guided start shows the first tip
    window.addEventListener('resize', W.resize);
    window.addEventListener('orientationchange', () => setTimeout(W.resize, 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden) doSave(true); });
    window.addEventListener('pagehide', () => doSave(true));
    if (SNOW.dev) SNOW.dev.init();
    SNOW.title.init();
    SNOW.portal.loadingStop();
    if (!SNOW.title.onTitle) SNOW.portal.gameplayStart();
    document.getElementById('loading').remove();
    // Snap camera + chunks before the first frame
    W.updateCamera(1, SNOW.player.pos);
    requestAnimationFrame(frame);
  }

  function doSave(force) {
    SNOW.save(force === true).then(ok => { if (ok) SNOW.ui.flashSaved(); });
  }

  let lastT = performance.now(), time = 0, saveAcc = 0, slowAcc = 0, frameMs = 0;

  // Automatic graphics step-down: if the player has never picked a setting and the
  // game runs below ~35 fps in its first seconds, lower shadow quality (High -> Low -> Fast).
  let aqStart = performance.now() + 3000, aqFrames = 0, aqDone = W.qualityChosen || W.quality === 'off';
  function autoQuality(now) {
    if (aqDone || now < aqStart) return;
    if (W.qualityChosen) { aqDone = true; return; }
    aqFrames++;
    const span = now - aqStart;
    if (span < 4000) return;
    if (span / aqFrames > 28) {
      const next = W.quality === 'high' ? 'low' : 'off';
      W.applyQuality(next);
      SNOW.ui.markQuality();
      SNOW.ui.toast('Graphics lowered to ' + (next === 'low' ? 'Low' : 'Fast') + ' for smoother play (change it in the menu)', true);
      if (next === 'off') aqDone = true;
      aqStart = now + 1500; aqFrames = 0;
    } else aqDone = true;
  }
  // Speed meter: open the game with ?fps on the end of the address to show frame rate and load on screen.
  // Also switchable in Settings → Speed meter.
  let meter = null;
  SNOW.setMeter = on => {
    if (on && !meter) meter = makeMeter();
    else if (!on && meter) { meter.el.remove(); meter = null; }
  };
  function makeMeter() {
    const el = document.createElement('div');
    el.id = 'fps-meter';
    document.body.appendChild(el);
    let n = 0, t0 = performance.now(), worst = 0, renderMs = 0;
    return {
      el,
      frame(now, gap, rMs) {
        n++; worst = Math.max(worst, gap); renderMs = renderMs * 0.95 + rMs * 0.05;
        if (now - t0 < 1000) return;
        const fps = n * 1000 / (now - t0), info = W.renderer.info.render;
        el.className = fps >= 50 ? 'ok' : fps >= 30 ? 'meh' : 'bad';
        el.textContent = Math.round(fps) + ' fps · worst ' + Math.round(worst) + ' ms\n' +
          'game ' + frameMs.toFixed(1) + ' ms · draw ' + renderMs.toFixed(1) + ' ms\n' +
          info.calls + ' draws · ' + Math.round(info.triangles / 1000) + 'k tris\n' +
          'graphics ' + W.quality + ' · ' + Math.round(innerWidth * W.dpr) + '×' + Math.round(innerHeight * W.dpr) + ' px';
        SNOW.speed = { fps, worst, game: frameMs, draw: renderMs, calls: info.calls, tris: info.triangles };
        n = 0; t0 = now; worst = 0;
      }
    };
  }
  if (/[?&]fps\b/.test(location.search) || SNOW.settings.get('fps')) SNOW.setMeter(true);
  // while paused (title screen or pause menu) only the camera, snow and flakes keep going
  let drift = 0;
  const camAt = { x: 0, z: 0 };
  function pausedFrame(rdt) {
    const p = SNOW.player.pos;
    if (SNOW.title.onTitle) { // slow drift around you on the title screen
      drift += rdt * 0.12;
      camAt.x = p.x + Math.sin(drift) * 6; camAt.z = p.z + Math.cos(drift * 0.8) * 4;
    } else { camAt.x = p.x; camAt.z = p.z; }
    W.updateCamera(rdt, camAt);
    const r = W.visibleRect();
    SNOW.snow.updateVisible(r.x0 - 4, r.z0 - 4, r.x1 + 4, r.z1 + 4, 8);
    W.updateSectors(r.x0, r.z0, r.x1, r.z1);
    W.updateFlakes(rdt, time);
  }
  function frame(now) {
    const gap = now - lastT;
    const rdt = Math.min(0.05, (now - lastT) / 1000);
    const dt = rdt * SNOW.feel.timeScale() * (SNOW.devSpeed || 1); // slow motion for big moments (and dev speed)
    lastT = now;
    time += dt;
    state.playTime += rdt;
    const f0 = performance.now();
    if (SNOW.paused) {
      state.playTime -= rdt;
      pausedFrame(rdt);
      frameMs = frameMs * 0.95 + (performance.now() - f0) * 0.05;
      W.renderer.render(W.scene, W.camera);
      if (meter) meter.frame(now, gap, 0);
      requestAnimationFrame(frame);
      return;
    }

    SNOW.input.update();
    SNOW.player.update(dt, time, SNOW.input.move);
    SNOW.workers.update(dt, time);
    W.updateCamera(dt, SNOW.player.pos);
    const r = W.visibleRect();
    SNOW.snow.updateVisible(r.x0 - 4, r.z0 - 4, r.x1 + 4, r.z1 + 4, 8);
    W.updateSectors(r.x0, r.z0, r.x1, r.z1);
    W.updateParticles(dt);
    W.updateFlakes(dt, time);
    SNOW.ui.updateMoney();
    SNOW.ui.tickFloaters(dt);
    SNOW.ui.tickMap(rdt);
    SNOW.quests.update(dt, time);
    SNOW.combo.update(dt);
    SNOW.treasures.update(dt);
    SNOW.gadgets.update(dt, time);
    SNOW.unlocks.update(dt);
    SNOW.events.update(dt, time);
    SNOW.legacy.update(rdt);
    SNOW.feel.update(rdt);
    SNOW.goals.update(rdt);
    SNOW.business.update(rdt);
    SNOW.finance.update(dt);
    SNOW.contracts.update(dt);
    SNOW.facilities.update(dt);
    SNOW.depot.update(rdt);
    SNOW.tutorial.update(dt);
    SNOW.polish.update(dt, time);
    SNOW.ads.update(dt);

    slowAcc += dt;
    if (slowAcc > 0.5) {
      slowAcc = 0;
      SNOW.ui.updateProgress();
      SNOW.ui.updateGoal(0.5);
      SNOW.ui.drawMap();
      SNOW.ui.checkGoals();
    }
    saveAcc += dt;
    if (saveAcc >= C.autosaveSeconds) { saveAcc = 0; doSave(); }

    autoQuality(now);
    frameMs = frameMs * 0.95 + (performance.now() - f0) * 0.05;
    SNOW.frameMs = frameMs;
    const r0 = performance.now();
    W.renderer.render(W.scene, W.camera);
    if (meter) meter.frame(now, gap, performance.now() - r0);
    requestAnimationFrame(frame);
  }

  boot();
})();
