// All tunable numbers live here. Change these to rebalance the game.
window.SNOW = window.SNOW || {};

// Restart a CSS animation by taking its class off and putting it back on the next frame. (The usual trick of
// reading offsetWidth in between forces the browser to lay out the whole page mid-frame, which is slow on phones.)
// Big centre-screen cards (rank up, achievement, treasure, new district) take turns instead of piling up.
// show() puts a card up and returns a function that takes it down; ms is how long it stays.
SNOW.stage = (function () {
  const q = [];
  let busy = false;
  const idle = [];
  function next() {
    const it = q.shift();
    if (!it) { busy = false; idle.splice(0).forEach(f => f()); return; }
    busy = true;
    const hide = it.show();
    setTimeout(() => { if (hide) hide(); setTimeout(next, 350); }, it.ms);
  }
  return {
    show(show, ms) { q.push({ show, ms }); if (!busy) next(); },
    get busy() { return busy; },
    whenIdle(f) { if (!busy) f(); else idle.push(f); }
  };
})();

SNOW.replay = function (el, cls) {
  el.classList.remove(cls);
  requestAnimationFrame(() => el.classList.add(cls));
};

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
    { id: 'park',    name: 'Frozen Park',        depth: 0.70, value: 132,    map: '#3fbf7f' },
    { id: 'town',    name: 'Town Square',        depth: 1.00, value: 400,    map: '#ffcf4a' },
    // (ids stay the same as the old Rail Yard / Airport / Glacier Fields so saves keep working)
    { id: 'rail',    name: 'Station Hill',       depth: 1.30, value: 1200,   map: '#c2875a' },
    { id: 'airport', name: 'Uptown',             depth: 1.80, value: 5600,   map: '#7aa6ff' },
    { id: 'glacier', name: 'Westbrook Village',  depth: 2.60, value: 45000,  map: '#a8e4ff' }
  ],
  // Districts open one at a time: the Mayor offers the next contract once the newest open district is this
  // far cleared. Accepting pays a signing bonus (this fraction of the finished district's total snow value).
  permits: { startOpen: 2, at: 0.6, bonus: 0.05 },
  zoneBonusFraction: 0.05, // finishing a zone pays this fraction of the zone's total snow value
  zoneCompleteAt: 0.995,   // fraction cleared that counts as "zone cleared"

  // ---------- equipment ----------
  // width/length: footprint in front of you (m). speed: m/s on bare ground.
  // power: metres of snow depth removed per second inside the footprint.
  // push: how well it ploughs through deep snow (bigger = less slowed).
  // kind: walk (carried), ride (you sit on it), vehicle (you're inside). flame: the footprint is a jet of fire.
  // view: metres of world shown across the screen.
  tools: [
    { id: 'hands',   name: 'Bare Hands',          price: 0,      width: 0.8, length: 0.5, speed: 1.7, power: 0.45, push: 0.5,  kind: 'walk',    view: 28 },
    { id: 'shovel',  name: 'Hand Shovel',         price: 25,     width: 1.2, length: 0.55, speed: 1.9, power: 0.7, push: 0.7,  kind: 'walk',    view: 30 },
    { id: 'wide',    name: 'Wide Shovel',         price: 150,    width: 2.0, length: 0.6, speed: 2.0, power: 0.75, push: 0.75, kind: 'walk',    view: 34 },
    { id: 'sled',    name: 'Push Sled Plow',      price: 1800,   width: 2.6, length: 0.8, speed: 2.2, power: 0.9,  push: 0.9,  kind: 'walk',    view: 37 },
    { id: 'blower',  name: 'Snow Blower',         price: 8000,   width: 3.0, length: 0.8, speed: 2.2, power: 1.2,  push: 1.2,  kind: 'walk',    view: 40 },
    { id: 'atv',     name: 'ATV Plow',            price: 40e3,   width: 3.4, length: 1.0, speed: 3.6, power: 1.3,  push: 1.4,  kind: 'ride',    view: 48 },
    { id: 'rider',   name: 'Ride-on Plow',        price: 150e3,  width: 4.0, length: 1.2, speed: 3.2, power: 1.6,  push: 1.7,  kind: 'ride',    view: 54 },
    { id: 'pickup',  name: 'Pickup Plow',         price: 600e3,  width: 4.6, length: 1.4, speed: 4.8, power: 1.9,  push: 2.2,  kind: 'vehicle', view: 60 },
    { id: 'truck',   name: 'Plow Truck',          price: 2.5e6,  width: 5.4, length: 1.6, speed: 4.6, power: 2.3,  push: 2.6,  kind: 'vehicle', view: 66 },
    { id: 'loader',  name: 'Wheel Loader',        price: 8e6,    width: 6.2, length: 2.0, speed: 4.2, power: 2.8,  push: 3.2,  kind: 'vehicle', view: 70 },
    { id: 'rotary',  name: 'Rotary Snow Blaster', price: 25e6,   width: 7.2, length: 2.0, speed: 5.0, power: 3.2,  push: 3.6,  kind: 'vehicle', view: 76 },
    { id: 'snowcat', name: 'Snowcat Groomer',     price: 90e6,   width: 8.5, length: 2.5, speed: 5.6, power: 3.8,  push: 4.5,  kind: 'vehicle', view: 82 },
    { id: 'jet',     name: 'Jet Engine Blaster',  price: 300e6,  width: 10,  length: 3.0, speed: 5.5, power: 4.5,  push: 5,    kind: 'vehicle', view: 88 },
    { id: 'melter',  name: 'Snow Melter Megarig', price: 1.5e9,  width: 12,  length: 4.0, speed: 5.0, power: 5.0,  push: 7,    kind: 'vehicle', view: 100 },
    { id: 'titan',   name: 'Tundra Titan',        price: 4.5e9,  width: 15,  length: 6.0, speed: 5.5, power: 6.5,  push: 10,   kind: 'vehicle', view: 120 },
    { id: 'flame',   name: 'Inferno Flamethrower Truck', price: 10e9, width: 24, length: 24, speed: 6.5, power: 14, push: 1000, kind: 'vehicle', flame: true, view: 140 }
  ],

  // Per-machine upgrades. Each tool has its own levels. Level L adds `per` x L to the stat
  // (e.g. power +20% per level). Cost of the next level = max(price, toolUpgradeMinBase) * base * growth^L.
  toolUpgrades: [
    { id: 'speed', name: 'Speed', desc: 'Move faster',            per: 0.10, base: 0.10, growth: 1.8, max: 5 },
    { id: 'power', name: 'Power', desc: 'Clear deeper per pass',  per: 0.20, base: 0.14, growth: 1.8, max: 5 },
    { id: 'width', name: 'Width', desc: 'Clear a wider strip',    per: 0.08, base: 0.18, growth: 1.8, max: 5 }
  ],
  toolUpgradeMinBase: 20,

  // Staff, hired one at a time (they only work while the game is open, never while it's closed).
  // Crew clear snow near you. Each starts with a Hand Shovel; buy them better machines one by one, at
  // gearCost × the machine's price. They can use machines up to gearGap steps below your best one (1 = one rank below yours), and
  // work at crewSkill of a machine's speed and power. The nth crew hire costs crewPrice × crewGrowth^n.
  // Specialists do other jobs; the nth of a role costs price × growth^n. per = bonus per specialist.
  staff: {
    crewMax: 8, crewPrice: 300, crewGrowth: 3.2, gearCost: 1, gearGap: 1, crewSkill: 0.5,
    roles: [
      { id: 'hunter',   name: 'Treasure Hunter', icon: '🧭', price: 5000,   growth: 10, max: 2, desc: 'Sweeps a metal detector around near you and digs up buried treasure' },
      { id: 'scout',    name: 'Scout',           icon: '🔭', price: 8000,   growth: 10, max: 2, per: 60, desc: 'Spots buried treasure: marks it on your map within 80 m (+60 m each)' },
      { id: 'mechanic', name: 'Mechanic',        icon: '🔧', price: 20000,  growth: 12, max: 3, per: 0.10, desc: 'Tunes your machine: +10% speed and power each' },
      { id: 'agent',    name: 'Sales Agent',     icon: '💼', price: 60000,  growth: 12, max: 3, per: 0.05, desc: 'Gets the town to pay better: +5% on all clearing income each' },
      { id: 'foreman',  name: 'Foreman',         icon: '📋', price: 150000, growth: 15, max: 2, per: 0.20, desc: 'Keeps the crew moving: crew work +20% faster each' }
    ],
    names: ['Theo', 'Pip', 'Juno', 'Rafi', 'Mo', 'Ivy', 'Bea', 'Ozzy', 'Kit', 'Lars', 'Nell', 'Arlo', 'Suki', 'Gus', 'Wren', 'Dax', 'Lola', 'Finn']
  },
  // Gadgets: bought once, triggered from the buttons on screen (or keys 1-7), then they need to recharge.
  // Sizes grow with your machine (size × max(1, machine width / 3)) so they stay useful all game.
  gadgets: [
    { id: 'horn',    name: 'Air Horn',          icon: '📯', price: 100,    cooldown: 8,  desc: 'HONK! The blast knocks the snow off everything around you' },
    { id: 'boots',   name: 'Rocket Boots',      icon: '🚀', price: 900,    cooldown: 25, time: 8,  desc: 'Zoom at 2.5× speed for 8 s, straight through deep snow' },
    { id: 'flamer',  name: 'Flamethrower',      icon: '🔥', price: 4000,   cooldown: 60, time: 7,  desc: 'Hose 7 s of fire ahead of you and melt a long strip of snow' },
    { id: 'bomb',    name: 'Snow Bomb',         icon: '💣', price: 25000,  cooldown: 60, desc: 'Lob a bomb ahead of you that blasts a crater in the snow' },
    { id: 'magnet',  name: 'Coin Magnet',       icon: '🧲', price: 120000, cooldown: 150, time: 20, desc: 'Everything you clear pays double for 20 s' },
    { id: 'dryer',   name: 'Giant Hairdryer',   icon: '💨', price: 600000, cooldown: 120, time: 10, desc: 'Melts a big circle all around you as you walk, for 10 s' },
    { id: 'tornado', name: 'Snow Tornado',      icon: '🌪️', price: 5e6,    cooldown: 180, time: 15, desc: 'Summon a whirlwind that wanders nearby for 15 s, sucking up snow' }
  ],
  // Combo: seconds of non-stop clearing needed for each level, and the multiplier on your own earnings.
  // After `grace` seconds without clearing, the built-up time drains `drain` times faster than it grew.
  // Business ranks: reached by money earned this winter. Each rank adds perRank to all income and grows the
  // depot one stage (shed → garage → depot → depot + yard → office tower → headquarters → golden HQ).
  business: {
    perRank: 0.05,
    ranks: [
      { name: 'Kid with a Shovel',  at: 0,     depot: 'Garden shed' },
      { name: 'Local Odd-Jobber',   at: 300,   depot: 'Small garage' },
      { name: 'Small Business',     at: 1e4,   depot: 'The depot' },
      { name: 'Town Contractor',    at: 5e5,   depot: 'Depot with offices and a salt dome' },
      { name: 'Regional Operator',  at: 2e7,   depot: 'Office tower' },
      { name: 'Snow Empire',        at: 1e9,   depot: 'Glass headquarters with a helipad' },
      { name: 'Snow Tycoon',        at: 2e10,  depot: 'Golden headquarters' }
    ]
  },
  // ---------- running the company ----------
  // Costs. Crew are paid by the minute: wageShare of what a busy crew member on their machine would earn in the
  // district they're standing in (so idle crew cost money). Specialists cost specialistWage × their hire price
  // per minute. Motorised machines (Snow Blower and up) burn fuel and wear out: a full tank lasts tankSeconds of
  // driving and costs fuelShare of what you earn in that time; wear runs to 0 after wearSeconds of clearing
  // (below 60% condition the machine gets weaker) and a full repair costs repairShare of what you earn in that
  // time. Fill up at any gas station, the depot or a branch; repairs at the depot, a branch, or the Garage.
  // "Call the service van" works anywhere at servicePremium × the price.
  finance: {
    wageShare: 0.25, crewUtil: 0.5, specialistWage: 0.004,
    // Running costs (wages, fuel, wear) only start at business rank fromRank (Town Contractor, with the campus),
    // so the early game is just clearing snow and buying things.
    fromRank: 3,
    motorFrom: 'blower', tankSeconds: 240, fuelShare: 0.05, wearSeconds: 600, repairShare: 0.05,
    servicePremium: 2, serviceRange: 13, emptyMult: 0.35
  },
  // Contracts: clients offer paid jobs with deadlines. Offers arrive every offerEvery seconds (up to `offers` at
  // once); you take up to `slots` at a time. Finish (clear `doneAt` of the marked lot) before the deadline for
  // pay = the snow's value × the offer's pay multiplier × (1 + repPay × stars). Reputation 0-100 (stars = rep / 20).
  contracts: {
    unlockRank: 2, offers: 3, slots: 1, offerEvery: 90, doneAt: 0.9, repPay: 0.12, startRep: 30,
    kinds: [
      // work = seconds of clearing the job is sized for (at your current speed, crew included); time = deadline × that
      { id: 'rush',     name: 'Rush job',  icon: '⚡', work: 80,  time: 1.5, pay: 1.0,  rep: 8, fail: -10, desc: 'Tight deadline, top pay' },
      { id: 'standard', name: 'Standard',  icon: '📋', work: 120, time: 2.5, pay: 0.6,  rep: 5, fail: -6,  desc: 'Fair time, fair pay' },
      { id: 'big',      name: 'Big job',   icon: '🏗️', work: 300, time: 2.2, pay: 0.75, rep: 7, fail: -8,  desc: 'A whole lot to clear: big money' }
    ]
  },
  // Facilities you build on the campus next to the depot (6 plots; plots open with your business rank).
  // price = max(base, priceMult × the price of your best machine), so they matter whenever you build them.
  facilities: {
    unlockRank: 3, plotsAtRank: [0, 0, 0, 3, 4, 5, 6, 6], refund: 0.5,
    list: [
      { id: 'garage',    name: 'Repair Garage',      icon: '🔧', base: 6000,  priceMult: 0.5, color: 0x5b7fb8, desc: 'Repairs here too · machines wear 40% slower · repairs 30% cheaper' },
      { id: 'fueldepot', name: 'Fuel Depot',         icon: '⛽', base: 6000,  priceMult: 0.5, color: 0xff7a3c, desc: 'Fill up here · fuel 35% cheaper' },
      { id: 'breakroom', name: 'Crew Break Room',    icon: '☕', base: 10000, priceMult: 0.7, color: 0xb27cff, desc: 'Crew work 15% faster · wages 10% lower' },
      { id: 'training',  name: 'Training Yard',      icon: '🎓', base: 15000, priceMult: 0.8, color: 0x3fae5a, desc: 'Crew skill +30% (they clear more with the same machine)' },
      { id: 'office',    name: 'Contracts Office',   icon: '🗂️', base: 12000, priceMult: 0.7, color: 0xffb13c, desc: '+1 contract at a time · +1 offer · offers arrive faster' },
      { id: 'marketing', name: 'Marketing Agency',   icon: '📣', base: 12000, priceMult: 0.7, color: 0xff5a8a, desc: 'Contracts pay 25% more · reputation grows 50% faster' },
      { id: 'lab',       name: 'R&D Lab',            icon: '🧪', base: 20000, priceMult: 1.0, color: 0x2ec4b6, desc: 'Unlocks Research: long-term upgrades for machines, crew and business' },
      { id: 'saltbarn',  name: 'Salt Barn',          icon: '🧂', base: 8000,  priceMult: 0.6, color: 0xd8d4cc, desc: 'Your own machine clears 10% more' }
    ],
    // Branch offices in the bigger districts: fill up and repair there, and crew sent to that district work 15% faster
    branch: { base: 25000, priceMult: 1.2, zones: [3, 4, 5, 6] }
  },
  // Research (needs the R&D Lab): one project at a time; level L costs max(base, priceMult × best machine price) × growth^L
  // and takes time × (L + 1) seconds of play.
  research: {
    base: 2000, priceMult: 0.3, growth: 1.7, time: 40, max: 5,
    list: [
      { id: 'blades',   group: 'Machines', icon: '🗡️', name: 'Sharper Blades',     per: 0.08, desc: 'Your machine clears +8% per level' },
      { id: 'engines',  group: 'Machines', icon: '⚙️', name: 'Efficient Engines',  per: 0.12, desc: 'Fuel costs and use -12% per level' },
      { id: 'parts',    group: 'Machines', icon: '🛡️', name: 'Tough Parts',        per: 0.12, desc: 'Machines wear -12% slower per level' },
      { id: 'drills',   group: 'Crew',     icon: '🏋️', name: 'Crew Drills',        per: 0.06, desc: 'Crew skill +6% per level' },
      { id: 'routes',   group: 'Crew',     icon: '🗺️', name: 'Smart Routes',       per: 0.08, desc: 'Crew move +8% faster per level' },
      { id: 'payroll',  group: 'Crew',     icon: '🧾', name: 'Payroll Software',   per: 0.07, desc: 'Wages -7% per level' },
      { id: 'pr',       group: 'Business', icon: '📰', name: 'Public Relations',   per: 0.10, desc: 'Contract pay +10% per level' },
      { id: 'scouting', group: 'Business', icon: '🔍', name: 'Client Scouting',    per: 0.12, desc: 'Contract offers arrive 12% faster per level, longer deadlines' },
      { id: 'brand',    group: 'Business', icon: '⭐', name: 'Branding',           per: 0.03, desc: 'All income +3% per level' }
    ]
  },
  combo: {
    levels: [{ at: 0, mult: 1 }, { at: 5, mult: 1.25 }, { at: 12, mult: 1.5 }, { at: 25, mult: 2 }, { at: 45, mult: 2.5 }, { at: 75, mult: 3 }],
    grace: 1.2, drain: 6
  },
  // Buried treasures. Value = cubicMetres × the district's $/m³ × 0.6–1.4 (rare ones × rareMult).
  // Each kind you've found adds bonusPerKind to all your earnings, forever.
  // zones: 0 yard, 1 Maple Street, 2 Frozen Park, 3 Town Square, 4 Station Hill, 5 Uptown, 6 Westbrook Village
  treasures: {
    count: 600, cubicMetres: 6, rareChance: 0.03, rareMult: 10, bonusPerKind: 0.03,
    kinds: [
      { id: 'present',  name: 'Wrapped Present',  icon: '🎁', color: 0xff5a5a, zones: [0, 1, 2, 3, 4, 5, 6] },
      { id: 'mitten',   name: 'Lost Mitten',      icon: '🧤', color: 0x4fa8ff, zones: [0, 1, 2] },
      { id: 'keys',     name: 'Car Keys',         icon: '🔑', color: 0xffd23c, zones: [0, 1, 3] },
      { id: 'teddy',    name: 'Teddy Bear',       icon: '🧸', color: 0xc98a5a, zones: [1, 2] },
      { id: 'sled',     name: 'Old Sled',         icon: '🛷', color: 0xd0583c, zones: [2, 6] },
      { id: 'fish',     name: 'Frozen Fish',      icon: '🐟', color: 0x7fd6ff, zones: [2, 6] },
      { id: 'thermos',  name: 'Hot Cocoa Thermos', icon: '☕', color: 0x9b6bff, zones: [3, 4] },
      { id: 'phone',    name: 'Lost Phone',       icon: '📱', color: 0x3d4a5e, zones: [1, 3, 5] },
      { id: 'train',    name: 'Toy Train',        icon: '🚂', color: 0x3fd06a, zones: [4] },
      { id: 'suitcase', name: 'Lost Suitcase',    icon: '🧳', color: 0xff9e3c, zones: [5] },
      { id: 'crystal',  name: 'Church Bell',      icon: '🔔', color: 0xffd23c, zones: [6] },
      { id: 'trophy',   name: 'Golden Trophy',    icon: '🏆', color: 0xffc83a, zones: [0, 1, 2, 3, 4, 5, 6], rare: true }
    ]
  },
  workerRange: 28,       // metres from you that workers look for snow

  // ---------- saving ----------
  saveVersion: 3,
  dbName: 'snowday-v3',
  oldDbNames: ['snowday-v2'],   // deleted on load (the town layout changed)
  autosaveSeconds: 10,
  // Game sites (js/portal.js, js/ads.js). gdGameId: your GameDistribution game ID (from their developer portal).
  portal: {
    gdGameId: '',
    adCooldown: 240,        // seconds between bonus (rewarded) ads
    boostSeconds: 180,      // "2× earnings" bonus length
    boostMult: 2,
    cashMinutes: 3,         // "instant cash" = this many minutes of your current income
    cashMin: 50,
    midgameEvery: 360,      // at most one break ad per this many seconds of play, only at natural pauses
    midgameAfter: 240,      // no break ads in the first few minutes
    cloudEvery: 30          // seconds between cloud saves on sites that offer them
  },
  oldSaveKey: 'snowclear.save.v1'
};
