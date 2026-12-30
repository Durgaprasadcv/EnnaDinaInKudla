// Run with `npm run check:weather`. Showers come and go, roofs keep them out, and the sun sets in the west.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Weather, skyDirection } from '../src/world/weather';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, 0.1, 300);
const roof = { minX: -5, maxX: 5, minZ: -5, maxZ: 5, top: 6 };
let seed = 1;
const w = new Weather(scene, [roof], () => (seed = (seed * 16807) % 2147483647) / 2147483647);
assert.ok(w.sheltered(0, 3, 0) && !w.sheltered(0, 7, 0) && !w.sheltered(9, 3, 0));

let showers = 0, wet = 0;
const HOUR = 3600;
for (let t = 0; t < HOUR; t += 0.1) {
  if (w.update(0.1)) showers++;
  assert.ok(w.rain >= 0 && w.rain <= 1);
  if (w.rain > 0.5) wet++;
}
assert.ok(showers >= 6 && showers <= 16, `${showers} showers an hour`);
assert.ok(wet / 36000 > 0.15 && wet / 36000 < 0.45, 'mostly dry');

// In the middle of the house, no drop shows below the roof
w.set(true);
for (let t = 0; t < 10; t += 0.05) w.update(0.05);
camera.position.set(0, 4, 0);
for (let i = 0; i < 60; i++) w.draw(0.05, camera, 12, 0);
const lines = scene.children.find((c) => c instanceof THREE.LineSegments) as THREE.LineSegments;
const p = lines.geometry.getAttribute('position').array;
let outside = 0;
for (let i = 0; i < lines.geometry.drawRange.count * 3; i += 6) {
  if (p[i + 1] === p[i + 4]) continue;
  outside++;
  assert.ok(!w.sheltered(p[i], p[i + 1], p[i + 2]));
}
assert.ok(outside > 100, `${outside} drops outside`);

// Going by a friend's weather
w.set(false);
assert.equal(w.follow(true, 30), true);
assert.equal(w.follow(true, 27), false); // the same shower
for (let t = 0; t < 30; t += 0.1) w.update(0.1);
assert.ok(w.sky.pouring && w.rain === 1);
w.follow(false, 200);
assert.equal(w.sky.pouring, false);

const d = new THREE.Vector3();
assert.ok(skyDirection(6.1, 0, d) && d.x > 0.9 && d.y < 0.1); // up in the east
assert.ok(skyDirection(12.3, 0, d) && d.y > 0.9);
assert.ok(skyDirection(18.4, 0, d) && d.x < -0.9 && d.y < 0.1); // down in the west
assert.ok(!skyDirection(23, 0, d) && d.y > 0);
console.log('weather check ok');
