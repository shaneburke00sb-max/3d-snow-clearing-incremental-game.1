// HUD: money counter, tool shop bar, menu, floating "+$" text, toasts.
(function () {
  const C = SNOW.CONFIG;
  const state = SNOW.state;
  const $ = id => document.getElementById(id);

  const moneyEl = $('money');
  const clearEl = $('clear-pct');
  const toolbar = $('toolbar');
  const hudTop = $('hud-top');
  const hint = $('hint');
  const savedEl = $('saved');

  function fmt(n) {
    n = Math.floor(n);
    if (n < 1e6) return '$' + n.toLocaleString('en-US');
    const units = ['M', 'B', 'T', 'Qa', 'Qi'];
    let u = 0;
    n /= 1e6;
    while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
    return '$' + n.toFixed(2) + units[u];
  }

  // ---------- tool cards ----------
  const ICONS = {
    hands: '<svg viewBox="0 0 24 24"><path d="M6 20v-7c0-2 1-3 2-3V6a1.5 1.5 0 013 0v4h1V5a1.5 1.5 0 013 0v5h1V7a1.5 1.5 0 013 0v8c0 3-2 5-5 5z" fill="#c0392b"/></svg>',
    shovel: '<svg viewBox="0 0 24 24"><path d="M17 2l3 3-2 1-6 6-2-2 6-6z" fill="#8b5a2b"/><path d="M9 9l6 6-4 4c-2 2-5 2-6 1s-1-4 1-6z" fill="#95a5a6"/></svg>',
    wide: '<svg viewBox="0 0 24 24"><rect x="11" y="2" width="2" height="12" fill="#8b5a2b"/><rect x="8" y="1" width="8" height="2" rx="1" fill="#2c3e50"/><path d="M2 14h20v5c0 1-1 2-2 2H4c-1 0-2-1-2-2z" fill="#2e86c1"/></svg>',
    blower: '<svg viewBox="0 0 24 24"><rect x="3" y="9" width="14" height="9" rx="2" fill="#d35400"/><path d="M12 9V4l5-2 1 2-4 2v3z" fill="#2c3e50"/><circle cx="6" cy="19" r="2.5" fill="#222"/><circle cx="14" cy="19" r="2.5" fill="#222"/><path d="M17 12l5-3v8l-5-2z" fill="#7f8c8d"/></svg>'
  };
  const cards = {};
  C.tools.forEach(t => {
    const cells = SNOW.tools.offsets[t.id].length / 2;
    const el = document.createElement('button');
    el.className = 'card';
    el.type = 'button';
    el.innerHTML =
      '<span class="card-icon">' + ICONS[t.id] + '</span>' +
      '<span class="card-name">' + t.name + '</span>' +
      '<span class="card-stat">' + cells + (cells === 1 ? ' cell' : ' cells') + (t.mode === 'continuous' ? ' · hold' : '') + '</span>' +
      '<span class="card-action"></span>' +
      '<span class="card-bar"><i></i></span>';
    el.title = t.blurb;
    el.addEventListener('click', () => onCard(t));
    toolbar.appendChild(el);
    cards[t.id] = { el, action: el.querySelector('.card-action'), bar: el.querySelector('.card-bar i'), sig: '', pct: -1 };
  });

  function onCard(t) {
    if (state.owned[t.id]) {
      state.equipped = t.id;
    } else if (state.money >= t.price) {
      state.money -= t.price;
      state.owned[t.id] = true;
      state.equipped = t.id;
      toast('Bought the ' + t.name + '!');
      SNOW.save();
    } else {
      const c = cards[t.id].el;
      c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
      return;
    }
    update(true);
  }

  function update(force) {
    moneyEl.textContent = fmt(state.money);
    C.tools.forEach(t => {
      const c = cards[t.id];
      const owned = !!state.owned[t.id];
      const equipped = state.equipped === t.id;
      const afford = state.money >= t.price;
      const sig = (owned ? 'o' : '') + (equipped ? 'e' : '') + (afford ? 'a' : '');
      if (force || sig !== c.sig) {
        c.sig = sig;
        c.el.classList.toggle('owned', owned);
        c.el.classList.toggle('equipped', equipped);
        c.el.classList.toggle('afford', !owned && afford);
        c.el.classList.toggle('locked', !owned && !afford);
        c.action.textContent = equipped ? 'Equipped' : owned ? 'Equip' : 'Buy ' + fmt(t.price);
      }
      const pct = owned ? 0 : Math.min(100, Math.floor(state.money / t.price * 100));
      if (pct !== c.pct) { c.pct = pct; c.bar.style.width = pct + '%'; }
    });
  }

  // ---------- yard progress ----------
  function updateClearPct() {
    let sum = 0;
    const s = state.snow;
    for (let i = 0; i < s.length; i++) sum += s[i];
    clearEl.textContent = Math.floor((1 - sum / s.length) * 100) + '% cleared';
  }

  // ---------- floating "+$" text ----------
  const floatLayer = $('floaters');
  const pool = [];
  for (let i = 0; i < 12; i++) {
    const d = document.createElement('div');
    d.className = 'floater';
    floatLayer.appendChild(d);
    pool.push(d);
  }
  let poolNext = 0, pending = 0, pendingTimer = 0;
  const pendingPos = new THREE.Vector3();
  const scr = { x: 0, y: 0 };
  function addEarning(amount, wx, wz) {
    pending += amount;
    pendingPos.set(wx, C.snowHeight, wz);
    if (hint && !hint.hidden) hint.hidden = true;
  }
  function tickFloaters(dt) {
    pendingTimer -= dt;
    if (pendingTimer > 0 || pending < 0.01) return;
    pendingTimer = 0.25;
    SNOW.world.worldToScreen(pendingPos, scr);
    const d = pool[poolNext]; poolNext = (poolNext + 1) % pool.length;
    d.textContent = '+$' + (pending < 10 ? pending.toFixed(2) : Math.floor(pending).toLocaleString('en-US'));
    d.style.left = scr.x + 'px';
    d.style.top = (scr.y - 30) + 'px';
    d.classList.remove('go'); void d.offsetWidth; d.classList.add('go');
    pending = 0;
  }

  // ---------- toast + saved indicator ----------
  const toastEl = $('toast');
  let toastT = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }
  function flashSaved() {
    savedEl.classList.remove('show'); void savedEl.offsetWidth; savedEl.classList.add('show');
  }

  // ---------- menu ----------
  const menu = $('menu');
  $('menu-btn').addEventListener('click', () => {
    $('stat-earned').textContent = fmt(state.totalEarned);
    menu.hidden = false;
  });
  $('menu-close').addEventListener('click', () => { menu.hidden = true; });
  menu.addEventListener('click', e => { if (e.target === menu) menu.hidden = true; });
  const areaList = $('areas');
  C.areas.forEach(a => {
    const li = document.createElement('li');
    li.className = a.unlocked ? 'area current' : 'area locked';
    li.innerHTML = '<b>' + a.name + '</b><span>' + (a.unlocked ? 'You are here' : '🔒 ' + a.teaser) + '</span>';
    areaList.appendChild(li);
  });
  $('reset-btn').addEventListener('click', () => {
    if (!confirm('Reset all progress? This cannot be undone.')) return;
    SNOW.resetSave();
    SNOW.skipSave = true;
    location.reload();
  });

  SNOW.ui = {
    update, updateClearPct, addEarning, tickFloaters, toast, flashSaved, fmt,
    topInset: () => hudTop.getBoundingClientRect().bottom + 6,
    bottomInset: () => window.innerHeight - toolbar.getBoundingClientRect().top + 6,
    showHint: show => { hint.hidden = !show; }
  };
})();
