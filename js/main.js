// Boot, game loop, snowfall and autosave.
(function () {
  const C = SNOW.CONFIG;
  const state = SNOW.state;
  const W = SNOW.world;
  const ui = SNOW.ui;

  let moneyShown = -1;
  SNOW.earn = function (amount, wx, wz) {
    state.money += amount;
    state.totalEarned += amount;
    ui.addEarning(amount, wx, wz);
  };

  // ---------- boot ----------
  const hadSave = SNOW.load();
  W.refreshAllSnow();
  ui.update(true);
  ui.updateClearPct();
  ui.showHint(!hadSave || state.totalEarned === 0);
  W.resize();
  window.addEventListener('resize', W.resize);
  window.addEventListener('orientationchange', () => setTimeout(W.resize, 200));

  // ---------- autosave ----------
  function doSave() {
    if (SNOW.skipSave) return;
    if (SNOW.save()) ui.flashSaved();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) doSave(); });
  window.addEventListener('pagehide', doSave);

  // ---------- snowfall refill ----------
  function snowfall(dt) {
    const inc = C.snowfallPerSecond * dt;
    const s = state.snow;
    for (let i = 0; i < s.length; i++) {
      if (s[i] < 1) { s[i] = Math.min(1, s[i] + inc); W.markDirty(i); }
    }
  }

  // ---------- loop ----------
  let lastT = performance.now();
  let fallAcc = 0, saveAcc = 0, pctAcc = 0, time = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;

    SNOW.input.update(dt);

    fallAcc += dt;
    if (fallAcc >= C.snowfallTick) { snowfall(fallAcc); fallAcc = 0; }

    W.flushSnow();
    SNOW.tools.updateParticles(dt);
    W.updateFlakes(dt, time);
    SNOW.tools.updateCursor(dt, time, SNOW.input.pos, SNOW.input.hover || SNOW.input.active);

    if (Math.floor(state.money) !== moneyShown) { moneyShown = Math.floor(state.money); ui.update(); }
    ui.tickFloaters(dt);

    pctAcc += dt;
    if (pctAcc > 0.5) { pctAcc = 0; ui.updateClearPct(); }

    saveAcc += dt;
    if (saveAcc >= C.autosaveSeconds) { saveAcc = 0; doSave(); }

    W.renderer.render(W.scene, W.camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  document.getElementById('loading').remove();
})();
