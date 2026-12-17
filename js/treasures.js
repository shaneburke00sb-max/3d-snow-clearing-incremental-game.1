// Buried treasures: about 600 items hidden under the snow (same places for everyone). Clear the snow on top
// of one to dig it up: it pops out of the ground, pays a bonus and goes into your collection. Each new kind
// you find adds a permanent earnings bonus. Buried treasure near you sparkles gold.
(function () {
  const C = SNOW.CONFIG;
  const state = SNOW.state;
  const KINDS = C.treasures.kinds;
  const list = [];            // { x, z, tile, kind, zone, value, found }
  const grid = new Map();     // 32 m cell -> treasure indices
  const CELL = 32;
  let S = null, W = null;

  function rngFrom(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

  // Place the treasures (after the snow is generated, before a save is loaded)
  function place() {
    S = SNOW.snow; W = SNOW.world;
    const T = SNOW.terrain, M = C.worldSize, G = S.G, tileM = C.tile;
    const rng = rngFrom(C.seed * 7 + 99);
    const add = (x, z, forceKind) => {
      const tx = Math.floor(x / tileM), tz = Math.floor(z / tileM);
      if (tx < 1 || tz < 1 || tx >= G - 1 || tz >= G - 1) return false;
      const tile = tz * G + tx;
      if (!S.depth[tile]) return false;                    // inside a building, or bare
      const zone = T.zoneAt(x, z);
      let kind = forceKind;
      if (kind == null) {
        if (rng() < C.treasures.rareChance) kind = KINDS.findIndex(k => k.rare);
        else {
          const opts = KINDS.map((k, i) => i).filter(i => !KINDS[i].rare && KINDS[i].zones.indexOf(zone) >= 0);
          kind = opts[Math.floor(rng() * opts.length)];
        }
      }
      const k = KINDS[kind];
      const value = C.treasures.cubicMetres * C.zones[zone].value * (0.6 + rng() * 0.8) * (k.rare ? C.treasures.rareMult : 1);
      const id = list.length;
      list.push({ x: (tx + 0.5) * tileM, z: (tz + 0.5) * tileM, tile, kind, zone, value, found: false });
      const c = Math.floor(z / CELL) * (M / CELL) + Math.floor(x / CELL);
      if (!grid.has(c)) grid.set(c, []);
      grid.get(c).push(id);
      return true;
    };
    // a few in your own yard so the first one turns up in the first minute or two
    const st = T.START;
    [[4, 6], [-7, 3], [9, -5], [-3, -9]].forEach(([dx, dz], i) => add(st.x + dx, st.z + dz, i === 0 ? 0 : null));
    // the rest scattered over the whole town
    for (let n = 0, tries = 0; n < C.treasures.count && tries < C.treasures.count * 4; tries++) {
      if (add(rng() * M, rng() * M)) n++;
    }
  }
  // After loading a save: mark finds, and quietly retire treasure already under cleared snow
  function afterLoad() {
    const found = new Set(state.treasures || []);
    list.forEach((t, i) => {
      if (found.has(i)) t.found = true;
      else if (!S.depth[t.tile]) { t.found = true; t.lost = true; }
    });
    refreshBonus();
  }

  // ---------- collection ----------
  function counts() {
    const c = KINDS.map(() => 0);
    (state.treasures || []).forEach(i => { if (list[i]) c[list[i].kind]++; });
    return c;
  }
  function kindsFound() { return counts().filter(n => n > 0).length; }
  let bonusCache = 1;   // earnings multiplier from the collection (recomputed when something is found)
  function refreshBonus() { bonusCache = 1 + C.treasures.bonusPerKind * kindsFound(); }
  function bonus() { return bonusCache; }

  // ---------- digging up ----------
  const pops = [];  // the little 3D gift that pops out of the snow
  function popModel(kind) {
    const k = KINDS[kind], g = new THREE.Group();
    const box = new THREE.Mesh(W.roundBox(1, 0.8, 1, 0.12), new THREE.MeshLambertMaterial({ color: k.color, emissive: k.rare ? 0x553300 : 0x111111 }));
    box.position.y = 0.4;
    const rib = W.mat(k.rare ? 0xffffff : 0xffe066);
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.84, 0.2), rib), r2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.84, 1.04), rib);
    r1.position.y = r2.position.y = 0.4;
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.07, 6, 10), rib);
    bow.position.y = 0.88; bow.rotation.y = Math.PI / 4;
    g.add(box, r1, r2, bow);
    return g;
  }
  const v3 = new THREE.Vector3(), scr = { x: 0, y: 0 };
  function reveal(i, byWorker) {
    const t = list[i], k = KINDS[t.kind];
    t.found = true;
    const firstOfKind = counts()[t.kind] === 0;
    (state.treasures = state.treasures || []).push(i);
    SNOW.legacy.count('treasures');
    refreshBonus();
    const value = t.value * bonus();
    state.money += value; state.totalEarned += value; SNOW.finance.income('bonus', value);
    SNOW.quests.onEarn(value);
    SNOW.ui.updateMoney(true);
    // pop-up gift + confetti + coins
    const m = popModel(t.kind);
    const y = Math.max(0, S.heightAt(t.x, t.z));
    m.position.set(t.x, y, t.z);
    W.scene.add(m);
    pops.push({ m, t: 0, y });
    for (let n = 0; n < 26; n++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 4;
      const c = n % 3 === 0 ? [1, 0.85, 0.3] : n % 3 === 1 ? [1, 1, 1] : [0.5, 0.85, 1];
      W.spawnColor(t.x, y + 0.6, t.z, Math.cos(a) * s, 4 + Math.random() * 5, Math.sin(a) * s, 1.1, 14, c[0], c[1], c[2]);
    }
    v3.set(t.x, y + 1.5, t.z); W.worldToScreen(v3, scr);
    for (let n = 0; n < 6; n++) SNOW.ui.flyCoin(scr.x, scr.y, n * 0.06);
    SNOW.audio.treasure(k.rare);
    SNOW.ui.treasureFound(k, value, firstOfKind, byWorker, kindsFound());
  }

  // ---------- each frame ----------
  let checkT = 0, sparkT = 0;
  function near(x, z, r, fn) {
    const M = C.worldSize, n = M / CELL;
    const c0 = Math.max(0, Math.floor((x - r) / CELL)), c1 = Math.min(n - 1, Math.floor((x + r) / CELL));
    const r0 = Math.max(0, Math.floor((z - r) / CELL)), r1 = Math.min(n - 1, Math.floor((z + r) / CELL));
    for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
      const ids = grid.get(cz * n + cx);
      if (ids) for (let k = 0; k < ids.length; k++) fn(ids[k]);
    }
  }
  function update(dt) {
    if (!S) return;
    // pops: rise, spin, then shrink away
    for (let i = pops.length - 1; i >= 0; i--) {
      const p = pops[i];
      p.t += dt;
      const a = Math.min(1, p.t / 0.5);
      p.m.position.y = p.y + 0.3 + 2.2 * (1 - (1 - a) * (1 - a)) + Math.sin(p.t * 5) * 0.12;
      p.m.rotation.y += dt * 4;
      const s = p.t < 0.25 ? p.t / 0.25 * 1.3 : p.t > 1.5 ? Math.max(0, 1 - (p.t - 1.5) / 0.35) : 1.3 - Math.min(0.3, (p.t - 0.25));
      p.m.scale.setScalar(Math.max(0.001, s * (W.unitsPerPixel ? Math.max(1, W.unitsPerPixel * 18) : 1)));
      if (p.t > 1.85) { W.scene.remove(p.m); pops.splice(i, 1); }
    }
    checkT -= dt; sparkT -= dt;
    const p = SNOW.player.pos;
    if (checkT <= 0) {
      checkT = 0.12;
      const check = (x, z, r, byWorker) => near(x, z, r, i => {
        const t = list[i];
        if (!t.found && !S.depth[t.tile] && (t.x - x) ** 2 + (t.z - z) ** 2 < r * r) reveal(i, byWorker);
      });
      check(p.x, p.z, 8 + SNOW.toolStats().width, false);
      SNOW.workers.list.forEach(w => { if (w.mode !== 'riding') check(w.x, w.z, 10, true); });
    }
    // gold sparkles over buried treasure near you
    if (sparkT <= 0) {
      sparkT = 0.35;
      const R = 30 + SNOW.staffCount('scout') * 40 + (W.unitsPerPixel ? W.unitsPerPixel * 200 : 0);
      near(p.x, p.z, R, i => {
        const t = list[i];
        if (t.found || Math.random() > 0.45) return;
        const y = S.heightAt(t.x, t.z) + 0.15;
        const rare = KINDS[t.kind].rare;
        for (let n = 0; n < (rare ? 3 : 2); n++) {
          W.spawnColor(t.x + (Math.random() - 0.5) * 0.8, y, t.z + (Math.random() - 0.5) * 0.8,
            (Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 1.4, (Math.random() - 0.5) * 0.6, 0.7, 1.5, 1, rare ? 0.95 : 0.78, rare ? 0.55 : 0.15);
        }
      });
    }
  }

  SNOW.treasures = {
    place, afterLoad, update, counts, kindsFound, bonus, KINDS,
    get list() { return list; },
    get total() { return list.length; },
    get foundCount() { return (state.treasures || []).length; }
  };
})();
