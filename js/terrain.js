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

  // ---------- districts ----------
  // The town is split by real features, not rings:
  //   Frozen River (west)  -> Westbrook Village beyond it
  //   Highway (north)      -> Uptown beyond it
  //   Railway (south)      -> Station Hill beyond it (the train station sits right by the line)
  //   Main Street (x=600)  -> Town Square to the east
  //   Ring Road square     -> Maple Street inside it, your fenced Yard in the middle
  //   Frozen Park wraps around Maple Street between the river, highway, railway and Main Street.
  const ZN = C.zones.length;
  const riverX = z => 292 + 22 * Math.sin(z / 97) + 12 * Math.sin(z / 41 + 1);
  const RIVER_HW = 12;
  const hwyZ = x => 250 + 10 * Math.sin(x / 150);
  const HWY_HW = 8;
  const railZ = x => 764 + 8 * Math.sin(x / 130 + 2);
  const RAIL_HW = 10;
  const MAIN_X0 = 600, MAIN_X1 = 610;
  const MAPLE = { x0: 432, x1: 600, z0: 430, z1: 602 }, RING = 10;
  const YARD = { x0: 488, x1: 540, z0: 486, z1: 542 };
  // Your business: the Snow Day Co. depot fills the Maple block just south of your yard (across the street).
  // Building at the north end facing south (towards the camera), a plowed parking lot in front of it;
  // standing in the lot opens the full shop. The rest of the block is plowed too, so you can walk round.
  const DEPOT = {
    block: { x0: 488, x1: 544, z0: 552, z1: 592 },
    bld: { x: 516, z: 563, w: 32, d: 14, h: 9 },
    lot: { x0: 490, x1: 542, z0: 571, z1: 590 },
    door: { x: 516, z: 571 }
  };
  // The Snow Day Co. campus: the block east of the depot, paved, with 6 plots for the facilities you build
  const CAMPUS = { x0: 552, x1: 590, z0: 552, z1: 592,
    plots: [[558.5, 561], [571, 561], [583.5, 561], [558.5, 582], [571, 582], [583.5, 582]].map(([x, z]) => ({ x, z })) };
  const inBox = (b, x, z) => x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1;
  function zoneAtM(x, z) {
    if (x < riverX(z) - RIVER_HW) return 6;                // Westbrook Village, west of the river
    if (z < hwyZ(x) - HWY_HW) return 5;                    // Uptown, north of the highway
    if (z >= railZ(x) - RAIL_HW) return 4;                 // Station Hill, from the railway south
    if (inBox(YARD, x, z)) return 0;
    if (inBox(MAPLE, x, z)) return 1;
    return x < MAIN_X0 ? 2 : 3;                            // park west of Main Street, town east
  }
  const zoneMap = new Uint8Array(M * M);
  for (let z = 0; z < M; z++) for (let x = 0; x < M; x++) zoneMap[z * M + x] = zoneAtM(x + 0.5, z + 0.5);

  // ---------- city blocks ----------
  // Streets run every 64 m (8 m roads). Block k spans 480 + 64k .. 480 + 64(k+1); its first 8 m are road,
  // then a 2 m sidewalk ring around a 52 m lot. Every block in a town district gets a plan: what stands on
  // it and a name (used for contracts). Special buildings go to the full block nearest their target spot.
  const BO = k => 480 + 64 * k;
  const bkey = (bx, bz) => bx + ',' + bz;
  const blocks = new Map();     // key -> { bx, bz, ox, oz, zi, kind, name, full }
  const offBorder = (x, z) => Math.abs(x - riverX(z)) > RIVER_HW + 2 && Math.abs(z - hwyZ(x)) > HWY_HW + 2 && Math.abs(z - railZ(x)) > RAIL_HW + 1;
  for (let bz = -8; bz <= 7; bz++) for (let bx = -8; bx <= 7; bx++) {
    const ox = BO(bx), oz = BO(bz);
    const cx = ox + 36, cz = oz + 36;
    if (cx < 0 || cz < 0 || cx >= M || cz >= M) continue;
    const zi = zoneAtM(cx, cz);
    const pts = [[ox + 9, oz + 9], [ox + 63, oz + 9], [ox + 9, oz + 63], [ox + 63, oz + 63], [cx, cz]];
    const full = pts.every(([x, z]) => x > 2 && z > 2 && x < M - 2 && z < M - 2 && zoneAtM(x, z) === zi && offBorder(x, z));
    blocks.set(bkey(bx, bz), { bx, bz, ox, oz, cx, cz, zi, kind: null, name: null, full });
  }
  // Special buildings: [zone, kind, name, target x, target z]
  const SPECIALS = [
    [3, 'gas', 'Gas \'n\' Go (Town Square)', 760, 560],
    [4, 'hospital', 'St. Brigid\'s Hospital', 560, 900], [4, 'fire', 'Station Hill Fire Station', 820, 840],
    [4, 'police', 'Police Headquarters', 430, 880], [4, 'gas', 'Gas \'n\' Go (Station Hill)', 930, 900],
    [4, 'market', 'FreshMart Supermarket', 680, 960], [4, 'school', 'Station Hill School', 380, 960],
    [4, 'water', 'Station Hill Water Tower', 990, 990],
    [5, 'hotel', 'Grand Aurora Hotel', 650, 120], [5, 'mall', 'Uptown Mall', 820, 150], [5, 'cinema', 'Starlight Cinema', 540, 190],
    [5, 'gas', 'Gas \'n\' Go (Uptown)', 430, 190], [5, 'gas', 'Gas \'n\' Go (North End)', 960, 80],
    [5, 'market', 'Big Basket Supermarket', 900, 210], [5, 'police', 'Uptown Police Station', 740, 210],
    [6, 'church', 'St. Nicholas Church', 150, 480], [6, 'church', 'Westbrook Chapel', 120, 860],
    [6, 'school', 'Westbrook Primary School', 200, 300], [6, 'library', 'Westbrook Library', 190, 620],
    [6, 'hall', 'Westbrook Village Hall', 200, 540], [6, 'fire', 'Westbrook Fire Station', 200, 760],
    [6, 'gas', 'Gas \'n\' Go (Westbrook)', 230, 410], [6, 'water', 'Westbrook Water Tower', 60, 380]
  ];
  SPECIALS.forEach(([zi, kind, name, tx, tz]) => {
    let best = null, bd = 1e9;
    blocks.forEach(b => {
      if (b.zi !== zi || !b.full || b.kind) return;
      const d = Math.hypot(b.cx - tx, b.cz - tz);
      if (d < bd) { bd = d; best = b; }
    });
    if (best) { best.kind = kind; best.name = name; }
  });
  // Everything else: homes, apartments, shops, offices, farms and little parks, by district
  const STREETS = ['Elm', 'Birch', 'Cedar', 'Willow', 'Holly', 'Juniper', 'Aspen', 'Larch', 'Hazel', 'Rowan', 'Alder', 'Linden', 'Spruce', 'Poplar', 'Laurel', 'Ivy'];
  const TOWERS = ['Pinnacle Tower', 'Summit Plaza', 'Glacier Bank Tower', 'North Star Offices', 'Frostline Building', 'Crystal Court', 'Polar Trust Tower', 'Icicle Exchange', 'Snowcrest Centre', 'Aurora Offices'];
  let towerN = 0;
  blocks.forEach(b => {
    const st = STREETS[(b.bz + 8) % STREETS.length] + ' ' + (b.zi === 6 ? 'Lane' : b.zi === 5 ? 'Avenue' : 'Street');
    if (b.kind) return;
    const r = hash(b.bx + 40, b.bz + 40, seed + 9);
    if (b.zi === 1) { b.kind = 'maple'; b.name = 'Homes on ' + st; }
    else if (b.zi === 3) { b.kind = 'town'; b.name = 'Shops on ' + st; }
    else if (b.zi === 4) {
      if (!b.full) b.kind = 'park';
      else if (r < 0.5) b.kind = 'houses'; else if (r < 0.8) b.kind = 'apartments'; else b.kind = 'shops';
    } else if (b.zi === 5) {
      if (!b.full) b.kind = 'park';
      else if (r < 0.42) b.kind = 'offices'; else if (r < 0.78) b.kind = 'apartments'; else b.kind = 'shops';
    } else if (b.zi === 6) {
      if (b.ox <= 32 && r < 0.6) b.kind = 'farm';
      else if (!b.full) b.kind = 'park';
      else b.kind = r < 0.8 ? 'houses' : 'shops';
    }
    if (!b.kind) return;
    if (b.kind === 'houses') b.name = 'Homes on ' + st;
    else if (b.kind === 'apartments') b.name = st.split(' ')[0] + ' Court Apartments';
    else if (b.kind === 'shops') b.name = 'Shops on ' + st;
    else if (b.kind === 'offices') b.name = TOWERS[towerN++ % TOWERS.length];
    else if (b.kind === 'farm') b.name = ['Hilltop', 'Meadow', 'Old Oak', 'Sunny Acres', 'Brook'][(r * 5) | 0] + ' Farm';
    else if (b.kind === 'park') b.name = (b.zi === 6 ? 'Westbrook' : b.zi === 5 ? 'Uptown' : 'Station Hill') + ' green on ' + st;
  });
  const LOT_KINDS = { gas: 1, hospital: 1, fire: 1, police: 1, market: 1, school: 1, hotel: 1, mall: 1, cinema: 1, offices: 1 };
  const PLAZA_KINDS = { church: 1, library: 1, hall: 1 };
  const blockAt = (x, z) => blocks.get(bkey(Math.floor((x - 480) / 64), Math.floor((z - 480) / 64)));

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
      if (zi === 1 || zi >= 3) {
        const onRoadX = sx < ROADW, onRoadZ = sz < ROADW;
        if (onRoadX || onRoadZ) {
          g = GT.ROAD;
          if ((onRoadX && !onRoadZ && (sx === 3 || sx === 4) && mod(z, 6) < 3) ||
              (onRoadZ && !onRoadX && (sz === 3 || sz === 4) && mod(x, 6) < 3)) g = GT.LINE;
        } else if (sx < 10 || sx >= 62 || sz < 10 || sz >= 62) g = GT.SIDEWALK;
        else {
          const b = blockAt(x, z), k = b && b.kind;
          if (k === 'gas' || LOT_KINDS[k] && zi !== 3) g = (k === 'gas' || k === 'market' || k === 'mall') && (sz === 30 || sz === 31) && mod(x, 6) === 0 ? GT.LINE : GT.TARMAC;
          else if (PLAZA_KINDS[k] || zi === 3) g = (mod(x >> 1, 2) ^ mod(z >> 1, 2)) ? GT.PLAZA : GT.PLAZA2;
          else if (k === 'farm') g = mod(z, 6) < 1 ? GT.PATH : GT.TUNDRA;
        }
      } else if (zi === 2) {
        if (sample(pondGrid, x, z) > 0.68) g = GT.ICE;
        else if (Math.abs(sample(pathGrid, x, z) - 0.5) < 0.012) g = GT.PATH;
      }
      // Border features
      const rd = x - riverX(z);
      if (Math.abs(rd) < RIVER_HW - 2) g = GT.ICE;                       // the frozen river
      else if (Math.abs(rd) < RIVER_HW) g = GT.ROCKY;                    // its stony banks
      else if (rd > 0) {
        const hz = z - hwyZ(x), rz = z - railZ(x);
        if (Math.abs(hz) < HWY_HW) g = Math.abs(hz) < 0.6 && mod(x, 8) < 4 ? GT.LINE : GT.ROAD;      // highway
        else if (Math.abs(hz) < HWY_HW + 2) g = GT.SIDEWALK;
        else if (Math.abs(rz) < RAIL_HW) g = Math.abs(Math.abs(rz) - 3) < 0.7 ? GT.RAIL : GT.GRAVEL; // railway
        else if (x >= MAIN_X0 && x < MAIN_X1 && hz > 0 && rz < 0) g = Math.abs(x - 605) < 0.6 && mod(z, 8) < 4 ? GT.LINE : GT.ROAD; // Main Street
        else if (inBox(MAPLE, x, z) && !inBox({ x0: MAPLE.x0 + RING, x1: MAPLE.x1 - RING, z0: MAPLE.z0 + RING, z1: MAPLE.z1 - RING }, x, z)) g = GT.ROAD; // Ring Road
        else if (inBox(YARD, x, z)) g = GT.GRASS;
      }
      groundMap[z * M + x] = g;
    }
  }
  // Your driveway (out through the yard gate to the street) + front path
  for (let z = CZ - 6; z < CZ + 32; z++) for (let x = CX + 8; x < CX + 14; x++) groundMap[z * M + x] = GT.DRIVE;
  for (let z = CZ - 4; z < CZ + 30; z++) for (let x = CX - 1; x < CX + 1; x++) if (mod(z, 3) < 2) groundMap[z * M + x] = GT.PATH;
  // Campus: tarmac with a painted square on each plot
  for (let z = CAMPUS.z0; z < CAMPUS.z1; z++) for (let x = CAMPUS.x0; x < CAMPUS.x1; x++) {
    let g = GT.TARMAC;
    CAMPUS.plots.forEach(p => { const dx = Math.abs(x + 0.5 - p.x), dz = Math.abs(z + 0.5 - p.z); if (Math.max(dx - 5.5, dz - 7.5) > -0.6 && dx < 5.5 && dz < 7.5) g = GT.LINE; });
    groundMap[z * M + x] = g;
  }
  // Depot parking lot: tarmac with a yellow border and parking bays
  {
    const L = DEPOT.lot;
    for (let z = DEPOT.block.z0; z < DEPOT.block.z1; z++) for (let x = DEPOT.block.x0; x < DEPOT.block.x1; x++) {
      let g = GT.TARMAC;
      if (inBox(L, x, z)) {
        const edge = x === L.x0 || x === L.x1 - 1 || z === L.z0 || z === L.z1 - 1;
        const bay = z >= L.z1 - 7 && z < L.z1 - 1 && mod(x - L.x0, 6) === 0 && Math.abs(x - DEPOT.door.x) > 4;
        g = edge || bay ? GT.LINE : GT.TARMAC;
      }
      groundMap[z * M + x] = g;
    }
  }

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
  function removeCollider(c) {
    const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1);
    hashCells.forEach(l => { const k = l.indexOf(c); if (k >= 0) l.splice(k, 1); });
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
  const inRes = (b, x, z, hw, hd) => x + hw > b.x0 && x - hw < b.x1 && z + hd > b.z0 && z - hd < b.z1;
  const reserved = (x, z, hw, hd) => inRes(DEPOT.block, x, z, hw, hd) || inRes(CAMPUS, x, z, hw, hd);
  function tryBox(type, x, z, w, d, h, rot, tint, pad) {
    const sw = rot ? d : w, sd = rot ? w : d;
    if (reserved(x, z, sw / 2, sd / 2)) return false;
    if (x - sw / 2 < 4 || z - sd / 2 < 4 || x + sw / 2 > M - 4 || z + sd / 2 > M - 4) return false;
    if (nearStart(x, z, Math.max(sw, sd) / 2 + 4)) return false;
    if (overlaps(x, z, sw / 2, sd / 2, pad == null ? 1 : pad)) return false;
    addBox(type, x, z, w, d, h, rot, tint);
    return true;
  }
  function tryTree(type, x, z, s, zoneOk) {
    const zi = zoneMap[(z | 0) * M + (x | 0)];
    if (zoneOk && !zoneOk(zi, groundMap[(z | 0) * M + (x | 0)])) return false;
    if (x < 4 || z < 4 || x > M - 4 || z > M - 4 || nearStart(x, z, 5) || reserved(x, z, 2, 2)) return false;
    if (overlaps(x, z, 1.2 * s, 1.2 * s, 0.5)) return false;
    addRound(type, x, z, 0.7 * s, s, (rng() * 4) | 0);
    return true;
  }
  const zoneAt = (x, z) => zoneMap[Math.min(M - 1, Math.max(0, z | 0)) * M + Math.min(M - 1, Math.max(0, x | 0))];

  // Your depot (model built in depot.js; only its collider lives here)
  addCollider({ x: DEPOT.bld.x, z: DEPOT.bld.z, hw: DEPOT.bld.w / 2, hd: DEPOT.bld.d / 2, solid: true });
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
    const bl = blockAt(cx, cz);
    if (bl && bl.kind === 'gas') continue;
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
  }
  // ---------- the outer towns: Station Hill (4), Uptown (5), Westbrook Village (6) ----------
  // tryBox, but only if the whole footprint stays inside district zi
  function tryBoxZ(zi, type, x, z, w, d, h, rot, tint, pad) {
    const hw = (rot ? d : w) / 2, hd = (rot ? w : d) / 2;
    for (const [px, pz] of [[x - hw, z - hd], [x + hw, z - hd], [x - hw, z + hd], [x + hw, z + hd]]) if (zoneAt(px, pz) !== zi || !offBorder(px, pz)) return false;
    return tryBox(type, x, z, w, d, h, rot, tint, pad);
  }
  const sites = [];                 // named places townspeople can hire you to clear (contracts)
  const gasStations = [];           // where machines can fill up
  blocks.forEach(b => {
    if (b.zi < 4 && b.kind !== 'gas') return;
    const { cx, cz, zi } = b, k = b.kind;
    const T6 = zi === 6 ? 1.25 : 1;  // Westbrook's old houses are taller (the snow is deeper there)
    const tint = () => (rng() * 6) | 0;
    if (k === 'hospital') tryBoxZ(zi, 'hospital', cx, cz - 4, 44, 28, 18, 0, 0, 1);
    else if (k === 'fire') tryBoxZ(zi, 'firestation', cx, cz - 8, 28, 16, 9, 0, 0, 1);
    else if (k === 'police') tryBoxZ(zi, 'police', cx, cz - 8, 26, 16, 9, 0, 0, 1);
    else if (k === 'market') tryBoxZ(zi, 'market', cx, cz - 12, 40, 22, 7, 0, zi === 5 ? 1 : 0, 1);
    else if (k === 'mall') tryBoxZ(zi, 'market', cx, cz - 6, 48, 34, 11, 0, 2, 1);
    else if (k === 'cinema') tryBoxZ(zi, 'cinema', cx, cz - 8, 34, 24, 12, 0, 0, 1);
    else if (k === 'hotel') tryBoxZ(zi, 'hotel', cx, cz - 6, 34, 18, 34, 0, 0, 1);
    else if (k === 'school') tryBoxZ(zi, 'school', cx, cz - 6, 40, 18, 9, 0, zi === 6 ? 1 : 0, 1);
    else if (k === 'church') tryBoxZ(zi, 'church', cx, cz, 16, 28, 16, 0, 0, 1);
    else if (k === 'library') tryBoxZ(zi, 'library', cx, cz - 4, 28, 20, 9, 0, 0, 1);
    else if (k === 'hall') tryBoxZ(zi, 'hall', cx, cz - 4, 30, 20, 13, 0, 0, 1);
    else if (k === 'water') {
      props.push({ type: 'watertower', x: cx, z: cz, w: 9, d: 9, h: 22, rot: 0, tint: 0 });
      addCollider({ x: cx, z: cz, r: 4.2, solid: true });
      for (let t = 0; t < 8; t++) tryTree('pine', cx + rr(-22, 22), cz + rr(-22, 22), rr(0.8, 1.3), z2 => z2 === zi);
    } else if (k === 'gas') {
      // canopy you can drive under (no collider), two pump islands and the kiosk behind
      props.push({ type: 'gascanopy', x: cx, z: cz + 6, w: 22, d: 12, h: 5.5, rot: 0, tint: 0 });
      addCollider({ x: cx - 5, z: cz + 6, r: 0.9, solid: false }); addCollider({ x: cx + 5, z: cz + 6, r: 0.9, solid: false });
      tryBox('kiosk', cx, cz - 14, 16, 8, 4.5, 0, 0, 0.5);
      gasStations.push({ x: cx, z: cz + 6, zi, name: b.name });
    } else if (k === 'offices') {
      if (rng() < 0.45) tryBoxZ(zi, 'office', cx, cz, 26, 26, rr(38, 56), 0, tint(), 1);
      else { tryBoxZ(zi, 'office', cx - 13, cz - 2, 20, 20, rr(28, 46), 0, tint(), 1); tryBoxZ(zi, 'office', cx + 13, cz + 2, 20, 20, rr(24, 40), 0, tint(), 1); }
    } else if (k === 'apartments') {
      tryBoxZ(zi, 'apartment', cx, cz - 12, 40, 14, rr(13, zi === 5 ? 26 : 18), 0, tint(), 1);
      tryBoxZ(zi, 'apartment', cx, cz + 12, 40, 14, rr(13, zi === 5 ? 26 : 18), 0, tint(), 1);
    } else if (k === 'shops') {
      const n = 2 + ((rng() * 3) | 0);
      for (let i = 0; i < n; i++) tryBoxZ(zi, 'shop', cx + rr(-14, 14), cz + rr(-14, 14), rr(12, 20), rr(10, 14), rr(6, 11), 0, tint(), 3);
    } else if (k === 'houses') {
      for (let ly = 0; ly < 2; ly++) for (let lx = 0; lx < 2; lx++) {
        const x = b.ox + 23 + lx * 26 + rr(-2, 2), z = b.oz + 23 + ly * 26 + (ly ? 3 : -3);
        tryBoxZ(zi, 'house', x, z, rr(10, 13), rr(8, 10), rr(5, 7) * T6, 0, tint(), 2);
        for (let t = 0; t < 2; t++) tryTree('pine', x + rr(-11, 11), z + (ly ? 9 : -9) + rr(-2, 2), rr(0.7, 1.1), z2 => z2 === zi);
      }
    } else if (k === 'farm') {
      tryBoxZ(zi, 'barn', cx - 8, cz - 8, 18, 12, 10, 0, 0, 1);
      if (cz - 12 > 8 && cx + 12 < M - 8 && zoneAt(cx + 12, cz - 12) === zi) { props.push({ type: 'silo', x: cx + 12, z: cz - 12, w: 6, d: 6, h: 15, rot: 0, tint: 0 }); addCollider({ x: cx + 12, z: cz - 12, r: 3, solid: true }); }
      for (let t = 0; t < 5; t++) tryTree('pine', cx + rr(-24, 24), cz + rr(10, 24), rr(0.8, 1.2), z2 => z2 === zi);
    } else if (k === 'park') {
      for (let t = 0; t < 14; t++) tryTree('pine', cx + rr(-26, 26), cz + rr(-26, 26), rr(0.8, 1.4), z2 => z2 === zi);
    }
    // parked cars along the streets in the busier towns
    if (zi === 4 || zi === 5) for (let c = 0; c < 4; c++) {
      if (rng() < 0.5) { const x = b.ox + 12 + rng() * 44, z = b.oz + (rng() < 0.5 ? 1.6 : 6.4); if (zoneAt(x, z) === zi && offBorder(x, z)) tryBox('car', x, z, 4.2, 2, 1.5, 0, tint(), 0.6); }
      else { const x = b.ox + (rng() < 0.5 ? 1.6 : 6.4), z = b.oz + 12 + rng() * 44; if (zoneAt(x, z) === zi && offBorder(x, z)) tryBox('car', x, z, 4.2, 2, 1.5, 1, tint(), 0.6); }
    }
  });
  // The train station: a small station building between the railway and the first street, a platform with a
  // canopy beside the track, and a passenger train waiting at it. Two freight trains further along the line.
  const STATION = { x: 700 };
  {
    const sx = STATION.x, edge = railZ(sx) + RAIL_HW;
    STATION.z = (edge + 800) / 2;
    addBox('station', sx, STATION.z, 34, 12, 11, 0, 0);
    addBox('platform', sx, railZ(sx) + 6.6, 50, 3.6, 4.2, 0, 0);
    for (let c = 0; c < 4; c++) { const x = sx - 20 + c * 13; addBox('freight', x, railZ(x) + 3, 12, 3, 3.6, 0, 6 + (c ? 1 : 0)); }
    [[420, -3, 5], [880, -3, 6], [560, 3, 4]].forEach(([x0, side, n]) => {
      for (let c = 0; c < n; c++) { const x = x0 + c * 13; if (zoneAt(x, railZ(x) + side) === 4) addBox('freight', x, railZ(x) + side, 12, 3, 3.6, 0, (rng() * 6) | 0); }
    });
    sites.push({ name: 'Station Hill Train Station', kind: 'station', zi: 4, x: sx, z: STATION.z, x0: sx - 30, z0: railZ(sx) + 4, x1: sx + 30, z1: 799 });
  }
  // Named places for contracts: every town block (not your own yard or the depot's block)
  blocks.forEach(b => {
    if (!b.name || (b.bx === 0 && (b.bz === 0 || b.bz === 1))) return;
    sites.push({ name: b.name, kind: b.kind, zi: b.zi, x: b.cx, z: b.cz, x0: b.ox + 8, z0: b.oz + 8, x1: b.ox + 64, z1: b.oz + 64 });
  });

  // Picket fence around your yard, with gaps for the driveway, front path and side gates
  (function () {
    const SEG = 4;
    const gaps = [[CX - 3, CX + 3], [CX + 6, CX + 16]];       // front path, driveway (south side)
    const inGap = (v, list) => list.some(g => v > g[0] && v < g[1]);
    for (let x = YARD.x0; x < YARD.x1; x += SEG) {
      const mx = x + SEG / 2;
      addBox('fence', mx, YARD.z0, SEG, 0.3, 1.3, 0, 0, { keepSnow: true });
      if (!inGap(mx, gaps)) addBox('fence', mx, YARD.z1, SEG, 0.3, 1.3, 0, 0, { keepSnow: true });
    }
    const side = [[CZ + 10, CZ + 18]];                         // side gates
    for (let z = YARD.z0; z < YARD.z1; z += SEG) {
      const mz = z + SEG / 2;
      if (!inGap(mz, side)) { addBox('fence', YARD.x0, mz, SEG, 0.3, 1.3, 1, 0, { keepSnow: true }); addBox('fence', YARD.x1, mz, SEG, 0.3, 1.3, 1, 0, { keepSnow: true }); }
    }
  })();

  // Border stakes: striped poles every ~12 m along every district border, tall enough to stand above the
  // deeper snow, with a flag in the colour of the district on the far side (tint = zone index)
  (function () {
    const pts = [];
    const STEP = 2, SPACING = 12, cell = new Map();
    const key = (x, z) => ((x / SPACING) | 0) + ',' + ((z / SPACING) | 0);
    const near = (x, z) => {
      const cx = (x / SPACING) | 0, cz = (z / SPACING) | 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const l = cell.get((cx + i) + ',' + (cz + j));
        if (l && l.some(p => Math.hypot(p[0] - x, p[1] - z) < SPACING)) return true;
      }
      return false;
    };
    for (let z = 4; z < M - 4; z += STEP) for (let x = 4; x < M - 4; x += STEP) {
      const a = zoneAt(x, z), b = zoneAt(x + STEP, z), c = zoneAt(x, z + STEP);
      if (a === b && a === c) continue;
      if (a === 0 || b === 0 || c === 0) continue;               // the yard has its fence
      if (near(x, z)) continue;
      const outer = Math.max(a, b, c);
      const k = key(x, z);
      if (!cell.has(k)) cell.set(k, []);
      cell.get(k).push([x, z]);
      pts.push([x, z, outer, Math.min(a, b, c)]);
    }
    pts.forEach(([x, z, outer, inner]) => {
      const deep = Math.max(C.zones[outer].depth, C.zones[inner].depth);
      const h = deep * (C.snowVisualScale || 1) * 1.4 + 2.4;
      props.push({ type: 'stake', x, z, w: 1, d: 1, h, rot: 0, tint: outer });
    });
  })();

  // Street lamps along the highway (they poke out of the snow and line the border)
  for (let x = riverX(250) + 20; x < M - 10; x += 28) {
    for (const side of [-1, 1]) {
      const z = hwyZ(x) + side * (HWY_HW + 1.2);
      if (zoneAt(x, z - side * 3) === 6) continue;
      props.push({ type: 'lamp', x, z, w: 1, d: 1, h: 1, rot: side < 0 ? 0 : Math.PI, tint: 0 });
      addCollider({ x, z, r: 0.35, solid: false });
    }
  }
  // Trees along both river banks
  for (let z = 6; z < M - 6; z += 9) for (const side of [-1, 1]) {
    const x = riverX(z) + side * (RIVER_HW + 3 + rng() * 3);
    if (rng() < 0.75) tryTree(side < 0 ? 'deadtree' : 'pine', x, z + rr(-3, 3), rr(0.8, 1.2));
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
    M, CX, CZ, GT, zoneMap, groundMap, props, colliders, START, DEPOT, sites, gasStations, STATION, blockAt,
    features: { riverX, hwyZ, railZ, MAIN_X0, MAPLE, YARD },
    driftAt: (x, z) => sample(driftGrid, x, z),
    zoneAt, resolve, addCollider, removeCollider, CAMPUS
  };
};
