import * as THREE from 'three';
import type { Anchor, InputState, VehicleId } from '../core/types';
import { CONFIG } from '../core/config';
import { VehicleBase } from './vehicleBase';

function makeBikeWheel(): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.085, 10, 22),
    new THREE.MeshStandardMaterial({ color: '#1b1f23', roughness: 0.9 })
  );
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: '#c4cdd6', metalness: 0.85, roughness: 0.25 })
  );
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  return g;
}

export class BikeController extends VehicleBase {
  readonly id: VehicleId = 'bike';
  readonly displayName = 'Bike';

  private wheels: THREE.Group[] = [];
  private forkPivot = new THREE.Group();
  private riderGroup = new THREE.Group();
  private targetLean = 0;

  constructor(spawnAnchor: Anchor) {
    super(spawnAnchor, CONFIG.bike);
    this.buildMesh();
  }

  private buildMesh(): void {
    const paintMat = new THREE.MeshStandardMaterial({
      color: '#2478d4',
      roughness: 0.28,
      metalness: 0.5,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#262b30', roughness: 0.6 });
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#bcc5ce',
      metalness: 0.85,
      roughness: 0.25,
    });

    // Main frame & engine block (nose faces -Z)
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.72), darkMat);
    engine.position.set(0, 0.52, 0.04);
    engine.castShadow = true;
    this.bodyTilt.add(engine);

    // Sculpted fuel tank
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.78), paintMat);
    tank.position.set(0, 0.86, -0.18);
    tank.rotation.x = 0.08;
    tank.castShadow = true;
    this.bodyTilt.add(tank);

    // Seat & tail
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.72), new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.85 }));
    seat.position.set(0, 0.78, 0.46);
    this.bodyTilt.add(seat);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.42), paintMat);
    tail.position.set(0, 0.82, 0.84);
    tail.rotation.x = -0.16;
    this.bodyTilt.add(tail);

    // Exhaust pipe
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.85, 10), metalMat);
    exhaust.rotation.x = Math.PI / 2 - 0.14;
    exhaust.position.set(0.2, 0.42, 0.56);
    this.bodyTilt.add(exhaust);

    // Taillight (+Z)
    const tailLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.08, 0.04),
      new THREE.MeshBasicMaterial({ color: '#ff2b2b' })
    );
    tailLight.position.set(0, 0.84, 1.05);
    this.bodyTilt.add(tailLight);

    // Rear wheel
    const rearWheel = makeBikeWheel();
    rearWheel.position.set(0, 0.36, 0.78);
    this.bodyTilt.add(rearWheel);
    this.wheels.push(rearWheel);

    // Steerable front fork + handlebars + headlight + front wheel
    this.forkPivot.position.set(0, 0.92, -0.58);
    for (const sx of [-0.11, 0.11]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.68, 8), metalMat);
      fork.position.set(sx, -0.26, -0.12);
      fork.rotation.x = -0.35;
      this.forkPivot.add(fork);
    }

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), darkMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 0.14, 0.05);
    this.forkPivot.add(handlebar);

    const headlight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.09, 0.12, 12),
      new THREE.MeshBasicMaterial({ color: '#fff8db' })
    );
    headlight.rotation.x = Math.PI / 2;
    headlight.position.set(0, 0.02, -0.19);
    this.forkPivot.add(headlight);

    const frontWheel = makeBikeWheel();
    frontWheel.position.set(0, -0.56, -0.26);
    this.forkPivot.add(frontWheel);
    this.wheels.push(frontWheel);

    this.bodyTilt.add(this.forkPivot);

    // Stylized rider (visible only while riding)
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.56, 0.24),
      new THREE.MeshStandardMaterial({ color: '#f4a261', roughness: 0.75 })
    );
    torso.position.set(0, 1.18, 0.26);
    torso.rotation.x = 0.28;
    torso.castShadow = true;
    this.riderGroup.add(torso);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 14, 14),
      new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.25, metalness: 0.2 })
    );
    helmet.position.set(0, 1.56, 0.16);
    helmet.castShadow = true;
    this.riderGroup.add(helmet);

    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.1, 0.08),
      new THREE.MeshStandardMaterial({ color: '#1a202c', roughness: 0.15, metalness: 0.7 })
    );
    visor.position.set(0, 1.56, 0.01);
    this.riderGroup.add(visor);

    this.riderGroup.visible = false;
    this.bodyTilt.add(this.riderGroup);
  }

  protected override onEnter(): void {
    this.riderGroup.visible = true;
  }

  protected override onExit(): void {
    this.riderGroup.visible = false;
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
    const spinDelta = -(this.speed / 0.28) * dt;
    for (const w of this.wheels) {
      w.rotation.x += spinDelta;
    }
    this.forkPivot.rotation.y = this.steerAngle * 0.36;

    // Smooth lean angle (subtle parked kickstand lean when unoccupied)
    const restLean = this.isOccupied ? this.targetLean : 0.08;
    this.bodyTilt.rotation.z += (restLean - this.bodyTilt.rotation.z) * Math.min(1, dt * 8.5);
  }
}
