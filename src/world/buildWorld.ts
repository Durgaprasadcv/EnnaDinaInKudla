import { CONFIG } from '../core/config';
import type { HouseLayoutSpec, WorldSnapshot } from '../core/types';
import { buildHouse } from './buildHouse';
import { buildNeighborhood } from './buildNeighborhood';

export function buildWorld(layout: HouseLayoutSpec) {
  const house = buildHouse(layout);
  const neighborhood = buildNeighborhood();
  const groundHeightAt = (x: number, z: number): number | null => {
    const limit = CONFIG.world.boundsHalfSize;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return null;
    if (x < CONFIG.world.oceanEdgeX) return null;
    for (const r of house.roomRects) {
      if (x >= r.minX - 0.05 && x <= r.maxX + 0.05 && z >= r.minZ - 0.05 && z <= r.maxZ + 0.05) {
        return CONFIG.world.floorY;
      }
    }
    return CONFIG.world.groundY;
  };

  const snapshot: WorldSnapshot = {
    anchors: layout.anchors,
    solidColliders: [...house.colliders, ...neighborhood.colliders],
    cameraBlockers: [...house.cameraBlockers, ...neighborhood.cameraBlockers],
    indoorRects: house.ceilingRects,
    ceilingY: CONFIG.player.houseCeilingY,
    groundHeightAt,
  };

  return { house, neighborhood, snapshot };
}
