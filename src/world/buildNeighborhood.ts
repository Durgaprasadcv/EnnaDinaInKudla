import * as THREE from 'three';
import type { AABBCollider, Vec3 } from '../core/types';
import { CONFIG } from '../core/config';
import { buildPeople, GREETINGS, type People } from './people';
import { KUDLA_PLINTH, KUDLA_ROOFS, KUDLA_WALLS, pick } from './kudlaPaint';
import { keepMoving, mergeStatic } from './mergeStatic';
import { buildStreetLife, type Obstacle, type Rickshaw } from './streetLife';
import { buildAvatar, poseAvatar, MY_LOOK, type AvatarRig } from '../core/avatar';

export interface NeighborhoodBuildResult {
  group: THREE.Group;
  colliders: AABBCollider[];
  cameraBlockers: AABBCollider[];
  people: People;
  rickshaws: readonly Rickshaw[];
  update: (time: number, obstacles?: readonly Obstacle[]) => void;
}

function addSimpleBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: string,
  opts?: { castShadow?: boolean; receiveShadow?: boolean; roughness?: number }
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: opts?.roughness ?? 0.86 })
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = opts?.castShadow ?? true;
  mesh.receiveShadow = opts?.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

function createCoconutPalm(x: number, z: number, height: number, seed: number): { group: THREE.Group; crown: THREE.Group } {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#8d6e53', roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#3b7d3e', roughness: 0.78 });

  const leanX = Math.sin(seed * 3.1) * 0.65;
  const leanZ = Math.cos(seed * 2.3) * 0.65;

  const segments = 5;
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const segH = height / segments;
    const rBot = 0.24 - t * 0.08;
    const rTop = 0.22 - (t + 1 / segments) * 0.08;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segH + 0.08, 7), trunkMat);
    seg.position.set(leanX * t, segH * (i + 0.5), leanZ * t);
    seg.castShadow = true;
    group.add(seg);
  }

  const crown = new THREE.Group();
  crown.position.set(leanX, height, leanZ);
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2 + seed;
    const frond = new THREE.Group();
    frond.rotation.y = angle;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 2.8), leafMat);
    blade.position.set(0, -0.18, 1.35);
    blade.rotation.x = 0.28;
    blade.castShadow = true;
    frond.add(blade);
    crown.add(frond);
  }
  mergeStatic(crown);
  group.add(keepMoving(crown));

  return { group, crown };
}

function createNeighborHouse(
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  wallColor: string,
  roofColor: string,
  yaw: number
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;

  addSimpleBox(g, w, h, d, 0, h / 2, 0, wallColor);
  addSimpleBox(g, w + 0.04, 0.6, d + 0.04, 0, 0.3, 0, KUDLA_PLINTH, { castShadow: false }); // red plinth band

  // Mangalore-tile pitched roof
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.2, 4),
    new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.78 })
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, h + 1.05, 0);
  roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Door & windows accent
  addSimpleBox(g, 1.3, 2.0, 0.08, 0, 1.0, d / 2 + 0.02, '#69432a', { castShadow: false });
  addSimpleBox(g, 1.1, 1.0, 0.08, -w * 0.28, 1.6, d / 2 + 0.02, '#8ac6ea', { castShadow: false }).name = 'window';
  addSimpleBox(g, 1.1, 1.0, 0.08, w * 0.28, 1.6, d / 2 + 0.02, '#8ac6ea', { castShadow: false }).name = 'window';

  return g;
}

/** Tiled surface variation with no external imagery or geographic information. */
function surfaceGrain(repeatX: number, repeatY: number, contrast: number): THREE.DataTexture {
  const size = 128;
  const rgba = new Uint8Array(size * size * 4);
  let seed = 22171;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const u = x * 2 * Math.PI / size;
      const v = y * 2 * Math.PI / size;
      const variation = 0.50 + 0.23 * Math.sin(3 * u + 2 * v) * Math.cos(2 * u - 3 * v);
      const shade = 255 - contrast * (variation + (seed / 4294967296 - 0.5) * 0.44);
      const index = (y * size + x) * 4;
      rgba[index] = rgba[index + 1] = rgba[index + 2] = shade;
      rgba[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(rgba, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function buildNeighborhood(): NeighborhoodBuildResult {
  const group = new THREE.Group();
  group.name = 'neighborhood';
  const colliders: AABBCollider[] = [];
  const palmCrowns: Array<{ crown: THREE.Group; phase: number }> = [];

  const { roadCenterSouthZ, roadCenterNorthZ, roadCenterEastX, roadCenterWestX, roadWidth } =
    CONFIG.neighborhood;

  // Main lush terrain ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: '#809768', roughness: 0.96, map: surfaceGrain(38, 38, 54) })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  group.add(ground);

  // Coastal Kudla beach + Arabian Sea strip on the far west side
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 240),
    new THREE.MeshStandardMaterial({ color: '#e4cfa2', roughness: 0.95, map: surfaceGrain(6, 38, 33) })
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(-88, -0.01, 0);
  sand.receiveShadow = true;
  group.add(sand);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 240),
    new THREE.MeshStandardMaterial({ color: '#2b82a8', roughness: 0.25, metalness: 0.15 })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(-148, -0.06, 0);
  group.add(sea);

  // Asphalt road loop (south, north, east, west)
  const asphaltColor = '#43484f';
  const southLen = roadCenterEastX - roadCenterWestX + roadWidth;
  const sideLen = roadCenterSouthZ - roadCenterNorthZ + roadWidth;
  const centerX = (roadCenterEastX + roadCenterWestX) / 2;
  const centerZ = (roadCenterSouthZ + roadCenterNorthZ) / 2;

  const asphalt = (width: number, length: number) => new THREE.MeshStandardMaterial({
    color: asphaltColor,
    roughness: 0.94,
    map: surfaceGrain(width / 5, length / 5, 35),
  });
  const eastWestAsphalt = asphalt(southLen, roadWidth);
  const northSouthAsphalt = asphalt(roadWidth, sideLen);
  const road = (w: number, d: number, x: number, z: number, material: THREE.MeshStandardMaterial, y: number) => {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(x, y, z);
    surface.receiveShadow = true;
    group.add(surface);
  };
  road(southLen, roadWidth, centerX, roadCenterSouthZ, eastWestAsphalt, 0.02);
  road(southLen, roadWidth, centerX, roadCenterNorthZ, eastWestAsphalt, 0.02);
  road(roadWidth, sideLen, roadCenterEastX, centerZ, northSouthAsphalt, 0.019);
  road(roadWidth, sideLen, roadCenterWestX, centerZ, northSouthAsphalt, 0.019);

  // Dashed yellow road centerlines
  const stripeMat = new THREE.MeshBasicMaterial({ color: '#d4b371' });
  for (let x = roadCenterWestX + 6; x <= roadCenterEastX - 6; x += 6) {
    const s1 = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.2), stripeMat);
    s1.rotation.x = -Math.PI / 2;
    s1.position.set(x, 0.025, roadCenterSouthZ);
    group.add(s1);

    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.2), stripeMat);
    s2.rotation.x = -Math.PI / 2;
    s2.position.set(x, 0.025, roadCenterNorthZ);
    group.add(s2);
  }
  for (let z = roadCenterNorthZ + 6; z <= roadCenterSouthZ - 6; z += 6) {
    const s1 = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 2.8), stripeMat);
    s1.rotation.x = -Math.PI / 2;
    s1.position.set(roadCenterEastX, 0.025, z);
    group.add(s1);

    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 2.8), stripeMat);
    s2.rotation.x = -Math.PI / 2;
    s2.position.set(roadCenterWestX, 0.025, z);
    group.add(s2);
  }

  // Home plot: concrete courtyard, carport floor and a short apron to the south road
  const slab = (x0: number, x1: number, z0: number, z1: number, color: string): void => {
    addSimpleBox(group, x1 - x0, 0.04, z1 - z0, (x0 + x1) / 2, -0.005, (z0 + z1) / 2, color, { castShadow: false, roughness: 0.95 });
  };
  slab(-12.4, 0, -3, 12.4, '#a5a39c');
  slab(0, 9, 6, 12.4, '#a5a39c');
  slab(-7.9, -1.7, 12.4, 13, '#a8876b');

  // Laterite boundary walls, with a gate gap (x -7.9 to -1.7) straight behind the parked car
  const laterite = '#9a5a42';
  const addCompoundWall = (id: string, x0: number, x1: number, z0: number, z1: number, h: number): void => {
    addSimpleBox(group, x1 - x0, h, z1 - z0, (x0 + x1) / 2, h / 2, (z0 + z1) / 2, laterite);
    colliders.push({ id, minX: x0, maxX: x1, minZ: z0, maxZ: z1, minY: 0, maxY: h });
  };
  addCompoundWall('yard_back', -12.6, 13.6, -14, -13.64, 1.6);
  addCompoundWall('yard_left', -12.6, -12.24, -13.64, 12.04, 1.7);
  addCompoundWall('yard_right', 13.24, 13.6, -13.64, 12.04, 1.3);
  addCompoundWall('yard_front_left', -12.6, -7.9, 12.04, 12.4, 1.15);
  addCompoundWall('yard_front_right', -1.7, 13.6, 12.04, 12.4, 1.15);
  for (const x of [-8.15, -1.45]) {
    addSimpleBox(group, 0.48, 1.5, 0.44, x, 0.75, 12.22, '#d8c7b2'); // gate pillars, inside the wall ends
    addSimpleBox(group, 0.3, 0.25, 0.6, x, 0.125, 12.72, laterite);  // apron edging
  }

  // Clothes line along the west wall (visual only)
  for (const z of [-1, 7]) addSimpleBox(group, 0.06, 2.1, 0.06, -11.9, 1.05, z, '#4a4f54');
  addSimpleBox(group, 0.015, 0.015, 8, -11.9, 2.05, 3, '#dddddd', { castShadow: false });
  ['#2f66b5', '#e8dcb0', '#f0f0ee', '#e98a80', '#3c4046', '#d774b8', '#3fb79b'].forEach((color, i) => {
    addSimpleBox(group, 0.02, 0.75 + (i % 3) * 0.15, 0.75, -11.9, 1.65 - (i % 3) * 0.075, i, color);
  });

  // Greenery over the walls and in the side yard (visual only, out of the way)
  const bushGeo = new THREE.DodecahedronGeometry(1, 0);
  const bushMats = ['#3f7a3c', '#568f45'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  const bushes: Array<[number, number, number]> = [
    [-13.9, -9, 1.5], [-14.1, -5, 1.8], [-13.8, -1, 1.4], [-14.1, 3, 1.7], [-13.9, 7, 1.5],
    [12.4, 5, 0.8], [12.3, 7.4, 1], [12.4, 11, 0.9], [12.2, -1.6, 0.8],
  ];
  bushes.forEach(([x, z, r], i) => {
    const bush = new THREE.Mesh(bushGeo, bushMats[i % 2]);
    bush.position.set(x, r * 0.8, z);
    bush.scale.set(r, r * 1.2, r);
    bush.rotation.y = i;
    bush.castShadow = true;
    group.add(bush);
  });

  // Neighboring Kudla houses around the loop
  const neighbors: Array<[number, number, number, number, number, string, string, number]> = [
    [-26, 2.5, 9, 7, 3.6, '#f6e4c1', '#a8432d', 0],
    [-40, -14, 10, 8, 4.0, '#dceef2', '#9c3e2a', Math.PI / 2],
    [26, 2.5, 9.5, 7.5, 3.8, '#f5d7cb', '#ad4b32', 0],
    [34, -22, 11, 8, 4.2, '#ede9d5', '#993d28', -Math.PI / 2],
    [-16, -26, 9, 7, 3.7, '#e7ecd8', '#aa4630', Math.PI],
    [6, -26, 10.5, 7.5, 4.1, '#f7e6ce', '#b54c33', Math.PI],
    [-32, 34, 10, 8, 4.0, '#f2e1cf', '#a6412b', Math.PI],
    [0, 34, 11, 7.5, 3.9, '#dcebe7', '#9c3c29', Math.PI],
    [32, 34, 9.5, 8, 3.8, '#f6dccd', '#b24b33', Math.PI],
    [73, -12, 10, 8, 4.2, '#f0e7d5', '#a5402a', -Math.PI / 2],
    [73, -28, 9, 7.5, 3.8, '#e3efe4', '#9e412c', -Math.PI / 2],
    [0, -58, 12, 8.5, 4.3, '#f7e3c6', '#ad4730', 0],
  ];

  neighbors.forEach(([x, z, w, d, h, , , yaw], i) => {
    group.add(createNeighborHouse(x, z, w, d, h, pick(KUDLA_WALLS, i * 3 + 1), pick(KUDLA_ROOFS, i), yaw));
    const rotated = Math.abs(Math.sin(yaw)) > 0.7;
    const cw = rotated ? d : w;
    const cd = rotated ? w : d;
    colliders.push({
      id: `neighbor_${i}`,
      minX: x - cw / 2,
      maxX: x + cw / 2,
      minZ: z - cd / 2,
      maxZ: z + cd / 2,
    });
  });

  // Mini park patch in the center-north inside loop
  addSimpleBox(group, 16, 0.05, 11, -22, 0.0, -14, '#5fa352', { castShadow: false });
  addSimpleBox(group, 2.2, 0.45, 0.55, -22, 0.225, -14, '#8d5b3c');

  // Coconut palms around yard, roads, and coastal edge
  const palmSpots: Array<[number, number, number]> = [
    [-10.6, -9.5, 7.6],
    [11.4, 1.8, 8.1],
    [-11.6, 10.9, 7.2],
    [11.6, 9.3, 8.4],
    [-16, 10.5, 7.9],
    [16, 10.5, 8.2],
    [-46, 10.5, 9.0],
    [46, 10.5, 8.6],
    [-46, -32, 8.5],
    [46, -32, 9.1],
    [-68, 16, 8.4],
    [-68, -6, 9.2],
    [-68, -28, 7.8],
    [-68, -46, 8.8],
    [-18, -14, 7.5],
    [-26, -14, 8.3],
    [22, -14, 8.0],
    [18, 28, 7.7],
    [-18, 28, 8.1],
    [66, 8, 8.4],
  ];

  palmSpots.forEach(([x, z, h], idx) => {
    const { group: palm, crown } = createCoconutPalm(x, z, h, idx * 1.7 + 0.3);
    group.add(palm);
    palmCrowns.push({ crown, phase: idx * 0.9 });
    colliders.push({
      id: `palm_${idx}`,
      minX: x - 0.35,
      maxX: x + 0.35,
      minZ: z - 0.35,
      maxZ: z + 0.35,
    });
  });

  // Streetlights along the loop
  const poleMat = new THREE.MeshStandardMaterial({ color: '#394048', metalness: 0.5, roughness: 0.45 });
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
  for (let x = -48; x <= 48; x += 24) {
    for (const z of [roadCenterSouthZ + 5.8, roadCenterNorthZ - 5.8]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), poleMat);
      pole.position.set(x, 2.6, z);
      pole.castShadow = true;
      group.add(pole);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), bulbMat);
      lamp.position.set(x, 5.25, z);
      group.add(lamp);
    }
  }

  // Neighbours strolling the outer footpath of the road loop; they step around vehicles and people
  const walkW = roadCenterEastX - roadCenterWestX + roadWidth + 3.2;
  const walkD = roadCenterSouthZ - roadCenterNorthZ + roadWidth + 3.2;
  const perimeter = 2 * (walkW + walkD);
  const pointOnLoop = (d: number): [number, number, number] => {
    d = ((d % perimeter) + perimeter) % perimeter;
    const x0 = roadCenterWestX - (roadWidth + 3.2) / 2;
    const z0 = roadCenterNorthZ - (roadWidth + 3.2) / 2;
    if (d < walkW) return [x0 + d, z0, -Math.PI / 2];
    d -= walkW;
    if (d < walkD) return [x0 + walkW, z0 + d, Math.PI];
    d -= walkD;
    if (d < walkW) return [x0 + walkW - d, z0 + walkD, Math.PI / 2];
    d -= walkW;
    return [x0, z0 + walkD - d, 0];
  };
  const outfits: Array<[string, string, string, 'short' | 'long' | 'bald']> = [
    ['#9b6a43', '#f2f2f2', '#f2f2f2', 'bald'],  // white shirt & mundu
    ['#c68b59', '#d6336c', '#d6336c', 'long'],  // saree pink
    ['#8a5a3b', '#f4a261', '#3d405b', 'short'],
    ['#b97a4f', '#2a9d8f', '#e9c46a', 'long'],
    ['#7c4f32', '#e76f51', '#264653', 'short'],
    ['#a8714a', '#ffffff', '#1d3557', 'short'],
  ];
  const walkers: Array<{ rig: AvatarRig; head: Vec3; dist: number; speed: number; side: number; phase: number; talkUntil: number; col: AABBCollider }> = outfits.map(
    ([skin, shirt, pants, hairStyle], i) => {
      const rig = buildAvatar({
        ...MY_LOOK, skin, shirt, pants, hairStyle,
        beard: i % 3 === 2, mustache: i % 2 === 0, glasses: i === 5,
        heightM: 1.55 + (i % 3) * 0.1,
        build: 1 + (i % 2) * 0.1,
        beardColor: '#1b1715',
      });
      group.add(rig.root);
      const col: AABBCollider = { id: `walker_${i}`, minX: 0, maxX: 0, minZ: 0, maxZ: 0, minY: 0, maxY: 1.8 };
      return { rig, col, head: { x: 0, y: 1.2, z: 0 }, side: 0, phase: 0, talkUntil: 0, dist: (perimeter / outfits.length) * i, speed: (1.1 + (i % 3) * 0.25) * (i % 2 ? -1 : 1) };
    }
  );

  const cameraBlockers: AABBCollider[] = colliders
    .filter((c) => c.maxY === undefined || c.maxY >= 1.0) // plan: only obstacles under 1.0 m are skipped
    .map((c) => ({
      ...c,
      minY: c.minY ?? 0,
      maxY: c.maxY ?? 8,
    }));

  // After cameraBlockers on purpose: moving autos block cars and people, not the camera.
  const street = buildStreetLife(group, colliders);
  // Explicit heights throughout: the home's levels overlap in plan.
  for (const c of colliders) {
    c.minY ??= 0;
    c.maxY ??= 5;
  }
  colliders.push(...walkers.map((w) => w.col)); // likewise solid, but never in the camera's way
  let lastTime = 0;
  const people = buildPeople(group, colliders);
  walkers.forEach((w, i) => {
    // Everyone starts with a different greeting, and stops to chat
    const lines = GREETINGS.map((_, k) => GREETINGS[(i + k) % GREETINGS.length]);
    people.addTalker(`walker_${i}`, 'Neighbour', w.head, lines, () => 'E — Say hello', () => { w.talkUntil = lastTime + 4; });
  });

  const updateWalker = (w: (typeof walkers)[number], time: number, dt: number, obstacles: readonly Obstacle[]): void => {
    const [x, z, loopYaw] = pointOnLoop(w.dist);
    const yaw = w.speed < 0 ? loopYaw + Math.PI : loopYaw;
    if (time < w.talkUntil) {
      const you = obstacles.find((o) => o.clear === undefined);
      if (you) w.rig.root.rotation.y = Math.atan2(w.head.x - you.x, w.head.z - you.z);
      poseAvatar(w.rig, 'stand', w.phase, time, dt);
      return;
    }
    const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const [rx, rz] = [-fz, fx]; // to the walker's right
    // Sidestep whatever is on the path ahead or alongside, on the shorter side
    let wantSide = 0;
    let blocked = false;
    for (const o of obstacles) {
      const clear = o.clear ?? 0.8;
      const ahead = (o.x - x) * fx + (o.z - z) * fz;
      const across = (o.x - x) * rx + (o.z - z) * rz;
      if (ahead < -clear || ahead > clear + 3 || Math.abs(across) >= clear) continue;
      // Once stepping aside, keep to that side; an obstacle dead ahead would otherwise flip it every frame
      const left = Math.abs(w.side) > 0.05 ? w.side < 0 : across > 0;
      wantSide = left ? across - clear : across + clear;
      if (ahead > 0 && ahead < clear + 0.4 && Math.abs(across - w.side) < clear - 0.15) blocked = true;
    }
    const step = Math.max(-1.3 * dt, Math.min(1.3 * dt, wantSide - w.side));
    w.side += step;
    if (!blocked) w.dist += w.speed * dt;
    const moving = !blocked || Math.abs(step) > 1e-4;
    if (moving) w.phase += Math.abs(w.speed) * 4.2 * dt;
    const [px, pz] = [x + rx * w.side, z + rz * w.side];
    w.rig.root.position.set(px, 0, pz);
    w.head.x = px;
    w.head.z = pz;
    w.rig.root.rotation.y = yaw;
    poseAvatar(w.rig, moving ? 'walk' : 'stand', w.phase, time, dt);
    Object.assign(w.col, { minX: px - 0.25, maxX: px + 0.25, minZ: pz - 0.25, maxZ: pz + 0.25 });
  };

  mergeStatic(group);

  return {
    group,
    colliders,
    cameraBlockers,
    people,
    rickshaws: street.rickshaws,
    update: (time: number, obstacles?: readonly Obstacle[]) => {
      const dt = Math.min(0.05, Math.max(0, time - lastTime));
      street.update(dt, obstacles);
      people.update(time, dt);
      lastTime = time;
      for (const w of walkers) {
        updateWalker(w, time, dt, obstacles ?? []);
      }
      for (const entry of palmCrowns) {
        entry.crown.rotation.z = Math.sin(time * 1.1 + entry.phase) * 0.045;
        entry.crown.rotation.x = Math.cos(time * 0.9 + entry.phase) * 0.035;
      }
    },
  };
}
