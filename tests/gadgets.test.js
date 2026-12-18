// Shop + gadget test: plays through the gradual unlocks in the order a new player meets them and checks
// each step (Equipment -> Upgrades -> Staff -> Gadgets via Uncle Gus's gift), then uses every gadget.
//
// Run from the repository folder (needs Node.js; Playwright is installed once, not committed):
//   npm install --no-save playwright && npx playwright install chromium
//   node tests/gadgets.test.js            (add --shots to save screenshots in tests/out/)
//
// Shortcuts: the Staff tab is unlocked directly instead of waiting for Theo's story message, play time is
// moved to 40 s so Uncle Gus's gift arrives, and pulsing buttons are clicked without waiting for them to settle.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const GAME = 'file://' + path.resolve(__dirname, '..', 'index.html');
const SHOTS = process.argv.includes('--shots');
const outDir = path.join(__dirname, 'out');
if (SHOTS) fs.mkdirSync(outDir, { recursive: true });
const shot = (p, name) => SHOTS ? p.screenshot({ path: path.join(outDir, name + '.png') }) : null;
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(GAME + '?play');
  await p.waitForFunction(() => !document.getElementById('loading'));
  await p.evaluate(() => { SNOW.world.applyQuality('off', true); SNOW.state.tut = 99; document.getElementById('tut').hidden = true; });
  await p.mouse.click(550, 350);
  const tabs = () => p.evaluate(() => [...document.querySelectorAll('#shop .tabs button')].filter(b => !b.hidden).map(b => b.dataset.tab).join(','));
  const shopOpen = () => p.evaluate(() => !document.getElementById('shop').hidden);
  const openShop = async () => { if (!(await shopOpen())) { await p.click('#shop-btn', { force: true }); await p.waitForTimeout(250); } };
  const waitGame = s => p.evaluate(s => new Promise(r => { const t0 = SNOW.state.playTime; (function w() { SNOW.state.playTime > t0 + s ? r() : setTimeout(w, 50); })(); }), s);

  // 1. new game: only the Equipment tab
  check(await tabs() === 'tools', 'new game shows only the Equipment tab (' + await tabs() + ')');
  const m0 = await p.evaluate(() => SNOW.state.money);
  await p.keyboard.down('KeyS'); await p.waitForTimeout(3000); await p.keyboard.up('KeyS');
  check(await p.evaluate(() => SNOW.state.money) > m0, 'bare hands earn money');

  // 2. early machines: buying closes the shop so you can try it
  await p.evaluate(() => { SNOW.state.money = 5e6; SNOW.ui.updateMoney(true); });
  await openShop();
  await p.click('#shop-list .row-item:nth-of-type(2) button'); await p.waitForTimeout(250);
  check(!(await shopOpen()), 'buying the Hand Shovel closes the shop');
  for (let i = 3; i <= 9; i++) { await openShop(); await p.click(`#shop-list .row-item:nth-of-type(${i}) button`); await p.waitForTimeout(150); }
  const owned = await p.evaluate(() => Object.keys(SNOW.state.owned));
  check(owned.length === 9 && owned.includes('atv'), 'bought machines 2-9 (' + owned.join(',') + ')');

  // 3. Upgrades tab appears after the Wide Shovel; Staff and Gadgets still hidden
  await waitGame(1);
  let t = await tabs();
  check(t.includes('upgrades') && !t.includes('workers') && !t.includes('gadgets'), 'Upgrades tab unlocked by the Wide Shovel (' + t + ')');

  // 4. Staff tab: arrives with Theo's message in the story (skip ahead to it)
  await p.evaluate(() => { SNOW.quests.story < 2 ? SNOW.unlocks.unlock('staff') : 0; });
  await waitGame(1);
  check((await tabs()).includes('workers'), 'Staff tab unlocked');
  await openShop();
  await p.click('.tabs button[data-tab=workers]'); await p.waitForTimeout(200);
  const vis = () => p.evaluate(() => ['hunter', 'scout', 'mechanic', 'agent', 'foreman'].filter(r => document.querySelector('button[data-hire=' + r + ']')));
  let v = await vis();
  check(v.join() === 'mechanic', 'only the Mechanic is for hire (own the ATV); others locked (' + v.join() + ')');
  check(await p.evaluate(() => !!document.querySelector('#shop .row-item.locked')), 'locked "new specialist" row shows a hint');
  for (let i = 0; i < 3; i++) { await p.click('button[data-hire=crew]'); await p.waitForTimeout(150); }
  await waitGame(1); await p.waitForTimeout(300);
  v = await vis();
  check(v.includes('foreman') && !v.includes('hunter') && !v.includes('agent'), '3 crew unlock the Foreman (' + v.join() + ')');
  for (const r of v) await p.click(`button[data-hire=${r}]`);
  await p.click('button[data-gear]'); await p.waitForTimeout(200);
  await shot(p, 'staff');
  const staff = await p.evaluate(() => SNOW.state.staff.map(m => m.role + (m.tool ? ':' + m.tool : '')));
  check(staff.length === 5, 'hired 3 crew + mechanic + foreman, one crew upgraded (' + staff.join(' ') + ')');

  // 5. Gadgets: hidden until Uncle Gus's gift (needs 40 s of play), opened from Messages
  check(!(await tabs()).includes('gadgets'), 'Gadgets tab still hidden before the gift');
  await p.click('#shop-close');
  await p.evaluate(() => { SNOW.state.playTime = Math.max(SNOW.state.playTime, 41); });
  await p.waitForFunction(() => SNOW.state.quests.active.some(o => o.type === 'gift'), null, { timeout: 30000 });
  await p.click('#msg-btn', { force: true }); await p.waitForTimeout(300);
  await p.click('button.claim', { force: true });
  await p.waitForTimeout(400);
  check(await p.evaluate(() => !!SNOW.state.gadgets.horn), 'Uncle Gus\'s gift gives the Air Horn');
  check((await tabs()).includes('gadgets'), 'Gadgets tab unlocked by the gift');
  await p.evaluate(() => { const x = document.getElementById('msg-close'); if (x && x.offsetParent) x.click(); });

  // 6. Gadgets tab shows owned + the next two; buying reveals the next
  await openShop();
  await p.click('.tabs button[data-tab=gadgets]'); await p.waitForTimeout(200);
  const shown = () => p.evaluate(() => [...document.querySelectorAll('#shop-gadgets button[data-g]')].map(b => b.dataset.g).join(','));
  check(await shown() === 'horn,boots,flamer', 'Gadgets tab shows the horn + next two (' + await shown() + ')');
  await p.evaluate(() => { SNOW.state.money += 1e8; SNOW.ui.updateMoney(true); }); await p.waitForTimeout(300);
  for (const g of ['boots', 'flamer', 'bomb', 'magnet', 'dryer', 'tornado']) {
    await p.click(`button[data-g=${g}]`).catch(() => console.log('  (could not click ' + g + ')'));
    await p.waitForTimeout(250);
  }
  check(await p.evaluate(() => Object.keys(SNOW.state.gadgets).length) === 7, 'bought all 7 gadgets one after another');
  await shot(p, 'gadgets-tab');
  await p.click('#shop-close');
  check(await p.evaluate(() => document.querySelectorAll('#gadget-bar .gadget').length) === 7, '7 gadget buttons on screen');

  // 7. use them by key: they clear snow and start the configured cooldown
  await p.evaluate(() => { SNOW.state.equipped = 'blower'; SNOW.player.equipVisuals(); });
  for (const [k, name, wait] of [['Digit1', 'horn', 500], ['Digit2', 'boots', 800], ['Digit3', 'flamer', 1500], ['Digit4', 'bomb', 900], ['Digit5', 'magnet', 300], ['Digit6', 'dryer', 1200], ['Digit7', 'tornado', 2500]]) {
    const a = await p.evaluate(() => SNOW.state.money);
    await p.keyboard.press(k); await p.waitForTimeout(wait);
    await p.keyboard.down(name === 'boots' ? 'KeyA' : 'KeyD'); await p.waitForTimeout(600); await p.keyboard.up(name === 'boots' ? 'KeyA' : 'KeyD');
    const r = await p.evaluate(n => ({ cd: SNOW.gadgets.cooldown(n), want: SNOW.CONFIG.gadgets.find(g => g.id === n).cooldown * SNOW.legacy.cdMult(), money: SNOW.state.money }), name);
    check(r.cd > r.want - 5 && r.cd <= r.want, name + ' used: cooldown ' + Math.round(r.cd) + ' / ' + r.want + ' s, earned ' + Math.round(r.money - a));
    await shot(p, 'g-' + name);
  }
  check(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await b.close();
  process.exitCode = fails ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
