import { CONFIG } from '../core/config';
import type { HouseLayoutSpec, WorldSnapshot } from '../core/types';

/** House floors and stairs over the ground. `terrain` (the real map) replaces the flat road-loop ground when present. */
export function makeGroundHeightAt(
  surfaces: HouseLayoutSpec['surfaces'],
  terrain?: (x: number, z: number) => number | null
): WorldSnapshot['groundHeightAt'] {
  return (x, z, fromY = CONFIG.world.groundY) => {
    let best: number;
    if (terrain) {
      const t = terrain(x, z);
      if (t === null) return null;
      best = t;
    } else {
      const limit = CONFIG.world.boundsHalfSize;
      if (Math.abs(x) > limit || Math.abs(z) > limit) return null;
      if (x < CONFIG.world.oceanEdgeX) return null;
      best = CONFIG.world.groundY;
    }
    for (const s of surfaces) {
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const t = (z - s.minZ) / (s.maxZ - s.minZ);
      const y = s.y + ((s.yAtMaxZ ?? s.y) - s.y) * t;
      if (y <= fromY + CONFIG.world.stepUp && y > best) best = y;
    }
    return best;
  };
}
