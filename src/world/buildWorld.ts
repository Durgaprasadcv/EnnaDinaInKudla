import type { HouseLayoutSpec, WorldSnapshot } from '../core/types';
import { buildHouse } from './buildHouse';
import { buildFriend } from './friend';
import { buildNeighborhood } from './buildNeighborhood';
import { makeGroundHeightAt } from './groundHeight';
import { buildMapStreet } from './map/mapStreet';
import type { MapWorld } from './map/mapWorld';

/** With a locally baked real map, it replaces the practice road loop; the street life moves onto the real roads. */
export function buildWorld(layout: HouseLayoutSpec, map: MapWorld | null = null) {
  const house = buildHouse(layout);
  const neighborhood = map ? buildMapStreet(map) : buildNeighborhood();
  if (map) neighborhood.group.add(map.group);
  const friend = buildFriend(map?.manifest.street.friend);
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
