import * as THREE from 'three';
import type { Anchor, InputState, VehicleId } from '../core/types';
import { CONFIG } from '../core/config';
import { VehicleBase, type VehicleParams } from './vehicleBase';

function makeWheel(): THREE.Group {
  const wheel = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.24, 18),
    new THREE.MeshStandardMaterial({ color: '#1d2024', roughness: 0.9 })
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.255, 12),
    new THREE.MeshStandardMaterial({ color: '#cfd6de', metalness: 0.85, roughness: 0.25 })
  );
  rim.rotation.z = Math.PI / 2;
  wheel.add(rim);

  return wheel;
}

export class CarController extends VehicleBase {
  readonly id: VehicleId = 'car';
  readonly displayName: string = 'Jimny';

  private wheels: THREE.Group[] = [];
  private frontPivots: THREE.Group[] = [];
  private targetPitch = 0;
  private targetRoll = 0;

  constructor(spawnAnchor: Anchor, params: VehicleParams = CONFIG.car) {
    super(spawnAnchor, params);
    this.buildMesh();
  }

  protected buildMesh(): void {
    // Boxy 5-door off-roader: kinetic yellow body, black roof, flares and bumpers. Nose faces -Z.
    const paint = new THREE.MeshStandardMaterial({ color: '#c6e13a', roughness: 0.3, metalness: 0.15 }); // kinetic yellow (lime), from the owner's video
    const black = new THREE.MeshStandardMaterial({ color: '#1c1f22', roughness: 0.7 });
    const glass = new THREE.MeshStandardMaterial({
      color: '#20303e', roughness: 0.1, metalness: 0.6,
      transparent: true, opacity: 0.45, depthWrite: false, // see the driver through the windows
    });
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      this.bodyTilt.add(mesh);
      return mesh;
    };

    box(1.6, 0.6, 3.9, paint, 0, 0.78, 0);            // lower body
    box(1.62, 0.14, 2.1, black, 0, 0.5, 0);           // side sills
    for (const fx of [-0.82, 0.82]) {
      for (const fz of [-1.32, 1.32]) box(0.1, 0.2, 0.98, black, fx, 0.74, fz); // fender flares
    }
    box(1.68, 0.22, 0.2, black, 0, 0.52, -1.98);      // front bumper
    box(1.68, 0.22, 0.2, black, 0, 0.52, 1.98);       // rear bumper

    // Cabin: yellow pillars, black roof, glass all round
    for (const px of [-0.76, 0.76]) {
      for (const pz of [-1.08, -0.1, 0.78, 1.66]) box(0.08, 0.64, 0.09, paint, px, 1.4, pz);
    }
    box(1.58, 0.08, 2.86, black, 0, 1.74, 0.29);      // roof
    box(1.5, 0.6, 2.8, glass, 0, 1.4, 0.29);          // side and rear glass
    box(1.46, 0.6, 0.05, glass, 0, 1.4, -1.12, -0.1); // upright windscreen
    box(1.56, 0.06, 0.9, paint, 0, 1.09, -1.5);       // flat bonnet

    // Slotted black grille with round headlights
    box(1.0, 0.3, 0.05, black, 0, 0.88, -1.96);
    for (let i = -2; i <= 2; i++) box(0.04, 0.24, 0.02, paint, i * 0.17, 0.88, -1.99);
    const lampMat = new THREE.MeshBasicMaterial({ color: '#fff7d6' });
    const chrome = new THREE.MeshStandardMaterial({ color: '#cfd6de', metalness: 0.9, roughness: 0.2 });
    for (const sx of [-0.62, 0.62]) {
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 18), chrome);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx, 0.88, -1.96);
      this.bodyTilt.add(ring);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 18), lampMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(sx, 0.88, -1.975);
      this.bodyTilt.add(lamp);
    }

    // Tail lamps low in the rear bumper, spare wheel on the tailgate
    const tailMat = new THREE.MeshBasicMaterial({ color: '#ff2e2e' });
    for (const sx of [-0.7, 0.7]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.04), tailMat);
      tl.position.set(sx, 0.55, 2.09);
      this.bodyTilt.add(tl);
    }
    const spare = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.11, 10, 22), black);
    spare.position.set(0, 1.0, 2.07);
    spare.castShadow = true;
    this.bodyTilt.add(spare);

    for (const sx of [-0.86, 0.86]) box(0.14, 0.12, 0.08, black, sx, 1.18, -0.98); // mirrors

    this.addDriver(black, 1.22, -0.36);
    this.addWheels(0.74, 1.32);
  }

  /** Driver behind the wheel, matching the first-person seat offset. */
  protected addDriver(black: THREE.Material, wheelY: number, wheelZ: number): void {
    const x = this.params.fpOffset.x;
    this.addRider('drive', x, 0.8, wheelZ + 0.58);
    const steering = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 8, 20), black);
    steering.position.set(x, wheelY, wheelZ);
    steering.rotation.x = -0.45;
    this.bodyTilt.add(steering);
  }

  /** Wheels sit on the group, not the tilting body, so they stay grounded. */
  protected addWheels(halfTrack: number, halfBase: number): void {
    const wheelPositions: Array<[number, number, boolean]> = [
      [-halfTrack, -halfBase, true],
      [halfTrack, -halfBase, true],
      [-halfTrack, halfBase, false],
      [halfTrack, halfBase, false],
    ];
    for (const [wx, wz, isFront] of wheelPositions) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.36, wz);
      const wheel = makeWheel();
      wheel.scale.setScalar(1.06);
      pivot.add(wheel);
      this.group.add(pivot);
      this.wheels.push(wheel);
      if (isFront) this.frontPivots.push(pivot);
    }
  }

  protected override onDynamics(accel: number, speedNorm: number, _dt: number): void {
    // Nose lifts slightly on acceleration, dips on braking
    this.targetPitch = THREE.MathUtils.clamp(accel * 0.0045, -0.055, 0.045);
    // Body leans outward subtly on turns
    this.targetRoll = THREE.MathUtils.clamp(-this.steerAngle * speedNorm * 0.045, -0.055, 0.055);
  }

  protected override updateVisuals(dt: number, _input: InputState | null): void {
    // Spin wheels proportionally to velocity
    const spinDelta = -(this.speed / 0.36) * dt;
    for (const w of this.wheels) {
      w.rotation.x += spinDelta;
    }
    // Turn front wheel pivots visually
    for (const p of this.frontPivots) {
      p.rotation.y = this.steerAngle * 0.42;
    }
    // Smooth suspension tilt
    this.bodyTilt.rotation.x += (this.targetPitch - this.bodyTilt.rotation.x) * Math.min(1, dt * 7);
    this.bodyTilt.rotation.z += (this.targetRoll - this.bodyTilt.rotation.z) * Math.min(1, dt * 7);
    if (!this.isOccupied) {
      this.targetPitch = 0;
      this.targetRoll = 0;
    }
  }
}
