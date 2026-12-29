/** A point on a path: position, heading (yaw 0 faces -Z) and nose-up pitch, in radians. */
export interface PathPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface Path {
  length: number;
  /** Wraps around at both ends. */
  at: (distance: number) => PathPoint;
}

/** Closed path through the points, in order and back to the first. */
export function closedPath(points: ReadonlyArray<readonly [x: number, y: number, z: number]>): Path {
  const ends = [0];
  for (let i = 0; i < points.length; i++) {
    const [a, b] = [points[i], points[(i + 1) % points.length]];
    ends.push(ends[i] + Math.hypot(b[0] - a[0], b[2] - a[2]));
  }
  const length = ends[points.length];
  return {
    length,
    at: (distance) => {
      const d = ((distance % length) + length) % length;
      let lo = 0, hi = points.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ends[mid] <= d) lo = mid;
        else hi = mid - 1;
      }
      const a = points[lo], b = points[(lo + 1) % points.length];
      const len = ends[lo + 1] - ends[lo] || 1, t = (d - ends[lo]) / len;
      return {
        x: a[0] + (b[0] - a[0]) * t,
        y: a[1] + (b[1] - a[1]) * t,
        z: a[2] + (b[2] - a[2]) * t,
        yaw: Math.atan2(a[0] - b[0], a[2] - b[2]),
        pitch: Math.atan2(b[1] - a[1], len),
      };
    },
  };
}

/** Out along a road on its left side and back along the other: traffic that keeps left. `route` is x, y, z, x, y, z ... */
export function thereAndBack(route: readonly number[], offset: number): Path {
  const n = route.length / 3;
  const side = (sign: number): Array<[number, number, number]> => Array.from({ length: n }, (_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dx = route[b * 3] - route[a * 3], dz = route[b * 3 + 2] - route[a * 3 + 2], len = Math.hypot(dx, dz) || 1;
    return [route[i * 3] + (dz / len) * offset * sign, route[i * 3 + 1], route[i * 3 + 2] - (dx / len) * offset * sign];
  });
  return closedPath([...side(1), ...side(-1).reverse()]);
}
