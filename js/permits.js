// District contracts: you may only enter and clear districts the Mayor has commissioned you for.
// state.open = how many districts (in config order) are open. The Mayor offers the next contract (a 'permit'
// message, see quests.js) once the newest open district is C.permits.at cleared; accepting it opens the next one.
// Closed districts: the player and workers can't cross the border, snow there can't be cleared, and a line of
// striped "ROAD CLOSED" barricades marks the border.
(function () {
  const C = SNOW.CONFIG, P = C.permits, ZN = C.zones.length;
  const state = SNOW.state;
  const W = SNOW.world;

  const isOpen = zi => zi < state.open;
  const cleared = zi => { const S = SNOW.snow, t = S.zoneTotal[zi]; return t ? 1 - S.zoneLeft[zi] / t : 1; };

  // Is a body of radius r at (x,z) touching a closed district?
  function blocked(x, z, r) {
    if (state.open >= ZN) return false;
    const za = SNOW.terrain.zoneAt;
    return !isOpen(za(x, z)) || !isOpen(za(x + r, z)) || !isOpen(za(x - r, z)) || !isOpen(za(x, z + r)) || !isOpen(za(x, z - r));
  }

  // Walking into the border: explain (at most every few seconds)
  let bumpT = -1e9;
  function bump(x, z, r) {
    const now = performance.now();
    if (now - bumpT < 7000) return;
    const za = SNOW.terrain.zoneAt;
    let zi = -1;
    for (let k = 0; k < 8 && zi < 0; k++) {
      const a = k / 8 * Math.PI * 2, q = za(x + Math.cos(a) * (r + 0.6), z + Math.sin(a) * (r + 0.6));
      if (!isOpen(q)) zi = q;
    }
    if (zi < 0) return;
    bumpT = now;
    const prev = state.open - 1;
    let msg = '🔒 ' + C.zones[zi].name + ' is closed. ';
    if (zi === state.open) {
      msg += cleared(prev) >= P.at ? 'Mayor Frostwick has a contract for you: accept it in Messages!'
        : 'Mayor Frostwick will commission it once ' + C.zones[prev].name + ' is ' + Math.round(P.at * 100) + '% cleared (now ' + Math.floor(cleared(prev) * 100) + '%).';
    } else msg += 'You need the Mayor\'s contract for ' + C.zones[state.open].name + ' first.';
    SNOW.ui.toast(msg, true);
  }

  // ---------- barricades along every border between an open and a closed district ----------
  let posts = null, boards = null;
  const postMat = new THREE.MeshLambertMaterial({ color: 0xff9b2f });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd23c });
  let lamps = null;
  function buildBarriers() {
    [posts, lamps].forEach(m => { if (m) { W.scene.remove(m); m.dispose(); } });
    if (boards) { W.scene.remove(boards); boards.children.forEach(m => m.dispose()); }
    posts = boards = lamps = null;
    if (state.open >= ZN) return;
    const T = SNOW.terrain, za = T.zoneAt, M = T.M, STEP = 2, SP = 3.4;
    const pts = [], grid = new Map();
    const near = (x, z) => {
      const cx = Math.floor(x / SP), cz = Math.floor(z / SP);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const l = grid.get((cx + i) * 4096 + cz + j);
        if (l && l.some(p => (p[0] - x) * (p[0] - x) + (p[1] - z) * (p[1] - z) < SP * SP)) return true;
      }
      return false;
    };
    for (let z = 2; z < M - 2; z += STEP) for (let x = 2; x < M - 2; x += STEP) {
      const a = isOpen(za(x, z));
      let mx = 0, mz = 0, n = 0;
      if (a !== isOpen(za(x + STEP, z))) { mx = x + STEP / 2; mz = z; n = 1; }
      else if (a !== isOpen(za(x, z + STEP))) { mx = x; mz = z + STEP / 2; n = 1; }
      if (!n || near(mx, mz)) continue;
      // normal: average direction towards closed ground
      let nx = 0, nz = 0, deep = 0;
      for (let k = 0; k < 12; k++) {
        const ang = k / 12 * Math.PI * 2, sx = mx + Math.cos(ang) * 4, sz = mz + Math.sin(ang) * 4, zi = za(sx, sz);
        if (!isOpen(zi)) { nx += Math.cos(ang); nz += Math.sin(ang); deep = Math.max(deep, C.zones[zi].depth); }
      }
      if (!deep) continue;
      const key = Math.floor(mx / SP) * 4096 + Math.floor(mz / SP);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push([mx, mz]);
      const L = Math.hypot(nx, nz) || 1;
      // stand just on the open side, tall enough to show over the closed district's snow
      pts.push({ x: mx - nx / L * 0.6, z: mz - nz / L * 0.6, rot: Math.atan2(nx, nz), h: deep * C.snowVisualScale + 1.4 });
    }
    if (!pts.length) return;
    posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 1, 0.22), postMat, pts.length * 2);
    // the striped boards (and the lamp housing) are designed in Blender: tools/blender/objects.py -> 'x-barricade'
    // one instanced mesh per 64 m patch so only the patches on screen are drawn
    boards = new THREE.Group();
    const patches = new Map();
    lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), lampMat, pts.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    pts.forEach((p, i) => {
      q.setFromAxisAngle(up, p.rot);
      const tx = Math.cos(p.rot), tz = -Math.sin(p.rot); // along the board
      for (let k = 0; k < 2; k++) {
        const side = k ? 1.45 : -1.45;
        m.compose(v.set(p.x + tx * side, p.h / 2, p.z + tz * side), q, s.set(1, p.h, 1));
        posts.setMatrixAt(i * 2 + k, m);
      }
      m.compose(v.set(p.x, p.h - 1.35, p.z), q, s.set(1, 1, 1));
      const key = Math.floor(p.x / 64) * 64 + Math.floor(p.z / 64);
      if (!patches.has(key)) patches.set(key, []);
      patches.get(key).push(m.clone());
      m.compose(v.set(p.x + tx * 1.45, p.h + 0.12, p.z + tz * 1.45), q, s.set(1, 1, 1));
      lamps.setMatrixAt(i, m);
    });
    const geo = W.model('x-barricade').geo;
    patches.forEach(list => {
      const im = new THREE.InstancedMesh(geo, W.kenMat, list.length);
      list.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.computeBoundingSphere(); im.castShadow = true;
      boards.add(im);
    });
    W.scene.add(boards);
    [posts, lamps].forEach(o => { o.frustumCulled = false; o.castShadow = o !== lamps; W.scene.add(o); });
    SNOW.barrierCount = pts.length;
  }

  // Apply state.open everywhere it matters
  function apply() {
    SNOW.snow.setOpen(state.open);
    if (SNOW.workers.nav) SNOW.workers.resetNav();
    buildBarriers();
    if (SNOW.ui.refreshLocks) SNOW.ui.refreshLocks();
  }

  // After loading: older saves get every district they had already earned; you never start inside a closed one
  function afterLoad() {
    if (state.open == null) {
      let n = P.startOpen;
      if (state.totalEarned > 0) while (n < ZN && cleared(n - 1) >= P.at) n++;
      state.open = n;
    }
    state.open = Math.max(1, Math.min(ZN, state.open));
    SNOW.snow.setOpen(state.open);
    buildBarriers();
    if (blocked(state.x, state.z, 1.5)) {
      state.x = SNOW.terrain.START.x; state.z = SNOW.terrain.START.z;
    }
  }

  // Accept the Mayor's contract for district zi
  function unlock(zi) {
    if (zi < state.open) return;
    state.open = Math.min(ZN, zi + 1);
    apply();
    SNOW.ui.toast('📜 Contract signed! ' + C.zones[zi].name + ' is open. The barriers are down!');
    confetti();
    SNOW.feel.moment('#fff1b8', 40);
    SNOW.audio.fanfare();
  }
  function confetti() {
    const p = SNOW.player.pos, cols = [[1, 0.36, 0.36], [1, 0.82, 0.24], [0.31, 0.66, 1], [0.25, 0.82, 0.42]];
    for (let i = 0; i < 40; i++) {
      const c = cols[i % 4], a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4;
      W.spawnColor(p.x, 2.5, p.z, Math.cos(a) * sp, 6 + Math.random() * 5, Math.sin(a) * sp, 1.6, 12, c[0], c[1], c[2]);
    }
  }

  SNOW.permits = { isOpen, cleared, blocked, bump, afterLoad, unlock, apply, confetti, get open() { return state.open; } };
})();
