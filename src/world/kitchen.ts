import * as THREE from 'three';
import type { Interactable } from '../core/types';
import { keepMoving } from './mergeStatic';

export interface Kitchen {
  interactables: Interactable[];
  /** Set by the game to show a short message. */
  notify: (message: string) => void;
  update: (time: number) => void;
  reset: () => void;
}

const CHAI_SECONDS = 5;

function box(parent: THREE.Object3D, size: [number, number, number], pos: [number, number, number], color: string, glow = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: glow })
  );
  mesh.position.set(...pos);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Fridge door, chai on the stove and a running tap, placed on the layout's fridge and counters. */
export function buildKitchen(parent: THREE.Object3D, floorY: number): Kitchen {
  const g = keepMoving(new THREE.Group());
  g.position.y = floorY;
  parent.add(g);

  // Fridge: a lit shelf panel on the front, hidden by a door hinged at the wall side
  box(g, [0.57, 1.5, 0.01], [8.1, 0.88, -5.57], '#f4f8ff', 0.5);
  for (const y of [0.5, 0.9, 1.3]) {
    box(g, [0.57, 0.02, 0.06], [8.1, y, -5.54], '#b8c4cc');
    ['#e2574c', '#f3c65f', '#4c8a4a'].forEach((color, i) => box(g, [0.09, 0.14, 0.05], [7.93 + i * 0.17, y + 0.08, -5.54], color));
  }
  const door = new THREE.Group();
  door.position.set(7.78, 0.86, -5.5);
  box(door, [0.64, 1.66, 0.04], [0.32, 0, 0], '#c3c8cc');
  box(door, [0.03, 0.5, 0.04], [0.58, 0.1, 0.04], '#6d747a');
  g.add(door);

  // Stove, chai pan and glass on the east counter
  box(g, [0.46, 0.04, 0.7], [12.15, 0.9, -4.9], '#22262a');
  const flame = box(g, [0.16, 0.02, 0.16], [12.15, 0.93, -4.9], '#3f8cff', 1.5);
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.12, 14), new THREE.MeshStandardMaterial({ color: '#b9bec4', metalness: 0.7, roughness: 0.3 }));
  pan.position.set(12.15, 1.0, -4.9);
  g.add(pan);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.1, 12), new THREE.MeshStandardMaterial({ color: '#b5703a', roughness: 0.35 }));
  glass.position.set(12.0, 0.93, -4.4);
  g.add(glass);
  const steam = [0, 1, 2].map(() => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false }));
    g.add(puff);
    return puff;
  });

  // Sink under the window on the south counter
  box(g, [0.56, 0.02, 0.4], [10.8, 0.885, -3.42], '#8f979e');
  box(g, [0.04, 0.3, 0.04], [10.8, 1.03, -3.2], '#d3d8dc');
  box(g, [0.04, 0.04, 0.2], [10.8, 1.18, -3.28], '#d3d8dc');
  const water = box(g, [0.025, 0.27, 0.025], [10.8, 1.03, -3.37], '#9fd8f2', 0.3);

  let fridgeOpen = false;
  let tapOn = false;
  let chai: 'none' | 'brewing' | 'ready' = 'none';
  let now = 0;
  let last = 0;
  let readyAt = 0;

  const kitchen: Kitchen = {
    notify: () => {},
    interactables: [
      {
        id: 'fridge',
        kind: 'kitchen',
        position: { x: 8.1, y: floorY + 1, z: -5.4 },
        radius: 1.8,
        getPrompt: () => (fridgeOpen ? 'E — Close fridge' : 'E — Open fridge'),
        interact: () => {
          fridgeOpen = !fridgeOpen;
        },
      },
      {
        id: 'stove',
        kind: 'kitchen',
        position: { x: 11.95, y: floorY + 1.1, z: -4.9 },
        radius: 1.8,
        getPrompt: () => (chai === 'none' ? 'E — Make chai' : chai === 'brewing' ? 'Chai is brewing…' : 'E — Drink chai'),
        interact: () => {
          if (chai === 'none') {
            chai = 'brewing';
            readyAt = now + CHAI_SECONDS;
          } else if (chai === 'ready') {
            chai = 'none';
            kitchen.notify('Ahh, good chai');
          }
        },
      },
      {
        id: 'tap',
        kind: 'kitchen',
        position: { x: 10.8, y: floorY + 1.1, z: -3.6 },
        radius: 1.8,
        getPrompt: () => (tapOn ? 'E — Turn off tap' : 'E — Turn on tap'),
        interact: () => {
          tapOn = !tapOn;
        },
      },
    ],
    update: (time) => {
      const dt = Math.min(0.05, Math.max(0, time - last));
      last = now = time;
      if (chai === 'brewing' && now >= readyAt) {
        chai = 'ready';
        kitchen.notify('Chai is ready');
      }
      door.rotation.y += ((fridgeOpen ? -1.55 : 0) - door.rotation.y) * Math.min(1, dt * 8);
      water.visible = tapOn;
      flame.visible = chai === 'brewing';
      glass.visible = chai === 'ready';
      steam.forEach((puff, i) => {
        puff.visible = chai !== 'none';
        const t = (time * 0.5 + i / 3) % 1;
        const [x, y, z] = chai === 'ready' ? [12.0, 0.98, -4.4] : [12.15, 1.08, -4.9];
        puff.position.set(x + Math.sin(time * 2 + i) * 0.03, y + t * 0.45, z);
        puff.scale.setScalar((chai === 'ready' ? 0.5 : 1) * (0.5 + t));
        (puff.material as THREE.MeshBasicMaterial).opacity = 0.4 * (1 - t);
      });
    },
    reset: () => {
      fridgeOpen = tapOn = false;
      chai = 'none';
    },
  };
  kitchen.update(0);
  return kitchen;
}
