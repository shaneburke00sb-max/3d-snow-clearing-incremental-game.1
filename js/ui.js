// HUD, shop, minimap + big map, zone banner, floating "+$", toasts, menu, victory screen.
(function () {
  const C = SNOW.CONFIG;
  const state = SNOW.state;
  const $ = id => document.getElementById(id);

  // ---------- number formatting ----------
  const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx'];
  function fmtNum(n, small) {
    if (n < 10 && small) return n.toFixed(2);
    if (n < 1e6) return Math.floor(n).toLocaleString('en-US');
    let u = 0;
    while (n >= 1000 && u < SUFFIX.length - 1) { n /= 1000; u++; }
    return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + SUFFIX[u];
  }
  const fmt = (n, small) => '$' + fmtNum(n, small);

  // ---------- HUD ----------
  const moneyEl = $('money'), progBar = $('progress-fill'), progText = $('progress-text'), tilesText = $('tiles-text');
  const chipName = $('chip-name'), chipStats = $('chip-stats');
  const shopBadge = $('shop-badge');
  let shownMoney = -1;

  function updateMoney(force) {
    const m = Math.floor(state.money);
    if (m === shownMoney && !force) return;
    shownMoney = m;
    moneyEl.textContent = fmt(state.money);
    shopBadge.hidden = !affordable().any;
    updateGoal();
    if (shopOpen) refreshShop();
  }
  function updateProgress() {
    const S = SNOW.snow;
    const frac = 1 - S.leftBytes / S.totalBytes;
    const pct = frac * 100;
    progBar.style.width = Math.max(0.3, pct) + '%';
    progText.textContent = (pct < 1 ? pct.toFixed(3) : pct < 10 ? pct.toFixed(2) : pct.toFixed(1)) + '% of all snow cleared';
    tilesText.textContent = S.tilesLeft.toLocaleString('en-US') + ' of ' + S.tilesTotal.toLocaleString('en-US') + ' tiles left';
  }
  function updateChip() {
    const t = SNOW.tool();
    if (chipName.textContent && chipName.textContent !== t.name) {
      const chip = $('tool-chip'); SNOW.replay(chip, 'pop');
      if (SNOW.player && SNOW.player.pop) SNOW.player.pop();
    }
    chipName.textContent = t.name;
    const st = SNOW.toolStats();
    chipStats.textContent = (t.flame ? +st.width.toFixed(1) + ' m of fire' : +st.width.toFixed(2) + ' m wide') + ' · ' + st.speed.toFixed(1) + ' m/s';
  }

  // ---------- shop: Equipment / Upgrades / Workers tabs ----------
  const shop = $('shop'), shopList = $('shop-list'), upEl = $('shop-upgrades'), wkEl = $('shop-workers');
  let shopOpen = false, tab = 'tools', upTool = null;
  const rows = [];
  const tabBtns = Array.from(shop.querySelectorAll('.tabs button'));
  function closeShop() { shopOpen = false; shop.hidden = true; }
  function openShop() { shopOpen = true; shopKey = ''; $('shop-btn').classList.remove('new'); refreshShop(); openPanel(shop); }
  tabBtns.forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
  function setTab(t) {
    tab = t;
    tabBtns.forEach(b => { b.classList.toggle('on', b.dataset.tab === t); if (b.dataset.tab === t) b.classList.remove('new'); });
    shopList.hidden = t !== 'tools'; upEl.hidden = t !== 'upgrades'; wkEl.hidden = t !== 'workers'; $('shop-gadgets').hidden = t !== 'gadgets';
    if (t === 'upgrades') upTool = state.equipped;
    shopKey = '';
    refreshShop();
  }
  function statLine(t) {
    if (t.flame) return 'Melts a ' + t.width + ' × ' + t.length + ' m patch ahead with a jet of fire';
    return t.width + ' m wide · ' + t.speed + ' m/s · ' + (t.kind === 'walk' ? 'carried' : t.kind === 'ride' ? 'ride-on' : 'vehicle');
  }
  function buildShop() {
    C.tools.forEach((t, i) => {
      const r = document.createElement('div');
      r.className = 'row-item';
      r.innerHTML = '<span class="tier">' + (i + 1) + '</span><span class="info"><b>' + t.name + '</b><small>' + statLine(t) + '</small></span><button type="button"></button>';
      const btn = r.querySelector('button');
      btn.addEventListener('click', () => {
        if (state.owned[t.id]) { equip(t.id); return; }
        if (state.money < t.price) return;
        state.money -= t.price;
        state.owned[t.id] = true;
        equip(t.id);
        toast('Bought the ' + t.name + '!');
        SNOW.audio.buy();
        celebrate(t);
        if (Object.keys(state.owned).length <= 4) closeShop(); // early on: straight back out to try it
        SNOW.save();
      });
      shopList.appendChild(r);
      rows.push({ t, r, btn });
    });
  }
  // Upgrades tab: the chosen machine's three upgrade tracks, plus chips to pick another machine you own
  function renderUpgrades() {
    const owned = C.tools.filter(t => state.owned[t.id]);
    if (!state.owned[upTool]) upTool = state.equipped;
    const t = SNOW.tool(upTool), st = SNOW.toolStats(upTool);
    let html = '<div class="chips">' + owned.map(o => '<button type="button" data-id="' + o.id + '" class="' + (o.id === upTool ? 'on' : '') + '">' + o.name + '</button>').join('') + '</div>';
    html += '<p class="small">Upgrades belong to each machine. Fully upgrading one costs about as much as the next machine.</p>';
    C.toolUpgrades.forEach(u => {
      const lv = SNOW.upLevel(t.id, u.id), cost = SNOW.toolUpCost(t.id, u.id), max = lv >= u.max;
      const now = u.id === 'speed' ? st.speed.toFixed(2) + ' m/s' : u.id === 'power' ? (st.power * 100).toFixed(0) + ' cm/s' : st.width.toFixed(2) + ' m';
      let dots = ''; for (let i = 0; i < u.max; i++) dots += '<i class="' + (i < lv ? 'on' : '') + '"></i>';
      html += '<div class="row-item"><span class="tier up">' + (u.id === 'speed' ? '»' : u.id === 'power' ? '↯' : '↔') + '</span>' +
        '<span class="info"><b>' + u.name + ' <span class="lv">' + dots + '</span></b><small>' + u.desc + ' · +' + Math.round(u.per * 100) + '% per level · now ' + now + '</small></span>' +
        '<button type="button" data-up="' + u.id + '" class="' + (max ? '' : state.money >= cost ? 'buy' : '') + '"' + (max || state.money < cost ? ' disabled' : '') + '>' + (max ? 'Max' : fmt(cost)) + '</button></div>';
    });
    upEl.innerHTML = html;
    upEl.querySelectorAll('.chips button').forEach(b => b.addEventListener('click', () => { upTool = b.dataset.id; shopKey = ''; refreshShop(); }));
    upEl.querySelectorAll('button[data-up]').forEach(b => b.addEventListener('click', () => buyUpgrade(t.id, b.dataset.up)));
  }
  function buyUpgrade(toolId, upId) {
    const u = C.toolUpgrades.find(x => x.id === upId), lv = SNOW.upLevel(toolId, upId), cost = SNOW.toolUpCost(toolId, upId);
    if (lv >= u.max || state.money < cost) return;
    state.money -= cost;
    if (!state.toolUp[toolId]) state.toolUp[toolId] = {};
    state.toolUp[toolId][upId] = lv + 1;
    toast(SNOW.tool(toolId).name + ': ' + u.name + ' level ' + (lv + 1) + '!');
    SNOW.audio.buy();
    shopKey = '';
    if (toolId === state.equipped) { SNOW.player.equipVisuals(); SNOW.player.pop(); }
    updateChip();
    updateMoney(true);
    refreshShop();
  }
  // Staff tab: your crew (each with their own machine) and the specialists
  function renderWorkers() {
    const SF = C.staff, crew = state.staff.filter(m => m.role === 'crew'), cc = SNOW.hireCost('crew'), full = crew.length >= SF.crewMax;
    let html = '<p class="small">Staff work while the game is open (never while it\'s closed). Crew clear snow near you (or wherever you send them: 🏢 → Crew); specialists help in other ways. ' + (SNOW.finance.live ? 'Everyone is paid a wage while the game runs.' : 'They work for free until your business is a ' + SNOW.finance.liveRank() + '; after that they\'re paid a wage while the game runs.') + '</p>';
    html += '<h3 class="sub">Snow crew <span>' + crew.length + ' / ' + SF.crewMax + '</span></h3>';
    html += '<div class="row-item' + (!full && state.money < cc ? ' dim' : '') + '"><span class="tier wk">👷</span><span class="info"><b>Hire a crew member</b>' +
      '<small>Starts with a Hand Shovel; buy them better machines below. Crew work at ' + Math.round(SNOW.finance.crewSkill() * 100) + '% of a machine\'s speed and power, and can use machines up to ' + (SF.gearGap === 1 ? 'one step' : SF.gearGap + ' steps') + ' below your best. Wage: about ' + fmt(SNOW.finance.wageOf({ role: 'crew', tool: 'shovel' })) + '/min to start (more on bigger machines and in richer districts)' + (SNOW.finance.live ? '' : ', from ' + SNOW.finance.liveRank()) + '.</small></span>' +
      '<button type="button" data-hire="crew" class="' + (full ? '' : state.money >= cc ? 'buy' : '') + '"' + (full || state.money < cc ? ' disabled' : '') + '>' + (full ? 'Full crew' : 'Hire ' + fmt(cc)) + '</button></div>';
    crew.forEach(m => {
      const t = SNOW.tool(m.tool), nx = SNOW.nextGear(m), cost = nx ? SNOW.gearCost(nx) : 0;
      const after = C.tools[C.tools.indexOf(t) + 1], needs = SNOW.gearNeeds(m);
      html += '<div class="row-item crew"><span class="tier wk">🧑</span><span class="info"><b>' + m.name + '</b><small>Using: ' + t.name +
        (nx ? ' · next: ' + nx.name : after && needs ? ' · their ' + after.name + ' unlocks when you own a ' + needs.name : after ? ' · already on the best machine they can use' : ' · the best there is!') + '</small></span>' +
        '<button type="button" data-gear="' + state.staff.indexOf(m) + '" class="' + (nx && state.money >= cost ? 'buy' : '') + '"' + (!nx || state.money < cost ? ' disabled' : '') + '>' + (nx ? '⬆ ' + fmt(cost) : 'Top gear') + '</button></div>';
    });
    const shown = SF.roles.filter(r => SNOW.unlocks.role(r.id)), nextRole = SF.roles.find(r => !SNOW.unlocks.role(r.id));
    if (shown.length || nextRole) html += '<h3 class="sub">Specialists</h3>';
    shown.forEach(r => {
      const n = SNOW.staffCount(r.id), cost = SNOW.hireCost(r.id), max = n >= r.max;
      let dots = ''; for (let i = 0; i < r.max; i++) dots += '<i class="' + (i < n ? 'on' : '') + '"></i>';
      html += '<div class="row-item' + (!max && state.money < cost ? ' dim' : '') + '"><span class="tier wk">' + r.icon + '</span>' +
        '<span class="info"><b>' + r.name + ' <span class="lv">' + dots + '</span></b><small>' + r.desc + (r.id === 'mechanic' ? ' · machines wear 20% slower each' : '') + ' · wage ' + fmt(SNOW.finance.wageOf({ role: r.id })) + '/min' + (SNOW.finance.live ? '' : ' from ' + SNOW.finance.liveRank()) + '</small></span>' +
        '<button type="button" data-hire="' + r.id + '" class="' + (max ? '' : state.money >= cost ? 'buy' : '') + '"' + (max || state.money < cost ? ' disabled' : '') + '>' + (max ? 'Hired' : 'Hire ' + fmt(cost)) + '</button></div>';
    });
    if (nextRole) html += '<div class="row-item locked"><span class="tier wk">❔</span><span class="info"><b>A new specialist</b><small>' + SNOW.unlocks.roleHint(nextRole.id) + '</small></span><button type="button" disabled>🔒</button></div>';
    wkEl.innerHTML = html;
    wkEl.querySelectorAll('button[data-hire]').forEach(b => b.addEventListener('click', () => hire(b.dataset.hire)));
    wkEl.querySelectorAll('button[data-gear]').forEach(b => b.addEventListener('click', () => upgradeCrew(+b.dataset.gear)));
  }
  function hire(role) {
    const cost = SNOW.hireCost(role);
    if (SNOW.staffCount(role) >= SNOW.staffMax(role) || state.money < cost) return;
    state.money -= cost;
    const m = { role, name: SNOW.newName() };
    if (role === 'crew') m.tool = SNOW.legacy.crewTool();
    state.staff.push(m);
    SNOW.workers.sync();
    if (role === 'mechanic') { SNOW.player.equipVisuals(); updateChip(); }
    toast(role === 'crew' ? m.name + ' joined your crew!' : 'Hired ' + m.name + ', your new ' + SNOW.roleDef(role).name + '!');
    SNOW.audio.buy();
    shopKey = '';
    updateMoney(true);
    refreshShop();
    SNOW.save();
  }
  function upgradeCrew(i) {
    const m = state.staff[i]; if (!m || m.role !== 'crew') return;
    const nx = SNOW.nextGear(m); if (!nx) return;
    const cost = SNOW.gearCost(nx); if (state.money < cost) return;
    state.money -= cost;
    m.tool = nx.id;
    SNOW.workers.sync();
    toast(m.name + ' got a ' + nx.name + '!');
    SNOW.audio.buy();
    shopKey = '';
    updateMoney(true);
    refreshShop();
    SNOW.save();
  }
  // Gadgets tab
  const gdEl = $('shop-gadgets');
  function renderGadgets() {
    let html = '<p class="small">Gadgets are fun extras: buy one and a button appears on the left of the screen (or press its number key). After use they recharge.</p>';
    C.gadgets.filter(SNOW.unlocks.gadgetShown).forEach(g => {
      const own = !!state.gadgets[g.id];
      html += '<div class="row-item' + (!own && state.money < g.price ? ' dim' : '') + '"><span class="tier wk">' + g.icon + '</span>' +
        '<span class="info"><b>' + g.name + '</b><small>' + g.desc + ' · recharges in ' + g.cooldown + ' s</small></span>' +
        '<button type="button" data-g="' + g.id + '" class="' + (own ? 'own' : state.money >= g.price ? 'buy' : '') + '"' + (own || state.money < g.price ? ' disabled' : '') + '>' + (own ? 'Owned' : fmt(g.price)) + '</button></div>';
    });
    const hiddenN = C.gadgets.filter(g => !SNOW.unlocks.gadgetShown(g)).length;
    if (hiddenN) html += '<p class="small teaser">🔒 ' + hiddenN + ' more gadget' + (hiddenN > 1 ? 's' : '') + ' to discover. Buy one to reveal the next!</p>';
    gdEl.innerHTML = html;
    gdEl.querySelectorAll('button[data-g]').forEach(b => b.addEventListener('click', () => {
      const g = C.gadgets.find(x => x.id === b.dataset.g);
      if (!SNOW.gadgets.buy(g.id)) return;
      toast('Bought the ' + g.name + '! Use it with the ' + g.icon + ' button on the left.');
      SNOW.audio.buy();
      shopKey = ''; updateMoney(true); refreshShop();
    }));
  }
  // a little party when you buy a new machine
  function celebrate(t) {
    SNOW.feel.newMachine(t);
    SNOW.replay(shop, 'bought');
  }
  function equip(id) {
    state.equipped = id;
    SNOW.player.equipVisuals();
    updateChip();
    refreshShop();
  }
  function affordable() {
    const tools = C.tools.some(t => !state.owned[t.id] && state.money >= t.price);
    const U = state.unlocks;
    const ups = U.upgrades && C.toolUpgrades.some(u => SNOW.upLevel(state.equipped, u.id) < u.max && state.money >= SNOW.toolUpCost(state.equipped, u.id));
    const wks = U.staff && ['crew'].concat(C.staff.roles.filter(r => SNOW.unlocks.role(r.id)).map(r => r.id)).some(r => SNOW.staffCount(r) < SNOW.staffMax(r) && state.money >= SNOW.hireCost(r)) ||
      U.staff && state.staff.some(m => m.role === 'crew' && SNOW.nextGear(m) && state.money >= SNOW.gearCost(SNOW.nextGear(m)));
    const gds = U.gadgets && C.gadgets.some(g => !state.gadgets[g.id] && SNOW.unlocks.gadgetShown(g) && state.money >= g.price);
    return { tools, ups, wks, gds, any: tools || ups || wks || gds };
  }
  function refreshShop() {
    rows.forEach(row => {
      const t = row.t, owned = state.owned[t.id], eq = state.equipped === t.id;
      row.btn.textContent = eq ? 'Equipped' : owned ? 'Equip' : fmt(t.price);
      row.btn.disabled = eq || (!owned && state.money < t.price);
      row.btn.className = eq ? 'eq' : owned ? 'own' : state.money >= t.price ? 'buy' : '';
      row.r.classList.toggle('dim', !owned && state.money < t.price);
    });
    const a = affordable();
    tabBtns[1].querySelector('.dot').hidden = !a.ups;
    tabBtns[2].querySelector('.dot').hidden = !a.wks;
    tabBtns[3].querySelector('.dot').hidden = !a.gds;
    // rebuild the upgrade / worker lists only when something on them changes (not every frame)
    let key = tab;
    if (tab === 'upgrades') key += upTool + JSON.stringify(state.toolUp[upTool] || {}) + C.toolUpgrades.map(u => state.money >= SNOW.toolUpCost(upTool, u.id) ? 1 : 0).join('');
    if (tab === 'workers') key += JSON.stringify(state.staff) + Object.keys(state.owned).length + C.staff.roles.map(r => SNOW.unlocks.role(r.id) ? 1 : 0).join('') + ['crew'].concat(C.staff.roles.map(r => r.id)).map(r => state.money >= SNOW.hireCost(r) ? 1 : 0).join('') +
      state.staff.map(m => m.role === 'crew' && SNOW.nextGear(m) && state.money >= SNOW.gearCost(SNOW.nextGear(m)) ? 1 : 0).join('');
    if (tab === 'gadgets') key += JSON.stringify(state.gadgets) + C.gadgets.map(g => state.money >= g.price ? 1 : 0).join('');
    if (key === shopKey) return;
    shopKey = key;
    if (tab === 'upgrades') renderUpgrades();
    if (tab === 'workers') renderWorkers();
    if (tab === 'gadgets') renderGadgets();
  }
  let shopKey = '';
  function openPanel(el) { el.hidden = false; SNOW.input.clear(); }
  $('shop-btn').addEventListener('click', openShop);
  $('shop-close').addEventListener('click', closeShop);
  shop.addEventListener('click', e => { if (e.target === shop) closeShop(); });

  // ---------- minimap ----------
  const S = () => SNOW.snow;
  const mini = $('minimap'), mctx = mini.getContext('2d');
  let img = null, zoneRGB = null, mapChanged = true;
  const bigMap = $('bigmap'), bctx = bigMap.getContext('2d');
  let blockZone = null, blockEdge = null, blockRiver = null;
  const labels = [], labelZone = [], pinsMini = [], pinsBig = [];
  function initMap() {
    const BN = S().BN, M = C.worldSize, mpb = M / BN, T = SNOW.terrain, zm = T.zoneMap;
    mini.width = mini.height = BN;
    img = mctx.createImageData(BN, BN);
    zoneRGB = C.zones.map(z => { const c = new THREE.Color(z.map); return [c.r * 255, c.g * 255, c.b * 255]; });
    // zone of each 4 m block, district borders (where a neighbour block is in another zone) and the river
    blockZone = new Uint8Array(BN * BN); blockEdge = new Uint8Array(BN * BN); blockRiver = new Uint8Array(BN * BN);
    for (let bz = 0; bz < BN; bz++) for (let bx = 0; bx < BN; bx++) {
      const cx = bx * mpb + mpb / 2, cz = bz * mpb + mpb / 2;
      blockZone[bz * BN + bx] = zm[(cz | 0) * M + (cx | 0)];
      if (Math.abs(cx - T.features.riverX(cz)) < 9) blockRiver[bz * BN + bx] = 1;
    }
    for (let bz = 0; bz < BN; bz++) for (let bx = 0; bx < BN; bx++) {
      const z = blockZone[bz * BN + bx];
      if ((bx + 1 < BN && blockZone[bz * BN + bx + 1] !== z) || (bz + 1 < BN && blockZone[(bz + 1) * BN + bx] !== z)) blockEdge[bz * BN + bx] = 1;
    }
    for (let b = 0; b < BN * BN; b++) { S().blockDirty[b] = 1; S().blockDirtyList.push(b); }
    // district name labels on the big map, at each district's centre
    const sums = C.zones.map(() => [0, 0, 0]);
    for (let b = 0; b < BN * BN; b++) { const z = blockZone[b], q = sums[z]; q[0] += b % BN; q[1] += (b / BN) | 0; q[2]++; }
    const LABEL_AT = { 0: null, 1: [0.5, 0.468], 2: [0.36, 0.33] }; // yard too small to label; Maple nudged above the yard; Park moved clear of Maple
    const bigRot = $('bigmap-dot').parentNode, miniRot = $('map-dot').parentNode;
    C.zones.forEach((z, i) => {
      if (LABEL_AT[i] === null || !sums[i][2]) return;
      const at = LABEL_AT[i] || [sums[i][0] / sums[i][2] / BN, sums[i][1] / sums[i][2] / BN];
      const el = document.createElement('span'); el.className = 'map-label'; el.textContent = z.name;
      el.style.left = at[0] * 100 + '%'; el.style.top = at[1] * 100 + '%';
      bigRot.appendChild(el); labels.push(el); labelZone.push(i);
    });
    // your depot, on both maps
    const D = SNOW.terrain.DEPOT, dl = (D.lot.x0 + D.lot.x1) / 2 / C.worldSize * 100 + '%', dt = (D.lot.z0 + D.bld.z) / 2 / C.worldSize * 100 + '%';
    [[miniRot, 'dpin small'], [bigRot, 'dpin']].forEach(([par, cls]) => {
      const e = document.createElement('i'); e.className = cls; e.style.left = dl; e.style.top = dt;
      if (cls === 'dpin') e.textContent = '🏢';
      par.insertBefore(e, par.querySelector('i'));
    });
    for (let i = 0; i < 5; i++) {
      const a = document.createElement('i'); a.className = 'qpin small'; miniRot.appendChild(a); pinsMini.push(a);
      const b = document.createElement('i'); b.className = 'qpin'; bigRot.appendChild(b); pinsBig.push(b);
    }
    // gas stations (big map only)
    SNOW.terrain.gasStations.forEach(g => {
      const e = document.createElement('i'); e.className = 'gpin'; e.textContent = '⛽';
      e.style.left = g.x / C.worldSize * 100 + '%'; e.style.top = g.z / C.worldSize * 100 + '%';
      bigRot.insertBefore(e, bigRot.querySelector('i'));
    });
  }
  // Quest pins on both maps (area jobs only: they have a place)
  function drawPins() {
    const areas = (SNOW.quests ? SNOW.quests.active.filter(o => o.type === 'area' && !o.done).slice(0, 3) : []).concat(SNOW.contracts ? SNOW.contracts.markerAreas().slice(0, 2) : []);
    for (let i = 0; i < 5; i++) {
      const a = areas[i];
      [pinsMini[i], pinsBig[i]].forEach((el, k) => {
        if (!a) { el.style.display = 'none'; return; }
        el.style.display = 'flex';
        el.classList.toggle('kpin', !!a.contract);
        el.style.left = a.x / C.worldSize * 100 + '%'; el.style.top = a.z / C.worldSize * 100 + '%';
        if (k === 1) el.textContent = a.face || SNOW.quests.PEOPLE[a.from].face;
      });
    }
  }
  function updateMapPixels() {
    const sn = S(), list = sn.blockDirtyList;
    if (!list.length) return;
    const BN = sn.BN, d = img.data;
    for (let k = 0; k < list.length; k++) {
      const b = list[k];
      sn.blockDirty[b] = 0;
      const tot = sn.blockTotal[b];
      let r, g, bl;
      if (blockEdge[b]) { r = 35; g = 52; bl = 77; }              // district border line
      else if (!tot) { r = 120; g = 128; bl = 145; }             // buildings
      else if (!sn.zoneOpen[blockZone[b]]) {                      // closed district: grey hatching
        const bx = b % BN, bz = (b / BN) | 0, h = (bx + bz) % 6 < 2;
        r = h ? 150 : 178; g = h ? 158 : 186; bl = h ? 172 : 200;
      }
      else {
        // cleared ground shows the district's full colour; snow is a pale version of it
        const z = blockRiver[b] ? [70, 180, 255] : zoneRGB[blockZone[b]];
        const f = sn.blockLeft[b] / tot * 0.62;
        r = z[0] + (255 - z[0]) * f; g = z[1] + (255 - z[1]) * f; bl = z[2] + (255 - z[2]) * f;
      }
      const o = b * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = bl; d[o + 3] = 255;
    }
    list.length = 0;
    mapChanged = true;
  }
  const dot = $('map-dot'), bigDot = $('bigmap-dot');
  function drawMap() {
    updateMapPixels();
    if (mapChanged) {
      mctx.putImageData(img, 0, 0);
      if (!$('map-panel').hidden) drawBig();
      mapChanged = false;
    }
    drawPins();
    drawCrew();
    drawScouted();
    const px = state.x / C.worldSize * 100, pz = state.z / C.worldSize * 100;
    dot.style.left = bigDot.style.left = px + '%';
    dot.style.top = bigDot.style.top = pz + '%';
  }
  // Workers: little dots on both maps, and the Call crew button once you have any
  const crewBtn = $('crew-btn'), crewMini = [], crewBig = [];
  crewBtn.addEventListener('click', () => {
    const n = SNOW.workers.callAll();
    if (n) toast(n === 1 ? 'Your worker is on the way!' : 'Your crew of ' + n + ' is on the way!');
  });
  function drawCrew() {
    const ws = SNOW.workers.list;
    crewBtn.hidden = !ws.length;
    const miniRot = $('map-dot').parentNode, bigRot = $('bigmap-dot').parentNode;
    while (crewMini.length < ws.length) {
      const a = document.createElement('i'); a.className = 'wdot small'; miniRot.insertBefore(a, $('map-dot')); crewMini.push(a);
      const b = document.createElement('i'); b.className = 'wdot'; bigRot.insertBefore(b, $('bigmap-dot')); crewBig.push(b);
    }
    for (let i = 0; i < crewMini.length; i++) {
      const w = ws[i];
      [crewMini[i], crewBig[i]].forEach(el => {
        if (!w || w.mode === 'riding') { el.style.display = 'none'; return; }
        el.style.display = 'block';
        el.style.left = w.x / C.worldSize * 100 + '%'; el.style.top = w.z / C.worldSize * 100 + '%';
        el.style.background = '#' + w.look[0].toString(16).padStart(6, '0');
      });
    }
  }
  // Scouts: buried treasure near you shows as gold dots on both maps
  const tdMini = [], tdBig = [];
  function drawScouted() {
    const n = SNOW.staffCount('scout');
    const shown = [];
    if (n) {
      const R = 80 + C.staff.roles.find(r => r.id === 'scout').per * (n - 1), p = SNOW.player.pos;
      const L = SNOW.treasures.list;
      for (let i = 0; i < L.length && shown.length < 40; i++) {
        const t = L[i];
        if (!t.found && SNOW.permits.isOpen(t.zone) && (t.x - p.x) ** 2 + (t.z - p.z) ** 2 < R * R) shown.push(t);
      }
    }
    const miniRot = $('map-dot').parentNode, bigRot = $('bigmap-dot').parentNode;
    while (tdMini.length < shown.length) {
      const a = document.createElement('i'); a.className = 'tdot small'; miniRot.insertBefore(a, $('map-dot')); tdMini.push(a);
      const b = document.createElement('i'); b.className = 'tdot'; bigRot.insertBefore(b, $('bigmap-dot')); tdBig.push(b);
    }
    for (let i = 0; i < tdMini.length; i++) {
      const t = shown[i];
      [tdMini[i], tdBig[i]].forEach(el => {
        if (!t) { el.style.display = 'none'; return; }
        el.style.display = 'block';
        el.style.left = t.x / C.worldSize * 100 + '%'; el.style.top = t.z / C.worldSize * 100 + '%';
      });
    }
  }
  function drawBig() {
    bctx.imageSmoothingEnabled = false;
    bctx.drawImage(mini, 0, 0, bigMap.width, bigMap.height);
    if (mz > 1.4) detailDirty = true;
  }

  // ---------- zoom + pan on the big map ----------
  // The whole map (canvas + markers) is scaled with CSS, so every marker stays in the right place.
  // Zoomed in, a sharp detail image of just the visible area (0.5 m snow tiles, ground, buildings, trees)
  // is drawn on top of the blocky overview.
  const mapBox = $('bigmap-box'), bigRotEl = $('bigmap-dot').parentNode, detail = $('bigmap-detail'), dctx = detail.getContext('2d');
  const MZ_MAX = 10;
  let mz = 1, mfx = 0.5, mfz = 0.5, detailDirty = true, detailT = 0, groundPx = null;
  function clampView() {
    mz = Math.max(1, Math.min(MZ_MAX, mz));
    const h = 0.5 / mz;
    mfx = Math.max(h, Math.min(1 - h, mfx)); mfz = Math.max(h, Math.min(1 - h, mfz));
  }
  function applyView() {
    clampView();
    bigRotEl.style.transform = 'rotate(45deg) scale(' + mz + ') translate(' + ((0.5 - mfx) * 100) + '%, ' + ((0.5 - mfz) * 100) + '%)';
    bigRotEl.style.setProperty('--mz', mz);
    detailDirty = true;
    $('mz-in').disabled = mz >= MZ_MAX; $('mz-out').disabled = mz <= 1;
  }
  function zoomBy(f) { mz *= f; applyView(); }
  function centreOnMe() { mfx = state.x / C.worldSize; mfz = state.z / C.worldSize; applyView(); }
  $('mz-in').addEventListener('click', () => { if (mz === 1) { mfx = state.x / C.worldSize; mfz = state.z / C.worldSize; } zoomBy(2); });
  $('mz-out').addEventListener('click', () => zoomBy(0.5));
  $('mz-me').addEventListener('click', () => { if (mz < 3) mz = 3; centreOnMe(); });
  mapBox.addEventListener('wheel', e => { e.preventDefault(); if (mz === 1 && e.deltaY < 0) { mfx = state.x / C.worldSize; mfz = state.z / C.worldSize; } zoomBy(Math.pow(1.0015, -e.deltaY)); }, { passive: false });
  // drag to pan, two fingers to pinch-zoom
  const ptrs = new Map(); let pinch0 = 0, z0 = 1;
  mapBox.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    mapBox.setPointerCapture(e.pointerId);
    mapBox.classList.add('drag');
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); z0 = mz; }
  });
  mapBox.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) { mz = z0 * d / pinch0; applyView(); } return; }
    // screen movement → map movement (the map is turned 45°)
    const size = bigRotEl.offsetWidth * mz, c = Math.SQRT1_2;
    mfx -= (dx * c + dy * c) / size; mfz -= (-dx * c + dy * c) / size;
    applyView();
  });
  const endPtr = e => { ptrs.delete(e.pointerId); if (!ptrs.size) mapBox.classList.remove('drag'); pinch0 = 0; };
  mapBox.addEventListener('pointerup', endPtr); mapBox.addEventListener('pointercancel', endPtr);

  const SNOWC = [244, 249, 255];
  function drawDetail() {
    detailDirty = false;
    if (mz <= 1.4) { detail.hidden = true; return; }
    const M = C.worldSize, sn = S(), T = SNOW.terrain, G = sn.G, zm = T.zoneMap;
    if (!groundPx && SNOW.world.groundCanvas) groundPx = SNOW.world.groundCanvas.getContext('2d').getImageData(0, 0, M, M).data;
    if (!groundPx) return;
    // the visible area (the box is taller than the turned map, so draw a bit more than 1/zoom)
    const span = Math.min(1, 1.5 / mz), fx0 = Math.max(0, Math.min(1 - span, mfx - span / 2)), fz0 = Math.max(0, Math.min(1 - span, mfz - span / 2));
    const N = detail.width, x0 = fx0 * M, z0 = fz0 * M, mpp = span * M / N, TL = C.tile;
    const im = dctx.createImageData(N, N), d = im.data;
    for (let py = 0; py < N; py++) {
      const wz = z0 + (py + 0.5) * mpp, mzI = Math.min(M - 1, wz | 0), tz = Math.min(G - 1, (wz / TL) | 0);
      for (let px = 0; px < N; px++) {
        const wx = x0 + (px + 0.5) * mpp, mx = Math.min(M - 1, wx | 0), tx = Math.min(G - 1, (wx / TL) | 0);
        const gi = (mzI * M + mx) * 4, o = (py * N + px) * 4;
        let r = groundPx[gi], g = groundPx[gi + 1], b = groundPx[gi + 2];
        const dep = sn.depth[tz * G + tx];
        if (!sn.zoneOpen[zm[mzI * M + mx]]) { const h = ((px + py) >> 3) & 1; r = h ? 160 : 186; g = h ? 168 : 194; b = h ? 182 : 208; }
        else if (dep) { const f = Math.min(0.92, 0.6 + dep / 255 * 1.2), sh = dep / 255 * 40; r += (SNOWC[0] - sh - r) * f; g += (SNOWC[1] - sh * 0.7 - g) * f; b += (SNOWC[2] - b) * f; }
        d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
      }
    }
    dctx.putImageData(im, 0, 0);
    // buildings, cars, rocks (boxes) and trees (circles) inside the area
    const k = 1 / mpp, x1 = x0 + span * M, z1 = z0 + span * M;
    const cols = T.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i], ext = c.r || Math.max(c.hw, c.hd);
      if (c.x + ext < x0 || c.x - ext > x1 || c.z + ext < z0 || c.z - ext > z1) continue;
      if (c.r) { dctx.fillStyle = '#3f9a5c'; dctx.beginPath(); dctx.arc((c.x - x0) * k, (c.z - z0) * k, Math.max(1.5, c.r * k), 0, 7); dctx.fill(); }
      else { dctx.fillStyle = '#7d879c'; dctx.fillRect((c.x - c.hw - x0) * k, (c.z - c.hd - z0) * k, c.hw * 2 * k, c.hd * 2 * k); }
    }
    detail.style.left = fx0 * 100 + '%'; detail.style.top = fz0 * 100 + '%';
    detail.style.width = detail.style.height = span * 100 + '%';
    detail.hidden = false;
  }
  function tickMap(dt) {
    if ($('map-panel').hidden) return;
    detailT += dt;
    if (detailDirty || (mz > 1.4 && detailT > 1)) { detailT = 0; drawDetail(); }
  }
  // a district opened (or on start): repaint the map and mark closed districts' names
  function refreshLocks() {
    if (!img) return;
    const sn = S();
    for (let b = 0; b < sn.BN * sn.BN; b++) if (!sn.blockDirty[b]) { sn.blockDirty[b] = 1; sn.blockDirtyList.push(b); }
    labels.forEach((el, k) => {
      const zi = labelZone[k], open = sn.zoneOpen[zi];
      el.textContent = (open ? '' : '🔒 ') + C.zones[zi].name;
      el.classList.toggle('locked', !open);
    });
    drawMap();
    if (!$('map-panel').hidden) refreshZoneList();
  }
  function refreshZoneList() {
    const sn = S(), ul = $('zone-list');
    ul.innerHTML = '';
    C.zones.forEach((z, i) => {
      const tot = sn.zoneTotal[i], left = sn.zoneLeft[i];
      const pct = tot ? (1 - left / tot) * 100 : 100;
      const li = document.createElement('li');
      const open = sn.zoneOpen[i];
      li.className = open ? '' : 'locked';
      li.innerHTML = '<i style="background:' + z.map + '"></i><b>' + (open ? '' : '🔒 ') + z.name + '</b><span>' + (open ? pct.toFixed(pct < 10 ? 2 : 1) + '%' : 'Closed') + '</span>' +
        '<em>' + (open ? '$' + fmtNum(z.value) + ' / m³' : i === state.open ? 'Contract: clear ' + Math.round(C.permits.at * 100) + '% of ' + C.zones[i - 1].name : 'Needs the earlier contracts') + '</em>';
      ul.appendChild(li);
    });
  }
  function openMap(x, z) {
    refreshZoneList(); drawBig();
    if (typeof x === 'number') { mz = Math.max(mz, 4); mfx = x / C.worldSize; mfz = z / C.worldSize; }
    applyView(); openPanel($('map-panel')); drawDetail();
  }
  $('map-wrap').addEventListener('click', () => openMap());
  $('map-close').addEventListener('click', () => { $('map-panel').hidden = true; });
  $('map-panel').addEventListener('click', e => { if (e.target.id === 'map-panel') $('map-panel').hidden = true; });

  // ---------- zone banner ----------
  const banner = $('zone-banner');
  let bannerT = null;
  function zoneBanner(zi) {
    const z = C.zones[zi];
    const sn = S();
    const pct = sn.zoneTotal[zi] ? (1 - sn.zoneLeft[zi] / sn.zoneTotal[zi]) * 100 : 100;
    if (SNOW.stage.busy) return;              // just a "you are here" sign: skip it if something bigger is up
    banner.innerHTML = '<b>' + z.name + '</b><span>$' + fmtNum(z.value) + ' per m³ · ' + pct.toFixed(1) + '% cleared</span>';
    SNOW.replay(banner, 'show');
    clearTimeout(bannerT);
    bannerT = setTimeout(() => banner.classList.remove('show'), 3000);
  }

  // ---------- floating "+$" text ----------
  const floatLayer = $('floaters');
  const pool = [];
  for (let i = 0; i < 24; i++) { const d = document.createElement('div'); d.className = 'floater'; floatLayer.appendChild(d); pool.push(d); }
  let poolNext = 0, pending = 0, pendingTimer = 0;
  const pendingPos = new THREE.Vector3();
  const scr = { x: 0, y: 0 };
  function addEarning(amount, x, z) {
    pending += amount;
    pendingPos.set(x, 1.5, z);
    $('hint').hidden = true;
  }
  function tickFloaters(dt) {
    pendingTimer -= dt;
    if (pendingTimer > 0 || pending < 0.01) return;
    pendingTimer = 0.3;
    SNOW.world.worldToScreen(pendingPos, scr);
    const d = pool[poolNext]; poolNext = (poolNext + 1) % pool.length;
    d.textContent = '+' + fmt(pending, true);
    d.classList.remove('small');
    d.style.left = scr.x + 'px';
    d.style.top = (scr.y - 40) + 'px';
    SNOW.replay(d, 'go');
    const n = Math.min(3, 1 + Math.floor(Math.log10(1 + pending))); // 1 coin for small change, up to 3
    for (let i = 0; i < n; i++) flyCoin(scr.x, scr.y - 30, i * 0.07);
    SNOW.audio.coin(SNOW.combo.level);
    pending = 0;
  }

  // small "+$" above a worker (no coins, so your own earnings stay the star)
  const wpos = new THREE.Vector3(), wscr = { x: 0, y: 0 };
  function popAt(amount, x, y, z) {
    wpos.set(x, y, z);
    SNOW.world.worldToScreen(wpos, wscr);
    if (wscr.x < 0 || wscr.y < 0 || wscr.x > SNOW.world.screenW || wscr.y > SNOW.world.screenH) return;
    const d = pool[poolNext]; poolNext = (poolNext + 1) % pool.length;
    d.textContent = '+' + fmt(amount, true);
    d.style.left = wscr.x + 'px'; d.style.top = (wscr.y - 20) + 'px';
    d.classList.add('small');
    SNOW.replay(d, 'go');
  }

  // a little speech bubble above someone in the world ("Thank you!", "POOF!")
  const sayEls = [];
  for (let i = 0; i < 4; i++) { const d = document.createElement('div'); d.className = 'say'; floatLayer.appendChild(d); sayEls.push(d); }
  let sayNext = 0;
  function sayAt(text, x, y, z) {
    wpos.set(x, y, z);
    SNOW.world.worldToScreen(wpos, wscr);
    if (wscr.x < 0 || wscr.y < 0 || wscr.x > SNOW.world.screenW || wscr.y > SNOW.world.screenH) return;
    const d = sayEls[sayNext]; sayNext = (sayNext + 1) % sayEls.length;
    d.textContent = text;
    d.style.left = wscr.x + 'px'; d.style.top = wscr.y + 'px';
    SNOW.replay(d, 'go');
  }

  // ---------- coins that fly into the money counter ----------
  const coinLayer = $('coins'), moneyBox = $('money-box'), coinIco = moneyBox.querySelector('.coin-ico');
  const coins = [];
  for (let i = 0; i < 18; i++) {
    const c = document.createElement('i'); c.className = 'coin'; coinLayer.appendChild(c); coins.push(c);
    c.addEventListener('animationend', () => {
      c.classList.remove('fly');
      SNOW.replay(moneyBox, 'bump');
    });
  }
  let coinNext = 0, coinAt = null, coinAtW = 0, coinAtH = 0;
  function flyCoin(x, y, delay) {
    const c = coins[coinNext]; coinNext = (coinNext + 1) % coins.length;
    // where the coin icon is (measured once, and again after the window changes size)
    if (!coinAt || coinAtW !== SNOW.world.screenW || coinAtH !== SNOW.world.screenH) {
      coinAt = coinIco.getBoundingClientRect(); coinAtW = SNOW.world.screenW; coinAtH = SNOW.world.screenH;
    }
    const r = coinAt;
    c.style.setProperty('--x0', x + 'px'); c.style.setProperty('--y0', y + 'px');
    c.style.setProperty('--jx', ((Math.random() - 0.5) * 50).toFixed(0) + 'px');
    c.style.setProperty('--x1', (r.left + r.width / 2) + 'px'); c.style.setProperty('--y1', (r.top + r.height / 2) + 'px');
    c.style.animationDelay = delay + 's';
    SNOW.replay(c, 'fly');
  }

  // ---------- toast + saved ----------
  const toastEl = $('toast');
  let toastT = null;
  // One message at a time, and none while a big card is up. Important (long) ones queue; quick ones only
  // wait if the queue is short, and the same message never queues twice.
  const toastQ = [];
  let toastOn = false;
  function toast(msg, long) {
    if (toastQ.some(t => t.msg === msg) || (toastOn && toastEl.textContent === msg)) return;
    if (!long && toastQ.length >= 2) return;
    toastQ.push({ msg, long });
    if (toastQ.length > 5) toastQ.splice(toastQ.findIndex(t => !t.long) >= 0 ? toastQ.findIndex(t => !t.long) : 0, 1);
    nextToast();
  }
  function nextToast() {
    if (toastOn || !toastQ.length) return;
    if (SNOW.stage.busy) { SNOW.stage.whenIdle(nextToast); return; }
    const t = toastQ.shift();
    toastOn = true;
    toastEl.textContent = t.msg;
    toastEl.classList.add('show');
    clearTimeout(toastT);
    const ms = t.long ? Math.min(6500, 2600 + t.msg.length * 35) : 1900;
    toastT = setTimeout(() => { toastEl.classList.remove('show'); setTimeout(() => { toastOn = false; nextToast(); }, 300); }, ms);
  }
  const savedEl = $('saved');
  function flashSaved() { SNOW.replay(savedEl, 'show'); }

  // ---------- menu ----------
  const menu = $('menu');
  $('menu-btn').addEventListener('click', () => {
    $('stat-earned').textContent = fmt(state.totalEarned);
    $('stat-time').textContent = fmtTime(state.playTime);
    $('stat-save').textContent = SNOW.canSave() ? 'Progress saves automatically in this browser.' : 'Saving is not available in this browser (private mode?).';
    openPanel(menu);
  });
  $('menu-close').addEventListener('click', () => { menu.hidden = true; });
  const qButtons = Array.from(document.querySelectorAll('.quality button'));
  function markQuality() { qButtons.forEach(b => b.classList.toggle('on', b.dataset.q === SNOW.world.quality)); }
  qButtons.forEach(b => b.addEventListener('click', () => { SNOW.world.applyQuality(b.dataset.q, true); markQuality(); }));
  markQuality();
  menu.addEventListener('click', e => { if (e.target === menu) menu.hidden = true; });
  $('reset-btn').addEventListener('click', async () => {
    if (!confirm('Reset ALL progress and start over, including achievements and Snowflake Tokens? This cannot be undone.')) return;
    await SNOW.resetSave();
    SNOW.legacy.wipe();
    location.reload();
  });
  function fmtTime(s) {
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
    return h ? h + 'h ' + m + 'm' : m + 'm ' + Math.floor(s % 60) + 's';
  }

  // ---------- goals: zone bonuses + victory ----------
  function checkGoals() {
    const sn = S();
    C.zones.forEach((z, i) => {
      if (state.zonesDone.includes(z.id) || !sn.zoneTotal[i]) return;
      if (1 - sn.zoneLeft[i] / sn.zoneTotal[i] >= C.zoneCompleteAt) {
        state.zonesDone.push(z.id);
        const bonus = sn.zoneValue(i) * C.zoneBonusFraction;
        state.money += bonus; state.totalEarned += bonus; SNOW.finance.income('bonus', bonus);
        toast(z.name + ' cleared! Bonus ' + fmt(bonus), true);
        SNOW.feel.districtCleared(z.name);
        SNOW.save();
      }
    });
    if (!state.won && sn.leftBytes <= 0) {
      state.won = true;
      $('win-time').textContent = fmtTime(state.playTime);
      $('win-earned').textContent = fmt(state.totalEarned);
      $('win-tiles').textContent = sn.tilesTotal.toLocaleString('en-US');
      openPanel($('victory'));
      SNOW.save();
    }
  }
  $('win-close').addEventListener('click', () => { $('victory').hidden = true; });

  // ---------- next goal: the next machine and how close you are ----------
  const goalEl = $('goal'), goalText = $('goal-text'), goalFill = $('goal-fill');
  let goalKey = '';
  // The one thing to do next, at the top of the screen. In order: something waiting in Messages, a machine
  // you can buy now, then (taking turns every 8 s) the next district's contract and the next machine to save for.
  let goalTurn = 0, goalTurnT = 0;
  function goalNow() {
    const Q = SNOW.quests.active, ready = Q.find(o => o.done);
    if (ready) return { ico: '📬', html: ready.type === 'permit' ? 'Accept the <b>' + C.zones[ready.next].name + '</b> contract in Messages'
      : ready.type === 'gift' ? 'Open your <b>present</b> in Messages' : 'Claim your <b>reward</b> in Messages', f: 1, ready: true, key: 'm' + ready.type };
    const t = C.tools.find(x => !state.owned[x.id]);
    if (t && state.money >= t.price) return { ico: '🛒', html: 'Buy the <b>' + t.name + '</b> in the Shop', f: 1, ready: true, key: 'b' + t.id };
    const opts = [];
    const nz = state.open || 0;
    if (nz < C.zones.length) {
      const prev = nz - 1, S0 = SNOW.snow, tot = S0.zoneTotal[prev], cl = tot ? 1 - S0.zoneLeft[prev] / tot : 1, at = C.permits.at;
      if (cl < at) opts.push({ ico: '🗺️', html: 'Clear <b>' + C.zones[prev].name + '</b> to ' + Math.round(at * 100) + '% to open <b>' + C.zones[nz].name + '</b>', f: cl / at, key: 'z' + nz + Math.round(cl / at * 100) });
    }
    if (t) opts.push({ ico: '🎯', html: 'Save up for the <b>' + t.name + '</b> · ' + fmt(t.price), f: state.money / t.price, key: 't' + t.id + Math.round(state.money / t.price * 100) });
    if (!opts.length) return null;
    return opts[goalTurn % opts.length];
  }
  function updateGoal(dt) {
    if (dt) { goalTurnT += dt; if (goalTurnT > 8) { goalTurnT = 0; goalTurn++; } }
    const tutOn = !$('tut').hidden;
    const g = tutOn ? null : goalNow();
    if (!g) { goalEl.hidden = true; goalKey = ''; return; }
    if (g.key === goalKey) return;
    const changed = !goalKey || goalKey[0] !== g.key[0];
    goalKey = g.key;
    goalEl.hidden = false;
    goalEl.classList.toggle('ready', !!g.ready);
    goalText.innerHTML = '<span class="gi">' + g.ico + '</span>' + g.html;
    goalFill.style.width = (Math.min(1, g.f) * 100) + '%';
    if (changed) SNOW.replay(goalEl, 'pop');
  }

  // ---------- treasures: find card + collection book ----------
  const findEl = $('find'), trCount = $('tr-count'), trBtn = $('tr-btn');
  let findT = null;
  function treasureFound(k, value, first, byWorker, kinds) {
    SNOW.stage.show(() => {
    findEl.className = k.rare ? 'rare' : '';
    findEl.innerHTML = '<span class="ico">' + k.icon + '</span><span class="nm"></span><span class="val">+' + fmt(value) + '</span>' +
      (first ? '<span class="new">New treasure! Earnings +' + Math.round(C.treasures.bonusPerKind * 100) + '% forever</span>' : '') +
      (byWorker ? '<span class="sub">Dug up by your crew</span>' : '');
    findEl.querySelector('.nm').textContent = (k.rare ? '✨ ' : '') + k.name + (k.rare ? ' ✨' : '');
    SNOW.replay(findEl, 'show');
    return () => findEl.classList.remove('show');
    }, first ? 3000 : 2000);
    refreshTreasureCount(true);
    updateMoney(true);
    if (!$('book').hidden) renderBook();
  }
  function refreshTreasureCount(pop) {
    trCount.textContent = SNOW.treasures.foundCount;
    trBtn.hidden = !SNOW.treasures.foundCount;
    if (pop) { SNOW.replay(trBtn, 'pop'); }
  }
  function renderBook() {
    const TR = SNOW.treasures, cnt = TR.counts();
    $('book-sum').innerHTML = 'Found <b>' + TR.foundCount + '</b> of ' + TR.total + ' buried treasures · <b>' + TR.kindsFound() + ' / ' + TR.KINDS.length +
      '</b> kinds · earnings bonus <b>+' + Math.round((TR.bonus() - 1) * 100) + '%</b>. Each new kind adds +' + Math.round(C.treasures.bonusPerKind * 100) + '% forever. Buried treasure sparkles gold.';
    $('book-grid').innerHTML = TR.KINDS.map((k, i) => {
      const n = cnt[i], where = k.rare ? 'Very rare · anywhere' : k.zones.map(z => C.zones[z].name.replace('The ', '')).join(', ');
      return '<div class="tcard' + (n ? '' : ' unknown') + (k.rare ? ' rare' : '') + '"><span class="ico">' + k.icon + '</span><b>' + (n ? k.name : '???') +
        '</b><small>' + (n ? '× ' + n : where) + '</small></div>';
    }).join('');
  }
  trBtn.addEventListener('click', () => { renderBook(); openPanel($('book')); });
  $('book-close').addEventListener('click', () => { $('book').hidden = true; });
  $('book').addEventListener('click', e => { if (e.target === $('book')) $('book').hidden = true; });

  // ---------- sound settings + a soft click on every button ----------
  const sndBtn = $('snd-btn'), musBtn = $('mus-btn');
  function markSound() { sndBtn.classList.toggle('on', SNOW.audio.sound); musBtn.classList.toggle('on', SNOW.audio.music); }
  sndBtn.addEventListener('click', () => { SNOW.audio.setSound(!SNOW.audio.sound); markSound(); });
  musBtn.addEventListener('click', () => { SNOW.audio.setMusic(!SNOW.audio.music); markSound(); });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button')) SNOW.audio.click(); }, true);

  function init() {
    markSound();
    refreshTreasureCount(false);
    buildShop();
    initMap();
    refreshLocks();
    updateChip();
    updateProgress();
    updateMoney();
    drawMap();
  }

  SNOW.ui = {
    markQuality,
    tickMap, init, fmt, toast, flashSaved, zoneBanner, addEarning, tickFloaters, updateMoney, updateProgress, popAt, flyCoin, openMap,
    updateChip, updateGoal, drawMap, checkGoals, refreshLocks, openShop, treasureFound, sayAt, showHint: s => { $('hint').hidden = !s; }
  };
})();
