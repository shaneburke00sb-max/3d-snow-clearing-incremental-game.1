// All tunable numbers live here. Change these to rebalance the game.
window.SNOW = window.SNOW || {};

SNOW.CONFIG = {
  saveKey: 'snowclear.save.v1',
  saveVersion: 1,
  autosaveSeconds: 5,

  // Snow field
  grid: 40,              // cells per side of the yard
  cellSize: 1,           // world units per cell
  snowHeight: 0.7,       // world height of a full (depth = 1) snow cell
  valuePerCell: 1,       // $ earned for removing one full cell of snow
  snowfallPerSecond: 0.004, // depth regained per cell per second (refill ~4 min)
  snowfallTick: 0.5,     // seconds between snowfall refill passes

  // Tools. radius is in cells (0 = single cell).
  // mode 'stroke': applies `power` depth once each time the pointer enters a new cell.
  // mode 'continuous': applies `power` depth per second while held.
  tools: [
    { id: 'hands',  name: 'Bare Hands',  price: 0,    radius: 0, power: 0.25, mode: 'stroke',
      blurb: 'Scoop it by hand. Slow and cold.' },
    { id: 'shovel', name: 'Hand Shovel', price: 15,   radius: 1, power: 0.35, mode: 'stroke',
      blurb: 'Clears a small patch per swipe.' },
    { id: 'wide',   name: 'Wide Shovel', price: 150,  radius: 2, power: 0.4,  mode: 'stroke',
      blurb: 'A broad blade for long clean strips.' },
    { id: 'blower', name: 'Snow Blower', price: 1500, radius: 3, power: 3.0,  mode: 'continuous',
      blurb: 'Hold to blast snow away continuously.' }
  ],

  // Areas: only the first is playable in v1.
  areas: [
    { id: 'yard',   name: 'Front Yard',  unlocked: true },
    { id: 'street', name: 'Main Street', unlocked: false, teaser: 'Coming soon' }
  ]
};
