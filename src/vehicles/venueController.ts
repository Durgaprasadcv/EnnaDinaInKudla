import * as THREE from 'three';
import type { Anchor, VehicleId } from '../core/types';
import { CONFIG } from '../core/config';
import { CarController } from './carController';

const PAINT = '#4482c4'; // like Hyundai's Denim Blue, matched by eye in the game's light; change it here to match the real car

/** The other friend's compact SUV: about 4.0 x 1.77 x 1.62 m, 2.5 m wheelbase. No badges. */
export class VenueController extends CarController {
  override readonly id: VehicleId = 'venue';
  override readonly displayName: string = 'Venue';

  constructor(spawnAnchor: Anchor) {
    super(spawnAnchor, CONFIG.venue);
  }

  protected override buildMesh(): void {
    const paint = new THREE.MeshStandardMaterial({ color: PAINT, roughness: 0.3, metalness: 0.15 });
    const black = new THREE.MeshStandardMaterial({ color: '#17191c', roughness: 0.5 });
    const steel = new THREE.MeshStandardMaterial({ color: '#c9d0d6', roughness: 0.3, metalness: 0.8 });
    const glass = new THREE.MeshStandardMaterial({
      color: '#1a2630', roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.5, depthWrite: false,
    });
    const head = this.lamp('head', '#fdf8e6'), tail = this.lamp('tail', '#c8182a'), reverse = this.lamp('reverse', '#f4f4f0');
    const turn = { left: this.lamp('left', '#f0a020'), right: this.lamp('right', '#f0a020') };
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0): void => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      this.bodyTilt.add(mesh);
    };

    box(1.7, 0.56, 3.82, paint, 0, 0.78, 0); // body
    box(1.74, 0.17, 3.9, black, 0, 0.45, 0); // lower cladding
    box(1.6, 0.12, 0.95, paint, 0, 1.09, -1.36, 0.04); // high, flat bonnet
    for (const x of [-0.86, 0.86]) {
      for (const z of [-1.25, 1.25]) box(0.05, 0.18, 0.86, black, x, 0.76, z); // wheel arches
      for (const z of [-0.2, 0.68]) box(0.03, 0.03, 0.16, steel, x, 0.95, z); // door handles
      box(0.13, 0.12, 0.1, paint, x * 1.03, 1.17, -0.76); // mirrors
      box(0.04, 0.04, 2.0, steel, x * 0.8, 1.66, 0.45); // roof rails
    }

    // Upright cabin with a thick rear pillar and a short tail
    box(1.5, 0.48, 2.42, glass, 0, 1.33, 0.5);
    box(1.44, 0.56, 0.05, glass, 0, 1.32, -0.82, 0.55); // windscreen
    for (const x of [-0.74, 0.74]) {
      for (const z of [-0.5, 0.3, 1.02]) box(0.06, 0.5, 0.09, black, x, 1.33, z);
      box(0.07, 0.5, 0.4, paint, x, 1.33, 1.52);
    }
    box(1.54, 0.09, 2.4, paint, 0, 1.6, 0.52);
    box(1.4, 0.05, 0.2, paint, 0, 1.6, 1.8); // spoiler

    // Wide dark grille between slim lamps on top and square headlamps set low in the bumper
    box(1.16, 0.32, 0.05, black, 0, 0.78, -1.93);
    for (let i = -3; i <= 3; i++) for (const y of [0.7, 0.84]) box(0.09, 0.05, 0.02, steel, i * 0.155, y, -1.96);
    box(0.8, 0.09, 0.04, steel, 0, 0.42, -1.96); // skid plate
    for (const sx of [-1, 1]) {
      const side = sx < 0 ? turn.left : turn.right;
      box(0.3, 0.05, 0.04, side, sx * 0.68, 1.0, -1.92);
      box(0.22, 0.2, 0.05, head, sx * 0.71, 0.75, -1.93);
      box(0.12, 0.26, 0.05, tail, sx * 0.76, 0.92, 1.92);
      box(0.12, 0.07, 0.05, side, sx * 0.76, 0.74, 1.92);
      box(0.12, 0.05, 0.05, reverse, sx * 0.76, 0.66, 1.92);
    }
    box(1.4, 0.04, 0.04, tail, 0, 1.0, 1.93); // light bar across the tailgate
    const plate = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.6 }); // blank: no number
    box(0.5, 0.11, 0.02, plate, 0, 0.53, -1.97);
    box(0.5, 0.11, 0.02, plate, 0, 0.72, 1.94);
    box(0.8, 0.09, 0.04, steel, 0, 0.42, 1.96);

    this.addDriver(black, 1.12, -0.36);
    this.addWheels(0.76, 1.25);
  }
}
