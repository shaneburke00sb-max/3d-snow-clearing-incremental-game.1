// Hired workers: helpers who clear snow while the game is open (nothing happens while it's closed).
// Each one works on its own: it finds the nearest snow it can reach from where it stands, walks or drives
// there along a route around buildings, fences and trees, and sweeps in rows. "Call crew" brings everyone
// to you by the best route (workers far away get a ride and appear beside you).
(function () {
  const C = SNOW.CONFIG;
  const W = SNOW.world;
  const state = SNOW.state;
  const S = SNOW.snow;
  const M = C.worldSize;

  // Coat / hat colours so the helpers are easy to tell apart from you (red coat, blue hat)
  const LOOKS = [[0x3fd06a, 0xff9e3c], [0xffb13c, 0x9b6bff], [0x4fc3ff, 0xff6b9e], [0x9b6bff, 0x3fd06a], [0xff6b9e, 0x4fc3ff],
    [0x2ec4b6, 0xffd23c], [0xff9e3c, 0xffffff], [0xffd23c, 0xff5a4e], [0x7f8cff, 0xffffff], [0xffffff, 0x3fd06a]];
  const ROLE_LOOK = { hunter: [0x8a6a3a, 0xffc93c], scout: [0x2e7d4f, 0xffffff], mechanic: [0x3d5a80, 0xff9e3c], agent: [0x34495e, 0xe74c3c], foreman: [0xffc93c, 0xffffff] };
  const list = [];           // active worker objects
  const tmp = { x: 0, z: 0 };

  // ---------- navigation grid (1 m cells) ----------
  // nav[i] = distance from cell i to the nearest obstacle, in quarter metres (255 = 63 m or more).
  // A worker of radius r may stand in a cell when nav >= (r + 0.5) * 4.
  let nav = null;
  function buildNav() {
    const t0 = performance.now();
    nav = new Uint8Array(M * M).fill(255);
    const mark = (x0, z0, x1, z1, test) => {
      const a = Math.max(0, Math.floor(x0)), b = Math.min(M - 1, Math.floor(x1));
      const c = Math.max(0, Math.floor(z0)), d = Math.min(M - 1, Math.floor(z1));
      for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) if (!test || test(x, z)) nav[z * M + x] = 0;
    };
    SNOW.terrain.colliders.forEach(o => {
      if (o.r) { // circle: cells whose square overlaps it
        const r = o.r;
        mark(o.x - r, o.z - r, o.x + r, o.z + r, (x, z) => {
          const dx = Math.max(x - o.x, 0, o.x - (x + 1)), dz = Math.max(z - o.z, 0, o.z - (z + 1));
          return dx * dx + dz * dz < r * r;
        });
      } else mark(o.x - o.hw, o.z - o.hd, o.x + o.hw - 1e-6, o.z + o.hd - 1e-6); // box: every cell it touches (thin fences too)
    });
    // districts without a contract are off limits
    const zm = SNOW.terrain.zoneMap, open = S.zoneOpen;
    for (let i = 0; i < M * M; i++) if (!open[zm[i]]) nav[i] = 0;
    for (let i = 0; i < M; i++) { nav[i] = nav[(M - 1) * M + i] = nav[i * M] = nav[i * M + M - 1] = 0; } // world edge
    // two-pass chamfer distance transform (4 = 1 m straight, 6 ≈ 1.41 m diagonal)
    for (let z = 1; z < M; z++) for (let x = 1; x < M - 1; x++) {
      const i = z * M + x; let v = nav[i];
      if (!v) continue;
      const a = nav[i - 1] + 4, b = nav[i - M] + 4, c = nav[i - M - 1] + 6, d = nav[i - M + 1] + 6;
      if (a < v) v = a; if (b < v) v = b; if (c < v) v = c; if (d < v) v = d;
      nav[i] = v;
    }
    for (let z = M - 2; z >= 0; z--) for (let x = M - 2; x >= 1; x--) {
      const i = z * M + x; let v = nav[i];
      if (!v) continue;
      const a = nav[i + 1] + 4, b = nav[i + M] + 4, c = nav[i + M + 1] + 6, d = nav[i + M - 1] + 6;
      if (a < v) v = a; if (b < v) v = b; if (c < v) v = c; if (d < v) v = d;
      nav[i] = v;
    }
    SNOW.navMs = performance.now() - t0;
  }
  const cellOf = (x, z) => Math.min(M - 1, Math.max(0, z | 0)) * M + Math.min(M - 1, Math.max(0, x | 0));
  function snowyCell(i) {
    const k = Math.round(1 / C.tile), G = S.G, tx = (i % M) * k, tz = ((i / M) | 0) * k;
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) if (S.depth[(tz + a) * G + tx + b]) return true;
    return false;
  }
  // Is the straight line between two points clear for a worker that needs nav >= need?
  function lineClear(x0, z0, x1, z1, need) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 0.5);
    for (let s = 1; s <= n; s++) {
      const f = s / n;
      if (nav[cellOf(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f)] < need) return false;
    }
    return true;
  }

  // Breadth-first search over a square region (8 directions, no corner cutting). Returns the goal cell or -1;
  // the route can then be read back through prev[].
  const MAXR = 96, SIDE = MAXR * 2 + 1;
  const prev = new Int32Array(SIDE * SIDE), seen = new Uint32Array(SIDE * SIDE), queue = new Int32Array(SIDE * SIDE);
  let stamp = 0, rx0 = 0, rz0 = 0, rside = 0;
  const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
  function bfs(sx, sz, cx, cz, R, need, isGoal) {
    stamp++;
    rx0 = Math.floor(cx) - R; rz0 = Math.floor(cz) - R; rside = R * 2 + 1;
    const lx = Math.floor(sx) - rx0, lz = Math.floor(sz) - rz0;
    if (lx < 0 || lz < 0 || lx >= rside || lz >= rside) return -1;
    let head = 0, tail = 0;
    const s = lz * rside + lx;
    seen[s] = stamp; prev[s] = -1; queue[tail++] = s;
    while (head < tail) {
      const li = queue[head++], x = li % rside, z = (li / rside) | 0;
      const wx = x + rx0, wz = z + rz0;
      if (li !== s && isGoal(wz * M + wx, wx, wz)) return li;
      for (let k = 0; k < 8; k++) {
        const nx = x + DX[k], nz = z + DZ[k];
        if (nx < 0 || nz < 0 || nx >= rside || nz >= rside) continue;
        const gx = nx + rx0, gz = nz + rz0;
        if (gx < 0 || gz < 0 || gx >= M || gz >= M) continue;
        const ni = nz * rside + nx;
        if (seen[ni] === stamp) continue;
        // right next to the start the worker may already be closer to a wall than it likes: let it step away
        const nd = Math.abs(gx + 0.5 - sx) < 3 && Math.abs(gz + 0.5 - sz) < 3 ? 1 : need;
        if (nav[gz * M + gx] < nd) continue;
        if (k >= 4 && (nav[wz * M + gx] < nd || nav[gz * M + wx] < nd)) continue; // no squeezing past corners
        seen[ni] = stamp; prev[ni] = li; queue[tail++] = ni;
      }
    }
    return -1;
  }
  // Read the route back from bfs and straighten it (keep only the corners that matter)
  function routeTo(goal, sx, sz, need) {
    const pts = [];
    for (let li = goal; li >= 0; li = prev[li]) pts.push({ x: li % rside + rx0 + 0.5, z: ((li / rside) | 0) + rz0 + 0.5 });
    pts.reverse();
    pts[0] = { x: sx, z: sz };
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !lineClear(pts[i].x, pts[i].z, pts[j].x, pts[j].z, need)) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  function kindOf(member) { return C.tools.find(t => t.id === (member.role === 'crew' ? member.tool : 'shovel')) || C.tools[1]; }
  const radiusOf = tl => Math.min(SNOW.player.BODY[tl.id], 3);
  const needOf = tl => Math.ceil((radiusOf(tl) + 0.5) * 4);

  // the worker's visible body: its machine (a merged copy of the player's model) and a person if they aren't inside
  const ROOF = { pickup: 2.5, truck: 3.6, loader: 4.1, rotary: 4.4, snowcat: 4.2, jet: 4.4, melter: 7.2, titan: 13.6, flame: 5.6 };
  function dress(wk) {
    const tool = wk.tool, root = wk.root, look = wk.look;
    while (root.children.length) root.remove(root.children[0]);
    let person = null;
    root.add(wk.model = SNOW.player.cloneModel(tool.id));
    if (tool.kind !== 'vehicle') {
      person = SNOW.player.makePerson(look[0], look[1]);
      person.scale.setScalar(0.9);
      if (tool.kind === 'ride') person.position.set(0, 0.75, -0.55);
      if (wk.member.role === 'hunter') {                              // metal detector instead of a shovel
        root.remove(wk.model); wk.model = new THREE.Group(); root.add(wk.model);
        const rod = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.3), W.mat(0x95a5a6)); rod.position.set(0.25, 0.75, 0.55); rod.rotation.x = 0.6;
        const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 14), W.mat(0x2c2c2c)); coil.position.set(0.25, 0.12, 1.05);
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), new THREE.MeshBasicMaterial({ color: 0x3fd06a })); led.position.set(0.25, 1.05, 0.1);
        wk.model.add(rod, coil, led); wk.coil = coil;
      }
      root.add(person);
    } else {
      // a coloured roof flag so the machine reads as a helper
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.05), W.mat(look[0]));
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.6, 0.06), W.mat(0xffffff));
      const top = ROOF[tool.id] || 4.4;
      pole.position.set(-0.9, top, -0.6); flag.position.set(-0.6, top + 0.6, -0.6);
      root.add(pole, flag);
    }
    root.traverse(o => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = true; });
    wk.person = person;
    wk.legL = person && person.getObjectByName('legL'); wk.legR = person && person.getObjectByName('legR');
    wk.armL = person && person.getObjectByName('armL'); wk.armR = person && person.getObjectByName('armR');
  }
  function spawn(member, index) {
    const tool = kindOf(member);
    const root = new THREE.Group();
    const look = member.role === 'crew' ? LOOKS[index % LOOKS.length] : ROLE_LOOK[member.role];
    const wk = {
      member, tool, root, person: null, model: null, look, hunt: -1,
      x: 0, z: 0, y: 0, heading: Math.random() * 6.28, speed: 0, phase: Math.random() * 6,
      mode: 'work', path: null, pi: 0, goal: -1, planT: 0, holdT: 0, rideT: 0,
      lastX: 0, lastZ: 0, stuckT: 0, earned: 0, popT: Math.random() * 2, block: new Map(), bumps: 0,
      homeX: 0, homeZ: 0  // the patch it works around: where it was hired or last called to
    };
    dress(wk);
    placeNear(wk, SNOW.player.pos.x, SNOW.player.pos.z, 3 + index * 1.5);
    wk.homeX = wk.x; wk.homeZ = wk.z;
    W.scene.add(root);
    list.push(wk);
  }
  // Put a worker on a free spot near (x, z), about `d` metres away if possible
  function placeNear(wk, x, z, d) {
    if (!nav) buildNav();
    const need = needOf(wk.tool);
    for (let tries = 0; tries < 24; tries++) {
      const a = Math.random() * Math.PI * 2, r = d + tries * 0.5;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (nav[cellOf(px, pz)] >= need) { wk.x = px; wk.z = pz; return; }
    }
    SNOW.terrain.resolve(x, z, radiusOf(wk.tool), tmp); wk.x = tmp.x; wk.z = tmp.z;
  }

  // Create/remove/re-equip worker objects to match state.staff (after load, hiring, or buying a crew member a machine)
  const FIELD = { crew: 1, hunter: 1 };          // these work out in the snow; the others wait at the depot
  function sync() {
    for (let i = list.length - 1; i >= 0; i--) if (!state.staff.includes(list[i].member)) { W.scene.remove(list[i].root); list.splice(i, 1); }
    let crewN = 0;
    state.staff.forEach(m => {
      if (!FIELD[m.role]) return;
      const idx = m.role === 'crew' ? crewN++ : 0;
      const wk = list.find(w => w.member === m);
      if (!wk) { spawn(m, idx); return; }
      const tool = kindOf(m);
      if (tool !== wk.tool) {                       // new machine: swap the model, keep where they are
        wk.tool = tool; dress(wk); wk.path = null; wk.planT = 0;
        if (nav && nav[cellOf(wk.x, wk.z)] < needOf(tool)) placeNear(wk, wk.x, wk.z, 2);
        for (let k = 0; k < 12; k++) W.spawnColor(wk.x, 1, wk.z, (Math.random() - 0.5) * 5, 3 + Math.random() * 4, (Math.random() - 0.5) * 5, 1, 12, 1, 0.85, 0.3);
      }
    });
    syncDepot();
  }

  // ---------- specialists who stay at the depot (scout, mechanic, sales agent, foreman) ----------
  const depotFolk = [];
  function syncDepot() {
    const want = state.staff.filter(m => !FIELD[m.role]);
    for (let i = depotFolk.length - 1; i >= 0; i--) if (!want.includes(depotFolk[i].member)) { W.scene.remove(depotFolk[i].p); depotFolk.splice(i, 1); }
    const D = SNOW.terrain.DEPOT;
    want.forEach((m, i) => {
      let f = depotFolk.find(o => o.member === m);
      if (!f) {
        const look = ROLE_LOOK[m.role];
        const p = SNOW.player.makePerson(look[0], look[1]);
        p.traverse(o => { if (o.isMesh) o.castShadow = true; });
        W.scene.add(p);
        f = { member: m, p, ph: Math.random() * 6 };
        depotFolk.push(f);
      }
      f.p.position.set(D.lot.x0 + 6 + i * 2.6, 0, D.lot.z0 + 2.5);
      f.p.rotation.y = 0.4;
    });
  }

  // ---------- planning ----------
  function taken(wk, i) {
    const gx = i % M, gz = (i / M) | 0;
    for (let j = 0; j < list.length; j++) {
      const o = list[j];
      if (o === wk || o.goal < 0 || o.mode !== 'work') continue;
      if (Math.abs((o.goal % M) - gx) < 3 && Math.abs(((o.goal / M) | 0) - gz) < 3) return true;
    }
    return false;
  }
  // Where a crew member has been sent: null = follow you; else a test for "this cell is part of my job"
  function jobArea(wk) {
    const a = wk.member.assign;
    if (!a) return null;
    if (a.type === 'zone') {
      if (!S.zoneOpen[a.zi]) { wk.member.assign = null; return null; }
      return { label: C.zones[a.zi].name, inside: (x, z) => SNOW.terrain.zoneAt(x, z) === a.zi };
    }
    const c = SNOW.contracts && SNOW.contracts.get(a.id);
    if (!c) { wk.member.assign = null; return null; }
    return { label: c.name, inside: (x, z) => x >= c.x0 && x < c.x1 && z >= c.z0 && z < c.z1, cx: (c.x0 + c.x1) / 2, cz: (c.z0 + c.z1) / 2 };
  }
  // Nearest 4 m patch of snow that belongs to the job (scans the minimap blocks)
  function findJobSnow(wk, job) {
    const BN = S.BN, B = S.BT * C.tile, bl = S.blockLeft;
    let best = -1, bd = 1e18;
    for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) {
      const k = j * BN + i;
      if (bl[k] < 60) continue;
      const x = (i + 0.5) * B, z = (j + 0.5) * B;
      const d = (x - wk.x) ** 2 + (z - wk.z) ** 2;
      if (d >= bd || !job.inside(x, z)) continue;
      if (list.some(o => o !== wk && o.target && Math.abs(o.target.x - x) < 6 && Math.abs(o.target.z - z) < 6)) continue;
      bd = d; best = k;
    }
    if (best < 0) return null;
    return { x: (best % BN + 0.5) * B, z: (((best / BN) | 0) + 0.5) * B };
  }
  function planWork(wk, now) {
    const tl = wk.tool, need = needOf(tl), fd = SNOW.player.BLADE[tl.id];
    wk.planT = 2.5; wk.holdT = 0;
    const job = jobArea(wk);
    if (job) { planJob(wk, now, job); return; }
    // 1. keep sweeping straight ahead while there's snow in front (tidy rows)
    const hx = Math.sin(wk.heading), hz = Math.cos(wk.heading);
    const ax = wk.x + hx * (fd + 1.2), az = wk.z + hz * (fd + 1.2), ai = cellOf(ax, az);
    if (wk.path && snowyCell(ai) && nav[ai] >= need && lineClear(wk.x, wk.z, ax, az, need) && !taken(wk, ai)) {
      wk.path = [{ x: ax, z: az }]; wk.pi = 0; wk.goal = ai; return;
    }
    // 2. otherwise the nearest reachable snow, searching outwards, staying around its home patch
    //    (within HOME_R of where it was hired / called) until that patch is clear
    const HOME_R2 = HOME_R * HOME_R;
    const ok = (i) => snowyCell(i) && !taken(wk, i) && !(wk.block.get(i) > now);
    const okHome = (i, x, z) => (x + 0.5 - wk.homeX) ** 2 + (z + 0.5 - wk.homeZ) ** 2 < HOME_R2 && ok(i);
    for (const [R, test] of [[24, okHome], [60, okHome], [60, ok], [96, ok]]) {
      const g = bfs(wk.x, wk.z, wk.x, wk.z, R, need, test);
      if (g >= 0) {
        wk.path = routeTo(g, wk.x, wk.z, need); wk.pi = 0;
        const last = wk.path[wk.path.length - 1]; wk.goal = cellOf(last.x, last.z);
        if (test === ok) { wk.homeX = last.x; wk.homeZ = last.z; } // home patch done: this is the new one
        return;
      }
    }
    // 3. nothing left nearby: head back to you and look again from there
    wk.path = null; wk.goal = -1;
    if (Math.hypot(wk.x - SNOW.player.pos.x, wk.z - SNOW.player.pos.z) > 10) wk.mode = 'called';
    else wk.planT = 3; // stand by
  }
  // Working a district or a contract on their own: clear the job's snow nearest to them; when there's none
  // within reach, travel (on foot, or by truck when it's far) to the nearest snow that's left in the job
  function planJob(wk, now, job) {
    const tl = wk.tool, need = needOf(tl), fd = SNOW.player.BLADE[tl.id];
    const ok = (i, x, z) => job.inside(x + 0.5, z + 0.5) && snowyCell(i) && !taken(wk, i) && !(wk.block.get(i) > now);
    const hx = Math.sin(wk.heading), hz = Math.cos(wk.heading);
    const ax = wk.x + hx * (fd + 1.2), az = wk.z + hz * (fd + 1.2), ai = cellOf(ax, az);
    if (wk.path && job.inside(ax, az) && snowyCell(ai) && nav[ai] >= need && lineClear(wk.x, wk.z, ax, az, need) && !taken(wk, ai)) {
      wk.path = [{ x: ax, z: az }]; wk.pi = 0; wk.goal = ai; return;
    }
    if (job.inside(wk.x, wk.z) || (wk.target && Math.hypot(wk.target.x - wk.x, wk.target.z - wk.z) < 30)) {
      for (const R of [24, 60]) {
        const g = bfs(wk.x, wk.z, wk.x, wk.z, R, need, ok);
        if (g >= 0) {
          wk.path = routeTo(g, wk.x, wk.z, need); wk.pi = 0;
          const last = wk.path[wk.path.length - 1]; wk.goal = cellOf(last.x, last.z); wk.target = null;
          return;
        }
      }
    }
    const tgt = findJobSnow(wk, job);
    wk.path = null; wk.goal = -1;
    if (!tgt) {                                   // the job is done: back to following you
      SNOW.ui.toast('👷 ' + wk.member.name + ' finished ' + job.label + ' and is coming back to you');
      wk.member.assign = null; wk.mode = 'called'; wk.target = null;
      return;
    }
    wk.target = tgt;
    const d = Math.hypot(tgt.x - wk.x, tgt.z - wk.z);
    if (d > 85) { startRide(wk, tgt.x, tgt.z); return; }
    const R = Math.min(MAXR, Math.ceil(d / 2) + 16);
    const g = bfs(wk.x, wk.z, (wk.x + tgt.x) / 2, (wk.z + tgt.z) / 2, R, need, (i, x, z) => (x + 0.5 - tgt.x) ** 2 + (z + 0.5 - tgt.z) ** 2 < 30);
    if (g < 0) { startRide(wk, tgt.x, tgt.z); return; }
    wk.path = routeTo(g, wk.x, wk.z, need); wk.pi = 0; wk.planT = 4;
  }
  // Send a crew member somewhere: null (follow you), { type: 'zone', zi } or { type: 'contract', id }
  function assign(member, a) {
    member.assign = a || null;
    const wk = list.find(w => w.member === member);
    if (!wk) return;
    wk.target = null; wk.path = null; wk.planT = 0;
    if (wk.mode === 'riding') return;
    wk.mode = a ? 'work' : 'called';
  }

  // Treasure hunters: walk to the nearest buried treasure within HUNT_R of you and dig it up
  const HUNT_R = 70;
  function planHunt(wk, now) {
    const p = SNOW.player.pos, TR = SNOW.treasures.list, need = needOf(wk.tool);
    wk.planT = 3; wk.holdT = 0; wk.goal = -1;
    let best = -1, bd = HUNT_R * HUNT_R;
    for (let i = 0; i < TR.length; i++) {
      const t = TR[i];
      if (t.found || !SNOW.permits.isOpen(t.zone) || wk.block.get(-1 - i) > now) continue;
      const d = (t.x - p.x) ** 2 + (t.z - p.z) ** 2;
      if (d >= bd || list.some(o => o !== wk && o.hunt === i)) continue;
      bd = d; best = i;
    }
    wk.hunt = best;
    if (best < 0) {                                        // nothing to find: stay near you
      wk.path = null;
      if (Math.hypot(wk.x - p.x, wk.z - p.z) > 12) wk.mode = 'called';
      return;
    }
    const t = TR[best], dist = Math.hypot(t.x - wk.x, t.z - wk.z);
    if (dist < 1.6) { wk.path = null; wk.digT = 1.1; return; }
    const R = Math.min(MAXR, Math.ceil(dist / 2) + 16);
    const g = bfs(wk.x, wk.z, (wk.x + t.x) / 2, (wk.z + t.z) / 2, R, need, (i, x, z) => (x + 0.5 - t.x) ** 2 + (z + 0.5 - t.z) ** 2 < 2.2);
    if (g < 0) { wk.block.set(-1 - best, now + 60); wk.hunt = -1; wk.planT = 0.5; return; }
    wk.path = routeTo(g, wk.x, wk.z, need); wk.pi = 0;
  }
  function dig(wk) {
    const t = SNOW.treasures.list[wk.hunt];
    wk.hunt = -1; wk.planT = 0;
    if (!t || t.found) return;
    const earned = S.clearFootprint('circle', t.x, t.z, 0, 1, 1.8, 1.8, 50, puff);
    if (earned > 0) { SNOW.earnQuiet(earned, t.x, t.z, wk.member); wk.earned += earned; }
    for (let k = 0; k < 16; k++) W.spawn(t.x, 0.5, t.z, (Math.random() - 0.5) * 4, 3 + Math.random() * 4, (Math.random() - 0.5) * 4, 0.8, 16, 1);
  }

  function planToPlayer(wk) {
    const p = SNOW.player.pos, tl = wk.tool, need = needOf(tl);
    wk.planT = 2; wk.goal = -1;
    const d = Math.hypot(p.x - wk.x, p.z - wk.z);
    if (d > 85) { startRide(wk); return; }
    const R = Math.min(MAXR, Math.ceil(d / 2) + 20);
    const g = bfs(wk.x, wk.z, (wk.x + p.x) / 2, (wk.z + p.z) / 2, R, need, (i, x, z) => (x + 0.5 - p.x) ** 2 + (z + 0.5 - p.z) ** 2 < 25);
    if (g < 0) { startRide(wk); return; }
    wk.path = routeTo(g, wk.x, wk.z, need); wk.pi = 0;
  }
  // Too far to walk (or no way through): hop in the company truck and turn up beside you a moment later
  function startRide(wk, x, z) {
    wk.mode = 'riding'; wk.rideT = 2 + Math.random() * 1.5; wk.path = null; wk.goal = -1;
    wk.rideTo = x == null ? null : { x, z };
    if (wk.rideTo && SNOW.facilities && SNOW.facilities.branchAt(SNOW.terrain.zoneAt(x, z))) wk.rideT = 0.8; // a branch nearby: quick
    for (let k = 0; k < 10; k++) W.spawn(wk.x, wk.y + 0.6, wk.z, (Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4, 0.7, 20, 1);
    wk.root.visible = false;
  }
  function callAll() {
    let n = 0;
    list.forEach(wk => {
      wk.member.assign = null; wk.target = null;
      if (wk.mode === 'riding') { wk.rideTo = null; n++; return; }
      wk.mode = 'called'; wk.path = null; wk.planT = 0; n++;
    });
    return n;
  }

  const HOME_R = 30;
  // Break Room, Smart Routes research and a branch office in their district make crew move faster
  function crewSpeed(wk) {
    const R = SNOW.research, Fa = SNOW.facilities;
    let m = (Fa && Fa.has('breakroom') ? 1.15 : 1) * (1 + (R ? R.level('routes') * 0.08 : 0));
    if (wk.member.assign && Fa && Fa.branchAt(SNOW.terrain.zoneAt(wk.x, wk.z))) m *= 1.15;
    return m;
  }
  function puff(x, y, z) {
    if (Math.random() < 0.4) W.spawn(x, y + 0.1, z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.6, 18, 1);
  }

  let clock = 0;
  function update(dt, t) {
    for (let i = 0; i < depotFolk.length; i++) {           // specialists at the depot: idle bob + a look around
      const f = depotFolk[i]; f.ph += dt;
      f.p.position.y = Math.abs(Math.sin(f.ph * 2)) * 0.05; f.p.rotation.y = 0.4 + Math.sin(f.ph * 0.5) * 0.5;
    }
    if (!list.length) return;
    const fore = SNOW.staffBonus('foreman');
    if (!nav) buildNav();
    clock += dt;
    let plans = 0; // route searches this frame (spread out so no frame does more than two)
    const p = SNOW.player.pos;
    for (let i = 0; i < list.length; i++) {
      const wk = list[i], tl = wk.tool;
      if (wk.mode === 'riding') {
        wk.rideT -= dt;
        if (wk.rideT <= 0) {
          const to = wk.rideTo || p;
          placeNear(wk, to.x, to.z, wk.rideTo ? 2 : 4 + Math.random() * 3);
          wk.root.visible = true; wk.mode = 'work'; wk.path = null; wk.planT = 0; wk.speed = 0; wk.homeX = to.x; wk.homeZ = to.z; wk.rideTo = null;
          for (let k = 0; k < 10; k++) W.spawn(wk.x, 0.6, wk.z, (Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4, 0.7, 20, 1);
        }
        continue;
      }
      // ---- decide where to go ----
      wk.planT -= dt;
      if (wk.mode === 'called') {
        if (Math.hypot(wk.x - p.x, wk.z - p.z) < 6) { wk.mode = 'work'; wk.path = null; wk.planT = 0; wk.homeX = p.x; wk.homeZ = p.z; }
        else if ((!wk.path || wk.planT <= 0 || wk.pi >= wk.path.length) && plans < 2) { plans++; planToPlayer(wk); }
      }
      if (wk.mode === 'work') {
        const done = !wk.path || wk.pi >= wk.path.length;
        if (wk.digT > 0) {                                  // treasure hunter digging
          wk.digT -= dt;
          if (wk.armL) { wk.armL.rotation.x = wk.armR.rotation.x = -1.4 + Math.sin(t * 14) * 0.5; }
          if (Math.random() < 0.3) puff(wk.x + Math.sin(wk.heading), 0.3, wk.z + Math.cos(wk.heading));
          if (wk.digT <= 0) dig(wk);
          continue;
        }
        if (((done && wk.holdT <= 0) || wk.planT <= 0) && plans < 2) { plans++; (wk.member.role === 'hunter' ? planHunt : planWork)(wk, clock); }
      }
      if (wk.mode === 'riding') continue;
      if (SNOW.finance.strike && wk.member.role === 'crew') {      // not paid: they down tools
        wk.speed = 0; if (wk.legL) { wk.legL.rotation.x = wk.legR.rotation.x = 0; wk.armL.rotation.x = wk.armR.rotation.x = 0.2; wk.armL.rotation.z = wk.armR.rotation.z = 0; }
        continue;
      }
      // ---- steer along the route ----
      let tx = wk.x + Math.sin(wk.heading), tz = wk.z + Math.cos(wk.heading), moving = false, back = false;
      const bd = SNOW.player.BLADE[tl.id];
      if (wk.path && wk.pi < wk.path.length) {
        const wp = wk.path[wk.pi], last = wk.pi === wk.path.length - 1;
        const dd = Math.hypot(wp.x - wk.x, wp.z - wk.z);
        // A patch of snow is cleared by the blade, which sits `bd` in front of the worker, so stop with the
        // blade on it (not standing on it), step back if it's too close, and turn to face it on the spot.
        // Like a shovel stroke: push until the blade has gone right over the patch; if it's under your feet,
        // back up a step first (wk.backing keeps backing until there's room for a full stroke).
        const work = last && wk.mode === 'work' && wk.hunt < 0;
        const facing = dd > 0.01 ? (Math.sin(wk.heading) * (wp.x - wk.x) + Math.cos(wk.heading) * (wp.z - wk.z)) / dd : 1;
        if (wk.seenPath !== wk.path) { wk.seenPath = wk.path; wk.backing = work && dd < bd + 0.3; }
        if (work && wk.backing && dd < bd + 0.3) { back = true; moving = true; }
        else if (wk.backing = false, dd < (work ? Math.max(0.3, bd - 0.5) : last ? 0.5 : 1.2)) {
          if (!work || facing > 0.9) {
            wk.pi++;
            // reached the snow: stay facing it a moment while the blade finishes it off
            if (last && wk.mode === 'work') {
              if (wk.hunt >= 0) wk.digT = 1.1;
              else wk.holdT = snowyCell(cellOf(wp.x, wp.z)) ? 0.5 : 0;
            }
          }
        } else moving = true;
        tx = wp.x; tz = wp.z;
      } else if (wk.goal >= 0) {
        const gx = wk.goal % M + 0.5, gz = ((wk.goal / M) | 0) + 0.5;
        if (Math.hypot(gx - wk.x, gz - wk.z) > 0.8) { tx = gx; tz = gz; }   // right on top of it: keep heading
      }
      if (wk.holdT > 0) wk.holdT -= dt;
      const want = Math.atan2(tx - wk.x, tz - wk.z);
      let d = want - wk.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const turn = Math.max(-1, Math.min(1, d)) * Math.min(1, dt * (tl.kind === 'vehicle' ? 3 : 9));
      wk.heading += turn; wk.spinAcc = (wk.spinAcc || 0) + Math.abs(turn);
      const hx = Math.sin(wk.heading), hz = Math.cos(wk.heading);
      // clear in front, like the player does (base machine stats, no upgrades)
      const fd = SNOW.player.BLADE[tl.id];
      const crewM = wk.member.role === 'crew';
      const boost = crewM ? fore * SNOW.finance.crewSkill() : 1;
      const earned = S.clearFootprint('rect', wk.x + hx * fd, wk.z + hz * fd, hx, hz, tl.width, tl.length, tl.power * boost * dt, puff);
      if (earned > 0) { SNOW.earnQuiet(earned, wk.x, wk.z, wk.member); wk.earned += earned; }
      const slow = 1 / (1 + S.stats.avgDepth / tl.push);
      const align = Math.max(0, hx * Math.sin(want) + hz * Math.cos(want));
      const hurry = (wk.mode === 'called' ? 1.6 : 1) * (crewM ? crewSpeed(wk) : 1);
      const target = back ? -0.5 * tl.speed * boost
        : moving ? tl.speed * boost * slow * hurry * (tl.kind === 'vehicle' ? align : Math.max(0.2, align * align)) : 0;
      wk.speed += (target - wk.speed) * Math.min(1, dt * 6);
      wk.x += hx * wk.speed * dt; wk.z += hz * wk.speed * dt;
      SNOW.terrain.resolve(wk.x, wk.z, radiusOf(tl), tmp);
      if (Math.abs(tmp.x - wk.x) + Math.abs(tmp.z - wk.z) > 0.02) wk.bumps++;
      wk.x = tmp.x; wk.z = tmp.z;
      // stuck (pushed back by something)? avoid that spot for a while and plan again
      wk.stuckT += dt;
      if (wk.stuckT > 1.5) {
        const moved = Math.hypot(wk.x - wk.lastX, wk.z - wk.lastZ);
        if (moving && moved < 0.3) {
          if (wk.goal >= 0) wk.block.set(wk.goal, clock + 20);
          wk.path = null; wk.planT = 0;
        } else if (wk.spinAcc > 4.5 && moved < 1.2 && wk.mode === 'work') {
          // going round in circles over a scrap of snow: leave that spot (and its neighbours) for a while
          if (wk.goal >= 0) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) wk.block.set(wk.goal + a * M + b, clock + 30);
          wk.path = null; wk.planT = 0; wk.holdT = 0;
        }
        wk.spinAcc = 0;
        wk.lastX = wk.x; wk.lastZ = wk.z; wk.stuckT = 0;
        if (wk.block.size > 40) wk.block.forEach((v, k) => { if (v < clock) wk.block.delete(k); });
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
        const inw = tl.kind === 'walk' ? SNOW.player.HOLD_IN : 0; wk.armL.rotation.z = -inw; wk.armR.rotation.z = inw;
        if (wk.coil) wk.model.rotation.y = Math.sin(t * 3 + i) * 0.35;   // sweeping the metal detector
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

  SNOW.workers = { sync, update, callAll, buildNav, assign, resetNav: () => { nav = null; list.forEach(w => { w.path = null; w.planT = 0; }); }, get list() { return list; }, get nav() { return nav; } };
})();
