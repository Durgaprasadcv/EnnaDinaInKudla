import type { HouseLayoutSpec, WorldSnapshot } from '../core/types';
import { buildHouse } from './buildHouse';
import { buildFriend } from './friend';
import { buildNeighborhood } from './buildNeighborhood';
import { makeGroundHeightAt } from './groundHeight';

export function buildWorld(layout: HouseLayoutSpec) {
  const house = buildHouse(layout);
  const neighborhood = buildNeighborhood();
  const friend = buildFriend();
  const snapshot: WorldSnapshot = {
    anchors: layout.anchors,
    solidColliders: [...house.colliders, ...neighborhood.colliders, ...friend.colliders],
    cameraBlockers: [...house.cameraBlockers, ...neighborhood.cameraBlockers],
    indoorRects: house.indoorRects,
    groundHeightAt: makeGroundHeightAt(layout.surfaces),
  };
  return { house, neighborhood, friend, snapshot };
}
