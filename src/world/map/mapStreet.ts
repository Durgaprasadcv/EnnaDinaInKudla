import * as THREE from 'three';
import type { AABBCollider } from '../../core/types';
import { buildFriendHouse } from './friendHouse';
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

/** Laterite walls and greenery along both sides of the home lane, like the real approach. */
function buildLane(group: THREE.Group, colliders: AABBCollider[], map: MapWorld, [x0, z0, x1, z1]: readonly [number, number, number, number]): void {
  const length = Math.hypot(x1 - x0, z1 - z0), [fx, fz] = [(x1 - x0) / length, (z1 - z0) / length];
  const yaw = Math.atan2(fx, fz); // boxes run along local Z
  const stone = new THREE.MeshStandardMaterial({ color: '#9a5a42', roughness: 0.95 });
  const leaves = ['#3f7a3c', '#568f45', '#4c8a3f'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  const bush = new THREE.IcosahedronGeometry(1, 1);
  const piece = 3;
  for (let d = 1.5; d + piece < length - 6; d += piece) { // open again where the lane meets the road
    const mid = d + piece / 2, n = Math.round(d / piece);
    for (const side of [-1, 1]) {
      const at = (out: number): [number, number] => [x0 + fx * mid - fz * side * out, z0 + fz * mid + fx * side * out];
      const [x, z] = at(2.75), y = map.heightAt(x, z) ?? 0, height = 1 + (n % 3) * 0.08;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.36, height + 0.6, piece + 0.05), stone);
      wall.position.set(x, y + height / 2 - 0.3, z);
      wall.rotation.y = yaw;
      wall.castShadow = wall.receiveShadow = true;
      group.add(wall);
      colliders.push({ ...turnedBox(`lane_${side}_${n}`, x, y, z, 0.36, piece, height, yaw) });
      const r = 0.7 + ((n * 7 + side + 1) % 5) * 0.16, [bx, bz] = at(3.5 + r * 0.5);
      const ground = map.heightAt(bx, bz) ?? 0;
      for (const [along, out, width, rise] of [[0, 0, 0.83, 0.91], [-0.58, 0.14, 0.62, 0.58], [0.55, 0.20, 0.63, 0.64]]) {
        const plant = new THREE.Mesh(bush, leaves[(n + side + Math.round(along + 1)) % leaves.length]);
        plant.position.set(bx + r * (fx * along - fz * side * out), ground + r * rise, bz + r * (fz * along + fx * side * out));
        plant.scale.set(r * width, r * rise * 1.22, r * width);
        plant.rotation.y = n * 1.3 + along;
        plant.castShadow = true;
        group.add(plant);
      }
    }
  }
}

/** The home plot and the street life of the practice loop, laid along the real route from home to the friend. */
export function buildMapStreet(map: MapWorld): NeighborhoodBuildResult {
  const group = new THREE.Group();
  group.name = 'map_street';
  const colliders: AABBCollider[] = [];
  buildPlot(group, colliders);

  const { route, shops, stops, palms, lane, friend } = map.manifest.street;
  if (friend?.house) {
    const [x, y, z, yaw] = friend.house;
    const home = buildFriendHouse();
    home.position.set(x, y, z);
    home.rotation.y = yaw;
    group.add(home);
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const part = (id: string, lx: number, lz: number, w: number, d: number, h: number): void => {
      colliders.push(turnedBox(id, x + lx * c + lz * s, y, z - lx * s + lz * c, w, d, h, yaw));
    };
    part('friend_house', 0.2, 0, 8.4, 9.2, 6.8);
    part('friend_wall', -0.85, 7.5, 11.5, 0.5, 1.2);
  }
  if (lane) buildLane(group, colliders, map, lane);
  const none: NeighborhoodBuildResult = {
    group, colliders, cameraBlockers: colliders.map((c) => ({ ...c })), rickshaws: [], update: () => {},
    people: { interactables: [], talk: () => {}, talking: () => false, addTalker: () => {}, onBell: () => {}, rain: 0, update: () => {} },
    setWet: (wet) => map.setWet(wet),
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
    setWet: (wet) => map.setWet(wet),
    update: (time, obstacles) => {
      const dt = Math.min(0.05, Math.max(0, time - lastTime));
      lastTime = time;
      street.update(dt, obstacles);
      people.update(time, dt);
      updateWalkers(time, dt, obstacles ?? []);
    },
  };
}
