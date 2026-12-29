import type { Anchor, HouseLayoutSpec } from '../core/types';

/**
 * First blockout of the first-floor flat, terrace, outside stair and parking.
 * Room order and connections are deliberate; every dimension is a provisional estimate.
 *
 * Conventions: +Y up, metres, +Z toward the courtyard and road, yaw 0 faces -Z.
 * Upper floor is UP metres above the courtyard (y = 0).
 */
const UP = 3;
const TOP = UP + 2.9;
const STAIR_TOP_Z = 1.2;
const STAIR_FOOT_Z = 6.2;
const stairY = (z: number): number => UP * (1 - (z - STAIR_TOP_Z) / (STAIR_FOOT_Z - STAIR_TOP_Z));

const WEST = Math.PI / 2;
const EAST = -Math.PI / 2;
const SOUTH = Math.PI; // toward the courtyard
const at = (x: number, z: number, yaw: number): Anchor => ({ pos: [x, UP, z], yaw });
const street = (x: number, z: number, yaw: number): Anchor => ({ pos: [x, 0, z], yaw });

const YELLOW = '#e3a51c';
const MAROON = '#7d2038';

export const DEFAULT_HOUSE_LAYOUT: HouseLayoutSpec = {
  floorY: UP,
  ceilingHeight: 2.9,
  rooms: [
    { id: 'desk_bedroom', min: [2.4, -12.6], max: [6.6, -8.4], floorColor: '#e9e4d8' },
    { id: 'corridor', min: [2.4, -8.4], max: [7.6, -7], floorColor: '#e4ded0' },
    { id: 'terrace_bedroom', min: [2.4, -7], max: [7.6, -3], floorColor: '#e9e4d8' },
    { id: 'living', min: [7.6, -12.6], max: [12.6, -6.4], floorColor: '#ece8de' },
    { id: 'kitchen', min: [7.6, -6.4], max: [12.6, -3], floorColor: '#b9bcc0' },
  ],
  surfaces: [
    { id: 'flat', minX: 2.4, maxX: 12.6, minZ: -12.6, maxZ: -3, y: UP },
    { id: 'terrace', minX: 0, maxX: 9, minZ: -3, maxZ: 6, y: UP },
    { id: 'carport_top', minX: 0.2, maxX: 8.4, minZ: 6, maxZ: 11.7, y: 2.72 }, // reached only by jumping the terrace rail
    { id: 'landing', minX: -4, maxX: 0, minZ: -3, maxZ: 0, y: UP },
    { id: 'stair_top', minX: -1.5, maxX: 0, minZ: 0, maxZ: STAIR_TOP_Z, y: UP },
    { id: 'stair_flight', minX: -1.5, maxX: 0, minZ: STAIR_TOP_Z, maxZ: STAIR_FOOT_Z, y: UP, yAtMaxZ: 0 },
  ],
  walls: [
    {
      id: 'north', start: [2.4, -12.6], end: [7.1, -12.6], height: 2.9, thickness: 0.24,
      openings: [{ offset: 2.4, width: 1.8, height: 1.4, bottom: 0.9, isWindow: true }],
    },
    {
      id: 'north_living', start: [7.1, -12.6], end: [12.6, -12.6], height: 2.9, thickness: 0.24,
      openings: [{ offset: 3.0, width: 2.0, height: 1.3, bottom: 0.95, isWindow: true }],
    },
    // One wall, split per room for its colours
    { id: 'west', start: [2.4, -12.6], end: [2.4, -8.4], height: 2.9, thickness: 0.24, color: '#e9a9bd' },
    { id: 'west_corridor', start: [2.4, -8.4], end: [2.4, -7], height: 2.9, thickness: 0.24, color: MAROON },
    { id: 'west_terrace', start: [2.4, -7], end: [2.4, -3], height: 2.9, thickness: 0.24, color: '#f3efe6' },
    {
      id: 'east', start: [12.6, -12.6], end: [12.6, -3], height: 2.9, thickness: 0.24, color: '#f3efe6',
      openings: [{ offset: 3.4, width: 2.0, height: 1.3, bottom: 0.95, isWindow: true }],
    },
    {
      id: 'terrace_facade', start: [2.4, -3], end: [12.6, -3], height: 2.9, thickness: 0.24, color: YELLOW,
      openings: [
        { offset: 2.0, width: 1.8, height: 2.3 }, // sliding door
        { offset: 8.4, width: 1.6, height: 1.2, bottom: 1.0, isWindow: true },
      ],
    },
    {
      id: 'desk_bedroom_south', start: [2.4, -8.4], end: [7.6, -8.4], height: 2.9, thickness: 0.16, color: MAROON,
      openings: [{ offset: 3.0, width: 1.1, height: 2.2 }],
    },
    { id: 'desk_bedroom_east', start: [6.6, -12.6], end: [6.6, -8.4], height: 2.9, thickness: 0.16, color: '#f3efe6' },
    {
      id: 'terrace_bedroom_north', start: [2.4, -7], end: [7.6, -7], height: 2.9, thickness: 0.16, color: MAROON,
      openings: [{ offset: 2.0, width: 1.1, height: 2.2 }],
    },
    { id: 'terrace_bedroom_east', start: [7.6, -7], end: [7.6, -3], height: 2.9, thickness: 0.16, color: '#f3efe6' },
    { id: 'living_west', start: [7.6, -12.6], end: [7.6, -8.4], height: 2.9, thickness: 0.16, color: '#6b4630' },
    {
      id: 'kitchen_north', start: [7.6, -6.4], end: [12.6, -6.4], height: 2.9, thickness: 0.16, color: '#f3efe6',
      openings: [{ offset: 2.5, width: 1.6, height: 2.3 }],
    },
  ],
  blocks: [
    // Ground-floor home (closed) and the wing that carries the terrace
    { id: 'ground_main', kind: 'mass', min: [-6.5, 0, -12.7], max: [12.72, 2.9, -3], color: YELLOW },
    { id: 'ground_wing', kind: 'mass', min: [0, 0, -3], max: [9, 2.9, 6], color: YELLOW },
    // Upper rooms outside this pass
    { id: 'upper_west', kind: 'mass', min: [-6.5, 2.9, -12.7], max: [2.28, TOP, -3], color: YELLOW },
    { id: 'landing_slab', kind: 'slab', min: [-4, 2.8, -3], max: [0, 2.98, 0] },
    { id: 'stair_top_slab', kind: 'slab', min: [-1.5, 2.8, 0], max: [0, 2.98, STAIR_TOP_Z] },
    // Solid under the flight, so nobody walks in below it. Each top sits at the flight's lowest point over the box.
    ...[2.2, 3.2, 4.2, 5.2].map((z) => ({
      id: `stair_under_${z}`,
      kind: 'mass' as const,
      min: [-1.5, 0, z - 1] as [number, number, number],
      max: [0, stairY(z), z] as [number, number, number],
    })),
    // Edges. The terrace gate is the gap at x = 0 between z = -2.7 and z = -1.1.
    { id: 'gate_stub', kind: 'rail', min: [-0.06, UP, -3], max: [0.06, UP + 1.05, -2.7] },
    { id: 'terrace_west', kind: 'rail', min: [-0.06, UP, -1.1], max: [0.06, UP + 1.05, 6] },
    { id: 'terrace_south', kind: 'rail', min: [0, UP, 5.94], max: [9, UP + 1.05, 6.06] },
    { id: 'terrace_east', kind: 'rail', min: [8.94, UP, -3], max: [9.06, UP + 1.05, 6] },
    { id: 'landing_west', kind: 'rail', min: [-4.06, UP, -3], max: [-3.94, UP + 1.05, 0] },
    { id: 'landing_south', kind: 'rail', min: [-4, UP, -0.06], max: [-1.5, UP + 1.05, 0.06] },
    { id: 'stair_top_west', kind: 'rail', min: [-1.56, UP, 0], max: [-1.44, UP + 1.05, STAIR_TOP_Z] },
    // The flight's rail slopes, so it is made of short pieces: solid from the ground, jumpable from the stair
    ...Array.from({ length: 20 }, (_, i) => {
      const z = STAIR_TOP_Z + (i * (STAIR_FOOT_Z - STAIR_TOP_Z)) / 20;
      return {
        id: `stair_flight_west_${i}`,
        kind: 'rail' as const,
        min: [-1.56, 0, z] as [number, number, number],
        max: [-1.44, stairY(z) + 0.9, z + (STAIR_FOOT_Z - STAIR_TOP_Z) / 20] as [number, number, number],
      };
    }),
    // Carport against the wing's south wall, open toward the courtyard (-X)
    { id: 'carport_roof', kind: 'slab', min: [0.2, 2.6, 6], max: [8.4, 2.72, 11.7], color: '#8f979c' },
    { id: 'carport_pillar_w', kind: 'mass', min: [0.35, 0, 11.25], max: [0.65, 2.6, 11.55], color: YELLOW },
    { id: 'carport_pillar_e', kind: 'mass', min: [7.95, 0, 11.25], max: [8.25, 2.6, 11.55], color: YELLOW },
  ],
  anchors: {
    computerDesk: { pos: [2.93, UP, -10.4], yaw: Math.PI / 2 }, // 2.4 m along Z, 0.8 m deep
    chairSeat: { pos: [3.9, UP, -10.6], yaw: Math.PI / 2 },
    standSpot: { pos: [4.6, UP, -9.75], yaw: Math.PI / 2 },
    keyCar: { pos: [3.17, UP + 0.79, -10.05], yaw: Math.PI / 2 },
    keyBike: { pos: [3.17, UP + 0.79, -9.45], yaw: Math.PI / 2 },
    carSpawn: { pos: [-4.7, 0, 1.9], yaw: 0 },             // nose-in beside the stair
    bikeSpawn: { pos: [3.2, 0, 8.8], yaw: -Math.PI / 2 },  // nose-in under the carport
    frontDoorOut: { pos: [-0.75, 0, 7.2], yaw: Math.PI },  // foot of the stair; HOME on the minimap
  },
  route: [
    { id: 'bedroom_door', pos: [5.4, UP, -8.4], objective: 'Go out of the bedroom door' },
    { id: 'terrace_bedroom_door', pos: [4.4, UP, -7], objective: 'Cross the corridor to the terrace-side bedroom' },
    { id: 'sliding_door', pos: [4.4, UP, -3], objective: 'Go through the sliding door to the terrace' },
    { id: 'terrace_gate', pos: [0, UP, -1.9], objective: 'Cross the terrace to the gate by the yellow wall' },
    { id: 'stair_top', pos: [-0.75, UP, 0.6], objective: 'Head down the terrace stairs to the courtyard' },
    { id: 'stair_foot', pos: [-0.75, 0, 6.6], objective: 'Head down the terrace stairs to the courtyard' },
  ],
  // Furniture and dressing. pos.y is the floor it stands on. All of it blocks bodies except rugs.
  seats: [
    { id: 'sofa', kind: 'tv', seat: at(11.9, -10.5, WEST), stand: at(11.05, -10.5, WEST), eyeHeight: 1.18, pitch: 0.05 },
    { id: 'desk_bed', kind: 'bed', seat: at(5.75, -12, SOUTH), stand: at(4.6, -10.9, SOUTH), eyeHeight: 0.8, pitch: 0.75 },
    { id: 'terrace_bed', kind: 'bed', seat: at(7, -5.2, WEST), stand: at(5, -5.2, SOUTH), eyeHeight: 0.8, pitch: 0.75 },
    { id: 'terrace_chair_1', kind: 'chair', seat: at(8.3, 0.2, WEST), stand: at(7.5, 0.2, WEST), eyeHeight: 1.18, pitch: 0 },
    { id: 'terrace_chair_2', kind: 'chair', seat: at(8.3, 2.4, WEST), stand: at(7.5, 2.4, WEST), eyeHeight: 1.18, pitch: 0 },
    { id: 'landing_chair_1', kind: 'chair', seat: at(-3.5, -0.5, EAST), stand: at(-2.7, -0.5, EAST), eyeHeight: 1.18, pitch: 0 },
    { id: 'landing_chair_2', kind: 'chair', seat: at(-3.5, -1.3, EAST), stand: at(-2.7, -1.3, EAST), eyeHeight: 1.18, pitch: 0 },
    { id: 'swing', kind: 'swing', seat: at(4.4, 2.6, SOUTH), stand: at(4.4, 3.6, SOUTH), eyeHeight: 1.45, pitch: 0 },
    // Benches around the loop, at ground level
    { id: 'tea_bench', kind: 'chair', seat: street(16.3, 26.6, 0), stand: street(16.3, 25.7, 0), eyeHeight: 1.18, pitch: 0 },
    { id: 'oota_bench', kind: 'chair', seat: street(-19.3, 26.6, 0), stand: street(-19.3, 25.7, 0), eyeHeight: 1.18, pitch: 0 },
    { id: 'bus_bench', kind: 'chair', seat: street(24, -34.95, SOUTH), stand: street(24, -33.6, SOUTH), eyeHeight: 1.18, pitch: 0 },
  ],
  props: [
    // Desk bedroom
    { id: 'desk_bed', kind: 'bed', pos: [5.75, UP, -11.5], size: [1.5, 0.6, 1.9], color: '#6f8fbd' },
    { id: 'desk_shelf', kind: 'shelf', pos: [2.7, UP, -8.85], size: [0.6, 2.1, 0.34], yaw: Math.PI / 2 },
    // Corridor and terrace-side bedroom
    { id: 'corridor_mat', kind: 'rug', pos: [3.1, UP, -7.7], size: [0.5, 0.015, 0.8], color: '#8c8f94' },
    { id: 'terrace_bed', kind: 'bed', pos: [6.45, UP, -5.2], size: [1.7, 0.95, 2], yaw: -Math.PI / 2, color: '#27395c' },
    { id: 'wardrobe', kind: 'box', pos: [2.8, UP, -6.2], size: [0.5, 2.1, 1.1], color: '#6b4630' },
    { id: 'side_table', kind: 'box', pos: [2.75, UP, -4.4], size: [0.4, 0.75, 0.8], color: '#d9b77e' },
    // Living room and kitchen (optional branches)
    { id: 'tv_console', kind: 'box', pos: [7.92, UP, -10.5], size: [0.4, 0.45, 1.9], color: '#d3b07c' },
    { id: 'sofa', kind: 'sofa', pos: [12, UP, -10.5], size: [2.1, 0.82, 0.9], yaw: Math.PI / 2, color: '#8b9097' }, // faces the TV
    { id: 'counter_south', kind: 'box', pos: [10.6, UP, -3.42], size: [3.7, 0.88, 0.58], color: '#a9d9c2' },
    { id: 'counter_east', kind: 'box', pos: [12.17, UP, -4.85], size: [0.58, 0.88, 2.2], color: '#a9d9c2' },
    { id: 'fridge', kind: 'box', pos: [8.1, UP, -5.9], size: [0.65, 1.7, 0.65], color: '#c3c8cc' },
    // Terrace: keep z -2.7 to -1.1 clear between the sliding door and the gate
    { id: 'terrace_cabinet', kind: 'box', pos: [7.7, UP, -2.5], size: [1.4, 0.9, 0.5], color: '#e6e1cf' },
    { id: 'terrace_chair_1', kind: 'chair', pos: [8.3, UP, 0.2], size: [0.5, 0.9, 0.5], yaw: Math.PI / 2, color: '#c4202c' },
    { id: 'terrace_chair_2', kind: 'chair', pos: [8.3, UP, 2.4], size: [0.5, 0.9, 0.5], yaw: Math.PI / 2, color: '#c4202c' },
    { id: 'swing', kind: 'swing', pos: [4.4, UP, 2.6], size: [0.9, 0.95, 0.9], yaw: Math.PI, color: '#e9e1cf' },
    { id: 'terrace_plant_1', kind: 'plant', pos: [1, UP, 5.4], size: [0.5, 0.9, 0.5], color: '#4c8a4a' },
    { id: 'terrace_plant_2', kind: 'plant', pos: [2, UP, 5.4], size: [0.45, 0.9, 0.45], color: '#5f9d4f' },
    { id: 'terrace_plant_3', kind: 'plant', pos: [6.8, UP, 5.4], size: [0.5, 0.9, 0.5], color: '#4c8a4a' },
    // Landing: clutter stays at the far end
    { id: 'landing_chair_1', kind: 'chair', pos: [-3.5, UP, -0.5], size: [0.5, 0.9, 0.5], yaw: -Math.PI / 2, color: '#c4202c' },
    { id: 'landing_chair_2', kind: 'chair', pos: [-3.5, UP, -1.3], size: [0.5, 0.9, 0.5], yaw: -Math.PI / 2, color: '#c4202c' },
    { id: 'landing_boxes', kind: 'box', pos: [-3.45, UP, -2.4], size: [0.8, 0.8, 0.8], color: '#b99263' },
    // Back of the carport, beyond the scooter
    { id: 'carport_tarp', kind: 'box', pos: [7.5, 0, 7.6], size: [1.2, 0.7, 1.8], color: '#2b5f9e' },
    { id: 'carport_bricks', kind: 'box', pos: [7.4, 0, 10.2], size: [1, 0.8, 0.8], color: '#8f3f34' },
  ],
};
