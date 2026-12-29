import type { HouseLayoutSpec, WorldSnapshot } from '../core/types';
import { buildHouse } from './buildHouse';
import { buildFriend } from './friend';
import { buildNeighborhood } from './buildNeighborhood';
import { makeGroundHeightAt } from './groundHeight';
import type { MapWorld } from './map/mapWorld';
import type { People } from './people';

/** With a locally baked real map, it replaces the placeholder road loop (and its street life). */
export function buildWorld(layout: HouseLayoutSpec, map: MapWorld | null = null) {
  const house = buildHouse(layout);
  const neighborhood = map
    ? {
        group: map.group,
        colliders: [],
        cameraBlockers: [],
        // ponytail: no street people on the real map yet (MAP_PLAN P4); talkers are simply not added
        people: { interactables: [], notify: () => {}, addTalker: () => {}, update: () => {} } as People,
        rickshaws: [],
        update: () => {},
      }
    : buildNeighborhood();
  const friend = buildFriend();
  const solid = [...house.colliders, ...neighborhood.colliders, ...friend.colliders];
  const blockers = [...house.cameraBlockers, ...neighborhood.cameraBlockers];
  map?.attach(solid, blockers); // tiles add and remove their colliders in these arrays as they stream
  const snapshot: WorldSnapshot = {
    anchors: layout.anchors,
    solidColliders: solid,
    cameraBlockers: blockers,
    indoorRects: house.indoorRects,
    groundHeightAt: makeGroundHeightAt(layout.surfaces, map?.heightAt),
  };
  return { house, neighborhood, friend, snapshot };
}
