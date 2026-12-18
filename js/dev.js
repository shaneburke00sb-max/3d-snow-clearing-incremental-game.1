// Developer mode, for recording videos and trying things out: open the game with ?dev on the end of the address.
// - Uses its own save (separate from your real game), so nothing you do here touches your progress.
// - A panel on the left: money, any machine, crew, gadgets, open districts, business rank, teleport,
//   zoom, game speed, clear the snow around you.
// - H hides everything on screen except the game (and the +$ pop-ups) for clean recordings; H again brings it back.
// - ` (the key left of 1) hides / shows the panel.
(function () {
  if (!/[?&]dev\b/.test(location.search)) { SNOW.dev = null; return; }
  const C = SNOW.CONFIG;
  C.dbName = 'snowday-dev';       // a separate save
  SNOW.devSpeed = 1;
  const dev = { on: true };
  SNOW.dev = dev;

  function el(tag, attrs, text) {
    const e = document.createElement(tag);
    Object.assign(e, attrs || {});
    if (text != null) e.textContent = text;
    return e;
  }

  dev.init = function () {
    const S = SNOW.state, U = SNOW.ui, W = SNOW.world;
    // a new dev game skips the guided start and shows every Shop tab
    S.tut = 99;
    S.unlocks = { upgrades: true, staff: true, gadgets: true };
    SNOW.unlocks.apply();

    const panel = el('div', { id: 'dev-panel' });
    document.body.appendChild(panel);
    const badge = el('div', { id: 'dev-badge' }, 'DEV');
    document.body.appendChild(badge);
    const sec = title => { panel.appendChild(el('h4', null, title)); };
    const row = () => { const r = el('div', { className: 'dev-row' }); panel.appendChild(r); return r; };
    const btn = (r, label, fn) => { const b = el('button', { type: 'button' }, label); b.addEventListener('click', () => { fn(); refresh(); }); r.appendChild(b); return b; };
    const select = (r, opts, fn) => {
      const s = el('select');
      opts.forEach(([v, t]) => s.appendChild(el('option', { value: v }, t)));
      s.addEventListener('change', () => { fn(s.value); refresh(); });
      r.appendChild(s); return s;
    };

    const head = el('div', { className: 'dev-head' });
    head.appendChild(el('b', null, '🛠 Developer'));
    const hideBtn = el('button', { type: 'button', title: 'Hide panel (`)' }, '–');
    head.appendChild(hideBtn);
    panel.appendChild(head);
    hideBtn.addEventListener('click', () => panel.classList.toggle('mini'));

    // ---- money
    sec('Money');
    let r = row();
    [['+$1K', 1e3], ['+$1M', 1e6], ['+$1B', 1e9], ['+$1T', 1e12]].forEach(([l, v]) => btn(r, l, () => { S.money += v; }));

    // ---- machine
    sec('Machine');
    r = row();
    const toolSel = select(r, C.tools.map(t => [t.id, t.name]), id => {
      // own everything up to it, then equip it
      for (const t of C.tools) { S.owned[t.id] = true; if (t.id === id) break; }
      S.equipped = id;
      SNOW.player.equipVisuals(); U.updateChip();
      zoom.value = Math.round(C.tools.find(t => t.id === id).view || 20);
    });
    r = row();
    btn(r, 'Max upgrades', () => { const o = {}; C.toolUpgrades.forEach(u => { o[u.id] = u.max; }); S.toolUp[S.equipped] = o; U.updateChip(); });
    btn(r, 'Full fuel', () => { if (S.fin) { S.fin.fuel[S.equipped] = 1; S.fin.cond[S.equipped] = 1; } });

    // ---- crew
    sec('Crew');
    r = row();
    const crewSel = select(r, C.tools.filter(t => t.id !== 'hands').map(t => [t.id, t.name]), () => {});
    btn(r, '+3 crew', () => {
      for (let i = 0; i < 3 && S.staff.filter(m => m.role === 'crew').length < 12; i++) S.staff.push({ role: 'crew', name: SNOW.newName(), tool: crewSel.value, assign: null });
      SNOW.workers.sync();
    });
    r = row();
    btn(r, 'Call crew', () => SNOW.workers.callAll());
    btn(r, 'Fire all', () => { S.staff = S.staff.filter(m => m.role !== 'crew'); SNOW.workers.sync(); });

    // ---- gadgets
    sec('Gadgets');
    r = row();
    btn(r, 'All gadgets', () => { C.gadgets.forEach(g => { S.gadgets[g.id] = true; }); SNOW.gadgets.init(); });

    // ---- world
    sec('World');
    r = row();
    btn(r, 'Open all districts', () => { S.open = C.zones.length; SNOW.permits.apply(); });
    btn(r, 'Rank up', () => {
      const R = C.business.ranks, cur = SNOW.business.rank;
      if (cur + 1 < R.length) S.totalEarned = Math.max(S.totalEarned, R[cur + 1].at);
    });
    r = row();
    btn(r, 'Clear 15 m around me', () => {
      const p = SNOW.player.pos;
      for (let a = 0; a < 60; a++) SNOW.snow.clearFootprint('circle', p.x, p.z, 1, 0, 30, 30, 99);
    });

    // ---- teleport
    sec('Go to');
    r = row();
    const places = [['', 'Choose a place…'], ['home', 'Your house'], ['depot', 'Your depot']];
    const zc = zoneCenters();
    C.zones.forEach((z, i) => { if (zc[i]) places.push(['z' + i, z.name]); });
    const placeSel = select(r, places, v => {
      if (!v) return;
      const T = SNOW.terrain;
      const at = v === 'home' ? T.START : v === 'depot' ? { x: T.DEPOT.door.x, z: T.DEPOT.door.z + 8 } : zc[+v.slice(1)];
      S.x = at.x; S.z = at.z; SNOW.player.pos.set(at.x, 0, at.z);
      if (v[0] === 'z' && +v.slice(1) >= S.open) { S.open = +v.slice(1) + 1; SNOW.permits.apply(); }
      SNOW.workers.callAll();
      placeSel.value = '';
    });

    // ---- camera + time
    sec('Camera & speed');
    r = row();
    r.appendChild(el('span', null, 'Zoom'));
    const zoom = el('input', { type: 'range', min: 6, max: 120, step: 1, value: 20 });
    zoom.addEventListener('input', () => W.setView(+zoom.value));
    r.appendChild(zoom);
    r = row();
    r.appendChild(el('span', null, 'Speed'));
    const speedSel = select(r, [['1', '1×'], ['0.5', '½× (slow-mo)'], ['2', '2×'], ['4', '4×']], v => { SNOW.devSpeed = +v; });
    r = row();
    btn(r, 'Hide screen (H)', toggleClean);
    btn(r, 'Hide +$', () => document.body.classList.toggle('dev-nopops'));

    // ---- save
    sec('Dev save');
    r = row();
    btn(r, 'Start over', async () => {
      if (!confirm('Wipe the developer save and start a new dev game? (Your real game is not touched.)')) return;
      await SNOW.resetSave(); location.reload();
    });

    const info = el('div', { className: 'dev-info' });
    panel.appendChild(info);
    function refresh() {
      toolSel.value = S.equipped;
      info.textContent = U.fmt(S.money) + ' · ' + S.staff.filter(m => m.role === 'crew').length + ' crew · ' +
        (SNOW.business.rank != null ? C.business.ranks[SNOW.business.rank].name : '');
    }
    setInterval(refresh, 1000);
    refresh();

    function toggleClean() { document.body.classList.toggle('dev-clean'); }
    window.addEventListener('keydown', e => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === 'KeyH' && !e.repeat) toggleClean();
      if (e.code === 'Backquote' && !e.repeat) panel.classList.toggle('gone');
    });
  };

  // a point near the middle of each district (sampled from the map)
  function zoneCenters() {
    const S = SNOW.snow, step = 16, sum = {};
    for (let tz = 0; tz < S.G; tz += step) for (let tx = 0; tx < S.G; tx += step) {
      const z = S.tileZone(tx, tz);
      const o = sum[z] || (sum[z] = { x: 0, z: 0, n: 0, pts: [] });
      o.x += tx; o.z += tz; o.n++; o.pts.push([tx, tz]);
    }
    const out = [];
    Object.keys(sum).forEach(k => {
      const o = sum[k], cx = o.x / o.n, cz = o.z / o.n;
      let best = null, bd = Infinity;
      o.pts.forEach(([x, z]) => { const d = (x - cx) ** 2 + (z - cz) ** 2; if (d < bd) { bd = d; best = [x, z]; } });
      out[+k] = { x: (best[0] + 0.5) * S.TILE, z: (best[1] + 0.5) * S.TILE };
    });
    return out;
  }
})();
