import * as THREE from 'three';
import type { AABBCollider } from '../../core/types';
import { buildPlot, createCoconutPalm, type NeighborhoodBuildResult } from '../buildNeighborhood';
import { keepMoving, mergeStatic } from '../mergeStatic';
import { closedPath, thereAndBack } from '../path';
import { buildPeople, type Place } from '../people';
import { buildRickshaws, busStop, shop, temple } from '../streetLife';
import { buildWalkers } from '../walkers';
import type { MapWorld } from './mapWorld';

/** A box turned to any angle, as a collider. */
function turnedBox(id: string, x: number, y: number, z: number, w: number, d: number, h: number, yaw: number): AABBCollider {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const poly = [[-w, -d], [w, -d], [w, d], [-w, d]].flatMap(([a, b]) => [x + (a * c + b * s) / 2, z + (b * c - a * s) / 2]);
  const xs = poly.filter((_, i) => i % 2 === 0), zs = poly.filter((_, i) => i % 2 === 1);
  return { id, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), minY: y - 2, maxY: y + h, poly };
}

/** The home plot and the street life of the practice loop, laid along the real route from home to the friend. */
export function buildMapStreet(map: MapWorld): NeighborhoodBuildResult {
  const group = new THREE.Group();
  group.name = 'map_street';
  const colliders: AABBCollider[] = [];
  buildPlot(group, colliders);

  const { route, shops, stops, palms } = map.manifest.street;
  const none: NeighborhoodBuildResult = {
    group, colliders, cameraBlockers: colliders.map((c) => ({ ...c })), rickshaws: [], update: () => {},
    people: { interactables: [], notify: () => {}, addTalker: () => {}, update: () => {} },
  };
  if (route.length < 60) {
    mergeStatic(group);
    return none;
  }
  const points = Array.from({ length: route.length / 3 }, (_, i) => [route[i * 3], route[i * 3 + 1], route[i * 3 + 2]] as const);
  const road = closedPath(points);

  // Things beside the loop's south road go to the shop spot, those beside its north road to the stops
  const place: Place = (x, z, yaw, near) => {
    const north = z < -20;
    const p = road.at(north ? (stops ?? 120) + near + 27 : (shops ?? 60) + near + 29.5);
    // On the loop the bus stop is across the road; here everything keeps to one side
    const side = north ? z + 42 - (near === 24 ? 15 : 0) : z - 18;
    const [fx, fz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    const px = p.x + fx * (x - near) - fz * side, pz = p.z + fz * (x - near) + fx * side;
    return { x: px, y: map.heightAt(px, pz) ?? p.y, z: pz, yaw: yaw + p.yaw + Math.PI / 2 };
  };
  const put = (id: string, x: number, z: number, w: number, d: number, h: number, build: (g: THREE.Group) => void): void => {
    const at = place(x, z, 0, x);
    const holder = new THREE.Group();
    holder.position.set(at.x, at.y, at.z);
    holder.rotation.y = at.yaw;
    build(holder);
    group.add(holder);
    colliders.push(turnedBox(id, at.x, at.y, at.z, w, d, h, at.yaw));
  };
  put('shop_stores', -12, 28, 7, 4, 3, (g) => shop(g, 0, 0, 7, 4, '#f0d9a8', '#d6452f', 'KUDLA STORES', '#b8322a'));
  put('shop_tea', 12, 28, 6, 4, 3, (g) => shop(g, 0, 0, 6, 4, '#cfe3d4', '#2f7d4f', 'CHAA • BUNS', '#1f5f3a'));
  put('shop_oota', -23.5, 28, 6, 4, 3, (g) => shop(g, 0, 0, 6, 4, '#f3d2bd', '#c9862b', 'OOTA • FISH FRY', '#8a3b1f'));
  put('temple', -24, -56, 6, 6, 5, (g) => temple(g, 0, 0));
  put('bus_stop', 24, -34.5, 4, 1, 2.5, (g) => busStop(g, 0, 0));
  const cameraBlockers = colliders.filter((c) => (c.maxY ?? 5) - (c.minY ?? 0) >= 1).map((c) => ({ ...c }));

  const built = colliders.slice();
  palms.forEach(([x, y, z, height], i) => {
    // Not in front of a shop, stop or temple
    if (built.some((c) => x > c.minX - 6 && x < c.maxX + 6 && z > c.minZ - 6 && z < c.maxZ + 6)) return;
    const { group: palm, crown } = createCoconutPalm(x, z, height, i * 1.7);
    palm.position.y = y;
    crown.userData.moving = false; // too many to sway one by one
    group.add(palm);
    colliders.push({ id: `palm_${i}`, minX: x - 0.35, maxX: x + 0.35, minZ: z - 0.35, maxZ: z + 0.35, minY: y - 1, maxY: y + 5 });
  });

  const people = buildPeople(group, colliders, place);
  // The first stretch is the private lane from the gate, so traffic starts at the public road
  const publicRoad = route.slice(Math.min(30, route.length - 30));
  const street = buildRickshaws(group, colliders, thereAndBack(publicRoad, 1.3), undefined, 6);
  const updateWalkers = buildWalkers(group, colliders, people, thereAndBack(publicRoad, 3.7), 420);
  mergeStatic(group);
  keepMoving(group);

  let lastTime = 0;
  return {
    group, colliders, cameraBlockers, people, rickshaws: street.rickshaws,
    update: (time, obstacles) => {
      const dt = Math.min(0.05, Math.max(0, time - lastTime));
      lastTime = time;
      street.update(dt, obstacles);
      people.update(time, dt);
      updateWalkers(time, dt, obstacles ?? []);
    },
  };
}
