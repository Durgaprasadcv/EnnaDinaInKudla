import * as THREE from 'three';
import type { AABBCollider, Vec3 } from '../core/types';
import { CONFIG } from '../core/config';
import { buildAvatar, MY_LOOK, poseAvatar } from '../core/avatar';
import { keepMoving, mergeStatic } from './mergeStatic';

/** Named places, shared with the HUD minimap labels. */
export const LANDMARKS: ReadonlyArray<{ label: string; x: number; z: number }> = [
  { label: 'Stores', x: -12, z: 28 },
  { label: 'Oota', x: -34, z: 28 },
  { label: 'Tea', x: 12, z: 28 },
  { label: 'Temple', x: -24, z: -56 },
  { label: 'Bus', x: 24, z: -34.5 },
  { label: 'Beach', x: -72, z: -14 },
  { label: 'Friend', x: 5, z: -56 },
];

function box(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, color: string | THREE.Material): THREE.Mesh {
  const mat = typeof color === 'string' ? new THREE.MeshStandardMaterial({ color, roughness: 0.8 }) : color;
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function signMaterial(text: string, bg: string, fg: string): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = fg;
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
}

/** Small roadside shop facing the south road (front at -Z). */
function shop(g: THREE.Group, x: number, z: number, w: number, d: number, wall: string, awning: string, sign: string, signBg: string): void {
  const s = new THREE.Group();
  s.position.set(x, 0, z);
  g.add(s);
  box(s, w, 3, d, 0, 1.5, 0, wall);
  // Open shop front: lit interior panel (glows at night) and a counter
  box(s, w - 1, 1.9, 0.06, 0, 1.25, -d / 2 - 0.03, '#ffe9b0').name = 'window';
  box(s, w - 1, 0.9, 0.5, 0, 0.45, -d / 2 - 0.3, '#7a4a2a');
  // Striped awning
  for (let i = 0; i < 6; i++) {
    const a = box(s, w / 6, 0.06, 1.6, -w / 2 + w / 12 + (i * w) / 6, 2.55, -d / 2 - 0.75, i % 2 ? '#f4efe4' : awning);
    a.rotation.x = -0.25;
  }
  box(s, w * 0.8, 0.6, 0.08, 0, 3.4, -d / 2 + 0.02, signMaterial(sign, signBg, '#ffffff'));
}

function temple(g: THREE.Group, x: number, z: number): void {
  const t = new THREE.Group();
  t.position.set(x, 0, z);
  g.add(t);
  box(t, 6, 0.5, 6, 0, 0.25, 0, '#b9733f'); // laterite plinth
  box(t, 4, 2.6, 4, 0, 1.8, 0, '#f3ead6');
  box(t, 1.2, 1.9, 0.06, 0, 1.45, 2.03, '#ffcf7a').name = 'window'; // lamp-lit doorway
  // Tiered pyramid roof (gopura-style)
  const roofMat = new THREE.MeshStandardMaterial({ color: '#c5552f', roughness: 0.7 });
  [[3.4, 3.6], [2.4, 4.4], [1.4, 5.1]].forEach(([r, y]) => {
    const tier = new THREE.Mesh(new THREE.ConeGeometry(r, 0.9, 4), roofMat);
    tier.position.y = y;
    tier.rotation.y = Math.PI / 4;
    tier.castShadow = true;
    t.add(tier);
  });
  const kalasha = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: '#e7b416', metalness: 0.7, roughness: 0.3 }));
  kalasha.position.y = 5.75;
  t.add(kalasha);
  // Flag pole with saffron flag
  box(t, 0.08, 6, 0.08, 2.6, 3, 2.6, '#8a8f96');
  box(t, 0.9, 0.5, 0.03, 3.05, 5.7, 2.6, '#ff8a1e');
}

function busStop(g: THREE.Group, x: number, z: number): void {
  const b = new THREE.Group();
  b.position.set(x, 0, z);
  g.add(b);
  box(b, 4, 0.08, 1.6, 0, 2.4, 0, '#2f7d4f');
  for (const px of [-1.9, 1.9]) box(b, 0.08, 2.4, 0.08, px, 1.2, -0.7, '#c7ccd1');
  box(b, 3.8, 1.6, 0.05, 0, 1.4, -0.75, '#a8d5e8');
  box(b, 3, 0.1, 0.45, 0, 0.5, -0.45, '#6e4a2e');
  box(b, 1.4, 0.4, 0.06, 0, 2.7, 0.8, signMaterial('BUS', '#2f7d4f', '#ffffff'));
}

/** Black-and-yellow autorickshaw; nose at -Z. */
function autoRickshaw(): THREE.Group {
  const a = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: '#f2c230', roughness: 0.5 });
  const black = new THREE.MeshStandardMaterial({ color: '#1e2226', roughness: 0.7 });
  box(a, 1.3, 0.7, 2.4, 0, 0.65, 0, black);
  box(a, 1.35, 0.12, 2.3, 0, 1.85, 0.1, yellow); // canopy
  for (const [px, pz] of [[-0.62, -0.9], [0.62, -0.9], [-0.62, 1.1], [0.62, 1.1]]) box(a, 0.06, 0.9, 0.06, px, 1.4, pz, black);
  box(a, 1.2, 0.16, 0.05, 0, 1.06, -0.98, black); // cowl below the open windscreen
  box(a, 1.2, 0.06, 0.05, 0, 1.76, -0.98, black);
  box(a, 1.3, 0.45, 0.12, 0, 1.2, 1.12, yellow); // rear seat back
  // Driver in khaki, at the front
  const driver = buildAvatar({ ...MY_LOOK, skin: '#8a5a3b', shirt: '#b59a6a', pants: '#b59a6a', hairStyle: 'short', beard: false, heightM: 1.66, build: 1 });
  poseAvatar(driver, 'drive', 0, 0, 1);
  driver.root.position.set(0, 0.95 - driver.hipHeight, -0.25);
  driver.root.userData.moving = false; // rides as part of the rickshaw
  a.add(driver.root);
  const wheelGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.16, 12);
  for (const [px, pz] of [[0, -1.05], [-0.62, 0.8], [0.62, 0.8]]) {
    const wh = new THREE.Mesh(wheelGeo, black);
    wh.rotation.z = Math.PI / 2;
    wh.position.set(px, 0.26, pz);
    a.add(wh);
  }
  return a;
}

/** Ground position of something autos must not drive into (car, scooter, player on foot). */
export interface Obstacle {
  x: number;
  z: number;
  clear?: number; // how far walkers keep from its centre, metres
}

const CLEARANCE = 1.9; // m from an auto's path that counts as "in the way"
const LOOK_AHEAD = 9; // m of path ahead each auto checks
const ACCEL = 3; // m/s²
const BRAKE = 12; // m/s²

/** A rickshaw the player can wave down and ride. */
export interface Rickshaw {
  position: Vec3; // live, on the road
  yaw: number;
  speed: number;
  /** While true it pulls up and waits. */
  hold: boolean;
}

export interface StreetLife {
  rickshaws: readonly Rickshaw[];
  update: (dt: number, obstacles?: readonly Obstacle[]) => void;
}

export function buildStreetLife(group: THREE.Group, colliders: AABBCollider[]): StreetLife {
  shop(group, -12, 28, 7, 4, '#f0d9a8', '#d6452f', 'KUDLA STORES', '#b8322a');
  shop(group, 12, 28, 6, 4, '#cfe3d4', '#2f7d4f', 'CHAA • BUNS', '#1f5f3a');
  shop(group, -23.5, 28, 6, 4, '#f3d2bd', '#c9862b', 'OOTA • FISH FRY', '#8a3b1f');
  // Benches beside the tea shop and the restaurant
  for (const bx of [16.3, -19.3]) box(group, 1.5, 0.46, 0.5, bx, 0.23, 26.6, '#7a4a2a');
  temple(group, -24, -56);
  busStop(group, 24, -34.5);
  colliders.push(
    { id: 'shop_stores', minX: -15.5, maxX: -8.5, minZ: 26, maxZ: 30 },
    { id: 'shop_tea', minX: 9, maxX: 15, minZ: 26, maxZ: 30 },
    { id: 'shop_oota', minX: -26.5, maxX: -20.5, minZ: 26, maxZ: 30 },
    { id: 'bench_tea', minX: 15.55, maxX: 17.05, minZ: 26.35, maxZ: 26.85, maxY: 0.5 },
    { id: 'bench_oota', minX: -20.05, maxX: -18.55, minZ: 26.35, maxZ: 26.85, maxY: 0.5 },
    { id: 'temple', minX: -27, maxX: -21, minZ: -59, maxZ: -53 },
    { id: 'bus_stop', minX: 22, maxX: 26, minZ: -35.3, maxZ: -34.3 },
  );

  // Autorickshaws circle the loop in the left lane (Indian traffic keeps left).
  // Rectangle inset 2.5 m from the road centre lines; travelling this way, the inside is on the left.
  const n = CONFIG.neighborhood;
  const inset = 2.5;
  const W = n.roadCenterWestX + inset, E = n.roadCenterEastX - inset;
  const S = n.roadCenterSouthZ - inset, N = n.roadCenterNorthZ + inset;
  const corners: Array<[number, number]> = [[W, S], [E, S], [E, N], [W, N]];
  const perimeter = 2 * (E - W) + 2 * (S - N);
  const pointAt = (d: number): { x: number; z: number; yaw: number } => {
    d = ((d % perimeter) + perimeter) % perimeter;
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i];
      const [bx, bz] = corners[(i + 1) % 4];
      const len = Math.hypot(bx - ax, bz - az);
      if (d <= len) {
        const fx = (bx - ax) / len, fz = (bz - az) / len;
        return { x: ax + fx * d, z: az + fz * d, yaw: Math.atan2(-fx, -fz) };
      }
      d -= len;
    }
    return { x: W, z: S, yaw: 0 };
  };

  const autos = [0, perimeter / 3, (2 * perimeter) / 3].map((start, i) => {
    const mesh = keepMoving(autoRickshaw());
    mergeStatic(mesh);
    group.add(mesh);
    const col: AABBCollider = { id: `auto_${i}`, minX: 0, maxX: 0, minZ: 0, maxZ: 0, maxY: 2 };
    colliders.push(col);
    const cruise = 6 + i * 1.2;
    return { mesh, col, dist: start, cruise, speed: cruise, x: 0, z: 0, yaw: 0, hold: false, position: { x: 0, y: 0, z: 0 } };
  });

  /** Metres along the path to the first obstacle within CLEARANCE, or Infinity. */
  const gapAhead = (self: (typeof autos)[number], obstacles: readonly Obstacle[]): number => {
    for (let s = 1.5; s <= LOOK_AHEAD; s += 0.75) {
      const q = pointAt(self.dist + s);
      for (const o of obstacles) if (Math.hypot(o.x - q.x, o.z - q.z) < CLEARANCE) return s;
      for (const b of autos) if (b !== self && Math.hypot(b.x - q.x, b.z - q.z) < CLEARANCE) return s;
    }
    return Infinity;
  };

  const update = (dt: number, obstacles: readonly Obstacle[] = []): void => {
    for (const a of autos) {
      // Ease off as the gap closes; stop about 3 m short of whatever is in the way.
      const gap = gapAhead(a, obstacles);
      const target = a.hold ? 0 : a.cruise * Math.min(1, Math.max(0, (gap - 3) / 5));
      a.speed = target < a.speed ? Math.max(target, a.speed - BRAKE * dt) : Math.min(target, a.speed + ACCEL * dt);
      a.dist += a.speed * dt;
      const p = pointAt(a.dist);
      a.x = p.x;
      a.z = p.z;
      a.yaw = p.yaw;
      a.position.x = p.x;
      a.position.z = p.z;
      a.mesh.position.set(p.x, 0, p.z);
      a.mesh.rotation.y = p.yaw;
      const alongX = Math.abs(Math.sin(p.yaw)) > 0.7;
      const hx = alongX ? 1.2 : 0.65, hz = alongX ? 0.65 : 1.2;
      a.col.minX = p.x - hx; a.col.maxX = p.x + hx;
      a.col.minZ = p.z - hz; a.col.maxZ = p.z + hz;
    }
  };
  update(0);
  return { rickshaws: autos, update };
}
