// Contracts: clients around town (the hospital, the station, a row of shops...) offer paid jobs with a
// deadline. You choose which to take (a rush job pays most but gives little time; a big job covers the
// streets around the lot too). Finish in time for the pay and a better reputation; miss the deadline and
// your reputation drops. More stars = better pay and more important clients.
(function () {
  const C = SNOW.CONFIG, K = C.contracts, state = SNOW.state, S = SNOW.snow;
  const $ = id => document.getElementById(id);
  const fmt = v => SNOW.ui.fmt(v);
  const con = () => state.con || (state.con = { rep: K.startRep, offers: [], active: [], next: 20, done: 0, failed: 0, seq: 1, earned: 0 });
  const stars = () => Math.floor(Math.max(0, Math.min(100, con().rep)) / 20);
  const starStr = n => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
  const fac = id => SNOW.facilities ? SNOW.facilities.has(id) : false;
  const res = id => SNOW.research ? SNOW.research.level(id) : 0;
  const unlocked = () => SNOW.business.rank >= K.unlockRank;
  const slots = () => K.slots + (fac('office') ? 1 : 0);
  const maxOffers = () => K.offers + (fac('office') ? 1 : 0);
  const VIP = { hospital: 1, station: 1, hotel: 1, mall: 1, school: 1, fire: 1, police: 1 };
  const FACE = { hospital: '🏥', station: '🚉', fire: '🚒', police: '🚓', gas: '⛽', market: '🛒', mall: '🛍️', cinema: '🎬', hotel: '🏨',
    school: '🏫', church: '⛪', library: '📚', hall: '🏛️', water: '💧', offices: '🏢', apartments: '🏬', shops: '🏪', houses: '🏠', maple: '🏠',
    town: '🏪', farm: '🐄', park: '🌲' };

  // Snow left in a rectangle (depth bytes) and what it's worth
  function measure(c) {
    const T = C.tile, G = S.G;
    const tx0 = Math.max(0, Math.floor(c.x0 / T)), tx1 = Math.min(G - 1, Math.ceil(c.x1 / T) - 1);
    const tz0 = Math.max(0, Math.floor(c.z0 / T)), tz1 = Math.min(G - 1, Math.ceil(c.z1 / T) - 1);
    let sum = 0, value = 0;
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
      const d = S.depth[tz * G + tx];
      if (!d) continue;
      const zi = S.tileZone(tx, tz);
      if (!S.zoneOpen[zi]) continue;                 // part of the lot in a district you can't enter yet
      sum += d;
      value += d * C.maxSnow / 255 * T * T * C.zones[zi].value;
    }
    return { sum, value, m3: sum * C.maxSnow / 255 * T * T };
  }
  // How fast you (plus any crew) can clear, m³ per second, for setting deadlines
  function clearRate() {
    const st = SNOW.toolStats();
    let r = st.width * st.power * 0.55;
    state.staff.forEach(m => { if (m.role === 'crew') { const t = C.tools.find(x => x.id === m.tool); if (t) r += t.width * t.power * SNOW.finance.crewSkill() * 0.35; } });
    return Math.max(0.3, r);
  }
  const payMult = () => (1 + K.repPay * stars()) * (fac('marketing') ? 1.25 : 1) * (1 + 0.1 * res('pr'));

  // ---------- offers ----------
  function makeOffer() {
    const T = SNOW.terrain, c = con(), p = SNOW.player.pos;
    const used = new Set(c.offers.concat(c.active).map(o => o.site));
    const cands = T.sites.filter((s, i) => SNOW.permits.isOpen(s.zi) && !used.has(i));
    if (!cands.length) return null;
    // important clients (hospital, station...) only once you have 2+ stars
    for (let tries = 0; tries < 24; tries++) {
      const s = cands[(Math.random() * cands.length) | 0];
      if (VIP[s.kind] && stars() < 2 && Math.random() < 0.8) continue;
      const kind = K.kinds[(Math.random() * K.kinds.length) | 0];
      const o = { site: T.sites.indexOf(s), name: s.name, kind: s.kind, zi: s.zi, type: kind.id, x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1, x: s.x, z: s.z };
      let m = measure(o);
      const full = (o.x1 - o.x0) * (o.z1 - o.z0) * C.zones[s.zi].depth;
      if (m.m3 < full * 0.2 || m.m3 < 4) continue;                        // mostly cleared already
      // sized to you: more than `work` seconds of clearing? then just the part of the lot around the client's door
      const want = clearRate() * kind.work;
      if (m.m3 > want) {
        const f = Math.sqrt(want / m.m3), hw = Math.max(6, (o.x1 - o.x0) / 2 * f), hd = Math.max(6, (o.z1 - o.z0) / 2 * f);
        const cx = Math.min(s.x1 - hw, Math.max(s.x0 + hw, s.x)), cz = Math.min(s.z1 - hd, Math.max(s.z0 + hd, s.z + (s.z1 - s.z0) * 0.25));
        o.x0 = cx - hw; o.x1 = cx + hw; o.z0 = cz - hd; o.z1 = cz + hd;
        m = measure(o);
        if (m.m3 < 2) continue;
      }
      const dist = Math.hypot(s.x - p.x, s.z - p.z);
      const secs = Math.min(15 * 60, Math.max(60, (m.m3 * K.doneAt / clearRate() + dist / 4) * kind.time * (1 + 0.1 * res('scouting'))));
      o.time = Math.round(secs / 5) * 5;
      o.start = m.sum;
      o.pay = Math.round(m.value * K.doneAt * kind.pay * payMult() * (VIP[s.kind] ? 1.3 : 1));
      o.offerT = 150 + Math.random() * 60;        // how long the offer stays on the board
      return o;
    }
    return null;
  }
  function accept(i) {
    const c = con(), o = c.offers[i];
    if (!o) return;
    if (c.active.length >= slots()) { SNOW.ui.toast('You can only run ' + slots() + ' contract' + (slots() > 1 ? 's' : '') + ' at a time' + (fac('office') ? '' : ' (build a Contracts Office for more)')); return; }
    c.offers.splice(i, 1);
    o.id = 'k' + (c.seq++); o.left = o.time; o.progress = 0;
    c.active.push(o);
    SNOW.audio.buy && SNOW.audio.buy();
    SNOW.ui.toast('📋 Contract signed: ' + o.name + '. Clear ' + Math.round(K.doneAt * 100) + '% of the marked lot within ' + clock(o.time) + '!', true);
    refreshHud(); SNOW.business.render(); SNOW.save();
  }
  function finish(o, ok) {
    const c = con(), kind = K.kinds.find(k => k.id === o.type);
    c.active.splice(c.active.indexOf(o), 1);
    state.staff.forEach(m => { if (m.assign && m.assign.type === 'contract' && m.assign.id === o.id) SNOW.workers.assign(m, null); });
    if (ok) {
      c.done++; c.earned += o.pay;
      c.rep = Math.min(100, c.rep + kind.rep * (fac('marketing') ? 1.5 : 1));
      state.money += o.pay; state.totalEarned += o.pay;
      SNOW.finance.income('jobs', o.pay);
      SNOW.quests.onEarn(o.pay);
      SNOW.ui.toast('✅ ' + o.name + ': contract complete! +' + fmt(o.pay) + ' · reputation ' + starStr(stars()), true);
      SNOW.audio.reward(); SNOW.feel.confetti(SNOW.player.pos.x, 2.5, SNOW.player.pos.z, 40);
      for (let i = 0; i < 10; i++) SNOW.ui.flyCoin(window.innerWidth / 2 + (Math.random() - 0.5) * 80, window.innerHeight / 2, i * 0.05);
    } else {
      c.failed++;
      c.rep = Math.max(0, c.rep + kind.fail);
      SNOW.ui.toast('⌛ Missed the deadline for ' + o.name + '. The client isn\'t happy: reputation ' + starStr(stars()), true);
    }
    refreshHud(); SNOW.business.render(); SNOW.save();
  }
  const clock = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  // ---------- per frame ----------
  let tick = 0, wasUnlocked = null;
  function update(dt) {
    const c = con();
    const un = unlocked();
    if (wasUnlocked === false && un) {
      SNOW.ui.toast('📋 Clients have started calling! Open your company (🏢 under your money) to see contract offers.', true);
      c.next = Math.min(c.next, 3);
    }
    wasUnlocked = un;
    if (!un) { hud.hidden = true; return; }
    c.active.forEach(o => { o.left -= dt; });
    c.offers.forEach(o => { o.offerT -= dt; });
    tick -= dt;
    if (tick > 0) return;
    tick = 0.5;
    c.offers = c.offers.filter(o => o.offerT > 0);
    c.next -= 0.5;
    if (c.next <= 0 && c.offers.length < maxOffers()) {
      const o = makeOffer();
      if (o) { c.offers.push(o); badge(); }
      c.next = K.offerEvery * (fac('office') ? 0.7 : 1) / (1 + resLevel('scouting') * 0.12) * (0.7 + Math.random() * 0.6);
    }
    c.active.slice().forEach(o => {
      const m = measure(o);
      o.progress = Math.max(0, Math.min(1, (1 - m.sum / o.start) / K.doneAt));
      if (o.progress >= 1) finish(o, true);
      else if (o.left <= 0) finish(o, false);
    });
    refreshHud();
  }
  const resLevel = id => res(id);

  // ---------- HUD tracker + badge ----------
  const hud = $('contract-hud');
  function refreshHud() {
    const c = con(), o = c.active[0];
    if (!unlocked() || (!o && !c.offers.length)) { hud.hidden = true; return; }
    hud.hidden = false;
    if (!o) { hud.className = 'offers'; hud.innerHTML = '📋 <b>' + c.offers.length + ' contract offer' + (c.offers.length > 1 ? 's' : '') + '</b><small>Tap to choose</small>'; return; }
    hud.className = o.left < 30 ? 'hurry' : '';
    hud.innerHTML = '<span class="ico">' + (FACE[o.kind] || '📋') + '</span><div><b></b><i class="cbar"><i style="width:' + (o.progress * 100).toFixed(0) + '%"></i></i></div><em>' + clock(o.left) + '</em>' +
      (c.active.length > 1 ? '<small>+' + (c.active.length - 1) + '</small>' : '');
    hud.querySelector('b').textContent = o.name;
  }
  hud.addEventListener('click', () => SNOW.business.open('contracts'));
  function badge() { refreshHud(); }

  // ---------- map / world markers (used by quests.js and ui.js) ----------
  function markerAreas() {
    if (!unlocked()) return [];
    return con().active.map(o => ({ type: 'area', shape: 'rect', x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2, x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1, face: FACE[o.kind] || '📋', contract: true }));
  }

  // ---------- company tab ----------
  function render() {
    const c = con();
    if (!unlocked()) return '<p class="small empty">Clients will start calling once Snow Day Co. is a <b>' + C.business.ranks[K.unlockRank].name + '</b>.</p>';
    let h = '<div class="rep"><span class="stars">' + starStr(stars()) + '</span><div><b>Reputation ' + Math.round(c.rep) + '/100</b><small>Contracts pay +' + Math.round(K.repPay * stars() * 100) + '% · ' + c.done + ' done, ' + c.failed + ' missed · ' + fmt(c.earned) + ' earned' +
      (stars() < 2 ? ' · 2★ brings important clients (hospital, station, hotel…)' : '') + '</small></div></div>';
    h += '<h3 class="sub">Your contracts (' + c.active.length + '/' + slots() + ')</h3>';
    if (!c.active.length) h += '<p class="small">None right now. Pick one of the offers below.</p>';
    c.active.forEach(o => {
      const kind = K.kinds.find(k => k.id === o.type);
      h += '<div class="kcard active"><span class="ico">' + (FACE[o.kind] || '📋') + '</span><div class="body"><b>' + o.name + '</b><small>' + kind.icon + ' ' + kind.name + ' · ' + C.zones[o.zi].name + '</small>' +
        '<i class="abar"><i style="width:' + (o.progress * 100).toFixed(0) + '%"></i></i><small>' + Math.round(o.progress * 100) + '% done · ' + clock(o.left) + ' left · pays ' + fmt(o.pay) + '</small></div>' +
        '<button type="button" class="show" data-show="' + o.id + '">Show</button></div>';
    });
    h += '<h3 class="sub">Offers</h3>';
    if (!c.offers.length) h += '<p class="small">No offers yet. New clients call every minute or two' + (fac('office') ? '' : ' (a Contracts Office brings more)') + '.</p>';
    c.offers.forEach((o, i) => {
      const kind = K.kinds.find(k => k.id === o.type);
      h += '<div class="kcard"><span class="ico">' + (FACE[o.kind] || '📋') + '</span><div class="body"><b>' + o.name + '</b><small>' + kind.icon + ' ' + kind.name + ': ' + kind.desc + ' · ' + C.zones[o.zi].name + '</small>' +
        '<small>⏱ ' + clock(o.time) + ' to clear ' + Math.round(K.doneAt * 100) + '% · 💰 pays <b>' + fmt(o.pay) + '</b> on top of the snow · ✨ +' + kind.rep + ' rep / ' + kind.fail + ' if missed</small></div>' +
        '<div class="kbtns"><button type="button" class="buy" data-acc="' + i + '"' + (c.active.length >= slots() ? ' disabled' : '') + '>Take it</button><button type="button" class="show" data-peek="' + i + '">Map</button></div></div>';
    });
    return h;
  }
  function bind(root) {
    const c = con();
    root.querySelectorAll('[data-acc]').forEach(b => b.addEventListener('click', () => accept(+b.dataset.acc)));
    root.querySelectorAll('[data-peek]').forEach(b => b.addEventListener('click', () => { const o = c.offers[+b.dataset.peek]; if (o) { SNOW.business.close(); SNOW.ui.openMap(o.x, o.z); } }));
    root.querySelectorAll('[data-show]').forEach(b => b.addEventListener('click', () => { const o = c.active.find(a => a.id === b.dataset.show); if (o) { SNOW.business.close(); SNOW.ui.openMap((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2); } }));
  }

  SNOW.contracts = {
    update, render, bind, markerAreas, refreshHud, stars, unlocked,
    active: () => con().active, get: id => con().active.find(o => o.id === id),
    debugOffer: () => { con().next = 0; tick = 0; }
  };
})();
