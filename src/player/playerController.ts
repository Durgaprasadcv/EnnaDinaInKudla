import * as THREE from 'three';
import type { AABBCollider, Anchor, InputState, KeyId } from '../core/types';
import { CONFIG } from '../core/config';
import { resolveCircleCollisions } from './collision';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

function isInsideHouse(x: number, z: number): boolean {
  return x >= -5.6 && x <= 5.6 && z >= -5.6 && z <= 3.95;
}

export class PlayerController {
  readonly position = new THREE.Vector3();
  readonly avatar = new THREE.Group();

  // Camera orbit heading (yaw=0 looks toward -Z)
  yaw = 0;
  pitch = 0;
  private avatarYaw = 0;

  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private heldKeyBadge: THREE.Mesh;
  private walkPhase = 0;

  private seatedAnchor: Anchor;
  private standPosition: THREE.Vector3;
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
    this.heldKeyBadge = this.buildAvatar();
    this.resetToDesk();
  }

  private buildAvatar(): THREE.Mesh {
    this.avatar.name = 'player_avatar';

    const skinMat = new THREE.MeshStandardMaterial({ color: '#c68b59', roughness: 0.78 });
    const hairMat = new THREE.MeshStandardMaterial({ color: '#241e1b', roughness: 0.85 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#1f7a8c', roughness: 0.72 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.82 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: '#e6e8eb', roughness: 0.65 });

    // Torso (front faces -Z to match yaw=0 convention)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.24), shirtMat);
    torso.position.set(0, 1.07, 0);
    torso.castShadow = true;
    this.avatar.add(torso);

    // Head & hair
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.3), skinMat);
    head.position.set(0, 1.56, 0);
    head.castShadow = true;
    this.avatar.add(head);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.32), hairMat);
    hair.position.set(0, 1.71, 0.01);
    hair.castShadow = true;
    this.avatar.add(hair);

    // Legs
    const setupLeg = (pivot: THREE.Group, x: number): void => {
      pivot.position.set(x, 0.78, 0);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.19), pantsMat);
      leg.position.set(0, -0.34, 0);
      leg.castShadow = true;
      pivot.add(leg);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.1, 0.26), shoeMat);
      shoe.position.set(0, -0.73, -0.04);
      shoe.castShadow = true;
      pivot.add(shoe);
      this.avatar.add(pivot);
    };
    setupLeg(this.leftLeg, -0.12);
    setupLeg(this.rightLeg, 0.12);

    // Arms
    const setupArm = (pivot: THREE.Group, x: number): void => {
      pivot.position.set(x, 1.32, 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), shirtMat);
      arm.position.set(0, -0.22, 0);
      arm.castShadow = true;
      pivot.add(arm);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skinMat);
      hand.position.set(0, -0.5, 0);
      pivot.add(hand);
      this.avatar.add(pivot);
    };
    setupArm(this.leftArm, -0.31);
    setupArm(this.rightArm, 0.31);

    // Small glowing fob in right hand indicating held key
    const keyBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.11, 0.04),
      new THREE.MeshStandardMaterial({
        color: '#ef473a',
        emissive: '#ef473a',
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    keyBadge.position.set(0, -0.59, -0.06);
    keyBadge.visible = false;
    this.rightArm.add(keyBadge);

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
    this.avatar.visible = false;
  }

  isTransitioning(): boolean {
    return this.transitioning;
  }

  beginStandUp(colliders: AABBCollider[], onComplete: () => void): void {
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

    const endCam = this.computeFollowCameraPos(colliders);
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

  private computeFollowCameraPos(colliders: AABBCollider[]): THREE.Vector3 {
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

    const maxDist = CONFIG.player.followDistance;
    const minDist = CONFIG.player.followMinDistance;

    // Simple ray-march pull-in against solid colliders so camera never sits behind a wall
    let chosenDist: number = maxDist;
    const steps = 16;
    const margin = 0.22;
    for (let i = 1; i <= steps; i++) {
      const d = (maxDist * i) / steps;
      const sx = pivot.x + dirX * d;
      const sz = pivot.z + dirZ * d;
      let hit = false;
      for (const box of colliders) {
        // Ignore low furniture/walls so third-person camera looks smoothly over them
        if (box.maxY !== undefined && box.maxY < 1.35) continue;
        if (
          sx >= box.minX - margin &&
          sx <= box.maxX + margin &&
          sz >= box.minZ - margin &&
          sz <= box.maxZ + margin
        ) {
          hit = true;
          break;
        }
      }
      if (hit) {
        chosenDist = Math.max(minDist, d - maxDist / steps);
        break;
      }
    }

    const outX = pivot.x + dirX * chosenDist;
    let outY = pivot.y + dirY * chosenDist;
    const outZ = pivot.z + dirZ * chosenDist;

    // Keep camera below ceiling slab when inside the house footprint
    if (isInsideHouse(pivot.x, pivot.z) || isInsideHouse(outX, outZ)) {
      outY = Math.min(outY, CONFIG.player.houseCeilingY);
    }
    outY = Math.max(0.45, outY);

    return new THREE.Vector3(outX, outY, outZ);
  }

  private syncAvatarTransform(dt: number, moving: boolean, sprinting: boolean): void {
    this.avatar.position.copy(this.position);
    this.avatar.rotation.y = this.avatarYaw;

    if (moving) {
      this.walkPhase += dt * (sprinting ? 13.5 : 9.2);
      const swing = Math.sin(this.walkPhase) * (sprinting ? 0.65 : 0.44);
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.75;
      this.rightArm.rotation.x = this.heldKeyBadge.visible ? -0.35 : swing * 0.75;
    } else {
      const damp = Math.min(1, dt * 12);
      this.leftLeg.rotation.x *= 1 - damp;
      this.rightLeg.rotation.x *= 1 - damp;
      this.leftArm.rotation.x *= 1 - damp;
      const rightRest = this.heldKeyBadge.visible ? -0.32 : 0;
      this.rightArm.rotation.x += (rightRest - this.rightArm.rotation.x) * damp;
    }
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
    colliders: AABBCollider[],
    camera: THREE.PerspectiveCamera
  ): void {
    if (this.transitioning) {
      this.updateTransition(dt, camera);
      return;
    }

    this.avatar.visible = true;

    // Mouse orbit from pointer-locked deltas (zero when not pointer-locked)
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
    this.position.x += moveX * speed * dt;
    this.position.z += moveZ * speed * dt;

    resolveCircleCollisions(this.position, CONFIG.player.radius, colliders);

    const inHouse =
      this.position.x >= -5.6 &&
      this.position.x <= 5.6 &&
      this.position.z >= -5.6 &&
      this.position.z <= 3.9;
    const targetFloorY = inHouse ? CONFIG.world.floorY : CONFIG.world.groundY;
    this.position.y += (targetFloorY - this.position.y) * Math.min(1, dt * 12);

    this.syncAvatarTransform(dt, moving, input.sprint);

    const camPos = this.computeFollowCameraPos(colliders);
    camera.position.copy(camPos);
    camera.lookAt(
      this.position.x,
      this.position.y + CONFIG.player.followPivotHeight,
      this.position.z
    );
  }
}
