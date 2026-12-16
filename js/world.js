// Renderer, camera, lights, ground, props, particles and ambient snowfall.
(function () {
  const C = SNOW.CONFIG;
  const M = C.worldSize;
  const world = {};

  // ---------- renderer / scene / camera ----------
  const canvas = document.getElementById('game');
  const small = Math.min(window.innerWidth, window.innerHeight) < 600;
  const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr);
  const SKY = 0xc4d6e6;
  renderer.setClearColor(SKY);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 900);
  const YAW = Math.PI / 4;
  let pitch = THREE.MathUtils.degToRad(40);
  const camDist = 300;
  const camTarget = new THREE.Vector3(M / 2, 0, M / 2);
  let view = 30, viewGoal = 30;

  scene.add(new THREE.HemisphereLight(0xeef5ff, 0x8a98a8, 1.5));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.2);
  const SUN_DIR = new THREE.Vector3(-0.55, 1, 0.35).normalize();
  scene.add(sun, sun.target);

  // ---------- shadows (only in a box around the player, so they stay cheap) ----------
  // Quality: 'high' (2048 shadow map), 'low' (1024), 'off'. Saved per browser.
  const QKEY = 'snowday.quality';
  let quality = 'high', qualityChosen = false;
  try {
    const q = localStorage.getItem(QKEY);
    if (q === 'high' || q === 'low' || q === 'off') { quality = q; qualityChosen = true; }
    else quality = small ? 'low' : 'high';
  } catch (e) { /* ignore */ }
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 600;
  // remember=true when the player picks a setting; automatic changes are not saved
  function applyQuality(q, remember) {
    quality = q;
    if (remember) {
      qualityChosen = true;
      try { localStorage.setItem(QKEY, q); } catch (e) { /* ignore */ }
    }
    const on = q !== 'off';
    renderer.shadowMap.enabled = on;
    sun.castShadow = on;
    const size = q === 'high' ? 2048 : 1024;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    // materials must recompile when shadows are switched on/off
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }

  // ---------- shared helpers ----------
  const matCache = {};
  function mat(color) {
    if (!matCache[color]) matCache[color] = new THREE.MeshLambertMaterial({ color, flatShading: true });
    return matCache[color];
  }
  function box(w, h, d, color, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
    m.position.set(x, y + h / 2, z);
    if (parent) parent.add(m);
    return m;
  }

  // Merge simple geometries (each with a colour and transform) into one non-indexed geometry with vertex colours.
  const tmpCol = new THREE.Color();
  function merge(parts) {
    const geos = parts.map(p => {
      let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      g.deleteAttribute('uv');
      if (p.m) g.applyMatrix4(p.m);
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      tmpCol.set(p.c);
      for (let i = 0; i < n; i++) { col[i * 3] = tmpCol.r; col[i * 3 + 1] = tmpCol.g; col[i * 3 + 2] = tmpCol.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    });
    let total = 0;
    geos.forEach(g => { total += g.attributes.position.count; });
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    let o = 0;
    geos.forEach(g => {
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      col.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  }
  const mtx = (x, y, z, sx, sy, sz, ry, rx, rz) => new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
    new THREE.Vector3(sx, sy == null ? sx : sy, sz == null ? sx : sz));
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  // unit box sitting on y=0 scaled and placed: centre (x, y0 + h/2, z)
  const bx = (w, h, d, x, y0, z, c, ry) => ({ geo: BOX, m: mtx(x, y0 + h / 2, z, w, h, d, ry), c });

  world.merge = merge; world.mtx = mtx; world.bx = bx; world.mat = mat; world.box = box;

  // ---------- ground ----------
  function buildGround() {
    const T = SNOW.terrain, GT = T.GT;
    const pal = [];
    pal[GT.GRASS] = [0x7d, 0x8f, 0x63]; pal[GT.ROAD] = [0x4a, 0x4d, 0x52]; pal[GT.SIDEWALK] = [0x9a, 0x9a, 0x96];
    pal[GT.DRIVE] = [0x5d, 0x61, 0x68]; pal[GT.ICE] = [0x9c, 0xc8, 0xe0]; pal[GT.PLAZA] = [0xa8, 0x8e, 0x78];
    pal[GT.PLAZA2] = [0x95, 0x7c, 0x68]; pal[GT.GRAVEL] = [0x7a, 0x70, 0x66]; pal[GT.RAIL] = [0x4b, 0x3a, 0x30];
    pal[GT.RUNWAY] = [0x3c, 0x40, 0x46]; pal[GT.TARMAC] = [0x5e, 0x63, 0x6a]; pal[GT.TUNDRA] = [0x8c, 0x95, 0x8a];
    pal[GT.PATH] = [0x9b, 0x8b, 0x74]; pal[GT.LINE] = [0xd9, 0xc9, 0x6a]; pal[GT.WHITE] = [0xe8, 0xe8, 0xe8];
    pal[GT.ROCKY] = [0x76, 0x7b, 0x80]; pal[GT.FLOOR] = [0x60, 0x60, 0x60];
    const cv = document.createElement('canvas');
    cv.width = M; cv.height = M;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(M, M);
    const d = img.data, g = T.groundMap;
    for (let i = 0, n = M * M; i < n; i++) {
      const p = pal[g[i]] || pal[0];
      const j = ((i * 2654435761) >>> 24) / 255 * 10 - 5; // subtle per-metre speckle
      d[i * 4] = p[0] + j; d[i * 4 + 1] = p[1] + j; d[i * 4 + 2] = p[2] + j; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.anisotropy = 4;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(M, M), new THREE.MeshLambertMaterial({ map: tex }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.position.set(M / 2, 0, M / 2);
    scene.add(ground);
    // Endless snow beyond the edge + a ring of tall snowbanks marking the boundary
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(M * 4, M * 4), mat(0xe9f0f8));
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(M / 2, -0.05, M / 2);
    scene.add(outer);
    const bank = mat(0xf2f6fc);
    [[M / 2, -3, M + 12, 6], [M / 2, M + 3, M + 12, 6], [-3, M / 2, 6, M + 12], [M + 3, M / 2, 6, M + 12]].forEach(b => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b[2], 5, b[3]), bank);
      m.position.set(b[0], 2.5, b[1]);
      scene.add(m);
    });
  }

  // ---------- props (instanced, grouped into 128 m sectors for culling) ----------
  const SNOWC = 0xf3f7fd;
  const PROP_DEFS = {
    house: () => [
      { parts: [bx(1, 1, 1, 0, 0, 0, 0xffffff)], tint: [0xb5654a, 0x8a9fb5, 0xc9b27c, 0x7d9b76, 0xa77fa0, 0xd8d0c0] },
      { parts: [
        { geo: new THREE.ConeGeometry(0.82, 0.7, 4, 1), m: mtx(0, 1.35, 0, 1, 1, 1, Math.PI / 4), c: SNOWC },
        bx(0.16, 0.5, 0.04, 0.15, 0, 0.5, 0x5a3b2c), bx(0.2, 0.18, 0.04, -0.25, 0.5, 0.5, 0xcfe6f5),
        bx(0.2, 0.18, 0.04, 0.3, 0.5, -0.5, 0xcfe6f5), bx(0.1, 0.5, 0.1, 0.25, 1.1, -0.15, 0x7a4636)] }
    ],
    garage: () => [{ parts: [bx(1, 1, 1, 0, 0, 0, 0x9f9a8e), bx(1.04, 0.1, 1.04, 0, 1, 0, SNOWC), bx(0.8, 0.75, 0.04, 0, 0, 0.5, 0xd8d2c4)] }],
    shop: () => [
      { parts: [bx(1, 1, 1, 0, 0, 0, 0xffffff)], tint: [0xc08a5b, 0x8c5a4a, 0x6f8fa8, 0xb9a57d, 0x8a8f72, 0xa36b6b] },
      { parts: [bx(1.03, 0.06, 1.03, 0, 1, 0, SNOWC), bx(0.9, 0.2, 0.03, 0, 0.1, 0.505, 0x2c3e50), bx(0.9, 0.06, 0.12, 0, 0.32, 0.55, 0xc0392b)] }
    ],
    car: () => [
      { parts: [bx(1, 0.45, 1, 0, 0.15, 0, 0xffffff), bx(0.55, 0.35, 0.9, -0.05, 0.6, 0, 0xffffff)], tint: [0xc0392b, 0x2e86c1, 0x27ae60, 0xf1c40f, 0x7f8c8d, 0x34495e] },
      { parts: [bx(0.56, 0.12, 0.92, -0.05, 0.95, 0, SNOWC), bx(0.5, 0.26, 0.92, -0.05, 0.62, 0, 0x2c3e50),
        bx(0.18, 0.3, 1.04, 0.3, 0, 0, 0x222222), bx(0.18, 0.3, 1.04, -0.3, 0, 0, 0x222222)] }
    ],
    freight: () => [
      { parts: [bx(1, 0.8, 1, 0, 0.2, 0, 0xffffff)], tint: [0x8e4b32, 0x2f5d7c, 0x4d6b3c, 0x8a7a3a, 0x6b4a6b, 0x7a3030] },
      { parts: [bx(1.01, 0.08, 1.02, 0, 1.0, 0, SNOWC), bx(0.9, 0.2, 0.8, 0, 0, 0, 0x222222)] }
    ],
    shed: () => [
      { parts: [bx(1, 0.75, 1, 0, 0, 0, 0xffffff)], tint: [0x8b6b4a, 0x6d7b84, 0x7a5c48, 0x5f6e5a, 0x8a8070, 0x6b5b5b] },
      { parts: [{ geo: new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, false, 0, Math.PI), m: mtx(0, 0.75, 0, 1.04, 0.5, 1.04, 0, 0, Math.PI / 2), c: SNOWC }] }
    ],
    hangar: () => [{ parts: [
      { geo: new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, 0, Math.PI), m: mtx(0, 0, 0, 1, 1, 2, 0, Math.PI / 2, Math.PI / 2), c: 0xb8c2cc },
      { geo: new THREE.CylinderGeometry(0.505, 0.505, 1.0, 10, 1, false, Math.PI * 0.15, Math.PI * 0.7), m: mtx(0, 0, 0, 1, 1, 2, 0, Math.PI / 2, Math.PI / 2), c: SNOWC },
      bx(0.6, 0.7, 0.02, 0, 0, 0.5, 0x4a5560)] }],
    plane: () => [
      { parts: [bx(0.06, 0.12, 0.98, 0, 0.42, 0, 0xffffff)], tint: [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12, 0x8e44ad, 0x16a085] },
      { parts: [
        { geo: new THREE.CylinderGeometry(0.06, 0.05, 1, 8), m: mtx(0, 0.5, 0, 1, 1, 1, 0, Math.PI / 2), c: 0xecf0f1 },
        bx(1.0, 0.04, 0.16, 0, 0.42, 0.02, 0xdfe6e9), bx(0.36, 0.03, 0.08, 0, 0.55, -0.44, 0xdfe6e9),
        bx(0.02, 0.5, 0.1, 0, 0.5, -0.45, 0xecf0f1), bx(0.98, 0.03, 0.14, 0, 0.47, 0.02, SNOWC),
        bx(0.05, 0.3, 0.05, 0, 0.1, 0.3, 0x333333)] }
    ],
    tower: () => [{ parts: [
      { geo: new THREE.CylinderGeometry(0.25, 0.32, 0.8, 8), m: mtx(0, 0.4, 0, 1), c: 0xc8ccd0 },
      { geo: new THREE.CylinderGeometry(0.5, 0.4, 0.14, 8), m: mtx(0, 0.87, 0, 1), c: 0x5dade2 },
      { geo: new THREE.CylinderGeometry(0.52, 0.52, 0.04, 8), m: mtx(0, 0.96, 0, 1), c: SNOWC }] }],
    pine: () => [{ parts: (() => {
      const p = [bx(0.5, 1.5, 0.5, 0, 0, 0, 0x6b4a32)];
      [[2.6, 2.8, 1.1], [2.0, 2.5, 2.9], [1.35, 2.2, 4.5]].forEach(([r, h, y]) => {
        p.push({ geo: new THREE.ConeGeometry(r, h, 7), m: mtx(0, y + h / 2, 0, 1), c: 0x2f5d46 });
        p.push({ geo: new THREE.ConeGeometry(r * 0.6, h * 0.45, 7), m: mtx(0, y + h * 0.78, 0, 1, 1, 1, 0.4), c: SNOWC });
      });
      return p;
    })() }],
    deadtree: () => [{ parts: [
      bx(0.35, 3.2, 0.35, 0, 0, 0, 0x4e3b2e), bx(0.18, 1.4, 0.18, 0.45, 1.8, 0, 0x4e3b2e, 0),
      { geo: BOX, m: mtx(-0.4, 2.4, 0.1, 0.16, 1.2, 0.16, 0, 0, 0.6), c: 0x4e3b2e },
      bx(0.4, 0.15, 0.4, 0, 3.2, 0, SNOWC)] }],
    rock: () => [{ parts: [
      { geo: new THREE.DodecahedronGeometry(0.5, 0), m: mtx(0, 0.25, 0, 1, 0.75, 1), c: 0x80868c },
      { geo: new THREE.DodecahedronGeometry(0.36, 0), m: mtx(0.05, 0.5, 0, 1, 0.45, 1), c: SNOWC }] }],
    icespike: () => [{ parts: [
      { geo: new THREE.ConeGeometry(0.35, 1.6, 5), m: mtx(0, 0.8, 0, 1), c: 0xa9d6ef },
      { geo: new THREE.ConeGeometry(0.2, 1.0, 5), m: mtx(0.3, 0.5, 0.15, 1, 1, 1, 0, 0.3, -0.3), c: 0xc6e6f7 }] }]
  };

  const SECTOR = 128, SN = M / SECTOR;
  const sectors = []; // {group, x0, z0}
  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  function buildProps() {
    const T = SNOW.terrain;
    const defs = {};
    Object.keys(PROP_DEFS).forEach(k => {
      defs[k] = PROP_DEFS[k]().map(layer => ({ geo: merge(layer.parts), tint: layer.tint ? layer.tint.map(c => new THREE.Color(c)) : null }));
    });
    // bucket props per sector & type
    const buckets = new Map();
    T.props.forEach(p => {
      const s = Math.min(SN - 1, Math.floor(p.z / SECTOR)) * SN + Math.min(SN - 1, Math.floor(p.x / SECTOR));
      const key = s + ':' + p.type;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(p);
    });
    for (let s = 0; s < SN * SN; s++) {
      const g = new THREE.Group();
      g.visible = false;
      scene.add(g);
      sectors.push({ group: g, x0: (s % SN) * SECTOR, z0: Math.floor(s / SN) * SECTOR });
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    buckets.forEach((list, key) => {
      const [s, type] = key.split(':');
      defs[type].forEach(layer => {
        const im = new THREE.InstancedMesh(layer.geo, propMat, list.length);
        im.castShadow = true; im.receiveShadow = true;
        im.frustumCulled = false;
        list.forEach((p, i) => {
          const uniform = p.type === 'pine' || p.type === 'deadtree' || p.type === 'rock' || p.type === 'icespike';
          const ry = uniform ? p.rot : (p.rot ? Math.PI / 2 : 0);
          e.set(0, ry, 0); q.setFromEuler(e);
          v.set(p.x, 0, p.z);
          if (uniform) sc.set(p.w, p.h, p.d); else sc.set(p.w, p.h, p.d);
          m4.compose(v, q, sc);
          im.setMatrixAt(i, m4);
          if (layer.tint) im.setColorAt(i, layer.tint[p.tint % layer.tint.length]);
        });
        sectors[+s].group.add(im);
      });
    });
  }
  function updateSectors(x0, z0, x1, z1) {
    const pad = 40;
    for (let i = 0; i < sectors.length; i++) {
      const s = sectors[i];
      s.group.visible = s.x0 < x1 + pad && s.x0 + SECTOR > x0 - pad && s.z0 < z1 + pad && s.z0 + SECTOR > z0 - pad;
    }
  }

  // ---------- particles (pooled, vertex-coloured points) ----------
  const P = 900;
  const pPos = new Float32Array(P * 3).fill(-1000), pVel = new Float32Array(P * 3), pCol = new Float32Array(P * 3).fill(1);
  const pLife = new Float32Array(P), pGrav = new Float32Array(P);
  let pNext = 0, pAlive = false;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3).setUsage(THREE.DynamicDrawUsage));
  const pMat = new THREE.PointsMaterial({ size: 5 * dpr, sizeAttenuation: false, vertexColors: true });
  const pts = new THREE.Points(pGeo, pMat);
  pts.frustumCulled = false;
  scene.add(pts);
  function spawn(x, y, z, vx, vy, vz, life, grav, shade) {
    const i = pNext; pNext = (pNext + 1) % P;
    const o = i * 3;
    pPos[o] = x; pPos[o + 1] = y; pPos[o + 2] = z;
    pVel[o] = vx; pVel[o + 1] = vy; pVel[o + 2] = vz;
    pCol[o] = pCol[o + 1] = pCol[o + 2] = shade == null ? 1 : shade;
    pLife[i] = life; pGrav[i] = grav;
  }
  function updateParticles(dt) {
    let alive = false;
    for (let i = 0; i < P; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      const o = i * 3;
      if (pLife[i] <= 0) { pPos[o + 1] = -1000; alive = true; continue; }
      pVel[o + 1] -= pGrav[i] * dt;
      pPos[o] += pVel[o] * dt; pPos[o + 1] += pVel[o + 1] * dt; pPos[o + 2] += pVel[o + 2] * dt;
      alive = true;
    }
    if (alive || pAlive) { pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true; }
    pAlive = alive;
  }

  // ---------- ambient snowfall around the camera ----------
  const FLAKES = 600;
  const fPos = new Float32Array(FLAKES * 3), fSpd = new Float32Array(FLAKES), fOff = new Float32Array(FLAKES * 2);
  for (let i = 0; i < FLAKES; i++) {
    fOff[i * 2] = Math.random(); fOff[i * 2 + 1] = Math.random();
    fPos[i * 3 + 1] = Math.random() * 40;
    fSpd[i] = 2 + Math.random() * 2.5;
  }
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage));
  const flakes = new THREE.Points(fGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 3 * dpr, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false }));
  flakes.frustumCulled = false;
  scene.add(flakes);
  function updateFlakes(dt, t) {
    const span = view * 1.8;
    for (let i = 0; i < FLAKES; i++) {
      const o = i * 3;
      fPos[o + 1] -= fSpd[i] * dt;
      if (fPos[o + 1] < 0) fPos[o + 1] += 40;
      fOff[i * 2] += Math.sin(t * 0.7 + i) * 0.01 * dt;
      // wrap around the camera target so flakes always fill the view
      const fx = ((fOff[i * 2] % 1) + 1) % 1, fz = ((fOff[i * 2 + 1] % 1) + 1) % 1;
      fPos[o] = camTarget.x + (fx - 0.5) * span + fPos[o + 1] * 0.5;
      fPos[o + 2] = camTarget.z + (fz - 0.5) * span + fPos[o + 1] * 0.5;
    }
    fGeo.attributes.position.needsUpdate = true;
  }

  // ---------- camera ----------
  let W = 1, Hh = 1;
  function resize() {
    W = window.innerWidth; Hh = window.innerHeight;
    renderer.setSize(W, Hh, false);
    pitch = THREE.MathUtils.degToRad(W / Hh < 0.8 ? 52 : 40);
  }
  const offset = new THREE.Vector3();
  const shadowCenter = new THREE.Vector3();
  function updateShadow() {
    if (!sun.castShadow) return;
    // shadow box sized to what's on screen, snapped to whole texels so edges don't shimmer while moving
    const half = Math.min(140, view * 0.75 + 6);
    const sc = sun.shadow.camera;
    if (sc.right !== half) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.updateProjectionMatrix(); }
    const texel = (half * 2) / sun.shadow.mapSize.x;
    shadowCenter.set(Math.round(camTarget.x / texel) * texel, 0, Math.round(camTarget.z / texel) * texel);
    sun.target.position.copy(shadowCenter);
    sun.position.copy(shadowCenter).addScaledVector(SUN_DIR, 250);
    sun.target.updateMatrixWorld();
  }
  function updateCamera(dt, target) {
    view += (viewGoal - view) * Math.min(1, dt * 2.5);
    camTarget.x += (target.x - camTarget.x) * Math.min(1, dt * 6);
    camTarget.z += (target.z - camTarget.z) * Math.min(1, dt * 6);
    offset.set(Math.sin(YAW) * Math.cos(pitch), Math.sin(pitch), Math.cos(YAW) * Math.cos(pitch)).multiplyScalar(camDist);
    camera.position.copy(camTarget).add(offset);
    camera.lookAt(camTarget);
    // world units per pixel: landscape shows `view` metres across; portrait shows a bit less so things stay readable
    const s = view / Math.max(W, Hh * 0.9);
    camera.left = -W / 2 * s; camera.right = W / 2 * s;
    camera.top = Hh / 2 * s; camera.bottom = -Hh / 2 * s;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    updateShadow();
    world.unitsPerPixel = s;
  }
  function setView(v, instant) { viewGoal = v; if (instant) view = v; }

  // Ground rectangle (metres) currently on screen, for chunk/sector culling
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2(), hit = new THREE.Vector3();
  const planes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Plane(new THREE.Vector3(0, 1, 0), -C.maxSnow)];
  const rect = { x0: 0, z0: 0, x1: 0, z1: 0 };
  function visibleRect() {
    rect.x0 = rect.z0 = Infinity; rect.x1 = rect.z1 = -Infinity;
    for (let k = 0; k < 4; k++) {
      ndc.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1);
      raycaster.setFromCamera(ndc, camera);
      for (let p = 0; p < 2; p++) {
        if (raycaster.ray.intersectPlane(planes[p], hit)) {
          rect.x0 = Math.min(rect.x0, hit.x); rect.x1 = Math.max(rect.x1, hit.x);
          rect.z0 = Math.min(rect.z0, hit.z); rect.z1 = Math.max(rect.z1, hit.z);
        }
      }
    }
    return rect;
  }
  function worldToScreen(p, out) {
    hit.copy(p).project(camera);
    out.x = (hit.x + 1) / 2 * W;
    out.y = (1 - hit.y) / 2 * Hh;
    return out;
  }
  // Screen-space "up" and "right" expressed as world directions on the ground
  world.screenUp = { x: -Math.sin(YAW), z: -Math.cos(YAW) };
  world.screenRight = { x: Math.cos(YAW), z: -Math.sin(YAW) };

  Object.assign(world, {
    scene, camera, renderer, dpr, buildGround, buildProps, updateSectors, spawn, updateParticles,
    updateFlakes, resize, updateCamera, setView, visibleRect, worldToScreen,
    applyQuality
  });
  // getters must be defined, not copied (Object.assign would freeze their current value)
  Object.defineProperties(world, {
    quality: { get: () => quality },
    qualityChosen: { get: () => qualityChosen }
  });
  SNOW.world = world;
})();
