import type { AABBCollider, Vec3, WorldSnapshot } from '../core/types';
import { CONFIG } from '../core/config';

export interface CirclePos {
  x: number;
  z: number;
}

/** Whether a collider's height range meets a body whose feet are at feetY. Low lips (0.3 m) are stepped over. */
export function blocksBody(box: AABBCollider, feetY: number): boolean {
  return (box.minY ?? -Infinity) < feetY + CONFIG.world.bodyHeight && (box.maxY ?? Infinity) > feetY + 0.3;
}

/** Closest point on a polygon's outline, and whether (x, z) is inside it. */
function nearestOnPoly(poly: readonly number[], x: number, z: number): { cx: number; cz: number; inside: boolean } {
  let best = Infinity, cx = x, cz = z, inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const ax = poly[j], az = poly[j + 1], bx = poly[i], bz = poly[i + 1];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const px = ax + ex * t, pz = az + ez * t, d = (x - px) ** 2 + (z - pz) ** 2;
    if (d < best) { best = d; cx = px; cz = pz; }
  }
  return { cx, cz, inside };
}

/**
 * Where a ray first enters a building that has a rotated footprint (`box.poly`), treated as that outline extruded from
 * minY to maxY: through a wall or down onto the roof. `dir` must be unit length. Null if it misses, 0 if it starts inside.
 */
export function rayIntoFootprint(o: Vec3, dir: Vec3, box: AABBCollider): number | null {
  const poly = box.poly!;
  const lo = box.minY ?? -Infinity, hi = box.maxY ?? Infinity;
  const inPlan = (x: number, z: number) => nearestOnPoly(poly, x, z).inside;
  if (o.y >= lo && o.y <= hi && inPlan(o.x, o.z)) return 0;
  let best = Infinity;
  // Walls: where the ray's ground track crosses each edge, at a height inside the building
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const ax = poly[j], az = poly[j + 1], ex = poly[i] - ax, ez = poly[i + 1] - az;
    const den = dir.x * ez - dir.z * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - o.x) * ez - (az - o.z) * ex) / den;
    const u = ((ax - o.x) * dir.z - (az - o.z) * dir.x) / den;
    if (t < 0 || t >= best || u < 0 || u > 1) continue;
    const y = o.y + dir.y * t;
    if (y >= lo && y <= hi) best = t;
  }
  // Roof (or floor): where the ray crosses the top or bottom plane inside the outline
  for (const plane of [hi, lo]) {
    if (!Number.isFinite(plane) || Math.abs(dir.y) < 1e-9) continue;
    const t = (plane - o.y) / dir.y;
    if (t >= 0 && t < best && inPlan(o.x + dir.x * t, o.z + dir.z * t)) best = t;
  }
  return best === Infinity ? null : best;
}

/** Push a circle out of a polygon footprint. */
function pushOutOfPoly(pos: CirclePos, radius: number, poly: readonly number[]): void {
  const { cx, cz, inside } = nearestOnPoly(poly, pos.x, pos.z);
  const dx = pos.x - cx, dz = pos.z - cz, dist = Math.hypot(dx, dz);
  if (!inside && dist >= radius) return;
  const nx = dist > 1e-6 ? dx / dist : 1, nz = dist > 1e-6 ? dz / dist : 0;
  const out = inside ? -1 : 1; // inside: the edge point is ahead of us, so step past it
  pos.x = cx + nx * radius * out;
  pos.z = cz + nz * radius * out;
}

export function resolveCircleCollisions(
  pos: CirclePos,
  radius: number,
  colliders: AABBCollider[]
): void {
  // Run two passes for stable corner sliding.
  for (let pass = 0; pass < 2; pass++) {
    for (const box of colliders) {
      const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius && box.poly) {
        pushOutOfPoly(pos, radius, box.poly);
      } else if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          pos.x += (dx / dist) * overlap;
          pos.z += (dz / dist) * overlap;
        } else {
          // Center is inside the box; push out along the shallowest axis.
          const penLeft = Math.abs(pos.x - box.minX);
          const penRight = Math.abs(box.maxX - pos.x);
          const penTop = Math.abs(pos.z - box.minZ);
          const penBottom = Math.abs(box.maxZ - pos.z);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) pos.x = box.minX - radius;
          else if (minPen === penRight) pos.x = box.maxX + radius;
          else if (minPen === penTop) pos.z = box.minZ - radius;
          else pos.z = box.maxZ + radius;
        }
      }
    }
  }
  // The world edge is where groundHeightAt returns null; callers already refuse those moves.
}

/** Vertical speed while off the ground; null while standing on something. */
export interface Air {
  vy: number | null;
}

/**
 * One step on foot: move, collide on this level, then follow the floor. Refuses unwalkable ground.
 * With `air`, also jumps and falls; without it, always stays on the floor.
 */
export function stepOnFoot(
  pos: Vec3,
  dx: number,
  dz: number,
  dt: number,
  colliders: readonly AABBCollider[],
  groundHeightAt: WorldSnapshot['groundHeightAt'],
  air?: Air
): void {
  const flying = air !== undefined && air.vy !== null;
  const prevX = pos.x;
  const prevZ = pos.z;
  pos.x += dx;
  pos.z += dz;
  // Slimmer in the air, so a jump timed from right beside a railing still clears it
  resolveCircleCollisions(pos, flying ? 0.2 : CONFIG.player.radius, colliders.filter((box) => blocksBody(box, pos.y)));
  const floor = groundHeightAt(pos.x, pos.z, pos.y);
  if (floor === null) {
    pos.x = prevX;
    pos.z = prevZ;
    return;
  }
  if (flying) {
    air.vy! -= CONFIG.player.gravity * dt;
    pos.y += air.vy! * dt;
    if (air.vy! <= 0 && pos.y <= floor) {
      pos.y = floor;
      air.vy = null;
    }
    return;
  }
  if (air && floor < pos.y - CONFIG.world.stepUp) {
    air.vy = 0; // walked off an edge
    return;
  }
  // Stay on slopes up to ~38 deg exactly at any speed or frame time; ease over anything steeper.
  const gap = floor - pos.y;
  const slope = Math.hypot(pos.x - prevX, pos.z - prevZ) * 0.8;
  pos.y += Math.sign(gap) * Math.min(Math.abs(gap), Math.max(slope, Math.abs(gap) * Math.min(1, dt * 12)));
}

export function isCircleBlocked(
  x: number,
  z: number,
  radius: number,
  colliders: AABBCollider[]
): boolean {
  for (const box of colliders) {
    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    if (dx * dx + dz * dz >= radius * radius) continue;
    if (!box.poly) return true;
    const { cx, cz, inside } = nearestOnPoly(box.poly, x, z);
    if (inside || (x - cx) ** 2 + (z - cz) ** 2 < radius * radius) return true;
  }
  return false;
}
