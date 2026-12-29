import * as THREE from 'three';
import type { Interactable, Vec3 } from '../core/types';
import { CONFIG } from '../core/config';

export class InteractionSystem {
  private interactables: Interactable[] = [];
  private currentTarget: Interactable | null = null;
  private lookDir = new THREE.Vector3();

  register(item: Interactable): void {
    this.interactables.push(item);
  }

  getCurrentTarget(): Interactable | null {
    return this.currentTarget;
  }

  update(playerPos: Vec3, camera: THREE.PerspectiveCamera, active: boolean): Interactable | null {
    if (!active) {
      this.currentTarget = null;
      return null;
    }

    camera.getWorldDirection(this.lookDir);
    this.lookDir.y = 0;
    if (this.lookDir.lengthSq() > 1e-6) {
      this.lookDir.normalize();
    }

    let best: Interactable | null = null;
    let bestScore = -Infinity;

    for (const item of this.interactables) {
      const dx = item.position.x - playerPos.x;
      const dz = item.position.z - playerPos.z;
      const distHoriz = Math.hypot(dx, dz);
      const maxRange = Math.max(CONFIG.player.interactDistance, item.radius);
      if (distHoriz > maxRange) continue;

      const inv = distHoriz > 0.001 ? 1 / distHoriz : 0;
      const align = dx * inv * this.lookDir.x + dz * inv * this.lookDir.z;

      // Third-person interaction uses player proximity primarily, camera heading as tie-breaker.
      const score = -distHoriz * 1.15 + align * 0.65;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    this.currentTarget = best;
    return best;
  }

  tryInteract(): boolean {
    if (!this.currentTarget) return false;
    this.currentTarget.interact();
    return true;
  }
}
