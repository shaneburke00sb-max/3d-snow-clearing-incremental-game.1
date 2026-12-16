// Game state + save/load to localStorage.
(function () {
  const C = SNOW.CONFIG;
  const N = C.grid * C.grid;

  const state = {
    money: 0,
    totalEarned: 0,
    owned: { hands: true },
    equipped: 'hands',
    snow: new Float32Array(N).fill(1) // depth per cell, 0..1
  };

  function encodeSnow(arr) {
    const bytes = new Uint8Array(arr.length);
    for (let i = 0; i < arr.length; i++) bytes[i] = Math.round(Math.max(0, Math.min(1, arr[i])) * 255);
    let s = '';
    for (let i = 0; i < bytes.length; i += 4096) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
    }
    return btoa(s);
  }

  function decodeSnow(b64, out) {
    const s = atob(b64);
    if (s.length !== out.length) return false;
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) / 255;
    return true;
  }

  function save() {
    try {
      const data = {
        version: C.saveVersion,
        money: state.money,
        totalEarned: state.totalEarned,
        owned: Object.keys(state.owned).filter(k => state.owned[k]),
        equipped: state.equipped,
        grid: C.grid,
        snow: encodeSnow(state.snow),
        savedAt: Date.now()
      };
      localStorage.setItem(C.saveKey, JSON.stringify(data));
      return true;
    } catch (e) {
      return false; // storage full / disabled (private mode): play on without saving
    }
  }

  function load() {
    let raw;
    try { raw = localStorage.getItem(C.saveKey); } catch (e) { return false; }
    if (!raw) return false;
    try {
      const d = JSON.parse(raw);
      if (!d || d.version !== C.saveVersion) return false;
      state.money = Math.max(0, Number(d.money) || 0);
      state.totalEarned = Math.max(0, Number(d.totalEarned) || 0);
      state.owned = { hands: true };
      (d.owned || []).forEach(id => { if (C.tools.some(t => t.id === id)) state.owned[id] = true; });
      state.equipped = state.owned[d.equipped] ? d.equipped : 'hands';
      if (d.grid === C.grid && typeof d.snow === 'string') {
        const tmp = new Float32Array(N);
        if (decodeSnow(d.snow, tmp)) state.snow.set(tmp);
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function reset() {
    try { localStorage.removeItem(C.saveKey); } catch (e) { /* ignore */ }
  }

  function tool(id) { return C.tools.find(t => t.id === (id || state.equipped)); }

  SNOW.state = state;
  SNOW.save = save;
  SNOW.load = load;
  SNOW.resetSave = reset;
  SNOW.tool = tool;
})();
