import * as THREE from 'three';
import type { Anchor, InputState, VehicleId } from '../core/types';
import { CONFIG } from '../core/config';
import { VehicleBase } from './vehicleBase';
import { buildAvatar, poseAvatar } from '../core/avatar';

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
  readonly displayName = 'Car';

  private wheels: THREE.Group[] = [];
  private frontPivots: THREE.Group[] = [];
  private targetPitch = 0;
  private targetRoll = 0;
  private driver!: THREE.Group;

  constructor(spawnAnchor: Anchor) {
    super(spawnAnchor, CONFIG.car);
    this.buildMesh();
  }

  private buildMesh(): void {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#d93829',
      roughness: 0.32,
      metalness: 0.45,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#24292e', roughness: 0.65 });
    // Tinted but see-through, so the driver is visible from the chase cam
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#20303e',
      roughness: 0.15,
      metalness: 0.6,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });

    // Lower chassis (front nose is at -Z)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.1), bodyMat);
    chassis.position.set(0, 0.62, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyTilt.add(chassis);

    // Front hood taper
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.16, 1.1), bodyMat);
    hood.position.set(0, 0.96, -1.35);
    hood.rotation.x = 0.08;
    hood.castShadow = true;
    this.bodyTilt.add(hood);

    // Cabin: roof on four pillars (open sides behind the glass so the driver shows)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 2.1), bodyMat);
    roof.position.set(0, 1.54, 0.15);
    roof.castShadow = true;
    this.bodyTilt.add(roof);
    for (const px of [-0.79, 0.79]) {
      for (const pz of [-0.82, 1.12]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.1), bodyMat);
        pillar.position.set(px, 1.23, pz);
        this.bodyTilt.add(pillar);
      }
    }

    // Driver: your character, seated behind the wheel (hips inside the chassis)
    const driver = buildAvatar();
    poseAvatar(driver, 'drive', 0, 0, 1);
    driver.root.position.set(CONFIG.car.fpOffset.x, -0.24, 0.3);
    this.driver = driver.root;
    this.driver.visible = false;
    this.bodyTilt.add(this.driver);

    // Windshield & side windows
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.5, 0.06), glassMat);
    frontGlass.position.set(0, 1.22, -0.88);
    frontGlass.rotation.x = -0.34;
    this.bodyTilt.add(frontGlass);

    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.46, 0.06), glassMat);
    rearGlass.position.set(0, 1.22, 1.17);
    rearGlass.rotation.x = 0.34;
    this.bodyTilt.add(rearGlass);

    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 1.6), glassMat);
    sideGlass.position.set(0, 1.26, 0.16);
    this.bodyTilt.add(sideGlass);

    // Bumpers
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 0.18), trimMat);
    frontBumper.position.set(0, 0.38, -2.06);
    this.bodyTilt.add(frontBumper);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 0.18), trimMat);
    rearBumper.position.set(0, 0.38, 2.06);
    this.bodyTilt.add(rearBumper);

    // Headlights (-Z)
    const headMat = new THREE.MeshBasicMaterial({ color: '#fff7d6' });
    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.06), headMat);
      hl.position.set(sx, 0.7, -2.06);
      this.bodyTilt.add(hl);
    }

    // Taillights (+Z)
    const tailMat = new THREE.MeshBasicMaterial({ color: '#ff2e2e' });
    for (const sx of [-0.66, 0.66]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.06), tailMat);
      tl.position.set(sx, 0.72, 2.06);
      this.bodyTilt.add(tl);
    }

    // Side mirrors
    for (const sx of [-1.02, 1.02]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.14), bodyMat);
      m.position.set(sx, 1.02, -0.68);
      this.bodyTilt.add(m);
    }

    // Wheels (attached to group, not tilted chassis, so tires stay grounded)
    const wheelPositions: Array<[number, number, boolean]> = [
      [-0.96, -1.28, true],
      [0.96, -1.28, true],
      [-0.96, 1.28, false],
      [0.96, 1.28, false],
    ];
    for (const [wx, wz, isFront] of wheelPositions) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.34, wz);
      const wheel = makeWheel();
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

  protected override onEnter(): void {
    this.driver.visible = true;
  }

  protected override onExit(): void {
    this.driver.visible = false;
  }

  protected override updateVisuals(dt: number, _input: InputState | null): void {
    // Spin wheels proportionally to velocity
    const spinDelta = -(this.speed / 0.34) * dt;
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
