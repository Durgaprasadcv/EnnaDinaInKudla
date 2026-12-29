import { CONFIG } from '../core/config';
import type { Vec3 } from '../core/types';

const REACH = 0.8;     // a waypoint counts as reached this far before it
const BACKTRACK = 1.5; // wander back this far past a reached waypoint before the guide regresses
const OFF_ROUTE = 2.5; // beyond this (living room, kitchen) the projection says little, so keep the last point

/**
 * Index of the next point to walk to along `pts`, or pts.length once the end is reached.
 * Derived from position and level; `prev` (the last result, null after a change of direction)
 * only stops the guide flickering back to an earlier point.
 */
export function nextWaypoint(pts: ReadonlyArray<readonly [number, number, number]>, pos: Vec3, prev: number | null): number {
  const ground = CONFIG.world.groundY + 0.3;
  if (pos.y < ground) {
    // In the courtyard the only useful point is the foot of the stair.
    if (pts[pts.length - 1][1] < ground) return pts.length;
    return Math.hypot(pos.x - pts[0][0], pos.z - pts[0][2]) < (prev ? REACH + BACKTRACK : REACH) ? 1 : 0;
  }

  // Project onto the polyline. Height counts extra, so overlapping levels stay apart.
  const arc = [0];
  let along = 0;
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay, az] = pts[i - 1];
    const [dx, dy, dz] = [pts[i][0] - ax, pts[i][1] - ay, pts[i][2] - az];
    const len = Math.hypot(dx, dy, dz);
    const t = Math.max(0, Math.min(1, ((pos.x - ax) * dx + (pos.y - ay) * dy + (pos.z - az) * dz) / (len * len)));
    const d = Math.hypot(pos.x - ax - dx * t, (pos.y - ay - dy * t) * 4, pos.z - az - dz * t);
    if (d < best) {
      best = d;
      along = arc[i - 1] + len * t;
    }
    arc.push(arc[i - 1] + len);
  }
  const found = arc.findIndex((s) => s > along + REACH);
  const next = found < 0 ? pts.length : found;
  return prev !== null && prev > next && (best > OFF_ROUTE || along > arc[prev - 1] - BACKTRACK) ? prev : next;
}
