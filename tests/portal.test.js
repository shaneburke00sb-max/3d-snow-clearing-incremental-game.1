const { chromium } = require('playwright');
// Game-site support: runs the game with stand-in CrazyGames and GameDistribution SDKs (same calls as the real ones)
// and checks loading/gameplay events, bonus ads, break ads and the cloud save. Run: node tests/portal.test.js
const GAME = 'file://' + require('path').resolve(__dirname, '..', 'index.html');
const MOCK_CG = `
window.__cg = { calls: [] };
const log = n => window.__cg.calls.push(n);
const data = { getItem: k => localStorage.getItem('mockcg.' + k), setItem: (k, v) => { log('set:' + k + ':' + v.length); localStorage.setItem('mockcg.' + k, v); },
  removeItem: k => localStorage.removeItem('mockcg.' + k), clear: () => {} };
window.CrazyGames = { SDK: {
  environment: 'crazygames',
  init: () => { log('init'); return Promise.resolve(); },
  game: { loadingStart: () => log('loadingStart'), loadingStop: () => log('loadingStop'), gameplayStart: () => log('gameplayStart'),
    gameplayStop: () => log('gameplayStop'), happytime: () => log('happytime'), settings: { muteAudio: false }, addSettingsChangeListener: () => {} },
  ad: { requestAd: (type, cb) => { log('ad:' + type); setTimeout(() => cb.adStarted(), 50); setTimeout(() => cb.adFinished(), 600); } },
  data
} };`;
const MOCK_GD = `
window.__gd = { calls: [] };
window.gdsdk = { showAd: t => { window.__gd.calls.push('ad:' + (t || 'mid')); window.GD_OPTIONS.onEvent({ name: 'SDK_GAME_PAUSE' });
  return new Promise(r => setTimeout(() => { if (t === 'rewarded') window.GD_OPTIONS.onEvent({ name: 'SDK_REWARDED_WATCH_COMPLETE' }); window.GD_OPTIONS.onEvent({ name: 'SDK_GAME_START' }); r(); }, 500)); } };
setTimeout(() => window.GD_OPTIONS.onEvent({ name: 'SDK_READY' }), 10);`;
(async () => {
  const b = await chromium.launch();
  const errs = [], res = {};
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const net = [];
  await ctx.route('https://sdk.crazygames.com/**', r => r.fulfill({ contentType: 'text/javascript', body: MOCK_CG }));
  await ctx.route('https://html5.api.gamedistribution.com/**', r => r.fulfill({ contentType: 'text/javascript', body: MOCK_GD }));
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(String(e)));
  p.on('request', r => { if (!r.url().startsWith('file:')) net.push(r.url()); });
  // ---- plain build: no SDK, no ad button
  await p.goto(GAME + '?play');
  await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 });
  await p.waitForTimeout(1500);
  res.plain = await p.evaluate(() => ({ portal: SNOW.portal.name, adBtn: !document.getElementById('ad-btn').hidden }));
  res.plainNet = net.filter(u => /crazygames|gamedistribution/.test(u)).length;
  // ---- CrazyGames
  await p.goto(GAME + '?portal=crazygames');
  await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 });
  await p.waitForTimeout(800);
  res.cgBoot = await p.evaluate(() => window.__cg.calls.slice());
  await p.click('#play-btn', { force: true }); await p.waitForTimeout(600);
  res.adBtn = await p.evaluate(() => !document.getElementById('ad-btn').hidden);
  // let the first cooldown pass
  await p.evaluate(() => { for (let i = 0; i < 40; i++) SNOW.ads.update(1); });
  await p.click('#ad-btn', { force: true }); await p.waitForTimeout(300);
  res.offerOpen = await p.evaluate(() => !document.getElementById('ad-offer').hidden);
  await p.click('#ad-boost', { force: true });
  await p.waitForTimeout(200);
  res.pausedDuringAd = await p.evaluate(() => SNOW.paused && SNOW.portal.adPlaying);
  await p.waitForTimeout(800);
  res.afterAd = await p.evaluate(() => ({ paused: SNOW.paused, boost: Math.round(SNOW.ads.boost), mult: SNOW.ads.mult() }));
  // cash
  await p.evaluate(() => { SNOW.ads.update(400); });
  const m0 = await p.evaluate(() => SNOW.state.money);
  await p.click('#ad-btn', { force: true }); await p.click('#ad-cashbtn', { force: true }); await p.waitForTimeout(1200);
  res.cashGain = Math.round(await p.evaluate(() => SNOW.state.money) - m0);
  // earn something, pause/resume, save
  await p.keyboard.down('KeyD'); await p.waitForTimeout(2500); await p.keyboard.up('KeyD');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // a break ad is due when enough play time has passed
  await p.evaluate(() => SNOW.ads.update(600));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.waitForTimeout(1200);
  await p.evaluate(() => SNOW.save(true));
  await p.waitForTimeout(500);
  res.cgCalls = await p.evaluate(() => window.__cg.calls.filter(c => !c.startsWith('set:')));
  res.cloudWrites = await p.evaluate(() => window.__cg.calls.filter(c => c.startsWith('set:')));
  const zeros = () => p.evaluate(() => { let n = 0; const d = SNOW.snow.depth; for (let i = 0; i < d.length; i++) if (d[i] === 0) n++; return n; });
  const z0 = await zeros();
  const before = await p.evaluate(() => ({ money: Math.round(SNOW.state.money), earned: Math.round(SNOW.state.totalEarned), x: Math.round(SNOW.state.x) }));
  // wipe this browser's IndexedDB: progress must come back from the "cloud"
  await p.evaluate(() => new Promise(r => { SNOW.skipSave = true; const q = indexedDB.deleteDatabase(SNOW.CONFIG.dbName); q.onsuccess = q.onerror = q.onblocked = r; }));
  await p.goto(GAME + '?portal=crazygames&play');
  await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 });
  await p.waitForTimeout(500);
  const after = await p.evaluate(() => ({ money: Math.round(SNOW.state.money), earned: Math.round(SNOW.state.totalEarned), x: Math.round(SNOW.state.x) }));
  res.cloudRestore = { before, after };
  res.zeroTiles = { before: z0, after: await zeros() };
  // ---- GameDistribution
  await p.evaluate(() => localStorage.clear());
  await p.goto(GAME + '?portal=gamedistribution&play');
  await p.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 });
  await p.waitForTimeout(800);
  await p.evaluate(() => { for (let i = 0; i < 40; i++) SNOW.ads.update(1); });
  res.gdBtn = await p.evaluate(() => !document.getElementById('ad-btn').hidden);
  await p.click('#ad-btn', { force: true }); await p.click('#ad-boost', { force: true }); await p.waitForTimeout(1200);
  res.gd = await p.evaluate(() => ({ calls: window.__gd.calls, boost: Math.round(SNOW.ads.boost), paused: SNOW.paused }));
    const checks = [
    ['plain build has no SDK or ad button', res.plain.portal === '' && !res.plain.adBtn && res.plainNet === 0],
    ['CrazyGames: init, loadingStart, loadingStop', ['init', 'loadingStart', 'loadingStop'].every(c => res.cgBoot.includes(c))],
    ['bonus offer opens', res.offerOpen],
    ['game paused during ad', res.pausedDuringAd],
    ['2x boost after rewarded ad', !res.afterAd.paused && res.afterAd.mult === 2],
    ['instant cash paid', res.cashGain > 0],
    ['break ad shown at a pause', res.cgCalls.includes('ad:midgame')],
    ['gameplayStart/Stop alternate', res.cgCalls.filter(c => /^gameplay/.test(c)).every((c, i, a) => i === 0 || c !== a[i - 1])],
    ['cloud save written', res.cloudWrites.some(c => c.startsWith('set:snowday.meta')) && res.cloudWrites.some(c => c.startsWith('set:snowday.snow'))],
    ['progress restored from cloud', JSON.stringify(res.cloudRestore.before) === JSON.stringify(res.cloudRestore.after)],
    ['snow restored from cloud', res.zeroTiles.before === res.zeroTiles.after],
    ['GameDistribution rewarded ad + boost', res.gdBtn && res.gd.calls.includes('ad:rewarded') && res.gd.boost > 0 && !res.gd.paused],
    ['no page errors', errs.length === 0]
  ];
  let bad = 0;
  checks.forEach(([n, ok]) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) bad++; });
  if (errs.length) console.log(errs);
  console.log(bad ? bad + ' FAILED' : 'ALL PASSED');
  process.exitCode = bad ? 1 : 0;
  await b.close();
})();
