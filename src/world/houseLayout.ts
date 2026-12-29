import type { HouseLayoutSpec } from '../core/types';

/**
 * Data-driven placeholder house layout.
 * Replace this file later once the real house walkthrough video is available —
 * player, key hook, vehicle, and HUD code stay untouched.
 *
 * Conventions:
 * - +Y is up, 1 unit = 1 meter
 * - +Z faces out the front door toward the driveway and road
 * - yaw = 0 faces -Z; yaw = Math.PI faces +Z
 */
export const DEFAULT_HOUSE_LAYOUT: HouseLayoutSpec = {
  rooms: [
    {
      id: 'living_study',
      min: [-5.5, -5.5],
      max: [1.4, 2.5],
      floorColor: '#dfd3be',
    },
    {
      id: 'bedroom',
      min: [1.4, -5.5],
      max: [5.5, -0.4],
      floorColor: '#d7cab3',
    },
    {
      id: 'entry_hall',
      min: [1.4, -0.4],
      max: [5.5, 2.5],
      floorColor: '#e4d9c6',
    },
  ],
  walls: [
    {
      id: 'north_wall',
      start: [-5.5, -5.5],
      end: [5.5, -5.5],
      height: 3.1,
      thickness: 0.24,
      color: '#f5efe3',
      openings: [
        { offset: 8.2, width: 2.0, height: 1.25, bottom: 1.0, isWindow: true },
      ],
    },
    {
      id: 'west_wall',
      start: [-5.5, -5.5],
      end: [-5.5, 2.5],
      height: 3.1,
      thickness: 0.24,
      color: '#f5efe3',
      openings: [
        { offset: 4.5, width: 2.2, height: 1.3, bottom: 0.95, isWindow: true },
      ],
    },
    {
      id: 'east_wall',
      start: [5.5, -5.5],
      end: [5.5, 2.5],
      height: 3.1,
      thickness: 0.24,
      color: '#f5efe3',
      openings: [
        { offset: 2.6, width: 1.8, height: 1.25, bottom: 1.0, isWindow: true },
        { offset: 6.0, width: 1.8, height: 1.25, bottom: 1.0, isWindow: true },
      ],
    },
    {
      id: 'south_front_wall',
      start: [-5.5, 2.5],
      end: [5.5, 2.5],
      height: 3.1,
      thickness: 0.26,
      color: '#f2e8d5',
      openings: [
        { offset: 2.2, width: 1.9, height: 1.3, bottom: 0.95, isWindow: true },
        { offset: 5.5, width: 1.9, height: 2.32, bottom: 0, isWindow: false },
        { offset: 8.8, width: 1.9, height: 1.3, bottom: 0.95, isWindow: true },
      ],
    },
    {
      id: 'bedroom_partition_west',
      start: [1.4, -5.5],
      end: [1.4, -0.4],
      height: 3.1,
      thickness: 0.16,
      color: '#efe6d5',
      openings: [
        { offset: 3.7, width: 1.35, height: 2.25, bottom: 0, isWindow: false },
      ],
    },
    {
      id: 'bedroom_partition_south',
      start: [1.4, -0.4],
      end: [5.5, -0.4],
      height: 3.1,
      thickness: 0.16,
      color: '#efe6d5',
    },
  ],
  anchors: {
    computerDesk: { pos: [-3.15, 0.05, -4.65], yaw: 0 },
    chairSeat: { pos: [-3.15, 0.05, -3.65], yaw: 0 },
    keyHook: { pos: [-1.65, 1.38, 2.32], yaw: Math.PI },
    carSpawn: { pos: [-2.65, 0, 8.6], yaw: Math.PI },
    bikeSpawn: { pos: [2.35, 0, 7.6], yaw: Math.PI },
    frontDoorOut: { pos: [0, 0, 3.6], yaw: Math.PI },
  },
  props: [
    // Living area sofa & coffee table
    { id: 'sofa', kind: 'sofa', pos: [-3.85, 0.05, -0.2], size: [1.0, 0.85, 2.5], yaw: Math.PI / 2, color: '#4f6d7a' },
    { id: 'coffee_table', kind: 'table', pos: [-2.15, 0.05, -0.2], size: [0.8, 0.45, 1.35], yaw: 0, color: '#8f6343' },
    { id: 'rug', kind: 'rug', pos: [-2.7, 0.06, -0.2], size: [3.2, 0.02, 2.9], yaw: 0, color: '#c87d55' },
    // Bookshelf / TV console along north wall
    { id: 'bookshelf', kind: 'bookshelf', pos: [0.25, 0.05, -5.1], size: [1.6, 1.85, 0.42], yaw: 0, color: '#7a5438' },
    // Cozy bed & wardrobe in bedroom
    { id: 'bed', kind: 'bed', pos: [3.85, 0.05, -4.1], size: [2.1, 0.65, 2.0], yaw: 0, color: '#6b9080' },
    { id: 'nightstand', kind: 'table', pos: [2.35, 0.05, -4.95], size: [0.55, 0.55, 0.5], yaw: 0, color: '#8c6244' },
    { id: 'wardrobe', kind: 'wardrobe', pos: [4.95, 0.05, -1.6], size: [0.7, 2.1, 1.8], yaw: 0, color: '#6f4e37' },
    // A runner leads through the open lane toward the door and key rack.
    { id: 'entry_runner', kind: 'rug', pos: [-0.1, 0.06, 0.48], size: [0.86, 0.02, 3.15], yaw: 0, color: '#387971' },
    // Entry console below key hook
    { id: 'entry_console', kind: 'table', pos: [-1.65, 0.05, 1.98], size: [1.1, 0.78, 0.42], yaw: 0, color: '#8d6445' },
    // Plants
    { id: 'plant_corner', kind: 'plant', pos: [4.55, 0.05, 1.75], size: [0.55, 1.15, 0.55], yaw: 0, color: '#3f7d4c' },
    { id: 'plant_study', kind: 'plant', pos: [-4.85, 0.05, -4.75], size: [0.5, 1.0, 0.5], yaw: 0, color: '#458552' },
    // Porch bench
    { id: 'porch_bench', kind: 'bench', pos: [2.9, 0.05, 3.2], size: [1.4, 0.48, 0.45], yaw: 0, color: '#9c6644' },
  ],
};
