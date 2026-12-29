# EnnaDinaInKudla — FINAL PLAN (Locked Concept & Multi-Agent Blueprint)

> **Status:** FINALIZED (based on Antigravity's architecture, incorporating agreed items from Claude and Codex).
> **Location:** `D:\git\EnnaDinaInKudla`
> **Reference Files Kept Untouched:** `antigravity_plan.md`, `claude_plan.md`, `codex_plan.md`, `claude_demo.html`

---

## 1. Finalized Decisions

| Decision | Locked Choice |
| --- | --- |
| **Starting Point** | Clean **Vite + TypeScript + Three.js** scaffold (`claude_demo.html` stays as a playable feel reference only) |
| **Walking Camera** | **Third-person follow camera** with mouse orbit via pointer lock |
| **Driving Camera** | **Third-person chase cam** by default, **`C`** toggles first-person / hood cam |
| **Key Placement** | **Entryway key hook** inside the front door (Red = Car key, Blue = Bike key; hold one at a time, picking one auto-returns the other) |
| **Placeholder World** | Basic furnished house + driveway + starter neighborhood road loop (swap-ready for house video & real map later) |
| **Exit Vehicle Rule** | Slow below ~15 km/h (~4.2 m/s), press `E` or `F` to step out beside the vehicle |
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
    DRIVING_CAR --> WALKING: E / F when speed <= 4.2 m/s
    RIDING_BIKE --> WALKING: E / F when speed <= 4.2 m/s
```

---

## 3. World Conventions (Locked Before Coding)

- **Units:** `1 unit = 1 meter`
- **Coordinate System:** Three.js right-handed, **`+Y` up**
- **Orientation:** **`+Z`** points out the front door toward the driveway and road loop (`-Z` is inside the house)
- **Floor Level:** Ground plane at `y = 0`; interior floor at `y = 0.05` (subtle step/threshold visual, smooth player ramp)
- **Player Dimensions:** Eye height standing `1.65 m`, seated `1.18 m`, collision radius `0.35 m`
- **Vehicle Exit Clearance:** Offset `1.8 m` to the driver's left (fallback right if blocked by a collider)
- **Walls are axis-aligned in V1:** every `HouseLayoutSpec` wall runs along X or Z, because collision uses `AABBCollider` boxes. Props may only use `yaw` of 0, 90, 180 or 270 degrees. Diagonal walls wait until collision supports them.
- **Indoor floor height comes from the layout:** the player is "indoors" when inside any `rooms[]` rectangle of `houseLayout.ts`, never from hard-coded bounds, so the M3 house swap keeps working.

---

## 4. Controls & Vehicle Feel

### Controls
| Mode | Action | Input |
| --- | --- | --- |
| **Seated at Desk** | Look slightly / Stand up | Mouse / `E` or `Space` |
| **Walking** | Move / Look / Sprint / Interact | `WASD` or Arrows / Mouse orbit (pointer lock) / `Shift` / `E` |
| **Driving / Riding** | Throttle / Brake & Reverse / Steer | `W` or `↑` / `S` or `↓` / `A` `D` or `←` `→` |
| **Driving / Riding** | Handbrake / Toggle Camera / Exit | `Space` / `C` / `E` or `F` |
| **Global** | Release mouse / Reset to desk | `Esc` / `R` (any mode; owned by Core & Integration in `input.ts` + `main.ts`) |

`E` sets both `interactPressed` and `exitPressed`. Each mode reads only its own flag: walking reads `interactPressed`, driving and riding read `exitPressed`. So one press never does two things.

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
    │   └── interaction.ts        # Distance/raycast focus & E-key dispatch
    ├── items/                    # Keys & hook visual/logic
    │   └── keysManager.ts        # Red car key, blue bike key, swap on hook
    ├── vehicles/                 # Car & bike arcade physics & cameras
    │   ├── vehicleBase.ts        # Shared enter/exit, collider push-out, cams
    │   ├── carController.ts      # 4-wheel arcade model & car mesh
    │   └── bikeController.ts     # Lean-in arcade model & bike mesh
    └── ui/                       # Minimal HUD overlay
        ├── hud.ts                # Crosshair, prompt pill, held key, speed, help
        └── styles.css
```

### Multi-Agent Ownership Rules
1. **One folder per owner** — no two agents edit the same file concurrently.
2. **Contract changes go through `src/core/types.ts`** — lock M0 first before parallel M1 edits.
3. **Suggested workstreams:**
   - **Core & Integration:** `src/core/*`, `src/main.ts`, scaffold config (`package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`)
   - **World:** `src/world/*`
   - **Player:** `src/player/*`
   - **Items & Vehicles:** `src/items/*`, `src/vehicles/*`
   - **UI / HUD & QA:** `src/ui/*` + browser acceptance test verification

---

## 6. Locked Shared Contracts (`src/core/types.ts`)

The input module accumulates pointer-locked mouse movement during each frame and clears it after the frame reads `InputState`. Both deltas are zero when pointer lock is inactive. Click the game view to capture the mouse and press `Esc` to release it. In walking mode, the player controller applies the deltas to orbit the follow camera around the character, clamps vertical pitch, and interprets movement relative to the camera heading. While seated, the same deltas allow a limited look from the desk. Driving and riding use their own camera behavior.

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

export interface Interactable {
  id: string;
  kind: string; // V1: 'chair' | 'key_car' | 'key_bike' | 'vehicle_car' | 'vehicle_bike'; open for M4 (friend's car)
  position: Vec3;
  radius: number;
  getPrompt: () => string;
  interact: () => void;
}

export interface InputState {
  forward: number;   // -1..1 (S/Down = -1, W/Up = +1)
  turn: number;      // -1..1 (D/Right = -1, A/Left = +1)
  lookDeltaX: number; // horizontal mouse movement in CSS pixels since the previous frame
  lookDeltaY: number; // vertical mouse movement in CSS pixels since the previous frame
  sprint: boolean;
  handbrake: boolean;
  interactPressed: boolean; // edge-triggered E
  standPressed: boolean;    // edge-triggered Space when seated
  exitPressed: boolean;     // edge-triggered E or F when driving
  cameraTogglePressed: boolean; // edge-triggered C
}

export interface HudSnapshot {
  mode: GameMode;
  heldKey: KeyId | null;
  prompt: string | null;
  notice: string | null;      // e.g. "Need Car Keys from the entryway hook"
  speedKmh: number;
  cameraView: CameraView;
  pointerLocked: boolean;
}

export interface Anchor {
  pos: [number, number, number];
  yaw: number;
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
    openings?: Array<{ offset: number; width: number; height: number }>;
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
- **M0 — Scaffold & Contracts:** Create Vite + TS + Three.js project and lock `src/core/*`.
- **M1 — Parallel Module Build:** Implement `world/`, `player/`, `items/`, `vehicles/`, and `ui/` against `core/types.ts`.
- **M2 — Integration & QA:** Wire `src/main.ts`, build cleanly (`npm run build`), run in browser, and pass the acceptance check below.
- **M3 — Real House Swap (after video):** Replace `src/world/houseLayout.ts` using your house video without rewriting player/key/vehicle logic.
- **M4 — Kudla Expansion (optional later):** Add OpenStreetMap (~1 km Mangaluru roads), real car/bike models from photos, and Kudla props (palms, laterite walls, Mangalore tiles). Visit your friend's house, borrow their car, and drive it around the mapped neighborhood.

### V1 Acceptance Check (Must Pass Before Calling Demo Done)
Run 1 is steps 1–5 in one fresh browser session with no reload. Run 2 is step 6.
1. Start seated facing the glowing computer monitor.
2. Press `E` (or `Space`) → smoothly stand up into third-person walking mode. Verify mouse orbit and camera-relative movement.
3. Walk to the entryway hook → pick **Car Keys** → try Bike first (verify clear "need bike keys" notice) → enter **Car**.
4. Drive around the neighborhood loop, toggle `C` camera view, return home, slow down, press `E`/`F` to exit.
5. Walk back inside, swap to **Bike Keys**, confirm Car key returns to hook, mount **Bike**, ride the loop (verify tighter turns + lean), return home and exit.
6. **Run 2:** reload the page and repeat starting with the **Bike** first to confirm full symmetry.
7. Confirm zero console errors and clean `npm run build`.

---

## 8. Assets Needed From You Later (for M3 / M4)
1. **House walkthrough video:** start at desk, pan slowly, walk to the key hook, walk out the front door to parked vehicles, pause 1–2 seconds at doorways.
2. **Car & bike photos** (front + side) for M4 styling.
3. **Approximate area/location** (optional, for OpenStreetMap road layout in M4).
