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

  // ---------- the stages ----------
  // The buildings themselves are designed in Blender (tools/blender/objects.py -> 'depot-0' .. 'depot-6', in this
  // group's own space: the street side is -z). Here: the painted signs and the extra colliders, world coords.
  function stageExtras(s) {
    const b = D.bld, F = -b.d / 2, X = [], cols = [];
    if (s <= 1) {
      X.push(sign('wood', 8, 1.5, 0, 2.2, F - 0.75));
      if (s === 1) X.push(sign('red', 9, 1.6, 5, 4.6, -6.3));
      return { extras: X, cols };
    }
    const h = 7;
    if (s < 4) X.push(sign('red', 18, 3, 0, h + 2.4, F + 0.28));
    else if (s === 4) X.push(sign('red', 12, 2, -8, h + 1.9, F + 0.28), sign('navy', 10, 2.2, 10, 28 - 2, -5.6));
    else X.push(sign(s >= 6 ? 'gold' : 'red', 14, 2.6, 6, 44 - 5.4, -7.6));
    if (s >= 6) cols.push({ x: b.x - 22, z: b.z + 5, r: 1.5 });       // golden shovel statue
    if (s >= 3) {
      cols.push({ x: b.x + 22, z: b.z - 2, r: 5 });                 // salt dome (local -22 → world +22)
      cols.push({ x: b.x - 22, z: b.z, r: 2 });                     // fuel pump
    }
    return { extras: X, cols };
  }

  const W = () => SNOW.world;
  function show(s, animate) {
    if (s === stage) return;
    stage = s;
    if (grp) { W().scene.remove(grp); grp.traverse(o => { if (o.isMesh && o !== body) o.geometry.dispose(); }); }
    mats = [];
    const st = stageExtras(s);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    mats.push(mat);
    const mesh = new THREE.Mesh(W().model('depot-' + s).geo, mat);   // shared, cached geometry: never disposed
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
    show(s || 0, false);
  }

  SNOW.depot = { init, show, update, get stage() { return stage; } };
})();
