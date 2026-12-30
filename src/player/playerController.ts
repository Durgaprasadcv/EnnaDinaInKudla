import * as THREE from 'three';
import type { AABBCollider, InputState, KeyId, SeatSpec, Vec3, WorldSnapshot } from '../core/types';
import { buildAvatar, poseAvatar, type AvatarPose, type AvatarRig, type Look } from '../core/avatar';
import { CONFIG } from '../core/config';
import { rayIntoFootprint, stepOnFoot, type Air } from './collision';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

// Indoors the camera pulls in close, so it looks over the right shoulder; otherwise the body hides what you aim at.
const INDOOR_SHOULDER = 0.45;
const CAMERA_FLOOR_CLEARANCE = 0.35;

/** Somewhere to sit or lie: the desk chair or any layout seat. standTurn is added to stand.yaw on getting up. */
export type Seat = Pick<SeatSpec, 'seat' | 'stand' | 'eyeHeight' | 'pitch'> & { standTurn?: number };

export class PlayerController {
  readonly position = new THREE.Vector3();
  private readonly rig: AvatarRig;
  readonly avatar: THREE.Group;

  // Camera orbit heading (yaw=0 looks toward -Z)
  yaw = 0;
  pitch = 0;
  private avatarYaw = 0;

  private keyBadges: Record<KeyId, THREE.Mesh>;
  private walkPhase = 0;
  private animationTime = 0;
  /** Walking up to a vehicle and stepping in; the game hands over to the seated rider when it ends. */
  private boarding: {
    from: THREE.Vector3; door: THREE.Vector3; seat: THREE.Vector3;
    walkTime: number; t: number; yaw: number; pose: AvatarPose; onDone: () => void;
    out?: THREE.Vector3; // stepping out: where to walk to after rising from the seat
  } | null = null;

  private at: Seat; // current or last seat
  readonly seatShift = new THREE.Vector3(); // moves the seated eye, for the swing
  private currentCamDist: number = CONFIG.player.followDistance;
  private shoulder = 0;
  private readonly focus = new THREE.Vector3(); // point the follow camera looks at
  private readonly orbitRay = new THREE.Ray();
  private readonly orbitBox = new THREE.Box3();
  private readonly orbitHit = new THREE.Vector3();
  private transitioning = false;
  private transitionBlockers: readonly AABBCollider[] = [];
  private transitionProgress = 0;
  private transitionToSeat = false;
  private readonly air: Air = { vy: null };
  private transitionStartPos = new THREE.Vector3();
  private transitionEndPos = new THREE.Vector3();
  private transitionStartLook = new THREE.Vector3();
  private transitionEndLook = new THREE.Vector3();
  private onTransitionComplete: (() => void) | null = null;

  constructor(private readonly desk: Seat, look?: Look) {
    this.rig = buildAvatar(look);
    this.avatar = this.rig.root;
    this.at = desk;
    this.avatar.name = 'player_avatar';
    this.keyBadges = { car: this.buildKeyFob('#ef473a'), bike: this.buildKeyFob('#3b9eff'), friend: this.buildKeyFob('#f3f5f6'), venue: this.buildKeyFob('#79a9dc') };
    this.resetToDesk();
  }

  private buildKeyFob(color: string): THREE.Mesh {
    const keyBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.11, 0.04),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    keyBadge.position.set(0, -0.045, -0.055);
    keyBadge.visible = false;
    this.rig.hand.add(keyBadge);

    return keyBadge;
  }

  /** Call every frame: a key just picked up shows in the hand for a moment, then goes into the pocket. */
  setHeldKeys(keys: readonly KeyId[]): void {
    if (keys.length !== this.keyCount) {
      this.pocketAt = keys.length > this.keyCount ? performance.now() + 1500 : 0;
      this.keyCount = keys.length;
    }
    const inHand = performance.now() < this.pocketAt ? keys[keys.length - 1] : null;
    for (const [id, badge] of Object.entries(this.keyBadges)) badge.visible = id === inHand;
  }
  /** Something from the kitchen is in the hand. */
  carrying = false;

  /** Where a carried thing belongs, and which way the body faces. */
  handAt(out: THREE.Vector3): number {
    this.rig.hand.getWorldPosition(out);
    return this.avatarYaw;
  }

  /** How the body looks right now, for the other player. */
  showing(): { yaw: number; pose: AvatarPose } {
    return { yaw: this.avatarYaw, pose: this.pose };
  }
  private pose: AvatarPose = 'stand';

  private keyCount = 0;
  private pocketAt = 0;

  setAvatarVisible(visible: boolean): void {
    this.avatar.visible = visible;
  }

  resetToDesk(): void {
    this.boarding = null;
    this.at = this.desk;
    this.air.vy = null;
    this.seatShift.set(0, 0, 0);
    this.transitioning = false;
    this.transitionProgress = 0;
    this.onTransitionComplete = null;
    this.position.set(
      this.at.seat.pos[0],
      this.at.seat.pos[1],
      this.at.seat.pos[2]
    );
    this.yaw = this.at.seat.yaw;
    this.avatarYaw = this.at.seat.yaw;
    this.pitch = this.at.pitch;
    this.walkPhase = 0;
    this.currentCamDist = CONFIG.player.followDistance;
    this.avatar.visible = false;
  }

  isTransitioning(): boolean {
    return this.transitioning || this.boarding !== null;
  }

  beginStandUp(world: WorldSnapshot, onComplete: () => void): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.transitionBlockers = world.cameraBlockers;
    this.transitionToSeat = false;
    this.transitionProgress = 0;

    // Start from current first-person seated view
    this.transitionStartPos.copy(this.position).add(this.seatShift);
    this.transitionStartPos.y += this.at.eyeHeight;
    this.seatShift.set(0, 0, 0);
    this.transitionStartLook.set(
      this.transitionStartPos.x - Math.sin(this.yaw) * 4,
      this.transitionStartPos.y + Math.sin(this.pitch) * 4,
      this.transitionStartPos.z - Math.cos(this.yaw) * 4
    );

    // End in third-person follow camera behind standing avatar
    this.position.set(...this.at.stand.pos);
    this.yaw = this.at.stand.yaw + (this.at.standTurn ?? 0);
    this.avatarYaw = this.yaw;
    this.pitch = CONFIG.player.followDefaultPitch;
    this.syncAvatarTransform(0, false, false);
    this.avatar.visible = true;

    const endCam = this.computeFollowCameraPos(world, 0, true);
    this.transitionEndPos.copy(endCam);
    this.transitionEndLook.copy(this.focus);

    this.onTransitionComplete = onComplete;
  }

  beginSitDown(seat: Seat, world: WorldSnapshot, camera: THREE.PerspectiveCamera, onComplete: () => void): void {
    if (this.transitioning) return;
    this.at = seat;
    this.air.vy = null;
    this.transitionBlockers = world.cameraBlockers;
    this.transitioning = true;
    this.transitionToSeat = true;
    this.transitionProgress = 0;

    this.transitionStartPos.copy(camera.position);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    this.transitionStartLook.copy(camera.position).addScaledVector(dir, 4);

    this.transitionEndPos.set(
      this.at.seat.pos[0],
      this.at.seat.pos[1] + this.at.eyeHeight,
      this.at.seat.pos[2]
    );
    this.yaw = this.at.seat.yaw;
    this.pitch = this.at.pitch;
    this.transitionEndLook.set(
      this.transitionEndPos.x - Math.sin(this.yaw) * 4,
      this.transitionEndPos.y + Math.sin(this.pitch) * 4,
      this.transitionEndPos.z - Math.cos(this.yaw) * 4
    );
    this.avatar.visible = false;
    this.onTransitionComplete = onComplete;
  }

  placeAt(x: number, y: number, z: number, yaw: number): void {
    this.boarding = null;
    this.transitioning = false;
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.avatarYaw = yaw;
    this.pitch = CONFIG.player.followDefaultPitch;
    this.walkPhase = 0;
    this.air.vy = null;
    this.syncAvatarTransform(0, false, false);
    this.avatar.visible = true;
  }

  /** Walk to the vehicle's door (or the scooter's side), then turn and sit into the seat; onDone hands over. */
  beginBoarding(path: { door: Vec3; seat: Vec3; yaw: number; pose: AvatarPose }, onDone: () => void): void {
    const door = new THREE.Vector3(path.door.x, path.door.y, path.door.z);
    const walk = Math.hypot(door.x - this.position.x, door.z - this.position.z);
    this.boarding = {
      from: this.position.clone(), door, seat: new THREE.Vector3(path.seat.x, path.seat.y, path.seat.z),
      walkTime: Math.min(0.7, Math.max(0.15, walk / 2.6)), t: 0, yaw: path.yaw, pose: path.pose, onDone,
    };
  }

  /** The step-in played backwards: rise from the seat, step out by the door, walk clear to `to`. */
  beginAlighting(path: { door: Vec3; seat: Vec3; yaw: number; pose: AvatarPose }, to: Vec3): void {
    const door = new THREE.Vector3(path.door.x, path.door.y, path.door.z);
    const out = new THREE.Vector3(to.x, to.y, to.z);
    this.position.set(path.seat.x, path.seat.y, path.seat.z);
    this.avatarYaw = path.yaw;
    this.avatar.visible = true;
    this.boarding = {
      from: door, door, seat: this.position.clone(), out,
      walkTime: Math.min(0.6, Math.max(0.15, door.distanceTo(out) / 2.6)), t: 0, yaw: path.yaw, pose: path.pose, onDone: () => {},
    };
    poseAvatar(this.rig, path.pose, 0, this.animationTime, 1); // start seated
  }

  private updateBoarding(dt: number, world: WorldSnapshot, camera: THREE.PerspectiveCamera): void {
    const b = this.boarding!;
    const STEP_IN = 0.6;
    b.t += dt;
    let pose: AvatarPose = 'walk';
    if (b.out) {
      if (b.t < STEP_IN) {
        // Rise out of the seat and step down beside the door
        const k = b.t / STEP_IN, e = k * k * (3 - 2 * k);
        this.position.lerpVectors(b.seat, b.door, e);
        pose = k < 0.45 ? b.pose : 'stand';
      } else {
        // Then walk clear to where the game puts you
        const k = Math.min(1, (b.t - STEP_IN) / b.walkTime);
        this.position.lerpVectors(b.door, b.out, k);
        const dx = b.out.x - b.door.x, dz = b.out.z - b.door.z;
        if (Math.hypot(dx, dz) > 0.05) this.avatarYaw = lerpAngle(this.avatarYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 12));
        this.walkPhase += dt * Math.PI * 2 * (CONFIG.player.walkSpeed / 2.2);
      }
    } else if (b.t < b.walkTime) {
      // Walk up to the door, facing where we're going
      this.position.lerpVectors(b.from, b.door, b.t / b.walkTime);
      const dx = b.door.x - b.from.x, dz = b.door.z - b.from.z;
      if (Math.hypot(dx, dz) > 0.05) this.avatarYaw = lerpAngle(this.avatarYaw, Math.atan2(-dx, -dz), Math.min(1, dt * 14));
      this.walkPhase += dt * Math.PI * 2 * (CONFIG.player.walkSpeed / 2.2);
    } else {
      // Turn to face forward and settle into the seat
      const k = Math.min(1, (b.t - b.walkTime) / STEP_IN);
      const e = k * k * (3 - 2 * k);
      this.position.lerpVectors(b.door, b.seat, e);
      this.avatarYaw = lerpAngle(this.avatarYaw, b.yaw, Math.min(1, dt * 10));
      pose = k < 0.35 ? 'stand' : b.pose;
    }
    this.avatar.position.copy(this.position);
    this.avatar.rotation.y = this.avatarYaw;
    this.animationTime += dt;
    this.pose = pose;
    poseAvatar(this.rig, pose, this.walkPhase, this.animationTime, dt);
    camera.position.copy(this.computeFollowCameraPos(world, dt));
    camera.lookAt(this.focus);
    if (b.t >= b.walkTime + STEP_IN) {
      if (b.out) this.position.copy(b.out);
      this.boarding = null;
      b.onDone();
    }
  }

  /** How far a camera-sized probe travels from `from` before meeting a blocker. */
  private clearance(from: THREE.Vector3, dir: THREE.Vector3, max: number, blockers: readonly AABBCollider[]): number {
    const radius = CONFIG.player.cameraRadius;
    let clear = max;
    this.orbitRay.origin.copy(from);
    this.orbitRay.direction.copy(dir);
    for (const box of blockers) {
      if (box.poly) {
        // Rotated real-map buildings: test their true outline, then keep the lens a camera-width off the wall
        if (box.maxX + radius < Math.min(from.x, from.x + dir.x * clear) || box.minX - radius > Math.max(from.x, from.x + dir.x * clear) ||
            box.maxZ + radius < Math.min(from.z, from.z + dir.z * clear) || box.minZ - radius > Math.max(from.z, from.z + dir.z * clear)) continue;
        const t = rayIntoFootprint(from, dir, box);
        if (t !== null) clear = Math.min(clear, Math.max(0, t - radius - 0.02));
        continue;
      }
      this.orbitBox.min.set(box.minX, box.minY ?? 0, box.minZ);
      this.orbitBox.max.set(box.maxX, box.maxY ?? 3, box.maxZ);
      this.orbitBox.expandByScalar(radius);
      // The focus can be inside the padded margin next to a wall.
      // Let the camera move away from the wall, but prevent crossing the wall itself.
      if (this.orbitBox.containsPoint(from)) {
        this.orbitBox.min.addScalar(radius);
        this.orbitBox.max.addScalar(-radius);
      }
      if (this.orbitBox.containsPoint(from)) return 0;
      const hit = this.orbitRay.intersectBox(this.orbitBox, this.orbitHit);
      if (hit) clear = Math.min(clear, Math.max(0, hit.distanceTo(from) - 0.02));
    }
    return clear;
  }

  private computeFollowCameraPos(world: WorldSnapshot, dt: number, snap = false): THREE.Vector3 {
    const { x, y, z } = this.position;
    const focus = this.focus.set(x, y + CONFIG.player.followPivotHeight, z);
    const headY = focus.y;
    const indoors = world.indoorRects.some(
      (r) => headY > r.floorY && headY < r.ceilingY && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ
    );

    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const sideRoom = this.clearance(focus, right, INDOOR_SHOULDER, world.cameraBlockers);
    const side = indoors ? sideRoom : 0;
    this.shoulder += (side - this.shoulder) * (snap ? 1 : Math.min(1, dt * 8));
    if (this.shoulder > sideRoom) this.shoulder = sideRoom; // never lean into a wall's padding
    focus.addScaledVector(right, this.shoulder);

    // Offset opposite to camera forward (-sin(yaw)*cosP, -sinP, -cos(yaw)*cosP)
    const cosP = Math.cos(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cosP, Math.sin(this.pitch), Math.cos(this.yaw) * cosP);
    let clearDist = this.clearance(focus, dir, CONFIG.player.followDistance, world.cameraBlockers);

    // Trace the floor outward from the feet, so a stair rising behind the player shortens the view
    // and a level overhead is never mistaken for ground.
    const step = 0.4;
    let floor = y;
    let gap = CONFIG.player.followPivotHeight - CAMERA_FLOOR_CLEARANCE;
    for (let d = step; d < clearDist + step; d += step) {
      floor = world.groundHeightAt(focus.x + dir.x * d, focus.z + dir.z * d, floor) ?? CONFIG.world.groundY;
      const next = headY + dir.y * d - floor - CAMERA_FLOOR_CLEARANCE;
      if (next < 0) {
        clearDist = Math.min(clearDist, d - step + (step * gap) / (gap - next));
        break;
      }
      gap = next;
    }

    // Pull in at once, or the lens spends frames beyond a wall. Ease back out gently.
    // The result stays on the swept ray: moving it afterwards could put it through something.
    this.currentCamDist = snap ? clearDist : Math.min(clearDist, this.currentCamDist + (clearDist - this.currentCamDist) * Math.min(1, dt * 6.5));
    return focus.clone().addScaledVector(dir, this.currentCamDist);
  }

  private syncAvatarTransform(dt: number, moving: boolean, sprinting: boolean): void {
    this.avatar.position.copy(this.position);
    this.avatar.rotation.y = this.avatarYaw;

    this.animationTime += dt;
    // Cadence follows ground speed so feet don't skate (stride ~2.2 m walking, ~2.8 m running)
    if (moving) this.walkPhase += dt * Math.PI * 2 * (sprinting ? CONFIG.player.sprintSpeed / 2.8 : CONFIG.player.walkSpeed / 2.2);
    this.pose = this.air.vy !== null ? 'jump' : moving ? (sprinting ? 'run' : 'walk') : 'stand';
    poseAvatar(
      this.rig,
      this.pose,
      this.walkPhase,
      this.animationTime,
      dt,
      this.carrying || Object.values(this.keyBadges).some((badge) => badge.visible)
    );
  }

  updateTransition(dt: number, camera: THREE.PerspectiveCamera): void {
    if (!this.transitioning) return;
    this.transitionProgress = Math.min(
      1,
      this.transitionProgress + dt / CONFIG.player.transitionDuration
    );
    const t = this.transitionProgress;
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    // Keep the glide in sight of the seat, so it never cuts through a wall or door frame
    const eye = this.transitionToSeat ? this.transitionEndPos : this.transitionStartPos;
    const way = new THREE.Vector3().lerpVectors(this.transitionStartPos, this.transitionEndPos, eased).sub(eye);
    const reach = way.length();
    if (reach > 0) way.divideScalar(reach);
    camera.position.copy(eye).addScaledVector(way, this.clearance(eye, way, reach, this.transitionBlockers));
    const look = new THREE.Vector3().lerpVectors(
      this.transitionStartLook,
      this.transitionEndLook,
      eased
    );
    camera.lookAt(look);

    if (this.transitionProgress >= 1) {
      this.transitioning = false;
      if (this.transitionToSeat) {
        this.position.set(
          this.at.seat.pos[0],
          this.at.seat.pos[1],
          this.at.seat.pos[2]
        );
        this.avatar.visible = false;
      } else {
        this.position.set(...this.at.stand.pos);
        this.avatar.visible = true;
      }
      const cb = this.onTransitionComplete;
      this.onTransitionComplete = null;
      cb?.();
    }
  }

  /** Carry the seated player along, for riding in something that moves. */
  carrySeat(x: number, y: number, z: number, yaw: number): void {
    if (this.transitioning) return;
    this.yaw += yaw - this.at.seat.yaw;
    this.at = { ...this.at, seat: { pos: [x, y, z], yaw } };
    this.position.set(x, y, z);
  }

  /** Where getting up will put the player. */
  setStandSpot(x: number, y: number, z: number, yaw: number): void {
    this.at = { ...this.at, stand: { pos: [x, y, z], yaw } };
  }

  updateSeated(dt: number, time: number, input: InputState, camera: THREE.PerspectiveCamera): void {
    this.avatar.visible = false;
    if (this.transitioning) {
      this.updateTransition(dt, camera);
      return;
    }

    const sens = CONFIG.player.lookSensitivity;
    this.yaw -= input.lookDeltaX * sens;
    this.pitch -= input.lookDeltaY * sens;

    const baseYaw = this.at.seat.yaw;
    const relYaw = Math.atan2(Math.sin(this.yaw - baseYaw), Math.cos(this.yaw - baseYaw));
    const clampedRelYaw = clamp(
      relYaw,
      -CONFIG.player.seatedMaxYawOffset,
      CONFIG.player.seatedMaxYawOffset
    );
    this.yaw = baseYaw + clampedRelYaw;
    this.pitch = clamp(
      this.pitch,
      -CONFIG.player.seatedMaxPitch,
      CONFIG.player.seatedMaxPitch
    );

    const breathe = Math.sin(time * 1.4) * 0.012;
    camera.position.set(
      this.position.x,
      this.position.y + this.at.eyeHeight + breathe,
      this.position.z
    ).add(this.seatShift);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.pitch, this.yaw, 0);
  }

  updateWalking(
    dt: number,
    input: InputState,
    world: WorldSnapshot,
    vehicleColliders: AABBCollider[],
    camera: THREE.PerspectiveCamera
  ): void {
    if (this.transitioning) {
      this.updateTransition(dt, camera);
      return;
    }
    if (this.boarding) {
      this.updateBoarding(dt, world, camera);
      return;
    }

    this.avatar.visible = true;

    // Mouse orbit from pointer-locked deltas or click-and-drag fallback
    const sens = CONFIG.player.lookSensitivity;
    this.yaw -= input.lookDeltaX * sens;
    this.pitch = clamp(
      this.pitch + input.lookDeltaY * sens,
      CONFIG.player.followMinPitch,
      CONFIG.player.followMaxPitch
    );

    // Movement relative to camera orbit heading
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const strafe = -input.turn; // A/Left = +1 -> strafe left (-right)
    let moveX = forwardX * input.forward + rightX * strafe;
    let moveZ = forwardZ * input.forward + rightZ * strafe;
    const mag = Math.hypot(moveX, moveZ);
    const moving = mag > 0.01;
    if (moving) {
      moveX /= mag;
      moveZ /= mag;
      const targetAvatarYaw = Math.atan2(-moveX, -moveZ);
      this.avatarYaw = lerpAngle(this.avatarYaw, targetAvatarYaw, Math.min(1, dt * 12));
    }

    const speed = input.sprint ? CONFIG.player.sprintSpeed : CONFIG.player.walkSpeed;
    const prevX = this.position.x;
    const prevZ = this.position.z;
    const colliders = [...world.solidColliders, ...vehicleColliders];
    if (input.jumpPressed && this.air.vy === null) this.air.vy = CONFIG.player.jumpSpeed;
    stepOnFoot(this.position, moveX * speed * dt, moveZ * speed * dt, dt, colliders, world.groundHeightAt, this.air);

    const translated = Math.hypot(this.position.x - prevX, this.position.z - prevZ) > 0.001;
    this.syncAvatarTransform(dt, translated, input.sprint);

    const camPos = this.computeFollowCameraPos(world, dt, false);
    // Avoid blocking the lens with the character's head when pulled very close to a wall
    this.avatar.visible = this.currentCamDist >= 1.15;
    camera.position.copy(camPos);
    if (this.currentCamDist > 0.001) {
      camera.lookAt(this.focus);
    } else {
      camera.rotation.order = 'YXZ';
      camera.rotation.set(-this.pitch, this.yaw, 0);
    }
  }
}
