// Messages from townspeople with little jobs ("quests") and cash rewards.
// A few scripted messages introduce the game, then new requests arrive every minute or two:
// clear around a house / car / shop / plane, clear part of a zone, or earn some money.
(function () {
  const C = SNOW.CONFIG;
  const state = SNOW.state;
  const S = SNOW.snow;
  const W = SNOW.world;
  const $ = id => document.getElementById(id);

  // ---------- the cast ----------
  const PEOPLE = {
    mom:     { name: 'Mom',                  face: '👩', color: '#ff8a8a' },
    theo:    { name: 'Theo (next door)',     face: '👦', color: '#7fd88f' },
    mabel:   { name: 'Mrs. Mabel Pine',      face: '👵', color: '#c79bff' },
    mayor:   { name: 'Mayor Frostwick',      face: '🎩', color: '#5fb4ff' },
    dana:    { name: 'Coach Dana',           face: '🏒', color: '#ffb36b' },
    rosa:    { name: 'Rosa the Baker',       face: '🥐', color: '#ffd25e' },
    ike:     { name: 'Stationmaster Ike',    face: '🚂', color: '#e07a5a' },
    lu:      { name: 'Ms. Lu (Grand Aurora Hotel)', face: '🏨', color: '#6fc3ff' },
    aurora:  { name: 'Farmer Aurora',        face: '🧑‍🌾', color: '#9be0ff' },
    nurse:   { name: 'Nurse Bea (St. Brigid\'s)', face: '🩺', color: '#ff9eb5' },
    chief:   { name: 'Fire Chief Ortiz',     face: '🚒', color: '#ff6b5a' },
    vicar:   { name: 'Reverend June',        face: '⛪', color: '#d9c7ff' },
    gus:     { name: 'Uncle Gus the Inventor', face: '🧓', color: '#ffb0d0' }
  };
  // who asks for help in each zone
  const ZONE_PEOPLE = [['mom', 'theo'], ['mabel', 'theo'], ['dana'], ['rosa'], ['ike', 'nurse', 'chief'], ['lu', 'rosa'], ['aurora', 'vicar']];

  const ASKS = {
    house:   ['Could you clear around my house? I can\'t even find my front door!', 'My front walk is buried again. Help a neighbour out?', 'The mail carrier gave up on my house. Could you dig it out?'],
    garage:  ['The garage door is snowed shut. Clear around it?'],
    shop:    ['Customers can\'t reach my shop! Could you clear the snow around it?', 'Nobody can get in for fresh bread. Clear around my shop?', 'Big sale today, but the doors are buried. Help?'],
    car:     ['My car is buried somewhere around here. Dig it out?', 'I parked here before the storm and now I can\'t find my car!'],
    pine:    ['The kids want to build a fort by the big pine tree. Clear around it?', 'Can you clear around that pine tree? It\'s our team\'s meeting spot.'],
    deadtree:['There\'s a lovely old tree under all that snow. Clear around it?'],
    freight: ['This freight car has to be unloaded today. Clear around it?', 'The train can\'t leave until that wagon is dug out!'],
    shed:    ['The signal shed is buried. Clear around it, please!'],
    plane:   ['This plane can\'t taxi until you clear around it!', 'Flight\'s delayed until someone digs out this plane. That someone is you!'],
    hangar:  ['We can\'t open the hangar doors. Clear the snow around the hangar?'],
    tower:   ['The control tower staff are stuck inside. Clear around the tower?'],
    rock:    ['There\'s a big boulder buried out here. We need it marked for the snowcats. Clear around it?'],
    icespike:['Those ice spikes are fascinating. Clear around them so I can take samples?'],
    station: ['The 8:15 can\'t board anyone until the station is dug out. Clear around it?'],
    hospital:['Ambulances can\'t get to the doors! Please clear around the hospital.', 'Our night shift can\'t get in. Clear around the hospital, please!'],
    firestation: ['The fire engines are snowed in! Clear in front of the station, quick!'],
    police:  ['Our patrol cars are stuck. Clear around the station?'],
    kiosk:   ['Nobody can reach the pumps. Clear around the gas station?'],
    apartment: ['Forty families live in this building and none of us can get out. Help?'],
    office:  ['Our staff can\'t get into the tower. Clear the entrance for us?'],
    hotel:   ['Guests are checking in and the doors are buried! Clear around the hotel?'],
    market:  ['Shoppers can\'t reach the doors. Clear around the store?', 'The delivery trucks can\'t unload. Clear around the store?'],
    cinema:  ['Opening night and the cinema is buried. Clear around it?'],
    school:  ['School opens tomorrow. Can you clear around it so the kids can get in?'],
    church:  ['The wedding is this afternoon! Clear around the church, please?'],
    library: ['The library is buried and my books are overdue. Clear around it?'],
    hall:    ['The village meeting is tonight. Clear around the hall?'],
    barn:    ['My cows are stuck in the barn! Clear around it?'],
    watertower: ['The engineers need to reach the water tower. Clear around it?']
  };
  const THANKS = ['Thank you so much! Here\'s a little something.', 'You\'re a lifesaver!', 'Amazing work. Take this!', 'Wow, that was fast!', 'The whole town is talking about you!', 'Perfect. Here\'s your reward!'];
  const LANDMARK = { house: 'house', garage: 'garage', shop: 'shop', car: 'car', pine: 'pine tree', deadtree: 'old tree', freight: 'train car', shed: 'shed', plane: 'plane', hangar: 'hangar', tower: 'control tower', rock: 'boulder', icespike: 'ice spikes',
    station: 'train station', hospital: 'hospital', firestation: 'fire station', police: 'police station', kiosk: 'gas station', apartment: 'apartments', office: 'office tower', hotel: 'hotel',
    market: 'store', cinema: 'cinema', school: 'school', church: 'church', library: 'library', hall: 'village hall', barn: 'barn', watertower: 'water tower' };

  const pick = a => a[(Math.random() * a.length) | 0];
  const q = () => state.quests;
  const fmt = n => SNOW.ui.fmt(n);

  // ---------- income tracking (for sizing rewards) ----------
  const income = new Float32Array(120); let incomeIdx = 0, incomeAcc = 0, incomeT = 0;
  function onEarn(a) { incomeAcc += a; }
  function perMinute() { let s = 0; for (let i = 0; i < income.length; i++) s += income[i]; return s / 2; }

  // ---------- areas ----------
  function areaBytes(a) {
    const T = C.tile, G = S.G;
    let tx0, tx1, tz0, tz1;
    if (a.shape === 'rect') { tx0 = a.x0 / T; tx1 = Math.ceil(a.x1 / T) - 1; tz0 = a.z0 / T; tz1 = Math.ceil(a.z1 / T) - 1; }
    else { tx0 = (a.x - a.r) / T; tx1 = (a.x + a.r) / T; tz0 = (a.z - a.r) / T; tz1 = (a.z + a.r) / T; }
    tx0 = Math.max(0, tx0 | 0); tz0 = Math.max(0, tz0 | 0); tx1 = Math.min(G - 1, tx1 | 0); tz1 = Math.min(G - 1, tz1 | 0);
    const r2 = a.r * a.r / (T * T), cx = a.x / T - 0.5, cz = a.z / T - 0.5;
    let sum = 0, value = 0;
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
      if (a.shape !== 'rect' && (tx - cx) * (tx - cx) + (tz - cz) * (tz - cz) > r2) continue;
      const d = S.depth[tz * G + tx];
      if (!d) continue;
      sum += d;
      value += d * C.maxSnow / 255 * T * T * C.zones[SNOW.terrain.zoneAt((tx + 0.5) * T, (tz + 0.5) * T)].value;
    }
    return { sum, value };
  }

  function makeArea(from, text, area, minReward, rewardMult) {
    const b = areaBytes(area);
    if (b.sum <= 0) return null;
    return Object.assign({ type: 'area', from, text, start: b.sum, reward: Math.max(minReward, Math.round(b.value * (rewardMult == null ? 1 : rewardMult))) }, area);
  }

  // A landmark (house, car, plane...) near you with plenty of snow around it
  function findLandmark() {
    const p = SNOW.player.pos, T = SNOW.terrain;
    const width = SNOW.toolStats().width;
    const extra = Math.max(3.5, Math.min(28, 2.5 + width * 1.6));
    const maxZone = Math.min(state.open - 1, T.zoneAt(p.x, p.z) + 1);
    let best = null, bestD = 1e9;
    for (let i = 0; i < 60; i++) {
      const pr = T.props[(Math.random() * T.props.length) | 0];
      if (!ASKS[pr.type]) continue;
      const dist = Math.hypot(pr.x - p.x, pr.z - p.z);
      if (dist > 160 || dist > bestD) continue;
      const zi = T.zoneAt(pr.x, pr.z);
      if (zi > maxZone) continue;
      if (q().active.some(o => o.type === 'area' && Math.hypot(o.x - pr.x, o.z - pr.z) < 20)) continue;
      const size = pr.type === 'pine' || pr.type === 'deadtree' || pr.type === 'rock' || pr.type === 'icespike' ? pr.w * 1.2 : Math.max(pr.w, pr.d) / 2;
      const r = size + extra;
      if (SNOW.permits.blocked(pr.x, pr.z, r)) continue;     // runs into a district you can't enter yet
      const b = areaBytes({ x: pr.x, z: pr.z, r });
      const full = Math.PI * r * r / (C.tile * C.tile) * C.zones[zi].depth / C.maxSnow * 255;
      if (b.sum < full * 0.45) continue;            // already mostly cleared
      best = { pr, r, zi }; bestD = dist;
    }
    return best;
  }

  // ---------- making new messages ----------
  function storyQuest() {
    const s = q().story, T = SNOW.terrain, CX = T.CX, CZ = T.CZ;
    if (s === 0) {
      return makeArea('mom', 'Morning, sweetie! Could you clear the top of the driveway so I can get the car out? The yellow ring shows where.',
        { shape: 'rect', x0: CX + 8, z0: CZ - 6, x1: CX + 14, z1: CZ + 6, x: CX + 11, z: CZ, r: 6, label: 'driveway' }, 60, 0);
    }
    if (s === 1) {
      if (state.totalEarned < 120) return 'wait';
      return { type: 'hire', kind: 'crew', from: 'theo', text: 'Hey! I\'ve got my own shovel. Hire me in the Shop (Staff tab) and I\'ll help you clear while you play! Later you can buy me better machines.', reward: 150, base: SNOW.staffCount('crew') };
    }
    if (s === 2) {
      let best = null, bd = 1e9;
      T.props.forEach((pr, i) => { if (pr.type === 'house' && i > 0) { const d = Math.hypot(pr.x - CX, pr.z - CZ); if (d < bd) { bd = d; best = pr; } } });
      if (!best) return 'skip';
      return makeArea('mabel', 'Yoo-hoo! Theo says you\'re the one to ask. My house is buried on Maple Street. Could you clear around it, dear?',
        { x: best.x, z: best.z, r: Math.max(best.w, best.d) / 2 + 4, label: 'house' }, 250, 0.5);
    }
    if (s === 3) {
      return { type: 'upgrade', from: 'dana', text: 'Pro tip from your old coach: open the Shop\'s Upgrades tab and upgrade your gear. More power, wider, faster!', reward: 120, base: totalUpgrades() };
    }
    if (s === 4) {
      const zt = S.zoneTotal[1] || 1, cleared = 1 - S.zoneLeft[1] / zt;
      return { type: 'zone', zone: 1, target: Math.min(1, Math.max(0.25, Math.ceil((cleared + 0.15) * 20) / 20)), from: 'mayor', text: 'Welcome to the snow crew! If you can clear a good chunk of Maple Street, the town will pay a bonus.', reward: 4000 };
    }
    return null;
  }
  function totalUpgrades() {
    let n = 0;
    Object.keys(state.toolUp).forEach(k => C.toolUpgrades.forEach(u => { n += state.toolUp[k][u.id] | 0; }));
    return n;
  }
  function randomQuest() {
    const zi = SNOW.terrain.zoneAt(SNOW.player.pos.x, SNOW.player.pos.z);
    const roll = Math.random();
    const pm = Math.max(30, perMinute());
    if (roll < 0.65) {
      const lm = findLandmark();
      if (lm) {
        const from = pick(ZONE_PEOPLE[lm.zi]);
        return makeArea(from, pick(ASKS[lm.pr.type]), { x: lm.pr.x, z: lm.pr.z, r: lm.r, label: LANDMARK[lm.pr.type] }, Math.round(pm * 1.5), 0.5);
      }
    }
    if (roll < 0.85 && !(zi === state.open - 1 && state.open < C.zones.length)) { // (the Mayor's contract already covers the newest district)
      const zt = S.zoneTotal[zi] || 1, cleared = 1 - S.zoneLeft[zi] / zt;
      if (cleared < 0.9) {
        const target = Math.min(1, Math.ceil((cleared + 0.08) * 20) / 20);
        const zoneVal = S.zoneValue(zi);
        return { type: 'zone', zone: zi, target, from: 'mayor', text: 'The town council wants ' + C.zones[zi].name + ' ' + Math.round(target * 100) + '% cleared. Can you make it happen?', reward: Math.max(Math.round(pm * 3), Math.round(zoneVal * (target - cleared) * 0.3)) };
      }
    }
    const amount = Math.round(Math.max(100, pm * 4) / 10) * 10;
    return { type: 'earn', amount, base: state.totalEarned, from: pick(ZONE_PEOPLE[zi]), text: 'Saving up for something big? Earn ' + fmt(amount) + ' and I\'ll chip in a bonus!', reward: Math.round(amount * 0.3) };
  }

  function addQuest(o) {
    o.id = Date.now() + '-' + ((Math.random() * 1e6) | 0);
    o.progress = 0; o.done = false; o.seen = false;
    q().active.push(o);
    notify(o);
    refresh();
  }

  // The Mayor's contract for the next district: always on offer once the intro messages are done
  function permitQuest() {
    const prev = state.open - 1, next = state.open, P = C.permits;
    const lines = [
      null, null,
      'Snow Day Co., the town has noticed you! Clear ' + Math.round(P.at * 100) + '% of Maple Street and I\'ll sign a contract for Frozen Park. The pay is much better out there.',
      'Frozen Park is looking wonderful. Get it ' + Math.round(P.at * 100) + '% cleared and the council will commission you for Town Square, shops and all!',
      'The shopkeepers love you! Clear ' + Math.round(P.at * 100) + '% of Town Square and the Station Hill contract is yours: the station, the hospital, the lot.',
      'Trains are running and the ambulances are moving! Clear ' + Math.round(P.at * 100) + '% of Station Hill and I\'ll get you the contract for Uptown.',
      'Uptown is open for business again! Clear ' + Math.round(P.at * 100) + '% of it and I\'ll hand you the biggest contract of all: Westbrook Village, across the river.'
    ];
    return { type: 'permit', zone: prev, next, target: P.at, from: 'mayor', text: lines[next] || ('Clear ' + Math.round(P.at * 100) + '% of ' + C.zones[prev].name + ' to earn the contract for ' + C.zones[next].name + '.'),
      reward: Math.round(S.zoneValue(prev) * P.bonus) };
  }
  function checkPermit() {
    const Q = q();
    Q.active = Q.active.filter(o => o.type !== 'permit' || o.next >= state.open); // stale contract (district already open)
    if (Q.story < 5 || state.open >= C.zones.length || Q.active.some(o => o.type === 'permit')) return;
    addQuest(permitQuest());
  }

  // One-off present from Uncle Gus: the first gadget, early on, so new players see something fun fast
  function checkGift() {
    const Q = q();
    if (Q.gift || state.gadgets.horn) return;
    if (!state.owned.shovel || state.playTime < 40 || (state.tut < 3)) return;
    Q.gift = true;
    const o = { type: 'gift', from: 'gus', text: 'Heard you started a snow business! I built you a little something in my workshop. Open it and give it a try!', reward: 0 };
    addQuest(o);
    o.done = true; o.progress = 1;
    refresh();
  }

  function tryNew() {
    const Q = q();
    if (Q.active.filter(o => o.type !== 'permit' && o.type !== 'gift').length >= 3) return;
    let o = null;
    if (Q.story < 5) {
      o = storyQuest();
      if (o === 'wait') { Q.next = 8; return; }
      Q.story++;
      if (o === 'skip' || !o) { Q.next = 1; return; }
    } else o = randomQuest();
    if (o) addQuest(o);
    Q.next = Q.story < 5 ? 25 : 70 + Math.random() * 60;
  }

  // ---------- progress ----------
  function progressOf(o) {
    if (o.type === 'area') return o.start ? 1 - areaBytes(o).sum / o.start : 1;
    if (o.type === 'permit') return SNOW.permits.cleared(o.zone) / o.target;
    if (o.type === 'zone') { const zt = S.zoneTotal[o.zone] || 1; return (1 - S.zoneLeft[o.zone] / zt) / o.target; }
    if (o.type === 'earn') return (state.totalEarned - o.base) / o.amount;
    if (o.type === 'hire') return SNOW.staffCount('crew') > (o.kind === 'crew' ? o.base : 0) ? 1 : 0;
    if (o.type === 'upgrade') return totalUpgrades() > o.base ? 1 : 0;
    return 0;
  }
  const DONE_AT = { area: 0.9 };
  function check() {
    let changed = false;
    q().active.forEach(o => {
      if (o.done) return;
      const p = Math.max(0, Math.min(1, progressOf(o) / (DONE_AT[o.type] || 1)));
      if (Math.abs(p - o.progress) > 0.001) { o.progress = p; changed = true; }
      if (p >= 1) {
        o.done = true; o.seen = false; changed = true;
        SNOW.ui.toast(o.type === 'permit' ? '📜 Mayor Frostwick: the ' + C.zones[o.next].name + ' contract is ready! Accept it in Messages.'
          : '✔ ' + PEOPLE[o.from].name + ': job done! Claim your reward in Messages.', true);
        notify(o, true);
      }
    });
    if (changed) refresh();
  }

  function claim(o, btn) {
    if (!o.done) return;
    if (o.type === 'gift') {
      const Q = q();
      Q.active.splice(Q.active.indexOf(o), 1);
      Q.inbox.push({ from: o.from, text: 'An AIR HORN! Tap 📯 (or press 1) and the blast knocks the snow flying. Have fun!', t: Date.now() });
      state.gadgets.horn = true;
      SNOW.gadgets.init();
      SNOW.unlocks.unlock('gadgets');
      SNOW.audio.reward();
      SNOW.ui.toast('🎁 You got the Air Horn! Tap 📯 on the left to use it.', true);
      close();
      SNOW.save();
      return;
    }
    SNOW.audio.reward();
    state.money += o.reward;
    state.totalEarned += o.reward;
    SNOW.finance.income('jobs', o.reward);
    const Q = q();
    Q.active.splice(Q.active.indexOf(o), 1);
    Q.done++;
    Q.inbox.push({ from: o.from, text: (o.type === 'permit' ? 'It\'s official: ' + C.zones[o.next].name + ' is yours to clear. Here\'s a signing bonus!' : pick(THANKS)) + ' (+' + fmt(o.reward) + ')', t: Date.now() });
    if (o.type === 'permit') SNOW.permits.unlock(o.next);
    if (Q.inbox.length > 30) Q.inbox.shift();
    Q.next = Math.min(Q.next, 12);
    const r = btn.getBoundingClientRect();
    for (let i = 0; i < 8; i++) SNOW.ui.flyCoin(r.left + r.width / 2 + (Math.random() - 0.5) * 40, r.top + r.height / 2, i * 0.05);
    SNOW.ui.toast('+' + fmt(o.reward) + ' from ' + PEOPLE[o.from].name + '!');
    SNOW.ui.updateMoney();
    refresh();
    SNOW.save();
  }

  // ---------- world markers: a bobbing pin + ring over each job area ----------
  const pinMat = new THREE.MeshBasicMaterial({ color: 0xffc93c });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc93c, transparent: true, opacity: 0.75, depthTest: false });
  const markers = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group();
    const pin = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), pinMat);
    ball.position.y = 1.6;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.6, 12), pinMat);
    cone.rotation.x = Math.PI; cone.position.y = 0.6;
    const dotm = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    dotm.position.set(0, 1.65, 0.6);
    pin.add(ball, cone, dotm);
    g.add(pin);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5;
    const rect = new THREE.Mesh(new THREE.BufferGeometry(), ringMat);
    rect.rotation.x = -Math.PI / 2; rect.renderOrder = 5;
    g.add(ring, rect);
    g.visible = false;
    W.scene.add(g);
    markers.push({ g, pin, ring, rect, rectKey: '' });
  }
  const arrowsEl = $('quest-arrows');
  const arrows = [];
  for (let i = 0; i < 5; i++) {
    const a = document.createElement('div'); a.className = 'qarrow'; a.innerHTML = '<i></i><span></span>';
    arrowsEl.appendChild(a); arrows.push(a);
  }
  const scr = { x: 0, y: 0 }, v3 = new THREE.Vector3();
  function hideArrow(ar) { if (ar._k !== 'off') { ar._k = 'off'; ar.style.display = 'none'; } }
  function updateMarkers(t) {
    const areas = q().active.filter(o => o.type === 'area' && !o.done).slice(0, 3).concat(SNOW.contracts ? SNOW.contracts.markerAreas().slice(0, 2) : []);
    const Wd = W.screenW, Hd = W.screenH;
    for (let i = 0; i < 5; i++) {
      const m = markers[i], a = areas[i], ar = arrows[i];
      if (!a) { m.g.visible = false; hideArrow(ar); continue; }
      m.g.visible = true;
      const top = S.heightAt(a.x, a.z);
      m.g.position.set(a.x, 0.1, a.z);
      const s = W.unitsPerPixel ? Math.max(1, W.unitsPerPixel * 22) : 1; // keep the pin readable when zoomed out
      m.pin.scale.setScalar(s);
      m.pin.position.y = top + 3 * s + Math.sin(t * 3 + i) * 0.5 * s;
      m.pin.rotation.y = t * 1.5;
      if (a.shape === 'rect') {
        m.ring.visible = false; m.rect.visible = true;
        const key = a.x0 + ',' + a.z0 + ',' + a.x1 + ',' + a.z1;
        if (m.rectKey !== key) { // flat frame around the rectangle (built once per job)
          m.rectKey = key;
          const hw = (a.x1 - a.x0) / 2, hd = (a.z1 - a.z0) / 2, t = 0.5;
          const sh = new THREE.Shape([new THREE.Vector2(-hw, -hd), new THREE.Vector2(hw, -hd), new THREE.Vector2(hw, hd), new THREE.Vector2(-hw, hd)]);
          sh.holes.push(new THREE.Path([new THREE.Vector2(-hw + t, -hd + t), new THREE.Vector2(-hw + t, hd - t), new THREE.Vector2(hw - t, hd - t), new THREE.Vector2(hw - t, -hd + t)]));
          m.rect.geometry.dispose(); m.rect.geometry = new THREE.ShapeGeometry(sh);
        }
        m.rect.position.set((a.x0 + a.x1) / 2 - a.x, 0.2, (a.z0 + a.z1) / 2 - a.z);
      } else {
        m.rect.visible = false; m.ring.visible = true;
        m.ring.scale.setScalar(a.r); m.ring.position.y = 0.2;
      }
      // arrow at the screen edge when the job is off-screen
      v3.set(a.x, top, a.z);
      W.worldToScreen(v3, scr);
      const pad = 46;
      if (scr.x > pad && scr.x < Wd - pad && scr.y > pad + 60 && scr.y < Hd - pad - 60) { hideArrow(ar); continue; }
      const cx = Wd / 2, cy = Hd / 2, dx = scr.x - cx, dy = scr.y - cy;
      const k = Math.min((Wd / 2 - pad) / Math.abs(dx || 1e-6), (Hd / 2 - pad - 60) / Math.abs(dy || 1e-6));
      const face = a.face || PEOPLE[a.from].face, key = Math.round(cx + dx * k) + ',' + Math.round(cy + dy * k) + ',' + Math.atan2(dy, dx).toFixed(2) + face;
      if (ar._k === key) continue;
      ar._k = key;
      ar.style.display = 'flex';
      ar.style.left = Math.round(cx + dx * k) + 'px'; ar.style.top = Math.round(cy + dy * k) + 'px';
      ar.firstChild.style.transform = 'rotate(' + Math.atan2(dy, dx).toFixed(2) + 'rad)';
      if (ar.lastChild.textContent !== face) ar.lastChild.textContent = face;
    }
  }

  // ---------- messages panel ----------
  const panel = $('messages'), listEl = $('msg-list'), badge = $('msg-badge'), notifyEl = $('notify');
  let open = false;
  function card(o) {
    const P = PEOPLE[o.from];
    const div = document.createElement('div');
    div.className = 'msg' + (o.done ? ' done' : '') + (o.type === 'permit' ? ' permit' : '');
    let goal = '';
    if (o.type === 'area') goal = o.label === 'driveway' ? 'Clear the top of the driveway' : o.label ? 'Clear around the ' + o.label : 'Clear the marked area';
    else if (o.type === 'zone') goal = 'Clear ' + Math.round(o.target * 100) + '% of ' + C.zones[o.zone].name;
    else if (o.type === 'permit') goal = '📜 Clear ' + Math.round(o.target * 100) + '% of ' + C.zones[o.zone].name + ' to open ' + C.zones[o.next].name;
    else if (o.type === 'earn') goal = 'Earn ' + fmt(o.amount);
    else if (o.type === 'hire') goal = 'Hire a crew member';
    else if (o.type === 'upgrade') goal = 'Buy any upgrade';
    else if (o.type === 'gift') goal = '🎁 A present for you';
    div.innerHTML = '<span class="face" style="background:' + P.color + '">' + P.face + '</span>' +
      '<div class="body"><b>' + P.name + '</b><p></p><div class="goal"><span></span><em>' + (o.type === 'gift' ? 'Free gadget' : 'Reward ' + fmt(o.reward)) + '</em></div>' +
      '<div class="bar"><i style="width:' + Math.round(o.progress * 100) + '%"></i></div></div>' +
      '<button type="button" class="' + (o.done ? 'claim' : 'show') + '">' + (o.done ? (o.type === 'permit' ? 'Accept' : o.type === 'gift' ? 'Open 🎁' : 'Claim') : o.type === 'area' ? 'Show' : Math.round(o.progress * 100) + '%') + '</button>';
    div.querySelector('p').textContent = o.text;
    div.querySelector('.goal span').textContent = goal;
    const btn = div.querySelector('button');
    if (o.done) btn.addEventListener('click', () => claim(o, btn));
    else if (o.type === 'area') btn.addEventListener('click', () => { close(); SNOW.ui.openMap(o.x, o.z); });
    else btn.disabled = true;
    o.seen = true;
    return div;
  }
  function render() {
    listEl.innerHTML = '';
    const Q = q();
    if (!Q.active.length) {
      const e = document.createElement('p'); e.className = 'small empty'; e.textContent = 'No messages right now. Keep clearing, someone will need your help soon!';
      listEl.appendChild(e);
    }
    Q.active.slice().sort((a, b) => (b.done - a.done) || ((b.type === 'permit') - (a.type === 'permit'))).forEach(o => listEl.appendChild(card(o)));
    if (Q.inbox.length) {
      const h = document.createElement('h3'); h.textContent = 'Earlier'; listEl.appendChild(h);
      Q.inbox.slice(-6).reverse().forEach(m => {
        const P = PEOPLE[m.from];
        const d = document.createElement('div'); d.className = 'msg old';
        d.innerHTML = '<span class="face" style="background:' + P.color + '">' + P.face + '</span><div class="body"><b>' + P.name + '</b><p></p></div>';
        d.querySelector('p').textContent = m.text;
        listEl.appendChild(d);
      });
    }
  }
  function refresh() {
    const Q = q();
    const n = Q.active.filter(o => !o.seen || o.done).length;
    badge.hidden = !n; badge.textContent = n;
    $('msg-btn').hidden = !Q.active.length && !Q.inbox.length; // appears with the first message
    badge.classList.toggle('ready', Q.active.some(o => o.done));
    if (open) render();
  }
  function openPanel() { open = true; render(); panel.hidden = false; SNOW.input.clear(); refresh(); }
  function close() { open = false; panel.hidden = true; refresh(); }
  $('msg-btn').addEventListener('click', openPanel);
  $('msg-close').addEventListener('click', close);
  let notifyT = null;
  function notify(o, finished) {
    const P = PEOPLE[o.from];
    notifyEl.innerHTML = '<span class="face" style="background:' + P.color + '">' + P.face + '</span><div><b></b><p></p></div>';
    notifyEl.querySelector('b').textContent = P.name;
    notifyEl.querySelector('p').textContent = finished || o.type === 'gift' ? (o.type === 'gift' ? 'Sent you a present! Tap to open it.' : o.type === 'permit' ? 'Your contract for ' + C.zones[o.next].name + ' is ready. Tap to accept!' : 'Thank you! Tap to claim your reward.') : o.text;
    SNOW.replay(notifyEl, 'show');
    SNOW.audio.chime();
    clearTimeout(notifyT);
    notifyT = setTimeout(() => notifyEl.classList.remove('show'), 6000);
  }
  notifyEl.addEventListener('click', () => { notifyEl.classList.remove('show'); openPanel(); });

  // ---------- per-frame ----------
  let checkT = 0;
  function update(dt, t) {
    incomeT += dt;
    if (incomeT >= 1) { incomeT -= 1; income[incomeIdx] = incomeAcc; incomeIdx = (incomeIdx + 1) % income.length; incomeAcc = 0; }
    const Q = q();
    Q.next -= dt;
    if (Q.next <= 0) tryNew();
    checkT += dt;
    if (checkT > 0.5) { checkT = 0; checkPermit(); checkGift(); check(); }
    updateMarkers(t);
  }

  SNOW.quests = { update, onEarn, refresh, debugNext: () => { q().next = 0; }, get active() { return q().active; }, get story() { return q().story; }, perMinute, PEOPLE };
})();
