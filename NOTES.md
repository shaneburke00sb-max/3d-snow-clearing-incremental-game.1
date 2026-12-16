# Snow Day Tycoon — Notes

An incremental 3D browser game about clearing a huge amount of snow.
Three.js + plain JavaScript, no build step, no install.

## How to run
Double-click `index.html`. It works straight from `file://`, offline.
(Hosting the folder on any static host, e.g. GitHub Pages, also works.)

Three.js **r159** is vendored at `vendor/three.min.js`. It is the last release that ships a classic
`<script>` build, which is what lets the page run from `file://` (browsers block ES modules there).
The deprecation `console.warn` on its first line was replaced with `0,` to keep the console clean.

## File map
| File | Purpose |
|---|---|
| `index.html` | Canvas, HUD/menu markup, script load order |
| `style.css` | HUD, tool bar/shop, menu, floating text, mobile tweaks |
| `js/config.js` | **All tunable numbers**: grid size, tool stats/prices, snowfall, autosave |
| `js/state.js` | Game state, save/load/reset (`localStorage` key `snowclear.save.v1`) |
| `js/world.js` | Renderer, fixed ortho camera + screen fit, lights, ground, props, snow InstancedMesh, ambient snowfall, picking |
| `js/tools.js` | Brush shapes, snow removal + earning, particle pool, tool models + brush ring |
| `js/input.js` | Pointer Events (mouse/touch/pen), stroke interpolation, continuous (blower) clearing |
| `js/ui.js` | Money counter, % cleared, tool cards (shop), menu, `+$` floaters, toasts |
| `js/main.js` | Boot, game loop, snowfall refill, autosave timers |

Scripts share one global namespace, `window.SNOW`.

## What's built (v1)
- [x] One area ("Front Yard"): 40×40 snow cells with a house, garage, trees, fence, road and mailbox around it.
      (The plan said ~48×48; 40×40 was chosen so cells stay big enough to hit with a finger on phones.)
- [x] Snow visibly lowers and disappears as it's cleared, showing frozen grass, a driveway and a stone path underneath.
      Thin snow is tinted blue-grey, so you can see what's left.
- [x] Money: $1 per full cell of snow removed; floating `+$` text, snow-puff particles.
- [x] Shop / tool bar with Bare Hands (start) + 3 tools to buy:
      Hand Shovel $15 (9 cells), Wide Shovel $150 (21 cells), Snow Blower $1,500 (37 cells, hold to clear continuously).
      Buying equips; owned tools can be switched freely. Cards show a progress bar towards the price.
- [x] Gentle snowfall slowly refills cleared ground (~4 min to full), so income never dead-ends.
- [x] Fixed isometric-style orthographic camera; auto-fits between the HUD bars. Portrait screens use a
      less rotated, steeper angle so the yard fills a phone's width.
- [x] Desktop mouse + mobile touch via Pointer Events; fast drags are interpolated so no cells are skipped.
- [x] Autosave every 5 s and when the tab is hidden/closed. Saves money, total earned, owned tools,
      equipped tool, and the snow depth map (bytes, base64-encoded). Reset in the ☰ menu.
- [x] Menu shows areas: Front Yard (current) and a locked "Main Street — coming soon" teaser.
- [x] Performance: snow = 1 draw call; only changed cells are rewritten; pooled particles; pixel ratio capped
      (2, or 1.5 on small screens); no real-time shadows. JS work measured at ~0.1 ms/frame worst case.
      Total download ≈ 700 KB.

## Tuning
Everything is in `js/config.js`:
- `tools[].price / radius / power / mode` — `stroke` tools remove `power` depth each time the pointer
  enters a new cell; `continuous` tools remove `power` depth per second while held.
- `valuePerCell`, `snowfallPerSecond`, `grid`, `snowHeight`, `autosaveSeconds`.
- Changing `grid` throws away the saved snow map; money and tools are kept.
- Bump `saveVersion` only for breaking save changes (old saves are then ignored).

## What's next (ideas)
1. **More areas**: Main Street, a parking lot, an airport runway… each bigger, worth more per cell, unlocked with money.
   The `areas` list in config and the menu are ready; the world would need per-area layout + snow arrays in the save.
2. **Tool upgrades**: per-tool levels for width, power and value multiplier.
3. **Helpers / automation**: hire kids with shovels, a plow truck that drives lanes, idle income.
4. **Offline earnings** using `savedAt` in the save.
5. **Sound**: crunchy shovel, blower hum (WebAudio, generated, no files).
6. **Events**: blizzards (deep snow, bonus pay), golden snow patches.
7. **Prestige**: "Snow Day" reset for a permanent multiplier.
8. Polish: drift/pile visuals where snow is thrown, camera shake, number formatting settings, stats screen.

## Testing done
Headless Chromium (Playwright) from `file://`: no page errors; mouse drag earns money and lowers snow;
buying/equipping tools works; blower clears continuously while held; reload restores money,
tools and the cleared snow map; touch drag on an emulated iPhone 13 clears snow and earns money.
Not yet tested on real devices/GPUs; the headless run uses software rendering.
