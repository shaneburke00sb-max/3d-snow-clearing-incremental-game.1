# Snow Day Tycoon — Notes

You control a character who has to clear an **inconceivable amount of snow**: a 1 km × 1 km town buried
under 4,194,304 tiles of it. Snow you clear is **gone for good**. You earn money for every bit you move,
buy better and better equipment, and the ultimate goal is clearing all of it.

Three.js + plain JavaScript. No build step, no install.

## How to run
- Online: https://shaneburke00sb-max.github.io/3d-snow-clearing-incremental-game.1/ (GitHub Pages, deploys from `main`)
- Locally: double-click `index.html` (works from `file://`, offline).

Three.js **r159** is vendored at `vendor/three.min.js`: the last release with a classic `<script>` build,
which is what lets the page run from `file://`. Its deprecation `console.warn` (first line) was replaced with `0,`.

## File map
| File | Purpose |
|---|---|
| `js/config.js` | **All tunable numbers**: world size, zones (depth, $ value), 11 tools, per-machine upgrades, workers, save settings |
| `js/depot.js` | Your business building (Snow Day Co. depot): model + sign (a landmark; the Shop works anywhere) |
| `js/audio.js` | All sound, generated with Web Audio (no files): snow crunch, coin dings that climb with the combo, engine hum, buy/message/reward/treasure jingles, endless pentatonic music; Sound / Music toggles saved in localStorage |
| `js/combo.js` | Combo meter: seconds of non-stop clearing → ×1.25…×3 on your own earnings; drains after a short pause; paused while a panel is open |
| `js/treasures.js` | ~600 buried treasures (fixed places from the seed, 4 in your yard), gold sparkles nearby, dig-up pop + confetti, collection + earnings bonus per kind |
| `js/tutorial.js` | Guided start: move → combo → buy the shovel → treasure → messages, with a bubble pointing at the button |
| `js/workers.js` | Hired helpers: 1 m walkability grid + route finding, nearest-reachable-snow targeting around a home patch, Call crew, earn money (only while the game is open) |
| `js/permits.js` | District contracts: which districts are open, barricades along closed borders, blocking the player, "closed" messages, unlocking, old-save migration |
| `js/quests.js` | Messages from townspeople: scripted intro + random jobs, progress, rewards, world pins, off-screen arrows |
| `js/terrain.js` | `SNOW.buildTerrain()`: seeded noise, districts + borders, ground types (roads, ice, runways…), props + colliders, collision `resolve()` |
| `js/world.js` | Renderer, fixed isometric ortho camera that follows the player, lights + sun shadows, graphics quality setting, ground texture, instanced props in 128 m sectors, particles, ambient snowfall |
| `js/snow.js` | Depth array (Uint8, 4 MB), generation, totals per zone / minimap block, chunk meshes (32×32 tiles) with snow shading, `clearFootprint()` |
| `js/save.js` | Game state + IndexedDB save/load/reset |
| `js/player.js` | Character + 11 detailed equipment models (spinning parts, beacons, exhaust), movement, snow slow-down, clearing, animation |
| `js/input.js` | WASD/arrows, mouse hold-to-walk, floating touch joystick |
| `js/ui.js` | Money, progress bar, shop, minimap + big map with per-zone %, zone banner, `+$` floaters, menu, victory |
| `js/main.js` | Boot behind a loading screen, game loop, autosave |
| `vendor/` | `three.min.js` (Three.js r159, MIT) and `fredoka/` (font files + licence) |

Load order matters (see `index.html`): config → audio → terrain → world → snow → save → player → workers → depot → input → ui → quests → permits → combo → treasures → tutorial → main.

## What's built (v2)
- [x] **World**: 1,024 × 1,024 m, 0.5 m tiles → 4,194,304 tiles (3.8 M with snow; the rest is under buildings).
      Generated from a fixed seed at startup in ~0.6 s, so everyone gets the same town and no data is downloaded.
- [x] **7 districts** with defined borders (replaced the old rings in save version 3, so older saves were reset):
      Your Yard ($20/m³, fenced with gates) inside Maple Street ($50, ring road) inside Frozen Park ($220);
      Main Street (x≈600) splits the park from Town Square ($800); a highway with streetlights (z≈250) bounds the
      Airport ($16,000) to the north; a railway (z≈764) bounds the Rail Yard ($3,000) to the south; a frozen river
      with rocky banks and trees (x≈292) cuts off The Glacier Fields ($150,000) to the west. Striped marker poles
      with district-coloured flags every ~12 m along each border. Border shapes are in `terrain.js` (`riverX`,
      `hwyZ`, `railZ`, `MAIN_X0`, `MAPLE`, `YARD`). Ground underneath is revealed as you clear: grass,
      roads with lane markings, sidewalks, your driveway, park paths, frozen ponds, plaza tiles, rail tracks,
      runways, tundra.
- [x] **Props**: houses, garages, shops, parked cars, pine trees, freight cars, sheds, hangars, planes, a control
      tower, dead trees, rocks, ice spikes (~2,700, all instanced). You collide with them.
- [x] **Character** you steer (WASD/arrows, hold mouse, or touch joystick); walks/rides/drives with animation.
      Uncleared snow slows you down: deeper = slower, better equipment ploughs through.
- [x] **Clears as you move**: the equipment's footprint in front of you removes snow; weak tools need several
      passes in deep snow. Cleared snow never comes back.
- [x] **11 equipment tiers**: Bare Hands, Hand Shovel $25, Wide Shovel $400, Snow Blower $6K, Ride-on Plow $100K,
      Plow Truck $1.5M, Rotary Snow Blaster $20M, Jet Engine Blaster $300M, Snow Melter Megarig $3B,
      Tundra Titan $15B, Orbital Heat Lance $30B (a beam from the sky melts a 32 m circle around you).
      Bigger machines zoom the camera out. Prices are spaced ~10–15× apart; upgrades fill the gaps.
- [x] **Per-machine upgrades** (Shop → Upgrades): every machine has Speed (+10%/level), Power (+20%/level) and
      Width (+8%/level), 5 levels each. Cost = price × base × 1.8^level, so fully upgrading a machine costs about
      as much as the next one. Width upgrades also make ride-on machines and vehicles a little wider.
      The old global Warm Boots / Better Grip upgrades were removed; old saves get their cost refunded.
- [x] **Depot (your business)**: the blue Snow Day Co. building fills the Maple block just south of your yard
      (`DEPOT` in `terrain.js`), facing the camera, with a plowed tarmac lot and parking bays, and marked on both
      maps. It's a landmark only: the Shop works from anywhere. (Buying only at the depot, with a "Show the way"
      arrow and a paid "Call the truck" shop truck, was tried and removed at the player's request.) Saves stay
      valid: loaded chunks can never hold more snow than the generated world, so snow saved where the depot now
      stands disappears.
- [x] **Workers** (Shop → Workers): Neighbour Kid (shovel, $300), Blower Crew ($60K), Plow Driver ($15M),
      Jet Crew ($4B); up to 3 of each, each extra hire ×3 the price. Own coloured coats/hats (drivers have a flag
      on the cab); a small green "+$"; they only work while the game is open. Machines are merged into one mesh each.
      **Smarter workers**: a 1 m walkability grid of the whole town (distance to the nearest building, fence, tree,
      rock; built once in ~40 ms) lets each worker find routes around obstacles and through gaps such as the yard
      gates (breadth-first search in a square of up to ±96 m, then the route is straightened). Each worker keeps
      sweeping straight while there's snow ahead, otherwise heads for the nearest snow it can reach, staying within
      30 m of its home patch (where it was hired or last called to) until that's clear, then moves on. Workers
      avoid each other's targets, and a spot they get stuck on is skipped for 20 s. At most two route searches per
      frame. **Call crew** (👷 button, shown once you have workers) brings everyone to you by the best route;
      anyone more than 85 m away, or with no way through, hops in the company truck and appears beside you
      2–3 s later. Workers show as coloured dots on both maps. Tested against the previous version (same crew,
      2 game-minutes in the yard): ~40% more money, collisions down from ~90 to ~2 a minute per worker.
- [x] **Messages / quests** (💬 button): townspeople text you with jobs. Intro chain: Mom (clear the top of the
      driveway) → Theo next door (hire him) → Mrs. Mabel Pine (clear around her house) → Coach Dana (buy an
      upgrade) → Mayor Frostwick (clear part of Maple Street). After that a new message arrives every 70–130 s
      (max 3 open): clear around a nearby house / car / shop / plane / freight car… (sized to your machine),
      clear X% of your current zone, or earn $X. Area jobs show a bobbing gold pin + ring in the world and an
      arrow at the screen edge when off-screen. Finished jobs are claimed in Messages (coins fly to the counter);
      people reply with a thank-you. A banner slides in at the top when a message arrives or a job is done.
- [x] **Map**: minimap + big map coloured by district (pale = snow, full colour = cleared), dark border lines,
      the river in blue, district name labels, and gold quest pins (with the person's face) for every open area job.
- [x] **Goal tracking**: % of all snow cleared + tiles left, minimap (click for big map with per-zone %),
      zone banner when you enter a zone, bonus money when a zone is 99.5% cleared, victory screen at 100%.
- [x] **Saving**: IndexedDB. Progress record + only the 1 KB chunks you've changed, every 10 s and when the tab
      is hidden. Reset in the ☰ menu. The v1 save is discarded.
- [x] **Graphics pass 1** (no downloads; everything still built from simple shapes in code):
      - **Shadows**: one sun shadow map that follows the player (2048 px on High, 1024 on Low), snapped to texels
        so shadows don't shimmer. Houses, trees, cars, machines, the character and snow walls all cast shadows.
      - **Graphics setting** in the ☰ menu: High / Low / Fast (no shadows). Phones start on Low. If the player
        has never picked one and the game runs below ~35 fps in its first seconds, it steps down by itself
        (High → Low → Fast) with a toast; a setting the player picks is saved and never overridden.
      - **Snow shading**: cut walls get darker and bluer toward the bottom, snow next to taller snow is slightly
        shaded (soft ambient occlusion), a faint grain, and sparkles on top surfaces (shader patch on the
        snow material).
      - **Detailed machines**: wheels with rims and hubs that turn as you move, tracks with treads, curved blades
        with hazard stripes, cabs with windows and mirrors, grilles, headlights, flashing amber beacons, exhaust
        stacks that puff smoke (more while working), spinning auger drums and fans, a swivelling chute on the
        Rotary Blaster, a salt spreader on the Plow Truck, steam stacks on the Megarig, five cutter drums on
        the Titan.
- [x] **Art style pass** (bright, soft, toy-like casual look):
      - **Colours**: sky-blue background, saturated ground (bright green grass, blue-grey roads, warm plaza and path
        tiles, cyan ice), bright house/car/shop colours, white snow with clearly blue cut walls so cleared ground
        stands out.
      - **Soft lighting**: strong sky-blue fill light + warm sun, so shadows are light and bluish; shadow edges
        blurred (PCF with radius 3); a warm glow and gentle vignette layered over the 3D view (`#glow`).
      - **Chunky shapes**: `W.roundBox()` makes boxes with rounded edges; used by every machine part, the character,
        and the bodies of houses, shops, cars, garages, sheds and freight cars (`rbx` in prop definitions). When the
        camera is zoomed far out (view > 66 m) props switch to plain boxes to keep the triangle count down.
      - **Character**: big round head with eyes, cheeks and nose, beanie with pom-pom, mittens, rounded coat and
        boots; bounces as it walks and does a springy squash-and-stretch "pop" when you equip something new.
        Early tools use a closer camera (28–40 m) so the character reads well.
      - **Feedback**: `+$` pops in with a bounce in outlined gold text, coins fly from where you cleared into the
        money counter, which bumps when they land; toasts, zone banners and panels pop in; the shop badge wobbles;
        machines rumble while working.
      - **Interface**: Fredoka font (SIL Open Font License, bundled in `vendor/fredoka/` so it works offline), big
        rounded buttons with a raised 3D edge that presses down, a coin icon on the money counter, card-style
        shop rows.
- [x] **Performance** (headless measurements): JS ≈ 0.3–1.2 ms per frame, ≤ ~100k triangles on screen even fully
      zoomed out; only snow chunks near the camera have meshes, rebuilt only when changed.

- [x] **Fun pass** (sound, combo, treasures, guided start, next-goal bar):
      **Sound**: everything is synthesized in `audio.js` (starts on the first tap/key, suspended while the tab is
      hidden). **Combo** (`combo` in config): ×1.25 at 5 s of non-stop clearing, ×1.5 at 12 s, ×2 at 25 s, ×2.5 at 45 s,
      ×3 at 75 s; 1.2 s grace, then drains 6× faster than it grew; applies to your own clearing only (not workers,
      jobs or treasure). Meter under the money box, colour per level. **Treasures** (`treasures` in config): 600
      scattered + 4 in the yard (one guaranteed present right by the start), 12 kinds tied to districts plus a rare
      Golden Trophy (3%, ×10 value). Value = 6 m³ × district $/m³ × 0.6–1.4. Dug up when the snow on its tile is
      fully cleared, by you or a worker. A gift box pops out with confetti, coins and a card; first of a kind adds
      +3% to all earnings (max +36%). Collection book from the 🎁 button. Treasure already under cleared snow when a
      save loads is retired quietly. **Guided start** for new games (`state.tut`; older saves skip it).
      **Next goal**: the money box shows the next machine and a progress bar (green when you can buy it).

- [x] **District contracts** (`permits` in config): districts open in order. A new game has the Yard and Maple
      Street (`startOpen: 2`). Once the newest open district is `at` (60%) cleared, Mayor Frostwick's contract
      message (quest type `permit`, always shown, not counted in the 3-job limit) can be accepted: it opens the
      next district and pays `bonus` (5%) of the finished district's total snow value. Closed districts: snow
      can't be cleared (`snow.zoneOpen`, checked per tile in `clearFootprint`), the player slides along the
      border (5-point check in `permits.blocked`) and gets a message saying what's needed, workers' nav grid
      treats them as walls, landmark jobs and the Mayor's random % jobs avoid them, and the map hatches them grey
      with 🔒. Barricades (instanced posts + striped boards, tall enough to show over the closed side's snow) are
      rebuilt whenever a district opens. Saves from before this had no `open`: they get every district whose
      predecessor is already 60% cleared, and anyone standing in a closed district is moved home.

## Pacing
`node`-based economy model (clears zones in order at ~35% efficiency, buys whichever upgrade/worker gives the most
clearing per $, but saves up for the next machine; workers at ~40% efficiency; quest rewards ~+20% income):
roughly **14 hours** of focused play to clear everything; real play is likely 20–30 hours. Model timeline:
Blower ~0.5 h, Ride-on ~1.5 h, Plow Truck ~3.1 h, Rotary ~6.2 h, Jet ~9.7 h, Megarig ~12 h, Titan ~12.9 h,
Orbital ~13.6 h, all clear ~13.75 h. (The model clears districts strictly in order, so the district contracts
match it; before them, real players could skip ahead and go much faster. Not yet re-modelled for the combo
and treasure bonuses, which add money.)

## Tuning
Everything is in `js/config.js`:
- Zones: `depth` (m of snow), `value` ($ per m³).
- Tools: `price`, `width`, `length`, `speed`, `power` (m of snow per second), `push` (deep-snow resistance), `view`.
- Per-machine upgrades: `toolUpgrades` (`per`, `base`, `growth`, `max`) and `toolUpgradeMinBase`.
- Workers: `workers` (`tool`, `price`, `growth`, `max`) and `workerRange`.
- District contracts: `permits` (`startOpen`, `at`, `bonus`); the Mayor's contract texts are in `permitQuest()` in `js/quests.js`.
- Quest texts, people and reward sizes are in `js/quests.js`. `zoneBonusFraction`, `zoneCompleteAt`.
- `snowVisualScale` only changes how tall snow is drawn (gameplay/money unaffected).
- Changing `seed`, `worldSize`, `tile`, zones' `depth`, or the border shapes in `terrain.js` changes the world → bump `saveVersion` and `dbName`.

## Known limitations / ideas for next
1. Big machines' blades can clip through houses (collision uses a capped body radius so they fit between buildings).
2. A machine that stops half-way into very deep snow leaves a jagged half-dug edge until the next pass.
3. Workers and quests are tuned from a model, not from real play; watch reward sizes and worker strength.
   A full crew of 12 adds ~100k triangles (≈205k on screen at worst); fine on a GPU, heavy for software.
4. Day/night cycle and weather; collectibles buried in the snow (lost mittens, buried cars worth bonuses).
5. Saving: currently snow chunks are written raw; fine (max ~4 MB) but could be compressed.
6. Not yet tested on real phones/laptops — only headless Chromium (software rendering). In that software
   renderer shadows cost a lot (≈22 fps off vs ≈8 fps on); a real GPU should handle them far better, and the
   automatic step-down covers weak machines.
7. Graphics ideas still open: chimney smoke, streetlights and lit windows, fences/mailboxes/snowmen, tyre tracks
   and footprints, a sky gradient and distant mountains, day/night, a more detailed character.
8. Option 2 from the graphics discussion: free ready-made 3D models (Kenney / Quaternius, CC0). Needs the
   modern ES-module build of Three.js, so local play would need `python3 -m http.server` instead of
   double-clicking; GitHub Pages works either way.
