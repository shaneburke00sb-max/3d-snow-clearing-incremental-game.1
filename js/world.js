// Scene, camera, lights, static props and the snow field.
(function () {
  const C = SNOW.CONFIG;
  const G = C.grid;
  const HALF = G * C.cellSize / 2;
  const N = G * G;

  const world = {};

  // ---------- renderer / scene / camera ----------
  const canvas = document.getElementById('game');
  const dpr = Math.min(window.devicePixelRatio || 1, Math.min(window.innerWidth, window.innerHeight) < 600 ? 1.5 : 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0xbcd3e6);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbcd3e6, 160, 260);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
  // Fixed isometric-style angle. Portrait screens get a less rotated, steeper view
  // so the yard fills the narrow width instead of showing as a thin diamond.
  function placeCamera(portrait) {
    const yaw = THREE.MathUtils.degToRad(portrait ? 18 : 45);
    const pitch = THREE.MathUtils.degToRad(portrait ? 52 : 38);
    const dist = 120;
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
  }
  placeCamera(false);

  scene.add(new THREE.HemisphereLight(0xeef5ff, 0x7c8a99, 1.6));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.9);
  sun.position.set(-30, 60, 25);
  scene.add(sun);

  // ---------- helpers ----------
  const matCache = {};
  function mat(color) {
    if (!matCache[color]) matCache[color] = new THREE.MeshLambertMaterial({ color, flatShading: true });
    return matCache[color];
  }
  function box(w, h, d, color, x, y, z, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
    m.position.set(x, y + h / 2, z);
    (parent || scene).add(m);
    return m;
  }
  function blobShadow(x, z, r) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 10),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.12, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.02, z);
    scene.add(m);
  }

  // ---------- ground ----------
  // Outer snowy ground (never clearable)
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(0xe6eef7));
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.02;
  scene.add(outer);

  // Yard ground revealed under the snow: frozen grass, a driveway and a stone path.
  box(G, 0.04, G, 0x7d8f63, 0, -0.04, 0);
  box(8, 0.05, G, 0x5d6168, HALF - 7, -0.04, 0);            // driveway
  for (let i = 0; i < 10; i++) {                              // stepping-stone path
    const z = -HALF + 3 + i * 3.6;
    box(2.2, 0.05, 2.2, i % 2 ? 0x9a948a : 0x8b867c, -4 + Math.sin(i * 0.9) * 1.5, -0.04, z);
  }
  // Road beyond the front edge
  box(G + 40, 0.03, 10, 0x4a4d52, 0, -0.03, HALF + 8);
  for (let x = -HALF - 16; x < HALF + 20; x += 6) box(3, 0.035, 0.4, 0xd9d4b0, x, -0.03, HALF + 8);

  // ---------- props ----------
  // House behind the yard
  const house = new THREE.Group();
  box(16, 7, 10, 0xb5654a, 0, 0, 0, house);
  box(1.8, 3.4, 0.3, 0x5a3b2c, 2, 0, 5.05, house);           // door
  box(2.2, 2, 0.3, 0xcfe6f5, -3.5, 3, 5.05, house);          // window
  box(2.2, 2, 0.3, 0xcfe6f5, 6, 3, 5.05, house);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(11.5, 5, 4, 1), mat(0xf4f8ff));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1, 1, 0.68);
  roof.position.set(0, 9.5, 0);
  house.add(roof);
  box(1.4, 3, 1.4, 0x7a4636, 4.5, 9, -1.5, house);           // chimney
  house.position.set(-4, 0, -HALF - 7);
  scene.add(house);

  // Garage next to the driveway
  box(10, 5, 8, 0x9f9a8e, HALF - 7, 0, -HALF - 6);
  box(7.5, 3.6, 0.3, 0xd8d2c4, HALF - 7, 0, -HALF - 1.9);
  box(10.6, 0.8, 8.6, 0xf4f8ff, HALF - 7, 5, -HALF - 6);

  function tree(x, z, s) {
    const g = new THREE.Group();
    box(0.7 * s, 1.6 * s, 0.7 * s, 0x6b4a32, 0, 0, 0, g);
    const tiers = [[3.2, 3.2, 1.2], [2.5, 2.8, 3.1], [1.7, 2.4, 4.8]];
    tiers.forEach(([r, h, y], i) => {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r * s, h * s, 7), mat(0x2f5d46));
      c.position.y = y * s + h * s / 2;
      g.add(c);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * s * 0.62, h * s * 0.45, 7), mat(0xf4f8ff));
      cap.position.y = y * s + h * s * 0.82;
      cap.rotation.y = i * 0.4;
      g.add(cap);
    });
    g.position.set(x, 0, z);
    g.rotation.y = x * 1.7 + z;
    scene.add(g);
    blobShadow(x, z, 2.8 * s);
  }
  [[-HALF - 5, -HALF + 4, 1.2], [-HALF - 4, -6, 1.0], [-HALF - 6, 6, 1.3], [-HALF - 4, HALF - 4, 0.9],
   [HALF + 5, -HALF + 3, 1.1], [HALF + 4, 2, 0.9], [HALF + 6, HALF - 6, 1.2],
   [-HALF - 14, -HALF - 6, 1.5], [HALF + 14, -HALF - 10, 1.4], [-HALF - 12, HALF - 10, 1.3]]
    .forEach(t => tree(t[0], t[1], t[2]));

  function rock(x, z, s) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat(0x8a8f96));
    r.position.set(x, s * 0.4, z);
    r.rotation.set(x, z, 0);
    scene.add(r);
  }
  rock(-HALF - 2.5, HALF - 12, 1.1); rock(HALF + 2.5, -8, 0.8); rock(-HALF - 8, -HALF - 1, 1.4);

  // Low picket fence on the left and right edges, leaving the front open
  for (let z = -HALF; z <= HALF; z += 2) {
    box(0.3, 1.4, 0.3, 0x8c6a4a, -HALF - 0.8, 0, z);
    box(0.3, 1.4, 0.3, 0x8c6a4a, HALF + 0.8, 0, z);
  }
  box(0.15, 0.25, G, 0x8c6a4a, -HALF - 0.8, 0.9, 0);
  box(0.15, 0.25, G, 0x8c6a4a, HALF + 0.8, 0.9, 0);
  // Mailbox at the front
  box(0.3, 1.6, 0.3, 0x6b4a32, HALF - 12, 0, HALF + 2);
  box(0.9, 0.7, 1.3, 0x3e5f8a, HALF - 12, 1.6, HALF + 2);

  // ---------- snow field ----------
  // One InstancedMesh box per cell; box bottom sits at y=0 so scaling Y shows depth.
  const snowGeo = new THREE.BoxGeometry(C.cellSize, 1, C.cellSize);
  snowGeo.translate(0, 0.5, 0);
  const snowMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const snowMesh = new THREE.InstancedMesh(snowGeo, snowMat, N);
  snowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  snowMesh.frustumCulled = false;

  const lump = new Float32Array(N);   // gentle height variation so the blanket isn't flat
  const tint = new Float32Array(N);   // per-cell brightness variation
  const cx = new Float32Array(N), cz = new Float32Array(N);
  const tmpColor = new THREE.Color();
  const deep = new THREE.Color(0xf6f9ff), thin = new THREE.Color(0xa9bccf);
  const mArr = snowMesh.instanceMatrix.array;

  for (let z = 0; z < G; z++) {
    for (let x = 0; x < G; x++) {
      const i = z * G + x;
      cx[i] = (x + 0.5) * C.cellSize - HALF;
      cz[i] = (z + 0.5) * C.cellSize - HALF;
      lump[i] = 1 + 0.12 * Math.sin(x * 0.45 + z * 0.2) * Math.cos(z * 0.38 - x * 0.1) + 0.05 * Math.sin(x * 1.7 + z * 2.3);
      tint[i] = 0.97 + 0.03 * Math.sin(x * 3.1 + z * 1.3);
      const o = i * 16;
      mArr[o] = 1; mArr[o + 5] = 1; mArr[o + 10] = 1; mArr[o + 15] = 1;
      mArr[o + 12] = cx[i]; mArr[o + 14] = cz[i];
    }
  }
  snowMesh.setColorAt(0, deep); // allocates instanceColor
  scene.add(snowMesh);

  function writeCell(i) {
    const d = SNOW.state.snow[i];
    const o = i * 16;
    if (d < 0.02) {
      mArr[o] = 0; mArr[o + 5] = 0; mArr[o + 10] = 0;
    } else {
      mArr[o] = 1; mArr[o + 10] = 1;
      mArr[o + 5] = d * C.snowHeight * lump[i];
    }
    tmpColor.copy(thin).lerp(deep, Math.min(1, d * 2.2)).multiplyScalar(tint[i]);
    snowMesh.setColorAt(i, tmpColor);
  }

  const dirty = new Uint8Array(N);
  const dirtyList = new Int32Array(N);
  let dirtyCount = 0;
  function markDirty(i) {
    if (!dirty[i]) { dirty[i] = 1; dirtyList[dirtyCount++] = i; }
  }
  function flushSnow() {
    if (!dirtyCount) return;
    for (let k = 0; k < dirtyCount; k++) { const i = dirtyList[k]; writeCell(i); dirty[i] = 0; }
    dirtyCount = 0;
    snowMesh.instanceMatrix.needsUpdate = true;
    snowMesh.instanceColor.needsUpdate = true;
  }
  function refreshAllSnow() {
    for (let i = 0; i < N; i++) markDirty(i);
    flushSnow();
  }

  // ---------- falling snow (ambient) ----------
  const FLAKES = 500;
  const flakePos = new Float32Array(FLAKES * 3);
  const flakeSpd = new Float32Array(FLAKES);
  for (let i = 0; i < FLAKES; i++) {
    flakePos[i * 3] = (Math.random() - 0.5) * 110;
    flakePos[i * 3 + 1] = Math.random() * 40;
    flakePos[i * 3 + 2] = (Math.random() - 0.5) * 110;
    flakeSpd[i] = 2 + Math.random() * 2.5;
  }
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(flakePos, 3).setUsage(THREE.DynamicDrawUsage));
  const flakes = new THREE.Points(flakeGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 3 * dpr, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false }));
  flakes.frustumCulled = false;
  scene.add(flakes);

  function updateFlakes(dt, t) {
    for (let i = 0; i < FLAKES; i++) {
      const o = i * 3;
      flakePos[o + 1] -= flakeSpd[i] * dt;
      flakePos[o] += Math.sin(t * 0.8 + i) * 0.6 * dt;
      if (flakePos[o + 1] < 0) flakePos[o + 1] += 40;
    }
    flakeGeo.attributes.position.needsUpdate = true;
  }

  // ---------- camera fit ----------
  // Fit the yard (plus a little surrounding scenery) into the area between the HUD bars.
  const fitPts = [];
  [-HALF - 3, HALF + 3].forEach(x => [-HALF - 3, HALF + 3].forEach(z => [0, 1].forEach(y => fitPts.push(new THREE.Vector3(x, y, z)))));
  const v = new THREE.Vector3();
  function resize() {
    const W = window.innerWidth, H = window.innerHeight;
    renderer.setSize(W, H, false);
    placeCamera(W / H < 0.8);
    const top = SNOW.ui ? SNOW.ui.topInset() : 70;
    const bottom = SNOW.ui ? SNOW.ui.bottomInset() : 120;
    const availH = Math.max(100, H - top - bottom);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    fitPts.forEach(p => {
      v.copy(p).applyMatrix4(camera.matrixWorldInverse);
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    });
    const s = Math.max((maxX - minX) / (W - 16), (maxY - minY) / availH); // world units per pixel
    const ccx = (minX + maxX) / 2, ccy = (minY + maxY) / 2;
    const pc = top + availH / 2;
    camera.left = ccx - W / 2 * s;
    camera.right = ccx + W / 2 * s;
    camera.top = ccy + pc * s;
    camera.bottom = camera.top - H * s;
    camera.updateProjectionMatrix();
    world.unitsPerPixel = s;
  }

  // ---------- picking ----------
  const raycaster = new THREE.Raycaster();
  const pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -C.snowHeight * 0.5);
  const ndc = new THREE.Vector2();
  function screenToWorld(clientX, clientY, out) {
    ndc.set(clientX / window.innerWidth * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray.intersectPlane(pickPlane, out);
  }
  function worldToScreen(p, out) {
    v.copy(p).project(camera);
    out.x = (v.x + 1) / 2 * window.innerWidth;
    out.y = (1 - v.y) / 2 * window.innerHeight;
    return out;
  }

  world.scene = scene;
  world.camera = camera;
  world.renderer = renderer;
  world.dpr = dpr;
  world.HALF = HALF;
  world.cellX = cx; world.cellZ = cz;
  world.markDirty = markDirty;
  world.flushSnow = flushSnow;
  world.refreshAllSnow = refreshAllSnow;
  world.updateFlakes = updateFlakes;
  world.resize = resize;
  world.screenToWorld = screenToWorld;
  world.worldToScreen = worldToScreen;
  world.box = box;
  world.mat = mat;
  SNOW.world = world;
})();
