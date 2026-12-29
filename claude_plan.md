# Claude's Plan — EnnaDinaInKudla

**Status:** A playable demo already exists: `claude_demo.html`. Open it in Chrome or Edge, with no install. It needs internet the first time to load Three.js from a CDN.

## 1. What the demo does now
1. You start seated at your desk, facing a glowing monitor. Press **E** to get up.
2. You walk around a placeholder house: living room with sofa, a bedroom behind a partition, and the desk.
3. **Car keys** (red) and **bike keys** (blue) hang on a hook inside the front door. You can carry one at a time, and taking one hangs the other back.
4. The car and the bike are parked on the driveway. A vehicle only starts if you hold its key.
5. You drive or ride around a 9×9-block city of seeded random buildings, parks and roads. There's a minimap and a speedometer.
6. Slow down below about 15 km/h and press **E** to get out. You can walk back in and swap keys.

| Controls | |
|---|---|
| W A S D / arrows | Walk / drive |
| Shift | Run |
| E | Interact, get in or out |
| Space | Handbrake |

## 2. Where I differ from `antigravity_plan.md`

| Topic | antigravity_plan.md | Claude | Why |
|---|---|---|---|
| Starting point | Scaffold Vite + TS, lock contracts, then build in parallel | **Start from a working single-file demo**, then split it into modules once the feel is right | Game feel (camera, handling) gets decided by playing, not by planning. Contracts written before that tend to get rewritten. |
| Walking camera | First-person + pointer lock | **High third-person follow camera, no roof on the house** | No mouse-look code is needed, walls never block the view, and you can see your character and the house layout. |
| Driving camera | Chase cam + `C` toggle | Chase cam only | The toggle can be added later if anyone misses it. |
| Key placement | Open question | **Hook by the front door** | It matches the story you described (walk to the keys, then out). |
| Physics | AABB + arcade | Same: circle vs. box push-out, arcade speed/heading | Agreed. |
| Real map | Not covered | **OpenStreetMap** for real Mangaluru roads and buildings | Free and legally usable. Google Street View/Maps imagery is **not** allowed in a game under Google's terms. Use it only as a visual reference. |

## 3. When it's time for multiple agents
Split `claude_demo.html` into the folder layout `antigravity_plan.md` proposes (`world/`, `player/`, `vehicles/`, `ui/`). The demo's sections already line up with it, so it's a mechanical move. Do it **after** the concept is final, not before.

Suggested order:
1. **Now:** you play the demo and decide on camera, handling and style.
2. **M1:** move it to Vite + TS modules (one agent, one pass, so there are no conflicts).
3. **M2:** work in parallel:
   - Real house from your video, built as data, the same swap-ready idea as antigravity_plan.md's `houseLayout.ts`.
   - Real neighbourhood from OSM around your house, about a 1 km radius.
   - Your actual car and bike look, from photos.
   - Friend's house: walk to their door, borrow their car.
4. **M3:** Kudla flavour: coconut palms, laterite compound walls, red Mangalore-tile roofs.

## 4. Known shortcuts in the demo
- Vehicles collide as circles, so the car's nose can clip a wall corner slightly. That's fine for a demo.
- Keyboard only, no touch controls yet.
- The city is random filler until the OSM data replaces it.
- No traffic, no pedestrians, no sound.

## 5. What I need from you
1. A house video, following the tip in antigravity_plan.md §5.
2. Photos of the car and bike (side and front).
3. A rough location (area name is enough) and friends' houses as map pins, for M2.
