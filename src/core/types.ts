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
  cameraBlockers: readonly AABBCollider[]; // minY and maxY always set
  indoorRects: readonly FloorRect[];      // rooms[] plus porch canopy
  ceilingY: number;                       // camera stays below this inside indoorRects
  groundHeightAt: (x: number, z: number) => number | null;
}

export interface Interactable {
  id: string;
  kind: string; // V1: 'chair' | 'key_car' | 'key_bike' | 'vehicle_car' | 'vehicle_bike'. Open so M4 (friend's house/car) needs no contract change.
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
  interactPressed: boolean;     // E routed to walking
  standPressed: boolean;        // E or Space routed to seated mode
  exitPressed: boolean;         // E or F routed to driving or riding
  cameraTogglePressed: boolean; // edge-triggered C
  resetPressed: boolean;        // edge-triggered R
  timeCyclePressed: boolean;    // edge-triggered T: next time of day (ignored while paused)
  mutePressed: boolean;         // edge-triggered M: toggle sound (works while paused)
  hornPressed: boolean;         // edge-triggered H routed to driving/riding
  lookDeltaX: number; // CSS pixels from pointer lock or dragging since the last sample
  lookDeltaY: number; // CSS pixels from pointer lock or dragging since the last sample
  pointerLocked: boolean;
  paused: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  heldKey: KeyId | null;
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
