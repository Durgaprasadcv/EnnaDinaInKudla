// Run: npm run check:footprint   Camera and sight rays against a rotated real-map building, made-up shapes only.
import assert from 'node:assert/strict';
import { rayIntoFootprint } from '../src/player/collision';

// A square turned 45 degrees: corners (10,0) (15,5) (10,10) (5,5), standing from 0 to 6 m
const box = { id: 'b', minX: 5, maxX: 15, minZ: 0, maxZ: 10, minY: 0, maxY: 6, poly: [10, 0, 15, 5, 10, 10, 5, 5] };
const east = { x: 1, y: 0, z: 0 };
const near = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-6, `${a} != ${b}`);

near(rayIntoFootprint({ x: 0, y: 2, z: 5 }, east, box), 5);   // straight at the west corner
near(rayIntoFootprint({ x: 0, y: 2, z: 1 }, east, box), 9);   // the straight box would stop it at x = 5; the wall is at x = 9
assert.equal(rayIntoFootprint({ x: 0, y: 8, z: 5 }, east, box), null); // passes over the roof
near(rayIntoFootprint({ x: 10, y: 9, z: 5 }, { x: 0, y: -1, z: 0 }, box), 3); // straight down onto the roof
near(rayIntoFootprint({ x: 6, y: 2, z: 0 }, { x: 0, y: 0, z: 1 }, box), 4);   // from the straight box's empty corner
assert.equal(rayIntoFootprint({ x: 10, y: 2, z: 5 }, east, box), 0);  // starts inside
assert.equal(rayIntoFootprint({ x: 20, y: 2, z: 5 }, east, box), null); // heading away
console.log('footprint check ok');
