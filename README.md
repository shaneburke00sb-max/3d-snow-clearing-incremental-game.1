# Snow Day Tycoon

A 3D incremental browser game: you control a character who has to clear an **inconceivable amount of snow**,
a whole town buried under more than 4 million tiles of it. Snow you clear is gone for good. Earn money for
every bit you move, buy ever more ridiculous equipment, and try to clear every last tile.

Built with Three.js and plain JavaScript. No install or build step.

## Play

- **Online:** https://shaneburke00sb-max.github.io/3d-snow-clearing-incremental-game.1/
- **Offline:** download or clone this repository and double-click `index.html`.

## Controls

| | |
|---|---|
| Keyboard | **WASD** or **arrow keys** |
| Mouse | hold the left button to walk toward the cursor |
| Touch | drag anywhere on the screen to use the thumb joystick |

Walk into snow to clear it. Deep snow slows you down; better equipment ploughs straight through.

## How to play

- You start with your bare hands in your own front yard. Each bit of snow you clear earns money.
- Open the **Shop** (from anywhere) to buy better equipment (16 machines, from a hand shovel up to a massive
  flamethrower truck) and upgrade each machine's speed, power and width.
- Hire **staff** in the Shop: crew members who clear snow around you (each starts with a shovel, and you buy them
  better machines one by one), plus specialists: a treasure hunter, a scout, a mechanic, a sales agent and a
  foreman. The 👷 **Call crew** button brings your crew to you. Staff only work while the game is open.
- Buy **gadgets** for fun bursts of clearing: an air horn, rocket boots, a flamethrower, snow bombs, a coin
  magnet, a giant hairdryer and a snow tornado. Use them with the buttons on the left (or keys 1–7); each one
  recharges after use. Your business, the blue **Snow Day Co. depot**, stands
  across the street from your yard.
- Keep clearing **without stopping** to build a **combo** (up to ×3 on your own earnings). Pause too long and it drains.
- About 600 **treasures** are buried in the snow (look for gold sparkles). Dig one up for a cash bonus; each new kind
  you find (12 to collect, 🎁 button) adds +3% to all your earnings forever.
- **Random events** pop up every few minutes: 🌟 Golden Snow (a patch that pays ×10), ⚪ Snowball Rush (smash the giant
  snowballs for a jackpot), 🦍 Yeti Sighting (catch the yeti to get the stolen coins back) and 🌨️ Blizzard (×2 pay).
- Watch **Snow Day Co. grow**: as you earn, your business climbs 7 ranks (from *Kid with a Shovel* to *Snow Tycoon*),
  each adding +5% income, and your depot across the street grows from a garden shed into a golden headquarters.
  Tap the 🏢 rank under your money for the company dashboard with your income graph and stats.
- 🏆 **Goals**: 24 achievements (each adds +2% money forever, some unlock hats for your character) and a new
  **daily challenge** every day.
- **New Winter**: once you win the Town Square contract, you can restart the town with fresh snow for ❄ Snowflake
  Tokens, spent on perks that last forever (more money, faster feet, a head start, a veteran crew, quicker gadgets).
- Sound effects and music are made in the game itself; switch either off in the ☰ menu.
- Townspeople send you **messages** (💬) asking for help: dig out a house, a car, a plane… Finish the job and
  claim the reward. A gold pin shows where to go.
- The town is split into 7 districts with clear borders: your fenced Yard sits inside Maple Street, which sits in
  Frozen Park. Main Street divides the park from Town Square, a highway separates **Uptown** (offices, apartments,
  a hotel, a mall and a cinema), a railway marks **Station Hill** (the train station, St. Brigid's Hospital, fire
  and police stations, a school, a supermarket) and a frozen river cuts off **Westbrook Village** (churches, a
  school, a library, the village hall, farms). Striped marker poles stand along every border.
  Snow is deeper but worth far more in the later districts.
- You start with your Yard and Maple Street. Every other district is closed off with red-and-white barricades
  until **Mayor Frostwick** gives you its contract: clear 60% of the newest district and his message lets you
  accept the next one (with a signing bonus). Closed districts are greyed out with a 🔒 on the map.
- **Run the company** (tap the 🏢 rank under your money):
  - **Money:** income, costs and profit per minute; where money comes from (you, crew, contracts, bonuses) and
    which districts pay best.
  - **Costs:** crew are paid wages while the game runs (more on bigger machines and in richer districts), and
    motor machines (Snow Blower and up) burn fuel and wear out. Fill up at any ⛽ gas station or the depot,
    repair at the depot, or call the 🚐 service van anywhere for double the price.
  - **Contracts:** clients (from a row of shops up to the hospital and the station) offer paid jobs with a
    deadline. Pick a rush job, a standard job or a big job. Finish in time for the pay and more ⭐ reputation;
    miss it and your reputation drops. More stars mean better pay and more important clients.
  - **Crew:** send each crew member to follow you, work a district on their own, or work one of your contracts.
  - **Campus:** build facilities on the lot next to the depot (Repair Garage, Fuel Depot, Break Room, Training
    Yard, Contracts Office, Marketing Agency, R&D Lab, Salt Barn). There are more facilities than plots, so
    you have to choose. Open branch offices next to the gas stations in the bigger districts.
  - **Research:** with an R&D Lab, research long-term upgrades for your machines, crew and business.
- Click the minimap to see the whole town (zoom with ＋/－, the mouse wheel or a pinch; drag to move around), each district's name and progress, and gold pins for job locations.
- Progress saves automatically in your browser. To start over, open the ☰ menu and choose **Reset save**.
- If the game feels slow, open the ☰ menu and set **Graphics** to **Low** or **Fast** (turns shadows down or off).
  The game also lowers it by itself on slow devices until you pick a setting.

See [NOTES.md](NOTES.md) for what's built, where to tune the numbers, and what's planned next.

## Credits
3D models of the houses, shops, cars, trees and snowmen are by [Kenney](https://kenney.nl)
(City Kit Suburban and Commercial, Car Kit, Holiday Kit), released under CC0 1.0.

## Editing the machines and buildings in Blender
The equipment is modelled in Blender: open `tools/blender/machines.blend` to look around. The machines are generated by
`tools/blender/machines.py`; after changing it, rebuild the models the game uses with:

```bash
blender --background --python tools/blender/machines.py
```

That rewrites `js/machines.js` and `tools/blender/machines.blend`.

The town's special buildings (hospital, station, school, church, fire station and more), fences and street lamps are made
the same way in `tools/blender/buildings.py`, saved as `tools/blender/buildings.blend`:

```bash
blender --background --python tools/blender/buildings.py
```

Everything else designed in Blender is in `tools/blender/objects.py` (saved as `tools/blender/objects.blend`): your
company depot at each of its 7 stages, the campus buildings and branch offices, the gadgets, the 12 treasures, the yeti,
the district barricades, border poles and dead trees:

```bash
blender --background --python tools/blender/objects.py
```

You and your crew (blocky, square-headed characters) are made in `tools/blender/characters.py` (saved as `tools/blender/characters.blend`):

```bash
blender --background --python tools/blender/characters.py
```

## Speed meter

Add `?fps` to the end of the game's address (or turn on **Settings → Speed meter**) to show the frame rate and what the game is drawing:
https://shaneburke00sb-max.github.io/3d-snow-clearing-incremental-game.1/?fps

## Developer mode (for recording videos)

Add `?dev` to the end of the game's address, for example
https://shaneburke00sb-max.github.io/3d-snow-clearing-incremental-game.1/?dev

- It has its own save, so it never touches your real game.
- A panel on the left gives money, any machine, crew, all gadgets, opens every district, ranks up your
  business, teleports to each district, zooms the camera, changes game speed and clears snow around you.
- **H** hides everything on screen except the game (and the +$ pop-ups) for clean recordings. **H** again brings it back.
- **`** (the key left of 1) hides or shows the panel.

## Publishing on game sites

The same files work on CrazyGames and GameDistribution: `js/portal.js` switches on the right site SDK, ads
and cloud saving there, and leaves them off everywhere else.

```bash
sh tools/package.sh
```

That makes `dist/snow-day-tycoon.zip` to upload. Store images and the listing text are in `store/`.
For GameDistribution, put your game ID in `js/config.js` (`portal.gdGameId`) before making the zip.

## Tests

`tests/gadgets.test.js` plays through the Shop unlocks and every gadget in a headless browser. It needs
Node.js. Install Playwright once (it isn't saved in the repository), then run the test from this folder:

```bash
npm install --no-save playwright && npx playwright install chromium
```

```bash
node tests/gadgets.test.js
```

```bash
node tests/portal.test.js
```

Add `--shots` to save screenshots in `tests/out/`.
