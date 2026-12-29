# EnnaDinaInKudla — FINAL PLAN (Locked Concept & Multi-Agent Blueprint)

> **Status:** FINALIZED (based on Antigravity's architecture, incorporating agreed items from Claude and Codex).
> **Location:** `D:\git\EnnaDinaInKudla`
> **Reference Files Kept Untouched:** `antigravity_plan.md`, `claude_plan.md`, `codex_plan.md`, `claude_demo.html`

---

## 1. Finalized Decisions

| Decision | Locked Choice |
| --- | --- |
| **Starting Point** | Clean **Vite + TypeScript + Three.js** scaffold (`claude_demo.html` stays as a playable feel reference only) |
| **Walking Camera** | **Third-person follow camera** with mouse orbit (pointer lock, or click-and-drag when pointer lock is unavailable) |
| **Driving Camera** | **Third-person chase cam** by default, **`C`** toggles first-person / hood cam |
| **Key Placement** | **Entryway key hook** inside the front door (Red = Car key, Blue = Bike key; hold one at a time, picking one auto-returns the other) |
| **Placeholder World** | Basic furnished house + driveway + starter neighborhood road loop (swap-ready for house video & real map later) |
| **Exit Vehicle Rule** | At or below 0.83 m/s (~3 km/h), press `E` or `F` to exit if there is a clear spot. This deliberately replaces the earlier ~15 km/h limit: `CONFIG.exit.maxSpeedMs` must change from `4.2` to `0.83`, and the HUD's old "Slow below … km/h" prompt becomes "Slow down to exit." (see section 3). |
| **Visual Style (V1)** | Clean sunlit low-poly placeholder geometry with clear silhouettes, strong shadows, and minimal UI |
| **Future Real House** | Data-driven `src/world/houseLayout.ts` replaced once house video arrives |
| **Future Real Map, Kudla & Friend's Car** | **OpenStreetMap** (~1 km Mangaluru radius, never Google Street View imagery as game assets) + car/bike photos + Kudla props (coconut palms, laterite walls, Mangalore-tile roofs) + visit your friend and borrow their car in M4 |

---

## 2. Core Gameplay Loop & State Machine

1. **Start Seated at Computer** — First-person view facing a glowing monitor on your desk.
2. **Stand Up** — Press **`E`** or **`Space`** to smoothly transition from the seated desk view to third-person walking (`WALKING`).
3. **Pick Keys** — Walk to the entryway key hook inside the front door and press **`E`** on either the **Car Keys** (red) or **Bike Keys** (blue).
4. **Enter Vehicle** — Walk out to the driveway. Both the car and bike are parked outside. Press **`E`** on the vehicle matching your held key (if holding the wrong/no key, HUD displays a clear prompt).
5. **Drive / Ride Loop** — Drive or ride around the starter neighborhood loop with distinct Car vs. Bike handling.
6. **Exit & Swap** — Slow down and press **`E`** or **`F`** to exit, walk back to the hook to swap keys, and take the other vehicle **in the same session without reloading**.

```mermaid
stateDiagram-v2
    [*] --> SEATED_AT_DESK
    SEATED_AT_DESK --> WALKING: E / Space (Stand up)
    WALKING --> SEATED_AT_DESK: E near chair (Sit down)
    WALKING --> WALKING: E on key hook (Pick / swap Car or Bike key)
    WALKING --> DRIVING_CAR: E near Car (holding 'car' key)
    WALKING --> RIDING_BIKE: E near Bike (holding 'bike' key)
    DRIVING_CAR --> WALKING: E / F when speed <= 0.83 m/s and exit is clear
    RIDING_BIKE --> WALKING: E / F when speed <= 0.83 m/s and exit is clear
```

---

## 3. World Conventions (Locked Before Coding)

- **Units:** `1 unit = 1 meter`
- **Coordinate System:** Three.js right-handed, **`+Y` up**
- **Orientation:** **`+Z`** points out the front door toward the driveway and road loop (`-Z` is inside the house)
- **Floor Level:** Ground plane at `y = 0`; interior floor at `y = 0.05` (subtle step/threshold visual, smooth player ramp)
- **Player Dimensions:** Eye height standing `1.65 m`, seated `1.18 m`, collision radius `0.35 m`
- **Vehicle Exit Clearance:** Use absolute speed, including in reverse. Above 0.83 m/s, show “Slow down to exit.” At or below the limit, test walkable ground and player clearance along the exit path and at the landing spot. Try 1.8 m to the driver's side first (right in the right-hand-drive cars, left on the scooter), then 1.8 m to the other side, then 2.8 m behind, relative to the vehicle. A passenger tries their own side first. Start each sweep at the corresponding door or dismount point. Check static obstacles and other vehicle bodies during the sweep. Check the landing spot against static obstacles and all vehicle bodies, including the one being exited. If all three paths are blocked, stay mounted and show “No room to exit. Move the vehicle.”
- **Walkable Ground:** The walking player and vehicles both stop/push back at non-walkable boundaries (`groundHeightAt === null`, e.g., coastal ocean).
- **Walls are axis-aligned in V1:** every `HouseLayoutSpec` wall runs along X or Z, because collision uses `AABBCollider` boxes. Props may only use `yaw` of 0, 90, 180 or 270 degrees. Diagonal walls wait until collision supports them.
- **Wall Opening Convention:** `openings[].offset` is the distance from `wall.start` along `wall.start → wall.end` to the **center** of the opening (`bottom` defaults to `0` for doorways; set `bottom > 0` and `isWindow: true` for windows).
- **Floor height & ceiling clamp come from the layout:** the player's floor height always comes from `WorldSnapshot.groundHeightAt` (World returns `0.05` inside `rooms[]` and `0` outside). `WorldSnapshot.indoorRects` (`rooms[]` plus front porch canopy) is used only for the follow camera's ceiling clamp. Neither uses hard-coded bounds, so the M3 house swap keeps working.
- **Reserved Anchor:** `anchors.frontDoorOut` is kept in `HouseLayoutSpec` for future M3/M4 spawn or guidance helpers.
- **Heading (yaw) convention:** `yaw = 0` faces **−Z**. Forward is `(−sin yaw, −cos yaw)` and right is `(cos yaw, −sin yaw)`. `A`/Left (`turn = +1`) increases yaw and turns left when moving forward (steering sign flips naturally in reverse when `speed < 0`). So `yaw = π` faces **+Z**, out the front door toward the road, which is why `carSpawn`/`bikeSpawn` use `yaw: Math.PI`. Every anchor, spawn and controller uses this one rule.

---

## 4. Controls & Vehicle Feel

### Controls
| Mode | Action | Input |
| --- | --- | --- |
| **Seated at Desk** | Look slightly / Stand up | Mouse / `E` or `Space` |
| **Walking** | Move / Look / Sprint / Interact | `WASD` or Arrows / Mouse orbit (pointer lock, or click-and-drag fallback) / `Shift` / `E` |
| **Driving / Riding** | Throttle / Brake & Reverse / Steer | `W` or `↑` / `S` or `↓` / `A` `D` or `←` `→` |
| **Driving / Riding** | Handbrake / Toggle Camera / Exit | `Space` / `C` / `E` or `F` |
| **Global** | Pause and release mouse / Reset to desk | `Esc` / `R` (any mode; owned by Core & Integration in `input.ts` + `main.ts`) |

**M0 action ownership.** Core & Integration snapshots the active mode at the start of each unpaused frame and routes each physical press once. Route `E` to stand while seated, interact with the focused target while walking, or request exit while mounted. Route `Space` to stand while seated or handbrake while mounted, route `F` only to vehicle exit, and route `C` only to driving/riding camera toggle (ignored at desk, on foot, or while paused). Ignore key repeat for edge-triggered actions. Core commits mode changes after dispatch, so the same press cannot act in the new mode.

**Pause and focus.** Start at the desk with a click-to-play overlay. A click on the overlay always resumes. It also requests pointer lock. If the browser grants it, mouse movement orbits the camera. If the browser refuses or doesn't support it (the player declined, embedded pages, scripted key events), the game still resumes and looking falls back to click-and-drag using the same `CONFIG.player.lookSensitivity` as pointer lock. Never gate resume on pointer lock. Entering a vehicle keeps pointer lock active (mouse deltas are unused by vehicle cameras) so mounting never triggers a pause. `Esc`, loss of pointer lock that was granted, window blur, or a hidden tab pauses the simulation while preserving the gameplay mode. Release pointer lock if it is still held. Clear held controls, queued actions, and mouse deltas. Resume with fresh input. Core owns pause state. Both `InputState.paused` and `HudSnapshot.paused` mirror it. UI / HUD owns drawing the click-to-play overlay and the pause screen from `HudSnapshot.paused`, and reports overlay clicks back to Core.

**Walking camera.** Sweep a small camera sphere from the player focus point toward the orbit position against shared camera blockers. Pull in immediately at the first obstruction and ease back out as space clears. Clamp the camera below `WorldSnapshot.ceilingY` whenever the focus point or camera is inside any `WorldSnapshot.indoorRects` entry (rooms plus porch canopy).

**Camera blockers have heights.** Every `cameraBlockers` entry sets both `minY` and `maxY`. Walls, the ceiling slab, the porch canopy and tall props (shelves, fridge) are blockers. Furniture lower than `1.0 m` (sofa, bed, table, chair, rug) is not a blocker, so it never pushes the camera in. Solid colliders for walking may leave `minY`/`maxY` unset, which means full height.

**Key pickup.** Give the red car key and blue bike key separate, spaced interaction targets. There is no reticle in third-person view. The focused target is the one in interaction range with the best score of nearness plus how directly the character faces it, with nearness weighted higher. Show “Pick up Car Keys” / “Pick up Bike Keys” when empty-handed, “Swap for Car Keys” / “Swap for Bike Keys” when holding the other set, and “Holding Car Keys (E to hang back)” / “Holding Bike Keys (E to hang back)” when already holding that set. Carry one set at a time and return the previous set to its hook on swap.

Core handles `R` (global reset) before the pause gate, so it works during play and while paused. Reset releases pointer lock, returns the player to the computer desk (`SEATED_AT_DESK`), clears the held key back onto the entryway hook, and respawns both vehicles on the driveway. Reset leaves the game paused at the click-to-play overlay.

### Car vs. Bike Handling Targets
| Trait | Car | Bike |
| --- | --- | --- |
| Max Speed | ~22 m/s (~79 km/h) | ~26 m/s (~94 km/h) |
| Acceleration | Smooth & steady (`8 m/s²`) | Punchy & quick (`14 m/s²`) |
| Turn Rate | Wider turning radius | Tight turning + visual roll lean (up to ~28°) |
| Camera (Chase) | Distance `6.5 m`, height `2.6 m` | Distance `4.6 m`, height `2.0 m`, subtle lean |
| Camera (First-Person) | Driver seat / hood view | Handlebar / rider eye view |
| Body Feedback | Pitch on accel/brake, slight roll on turn | Lean-in on steering, responsive braking |

---

## 5. Folder Structure & Multi-Agent Ownership

```text
D:\git\EnnaDinaInKudla\
├── FINAL_PLAN.md                 # This locked single source of truth
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── main.ts                   # Scene bootstrap & frame loop wiring
    ├── core/                     # LOCKED FIRST — shared contracts & utilities
    │   ├── types.ts              # Shared TypeScript interfaces below
    │   ├── events.ts             # Typed event bus + shared game state
    │   ├── input.ts              # Keyboard & pointer-lock input wrapper
    │   └── config.ts             # Tunable constants (speeds, cameras, dims)
    ├── world/                    # Placeholder house + starter neighborhood
    │   ├── houseLayout.ts        # Data-driven HouseLayoutSpec (swap from video)
    │   ├── buildHouse.ts         # Walls, doors, desk, monitor, chair, key hook
    │   └── buildNeighborhood.ts  # Driveway, road loop, ground, sky, lighting
    ├── player/                   # Third-person walking & interaction
    │   ├── playerController.ts   # Desk-to-follow camera transition, WASD, mouse orbit
    │   ├── collision.ts          # Circle-vs-AABB sliding collision helper
    │   └── interaction.ts        # Nearness + facing focus & E-key dispatch
    ├── items/                    # Keys & hook visual/logic
    │   └── keysManager.ts        # Red car key, blue bike key, swap on hook
    ├── vehicles/                 # Car & bike arcade physics & cameras
    │   ├── vehicleBase.ts        # Shared enter/exit, collider push-out, cams
    │   ├── carController.ts      # 4-wheel arcade model & car mesh
    │   └── bikeController.ts     # Lean-in arcade model & bike mesh
    └── ui/                       # Minimal HUD overlay
        ├── hud.ts                # Prompt pill, held key, minimap, speed, help
        └── styles.css
```

**M0 world handoff.** World returns a read-only `WorldSnapshot` to Core. Core passes it to the player, vehicle, and camera controllers. All values use world-space meters. Walking and driving share the static solid colliders. Exit checks use those colliders, current vehicle bodies supplied by the vehicle module, and walkable ground. The camera uses the camera blockers, including relevant walls and overhead geometry. The layout supplies the shared anchors.

### Multi-Agent Ownership Rules
1. **One folder per owner** — no two agents edit the same file concurrently.
2. **Contract changes go through `src/core/types.ts`** — lock M0 first before parallel M1 edits.
3. **Shared constants/types live in `src/core/`** (e.g., `keyHookOffsetX` in `config.ts`, `FloorRect` in `types.ts`) so feature folders depend only on `core/`, never on each other.
4. **Suggested workstreams:**
   - **Core & Integration:** `src/core/*`, `src/main.ts`, scaffold config (`package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`)
   - **World:** `src/world/*`
   - **Player:** `src/player/*`
   - **Items & Vehicles:** `src/items/*`, `src/vehicles/*`
   - **UI / HUD & QA:** `src/ui/*` + browser acceptance test verification

---

## 6. Locked Shared Contracts (`src/core/types.ts`)

> **Two-level house update:** `src/core/types.ts` is the current contract and replaces the listing below. The flat is on the first floor (y = 3), so `groundHeightAt` takes the walker's feet height and colliders are filtered by height. Both keys lie on the desk and can be carried together (owner decision, 29 Dec 2026; the friend's car key joins them in M4); the entryway hook is gone. `RESTING` covers sofa, chairs, beds and swing. `npm run check:route` checks the route, stairs and camera clearance.

The input module accumulates pointer-locked mouse movement (or click-and-drag fallback when pointer lock is unavailable) during each frame and clears it after the frame reads `InputState`. Capture, pause, and resume follow section 4. Mouse deltas are also cleared on pause. In walking mode, the player controller applies the deltas to orbit the follow camera around the character, clamps vertical pitch, and interprets movement relative to the camera heading. While seated, the same deltas allow a limited look from the desk. Driving and riding use their own camera behavior.

```ts
export type GameMode =
  | 'SEATED_AT_DESK'
  | 'WALKING'
  | 'DRIVING_CAR'
  | 'RIDING_BIKE';

export type KeyId = 'car' | 'bike';
export type VehicleId = 'car' | 'bike';
export type CameraView = 'chase' | 'first_person';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

export interface FloorRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorldSnapshot {
  anchors: Readonly<HouseLayoutSpec['anchors']>;
  solidColliders: readonly AABBCollider[];
  cameraBlockers: readonly AABBCollider[]; // minY and maxY always set (see section 4)
  indoorRects: readonly FloorRect[];      // rooms[] plus porch canopy, derived from houseLayout.ts
  ceilingY: number;                       // camera stays below this inside indoorRects
  groundHeightAt: (x: number, z: number) => number | null; // null means no walkable ground
}

export interface Interactable {
  id: string;
  kind: string; // V1: 'chair' | 'key_car' | 'key_bike' | 'vehicle_car' | 'vehicle_bike'; open for M4 (friend's car)
  position: Vec3;
  radius: number;
  getPrompt: () => string;
  interact: () => void;
}

export interface InputState {
  forward: number;              // -1..1 (S/Down = -1, W/Up = +1)
  turn: number;                 // -1..1 (D/Right = -1, A/Left = +1)
  sprint: boolean;
  handbrake: boolean;
  interactPressed: boolean;     // edge-triggered E routed to a walking interaction
  standPressed: boolean;        // edge-triggered E or Space routed to seated mode
  exitPressed: boolean;         // edge-triggered E or F routed to driving/riding exit
  cameraTogglePressed: boolean; // edge-triggered C routed to driving/riding camera toggle
  resetPressed: boolean;        // edge-triggered R (global reset, handled before pause gate)
  lookDeltaX: number;           // CSS px since previous frame (0 while paused)
  lookDeltaY: number;           // CSS px since previous frame (0 while paused)
  pointerLocked: boolean;
  paused: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  heldKey: KeyId | null;
  prompt: string | null;
  notice: string | null;      // e.g. "Need Car Keys from the entryway hook"
  speedKmh: number;
  cameraView: CameraView;
  pointerLocked: boolean;
  paused: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  carPos: Vec3;   // minimap marker
  bikePos: Vec3;  // minimap marker
}

export interface Anchor {
  pos: [number, number, number];
  yaw: number;
}

export interface WallOpening {
  offset: number; // distance from wall start along wall direction (center of opening)
  width: number;
  height: number;
  bottom?: number; // 0 for doorway, >0 for window sill
  isWindow?: boolean;
}

export interface HouseLayoutSpec {
  rooms: Array<{
    id: string;
    min: [number, number]; // [x, z]
    max: [number, number]; // [x, z]
    floorColor: string;
  }>;
  walls: Array<{
    id: string;
    start: [number, number];
    end: [number, number];
    height: number;
    thickness: number;
    color?: string;
    openings?: WallOpening[];
  }>;
  anchors: {
    computerDesk: Anchor;
    chairSeat: Anchor;
    keyHook: Anchor;
    carSpawn: Anchor;
    bikeSpawn: Anchor;
    frontDoorOut: Anchor;
  };
  props: Array<{
    id: string;
    kind: string;
    pos: [number, number, number];
    size: [number, number, number];
    yaw?: number;
    color?: string;
  }>;
}
```

---

## 7. Milestones & Acceptance Criteria

### Milestones
- **M0 — Scaffold & Contracts:** Create Vite + TS + Three.js project and lock `src/core/*`, including action ownership and the shared world handoff.
- **M1 — Parallel Module Build:** Implement `world/`, `player/`, `items/`, `vehicles/`, and `ui/` against `core/types.ts`.
- **M2 — Integration & QA:** Wire `src/main.ts`, build cleanly (`npm run build`), run in browser, and pass the acceptance check below.
- **M3 — Real House Swap (after video):** Replace `src/world/houseLayout.ts` using your house video without rewriting player/key/vehicle logic. Roof, ceiling slab, porch canopy, and indoor floor/ceiling checks derive from `rooms[]`; interior light/fan coordinates and the single-doorway leaf in `buildHouse.ts` may need minor tweaks if the real house has extra rooms or floors.
- **M4 — Kudla Expansion (optional later):** Add OpenStreetMap (~1 km Mangaluru roads), real car/bike models from photos, and Kudla props (palms, laterite walls, Mangalore tiles). Visit your friend's house, borrow their car, and drive it around the mapped neighborhood. In V1, `KeyId` and `VehicleId` are each `'car' | 'bike'`. `GameMode` has separate seated, walking, driving, and riding states. In M4, decide whether the borrowed car needs its own IDs. It can use the existing driving mode.

### V1 Acceptance Check (Must Pass Before Calling Demo Done)
Run 1 is steps 1–5 in one fresh browser session with no reload. Run 2 is step 6.
1. Click the click-to-play overlay → the game resumes seated, facing the glowing computer monitor. Check it also resumes when pointer lock is refused.
2. Press `E` (or `Space`) → smoothly stand up into third-person walking mode. Verify mouse orbit, camera-relative movement, and wall clearance at the desk, hallway, and front door. Verify Esc and switching tabs pause the game and click resumes with cleared inputs.
3. Walk to the entryway hook → verify the distinct key prompts → pick **Car Keys** → try Bike first (verify clear "need bike keys" notice) → enter **Car**.
4. Drive around the neighborhood loop, toggle `C` camera view, return home, and verify exit is blocked above the speed limit and when all exit paths are obstructed. Exit from a clear spot and verify the same press does not trigger a walking interaction.
5. Walk back inside, swap to **Bike Keys**, confirm Car key returns to hook, mount **Bike**, ride the loop (verify tighter turns + lean), return home and exit.
6. **Run 2:** reload the page and repeat starting with the **Bike** first to confirm full symmetry.
7. Confirm zero console errors and clean `npm run build`.

**Automated runs:** in dev builds only (`npm run dev`), `src/main.ts` exposes `window.__game` = `{ store, player, car, bike, keysManager, interaction }` (`store.paused` exposes pause state). Scripts can read positions and state from it while sending real key events. For test setup only, scripts may also move a parked vehicle through it, for example into a tight spot for step 4's "all exit paths blocked" case. All gameplay during a run still goes through key events. Production builds strip it (`import.meta.env.DEV`). Don't use it in gameplay code.

---

## 8. Assets Needed From You Later (for M3 / M4)
1. **House walkthrough video:** start at desk, pan slowly, walk to the key hook, walk out the front door to parked vehicles, pause 1–2 seconds at doorways.
2. **Car & bike photos** (front + side) for M4 styling.
3. **Approximate area/location** (optional, for OpenStreetMap road layout in M4).
