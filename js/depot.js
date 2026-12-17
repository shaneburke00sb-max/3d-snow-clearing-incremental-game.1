// Your business: the Snow Day Co. depot across the street from your yard. It grows with your business rank
// (js/business.js): a fenced lot with a garden shed → a small garage → the depot → depot + yard → office tower
// → glass headquarters → golden headquarters. The footprint (and its collider) stays the same; only what's on it changes.
(function () {
  let D = null, grp = null, stage = -1, mats = [], grow = 0, body = null;
  const extraCols = new Set();
  let faded = false;

  function signTexture(style) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 96;
    const g = cv.getContext('2d');
    const draw = () => {
      if (style === 'wood') {
        g.fillStyle = '#a8703c'; g.fillRect(0, 0, 512, 96);
        g.fillStyle = '#8a5a2e'; for (let y = 12; y < 96; y += 24) g.fillRect(0, y, 512, 3);
        g.fillStyle = '#fffbe8'; g.font = '600 50px Fredoka, Arial Rounded MT Bold, Arial, sans-serif';
        g.save(); g.translate(256, 50); g.rotate(-0.03); g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('Snow Day Co.', 0, 0); g.restore();
        return;
      }
      g.fillStyle = style === 'gold' ? '#ffc93c' : style === 'navy' ? '#23344d' : '#ff5a4a'; g.fillRect(0, 0, 512, 96);
      g.fillStyle = style === 'gold' ? '#5a3a00' : '#fff'; g.font = '600 58px Fredoka, Arial Rounded MT Bold, Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('❄ SNOW DAY CO. ❄', 256, 52);
    };
    draw();
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (document.fonts && document.fonts.load) document.fonts.load('600 58px Fredoka').then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
    return t;
  }
  const signs = {};
  function sign(style, w, h, x, y, z) {
    const tex = signs[style] || (signs[style] = signTexture(style));
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    m.position.set(x, y, z); m.rotation.y = Math.PI;
    mats.push(m.material);
    return m;
  }

  const SNOWC = 0xf3f7fd, WALL = 0x4a9cf0, TRIM = 0xffffff, DOOR = 0xffb43a, DARK = 0x2a3a52, WOOD = 0xa8703c, WOOD2 = 0x8a5a2e;
  const GLASS = 0x6fb6ff, GLASS2 = 0xbfe6ff, GOLD = 0xffc93c;

  // ---------- pieces ----------
  function fence(P, w, d) {                       // wooden fence round the footprint, gap at the front middle
    const hw = w / 2, hd = d / 2;
    for (let x = -hw; x <= hw + 0.01; x += 2) {
      P.push(W().bx(0.25, 1.4, 0.25, x, 0, -hd, WOOD2), W().bx(0.25, 1.4, 0.25, x, 0, hd, WOOD2));
    }
    for (let z = -hd + 2; z < hd; z += 2) P.push(W().bx(0.25, 1.4, 0.25, -hw, 0, z, WOOD2), W().bx(0.25, 1.4, 0.25, hw, 0, z, WOOD2));
    [0.5, 1.05].forEach(y => {
      P.push(W().bx(hw - 2, 0.18, 0.12, -(hw + 2) / 2, y, -hd, WOOD), W().bx(hw - 2, 0.18, 0.12, (hw + 2) / 2, y, -hd, WOOD));
      P.push(W().bx(w, 0.18, 0.12, 0, y, hd, WOOD), W().bx(0.12, 0.18, d, -hw, y, 0, WOOD), W().bx(0.12, 0.18, d, hw, y, 0, WOOD));
    });
  }
  function shed(P, x, z) {                        // little garden shed with a pitched roof
    P.push(W().rbx(6, 3, 5, x, 0, z, 0xd8604a), W().bx(1.6, 2.2, 0.2, x - 1, 0, z - 2.55, WOOD2), W().bx(1, 0.8, 0.2, x + 1.5, 1.3, z - 2.55, 0x9fdcff));
    P.push({ geo: BOXG, m: W().mtx(x, 3.55, z - 1.3, 6.6, 0.25, 3.1, 0, 0.55), c: 0x7a4a2a }, { geo: BOXG, m: W().mtx(x, 3.55, z + 1.3, 6.6, 0.25, 3.1, 0, -0.55), c: 0x7a4a2a });
    P.push({ geo: BOXG, m: W().mtx(x, 3.7, z - 1.3, 6.4, 0.2, 2.9, 0, 0.55), c: SNOWC });
  }
  function piles(P, list) { list.forEach(([x, z, s]) => P.push({ geo: SPH, m: W().mtx(x, 0, z, s, s * 0.55, s), c: SNOWC })); }
  function garages(P, xs, F) {
    xs.forEach(x => {
      P.push(W().rbx(5.4, 5.2, 0.3, x, 0, F - 0.05, TRIM), W().bx(4.8, 4.8, 0.2, x, 0, F - 0.15, DOOR));
      for (let k = 1; k < 5; k++) P.push(W().bx(4.8, 0.12, 0.22, x, k * 0.96, F - 0.17, 0xe0902a));
      P.push(W().rbx(0.9, 0.4, 0.7, x, 5.6, F - 0.4, DARK), W().bx(0.7, 0.08, 0.5, x, 5.55, F - 0.5, 0xfff1a8));
    });
  }
  function windows(P, x0, x1, z0, z1, y0, y1, step, col) {   // window bands on all four faces of a block
    for (let y = y0; y < y1 - 1; y += step) {
      P.push(W().bx(x1 - x0 + 0.1, 1.4, 0.1, (x0 + x1) / 2, y, z0 - 0.05, col), W().bx(x1 - x0 + 0.1, 1.4, 0.1, (x0 + x1) / 2, y, z1 + 0.05, col));
      P.push(W().bx(0.1, 1.4, z1 - z0 + 0.1, x0 - 0.05, y, (z0 + z1) / 2, col), W().bx(0.1, 1.4, z1 - z0 + 0.1, x1 + 0.05, y, (z0 + z1) / 2, col));
    }
  }
  function lotExtras(P, b) {                      // salt dome + fuel pump beside the building (stage 3+)
    P.push({ geo: SPH, m: W().mtx(-22, 0, 2, 5, 4, 5), c: 0xe9e2d0 }, W().rbx(3, 2.4, 0.3, -22, 0, -2.9, WOOD2));
    P.push(W().rbx(1.4, 2.2, 0.9, 22, 0, 0, 0xff5a4a), W().bx(1, 0.6, 0.1, 22, 1.4, -0.5, 0xfff1a8), W().rbx(4, 0.3, 3, 22, 3.2, 0, TRIM));
    P.push(W().bx(0.25, 3.2, 0.25, 20.4, 0, -1.2, TRIM), W().bx(0.25, 3.2, 0.25, 23.6, 0, -1.2, TRIM), W().bx(0.25, 3.2, 0.25, 20.4, 0, 1.2, TRIM), W().bx(0.25, 3.2, 0.25, 23.6, 0, 1.2, TRIM));
  }
  function flag(P, L, b, col) {
    const fx = -(L.x0 + 2 - b.x), fz = -(L.z0 + 2 - b.z);
    P.push(W().bx(0.25, 10, 0.25, fx, 0, fz, 0xdfe6ee), W().bx(2.6, 1.6, 0.08, fx + 1.4, 8.2, fz, col || WALL), W().bx(0.5, 0.5, 0.1, fx + 1.4, 8.75, fz + 0.06, TRIM));
  }

  // ---------- the stages ----------
  // each returns { parts, extras: [meshes], cols: [extra colliders, world coords] }
  function buildStage(s) {
    const b = D.bld, L = D.lot, w = b.w, d = b.d, F = -d / 2, P = [], X = [], cols = [];
    if (s <= 1) {
      fence(P, w, d);
      shed(P, s === 0 ? -2 : -11, 0);
      piles(P, [[9, 3, 2.2], [12, -2, 1.6], [-12, 4, 1.8], [5, 5, 1.4]]);
      // hand-painted sign on two posts at the gate
      P.push(W().bx(0.25, 2.6, 0.25, -4.2, 0, F - 0.6, WOOD2), W().bx(0.25, 2.6, 0.25, 4.2, 0, F - 0.6, WOOD2));
      X.push(sign('wood', 8, 1.5, 0, 2.2, F - 0.75));
      // a couple of shovels leaning on the fence and a wheelbarrow
      P.push({ geo: BOXG, m: W().mtx(-7, 0.9, F + 0.3, 0.12, 1.8, 0.12, 0, 0.2), c: WOOD }, W().bx(0.5, 0.1, 0.6, -7, 0, F + 0.5, 0x8899aa));
      P.push(W().rbx(1.4, 0.6, 1, 7, 0.4, F + 1.4, 0x3fa2ff), { geo: CYL, m: W().mtx(7, 0.3, F + 0.7, 0.3, 0.12, 0.3, 0, 0, Math.PI / 2), c: 0x222222 });
      if (s === 1) {                                // a small one-door garage
        P.push(W().rbx(14, 4.6, 10, 5, 0, -1, WALL), W().rbx(14.6, 0.4, 10.6, 5, 4.5, -1, TRIM), W().rbx(14.4, 0.4, 10.4, 5, 4.85, -1, SNOWC));
        P.push(W().rbx(5.6, 3.9, 0.3, 5, 0, -6.05, TRIM), W().bx(5, 3.6, 0.2, 5, 0, -6.15, DOOR));
        for (let k = 1; k < 4; k++) P.push(W().bx(5, 0.12, 0.22, 5, k * 0.9, -6.17, 0xe0902a));
        P.push(W().bx(1.6, 1.2, 0.2, 10, 1.6, -6.12, 0x9fdcff));
        X.push(sign('red', 9, 1.6, 5, 4.6, -6.3));
      }
      return { parts: P, extras: X, cols };
    }
    // stage 2+: the depot hall (stage 5+ keeps only the garage wing beside the tower)
    const h = 7;
    const hallW = s >= 5 ? 14 : w, hallX = s >= 5 ? -(w / 2) + 7 : 0;
    P.push(W().rbx(hallW, h, d, hallX, 0, 0, WALL), W().rbx(hallW + 0.6, 0.5, d + 0.6, hallX, h - 0.1, 0, TRIM),
      W().rbx(hallW + 0.4, 0.5, d + 0.4, hallX, h + 0.35, 0, SNOWC), W().rbx(hallW + 0.3, 0.6, d + 0.3, hallX, 0, 0, 0x3577c4));
    garages(P, s >= 5 ? [-13, -6.5] : [-11, -4, 3], F);
    if (s < 4) {
      P.push(W().rbx(19, 3.6, 0.6, 0, h + 0.6, F + 0.6, TRIM), W().bx(0.3, 1.2, 0.3, -8, h + 0.3, F + 1.2, DARK), W().bx(0.3, 1.2, 0.3, 8, h + 0.3, F + 1.2, DARK));
      X.push(sign('red', 18, 3, 0, h + 2.4, F + 0.28));
      // office door + awning
      P.push(W().rbx(3.2, 3.6, 0.3, 10.5, 0, F - 0.05, TRIM), W().bx(2.6, 3.2, 0.2, 10.5, 0, F - 0.15, 0x9fdcff), W().bx(0.15, 3.2, 0.24, 10.5, 0, F - 0.17, TRIM));
      P.push(W().bx(3.2, 2.2, 0.2, 10.5, 4.0, F - 0.15, 0x9fdcff), W().rbx(4.6, 0.35, 1.8, 10.5, 3.7, F - 0.9, 0xff5a4a), W().rbx(4.8, 0.2, 2.0, 10.5, 4.05, F - 0.9, SNOWC));
      P.push(W().rbx(2.2, 1.4, 2.2, -10, h + 0.5, 3, 0xd7dfea), W().rbx(2.4, 0.3, 2.4, -10, h + 1.9, 3, SNOWC));
    } else if (s === 4) {
      P.push(W().rbx(13, 2.6, 0.6, -8, h + 0.6, F + 0.6, TRIM));
      X.push(sign('red', 12, 2, -8, h + 1.9, F + 0.28));
    }
    if (s === 3) {                                   // upstairs office at the back right
      P.push(W().rbx(12, 4, 7, 10, h + 0.5, 3, 0x3577c4), W().rbx(12.5, 0.4, 7.5, 10, h + 4.4, 3, SNOWC));
      windows(P, 4.2, 15.8, -0.3, 6.3, h + 1.6, h + 4.2, 2, 0x9fdcff);
    }
    if (s === 4) {                                   // office tower on the right end
      const th = 28;
      P.push(W().rbx(12, th, 12, 10, 0, 1, 0x3f86d8), W().rbx(12.6, 0.5, 12.6, 10, th, 1, TRIM), W().rbx(12.4, 0.4, 12.4, 10, th + 0.45, 1, SNOWC));
      windows(P, 4, 16, -5, 7, 8.5, th, 2.6, GLASS2);
      P.push(W().bx(0.3, 6, 0.3, 13, th + 0.8, 4, 0xdfe6ee), { geo: SPH, m: W().mtx(13, th + 6.9, 4, 0.4), c: 0xff5a4a });
      P.push(W().rbx(11, 2.8, 0.5, 10, th - 3.4, -5.3, TRIM));
      X.push(sign('navy', 10, 2.2, 10, th - 2, -5.6));
      P.push(W().rbx(3.2, 3.6, 0.3, 10, 0, -5.1, TRIM), W().bx(2.6, 3.2, 0.2, 10, 0, -5.2, 0x9fdcff));
    }
    if (s >= 5) {                                    // glass headquarters with a helipad
      const th = 44, cx = 6, gold = s >= 6;
      P.push(W().rbx(18, th, 14, cx, 0, 0, GLASS), W().rbx(18.6, 0.6, 14.6, cx, th, 0, gold ? GOLD : TRIM));
      windows(P, cx - 9, cx + 9, -7, 7, 3, th, 2.4, GLASS2);
      for (let x = cx - 9; x <= cx + 9.01; x += 3) P.push(W().bx(0.25, th, 0.25, x, 0, -7.1, gold ? GOLD : TRIM), W().bx(0.25, th, 0.25, x, 0, 7.1, gold ? GOLD : TRIM));
      // stepped crown + helipad
      P.push(W().rbx(14, 3, 10, cx, th + 0.6, 0, gold ? GOLD : 0x3f86d8), W().rbx(14.4, 0.3, 10.4, cx, th + 3.6, 0, SNOWC));
      P.push({ geo: CYL, m: W().mtx(cx, th + 3.95, 0, 4.4, 0.25, 4.4), c: 0x5b6577 });
      P.push(W().bx(0.6, 0.06, 3.6, cx - 1.2, th + 4.2, 0, TRIM), W().bx(0.6, 0.06, 3.6, cx + 1.2, th + 4.2, 0, TRIM), W().bx(1.8, 0.06, 0.6, cx, th + 4.2, 0, TRIM));
      P.push(W().bx(0.3, 4, 0.3, cx + 6, th + 3.6, 4, 0xdfe6ee), { geo: SPH, m: W().mtx(cx + 6, th + 7.8, 4, 0.5), c: gold ? GOLD : 0xff5a4a });
      // grand entrance + big logo on the tower
      P.push(W().rbx(8, 4.5, 2.4, cx, 0, -8, gold ? GOLD : TRIM), W().bx(6, 3.6, 0.2, cx, 0, -9.25, 0x9fdcff), W().rbx(9, 0.4, 3.2, cx, 4.5, -8.2, SNOWC));
      P.push(W().rbx(15, 3.2, 0.5, cx, th - 7, -7.3, gold ? GOLD : TRIM));
      X.push(sign(gold ? 'gold' : 'red', 14, 2.6, cx, th - 5.4, -7.6));
      if (gold) {                                    // golden shovel statue by the lot
        P.push(W().rbx(2.4, 1.2, 2.4, 22, 0, -5, 0xdfe6ee), { geo: BOXG, m: W().mtx(22, 3.6, -5, 0.3, 4.6, 0.3, 0, 0, 0.25), c: GOLD },
          { geo: BOXG, m: W().mtx(21.35, 1.6, -5, 1.6, 1.8, 0.3, 0, 0, 0.25), c: GOLD });
        cols.push({ x: b.x - 22, z: b.z + 5, r: 1.5 });
      }
    }
    if (s >= 3) {
      lotExtras(P, b);
      cols.push({ x: b.x + 22, z: b.z - 2, r: 5 });                 // salt dome (local -22 → world +22)
      cols.push({ x: b.x - 22, z: b.z, r: 2 });                     // fuel pump
    }
    flag(P, L, b, s >= 6 ? GOLD : s >= 4 ? 0xff5a4a : WALL);
    // traffic cones
    [[-15, F - 2], [-14, F - 2.6], [15, F - 2.2]].forEach(([x, z]) => P.push({ geo: CONE, m: W().mtx(x, 0.45, z, 1), c: 0xff7a2a }, W().bx(0.7, 0.1, 0.7, x, 0, z, 0xff7a2a)));
    return { parts: P, extras: X, cols };
  }

  const W = () => SNOW.world;
  let BOXG, SPH, CYL, CONE;
  function show(s, animate) {
    if (s === stage) return;
    stage = s;
    if (grp) { W().scene.remove(grp); grp.traverse(o => { if (o.geometry && o.geometry !== BOXG) o.geometry.dispose(); }); }
    mats = [];
    const st = buildStage(s);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    mats.push(mat);
    const mesh = new THREE.Mesh(W().merge(st.parts), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    body = mesh; faded = false;
    grp = new THREE.Group();
    grp.add(mesh); st.extras.forEach(m => grp.add(m));
    grp.position.set(D.bld.x, 0, D.bld.z);
    grp.rotation.y = Math.PI;
    W().scene.add(grp);
    let added = false;
    st.cols.forEach(c => { const k = c.x + ',' + c.z; if (!extraCols.has(k)) { extraCols.add(k); SNOW.terrain.addCollider(c); added = true; } });
    if (added && SNOW.workers && SNOW.workers.resetNav) SNOW.workers.resetNav(); // crew route round the new things
    if (animate) {
      grow = 1;
      // dust and confetti all round the building
      for (let i = 0; i < 70; i++) {
        const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * 14;
        W().spawn(D.bld.x + Math.cos(a) * r, 1, D.bld.z + Math.sin(a) * r * 0.6, Math.cos(a) * 4, 3 + Math.random() * 3, Math.sin(a) * 4, 1.2, 6, 1.6);
      }
      if (SNOW.feel) SNOW.feel.confetti(D.bld.x, 12, D.bld.z, 80);
    }
  }

  // The taller stages hide what's behind them (your yard is just north of the depot), so they turn
  // see-through while you stand behind them.
  function update(dt) {
    if (!grp) return;
    if (grow > 0) {
      grow = Math.max(0, grow - dt / 1.3);
      const k = 1 - grow, y = k < 0.7 ? k / 0.7 : 1 + Math.sin((k - 0.7) / 0.3 * Math.PI) * 0.08;
      grp.scale.set(1, Math.max(0.02, y), 1);
    }
    const p = SNOW.player.pos, b = D.bld;
    const tall = stage >= 3 ? (stage >= 5 ? 70 : stage === 4 ? 50 : 24) : 0;
    const behind = tall && p.z < b.z + 2 && p.z > b.z - tall && p.x > b.x - 30 && p.x < b.x + 22 + (b.z - p.z) * 0.6;
    if (behind !== faded) {
      faded = behind;
      mats.forEach(m => { m.transparent = true; m.opacity = behind ? 0.28 : 1; m.depthWrite = !behind; m.needsUpdate = true; });
      body.castShadow = !behind; // no big shadow over your yard while it's see-through
    }
  }

  function init(s) {
    D = SNOW.terrain.DEPOT;
    BOXG = new THREE.BoxGeometry(1, 1, 1); SPH = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    CYL = new THREE.CylinderGeometry(1, 1, 1, 20); CONE = new THREE.ConeGeometry(0.35, 0.9, 6);
    show(s || 0, false);
  }

  SNOW.depot = { init, show, update, get stage() { return stage; } };
})();
