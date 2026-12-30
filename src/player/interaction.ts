import * as THREE from 'three';
import type { AABBCollider, Interactable, Vec3 } from '../core/types';
import { CONFIG } from '../core/config';
import { rayIntoFootprint } from './collision';

export class InteractionSystem {
  private interactables: Interactable[] = [];
  private currentTarget: Interactable | null = null;
  private lookDir = new THREE.Vector3();
  private projected = new THREE.Vector3();
  private sight = new THREE.Ray();
  private bounds = new THREE.Box3();
  private hit = new THREE.Vector3();

  register(item: Interactable): void {
    this.interactables.push(item);
  }

  getCurrentTarget(): Interactable | null {
    return this.currentTarget;
  }

  update(playerPos: Vec3, camera: THREE.PerspectiveCamera, active: boolean, blockers: readonly AABBCollider[]): Interactable | null {
    if (!active) {
      this.currentTarget = null;
      return null;
    }

    camera.updateMatrixWorld();
    camera.getWorldDirection(this.lookDir);
    this.lookDir.y = 0;
    if (this.lookDir.lengthSq() > 1e-6) {
      this.lookDir.normalize();
    }

    let best: Interactable | null = null;
    let bestScore = -Infinity;

    for (const item of this.interactables) {
      if (item.available?.() === false) continue;
      const dx = item.position.x - playerPos.x;
      const dz = item.position.z - playerPos.z;
      if (Math.abs(item.position.y - playerPos.y) > 1.5) continue; // on another level
      const distHoriz = Math.hypot(dx, dz);
      // Kitchen targets are arm's reach, so they stay quiet from the next room
      // Kitchen things and vehicle doors are arm's reach, so they stay quiet from the next room or the next door
      const maxRange = item.kind === 'kitchen' || item.kind === 'vehicle_door' ? item.radius : Math.max(CONFIG.player.interactDistance, item.radius);
      if (distHoriz > maxRange) continue;

      const inv = distHoriz > 0.001 ? 1 / distHoriz : 0;
      const align = dx * inv * this.lookDir.x + dz * inv * this.lookDir.z;

      if (!this.isVisible(item, camera, blockers)) continue;
      if (item.kind === 'key_car' || item.kind === 'key_bike') {
        this.projected.set(item.position.x, item.position.y, item.position.z).project(camera);
        const aimError = Math.hypot(this.projected.x * camera.aspect, this.projected.y * 0.55);
        if (this.projected.z < -1 || this.projected.z > 1 || aimError > 0.24) continue;
        const score = 10 - aimError;
        if (score > bestScore) {
          bestScore = score;
          best = item;
        }
        continue;
      }

      // Seats and kitchen things need a deliberate look: the chair is right beside the desk keys.
      if (!item.kind.startsWith('vehicle_') && align < 0.6) continue;

      // Larger subjects use proximity and camera heading.
      // Places to rest give way to vehicles and the desk chair.
      const score = -distHoriz * 1.15 + align * 0.65 - (item.kind === 'seat' ? 10 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    this.currentTarget = best;
    return best;
  }

  private isVisible(item: Interactable, camera: THREE.PerspectiveCamera, blockers: readonly AABBCollider[]): boolean {
    const { x, y, z } = item.position;
    // Aim at the body of large subjects instead of their ground-level anchor.
    const targetY = item.kind.startsWith('vehicle_') ? y + 0.7 : y;
    this.sight.origin.copy(camera.position);
    this.sight.direction.set(x, targetY, z).sub(camera.position);
    const distance = this.sight.direction.length();
    if (distance < 0.001) return true;
    this.sight.direction.divideScalar(distance);
    return !blockers.some((box) => {
      if (box.poly) {
        const t = rayIntoFootprint(this.sight.origin, this.sight.direction, box);
        return t !== null && t > 0 && t < distance - 0.04;
      }
      this.bounds.min.set(box.minX, box.minY ?? 0, box.minZ);
      this.bounds.max.set(box.maxX, box.maxY ?? 3, box.maxZ);
      return !this.bounds.containsPoint(this.sight.origin) &&
        this.sight.intersectBox(this.bounds, this.hit) !== null &&
        this.hit.distanceTo(this.sight.origin) < distance - 0.04;
    });
  }

  tryInteract(): boolean {
    if (!this.currentTarget || this.currentTarget.available?.() === false) return false;
    this.currentTarget.interact();
    return true;
  }
}
