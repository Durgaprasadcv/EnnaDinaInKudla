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

  // Five-spoke alloy: a dark well, spokes and a centre cap on each face
  const alloy = new THREE.MeshStandardMaterial({ color: '#c3cad2', metalness: 0.85, roughness: 0.28 });
  const well = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.25, 16), new THREE.MeshStandardMaterial({ color: '#2a2e33', roughness: 0.6 }));
  well.rotation.z = Math.PI / 2;
  wheel.add(well);
  for (const face of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.17, 0.045), alloy);
      spoke.rotation.x = (k / 5) * Math.PI * 2;
      spoke.position.set(face * 0.122, Math.cos(spoke.rotation.x) * 0.085, Math.sin(spoke.rotation.x) * 0.085);
      wheel.add(spoke);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12), alloy);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = face * 0.125;
    wheel.add(cap);
  }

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
    box(1.42, 0.24, 0.5, black, 0, 1.06, -0.92);      // dashboard
    box(1.62, 0.14, 2.1, black, 0, 0.5, 0);           // side sills
    for (const fx of [-0.82, 0.82]) {
      for (const fz of [-1.32, 1.32]) box(0.1, 0.2, 0.98, black, fx, 0.74, fz); // fender flares
    }
    box(1.68, 0.22, 0.2, black, 0, 0.52, -1.98);      // front bumper
    box(1.68, 0.22, 0.2, black, 0, 0.52, 1.98);       // rear bumper

    // Cabin: yellow pillars, black roof, glass all round
    for (const px of [-0.76, 0.76]) {
      for (const pz of [-1.08, -0.1, 0.78, 1.66]) box(0.08, 0.64, 0.09, paint, px, 1.4, pz);
      box(0.03, 0.5, 0.82, glass, px, 1.38, 1.22);    // quarter windows behind the rear doors
    }
    box(1.58, 0.08, 2.86, black, 0, 1.74, 0.29);      // roof
    box(1.44, 0.5, 0.03, glass, 0, 1.38, 1.69);       // rear window
    box(1.46, 0.6, 0.05, glass, 0, 1.4, -1.12, -0.1); // upright windscreen

    // Four side doors hinged at their front edges: the front ones swing as you get in or out,
    // the rear ones open and close by hand
    for (const side of [1, -1] as const) {
      for (const [hingeZ, length, rear] of [[-1.06, 0.94, false], [-0.08, 0.84, true]] as const) {
        box(0.006, 0.56, length - 0.02, black, side * 0.802, 0.8, hingeZ + length / 2); // dark door opening behind it
        const door = new THREE.Group();
        door.position.set(side * 0.805, 0, hingeZ);
        const part = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
          mesh.position.set(x, y, z);
          mesh.castShadow = true;
          door.add(mesh);
        };
        part(0.05, 0.6, length, paint, side * 0.025, 0.8, length / 2);              // door skin
        part(0.03, 0.5, length - 0.08, glass, side * 0.005, 1.38, length / 2);     // door window
        part(0.04, 0.04, length, black, side * 0.005, 1.65, length / 2);            // window frame
        part(0.03, 0.03, 0.16, black, side * 0.06, 0.95, length - 0.16);            // handle
        this.bodyTilt.add(door);
        this.addDoor(door, side, rear, length);
      }
    }
    box(1.56, 0.06, 0.9, paint, 0, 1.09, -1.5);       // flat bonnet

    // Slotted black grille with round headlights
    box(1.0, 0.3, 0.05, black, 0, 0.88, -1.96);
    for (let i = -2; i <= 2; i++) box(0.04, 0.24, 0.02, paint, i * 0.17, 0.88, -1.99);
    const lampMat = this.lamp('head', '#fff6d8');
    // Indicators front and rear; they blink on the side you steer toward
    const indicator = { left: this.lamp('left', '#f0a020'), right: this.lamp('right', '#f0a020') };
    for (const sx of [-0.62, 0.62]) {
      const m = sx < 0 ? indicator.left : indicator.right;
      box(0.12, 0.06, 0.04, m, sx, 0.68, -2.0);
      box(0.12, 0.05, 0.04, m, sx * 1.13, 0.64, 2.09);
    }
    const plate = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.6 }); // blank: no number
    box(0.52, 0.12, 0.02, plate, 0, 0.52, -2.09);
    box(0.52, 0.12, 0.02, plate, 0, 0.72, 2.11);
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
    const tailMat = this.lamp('tail', '#e8231f');
    const reverseMat = this.lamp('reverse', '#f4f4f0');
    for (const sx of [-0.7, 0.7]) {
      box(0.16, 0.1, 0.04, tailMat, sx - Math.sign(sx) * 0.02, 0.55, 2.09);
      box(0.06, 0.1, 0.04, reverseMat, sx + Math.sign(sx) * 0.1, 0.55, 2.09);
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
