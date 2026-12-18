// Game state + saving to IndexedDB (one small record for progress, one 1 KB record per changed chunk).
(function () {
  const C = SNOW.CONFIG;
  const T0 = SNOW.CONFIG.worldSize / 2;
  const LAYOUT = 2;          // town layout version (2 = the outer districts are towns)

  const state = {
    money: 0,
    totalEarned: 0,
    owned: { hands: true },
    equipped: 'hands',
    toolUp: {},              // per-machine upgrade levels: { truck: { speed: 2, power: 1, width: 0 } }
    staff: [],               // hired people: { role: 'crew' | 'hunter' | ..., name, tool (crew only) }
    gadgets: {},             // gadgets you own: { horn: true }
    quests: { active: [], next: 15, story: 0, done: 0, inbox: [] },
    x: T0, z: T0 + 12, heading: Math.PI,
    playTime: 0,
    zonesDone: [],
    open: null,
    won: false,
    treasures: [],           // indices of the buried treasures you've dug up
    tut: 0,                  // guided-start step (saves from before it existed skip it)
    unlocks: { upgrades: false, staff: false, gadgets: false }, // Shop tabs revealed so far
    biz: { rank: null, hist: [], best: 0 },                      // business rank + income history (js/business.js)
    fin: { fuel: {}, cond: {}, ref: 0 },                         // fuel + condition per machine (js/finance.js)
    con: null,                                                   // contracts + reputation (js/contracts.js)
    fac: { plots: [], branches: [] },                            // campus facilities + branch offices (js/facilities.js)
    res: { lv: {}, cur: null }                                   // research levels (js/facilities.js)
  };

  function tool(id) { return C.tools.find(t => t.id === (id || state.equipped)) || C.tools[0]; }
  // ---------- per-machine upgrades ----------
  function upLevel(toolId, upId) { const u = state.toolUp[toolId]; return u ? (u[upId] | 0) : 0; }
  // The machine's stats including its upgrades
  function toolStats(id) {
    const t = tool(id), m = {};
    C.toolUpgrades.forEach(u => { m[u.id] = 1 + u.per * upLevel(t.id, u.id); });
    const mech = staffBonus('mechanic');
    return { speed: t.speed * m.speed * mech, power: t.power * m.power * mech, width: t.width * m.width, length: t.length, push: t.push };
  }
  function toolUpCost(toolId, upId) {
    const t = tool(toolId), u = C.toolUpgrades.find(x => x.id === upId);
    return Math.round(Math.max(C.toolUpgradeMinBase, t.price) * u.base * Math.pow(u.growth, upLevel(toolId, upId)));
  }
  // ---------- staff ----------
  const SF = C.staff;
  const staffCount = role => state.staff.reduce((n, m) => n + (m.role === role ? 1 : 0), 0);
  const roleDef = role => SF.roles.find(r => r.id === role);
  // multiplier from specialists (mechanic, agent, foreman): 1 + per × how many you have
  function staffBonus(role) { const r = roleDef(role); return 1 + (r && r.per || 0) * staffCount(role); }
  function hireCost(role) {
    if (role === 'crew') return Math.round(SF.crewPrice * Math.pow(SF.crewGrowth, staffCount('crew')));
    const r = roleDef(role); return Math.round(r.price * Math.pow(r.growth, staffCount(role)));
  }
  function staffMax(role) { return role === 'crew' ? SF.crewMax : roleDef(role).max; }
  // The next machine a crew member can be given: one step up, allowed once your own best machine is at least
  // SF.gearGap steps above it. gearNeeds = the machine you'd need to own to unlock their next one.
  const bestOwned = () => { let b = 0; C.tools.forEach((t, k) => { if (state.owned[t.id]) b = k; }); return b; };
  function nextGear(member) {
    const i = C.tools.findIndex(t => t.id === member.tool), nx = C.tools[i + 1];
    return nx && i + 1 <= bestOwned() - SF.gearGap ? nx : null;
  }
  function gearNeeds(member) { const i = C.tools.findIndex(t => t.id === member.tool); return C.tools[i + 1 + SF.gearGap] || null; }
  const gearCost = t => Math.round(t.price * SF.gearCost);
  function newName() {
    const used = new Set(state.staff.map(m => m.name));
    const free = SF.names.filter(n => !used.has(n));
    return free.length ? free[(Math.random() * free.length) | 0] : 'Helper ' + (state.staff.length + 1);
  }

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
    // Saves from before the district redesign can't be used with the new town: remove them
    (C.oldDbNames || []).forEach(n => { try { indexedDB.deleteDatabase(n); } catch (e) { /* ignore */ } });
    db = await open();
    let local = db ? await readLocal() : null;
    // a game site's cloud save wins if it is newer (e.g. played on another device)
    const cloud = readCloud();
    if (local && (!local.meta || local.meta.version !== C.saveVersion)) local = null;
    const pick = cloud && (!local || (+cloud.meta.savedAt || 0) > (+local.meta.savedAt || 0)) ? cloud : local;
    if (!pick) return false;
    applyMeta(pick.meta, pick.chunks);
    pick.chunks.forEach(([k]) => everChanged.add(+k));
    if (pick === cloud && db) pick.chunks.forEach(([k]) => SNOW.snow.saveDirty.add(+k)); // copy into this browser too
    return true;
  }
  function readLocal() {
    return new Promise(resolve => {
      let tx;
      try { tx = db.transaction(['meta', 'chunks'], 'readonly'); } catch (e) { return resolve(null); }
      let meta = null;
      tx.objectStore('meta').get('progress').onsuccess = e => { meta = e.target.result || null; };
      const chunks = [];
      tx.objectStore('chunks').openCursor().onsuccess = e => {
        const cur = e.target.result;
        if (cur) { chunks.push([cur.key, cur.value]); cur.continue(); }
      };
      tx.oncomplete = () => resolve(meta ? { meta, chunks } : null);
      tx.onerror = () => resolve(null);
    });
  }

  // ---------- cloud save on game sites (SNOW.portal.storage: localStorage-like, small) ----------
  // Progress is stored as JSON; the snow as the changed chunks, run-length encoded and base64'd.
  const CLOUD_META = 'snowday.meta', CLOUD_SNOW = 'snowday.snow', CLOUD_MAX = 900000;
  const everChanged = new Set();   // every chunk that differs from fresh snow
  function rle(bytes, out) {
    for (let i = 0; i < bytes.length;) {
      const v = bytes[i]; let n = 1;
      while (i + n < bytes.length && bytes[i + n] === v && n < 255) n++;
      out.push(n, v); i += n;
    }
  }
  function encodeSnow() {
    const out = [];
    everChanged.forEach(ci => {
      const pairs = []; rle(SNOW.snow.getChunk(ci), pairs);
      out.push(ci & 255, ci >> 8, pairs.length & 255, pairs.length >> 8);
      for (let i = 0; i < pairs.length; i++) out.push(pairs[i]);
    });
    let bin = '';
    for (let i = 0; i < out.length; i += 8192) bin += String.fromCharCode.apply(null, out.slice(i, i + 8192));
    return btoa(bin);
  }
  function decodeSnow(b64) {
    const bin = atob(b64), chunks = [], CT2 = SNOW.snow.CT * SNOW.snow.CT;
    for (let i = 0; i + 4 <= bin.length;) {
      const ci = bin.charCodeAt(i) | bin.charCodeAt(i + 1) << 8, len = bin.charCodeAt(i + 2) | bin.charCodeAt(i + 3) << 8;
      i += 4;
      const data = new Uint8Array(CT2); let o = 0;
      for (let j = 0; j < len; j += 2) { const n = bin.charCodeAt(i + j), v = bin.charCodeAt(i + j + 1); data.fill(v, o, Math.min(CT2, o + n)); o += n; }
      i += len;
      if (o === CT2) chunks.push([ci, data]);
    }
    return chunks;
  }
  function readCloud() {
    const st = SNOW.portal && SNOW.portal.storage;
    if (!st) return null;
    try {
      const m = st.getItem(CLOUD_META);
      if (!m) return null;
      const meta = JSON.parse(m);
      if (!meta || meta.version !== C.saveVersion) return null;
      const sn = st.getItem(CLOUD_SNOW);
      return { meta, chunks: sn ? decodeSnow(sn) : [] };
    } catch (e) { return null; }
  }
  let cloudAt = 0;
  function saveCloud(meta, force) {
    const st = SNOW.portal && SNOW.portal.storage;
    if (!st) return false;
    const now = performance.now();
    if (!force && now - cloudAt < (C.portal.cloudEvery || 30) * 1000) return false;
    cloudAt = now;
    try {
      st.setItem(CLOUD_META, JSON.stringify(meta));
      const sn = encodeSnow();
      if (sn.length <= CLOUD_MAX) st.setItem(CLOUD_SNOW, sn); // too big: progress is still saved, snow stays in this browser
      return true;
    } catch (e) { return false; }
  }

  function applyMeta(meta, chunks) {
        state.money = Math.max(0, +meta.money || 0);
        state.totalEarned = Math.max(0, +meta.totalEarned || 0);
        // the Orbital Heat Lance became the Inferno Flamethrower Truck
        const rename = id => id === 'orbital' ? 'flame' : id;
        state.owned = { hands: true };
        (meta.owned || []).forEach(id => { id = rename(id); if (C.tools.some(t => t.id === id)) state.owned[id] = true; });
        state.equipped = state.owned[rename(meta.equipped)] ? rename(meta.equipped) : 'hands';
        if (meta.toolUp && meta.toolUp.orbital) { meta.toolUp.flame = meta.toolUp.orbital; }
        // Per-machine upgrades and workers (new in v3 of the game; older saves simply have none)
        state.toolUp = {};
        if (meta.toolUp) C.tools.forEach(t => {
          const src = meta.toolUp[t.id]; if (!src) return;
          const o = {}; C.toolUpgrades.forEach(u => { o[u.id] = Math.max(0, Math.min(u.max, src[u.id] | 0)); });
          state.toolUp[t.id] = o;
        });
        state.staff = [];
        if (Array.isArray(meta.staff)) meta.staff.forEach(m => {
          if (!m || typeof m.name !== 'string') return;
          if (m.role === 'crew') {
            const a = m.assign && (m.assign.type === 'zone' && Number.isInteger(m.assign.zi) ? { type: 'zone', zi: m.assign.zi } : m.assign.type === 'contract' ? { type: 'contract', id: String(m.assign.id) } : null);
            state.staff.push({ role: 'crew', name: m.name, tool: C.tools.some(t => t.id === m.tool) ? m.tool : 'shovel', assign: a || null });
          }
          else if (roleDef(m.role)) state.staff.push({ role: m.role, name: m.name });
        });
        else if (meta.workers) {
          // older saves: worker kinds become crew members with the machine that kind used
          const was = { kid: 'shovel', teen: 'blower', driver: 'truck', jetcrew: 'jet' };
          Object.keys(was).forEach(k => { for (let i = 0; i < Math.min(3, meta.workers[k] | 0); i++) state.staff.push({ role: 'crew', name: newName(), tool: was[k] }); });
        }
        state.gadgets = {};
        if (meta.gadgets) C.gadgets.forEach(g => { if (meta.gadgets[g.id]) state.gadgets[g.id] = true; });
        if (meta.quests && Array.isArray(meta.quests.active)) {
          const q = meta.quests;
          state.quests = { active: q.active.slice(0, 6), next: +q.next || 20, story: q.story | 0, done: q.done | 0, inbox: Array.isArray(q.inbox) ? q.inbox.slice(-30) : [] };
        }
        // The old global upgrades (Warm Boots, Better Grip) were replaced by per-machine upgrades: refund them
        if (meta.up) {
          let refund = 0;
          [['boots', 50], ['grip', 100]].forEach(([id, base]) => { for (let l = 0; l < (meta.up[id] | 0); l++) refund += base * Math.pow(5, l); });
          if (refund > 0) { state.money += refund; state.refunded = refund; }
        }
        if (isFinite(meta.x) && isFinite(meta.z)) { state.x = meta.x; state.z = meta.z; }
        if (isFinite(meta.heading)) state.heading = meta.heading;
        state.playTime = +meta.playTime || 0;
        state.zonesDone = Array.isArray(meta.zonesDone) ? meta.zonesDone : [];
        state.won = !!meta.won;
        state.treasures = Array.isArray(meta.treasures) ? meta.treasures.filter(n => Number.isInteger(n) && n >= 0) : [];
        state.tut = meta.tut == null ? 99 : meta.tut | 0;
        state.open = meta.open == null ? null : meta.open | 0;
        if (meta.fin && typeof meta.fin === 'object') state.fin = { fuel: meta.fin.fuel || {}, cond: meta.fin.cond || {}, ref: +meta.fin.ref || 0, told: !!meta.fin.told, live: !!meta.fin.live };
        if (meta.con && typeof meta.con === 'object' && Array.isArray(meta.con.active)) state.con = meta.con;
        if (meta.fac && typeof meta.fac === 'object') state.fac = { plots: Array.isArray(meta.fac.plots) ? meta.fac.plots : [], branches: Array.isArray(meta.fac.branches) ? meta.fac.branches : [] };
        if (meta.res && typeof meta.res === 'object') state.res = { lv: meta.res.lv || {}, cur: meta.res.cur || null };
        if (meta.biz && typeof meta.biz === 'object') state.biz = { rank: meta.biz.rank == null ? null : meta.biz.rank | 0, hist: Array.isArray(meta.biz.hist) ? meta.biz.hist : [], best: +meta.biz.best || 0 };
        // saves from before gradual unlocks already know every tab
        const all = meta.unlocks == null;
        state.unlocks = { upgrades: all || !!(meta.unlocks && meta.unlocks.upgrades), staff: all || !!(meta.unlocks && meta.unlocks.staff), gadgets: all || !!(meta.unlocks && meta.unlocks.gadgets) };
        // Saves from before the outer districts became towns (Station Hill, Uptown, Westbrook): their snow is fresh
        const rebuilt = (meta.layout | 0) < LAYOUT;
        if (rebuilt && chunks.some(([k]) => true)) state.layoutMoved = true;
        chunks.forEach(([k, v]) => SNOW.snow.setChunk(k, v instanceof Uint8Array ? v : new Uint8Array(v), rebuilt ? 4 : null));
  }

  let saving = false;
  function save(force) {
    if (saving || SNOW.skipSave) return Promise.resolve(false);
    const meta = {
        version: C.saveVersion, money: state.money, totalEarned: state.totalEarned,
        owned: Object.keys(state.owned).filter(k => state.owned[k]), equipped: state.equipped,
        toolUp: state.toolUp, staff: state.staff, gadgets: state.gadgets, quests: state.quests, x: state.x, z: state.z, heading: state.heading, playTime: state.playTime,
        zonesDone: state.zonesDone, layout: LAYOUT, open: state.open, won: state.won, treasures: state.treasures, tut: state.tut, unlocks: state.unlocks, biz: state.biz, fin: state.fin, con: state.con, fac: state.fac, res: state.res, savedAt: Date.now()
    };
    SNOW.snow.saveDirty.forEach(ci => everChanged.add(ci));
    const cloudOk = saveCloud(meta, force === true);
    if (!db) { SNOW.snow.saveDirty.clear(); return Promise.resolve(cloudOk); }
    saving = true;
    return new Promise(resolve => {
      let tx;
      try { tx = db.transaction(['meta', 'chunks'], 'readwrite'); } catch (e) { saving = false; return resolve(false); }
      tx.objectStore('meta').put(meta, 'progress');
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
    const st = SNOW.portal && SNOW.portal.storage;
    if (st) { try { st.removeItem(CLOUD_META); st.removeItem(CLOUD_SNOW); } catch (e) { /* ignore */ } }
    if (db) db.close();
    return new Promise(resolve => {
      if (!window.indexedDB) return resolve();
      const req = indexedDB.deleteDatabase(C.dbName);
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  }

  SNOW.state = state;
  SNOW.tool = tool;
  SNOW.upLevel = upLevel;
  SNOW.toolStats = toolStats;
  SNOW.toolUpCost = toolUpCost;
  Object.assign(SNOW, { staffCount, staffBonus, hireCost, staffMax, nextGear, gearNeeds, gearCost, newName, roleDef });
  SNOW.load = load;
  SNOW.save = save;
  SNOW.resetSave = reset;
  SNOW.canSave = () => !!db || !!(SNOW.portal && SNOW.portal.storage);
})();
