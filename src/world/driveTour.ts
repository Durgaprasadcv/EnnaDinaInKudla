import type { Vec3 } from '../core/types';

export interface TourLeg {
  name: string;
  points: readonly number[]; // x, y, z triples, from the previous stop to this one
}

const path = (...points: ReadonlyArray<readonly [number, number]>): number[] =>
  points.flatMap(([x, z]) => [x, 0, z]);

/** Same destination order on the fictional neighborhood, with a route around the road loop. */
export const PRACTICE_TOUR: readonly TourLeg[] = [
  { name: 'Temple', points: path([-4.8, 13.2], [-4.8, 16], [0, 18], [50, 18], [54, 16], [56, 12],
    [56, -36], [54, -40], [50, -42], [-24, -42]) },
  { name: 'Tea shop', points: path([-24, -42], [-50, -42], [-54, -40], [-56, -36], [-56, 12], [-56, 19],
    [-53, 19.5], [-11, 18], [12, 18]) },
  { name: 'Beach', points: path([12, 18], [50, 18], [54, 16], [56, 12], [56, -36], [54, -40], [50, -42],
    [-50, -42], [-54, -40], [-56, -36], [-56, -21], [-58, -16], [-63, -14], [-68, -14]) },
  { name: 'Home', points: path([-68, -14], [-63, -14], [-58, -12], [-56, -8], [-56, 12], [-54, 16], [-50, 18], [-9, 18], [-4.8, 16], [-4.8, 13.2]) },
];

export function tourDestination(leg: TourLeg): Vec3 {
  const n = leg.points.length;
  return { x: leg.points[n - 3], y: leg.points[n - 2], z: leg.points[n - 1] };
}

/** Project onto the current leg so the marker follows bends, even on long road segments. */
export function tourGuide(leg: TourLeg, from: Vec3): Vec3 {
  const points = leg.points;
  let nearest = Infinity, segment = 0, fraction = 0;
  for (let i = 0; i + 5 < points.length; i += 3) {
    const dx = points[i + 3] - points[i], dz = points[i + 5] - points[i + 2];
    const t = Math.min(1, Math.max(0, ((from.x - points[i]) * dx + (from.z - points[i + 2]) * dz) / (dx * dx + dz * dz || 1)));
    const distance = Math.hypot(from.x - points[i] - dx * t, from.z - points[i + 2] - dz * t);
    if (distance < nearest) {
      nearest = distance;
      segment = i;
      fraction = t;
    }
  }
  // If the player strays, return to the road before showing the next turn.
  let lookAhead = nearest > 24 ? 0 : 12;
  for (let i = segment; i + 5 < points.length; i += 3) {
    const length = Math.hypot(points[i + 3] - points[i], points[i + 5] - points[i + 2]);
    const start = i === segment ? fraction : 0;
    const available = length * (1 - start);
    if (length > 0 && lookAhead <= available) {
      const t = start + lookAhead / length;
      const value = (axis: number): number => points[i + axis] + (points[i + axis + 3] - points[i + axis]) * t;
      return { x: value(0), y: value(1), z: value(2) };
    }
    lookAhead -= available;
  }
  return tourDestination(leg);
}
