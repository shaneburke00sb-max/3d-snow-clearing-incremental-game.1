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
| `js/config.js` | **All tunable numbers**: world size, zones (depth, $ value), 16 machines, per-machine upgrades, staff, gadgets, save settings |
| `js/depot.js` | Your business building, in 7 stages that grow with your rank (shed → garage → depot → depot + yard → office tower → glass HQ → golden HQ); grow-in animation; turns see-through while you stand behind it |
| `js/finance.js` | Running costs + the books: crew/specialist wages (paid every 5 s; unpaid crew strike), fuel and wear per motor machine, service at gas stations / depot / campus / branches or the 🚐 service van, a 5-minute ledger (by source, district, crew member), the Money and Crew tabs |
| `js/contracts.js` | Contract offers from named places (`terrain.sites`), sized to how fast you clear; rush / standard / big; deadlines, reputation 0–100 (stars), HUD tracker, map + world markers (drawn by quests.js / ui.js) |
| `js/facilities.js` | Campus facilities on 6 plots east of the depot (built models + emoji signs, demolish for a refund), branch offices by the gas stations, and Research (`SNOW.research`) |
| `js/business.js` | Business rank (7 ranks by money earned this winter, +5% income each), rank-up card, HUD rank line, company dashboard (stats, income graph, rank ladder) |
| `js/audio.js` | All sound, generated with Web Audio (no files): snow crunch, coin dings that climb with the combo, engine hum, buy/message/reward/treasure jingles, endless pentatonic music; Sound / Music toggles saved in localStorage |
| `js/combo.js` | Combo meter: seconds of non-stop clearing → ×1.25…×3 on your own earnings; drains after a short pause; paused while a panel is open |
| `js/treasures.js` | ~600 buried treasures (fixed places from the seed, 4 in your yard), gold sparkles nearby, dig-up pop + confetti, collection + earnings bonus per kind |
| `js/unlocks.js` | Gradual unlocks: Shop tabs, specialists and gadgets appear as they become useful |
| `js/legacy.js` | What lasts across New Winters (localStorage `snowday-legacy-v1`): Snowflake Tokens + 5 perks, 24 achievements (+2% money each, some unlock hats), lifetime stats, the daily challenge |
| `js/events.js` | Random events every 2.5–4 min: Golden Snow (×10 patch), Snowball Rush (smash for a jackpot), Yeti Sighting (catch it), Blizzard (×2 pay) |
| `js/feel.js` | Screen shake, slow motion, camera zoom punch, MEGA CLEAR pop-up, district-cleared and new-machine celebrations |
| `js/goals.js` | 🏆 Goals panel (Achievements + hats, Daily, New Winter + perks) and the achievement pop-up |
| `js/tutorial.js` | Guided start: move → combo → buy the shovel → treasure → messages, with a bubble pointing at the button |
| `js/workers.js` | Staff in the world: crew (each on their own machine) and treasure hunters: 1 m walkability grid + route finding, nearest-reachable-snow targeting around a home patch, treasure hunting, Call crew; specialists standing at the depot. Only while the game is open |
| `js/gadgets.js` | Gadgets: the button bar on the left (keys 1-7), cooldowns, and each gadget's effect (horn, rocket boots, flamethrower, bomb, magnet, hairdryer, tornado) |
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

Load order matters (see `index.html`): config → audio → terrain → world → snow → save → player → workers → depot → input → ui → quests → permits → gadgets → combo → treasures → unlocks → legacy → feel → events → goals → tutorial → main.

## What's built (v2)
- [x] **World**: 1,024 × 1,024 m, 0.5 m tiles → 4,194,304 tiles (3.8 M with snow; the rest is under buildings).
      Generated from a fixed seed at startup in ~0.6 s, so everyone gets the same town and no data is downloaded.
- [x] **7 districts** with defined borders (replaced the old rings in save version 3, so older saves were reset):
      Your Yard ($20/m³, fenced with gates) inside Maple Street ($50, ring road) inside Frozen Park ($220);
      Main Street (x≈600) splits the park from Town Square ($800); a highway with streetlights (z≈250) bounds the
      Uptown to the north; a railway (z≈764) bounds Station Hill to the south; a frozen river
      with rocky banks and trees (x≈292) cuts off Westbrook Village to the west. (These three were the Rail Yard,
      Airport and Glacier Fields until the towns update; their zone ids are unchanged.) Striped marker poles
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
- [x] **16 machines**: Bare Hands, Hand Shovel $25, Wide Shovel $300, *Push Sled Plow $1.8K*, Snow Blower $8K,
      *ATV Plow $40K*, Ride-on Plow $150K, *Pickup Plow $600K*, Plow Truck $2.5M, *Wheel Loader $8M*,
      Rotary Snow Blaster $25M, *Snowcat Groomer $90M*, Jet Engine Blaster $300M, Snow Melter Megarig $1.5B,
      Tundra Titan $4.5B, **Inferno Flamethrower Truck $10B** (six axles, twin fuel tanks, a turret that throws a
      24 × 24 m jet of fire; flickering fire cones + embers; replaces the Orbital Heat Lance, which old saves get
      as the flamethrower truck, upgrades kept). Early tools were made stronger (wider, more power).
      Bigger machines zoom the camera out. Prices are spaced ~3–5× apart; upgrades fill the gaps.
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
- [x] **Staff** (Shop → Staff), hired one at a time with names. **Crew** (up to 8; nth hire $300 × 3.2ⁿ) start with
      a Hand Shovel; you buy each one their next machine (1× its price), allowed once your own best machine is at
      least 3 steps above it (`gearGap`). Crew work at 50% of a machine's speed and power (`crewSkill`).
      **Specialists**: Treasure Hunter (walks to the nearest buried treasure within 70 m of you and digs it up,
      metal detector sweeping), Scout (gold diamonds on both maps for treasure within 80 m, +60 m each; sparkles
      seen from further), Mechanic (+10% your speed and power each), Sales Agent (+5% all clearing income each),
      Foreman (crew +20% each). Mechanic/Agent/Scout/Foreman wait at the depot lot. Old saves: each old worker
      becomes a crew member with that worker's machine. Own coloured coats/hats (vehicles carry a flag); a small
      green "+$"; they only work while the game is open. Machines are merged into one mesh each.
- [x] **Gadgets** (Shop → Gadgets; buttons on the left, keys 1-7, then a recharge): Air Horn $100 (HONK, clears
      a 3 m circle), Rocket Boots $900 (2.5× speed, no deep-snow slowdown, 8 s), Flamethrower $4K (7 s of fire,
      6 m strip ahead), Snow Bomb $25K (lobbed 9 m, 4 m crater), Coin Magnet $120K (×2 pay for 20 s), Giant
      Hairdryer $600K (melts a 5 m circle around you for 10 s), Snow Tornado $5M (a whirlwind wanders near you for
      15 s). Sizes scale with your machine (× machine width / 3), comic pop-up words, their own sounds.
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
`node`-based economy model (clears districts in order at ~35% efficiency, buys whichever upgrade / crew hire /
crew machine / specialist gives the most clearing per $, but saves up for the next machine; crew at ~40%
efficiency on top of `crewSkill`; quest rewards ~+20% income): roughly **9.5 hours** of focused play to clear
everything (13 h at a lazier 25% efficiency); real play is likely 15–25 hours. Model timeline: Blower ~0.3 h,
Ride-on ~1.1 h, Plow Truck ~2.8 h, Rotary ~6 h, Jet ~8 h, Titan ~9 h, Flamethrower Truck ~9.3 h, all clear
~9.5 h. Before the staff rework it was ~14 h: stronger early tools, the in-between machines and a crew you can
equip all speed things up, so the later districts now pay less (Park $132, Town $400, Rail $1,200, Airport
$5,600, Glacier $45,000 per m³) and crew are limited (8, 50% skill, 3 steps below you). Not modelled: combo,
treasures, hunters, gadgets (all add money).

## Tuning
Everything is in `js/config.js`:
- Zones: `depth` (m of snow), `value` ($ per m³).
- Tools: `price`, `width`, `length`, `speed`, `power` (m of snow per second), `push` (deep-snow resistance), `view`.
- Per-machine upgrades: `toolUpgrades` (`per`, `base`, `growth`, `max`) and `toolUpgradeMinBase`.
- Staff: `staff` (`crewMax`, `crewPrice`, `crewGrowth`, `gearCost`, `gearGap`, `crewSkill`, `roles` with
  `price`, `growth`, `max`, `per`) and `workerRange`. Gadgets: `gadgets` (`price`, `cooldown`, `time`); their
  sizes and effects are in `js/gadgets.js`.
- District contracts: `permits` (`startOpen`, `at`, `bonus`); the Mayor's contract texts are in `permitQuest()` in `js/quests.js`.
- Quest texts, people and reward sizes are in `js/quests.js`. `zoneBonusFraction`, `zoneCompleteAt`.
- `snowVisualScale` only changes how tall snow is drawn (gameplay/money unaffected).
- Changing `seed`, `worldSize`, `tile`, zones' `depth`, or the border shapes in `terrain.js` changes the world → bump `saveVersion` and `dbName`.

## Known limitations / ideas for next
1. Big machines' blades can clip through houses (collision uses a capped body radius so they fit between buildings).
2. A machine that stops half-way into very deep snow leaves a jagged half-dug edge until the next pass.
3. Staff, gadgets and quests are tuned from a model, not from real play; watch reward sizes and crew strength.
   A full crew of 8 plus 2 hunters adds ~100k triangles (≈205k on screen at worst); fine on a GPU, heavy for software.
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


## Gradual unlocks + first-minute pass
- `js/unlocks.js`: Shop tabs appear when useful. Staff unlocks with Theo's message, Upgrades with the Wide Shovel or Coach Dana's message, Gadgets with the first gadget. Each new tab gets a NEW tag and the Shop button pulses.
- Specialists appear one at a time (hunter: 2 treasures; scout: a hunter or 5 treasures; mechanic: ATV Plow; agent: Frozen Park open; foreman: 3 crew), plus one locked teaser row.
- The Gadgets tab shows owned gadgets plus the next two to buy.
- Uncle Gus sends a free Air Horn about 40 s in (after the shovel), and the guided start then points at it.
- The first message arrives at 15 s (was 25 s). The messages and 🎁 buttons stay hidden until first used. Buying a machine sets off confetti and a "NEW GEAR!" pop, and for the first few machines the shop closes so you can try the new one straight away.
- Saves from before this update see everything unlocked (`state.unlocks`).


## Fun + replay pass (events, achievements, daily, New Winter, feel)
- **Random events** (`js/events.js`): the first about 100 s into play, then every 2.5–4 min, never two of the same in a row,
  never during the guided start. Golden Snow pays ×10 inside a ring 18–40 m away; Snowball Rush rolls up to 10 giant
  snowballs at you (touch one: jackpot ≈ 30 s of recent income); the Yeti runs away (it tires over 30 s; catch it:
  ≈ 2.5 min of income); Blizzard doubles all pay (yours and staff). An arrow at the screen edge points to off-screen events.
- **Achievements** (24, `js/legacy.js`): each +2% money forever; 7 unlock hat colours (pick in 🏆 Goals). Kept across
  New Winters. The 🏆 button appears after the first achievement.
- **Daily challenge**: one per calendar day (earn $X, find treasures, use gadgets, reach ×2 combo, join events),
  sized to your recent income. Reward ≈ 10 min of income + ❄ 2 tokens.
- **New Winter**: unlocks once the Town Square contract is won. Tokens = √(money earned this winter ÷ 2,000).
  It wipes the world save (IndexedDB) and reloads; the legacy record keeps tokens, perks, achievements, hats and
  lifetime stats. A new winter starts with the tutorial skipped, all Shop tabs open and the Air Horn.
  Perks: Snowflake Fortune (+10% money/level), Quick Feet (+5% speed), Head Start (start money $1k → $100M),
  Veteran Crew (new crew start on a better machine), Tinkerer (gadgets recharge 10% faster).
  "Reset save" in the menu wipes the legacy record too.
- **Feel**: screen shake (bomb, events, big moments), MEGA CLEAR when a second's earnings are 4× your average,
  slow motion + confetti + fanfare when a district is cleared, a zoom punch + snow ring + fanfare for each new machine.
- Not yet tuned by real play: event frequency and jackpot sizes, token formula and perk costs.

## Fixes: Rocket Boots, map zoom, cheaper Wide Shovel
- Rocket Boots now dig harder while active (power × the extra speed, including the ignored deep-snow slow-down),
  so each metre is cleared as well as at walking pace. Measured: before, about 37% as much snow per metre as walking;
  now about 95%.
- The big map zooms (＋/－ buttons, mouse wheel, pinch) up to 10× and pans by dragging; 📍 centres on you.
  Zoomed in, a sharp image of the visible area is drawn from the real snow tiles, the ground texture and the
  colliders (buildings grey, trees green); markers keep their size. Job "Show" buttons open the map zoomed on the job.
- Wide Shovel: $300 → $150.

## Crew machines: one rank below yours
- `staff.gearGap` 3 → 1: crew can now be bought any machine up to one rank below your best (you own the Snow
  Blower → crew can have up to the Snow Sled). Economy model at 35% efficiency: whole town in about 6.2 h of
  focused play (was 9.5 h), and the Tundra Titan becomes the last machine bought before finishing (the Inferno
  truck is no longer needed). Raise prices or lower `crewSkill` if this feels too fast.


## Business growth: ranks, growing depot, company dashboard
- 7 ranks by money earned this winter (`CONFIG.business`): Kid with a Shovel ($0), Local Odd-Jobber ($300),
  Small Business ($10k), Town Contractor ($500k), Regional Operator ($20M), Snow Empire ($1B), Snow Tycoon ($20B).
  In the economy model these come at about 1 min, 6 min, 50 min, 2.7 h, 5.1 h and 5.8 h of focused play.
  Each rank adds +5% to all income (yours and staff), up to +30%.
- The depot grows one stage per rank on the same footprint. Stage 3+ adds a salt dome and fuel pump beside the
  building (new colliders; crew routes are rebuilt). Tall stages fade to see-through (and stop casting a shadow)
  while you're behind them, so they never hide your yard.
- Rank-up: a big card, confetti, fanfare, and the new building grows out of the ground with dust and confetti.
- 🏢 rank line under your money opens the company dashboard: rank, progress to the next one, an income-per-minute
  graph (log scale, sampled every 20 s of play, kept to 240 points), fleet, staff, snow cleared, districts,
  treasures, time in business, and the rank ladder.
- Old saves get their rank quietly on load (no celebration). New Winter resets the rank (and the depot) to the start.

## Towns + running the company (tycoon update)
- **The outer districts are towns now**, on the same 64 m street grid as Maple Street and Town Square
  (`terrain.js`, "city blocks"). Every block gets a plan (kind + name). Special buildings go to the full block
  nearest a target spot (`SPECIALS`): Station Hill has the train station (between the railway and the first
  street, with a platform, canopy and a waiting train), St. Brigid's Hospital, fire + police stations, a school,
  FreshMart and a water tower; Uptown has the Grand Aurora Hotel, Uptown Mall, Starlight Cinema, police, a
  supermarket and office towers; Westbrook Village has two churches, a school, a library, the village hall, a
  fire station, a water tower and farms (barn + silo). Five Gas 'n' Go stations (Town Square, Station Hill,
  Uptown ×2, Westbrook). New models in `world.js` (`PRISM` gable-roof helper). 222 named sites for contracts.
- **Old saves**: `meta.layout` (now 2). Loading an older save keeps your cleared snow everywhere except
  Station Hill, Uptown and Westbrook, which get fresh snow (`snow.setChunk(ci, data, 4)`); a toast says so.
  Treasure indices can shift for old saves (they're placed by trying random spots), so a few individual finds
  may point at different treasures.
- **Costs** (`CONFIG.finance`): crew wage ≈ 25% of what a busy crew member on their machine earns in the
  district they're standing in (`wageShare × crewUtil × width × power × skill × value / (1 + depth/push)`), so idle
  crew cost money; specialists 0.4% of their hire price per minute. Motor machines (Snow Blower and up): a tank
  lasts 4 min of driving and costs 5% of what you earn in that time; wear reaches 0 after 10 min of clearing
  (below 60% the machine weakens to 60%), full repair = 5% of 10 min of your income. Empty tank = 35% speed and
  power. Prices scale with your smoothed income (`fin.ref`).
- **Contracts** (`CONFIG.contracts`): unlock at rank 2, up to 3 offers, 1 at a time (Contracts Office +1 each).
  Each offer is sized to `work` seconds of your clearing (you + crew); deadline = work × `time` + travel;
  pay = snow value × 90% × kind pay × (1 + 12% per star) (+30% for important clients, which need 2★).
  Done = 90% of the lot cleared. Rep +5…+8 on success, −6…−10 on a miss.
- **Crew orders**: `member.assign` = null (follow you) | `{type:'zone', zi}` | `{type:'contract', id}`.
  `workers.planJob` clears the job's snow nearest to them; when none is within reach it scans the minimap
  blocks for the nearest snow in the job and walks (or rides, if > 85 m) there. Finished jobs send them back to you.
  "Call crew" cancels all orders.
- **Campus** (`CONFIG.facilities`): rank 3 opens 3 plots, then 4/5/6 at ranks 4/5/6; 8 facilities, so you choose.
  Price = max(base, priceMult × your best machine's price); demolish refunds 50%. Branch offices (zones 3–6)
  stand beside that district's gas station.
- **Research** (`CONFIG.research`): needs the R&D Lab; 9 projects × 5 levels, one at a time, cost scales with
  your best machine, time 40 s × level (play time only).
- **Not tested in real play**: the balance of wages, fuel/repair prices and contract pay. All of it is in
  `config.js`. The headless tests check that every system works and that crew wages come out near 20–25% of
  what busy crew earn.

## Crew stroke fix + longer gadget cooldowns
- Crew used to walk onto a patch, leaving it under their feet (the blade sits `BLADE[id]` in front), then turn
  in circles trying to face it. Now each patch is a shovel stroke: if a new target is closer than blade + 0.3 m
  they back up first, then push until the blade has gone 0.5 m past it (`wk.backing`, `wk.seenPath`). A spin
  guard (`wk.spinAcc`: > 4.5 rad turned in 1.5 s while moving < 1.2 m) skips that spot for 30 s.
  Test (6 crew, street with small leftover patches, 90 s): spins 2–39 each → 0; money 3× higher, 75% more snow
  cleared. Fresh snow: about the same (+10%).
- Gadget cooldowns after Rocket Boots are longer: Flamethrower 60 s, Snow Bomb 60 s, Coin Magnet 150 s,
  Hairdryer 120 s, Snow Tornado 180 s.

## Tests
- `tests/gadgets.test.js` (Playwright, headless Chromium from file://): new-game tabs, early-purchase shop
  close, Upgrades / Staff / specialist unlocks, Uncle Gus's gift, gadgets tab reveal order, every gadget's
  cooldown matches `CONFIG.gadgets`. Exits non-zero on any failure. Other test scripts so far lived only in
  session scratch folders; add them under `tests/` the same way when they're worth keeping.

## Simpler early game + phone speed pass
- **Running costs start at Town Contractor** (`CONFIG.finance.fromRank: 3`, the rank that opens the campus,
  roughly 50 min of focused play in the economy model). Before that: no fuel, no wear, no wages, no strikes, no
  fuel gauges. `finance.live` gates it; `fin.live` remembers the one-time explainer toast (saved; New Winter
  marks it as already told). The Staff tab says crew work for free until then.
- **Speed meter**: add `?fps` to the address (e.g. `.../index.html?fps`) for frame rate, worst frame, game and
  draw time, draw calls, triangles, graphics level and resolution, top-left middle of the screen.
- **Phone check** (headless Chromium, Pixel 5 emulation, CPU slowed 4× like a mid-range phone; no GPU, so its
  frame rate means nothing, but CPU time, draw calls and triangles do):

  | Stage | Game logic ms/frame | Draw calls | Triangles |
  |---|---|---|---|
  | Early (yard, shovel) | 6.1 → 2.7 | 91 → 64 | 150k → 77k |
  | Mid (Town Square, Plow Truck, 6 crew) | 12.1 → 5.6 | 283 → 185 | 179k → 134k |
  | Late (Westbrook, Titan, 12 crew, tornado) | 16.6 → 7.7 | 356 → 230 | 164k → 113k |

  Load to playable: about 3 s on the slowed phone (2.2 s of it generating the world).
- What changed for it:
  - `W.bakeStatic(root, keep)` merges a model's fixed parts into one vertex-coloured mesh (Lambert + an unlit
    one for lights). Used for every player machine (wheels, drums, fans, beacons, chute, fire stay separate),
    the player's body (head, limbs, recolourable hat stay) and each crew person (limbs stay). Crew outfits are
    cloned from an unmerged `personTemplate`.
  - Props are drawn per 64 m sector (was 128 m) with a 14 m margin (was 40 m).
  - Snow chunk rebuilds stop after ~2.5 ms a frame (at least one per frame).
  - No forced page layouts mid-frame: `SNOW.replay(el, cls)` restarts CSS animations on the next frame instead
    of reading `offsetWidth`; screen size is cached as `W.screenW/H`; the coin target is measured once.
- Not checked on a real phone. Next: open `?fps` on a phone; if it's under ~45 fps, the remaining big costs
  are the snow chunk meshes (up to ~110 draws when zoomed far out) and shadows (already off on Fast).

## Polish pass (feel, calmer screen, big moments, charm)
- **Clearing feel** (`js/polish.js`, `js/audio.js`): snow sprays off the blade ends in the direction you move, small piles build beside your path (and vanish with a puff when cleared), crunch gets lower/longer in deep snow, a thump + tiny shake when you hit a deep drift.
- **Calmer screen**: bottom-left `#dock-left` (gadgets row, fuel/wear, tool chip) and bottom-right `#dock-right` (call crew, messages, shop) stack instead of overlapping. Tile count hidden. Toasts go through a queue (one at a time, short ones dropped when busy); big cards (rank-up, achievements, treasure) go through `SNOW.stage` (config.js) so they never stack.
- **One goal line** (`#goal`, top centre; under the combo row on phones): priority = claim in Messages → buy what you can afford → alternates "clear X to 60% to open Y" / "save up for the next machine". `SNOW.ui.updateGoal` runs on the 0.5 s tick.
- **Big moments** (`SNOW.feel.moment`/`flash`): screen flash + slow-mo + camera punch + confetti + fanfare on new machine, district contract, district finished and rank-up.
- **World charm** (`js/polish.js`): snowmen appear on cleared ground (walk into one for a small tip), birds scatter. (Waving residents and driving cars were removed: you passed straight through them and cars vanished at snowy road ends.) `SNOW.polish.counts` / `.debug` for tests.
- **Consistent look**: one hover/press style for all round HUD buttons; hidden pop-ups no longer peek in at the top edge.
- Perf (Pixel 5 emulation, CPU ×4, late game): 7.3 ms game logic, 251 draws, 125k tris — same as before the pass.

## Kenney models (CC0)
- Houses, shops, apartments, hotel, offices, parked cars, pine trees and snowmen are Kenney models
  (City Kit Suburban/Commercial, Car Kit, Holiday Kit). The player and crew are Kenney Mini Characters.
  All CC0 1.0 from www.kenney.nl (taken from the `shorepine/kenney` mirror on GitHub).
- `tools/bake-models.js` turns the GLB files into `js/models.js` ahead of time, so the game still opens by double-click
  with no loaders or texture files:
  - each kit's colour image is sampled at every vertex and stored as vertex colours (small palette per model)
  - up-facing surfaces get snow (not the Holiday Kit pines, which already have it)
  - light wall colours get a tint mask; `kenMat` (world.js) recolours only those, per instance (`KEN[type].tint`)
  - building models are normalised to the game's unit prop box (front = +z); cars are turned to lie along x
  - characters are split into rigid parts per bone (legs, arms, torso, head), arms posed 45° down, so the existing
    swing animation code drives them. Triangles are re-wound to agree with Kenney's normals (their kits are double-sided).
  - Re-run: `KENNEY_DIR=/path/to/kenney/3d node tools/bake-models.js tools/models/props.json js/models.js tools/models/characters.json`
    (needs `npm install pngjs`). js/models.js is ~1.3 MB (~500 KB gzipped).
- world.js `KEN` maps prop types to model variants; `kenVariant` picks one whose footprint shape is close to the prop's.
  Cars and pines switch back to the old simple shapes when zoomed far out (view > 66); buildings stay detailed.
- Player is `male-a` with a recolourable beanie (unlockable hats still work); each crew member gets one of the other
  11 characters, chosen from their coat colour.
- Perf (Pixel 5 emulation, CPU ×4): early 3.5 ms game / 63 draws / 91k tris; mid 7.2 ms / 174 / 194k; late 8.0 ms / 229 / 138k.

## Equipment designed in Blender
- All 15 machines (shovel → Inferno Flamethrower Truck) are built by a Blender Python script,
  `tools/blender/machines.py`, which also saves `tools/blender/machines.blend` (every machine side by side, Bevel
  modifiers left live so they can be tweaked) and bakes `js/machines.js` (`SNOW.MACHINES`, ~950 KB, ~270 KB gzipped).
- Re-run after editing: `blender --background --python tools/blender/machines.py`
  (or `pip install bpy` and `python tools/blender/machines.py`; made with Blender 5.3).
- Style: rounded (bevelled) panels, tyres with tread blocks, rims and lug nuts, curved plough blades with hazard stripes
  and corner markers, glass with frames, roof snow, blue/white Snow Day Co. livery stripes, little drivers in the cabs.
- Moving parts are Empties with a `role` property (spin / flash / chute / pilot), plus `exhaust` and `fire` markers;
  `buildMachine` in player.js turns them into the same `userData` hooks the old code-built models had, so wheels,
  augers, fans and the salt spinner turn, beacons blink, chutes swing and the flamethrower jet still works.
  The flame cones themselves are still drawn in code.
- Glowing faces (materials named `g_rrggbb`) render unlit; `c_rrggbb` materials are normal lit colours.
- Perf (Pixel 5 emulation, CPU ×4): early 3.0 ms game / 63 draws / 91k tris; mid 6.2 ms / 152 / 187k; late 8.7 ms / 205 / 150k.
  Crew copies (`cloneModel`) are one merged mesh each: shovel 376 tris … truck 5.9k, titan 7k, flamethrower 12k.

## Town buildings designed in Blender
- `tools/blender/buildings.py` (shared helpers in `tools/blender/kit.py`) builds 20 models and saves
  `tools/blender/buildings.blend`, baking `js/buildings.js` (added to `SNOW.MODELS` as `b-<type>`, ~560 KB, ~260 KB gzipped):
  hospital, station, platform, fire station, police, school, church, library, town hall, cinema, supermarket, kiosk,
  gas canopy, garage, barn, silo, water tower, freight wagon, fence, street lamp.
- Each is modelled at its usual size in metres and squeezed into the unit prop box on export; world.js `KEN` entries
  with `unit: true` scale them by the prop's w/h/d (lamps are true size). `t_` materials are recoloured per building
  (school walls, supermarket awning, freight containers). All stay detailed at every zoom (`far: true`).
- Re-run: `blender --background --python tools/blender/buildings.py`.
- Perf (Pixel 5 emulation, CPU ×4): early 3.1 ms / 63 draws / 65k tris; mid 6.3 ms / 157 / 195k; late 8.0 ms / 201 / 156k.

## Depot, campus, gadgets, treasures, yeti and props designed in Blender
- `tools/blender/objects.py` builds them all and saves `tools/blender/objects.blend`, baking `js/objects.js`
  (~710 KB, static models added to `SNOW.MODELS`, the yeti in `SNOW.RIGS`). The exporters now live in `tools/blender/kit.py`
  (`export_static`, `export_parts`), shared by machines.py and buildings.py (their output is unchanged).
- `depot-0..6`: the 7 depot stages, in the depot group's own space (street side -z). depot.js keeps the painted signs,
  the extra colliders, the see-through fade (its own material) and the grow animation.
- `fac-<id>` (8 campus facilities) and `branch`, front +z; facilities.js keeps the floating icon signs (heights per building).
- `g-flamer` (backpack + gun, the fire jet is still drawn in JS), `g-horn`, `g-boots`, `g-magnet`, `g-dryer` (shown in your
  hands/on your feet while in use, only when you're on foot), `g-bomb` (thrown). The tornado stays an effect.
- `t-<kind>`: each treasure pops out as its own model instead of a gift box.
- `SNOW.RIGS.yeti`: parts format with `pivot` parts (arms, legs) that events.js swings; `SNOW.player.buildRig(def)` builds it.
- `x-barricade` (boards, drawn per 64 m patch so off-screen ones are skipped), `x-stake` (flag tinted per district),
  `x-deadtree`: world.js `KEN` entries / permits.js.
- Perf (Pixel 5 emulation, CPU ×4): early 4.0 ms / 62 draws / 63k tris; mid 7.6 ms / 153 / 190k; late 8.5 ms / 194 / 148k.

## Characters designed in Blender
- `tools/blender/characters.py` builds 12 people (you plus 11 for the crew and specialists) and saves
  `tools/blender/characters.blend`, baking `js/characters.js` (`SNOW.CHARS`, ~420 KB). They replace the Kenney Mini
  Characters, which were removed from `js/models.js` (it shrank by ~240 KB; `tools/bake-models.js` only adds them if
  given its 4th argument, so don't pass it any more).
- Each person: puffy coat with seams, zip, pockets and a striped scarf; big round head with eyes, cheeks, nose, brows,
  hair (short, messy, long, ponytail, bob, curly, buns or bald), some with glasses, beards or freckles; woolly hat with a
  cuff and pom-pom; sleeves with mittens; trousers and furry boots. The kid is shorter, Tom is broader.
- Parts: torso, head (neck joint), armL/armR (shoulders), legL/legR (hips), the same names the walk code swings.
- Palette entries are [r, g, b, tint]: tint 1 = coat, 2 = hat. player.js recolours per person (crew coat/hat from
  their look; your coat is red, your hat is the one you pick), caching geometry per character + colours.
- Perf (Pixel 5 emulation, CPU ×4): early 4.8 ms / 59 draws / 65k tris; mid 8.2 ms / 152 / 196k; late 9.3 ms / 198 / 151k.

## Blocky characters + remade shovels
- `characters.py` now builds blocky, square-headed characters (box head with box eyes/smile, box beanie and pom-pom,
  box coat with zip/pockets/scarf, box sleeves and mittens, trousers and boots). Same 12 people, hair styles,
  glasses/beards/freckles and coat/hat tinting as before. `js/characters.js` is ~284 KB (was ~420 KB).
- Shovel, Wide Shovel, Snow Sled and Snow Blower handles were rebuilt in `machines.py` with a new `rod()` helper
  (kit.py) so the grips sit exactly where the hands are: GRIP = (0, 1.08, 0.5). The shovel has a D-grip, wooden shaft
  and a curved scoop; the wide shovel and sled have cross-handles and braces.
- Holding pose: arms rotate x -1.0 and inward by `HOLD_IN` (0.45, player.js) for walk tools; workers.js uses the same.
- `BLADE.shovel` moved from 1.1 to 1.35 so the scoop sits in the cleared strip instead of buried ahead of it.
- Perf (Pixel 5 emulation, CPU ×4) late game: 10.4 ms / 163 draws / 129k tris.

## Title screen, pause menu and settings
- `js/title.js`: the game boots behind a title screen (logo, Play/Continue, Settings, How to play; the world is
  drawn with the clock stopped and the camera drifting). Enter/Space also plays. `?play` in the address skips it
  (the tests use this; a portal build could too).
- Pause: Esc, P or ☰ open the pause menu (Resume, Settings, How to play, Title screen). While paused (`SNOW.paused`)
  main.js only updates the camera, snow chunks, props and flakes, and play time doesn't count.
- Settings panel: master / effects / music volume sliders (audio.js `setVolume`, stored in `snowday.audio`),
  shadows (as before), screen shake & flashes Full/Reduced/Off, text size Normal/Large, speed meter on/off
  (`js/settings.js`, stored in `snowday.settings`; feel.js scales shake/punch and skips flashes when Off).
- Reset save moved into Settings.

## Game sites: CrazyGames + GameDistribution, ads, cloud save, store art
- `js/portal.js`: one build for everywhere. On a crazygames.* host (or `?portal=crazygames`) it loads the
  CrazyGames SDK v3; with `?portal=gamedistribution` (or `CONFIG.portal.gdGameId` set and a GameDistribution host)
  it loads the GameDistribution SDK. Elsewhere (GitHub Pages, double-click) nothing is loaded and no ads show.
  Sends loadingStart/loadingStop, gameplayStart/gameplayStop (title, pause, ads), happytime (district cleared,
  rank-up). The site's mute switch is respected; audio is ducked during ads.
- `js/ads.js`: 📺 Bonus button (only on game sites): watch an ad by choice for 2× earnings for 3 minutes or instant
  cash (3 minutes of income). 4-minute cooldown. Break ads only at natural pauses (leaving the pause menu or title),
  at most every 6 minutes, never in the first 4. Numbers in `CONFIG.portal`.
- Cloud save (save.js): when the site offers storage (CrazyGames `SDK.data`), progress is also saved there every
  30 s and on leaving: JSON progress + changed snow chunks run-length encoded and base64'd (skipped if > 900 KB;
  progress is still saved). On load the newer of browser and cloud save wins.
- GameDistribution needs the game ID from their developer portal in `CONFIG.portal.gdGameId`.
- `tests/portal.test.js` runs the game against stand-in SDKs (same calls as the real ones). Not yet tried on the
  real sites: use CrazyGames' and GameDistribution's own test tools after uploading.
- Store art in `store/` (covers 1920×1080, 800×1200, 800×800; thumbnails 512×512, 512×384), listing text in
  `store/LISTING.md`, remade with `tools/store/`. Upload zip: `sh tools/package.sh` → `dist/snow-day-tycoon.zip`.
- Next: a short gameplay video for the store pages (record on a real computer; the test browser is too slow).

## Developer mode (`?dev`)
- `js/dev.js`: only active with `?dev`. Uses its own IndexedDB (`snowday-dev`) and its own legacy key
  (`snowday-dev.snowday-legacy-v1`), skips the guided start and shows every Shop tab.
- Panel: money, machine picker (owns everything up to it), max upgrades / full fuel, +3 crew on a chosen machine,
  call/fire crew, all gadgets, open all districts, rank up, clear 15 m around you, teleport (house, depot, each
  district), zoom slider, game speed (½×–4×, `SNOW.devSpeed` in main.js), hide HUD (H), hide +$ pop-ups,
  wipe dev save. ` toggles the panel.
