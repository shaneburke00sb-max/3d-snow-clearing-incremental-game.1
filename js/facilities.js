// Your campus (the block east of the depot): build facilities on a limited number of plots, so you have to
// choose (8 kinds, at most 6 plots). Branch offices in the bigger districts. Research at the R&D Lab.
(function () {
  const C = SNOW.CONFIG, FA = C.facilities, RS = C.research, state = SNOW.state, W = SNOW.world;
  const fmt = v => SNOW.ui.fmt(v);
  const data = () => state.fac || (state.fac = { plots: [], branches: [] });
  const rdata = () => state.res || (state.res = { lv: {}, cur: null });
  const def = id => FA.list.find(f => f.id === id);
  const bestPrice = () => { let p = 0; C.tools.forEach(t => { if (state.owned[t.id]) p = Math.max(p, t.price); }); return p; };
  const priceOf = f => Math.round(Math.max(f.base, f.priceMult * bestPrice()));
  const plotsOpen = () => FA.plotsAtRank[SNOW.business.rank] || 0;
  const unlocked = () => SNOW.business.rank >= FA.unlockRank;
  const has = id => data().plots.includes(id);

  // ---------- campus buildings ----------
  const iconTex = {};
  function signTex(icon, color) {
    const key = icon + color;
    if (iconTex[key]) return iconTex[key];
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#' + color.toString(16).padStart(6, '0'); g.stroke();
    g.font = '72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(icon, 64, 70);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return (iconTex[key] = t);
  }
  const built = new Map();    // plot index -> { group, collider }
  function buildModel(f) {
    const g = new THREE.Group(), box = W.box, col = f.color;
    const h = f.id === 'lab' ? 6 : f.id === 'office' || f.id === 'marketing' ? 7.5 : 5;
    box(10, h, 11, col, 0, 0, 0, g);
    box(10.4, 0.5, 11.4, 0xf3f7fd, 0, h, 0, g);
    if (f.id === 'garage') { box(7, 3.6, 0.3, 0xf2f2f2, 0, 0, 5.5, g); for (let i = 0; i < 4; i++) box(6.8, 0.12, 0.35, 0xb0b8c4, 0, 0.6 + i * 0.8, 5.6, g); }
    else if (f.id === 'fueldepot') {
      [-2.4, 2.4].forEach(x => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 6, 14), W.mat(0xf2f2f2)); m.rotation.x = Math.PI / 2; m.position.set(x, h + 2.1, 0); g.add(m); });
      box(2, 1.8, 1, 0xff4b3b, 3.2, 0, 6.2, g);
    } else if (f.id === 'lab') {
      const d = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), W.mat(0xdff6f2)); d.position.set(0, h + 0.4, -1); g.add(d);
      box(0.3, 3, 0.3, 0x9aa6b8, 3.5, h, 3.5, g);
    } else if (f.id === 'saltbarn') {
      const d = new THREE.Mesh(new THREE.ConeGeometry(5.6, 6, 10), W.mat(0xeee6d8)); d.position.set(0, h + 3, 0); g.add(d);
    } else if (f.id === 'training') {
      box(8, 0.2, 3, 0xffd43a, 0, 0, 7.2, g); [-3, 0, 3].forEach(x => box(0.5, 1.2, 0.5, 0xff7a3c, x, 0, 7.2, g));
    } else if (f.id === 'breakroom') {
      box(3, 2, 0.2, 0x8fd8ff, -2.5, 1.5, 5.5, g); box(3, 2, 0.2, 0x8fd8ff, 2.5, 1.5, 5.5, g);
      const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 2.4, 8), W.mat(0x9aa6b8)); ch.position.set(3, h + 1.2, -3); g.add(ch);
    } else {
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) box(2, 1.4, 0.2, 0x8fd8ff, -3 + c * 3, 1.6 + r * 2.6, 5.5, g);
    }
    box(1.6, 2.6, 0.3, 0x5b4636, f.id === 'garage' ? 4.2 : 0, 0, 5.55, g);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ map: signTex(f.icon, col), transparent: true }));
    sign.position.set(0, h + (f.id === 'saltbarn' || f.id === 'lab' || f.id === 'fueldepot' ? 6.8 : 2.6), 0);
    g.add(sign); g.userData.sign = sign;
    g.traverse(o => { if (o.isMesh && o !== sign) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  function place(i, f, animate) {
    unplace(i);
    const p = SNOW.terrain.CAMPUS.plots[i];
    const g = buildModel(f);
    g.position.set(p.x, 0, p.z);
    W.scene.add(g);
    const col = { x: p.x, z: p.z, hw: 5, hd: 5.5, solid: true };
    SNOW.terrain.addCollider(col);
    built.set(i, { group: g, col, t: animate ? 0 : 1 });
    if (animate) { g.scale.set(1, 0.01, 1); for (let k = 0; k < 30; k++) W.spawn(p.x + (Math.random() - 0.5) * 10, 1, p.z + (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 4, 3 + Math.random() * 4, (Math.random() - 0.5) * 4, 1, 12, 0.8); }
    SNOW.workers.resetNav();
  }
  function unplace(i) {
    const b = built.get(i);
    if (!b) return;
    W.scene.remove(b.group); SNOW.terrain.removeCollider(b.col); built.delete(i);
    SNOW.workers.resetNav();
  }
  // ---------- branch offices (a cabin beside a district's gas station) ----------
  const branchBuilt = new Map();
  function branchSpot(zi) { const g = SNOW.terrain.gasStations.find(s => s.zi === zi); return g ? { x: g.x + 18, z: g.z - 20, name: 'your ' + C.zones[zi].name + ' branch' } : null; }
  function placeBranch(zi, animate) {
    if (branchBuilt.has(zi)) return;
    const s = branchSpot(zi); if (!s) return;
    const g = new THREE.Group(), box = W.box;
    box(9, 4.5, 7, 0x2f6fd0, 0, 0, 0, g); box(9.4, 0.5, 7.4, 0xf3f7fd, 0, 4.5, 0, g); box(7, 1.2, 0.3, 0xffffff, 0, 3, 3.6, g);
    box(1.4, 2.4, 0.3, 0x22324f, -2.5, 0, 3.55, g); box(3, 1.4, 0.2, 0x8fd8ff, 1.5, 1.2, 3.55, g);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: signTex('❄', 0x2f6fd0), transparent: true }));
    sign.position.set(0, 7, 0); g.add(sign); g.userData.sign = sign;
    g.position.set(s.x, 0, s.z);
    g.traverse(o => { if (o.isMesh && o !== sign) o.castShadow = true; });
    W.scene.add(g);
    const col = { x: s.x, z: s.z, hw: 4.5, hd: 3.5, solid: true };
    SNOW.terrain.addCollider(col);
    branchBuilt.set(zi, { group: g, t: animate ? 0 : 1 });
    if (animate) g.scale.set(1, 0.01, 1);
    SNOW.workers.resetNav();
  }
  const branchPrice = () => Math.round(Math.max(FA.branch.base, FA.branch.priceMult * bestPrice()));

  // ---------- buying ----------
  function build(id) {
    const f = def(id), d = data(), price = priceOf(f);
    if (has(id) || d.plots.length >= plotsOpen() || state.money < price) return;
    state.money -= price;
    const slot = SNOW.terrain.CAMPUS.plots.findIndex((_, i) => !built.has(i));
    d.plots.push(id);
    place(slot, f, true);
    SNOW.audio.buy && SNOW.audio.buy(); SNOW.feel.confetti(SNOW.terrain.CAMPUS.plots[slot].x, 6, SNOW.terrain.CAMPUS.plots[slot].z, 40);
    SNOW.ui.toast(f.icon + ' ' + f.name + ' built on your campus! ' + f.desc, true);
    SNOW.business.render(); SNOW.save();
  }
  function demolish(id) {
    const d = data(), k = d.plots.indexOf(id), f = def(id);
    if (k < 0) return;
    if (id === 'lab' && rdata().cur) { SNOW.ui.toast('The lab is busy researching. Wait for it to finish first.'); return; }
    const refund = Math.round(priceOf(f) * FA.refund);
    d.plots.splice(k, 1);
    rebuildAll();
    state.money += refund;
    SNOW.ui.toast('🚧 ' + f.name + ' demolished. Refund: +' + fmt(refund));
    SNOW.business.render(); SNOW.save();
  }
  function buyBranch(zi) {
    const d = data(), price = branchPrice();
    if (d.branches.includes(zi) || state.money < price || !SNOW.permits.isOpen(zi)) return;
    state.money -= price;
    d.branches.push(zi);
    placeBranch(zi, true);
    SNOW.audio.buy && SNOW.audio.buy();
    SNOW.ui.toast('❄ New Snow Day Co. branch in ' + C.zones[zi].name + '! Fill up and repair there; crew you send to ' + C.zones[zi].name + ' work 15% faster.', true);
    SNOW.business.render(); SNOW.save();
  }
  function rebuildAll() {
    Array.from(built.keys()).forEach(unplace);
    data().plots.forEach((id, i) => place(i, def(id), false));
  }
  function init() {
    const d = data();
    d.plots = d.plots.filter(id => def(id));
    rebuildAll();
    d.branches.forEach(zi => placeBranch(zi, false));
  }
  function servicePoints() {
    const pts = [], P = SNOW.terrain.CAMPUS.plots;
    data().plots.forEach((id, i) => {
      if (id === 'garage') pts.push({ x: P[i].x, z: P[i].z + 8, r: 10, fuel: false, repair: true, name: 'your Repair Garage' });
      if (id === 'fueldepot') pts.push({ x: P[i].x, z: P[i].z + 8, r: 10, fuel: true, repair: false, name: 'your Fuel Depot' });
    });
    data().branches.forEach(zi => { const s = branchSpot(zi); if (s) pts.push({ x: s.x, z: s.z + 6, r: 14, fuel: true, repair: true, name: s.name }); });
    return pts;
  }

  // ---------- research ----------
  const rdef = id => RS.list.find(r => r.id === id);
  const level = id => (state.res && state.res.lv[id]) | 0;
  const rPrice = id => Math.round(Math.max(RS.base, RS.priceMult * bestPrice()) * Math.pow(RS.growth, level(id)));
  const rTime = id => RS.time * (level(id) + 1);
  function startResearch(id) {
    const r = rdata();
    if (!has('lab') || r.cur || level(id) >= RS.max) return;
    const price = rPrice(id);
    if (state.money < price) return;
    state.money -= price;
    r.cur = { id, t: 0, need: rTime(id) };
    SNOW.audio.buy && SNOW.audio.buy();
    SNOW.ui.toast('🧪 Researching ' + rdef(id).name + ' (' + Math.round(r.cur.need) + ' s)…');
    SNOW.business.render(); SNOW.save();
  }

  // ---------- per frame ----------
  let rt = 0;
  function update(dt) {
    built.forEach(b => { if (b.t < 1) { b.t = Math.min(1, b.t + dt * 1.5); const e = 1 - Math.pow(1 - b.t, 3); b.group.scale.set(1, 0.01 + e * 0.99, 1); } });
    branchBuilt.forEach(b => { if (b.t < 1) { b.t = Math.min(1, b.t + dt * 1.5); b.group.scale.set(1, 0.01 + b.t * 0.99, 1); } });
    const cam = W.camera;
    built.forEach(b => b.group.userData.sign.quaternion.copy(cam.quaternion));
    branchBuilt.forEach(b => b.group.userData.sign.quaternion.copy(cam.quaternion));
    const r = rdata();
    if (r.cur) {
      if (!has('lab')) { r.cur = null; return; }
      r.cur.t += dt;
      rt -= dt;
      if (r.cur.t >= r.cur.need) {
        const id = r.cur.id; r.lv[id] = level(id) + 1; r.cur = null;
        SNOW.ui.toast('🧪 Research done: ' + rdef(id).name + ' level ' + r.lv[id] + '! ' + rdef(id).desc, true);
        SNOW.audio.achievement && SNOW.audio.achievement();
        SNOW.business.render(); SNOW.save();
      } else if (rt <= 0) { rt = 1; SNOW.business.render(true); }
    }
  }

  // ---------- company tabs ----------
  function renderCampus() {
    if (!unlocked()) return '<p class="small empty">Your campus opens once Snow Day Co. is a <b>' + C.business.ranks[FA.unlockRank].name + '</b>. You\'ll build facilities on the lot next to the depot.</p>';
    const d = data(), open = plotsOpen(), nextR = FA.plotsAtRank.findIndex((n, r) => n > open && r > SNOW.business.rank);
    let h = '<p class="small">Build facilities on the lot next to the depot. Plots in use: <b>' + d.plots.length + '/' + open + '</b>' +
      (nextR > 0 ? ' (another plot at rank ' + C.business.ranks[nextR].name + ')' : '') + '. There are more facilities than plots, so choose! Demolishing refunds ' + Math.round(FA.refund * 100) + '%.</p><div class="facs">';
    FA.list.forEach(f => {
      const own = has(f.id), price = priceOf(f);
      h += '<div class="fcard' + (own ? ' own' : '') + '"><span class="ico">' + f.icon + '</span><b>' + f.name + '</b><small>' + f.desc + '</small>' +
        (own ? '<button type="button" class="ghost" data-demo="' + f.id + '">Demolish (+' + fmt(Math.round(price * FA.refund)) + ')</button>'
          : '<button type="button" class="buy" data-build="' + f.id + '"' + (d.plots.length >= open || state.money < price ? ' disabled' : '') + '>' + (d.plots.length >= open ? 'No free plot' : 'Build ' + fmt(price)) + '</button>') + '</div>';
    });
    h += '</div><h3 class="sub">Branch offices</h3><p class="small">A small office beside a district\'s gas station: fill up and repair there, and crew you send to that district work 15% faster.</p><div class="facs">';
    FA.branch.zones.forEach(zi => {
      const own = d.branches.includes(zi), open2 = SNOW.permits.isOpen(zi), price = branchPrice();
      h += '<div class="fcard' + (own ? ' own' : '') + '"><span class="ico">❄</span><b>' + C.zones[zi].name + ' branch</b><small>' + (own ? 'Open for business' : open2 ? 'Next to Gas \'n\' Go' : '🔒 Win the district\'s contract first') + '</small>' +
        (own ? '' : '<button type="button" class="buy" data-branch="' + zi + '"' + (!open2 || state.money < price ? ' disabled' : '') + '>Open ' + fmt(price) + '</button>') + '</div>';
    });
    return h + '</div>';
  }
  function renderResearch() {
    if (!has('lab')) return '<p class="small empty">Build an <b>🧪 R&D Lab</b> on your campus to start researching long-term upgrades.</p>';
    const r = rdata();
    let h = '';
    if (r.cur) {
      const d = rdef(r.cur.id), f = r.cur.t / r.cur.need;
      h += '<div class="kcard active"><span class="ico">' + d.icon + '</span><div class="body"><b>Researching ' + d.name + ' (level ' + (level(d.id) + 1) + ')</b><i class="abar"><i style="width:' + (f * 100).toFixed(0) + '%"></i></i><small>' + Math.ceil(r.cur.need - r.cur.t) + ' s left (only while you play)</small></div></div>';
    } else h += '<p class="small">Pick a project. One at a time; it runs while you play.</p>';
    ['Machines', 'Crew', 'Business'].forEach(gname => {
      h += '<h3 class="sub">' + gname + '</h3><div class="facs">';
      RS.list.filter(x => x.group === gname).forEach(x => {
        const L = level(x.id), maxed = L >= RS.max, price = rPrice(x.id);
        h += '<div class="fcard' + (L ? ' own' : '') + '"><span class="ico">' + x.icon + '</span><b>' + x.name + ' <em>' + L + '/' + RS.max + '</em></b><small>' + x.desc + '</small>' +
          (maxed ? '<button type="button" class="ghost" disabled>Maxed</button>' : '<button type="button" class="buy" data-res="' + x.id + '"' + (r.cur || state.money < price ? ' disabled' : '') + '>' + fmt(price) + ' · ' + rTime(x.id) + ' s</button>') + '</div>';
      });
      h += '</div>';
    });
    return h;
  }
  function bind(root) {
    root.querySelectorAll('[data-build]').forEach(b => b.addEventListener('click', () => build(b.dataset.build)));
    root.querySelectorAll('[data-demo]').forEach(b => b.addEventListener('click', () => demolish(b.dataset.demo)));
    root.querySelectorAll('[data-branch]').forEach(b => b.addEventListener('click', () => buyBranch(+b.dataset.branch)));
    root.querySelectorAll('[data-res]').forEach(b => b.addEventListener('click', () => startResearch(b.dataset.res)));
  }

  SNOW.facilities = { init, update, has, servicePoints, branchAt: zi => data().branches.includes(zi), renderCampus, bind, unlocked, plotsOpen };
  SNOW.research = { level, renderResearch, get busy() { return !!rdata().cur; } };
})();
