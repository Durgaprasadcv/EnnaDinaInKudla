import * as THREE from 'three';
import { buildAvatar, MY_LOOK, poseAvatar, type AvatarPose, type AvatarRig, type Look } from '../core/avatar';
import { CONFIG } from '../core/config';
import type { VehicleId } from '../core/types';
import { BikeController } from '../vehicles/bikeController';
import { CarController } from '../vehicles/carController';
import { FriendCarController } from '../vehicles/friendCarController';
import type { VehicleBase } from '../vehicles/vehicleBase';
import { VenueController } from '../vehicles/venueController';
import { FRIEND_LOOK, VENUE_LOOK } from '../world/friend';
import { isVehicle, type Role, type Spot } from './together';

export const LOOKS: Record<Role, Look> = { home: MY_LOOK, friend: FRIEND_LOOK, venue: VENUE_LOOK };
const MAKE = { car: CarController, bike: BikeController, friend: FriendCarController, venue: VenueController };
const SEATED = 0.42; // how far a sitting figure's feet are below where its standing feet would be

/** The friend you are playing with, in your world: on foot, or in a vehicle of their own. Nothing bumps into them. */
export class OtherPlayer {
  readonly group = new THREE.Group();
  private rig: AvatarRig = buildAvatar(MY_LOOK);
  private role: Role = 'home';
  private vehicles: Partial<Record<VehicleId, VehicleBase>> = {};
  private readonly tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  private tagText = '';
  private phase = 0;

  constructor() {
    this.group.visible = false;
    this.group.add(this.rig.root, this.tag);
  }

  /** Call every frame. `mine` are your own vehicles: theirs, parked at the same place, is left out. */
  update(seen: { spot: Spot; away: boolean } | null, name: string, role: Role, dt: number, time: number, eye: THREE.Vector3, mine: Record<VehicleId, VehicleBase>): void {
    if (!seen) {
      if (this.group.visible) for (const v of Object.values(this.vehicles)) v.group.visible = false; // forget where it was parked
      this.group.visible = false;
      if (this.role !== 'home') mine[this.role].group.visible = true;
      return;
    }
    this.group.visible = true;
    if (role !== this.role) {
      if (this.role !== 'home') mine[this.role].group.visible = true;
      this.become(role);
    }
    const { spot, away } = seen;
    const { place, x, y, z, yaw } = spot;
    const riding = isVehicle(place) ? place : null;
    if (riding) this.vehicle(riding).group.visible = true;
    for (const v of Object.values(this.vehicles)) {
      if (v.id === riding) v.mirror(spot, dt);
      else {
        v.isOccupied = false;
        if (v.position.distanceTo(mine[v.id].position) < 2) v.group.visible = false;
      }
      if (v.group.visible) v.update(dt, null, []);
    }
    // You both start at the same desk: do not fill the view with their back
    const inside = Math.hypot(eye.x - x, eye.z - z) < 0.8 && Math.abs(eye.y - y - 1) < 1.5;
    // Their car is one car: while they are out with it, the one parked in your game is not there
    if (role !== 'home') mine[role].group.visible = mine[role].isOccupied || !this.vehicles[role]?.group.visible;
    this.rig.root.visible = !riding && !inside;
    this.tag.visible = !inside;
    if (!riding) {
      this.rig.root.position.set(x, place === 'sit' ? y - SEATED : y, z);
      this.rig.root.rotation.y = yaw;
      if (place === 'walk') this.phase += dt * Math.PI * 2 * (CONFIG.player.walkSpeed / 2.2);
      if (place === 'run') this.phase += dt * Math.PI * 2 * (CONFIG.player.sprintSpeed / 2.8);
      poseAvatar(this.rig, place as AvatarPose, this.phase, time, dt);
    }
    this.label(away ? `${name} (away)` : name);
    this.tag.position.set(x, y + (riding === 'bike' ? 2.15 : riding ? 2.35 : place === 'sit' ? 1.6 : 2.05), z);
    const size = Math.max(1, eye.distanceTo(this.tag.position) / 9); // still readable down the road
    this.tag.scale.set(size * 1.6, size * 0.3, 1);
  }

  /** Another friend this time. */
  private become(role: Role): void {
    this.role = role;
    for (const v of Object.values(this.vehicles)) v.group.removeFromParent();
    this.vehicles = {};
    this.rig.root.removeFromParent();
    this.rig = buildAvatar(LOOKS[role]);
    this.group.add(this.rig.root);
  }

  private vehicle(id: VehicleId): VehicleBase {
    let v = this.vehicles[id];
    if (!v) {
      v = this.vehicles[id] = new MAKE[id]({ pos: [0, 0, 0], yaw: 0 });
      v.dressRider(LOOKS[this.role]);
      this.group.add(v.group);
    }
    return v;
  }

  private label(text: string): void {
    if (text === this.tagText) return;
    this.tagText = text;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '600 52px system-ui, sans-serif';
    const w = Math.min(500, ctx.measureText(text).width + 44);
    ctx.fillStyle = 'rgba(16, 26, 32, 0.78)';
    ctx.beginPath();
    ctx.roundRect((512 - w) / 2, 8, w, 80, 40);
    ctx.fill();
    ctx.fillStyle = '#ffb45e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 50, 470);
    this.tag.material.map?.dispose();
    this.tag.material.map = new THREE.CanvasTexture(canvas);
    this.tag.material.map.colorSpace = THREE.SRGBColorSpace;
    this.tag.material.needsUpdate = true;
  }
}
