// Tool brushes, snow removal, particles, and the tool model that follows the pointer.
(function () {
  const C = SNOW.CONFIG;
  const W = SNOW.world;
  const G = C.grid;
  const state = SNOW.state;

  // ---------- brush shapes ----------
  const offsets = {};
  C.tools.forEach(t => {
    const r = t.radius, list = [];
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++)
        if (dx * dx + dz * dz <= (r + 0.5) * (r + 0.5)) list.push(dx, dz);
    offsets[t.id] = list;
  });

  function cellAt(wx, wz) {
    const gx = Math.floor((wx + W.HALF) / C.cellSize);
    const gz = Math.floor((wz + W.HALF) / C.cellSize);
    if (gx < 0 || gz < 0 || gx >= G || gz >= G) return -1;
    return gz * G + gx;
  }

  // Remove up to `amount` depth from every cell under the brush. Returns snow removed (in cells).
  function applyBrush(wx, wz, amount, toolId) {
    const gx = Math.floor((wx + W.HALF) / C.cellSize);
    const gz = Math.floor((wz + W.HALF) / C.cellSize);
    const off = offsets[toolId || state.equipped];
    const snow = state.snow;
    let removed = 0, spawned = 0;
    for (let k = 0; k < off.length; k += 2) {
      const x = gx + off[k], z = gz + off[k + 1];
      if (x < 0 || z < 0 || x >= G || z >= G) continue;
      const i = z * G + x;
      const d = snow[i];
      if (d <= 0) continue;
      const r = d < amount ? d : amount;
      const nd = d - r < 0.02 ? 0 : d - r; // snap tiny leftovers to bare ground
      removed += d - nd;
      snow[i] = nd;
      W.markDirty(i);
      if (spawned < 8 && Math.random() < 0.6) {
        spawnPuff(W.cellX[i], d * C.snowHeight, W.cellZ[i], toolId === 'blower');
        spawned++;
      }
    }
    if (removed > 0) {
      SNOW.earn(removed * C.valuePerCell, wx, wz);
      bob = 1;
    }
    return removed;
  }

  // ---------- particles (pooled) ----------
  const P = 400;
  const pPos = new Float32Array(P * 3).fill(-1000);
  const pVel = new Float32Array(P * 3);
  const pLife = new Float32Array(P);
  let pNext = 0;
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 5 * W.dpr, sizeAttenuation: false }));
  pts.frustumCulled = false;
  W.scene.add(pts);

  function spawnPuff(x, y, z, blower) {
    const i = pNext; pNext = (pNext + 1) % P;
    const o = i * 3;
    pPos[o] = x + (Math.random() - 0.5) * 0.6;
    pPos[o + 1] = y + 0.1;
    pPos[o + 2] = z + (Math.random() - 0.5) * 0.6;
    if (blower) { // thrown up and off to the side, like a blower chute
      pVel[o] = -4 - Math.random() * 3; pVel[o + 1] = 7 + Math.random() * 4; pVel[o + 2] = -1 + Math.random() * 2;
    } else {
      pVel[o] = (Math.random() - 0.5) * 3; pVel[o + 1] = 3 + Math.random() * 3; pVel[o + 2] = (Math.random() - 0.5) * 3;
    }
    pLife[i] = 0.5 + Math.random() * 0.4;
  }

  let anyAlive = false;
  function updateParticles(dt) {
    let alive = false;
    for (let i = 0; i < P; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      const o = i * 3;
      if (pLife[i] <= 0) { pPos[o + 1] = -1000; alive = true; continue; }
      pVel[o + 1] -= 18 * dt;
      pPos[o] += pVel[o] * dt; pPos[o + 1] += pVel[o + 1] * dt; pPos[o + 2] += pVel[o + 2] * dt;
      alive = true;
    }
    if (alive || anyAlive) pGeo.attributes.position.needsUpdate = true;
    anyAlive = alive;
  }

  // ---------- tool models ----------
  const box = (w, h, d, c, x, y, z, g) => W.box(w, h, d, c, x, y, z, g);
  function makeModel(id) {
    const g = new THREE.Group();
    if (id === 'hands') {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), W.mat(0xc0392b));
      m.scale.set(1, 0.8, 1.2); m.position.y = 0.5; g.add(m);
      box(0.3, 0.45, 0.35, 0xc0392b, 0.45, 0.4, 0, g);
      box(0.6, 0.35, 0.6, 0xecf0f1, 0, 0.95, -0.2, g);
    } else if (id === 'shovel') {
      box(0.1, 2.6, 0.1, 0x8b5a2b, 0, 0.4, 0, g).rotation.x = -0.5;
      box(0.9, 0.08, 0.9, 0x95a5a6, 0, 0.05, 0.35, g);
      box(0.4, 0.12, 0.12, 0x2c3e50, 0, 2.6, -1.2, g);
    } else if (id === 'wide') {
      box(0.12, 2.8, 0.12, 0x8b5a2b, 0, 0.4, 0, g).rotation.x = -0.5;
      box(3.6, 0.6, 0.12, 0x2e86c1, 0, 0.05, 0.7, g);
      box(3.6, 0.08, 0.6, 0x2e86c1, 0, 0.05, 0.4, g);
      box(0.6, 0.12, 0.12, 0x2c3e50, 0, 2.8, -1.3, g);
    } else if (id === 'blower') {
      box(2.2, 1.3, 1.8, 0xd35400, 0, 0.3, 0, g);
      box(2.6, 1.0, 0.5, 0x2c3e50, 0, 0.1, 1.0, g);
      box(0.4, 1.6, 0.4, 0x2c3e50, -0.6, 1.4, 0.2, g).rotation.z = 0.5;
      [-1.0, 1.0].forEach(x => {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 8), W.mat(0x222222));
        w.rotation.z = Math.PI / 2; w.position.set(x, 0.4, -0.6); g.add(w);
      });
      box(0.1, 1.6, 0.1, 0x7f8c8d, -0.8, 1.2, -1.2, g).rotation.x = -0.4;
      box(0.1, 1.6, 0.1, 0x7f8c8d, 0.8, 1.2, -1.2, g).rotation.x = -0.4;
      box(1.7, 0.12, 0.12, 0x2c3e50, 0, 2.6, -1.6, g);
    }
    g.visible = false;
    W.scene.add(g);
    return g;
  }
  const models = {};
  C.tools.forEach(t => { models[t.id] = makeModel(t.id); });

  // Brush ring shows the area a tool will clear
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40),
    new THREE.MeshBasicMaterial({ color: 0x1f6fb2, transparent: true, opacity: 0.55, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 2;
  ring.visible = false;
  W.scene.add(ring);

  let bob = 0;
  function updateCursor(dt, t, pos, visible) {
    const tool = SNOW.tool();
    C.tools.forEach(tt => { models[tt.id].visible = false; });
    ring.visible = visible;
    if (!visible) return;
    const m = models[tool.id];
    m.visible = true;
    const r = tool.radius + 0.5;
    ring.scale.set(r, r, 1);
    ring.position.set(pos.x, C.snowHeight + 0.15, pos.z);
    bob = Math.max(0, bob - dt * 6);
    const shake = tool.mode === 'continuous' && SNOW.input.active ? Math.sin(t * 60) * 0.06 : 0;
    m.position.set(pos.x + shake, C.snowHeight * 0.4 + bob * 0.5, pos.z);
    m.rotation.y = Math.PI / 4;
    m.rotation.x = -bob * 0.3;
  }

  SNOW.tools = { applyBrush, cellAt, updateParticles, updateCursor, offsets };
})();
