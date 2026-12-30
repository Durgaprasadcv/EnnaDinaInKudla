import * as THREE from 'three';
import { surfaceGrain } from './surfaceGrain';
import type { AABBCollider } from '../core/types';
import { CONFIG } from '../core/config';
import { closedPath } from './path';
import { buildPeople, type People } from './people';
import { KUDLA_PLINTH, KUDLA_ROOFS, KUDLA_WALLS, pick } from './kudlaPaint';
import { keepMoving, mergeStatic } from './mergeStatic';
import { buildStreetLife, type Obstacle, type Rickshaw } from './streetLife';
import { buildWalkers } from './walkers';

export interface NeighborhoodBuildResult {
  group: THREE.Group;
  colliders: AABBCollider[];
  cameraBlockers: AABBCollider[];
  people: People;
  rickshaws: readonly Rickshaw[];
  /** Rain on the roads, 0 to 1. */
  setWet: (wet: number) => void;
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

export function createCoconutPalm(x: number, z: number, height: number, seed: number): { group: THREE.Group; crown: THREE.Group } {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#8d6e53', roughness: 0.9 });
  const leanX = Math.sin(seed * 3.1) * 0.65;
  const leanZ = Math.cos(seed * 2.3) * 0.65;
  const low = new THREE.Vector3();
  const high = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  const segments = 6;
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const next = (i + 1) / segments;
    low.set(leanX * t * t, height * t, leanZ * t * t);
    high.set(leanX * next * next, height * next, leanZ * next * next);
    axis.copy(high).sub(low);
    const radius = 0.23 - t * 0.10;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.10 / segments, radius, axis.length() + 0.03, 8), trunkMat);
    trunk.position.copy(low).lerp(high, 0.5);
    trunk.quaternion.setFromUnitVectors(up, axis.normalize());
    trunk.castShadow = true;
    group.add(trunk);
  }

  // Two overlapping layers of curved, tapered fronds, batched as one moving crown.
  const crown = new THREE.Group();
  crown.position.set(leanX, height, leanZ);
  const vertices: number[] = [];
  const triangles: number[] = [];
  const colors: number[] = [];
  const sun = new THREE.Color('#648849');
  const shade = new THREE.Color('#306447');
  const rows = 9;
  for (let i = 0; i < 10; i++) {
    const turn = i * 2.39996 + seed;
    const length = (i < 7 ? 2.55 : 1.9) * (0.86 + 0.19 * Math.sin(seed + i * 1.36));
    const base = vertices.length / 3;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows;
      const z = length * t;
      const y = Math.sin(t * Math.PI) * (i < 7 ? 0.40 : 0.69) - t * t * (i < 7 ? 1.0 : 0.25);
      const width = (0.035 + 0.31 * Math.sin(Math.PI * t)) * (row % 2 ? 0.82 : 1);
      for (const edge of [-1, 0, 1]) {
        const x = width * edge;
        vertices.push(x * Math.cos(turn) + z * Math.sin(turn), y + (edge === 0 ? 0.07 : 0), z * Math.cos(turn) - x * Math.sin(turn));
        const c = edge === 0 || (i + row) % 4 === 0 ? sun : shade;
        colors.push(c.r, c.g, c.b);
      }
      if (row === 0) continue;
      const k = base + row * 3;
      for (const side of [0, 1]) triangles.push(k + side - 3, k + side, k + side - 2, k + side - 2, k + side, k + side + 1);
    }
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  leaves.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  leaves.setIndex(triangles);
  leaves.computeVertexNormals();
  const canopy = new THREE.Mesh(leaves, new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: 0.86,
  }));
  canopy.castShadow = true;
  crown.add(canopy);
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

  // Eaves, recessed-looking joinery and rain ledges add depth to the painted front.
  addSimpleBox(g, w + 0.72, 0.13, d + 0.72, 0, h + 0.03, 0, '#68473b');
  const face = d / 2;
  const trim = '#725046';
  addSimpleBox(g, 1.47, 2.13, 0.09, 0, 1.065, face + 0.035, trim);
  addSimpleBox(g, 1.26, 1.98, 0.09, 0, 1.015, face + 0.075, '#795238');
  for (const y of [0.55, 1.42]) {
    addSimpleBox(g, 0.89, 0.62, 0.021, 0, y, face + 0.13, '#896347', {castShadow: false});
  }
  addSimpleBox(g, 0.065, 0.045, 0.045, 0.47, 0.99, face + 0.14, '#c4a67e');
  addSimpleBox(g, 1.64, 0.1, 0.36, 0, 0.05, face + 0.22, '#ad9c88');

  for (const x of [-w * 0.28, w * 0.28]) {
    addSimpleBox(g, 1.24, 1.13, 0.08, x, 1.62, face + 0.03, trim);
    addSimpleBox(g, 1.06, 0.95, 0.08, x, 1.62, face + 0.062, '#7296a3', {roughness: 0.33}).name = 'window';
    addSimpleBox(g, 0.044, 0.96, 0.036, x, 1.62, face + 0.112, trim);
    addSimpleBox(g, 1.07, 0.044, 0.036, x, 1.62, face + 0.112, trim);
    addSimpleBox(g, 1.33, 0.085, 0.18, x, 1.03, face + 0.074, '#c9baa2');
    addSimpleBox(g, 1.39, 0.08, 0.24, x, 2.27, face + 0.09, roofColor);
  }

  return g;
}

/** The home plot around the house: courtyard, boundary walls, clothes line and greenery. */
export function buildPlot(group: THREE.Group, colliders: AABBCollider[]): void {
  // Home plot: concrete courtyard, carport floor and a short apron to the south road
  const slab = (x0: number, x1: number, z0: number, z1: number, color: string): void => {
    const width = x1 - x0, depth = z1 - z0;
    const paving = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({
      color, roughness: 0.96, map: surfaceGrain(width / 3.5, depth / 3.5, 35),
    }));
    paving.rotation.x = -Math.PI / 2;
    paving.position.set((x0 + x1) / 2, 0.015, (z0 + z1) / 2);
    paving.receiveShadow = true;
    group.add(paving);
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
  // The coast turn-off is a short laterite approach to a small gravel pull-off.
  const gravel = new THREE.MeshStandardMaterial({ color: '#aa8e69', roughness: 1, map: surfaceGrain(3, 2, 38) });
  road(15, 5.5, -63, -14, gravel, 0.018);
  road(6.8, 8.8, -69.5, -14, gravel, 0.019);
  for (const z of [-18.7, -9.3]) {
    addSimpleBox(group, 5.7, 0.28, 0.25, -69.3, 0.14, z, '#9d654c');
  }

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

  buildPlot(group, colliders);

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
  let lastTime = 0;
  const people = buildPeople(group, colliders);
  // The outer footpath of the road loop, clockwise from the north-west corner
  const edge = (roadWidth + 3.2) / 2;
  const [x0, x1, z0, z1] = [roadCenterWestX - edge, roadCenterEastX + edge, roadCenterNorthZ - edge, roadCenterSouthZ + edge];
  const updateWalkers = buildWalkers(group, colliders, people, closedPath([[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]]));

  mergeStatic(group);

  return {
    group,
    colliders,
    cameraBlockers,
    people,
    rickshaws: street.rickshaws,
    setWet: (wet) => {
      for (const m of [eastWestAsphalt, northSouthAsphalt]) {
        m.roughness = 0.94 - wet * 0.64;
        m.color.set(asphaltColor).multiplyScalar(1 - wet * 0.38);
      }
    },
    update: (time: number, obstacles?: readonly Obstacle[]) => {
      const dt = Math.min(0.05, Math.max(0, time - lastTime));
      street.update(dt, obstacles);
      people.update(time, dt);
      lastTime = time;
      updateWalkers(time, dt, obstacles ?? []);
      for (const entry of palmCrowns) {
        entry.crown.rotation.z = Math.sin(time * 1.1 + entry.phase) * 0.045;
        entry.crown.rotation.x = Math.cos(time * 0.9 + entry.phase) * 0.035;
      }
    },
  };
}
