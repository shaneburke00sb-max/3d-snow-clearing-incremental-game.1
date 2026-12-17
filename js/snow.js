// The snow: 4.2 million tiles of depth, chunked meshes for the visible area, and clearing.
(function () {
  const C = SNOW.CONFIG;
  let T = null;                          // SNOW.terrain, set in generate()
  const M = C.worldSize;
  const TILE = C.tile;
  const G = Math.round(M / TILE);        // tiles per side (2048)
  const CT = C.chunkTiles;               // tiles per chunk side (32)
  const NC = G / CT;                     // chunks per side (64)
  const CM = CT * TILE;                  // chunk size in metres (16)
  const BYTE_M = C.maxSnow / 255;        // metres per depth unit
  const STEP = C.snowStep;
  const ZN = C.zones.length;
  const TILE_AREA = TILE * TILE;

  const depth = new Uint8Array(G * G);
  const zoneTotal = new Float64Array(ZN), zoneLeft = new Float64Array(ZN);
  const zoneOpen = new Uint8Array(ZN).fill(1);   // districts you hold a contract for (others can't be cleared)
  function setOpen(n) { for (let i = 0; i < ZN; i++) zoneOpen[i] = i < n ? 1 : 0; }
  let totalBytes = 0, leftBytes = 0, tilesLeft = 0, tilesTotal = 0;
  // Minimap blocks: 8x8 tiles (4 m) each -> 256 x 256
  const BT = 8, BN = G / BT;
  const blockLeft = new Uint16Array(BN * BN), blockTotal = new Uint16Array(BN * BN);
  const blockDirty = new Uint8Array(BN * BN);
  const blockDirtyList = [];
  const saveDirty = new Set();

  function tileZone(tx, tz) { return T.zoneMap[((tz * TILE) | 0) * M + ((tx * TILE) | 0)]; }

  // ---------- generation ----------
  function generate() {
    T = SNOW.terrain;
    const zd = C.zones.map(z => z.depth / BYTE_M);
    for (let tz = 0; tz < G; tz++) {
      const z = (tz + 0.5) * TILE;
      const zrow = ((tz * TILE) | 0) * M;
      for (let tx = 0; tx < G; tx++) {
        const x = (tx + 0.5) * TILE;
        const zi = T.zoneMap[zrow + ((tx * TILE) | 0)];
        const drift = T.driftAt(x, z);
        let b = zd[zi] * (0.65 + 0.7 * drift);
        b = Math.round(b / STEP) * STEP;
        depth[tz * G + tx] = b < STEP ? STEP : b > 255 ? 255 : b;
      }
    }
    // No snow inside buildings; a little bare ground right at tree trunks
    T.colliders.forEach(c => {
      if (c.r) {
        const r = c.r * 0.45;
        forTilesInRect(c.x - r, c.z - r, c.x + r, c.z + r, (i, x, z) => { if (Math.hypot(x - c.x, z - c.z) < r) depth[i] = 0; });
      } else if (c.solid) {
        forTilesInRect(c.x - c.hw, c.z - c.hd, c.x + c.hw, c.z + c.hd, i => { depth[i] = 0; });
      }
    });
    // The depot's block starts plowed
    [T.DEPOT.block, T.CAMPUS].forEach(L => forTilesInRect(L.x0, L.z0, L.x1 - 0.01, L.z1 - 0.01, i => { depth[i] = 0; }));
    // Initial totals (the goal never changes)
    zoneTotal.fill(0);
    totalBytes = 0; tilesTotal = 0;
    for (let tz = 0; tz < G; tz++) for (let tx = 0; tx < G; tx++) {
      const d = depth[tz * G + tx];
      if (!d) continue;
      zoneTotal[tileZone(tx, tz)] += d;
      totalBytes += d; tilesTotal++;
      blockTotal[(tz >> 3) * BN + (tx >> 3)] += d;
    }
  }

  function forTilesInRect(x0, z0, x1, z1, fn) {
    const tx0 = Math.max(0, Math.floor(x0 / TILE)), tx1 = Math.min(G - 1, Math.floor(x1 / TILE));
    const tz0 = Math.max(0, Math.floor(z0 / TILE)), tz1 = Math.min(G - 1, Math.floor(z1 / TILE));
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) fn(tz * G + tx, (tx + 0.5) * TILE, (tz + 0.5) * TILE);
  }

  // Recompute what's left (after generation or after loading a save)
  function recount() {
    zoneLeft.fill(0); blockLeft.fill(0);
    leftBytes = 0; tilesLeft = 0;
    for (let tz = 0; tz < G; tz++) for (let tx = 0; tx < G; tx++) {
      const d = depth[tz * G + tx];
      if (!d) continue;
      zoneLeft[tileZone(tx, tz)] += d;
      leftBytes += d; tilesLeft++;
      blockLeft[(tz >> 3) * BN + (tx >> 3)] += d;
    }
    for (let i = 0; i < BN * BN; i++) markBlock(i);
  }
  function markBlock(b) { if (!blockDirty[b]) { blockDirty[b] = 1; blockDirtyList.push(b); } }

  // ---------- chunk meshes ----------
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  // Small shader tweak: faint per-12cm grain on the snow + rare sparkles on top faces
  material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vUp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvUp = normal.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vUp;\nfloat snowHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat grain = snowHash(floor(vWPos.xz * 8.0) + floor(vWPos.y * 8.0));\ndiffuseColor.rgb *= 0.975 + 0.035 * grain;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nif (vUp > 0.5 && snowHash(floor(vWPos.xz * 9.0) + 7.3) > 0.993) gl_FragColor.rgb += 0.28;');
  };
  material.customProgramCacheKey = () => 'snow-v1';
  const group = new THREE.Group();
  SNOW.world.scene.add(group);
  const active = new Map();   // chunk index -> {mesh, dirty}
  const free = [];
  const needBuild = new Uint8Array(NC * NC);

  // Scratch buffers for building one chunk (grown if ever needed)
  let cap = 60000;
  let sp = new Float32Array(cap * 3), sn = new Float32Array(cap * 3), sc = new Float32Array(cap * 3);
  let vc = 0;
  function ensure(n) {
    if (vc + n <= cap) return;
    cap *= 2;
    const np = new Float32Array(cap * 3), nn = new Float32Array(cap * 3), nc = new Float32Array(cap * 3);
    np.set(sp); nn.set(sn); nc.set(sc); sp = np; sn = nn; sc = nc;
  }
  let qnx = 0, qny = 0, qnz = 0, qr = 0, qg = 0, qb = 0;
  function put(x, y, z) {
    const o = vc * 3;
    sp[o] = x; sp[o + 1] = y; sp[o + 2] = z;
    sn[o] = qnx; sn[o + 1] = qny; sn[o + 2] = qnz;
    sc[o] = qr; sc[o + 1] = qg; sc[o + 2] = qb;
    vc++;
  }
  // Quad a,b,c,d. For walls a,b are the bottom edge: they get a darker, bluer colour (soft occlusion).
  function quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, r, g, b, wall) {
    ensure(6);
    qnx = nx; qny = ny; qnz = nz;
    const br = wall ? r * 0.6 : r, bg = wall ? g * 0.76 : g, bb = wall ? b * 0.96 : b;
    qr = br; qg = bg; qb = bb; put(ax, ay, az); put(bx, by, bz);
    qr = r; qg = g; qb = b; put(cx, cy, cz);
    qr = br; qg = bg; qb = bb; put(ax, ay, az);
    qr = r; qg = g; qb = b; put(cx, cy, cz); put(dx, dy, dz);
  }
  // 1 if a taller neighbour casts a little contact shadow onto this tile's top
  function nearWall(tx, tz, L) {
    return (level(tx - 1, tz) > L || level(tx + 1, tz) > L || level(tx, tz - 1) > L || level(tx, tz + 1) > L) ? 1 : 0;
  }
  function level(tx, tz) {
    if (tx < 0 || tz < 0 || tx >= G || tz >= G) return 0;
    const d = depth[tz * G + tx];
    return d ? Math.ceil(d / STEP) : 0;
  }
  // Colour: the last thin layer is blue-grey; deeper snow is white with faint bands between levels
  const colR = new Float32Array(40), colG = new Float32Array(40), colB = new Float32Array(40);
  for (let L = 0; L < 40; L++) {
    const band = 0.975 + 0.025 * (((L * 3) % 4) / 3);
    if (L <= 1) { colR[L] = 0.8; colG[L] = 0.9; colB[L] = 1.0; }
    else if (L === 2) { colR[L] = 0.9; colG[L] = 0.95; colB[L] = 1.0; }
    else { colR[L] = band; colG[L] = Math.min(1, band + 0.01); colB[L] = 1.0; }
  }
  const H = STEP * BYTE_M * C.snowVisualScale; // drawn metres per level

  function buildChunk(ci) {
    vc = 0;
    const cx0 = (ci % NC) * CT, cz0 = ((ci / NC) | 0) * CT;
    // Tops: merge runs of equal level along x
    for (let tz = cz0; tz < cz0 + CT; tz++) {
      let tx = cx0;
      while (tx < cx0 + CT) {
        const L = level(tx, tz);
        const ao = L ? nearWall(tx, tz, L) : 0;
        let e = tx + 1;
        while (e < cx0 + CT && level(e, tz) === L && (!L || nearWall(e, tz, L) === ao)) e++;
        if (L) {
          const y = L * H, x0 = tx * TILE, x1 = e * TILE, z0 = tz * TILE, z1 = (tz + 1) * TILE;
          quad(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0, 0, 1, 0, colR[L] * (ao ? 0.86 : 1), colG[L] * (ao ? 0.92 : 1), colB[L], false);
        }
        tx = e;
      }
    }
    // Walls facing -z / +z, merged along x
    for (let side = -1; side <= 1; side += 2) {
      for (let tz = cz0; tz < cz0 + CT; tz++) {
        let tx = cx0;
        while (tx < cx0 + CT) {
          const L = level(tx, tz), Ln = level(tx, tz + side);
          let e = tx + 1;
          if (L > Ln) while (e < cx0 + CT && level(e, tz) === L && level(e, tz + side) === Ln) e++;
          if (L > Ln) {
            const y0 = Ln * H, y1 = L * H, x0 = tx * TILE, x1 = e * TILE;
            const zz = side < 0 ? tz * TILE : (tz + 1) * TILE;
            const s = 0.95, sr = 0.88; // walls: slightly blue so cut edges read clearly
            if (side < 0) quad(x1, y0, zz, x0, y0, zz, x0, y1, zz, x1, y1, zz, 0, 0, -1, colR[L] * sr, colG[L] * s, colB[L], true);
            else quad(x0, y0, zz, x1, y0, zz, x1, y1, zz, x0, y1, zz, 0, 0, 1, colR[L] * sr, colG[L] * s, colB[L], true);
          }
          tx = e;
        }
      }
    }
    // Walls facing -x / +x, merged along z
    for (let side = -1; side <= 1; side += 2) {
      for (let tx = cx0; tx < cx0 + CT; tx++) {
        let tz = cz0;
        while (tz < cz0 + CT) {
          const L = level(tx, tz), Ln = level(tx + side, tz);
          let e = tz + 1;
          if (L > Ln) while (e < cz0 + CT && level(tx, e) === L && level(tx + side, e) === Ln) e++;
          if (L > Ln) {
            const y0 = Ln * H, y1 = L * H, z0 = tz * TILE, z1 = e * TILE;
            const xx = side < 0 ? tx * TILE : (tx + 1) * TILE;
            const s = 0.95, sr = 0.88; // walls: slightly blue so cut edges read clearly
            if (side < 0) quad(xx, y0, z0, xx, y0, z1, xx, y1, z1, xx, y1, z0, -1, 0, 0, colR[L] * sr, colG[L] * s, colB[L], true);
            else quad(xx, y0, z1, xx, y0, z0, xx, y1, z0, xx, y1, z1, 1, 0, 0, colR[L] * sr, colG[L] * s, colB[L], true);
          }
          tz = e;
        }
      }
    }
    return vc;
  }

  function makeMesh() {
    const geo = new THREE.BufferGeometry();
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.cap = 0;
    return mesh;
  }
  function uploadChunk(entry, ci) {
    const n = buildChunk(ci);
    const mesh = entry.mesh, geo = mesh.geometry;
    entry.dirty = false;
    needBuild[ci] = 0;
    if (n === 0) { mesh.visible = false; return; } // fully cleared chunk: nothing to draw
    if (n > mesh.userData.cap) {
      const c = Math.max(n, Math.ceil(mesh.userData.cap * 1.5), 2048);
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(c * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c * 3), 3).setUsage(THREE.DynamicDrawUsage));
      mesh.userData.cap = c;
    }
    geo.attributes.position.array.set(sp.subarray(0, n * 3));
    geo.attributes.normal.array.set(sn.subarray(0, n * 3));
    geo.attributes.color.array.set(sc.subarray(0, n * 3));
    geo.attributes.position.needsUpdate = true;
    geo.attributes.normal.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, n);
    mesh.visible = n > 0;
    entry.dirty = false;
    needBuild[ci] = 0;
  }

  // Keep meshes for chunks inside the given metre rectangle; build/rebuild within a budget.
  const wanted = [];
  function updateVisible(x0, z0, x1, z1, budget) {
    const c0 = Math.max(0, Math.floor(x0 / CM)), c1 = Math.min(NC - 1, Math.floor(x1 / CM));
    const r0 = Math.max(0, Math.floor(z0 / CM)), r1 = Math.min(NC - 1, Math.floor(z1 / CM));
    wanted.length = 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) wanted.push(r * NC + c);
    const keep = new Set(wanted);
    active.forEach((e, ci) => {
      if (!keep.has(ci)) { group.remove(e.mesh); free.push(e.mesh); active.delete(ci); }
    });
    let built = 0;
    // at most `budget` chunks and about 2.5 ms a frame (slow phones), but always at least one
    const tEnd = performance.now() + 2.5, more = () => built < budget && (built === 0 || performance.now() < tEnd);
    // Rebuild dirty visible chunks first (they're where the action is), then new ones nearest-first
    active.forEach((e, ci) => { if (e.dirty && more()) { uploadChunk(e, ci); built++; } });
    for (let k = 0; k < wanted.length && more(); k++) {
      const ci = wanted[k];
      if (active.has(ci)) continue;
      const e = { mesh: free.pop() || makeMesh(), dirty: true };
      active.set(ci, e);
      group.add(e.mesh);
      uploadChunk(e, ci);
      built++;
    }
    return built;
  }
  function markChunkDirty(ci) { const e = active.get(ci); if (e) e.dirty = true; }
  function markAllDirty() { active.forEach(e => { e.dirty = true; }); }

  // ---------- clearing ----------
  // Removes up to `amountM` metres of depth from every tile inside a footprint.
  // shape 'rect': centred at (cx,cz), facing (fx,fz), size width x length. shape 'circle': radius = width/2.
  // Returns $ earned; fills stats.avgDepth (metres, before removal) and stats.tiles.
  const stats = { avgDepth: 0, tiles: 0, removed: 0 };
  let puffBudget = 0;
  function clearFootprint(shape, cx, cz, fx, fz, width, length, amountM, onPuff) {
    const half = width / 2, halfL = length / 2;
    const ext = shape === 'circle' ? half : Math.hypot(half, halfL);
    const tx0 = Math.max(0, Math.floor((cx - ext) / TILE)), tx1 = Math.min(G - 1, Math.floor((cx + ext) / TILE));
    const tz0 = Math.max(0, Math.floor((cz - ext) / TILE)), tz1 = Math.min(G - 1, Math.floor((cz + ext) / TILE));
    const amt = amountM / BYTE_M;
    // Round the fractional part once per call (not per tile) so every tile under the blade drops evenly
    const rem = Math.floor(amt) + (Math.random() < amt - Math.floor(amt) ? 1 : 0);
    const r2 = half * half;
    let earned = 0, sumD = 0, n = 0, removedB = 0;
    puffBudget = 10;
    for (let tz = tz0; tz <= tz1; tz++) {
      const z = (tz + 0.5) * TILE - cz;
      for (let tx = tx0; tx <= tx1; tx++) {
        const x = (tx + 0.5) * TILE - cx;
        if (shape === 'circle') { if (x * x + z * z > r2) continue; }
        else {
          const along = x * fx + z * fz, side = x * fz - z * fx;
          if (along < -halfL || along > halfL || side < -half || side > half) continue;
        }
        const i = tz * G + tx;
        const d = depth[i];
        let zi = 0;
        if (d) { zi = tileZone(tx, tz); if (!zoneOpen[zi]) continue; }
        n++;
        if (!d) continue;
        sumD += d;
        if (!rem) continue;
        let nd = d - rem;
        if (nd < 2) nd = 0;
        depth[i] = nd;
        const got = d - nd;
        removedB += got;
        zoneLeft[zi] -= got;
        leftBytes -= got;
        earned += got * BYTE_M * TILE_AREA * C.zones[zi].value;
        if (!nd) tilesLeft--;
        const b = (tz >> 3) * BN + (tx >> 3);
        blockLeft[b] -= got;
        markBlock(b);
        const ci = ((tz / CT) | 0) * NC + ((tx / CT) | 0);
        saveDirty.add(ci);
        if (Math.ceil(d / STEP) !== Math.ceil(nd / STEP)) {
          markChunkDirty(ci);
          const lx = tx % CT, lz = tz % CT;
          if (lx === 0 && tx > 0) markChunkDirty(ci - 1);
          if (lx === CT - 1 && tx < G - 1) markChunkDirty(ci + 1);
          if (lz === 0 && tz > 0) markChunkDirty(ci - NC);
          if (lz === CT - 1 && tz < G - 1) markChunkDirty(ci + NC);
          if (onPuff && puffBudget > 0 && Math.random() < 0.5) { puffBudget--; onPuff((tx + 0.5) * TILE, Math.ceil(d / STEP) * H, (tz + 0.5) * TILE); }
        }
      }
    }
    stats.avgDepth = n ? sumD / n * BYTE_M : 0;
    stats.tiles = n;
    stats.removed = removedB * BYTE_M * TILE_AREA;
    return earned;
  }

  // Depth (m) at a point, for placing things on top of the snow
  function heightAt(x, z) {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE);
    return level(tx, tz) * H;
  }

  // ---------- save helpers ----------
  function getChunk(ci) {
    const out = new Uint8Array(CT * CT);
    const cx0 = (ci % NC) * CT, cz0 = ((ci / NC) | 0) * CT;
    for (let r = 0; r < CT; r++) out.set(depth.subarray((cz0 + r) * G + cx0, (cz0 + r) * G + cx0 + CT), r * CT);
    return out;
  }
  // fromZone: tiles in this district or later keep their fresh snow (used when those districts were rebuilt)
  function setChunk(ci, data, fromZone) {
    if (!data || data.length !== CT * CT) return;
    const cx0 = (ci % NC) * CT, cz0 = ((ci / NC) | 0) * CT;
    const fz = fromZone == null ? 99 : fromZone;
    // never more snow than the generated world has (keeps old saves valid if a building moved in)
    for (let r = 0; r < CT; r++) {
      const o = (cz0 + r) * G + cx0;
      for (let c = 0; c < CT; c++) {
        if (fz < 99 && tileZone(cx0 + c, cz0 + r) >= fz) { saveDirty.add(ci); continue; }
        const v = data[r * CT + c]; if (v < depth[o + c]) depth[o + c] = v;
      }
    }
  }

  SNOW.snow = {
    G, NC, CT, CM, BN, BT, TILE, BYTE_M,
    depth, zoneTotal, zoneLeft, zoneOpen, setOpen, tileZone, blockLeft, blockTotal, blockDirty, blockDirtyList, saveDirty,
    generate, recount, updateVisible, markAllDirty, clearFootprint, heightAt, getChunk, setChunk, stats,
    get totalBytes() { return totalBytes; }, get leftBytes() { return leftBytes; },
    get tilesLeft() { return tilesLeft; }, get tilesTotal() { return tilesTotal; },
    activeCount: () => active.size,
    // Total $ value of a zone's initial snow (for bonuses / sim)
    zoneValue: zi => zoneTotal[zi] * BYTE_M * TILE_AREA * C.zones[zi].value,
    debugClearAll() {
      depth.fill(0);
      recount();
      for (let ci = 0; ci < NC * NC; ci++) saveDirty.add(ci);
      markAllDirty();
    }
  };
})();
