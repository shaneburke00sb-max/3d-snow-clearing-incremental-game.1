// Hired workers: little helpers who clear snow near you while the game is open.
// Each one picks a snowy spot within C.workerRange of you, walks or drives there clearing as it goes,
// then picks another. They earn money for you. Nothing happens while the game is closed.
(function () {
  const C = SNOW.CONFIG;
  const W = SNOW.world;
  const state = SNOW.state;
  const S = SNOW.snow;

  // Coat / hat colours so the helpers are easy to tell apart from you (red coat, blue hat)
  const LOOKS = {
    kid:     [[0x3fd06a, 0xff9e3c], [0xffb13c, 0x9b6bff], [0x4fc3ff, 0xff6b9e]],
    teen:    [[0x9b6bff, 0x3fd06a], [0xff6b9e, 0x4fc3ff], [0x2ec4b6, 0xffd23c]],
    driver:  [[0xff9e3c, 0xffffff], [0xffd23c, 0xff5a4e], [0x4fc3ff, 0xffffff]],
    jetcrew: [[0xffffff, 0xff5a4e], [0xffffff, 0x3fa2ff], [0xffffff, 0x3fd06a]]
  };
  const list = [];           // active worker objects
  const tmp = { x: 0, z: 0 };

  function kindOf(w) { return C.tools.find(t => t.id === w.tool); }

  function spawn(def, index) {
    const tool = kindOf(def);
    const root = new THREE.Group();
    const look = LOOKS[def.id] ? LOOKS[def.id][index % 3] : [0x3fd06a, 0xff9e3c];
    let person = null;
    const model = SNOW.player.cloneModel(tool.id);
    root.add(model);
    if (tool.kind !== 'vehicle') {
      person = SNOW.player.makePerson(look[0], look[1]);
      person.scale.setScalar(def.id === 'kid' ? 0.82 : 0.95); // kids are a bit smaller
      if (tool.kind === 'ride') person.position.set(0, 0.75, -0.55);
      root.add(person);
    } else {
      // tint the cab/body accents? keep the machine's own colours; add a coloured roof flag so it reads as a helper
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.05), W.mat(look[0]));
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.6, 0.06), W.mat(0xffffff));
      const top = tool.id === 'truck' ? 3.6 : 4.4;
      pole.position.set(-0.9, top, -0.6); flag.position.set(-0.6, top + 0.6, -0.6);
      root.add(pole, flag);
    }
    root.traverse(o => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = true; });
    // start near the player, behind them
    const p = SNOW.player.pos, a = Math.random() * Math.PI * 2;
    const wk = {
      def, tool, root, person, model,
      legL: person && person.getObjectByName('legL'), legR: person && person.getObjectByName('legR'),
      armL: person && person.getObjectByName('armL'), armR: person && person.getObjectByName('armR'),
      x: p.x + Math.cos(a) * 4, z: p.z + Math.sin(a) * 4, y: 0, heading: Math.random() * 6.28, speed: 0, phase: Math.random() * 6,
      tx: 0, tz: 0, hasTarget: false, side: Math.random() < 0.5 ? 1 : -1, retarget: 0, lastX: 0, lastZ: 0, stuckT: 0, earned: 0, popT: Math.random() * 2
    };
    SNOW.terrain.resolve(wk.x, wk.z, Math.min(SNOW.player.BODY[tool.id], 3), tmp);
    wk.x = tmp.x; wk.z = tmp.z;
    W.scene.add(root);
    list.push(wk);
  }

  // Create/remove worker objects to match state.workers (called after load and after hiring)
  function sync() {
    C.workers.forEach(def => {
      const want = state.workers[def.id] | 0;
      let have = list.filter(w => w.def === def);
      while (have.length < want) { spawn(def, have.length); have = list.filter(w => w.def === def); }
      while (have.length > want) {
        const w = have.pop();
        W.scene.remove(w.root);
        list.splice(list.indexOf(w), 1);
      }
    });
  }

  function snowAt(x, z) {
    const tx = Math.floor(x / C.tile), tz = Math.floor(z / C.tile);
    if (tx < 0 || tz < 0 || tx >= S.G || tz >= S.G) return 0;
    return S.depth[tz * S.G + tx];
  }

  // Pick the nearest snowy spot (from random samples) near the player, away from other workers' targets
  function pickTarget(wk, arrived) {
    const p = SNOW.player.pos, R = C.workerRange;
    // Tidy sweeping: after reaching a spot, keep going straight while there's snow ahead,
    // otherwise step sideways / turn around, like mowing a lawn in rows.
    if (arrived && !wk.idle) {
      const h = wk.heading, step = 6;
      const dirs = [h, h + Math.PI / 2 * wk.side, h - Math.PI / 2 * wk.side, h + Math.PI];
      for (let k = 0; k < dirs.length; k++) {
        const dist = k === 0 ? step : k < 3 ? Math.max(1.2, wk.tool.width * 1.1) : step;
        const x = wk.x + Math.sin(dirs[k]) * dist, z = wk.z + Math.cos(dirs[k]) * dist;
        if ((x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) > R * R) continue;
        if (!snowAt(x, z) && !(k === 0 && snowAt(wk.x + Math.sin(h) * 2, wk.z + Math.cos(h) * 2))) continue;
        if (k === 1 || k === 2) wk.side = -wk.side; // alternate turn direction for the next row
        wk.tx = x; wk.tz = z; wk.hasTarget = true; wk.retarget = 6;
        return;
      }
    }
    let best = -1, bx = 0, bz = 0;
    for (let i = 0; i < 40; i++) {
      // half the samples around the worker itself (keeps it working a patch), half anywhere near the player
      const near = i < 20;
      const cx = near ? wk.x : p.x, cz = near ? wk.z : p.z, r = near ? 8 : R;
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
      const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if ((x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) > R * R) continue;
      if (!snowAt(x, z)) continue;
      let score = Math.hypot(x - wk.x, z - wk.z);
      for (let j = 0; j < list.length; j++) {
        const o = list[j];
        if (o !== wk && o.hasTarget && Math.abs(o.tx - x) < 5 && Math.abs(o.tz - z) < 5) score += 15;
      }
      if (best < 0 || score < best) { best = score; bx = x; bz = z; }
    }
    if (best >= 0) { wk.tx = bx; wk.tz = bz; wk.hasTarget = true; wk.idle = false; }
    else {
      // nothing left nearby: hang around the player
      const a = Math.random() * Math.PI * 2;
      wk.tx = p.x + Math.cos(a) * 5; wk.tz = p.z + Math.sin(a) * 5; wk.hasTarget = true; wk.idle = true;
    }
    wk.retarget = 6 + Math.random() * 3;
  }

  function puff(x, y, z) {
    if (Math.random() < 0.4) W.spawn(x, y + 0.1, z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.6, 18, 1);
  }

  function update(dt, t) {
    if (!list.length) return;
    const p = SNOW.player.pos;
    for (let i = 0; i < list.length; i++) {
      const wk = list[i], tl = wk.tool;
      const far = Math.hypot(wk.x - p.x, wk.z - p.z);
      if (far > 90) { // you drove off: they catch up (appear near you)
        const a = SNOW.player.heading + Math.PI + (Math.random() - 0.5);
        wk.x = p.x + Math.sin(a) * 10; wk.z = p.z + Math.cos(a) * 10; wk.hasTarget = false;
      }
      wk.retarget -= dt;
      const arrived = wk.hasTarget && Math.hypot(wk.tx - wk.x, wk.tz - wk.z) < 0.8;
      if (!wk.hasTarget || wk.retarget <= 0 || arrived || (wk.idle && Math.random() < dt)) pickTarget(wk, arrived);
      // turn toward the target
      const want = Math.atan2(wk.tx - wk.x, wk.tz - wk.z);
      let d = want - wk.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      wk.heading += Math.max(-1, Math.min(1, d)) * Math.min(1, dt * (tl.kind === 'vehicle' ? 2.5 : 8));
      const hx = Math.sin(wk.heading), hz = Math.cos(wk.heading);
      // clear in front, like the player does (base machine stats, no upgrades)
      let slow = 1;
      const fd = SNOW.player.BLADE[tl.id];
      const earned = S.clearFootprint('rect', wk.x + hx * fd, wk.z + hz * fd, hx, hz, tl.width, tl.length, tl.power * dt, puff);
      if (earned > 0) { SNOW.earnQuiet(earned); wk.earned += earned; }
      slow = 1 / (1 + S.stats.avgDepth / tl.push);
      const align = Math.max(0, hx * Math.sin(want) + hz * Math.cos(want));
      const catchUp = far > C.workerRange + 6 ? 1.8 : 1;
      const target = (wk.idle ? 0.5 : 1) * tl.speed * slow * catchUp * (tl.kind === 'vehicle' ? align : Math.max(0.3, align));
      wk.speed += (target - wk.speed) * Math.min(1, dt * 6);
      wk.x += hx * wk.speed * dt; wk.z += hz * wk.speed * dt;
      SNOW.terrain.resolve(wk.x, wk.z, Math.min(SNOW.player.BODY[tl.id], 3), tmp);
      wk.x = tmp.x; wk.z = tmp.z;
      // stuck against a building? pick somewhere else
      wk.stuckT += dt;
      if (wk.stuckT > 1.5) {
        if (Math.hypot(wk.x - wk.lastX, wk.z - wk.lastZ) < 0.4) wk.hasTarget = false;
        wk.lastX = wk.x; wk.lastZ = wk.z; wk.stuckT = 0;
      }
      const gy = tl.kind === 'vehicle' ? 0 : Math.max(0, S.heightAt(wk.x, wk.z) - 0.25);
      wk.y += (gy - wk.y) * Math.min(1, dt * 10);
      wk.root.position.set(wk.x, wk.y, wk.z);
      wk.root.rotation.y = wk.heading;
      // animation
      wk.phase += wk.speed * dt * 5;
      if (wk.person) {
        const sw = Math.sin(wk.phase) * Math.min(1, wk.speed);
        if (tl.kind === 'ride') { wk.legL.rotation.x = wk.legR.rotation.x = -1.3; }
        else { wk.legL.rotation.x = sw * 0.7; wk.legR.rotation.x = -sw * 0.7; }
        wk.armL.rotation.x = wk.armR.rotation.x = -1.0;
        const b = Math.abs(Math.sin(wk.phase)) * Math.min(1, wk.speed * 0.6);
        wk.person.position.y = (tl.kind === 'ride' ? 0.75 : 0) + b * 0.1;
      } else {
        wk.model.position.y = wk.speed > 0.2 ? Math.abs(Math.sin(t * 22 + i)) * 0.05 : 0;
      }
      // a little "+$" above each worker every couple of seconds
      wk.popT -= dt;
      if (wk.popT <= 0) {
        wk.popT = 2.2;
        if (wk.earned > 0) { SNOW.ui.popAt(wk.earned, wk.x, wk.y + (tl.kind === 'vehicle' ? 4 : 2.4), wk.z); wk.earned = 0; }
      }
    }
  }

  SNOW.workers = { sync, update, get list() { return list; } };
})();
