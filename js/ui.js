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

  function updateMoney() {
    const m = Math.floor(state.money);
    if (m === shownMoney) return;
    shownMoney = m;
    moneyEl.textContent = fmt(state.money);
    const next = nextAffordable();
    shopBadge.hidden = !next;
    if (shopOpen) refreshShop();
  }
  function nextAffordable() {
    for (const t of C.tools) if (!state.owned[t.id] && state.money >= t.price) return true;
    for (const u of C.upgrades) if ((state.up[u.id] || 0) < u.max && state.money >= SNOW.upgradeCost(u)) return true;
    return false;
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
      const chip = $('tool-chip'); chip.classList.remove('pop'); void chip.offsetWidth; chip.classList.add('pop');
      if (SNOW.player && SNOW.player.pop) SNOW.player.pop();
    }
    chipName.textContent = t.name;
    chipStats.textContent = (t.kind === 'orbital' ? t.width / 2 + ' m radius' : t.width + ' m wide') + ' · ' + (t.speed * SNOW.upgradeMult('speed')).toFixed(1) + ' m/s';
  }

  // ---------- shop ----------
  const shop = $('shop'), shopList = $('shop-list');
  let shopOpen = false;
  const rows = [];
  function buildShop() {
    const h = document.createElement('h3'); h.textContent = 'Equipment'; shopList.appendChild(h);
    C.tools.forEach((t, i) => {
      const r = document.createElement('div');
      r.className = 'row-item';
      const stats = t.kind === 'orbital' ? 'Melts a ' + t.width + ' m circle around you' :
        t.width + ' m wide · ' + t.speed + ' m/s · ' + (t.kind === 'walk' ? 'carried' : t.kind === 'ride' ? 'ride-on' : 'vehicle');
      r.innerHTML = '<span class="tier">' + (i + 1) + '</span><span class="info"><b>' + t.name + '</b><small>' + stats + '</small></span><button type="button"></button>';
      const btn = r.querySelector('button');
      btn.addEventListener('click', () => {
        if (state.owned[t.id]) { equip(t.id); return; }
        if (state.money < t.price) return;
        state.money -= t.price;
        state.owned[t.id] = true;
        equip(t.id);
        toast('Bought the ' + t.name + '!');
        SNOW.save();
      });
      shopList.appendChild(r);
      rows.push({ kind: 'tool', t, r, btn });
    });
    const h2 = document.createElement('h3'); h2.textContent = 'Upgrades'; shopList.appendChild(h2);
    C.upgrades.forEach(u => {
      const r = document.createElement('div');
      r.className = 'row-item';
      r.innerHTML = '<span class="tier up">+</span><span class="info"><b>' + u.name + '</b><small></small></span><button type="button"></button>';
      const btn = r.querySelector('button');
      btn.addEventListener('click', () => {
        const lv = state.up[u.id] || 0, cost = SNOW.upgradeCost(u);
        if (lv >= u.max || state.money < cost) return;
        state.money -= cost;
        state.up[u.id] = lv + 1;
        toast(u.name + ' level ' + (lv + 1) + '!');
        updateChip();
        refreshShop();
      });
      shopList.appendChild(r);
      rows.push({ kind: 'up', u, r, btn, small: r.querySelector('small') });
    });
  }
  function equip(id) {
    state.equipped = id;
    SNOW.player.equipVisuals();
    updateChip();
    refreshShop();
  }
  function refreshShop() {
    rows.forEach(row => {
      if (row.kind === 'tool') {
        const t = row.t, owned = state.owned[t.id], eq = state.equipped === t.id;
        row.btn.textContent = eq ? 'Equipped' : owned ? 'Equip' : fmt(t.price);
        row.btn.disabled = eq || (!owned && state.money < t.price);
        row.btn.className = eq ? 'eq' : owned ? 'own' : state.money >= t.price ? 'buy' : '';
        row.r.classList.toggle('dim', !owned && state.money < t.price);
      } else {
        const u = row.u, lv = state.up[u.id] || 0, cost = SNOW.upgradeCost(u);
        row.small.textContent = u.desc + ' (+' + Math.round((u.per - 1) * 100) + '% each) · Level ' + lv + '/' + u.max;
        row.btn.textContent = lv >= u.max ? 'Max' : fmt(cost);
        row.btn.disabled = lv >= u.max || state.money < cost;
        row.btn.className = lv < u.max && state.money >= cost ? 'buy' : '';
      }
    });
  }
  function openPanel(el) { el.hidden = false; SNOW.input.clear(); }
  $('shop-btn').addEventListener('click', () => { shopOpen = true; refreshShop(); openPanel(shop); });
  $('shop-close').addEventListener('click', () => { shopOpen = false; shop.hidden = true; });
  shop.addEventListener('click', e => { if (e.target === shop) { shopOpen = false; shop.hidden = true; } });

  // ---------- minimap ----------
  const S = () => SNOW.snow;
  const mini = $('minimap'), mctx = mini.getContext('2d');
  let img = null, zoneRGB = null, mapChanged = true;
  const bigMap = $('bigmap'), bctx = bigMap.getContext('2d');
  function initMap() {
    const BN = S().BN;
    mini.width = mini.height = BN;
    img = mctx.createImageData(BN, BN);
    zoneRGB = C.zones.map(z => { const c = new THREE.Color(z.map); return [c.r * 255, c.g * 255, c.b * 255]; });
  }
  function updateMapPixels() {
    const sn = S(), list = sn.blockDirtyList;
    if (!list.length) return;
    const BN = sn.BN, M = C.worldSize, d = img.data, zm = SNOW.terrain.zoneMap;
    const mPerBlock = M / BN;
    for (let k = 0; k < list.length; k++) {
      const b = list[k];
      sn.blockDirty[b] = 0;
      const bx = b % BN, bz = (b / BN) | 0;
      const tot = sn.blockTotal[b];
      let r, g, bl;
      if (!tot) { r = 85; g = 92; bl = 104; }
      else {
        const z = zoneRGB[zm[((bz * mPerBlock + 2) | 0) * M + ((bx * mPerBlock + 2) | 0)]];
        const f = sn.blockLeft[b] / tot * 0.75; // snowy areas keep a faint tint of their zone colour
        r = z[0] + (250 - z[0]) * f; g = z[1] + (252 - z[1]) * f; bl = z[2] + (255 - z[2]) * f;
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
    const px = state.x / C.worldSize * 100, pz = state.z / C.worldSize * 100;
    dot.style.left = bigDot.style.left = px + '%';
    dot.style.top = bigDot.style.top = pz + '%';
  }
  function drawBig() {
    bctx.imageSmoothingEnabled = false;
    bctx.drawImage(mini, 0, 0, bigMap.width, bigMap.height);
  }
  function refreshZoneList() {
    const sn = S(), ul = $('zone-list');
    ul.innerHTML = '';
    C.zones.forEach((z, i) => {
      const tot = sn.zoneTotal[i], left = sn.zoneLeft[i];
      const pct = tot ? (1 - left / tot) * 100 : 100;
      const li = document.createElement('li');
      li.innerHTML = '<i style="background:' + z.map + '"></i><b>' + z.name + '</b><span>' + pct.toFixed(pct < 10 ? 2 : 1) + '%</span>' +
        '<em>$' + fmtNum(z.value) + ' / m³</em>';
      ul.appendChild(li);
    });
  }
  $('map-wrap').addEventListener('click', () => { refreshZoneList(); drawBig(); openPanel($('map-panel')); });
  $('map-close').addEventListener('click', () => { $('map-panel').hidden = true; });
  $('map-panel').addEventListener('click', e => { if (e.target.id === 'map-panel') $('map-panel').hidden = true; });

  // ---------- zone banner ----------
  const banner = $('zone-banner');
  let bannerT = null;
  function zoneBanner(zi) {
    const z = C.zones[zi];
    const sn = S();
    const pct = sn.zoneTotal[zi] ? (1 - sn.zoneLeft[zi] / sn.zoneTotal[zi]) * 100 : 100;
    banner.innerHTML = '<b>' + z.name + '</b><span>$' + fmtNum(z.value) + ' per m³ · ' + pct.toFixed(1) + '% cleared</span>';
    banner.classList.remove('show'); void banner.offsetWidth; banner.classList.add('show');
    clearTimeout(bannerT);
    bannerT = setTimeout(() => banner.classList.remove('show'), 3000);
  }

  // ---------- floating "+$" text ----------
  const floatLayer = $('floaters');
  const pool = [];
  for (let i = 0; i < 12; i++) { const d = document.createElement('div'); d.className = 'floater'; floatLayer.appendChild(d); pool.push(d); }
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
    d.style.left = scr.x + 'px';
    d.style.top = (scr.y - 40) + 'px';
    d.classList.remove('go'); void d.offsetWidth; d.classList.add('go');
    const n = Math.min(3, 1 + Math.floor(Math.log10(1 + pending))); // 1 coin for small change, up to 3
    for (let i = 0; i < n; i++) flyCoin(scr.x, scr.y - 30, i * 0.07);
    pending = 0;
  }

  // ---------- coins that fly into the money counter ----------
  const coinLayer = $('coins'), moneyBox = $('money-box'), coinIco = moneyBox.querySelector('.coin-ico');
  const coins = [];
  for (let i = 0; i < 18; i++) {
    const c = document.createElement('i'); c.className = 'coin'; coinLayer.appendChild(c); coins.push(c);
    c.addEventListener('animationend', () => {
      c.classList.remove('fly');
      moneyBox.classList.remove('bump'); void moneyBox.offsetWidth; moneyBox.classList.add('bump');
    });
  }
  let coinNext = 0;
  function flyCoin(x, y, delay) {
    const c = coins[coinNext]; coinNext = (coinNext + 1) % coins.length;
    const r = coinIco.getBoundingClientRect();
    c.style.setProperty('--x0', x + 'px'); c.style.setProperty('--y0', y + 'px');
    c.style.setProperty('--jx', ((Math.random() - 0.5) * 50).toFixed(0) + 'px');
    c.style.setProperty('--x1', (r.left + r.width / 2) + 'px'); c.style.setProperty('--y1', (r.top + r.height / 2) + 'px');
    c.style.animationDelay = delay + 's';
    c.classList.remove('fly'); void c.offsetWidth; c.classList.add('fly');
  }

  // ---------- toast + saved ----------
  const toastEl = $('toast');
  let toastT = null;
  function toast(msg, long) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('show'), long ? 4000 : 2000);
  }
  const savedEl = $('saved');
  function flashSaved() { savedEl.classList.remove('show'); void savedEl.offsetWidth; savedEl.classList.add('show'); }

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
    if (!confirm('Reset ALL progress and start over? This cannot be undone.')) return;
    await SNOW.resetSave();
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
        state.money += bonus; state.totalEarned += bonus;
        toast(z.name + ' cleared! Bonus ' + fmt(bonus), true);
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

  function init() {
    buildShop();
    initMap();
    updateChip();
    updateProgress();
    updateMoney();
    drawMap();
  }

  SNOW.ui = {
    markQuality,
    init, fmt, toast, flashSaved, zoneBanner, addEarning, tickFloaters, updateMoney, updateProgress,
    updateChip, drawMap, checkGoals, showHint: s => { $('hint').hidden = !s; }
  };
})();
