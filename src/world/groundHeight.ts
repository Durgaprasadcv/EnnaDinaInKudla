import { CONFIG } from '../core/config';
import type { HouseLayoutSpec, WorldSnapshot } from '../core/types';

export function makeGroundHeightAt(surfaces: HouseLayoutSpec['surfaces']): WorldSnapshot['groundHeightAt'] {
  return (x, z, fromY = CONFIG.world.groundY) => {
    const limit = CONFIG.world.boundsHalfSize;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return null;
    if (x < CONFIG.world.oceanEdgeX) return null;
    let best: number = CONFIG.world.groundY;
    for (const s of surfaces) {
      if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      const t = (z - s.minZ) / (s.maxZ - s.minZ);
      const y = s.y + ((s.yAtMaxZ ?? s.y) - s.y) * t;
      if (y <= fromY + CONFIG.world.stepUp && y > best) best = y;
    }
    return best;
  };
}
