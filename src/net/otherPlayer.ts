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
  private readonly bubble = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  private saidFor = 0; // seconds the bubble still shows
  private phase = 0;

  constructor() {
    this.bubble.center.set(0.5, 0); // grows upwards
    this.group.visible = false;
    this.bubble.visible = false;
    this.group.add(this.rig.root, this.tag, this.bubble);
  }

  /** Call every frame. `mine` are your own vehicles: theirs, parked at the same place, is left out. `borrowed`: you have the keys of their car. */
  update(seen: { spot: Spot; away: boolean } | null, name: string, role: Role, dt: number, time: number, eye: THREE.Vector3, mine: Record<VehicleId, VehicleBase>, borrowed: boolean): void {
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
    if (role !== 'home') mine[role].group.visible = borrowed || mine[role].isOccupied || !this.vehicles[role]?.group.visible;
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
    this.saidFor -= dt;
    this.bubble.visible = this.saidFor > 0 && !inside;
    this.bubble.position.copy(this.tag.position);
    this.bubble.position.y += size * 0.18;
    this.bubble.scale.set(size * 3.8, size * 1.9, 1);
  }

  /** What they typed, over their head for a while. */
  say(text: string): void {
    this.saidFor = 5 + text.length * 0.06;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '600 52px system-ui, sans-serif';
    const fits = (line: string): boolean => ctx.measureText(line).width <= 880;
    const lines = [''];
    for (const word of text.split(' ')) {
      const line = `${lines[lines.length - 1]} ${word}`.trim();
      if (fits(line)) lines[lines.length - 1] = line;
      else lines.push(word);
    }
    if (!lines[0]) lines.shift();
    if (lines.length > 5) lines.splice(5, Infinity, '…');
    const w = Math.min(960, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 72), h = lines.length * 64 + 36, top = 480 - h;
    ctx.fillStyle = 'rgba(252, 245, 228, 0.95)';
    ctx.beginPath();
    ctx.roundRect((1024 - w) / 2, top, w, h, 34);
    ctx.moveTo(488, 478);
    ctx.lineTo(512, 508);
    ctx.lineTo(536, 478);
    ctx.fill();
    ctx.fillStyle = '#1a2826';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, 512, top + 18 + 32 + i * 64, 900));
    this.paint(this.bubble, canvas);
  }

  private paint(sprite: THREE.Sprite, canvas: HTMLCanvasElement): void {
    sprite.material.map?.dispose();
    sprite.material.map = new THREE.CanvasTexture(canvas);
    sprite.material.map.colorSpace = THREE.SRGBColorSpace;
    sprite.material.needsUpdate = true;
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
    this.paint(this.tag, canvas);
  }
}
