// Polish: things that make clearing feel good and the town feel alive. Purely visual (nothing here is saved,
// and nothing changes the economy except the small tip for knocking over a snowman).
//   - snow spraying off the blade, and little piles building up beside your path
//   - townspeople who step out and wave once you've cleared their front path
//   - snowmen built on cleared ground (drive through one for a puff of snow and a tip)
//   - birds that scatter when you come close
//   - cars that drive along roads you've cleared
(function () {
  const C = SNOW.CONFIG, W = SNOW.world, S = SNOW.snow;
  let T = null, HOUSES = null;       // the town is generated at boot, after this file loads
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clearAt = (x, z) => S.heightAt(x, z) < 0.03;
  const dummy = new THREE.Object3D();
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

  // ---------- spray + piles while you clear ----------
  const PILES = 260;
  const pileMat = new THREE.MeshLambertMaterial({ color: 0xf6f9ff, flatShading: true });
  const pileGeo = new THREE.IcosahedronGeometry(1, 0);
  const pileMesh = new THREE.InstancedMesh(pileGeo, pileMat, PILES);
  pileMesh.frustumCulled = false; pileMesh.castShadow = true; pileMesh.receiveShadow = true;
  for (let i = 0; i < PILES; i++) pileMesh.setMatrixAt(i, HIDE);
  W.scene.add(pileMesh);
  const piles = [];                         // {x, z, r, h, y, i}
  let pileNext = 0, pileCheck = 0, lastPX = 0, lastPZ = 0, side = 1;
  function setPile(p) {
    dummy.position.set(p.x, p.y + p.h * 0.25, p.z);
    dummy.rotation.set(0, p.rot, 0);
    dummy.scale.set(p.r, p.h, p.r * 0.85);
    dummy.updateMatrix();
    pileMesh.setMatrixAt(p.i, dummy.matrix);
    pileMesh.instanceMatrix.needsUpdate = true;
  }
  function dropPile(x, z, r) {
    const y = S.heightAt(x, z);
    const p = piles[pileNext] || (piles[pileNext] = { i: pileNext });
    Object.assign(p, { x, z, r, h: r * rnd(0.45, 0.7), y, rot: Math.random() * 6.28, grow: 0 });
    pileNext = (pileNext + 1) % PILES;
    setPile(p);
  }
  let lastDeep = 0, deepT = 0;
  // called by the player after the blade has cleared snow this frame
  function onClear(tl, px, pz, hx, hz, width, fd, depth, earned) {
    if (earned <= 0 || tl.flame || tl.id === 'jet' || tl.id === 'melter') { lastDeep = depth; return; }
    const rx = Math.cos(Math.atan2(hx, hz)), rz = -Math.sin(Math.atan2(hx, hz));
    // spray: snow flicks off the end of the blade, up and to the side (machines that blow have their own plume)
    if (!(tl.id === 'blower' || tl.id === 'rotary' || tl.id === 'titan')) {
      const n = Math.min(4, 1 + Math.floor(depth * width * 2));
      for (let k = 0; k < n; k++) {
        if (Math.random() > 0.55) continue;
        const sgn = tl.kind === 'walk' ? 1 : (Math.random() < 0.5 ? 1 : -1);
        const ex = px + hx * fd + rx * sgn * width * 0.5, ez = pz + hz * fd + rz * sgn * width * 0.5;
        const sp = rnd(2, 4) + width * 0.4;
        W.spawn(ex, S.heightAt(ex, ez) + 0.25, ez, rx * sgn * sp + hx * rnd(0.5, 2), rnd(2.5, 4.5), rz * sgn * sp + hz * rnd(0.5, 2), rnd(0.5, 0.8), 14, 1);
      }
    }
    // piles: every metre or so, a lump of snow lands beside the path
    const step = Math.max(0.9, width * 0.45);
    if (depth > 0.04 && Math.hypot(px - lastPX, pz - lastPZ) > step) {
      lastPX = px; lastPZ = pz;
      side = tl.kind === 'walk' ? 1 : -side;
      const off = width * 0.5 + Math.max(0.35, width * 0.12);
      const x = px + hx * fd * 0.5 + rx * side * off, z = pz + hz * fd * 0.5 + rz * side * off;
      if (!clearAt(x, z) || tl.kind !== 'walk') dropPile(x, z, Math.min(2.2, 0.22 + width * 0.12) * Math.min(1.2, 0.5 + depth));
    }
    // hitting deep snow: a soft thump
    deepT -= 1 / 60;
    if (depth > 0.7 && lastDeep < 0.45 && deepT <= 0) { deepT = 0.6; SNOW.audio.thump && SNOW.audio.thump(); SNOW.feel.shake(0.06); }
    lastDeep = depth;
  }
  function updatePiles() {
    // a few piles a frame: follow the snow surface; gone once the ground under them is cleared
    for (let k = 0; k < 14 && piles.length; k++) {
      pileCheck = (pileCheck + 1) % piles.length;
      const p = piles[pileCheck];
      if (!p || !p.r) continue;
      const y = S.heightAt(p.x, p.z);
      if (y < 0.03 && p.y > 0.05) { // the snow it sat on was cleared: it goes too
        W.spawn(p.x, 0.3, p.z, rnd(-1, 1), 2, rnd(-1, 1), 0.5, 14, 1);
        p.r = 0; pileMesh.setMatrixAt(p.i, HIDE); pileMesh.instanceMatrix.needsUpdate = true; continue;
      }
      if (Math.abs(y - p.y) > 0.05) { p.y = y; setPile(p); }
    }
  }

  // ---------- townspeople waving from their door ----------
  const thanked = new Set(), residents = [];
  const COATS = [0x3fa2ff, 0xff6b6b, 0xa66bff, 0x3ccf5a, 0xffc93c, 0xff9e3c], HATS = [0xffffff, 0x23344d, 0xff6b6b, 0x3fa2ff];
  function doorOf(p) {
    const fx = p.rot ? 1 : 0, fz = p.rot ? 0 : 1, half = (p.rot ? p.w : p.d) / 2;
    return { x: p.x + fx * (half + 1.4), z: p.z + fz * (half + 1.4), fx, fz, half };
  }
  let houseT = 0;
  function updateResidents(dt, t) {
    houseT -= dt;
    if (houseT <= 0 && residents.length < 2) {
      houseT = 1;
      const pp = SNOW.player.pos;
      for (const i of HOUSES) {
        if (thanked.has(i)) continue;
        const h = T.props[i];
        if (Math.abs(h.x - pp.x) > 26 || Math.abs(h.z - pp.z) > 26) continue;
        if (Math.abs(h.x - T.CX) < 12 && Math.abs(h.z - T.CZ) < 20) { thanked.add(i); continue; } // your own house
        const d = doorOf(h);
        if (!clearAt(d.x, d.z) || !clearAt(d.x - d.fz * 0.8, d.z - d.fx * 0.8) || !clearAt(d.x + d.fz * 0.8, d.z + d.fx * 0.8)) continue;
        thanked.add(i);
        const person = SNOW.player.makePerson(COATS[(Math.random() * COATS.length) | 0], HATS[(Math.random() * HATS.length) | 0]);
        const g = new THREE.Group(); g.add(person); W.scene.add(g);
        g.position.set(d.x - d.fx * 1.2, 0, d.z - d.fz * 1.2);
        g.rotation.y = Math.atan2(d.fx, d.fz);
        const arm = person.getObjectByName('armR');
        residents.push({ g, arm, legL: person.getObjectByName('legL'), legR: person.getObjectByName('legR'), d, t: 0 });
        SNOW.ui.sayAt(['Thank you! ❤️', 'You\'re a lifesaver!', 'Wonderful! 👋', 'Now I can get out!'][(Math.random() * 4) | 0], d.x, 2.6, d.z);
        break;
      }
    }
    for (let k = residents.length - 1; k >= 0; k--) {
      const r = residents[k];
      r.t += dt;
      const out = r.t < 1 ? r.t : r.t < 5 ? 1 : Math.max(0, 6 - r.t);    // step out, wave, go back in
      r.g.position.set(r.d.x - r.d.fx * 1.2 * (1 - out) + r.d.fx * 0.4 * out, 0, r.d.z - r.d.fz * 1.2 * (1 - out) + r.d.fz * 0.4 * out);
      r.g.rotation.y = r.t < 5 ? Math.atan2(r.d.fx, r.d.fz) : Math.atan2(-r.d.fx, -r.d.fz);
      const walking = r.t < 1 || r.t > 5;
      if (r.legL) { const sw = walking ? Math.sin(t * 12) * 0.6 : 0; r.legL.rotation.x = sw; r.legR.rotation.x = -sw; }
      if (r.arm) { r.arm.rotation.x = walking ? 0 : -2.6; r.arm.rotation.z = walking ? 0 : Math.sin(t * 10) * 0.5; }
      if (r.t > 6) { W.scene.remove(r.g); residents.splice(k, 1); }
    }
  }

  // ---------- snowmen on cleared ground ----------
  const snowGeo = W.merge([
    { geo: new THREE.IcosahedronGeometry(0.55, 1), m: W.mtx(0, 0.5, 0, 1), c: 0xffffff },
    { geo: new THREE.IcosahedronGeometry(0.4, 1), m: W.mtx(0, 1.2, 0, 1), c: 0xffffff },
    { geo: new THREE.IcosahedronGeometry(0.3, 1), m: W.mtx(0, 1.72, 0, 1), c: 0xffffff },
    { geo: new THREE.ConeGeometry(0.06, 0.32, 6), m: W.mtx(0, 1.72, 0.4, 1, 1, 1, 0, Math.PI / 2), c: 0xff8a2a },
    { geo: new THREE.BoxGeometry(0.07, 0.07, 0.04), m: W.mtx(-0.11, 1.82, 0.27, 1), c: 0x23344d },
    { geo: new THREE.BoxGeometry(0.07, 0.07, 0.04), m: W.mtx(0.11, 1.82, 0.27, 1), c: 0x23344d },
    { geo: new THREE.CylinderGeometry(0.22, 0.22, 0.04, 10), m: W.mtx(0, 1.98, 0, 1), c: 0x23344d },
    { geo: new THREE.CylinderGeometry(0.15, 0.15, 0.28, 10), m: W.mtx(0, 2.12, 0, 1), c: 0x23344d },
    { geo: new THREE.BoxGeometry(0.6, 0.1, 0.1), m: W.mtx(0, 1.5, 0, 1), c: 0xff6b6b }
  ]);
  const snowMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const snowmen = [];
  let snowmanT = 20;
  function updateSnowmen(dt) {
    const pp = SNOW.player.pos, tl = SNOW.tool();
    snowmanT -= dt;
    if (snowmanT <= 0) {
      snowmanT = rnd(25, 45);
      for (let tries = 0; tries < 12 && snowmen.length < 8; tries++) {
        const a = Math.random() * 6.28, d = rnd(7, 16), x = pp.x + Math.cos(a) * d, z = pp.z + Math.sin(a) * d;
        if (!clearAt(x, z) || !clearAt(x + 1, z) || !clearAt(x - 1, z) || !clearAt(x, z + 1) || !clearAt(x, z - 1)) continue;
        const g = T.groundMap[(z | 0) * T.M + (x | 0)];
        if (g === T.GT.ROAD || g === T.GT.LINE) continue;
        const tmp = { x, z }; T.resolve(x, z, 0.8, tmp);
        if (Math.abs(tmp.x - x) + Math.abs(tmp.z - z) > 0.01) continue;
        const m = new THREE.Mesh(snowGeo, snowMat);
        m.position.set(x, 0, z); m.rotation.y = Math.atan2(pp.x - x, pp.z - z); m.scale.setScalar(0.01); m.castShadow = true;
        W.scene.add(m);
        snowmen.push({ m, x, z, t: 0 });
        SNOW.ui.sayAt('⛄', x, 2.6, z);
        break;
      }
    }
    const reach = SNOW.player.BODY[tl.id] + 0.7;
    for (let k = snowmen.length - 1; k >= 0; k--) {
      const s = snowmen[k];
      s.t += dt;
      if (s.t < 0.6) s.m.scale.setScalar(Math.min(1, s.t / 0.5) * (1 + Math.sin(s.t * 12) * 0.08 * (1 - s.t)));
      const d = Math.hypot(s.x - pp.x, s.z - pp.z);
      if (d < reach && s.t > 0.6) {          // knocked over: poof!
        for (let i = 0; i < 26; i++) W.spawn(s.x, rnd(0.3, 2), s.z, rnd(-3, 3), rnd(2, 6), rnd(-3, 3), rnd(0.6, 1), 14, 1);
        SNOW.feel.shake(0.15);
        SNOW.audio.poof && SNOW.audio.poof();
        const zi = T.zoneAt(s.x, s.z);
        SNOW.earn(C.zones[zi].value * 0.4, s.x, s.z);
        SNOW.ui.sayAt('POOF! ⛄', s.x, 2.4, s.z);
        W.scene.remove(s.m); snowmen.splice(k, 1); continue;
      }
      if (d > 90) { W.scene.remove(s.m); snowmen.splice(k, 1); }
    }
  }

  // ---------- birds that scatter ----------
  const NB = 10;
  const birdMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const bodyIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.22, 0.48), birdMat, NB);
  const wingGeo = new THREE.BoxGeometry(0.45, 0.05, 0.22); wingGeo.translate(0.22, 0, 0);
  const wingL = new THREE.InstancedMesh(wingGeo, birdMat, NB), wingR = new THREE.InstancedMesh(wingGeo, birdMat, NB);
  const BIRD_COL = [0x3a4a5e, 0x3a4a5e, 0x5d4a3a, 0xd94848];
  [bodyIM, wingL, wingR].forEach(im => { im.frustumCulled = false; for (let i = 0; i < NB; i++) im.setMatrixAt(i, HIDE); W.scene.add(im); });
  const birds = [];
  let birdT = 12;
  const tmpM = new THREE.Matrix4(), wingM = new THREE.Matrix4();
  function updateBirds(dt, t) {
    const pp = SNOW.player.pos;
    birdT -= dt;
    if (birdT <= 0 && !birds.length) {
      birdT = rnd(20, 40);
      const a = Math.random() * 6.28, d = rnd(12, 20), cx = pp.x + Math.cos(a) * d, cz = pp.z + Math.sin(a) * d;
      const n = 4 + ((Math.random() * 4) | 0);
      for (let i = 0; i < n; i++) {
        const x = cx + rnd(-2, 2), z = cz + rnd(-2, 2), c = BIRD_COL[(Math.random() * BIRD_COL.length) | 0];
        [bodyIM, wingL, wingR].forEach(im => im.setColorAt(i, new THREE.Color(c)));
        birds.push({ i, x, z, y: S.heightAt(x, z), yaw: Math.random() * 6.28, vx: 0, vy: 0, vz: 0, fly: -1, ph: Math.random() * 6 });
      }
      [bodyIM, wingL, wingR].forEach(im => { if (im.instanceColor) im.instanceColor.needsUpdate = true; });
    }
    let scared = false;
    birds.forEach(b => { if (b.fly < 0 && Math.hypot(b.x - pp.x, b.z - pp.z) < 7) scared = true; });
    for (let k = birds.length - 1; k >= 0; k--) {
      const b = birds[k];
      if (scared && b.fly < 0) {
        b.fly = 0;
        const ax = b.x - pp.x, az = b.z - pp.z, l = Math.hypot(ax, az) || 1;
        b.vx = ax / l * rnd(4, 7) + rnd(-1, 1); b.vz = az / l * rnd(4, 7) + rnd(-1, 1); b.vy = rnd(2.5, 4.5);
        b.yaw = Math.atan2(b.vx, b.vz);
        if (k === 0) SNOW.audio.flutter && SNOW.audio.flutter();
      }
      let flap;
      if (b.fly >= 0) {
        b.fly += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        flap = Math.sin(t * 30 + b.ph) * 0.9;
        if (b.fly > 5) { [bodyIM, wingL, wingR].forEach(im => im.setMatrixAt(b.i, HIDE)); birds.splice(k, 1); continue; }
      } else {
        // pecking about: little hops and turns
        b.ph += dt;
        if (Math.random() < dt * 0.6) b.yaw += rnd(-1.5, 1.5);
        flap = 0.1;
        b.y = S.heightAt(b.x, b.z) + Math.max(0, Math.sin(b.ph * 7)) * 0.06;
      }
      dummy.position.set(b.x, b.y + 0.12, b.z); dummy.rotation.set(0, b.yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      tmpM.copy(dummy.matrix);
      bodyIM.setMatrixAt(b.i, tmpM);
      wingM.makeRotationZ(flap).premultiply(new THREE.Matrix4().makeTranslation(0.06, 0.04, 0)); wingL.setMatrixAt(b.i, tmpM.clone().multiply(wingM));
      wingM.makeRotationZ(Math.PI - flap).premultiply(new THREE.Matrix4().makeTranslation(-0.06, 0.04, 0)); wingR.setMatrixAt(b.i, tmpM.clone().multiply(wingM));
    }
    [bodyIM, wingL, wingR].forEach(im => { im.instanceMatrix.needsUpdate = true; });
  }

  // ---------- cars on roads you've cleared ----------
  const CAR_COLS = [0xff6b6b, 0x3fa2ff, 0xffc93c, 0x3ccf5a, 0xffffff, 0xa66bff];
  const carGeos = CAR_COLS.map(c => W.merge([
    W.rbx(1.8, 0.7, 4.0, 0, 0.35, 0, c),
    W.rbx(1.5, 0.62, 2.0, 0, 1.05, -0.25, c),
    W.bx(1.52, 0.42, 1.7, 0, 1.12, -0.25, 0x9fd3ff),
    W.bx(0.5, 0.18, 0.06, -0.55, 0.7, 2.0, 0xfff6c8), W.bx(0.5, 0.18, 0.06, 0.55, 0.7, 2.0, 0xfff6c8),
    W.bx(0.4, 0.16, 0.06, -0.6, 0.7, -2.0, 0xff3b3b), W.bx(0.4, 0.16, 0.06, 0.6, 0.7, -2.0, 0xff3b3b),
    ...[[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]].map(([x, z]) => W.bx(0.3, 0.6, 0.6, x, 0.05, z, 0x222222))
  ]));
  const carMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const cars = [];
  const isRoad = (x, z) => { const g = T.groundMap[(z | 0) * T.M + (x | 0)]; return g === T.GT.ROAD || g === T.GT.LINE; };
  const streetCentre = v => Math.round((v - 484) / 64) * 64 + 484;   // roads run every 64 m, centred on 484 + 64k
  let carT = 4, honkT = 0;
  function updateCars(dt) {
    const pp = SNOW.player.pos;
    carT -= dt; honkT -= dt;
    if (carT <= 0 && cars.length < 3) {
      carT = rnd(5, 9);
      const alongX = Math.random() < 0.5;                     // street running along x (fixed z) or along z
      const c = streetCentre(alongX ? pp.z : pp.x), dir = Math.random() < 0.5 ? 1 : -1;
      const lane = c + (alongX ? dir * 2 : -dir * 2);         // keep to the right
      const p0 = alongX ? pp.x : pp.z;
      const ok = s => { const x = alongX ? s : lane, z = alongX ? lane : s; return isRoad(x, z) && clearAt(x, z) && clearAt(x + (alongX ? 0 : 1), z + (alongX ? 1 : 0)) && clearAt(x - (alongX ? 0 : 1), z - (alongX ? 1 : 0)); };
      if (Math.abs((alongX ? pp.z : pp.x) - c) < 40) {
        // longest cleared stretch of that lane around the player
        let a = p0, b = p0;
        if (ok(p0)) { while (a > p0 - 70 && ok(a - 1)) a--; while (b < p0 + 70 && ok(b + 1)) b++; }
        else { for (let s = 1; s < 30; s++) { if (ok(p0 + s)) { a = b = p0 + s; break; } if (ok(p0 - s)) { a = b = p0 - s; break; } } if (a === p0) b = a - 1; else { while (a > p0 - 70 && ok(a - 1)) a--; while (b < p0 + 70 && ok(b + 1)) b++; } }
        if (b - a >= 18) {
          const from = dir > 0 ? a + 2 : b - 2, to = dir > 0 ? b - 2 : a + 2;
          const m = new THREE.Mesh(carGeos[(Math.random() * carGeos.length) | 0], carMat);
          m.castShadow = true;
          W.scene.add(m);
          cars.push({ m, alongX, lane, s: from, to, dir, v: 0, t: 0 });
        }
      }
    }
    for (let k = cars.length - 1; k >= 0; k--) {
      const c = cars[k];
      c.t += dt;
      const x = c.alongX ? c.s : c.lane, z = c.alongX ? c.lane : c.s;
      // brake for you (and toot)
      const ax = c.alongX ? c.dir : 0, az = c.alongX ? 0 : c.dir;
      const dx = pp.x - x, dz = pp.z - z, ahead = dx * ax + dz * az, sideD = Math.abs(dx * az - dz * ax);
      const blocked = ahead > 0 && ahead < 7 && sideD < 2.6;
      if (blocked && honkT <= 0 && c.v > 2) { honkT = 4; SNOW.audio.honk && SNOW.audio.honk(); }
      const left = (c.to - c.s) * c.dir;
      const want = blocked ? 0 : Math.min(8, Math.max(1.5, left * 0.8));
      c.v += (want - c.v) * Math.min(1, dt * 2.5);
      c.s += c.v * c.dir * dt;
      c.m.position.set(x, 0, z);
      c.m.scale.setScalar(Math.max(0.01, Math.min(1, c.t * 4, left / 1.2 + 0.1)));   // pops in, shrinks away at the end
      c.m.rotation.y = c.alongX ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI);
      if (left <= 0.3 || c.t > 40) { W.scene.remove(c.m); cars.splice(k, 1); }
    }
  }

  function update(dt, t) {
    if (!T) { T = SNOW.terrain; HOUSES = T.props.map((p, i) => i).filter(i => T.props[i].type === 'house'); }
    updatePiles();
    updateResidents(dt, t);
    updateSnowmen(dt);
    updateBirds(dt, t);
    updateCars(dt);
  }

  SNOW.polish = { onClear, update, get counts() { return { piles: piles.filter(p => p.r).length, residents: residents.length, snowmen: snowmen.length, birds: birds.length, cars: cars.length }; },
    debug: { forceSnowman: () => { snowmanT = 0; }, forceBirds: () => { birdT = 0; }, forceCar: () => { carT = 0; } } };
})();
