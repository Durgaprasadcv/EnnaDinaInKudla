# EnnaDinaInKudla — Playable House-to-Drive Demo (Concept & Multi-Agent Plan)

> **Status:** Draft for review & finalization. No app code has been written yet.
> Share this file with all collaborators/agents, finalize the open decisions at the bottom, and then we'll scaffold the project and start parallel multi-agent coding.

---

## 1. V1 Playable Demo Scope

**Core loop (end-to-end playable in one seamless scene):**
1. **Start at Computer** — First-person seated view facing a desk and monitor inside a basic placeholder house.
2. **Get Up** — Interact (`E` or `Space`) to smoothly rise from the chair into free-roam walking mode.
3. **Pick Keys** — Choose either the **Car Keys** or **Bike Keys** (placed on the desk or a key table near the door). You can return and swap keys at any time.
4. **Exit & Drive/Ride** — Walk outside to the driveway/garage. Interacting with the vehicle matching your held key enters driving/riding mode around a starter Kudla-inspired neighborhood road loop.
5. **Exit Vehicle** — Press `E` / `F` when slowed down to step out beside the vehicle and walk back inside or switch vehicles.

**Explicit V1 Non-Goals (keep it shippable first):**
- No traffic AI, pedestrians, or complex interior physics
- No final art/textures yet (clean low-poly placeholder geometry with good lighting & clear silhouettes)
- No real house reconstruction yet (layout is swap-ready for the upcoming video)

---

## 2. State Machine

```mermaid
stateDiagram-v2
    [*] --> SEATED_AT_DESK
    SEATED_AT_DESK --> WALKING: E / Space (Stand up)
    WALKING --> SEATED_AT_DESK: E near chair (Sit down)
    WALKING --> WALKING: E on key (Pick / swap Car or Bike key)
    WALKING --> DRIVING_CAR: E near Car (holding Car key)
    WALKING --> RIDING_BIKE: E near Bike (holding Bike key)
    DRIVING_CAR --> WALKING: E / F (Exit Car)
    RIDING_BIKE --> WALKING: E / F (Exit Bike)
```

---

## 3. Recommended Tech Stack

**Recommended: Vite + TypeScript + Three.js**

| Option | Pros | Trade-offs |
| --- | --- | --- |
| **Vite + TypeScript + Three.js** *(Recommended)* | Zero heavy install, instant browser preview, clean ES modules for multi-agent work, full control over camera & arcade vehicle feel | Manual collision/physics helpers (simple AABB + arcade vehicle model is plenty for V1) |
| **React Three Fiber + Zustand** | Easy HUD overlays & React state wiring | Slightly more boilerplate for tight frame loops |
| **Godot 4 / Unity** | Built-in editors, physics, asset pipelines | Harder for multiple text/code agents to merge scene files cleanly; requires local engine install |

---

## 4. Multi-Agent Coding Architecture

To let multiple agents work simultaneously **without merge conflicts**, every module owns its own folder and communicates only through shared interfaces locked in `src/core/`.

```text
D:\git\EnnaDinaInKudla\
├── antigravity_plan.md         # This shared blueprint
├── index.html
├── package.json
├── src/
│   ├── main.ts                 # Bootstrap & scene wiring (Integration Agent)
│   ├── core/                   # LOCKED FIRST — shared contracts & loop
│   │   ├── types.ts            # GameMode, KeyId, Interactable, AABBCollider
│   │   ├── events.ts           # Typed event bus / shared state store
│   │   ├── input.ts            # Keyboard + pointer lock manager
│   │   └── config.ts           # Tunable speeds, camera offsets, world constants
│   ├── world/                  # House, driveway, yard, starter road loop
│   │   ├── houseLayout.ts      # Data-driven layout spec (swappable from video!)
│   │   ├── buildHouse.ts       # Renders walls, doors, desk, chair, key table
│   │   └── buildNeighborhood.ts# Driveway, road loop, ground, simple props, sky
│   ├── player/                 # First-person controller & transitions
│   │   ├── playerController.ts # Seated↔Standing transition, WASD, mouse look
│   │   ├── collision.ts        # Circle-vs-AABB wall/prop sliding collision
│   │   └── interaction.ts      # Raycast target detection & E-key dispatch
│   ├── items/                  # Car & Bike key logic
│   │   └── keysManager.ts      # Key meshes, highlight, pickup, swap, held state
│   ├── vehicles/               # Arcade driving & riding feel
│   │   ├── vehicleBase.ts      # Shared spawn, enter/exit, collision checks
│   │   ├── carController.ts    # 4-wheel arcade handling, wider turns, chase cam
│   │   └── bikeController.ts   # Nimble handling, lean angle, tighter turns
│   └── ui/                     # Minimal HUD overlay
│       ├── hud.ts              # Crosshair, prompt pill, held key, speedometer
│       └── styles.css
```

### Agent Ownership Table

| Agent Role | Owns | Depends On |
| --- | --- | --- |
| **Core & Integration** | `src/core/*`, `src/main.ts` | None (creates contracts first) |
| **World Builder** | `src/world/*` | `core/types.ts` |
| **Player & Controls** | `src/player/*` | `core/types.ts`, `core/input.ts` |
| **Items & Vehicles** | `src/items/*`, `src/vehicles/*` | `core/types.ts`, `core/input.ts` |
| **UI / HUD & Polish** | `src/ui/*` | `core/events.ts` |

**Conflict-Avoidance Rules:**
- Only the **Core & Integration** agent edits `src/core/types.ts` and `src/main.ts` (after initial contracts are agreed).
- Every agent exports a clean factory/controller class implementing the shared interface.
- If agents edit concurrently, work on separate branches/worktrees or strictly non-overlapping folders.

---

## 5. Swap-Ready House Strategy (For Your Future Video)

The basic placeholder house is generated **entirely from a single data structure** (`src/world/houseLayout.ts`), not hardcoded inside gameplay code:

```ts
export interface HouseLayoutSpec {
  rooms: Array<{ id: string; min: [number, number]; max: [number, number]; floorColor: string }>;
  walls: Array<{ start: [number, number]; end: [number, number]; height: number; thickness: number; openings?: Doorway[] }>;
  anchors: {
    computerDesk: { pos: [number, number, number]; yaw: number };
    chairSeat: { pos: [number, number, number]; yaw: number };
    keyTable: { pos: [number, number, number]; yaw: number };
    carSpawn: { pos: [number, number, number]; yaw: number };
    bikeSpawn: { pos: [number, number, number]; yaw: number };
    frontDoorOut: { pos: [number, number, number]; yaw: number };
  };
  props: Array<{ kind: string; pos: [number, number, number]; size: [number, number, number]; yaw?: number; color?: string }>;
}
```

When you share your house video later, we only need to update `src/world/houseLayout.ts` (and optionally add custom props/textures in `buildHouse.ts`). Walking, keys, vehicle entry, and HUD keep working untouched.

**Quick tip for recording your house video later:** start at your computer desk, pan slowly across the room, walk the real path to where you keep keys, walk through the main door to where the car/bike are parked, and pause 1–2 seconds at doorways so room connections and approximate scale are easy to map.

---

## 6. Controls & Vehicle Feel Spec

### Controls
| Mode | Action | Input |
| --- | --- | --- |
| **Desk** | Look around slightly / Stand up | Mouse / `E` or `Space` |
| **Walking** | Move / Look / Sprint / Interact | `WASD` / Mouse (pointer lock) / `Shift` / `E` |
| **Driving / Riding** | Accelerate / Brake & Reverse / Steer | `W` or `↑` / `S` or `↓` / `A` `D` or `←` `→` |
| **Driving / Riding** | Handbrake / Toggle camera / Exit | `Space` / `C` / `E` or `F` |

### Car vs. Bike Differentiation
| Trait | Car | Bike |
| --- | --- | --- |
| Acceleration | Smooth & steady | Punchy & quick |
| Top Speed | High cruising speed | Nimble, brisk top speed |
| Steering | Wider turning radius | Tight turning + visual lean angle |
| Camera | Slightly farther chase cam (optional hood cam) | Closer chase cam with subtle tilt |
| Feedback | Body pitch/roll on brake & turn | Lean-in on steer |

---

## 7. Milestones

1. **M0 — Finalize Concept & Contracts:** Agree on stack, camera, scope, and lock `src/core/types.ts`.
2. **M1 — Parallel Module Build:** Build basic house/loop, player controller, key pickup/swap, car/bike controllers, and HUD concurrently.
3. **M2 — Integration & Playtest:** Wire everything in `main.ts`, verify full loop (desk → stand → key → car/bike → drive → exit → swap) in browser.
4. **M3 — Real House Swap:** Replace `houseLayout.ts` once your house video is shared.

---

## 8. Open Decisions to Finalize

1. **Tech Stack:** Vite + TypeScript + Three.js, React Three Fiber, or a game engine (Godot/Unity)?
2. **Key Placement:** Both keys on the **computer desk** or on a **key table/hook near the front door**?
3. **Driving Camera:** Third-person chase camera by default (with `C` to toggle first-person), or first-person only?
4. **Visual Style:** Clean sunlit low-poly stylized, or darker/moodier/textured?
5. **Kudla Flavor (optional for V1 or V2):** Coconut palms, laterite compound wall, red-tiled roof, coastal road hints?
