// Random events every few minutes (30–60 s each), so every session has surprises:
//   Golden Snow   - a glittering patch nearby pays ×10
//   Snowball Rush - giant snowballs roll through; smash one for a jackpot
//   Yeti Sighting - a yeti runs off with a bag of coins; catch it
//   Blizzard      - everything pays ×2 while the snow pours down
(function () {
  const C = SNOW.CONFIG, state = SNOW.state, W = SNOW.world, S = SNOW.snow;
  const $ = id => document.getElementById(id);
  const fmt = v => SNOW.ui.fmt(v);

  const DEFS = {
    golden:   { icon: '🌟', name: 'GOLDEN SNOW',   sub: 'Clear the glittering patch: ×10 pay!', time: 60 },
    snowball: { icon: '⚪', name: 'SNOWBALL RUSH', sub: 'Smash the giant snowballs for a jackpot!', time: 45 },
    yeti:     { icon: '🦍', name: 'YETI SIGHTING', sub: 'The yeti stole a bag of coins! Catch it!', time: 40 },
    blizzard: { icon: '🌨️', name: 'BLIZZARD',      sub: 'Everything pays ×2 while it lasts!', time: 45 }
  };
  let next = 100;            // seconds of play until the first event
  let ev = null;             // { kind, t, T, ... }
  let lastKind = '';

  const banner = $('event-banner'), arrow = document.createElement('div');
  arrow.className = 'qarrow evarrow'; arrow.innerHTML = '<i></i><span></span>';
  $('quest-arrows').appendChild(arrow);
  const fog = $('blizzard');

  // jackpot size: a share of what you've been earning lately
  const jackpot = mins => Math.max(40, SNOW.quests.perMinute() * mins) * SNOW.legacy.payMult();
  const scale = () => Math.max(1, SNOW.toolStats().width / 3);
  const body = () => SNOW.player.BODY[state.equipped] || 0.4;

  // a spot dist metres away in an open district with snow on it
  function spot(d0, d1) {
    const p = SNOW.player.pos;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2, d = d0 + Math.random() * (d1 - d0);
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (x < 10 || z < 10 || x > C.worldSize - 10 || z > C.worldSize - 10) continue;
      if (SNOW.permits.blocked(x, z, 3)) continue;
      if (S.heightAt(x, z) < 0.15) continue;
      return { x, z };
    }
    return null;
  }

  // ---------- models ----------
  const goldMat = new THREE.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), goldMat);
  ring.rotation.x = -Math.PI / 2;
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 30, 24, 1, true), beamMat);
  const golden = new THREE.Group(); golden.add(ring, beam); golden.visible = false; W.scene.add(golden);

  const ballGeo = new THREE.IcosahedronGeometry(1, 2), ballMat = new THREE.MeshLambertMaterial({ color: 0xf6faff });
  const dotGeo = new THREE.SphereGeometry(0.12, 6, 4), dotMat = W.mat(0xcfe0f2);
  function makeBall() {
    const m = new THREE.Mesh(ballGeo, ballMat); m.castShadow = true;
    for (let i = 0; i < 7; i++) { const d = new THREE.Mesh(dotGeo, dotMat); d.position.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); m.add(d); }
    return m;
  }
  function makeYeti() {
    const g = new THREE.Group(), fur = W.mat(0xf2f6ff), face = W.mat(0x7a8ea8), dark = W.mat(0x23344d);
    const bodyM = new THREE.Mesh(W.roundBox(1.4, 1.6, 1.1, 0.45), fur); bodyM.position.y = 1.3; g.add(bodyM);
    const head = new THREE.Mesh(W.roundBox(0.9, 0.8, 0.8, 0.3), fur); head.position.set(0, 2.4, 0.05); g.add(head);
    const fc = new THREE.Mesh(W.roundBox(0.6, 0.45, 0.1, 0.08), face); fc.position.set(0, 2.35, 0.44); g.add(fc);
    [-0.15, 0.15].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), dark); e.position.set(x, 2.42, 0.5); g.add(e); });
    const arms = [-0.85, 0.85].map(x => { const a = new THREE.Group(); a.position.set(x, 1.9, 0); const m = new THREE.Mesh(W.roundBox(0.42, 1.2, 0.42, 0.18), fur); m.position.y = -0.55; a.add(m); g.add(a); return a; });
    const legs = [-0.35, 0.35].map(x => { const a = new THREE.Group(); a.position.set(x, 0.65, 0); const m = new THREE.Mesh(W.roundBox(0.5, 0.7, 0.55, 0.2), fur); m.position.y = -0.3; a.add(m); g.add(a); return a; });
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), W.mat(0xb07a3a)); bag.position.set(0, 1.7, -0.75); g.add(bag);
    const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.25, 8), W.mat(0x8a5a2a)); tie.position.set(0, 2.15, -0.75); g.add(tie);
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), new THREE.MeshBasicMaterial({ color: 0xffd23c })); sign.position.set(0, 1.75, -1.19); sign.rotation.y = Math.PI; g.add(sign);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.userData = { arms, legs };
    g.visible = false; W.scene.add(g);
    return g;
  }
  let yeti = null;
  const balls = [];

  // ---------- start / end ----------
  function start(kind) {
    const D = DEFS[kind], k = scale();
    ev = { kind, t: 0, T: D.time, hit: false };
    if (kind === 'golden') {
      const s = spot(18, 40); if (!s) { ev = null; return false; }
      ev.x = s.x; ev.z = s.z; ev.r = Math.max(7, SNOW.toolStats().width * 1.4);
      golden.position.set(s.x, 0, s.z); golden.scale.set(ev.r, 1, ev.r); golden.visible = true;
    } else if (kind === 'snowball') {
      ev.spawn = 0; ev.left = 10;
    } else if (kind === 'yeti') {
      const s = spot(14, 22); if (!s) { ev = null; return false; }
      if (!yeti) yeti = makeYeti();
      ev.x = s.x; ev.z = s.z; ev.s = Math.sqrt(k);
      yeti.scale.setScalar(ev.s); yeti.visible = true;
    } else if (kind === 'blizzard') {
      fog.hidden = false; fog.classList.remove('off');
    }
    lastKind = kind;
    banner.innerHTML = '<b>' + D.icon + ' ' + D.name + '</b><span>' + D.sub + '</span><i></i>';
    banner.classList.remove('show'); void banner.offsetWidth; banner.classList.add('show');
    SNOW.audio.eventStart(kind);
    SNOW.feel.shake(0.4);
    return true;
  }
  function end(msg) {
    if (!ev) return;
    if (ev.kind === 'golden') golden.visible = false;
    if (ev.kind === 'yeti' && yeti) yeti.visible = false;
    if (ev.kind === 'blizzard') { fog.classList.add('off'); setTimeout(() => { if (!ev || ev.kind !== 'blizzard') fog.hidden = true; }, 900); }
    balls.forEach(b => W.scene.remove(b.m)); balls.length = 0;
    if (ev.hit) SNOW.legacy.count('events');
    if (msg) SNOW.ui.toast(msg, true);
    ev = null;
    banner.classList.remove('show');
    arrow.style.display = 'none';
    W.flakeBoost = 1;
    next = 150 + Math.random() * 100;
  }

  // ---------- earnings hook: × for golden snow / blizzard ----------
  function earnMult(x, z) {
    if (!ev) return 1;
    if (ev.kind === 'blizzard') { ev.hit = true; return 2; }
    if (ev.kind === 'golden' && x != null && (x - ev.x) * (x - ev.x) + (z - ev.z) * (z - ev.z) < ev.r * ev.r) {
      if (!ev.hit) { ev.hit = true; SNOW.legacy.count('golden'); SNOW.gadgets.bubble('×10 GOLD!', x, 3, z, 'gold'); }
      ev.gold = (ev.gold || 0) + 1;
      return 10;
    }
    return 1;
  }
  const quietMult = () => ev && ev.kind === 'blizzard' ? 2 : 1;

  function burst(x, y, z, n, cols, sp) {
    for (let i = 0; i < n; i++) {
      const c = cols[i % cols.length], a = Math.random() * Math.PI * 2, s = sp * (0.4 + Math.random() * 0.8);
      W.spawnColor(x, y, z, Math.cos(a) * s, 3 + Math.random() * 6, Math.sin(a) * s, 1.2, 14, c[0], c[1], c[2]);
    }
  }
  function payout(amount, x, y, z, label) {
    state.money += amount; state.totalEarned += amount; SNOW.finance.income('bonus', amount);
    SNOW.quests.onEarn(amount);
    const v = new THREE.Vector3(x, y, z), scr = { x: 0, y: 0 };
    W.worldToScreen(v, scr);
    for (let i = 0; i < 10; i++) SNOW.ui.flyCoin(scr.x + (Math.random() - 0.5) * 40, scr.y, i * 0.04);
    SNOW.gadgets.bubble(label + ' +' + fmt(amount), x, y + 1, z, 'gold');
    SNOW.ui.updateMoney(true);
  }

  // ---------- per frame ----------
  const tmp = { x: 0, z: 0 };
  function update(dt, time) {
    if (!ev) {
      if (state.tut < 3 || document.querySelector('.overlay:not([hidden])')) return;
      next -= dt;
      if (next > 0) return;
      const kinds = Object.keys(DEFS).filter(k => k !== lastKind);
      if (!start(kinds[(Math.random() * kinds.length) | 0])) next = 20;
      return;
    }
    ev.t += dt;
    const left = Math.max(0, ev.T - ev.t), p = SNOW.player.pos;
    const timer = banner.querySelector('i');
    if (timer) timer.textContent = Math.ceil(left) + 's';
    let target = null;

    if (ev.kind === 'golden') {
      golden.position.y = S.heightAt(ev.x, ev.z) + 0.15;
      ring.rotation.z = time * 0.5;
      beamMat.opacity = 0.16 + Math.sin(time * 4) * 0.06;
      if (Math.random() < 0.5) W.spawnColor(ev.x + (Math.random() - 0.5) * ev.r * 1.6, golden.position.y + 0.3, ev.z + (Math.random() - 0.5) * ev.r * 1.6, 0, 2.5, 0, 1, 0, 1, 0.85, 0.3);
      target = { x: ev.x, z: ev.z, y: 1 };
      if (left <= 0) end(ev.gold ? '🌟 The golden snow fades. Nice haul!' : '🌟 The golden snow melted away…');
    } else if (ev.kind === 'snowball') {
      ev.spawn -= dt;
      if (ev.spawn <= 0 && ev.left > 0 && left > 6) {
        ev.spawn = 3.2; ev.left--;
        const a = Math.random() * Math.PI * 2, k = scale(), r = (1.2 + Math.random() * 0.9) * Math.sqrt(k), d = 30 + 8 * Math.sqrt(k);
        const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        const tx = p.x + (Math.random() - 0.5) * 10, tz = p.z + (Math.random() - 0.5) * 10, l = Math.hypot(tx - x, tz - z) || 1;
        const sp = (3 + Math.random() * 2.5) * Math.sqrt(k);
        const m = makeBall(); m.scale.setScalar(r); W.scene.add(m);
        balls.push({ m, x, z, vx: (tx - x) / l * sp, vz: (tz - z) / l * sp, r, life: 22 });
      }
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt;
        b.m.position.set(b.x, S.heightAt(b.x, b.z) + b.r * 0.9, b.z);
        const sp = Math.hypot(b.vx, b.vz);
        b.m.rotateOnWorldAxis(new THREE.Vector3(b.vz / sp, 0, -b.vx / sp), sp / b.r * dt);
        if (Math.hypot(b.x - p.x, b.z - p.z) < b.r + body() + 0.6) {
          const amt = jackpot(0.5);
          burst(b.x, b.m.position.y, b.z, 40, [[1, 1, 1], [0.8, 0.9, 1], [1, 0.85, 0.3]], 7);
          payout(amt, b.x, b.m.position.y + b.r, b.z, 'SMASH!');
          SNOW.audio.eventHit('snowball'); SNOW.feel.shake(0.5);
          SNOW.legacy.count('snowballs'); ev.hit = true; ev.smashed = (ev.smashed || 0) + 1;
          W.scene.remove(b.m); balls.splice(i, 1);
        } else if (b.life <= 0) { W.scene.remove(b.m); balls.splice(i, 1); }
      }
      let best = null, bd = 1e9;
      balls.forEach(b => { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < bd) { bd = d; best = b; } });
      if (best) target = { x: best.x, z: best.z, y: best.r };
      if (left <= 0 || (ev.left === 0 && !balls.length)) end('⚪ Snowball Rush over: you smashed ' + (ev.smashed || 0) + '!');
    } else if (ev.kind === 'yeti') {
      const tired = Math.max(0.45, 1 - ev.t / 30 * 0.55);
      const spd = SNOW.toolStats().speed * 0.72 * tired;
      let dx = ev.x - p.x, dz = ev.z - p.z; const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      const wob = Math.sin(time * 1.3) * 0.6;
      let hx = dx - dz * wob, hz = dz + dx * wob; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
      // don't run into closed districts: try turning left/right instead
      for (const turn of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
        const c = Math.cos(turn), s = Math.sin(turn), ax = hx * c - hz * s, az = hx * s + hz * c;
        if (!SNOW.permits.blocked(ev.x + ax * 3, ev.z + az * 3, 1.5)) { hx = ax; hz = az; break; }
      }
      SNOW.terrain.resolve(ev.x + hx * spd * dt, ev.z + hz * spd * dt, 0.7 * ev.s, tmp);
      ev.x = tmp.x; ev.z = tmp.z;
      yeti.rotation.y = Math.atan2(hx, hz);
      yeti.position.set(ev.x, Math.max(0, S.heightAt(ev.x, ev.z) - 0.3), ev.z);
      const sw = Math.sin(time * 14) * 0.7;
      yeti.userData.legs[0].rotation.x = sw; yeti.userData.legs[1].rotation.x = -sw;
      yeti.userData.arms[0].rotation.x = -sw * 0.8 - 0.4; yeti.userData.arms[1].rotation.x = sw * 0.8 - 0.4;
      if (Math.random() < 0.3) W.spawn(ev.x, 0.4, ev.z, (Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2, 0.6, 10, 1);
      target = { x: ev.x, z: ev.z, y: 2.5 };
      if (d < 1.2 * ev.s + body() + 0.7) {
        const amt = jackpot(2.5);
        burst(ev.x, 2, ev.z, 50, [[1, 0.85, 0.3], [1, 1, 1], [1, 0.4, 0.4]], 8);
        payout(amt, ev.x, 2.5, ev.z, 'CAUGHT!');
        SNOW.audio.eventHit('yeti'); SNOW.feel.shake(0.6);
        SNOW.legacy.count('yetis'); ev.hit = true;
        end('🦍 You caught the yeti and got the coins back: +' + fmt(amt) + '!');
        return;
      }
      if (left <= 0 || d > 90) end('🦍 The yeti got away… next time!');
    } else if (ev.kind === 'blizzard') {
      W.flakeBoost = 3.5;
      if (left <= 0) end('🌨️ The blizzard is over.');
    }

    // arrow at the screen edge pointing at the event when it's off-screen
    if (target && ev) {
      const v = new THREE.Vector3(target.x, target.y, target.z), scr = { x: 0, y: 0 };
      W.worldToScreen(v, scr);
      const Wd = innerWidth, Hd = innerHeight, pad = 46;
      if (scr.x > pad && scr.x < Wd - pad && scr.y > pad + 60 && scr.y < Hd - pad - 60) arrow.style.display = 'none';
      else {
        const cx = Wd / 2, cy = Hd / 2, ddx = scr.x - cx, ddy = scr.y - cy;
        const k = Math.min((Wd / 2 - pad) / Math.abs(ddx || 1e-6), (Hd / 2 - pad - 60) / Math.abs(ddy || 1e-6));
        arrow.style.display = 'flex';
        arrow.style.left = (cx + ddx * k) + 'px'; arrow.style.top = (cy + ddy * k) + 'px';
        arrow.firstChild.style.transform = 'rotate(' + Math.atan2(ddy, ddx) + 'rad)';
        arrow.lastChild.textContent = DEFS[ev.kind].icon;
      }
    } else arrow.style.display = 'none';
  }

  SNOW.events = { update, earnMult, quietMult, start, end, get active() { return ev && ev.kind; }, debugNext: () => { next = 0; } };
})();
