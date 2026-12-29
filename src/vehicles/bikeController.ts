import * as THREE from 'three';
import type { Anchor, InputState, VehicleId } from '../core/types';
import { CONFIG } from '../core/config';
import { VehicleBase } from './vehicleBase';

function makeBikeWheel(): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.TorusGeometry(0.19, 0.075, 10, 22),
    new THREE.MeshStandardMaterial({ color: '#1b1f23', roughness: 0.9 })
  );
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: '#2a2e33', metalness: 0.6, roughness: 0.35 })
  );
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  return g;
}

export class BikeController extends VehicleBase {
  readonly id: VehicleId = 'bike';
  readonly displayName = 'Scooter';

  private wheels: THREE.Group[] = [];
  private forkPivot = new THREE.Group();
  private targetLean = 0;

  constructor(spawnAnchor: Anchor) {
    super(spawnAnchor, CONFIG.bike);
    this.buildMesh();
  }

  private buildMesh(): void {
    // Family electric scooter: white front apron, red side panels, long black seat. Nose faces -Z.
    const red = new THREE.MeshStandardMaterial({ color: '#c8341f', roughness: 0.3, metalness: 0.35 });
    const white = new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.3, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: '#23272b', roughness: 0.7 });
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, parent: THREE.Object3D = this.bodyTilt) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };

    box(0.34, 0.1, 0.62, dark, 0, 0.3, -0.08);          // flat floorboard
    box(0.44, 0.34, 0.86, red, 0, 0.5, 0.45);            // rear body under the seat
    box(0.42, 0.14, 0.82, dark, 0, 0.3, 0.45);           // lower skirt
    box(0.36, 0.12, 0.8, dark, 0, 0.73, 0.36);           // seat
    box(0.3, 0.16, 0.08, dark, 0, 0.84, 0.8, -0.2);      // pillion backrest
    box(0.44, 0.78, 0.14, white, 0, 0.66, -0.44, 0.22); // front apron
    box(0.34, 0.6, 0.06, dark, 0, 0.6, -0.35, 0.22);    // inner leg shield
    box(0.3, 0.12, 0.04, white, 0, 0.6, 0.88);           // tail panel
    const tailLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.05, 0.03),
      new THREE.MeshBasicMaterial({ color: '#ff2b2b' })
    );
    tailLight.position.set(0, 0.68, 0.9);
    this.bodyTilt.add(tailLight);

    // Rear wheel
    const rearWheel = makeBikeWheel();
    rearWheel.position.set(0, 0.26, 0.62);
    this.bodyTilt.add(rearWheel);
    this.wheels.push(rearWheel);

    // Steering column: white handlebar cover, bars, mirrors, headlight, red mudguard, front wheel
    this.forkPivot.position.set(0, 1.0, -0.55);
    box(0.56, 0.1, 0.18, white, 0, 0.02, 0.02, 0, this.forkPivot);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.72, 8), dark);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.03, 0.08);
    this.forkPivot.add(bar);
    for (const sx of [-0.24, 0.24]) {
      box(0.015, 0.2, 0.015, dark, sx, 0.13, 0.06, 0, this.forkPivot);
      box(0.11, 0.07, 0.03, dark, sx * 1.15, 0.24, 0.06, 0, this.forkPivot);
    }
    const headlight = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.07, 0.05),
      new THREE.MeshBasicMaterial({ color: '#fff8db' })
    );
    headlight.position.set(0, -0.02, -0.08);
    this.forkPivot.add(headlight);
    for (const sx of [-0.08, 0.08]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8), dark);
      fork.position.set(sx, -0.38, -0.08);
      fork.rotation.x = 0.24;
      this.forkPivot.add(fork);
    }
    box(0.16, 0.05, 0.42, red, 0, -0.47, -0.17, 0.1, this.forkPivot);
    const frontWheel = makeBikeWheel();
    frontWheel.position.set(0, -0.74, -0.17);
    this.forkPivot.add(frontWheel);
    this.wheels.push(frontWheel);
    this.bodyTilt.add(this.forkPivot);

    // The player's own avatar rides upright, feet on the floorboard, with a helmet on
    const rider = this.addRider('scooter', 0, 0.82, 0.32);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 14, 12),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.25, metalness: 0.2 })
    );
    helmet.position.set(0, 0.74, 0);
    helmet.scale.set(1, 1.05, 1.1);
    helmet.castShadow = true;
    rider.body.add(helmet);
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.08, 0.05),
      new THREE.MeshStandardMaterial({ color: '#1a202c', roughness: 0.15, metalness: 0.7 })
    );
    visor.position.set(0, 0.73, -0.14);
    rider.body.add(visor);
  }

  protected override onExit(): void {
    this.targetLean = 0;
  }

  protected override onDynamics(_accel: number, speedNorm: number, _dt: number): void {
    // Lean into the turn smoothly (positive steer = left = positive Z tilt)
    this.targetLean = THREE.MathUtils.clamp(
      this.steerAngle * speedNorm * CONFIG.bike.maxLeanRad,
      -CONFIG.bike.maxLeanRad,
      CONFIG.bike.maxLeanRad
    );
  }

  protected override updateVisuals(dt: number, _input: InputState | null): void {
    const spinDelta = -(this.speed / 0.26) * dt;
    for (const w of this.wheels) {
      w.rotation.x += spinDelta;
    }
    this.forkPivot.rotation.y = this.steerAngle * 0.36;

    // Smooth lean angle (subtle parked kickstand lean when unoccupied)
    const restLean = this.isOccupied ? this.targetLean : 0.08;
    this.bodyTilt.rotation.z += (restLean - this.bodyTilt.rotation.z) * Math.min(1, dt * 8.5);
  }
}
