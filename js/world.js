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
  const SKY = 0xbfe3ff;
  renderer.setClearColor(SKY);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 900);
  const YAW = Math.PI / 4;
  let pitch = THREE.MathUtils.degToRad(40);
  const camDist = 300;
  const camTarget = new THREE.Vector3(M / 2, 0, M / 2);
  let view = 30, viewGoal = 30;

  // Bright, soft lighting: a strong sky-blue fill keeps shadows light and blue, a warm sun gives colour
  scene.add(new THREE.HemisphereLight(0xdcefff, 0xb7c9e8, 2.0));
  const sun = new THREE.DirectionalLight(0xffe4bc, 1.75);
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
  renderer.shadowMap.type = THREE.PCFShadowMap;   // with a blur radius: soft-edged shadows
  sun.shadow.radius = 3;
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
  // Box with rounded (chamfered) edges and corners, for a chunky toy-like look.
  // Built from a 3x3x3-segment box whose inner vertices are pulled to the edge of the rounding,
  // then every vertex is pushed onto a radius-r shell around a smaller inner box.
  function roundBox(w, h, d, r) {
    r = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
    const g = new THREE.BoxGeometry(w, h, d, 3, 3, 3);
    const p = g.attributes.position.array;
    const half = [w / 2, h / 2, d / 2];
    const v = [0, 0, 0], inner = [0, 0, 0];
    for (let i = 0; i < p.length; i += 3) {
      for (let a = 0; a < 3; a++) {
        let c = p[i + a];
        if (Math.abs(Math.abs(c) - half[a]) > 1e-6) c = Math.sign(c) * (half[a] - r);
        v[a] = c;
        inner[a] = Math.max(-(half[a] - r), Math.min(half[a] - r, c));
      }
      const dx = v[0] - inner[0], dy = v[1] - inner[1], dz = v[2] - inner[2];
      const l = Math.hypot(dx, dy, dz) || 1;
      p[i] = inner[0] + dx / l * r; p[i + 1] = inner[1] + dy / l * r; p[i + 2] = inner[2] + dz / l * r;
    }
    g.computeVertexNormals();
    return g;
  }
  function box(w, h, d, color, x, y, z, parent) {
    const mn = Math.min(w, h, d);
    const geo = mn >= 0.08 ? roundBox(w, h, d, mn * 0.24) : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, mat(color));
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
      if (p.c == null && g.attributes.color) return g;     // already coloured per vertex (a baked part)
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
  const RBOX = roundBox(1, 1, 1, 0.09);
  // unit box sitting on y=0 scaled and placed: centre (x, y0 + h/2, z); rbx = same with rounded edges
  const bx = (w, h, d, x, y0, z, c, ry) => ({ geo: BOX, m: mtx(x, y0 + h / 2, z, w, h, d, ry), c });
  const rbx = (w, h, d, x, y0, z, c, ry) => ({ geo: RBOX, m: mtx(x, y0 + h / 2, z, w, h, d, ry), c });
  // Gable roof: a unit triangular prism, ridge along x, base 1 x 1 at y = 0, peak at y = 1
  const PRISM = (() => {
    const v = [-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0,
      0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0,
      0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0, -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return g;
  })();
  const roof = (w, h, d, x, y0, z, c, ry) => ({ geo: PRISM, m: mtx(x, y0, z, w, h, d, ry), c });

  // Merge every part of a model that never moves on its own into one mesh (one draw call instead of dozens).
  // `keep(obj)` marks parts that animate or change (wheels, beacons, limbs, recolourable hats): they and
  // everything under them stay as they are. A merged mesh that had children is swapped for an empty
  // placeholder so its children keep their place.
  const bakedLit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const bakedGlow = new THREE.MeshBasicMaterial({ vertexColors: true });
  function bakeStatic(root, keep) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const lit = [], glow = [], gone = [];
    (function walk(o) {
      o.children.forEach(c => {
        if (keep(c)) return;
        const m = c.material;
        if (c.isMesh && c.visible && m && !Array.isArray(m) && !m.transparent && !m.map && (m.isMeshLambertMaterial || m.isMeshBasicMaterial)) {
          (m.isMeshBasicMaterial ? glow : lit).push({ geo: c.geometry, m: new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld), c: m.vertexColors ? null : m.color.getHex() });
          gone.push(c);
        }
        walk(c);
      });
    })(root);
    if (lit.length + glow.length < 3) return 0;
    gone.forEach(c => {
      const parent = c.parent;
      if (!c.children.length) { parent.remove(c); return; }
      const ph = new THREE.Object3D();
      ph.name = c.name; ph.position.copy(c.position); ph.quaternion.copy(c.quaternion); ph.scale.copy(c.scale);
      c.children.slice().forEach(k => ph.add(k));
      parent.children[parent.children.indexOf(c)] = ph; ph.parent = parent; c.parent = null;
    });
    if (lit.length) { const mm = new THREE.Mesh(merge(lit), bakedLit); mm.castShadow = true; root.add(mm); }
    if (glow.length) root.add(new THREE.Mesh(merge(glow), bakedGlow));
    return gone.length;
  }
  world.bakeStatic = bakeStatic;
  world.merge = merge; world.mtx = mtx; world.bx = bx; world.rbx = rbx; world.mat = mat; world.box = box; world.roundBox = roundBox;

  // ---------- ground ----------
  function buildGround() {
    const T = SNOW.terrain, GT = T.GT;
    const pal = [];
    pal[GT.GRASS] = [0x6c, 0xcf, 0x4a]; pal[GT.ROAD] = [0x4c, 0x56, 0x6e]; pal[GT.SIDEWALK] = [0xd8, 0xd4, 0xcc];
    pal[GT.DRIVE] = [0x75, 0x7e, 0x94]; pal[GT.ICE] = [0x6f, 0xd6, 0xff]; pal[GT.PLAZA] = [0xf2, 0xae, 0x7e];
    pal[GT.PLAZA2] = [0xe2, 0x92, 0x66]; pal[GT.GRAVEL] = [0xc2, 0xa4, 0x80]; pal[GT.RAIL] = [0x8a, 0x5a, 0x3c];
    pal[GT.RUNWAY] = [0x48, 0x50, 0x66]; pal[GT.TARMAC] = [0x7a, 0x84, 0x9a]; pal[GT.TUNDRA] = [0x9a, 0xd0, 0x7a];
    pal[GT.PATH] = [0xf0, 0xc9, 0x8c]; pal[GT.LINE] = [0xff, 0xd4, 0x3a]; pal[GT.WHITE] = [0xff, 0xff, 0xff];
    pal[GT.ROCKY] = [0x9c, 0xa6, 0xb8]; pal[GT.FLOOR] = [0x8a, 0x8a, 0x90];
    const cv = document.createElement('canvas');
    cv.width = M; cv.height = M;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(M, M);
    const d = img.data, g = T.groundMap;
    for (let i = 0, n = M * M; i < n; i++) {
      const p = pal[g[i]] || pal[0];
      const j = ((i * 2654435761) >>> 24) / 255 * 8 - 4; // subtle per-metre speckle
      d[i * 4] = p[0] + j; d[i * 4 + 1] = p[1] + j; d[i * 4 + 2] = p[2] + j; d[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    world.groundCanvas = cv;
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
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(M * 4, M * 4), mat(0xf6faff));
    outer.rotation.x = -Math.PI / 2;
    outer.position.set(M / 2, -0.05, M / 2);
    scene.add(outer);
    const bank = mat(0xfbfdff);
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
      { parts: [rbx(1, 1, 1, 0, 0, 0, 0xffffff)], tint: [0xff7f5c, 0x5fb4ff, 0xffd25e, 0x7fd88f, 0xc79bff, 0xfff0d2] },
      { parts: [
        { geo: new THREE.ConeGeometry(0.84, 0.72, 4, 1), m: mtx(0, 1.33, 0, 1, 1, 1, Math.PI / 4), c: SNOWC },
        rbx(0.18, 0.52, 0.06, 0.15, 0, 0.5, 0x8a4b2e), rbx(0.22, 0.2, 0.06, -0.25, 0.5, 0.5, 0xfff2b0),
        rbx(0.22, 0.2, 0.06, 0.3, 0.5, -0.5, 0xfff2b0), rbx(0.12, 0.5, 0.12, 0.25, 1.1, -0.15, 0xd0583c)] }
    ],
    garage: () => [{ parts: [rbx(1, 1, 1, 0, 0, 0, 0xe8dcc6), rbx(1.06, 0.14, 1.06, 0, 0.95, 0, SNOWC), rbx(0.8, 0.75, 0.06, 0, 0, 0.5, 0xff9e5e)] }],
    shop: () => [
      { parts: [rbx(1, 1, 1, 0, 0, 0, 0xffffff)], tint: [0xffb36b, 0xff8a8a, 0x6fc3ff, 0xffe07a, 0x9be08a, 0xd9a3ff] },
      { parts: [rbx(1.05, 0.1, 1.05, 0, 0.96, 0, SNOWC), rbx(0.9, 0.22, 0.05, 0, 0.1, 0.505, 0x8fd8ff), rbx(0.92, 0.08, 0.16, 0, 0.32, 0.55, 0xff5a5a)] }
    ],
    car: () => [
      { parts: [rbx(1, 0.45, 1, 0, 0.17, 0, 0xffffff), rbx(0.58, 0.38, 0.9, -0.05, 0.56, 0, 0xffffff)], tint: [0xff5a5a, 0x4fa8ff, 0x4fd06a, 0xffd23c, 0xff9a3c, 0xb27cff] },
      { parts: [rbx(0.6, 0.14, 0.94, -0.05, 0.9, 0, SNOWC), rbx(0.52, 0.26, 0.93, -0.05, 0.6, 0, 0x9fdcff),
        rbx(0.2, 0.34, 1.06, 0.3, 0, 0, 0x2a2f3a), rbx(0.2, 0.34, 1.06, -0.3, 0, 0, 0x2a2f3a)] }
    ],
    freight: () => [
      { parts: [rbx(1, 0.8, 1, 0, 0.2, 0, 0xffffff)], tint: [0xe0603c, 0x3f8fe0, 0x5cc05a, 0xf0b62c, 0xa86ee0, 0xe04848, 0x2f6fd0, 0xf2c94c] },
      { parts: [rbx(1.02, 0.1, 1.02, 0, 0.96, 0, SNOWC), rbx(0.9, 0.22, 0.8, 0, 0, 0, 0x2a2f3a)] }
    ],
    shed: () => [
      { parts: [rbx(1, 0.75, 1, 0, 0, 0, 0xffffff)], tint: [0xd99a5e, 0x7fb0d8, 0xe07a5a, 0x8cc47a, 0xe8c27a, 0xc98ad8] },
      { parts: [{ geo: new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, false, 0, Math.PI), m: mtx(0, 0.75, 0, 1.04, 0.5, 1.04, 0, 0, Math.PI / 2), c: SNOWC }] }
    ],
    hangar: () => [{ parts: [
      { geo: new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, 0, Math.PI), m: mtx(0, 0, 0, 1, 1, 2, 0, Math.PI / 2, Math.PI / 2), c: 0xd6e2f0 },
      { geo: new THREE.CylinderGeometry(0.505, 0.505, 1.0, 10, 1, false, Math.PI * 0.15, Math.PI * 0.7), m: mtx(0, 0, 0, 1, 1, 2, 0, Math.PI / 2, Math.PI / 2), c: SNOWC },
      bx(0.6, 0.7, 0.02, 0, 0, 0.5, 0x5b8ad8)] }],
    plane: () => [
      { parts: [bx(0.06, 0.12, 0.98, 0, 0.42, 0, 0xffffff)], tint: [0xc0392b, 0x2e86c1, 0x27ae60, 0xf39c12, 0x8e44ad, 0x16a085] },
      { parts: [
        { geo: new THREE.CylinderGeometry(0.06, 0.05, 1, 8), m: mtx(0, 0.5, 0, 1, 1, 1, 0, Math.PI / 2), c: 0xecf0f1 },
        bx(1.0, 0.04, 0.16, 0, 0.42, 0.02, 0xdfe6e9), bx(0.36, 0.03, 0.08, 0, 0.55, -0.44, 0xdfe6e9),
        bx(0.02, 0.5, 0.1, 0, 0.5, -0.45, 0xecf0f1), bx(0.98, 0.03, 0.14, 0, 0.47, 0.02, SNOWC),
        bx(0.05, 0.3, 0.05, 0, 0.1, 0.3, 0x333333)] }
    ],
    tower: () => [{ parts: [
      { geo: new THREE.CylinderGeometry(0.25, 0.32, 0.8, 8), m: mtx(0, 0.4, 0, 1), c: 0xf2f2f2 },
      { geo: new THREE.CylinderGeometry(0.5, 0.4, 0.14, 8), m: mtx(0, 0.87, 0, 1), c: 0x6fd0ff },
      { geo: new THREE.CylinderGeometry(0.52, 0.52, 0.04, 8), m: mtx(0, 0.96, 0, 1), c: SNOWC }] }],
    pine: () => [{ parts: (() => {
      const p = [rbx(0.55, 1.5, 0.55, 0, 0, 0, 0x9a6440)];
      [[2.6, 2.8, 1.1], [2.0, 2.5, 2.9], [1.35, 2.2, 4.5]].forEach(([r, h, y]) => {
        p.push({ geo: new THREE.ConeGeometry(r, h, 7), m: mtx(0, y + h / 2, 0, 1), c: 0x3fb05e });
        p.push({ geo: new THREE.ConeGeometry(r * 0.6, h * 0.45, 7), m: mtx(0, y + h * 0.78, 0, 1, 1, 1, 0.4), c: SNOWC });
      });
      return p;
    })() }],
    deadtree: () => [{ parts: [
      rbx(0.35, 3.2, 0.35, 0, 0, 0, 0x8a5a3c), rbx(0.18, 1.4, 0.18, 0.45, 1.8, 0, 0x8a5a3c, 0),
      { geo: RBOX, m: mtx(-0.4, 2.4, 0.1, 0.16, 1.2, 0.16, 0, 0, 0.6), c: 0x8a5a3c },
      bx(0.4, 0.15, 0.4, 0, 3.2, 0, SNOWC)] }],
    rock: () => [{ parts: [
      { geo: new THREE.DodecahedronGeometry(0.5, 0), m: mtx(0, 0.25, 0, 1, 0.75, 1), c: 0xa3aec2 },
      { geo: new THREE.DodecahedronGeometry(0.36, 0), m: mtx(0.05, 0.5, 0, 1, 0.45, 1), c: SNOWC }] }],
    // Picket fence segment (4 m long, scaled to the segment)
    fence: () => [{ parts: (() => {
      const p = [rbx(1, 0.08, 0.6, 0, 0.3, 0, 0xfff6e8), rbx(1, 0.08, 0.6, 0, 0.72, 0, 0xfff6e8)];
      for (let i = 0; i < 6; i++) p.push(rbx(0.09, 1, 0.8, -0.42 + i * 0.168, 0, 0, 0xffffff));
      p.push(bx(1.0, 0.06, 0.9, 0, 1.0, 0, SNOWC));
      return p;
    })() }],
    // Border stake: red/white striped pole with a flag in the colour of the district beyond (tinted per zone)
    stake: () => [
      { parts: (() => {
        const p = [];
        for (let i = 0; i < 6; i++) p.push(bx(0.14, 1 / 6, 0.14, 0, i / 6, 0, i % 2 ? 0xffffff : 0xff4b4b));
        p.push({ geo: new THREE.SphereGeometry(0.16, 8, 6), m: mtx(0, 1.0, 0, 1, 0.12, 1), c: 0xffffff });
        return p;
      })() },
      { parts: [rbx(0.9, 0.12, 0.06, 0.5, 0.84, 0, 0xffffff)], tint: C.zones.map(z => z.map) }
    ],
    // Street lamp: tall pole, arm and a warm lamp head
    lamp: () => [{ parts: [
      rbx(0.25, 6.2, 0.25, 0, 0, 0, 0x5b6b86), rbx(0.18, 0.18, 1.6, 0, 6.0, 0.7, 0x5b6b86),
      rbx(0.6, 0.3, 0.8, 0, 5.75, 1.45, 0x3d4a5e), rbx(0.45, 0.1, 0.6, 0, 5.68, 1.45, 0xfff1a8),
      rbx(0.32, 0.12, 0.32, 0, 6.2, 0, SNOWC), rbx(0.62, 0.1, 0.82, 0, 6.05, 1.45, SNOWC)] }],
    // ---------- town buildings (unit box: x/z from -0.5 to 0.5, y from 0 to 1; front faces +z) ----------
    station: () => [{ parts: (() => {
      const p = [rbx(1, 0.55, 1, 0, 0, 0, 0xe8c99a), rbx(1.04, 0.06, 1.08, 0, 0.55, 0, 0x8a4b2e),
        roof(1.02, 0.28, 1.06, 0, 0.6, 0, 0x9a5236), roof(0.98, 0.27, 0.98, 0, 0.62, 0, SNOWC),
        rbx(0.16, 1.0, 0.36, 0, 0, 0, 0xd9a86c), rbx(0.18, 0.05, 0.38, 0, 0.98, 0, SNOWC),
        { geo: new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14), m: mtx(0, 0.84, 0.19, 1, 1, 1, 0, Math.PI / 2), c: 0xffffff },
        rbx(0.12, 0.3, 0.03, 0, 0, 0.5, 0x6b3a22), rbx(0.6, 0.06, 0.03, 0, 0.36, 0.5, 0xd0453a)];
      [-0.38, -0.25, 0.25, 0.38].forEach(x => p.push(rbx(0.07, 0.2, 0.03, x, 0.12, 0.5, 0x8fd8ff)));
      return p;
    })() }],
    platform: () => [{ parts: (() => {
      const p = [rbx(1, 0.2, 1, 0, 0, 0, 0xc4cad6), bx(1, 0.02, 0.12, 0, 0.2, 0.42, 0xffd43a)];
      for (let i = 0; i < 6; i++) p.push(bx(0.008, 0.72, 0.06, -0.42 + i * 0.168, 0.2, -0.15, 0x3d5a80));
      p.push(bx(1, 0.05, 1.1, 0, 0.92, -0.1, 0x3d5a80), bx(1, 0.04, 1.1, 0, 0.97, -0.1, SNOWC));
      return p;
    })() }],
    hospital: () => [{ parts: (() => {
      const p = [rbx(1, 0.55, 0.8, 0, 0, -0.05, 0xe9eef5), rbx(0.42, 1, 0.62, 0, 0, -0.08, 0xf6f8fc),
        rbx(1.02, 0.03, 0.82, 0, 0.55, -0.05, SNOWC), rbx(0.44, 0.03, 0.64, 0, 0.98, -0.08, SNOWC),
        { geo: new THREE.CylinderGeometry(0.15, 0.15, 0.02, 16), m: mtx(0, 1.0, -0.08, 1, 1, 0.9), c: 0xff5a5a },
        bx(0.03, 0.02, 0.15, -0.05, 1.01, -0.08, 0xffffff), bx(0.03, 0.02, 0.15, 0.05, 1.01, -0.08, 0xffffff), bx(0.1, 0.02, 0.03, 0, 1.01, -0.08, 0xffffff),
        bx(0.09, 0.03, 0.03, 0, 0.82, 0.235, 0xff3b3b), bx(0.03, 0.09, 0.03, 0, 0.79, 0.235, 0xff3b3b),
        rbx(0.3, 0.12, 0.16, 0, 0, 0.43, 0xff5a5a), rbx(0.32, 0.03, 0.18, 0, 0.12, 0.43, SNOWC), rbx(0.16, 0.1, 0.02, 0, 0, 0.35, 0x8fd8ff)];
      for (let r = 0; r < 3; r++) [-1, 1].forEach(sd => p.push(bx(0.26, 0.05, 0.01, sd * 0.36, 0.1 + r * 0.15, 0.355, 0x7cc8f2)));
      for (let r = 0; r < 5; r++) p.push(bx(0.36, 0.05, 0.01, 0, 0.6 + r * 0.075, 0.225, 0x7cc8f2));
      return p;
    })() }],
    firestation: () => [{ parts: (() => {
      const p = [rbx(1, 0.75, 1, 0, 0, 0, 0xd8453a), rbx(1.03, 0.06, 1.03, 0, 0.75, 0, SNOWC),
        rbx(0.2, 1, 0.3, 0.38, 0, -0.3, 0xb83a30), rbx(0.22, 0.05, 0.32, 0.38, 0.98, -0.3, SNOWC),
        bx(0.9, 0.07, 0.01, -0.05, 0.6, 0.505, 0xffffff)];
      [-0.32, -0.05, 0.22].forEach(x => { p.push(rbx(0.22, 0.5, 0.03, x, 0, 0.5, 0xf2f2f2)); for (let r = 0; r < 3; r++) p.push(bx(0.2, 0.012, 0.01, x, 0.12 + r * 0.13, 0.52, 0xb0b8c4)); });
      return p;
    })() }],
    police: () => [{ parts: [
      rbx(1, 0.45, 1, 0, 0, 0, 0x3d5a8c), rbx(1, 0.35, 1, 0, 0.45, 0, 0xe9eef5), rbx(1.03, 0.05, 1.03, 0, 0.8, 0, SNOWC),
      bx(0.8, 0.07, 0.01, 0, 0.62, 0.505, 0x7cc8f2), bx(0.6, 0.1, 0.01, 0, 0.2, 0.505, 0x7cc8f2),
      rbx(0.2, 0.3, 0.03, 0, 0, 0.5, 0x22324f), rbx(0.12, 0.06, 0.12, 0, 0.85, 0, 0x2f80ff),
      bx(0.02, 0.9, 0.02, 0.42, 0, 0.55, 0xdddddd), bx(0.12, 0.08, 0.005, 0.48, 0.8, 0.55, 0x2f80ff)] }],
    gascanopy: () => [{ parts: (() => {
      const p = [bx(1, 0.1, 1, 0, 0.88, 0, 0xffffff), bx(1.01, 0.06, 1.01, 0, 0.88, 0, 0xff4b3b), bx(1, 0.03, 1, 0, 0.98, 0, SNOWC)];
      [[-0.3, 0], [0.3, 0]].forEach(([x, z]) => {
        p.push(bx(0.04, 0.88, 0.08, x, 0, z, 0xdddddd), rbx(0.1, 0.12, 0.25, x, 0, z, 0xbfc6d4));
        p.push(rbx(0.06, 0.3, 0.1, x - 0.06, 0.02, z, 0xff4b3b), rbx(0.06, 0.3, 0.1, x + 0.06, 0.02, z, 0x2f80ff));
      });
      return p;
    })() }],
    kiosk: () => [{ parts: [rbx(1, 1, 1, 0, 0, 0, 0xf2efe8), rbx(1.04, 0.1, 1.04, 0, 0.92, 0, SNOWC), bx(1.02, 0.14, 1.02, 0, 0.76, 0, 0xff4b3b),
      bx(0.6, 0.45, 0.01, -0.1, 0.12, 0.505, 0x8fd8ff), rbx(0.16, 0.6, 0.03, 0.33, 0, 0.5, 0x5b6b86)] }],
    apartment: () => [
      { parts: [rbx(1, 1, 1, 0, 0, 0, 0xffffff)], tint: [0xe8b48a, 0xb8c7d9, 0xd99a7a, 0xf0dca0, 0xa9c9a4, 0xc9b3e0] },
      { parts: (() => {
        const p = [rbx(1.03, 0.03, 1.03, 0, 0.98, 0, SNOWC), rbx(0.12, 0.12, 0.03, 0, 0, 0.5, 0x5b4636)];
        for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) {
          const x = -0.42 + c * 0.168, y = 0.16 + r * 0.16;
          if (r === 0 && c >= 2 && c <= 3) continue;
          p.push(bx(0.09, 0.08, 0.01, x, y, 0.5, 0x8fd8ff), bx(0.09, 0.08, 0.01, x, y, -0.5, 0x8fd8ff));
        }
        return p;
      })() }
    ],
    office: () => [
      { parts: [rbx(1, 1, 1, 0, 0, 0, 0xffffff)], tint: [0x6fa8dc, 0x5fb4c9, 0x8aa0c8, 0x7fc4d8, 0x9ab8e8, 0x66c2b0] },
      { parts: (() => {
        const p = [rbx(1.04, 0.025, 1.04, 0, 0.975, 0, SNOWC), rbx(0.5, 0.05, 0.5, 0, 1.0, 0, 0xdfe6ee)];
        for (let r = 0; r < 9; r++) p.push(bx(1.01, 0.012, 1.01, 0, 0.08 + r * 0.1, 0, 0xf4f7fb));
        [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(([x, z]) => p.push(bx(0.04, 1, 0.04, x, 0, z, 0xf4f7fb)));
        return p;
      })() }
    ],
    hotel: () => [{ parts: (() => {
      const p = [rbx(1, 1, 1, 0, 0, 0, 0xc9a0dc), rbx(1.03, 0.025, 1.03, 0, 0.975, 0, SNOWC), rbx(0.4, 0.06, 0.04, 0, 0.9, 0.51, 0xffd43a),
        rbx(0.5, 0.06, 0.25, 0, 0.07, 0.6, 0xffd43a), rbx(0.24, 0.07, 0.03, 0, 0, 0.5, 0x8fd8ff)];
      for (let r = 0; r < 8; r++) for (let c = 0; c < 7; c++) p.push(bx(0.08, 0.05, 0.01, -0.42 + c * 0.14, 0.14 + r * 0.095, 0.5, 0xfff1a8), bx(0.08, 0.05, 0.01, -0.42 + c * 0.14, 0.14 + r * 0.095, -0.5, 0xfff1a8));
      return p;
    })() }],
    market: () => [
      { parts: [rbx(1, 1, 1, 0, 0, 0, 0xf2efe8), rbx(1.03, 0.08, 1.03, 0, 0.94, 0, SNOWC), bx(0.9, 0.36, 0.01, 0, 0.1, 0.505, 0x8fd8ff), rbx(0.2, 0.45, 0.04, 0, 0, 0.5, 0x5b6b86)] },
      { parts: [bx(1.01, 0.2, 1.01, 0, 0.66, 0, 0xffffff)], tint: [0x3fae5a, 0xff5a4e, 0xff9e3c] }
    ],
    cinema: () => [{ parts: (() => {
      const p = [rbx(1, 1, 1, 0, 0, 0, 0x4b3a6b), rbx(1.03, 0.06, 1.03, 0, 0.95, 0, SNOWC), rbx(0.8, 0.14, 0.12, 0, 0.32, 0.56, 0xffd43a),
        bx(0.76, 0.1, 0.01, 0, 0.34, 0.625, 0xff5a8a), rbx(0.12, 0.6, 0.06, 0, 0.45, 0.53, 0xff5a8a), bx(0.5, 0.25, 0.01, 0, 0, 0.505, 0x8fd8ff)];
      for (let i = 0; i < 9; i++) p.push(bx(0.03, 0.03, 0.01, -0.36 + i * 0.09, 0.47, 0.625, 0xfff1a8));
      return p;
    })() }],
    school: () => [
      { parts: [rbx(1, 0.8, 1, 0, 0, 0, 0xffffff)], tint: [0xd9825b, 0xe0a46a] },
      { parts: (() => {
        const p = [rbx(1.03, 0.05, 1.03, 0, 0.8, 0, SNOWC), rbx(0.18, 1, 0.3, 0, 0, 0.15, 0xc96f4a), rbx(0.2, 0.05, 0.32, 0, 0.98, 0.15, SNOWC),
          { geo: new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14), m: mtx(0, 0.86, 0.305, 1, 1, 1, 0, Math.PI / 2), c: 0xffffff },
          rbx(0.12, 0.3, 0.03, 0, 0, 0.5, 0x2f6fd0), bx(0.015, 0.9, 0.015, -0.47, 0, 0.6, 0xdddddd), bx(0.1, 0.06, 0.005, -0.42, 0.82, 0.6, 0xff4b3b)];
        for (let r = 0; r < 2; r++) for (let c = 0; c < 8; c++) {
          const x = -0.43 + c * 0.123; if (Math.abs(x) < 0.1) continue;
          p.push(bx(0.08, 0.16, 0.01, x, 0.15 + r * 0.32, 0.5, 0x8fd8ff), bx(0.08, 0.16, 0.01, x, 0.15 + r * 0.32, -0.5, 0x8fd8ff));
        }
        return p;
      })() }
    ],
    church: () => [{ parts: [
      rbx(0.9, 0.38, 0.8, 0, 0, 0.1, 0xf0e6d6),
      roof(0.8, 0.3, 0.96, 0, 0.38, 0.1, 0x8a4b2e, Math.PI / 2), roof(0.76, 0.29, 0.9, 0, 0.39, 0.1, SNOWC, Math.PI / 2),
      rbx(0.36, 0.62, 0.2, 0, 0, -0.38, 0xe6dccb), { geo: new THREE.ConeGeometry(0.26, 0.36, 4), m: mtx(0, 0.8, -0.38, 1, 1, 0.56, Math.PI / 4), c: SNOWC },
      bx(0.03, 0.12, 0.01, 0, 0.98, -0.38, 0xffd43a), bx(0.08, 0.025, 0.01, 0, 1.04, -0.38, 0xffd43a),
      { geo: new THREE.CylinderGeometry(0.07, 0.07, 0.01, 12), m: mtx(0, 0.45, -0.48, 1, 1, 1, 0, Math.PI / 2), c: 0xb27cff },
      rbx(0.14, 0.2, 0.03, 0, 0, -0.48, 0x6b3a22),
      bx(0.01, 0.12, 0.06, 0.45, 0.12, 0.0, 0x9be0ff), bx(0.01, 0.12, 0.06, 0.45, 0.12, 0.3, 0x9be0ff), bx(0.01, 0.12, 0.06, -0.45, 0.12, 0.0, 0x9be0ff), bx(0.01, 0.12, 0.06, -0.45, 0.12, 0.3, 0x9be0ff)] }],
    library: () => [{ parts: (() => {
      const p = [rbx(1.04, 0.08, 1.04, 0, 0, 0, 0xd8d4cc), rbx(1, 0.72, 0.8, 0, 0.08, -0.1, 0xf0e6d6), rbx(1.03, 0.06, 0.84, 0, 0.8, -0.1, SNOWC),
        roof(0.9, 0.16, 0.22, 0, 0.8, 0.38, 0xe6dccb),
        bx(0.86, 0.05, 0.2, 0, 0.75, 0.38, 0xe6dccb), rbx(0.14, 0.28, 0.03, 0, 0.08, 0.3, 0x6b3a22)];
      for (let i = 0; i < 6; i++) p.push({ geo: new THREE.CylinderGeometry(0.03, 0.03, 0.67, 8), m: mtx(-0.4 + i * 0.16, 0.415, 0.42, 1), c: 0xffffff });
      return p;
    })() }],
    hall: () => [{ parts: (() => {
      const p = [rbx(1.04, 0.06, 1.04, 0, 0, 0, 0xd8d4cc), rbx(1, 0.55, 0.85, 0, 0.06, -0.05, 0xf4e2c4), rbx(1.03, 0.05, 0.88, 0, 0.61, -0.05, SNOWC),
        rbx(0.3, 0.2, 0.3, 0, 0.61, -0.05, 0xf4e2c4), { geo: new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m: mtx(0, 0.8, -0.05, 1), c: 0x5fb49a },
        { geo: new THREE.SphereGeometry(0.152, 12, 8, 0, Math.PI * 2, 0, Math.PI / 4), m: mtx(0, 0.8, -0.05, 1), c: SNOWC },
        { geo: new THREE.CylinderGeometry(0.06, 0.06, 0.02, 14), m: mtx(0, 0.7, 0.105, 1, 1, 1, 0, Math.PI / 2), c: 0xffffff },
        rbx(0.16, 0.3, 0.03, 0, 0.06, 0.38, 0x6b3a22)];
      for (let i = 0; i < 4; i++) p.push({ geo: new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8), m: mtx(-0.3 + i * 0.2, 0.31, 0.42, 1), c: 0xffffff });
      return p;
    })() }],
    watertower: () => [{ parts: (() => {
      const p = [];
      [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].forEach(([x, z]) => p.push(bx(0.06, 0.62, 0.06, x, 0, z, 0x7a8699)));
      p.push(bx(0.66, 0.03, 0.03, 0, 0.3, 0.3, 0x7a8699), bx(0.66, 0.03, 0.03, 0, 0.3, -0.3, 0x7a8699), bx(0.03, 0.03, 0.66, 0.3, 0.3, 0, 0x7a8699), bx(0.03, 0.03, 0.66, -0.3, 0.3, 0, 0x7a8699));
      p.push({ geo: new THREE.CylinderGeometry(0.5, 0.5, 0.28, 14), m: mtx(0, 0.76, 0, 1), c: 0x6fc3ff },
        { geo: new THREE.ConeGeometry(0.52, 0.12, 14), m: mtx(0, 0.96, 0, 1), c: SNOWC }, bx(1.01, 0.05, 0.2, 0, 0.74, 0, 0xffffff));
      return p;
    })() }],
    barn: () => [{ parts: [
      rbx(1, 0.6, 1, 0, 0, 0, 0xc0392b),
      { geo: new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1, false, 0, Math.PI), m: mtx(0, 0.6, 0, 1.04, 0.62, 1.04, 0, 0, Math.PI / 2), c: SNOWC },
      rbx(0.4, 0.45, 0.03, 0, 0, 0.5, 0x8e2a20), bx(0.4, 0.04, 0.01, 0, 0.21, 0.52, 0xffffff), bx(0.04, 0.45, 0.01, 0, 0, 0.52, 0xffffff),
      bx(0.12, 0.1, 0.01, 0, 0.7, 0.52, 0xffffff)] }],
    silo: () => [{ parts: [
      { geo: new THREE.CylinderGeometry(0.5, 0.5, 0.88, 12), m: mtx(0, 0.44, 0, 1), c: 0xb8c2cc },
      { geo: new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), m: mtx(0, 0.86, 0, 1, 0.3, 1), c: SNOWC },
      bx(1.01, 0.02, 1.01, 0, 0.3, 0, 0x8a96a6), bx(1.01, 0.02, 1.01, 0, 0.6, 0, 0x8a96a6)] }],
    icespike: () => [{ parts: [
      { geo: new THREE.ConeGeometry(0.35, 1.6, 5), m: mtx(0, 0.8, 0, 1), c: 0x7fd6ff },
      { geo: new THREE.ConeGeometry(0.2, 1.0, 5), m: mtx(0.3, 0.5, 0.15, 1, 1, 1, 0, 0.3, -0.3), c: 0xb6ecff }] }]
  };

  // ---------- Kenney models (CC0, www.kenney.nl), baked into js/models.js ----------
  // They replace the hand-built shapes. Cars (thousands of triangles each, hundreds in car parks) switch back to simple shapes when zoomed far out.
  const KEN = {
    house: { far: true, keys: 'abcdeghijl'.split('').map(c => 'house-' + c), tint: [0xffd2b8, 0xc9e2ff, 0xfff0a8, 0xcdf2c4, 0xe4d4ff, 0xffd0dc, 0xffffff] },
    shop: { far: true, keys: 'abcdeh'.split('').map(c => 'shop-' + c), tint: [0xffa878, 0xff8f8f, 0x7fbaff, 0xffd84a, 0x8fdc7a, 0xc29bff] },
    apartment: { far: true, keys: ['apt-i', 'apt-k'], tint: [0xffb88a, 0xa8c8ff, 0xff9f8a, 0xffe08a, 0xa8e0a0, 0xd2b8ff] },
    hotel: { far: true, keys: ['apt-i'], tint: [0xc9a0ff] },
    office: { far: true, keys: ['tower-a', 'tower-b', 'tower-e'], tint: [0x9cc8ff, 0x8fe0e8, 0xb8c4f0, 0x9ce8d8, 0xc0d0ff, 0x8fe8c0] },
    car: { keys: ['car-sedan', 'car-suv', 'car-hatchback-sports', 'car-taxi', 'car-van', 'car-police'] },
    pine: { keys: ['pine-a', 'pine-b', 'pine-c'], metres: true },
    // designed in Blender (tools/blender/buildings.py -> js/buildings.js): already shaped to the unit prop box
    hospital: { far: true, unit: true, keys: ['b-hospital'] }, station: { far: true, unit: true, keys: ['b-station'] },
    platform: { far: true, unit: true, keys: ['b-platform'] }, firestation: { far: true, unit: true, keys: ['b-firestation'] },
    police: { far: true, unit: true, keys: ['b-police'] }, school: { far: true, unit: true, keys: ['b-school'], tint: [0xd9825b, 0xe0a46a] },
    church: { far: true, unit: true, keys: ['b-church'] }, library: { far: true, unit: true, keys: ['b-library'] },
    hall: { far: true, unit: true, keys: ['b-hall'] }, cinema: { far: true, unit: true, keys: ['b-cinema'] },
    market: { far: true, unit: true, keys: ['b-market'], tint: [0x3fae5a, 0xff5a4e, 0xff9e3c] }, kiosk: { far: true, unit: true, keys: ['b-kiosk'] },
    gascanopy: { far: true, unit: true, keys: ['b-gascanopy'] }, garage: { far: true, unit: true, keys: ['b-garage'] },
    barn: { far: true, unit: true, keys: ['b-barn'] }, silo: { far: true, unit: true, keys: ['b-silo'] },
    watertower: { far: true, unit: true, keys: ['b-watertower'] }, fence: { far: true, unit: true, keys: ['b-fence'] },
    lamp: { far: true, unit: true, keys: ['b-lamp'] },
    // designed in Blender: tools/blender/objects.py (the stake's flag is tinted with the colour of the district beyond)
    stake: { far: true, unit: true, keys: ['x-stake'], tint: C.zones.map(z => z.map) },
    deadtree: { far: true, unit: true, keys: ['x-deadtree'] },
    freight: { far: true, unit: true, keys: ['b-freight'], tint: [0xe0603c, 0x3f8fe0, 0x5cc05a, 0xf0b62c, 0xa86ee0, 0xe04848, 0x2f6fd0, 0xf2c94c] }
  };
  const modelCache = {};
  function model(key) {
    if (modelCache[key]) return modelCache[key];
    const m = SNOW.MODELS[key], bin = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
    const q = new Uint16Array(bin(m.p).buffer), ci = bin(m.c), ib = bin(m.i);
    const pos = new Float32Array(m.v * 3), col = new Float32Array(m.v * 3), msk = new Float32Array(m.v);
    for (let k = 0; k < m.v; k++) {
      pos[k * 3] = (q[k * 3] / 65535 - 0.5) * m.r; pos[k * 3 + 1] = q[k * 3 + 1] / 65535 * m.r; pos[k * 3 + 2] = (q[k * 3 + 2] / 65535 - 0.5) * m.r;
      const e = ci[k] * 4;
      col[k * 3] = Math.pow(m.pal[e] / 255, 2.2); col[k * 3 + 1] = Math.pow(m.pal[e + 1] / 255, 2.2); col[k * 3 + 2] = Math.pow(m.pal[e + 2] / 255, 2.2);
      msk[k] = m.pal[e + 3];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('tmask', new THREE.BufferAttribute(msk, 1));
    g.setIndex(new THREE.BufferAttribute(m.w === 32 ? new Uint32Array(ib.buffer) : new Uint16Array(ib.buffer), 1));
    g.computeBoundingSphere();
    return (modelCache[key] = { geo: g, d: m.d });
  }
  // Instance colour only recolours the walls (tmask = 1), so roofs, windows and snow keep their own colours
  const kenMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  kenMat.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float tmask;\n' + sh.vertexShader.replace('#include <color_vertex>',
      'vColor = vec3(1.0);\nvColor *= color;\n#ifdef USE_INSTANCING_COLOR\nvColor *= mix(vec3(1.0), instanceColor, tmask);\n#endif');
  };
  kenMat.customProgramCacheKey = () => 'ken';
  // Pick a variant whose footprint shape is close to the prop's, so models stretch as little as possible
  world.model = model; world.kenMat = kenMat;
  function kenVariant(type, p) {
    const K = KEN[type], h = Math.abs(Math.floor(p.x * 7.13 + p.z * 3.71));
    if (K.metres || K.unit) return K.keys[h % K.keys.length];
    const want = p.w / p.d;
    const ranked = K.keys.slice().sort((a, b) => Math.abs(Math.log(model(a).d[0] / model(a).d[2] / want)) - Math.abs(Math.log(model(b).d[0] / model(b).d[2] / want)));
    return ranked[h % Math.min(4, ranked.length)];
  }

  const UNIFORM = { pine: 1, deadtree: 1, rock: 1, icespike: 1, stake: 1, lamp: 1, watertower: 1, silo: 1 };
  const SECTOR = 64, SN = M / SECTOR;     // props are drawn per 64 m sector, only near the view
  const sectors = []; // {group, x0, z0}
  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  function buildProps() {
    const T = SNOW.terrain;
    const defs = {};
    Object.keys(PROP_DEFS).forEach(k => {
      // hi: rounded edges; lo: the same parts as plain boxes, used when zoomed far out (rounding too small to see)
      defs[k] = PROP_DEFS[k]().map(layer => ({
        geo: merge(layer.parts),
        lo: layer.parts.some(pt => pt.geo === RBOX) ? merge(layer.parts.map(pt => pt.geo === RBOX ? Object.assign({}, pt, { geo: BOX }) : pt)) : null,
        tint: layer.tint ? layer.tint.map(c => new THREE.Color(c)) : null
      }));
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
      let simple = sectors[+s].group;
      if (KEN[type]) {
        // detailed Kenney group (close up) + the simple shapes (far out); setPropDetail swaps them
        const hiG = new THREE.Group(), loG = new THREE.Group(); loG.visible = false;
        sectors[+s].group.add(hiG, loG); simple = loG;
        if (KEN[type].far) loG.visible = false, loG.userData.never = true; else kenGroups.push({ hi: hiG, lo: loG });
        const byKey = new Map();
        list.forEach(p => { const k = kenVariant(type, p); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(p); });
        const K = KEN[type];
        byKey.forEach((ps, k) => {
          const md = model(k), im = new THREE.InstancedMesh(md.geo, kenMat, ps.length);
          im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
          ps.forEach((p, i) => {
            const uniform = UNIFORM[p.type];
            e.set(0, uniform ? p.rot : (p.rot ? Math.PI / 2 : 0), 0); q.setFromEuler(e); v.set(p.x, 0, p.z);
            if (K.metres || K.unit) sc.set(p.w, p.h, p.d);
            else sc.set(p.w, md.d[1] * (p.w / md.d[0] + p.d / md.d[2]) / 2, p.d);
            m4.compose(v, q, sc); im.setMatrixAt(i, m4);
            if (K.tint) im.setColorAt(i, new THREE.Color(K.tint[p.tint % K.tint.length]));
          });
          hiG.add(im);
        });
      }
      defs[type].forEach(layer => {
        const im = new THREE.InstancedMesh(layer.geo, propMat, list.length);
        if (layer.lo) { im.userData.hi = layer.geo; im.userData.lo = layer.lo; lodMeshes.push(im); }
        im.castShadow = true; im.receiveShadow = true;
        im.frustumCulled = false;
        list.forEach((p, i) => {
          const uniform = UNIFORM[p.type];
          const ry = uniform ? p.rot : (p.rot ? Math.PI / 2 : 0);
          e.set(0, ry, 0); q.setFromEuler(e);
          v.set(p.x, 0, p.z);
          if (uniform) sc.set(p.w, p.h, p.d); else sc.set(p.w, p.h, p.d);
          m4.compose(v, q, sc);
          im.setMatrixAt(i, m4);
          if (layer.tint) im.setColorAt(i, layer.tint[p.tint % layer.tint.length]);
        });
        simple.add(im);
      });
    });
  }
  const lodMeshes = [], kenGroups = [];
  let propsLo = false;
  function setPropDetail(lo) {
    if (lo === propsLo) return;
    propsLo = lo;
    for (let i = 0; i < lodMeshes.length; i++) lodMeshes[i].geometry = lo ? lodMeshes[i].userData.lo : lodMeshes[i].userData.hi;
    for (let i = 0; i < kenGroups.length; i++) { kenGroups[i].hi.visible = !lo; kenGroups[i].lo.visible = lo; }
  }
  function updateSectors(x0, z0, x1, z1) {
    setPropDetail(propsLo ? view > 60 : view > 66); // hysteresis so it doesn't flip back and forth
    const pad = 14;   // a little beyond the screen, for shadows cast from just off-screen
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
  // coloured particle (sparkles, confetti)
  function spawnColor(x, y, z, vx, vy, vz, life, grav, r, g, b) {
    spawn(x, y, z, vx, vy, vz, life, grav, 1);
    const o = ((pNext + P - 1) % P) * 3;
    pCol[o] = r; pCol[o + 1] = g; pCol[o + 2] = b;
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
      fPos[o + 1] -= fSpd[i] * dt * (world.flakeBoost || 1);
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
    world.screenW = W; world.screenH = Hh;   // cached: reading innerWidth mid-frame can force a page layout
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
    if (world.shakeOffset) { // screen shake: nudge sideways in screen space
      const a = Math.random() * Math.PI * 2, m = world.shakeOffset;
      camera.translateX(Math.cos(a) * m); camera.translateY(Math.sin(a) * m);
    }
    // world units per pixel: landscape shows `view` metres across; portrait shows a bit less so things stay readable
    const s = view * (world.zoomMult || 1) / Math.max(W, Hh * 0.9);
    camera.left = -W / 2 * s; camera.right = W / 2 * s;
    camera.top = Hh / 2 * s; camera.bottom = -Hh / 2 * s;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    updateShadow();
    world.unitsPerPixel = s;
  }
  function setView(v, instant) { viewGoal = v; if (instant) view = v; }
  world.viewSize = () => view;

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
    scene, camera, renderer, dpr, buildGround, buildProps, updateSectors, spawn, spawnColor, updateParticles,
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
