// Gadgets: fun extras you buy once in the Shop and trigger from the buttons on the left (or keys 1-7).
// Each one runs for a few seconds (or goes off at once) and then has to recharge. Sizes grow with your
// machine, so the Air Horn still matters when you drive a Tundra Titan.
(function () {
  const C = SNOW.CONFIG, G = C.gadgets;
  const state = SNOW.state;
  const W = SNOW.world;
  const S = SNOW.snow;
  const $ = id => document.getElementById(id);

  const cd = {}, act = {};                  // seconds of recharge left / seconds of effect left
  G.forEach(g => { cd[g.id] = 0; act[g.id] = 0; });
  const def = id => G.find(g => g.id === id);
  const scale = () => Math.max(1, SNOW.toolStats().width / 3);

  // ---------- effects that other code asks about ----------
  const mult = () => act.magnet > 0 ? 2 : 1;            // Coin Magnet: double pay
  const speedMult = () => act.boots > 0 ? 2.5 : 1;      // Rocket Boots
  const noSlow = () => act.boots > 0;

  // ---------- little helpers ----------
  const v3 = new THREE.Vector3(), scr = { x: 0, y: 0 };
  function bubble(text, x, y, z, cls) {      // big comic text that pops up over the world
    v3.set(x, y, z); W.worldToScreen(v3, scr);
    const el = document.createElement('div');
    el.className = 'gbubble' + (cls ? ' ' + cls : '');
    el.textContent = text;
    el.style.left = scr.x + 'px'; el.style.top = scr.y + 'px';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }
  function earnAt(amount, x, z) { if (amount > 0) SNOW.earn(amount, x, z); }
  const snowPuff = (x, y, z) => W.spawn(x, y + 0.2, z, (Math.random() - 0.5) * 5, 3 + Math.random() * 5, (Math.random() - 0.5) * 5, 0.9, 14, 1);
  function blast(x, z, r) {                  // clear a crater (all the snow, right down to the ground)
    const earned = S.clearFootprint('circle', x, z, 0, 1, r * 2, r * 2, 50, snowPuff);
    earnAt(earned, x, z);
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 6 * Math.sqrt(r);
      W.spawn(x, 0.6, z, Math.cos(a) * s, 5 + Math.random() * 8, Math.sin(a) * s, 1.2, 14, 1);
    }
    return earned;
  }
  function fire(x, y, z, vx, vy, vz) { W.spawnColor(x, y, z, vx, vy, vz, 0.55, -3, 1, 0.3 + Math.random() * 0.55, 0.05); }

  // ---------- meshes: hand flamethrower, bomb, tornado ----------
  const fm = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  // The gadgets themselves are designed in Blender (tools/blender/objects.py -> 'g-<id>', in the player's space)
  const gMesh = key => { const m = new THREE.Mesh(W.model(key).geo, W.kenMat); m.castShadow = true; return m; };
  const flamer = new THREE.Group();
  (() => {
    const pack = gMesh('g-flamer');
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 14, 1, true), fm(0xff6a1a, 0.5));
    cone.rotation.x = -Math.PI / 2; cone.position.z = 0.5;
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.85, 10, 1, true), fm(0xffe27a, 0.6));
    core.rotation.x = -Math.PI / 2; core.position.z = 0.42;
    const jet = new THREE.Group(); jet.add(cone, core); jet.position.set(0.3, 0.95, 1.38);
    flamer.add(pack, jet); flamer.userData.jet = jet; flamer.userData.pack = pack;
    flamer.visible = false; W.scene.add(flamer);
  })();
  const bombs = [];
  // Held/worn while in use (only when you're on foot): air horn, rocket boots, magnet, hairdryer
  const held = {};
  ['horn', 'boots', 'magnet', 'dryer'].forEach(id => { const m = gMesh('g-' + id); m.visible = false; W.scene.add(m); held[id] = m; });
  let hornT = 0;
  const tornado = new THREE.Group();
  (() => {
    for (let i = 0; i < 6; i++) {
      const r0 = 0.6 + i * 0.75, r1 = 0.6 + (i + 1) * 0.75;
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1.6, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0x8fb6dc : 0xb9d3ec, transparent: true, opacity: 0.7 - i * 0.05, depthWrite: false, side: THREE.DoubleSide }));
      c.position.y = 0.8 + i * 1.5; tornado.add(c);
    }
    tornado.visible = false; W.scene.add(tornado);
  })();
  const tw = { x: 0, z: 0, tx: 0, tz: 0, retarget: 0 };

  // ---------- using a gadget ----------
  function use(id) {
    const g = def(id);
    if (!g || !state.gadgets[id] || cd[id] > 0) return false;
    const p = SNOW.player.pos, h = SNOW.player.heading, hx = Math.sin(h), hz = Math.cos(h), k = scale();
    cd[id] = g.cooldown * SNOW.legacy.cdMult(); act[id] = g.time || 0;
    SNOW.legacy.count('gadgetUses'); if (id === 'horn') SNOW.legacy.count('honks');
    if (id === 'bomb') setTimeout(() => SNOW.feel.shake(0.6), 450);
    SNOW.audio.gadget(id);
    if (id === 'horn') {
      bubble('HONK!', p.x, 2.5, p.z, 'big'); hornT = 0.9;
      blast(p.x, p.z, 3 * k);
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; W.spawnColor(p.x, 1, p.z, Math.cos(a) * 9, 1, Math.sin(a) * 9, 0.5, 0, 1, 0.9, 0.4); }
    } else if (id === 'bomb') {
      const d = 9 * k;
      const m = new THREE.Group(), b = gMesh('g-bomb'); b.position.y = -0.45; m.add(b); m.scale.setScalar(Math.sqrt(k));
      W.scene.add(m);
      bombs.push({ m, x0: p.x, z0: p.z, x1: p.x + hx * d, z1: p.z + hz * d, t: 0, T: 0.45, r: 4 * k });
    } else if (id === 'tornado') {
      tw.x = p.x + hx * 6; tw.z = p.z + hz * 6; tw.retarget = 0;
      tornado.visible = true;
      bubble('WHOOSH!', tw.x, 4, tw.z);
    } else if (id === 'boots') bubble('ZOOM!', p.x, 2.5, p.z);
    else if (id === 'magnet') bubble('×2 CASH!', p.x, 2.5, p.z, 'gold');
    else if (id === 'flamer') bubble('FWOOSH!', p.x, 2.5, p.z, 'fire');
    else if (id === 'dryer') bubble('VRRRRR!', p.x, 2.5, p.z);
    refreshBar();
    return true;
  }

  // ---------- each frame ----------
  let loopT = 0;
  function update(dt, t) {
    const p = SNOW.player.pos, h = SNOW.player.heading, hx = Math.sin(h), hz = Math.cos(h), k = scale();
    G.forEach(g => {
      if (act[g.id] > 0) act[g.id] = Math.max(0, act[g.id] - dt);
      if (cd[g.id] > 0) { cd[g.id] = Math.max(0, cd[g.id] - dt); if (cd[g.id] === 0 && state.gadgets[g.id]) SNOW.audio.gadget('ready'); }
    });
    loopT -= dt;
    const loud = loopT <= 0; if (loud) loopT = 0.25;

    // Held gadgets follow you (hidden while you drive a machine)
    hornT = Math.max(0, hornT - dt);
    const onFoot = SNOW.tool().kind === 'walk';
    Object.keys(held).forEach(id => {
      const m = held[id], on = onFoot && (id === 'horn' ? hornT > 0 : act[id] > 0);
      m.visible = on;
      if (on) {
        m.position.set(p.x, p.y, p.z); m.rotation.y = h;
        if (id === 'dryer') m.position.y += Math.sin(t * 50) * 0.02;              // it rattles
        if (id === 'horn') m.position.y += Math.sin(Math.min(1, (0.9 - hornT) * 6) * Math.PI) * 0.15;
      }
    });
    // Flamethrower: a long strip of fire ahead of you
    flamer.visible = act.flamer > 0;
    if (act.flamer > 0) {
      const tl = SNOW.tool();
      flamer.userData.pack.visible = tl.kind === 'walk';
      const front = SNOW.player.BODY[tl.id] * (tl.kind === 'walk' ? 0 : 1.2);
      const L = 6 * k, wid = 2.6 * k;
      flamer.position.set(p.x + hx * front, p.y + (tl.kind === 'vehicle' ? 1.2 : 0), p.z + hz * front);
      flamer.rotation.y = h;
      const jet = flamer.userData.jet, f = 1 + Math.sin(t * 40) * 0.08;
      jet.scale.set(wid / 2 * f, wid / 2 * f, L * f);
      const cx = flamer.position.x + hx * (1 + L / 2), cz = flamer.position.z + hz * (1 + L / 2);
      earnAt(S.clearFootprint('rect', cx, cz, hx, hz, wid, L, 3.5 * dt, null), cx, cz);
      for (let i = 0; i < 3; i++) { const d = 1 + Math.random() * L; fire(flamer.position.x + hx * d + (Math.random() - 0.5) * wid * 0.6, 0.8, flamer.position.z + hz * d + (Math.random() - 0.5) * wid * 0.6, hx * 3, 1 + Math.random() * 2, hz * 3); }
      if (loud) SNOW.audio.loop('flamer', true);
    }
    // Giant Hairdryer: melts a circle around you
    if (act.dryer > 0) {
      const r = 5 * k;
      earnAt(S.clearFootprint('circle', p.x, p.z, 0, 1, r * 2, r * 2, 1.6 * dt, null), p.x, p.z);
      for (let i = 0; i < 3; i++) {
        const a = t * 6 + i * 2.1, rr = r * (0.4 + Math.random() * 0.6);
        W.spawn(p.x + Math.cos(a) * rr, 0.4, p.z + Math.sin(a) * rr, -Math.sin(a) * 6, 1.5 + Math.random() * 2, Math.cos(a) * 6, 0.8, -1, 0.85);
      }
      if (loud) SNOW.audio.loop('dryer', true);
    }
    // Rocket boots: flames from your feet
    if (act.boots > 0 && Math.random() < 0.7) fire(p.x - hx * 0.4, p.y + 0.1, p.z - hz * 0.4, -hx * 3 + (Math.random() - 0.5), 0.5, -hz * 3 + (Math.random() - 0.5));
    // Coin magnet: gold sparkles around you
    if (act.magnet > 0 && Math.random() < 0.5) { const a = Math.random() * 6.28; W.spawnColor(p.x + Math.cos(a) * 2, 1 + Math.random(), p.z + Math.sin(a) * 2, 0, 1.5, 0, 0.6, 0, 1, 0.85, 0.2); }
    // Snow bombs in flight
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i]; b.t += dt;
      const f = Math.min(1, b.t / b.T);
      b.m.position.set(b.x0 + (b.x1 - b.x0) * f, 1.2 + Math.sin(f * Math.PI) * 5, b.z0 + (b.z1 - b.z0) * f);
      b.m.rotation.x += dt * 10;
      if (f >= 1) {
        W.scene.remove(b.m); bombs.splice(i, 1);
        blast(b.x1, b.z1, b.r);
        for (let n = 0; n < 30; n++) { const a = Math.random() * 6.28, s = 4 + Math.random() * 8; W.spawnColor(b.x1, 1, b.z1, Math.cos(a) * s, 6 + Math.random() * 8, Math.sin(a) * s, 1.2, 14, 1, Math.random() < 0.5 ? 0.4 : 0.85, 0.1); }
        bubble('BOOM!', b.x1, 3, b.z1, 'big');
      }
    }
    // Snow tornado: wanders near you, sucking up snow
    tornado.visible = act.tornado > 0;
    if (act.tornado > 0) {
      tw.retarget -= dt;
      if (tw.retarget <= 0 || Math.hypot(tw.tx - tw.x, tw.tz - tw.z) < 2) {
        const a = Math.random() * 6.28, d = (8 + Math.random() * 14) * Math.sqrt(k);
        tw.tx = p.x + Math.cos(a) * d; tw.tz = p.z + Math.sin(a) * d; tw.retarget = 2.5;
      }
      const dx = tw.tx - tw.x, dz = tw.tz - tw.z, dd = Math.hypot(dx, dz) || 1, sp = 6 * Math.sqrt(k);
      tw.x += dx / dd * Math.min(dd, sp * dt); tw.z += dz / dd * Math.min(dd, sp * dt);
      const r = 3.5 * k;
      tornado.position.set(tw.x, 0, tw.z); tornado.rotation.y += dt * 9; tornado.scale.set(k * 0.9, Math.sqrt(k), k * 0.9);
      earnAt(S.clearFootprint('circle', tw.x, tw.z, 0, 1, r * 2, r * 2, 2.5 * dt, null), tw.x, tw.z);
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * 6.28, rr = r * Math.random();
        W.spawn(tw.x + Math.cos(a) * rr, 0.3, tw.z + Math.sin(a) * rr, -Math.sin(a) * 7, 4 + Math.random() * 5, Math.cos(a) * 7, 1, -2, 1);
      }
      if (loud) SNOW.audio.loop('tornado', true);
    }
    drawBar();
  }

  // ---------- the button bar ----------
  const bar = $('gadget-bar');
  let btns = [];
  function refreshBar() {
    const owned = G.filter(g => state.gadgets[g.id]);
    if (btns.length !== owned.length) {
      bar.innerHTML = '';
      btns = owned.map((g, i) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'gadget';
        b.title = g.name + ' (key ' + (i + 1) + ')';
        b.innerHTML = '<span class="ic">' + g.icon + '</span><i class="cd"></i><small>' + (i + 1) + '</small>';
        b.addEventListener('click', () => use(g.id));
        bar.appendChild(b);
        return { g, b, cdEl: b.querySelector('.cd'), last: '' };
      });
    }
    bar.hidden = !btns.length;
  }
  function drawBar() {
    for (let i = 0; i < btns.length; i++) {
      const o = btns[i], id = o.g.id;
      const running = act[id] > 0, frac = running ? act[id] / o.g.time : cd[id] / o.g.cooldown;
      const key = (running ? 'r' : cd[id] > 0 ? 'c' : 'ok') + Math.round(frac * 40);
      if (key === o.last) continue;
      o.last = key;
      o.b.classList.toggle('running', running);
      o.b.classList.toggle('ready', !running && cd[id] <= 0);
      o.cdEl.style.setProperty('--f', (running ? 1 - frac : frac) * 360 + 'deg');
      o.cdEl.style.display = running || cd[id] > 0 ? 'block' : 'none';
    }
  }
  window.addEventListener('keydown', e => {
    const m = /^Digit([1-9])$/.exec(e.code);
    if (!m || e.repeat) return;
    if (document.querySelector('.overlay:not([hidden])')) return;
    const o = btns[+m[1] - 1];
    if (o) use(o.g.id);
  });

  function buy(id) {
    const g = def(id);
    if (!g || state.gadgets[id] || state.money < g.price) return false;
    state.money -= g.price;
    state.gadgets[id] = true;
    refreshBar();
    SNOW.save();
    return true;
  }

  SNOW.gadgets = { init: refreshBar, bubble, button: id => { const o = btns.find(x => x.g.id === id); return o ? o.b : null; }, update, use, buy, mult, speedMult, noSlow, isActive: id => act[id] > 0, cooldown: id => cd[id] };
})();
