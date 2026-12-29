import * as THREE from 'three';
import type { Interactable, KeyId } from '../core/types';
import { GameStore } from '../core/events';
import { CONFIG } from '../core/config';

interface KeyMeshBundle {
  id: KeyId;
  root: THREE.Group;
  halo: THREE.Mesh;
  baseY: number;
}

function createKeyFobMesh(color: string): THREE.Group {
  const g = new THREE.Group();

  // Key ring
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.032, 0.006, 8, 20),
    new THREE.MeshStandardMaterial({ color: '#d8dee4', metalness: 0.9, roughness: 0.2 })
  );
  ring.position.y = 0.035;
  g.add(ring);

  // Colored fob
  const fob = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.115, 0.024),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.25,
    })
  );
  fob.position.y = -0.04;
  fob.castShadow = true;
  g.add(fob);

  // Metal blade
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.095, 0.008),
    new THREE.MeshStandardMaterial({ color: '#cfd6dd', metalness: 0.9, roughness: 0.2 })
  );
  blade.position.set(0.012, -0.14, 0);
  g.add(blade);

  // Small button accent
  const btn = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.026, 0.028),
    new THREE.MeshStandardMaterial({ color: '#1e2329', roughness: 0.4 })
  );
  btn.position.set(0, -0.03, 0);
  g.add(btn);

  return g;
}

export class KeysManager {
  readonly group = new THREE.Group();
  private keys: Record<KeyId, KeyMeshBundle>;
  private store: GameStore;

  constructor(hookPosition: THREE.Vector3, store: GameStore) {
    this.store = store;
    this.group.name = 'keys_on_hook';

    const makeBundle = (id: KeyId, offsetX: number, color: string): KeyMeshBundle => {
      const root = new THREE.Group();
      const baseY = hookPosition.y - 0.05;
      root.position.set(hookPosition.x + offsetX, baseY, hookPosition.z - 0.055);
      root.add(createKeyFobMesh(color));

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.095, 0.125, 24),
        new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
        })
      );
      halo.position.set(0, -0.04, -0.02);
      root.add(halo);

      this.group.add(root);
      return { id, root, halo, baseY };
    };

    this.keys = {
      car: makeBundle('car', -CONFIG.world.keyHookOffsetX, '#ef473a'),
      bike: makeBundle('bike', CONFIG.world.keyHookOffsetX, '#3b9eff'),
    };

    store.events.on('keyChanged', () => this.syncVisibility());
    this.syncVisibility();
  }

  getInteractables(): Interactable[] {
    return (['car', 'bike'] as KeyId[]).map((id) => {
      const bundle = this.keys[id];
      const label = id === 'car' ? 'Car Keys' : 'Scooter Keys';
      return {
        id: `key_${id}`,
        kind: id === 'car' ? 'key_car' : 'key_bike',
        position: {
          x: bundle.root.position.x,
          y: bundle.baseY,
          z: bundle.root.position.z,
        },
        radius: 2.8,
        getPrompt: () => {
          if (this.store.heldKey === id) return `Holding ${label} (E to hang back)`;
          if (this.store.heldKey !== null) return `E — Swap for ${label}`;
          return `E — Pick up ${label}`;
        },
        interact: () => {
          if (this.store.heldKey === id) {
            this.store.setHeldKey(null);
            this.store.showNotice(`Hung ${label} back on the hook`);
          } else {
            const swapped = this.store.heldKey !== null;
            this.store.setHeldKey(id);
            this.store.showNotice(
              swapped
                ? `Swapped to ${label} (other key returned to hook)`
                : `Picked up ${label}! Head outside to the driveway.`
            );
          }
        },
      };
    });
  }

  syncVisibility(): void {
    this.keys.car.root.visible = this.store.heldKey !== 'car';
    this.keys.bike.root.visible = this.store.heldKey !== 'bike';
  }

  reset(): void {
    this.store.setHeldKey(null);
    this.syncVisibility();
  }

  update(time: number): void {
    for (const id of ['car', 'bike'] as KeyId[]) {
      const bundle = this.keys[id];
      if (!bundle.root.visible) continue;
      const phase = id === 'car' ? 0 : Math.PI * 0.8;
      bundle.root.position.y = bundle.baseY + Math.sin(time * 2.4 + phase) * 0.015;
      bundle.root.rotation.y = Math.sin(time * 1.6 + phase) * 0.14;
      const scale = 1 + Math.sin(time * 3.0 + phase) * 0.08;
      bundle.halo.scale.set(scale, scale, 1);
    }
  }
}
