// World generation: zones, ground types, props and colliders. Pure data (no Three.js),
// deterministic from CONFIG.seed so every player gets the same world.
// Called once at startup (after the loading screen has painted).
SNOW.buildTerrain = function () {
  const C = SNOW.CONFIG;
  const M = C.worldSize;           // metres per side (1 ground cell = 1 m)
  const CX = M / 2, CZ = M / 2;    // world centre = your house
  const seed = C.seed;

  // ---------- noise ----------
  function hash(x, y, s) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let xf = x - xi, yf = y - yi;
    xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  }
  function fbm(x, y, s) {
    return vnoise(x, y, s) * 0.57 + vnoise(x * 2.03, y * 2.03, s + 7) * 0.29 + vnoise(x * 4.1, y * 4.1, s + 13) * 0.14;
  }
  // Coarse noise grids (4 m spacing) sampled bilinearly: fast enough for millions of lookups.
  const GS = 4, GN = M / GS + 1;
  function makeGrid(scale, s) {
    const g = new Float32Array(GN * GN);
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) g[j * GN + i] = fbm(i * GS / scale, j * GS / scale, s);
    return g;
  }
  function sample(g, x, z) {
    let gx = x / GS, gz = z / GS;
    if (gx < 0) gx = 0; if (gz < 0) gz = 0; if (gx > GN - 1.001) gx = GN - 1.001; if (gz > GN - 1.001) gz = GN - 1.001;
    const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, o = j * GN + i;
    const a = g[o], b = g[o + 1], c = g[o + GN], d = g[o + GN + 1];
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
  }
  const warpGrid = makeGrid(90, seed + 1);
  const driftGrid = makeGrid(28, seed + 2);
  const pathGrid = makeGrid(55, seed + 3);
  const pondGrid = makeGrid(70, seed + 4);

  // Seeded RNG for prop placement
  let rs = seed >>> 0;
  function rng() {
    rs = (rs + 0x6D2B79F5) >>> 0;
    let t = rs;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const rr = (a, b) => a + (b - a) * rng();

  // ---------- zones ----------
  const ZN = C.zones.length;
  function zoneAtM(x, z) {
    const r = Math.hypot(x - CX, z - CZ) + (sample(warpGrid, x, z) - 0.5) * 44;
    for (let i = 0; i < ZN - 1; i++) if (r < C.zones[i].rMax) return i;
    return ZN - 1;
  }
  const zoneMap = new Uint8Array(M * M);
  for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) zoneMap[z * M + x] = zoneAtM(x + 0.5, z + 0.5);

  // ---------- ground types ----------
  const GT = { GRASS: 0, ROAD: 1, SIDEWALK: 2, DRIVE: 3, ICE: 4, PLAZA: 5, PLAZA2: 6, GRAVEL: 7, RAIL: 8,
    RUNWAY: 9, TARMAC: 10, TUNDRA: 11, PATH: 12, LINE: 13, WHITE: 14, ROCKY: 15, FLOOR: 16 };
  const groundMap = new Uint8Array(M * M);
  const mod = (a, n) => ((a % n) + n) % n;
  const STREET = 64, ROADW = 8;
  function streetCoord(v) { return mod(v - CX + STREET / 2, STREET); } // 0..8 = road, centre at 512 is mid-block

  for (let z = 0; z < M; z++) {
    for (let x = 0; x < M; x++) {
      const zi = zoneMap[z * M + x];
      const sx = streetCoord(x), sz = streetCoord(z);
      let g = GT.GRASS;
      if (zi <= 1 || zi === 3) {
        const onRoadX = sx < ROADW, onRoadZ = sz < ROADW;
        if (onRoadX || onRoadZ) {
          g = GT.ROAD;
          if ((onRoadX && !onRoadZ && (sx === 3 || sx === 4) && mod(z, 6) < 3) ||
              (onRoadZ && !onRoadX && (sz === 3 || sz === 4) && mod(x, 6) < 3)) g = GT.LINE;
        } else if (sx < 10 || sx >= 62 || sz < 10 || sz >= 62) g = GT.SIDEWALK;
        else if (zi === 3) g = (mod(x >> 1, 2) ^ mod(z >> 1, 2)) ? GT.PLAZA : GT.PLAZA2;
      } else if (zi === 2) {
        if (sample(pondGrid, x, z) > 0.66) g = GT.ICE;
        else if (Math.abs(sample(pathGrid, x, z) - 0.5) < 0.012) g = GT.PATH;
      } else if (zi === 4) {
        const t = mod(z, 10);
        g = (t === 3 || t === 6) ? GT.RAIL : GT.GRAVEL;
      } else if (zi === 5) {
        g = GT.TARMAC;
        const ax = Math.abs(x - CX), az = Math.abs(z - CZ);
        const inRunZ = az >= 362 && az < 398, inRunX = ax >= 362 && ax < 398;
        if (inRunZ || inRunX) {
          g = GT.RUNWAY;
          if ((inRunZ && Math.abs(az - 380) < 1 && mod(x, 20) < 10) || (inRunX && Math.abs(ax - 380) < 1 && mod(z, 20) < 10)) g = GT.WHITE;
        }
      } else if (zi === 6) {
        g = sample(pathGrid, x, z) > 0.62 ? GT.ROCKY : GT.TUNDRA;
      }
      groundMap[z * M + x] = g;
    }
  }
  // Your driveway + path
  for (let z = CZ - 6; z < CZ + 22; z++) for (let x = CX + 8; x < CX + 14; x++) groundMap[z * M + x] = GT.DRIVE;
  for (let z = CZ - 4; z < CZ + 22; z++) for (let x = CX - 1; x < CX + 1; x++) if (mod(z, 3) < 2) groundMap[z * M + x] = GT.PATH;

  // ---------- props + colliders ----------
  // Collider: box {x,z,hw,hd} or circle {x,z,r}. Spatial hash in 16 m cells.
  const CELL = 16, HN = M / CELL;
  const hashCells = new Array(HN * HN);
  for (let i = 0; i < hashCells.length; i++) hashCells[i] = [];
  const colliders = [];
  function addCollider(c) {
    colliders.push(c);
    const ext = c.r || Math.max(c.hw, c.hd);
    const x0 = Math.max(0, Math.floor((c.x - ext) / CELL)), x1 = Math.min(HN - 1, Math.floor((c.x + ext) / CELL));
    const z0 = Math.max(0, Math.floor((c.z - ext) / CELL)), z1 = Math.min(HN - 1, Math.floor((c.z + ext) / CELL));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) hashCells[j * HN + i].push(c);
  }
  function queryCells(x, z, r, fn) {
    const x0 = Math.max(0, Math.floor((x - r) / CELL)), x1 = Math.min(HN - 1, Math.floor((x + r) / CELL));
    const z0 = Math.max(0, Math.floor((z - r) / CELL)), z1 = Math.min(HN - 1, Math.floor((z + r) / CELL));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const list = hashCells[j * HN + i];
      for (let k = 0; k < list.length; k++) if (fn(list[k]) === false) return;
    }
  }
  function overlaps(x, z, hw, hd, pad) {
    let hit = false;
    queryCells(x, z, Math.max(hw, hd) + pad + 20, c => {
      if (c.r) {
        if (Math.abs(c.x - x) < hw + c.r + pad && Math.abs(c.z - z) < hd + c.r + pad) { hit = true; return false; }
      } else if (Math.abs(c.x - x) < hw + c.hw + pad && Math.abs(c.z - z) < hd + c.hd + pad) { hit = true; return false; }
    });
    return hit;
  }

  const props = []; // {type, x, z, w, d, h, rot, tint}
  const START = { x: CX, z: CZ + 12 };
  const nearStart = (x, z, r) => Math.hypot(x - START.x, z - START.z) < r;

  function addBox(type, x, z, w, d, h, rot, tint, opts) {
    const sw = rot ? d : w, sd = rot ? w : d;
    props.push({ type, x, z, w, d, h, rot: rot || 0, tint: tint || 0 });
    addCollider({ x, z, hw: sw / 2, hd: sd / 2, solid: !(opts && opts.keepSnow) });
  }
  function addRound(type, x, z, r, s, tint) {
    props.push({ type, x, z, w: s, d: s, h: s, rot: rng() * Math.PI * 2, tint: tint || 0 });
    addCollider({ x, z, r, solid: false });
  }
  function tryBox(type, x, z, w, d, h, rot, tint, pad) {
    const sw = rot ? d : w, sd = rot ? w : d;
    if (x - sw / 2 < 4 || z - sd / 2 < 4 || x + sw / 2 > M - 4 || z + sd / 2 > M - 4) return false;
    if (nearStart(x, z, Math.max(sw, sd) / 2 + 4)) return false;
    if (overlaps(x, z, sw / 2, sd / 2, pad == null ? 1 : pad)) return false;
    addBox(type, x, z, w, d, h, rot, tint);
    return true;
  }
  function tryTree(type, x, z, s, zoneOk) {
    const zi = zoneMap[(z | 0) * M + (x | 0)];
    if (zoneOk && !zoneOk(zi, groundMap[(z | 0) * M + (x | 0)])) return false;
    if (x < 4 || z < 4 || x > M - 4 || z > M - 4 || nearStart(x, z, 5)) return false;
    if (overlaps(x, z, 1.2 * s, 1.2 * s, 0.5)) return false;
    addRound(type, x, z, 0.7 * s, s, (rng() * 4) | 0);
    return true;
  }
  const zoneAt = (x, z) => zoneMap[Math.min(M - 1, Math.max(0, z | 0)) * M + Math.min(M - 1, Math.max(0, x | 0))];

  // Your house + garage
  addBox('house', CX - 3, CZ - 13, 14, 10, 6, 0, 0);
  addBox('garage', CX + 11, CZ - 12, 9, 9, 4.5, 0, 0);

  // Maple Street houses: 2x2 lots per block, facing the nearer street
  for (let bz = -8; bz <= 8; bz++) for (let bx = -8; bx <= 8; bx++) {
    const ox = CX - STREET / 2 + bx * STREET, oz = CZ - STREET / 2 + bz * STREET; // block origin (road starts here)
    for (let ly = 0; ly < 2; ly++) for (let lx = 0; lx < 2; lx++) {
      const x = ox + 10 + 13 + lx * 26 + rr(-2, 2);
      const z = oz + 10 + 13 + ly * 26 + (ly ? 3 : -3);
      if (zoneAt(x, z) !== 1) continue;
      tryBox('house', x, z, rr(10, 13), rr(8, 10), rr(5, 7), 0, (rng() * 6) | 0, 2);
      for (let t = 0; t < 2; t++) tryTree('pine', x + rr(-11, 11), z + (ly ? 9 : -9) + rr(-2, 2), rr(0.7, 1.1), zi => zi === 1);
    }
  }
  // Town Square: shops on blocks, parked cars on streets
  for (let bz = -8; bz <= 8; bz++) for (let bx = -8; bx <= 8; bx++) {
    const ox = CX - STREET / 2 + bx * STREET, oz = CZ - STREET / 2 + bz * STREET;
    const cx = ox + 36, cz = oz + 36;
    if (zoneAt(cx, cz) !== 3) continue;
    const n = 1 + ((rng() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const w = rr(12, 22), d = rr(10, 16);
      tryBox('shop', cx + rr(-14, 14), cz + rr(-14, 14), w, d, rr(6, 14), 0, (rng() * 6) | 0, 3);
    }
    for (let k = 0; k < 6; k++) {
      // cars along the block's top road (x direction) and left road (z direction)
      if (rng() < 0.5) tryBox('car', ox + 12 + rng() * 44, oz + (rng() < 0.5 ? 1.6 : 6.4), 4.2, 2, 1.5, 0, (rng() * 6) | 0, 0.6);
      else tryBox('car', ox + (rng() < 0.5 ? 1.6 : 6.4), oz + 12 + rng() * 44, 4.2, 2, 1.5, 1, (rng() * 6) | 0, 0.6);
    }
  }
  // Frozen Park trees + scattered trees elsewhere
  for (let i = 0; i < 9000; i++) {
    const x = rr(8, M - 8), z = rr(8, M - 8);
    const zi = zoneAt(x, z);
    if (zi === 2) tryTree('pine', x, z, rr(0.8, 1.5), (zz, g) => g !== GT.ICE && g !== GT.PATH);
    else if (zi === 6 && rng() < 0.15) tryTree('deadtree', x, z, rr(0.8, 1.3));
  }
  // Rail Yard: freight cars on tracks, sheds
  for (let i = 0; i < 2600; i++) {
    const x = rr(8, M - 8), z = Math.floor(rr(8, M - 8) / 10) * 10 + 4.5;
    if (zoneAt(x, z) !== 4) continue;
    if (rng() < 0.85) {
      const len = 3 + ((rng() * 4) | 0);
      let px = x;
      for (let k = 0; k < len; k++) { if (zoneAt(px, z) === 4) tryBox('freight', px, z, 12, 3, 3.6, 0, (rng() * 6) | 0, 0.4); px += 13; }
    } else {
      tryBox('shed', x, z + 5, rr(20, 34), rr(12, 18), rr(7, 10), 0, (rng() * 6) | 0, 3);
    }
  }
  // Airport: hangars and planes, one control tower
  for (let i = 0; i < 1400; i++) {
    const x = rr(8, M - 8), z = rr(8, M - 8);
    if (zoneAt(x, z) !== 5 || groundMap[(z | 0) * M + (x | 0)] !== GT.TARMAC) continue;
    const r = rng();
    if (r < 0.25) tryBox('hangar', x, z, rr(36, 46), rr(26, 32), rr(12, 15), rng() < 0.5 ? 1 : 0, 0, 6);
    else if (r < 0.6) tryBox('plane', x, z, 28, 26, 6, rng() < 0.5 ? 1 : 0, (rng() * 6) | 0, 4);
  }
  (function () {
    for (let k = 0; k < 200; k++) {
      const a = rng() * Math.PI * 2, x = CX + Math.cos(a) * 345, z = CZ + Math.sin(a) * 345;
      if (zoneAt(x, z) === 5 && tryBox('tower', x, z, 8, 8, 26, 0, 0, 4)) break;
    }
  })();
  // Glacier rocks and ice spikes
  for (let i = 0; i < 2500; i++) {
    const x = rr(8, M - 8), z = rr(8, M - 8);
    if (zoneAt(x, z) !== 6) continue;
    const s = rr(1.5, 5);
    if (!overlaps(x, z, s, s, 2) && !nearStart(x, z, 10)) addRound(rng() < 0.6 ? 'rock' : 'icespike', x, z, s * 0.8, s, 0);
  }

  // ---------- collision query for the player ----------
  // Pushes a circle (x,z,r) out of colliders and world bounds. Returns corrected {x,z} in `out`.
  function resolve(x, z, r, out) {
    for (let iter = 0; iter < 2; iter++) {
      queryCells(x, z, r + 2, c => {
        if (c.r) {
          const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), min = c.r + r;
          if (d < min && d > 1e-4) { x = c.x + dx / d * min; z = c.z + dz / d * min; }
        } else {
          const px = Math.max(c.x - c.hw, Math.min(x, c.x + c.hw));
          const pz = Math.max(c.z - c.hd, Math.min(z, c.z + c.hd));
          const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
          if (d < r) {
            if (d > 1e-4) { x = px + dx / d * r; z = pz + dz / d * r; }
            else { // centre inside box: push out along the shortest axis
              const ex = c.hw - Math.abs(x - c.x), ez = c.hd - Math.abs(z - c.z);
              if (ex < ez) x = c.x + Math.sign(x - c.x || 1) * (c.hw + r); else z = c.z + Math.sign(z - c.z || 1) * (c.hd + r);
            }
          }
        }
      });
    }
    out.x = Math.max(r + 0.5, Math.min(M - r - 0.5, x));
    out.z = Math.max(r + 0.5, Math.min(M - r - 0.5, z));
    return out;
  }

  SNOW.terrain = {
    M, CX, CZ, GT, zoneMap, groundMap, props, colliders, START,
    driftAt: (x, z) => sample(driftGrid, x, z),
    zoneAt, resolve
  };
};
