// Renders a clean game scene (no HUD) for store art.
// Usage: PX=530 PZ=482 node tools/store/scene.js 1920 1080 scene-1920x1080.png 36
// (also 800 1200 scene-800x1200.png 20, and 1000 1000 scene-1000.png 22), then run compose.js.
const { chromium } = require('playwright');
const [W, H, OUT, VIEW] = [+process.argv[2], +process.argv[3], process.argv[4], +(process.argv[5] || 13)];
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.stack));
  await p.goto('file://' + require('path').resolve(__dirname, '..', '..', 'index.html') + '?play');
  await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 });
  await p.addStyleTag({ content: 'body > *:not(canvas){display:none !important}' });
  await p.evaluate(([V, PX, PZ]) => { const process = { env: { PX, PZ } };
    SNOW.skipSave = true; SNOW.state.tut = 99; SNOW.world.applyQuality('high', true);
    const s = SNOW.state, S = SNOW.snow;
    // carve some cleared paths around the yard and street, like a player who's been at it a while
    const x0 = +(514), z0 = +(524);
    SNOW.depot.show(4, false);
    const strip = (ax, az, bx, bz, w) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5); for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; S.clearFootprint('rect', x, z, (bx - ax) / Math.hypot(bx - ax, bz - az), (bz - az) / Math.hypot(bx - ax, bz - az), w, 0.6, 99); } };
    strip(x0 - 50, z0 + 22, x0 + 50, z0 + 22, 7);
    strip(x0 - 6, z0 - 6, x0 - 6, z0 + 22, 3);
    strip(x0 + 10, z0 - 10, x0 + 10, z0 + 22, 4);
    strip(x0 - 24, z0 + 4, x0 + 10, z0 + 4, 1.6);
    s.owned.truck = true; s.owned.plowtruck = true;
    const best = SNOW.CONFIG.tools.find(t => t.id === 'atv') ? 'atv' : 'truck';
    s.owned[best] = true; s.equipped = best; SNOW.player.equipVisuals();
    s.x = +(process.env.PX || x0 + 10); s.z = +(process.env.PZ || z0 + 12); SNOW.player.pos.set(s.x, 0, s.z);
    const tools = ['shovel', 'wide', 'sled', 'blower', 'shovel', 'blower'];
    for (let i = 0; i < tools.length; i++) s.staff.push({ role: 'crew', name: 'C' + i, tool: tools[i] });
    SNOW.workers.sync(); if (SNOW.workers.callAll) SNOW.workers.callAll();
    SNOW.world.setView(V, true);
  }, [VIEW, process.env.PX, process.env.PZ]);
  await p.keyboard.down('KeyD'); await p.keyboard.down('KeyS'); await p.waitForTimeout(1600);
  await p.keyboard.up('KeyD'); await p.keyboard.up('KeyS');
  await p.waitForTimeout(4500);
  await p.evaluate(V => SNOW.world.setView(V, true), VIEW);
  await p.waitForTimeout(600);
  await p.screenshot({ path: OUT });
  console.log(OUT, 'errors', errs);
  await b.close();
})();
