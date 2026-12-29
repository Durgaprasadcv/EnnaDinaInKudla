import * as THREE from 'three';
import type { AABBCollider, Anchor, InputState, KeyId, WorldSnapshot } from '../core/types';
import { buildAvatar, poseAvatar } from '../core/avatar';
import { CONFIG } from '../core/config';
import { resolveCircleCollisions } from './collision';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

export class PlayerController {
  readonly position = new THREE.Vector3();
  private readonly rig = buildAvatar();
  readonly avatar = this.rig.root;

  // Camera orbit heading (yaw=0 looks toward -Z)
  yaw = 0;
  pitch = 0;
  private avatarYaw = 0;

  private heldKeyBadge: THREE.Mesh;
  private walkPhase = 0;
  private animationTime = 0;

  private seatedAnchor: Anchor;
  private standPosition: THREE.Vector3;
  private currentCamDist: number = CONFIG.player.followDistance;
  private readonly orbitRay = new THREE.Ray();
  private readonly orbitBox = new THREE.Box3();
  private readonly orbitHit = new THREE.Vector3();
  private transitioning = false;
  private transitionProgress = 0;
  private transitionToSeat = false;
  private transitionStartPos = new THREE.Vector3();
  private transitionEndPos = new THREE.Vector3();
  private transitionStartLook = new THREE.Vector3();
  private transitionEndLook = new THREE.Vector3();
  private onTransitionComplete: (() => void) | null = null;

  constructor(seatedAnchor: Anchor, standPosition: THREE.Vector3) {
    this.seatedAnchor = seatedAnchor;
    this.standPosition = standPosition.clone();
    this.heldKeyBadge = this.buildKeyFob();
    this.resetToDesk();
  }

  private buildKeyFob(): THREE.Mesh {
    this.avatar.name = 'player_avatar';
    const keyBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.11, 0.04),
      new THREE.MeshStandardMaterial({
        color: '#ef473a',
        emissive: '#ef473a',
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    keyBadge.position.set(0, -0.045, -0.055);
    keyBadge.visible = false;
    this.rig.hand.add(keyBadge);

    return keyBadge;
  }

  setHeldKey(key: KeyId | null): void {
    const mat = this.heldKeyBadge.material as THREE.MeshStandardMaterial;
    if (key === null) {
      this.heldKeyBadge.visible = false;
    } else {
      const hex = key === 'car' ? '#ef473a' : '#3b9eff';
      mat.color.set(hex);
      mat.emissive.set(hex);
      this.heldKeyBadge.visible = true;
    }
  }

  setAvatarVisible(visible: boolean): void {
    this.avatar.visible = visible;
  }

  resetToDesk(): void {
    this.transitioning = false;
    this.transitionProgress = 0;
    this.onTransitionComplete = null;
    this.position.set(
      this.seatedAnchor.pos[0],
      this.seatedAnchor.pos[1],
      this.seatedAnchor.pos[2]
    );
    this.yaw = this.seatedAnchor.yaw;
    this.avatarYaw = this.seatedAnchor.yaw;
    this.pitch = -0.05;
    this.walkPhase = 0;
    this.currentCamDist = CONFIG.player.followDistance;
    this.avatar.visible = false;
  }

  isTransitioning(): boolean {
    return this.transitioning;
  }

  beginStandUp(world: WorldSnapshot, onComplete: () => void): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.transitionToSeat = false;
    this.transitionProgress = 0;

    // Start from current first-person desk view
    this.transitionStartPos.set(
      this.position.x,
      this.position.y + CONFIG.player.eyeHeightSeated,
      this.position.z
    );
    this.transitionStartLook.set(
      this.transitionStartPos.x - Math.sin(this.yaw) * 4,
      this.transitionStartPos.y + Math.sin(this.pitch) * 4,
      this.transitionStartPos.z - Math.cos(this.yaw) * 4
    );

    // End in third-person follow camera behind standing avatar facing toward front door (+Z)
    this.position.copy(this.standPosition);
    this.yaw = Math.PI * 0.88;
    this.avatarYaw = this.yaw;
    this.pitch = CONFIG.player.followDefaultPitch;
    this.syncAvatarTransform(0, false, false);
    this.avatar.visible = true;

    const endCam = this.computeFollowCameraPos(world, 0, true);
    this.transitionEndPos.copy(endCam);
    this.transitionEndLook.set(
      this.position.x,
      this.position.y + CONFIG.player.followPivotHeight,
      this.position.z
    );

    this.onTransitionComplete = onComplete;
  }

  beginSitDown(camera: THREE.PerspectiveCamera, onComplete: () => void): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.transitionToSeat = true;
    this.transitionProgress = 0;

    this.transitionStartPos.copy(camera.position);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    this.transitionStartLook.copy(camera.position).addScaledVector(dir, 4);

    this.transitionEndPos.set(
      this.seatedAnchor.pos[0],
      this.seatedAnchor.pos[1] + CONFIG.player.eyeHeightSeated,
      this.seatedAnchor.pos[2]
    );
    this.yaw = this.seatedAnchor.yaw;
    this.pitch = -0.05;
    this.transitionEndLook.set(
      this.transitionEndPos.x - Math.sin(this.yaw) * 4,
      this.transitionEndPos.y + Math.sin(this.pitch) * 4,
      this.transitionEndPos.z - Math.cos(this.yaw) * 4
    );
    this.avatar.visible = false;
    this.onTransitionComplete = onComplete;
  }

  placeAt(x: number, y: number, z: number, yaw: number): void {
    this.transitioning = false;
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.avatarYaw = yaw;
    this.pitch = CONFIG.player.followDefaultPitch;
    this.walkPhase = 0;
    this.syncAvatarTransform(0, false, false);
    this.avatar.visible = true;
  }

  private computeFollowCameraPos(
    world: WorldSnapshot,
    dt: number,
    snap = false
  ): THREE.Vector3 {
    const pivot = new THREE.Vector3(
      this.position.x,
      this.position.y + CONFIG.player.followPivotHeight,
      this.position.z
    );

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    // Offset opposite to camera forward (-sin(yaw)*cosP, -sinP, -cos(yaw)*cosP)
    const dirX = Math.sin(this.yaw) * cosP;
    const dirY = sinP;
    const dirZ = Math.cos(this.yaw) * cosP;

    const maxDist: number = CONFIG.player.followDistance;
    const radius = CONFIG.player.cameraRadius;
    let clearDist = maxDist;
    this.orbitRay.origin.copy(pivot);
    this.orbitRay.direction.set(dirX, dirY, dirZ);
    for (const box of world.cameraBlockers) {
      this.orbitBox.min.set(box.minX, box.minY ?? 0, box.minZ);
      this.orbitBox.max.set(box.maxX, box.maxY ?? 3, box.maxZ);
      this.orbitBox.expandByScalar(radius);
      // The focus can be inside the padded margin next to a wall.
      // Let the camera move away from the wall, but prevent crossing the wall itself.
      if (this.orbitBox.containsPoint(pivot)) {
        this.orbitBox.min.addScalar(radius);
        this.orbitBox.max.addScalar(-radius);
      }
      if (this.orbitBox.containsPoint(pivot)) {
        clearDist = 0;
        break;
      }
      const hit = this.orbitRay.intersectBox(this.orbitBox, this.orbitHit);
      if (hit) clearDist = Math.min(clearDist, Math.max(0, hit.distanceTo(pivot) - 0.02));
    }

    if (snap || clearDist < this.currentCamDist) {
      // Pull in immediately on obstruction so camera never clips behind walls
      this.currentCamDist = clearDist;
    } else {
      // Ease back out gently when space opens up
      this.currentCamDist += (clearDist - this.currentCamDist) * Math.min(1, dt * 6.5);
    }

    const outX = pivot.x + dirX * this.currentCamDist;
    let outY = pivot.y + dirY * this.currentCamDist;
    const outZ = pivot.z + dirZ * this.currentCamDist;

    // Apply layout-driven ceiling/porch clamp via WorldSnapshot.indoorRects + ceilingY
    const insideIndoor = world.indoorRects.some(
      (r) =>
        (pivot.x >= r.minX - 0.1 &&
          pivot.x <= r.maxX + 0.1 &&
          pivot.z >= r.minZ - 0.1 &&
          pivot.z <= r.maxZ + 0.1) ||
        (outX >= r.minX - 0.1 &&
          outX <= r.maxX + 0.1 &&
          outZ >= r.minZ - 0.1 &&
          outZ <= r.maxZ + 0.1)
    );
    if (insideIndoor) {
      outY = Math.min(outY, world.ceilingY);
    }
    outY = Math.max(0.45, outY);

    return new THREE.Vector3(outX, outY, outZ);
  }

  private syncAvatarTransform(dt: number, moving: boolean, sprinting: boolean): void {
    this.avatar.position.copy(this.position);
    this.avatar.rotation.y = this.avatarYaw;

    this.animationTime += dt;
    // Cadence follows ground speed so feet don't skate (stride ~2.2 m walking, ~2.8 m running)
    if (moving) this.walkPhase += dt * Math.PI * 2 * (sprinting ? CONFIG.player.sprintSpeed / 2.8 : CONFIG.player.walkSpeed / 2.2);
    poseAvatar(
      this.rig,
      moving ? (sprinting ? 'run' : 'walk') : 'stand',
      this.walkPhase,
      this.animationTime,
      dt,
      this.heldKeyBadge.visible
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

    camera.position.lerpVectors(this.transitionStartPos, this.transitionEndPos, eased);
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
          this.seatedAnchor.pos[0],
          this.seatedAnchor.pos[1],
          this.seatedAnchor.pos[2]
        );
        this.avatar.visible = false;
      } else {
        this.position.copy(this.standPosition);
        this.avatar.visible = true;
      }
      const cb = this.onTransitionComplete;
      this.onTransitionComplete = null;
      cb?.();
    }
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

    const baseYaw = this.seatedAnchor.yaw;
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
      this.position.y + CONFIG.player.eyeHeightSeated + breathe,
      this.position.z
    );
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
    this.position.x += moveX * speed * dt;
    this.position.z += moveZ * speed * dt;

    const allColliders = [...world.solidColliders, ...vehicleColliders];
    resolveCircleCollisions(this.position, CONFIG.player.radius, allColliders);

    // Prevent stepping onto non-walkable ground (e.g., coastal ocean)
    const targetFloorY = world.groundHeightAt(this.position.x, this.position.z);
    if (targetFloorY === null) {
      this.position.x = prevX;
      this.position.z = prevZ;
    } else {
      this.position.y += (targetFloorY - this.position.y) * Math.min(1, dt * 12);
    }

    const translated = Math.hypot(this.position.x - prevX, this.position.z - prevZ) > 0.001;
    this.syncAvatarTransform(dt, translated, input.sprint);

    const camPos = this.computeFollowCameraPos(world, dt, false);
    // Avoid blocking the lens with the character's head when pulled very close to a wall
    this.avatar.visible = this.currentCamDist >= 1.15;
    camera.position.copy(camPos);
    if (this.currentCamDist > 0.001) {
      camera.lookAt(this.position.x, this.position.y + CONFIG.player.followPivotHeight, this.position.z);
    } else {
      camera.rotation.order = 'YXZ';
      camera.rotation.set(-this.pitch, this.yaw, 0);
    }
  }
}
