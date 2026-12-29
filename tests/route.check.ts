// Run with `npm run check:route` (bundled by the esbuild that ships with Vite).
// Walks the layout's route both ways through the real collision and floor code.
import * as THREE from 'three';
import { CONFIG } from '../src/core/config';
import type { InputState, Vec3 } from '../src/core/types';
import { DEFAULT_HOUSE_LAYOUT as L } from '../src/world/houseLayout';
import { buildWorld } from '../src/world/buildWorld';
import { blocksBody, isCircleBlocked, stepOnFoot } from '../src/player/collision';
import { PlayerController, type Seat } from '../src/player/playerController';
import { nextWaypoint } from '../src/player/routeGuide';

// Only textures need a DOM; a stub canvas lets the real world build in Node.
const ctx: unknown = new Proxy(() => ctx, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true });
Object.assign(globalThis, { document: { createElement: () => ({ getContext: () => ctx, style: {} }) } });
const { snapshot: world } = buildWorld(L);
const ground = world.groundHeightAt;
const boxes = world.solidColliders;

function walk(
  from: readonly number[], to: readonly number[], name: string,
  speed: number = CONFIG.player.walkSpeed, dt = 1 / 60, seen?: (p: Vec3) => void
): number[] {
  const p = { x: from[0], y: from[1], z: from[2] };
  for (let i = 0; i < 2000; i++) {
    const d = Math.hypot(to[0] - p.x, to[2] - p.z);
    if (d < 0.1) {
      if (Math.abs(p.y - to[1]) > 0.4) throw new Error(`${name}: arrived at y=${p.y.toFixed(2)}, expected ${to[1]}`);
      return [p.x, p.y, p.z];
    }
    const step = Math.min(d, speed * dt);
    const y0 = p.y;
    stepOnFoot(p, ((to[0] - p.x) / d) * step, ((to[2] - p.z) / d) * step, dt, boxes, ground);
    const y = ground(p.x, p.z, p.y);
    if (y === null) throw new Error(`${name}: left the walkable area`);
    if (Math.abs(y - p.y) > 0.02) throw new Error(`${name}: feet ${(p.y - y).toFixed(2)} off the floor at ${p.x.toFixed(2)},${p.z.toFixed(2)}`);
    if (Math.abs(p.y - y0) > step) throw new Error(`${name}: height jump ${y0.toFixed(2)} -> ${p.y.toFixed(2)}`);
    seen?.(p);
  }
  throw new Error(`${name}: stuck at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`);
}

const car = L.anchors.carSpawn.pos, bike = L.anchors.bikeSpawn.pos;
const foot = L.route[L.route.length - 1].pos;
const roundRail = [car[0] + 1.8, 0, foot[2] + 0.6];
const down = [L.anchors.standSpot.pos, ...L.route.map((r) => r.pos)];
const path: number[][] = [...down, roundRail, [car[0] + 1.8, 0, car[2]], roundRail, foot, [bike[0], 0, bike[2]], ...[...down].reverse()];
// Normal walk, then a sprint at the longest frame the game allows.
for (const [speed, dt] of [[CONFIG.player.walkSpeed, 1 / 60], [CONFIG.player.sprintSpeed, 0.05]]) {
  let at = path[0];
  for (const to of path.slice(1)) at = walk(at, to, `to ${to.map((n) => n.toFixed(1))}`, speed, dt);
}

// Overlap: under the landing stays on the ground; on the landing stays up; nobody walks in under the flight.
const eq = (a: unknown, b: unknown, m: string): void => { if (a !== b) throw new Error(`${m}: ${a} !== ${b}`); };
eq(ground(-2, -1.5, 0), 0, 'under landing');
eq(ground(-2, -1.5, 3), 3, 'on landing');
let blocked = false;
try { walk([-0.75, 0, 0.6], [-0.75, 0, 7], 'under flight'); } catch { blocked = true; }
eq(blocked, true, 'under-flight blocked');

// Guide: every waypoint in order, both ways, no regressing; holds after a wander and resumes mid-route.
const upPts = down.slice(1).reverse();
const guideOrder = (pts: typeof down, legs: readonly (readonly number[])[]): string => {
  const order: number[] = [];
  let step: number | null = null;
  let p = legs[0];
  for (const to of legs) {
    p = walk(p, to, 'guide', undefined, undefined, (q) => {
      step = nextWaypoint(pts, q, step);
      if (order[order.length - 1] !== step) order.push(step);
    });
  }
  return order.join();
};
eq(guideOrder(down, down), '1,2,3,4,5,6,7', 'guide down');
eq(guideOrder(upPts, [[bike[0], 0, bike[2]], ...upPts, down[0]]), '0,1,2,3,4,5,6', 'guide up');
eq(nextWaypoint(down, { x: 5.4, y: 3, z: -9.2 }, 2), 2, 'guide holds after a small wander');
eq(nextWaypoint(down, { x: 4.4, y: 3, z: -5 }, null), 3, 'guide resumes mid-route');
eq(nextWaypoint(down, { x: 8, y: 3, z: -12.2 }, 2), 2, 'guide holds in the living room');
eq(nextWaypoint(down, { x: -2, y: 0, z: -1.5 }, null), down.length, 'under the landing is downstairs');
eq(nextWaypoint(upPts, { x: -2, y: 0, z: -1.5 }, null), 0, 'under the landing leads to the stair foot');

// Follow camera: everywhere a walker can stand, at every yaw and several pitches, the lens keeps clear of
// every blocker and nothing solid lies on its path from the player's head, over the shoulder, to the lens.
const LENS = 0.17; // reach of the near plane's corners on a wide window
const desk: Seat = { seat: L.anchors.chairSeat, stand: L.anchors.standSpot, eyeHeight: CONFIG.player.eyeHeightSeated, pitch: -0.05, standTurn: 0.45 };
const camera = new THREE.PerspectiveCamera(65, 2.2, 0.08, 300);
const player = new PlayerController(desk);
const still = { forward: 0, turn: 0, lookDeltaX: 0, lookDeltaY: 0 } as InputState;
const faults = new Map<string, { n: number; first: string }>();
let views = 0;
const boxOf = (b: (typeof boxes)[number], pad: number): THREE.Box3 =>
  new THREE.Box3(new THREE.Vector3(b.minX, b.minY, b.minZ), new THREE.Vector3(b.maxX, b.maxY, b.maxZ)).expandByScalar(pad);
const lensBoxes = world.cameraBlockers.map((b) => ({ id: b.id, solid: boxOf(b, 0), padded: boxOf(b, LENS) }));
const crosses = (box: THREE.Box3, a: THREE.Vector3, b: THREE.Vector3): boolean => {
  const dir = b.clone().sub(a);
  const len = dir.length();
  if (len < 1e-6) return box.containsPoint(a);
  const hit = new THREE.Ray(a, dir.divideScalar(len)).intersectBox(box, new THREE.Vector3());
  return hit !== null && (box.containsPoint(a) || hit.distanceTo(a) < len);
};
const inspect = (what: string): void => {
  views++;
  const head = player.position.clone().setY(player.position.y + CONFIG.player.followPivotHeight);
  for (const { id, solid, padded } of lensBoxes) {
    const fault = solid.containsPoint(camera.position) ? 'inside' : crosses(solid, head, player['focus']) || crosses(solid, player['focus'], camera.position) ? 'behind'
      : padded.containsPoint(camera.position) ? 'lens in' : null;
    if (!fault) continue;
    const at = [...player.position.toArray(), player.yaw, player.pitch, ...camera.position.toArray()].map((v) => v.toFixed(2)).join();
    const f = faults.get(`${what}: ${fault} ${id}`) ?? { n: 0, first: at };
    f.n++;
    faults.set(`${what}: ${fault} ${id}`, f);
  }
};
const orbit = (x: number, y: number, z: number, what: string): void => {
  const p = { x, y, z };
  stepOnFoot(p, 0, 0, 0.05, boxes, ground); // pushes the spot out of walls, so the grid hugs every one of them
  if (isCircleBlocked(p.x, p.z, CONFIG.player.radius - 0.01, boxes.filter((b) => blocksBody(b, p.y)))) return; // gap too tight to stand in
  if (Math.abs(p.y - y) > 0.5) return; // pushed off this level
  player.placeAt(p.x, p.y, p.z, 0);
  for (const pitch of [CONFIG.player.followMinPitch, 0, CONFIG.player.followDefaultPitch, 0.5, CONFIG.player.followMaxPitch]) {
    for (let k = 0; k < 24; k++) {
      player.yaw = (k * Math.PI) / 12;
      player.pitch = pitch;
      player.updateWalking(1 / 60, still, world, [], camera);
      inspect(what);
    }
  }
};
const grid = (r: { minX: number; maxX: number; minZ: number; maxZ: number }, y: number, what: string): void => {
  for (let x = r.minX + 0.1; x < r.maxX; x += 0.45) {
    for (let z = r.minZ + 0.1; z < r.maxZ; z += 0.45) orbit(x, ground(x, z, y) ?? y, z, what);
  }
};
for (const room of L.rooms) grid({ minX: room.min[0], maxX: room.max[0], minZ: room.min[1], maxZ: room.max[1] }, L.floorY, room.id);
for (const s of L.surfaces.slice(1)) grid(s, L.floorY, s.id);
grid({ minX: -6.5, maxX: -1.6, minZ: -3, maxZ: 12 }, 0, 'courtyard');
grid({ minX: 0, maxX: 9, minZ: 6, maxZ: 12 }, 0, 'carport');
// Moving: the whole route both ways, looking around at speed, at normal and worst frame times.
for (const dt of [1 / 60, 0.05]) {
  for (const spin of [0, 0.06, -0.15]) {
    player.placeAt(...L.anchors.standSpot.pos, 0);
    let p: number[] = [...down[0]];
    for (const to of [...down.slice(1), ...upPts, down[0]]) {
      p = walk(p, to, 'camera', CONFIG.player.walkSpeed, dt, (q) => {
        const [dx, dz] = [q.x - player.position.x, q.z - player.position.z];
        player.position.set(q.x, q.y, q.z);
        player.yaw = spin ? player.yaw + spin : Math.hypot(dx, dz) > 1e-4 ? Math.atan2(-dx, -dz) : player.yaw;
        player.updateWalking(dt, still, world, [], camera);
        inspect('route');
      });
    }
  }
}
// Sitting down from anywhere in reach, and getting up again, at the desk and every other seat.
for (const spot of [desk, ...L.seats] as (Seat & { id?: string })[]) {
  const { seat, stand } = spot;
  const name = spot.id ?? 'desk';
  const [sx, sy, sz] = stand.pos;
  eq(ground(sx, sz, sy), sy, `${name}: stand spot on the floor`);
  const blocker = boxes.find((b) => blocksBody(b, sy) && isCircleBlocked(sx, sz, CONFIG.player.radius, [b]));
  eq(blocker?.id, undefined, `${name}: stand spot clear`);
  for (let i = 0; i < 24 * 5; i++) {
    const [r, a] = [0.45 * (1 + (i % 5)), (Math.floor(i / 5) * Math.PI) / 12];
    const p = { x: seat.pos[0] + r * Math.sin(a), y: seat.pos[1], z: seat.pos[2] + r * Math.cos(a) };
    stepOnFoot(p, 0, 0, 0.05, boxes, ground);
    if (p.y < L.floorY || isCircleBlocked(p.x, p.z, CONFIG.player.radius - 0.01, boxes.filter((b) => blocksBody(b, p.y)))) continue;
    player.placeAt(p.x, p.y, p.z, a);
    player.updateWalking(1 / 60, still, world, [], camera);
    const glide = (what: string): void => {
      for (let guard = 0; player.isTransitioning() && guard < 100; guard++) {
        player.updateTransition(1 / 60, camera);
        views++;
        const hit = lensBoxes.find((b) => b.padded.containsPoint(camera.position));
        if (hit) faults.set(`${what}: lens in ${hit.id}`, { n: 1, first: `${p.x.toFixed(2)},${p.z.toFixed(2)}` });
      }
    };
    player.beginSitDown(spot, world, camera, () => {});
    glide(`sit ${name}`);
    player.beginStandUp(world, () => {});
    glide(`stand ${name}`);
    player.updateWalking(1 / 60, still, world, [], camera);
    inspect(`up from ${name}`);
    eq(player.avatar.visible, true, `${name}: character in view after getting up`);
  }
}
if (faults.size) {
  const list = [...faults].sort((a, b) => b[1].n - a[1].n).slice(0, 25).map(([k, f]) => `  ${f.n}x ${k} (first: ${f.first})`);
  throw new Error(`camera faults in ${views} views:\n${list.join('\n')}`);
}
// People on the footpath walk around a parked car, from either direction, and get past it.
for (const [id, carX] of [['walker_0', -52], ['walker_1', null]] as const) {
  const { neighborhood, snapshot } = buildWorld(L);
  const col = snapshot.solidColliders.find((c) => c.id === id)!;
  neighborhood.update(0.001, []);
  const start = [(col.minX + col.maxX) / 2, (col.minZ + col.maxZ) / 2];
  neighborhood.update(0.05, []);
  const heading = [(col.minX + col.maxX) / 2 - start[0], (col.minZ + col.maxZ) / 2 - start[1]];
  const len = Math.hypot(heading[0], heading[1]);
  const parked = { x: carX ?? start[0] + (heading[0] / len) * 8, z: start[1] + (heading[1] / len) * (carX === null ? 8 : 0), clear: 2.7 };
  let nearest = Infinity;
  for (let time = 0.1; time < 25; time += 0.05) {
    neighborhood.update(time, [parked]);
    nearest = Math.min(nearest, Math.hypot((col.minX + col.maxX) / 2 - parked.x, (col.minZ + col.maxZ) / 2 - parked.z));
  }
  const passed = ((col.minX + col.maxX) / 2 - parked.x) * heading[0] + ((col.minZ + col.maxZ) / 2 - parked.z) * heading[1] > 0;
  if (nearest < 2.2) throw new Error(`${id} walked into a parked car: ${nearest.toFixed(2)} m from its centre`);
  if (!passed) throw new Error(`${id} never got past a parked car`);
}
// Jumping: railings and low compound walls can be cleared at a walk, from right beside them; tall walls and houses cannot.
function jump(from: [number, number, number], dir: [number, number], jumps = true): { x: number; y: number; z: number } {
  for (const dt of [1 / 60, 0.05]) {
    const p = { x: from[0], y: from[1], z: from[2] };
    const air = { vy: jumps ? CONFIG.player.jumpSpeed : null as number | null };
    const v = CONFIG.player.walkSpeed * dt;
    for (let i = 0; i < 3 / dt && (i * dt < 0.6 || air.vy !== null); i++) stepOnFoot(p, dir[0] * v, dir[1] * v, dt, world.solidColliders, world.groundHeightAt, air);
    if (air.vy !== null) throw new Error(`jump from ${from}: never landed`);
    if (dt === 0.05) return p;
    if (jumps === false) return p;
    results.push(p);
  }
  throw new Error('unreachable');
}
const results: Array<{ x: number; y: number; z: number }> = [];
const jumpCases: Array<[string, [number, number, number], [number, number], (p: { x: number; y: number; z: number }) => boolean]> = [
  ['stair railing', [-1.05, 1.8, 3.2], [-1, 0], (p) => p.x < -1.8 && p.y === 0],
  ['landing railing', [-3, 3, -0.45], [0, 1], (p) => p.z > 0.2 && p.y === 0],
  ['terrace railing onto the carport', [3, 3, 5.5], [0, 1], (p) => p.z > 6.2 && p.y < 2.9],
  ['front compound wall', [-10, 0, 11.6], [0, 1], (p) => p.z > 12.6],
  ['side compound wall', [12.8, 0, 9], [1, 0], (p) => p.x > 13.8],
  ['tall back wall', [-9, 0, -13.2], [0, -1], (p) => p.z > -13.7],
  ['house wall', [-5, 0, -2.5], [0, -1], (p) => p.z > -3],
];
for (const [name, from, dir, ok] of jumpCases) {
  results.length = 0;
  results.push(jump(from, dir));
  for (const p of results) if (!ok(p)) throw new Error(`jump at the ${name}: ended at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`);
}
// Without a jump, the same railings and walls still stop you
for (const [name, from, dir] of jumpCases) {
  const p = jump(from, dir, false);
  if (Math.hypot(p.x - from[0], p.z - from[2]) > 1) throw new Error(`walked through the ${name}`);
}
console.log(`route check ok, ${views} camera views clear`);
