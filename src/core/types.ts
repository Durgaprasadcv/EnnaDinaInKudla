export type GameMode =
  | 'SEATED_AT_DESK'
  | 'RESTING' // on any seat, bed or swing except the desk chair
  | 'WALKING'
  | 'DRIVING_CAR'
  | 'RIDING_BIKE';

export type VehicleId = 'car' | 'bike' | 'friend' | 'venue'; // Jimny, scooter, the friend's XEV 9S, the other friend's Venue
export type KeyId = VehicleId;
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
  /** Optional footprint [x, z, ...] inside the box (rotated real-map buildings); bodies collide with it instead of the box. */
  poly?: readonly number[];
}

export interface FloorRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Indoor area at one level. The camera clamp applies only while the player is on that level. */
export interface IndoorRect extends FloorRect {
  floorY: number;
  ceilingY: number;
}

/** Walkable rectangle. Flat at `y`, or a ramp along Z from `y` (at minZ) to `yAtMaxZ` (at maxZ). */
export interface WalkSurface extends FloorRect {
  id: string;
  y: number;
  yAtMaxZ?: number;
}

export interface WorldSnapshot {
  anchors: Readonly<HouseLayoutSpec['anchors']>;
  solidColliders: readonly AABBCollider[]; // levels overlap in plan: filter by height with blocksBody()
  cameraBlockers: readonly AABBCollider[]; // minY and maxY always set
  indoorRects: readonly IndoorRect[];
  /**
   * Highest walkable surface no more than CONFIG.world.stepUp above `fromY` (feet height).
   * Omit `fromY` for ground level (vehicles). null = not walkable.
   */
  groundHeightAt: (x: number, z: number, fromY?: number) => number | null;
}

export interface Interactable {
  id: string;
  kind: string; // V1: 'chair' | 'key_car' | 'key_bike' | 'vehicle_car' | 'vehicle_bike'. Open so M4 (friend's house/car) needs no contract change.
  position: Vec3;
  radius: number;
  available?: () => boolean;
  chat?: () => void; // Enter talks to them, when E does something else
  getPrompt: () => string;
  interact: () => void;
}

export interface InputState {
  forward: number;              // -1..1 (S/Down = -1, W/Up = +1)
  turn: number;                 // -1..1 (D/Right = -1, A/Left = +1)
  sprint: boolean;
  handbrake: boolean;
  interactPressed: boolean;     // E routed to walking
  standPressed: boolean;        // E or Space routed to seated mode
  exitPressed: boolean;         // E or F routed to driving or riding
  cameraTogglePressed: boolean; // edge-triggered C
  resetPressed: boolean;        // edge-triggered R
  timeCyclePressed: boolean;    // edge-triggered T: next time of day (ignored while paused)
  mutePressed: boolean;         // edge-triggered M: toggle sound (works while paused)
  jumpPressed: boolean;         // edge-triggered Space routed to walking
  passengerPressed: boolean;    // edge-triggered G: friend in or out while driving; eat or drink while seated
  hornPressed: boolean;         // edge-triggered H routed to driving/riding
  indicatorLeftPressed: boolean;  // edge-triggered Z routed to driving/riding: left indicator on/off
  indicatorRightPressed: boolean; // edge-triggered X routed to driving/riding: right indicator on/off
  lookDeltaX: number; // CSS pixels from pointer lock or dragging since the last sample
  lookDeltaY: number; // CSS pixels from pointer lock or dragging since the last sample
  pointerLocked: boolean;
  paused: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  heldKeys: readonly KeyId[]; // in pickup order
  prompt: string | null;
  notice: string | null;
  speedKmh: number;
  cameraView: CameraView;
  pointerLocked: boolean;
  paused: boolean;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  carPos: Vec3;
  bikePos: Vec3;
  friendCarPos: Vec3;
  activity: string | null; // overrides the mode badge, e.g. 'Watching TV' or 'Driving XEV 9S'
  keyLocation: 'desk' | 'hook'; // where unheld keys live, for HUD copy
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

/** Somewhere to sit or lie down. The eye rests eyeHeight above seat.pos; seat.yaw and pitch are the first look. */
export interface SeatSpec {
  id: string;
  kind: 'tv' | 'chair' | 'swing' | 'bed' | 'beach';
  seat: Anchor;
  stand: Anchor; // where the player gets up
  eyeHeight: number;
  pitch: number;
}

export interface HouseLayoutSpec {
  seats: SeatSpec[];
  floorY: number;        // floor of rooms[] and base of walls[]
  ceilingHeight: number; // above floorY
  surfaces: WalkSurface[]; // everything walkable above ground level
  /**
   * Box volumes outside the walls. mass = blocks bodies and camera; rail = blocks bodies only;
   * slab = blocks the camera only (floors seen from below, canopies).
   */
  blocks: Array<{
    id: string;
    kind: 'mass' | 'rail' | 'slab';
    min: [number, number, number];
    max: [number, number, number];
    color?: string;
  }>;
  /** Guide waypoints from the desk to the courtyard, in walking order. pos.y is the floor there. */
  route: Array<{ id: string; pos: [number, number, number]; objective: string }>;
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
    standSpot: Anchor; // where the player stands after leaving the chair
    keyCar: Anchor;    // fob resting points on the desk
    keyBike: Anchor;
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
