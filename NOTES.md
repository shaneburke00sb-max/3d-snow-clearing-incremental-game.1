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
| `js/config.js` | **All tunable numbers**: world size, zones (depth, $ value), 11 tools, upgrades, save settings |
| `js/terrain.js` | `SNOW.buildTerrain()`: seeded noise, zone rings, ground types (roads, ice, runways…), props + colliders, collision `resolve()` |
| `js/world.js` | Renderer, fixed isometric ortho camera that follows the player, lights + sun shadows, graphics quality setting, ground texture, instanced props in 128 m sectors, particles, ambient snowfall |
| `js/snow.js` | Depth array (Uint8, 4 MB), generation, totals per zone / minimap block, chunk meshes (32×32 tiles) with snow shading, `clearFootprint()` |
| `js/save.js` | Game state + IndexedDB save/load/reset |
| `js/player.js` | Character + 11 detailed equipment models (spinning parts, beacons, exhaust), movement, snow slow-down, clearing, animation |
| `js/input.js` | WASD/arrows, mouse hold-to-walk, floating touch joystick |
| `js/ui.js` | Money, progress bar, shop, minimap + big map with per-zone %, zone banner, `+$` floaters, menu, victory |
| `js/main.js` | Boot behind a loading screen, game loop, autosave |
| `vendor/` | `three.min.js` (Three.js r159, MIT) and `fredoka/` (font files + licence) |

Load order matters (see `index.html`): config → terrain → world → snow → save → player → input → ui → main.

## What's built (v2)
- [x] **World**: 1,024 × 1,024 m, 0.5 m tiles → 4,194,304 tiles (3.8 M with snow; the rest is under buildings).
      Generated from a fixed seed at startup in ~0.6 s, so everyone gets the same town and no data is downloaded.
- [x] **7 zones** in rings around your house, each deeper and worth more:
      Your Yard ($20/m³) → Maple Street ($50) → Frozen Park ($100) → Town Square ($320) → Rail Yard ($1,000)
      → Airport ($3,200) → The Glacier Fields ($10,000). Ground underneath is revealed as you clear: grass,
      roads with lane markings, sidewalks, your driveway, park paths, frozen ponds, plaza tiles, rail tracks,
      runways, tundra.
- [x] **Props**: houses, garages, shops, parked cars, pine trees, freight cars, sheds, hangars, planes, a control
      tower, dead trees, rocks, ice spikes (~2,700, all instanced). You collide with them.
- [x] **Character** you steer (WASD/arrows, hold mouse, or touch joystick); walks/rides/drives with animation.
      Uncleared snow slows you down: deeper = slower, better equipment ploughs through.
- [x] **Clears as you move**: the equipment's footprint in front of you removes snow; weak tools need several
      passes in deep snow. Cleared snow never comes back.
- [x] **11 equipment tiers**: Bare Hands, Hand Shovel $25, Wide Shovel $250, Snow Blower $2.5K, Ride-on Plow $25K,
      Plow Truck $250K, Rotary Snow Blaster $2.5M, Jet Engine Blaster $25M, Snow Melter Megarig $250M,
      Tundra Titan $1.5B, Orbital Heat Lance $5B (a beam from the sky melts a 32 m circle around you).
      Bigger machines zoom the camera out. Plus 2 repeatable upgrades: Warm Boots (+6% speed/level) and
      Better Grip (+15% clearing power/level), 10 levels each.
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

## Pacing
`node`-based economy model (assumes you clear zones in order at ~35% efficiency, buying the next tool as soon as
you can): roughly **11 hours** of focused play to clear everything; real play with exploring and overlap is
likely 15–25 hours. Approximate model timeline: blower ~30 min, Ride-on ~1 h, Plow Truck ~2 h, Rotary ~3.5 h,
Jet ~5.7 h, Megarig ~7.8 h, Titan ~9.7 h, Orbital ~10.6 h.

## Tuning
Everything is in `js/config.js`:
- Zones: `rMax` (ring size), `depth` (m of snow), `value` ($ per m³).
- Tools: `price`, `width`, `length`, `speed`, `power` (m of snow per second), `push` (deep-snow resistance), `view`.
- Upgrades: `per`, `base`, `growth`, `max`. `zoneBonusFraction`, `zoneCompleteAt`.
- `snowVisualScale` only changes how tall snow is drawn (gameplay/money unaffected).
- Changing `seed`, `worldSize`, `tile`, zones' `rMax` or `depth` changes the world → bump `saveVersion` and `dbName`.

## Known limitations / ideas for next
1. Big machines' blades can clip through houses (collision uses a capped body radius so they fit between buildings).
2. A machine that stops half-way into very deep snow leaves a jagged half-dug edge until the next pass.
3. Offline/idle earnings (e.g. hire helpers or autonomous plows that clear while you're away).
4. Sound (shovel crunch, engine hum, jet roar) via generated WebAudio.
5. Day/night cycle and weather; collectibles buried in the snow (lost mittens, buried cars worth bonuses).
6. Saving: currently snow chunks are written raw; fine (max ~4 MB) but could be compressed.
7. Not yet tested on real phones/laptops — only headless Chromium (software rendering). In that software
   renderer shadows cost a lot (≈22 fps off vs ≈8 fps on); a real GPU should handle them far better, and the
   automatic step-down covers weak machines.
8. Graphics ideas still open: chimney smoke, streetlights and lit windows, fences/mailboxes/snowmen, tyre tracks
   and footprints, a sky gradient and distant mountains, day/night, a more detailed character.
9. Option 2 from the graphics discussion: free ready-made 3D models (Kenney / Quaternius, CC0). Needs the
   modern ES-module build of Three.js, so local play would need `python3 -m http.server` instead of
   double-clicking; GitHub Pages works either way.
