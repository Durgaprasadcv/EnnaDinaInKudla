import * as THREE from 'three';
import type { Anchor, VehicleId } from '../core/types';
import { CONFIG } from '../core/config';
import { CarController } from './carController';

/** The friend's white seven-seat electric SUV: about 4.74 x 1.90 x 1.75 m, 2.76 m wheelbase. No badges. */
export class FriendCarController extends CarController {
  override readonly id: VehicleId = 'friend';
  override readonly displayName: string = 'XEV 9S';

  constructor(spawnAnchor: Anchor) {
    super(spawnAnchor, CONFIG.friend);
  }

  protected override buildMesh(): void {
    const white = new THREE.MeshStandardMaterial({ color: '#f3f5f6', roughness: 0.25, metalness: 0.1 });
    const black = new THREE.MeshStandardMaterial({ color: '#15181b', roughness: 0.45 });
    const glass = new THREE.MeshStandardMaterial({
      color: '#1a2630', roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.5, depthWrite: false,
    });
    const led = new THREE.MeshBasicMaterial({ color: '#f4fbff' });
    const smoked = new THREE.MeshBasicMaterial({ color: '#8e1420' });
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0): void => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      this.bodyTilt.add(mesh);
    };

    box(1.84, 0.62, 4.5, white, 0, 0.78, 0); // body
    box(1.86, 0.16, 4.56, black, 0, 0.44, 0); // lower cladding
    box(1.76, 0.1, 1.15, white, 0, 1.12, -1.6, 0.06); // bonnet
    for (const x of [-0.93, 0.93]) {
      for (const z of [-1.38, 1.38]) box(0.05, 0.2, 0.95, black, x, 0.76, z); // wheel arches
      for (const z of [-0.35, 0.75]) box(0.02, 0.03, 0.2, black, x, 0.98, z); // flush door handles
      box(0.13, 0.11, 0.1, white, x * 1.02, 1.2, -0.92); // mirrors
    }

    // Long three-row cabin with a near-upright tail
    box(1.62, 0.52, 3.05, glass, 0, 1.38, 0.6);
    box(1.56, 0.6, 0.05, glass, 0, 1.37, -1.06, 0.6); // raked windscreen
    for (const x of [-0.8, 0.8]) for (const z of [-0.72, 0.2, 1.15, 2.08]) box(0.06, 0.54, 0.1, black, x, 1.38, z);
    box(1.66, 0.09, 2.95, white, 0, 1.69, 0.72);
    box(1.4, 0.02, 1.9, black, 0, 1.745, 0.6); // glass roof panel
    box(1.6, 0.05, 0.25, black, 0, 1.68, 2.28); // rear spoiler

    // Closed electric-car nose with slim lamps
    box(1.5, 0.2, 0.05, black, 0, 0.6, -2.27);
    for (const x of [-0.7, 0.7]) {
      box(0.36, 0.06, 0.04, led, x, 0.98, -2.26);
      box(0.06, 0.26, 0.04, led, x * 1.22, 0.84, -2.26);
    }
    box(1.6, 0.1, 0.04, smoked, 0, 1.0, 2.27); // full-width smoked tail-lamp
    box(1.5, 0.22, 0.05, black, 0, 0.58, 2.27);

    this.addDriver(black, 1.18, -0.42);
    this.addWheels(0.82, 1.38);
  }
}
