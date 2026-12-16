// Game state + saving to IndexedDB (one small record for progress, one 1 KB record per changed chunk).
(function () {
  const C = SNOW.CONFIG;
  const T0 = SNOW.CONFIG.worldSize / 2;

  const state = {
    money: 0,
    totalEarned: 0,
    owned: { hands: true },
    equipped: 'hands',
    up: { boots: 0, grip: 0 },
    x: T0, z: T0 + 12, heading: Math.PI,
    playTime: 0,
    zonesDone: [],
    won: false
  };

  function tool(id) { return C.tools.find(t => t.id === (id || state.equipped)) || C.tools[0]; }
  function upgradeMult(stat) {
    let m = 1;
    C.upgrades.forEach(u => { if (u.stat === stat) m *= Math.pow(u.per, state.up[u.id] || 0); });
    return m;
  }
  function upgradeCost(u) { return Math.round(u.base * Math.pow(u.growth, state.up[u.id] || 0)); }

  // ---------- IndexedDB ----------
  let db = null;
  function open() {
    return new Promise(resolve => {
      if (!window.indexedDB) return resolve(null);
      let req;
      try { req = indexedDB.open(C.dbName, 1); } catch (e) { return resolve(null); }
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta');
        if (!d.objectStoreNames.contains('chunks')) d.createObjectStore('chunks');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
  }

  // Loads progress into `state` and the snow array. Resolves true if a save was found.
  async function load() {
    try { localStorage.removeItem(C.oldSaveKey); } catch (e) { /* ignore */ }
    db = await open();
    if (!db) return false;
    return new Promise(resolve => {
      const tx = db.transaction(['meta', 'chunks'], 'readonly');
      let meta = null;
      tx.objectStore('meta').get('progress').onsuccess = e => { meta = e.target.result || null; };
      const chunks = [];
      tx.objectStore('chunks').openCursor().onsuccess = e => {
        const cur = e.target.result;
        if (cur) { chunks.push([cur.key, cur.value]); cur.continue(); }
      };
      tx.oncomplete = () => {
        if (!meta || meta.version !== C.saveVersion) return resolve(false);
        state.money = Math.max(0, +meta.money || 0);
        state.totalEarned = Math.max(0, +meta.totalEarned || 0);
        state.owned = { hands: true };
        (meta.owned || []).forEach(id => { if (C.tools.some(t => t.id === id)) state.owned[id] = true; });
        state.equipped = state.owned[meta.equipped] ? meta.equipped : 'hands';
        C.upgrades.forEach(u => { state.up[u.id] = Math.max(0, Math.min(u.max, (meta.up && meta.up[u.id]) | 0)); });
        if (isFinite(meta.x) && isFinite(meta.z)) { state.x = meta.x; state.z = meta.z; }
        if (isFinite(meta.heading)) state.heading = meta.heading;
        state.playTime = +meta.playTime || 0;
        state.zonesDone = Array.isArray(meta.zonesDone) ? meta.zonesDone : [];
        state.won = !!meta.won;
        chunks.forEach(([k, v]) => SNOW.snow.setChunk(k, v instanceof Uint8Array ? v : new Uint8Array(v)));
        resolve(true);
      };
      tx.onerror = () => resolve(false);
    });
  }

  let saving = false;
  function save() {
    if (!db || saving || SNOW.skipSave) return Promise.resolve(false);
    saving = true;
    return new Promise(resolve => {
      let tx;
      try { tx = db.transaction(['meta', 'chunks'], 'readwrite'); } catch (e) { saving = false; return resolve(false); }
      tx.objectStore('meta').put({
        version: C.saveVersion, money: state.money, totalEarned: state.totalEarned,
        owned: Object.keys(state.owned).filter(k => state.owned[k]), equipped: state.equipped,
        up: state.up, x: state.x, z: state.z, heading: state.heading, playTime: state.playTime,
        zonesDone: state.zonesDone, won: state.won, savedAt: Date.now()
      }, 'progress');
      const store = tx.objectStore('chunks');
      const dirty = Array.from(SNOW.snow.saveDirty);
      SNOW.snow.saveDirty.clear();
      dirty.forEach(ci => store.put(SNOW.snow.getChunk(ci), ci));
      tx.oncomplete = () => { saving = false; resolve(true); };
      tx.onerror = tx.onabort = () => { saving = false; dirty.forEach(ci => SNOW.snow.saveDirty.add(ci)); resolve(false); };
    });
  }

  function reset() {
    SNOW.skipSave = true;
    if (db) db.close();
    return new Promise(resolve => {
      if (!window.indexedDB) return resolve();
      const req = indexedDB.deleteDatabase(C.dbName);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  }

  SNOW.state = state;
  SNOW.tool = tool;
  SNOW.upgradeMult = upgradeMult;
  SNOW.upgradeCost = upgradeCost;
  SNOW.load = load;
  SNOW.save = save;
  SNOW.resetSave = reset;
  SNOW.canSave = () => !!db;
})();
