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

  // Zones are rings around the start (with wobbly edges). Farther out = deeper, worth more.
  // value = $ per cubic metre of snow removed.
  zones: [
    { id: 'yard',    name: 'Your Yard',          rMax: 26,   depth: 0.30, value: 20,     map: '#9fb98a' },
    { id: 'maple',   name: 'Maple Street',       rMax: 95,   depth: 0.50, value: 50,     map: '#8f9aa6' },
    { id: 'park',    name: 'Frozen Park',        rMax: 165,  depth: 0.70, value: 100,    map: '#7fae86' },
    { id: 'town',    name: 'Town Square',        rMax: 245,  depth: 1.00, value: 320,    map: '#b59a83' },
    { id: 'rail',    name: 'Rail Yard',          rMax: 335,  depth: 1.30, value: 1000,   map: '#8b7d6e' },
    { id: 'airport', name: 'Airport',            rMax: 435,  depth: 1.80, value: 3200,   map: '#7c8794' },
    { id: 'glacier', name: 'The Glacier Fields', rMax: 9999, depth: 2.60, value: 10000,  map: '#9db4c8' }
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
    { id: 'hands',   name: 'Bare Hands',          price: 0,     width: 0.6, length: 0.5, speed: 1.6, power: 0.3,  push: 0.45, kind: 'walk',    view: 40 },
    { id: 'shovel',  name: 'Hand Shovel',         price: 25,    width: 0.9, length: 0.5, speed: 1.8, power: 0.45, push: 0.6,  kind: 'walk',    view: 40 },
    { id: 'wide',    name: 'Wide Shovel',         price: 250,   width: 1.6, length: 0.6, speed: 1.9, power: 0.45, push: 0.6,  kind: 'walk',    view: 42 },
    { id: 'blower',  name: 'Snow Blower',         price: 2500,  width: 2.4, length: 0.8, speed: 2.0, power: 0.8,  push: 1.0,  kind: 'walk',    view: 46 },
    { id: 'rider',   name: 'Ride-on Plow',        price: 25e3,  width: 3.5, length: 1.2, speed: 3.0, power: 1.2,  push: 1.5,  kind: 'ride',    view: 54 },
    { id: 'truck',   name: 'Plow Truck',          price: 250e3, width: 5.0, length: 1.6, speed: 4.5, power: 2.0,  push: 2.5,  kind: 'vehicle', view: 64 },
    { id: 'rotary',  name: 'Rotary Snow Blaster', price: 2.5e6, width: 7.0, length: 2.0, speed: 5.0, power: 3.0,  push: 3.5,  kind: 'vehicle', view: 74 },
    { id: 'jet',     name: 'Jet Engine Blaster',  price: 25e6,  width: 10,  length: 3.0, speed: 5.5, power: 4.5,  push: 5,    kind: 'vehicle', view: 86 },
    { id: 'melter',  name: 'Snow Melter Megarig', price: 250e6, width: 14,  length: 4.0, speed: 5.0, power: 6.0,  push: 7,    kind: 'vehicle', view: 100 },
    { id: 'titan',   name: 'Tundra Titan',        price: 1.5e9, width: 20,  length: 6.0, speed: 6.0, power: 9.0,  push: 10,   kind: 'vehicle', view: 120 },
    { id: 'orbital', name: 'Orbital Heat Lance',  price: 5e9,   width: 32,  length: 32,  speed: 7.0, power: 14,   push: 1000, kind: 'orbital', view: 140 }
  ],

  // Repeatable upgrades: each level multiplies the stat by `per`; cost = base * growth^level.
  upgrades: [
    { id: 'boots', name: 'Warm Boots',  desc: 'Move faster',          stat: 'speed', per: 1.06, base: 50,  growth: 5,   max: 10 },
    { id: 'grip',  name: 'Better Grip', desc: 'Clear deeper per pass', stat: 'power', per: 1.15, base: 100, growth: 5,   max: 10 }
  ],

  // ---------- saving ----------
  saveVersion: 2,
  dbName: 'snowday-v2',
  autosaveSeconds: 10,
  oldSaveKey: 'snowclear.save.v1'
};
