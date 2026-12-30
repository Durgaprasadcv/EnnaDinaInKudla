import * as THREE from 'three';
import type { Anchor, Interactable, KeyId } from '../core/types';
import { GameStore } from '../core/events';

export const KEY_LABEL: Record<KeyId, string> = { car: 'Jimny keys', bike: 'scooter keys', friend: 'XEV 9S keys', venue: 'Venue keys' };

/** Keys that live on the desk; the friends keep their own. */
type DeskKey = 'car' | 'bike';

interface KeyMeshBundle {
  id: DeskKey;
  root: THREE.Group;
  fob: THREE.Group;
  halo: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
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
      emissiveIntensity: 0.6,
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
  private keys: Record<DeskKey, KeyMeshBundle>;
  private store: GameStore;

  constructor(spots: Record<DeskKey, Anchor>, store: GameStore) {
    this.store = store;
    this.group.name = 'keys_on_desk';

    const makeBundle = (id: DeskKey, color: string): KeyMeshBundle => {
      const root = new THREE.Group();
      root.position.set(...spots[id].pos);
      root.rotation.y = spots[id].yaw;
      const fob = createKeyFobMesh(color);
      fob.rotation.x = -Math.PI / 2; // lying flat, blade toward the chair
      fob.position.set(0, 0.02, -0.04);
      fob.scale.setScalar(1.25);
      root.add(fob);

      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.17, 0.205, 32),
        new THREE.MeshBasicMaterial({
          color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.8,
        })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.012;
      root.add(halo);

      this.group.add(root);
      return { id, root, fob, halo };
    };

    this.keys = {
      car: makeBundle('car', '#ef473a'),
      bike: makeBundle('bike', '#3b9eff'),
    };

    store.events.on('keyChanged', () => this.syncVisibility());
    this.syncVisibility();
  }

  getInteractables(): Interactable[] {
    return (['car', 'bike'] as DeskKey[]).map((id) => {
      const bundle = this.keys[id];
      const label = KEY_LABEL[id];
      return {
        id: `key_${id}`,
        kind: id === 'car' ? 'key_car' : 'key_bike',
        position: {
          x: bundle.root.position.x,
          y: bundle.root.position.y,
          z: bundle.root.position.z,
        },
        radius: 2.8,
        getPrompt: () => {
          return this.store.hasKey(id) ? `E — Put ${label} back` : `E — Pick up ${label}`;
        },
        interact: () => {
          const held = this.store.heldKeys;
          if (this.store.hasKey(id)) {
            this.store.setHeldKeys(held.filter((k) => k !== id));
            this.store.showNotice(`Put the ${label} back on your desk`);
          } else {
            this.store.setHeldKeys([...held, id]);
            this.store.showNotice(
              this.store.hasKey(id === 'car' ? 'bike' : 'car')
                ? 'You have both keys. Take either vehicle.'
                : `Picked up the ${label}. You can take the ${KEY_LABEL[id === 'car' ? 'bike' : 'car']} too.`
            );
          }
        },
      };
    });
  }

  syncVisibility(): void {
    for (const { id, fob, halo } of Object.values(this.keys)) {
      fob.visible = !this.store.hasKey(id);
      halo.material.opacity = fob.visible ? 0.8 : 0.25; // a dim ring marks where the held key goes back
    }
  }

  reset(): void {
    this.store.setHeldKeys([]);
  }

  update(time: number): void {
    for (const id of ['car', 'bike'] as DeskKey[]) {
      const bundle = this.keys[id];
      const phase = id === 'car' ? 0 : Math.PI * 0.8;
      const scale = 1 + Math.sin(time * 3.0 + phase) * 0.08;
      bundle.halo.scale.set(scale, scale, 1);
    }
  }
}
