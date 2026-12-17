// Running costs and the books: crew wages, fuel and wear on your machines, and a ledger of where the
// money comes from (you, crew, jobs, bonuses; by district; per crew member) and where it goes.
(function () {
  const C = SNOW.CONFIG, F = C.finance, state = SNOW.state;
  const $ = id => document.getElementById(id);
  const fmt = v => SNOW.ui.fmt(v);
  const fin = () => state.fin || (state.fin = { fuel: {}, cond: {}, ref: 0 });
  const ZN = C.zones.length;

  // ---------- ledger: 30 buckets of 10 s = the last 5 minutes ----------
  const NB = 30, BS = 10;
  const INC = ['you', 'crew', 'jobs', 'bonus'], COST = ['wages', 'fuel', 'repairs'];
  const blank = () => ({ you: 0, crew: 0, jobs: 0, bonus: 0, wages: 0, fuel: 0, repairs: 0, zone: new Float64Array(ZN), member: new Map(), wage: new Map() });
  const buckets = []; for (let i = 0; i < NB; i++) buckets.push(blank());
  let bi = 0, bt = 0, filled = 1;
  const cur = () => buckets[bi];
  function income(cat, amount, x, z, member) {
    if (!(amount > 0)) return;
    const b = cur();
    b[cat] = (b[cat] || 0) + amount;
    if (x != null && (cat === 'you' || cat === 'crew')) b.zone[SNOW.terrain.zoneAt(x, z)] += amount;
    if (member) b.member.set(member, (b.member.get(member) || 0) + amount);
  }
  // Pay a cost: takes what you have (never below $0) and records it. Returns the amount actually paid.
  function cost(cat, amount, member) {
    if (!(amount > 0)) return 0;
    const paid = Math.min(amount, state.money);
    state.money -= paid;
    cur()[cat] += paid;
    if (member) cur().wage.set(member, (cur().wage.get(member) || 0) + paid);
    return paid;
  }
  const minutes = () => Math.max(1 / 6, Math.min(filled * BS, NB * BS) / 60);
  function perMin(cat) { let s = 0; for (let i = 0; i < NB; i++) s += buckets[i][cat]; return s / minutes(); }
  function memberPerMin(m, key) { let s = 0; for (let i = 0; i < NB; i++) s += buckets[i][key || 'member'].get(m) || 0; return s / minutes(); }
  function zonePerMin(zi) { let s = 0; for (let i = 0; i < NB; i++) s += buckets[i].zone[zi]; return s / minutes(); }
  const incomePerMin = () => INC.reduce((a, c) => a + perMin(c), 0);
  const costPerMin = () => COST.reduce((a, c) => a + perMin(c), 0);

  // ---------- machines: fuel + wear ----------
  // running costs switch on at business rank F.fromRank (before that there's no fuel, wear or wages)
  const live = () => !!SNOW.business && SNOW.business.rank >= F.fromRank;
  const liveRank = () => C.business.ranks[F.fromRank].name;
  const motorIdx = () => C.tools.findIndex(t => t.id === F.motorFrom);
  const isMotor = t => live() && C.tools.indexOf(t || SNOW.tool()) >= motorIdx();
  const fuelOf = id => { const f = fin().fuel[id]; return f == null ? 1 : f; };
  const condOf = id => { const c = fin().cond[id]; return c == null ? 1 : c; };
  const fac = id => SNOW.facilities ? SNOW.facilities.has(id) : false;
  const res = (id) => SNOW.research ? SNOW.research.level(id) : 0;
  const resPer = id => C.research.list.find(r => r.id === id).per;
  // reference income: your own earnings per minute, smoothed (prices for fuel and repairs scale with it)
  const ref = () => Math.max(30, fin().ref || 0);
  const fuelMult = () => (fac('fueldepot') ? 0.65 : 1) * Math.pow(1 - resPer('engines'), res('engines'));
  const wearMult = () => (fac('garage') ? 0.6 : 1) * Math.pow(1 - resPer('parts'), res('parts')) / (1 + 0.2 * SNOW.staffCount('mechanic'));
  function tankPrice() { return Math.max(15, ref() * F.tankSeconds / 60 * F.fuelShare) * fuelMult(); }
  function repairPrice() { return Math.max(25, ref() * F.wearSeconds / 60 * F.repairShare) * (fac('garage') ? 0.7 : 1); }
  const fuelCost = id => (1 - fuelOf(id)) * tankPrice();
  const repairCost = id => (1 - condOf(id)) * repairPrice();
  // speed/power factor for your machine: running on fumes, or worn out
  function machineMult() {
    const t = SNOW.tool();
    if (!isMotor(t)) return 1;
    const f = fuelOf(t.id) <= 0 ? F.emptyMult : 1, c = condOf(t.id);
    return f * (c >= 0.6 ? 1 : 0.6 + c / 0.6 * 0.4);
  }
  let warnedFuel = false, warnedWear = false;
  // called by the player each frame while moving (clearing = the blade is in snow)
  function onDrive(dt, clearing) {
    const t = SNOW.tool();
    if (!isMotor(t)) return;
    const f = fin();
    f.fuel[t.id] = Math.max(0, fuelOf(t.id) - dt / F.tankSeconds * Math.pow(1 - resPer('engines'), res('engines')));
    if (clearing) f.cond[t.id] = Math.max(0, condOf(t.id) - dt / F.wearSeconds * wearMult());
    if (f.fuel[t.id] < 0.15 && !warnedFuel) { warnedFuel = true; SNOW.ui.toast('⛽ Low on fuel! Fill up at a gas station or the depot, or call the service van.', true); }
    if (f.fuel[t.id] <= 0 && warnedFuel !== 2) { warnedFuel = 2; SNOW.ui.toast('⛽ Out of fuel: your ' + t.name + ' is crawling. Find a gas station (⛽ on the map)!', true); }
    if (f.cond[t.id] < 0.5 && !warnedWear) { warnedWear = true; SNOW.ui.toast('🔧 Your ' + t.name + ' is wearing out and losing power. Repair it at the depot or call the service van.', true); }
  }
  function service(fuel, repair, premium, where) {
    const t = SNOW.tool(), f = fin();
    let price = 0;
    if (fuel) price += fuelCost(t.id);
    if (repair) price += repairCost(t.id);
    price *= premium || 1;
    if (price < 1) return false;
    if (state.money < price) {
      if (premium > 1) SNOW.ui.toast('Not enough money for the service van (' + fmt(price) + ')');
      return false;
    }
    if (fuel) cost('fuel', fuelCost(t.id) * (premium || 1));
    if (repair) cost('repairs', repairCost(t.id) * (premium || 1));
    if (fuel) { f.fuel[t.id] = 1; warnedFuel = false; }
    if (repair) { f.cond[t.id] = 1; warnedWear = false; }
    SNOW.ui.toast((fuel && repair ? '🛠️ Filled up and repaired' : fuel ? '⛽ Filled up' : '🔧 Repaired') + (where ? ' at ' + where : '') + ': −' + fmt(price));
    SNOW.audio.buy && SNOW.audio.buy();
    refreshHud(true);
    return true;
  }
  // Places that fill you up / repair you: gas stations, the depot lot, campus facilities and branches
  function servicePoints() {
    const T = SNOW.terrain, L = T.DEPOT.lot;
    const pts = T.gasStations.map(g => ({ x: g.x, z: g.z, fuel: true, repair: false, name: g.name, open: SNOW.permits.isOpen(g.zi) }));
    pts.push({ x: (L.x0 + L.x1) / 2, z: (L.z0 + L.z1) / 2, r: 16, fuel: true, repair: true, name: 'the depot', open: true });
    if (SNOW.facilities) SNOW.facilities.servicePoints().forEach(p => pts.push(p));
    return pts;
  }
  let svcT = 0, lastSvc = null;
  function autoService() {
    const t = SNOW.tool();
    if (!isMotor(t)) return;
    const p = SNOW.player.pos;
    let here = null;
    servicePoints().forEach(s => { if (s.open !== false && Math.hypot(s.x - p.x, s.z - p.z) < (s.r || F.serviceRange)) here = here && here.repair ? here : s; });
    if (!here) { lastSvc = null; return; }
    if (lastSvc === here) return;
    const needF = here.fuel && fuelOf(t.id) < 0.97, needR = here.repair && condOf(t.id) < 0.97;
    if (!needF && !needR) return;
    if (service(needF, needR, 1, here.name)) lastSvc = here;
  }

  // ---------- wages ----------
  const crewSkill = () => C.staff.crewSkill * (fac('training') ? 1.3 : 1) * (1 + resPer('drills') * res('drills'));
  const wageMult = () => (fac('breakroom') ? 0.9 : 1) * Math.pow(1 - resPer('payroll'), res('payroll'));
  function wageOf(m) {
    if (m.role !== 'crew') { const r = SNOW.roleDef(m.role); return r ? r.price * F.specialistWage * wageMult() : 0; }
    const t = C.tools.find(x => x.id === m.tool) || C.tools[1];
    const wk = SNOW.workers.list.find(w => w.member === m);
    const zi = wk ? SNOW.terrain.zoneAt(wk.x, wk.z) : SNOW.terrain.zoneAt(SNOW.player.pos.x, SNOW.player.pos.z);
    // what a busy crew member on that machine would earn there (deep snow slows them, so it's counted)
    const busy = F.crewUtil * 60 * t.width * t.power * crewSkill() * C.zones[zi].value / (1 + C.zones[zi].depth / t.push);
    return F.wageShare * busy * wageMult();
  }
  const wageNow = m => live() ? wageOf(m) : 0;
  const wagesPerMin = () => state.staff.reduce((a, m) => a + wageNow(m), 0);
  let owed = new Map(), payT = 0, strike = false;
  function payWages(dt) {
    if (!live()) { owed.clear(); strike = false; return; }
    state.staff.forEach(m => owed.set(m, (owed.get(m) || 0) + wageOf(m) * dt / 60));
    payT += dt;
    if (payT < 5) return;
    payT = 0;
    let short = false;
    owed.forEach((v, m) => {
      if (!state.staff.includes(m)) { owed.delete(m); return; }
      const paid = cost('wages', v, m);
      if (paid < v - 0.01) short = true;
      owed.set(m, v - paid);
    });
    if (short && !strike) { strike = true; SNOW.ui.toast('🪧 Your crew stopped working: you can\'t pay their wages! Earn some money to get them back.', true); }
    else if (!short && strike) { strike = false; SNOW.ui.toast('👷 Wages paid. Your crew are back at work.'); }
  }

  // ---------- HUD: fuel + condition of your machine ----------
  const hud = $('machine-hud');
  let hudT = 0;
  function refreshHud(force) {
    const t = SNOW.tool();
    if (!isMotor(t)) { hud.hidden = true; return; }
    hud.hidden = false;
    const f = fuelOf(t.id), c = condOf(t.id);
    const key = Math.round(f * 50) + ':' + Math.round(c * 50);
    if (!force && hud.dataset.k === key) return;
    hud.dataset.k = key;
    const svc = (1 - f) * tankPrice() + (1 - c) * repairPrice();
    hud.innerHTML = '<span class="g' + (f < 0.15 ? ' low' : '') + '">⛽<i><i style="width:' + (f * 100).toFixed(0) + '%"></i></i></span>' +
      '<span class="g' + (c < 0.5 ? ' low' : '') + '">🔧<i><i style="width:' + (c * 100).toFixed(0) + '%"></i></i></span>' +
      ((f < 0.6 || c < 0.7) ? '<button type="button" id="svc-btn">🚐 Service ' + fmt(svc * F.servicePremium) + '</button>' : '');
    const b = $('svc-btn');
    if (b) b.addEventListener('click', e => { e.stopPropagation(); service(true, true, F.servicePremium, null); });
  }

  // ---------- per frame ----------
  function update(dt) {
    bt += dt;
    if (bt >= BS) {
      bt -= BS; bi = (bi + 1) % NB; buckets[bi] = blank(); filled = Math.min(NB, filled + 1);
      const y = perMin('you'), f = fin();
      f.ref = f.ref ? f.ref * 0.9 + y * 0.1 : y;
    }
    payWages(dt);
    svcT -= dt;
    if (svcT <= 0) { svcT = 0.4; autoService(); }
    hudT -= dt;
    if (hudT <= 0) {
      hudT = 0.25; refreshHud();
      // the moment the business gets big enough for running costs: explain them once
      if (live() && !fin().live) {
        fin().live = true;
        if (!fin().told) {
          fin().told = true;
          SNOW.ui.toast('🏢 You\'re a ' + liveRank() + ' now: a real business! From here on your crew are paid wages, and motor machines (Snow Blower and up) burn fuel and wear out. Fill up at ⛽ gas stations or the depot. See 🏢 → Money for your profit.', true);
        }
      }
      if (!fin().told && isMotor(SNOW.tool()) && state.tut >= 3) {
        fin().told = true;
        SNOW.ui.toast('⛽🔧 Motor machines burn fuel and wear out (gauges bottom-left). Fill up at any gas station or the depot, and repair at the depot.', true);
      }
    }
  }

  // ---------- company dashboard: money section + crew tab ----------
  function bars(rows) {
    const max = Math.max(1, ...rows.map(r => r[2]));
    return rows.map(([ico, name, v, col]) => '<div class="lrow"><span>' + ico + ' ' + name + '</span><i class="lbar"><i style="width:' + (v / max * 100).toFixed(1) + '%;background:' + (col || '#3fae5a') + '"></i></i><b>' + fmt(v) + '/min</b></div>').join('');
  }
  function renderMoney() {
    const inc = incomePerMin(), cst = costPerMin(), profit = inc - cst;
    let h = '<div class="profit"><div><small>INCOME</small><b class="pos">' + fmt(inc) + '/min</b></div><div><small>COSTS</small><b class="neg">−' + fmt(cst) + '/min</b></div><div><small>PROFIT</small><b class="' + (profit >= 0 ? 'pos' : 'neg') + '">' + (profit < 0 ? '−' : '') + fmt(Math.abs(profit)) + '/min</b></div></div>';
    h += '<p class="small">Averages over the last ' + Math.round(minutes()) + ' min of play.</p>';
    h += '<div class="ledger"><div><h3 class="sub">Where the money comes from</h3>' + bars([
      ['🧑', 'You', perMin('you'), '#3fae5a'], ['👷', 'Crew', perMin('crew'), '#2ec4b6'], ['📋', 'Jobs & contracts', perMin('jobs'), '#ffb13c'], ['🎁', 'Bonuses & treasure', perMin('bonus'), '#b27cff']]) + '</div>';
    h += '<div><h3 class="sub">Where it goes</h3>' + bars([
      ['👷', 'Wages', perMin('wages'), '#ff6b5a'], ['⛽', 'Fuel', perMin('fuel'), '#ff9e3c'], ['🔧', 'Repairs', perMin('repairs'), '#7f8cff']]) + '</div></div>';
    const zr = [];
    for (let i = 0; i < ZN; i++) if (SNOW.permits.isOpen(i)) zr.push(['📍', C.zones[i].name, zonePerMin(i), C.zones[i].map]);
    h += '<h3 class="sub">Clearing income by district</h3>' + bars(zr);
    return h;
  }
  const ASSIGN_LABEL = a => !a ? 'Follow me' : a.type === 'zone' ? C.zones[a.zi].name : a.type === 'contract' ? 'Contract' : 'Follow me';
  function renderCrew() {
    const crew = state.staff.filter(m => m.role === 'crew'), spec = state.staff.filter(m => m.role !== 'crew');
    if (!state.staff.length) return '<p class="small empty">No staff yet. Hire crew in the Shop (Staff tab).</p>';
    let h = '<p class="small">Give each crew member a job: follow you, work a district on their own, or work one of your contracts. ' +
      'Wages depend on their machine and the district they\'re in, so crew standing around in a cleared area cost money for nothing.</p>';
    if (strike) h += '<p class="warn">🪧 On strike: you couldn\'t pay their wages.</p>';
    h += '<div class="crewbar"><span>Send everyone to:</span><select data-all="1">' + options(null) + '</select></div>';
    h += '<div class="tscroll"><table class="crewt"><tr><th>Crew</th><th>Machine</th><th>Job</th><th>Earns/min</th><th>Wage</th><th>Net</th></tr>';
    crew.forEach((m, i) => {
      const e = memberPerMin(m), w = wageNow(m), net = e - w;
      h += '<tr><td><b>' + m.name + '</b></td><td>' + (C.tools.find(t => t.id === m.tool) || {}).name + '</td><td><select data-i="' + state.staff.indexOf(m) + '">' + options(m.assign) + '</select></td>' +
        '<td>' + fmt(e) + '</td><td class="neg">−' + fmt(w) + '</td><td class="' + (net >= 0 ? 'pos' : 'neg') + '">' + (net < 0 ? '−' : '') + fmt(Math.abs(net)) + '</td></tr>';
    });
    h += '</table></div>';
    if (spec.length) {
      h += '<h3 class="sub">Specialists</h3><table class="crewt"><tr><th>Name</th><th>Role</th><th>Wage</th></tr>';
      spec.forEach(m => { const r = SNOW.roleDef(m.role); h += '<tr><td><b>' + m.name + '</b></td><td>' + r.icon + ' ' + r.name + '</td><td class="neg">−' + fmt(wageNow(m)) + '/min</td></tr>'; });
      h += '</table>';
    }
    return h;
  }
  function options(a) {
    const opts = [['me', 'Follow me']];
    for (let i = 0; i < ZN; i++) if (SNOW.permits.isOpen(i)) opts.push(['z' + i, 'Work ' + C.zones[i].name]);
    if (SNOW.contracts) SNOW.contracts.active().forEach(c => opts.push(['c' + c.id, '📋 ' + c.name]));
    const curKey = !a ? 'me' : a.type === 'zone' ? 'z' + a.zi : 'c' + a.id;
    return opts.map(([k, l]) => '<option value="' + k + '"' + (k === curKey ? ' selected' : '') + '>' + l + '</option>').join('');
  }
  function bindCrew(root) {
    root.querySelectorAll('select').forEach(sel => sel.addEventListener('change', () => {
      const v = sel.value;
      const a = v === 'me' ? null : v[0] === 'z' ? { type: 'zone', zi: +v.slice(1) } : { type: 'contract', id: v.slice(1) };
      const who = sel.dataset.all ? state.staff.filter(m => m.role === 'crew') : [state.staff[+sel.dataset.i]];
      who.forEach(m => SNOW.workers.assign(m, a));
      SNOW.ui.toast(sel.dataset.all ? '👷 Whole crew: ' + (a ? ASSIGN_LABEL(a) === 'Contract' ? 'off to the contract' : 'off to ' + ASSIGN_LABEL(a) : 'following you') : '👷 ' + who[0].name + ': ' + (a ? ASSIGN_LABEL(a) === 'Contract' ? 'off to the contract' : 'off to ' + ASSIGN_LABEL(a) : 'following you'));
      SNOW.business.render();
      SNOW.save();
    }));
  }

  SNOW.finance = {
    income, cost, perMin, memberPerMin, zonePerMin, incomePerMin, costPerMin, update,
    get live() { return live(); }, liveRank, isMotor, fuelOf, condOf, machineMult, onDrive, service, servicePoints, tankPrice, repairPrice,
    wageOf, wagesPerMin, crewSkill, get strike() { return strike; }, renderMoney, renderCrew, bindCrew, refreshHud
  };
})();
