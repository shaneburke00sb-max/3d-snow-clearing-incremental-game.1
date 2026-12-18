// The character you control: model, equipment models, movement, collision and snow clearing.
(function () {
  const C = SNOW.CONFIG;
  const W = SNOW.world;
  const state = SNOW.state;
  const { mat, box } = W;

  const root = new THREE.Group();     // positioned at the player, rotated to heading
  W.scene.add(root);

  // ---------- character: Kenney Mini Characters (CC0), baked into rigid parts in js/models.js ----------
  const HAT = 0x3fa2ff;
  const charMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const charGeo = {};
  function partGeo(key, name) {
    const id = key + '/' + name;
    if (charGeo[id]) return charGeo[id];
    const m = SNOW.CHARS[key][name], bin = t => { const b = atob(t), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
    const q = new Uint16Array(bin(m.p).buffer), ci = bin(m.c), pos = new Float32Array(m.v * 3), col = new Float32Array(m.v * 3);
    for (let k = 0; k < m.v * 3; k++) pos[k] = (q[k] / 65535 - 0.5) * m.r;
    for (let k = 0; k < m.v; k++) for (let c = 0; c < 3; c++) col[k * 3 + c] = Math.pow(m.pal[ci[k] * 4 + c] / 255, 2.2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin(m.i).buffer), 1)); g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    return (charGeo[id] = g);
  }
  const CHAR_H = 1.8;          // the chunky little characters stand about this tall
  // Builds a character: named pivots legL/legR/armL/armR/head that the walk code swings, plus a beanie in hatColor
  function buildCharacter(key, hatColor) {
    const g = new THREE.Group(), parts = SNOW.CHARS[key];
    let top = 0;
    Object.keys(parts).forEach(n => { const pg = partGeo(key, n); top = Math.max(top, parts[n].pv[1] + pg.boundingBox.max.y); });
    const S = CHAR_H / top, out = {};
    Object.keys(parts).forEach(n => {
      const pv = new THREE.Group(); pv.name = n; pv.position.set(parts[n].pv[0] * S, parts[n].pv[1] * S, parts[n].pv[2] * S);
      const m = new THREE.Mesh(partGeo(key, n), charMat); m.scale.setScalar(S); m.castShadow = true;
      pv.add(m); g.add(pv); out[n] = pv;
    });
    // a woolly beanie with a pom-pom on top of the head (its colour is the unlockable hat)
    const hb = partGeo(key, 'head').boundingBox, hw = (hb.max.x - hb.min.x) * S, hd = (hb.max.z - hb.min.z) * S;
    const hat = new THREE.Group(), hm = mat(hatColor);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), hm);
    dome.scale.set(hw * 0.86, hw * 0.34, hd * 0.86); hat.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 14), mat(0xffffff));
    brim.scale.set(hw * 0.9, hw * 0.08, hd * 0.9); brim.position.y = hw * 0.02; hat.add(brim);
    const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(hw * 0.13, 1), mat(0xffffff));
    pom.position.y = hw * 0.36; hat.add(pom);
    hat.position.set((hb.max.x + hb.min.x) / 2 * S, hb.max.y * S - hw * 0.08, (hb.max.z + hb.min.z) / 2 * S);
    hat.traverse(o => { if (o.isMesh) o.castShadow = true; });
    out.head.add(hat);
    return { g, out, hm };
  }
  const PLAYER_CHAR = 'male-a';
  const pc = buildCharacter(PLAYER_CHAR, HAT);
  const person = pc.g;
  root.add(person);
  const { legL, legR, armL, armR, head } = pc.out;
  const hatMat = pc.hm.clone();
  head.traverse(o => { if (o.isMesh && o.material === pc.hm) o.material = hatMat; });
  function setHat(color) { hatMat.color.setHex(color); }
  const LIMBS = { legL: 1, legR: 1, armL: 1, armR: 1 };
  W.bakeStatic(person, o => LIMBS[o.name] || o === head);
  // Crew members: a different Kenney character each (picked from their coat colour), with their own hat colour
  const CREW_CHARS = Object.keys(SNOW.CHARS).filter(k => k !== PLAYER_CHAR);
  function makePerson(coat, hat) {
    const c = buildCharacter(CREW_CHARS[Math.abs(coat * 7 + hat * 3) % CREW_CHARS.length], hat).g;
    c.position.set(0, 0, 0); c.scale.set(1, 1, 1); c.visible = true;
    W.bakeStatic(c, o => LIMBS[o.name]);    // body, head and hat in one draw call; arms and legs swing
    return c;
  }
  let lastDepth = 0;       // snow depth at the blade last frame (for Rocket Boots)
  let popT = 0;            // squash-and-stretch "pop" when you equip something new
  function pop() { popT = 0.6; }

  // ---------- equipment models (forward = +z) ----------
  // Designed in Blender (tools/blender/machines.py -> machines.blend) and baked into js/machines.js.
  // Each model registers its moving parts in userData:
  //   spin: [{o, axis, rate, when}]  wheels ('move') and augers/drums/fans ('work')
  //   flash: [group]                beacons that blink
  //   exhaust: [{x, y, z, shade}]   points (local) that puff smoke or steam
  //   chute / fire / pilot          blower chute that swings, the flamethrower's jet and pilot light
  function g() { const m = new THREE.Group(); m.userData = { spin: [], flash: [], exhaust: [] }; return m; }
  const models = {};
  const machLit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const machGlow = new THREE.MeshBasicMaterial({ vertexColors: true });
  function machGeo(m) {
    const bin = t => { const b = atob(t), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
    const q = new Uint16Array(bin(m.p).buffer), ci = bin(m.c), pos = new Float32Array(m.v * 3), col = new Float32Array(m.v * 3);
    for (let k = 0; k < m.v * 3; k++) pos[k] = (q[k] / 65535 - 0.5) * m.r;
    for (let k = 0; k < m.v; k++) for (let c = 0; c < 3; c++) col[k * 3 + c] = Math.pow(m.pal[ci[k] * 3 + c] / 255, 2.2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const ib = bin(m.i).buffer;
    geo.setIndex(new THREE.BufferAttribute(m.w === 32 ? new Uint32Array(ib) : new Uint16Array(ib), 1));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    return geo;
  }
  // Builds a model with moving parts from its baked parts (machines, and the event yeti in SNOW.RIGS)
  function buildMachine(id, def) {
    const d = def || SNOW.MACHINES[id], m = g(), ud = m.userData, pivots = ud.pivots = {};
    d.parts.forEach(pt => {
      const mesh = new THREE.Mesh(machGeo(pt), pt.g ? machGlow : machLit);
      if (!pt.g) mesh.castShadow = true;
      if (pt.role === 'static') { m.add(mesh); return; }
      let pv = pivots[pt.n];
      if (!pv) {
        pv = pivots[pt.n] = new THREE.Group(); pv.position.fromArray(pt.pv); m.add(pv);
        if (pt.role === 'spin') ud.spin.push({ o: pv, axis: pt.axis, rate: pt.rate, when: pt.when });
        else if (pt.role === 'flash') ud.flash.push(pv);
        else if (pt.role !== 'pivot') ud[pt.role] = pv;                // chute, pilot (pivots: ud.pivots[name])
      }
      pv.add(mesh);
    });
    (d.exhaust || []).forEach(e => ud.exhaust.push({ x: e[0], y: e[1], z: e[2], shade: e[3] }));
    if (d.fire) {
      // the jet of fire: two glowing cones from the nozzle out over the snow (shown while working)
      const fire = new THREE.Group(); fire.position.set(d.fire[0], d.fire[1], d.fire[2]); fire.rotation.x = d.fire[3]; m.add(fire);
      const fm = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const outer = new THREE.Mesh(new THREE.ConeGeometry(7, 24, 18, 1, true), fm(0xff5a1a, 0.42));
      outer.rotation.x = -Math.PI / 2; outer.position.z = 12; fire.add(outer);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(3.2, 20, 14, 1, true), fm(0xffe27a, 0.55));
      inner.rotation.x = -Math.PI / 2; inner.position.z = 10; fire.add(inner);
      fire.visible = false;
      ud.fire = fire;
    }
    return m;
  }
  models.hands = g();
  Object.keys(SNOW.MACHINES).forEach(id => { models[id] = buildMachine(id); });
  Object.keys(models).forEach(k => { models[k].visible = false; root.add(models[k]); });

  // Body radius (collision + where the footprint starts) per tool
  const BODY = { hands: 0.35, shovel: 0.35, wide: 0.35, sled: 0.4, blower: 0.4, atv: 1.0, rider: 1.1, pickup: 1.3, truck: 1.4, loader: 1.6, rotary: 1.8, snowcat: 2.0, jet: 2.2, melter: 3.0, titan: 4.0, flame: 4.0 };
  // Distance from the player to the centre of the clearing footprint (matches where each model's blade is)
  const BLADE = { hands: 0.45, shovel: 1.1, wide: 1.2, sled: 1.35, blower: 1.6, atv: 1.9, rider: 1.8, pickup: 2.9, truck: 3.0, loader: 4.2, rotary: 4.3, snowcat: 4.6, jet: 4.8, melter: 7.0, titan: 10, flame: 20 };

  // ---------- state ----------
  const pos = new THREE.Vector3();
  let heading = Math.PI, speed = 0, walkPhase = 0, zoneIdx = -1, puffT = 0;
  const tmp = { x: 0, z: 0 };

  function tool() { return SNOW.tool(); }

  function equipVisuals() {
    const t = tool();
    Object.keys(models).forEach(k => { models[k].visible = k === t.id; });
    const inside = t.kind === 'vehicle';
    person.visible = !inside;
    person.position.set(0, t.kind === 'ride' ? 0.75 : 0, t.kind === 'ride' ? -0.55 : 0);
    // Width upgrades make machines a little wider (walking tools stay as they are)
    const wm = SNOW.toolStats().width / t.width;
    models[t.id].scale.x = t.kind === 'walk' ? 1 : 1 + (wm - 1) * 0.5;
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
    if (t.flame) {                                                       // burst of steam and embers
      W.spawn(x, y + 0.2, z, (Math.random() - 0.5) * 2, 3 + Math.random() * 3, (Math.random() - 0.5) * 2, 1.2, -1, 0.82);
      if (Math.random() < 0.5) W.spawnColor(x, y + 0.3, z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.6, -2, 1, 0.45 + Math.random() * 0.4, 0.1);
    } else if (t.id === 'jet' || t.id === 'melter') {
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
  let workLoad = 0;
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
      const st = SNOW.toolStats();
      // Rocket Boots: you move 2.5× faster and ignore deep-snow slow-down, so the blade digs harder to match;
      // otherwise each patch would get less time under the blade and be left half-cleared
      const boost = SNOW.gadgets.noSlow() ? SNOW.gadgets.speedMult() * (1 + lastDepth / tl.push) : 1;
      const mm = SNOW.finance.machineMult();
      const power = st.power * dt * boost * mm * (SNOW.facilities.has('saltbarn') ? 1.1 : 1) * (1 + 0.08 * SNOW.research.level('blades'));
      let earned;
      const fd = BLADE[tl.id];
      earned = SNOW.snow.clearFootprint('rect', pos.x + hx * fd, pos.z + hz * fd, hx, hz, st.width, tl.length, power, onPuff);
      if (earned > 0) { SNOW.earn(earned, pos.x + hx * Math.min(fd, body * 2), pos.z + hz * Math.min(fd, body * 2)); SNOW.audio.clearing(tl.flame ? 'flame' : tl.kind, earned, SNOW.snow.stats.avgDepth); }
      SNOW.polish.onClear(tl, pos.x, pos.z, hx, hz, st.width, fd, SNOW.snow.stats.avgDepth, earned);
      workLoad = earned > 0 ? 1 : 0.4;
      SNOW.finance.onDrive(dt, earned > 0);
      lastDepth = SNOW.snow.stats.avgDepth;
      slow = SNOW.gadgets.noSlow() ? 1 : 1 / (1 + lastDepth / tl.push);
    }
    // facing alignment: vehicles must turn before they drive off
    const align = mag > 0.08 ? Math.max(0, hx * dirX + hz * dirZ) : 0;
    const target = SNOW.toolStats().speed * SNOW.gadgets.speedMult() * SNOW.legacy.speedMult() * SNOW.finance.machineMult() * mag * slow * (tl.kind === 'vehicle' ? align : Math.max(0.3, align));
    speed += (target - speed) * Math.min(1, dt * 8);
    if (mag <= 0.08) workLoad = 0;
    SNOW.audio.engine(tl.flame ? 'flame' : tl.kind, Math.min(1, speed / Math.max(0.1, SNOW.toolStats().speed)) * 0.6 + workLoad * 0.4);
    if (speed > 0.01) {
      pos.x += hx * speed * dt;
      pos.z += hz * speed * dt;
      const ox = pos.x - hx * speed * dt, oz = pos.z - hz * speed * dt, br = Math.min(body, 3);
      SNOW.terrain.resolve(pos.x, pos.z, br, tmp);
      // districts without a contract: slide along the barrier, never through it
      const P = SNOW.permits;
      if (P.blocked(tmp.x, tmp.z, br)) {
        if (!P.blocked(tmp.x, oz, br)) tmp.z = oz;
        else if (!P.blocked(ox, tmp.z, br)) tmp.x = ox;
        else { tmp.x = ox; tmp.z = oz; }
        P.bump(tmp.x, tmp.z, br);
      }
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
    const holding = tl.kind !== 'vehicle' && tl.id !== 'hands';
    if (holding || tl.kind === 'ride') { armL.rotation.x = armR.rotation.x = -1.0 + Math.sin(walkPhase * 2) * 0.05; }
    else if (tl.id === 'hands' && mag > 0.08) { armL.rotation.x = -1.3 + Math.sin(t * 12) * 0.4; armR.rotation.x = -1.3 - Math.sin(t * 12) * 0.4; }
    else { armL.rotation.x = -sw * 0.6; armR.rotation.x = sw * 0.6; }
    // Squash and stretch: a little bounce in every step, a springy pop when equipping
    const bounce = tl.kind === 'walk' ? Math.abs(Math.sin(walkPhase)) * Math.min(1, speed * 0.6) : 0;
    let sq = 1 + bounce * 0.07 - (mag > 0.08 && speed < 0.3 ? 0.04 * Math.abs(Math.sin(t * 10)) : 0);
    person.position.y = (tl.kind === 'ride' ? 0.75 : 0) + bounce * 0.1;
    head.rotation.z = Math.sin(walkPhase) * 0.08 * Math.min(1, speed);
    let rs = 1;
    if (popT > 0) {
      popT = Math.max(0, popT - dt);
      const k = popT / 0.6;
      rs = 1 + Math.sin((1 - k) * Math.PI * 3) * 0.18 * k;
    }
    person.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    root.scale.set(rs, 2 - rs, rs);
    const mdl = models[tl.id];
    if (tl.kind === 'vehicle' || tl.kind === 'ride') {
      // engine rumble while working, a little squash over bumps
      mdl.position.y = mag > 0.08 ? Math.abs(Math.sin(t * 22)) * 0.06 : Math.sin(t * 40) * 0.008;
      mdl.scale.y = 1 + (mag > 0.08 ? Math.sin(t * 22) * 0.015 : 0);
    }
    if (tl.flame) {
      // the fire jet flickers while you drive; the pilot light glows when idle
      const fire = mdl.userData.fire, on = mag > 0.08;
      fire.visible = on;
      if (on) {
        const f = 0.9 + Math.sin(t * 31) * 0.06 + Math.random() * 0.06;
        fire.scale.set(f, f, 0.95 + Math.sin(t * 23) * 0.05);
        const wm = SNOW.toolStats().width / tl.width, d0 = BLADE.flame - tl.length / 2;
        for (let k = 0; k < 4; k++) {
          const d = d0 + Math.random() * tl.length, sx = (Math.random() - 0.5) * tl.width * wm * (d - d0 + 4) / (tl.length + 4);
          const fx = pos.x + hx * d + Math.cos(heading) * sx, fz = pos.z + hz * d - Math.sin(heading) * sx;
          W.spawnColor(fx, 0.6 + Math.random() * 1.5, fz, hx * 4, 2 + Math.random() * 3, hz * 4, 0.7, -3, 1, 0.35 + Math.random() * 0.5, 0.05);
        }
      }
      mdl.userData.pilot.visible = !on;
    }
    // Moving parts: wheels turn with speed, augers/drums/fans spin while working, beacons blink
    const ud = mdl.userData, working = mag > 0.08;
    for (let i = 0; i < ud.spin.length; i++) {
      const sp = ud.spin[i];
      const rate = sp.when === 'move' ? speed * sp.rate : (working ? sp.rate : sp.rate * 0.15);
      sp.o.rotation[sp.axis] += rate * dt;
    }
    for (let i = 0; i < ud.flash.length; i++) ud.flash[i].visible = Math.sin(t * 9 + i * Math.PI) > -0.3;
    if (ud.chute) ud.chute.rotation.y = Math.sin(t * 0.7) * 0.35;
    // Exhaust smoke / steam (more when working)
    puffT -= dt;
    if (ud.exhaust.length && puffT <= 0) {
      puffT = working ? 0.06 : 0.22;
      const ch = Math.cos(heading), sh = Math.sin(heading);
      for (let i = 0; i < ud.exhaust.length; i++) {
        const e = ud.exhaust[i];
        const wx = pos.x + e.x * ch + e.z * sh, wz = pos.z - e.x * sh + e.z * ch;
        W.spawn(wx, pos.y + e.y + mdl.position.y, wz, (Math.random() - 0.5) * 0.6, 1.6 + Math.random(), (Math.random() - 0.5) * 0.6, 1.4, -0.4, e.shade);
      }
    }

    // Persist position
    state.x = pos.x; state.z = pos.z; state.heading = heading;

    // Zone change
    const zi = SNOW.terrain.zoneAt(pos.x, pos.z);
    if (zi !== zoneIdx) { if (zoneIdx !== -1) SNOW.ui.zoneBanner(zi); zoneIdx = zi; }
  }

  // Copy of an equipment model for a worker, merged into a single mesh (one draw call; its parts don't move)
  const mergedCache = {};
  const workerMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  function cloneModel(id) {
    if (!mergedCache[id]) {
      const m = models[id];
      const sx = m.scale.x; m.scale.x = 1;
      m.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(m.matrixWorld).invert();
      const parts = [];
      m.traverse(o => {
        if (!o.isMesh || o.material.transparent) return;
        parts.push({ geo: o.geometry, m: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), c: o.material.vertexColors ? null : o.material.color.getHex() });
      });
      m.scale.x = sx;
      mergedCache[id] = W.merge(parts);
    }
    return new THREE.Mesh(mergedCache[id], workerMat);
  }
  SNOW.player = { init, update, equipVisuals, pop, setHat, pos, makePerson, cloneModel, buildRig: d => buildMachine(null, d), models, BODY, BLADE, get zone() { return zoneIdx; }, get heading() { return heading; } };
})();
