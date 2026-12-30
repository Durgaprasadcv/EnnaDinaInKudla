import * as THREE from 'three';
import { buildAvatar, MY_LOOK, poseAvatar, type AvatarPose, type Look } from '../core/avatar';
import type { AABBCollider, Anchor, Vec3 } from '../core/types';

/** The friend waits outside the house north of the loop, with the borrowed car parked beside it. */
const HOME: Vec3 = { x: 2.6, y: 0, z: -51 };
const CAR_SPAWN: Anchor = { pos: [8.8, 0, -53.2], yaw: Math.PI }; // nose toward the road

/** Where the friend with the Venue starts and parks on the practice loop: the roadside further west. */
export const VENUE_HOME = { stand: [-34, 0, -50] as [number, number, number], car: [-30, 0, -50.4] as [number, number, number], yaw: Math.PI / 2 };

// Placeholder looks until there are references for the friends
export const FRIEND_LOOK: Look = {
  ...MY_LOOK, skin: '#9b6a43', hairStyle: 'short', beard: false, mustache: false,
  shirt: '#2f8f6b', pants: '#30343c', heightM: 1.72, build: 1.05,
};
export const VENUE_LOOK: Look = { ...MY_LOOK, skin: '#a06f49', hairStyle: 'short', beard: false, shirt: '#d9822b', pants: '#2c3036', heightM: 1.7, build: 1.05 };

export interface Friend {
  group: THREE.Group;
  colliders: AABBCollider[];
  carSpawn: Anchor;
  /** Where they wait, on the ground. */
  home: Vec3;
  /** Chest height, for talking to; follows the friend around, out of reach while riding. */
  position: Vec3;
  riding: boolean;
  /** Sit in a vehicle: seat is the hip position inside `parent`. */
  getIn: (parent: THREE.Object3D, seat: { x: number; y: number; z: number; pose: AvatarPose }) => void;
  getOut: (x: number, y: number, z: number) => void;
  reset: () => void;
  /** Out of sight while a real friend plays them. */
  setPlayed: (played: boolean) => void;
  update: (time: number, dt: number, player: Vec3) => void;
}

/** `spot` puts the friend at their place on the real map. */
export function buildFriend(spot?: { stand: [number, number, number]; car: [number, number, number]; yaw: number } | null): Friend {
  const home = spot ? { x: spot.stand[0], y: spot.stand[1], z: spot.stand[2] } : HOME;
  const group = new THREE.Group();
  const slab = (w: number, d: number, x: number, z: number): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), new THREE.MeshStandardMaterial({ color: '#b9b4aa', roughness: 0.92 }));
    mesh.position.set(x, 0.005, z);
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  if (!spot) slab(4.6, 10.4, 8.8, -52.2); // driveway
  if (!spot) slab(6.5, 3.2, 3.2, -52); // front yard, up to the driveway

  const rig = buildAvatar(FRIEND_LOOK);
  const position: Vec3 = { x: 0, y: 0, z: 0 };
  const collider: AABBCollider = { id: 'friend', minX: 0, maxX: 0, minZ: 0, maxZ: 0, minY: 0, maxY: 1.8 };
  let pose: AvatarPose = 'stand';
  let played = false;

  const place = (x: number, y: number, z: number): void => {
    const far = friend.riding ? 1e6 : 0; // no body in the way, and nobody to talk to, while riding
    Object.assign(position, { x: x + far, y: y + 1.2, z });
    Object.assign(collider, { minX: x + far - 0.28, maxX: x + far + 0.28, minZ: z - 0.28, maxZ: z + 0.28, minY: y, maxY: y + 1.8 });
  };

  const friend: Friend = {
    group,
    colliders: [collider],
    home,
    carSpawn: spot ? { pos: spot.car, yaw: spot.yaw } : CAR_SPAWN,
    position,
    riding: false,
    getIn: (parent, seat) => {
      friend.riding = true;
      pose = seat.pose;
      parent.add(rig.root);
      rig.root.position.set(seat.x, seat.y - rig.hipHeight, seat.z);
      rig.root.rotation.y = 0;
      place(0, 0, 0);
    },
    getOut: (x, y, z) => {
      friend.riding = false;
      pose = 'stand';
      group.add(rig.root);
      rig.root.position.set(x, y, z);
      place(x, y, z);
    },
    reset: () => {
      if (played) return;
      friend.getOut(home.x, home.y, home.z);
      rig.root.rotation.y = Math.PI;
    },
    setPlayed: (by) => {
      if (by === played) return;
      played = by;
      if (!by) return friend.reset();
      friend.riding = true;
      rig.root.removeFromParent();
      place(0, 0, 0);
    },
    update: (time, dt, player) => {
      poseAvatar(rig, pose, 0, time, dt);
      if (friend.riding) return;
      const dx = player.x - position.x;
      const dz = player.z - position.z;
      // Turns to whoever comes close, otherwise watches the road
      const want = Math.hypot(dx, dz) < 9 ? Math.atan2(-dx, -dz) : Math.PI;
      const diff = Math.atan2(Math.sin(want - rig.root.rotation.y), Math.cos(want - rig.root.rotation.y));
      rig.root.rotation.y += diff * Math.min(1, dt * 5);
    },
  };
  friend.reset();
  return friend;
}
