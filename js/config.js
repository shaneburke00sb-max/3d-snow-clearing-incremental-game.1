// All tunable numbers live here. Change these to rebalance the game.
window.SNOW = window.SNOW || {};

SNOW.CONFIG = {
  // ---------- world ----------
  worldSize: 1024,       // metres per side
  tile: 0.5,             // metres per snow tile  -> 2048 x 2048 = 4,194,304 tiles
  chunkTiles: 32,        // tiles per chunk side (16 m)
  maxSnow: 3.5,          // metres of snow represented by depth byte 255
  snowStep: 8,           // depth bytes per visible terrace step (~11 cm)
  snowVisualScale: 1.6,  // snow is drawn this much taller than it 'really' is, so trenches read clearly
  seed: 1337,

  // Districts (shapes are defined in terrain.js: river, highway, railway, Main Street, Ring Road, yard fence).
  // Farther from home = deeper snow, worth more. map = colour on the map.
  // value = $ per cubic metre of snow removed.
  zones: [
    { id: 'yard',    name: 'Your Yard',          depth: 0.30, value: 20,     map: '#7fd36a' },
    { id: 'maple',   name: 'Maple Street',       depth: 0.50, value: 50,     map: '#ff9f6b' },
    { id: 'park',    name: 'Frozen Park',        depth: 0.70, value: 220,    map: '#3fbf7f' },
    { id: 'town',    name: 'Town Square',        depth: 1.00, value: 800,    map: '#ffcf4a' },
    { id: 'rail',    name: 'Rail Yard',          depth: 1.30, value: 3000,   map: '#c2875a' },
    { id: 'airport', name: 'Airport',            depth: 1.80, value: 16000,   map: '#7aa6ff' },
    { id: 'glacier', name: 'The Glacier Fields', depth: 2.60, value: 150000,  map: '#a8e4ff' }
  ],
  zoneBonusFraction: 0.05, // finishing a zone pays this fraction of the zone's total snow value
  zoneCompleteAt: 0.995,   // fraction cleared that counts as "zone cleared"

  // ---------- equipment ----------
  // width/length: footprint in front of you (m). speed: m/s on bare ground.
  // power: metres of snow depth removed per second inside the footprint.
  // push: how well it ploughs through deep snow (bigger = less slowed).
  // kind: walk (carried), ride (you sit on it), vehicle (you're inside), orbital (circle around you).
  // view: metres of world shown across the screen.
  tools: [
    { id: 'hands',   name: 'Bare Hands',          price: 0,     width: 0.6, length: 0.5, speed: 1.6, power: 0.3,  push: 0.45, kind: 'walk',    view: 28 },
    { id: 'shovel',  name: 'Hand Shovel',         price: 25,    width: 0.9, length: 0.5, speed: 1.8, power: 0.45, push: 0.6,  kind: 'walk',    view: 30 },
    { id: 'wide',    name: 'Wide Shovel',         price: 400,   width: 1.6, length: 0.6, speed: 1.9, power: 0.45, push: 0.6,  kind: 'walk',    view: 34 },
    { id: 'blower',  name: 'Snow Blower',         price: 6000,  width: 2.4, length: 0.8, speed: 2.0, power: 0.8,  push: 1.0,  kind: 'walk',    view: 40 },
    { id: 'rider',   name: 'Ride-on Plow',        price: 100e3,  width: 3.5, length: 1.2, speed: 3.0, power: 1.2,  push: 1.5,  kind: 'ride',    view: 54 },
    { id: 'truck',   name: 'Plow Truck',          price: 1.5e6, width: 5.0, length: 1.6, speed: 4.5, power: 2.0,  push: 2.5,  kind: 'vehicle', view: 64 },
    { id: 'rotary',  name: 'Rotary Snow Blaster', price: 20e6, width: 7.0, length: 2.0, speed: 5.0, power: 3.0,  push: 3.5,  kind: 'vehicle', view: 74 },
    { id: 'jet',     name: 'Jet Engine Blaster',  price: 300e6,  width: 10,  length: 3.0, speed: 5.5, power: 4.5,  push: 5,    kind: 'vehicle', view: 86 },
    { id: 'melter',  name: 'Snow Melter Megarig', price: 3e9, width: 12,  length: 4.0, speed: 5.0, power: 5.0,  push: 7,    kind: 'vehicle', view: 100 },
    { id: 'titan',   name: 'Tundra Titan',        price: 15e9, width: 15,  length: 6.0, speed: 5.5, power: 6.5,  push: 10,   kind: 'vehicle', view: 120 },
    { id: 'orbital', name: 'Orbital Heat Lance',  price: 30e9,   width: 32,  length: 32,  speed: 7.0, power: 14,   push: 1000, kind: 'orbital', view: 140 }
  ],

  // Per-machine upgrades. Each tool has its own levels. Level L adds `per` x L to the stat
  // (e.g. power +20% per level). Cost of the next level = max(price, toolUpgradeMinBase) * base * growth^L.
  toolUpgrades: [
    { id: 'speed', name: 'Speed', desc: 'Move faster',            per: 0.10, base: 0.10, growth: 1.8, max: 5 },
    { id: 'power', name: 'Power', desc: 'Clear deeper per pass',  per: 0.20, base: 0.14, growth: 1.8, max: 5 },
    { id: 'width', name: 'Width', desc: 'Clear a wider strip',    per: 0.08, base: 0.18, growth: 1.8, max: 5 }
  ],
  toolUpgradeMinBase: 20,

  // Workers clear snow near you while the game is open (never while it's closed).
  // tool: which machine's stats/model they use. Each extra hire of a kind costs `growth` times more.
  workers: [
    { id: 'kid',    name: 'Neighbour Kid',  desc: 'Shovels snow near you',        tool: 'shovel', price: 300,    growth: 3, max: 3, eff: 1 },
    { id: 'teen',   name: 'Blower Crew',    desc: 'Snow-blows paths near you',    tool: 'blower', price: 60e3,   growth: 3, max: 3, eff: 1 },
    { id: 'driver', name: 'Plow Driver',    desc: 'Drives a plow truck near you', tool: 'truck',  price: 15e6,   growth: 3, max: 3, eff: 1 },
    { id: 'jetcrew', name: 'Jet Crew',      desc: 'Runs a jet blaster near you',  tool: 'jet',    price: 4e9,    growth: 3, max: 3, eff: 1 }
  ],
  // "Call the truck": the shop comes to you. Fee = frac × the next machine's price (or the cheapest worker
  // hire once every machine is owned), at least min. It stays parked until you move leaveDist m away.
  truckCall: { frac: 0.03, min: 20, speed: 26, nearDist: 12, leaveDist: 22 },
  workerRange: 28,       // metres from you that workers look for snow

  // ---------- saving ----------
  saveVersion: 3,
  dbName: 'snowday-v3',
  oldDbNames: ['snowday-v2'],   // deleted on load (the town layout changed)
  autosaveSeconds: 10,
  oldSaveKey: 'snowclear.save.v1'
};
