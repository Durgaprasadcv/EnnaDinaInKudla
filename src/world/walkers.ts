import * as THREE from 'three';
import { buildAvatar, MY_LOOK, poseAvatar, type AvatarRig } from '../core/avatar';
import type { AABBCollider, Vec3 } from '../core/types';
import type { Path } from './path';
import { UMBRELLA_RAIN, type People } from './people';
import type { Obstacle } from './streetLife';
import { GREETINGS } from './talk';
import { umbrella } from './weather';

interface Walker {
  rig: AvatarRig;
  cover: THREE.Group;
  head: Vec3;
  dist: number;
  speed: number;
  side: number;
  phase: number;
  talkUntil: number;
  col: AABBCollider;
}

/** Neighbours strolling along a path, spread over its first `within` metres. They step around vehicles and people. */
export function buildWalkers(
  group: THREE.Group,
  colliders: AABBCollider[],
  people: People,
  path: Path,
  within = path.length
): (time: number, dt: number, obstacles: readonly Obstacle[]) => void {
  const outfits: Array<[string, string, string, 'short' | 'long' | 'bald']> = [
    ['#9b6a43', '#f2f2f2', '#f2f2f2', 'bald'],  // white shirt & mundu
    ['#c68b59', '#d6336c', '#d6336c', 'long'],  // saree pink
    ['#8a5a3b', '#f4a261', '#3d405b', 'short'],
    ['#b97a4f', '#2a9d8f', '#e9c46a', 'long'],
    ['#7c4f32', '#e76f51', '#264653', 'short'],
    ['#a8714a', '#ffffff', '#1d3557', 'short'],
  ];
  const walkers: Walker[] = outfits.map(([skin, shirt, pants, hairStyle], i) => {
    const rig = buildAvatar({
      ...MY_LOOK, skin, shirt, pants, hairStyle,
      beard: i % 3 === 2, mustache: i % 2 === 0, glasses: i === 5,
      heightM: 1.55 + (i % 3) * 0.1,
      build: 1 + (i % 2) * 0.1,
      beardColor: '#1b1715',
    });
    group.add(rig.root);
    const cover = umbrella(['#24272b', '#b8336a', '#2f7d4f', '#e0a030', '#2f6fb5', '#7a2f50'][i]);
    cover.position.set(0.27, 1.2, -0.3);
    rig.root.add(cover);
    const col: AABBCollider = { id: `walker_${i}`, minX: 0, maxX: 0, minZ: 0, maxZ: 0, minY: 0, maxY: 1.8 };
    colliders.push(col); // solid, but never in the camera's way
    return { rig, cover, col, head: { x: 0, y: 1.2, z: 0 }, side: 0, phase: 0, talkUntil: 0, dist: (within / outfits.length) * i, speed: (1.1 + (i % 3) * 0.25) * (i % 2 ? -1 : 1) };
  });
  walkers.forEach((w, i) => {
    // Everyone starts with a different greeting, and stops to chat
    const lines = GREETINGS.map((_, k) => GREETINGS[(i + k) % GREETINGS.length]);
    people.addTalker(`walker_${i}`, 'Neighbour', w.head, lines, undefined, () => { w.talkUntil = Infinity; });
  });

  const updateWalker = (w: Walker, time: number, dt: number, obstacles: readonly Obstacle[]): void => {
    const { x, y, z, yaw: pathYaw } = path.at(w.dist);
    w.cover.visible = people.rain > UMBRELLA_RAIN;
    const yaw = w.speed < 0 ? pathYaw + Math.PI : pathYaw;
    if (time < w.talkUntil) {
      const you = obstacles.find((o) => o.clear === undefined);
      // Stays while you are close, then strolls on
      if (w.talkUntil === Infinity && (!you || Math.hypot(w.head.x - you.x, w.head.z - you.z) > 4 || !people.talking())) w.talkUntil = time + 2;
      if (you) w.rig.root.rotation.y = Math.atan2(w.head.x - you.x, w.head.z - you.z);
      poseAvatar(w.rig, 'stand', w.phase, time, dt, w.cover.visible);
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
    w.rig.root.position.set(px, y, pz);
    w.head.y = y + 1.2;
    w.head.x = px;
    w.head.z = pz;
    w.rig.root.rotation.y = yaw;
    poseAvatar(w.rig, moving ? 'walk' : 'stand', w.phase, time, dt, w.cover.visible);
    Object.assign(w.col, { minX: px - 0.25, maxX: px + 0.25, minZ: pz - 0.25, maxZ: pz + 0.25, minY: y, maxY: y + 1.8 });
  };

  return (time, dt, obstacles) => {
    for (const w of walkers) updateWalker(w, time, dt, obstacles);
  };
}
