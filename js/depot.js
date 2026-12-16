// Your business: the Snow Day Co. depot. Machines and workers can only be bought while standing in its lot.
(function () {
  const C = SNOW.CONFIG;
  let D = null, here = false, guiding = false, visited = false;
  let coin = null, arrow = null;
  // shop truck: off → coming → parked → leaving → off
  let truck = null, tState = 'off';
  const tPos = new THREE.Vector3(), tFrom = new THREE.Vector3(), tTo = new THREE.Vector3();
  let tProg = 0, tLen = 1;
  const scr = { x: 0, y: 0 }, v3 = new THREE.Vector3();

  function signTexture(small) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 96;
    const g = cv.getContext('2d');
    const draw = () => {
      g.fillStyle = '#ff5a4a'; g.fillRect(0, 0, 512, 96);
      g.fillStyle = '#fff'; g.font = '600 58px Fredoka, Arial Rounded MT Bold, Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(small ? 'SNOW DAY CO.' : '❄ SNOW DAY CO. ❄', 256, 52);
    };
    draw();
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    // redraw once the bundled font is ready
    if (document.fonts && document.fonts.load) document.fonts.load('600 58px Fredoka').then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
    return t;
  }

  function build() {
    const W = SNOW.world, b = D.bld, rbx = W.rbx, bx = W.bx, mtx = W.mtx;
    // modelled with its front at local -z, then turned round so the front faces the camera (+z)
    const w = b.w, d = b.d, h = 7, F = -d / 2;
    const SNOWC = 0xf3f7fd, WALL = 0x4a9cf0, TRIM = 0xffffff, DOOR = 0xffb43a, DARK = 0x2a3a52;
    const parts = [
      rbx(w, h, d, 0, 0, 0, WALL),
      rbx(w + 0.6, 0.5, d + 0.6, 0, h - 0.1, 0, TRIM),           // roof trim
      rbx(w + 0.4, 0.5, d + 0.4, 0, h + 0.35, 0, SNOWC),         // snow on the roof
      rbx(w + 0.3, 0.6, d + 0.3, 0, 0, 0, 0x3577c4),             // base band
      // sign board on the roof edge
      rbx(19, 3.6, 0.6, 0, h + 0.6, F + 0.6, TRIM),
      bx(0.3, 1.2, 0.3, -8, h + 0.3, F + 1.2, DARK), bx(0.3, 1.2, 0.3, 8, h + 0.3, F + 1.2, DARK),
      // roof vents
      rbx(2.2, 1.4, 2.2, -10, h + 0.5, 3, 0xd7dfea), rbx(2.4, 0.3, 2.4, -10, h + 1.9, 3, SNOWC),
      rbx(1.6, 1.0, 1.6, 6, h + 0.5, 4, 0xd7dfea)
    ];
    // three big garage doors with stripes, and lamps above them
    [-11, -4, 3].forEach(x => {
      parts.push(rbx(5.4, 5.2, 0.3, x, 0, F - 0.05, TRIM));
      parts.push(bx(4.8, 4.8, 0.2, x, 0, F - 0.15, DOOR));
      for (let k = 1; k < 5; k++) parts.push(bx(4.8, 0.12, 0.22, x, k * 0.96, F - 0.17, 0xe0902a));
      parts.push(rbx(0.9, 0.4, 0.7, x, 5.6, F - 0.4, DARK), bx(0.7, 0.08, 0.5, x, 5.55, F - 0.5, 0xfff1a8));
    });
    // office: glass door + windows, with an awning
    parts.push(rbx(3.2, 3.6, 0.3, 10.5, 0, F - 0.05, TRIM), bx(2.6, 3.2, 0.2, 10.5, 0, F - 0.15, 0x9fdcff));
    parts.push(bx(0.15, 3.2, 0.24, 10.5, 0, F - 0.17, TRIM));
    parts.push(bx(3.2, 2.2, 0.2, 10.5, 4.0, F - 0.15, 0x9fdcff), rbx(4.6, 0.35, 1.8, 10.5, 3.7, F - 0.9, 0xff5a4a));
    parts.push(rbx(4.8, 0.2, 2.0, 10.5, 4.05, F - 0.9, SNOWC));
    // flagpole + flag at the front corner of the lot, a few traffic cones and a stack of salt bags
    const L = D.lot, fx = -(L.x0 + 2 - b.x), fz = -(L.z0 + 2 - b.z);
    parts.push(bx(0.25, 10, 0.25, fx, 0, fz, 0xdfe6ee), bx(2.6, 1.6, 0.08, fx + 1.4, 8.2, fz, 0x4a9cf0), bx(0.5, 0.5, 0.1, fx + 1.4, 8.75, fz + 0.06, TRIM));
    [[-15, F - 2], [-14, F - 2.6], [15, F - 2.2]].forEach(([x, z]) => {
      parts.push({ geo: new THREE.ConeGeometry(0.35, 0.9, 6), m: mtx(x, 0.45, z, 1), c: 0xff7a2a });
      parts.push(bx(0.7, 0.1, 0.7, x, 0, z, 0xff7a2a));
    });
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2 - (i > 1 ? 1 : 0); j++) parts.push(rbx(1.2, 0.5, 0.8, 14 + j * 1.25 - (i > 1 ? -0.6 : 0), i * 0.5, 5.5, i % 2 ? 0xe9e2d0 : 0xd8cfb8));

    const geo = W.merge(parts);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    // sign face (a texture, so it's a separate mesh)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(18, 3), new THREE.MeshBasicMaterial({ map: signTexture() }));
    sign.position.set(0, h + 2.4, F + 0.28);
    sign.rotation.y = Math.PI;
    const grp = new THREE.Group();
    grp.add(mesh, sign);
    grp.position.set(b.x, 0, b.z);
    grp.rotation.y = Math.PI;
    W.scene.add(grp);
    // big spinning gold coin over the lot: "you can shop here"
    coin = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.45, 20), new THREE.MeshLambertMaterial({ color: 0xffc83a, emissive: 0x6a4a00 }));
    face.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.18, 6, 20), new THREE.MeshLambertMaterial({ color: 0xe9a21a }));
    coin.add(face, rim);
    coin.position.set(D.door.x, 4, (L.z0 + L.z1) / 2);
    W.scene.add(coin);
  }

  // The shop truck: a blue box truck with the company sign on both sides and an orange beacon
  function buildTruck() {
    const W = SNOW.world, rbx = W.rbx, bx = W.bx, mtx = W.mtx;
    const parts = [
      rbx(2.6, 3.0, 5.0, 0, 0.7, -0.9, 0x4a9cf0),               // box body (rear)
      rbx(2.7, 0.25, 5.1, 0, 3.7, -0.9, 0xf3f7fd),              // snow on the roof
      rbx(2.5, 2.2, 1.9, 0, 0.7, 2.6, 0xffffff),                // cab
      bx(2.2, 0.9, 0.08, 0, 1.9, 3.56, 0x9fdcff),               // windscreen
      bx(0.08, 0.8, 1.2, 1.26, 1.9, 2.7, 0x9fdcff), bx(0.08, 0.8, 1.2, -1.26, 1.9, 2.7, 0x9fdcff),
      rbx(2.6, 0.5, 0.3, 0, 0.6, 3.6, 0x3d4a5e),                // bumper
      bx(0.5, 0.25, 0.08, 0.8, 1.1, 3.62, 0xfff1a8), bx(0.5, 0.25, 0.08, -0.8, 1.1, 3.62, 0xfff1a8),
      rbx(0.5, 0.35, 0.5, 0, 2.9, 2.6, 0xff8a2a),               // beacon
      rbx(2.8, 0.4, 7.2, 0, 0.45, 0, 0x3577c4)                   // chassis skirt
    ];
    [[1.2, 2.4], [-1.2, 2.4], [1.2, -2.3], [-1.2, -2.3]].forEach(([x, z]) => {
      parts.push({ geo: new THREE.CylinderGeometry(0.55, 0.55, 0.4, 10), m: mtx(x, 0.55, z, 1, 1, 1, 0, 0, Math.PI / 2), c: 0x2a2f3a });
    });
    const g = new THREE.Group();
    const m = new THREE.Mesh(W.merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.castShadow = true;
    g.add(m);
    const tex = signTexture(true), sm = new THREE.MeshBasicMaterial({ map: tex });
    [1, -1].forEach(s => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.85), sm);
      p.position.set(s * 1.32, 2.6, -0.9); p.rotation.y = s * Math.PI / 2;
      g.add(p);
    });
    g.visible = false;
    W.scene.add(g);
    return g;
  }
  // Fee: a small share of the next machine's price (or the cheapest worker once you own every machine)
  function truckFee() {
    const st = SNOW.state, T = C.truckCall;
    const tool = C.tools.find(t => !st.owned[t.id]);
    let base = tool ? tool.price : Infinity;
    if (!tool) C.workers.forEach(w => { if ((st.workers[w.id] | 0) < w.max) base = Math.min(base, SNOW.workerCost(w)); });
    if (!isFinite(base)) return null; // nothing left to buy
    return Math.max(T.min, Math.round(base * T.frac));
  }
  function callTruck() {
    const fee = truckFee(), st = SNOW.state;
    if (fee == null || tState !== 'off' || inLot(st.x, st.z) || st.money < fee) return false;
    st.money -= fee;
    SNOW.ui.updateMoney(true);
    guiding = false;
    // park beside you (to your right on screen), arriving from the depot's direction
    const W = SNOW.world, r = W.screenRight, u = W.screenUp;
    // first clear spot around you (right, left, below, above on screen, near then farther), never inside a building
    const out = { x: 0, z: 0 };
    let best = null;
    for (const dist of [5, 7, 9]) {
      for (const [a, b] of [[1, 0], [-1, 0], [0, -1], [0, 1], [0.7, -0.7], [-0.7, -0.7]]) {
        const x = st.x + (r.x * a + u.x * b) * dist, z = st.z + (r.z * a + u.z * b) * dist;
        SNOW.terrain.resolve(x, z, 3.8, out);
        if (Math.hypot(out.x - x, out.z - z) < 0.05) { best = [x, z]; break; }
        if (!best) best = [out.x, out.z, 1];
      }
      if (best && !best[2]) break;
    }
    tTo.set(best[0], 0, best[1]);
    const dx = tTo.x - D.door.x, dz = tTo.z - (D.lot.z0 + D.lot.z1) / 2, l = Math.hypot(dx, dz) || 1;
    tFrom.set(tTo.x - dx / l * 70, 0, tTo.z - dz / l * 70);
    tPos.copy(tFrom); tProg = 0; tLen = tFrom.distanceTo(tTo);
    truck.rotation.y = Math.atan2(dx, dz);
    truck.visible = true;
    tState = 'coming';
    SNOW.ui.toast('The shop truck is on its way! (' + SNOW.ui.fmt(fee) + ')');
    SNOW.ui.depotChanged();
    return true;
  }
  function truckNear() {
    return tState === 'parked' && Math.hypot(SNOW.state.x - tTo.x, SNOW.state.z - tTo.z) < C.truckCall.nearDist;
  }
  function updateTruck(dt, t) {
    if (tState === 'off') return;
    const S = SNOW.snow, st = SNOW.state;
    if (tState === 'coming' || tState === 'leaving') {
      tProg = Math.min(1, tProg + C.truckCall.speed * dt / tLen);
      const e = tState === 'coming' ? 1 - Math.pow(1 - tProg, 3) : tProg * tProg; // slow down to park / speed up to leave
      if (tState === 'coming') tPos.lerpVectors(tFrom, tTo, e); else tPos.lerpVectors(tTo, tFrom, e);
      if (tProg >= 1) {
        if (tState === 'coming') {
          tState = 'parked';
          SNOW.ui.toast('The shop truck is here! Buy machines and hire workers.');
          SNOW.ui.openShop();
        } else { tState = 'off'; truck.visible = false; }
        SNOW.ui.depotChanged();
      }
    } else if (tState === 'parked' && Math.hypot(st.x - tTo.x, st.z - tTo.z) > C.truckCall.leaveDist) {
      tState = 'leaving'; tProg = 0;
      truck.rotation.y += Math.PI;
      SNOW.ui.depotChanged();
    }
    truck.position.set(tPos.x, S.heightAt(tPos.x, tPos.z), tPos.z);
    truck.children[0].position.y = tState === 'parked' ? 0 : Math.abs(Math.sin(t * 18)) * 0.06; // engine rumble
  }

  function init() {
    D = SNOW.terrain.DEPOT;
    build();
    truck = buildTruck();
    arrow = document.createElement('div');
    arrow.className = 'qarrow depot';
    arrow.innerHTML = '<i></i><span>🏢</span>';
    document.getElementById('quest-arrows').appendChild(arrow);
    here = inLot(SNOW.state.x, SNOW.state.z);
    visited = here;
  }
  function inLot(x, z) {
    const L = D.lot;
    return x > L.x0 - 1.5 && x < L.x1 + 1.5 && z > L.z0 - 1.5 && z < L.z1 + 1.5;
  }
  function distance() {
    const s = SNOW.state, L = D.lot;
    const dx = Math.max(L.x0 - s.x, 0, s.x - L.x1), dz = Math.max(L.z0 - s.z, 0, s.z - L.z1);
    return Math.hypot(dx, dz);
  }

  function update(dt, t) {
    if (!D) return;
    const s = SNOW.state, W = SNOW.world;
    updateTruck(dt, t);
    const now = inLot(s.x, s.z) || truckNear();
    if (now !== here) {
      here = now;
      document.getElementById('shop-btn').classList.toggle('here', here);
      if (here) {
        if (!visited && inLot(s.x, s.z)) SNOW.ui.toast('Welcome to your depot! Buy machines and hire workers here.', true);
        if (inLot(s.x, s.z)) visited = true;
        if (guiding) { guiding = false; SNOW.ui.openShop(); }
      }
      SNOW.ui.depotChanged();
    }
    // spinning coin: bigger when zoomed out so it stays visible
    const sc = W.unitsPerPixel ? Math.max(1, W.unitsPerPixel * 14) : 1;
    coin.scale.setScalar(sc);
    coin.rotation.y = t * 1.8;
    coin.position.y = 6 + sc * 1.5 + Math.sin(t * 2.5) * 0.4;
    // guide arrow at the screen edge while "Show the way" is on and the depot is off-screen
    if (!guiding) { arrow.style.display = 'none'; return; }
    v3.set(D.door.x, 2, (D.lot.z0 + D.lot.z1) / 2);
    W.worldToScreen(v3, scr);
    const Wd = window.innerWidth, Hd = window.innerHeight, pad = 46;
    if (scr.x > pad && scr.x < Wd - pad && scr.y > pad + 60 && scr.y < Hd - pad - 60) { arrow.style.display = 'none'; return; }
    const cx = Wd / 2, cy = Hd / 2, dx = scr.x - cx, dy = scr.y - cy;
    const k = Math.min((Wd / 2 - pad) / Math.abs(dx || 1e-6), (Hd / 2 - pad - 60) / Math.abs(dy || 1e-6));
    arrow.style.display = 'flex';
    arrow.style.left = (cx + dx * k) + 'px'; arrow.style.top = (cy + dy * k) + 'px';
    arrow.firstChild.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  }
  function guide() {
    guiding = !here;
    if (guiding) SNOW.ui.toast('Follow the 🏢 arrow to your depot.');
  }

  SNOW.depot = {
    init, update, guide, distance, callTruck, truckFee,
    get truck() { return tState; },
    get atTruck() { return truckNear(); },
    get here() { return here; },
    get guiding() { return guiding; },
    get pos() { return { x: D.door.x, z: (D.lot.z0 + D.lot.z1) / 2 }; }
  };
})();
