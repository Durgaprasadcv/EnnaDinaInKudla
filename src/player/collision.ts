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

      if (distSq < radius * radius) {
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

  // Clamp to world boundary
  const limit = CONFIG.world.boundsHalfSize;
  pos.x = Math.max(-limit, Math.min(limit, pos.x));
  pos.z = Math.max(-limit, Math.min(limit, pos.z));
}

/** One walking step on foot: move, collide on this level, then follow the floor. Refuses unwalkable ground. */
export function stepOnFoot(
  pos: Vec3,
  dx: number,
  dz: number,
  dt: number,
  colliders: readonly AABBCollider[],
  groundHeightAt: WorldSnapshot['groundHeightAt']
): void {
  const prevX = pos.x;
  const prevZ = pos.z;
  pos.x += dx;
  pos.z += dz;
  resolveCircleCollisions(pos, CONFIG.player.radius, colliders.filter((box) => blocksBody(box, pos.y)));
  const floor = groundHeightAt(pos.x, pos.z, pos.y);
  if (floor === null) {
    pos.x = prevX;
    pos.z = prevZ;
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
  const limit = CONFIG.world.boundsHalfSize;
  if (Math.abs(x) > limit || Math.abs(z) > limit) return true;

  for (const box of colliders) {
    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    if (dx * dx + dz * dz < radius * radius) {
      return true;
    }
  }
  return false;
}
