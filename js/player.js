// The character you control: model, equipment models, movement, collision and snow clearing.
(function () {
  const C = SNOW.CONFIG;
  const W = SNOW.world;
  const state = SNOW.state;
  const { mat, box } = W;

  const root = new THREE.Group();     // positioned at the player, rotated to heading
  W.scene.add(root);

  // ---------- character ----------
  const person = new THREE.Group();
  root.add(person);
  const COAT = 0xc0392b, PANTS = 0x2c3e50, SKIN = 0xf0c8a0, HAT = 0x2e86c1, BOOT = 0x3b2a20, SCARF = 0xf1c40f;
  function limb(w, h, d, color, x, y, z) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
    m.position.y = -h / 2;
    pivot.add(m);
    person.add(pivot);
    return pivot;
  }
  const legL = limb(0.2, 0.75, 0.22, PANTS, -0.13, 0.8, 0);
  const legR = limb(0.2, 0.75, 0.22, PANTS, 0.13, 0.8, 0);
  box(0.22, 0.14, 0.3, BOOT, 0, -0.75, 0.04, legL.children[0]).position.y = -0.33;
  box(0.22, 0.14, 0.3, BOOT, 0, -0.75, 0.04, legR.children[0]).position.y = -0.33;
  box(0.5, 0.65, 0.32, COAT, 0, 0.78, 0, person);
  box(0.54, 0.12, 0.36, SCARF, 0, 1.36, 0, person);
  box(0.36, 0.34, 0.34, SKIN, 0, 1.44, 0, person);
  box(0.4, 0.18, 0.38, HAT, 0, 1.74, 0, person);
  const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.08, 0), mat(0xffffff));
  pom.position.set(0, 1.98, 0); person.add(pom);
  const armL = limb(0.15, 0.6, 0.16, COAT, -0.33, 1.36, 0);
  const armR = limb(0.15, 0.6, 0.16, COAT, 0.33, 1.36, 0);
  box(0.16, 0.14, 0.18, 0xc0392b, 0, 0, 0, armL.children[0]).position.y = -0.34;
  box(0.16, 0.14, 0.18, 0xc0392b, 0, 0, 0, armR.children[0]).position.y = -0.34;

  // ---------- equipment models (forward = +z) ----------
  function g() { return new THREE.Group(); }
  const models = {};
  const B = (grp, w, h, d, c, x, y, z) => box(w, h, d, c, x, y, z, grp);
  function cyl(grp, r, len, c, x, y, z, axis, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 10), mat(c));
    if (axis === 'x') m.rotation.z = Math.PI / 2; else if (axis === 'z') m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); grp.add(m); return m;
  }
  function wheels(grp, xs, zs, r, w) { xs.forEach(x => zs.forEach(z => cyl(grp, r, w, 0x222222, x, r, z, 'x', 8))); }
  function blade(grp, width, h, z, c) { B(grp, width, h, 0.15, c || 0x95a5a6, 0, 0, z); B(grp, width, 0.08, 0.5, c || 0x95a5a6, 0, 0, z - 0.2); }

  models.hands = g();
  models.shovel = (() => { const m = g(); B(m, 0.06, 0.06, 1.3, 0x8b5a2b, 0, 0.75, 0.55).rotation.x = 0.55; B(m, 0.8, 0.35, 0.06, 0x95a5a6, 0, 0, 1.2); B(m, 0.8, 0.05, 0.3, 0x95a5a6, 0, 0, 1.05); return m; })();
  models.wide = (() => { const m = g(); B(m, 0.07, 0.07, 1.4, 0x8b5a2b, 0, 0.75, 0.55).rotation.x = 0.55; B(m, 1.6, 0.45, 0.08, 0x2e86c1, 0, 0, 1.3); B(m, 1.6, 0.05, 0.35, 0x2e86c1, 0, 0, 1.12); return m; })();
  models.blower = (() => {
    const m = g();
    B(m, 1.6, 0.7, 0.9, 0xd35400, 0, 0.15, 1.2); B(m, 2.3, 0.55, 0.3, 0x2c3e50, 0, 0.05, 1.75);
    const chute = B(m, 0.25, 0.8, 0.25, 0x2c3e50, 0.4, 0.7, 1.25); chute.rotation.z = -0.5;
    B(m, 0.06, 0.06, 0.9, 0x7f8c8d, -0.35, 0.75, 0.55).rotation.x = -0.6; B(m, 0.06, 0.06, 0.9, 0x7f8c8d, 0.35, 0.75, 0.55).rotation.x = -0.6;
    wheels(m, [-0.85, 0.85], [0.9], 0.25, 0.2); return m;
  })();
  models.rider = (() => {
    const m = g();
    B(m, 1.3, 0.7, 2.0, 0x27ae60, 0, 0.35, -0.2); B(m, 1.0, 0.5, 0.9, 0x1e8449, 0, 1.05, 0.25);
    B(m, 0.6, 0.2, 0.6, 0x222222, 0, 1.05, -0.6); wheels(m, [-0.7, 0.7], [-0.8, 0.6], 0.38, 0.3);
    blade(m, 3.5, 0.8, 1.6, 0xf1c40f); return m;
  })();
  models.truck = (() => {
    const m = g();
    B(m, 2.4, 1.0, 6.0, 0x34495e, 0, 0.6, -1.2); B(m, 2.4, 1.6, 2.0, 0xe67e22, 0, 1.6, 0.6);
    B(m, 2.2, 0.6, 0.05, 0x85c1e9, 0, 2.3, 1.61); B(m, 2.4, 1.4, 3.6, 0x7f8c8d, 0, 1.6, -2.4);
    B(m, 2.5, 0.12, 2.1, 0xf3f7fd, 0, 3.2, 0.6);
    wheels(m, [-1.15, 1.15], [-3.4, -2.0, 0.6], 0.55, 0.4);
    const b = g(); blade(b, 5, 1.2, 0, 0xf1c40f); b.position.set(0, 0, 2.6); b.rotation.y = 0.15; m.add(b); return m;
  })();
  models.rotary = (() => {
    const m = g();
    B(m, 3.0, 1.2, 7.5, 0x2c3e50, 0, 0.8, -1.5); B(m, 3.0, 2.0, 2.5, 0xf39c12, 0, 2.0, 1.0);
    B(m, 2.8, 0.7, 0.05, 0x85c1e9, 0, 2.9, 2.26); B(m, 3.1, 0.15, 2.6, 0xf3f7fd, 0, 4.0, 1.0);
    wheels(m, [-1.45, 1.45], [-4.2, -2.6, 0.8], 0.75, 0.5);
    B(m, 7, 2.2, 1.6, 0xd35400, 0, 0.1, 3.4); cyl(m, 0.9, 6.6, 0x7f8c8d, 0, 1.0, 4.0, 'x', 12);
    const ch = B(m, 0.7, 3.0, 0.7, 0x2c3e50, 0.8, 1.8, 3.0); ch.rotation.z = -0.6; return m;
  })();
  models.jet = (() => {
    const m = g();
    B(m, 3.6, 1.4, 9, 0x5d6d7e, 0, 0.9, -1.5); B(m, 3.4, 2.2, 2.6, 0x16a085, 0, 2.3, 2.0);
    B(m, 3.2, 0.7, 0.05, 0x85c1e9, 0, 3.3, 3.31); wheels(m, [-1.7, 1.7], [-5, -3, 2], 0.8, 0.6);
    cyl(m, 1.4, 5, 0xbdc3c7, 0, 4.2, -2.0, 'z', 14); cyl(m, 1.0, 0.3, 0x2c3e50, 0, 4.2, 0.55, 'z', 14);
    B(m, 10, 0.6, 0.4, 0x7f8c8d, 0, 0, 3.6); return m;
  })();
  models.melter = (() => {
    const m = g();
    B(m, 10, 3, 14, 0x8e44ad, 0, 1.6, -3); B(m, 5, 3, 4, 0xecf0f1, 0, 4.6, 2);
    B(m, 4.6, 1, 0.05, 0x85c1e9, 0, 6, 4.01);
    cyl(m, 2, 9, 0xc0392b, -2.6, 7.2, -4.5, 'z', 12); cyl(m, 2, 9, 0xc0392b, 2.6, 7.2, -4.5, 'z', 12);
    B(m, 14, 2.5, 2.5, 0x2c3e50, 0, 0, 5.2); B(m, 14, 0.5, 0.4, 0xe67e22, 0, 2.5, 6.3);
    [-4.5, 4.5].forEach(x => B(m, 1.4, 1.6, 15, 0x222222, x, 0, -3)); return m;
  })();
  models.titan = (() => {
    const m = g();
    [-7, 7].forEach(x => B(m, 3.5, 3.5, 22, 0x222222, x, 0, -4));
    B(m, 12, 6, 18, 0xf1c40f, 0, 3.5, -4); B(m, 8, 5, 7, 0x2c3e50, 0, 9.5, -1);
    B(m, 7.6, 1.6, 0.05, 0x85c1e9, 0, 11.5, 2.51); B(m, 12.4, 0.3, 18.4, 0xf3f7fd, 0, 9.5, -4);
    for (let k = -2; k <= 2; k++) B(m, 3.8, 4, 1.2, 0x7f8c8d, k * 4, 0, 8.5 + Math.abs(k) * -0.8);
    B(m, 20, 1, 1, 0xe67e22, 0, 4, 7.5);
    cyl(m, 0.9, 8, 0x95a5a6, -4, 14, -8, 'y', 8); cyl(m, 0.9, 8, 0x95a5a6, 4, 14, -8, 'y', 8); return m;
  })();
  models.orbital = (() => {
    const m = g();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 5, 200, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 100; m.add(beam);
    const ring = new THREE.Mesh(new THREE.RingGeometry(14.5, 16, 48),
      new THREE.MeshBasicMaterial({ color: 0xff7f27, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; m.add(ring);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(16, 48),
      new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.12, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.15; m.add(glow);
    m.userData.beam = beam; m.userData.ring = ring;
    // little remote control in hand
    B(m, 0.15, 0.08, 0.25, 0x2c3e50, 0.33, 0.95, 0.3);
    return m;
  })();
  Object.keys(models).forEach(k => { models[k].visible = false; root.add(models[k]); });

  // Body radius (collision + where the footprint starts) per tool
  const BODY = { hands: 0.35, shovel: 0.35, wide: 0.35, blower: 0.4, rider: 1.1, truck: 1.4, rotary: 1.8, jet: 2.2, melter: 3.0, titan: 4.0, orbital: 0.35 };
  // Distance from the player to the centre of the clearing footprint (matches where each model's blade is)
  const BLADE = { hands: 0.45, shovel: 1.1, wide: 1.2, blower: 1.6, rider: 1.8, truck: 3.0, rotary: 4.3, jet: 4.8, melter: 7.0, titan: 10, orbital: 0 };

  // ---------- state ----------
  const pos = new THREE.Vector3();
  let heading = Math.PI, speed = 0, walkPhase = 0, zoneIdx = -1, puffT = 0;
  const tmp = { x: 0, z: 0 };

  function tool() { return SNOW.tool(); }
  function mult(stat) { return SNOW.upgradeMult(stat); }

  function equipVisuals() {
    const t = tool();
    Object.keys(models).forEach(k => { models[k].visible = k === t.id; });
    const inside = t.kind === 'vehicle';
    person.visible = !inside;
    person.position.set(0, t.kind === 'ride' ? 0.75 : 0, t.kind === 'ride' ? -0.55 : 0);
    W.setView(t.view);
  }

  function init() {
    pos.set(state.x, 0, state.z);
    heading = state.heading;
    equipVisuals();
    W.setView(tool().view, true);
  }

  function onPuff(x, y, z) {
    const t = tool();
    if (t.id === 'jet' || t.id === 'melter' || t.id === 'orbital') {
      W.spawn(x, y + 0.2, z, (Math.random() - 0.5) * 2, 3 + Math.random() * 3, (Math.random() - 0.5) * 2, 1.2, -1, 0.82); // steam
    } else if (t.id === 'blower' || t.id === 'rotary' || t.id === 'titan') {
      // thrown out to the right of the machine
      const rx = Math.cos(heading), rz = -Math.sin(heading);
      const sp = t.id === 'blower' ? 5 : 10;
      W.spawn(x, y + 0.5, z, rx * sp + (Math.random() - 0.5) * 2, 6 + Math.random() * 5, rz * sp + (Math.random() - 0.5) * 2, 0.9, 16, 1);
    } else {
      W.spawn(x, y + 0.1, z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.6, 18, 1);
    }
  }

  // ---------- per-frame update ----------
  function update(dt, t, input) {
    const tl = tool();
    const mag = Math.min(1, Math.hypot(input.x, input.y));
    let dirX = 0, dirZ = 0;
    if (mag > 0.08) {
      dirX = W.screenRight.x * input.x + W.screenUp.x * input.y;
      dirZ = W.screenRight.z * input.x + W.screenUp.z * input.y;
      const l = Math.hypot(dirX, dirZ); dirX /= l; dirZ /= l;
      // turn toward the input direction (vehicles turn slower)
      const want = Math.atan2(dirX, dirZ);
      let d = want - heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const turn = (tl.kind === 'vehicle' ? 3.2 : 12) * dt;
      heading += Math.max(-turn, Math.min(turn, d));
    }
    const hx = Math.sin(heading), hz = Math.cos(heading);

    // Clear snow in front while trying to move
    const body = BODY[tl.id];
    let slow = 1;
    if (mag > 0.08) {
      const power = tl.power * mult('power') * dt;
      let earned;
      if (tl.kind === 'orbital') {
        earned = SNOW.snow.clearFootprint('circle', pos.x, pos.z, 0, 1, tl.width, tl.width, power, onPuff);
      } else {
        const fd = BLADE[tl.id];
        earned = SNOW.snow.clearFootprint('rect', pos.x + hx * fd, pos.z + hz * fd, hx, hz, tl.width, tl.length, power, onPuff);
      }
      if (earned > 0) SNOW.earn(earned, pos.x + hx * body * 2, pos.z + hz * body * 2);
      slow = 1 / (1 + SNOW.snow.stats.avgDepth / tl.push);
    }
    // facing alignment: vehicles must turn before they drive off
    const align = mag > 0.08 ? Math.max(0, hx * dirX + hz * dirZ) : 0;
    const target = tl.speed * mult('speed') * mag * slow * (tl.kind === 'vehicle' ? align : Math.max(0.3, align));
    speed += (target - speed) * Math.min(1, dt * 8);
    if (speed > 0.01) {
      pos.x += hx * speed * dt;
      pos.z += hz * speed * dt;
      SNOW.terrain.resolve(pos.x, pos.z, Math.min(body, 3), tmp);
      pos.x = tmp.x; pos.z = tmp.z;
    }

    // Stand on whatever snow is under you (mostly bare ground on your own paths)
    const gy = tl.kind === 'vehicle' ? 0 : Math.max(0, SNOW.snow.heightAt(pos.x, pos.z) - 0.25);
    pos.y += (gy - pos.y) * Math.min(1, dt * 10);
    root.position.copy(pos);
    root.rotation.y = heading;

    // Animation
    walkPhase += speed * dt * 5;
    const sw = Math.sin(walkPhase) * Math.min(1, speed * 0.8);
    if (tl.kind === 'ride') { legL.rotation.x = legR.rotation.x = -1.3; }
    else { legL.rotation.x = sw * 0.7; legR.rotation.x = -sw * 0.7; }
    const holding = tl.kind !== 'vehicle' && tl.id !== 'hands' && tl.id !== 'orbital';
    if (holding || tl.kind === 'ride') { armL.rotation.x = armR.rotation.x = -1.0 + Math.sin(walkPhase * 2) * 0.05; }
    else if (tl.id === 'hands' && mag > 0.08) { armL.rotation.x = -1.3 + Math.sin(t * 12) * 0.4; armR.rotation.x = -1.3 - Math.sin(t * 12) * 0.4; }
    else { armL.rotation.x = -sw * 0.6; armR.rotation.x = sw * 0.6; }
    const mdl = models[tl.id];
    if (tl.kind === 'vehicle' || tl.kind === 'ride') mdl.position.y = mag > 0.08 ? Math.sin(t * 30) * 0.03 : 0;
    if (tl.id === 'orbital') {
      mdl.userData.beam.material.opacity = 0.22 + Math.sin(t * 8) * 0.06;
      mdl.userData.ring.rotation.z = t;
    }

    // Persist position
    state.x = pos.x; state.z = pos.z; state.heading = heading;

    // Zone change
    const zi = SNOW.terrain.zoneAt(pos.x, pos.z);
    if (zi !== zoneIdx) { if (zoneIdx !== -1) SNOW.ui.zoneBanner(zi); zoneIdx = zi; }
  }

  SNOW.player = { init, update, equipVisuals, pos, get zone() { return zoneIdx; } };
})();
