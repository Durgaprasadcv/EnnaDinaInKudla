import * as THREE from 'three';
import type { AABBCollider, HouseLayoutSpec, IndoorRect, Vec3 } from '../core/types';
import { buildKitchen, type Kitchen } from './kitchen';
import { keepMoving, mergeStatic } from './mergeStatic';

export interface HouseBuildResult {
  group: THREE.Group;
  colliders: AABBCollider[];
  cameraBlockers: AABBCollider[];
  indoorRects: IndoorRect[];
  update: (time: number, visitor?: Vec3) => void;
  setTvOn: (on: boolean) => void;
  /** Tilts the swing about its ropes' top. Positive moves the seat the way it faces. */
  setSwingAngle: (rad: number) => void;
  swingPivotY: number;
  kitchen: Kitchen;
  lights: { on: () => boolean; toggle: () => void };
  fan: { on: () => boolean; toggle: () => void };
}

const SWING_ROPE_TOP = 3; // above the terrace floor

/** Living-room TV: a looping cartoon of a scooter on the coast road, redrawn only while the TV is on. */
function createTv(): { mesh: THREE.Mesh; update: (time: number) => void; setOn: (on: boolean) => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.8), new THREE.MeshBasicMaterial({ map }));
  let on = false;
  let lastFrame = -1;
  const rect = (color: string, x: number, y: number, w: number, h: number): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const disc = (color: string, x: number, y: number, r: number): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const draw = (t: number): void => {
    rect('#ffb36b', 0, 0, 256, 70);
    disc('#fff0b8', 190, 58, 16);
    rect('#2f86a8', 0, 64, 256, 26);
    for (let i = 0; i < 6; i++) rect('#8fd0dd', ((i * 53 + t * 9) % 290) - 30, 70 + (i % 3) * 6, 22, 2);
    rect('#e4cfa2', 0, 90, 256, 14);
    rect('#43484f', 0, 104, 256, 40);
    for (let i = 0; i < 6; i++) rect('#f3c65f', 260 - ((i * 52 + t * 90) % 312), 124, 26, 3);
    for (let i = 0; i < 3; i++) {
      const x = 290 - ((i * 115 + t * 45) % 345);
      rect('#7a5a40', x, 44, 5, 58);
      for (const [dx, dy] of [[-12, 2], [12, 2], [-7, -7], [7, -7], [0, -10]]) disc('#3b7d3e', x + 2 + dx, 42 + dy, 8);
    }
    const bob = Math.sin(t * 14);
    disc('#15181c', 104, 126, 8);
    disc('#15181c', 146, 126, 8);
    rect('#d7263d', 100, 106 + bob, 32, 14);
    rect('#f4f4f4', 134, 94 + bob, 8, 28);
    rect('#2c6fb5', 112, 82 + bob, 14, 24);
    disc('#1c1c1f', 120, 76 + bob, 8);
    map.needsUpdate = true;
  };
  const setOn = (next: boolean): void => {
    on = next;
    lastFrame = -1;
    if (on) return;
    rect('#141820', 0, 0, 256, 144);
    disc('#c23b3b', 246, 136, 2); // standby light
    map.needsUpdate = true;
  };
  setOn(false);
  return {
    mesh,
    setOn,
    update: (time) => {
      const frame = Math.floor(time * 15);
      if (!on || frame === lastFrame) return;
      lastFrame = frame;
      draw(time);
    },
  };
}

const YELLOW = '#e3a51c';
const DARK_RED = '#8e2f2a';
const TILE_RED = '#8f3f34';
const BLACK = '#24272a';
const WOOD = '#b98a54';
const OFF_WHITE = '#f3efe6';
const MAROON = '#7d2038';
const PINK = '#e9a9bd';

/** Wall colours by side: [north or east face, south or west face]. */
const WALL_FACES: Record<string, [string, string]> = {
  north: [YELLOW, PINK],
  north_living: [YELLOW, OFF_WHITE],
  east: [YELLOW, OFF_WHITE],
  terrace_facade: [OFF_WHITE, YELLOW],
  desk_bedroom_south: ['#b9dcea', MAROON],
  terrace_bedroom_north: [MAROON, OFF_WHITE],
};

function createMonitorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 320);
  grad.addColorStop(0, '#0f2027');
  grad.addColorStop(0.5, '#203a43');
  grad.addColorStop(1, '#2c5364');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 320);

  // Subtle window bar
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(24, 24, 464, 30);
  ctx.fillStyle = '#ff6b6b';
  ctx.beginPath();
  ctx.arc(42, 39, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(58, 39, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#06d6a0';
  ctx.beginPath();
  ctx.arc(74, 39, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e6f4f1';
  ctx.font = 'bold 30px Segoe UI, sans-serif';
  ctx.fillText('Enna Dina In Kudla', 44, 108);

  ctx.fillStyle = '#7ce0c3';
  ctx.font = '18px Consolas, monospace';
  ctx.fillText('> status: demo ready', 44, 152);
  ctx.fillText('> keys: right here on the desk', 44, 184);
  ctx.fillText('> press [E] or [Space] to get up', 44, 224);

  // Accent card
  ctx.fillStyle = 'rgba(255, 196, 107, 0.16)';
  ctx.fillRect(42, 248, 428, 38);
  ctx.fillStyle = '#ffd27d';
  ctx.font = 'bold 16px Segoe UI, sans-serif';
  ctx.fillText('Red Key = Jimny  |  Blue Key = Scooter', 60, 273);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Shown on the inside of a cylinder, which mirrors U.
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = -1;
  return tex;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  color: string,
  opts?: { castShadow?: boolean; receiveShadow?: boolean; roughness?: number; metalness?: number }
): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: opts?.roughness ?? 0.8,
    metalness: opts?.metalness ?? 0.04,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = opts?.castShadow ?? true;
  mesh.receiveShadow = opts?.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

/** Tiles (both axes) or corrugated sheet (stripes along one axis). */
function linedMaterial(base: string, line: string, repeatU: number, repeatV: number, stripes = false): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = line;
  ctx.fillRect(0, 0, stripes ? 24 : 2, 64);
  if (!stripes) ctx.fillRect(0, 0, 64, 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatU, repeatV);
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: stripes ? 0.6 : 0.5 });
}

function glassMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color: '#9ad1f5', transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0.1 });
}

interface HouseDoor {
  x: number;
  z: number;
  setOpen: (amount: number) => void;
  amount: number;
}

function buildRoomDoor(
  group: THREE.Group, doors: HouseDoor[], x: number, y: number, z: number,
  width: number, height: number, yaw: number, swing: 1 | -1
): void {
  const frame = new THREE.Group();
  frame.position.set(x, y, z);
  frame.rotation.y = yaw;
  const hinge = keepMoving(new THREE.Group());
  hinge.name = 'bedroom_door_hinge';
  hinge.position.z = -width / 2;
  frame.add(hinge);
  group.add(frame);
  addBox(hinge, 0.055, height, width - 0.025, 0, height / 2, width / 2, '#72452d');
  for (const side of [-1, 1]) {
    for (const panelY of [height * 0.29, height * 0.71]) {
      addBox(hinge, 0.018, height * 0.31, width * 0.70, side * 0.031, panelY, width / 2, '#82543a');
    }
    addBox(hinge, 0.055, 0.034, 0.11, side * 0.052, 1.0, width - 0.14, '#c4a16b');
  }
  doors.push({ x, z, amount: 0, setOpen: (amount) => { hinge.rotation.y = swing * amount * Math.PI * 0.56; } });
}

function buildWallWithOpenings(
  group: THREE.Group,
  colliders: AABBCollider[],
  lintels: AABBCollider[],
  wall: HouseLayoutSpec['walls'][number],
  floorY: number,
  doors: HouseDoor[]
): void {
  const [sx, sz] = wall.start;
  const [ex, ez] = wall.end;
  const length = Math.hypot(ex - sx, ez - sz);
  const ux = (ex - sx) / length;
  const uz = (ez - sz) / length;
  const yaw = Math.atan2(ux, uz); // aligns local Z along the wall; local +X is its north or east face
  const color = wall.color ?? OFF_WHITE;
  const [faceA, faceB] = (WALL_FACES[wall.id] ?? [color, color]).map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.88 }));
  const wallMats = [faceA, faceB, faceB, faceB, faceB, faceB];
  const frameMat = new THREE.MeshStandardMaterial({ color: wall.id === 'terrace_facade' ? '#d5d6d3' : '#6b2a2a', roughness: 0.6 });

  const addPiece = (from: number, to: number, y0: number, y1: number, thickness: number, mat: THREE.Material | THREE.Material[]): THREE.Mesh => {
    const mid = (from + to) / 2;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, y1 - y0, to - from), mat);
    mesh.position.set(sx + ux * mid, floorY + (y0 + y1) / 2, sz + uz * mid);
    mesh.rotation.y = yaw;
    group.add(mesh);
    return mesh;
  };
  const addSegment = (from: number, to: number, y0: number, y1: number): void => {
    if (to - from <= 0.01 || y1 - y0 <= 0.01) return;
    const mesh = addPiece(from, to, y0, y1, wall.thickness, wallMats);
    mesh.castShadow = mesh.receiveShadow = true;
  };
  const addCollider = (into: AABBCollider[], id: string, from: number, to: number, y0: number, y1: number): void => {
    if (to - from <= 0.01) return;
    const mid = (from + to) / 2;
    const alongX = Math.abs(ux) >= Math.abs(uz);
    const hx = alongX ? (to - from) / 2 : wall.thickness / 2;
    const hz = alongX ? wall.thickness / 2 : (to - from) / 2;
    const cx = sx + ux * mid;
    const cz = sz + uz * mid;
    into.push({ id, minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz, minY: floorY + y0, maxY: floorY + y1 });
  };

  let cursor = 0;
  [...(wall.openings ?? [])].sort((a, b) => a.offset - b.offset).forEach((op, i) => {
    const from = Math.max(0, op.offset - op.width / 2);
    const to = Math.min(length, op.offset + op.width / 2);
    const bottom = op.bottom ?? 0;
    const top = Math.min(wall.height, bottom + op.height);

    addSegment(cursor, from, 0, wall.height);
    addCollider(colliders, `${wall.id}_seg_${i}`, cursor, from, 0, wall.height);
    addSegment(from, to, 0, bottom);
    addSegment(from, to, top, wall.height);
    const t = wall.thickness + 0.05;
    if (op.isWindow) {
      addCollider(colliders, `${wall.id}_window_${i}`, from, to, 0, wall.height);
      addPiece(from, to, bottom, top, 0.04, glassMaterial()).name = 'window'; // glows at night (core/timeOfDay.ts)
      addPiece(op.offset - 0.03, op.offset + 0.03, bottom, top, t, frameMat);
      addPiece(from - 0.06, to + 0.06, bottom - 0.03, bottom + 0.03, t, frameMat);
    } else {
      addCollider(lintels, `${wall.id}_lintel_${i}`, from, to, top, wall.height);
      addPiece(from - 0.04, from + 0.04, 0, top, t, frameMat);
      addPiece(to - 0.04, to + 0.04, 0, top, t, frameMat);
      addPiece(from - 0.08, to + 0.08, top - 0.04, top + 0.05, t, frameMat);
      if (wall.id === 'desk_bedroom_south' || wall.id === 'terrace_bedroom_north') {
        buildRoomDoor(group, doors, sx + ux * op.offset, floorY + 0.03, sz + uz * op.offset,
          to - from - 0.075, top - 0.06, yaw, wall.id === 'desk_bedroom_south' ? 1 : -1); // into the rooms, never the narrow corridor
      }
    }
    cursor = to;
  });
  addSegment(cursor, length, 0, wall.height);
  addCollider(colliders, `${wall.id}_tail`, cursor, length, 0, wall.height);
}

/** Black posts and bars over a rail block; glass infill on the terrace. */
function buildRail(group: THREE.Group, block: HouseLayoutSpec['blocks'][number]): void {
  const { min, max } = block;
  const alongX = max[0] - min[0] > max[2] - min[2];
  const length = alongX ? max[0] - min[0] : max[2] - min[2];
  const g = new THREE.Group();
  g.position.set((min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2);
  g.rotation.y = alongX ? Math.PI / 2 : 0; // rail runs along local Z
  const height = max[1] - min[1];
  const glass = block.id.startsWith('terrace_');
  addBox(g, 0.06, 0.05, length, 0, height - 0.03, 0, BLACK);
  for (const y of glass ? [0.12] : [0.2, 0.48, 0.76]) addBox(g, 0.035, 0.035, length, 0, y, 0, BLACK);
  const bays = Math.max(1, Math.round(length / 1.4));
  for (let i = 0; i <= bays; i++) addBox(g, 0.05, height, 0.05, 0, height / 2, (i / bays - 0.5) * (length - 0.05), BLACK);
  if (glass) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.02, height - 0.25, length), glassMaterial());
    pane.position.y = height / 2 + 0.05;
    g.add(pane);
  }
  group.add(g);
}

/** Visual treads, rails and solid underside over the stair_flight ramp. */
function buildStair(group: THREE.Group, layout: HouseLayoutSpec): void {
  const flight = layout.surfaces.find((s) => s.id === 'stair_flight');
  if (!flight || flight.yAtMaxZ === undefined) return;
  const { minX, maxX, minZ, maxZ, y: topY, yAtMaxZ: footY } = flight;
  const width = maxX - minX;
  const cx = (minX + maxX) / 2;
  const run = maxZ - minZ;
  const rampY = (z: number): number => topY + ((footY - topY) * (z - minZ)) / run;

  const steps = 15;
  for (let i = 0; i < steps; i++) {
    const z = minZ + ((i + 0.5) * run) / steps;
    // Low end of each tread sits 8 cm above the ramp, high end 12 cm below it.
    addBox(group, width - 0.06, 0.05, run / steps + 0.03, cx, rampY(z) - 0.045, z, '#3a3d40');
  }
  const side = new THREE.Shape([new THREE.Vector2(minZ, footY), new THREE.Vector2(minZ, topY - 0.2), new THREE.Vector2(maxZ - 0.33, footY)]);
  const under = new THREE.Mesh(
    new THREE.ExtrudeGeometry(side, { depth: width - 0.1, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({ color: '#4a4643', roughness: 0.9 })
  );
  under.rotation.y = -Math.PI / 2; // shape X becomes world Z, depth goes toward -X
  under.position.x = maxX - 0.05;
  under.castShadow = under.receiveShadow = true;
  group.add(under);

  const slope = Math.atan2(topY - footY, run);
  const bar = (x: number, above: number, w: number, h: number, color: string, endZ = maxZ): void => {
    const z = (minZ + endZ) / 2;
    addBox(group, w, h, (endZ - minZ) / Math.cos(slope), x, rampY(z) + above, z, color).rotation.x = slope;
  };
  for (const above of [1.02, 0.7, 0.38]) bar(minX, above, 0.05, 0.05, BLACK);
  for (let i = 0; i <= 4; i++) {
    const z = minZ + 0.05 + (i * (run - 0.1)) / 4;
    addBox(group, 0.05, 1.02, 0.05, minX, rampY(z) + 0.51, z, BLACK);
  }
  bar(maxX - 0.07, 0.9, 0.04, 0.05, BLACK, 5.9);     // handrail on the wall
  bar(maxX - 0.015, 0.22, 0.04, 0.3, DARK_RED, 5.9); // plinth following the stair
}

function buildDesk(group: THREE.Group, layout: HouseLayoutSpec): void {
  const { pos, yaw } = layout.anchors.computerDesk;
  const desk = new THREE.Group();
  desk.position.set(...pos);
  desk.rotation.y = yaw; // local +X is the sitter's right, local +Z the front edge
  group.add(desk);
  const seatX = pos[2] - layout.anchors.chairSeat.pos[2]; // the monitor is centred on the chair

  addBox(desk, 2.4, 0.06, 0.8, 0, 0.75, 0, WOOD, { roughness: 0.55 });
  addBox(desk, 2.3, 0.5, 0.03, 0, 0.47, -0.36, '#a87a48');
  addBox(desk, 0.04, 0.72, 0.76, 1.18, 0.36, 0, WOOD);
  addBox(desk, 0.75, 0.72, 0.72, -0.82, 0.36, 0, WOOD); // cupboard at the shelf end
  addBox(desk, 0.71, 0.18, 0.02, -0.82, 0.6, 0.37, '#c5975f');
  addBox(desk, 0.71, 0.44, 0.02, -0.82, 0.27, 0.37, '#c5975f');
  addBox(desk, 0.3, 0.02, 0.03, -0.82, 0.6, 0.39, '#c9ccd0', { metalness: 0.7, roughness: 0.3 });
  addBox(desk, 0.02, 0.24, 0.03, -0.53, 0.3, 0.39, '#c9ccd0', { metalness: 0.7, roughness: 0.3 });

  // Curved monitor: cylinder arcs seen from inside
  const radius = 1.2;
  const arc = (r: number, w: number, h: number, mat: THREE.Material): void => {
    const angle = w / radius;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12, 1, true, Math.PI - angle / 2, angle), mat);
    m.position.set(seatX, 1.17, -0.2 + radius);
    desk.add(m);
  };
  arc(radius, 0.78, 0.42, new THREE.MeshBasicMaterial({ map: createMonitorTexture(), side: THREE.BackSide }));
  arc(radius + 0.012, 0.82, 0.46, new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.4, side: THREE.DoubleSide }));
  addBox(desk, 0.06, 0.24, 0.05, seatX, 0.88, -0.25, '#15171a');
  addBox(desk, 0.26, 0.02, 0.18, seatX, 0.79, -0.24, '#15171a');
  const glow = new THREE.PointLight('#bfeee2', 0.35, 3);
  glow.position.set(seatX, 1.2, 0.15);
  desk.add(glow);

  // Laptops stay behind the key fobs, which lie along the front edge
  const laptop = (x: number, z: number, turn: number, screen: string): void => {
    const g = new THREE.Group();
    g.position.set(x, 0.78, z);
    g.rotation.y = turn;
    addBox(g, 0.34, 0.02, 0.23, 0, 0.01, 0, '#1d1f22');
    addBox(g, 0.34, 0.22, 0.012, 0, 0.125, -0.13, '#1d1f22').rotation.x = -0.2;
    addBox(g, 0.31, 0.19, 0.004, 0, 0.127, -0.122, screen).rotation.x = -0.2;
    desk.add(g);
  };
  laptop(-0.8, -0.18, 0.2, '#dfe9ee');
  laptop(0.86, -0.05, -0.2, '#2a2e33');
  addBox(desk, 0.36, 0.02, 0.13, seatX + 0.12, 0.79, 0.24, '#b5dcef', { roughness: 0.5 });
  addBox(desk, 0.06, 0.09, 0.06, 0.66, 0.825, 0.26, '#d8c9a0', { roughness: 0.2 }); // tea glass

  // Microphone on a boom arm
  const arm = (x0: number, y0: number, x1: number, y1: number): void => {
    addBox(desk, Math.hypot(x1 - x0, y1 - y0), 0.025, 0.025, (x0 + x1) / 2, (y0 + y1) / 2, -0.32, BLACK).rotation.z = Math.atan2(y1 - y0, x1 - x0);
  };
  arm(-0.5, 0.8, -0.18, 1.62);
  arm(-0.18, 1.62, 0.62, 1.55);
  addBox(desk, 0.07, 0.2, 0.07, 0.64, 1.42, -0.27, BLACK);
  addBox(desk, 0.14, 0.14, 0.01, 0.64, 1.4, -0.19, BLACK);

  // Overhead cabinets, small shelves, slatted window
  addBox(desk, 1.75, 0.6, 0.34, -0.32, 2.15, -0.23, '#c5975f');
  for (const x of [-0.76, -0.32, 0.12]) addBox(desk, 0.012, 0.56, 0.01, x, 2.15, -0.056, '#8a6236');
  for (const [i, y] of [1.25, 1.55].entries()) {
    addBox(desk, 0.44, 0.04, 0.26, -0.98, y, -0.27, WOOD);
    addBox(desk, 0.3, 0.12, 0.16, -0.98, y + 0.08, -0.28, i ? '#26282b' : '#e8e6e0');
  }
  addBox(desk, 0.86, 1.25, 0.04, 1.14, 1.55, -0.385, '#6b3f26');
  addBox(desk, 0.74, 1.13, 0.02, 1.14, 1.55, -0.36, '#3d271b');
  for (let i = 0; i < 5; i++) addBox(desk, 0.025, 1.13, 0.025, 0.84 + i * 0.15, 1.55, -0.34, '#a9a39c');
}

function buildDeskChair(group: THREE.Group, layout: HouseLayoutSpec): void {
  const { pos, yaw } = layout.anchors.chairSeat;
  const g = new THREE.Group();
  g.position.set(...pos);
  g.rotation.y = yaw;
  group.add(g);
  addBox(g, 0.06, 0.4, 0.06, 0, 0.26, 0, BLACK);
  addBox(g, 0.6, 0.05, 0.07, 0, 0.06, 0, BLACK);
  addBox(g, 0.07, 0.05, 0.6, 0, 0.06, 0, BLACK);
  addBox(g, 0.52, 0.08, 0.5, 0, 0.48, 0, '#8d9299');
  addBox(g, 0.48, 0.56, 0.05, 0, 0.84, 0.27, '#b9bdc0');
  for (const x of [-0.29, 0.29]) {
    addBox(g, 0.05, 0.22, 0.06, x, 0.58, 0.05, '#e9e9e6');
    addBox(g, 0.08, 0.03, 0.28, x, 0.7, 0, BLACK);
  }
  // Denim jacket over the back
  addBox(g, 0.5, 0.5, 0.13, 0.04, 0.9, 0.3, '#4a6f9e');
  addBox(g, 0.12, 0.5, 0.13, 0.32, 0.8, 0.27, '#40638f').rotation.z = 0.15;
}

function buildProp(prop: HouseLayoutSpec['props'][number]): THREE.Group {
  const [sx, sy, sz] = prop.size;
  const color = prop.color ?? '#9b7653';
  const g = new THREE.Group();
  g.position.set(...prop.pos);
  g.rotation.y = prop.yaw ?? 0;
  switch (prop.kind) {
    case 'bed': // head at local -Z
      addBox(g, sx, 0.3, sz, 0, 0.15, 0, '#6e4c30');
      addBox(g, sx - 0.06, 0.2, sz - 0.06, 0, 0.38, 0, '#f4f1ea');
      addBox(g, sx - 0.02, 0.12, sz * 0.72, 0, 0.45, sz * 0.13, color);
      for (const x of [-sx / 4, sx / 4]) addBox(g, sx * 0.36, 0.12, 0.36, x, 0.53, -sz * 0.37, '#fffcf2');
      addBox(g, sx, sy, 0.06, 0, sy / 2, -sz / 2 + 0.03, '#6e4c30');
      break;
    case 'plant': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(sx * 0.4, sx * 0.3, 0.34, 10), new THREE.MeshStandardMaterial({ color: '#b56547', roughness: 0.8 }));
      pot.position.y = 0.17;
      const leaves = new THREE.Mesh(new THREE.DodecahedronGeometry(sx * 0.55, 0), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
      leaves.position.y = 0.6;
      leaves.scale.y = 1.25;
      pot.castShadow = leaves.castShadow = true;
      g.add(pot, leaves);
      break;
    }
    case 'sofa': // faces local -Z
      addBox(g, sx, 0.28, sz, 0, 0.2, 0, color);
      for (const x of [-1, 1]) {
        addBox(g, sx / 2 - 0.2, 0.14, sz - 0.24, (x * (sx - 0.36)) / 4, 0.41, -0.1, '#a3a8ae'); // seat cushions
        addBox(g, 0.18, 0.6, sz, x * (sx / 2 - 0.09), 0.3, 0, color); // arms
      }
      addBox(g, sx, sy - 0.1, 0.2, 0, (sy + 0.1) / 2, sz / 2 - 0.1, color);
      break;
    case 'chair': // faces local -Z
      addBox(g, sx, 0.05, sz, 0, 0.45, 0, color);
      addBox(g, sx, sy - 0.5, 0.05, 0, (sy + 0.5) / 2, sz / 2, color);
      for (const x of [-1, 1]) for (const z of [-1, 1]) addBox(g, 0.035, 0.45, 0.035, (x * (sx - 0.05)) / 2, 0.225, (z * (sz - 0.05)) / 2, '#e9e9e6');
      break;
    case 'swing': { // hammock seat on ropes from the canopy; faces local -Z
      const hang = keepMoving(new THREE.Group()); // pivots at the rope tops
      hang.name = 'swing_pivot';
      hang.position.y = SWING_ROPE_TOP;
      for (const x of [-1, 1]) addBox(hang, 0.025, 2.1, 0.025, x * 0.18, 1.95 - SWING_ROPE_TOP, 0, '#e9e1cf').rotation.z = x * 0.14;
      const seat = new THREE.Mesh(new THREE.SphereGeometry(sx / 2, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }));
      seat.position.y = 0.95 - SWING_ROPE_TOP;
      addBox(hang, sx * 0.6, 0.12, sz * 0.6, 0, 0.8 - SWING_ROPE_TOP, 0, '#b3263a');
      hang.add(seat);
      g.add(hang);
      break;
    }
    case 'shelf': {
      const goods = ['#c9302c', '#f2f0ea', '#3a6fc4', '#2b2d30'];
      addBox(g, sx, sy, 0.03, 0, sy / 2, -sz / 2 + 0.015, WOOD);
      for (let i = 0; i < 5; i++) {
        const y = 0.05 + (i * (sy - 0.1)) / 4;
        addBox(g, sx, 0.04, sz, 0, y, 0, WOOD);
        if (i < 4) addBox(g, sx * 0.7, 0.2, sz * 0.6, 0, y + 0.12, 0, goods[i]);
      }
      break;
    }
    default:
      addBox(g, sx, sy, sz, 0, sy / 2, 0, color);
  }
  return g;
}

export function buildHouse(layout: HouseLayoutSpec): HouseBuildResult {
  const group = new THREE.Group();
  group.name = 'house';
  const floorY = layout.floorY;
  const topY = floorY + layout.ceilingHeight;
  const colliders: AABBCollider[] = [];
  const cameraBlockers: AABBCollider[] = [];

  // --- Rooms and walls ---
  for (const room of layout.rooms) {
    const w = room.max[0] - room.min[0];
    const d = room.max[1] - room.min[1];
    const slab = addBox(group, w, 0.1, d, room.min[0] + w / 2, floorY - 0.05, room.min[1] + d / 2, room.floorColor, { castShadow: false });
    slab.material = linedMaterial(room.floorColor, '#cfc9bb', w / 0.8, d / 0.8);
    slab.name = `room_${room.id}`;
  }
  const indoorRects: IndoorRect[] = layout.rooms.map((r) => ({
    minX: r.min[0], maxX: r.max[0], minZ: r.min[1], maxZ: r.max[1], floorY, ceilingY: topY - 0.15,
  }));
  const doors: HouseDoor[] = [];
  for (const wall of layout.walls) buildWallWithOpenings(group, colliders, cameraBlockers, wall, floorY, doors);
  cameraBlockers.push(...colliders);

  // --- Masses, rails and slabs ---
  for (const b of layout.blocks) {
    const box: AABBCollider = { id: b.id, minX: b.min[0], maxX: b.max[0], minY: b.min[1], maxY: b.max[1], minZ: b.min[2], maxZ: b.max[2] };
    if (b.kind !== 'slab') colliders.push(box);
    if (b.kind !== 'rail') cameraBlockers.push(box);
    if (b.kind === 'rail') {
      if (!b.id.startsWith('stair_flight_west')) buildRail(group, b); // the flight's rail slopes: buildStair
    } else if (b.color) {
      const [w, h, d] = [0, 1, 2].map((i) => b.max[i] - b.min[i]);
      const mesh = addBox(group, w, h, d, b.min[0] + w / 2, b.min[1] + h / 2, b.min[2] + d / 2, b.color);
      if (b.id === 'carport_roof') mesh.material = linedMaterial('#a3abb0', '#878f94', w / 0.3, 1, true);
    }
  }
  buildStair(group, layout);

  // --- Outdoor floors at the upper level ---
  for (const [id, thick] of [['terrace', 0.1], ['landing', 0.2], ['stair_top', 0.2]] as const) {
    const s = layout.surfaces.find((q) => q.id === id)!;
    const [w, d] = [s.maxX - s.minX, s.maxZ - s.minZ];
    const m = addBox(group, w, thick, d, s.minX + w / 2, s.y - thick / 2, s.minZ + d / 2, '#4a4643');
    if (id !== 'stair_top') m.material = linedMaterial(TILE_RED, '#6f2f28', w / 0.4, d / 0.4);
  }
  addBox(group, 0.16, 0.02, 1.6, 0, floorY + 0.005, -1.9, '#ece7dc', { castShadow: false }); // gate threshold

  // --- Facade trim, windows and doors ---
  const trim = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color = DARK_RED): THREE.Mesh =>
    addBox(group, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, color);
  trim(-6.54, 12.76, 0, 0.6, -12.76, -2.96);
  trim(-0.03, 9.03, 0, 0.6, -3, 6.03);
  trim(-0.04, 9.04, 2.6, 2.86, -3, 6.04);
  trim(-6.54, -4, 2.6, 2.86, -3.2, -2.95);
  trim(-6.54, 2.28, floorY, floorY + 0.4, -3.2, -2.97);
  trim(2.28, 3.45, floorY, floorY + 0.4, -3, -2.86);
  trim(5.35, 12.74, floorY, floorY + 0.4, -3, -2.86);
  trim(-4, -0.4, floorY + 0.4, floorY + 2.3, -3.1, -2.97, '#b03329'); // red panel beside the gate
  trim(-2.7, -1.75, 0, 2.05, -3.1, -2.93, '#2a2320');                  // ground-floor doorway
  for (const [x, y, z] of [[-5.3, 1.6, -2.96], [-5.3, 4.7, -2.98], [5.6, 1.65, 6.03]]) {
    addBox(group, 1.2, 1.1, 0.06, x, y, z, '#6b2a2a');
    addBox(group, 1.04, 0.94, 0.08, x, y, z, '#8ac6ea').name = 'window';
    addBox(group, 0.055, 0.95, 0.045, x, y, z + 0.065, '#5b3932');
    addBox(group, 1.06, 0.05, 0.045, x, y, z + 0.065, '#5b3932');
    addBox(group, 1.28, 0.07, 0.18, x, y - 0.56, z + 0.06, '#bdb6a5');
  }

  // Ceiling, sheet roof on short posts, water tanks
  trim(-6.5, 12.74, topY, topY + 0.1, -12.74, -2.88, '#f2ece1');
  cameraBlockers.push({ id: 'flat_ceiling', minX: -6.5, maxX: 12.74, minZ: -12.74, maxZ: -2.88, minY: topY, maxY: topY + 0.1 });
  const roof = trim(-7, 13.2, 7.1, 7.16, -13.2, -2.4);
  roof.material = linedMaterial('#a3abb0', '#878f94', 60, 1, true);
  roof.rotation.x = 0.04;
  for (const x of [-6.2, 0, 6, 12.4]) for (const z of [-12.4, -3.3]) addBox(group, 0.08, 1.2, 0.08, x, topY + 0.65, z, BLACK);
  for (const x of [-1.4, 0.4]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 14), new THREE.MeshStandardMaterial({ color: x < 0 ? '#2c2f33' : '#dfe3e4', roughness: 0.6 }));
    tank.position.set(x, 7.8, -6);
    tank.castShadow = true;
    group.add(tank);
  }

  // --- Terrace canopy, shade net and sliding panels ---
  const canopyY = topY + 0.12;
  const sheet = trim(-0.1, 9.1, canopyY, canopyY + 0.05, -2.9, 2);
  sheet.material = linedMaterial('#b4bbbe', '#959da1', 30, 1, true);
  sheet.castShadow = false; // keep the terrace in daylight
  cameraBlockers.push({ id: 'terrace_canopy', minX: 0, maxX: 9, minZ: -3, maxZ: 6, minY: canopyY, maxY: canopyY + 0.1 });
  cameraBlockers.push({ id: 'shade_net', minX: 9, maxX: 9.02, minZ: -2.9, maxZ: 6, minY: floorY + 1.05, maxY: canopyY });
  const netMat = new THREE.MeshStandardMaterial({ color: '#1f9a72', transparent: true, opacity: 0.45, side: THREE.DoubleSide, roughness: 1 });
  for (const net of [trim(-0.1, 9.1, canopyY, canopyY + 0.02, 2, 6.1), trim(9.0, 9.02, floorY + 1.05, canopyY, -2.9, 6)]) {
    net.material = netMat;
    net.castShadow = false;
  }
  // Posts block bodies only: too thin to be worth pulling the camera in for
  for (const [x, z] of [[0.12, 1.5], [0.12, 5.86], [4.5, 5.86], [8.86, 5.86], [8.86, 1.5]]) {
    addBox(group, 0.08, canopyY - floorY, 0.08, x, (floorY + canopyY) / 2, z, BLACK);
    colliders.push({ id: `terrace_post_${x}_${z}`, minX: x - 0.05, maxX: x + 0.05, minZ: z - 0.05, maxZ: z + 0.05, minY: floorY, maxY: canopyY });
  }
  // Two framed glass leaves slide away from the middle of the existing opening.
  const sliders = [-1, 1].map((side) => {
    const panel = keepMoving(new THREE.Group());
    panel.name = 'terrace_door_leaf';
    const closedX = 4.4 + side * 0.47;
    panel.position.set(closedX, floorY, -2.84);
    group.add(panel);
    const finish = '#d5d6d3';
    for (const x of [-0.46, 0.46]) addBox(panel, 0.045, 2.22, 0.07, x, 1.13, 0, finish);
    for (const y of [0.04, 1.05, 2.22]) addBox(panel, 0.92, 0.05, 0.07, 0, y, 0, finish);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.87, 2.12, 0.027), glassMaterial());
    pane.position.y = 1.13;
    panel.add(pane);
    addBox(panel, 0.028, 0.18, 0.04, -side * 0.34, 1.15, 0.056, BLACK);
    return { panel, closedX, side };
  });
  for (const y of [0.025, 2.26]) addBox(group, 3.8, 0.043, 0.075, 4.4, floorY + y, -2.84, '#777d7b');
  doors.push({
    x: 4.4, z: -2.84, amount: 0,
    setOpen: (amount) => {
      for (const { panel, closedX, side } of sliders) panel.position.x = closedX + side * 0.94 * amount;
    },
  });
  for (let i = 0; i < 6; i++) addBox(group, 0.03, 1.9, 0.03, -1.15 + i * 0.2, floorY + 1, -2.9, BLACK); // gate leaf folded to the wall
  for (const y of [0.08, 1.95]) addBox(group, 1.05, 0.04, 0.04, -0.65, floorY + y, -2.9, BLACK);

  // --- Desk bedroom ---
  buildDesk(group, layout);
  buildDeskChair(group, layout);
  const [dx, , dz] = layout.anchors.computerDesk.pos;
  const [cx, , cz] = layout.anchors.chairSeat.pos;
  colliders.push(
    { id: 'computer_desk', minX: dx - 0.4, maxX: dx + 0.4, minZ: dz - 1.2, maxZ: dz + 1.2, minY: floorY, maxY: floorY + 0.8 },
    { id: 'desk_chair', minX: cx - 0.25, maxX: cx + 0.28, minZ: cz - 0.28, maxZ: cz + 0.28, minY: floorY, maxY: floorY + 0.95 }
  );
  cameraBlockers.push({ id: 'overhead_cabinets', minX: dx - 0.4, maxX: dx - 0.05, minZ: dz - 0.56, maxZ: dz + 1.2, minY: floorY + 1.85, maxY: floorY + 2.45 });
  for (const x of [3.75, 5.85]) addBox(group, 0.55, 2.2, 0.08, x, floorY + 1.35, -12.42, '#e6dcc2'); // curtains
  addBox(group, 0.8, 0.26, 0.2, 5, floorY + 2.66, -12.36, '#f6f7f7'); // AC

  // --- Corridor, terrace-side bedroom, living room ---
  addBox(group, 0.05, 2.15, 1.05, 2.54, floorY + 1.08, -7.7, '#6b2a2a');
  addBox(group, 0.05, 2.05, 0.9, 2.56, floorY + 1.03, -7.7, '#2e1c1a'); // closed door
  for (let i = 0; i < 8; i++) addBox(group, 0.12, 2.8, 0.03, 6.55 + i * 0.135, floorY + 1.4, -8.305, i % 2 ? '#7a4a2c' : '#643a22');
  for (const x of [3.3, 5.5]) addBox(group, 0.3, 2.3, 0.08, x, floorY + 1.2, -3.2, '#3a2a30');
  addBox(group, 0.05, 1.3, 2.1, 7.71, floorY + 1.45, -10.5, '#eceae4');
  addBox(group, 0.05, 0.85, 1.5, 7.75, floorY + 1.45, -10.5, '#1b1626', { roughness: 0.25 });
  const tv = createTv();
  tv.mesh.position.set(7.78, floorY + 1.45, -10.5);
  tv.mesh.rotation.y = Math.PI / 2; // faces +X, toward the sofa
  group.add(tv.mesh);

  // --- Furniture and dressing from the layout ---
  for (const prop of layout.props) {
    group.add(buildProp(prop));
    if (prop.kind === 'rug') continue;
    const [sx, sy, sz] = prop.size;
    const [px, py, pz] = prop.pos;
    const turned = Math.abs(Math.sin(prop.yaw ?? 0)) > 0.7;
    const [hx, hz] = turned ? [sz / 2, sx / 2] : [sx / 2, sz / 2];
    const box: AABBCollider = { id: `prop_${prop.id}`, minX: px - hx, maxX: px + hx, minZ: pz - hz, maxZ: pz + hz, minY: py, maxY: py + sy };
    colliders.push(box);
    if (sy >= 1.0) cameraBlockers.push(box);
  }

  const fan = keepMoving(new THREE.Group());
  fan.position.set(10.1, topY - 0.3, -9.5);
  addBox(fan, 0.2, 0.12, 0.2, 0, 0, 0, '#3b3f44');
  for (let i = 0; i < 3; i++) {
    const wrap = new THREE.Group();
    wrap.rotation.y = (i * Math.PI * 2) / 3;
    addBox(wrap, 1, 0.025, 0.14, 0.58, 0, 0, '#5a4634', { castShadow: false });
    fan.add(wrap);
  }
  group.add(fan);

  // --- Lights (plus the screen glow in buildDesk) ---
  const lamps: Array<{ light: THREE.PointLight; intensity: number }> = [];
  let lightsOn = true, fanOn = true, fanSpeed = 2.1;
  for (const [x, z, intensity, range] of [[4.6, -10, 3.5, 8], [5, -7.7, 2, 5], [4.6, -5, 2.5, 8], [10.1, -8.6, 9, 12], [1, -1, 2.5, 10]]) {
    const light = new THREE.PointLight('#fff1d6', intensity, range);
    lamps.push({ light, intensity });
    light.position.set(x, topY - 0.35, z);
    addBox(group, 0.36, 0.065, 0.24, x, topY - 0.07, z, '#fcf4de', { castShadow: false });
    group.add(light);
  }

  const swing = group.getObjectByName('swing_pivot');
  const kitchen = buildKitchen(group, floorY);
  mergeStatic(group);
  let previousTime = 0;

  return {
    group,
    colliders,
    cameraBlockers,
    indoorRects,
    update: (time: number, visitor?: Vec3) => {
      const dt = Math.max(0, Math.min(0.05, time - previousTime));
      previousTime = time;
      for (const door of doors) {
        const nearby = visitor !== undefined && Math.abs(visitor.y - floorY) < 0.85 &&
          Math.hypot(visitor.x - door.x, visitor.z - door.z) < (door.amount > 0.5 ? 2.65 : 2.25);
        door.amount = THREE.MathUtils.damp(door.amount, nearby ? 1 : 0, nearby ? 14 : 7, dt);
        door.setOpen(door.amount);
      }
      fanSpeed = THREE.MathUtils.damp(fanSpeed, fanOn ? 2.1 : 0, 1.2, dt);
      fan.rotation.y += fanSpeed * dt;
      tv.update(time);
      kitchen.update(time);
    },
    setTvOn: tv.setOn,
    setSwingAngle: (rad: number) => {
      if (swing) swing.rotation.x = rad;
    },
    swingPivotY: floorY + SWING_ROPE_TOP,
    kitchen,
    lights: {
      on: () => lightsOn,
      toggle: () => {
        lightsOn = !lightsOn;
        for (const { light, intensity } of lamps) light.intensity = lightsOn ? intensity : 0;
      },
    },
    fan: { on: () => fanOn, toggle: () => { fanOn = !fanOn; } },
  };
}
