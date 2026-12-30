import * as THREE from 'three';
import type {
  AABBCollider,
  Anchor,
  CameraView,
  InputState,
  VehicleId,
  WorldSnapshot,
  Vec3,
} from '../core/types';
import { CONFIG } from '../core/config';
import { isCircleBlocked, rayIntoFootprint, resolveCircleCollisions } from '../player/collision';
import { buildAvatar, poseAvatar, type AvatarPose, type AvatarRig, type Look } from '../core/avatar';

type LampKind = 'head' | 'tail' | 'reverse' | 'left' | 'right'; // left/right: amber indicators
type GroundAt = (x: number, z: number, fromY?: number) => number | null;

export interface VehicleParams {
  maxSpeed: number;
  maxReverseSpeed: number;
  accel: number;
  brakeDecel: number;
  coastDecel: number;
  handbrakeDecel: number;
  turnRate: number;
  steerResponse?: number; // 1/s toward full lock; default 8.5
  wheelBaseRadius: number;
  chaseDistance: number;
  chaseHeight: number;
  chaseLookAhead: number;
  chaseLookHeight: number;
  fpOffset: { x: number; y: number; z: number };
}

export abstract class VehicleBase {
  abstract readonly id: VehicleId;
  abstract readonly displayName: string;
  readonly group = new THREE.Group();
  readonly bodyTilt = new THREE.Group();
  /** Set by the game each frame: headlights and tail lights glow after dusk. */
  night = false;
  private lamps: Array<{ mat: THREE.MeshStandardMaterial; kind: LampKind }> = [];
  private doors: Array<{ pivot: THREE.Group; side: 1 | -1; rear: boolean; open: number; hold: number; local: [number, number] }> = [];
  private braking = false;
  private blinkClock = 0;
  /** Indicator switched on with Z (left) or X (right); cancels itself once the turn is done. */
  signal: 'left' | 'right' | null = null;
  private signalTurned = false;
  /** Rear doors you can open and close by hand: a spot just outside each, kept up to date as the vehicle moves. */
  readonly openableDoors: Array<{ spot: Vec3; isOpen: () => boolean; toggle: () => void }> = [];

  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  steerAngle = 0;
  isOccupied = false;

  protected spawnAnchor: Anchor;
  protected params: VehicleParams;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private initializedCam = false;
  private slopePitch = 0;
  private slopeRoll = 0;
  private camYaw = 0;
  private rider: AvatarRig | null = null;
  private riderPose: AvatarPose = 'drive';
  private riderClock = 0;
  private readonly cameraRay = new THREE.Ray();
  private readonly cameraBox = new THREE.Box3();
  private readonly cameraHit = new THREE.Vector3();

  constructor(spawnAnchor: Anchor, params: VehicleParams) {
    this.spawnAnchor = spawnAnchor;
    this.params = params;
    this.group.add(this.bodyTilt);
    this.reset();
  }

  /** Seat the player's avatar on this vehicle; it shows only while occupied in chase view. */
  protected addRider(pose: AvatarPose, x: number, hipY: number, z: number): AvatarRig {
    const rig = buildAvatar();
    rig.root.position.set(x, hipY - rig.hipHeight, z);
    rig.root.visible = false;
    poseAvatar(rig, pose, 0, 0, 1); // snap straight into the pose
    this.bodyTilt.add(rig.root);
    this.rider = rig;
    this.riderPose = pose;
    return rig;
  }

  /** Someone else drives this one. */
  dressRider(look: Look): void {
    const old = this.rider;
    if (!old) return;
    const rig = buildAvatar(look);
    rig.root.position.copy(old.root.position);
    rig.root.position.y += old.hipHeight - rig.hipHeight;
    rig.root.visible = false;
    poseAvatar(rig, this.riderPose, 0, 0, 1);
    for (const worn of old.body.children.filter((c) => c.userData.worn)) rig.body.add(worn); // the helmet
    old.root.parent!.add(rig.root);
    old.root.removeFromParent();
    this.rider = rig;
  }

  /** Drive it as another player's game says. Call update(dt, null, []) afterwards for the wheels, lamps and rider. */
  mirror(to: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; speed: number; steer: number; signal: number }, dt: number): void {
    this.isOccupied = true;
    this.parkAt([to.x, to.y, to.z, to.yaw, to.pitch, to.roll]);
    this.speed = to.speed;
    this.steerAngle = to.steer;
    this.signal = to.signal < 0 ? 'left' : to.signal > 0 ? 'right' : null;
    this.signalTurned = false; // theirs cancels itself
    this.onDynamics(0, Math.min(1, Math.abs(to.speed) / 4.5), dt); // leans the scooter
  }

  reset(): void {
    this.position.set(this.spawnAnchor.pos[0], this.spawnAnchor.pos[1], this.spawnAnchor.pos[2]);
    this.yaw = this.spawnAnchor.yaw;
    this.slopePitch = 0;
    this.slopeRoll = 0;
    this.speed = 0;
    this.steerAngle = 0;
    this.isOccupied = false;
    this.initializedCam = false;
    this.syncTransform();
  }

  /** Where it is: x, y, z, yaw, and its tilt on the slope. */
  parking(): number[] {
    return [...this.position.toArray(), this.yaw, this.slopePitch, this.slopeRoll];
  }

  parkAt([x, y, z, yaw, pitch, roll]: number[]): void {
    this.position.set(x, y, z);
    this.yaw = yaw;
    this.slopePitch = pitch;
    this.slopeRoll = roll;
    this.syncTransform();
  }

  getSpeedKmh(): number {
    return Math.abs(this.speed) * 3.6;
  }

  canExit(): boolean {
    return Math.abs(this.speed) <= CONFIG.exit.maxSpeedMs;
  }

  getCollider(): AABBCollider {
    const r = this.params.wheelBaseRadius * 0.9;
    return {
      id: `vehicle_${this.id}`,
      minX: this.position.x - r,
      maxX: this.position.x + r,
      minZ: this.position.z - r,
      maxZ: this.position.z + r,
      minY: this.position.y,
      maxY: this.position.y + 1.9,
    };
  }

  /** Where someone gets out: the driver on their own side first, a passenger on the other side first. */
  getExitPosition(
    world: WorldSnapshot,
    otherVehicles: readonly AABBCollider[],
    passenger = false
  ): { x: number; y: number; z: number; yaw: number } | null {
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const side = CONFIG.exit.sideOffset;
    const rear = CONFIG.exit.rearOffset;

    // 1.8 m to the driver's side -> 1.8 m to the other side -> 2.8 m behind. The driver's side is where
    // the seat is: right in the right-hand-drive Jimny and friend's car; the scooter has no side, so left (its stand).
    // Start each sweep at the vehicle's corresponding door/dismount edge.
    const halfWidth = this.id === 'bike' ? 0.3 : 0.95;
    const halfLength = { car: 2.05, bike: 1.05, friend: 2.37, venue: 2.0 }[this.id];
    const candidates = [
      {
        startX: this.position.x - rightX * halfWidth,
        startZ: this.position.z - rightZ * halfWidth,
        endX: this.position.x - rightX * side,
        endZ: this.position.z - rightZ * side,
      },
      {
        startX: this.position.x + rightX * halfWidth,
        startZ: this.position.z + rightZ * halfWidth,
        endX: this.position.x + rightX * side,
        endZ: this.position.z + rightZ * side,
      },
      {
        startX: this.position.x - forwardX * halfLength,
        startZ: this.position.z - forwardZ * halfLength,
        endX: this.position.x - forwardX * rear,
        endZ: this.position.z - forwardZ * rear,
      },
    ];
    const driverRight = this.params.fpOffset.x > 0;
    if (driverRight !== passenger) candidates.unshift(candidates.splice(1, 1)[0]); // right side first

    const sweepColliders: AABBCollider[] = [...world.solidColliders, ...otherVehicles];
    const landingColliders: AABBCollider[] = [...sweepColliders, this.getCollider()];
    const radius = CONFIG.player.radius + 0.05;

    for (const c of candidates) {
      let pathClear = true;
      const samples = 6;
      for (let i = 0; i <= samples; i++) {
        const t = i / samples;
        const sx = c.startX + (c.endX - c.startX) * t;
        const sz = c.startZ + (c.endZ - c.startZ) * t;
        if (world.groundHeightAt(sx, sz) === null) {
          pathClear = false;
          break;
        }
        const activeColliders = i === samples ? landingColliders : sweepColliders;
        if (isCircleBlocked(sx, sz, radius, activeColliders)) {
          pathClear = false;
          break;
        }
      }
      if (pathClear) {
        const groundY = world.groundHeightAt(c.endX, c.endZ) ?? CONFIG.world.groundY;
        return { x: c.endX, y: groundY, z: c.endZ, yaw: this.yaw };
      }
    }
    return null;
  }

  /** A lamp lens that lights itself (emissive) as the game state changes: on at night, brighter when braking. */
  protected lamp(kind: LampKind, color: string): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0, roughness: 0.3 });
    this.lamps.push({ mat, kind });
    return mat;
  }

  /**
   * A door hinged at its front edge on the given side (+1 right, -1 left). Front doors swing as people get
   * in or out (swingDoor); rear doors open and close by hand. `length` is the door's length from the hinge.
   */
  protected addDoor(pivot: THREE.Group, side: 1 | -1, rear = false, length = 0.9): void {
    const door = { pivot, side, rear, open: 0, hold: 0, local: [pivot.position.x + side * 0.55, pivot.position.z + (rear ? length : length / 2)] as [number, number] };
    this.doors.push(door);
    if (rear) {
      const spot = { x: 0, y: 0, z: 0 };
      this.openableDoors.push({ spot, isOpen: () => door.hold > 0, toggle: () => { door.hold = door.hold > 0 ? 0 : Infinity; } });
    }
  }

  /** Swing open the front door on the side facing (x, z), as someone gets in or out; it shuts again by itself. */
  swingDoor(x: number, z: number, seconds = 0.9): void {
    const right = (x - this.position.x) * Math.cos(this.yaw) - (z - this.position.z) * Math.sin(this.yaw);
    const door = this.doors.find((d) => !d.rear && d.side === (right >= 0 ? 1 : -1));
    if (door) door.hold = seconds;
  }

  /**
   * The step-in path for someone at (x, z): a spot beside the driver's seat on their side, then the seated
   * rider's place (feet origin, world space), the vehicle's heading and the pose to settle into.
   */
  boardingPath(x: number, z: number): { door: Vec3; seat: Vec3; yaw: number; pose: AvatarPose } | null {
    if (!this.rider) return null;
    this.group.updateMatrixWorld(true);
    const seat = new THREE.Vector3();
    this.rider.root.getWorldPosition(seat);
    const local = this.rider.root.position;
    const side = (x - this.position.x) * Math.cos(this.yaw) - (z - this.position.z) * Math.sin(this.yaw) >= 0 ? 1 : -1;
    const out = this.id === 'bike' ? 0.6 : 1.45; // a step clear of the body: scooter side or open car door
    const lx = side * out, lz = local.z; // local +Z is towards the back
    const door = {
      x: this.position.x + Math.cos(this.yaw) * lx + Math.sin(this.yaw) * lz,
      y: this.position.y,
      z: this.position.z - Math.sin(this.yaw) * lx + Math.cos(this.yaw) * lz,
    };
    return { door, seat: { x: seat.x, y: seat.y, z: seat.z }, yaw: this.yaw, pose: this.riderPose };
  }

  private updateLampsAndDoors(dt: number, input: InputState | null): void {
    const on = this.isOccupied;
    this.braking = on && !!input && (input.handbrake || (input.forward < -0.1 && this.speed > 0.3) || (input.forward > 0.1 && this.speed < -0.3));
    // Indicators: Z and X switch them on and off, about 1.5 blinks a second. Like a real stalk, one cancels
    // itself after you steer into that turn and straighten up again (positive steer is left).
    if (on && input?.indicatorLeftPressed) this.toggleSignal('left');
    if (on && input?.indicatorRightPressed) this.toggleSignal('right');
    if (this.signal) {
      const into = this.signal === 'left' ? this.steerAngle : -this.steerAngle;
      if (into > 0.5) this.signalTurned = true;
      else if (this.signalTurned && Math.abs(this.steerAngle) < 0.1) this.signal = null;
    }
    this.blinkClock += dt;
    const blinkOn = this.blinkClock * 3 % 2 < 1;
    const signal = on ? this.signal : null;
    for (const { mat, kind } of this.lamps) {
      mat.emissiveIntensity =
        kind === 'head' ? (on ? (this.night ? 3 : 0.6) : 0.05)
        : kind === 'tail' ? (this.braking ? 3 : on ? (this.night ? 1.4 : 0.4) : 0.05)
        : kind === 'reverse' ? (on && this.speed < -0.2 ? 2.5 : 0)
        : kind === signal && blinkOn ? 3 : 0.08; // indicators
    }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    for (const d of this.doors) {
      if (d.rear && Math.abs(this.speed) > 1) d.hold = 0; // doors shut once you drive off
      d.hold -= dt;
      d.open += ((d.hold > 0 ? 1 : 0) - d.open) * Math.min(1, dt * 7);
      d.pivot.rotation.y = d.side * d.open * 1.15;
    }
    let k = 0;
    for (const d of this.doors) {
      if (!d.rear) continue;
      const spot = this.openableDoors[k++].spot; // local +Z is towards the back
      spot.x = this.position.x + rx * d.local[0] + fx * d.local[1];
      spot.y = this.position.y;
      spot.z = this.position.z + rz * d.local[0] + fz * d.local[1];
    }
  }

  toggleSignal(side: 'left' | 'right'): void {
    this.signal = this.signal === side ? null : side;
    this.signalTurned = false;
    this.blinkClock = 0; // start each signal with a flash
  }

  enter(): void {
    this.isOccupied = true;
    this.initializedCam = false;
    this.onEnter();
  }

  exit(): void {
    this.isOccupied = false;
    this.speed = 0;
    this.steerAngle = 0;
    this.onExit();
  }

  update(
    dt: number,
    input: InputState | null,
    colliders: AABBCollider[],
    camera?: THREE.PerspectiveCamera,
    cameraView: CameraView = 'chase',
    groundHeightAt?: GroundAt,
    cameraBlockers: readonly AABBCollider[] = []
  ): void {
    if (this.isOccupied && input) {
      this.stepPhysics(dt, input, colliders, groundHeightAt);
    } else if (Math.abs(this.speed) > 0.02) {
      // Gentle friction when empty
      this.speed *= Math.max(0, 1 - dt * 5);
    }

    this.syncTransform();
    this.updateVisuals(dt, input);
    this.updateLampsAndDoors(dt, input);

    if (this.rider) {
      this.rider.root.visible = this.isOccupied && cameraView !== 'first_person';
      this.riderClock += dt;
      if (this.rider.root.visible) poseAvatar(this.rider, this.riderPoseNow(this.riderPose), 0, this.riderClock, dt);
    }

    if (this.isOccupied && camera) {
      this.updateCamera(dt, camera, cameraView, cameraBlockers);
    }
  }

  protected stepPhysics(
    dt: number,
    input: InputState,
    colliders: AABBCollider[],
    groundHeightAt?: GroundAt
  ): void {
    const p = this.params;
    const prevSpeed = this.speed;

    // Longitudinal acceleration / braking / reverse
    if (input.handbrake) {
      if (Math.abs(this.speed) <= p.handbrakeDecel * dt) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * p.handbrakeDecel * dt;
      }
    } else if (input.forward > 0) {
      const rate = this.speed < 0 ? p.brakeDecel : p.accel;
      this.speed = Math.min(this.speed < 0 ? 0 : p.maxSpeed, this.speed + rate * dt);
    } else if (input.forward < 0) {
      const rate = this.speed > 0 ? p.brakeDecel : p.accel * 0.72;
      this.speed = Math.max(this.speed > 0 ? 0 : -p.maxReverseSpeed, this.speed - rate * dt);
    } else {
      if (Math.abs(this.speed) <= p.coastDecel * dt) {
        this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * p.coastDecel * dt;
      }
    }

    // Smooth steering angle
    const targetSteer = input.turn;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * (p.steerResponse ?? 8.5));

    // Steering effectiveness scales naturally with speed (no spinning in place)
    const speedNorm = Math.min(1, Math.abs(this.speed) / 4.5);
    const reverseSign = this.speed >= -0.05 ? 1 : -1;
    // Turn less sharply as speed builds, so fast driving stays steady
    const highSpeedDamp = 1 / (1 + Math.abs(this.speed) / 10);
    this.yaw += this.steerAngle * p.turnRate * speedNorm * highSpeedDamp * reverseSign * dt;

    // Advance along unified forward vector (-Z when yaw = 0)
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const prevX = this.position.x;
    const prevZ = this.position.z;
    this.position.x += forwardX * this.speed * dt;
    this.position.z += forwardZ * this.speed * dt;

    resolveCircleCollisions(this.position, p.wheelBaseRadius, colliders);

    // Stop/push back at non-walkable ground edges (the sea, the edge of the real map)
    if (groundHeightAt && this.groundUnder(groundHeightAt, this.position.x, this.position.z) === null) {
      this.position.x = prevX;
      this.position.z = prevZ;
      this.speed = 0;
    }
    if (groundHeightAt) this.followGround(groundHeightAt, dt);

    // Damp speed if collided against a solid obstacle
    const actualMove = Math.hypot(this.position.x - prevX, this.position.z - prevZ);
    const expectedMove = Math.abs(this.speed * dt);
    if (expectedMove > 0.02 && actualMove < expectedMove * 0.5) {
      this.speed *= 0.35;
    }

    const accelNow = (this.speed - prevSpeed) / Math.max(dt, 0.001);
    this.onDynamics(accelNow, speedNorm, dt);
  }

  /** Ground under a point, ignoring anything more than a kerb above the wheels (house steps and stairs). */
  private groundUnder(groundHeightAt: GroundAt, x: number, z: number): number | null {
    return groundHeightAt(x, z, this.position.y - CONFIG.world.stepUp + 0.08);
  }

  /** Ride the terrain: height from the ground under the wheels, nose and side tilt from front/back and left/right. */
  private followGround(groundHeightAt: GroundAt, dt: number): void {
    const half = { car: 1.3, bike: 0.65, friend: 1.38, venue: 1.25 }[this.id]; // half the wheelbase
    const side = this.id === 'bike' ? 0.01 : 0.78;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = -fz, rz = fx;
    const at = (u: number, v: number) =>
      this.groundUnder(groundHeightAt, this.position.x + fx * u + rx * v, this.position.z + fz * u + rz * v) ?? this.position.y;
    const front = at(half, 0), back = at(-half, 0), right = at(0, side), left = at(0, -side);
    const k = Math.min(1, dt * 10);
    this.position.y += ((front + back) / 2 - this.position.y) * k;
    this.slopePitch += (Math.atan2(front - back, half * 2) - this.slopePitch) * k;
    this.slopeRoll += (this.id !== 'bike' ? Math.atan2(right - left, side * 2) - this.slopeRoll : -this.slopeRoll) * k;
  }

  protected syncTransform(): void {
    this.group.position.copy(this.position);
    this.group.rotation.set(this.slopePitch, this.yaw, this.slopeRoll, 'YXZ');
  }

  protected updateCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    cameraView: CameraView,
    blockers: readonly AABBCollider[]
  ): void {
    const p = this.params;
    const forwardX = -Math.sin(this.yaw);
    const forwardZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    if (cameraView === 'first_person') {
      const ox = p.fpOffset.x;
      const oy = p.fpOffset.y;
      const oz = p.fpOffset.z;
      camera.position.set(
        this.position.x + rightX * ox - forwardX * oz,
        this.position.y + oy,
        this.position.z + rightZ * ox - forwardZ * oz
      );
      camera.lookAt(
        camera.position.x + forwardX * 20,
        camera.position.y - 0.12,
        camera.position.z + forwardZ * 20
      );
      this.initializedCam = false;
      return;
    }

    // Third-person chase camera. It trails a smoothed heading rather than the
    // vehicle's exact yaw, so steering corrections don't swing the view.
    if (!this.initializedCam) this.camYaw = this.yaw;
    const yawDiff = Math.atan2(Math.sin(this.yaw - this.camYaw), Math.cos(this.yaw - this.camYaw));
    this.camYaw += yawDiff * (1 - Math.exp(-dt * 3.2));
    const camFX = -Math.sin(this.camYaw);
    const camFZ = -Math.cos(this.camYaw);
    const speedExtra = Math.min(0.8, Math.abs(this.speed) * 0.04);
    const targetPos = new THREE.Vector3(
      this.position.x - camFX * (p.chaseDistance + speedExtra),
      this.position.y + p.chaseHeight,
      this.position.z - camFZ * (p.chaseDistance + speedExtra)
    );
    const targetLook = new THREE.Vector3(
      this.position.x + camFX * p.chaseLookAhead,
      this.position.y + p.chaseLookHeight,
      this.position.z + camFZ * p.chaseLookAhead
    );

    if (!this.initializedCam) {
      this.camPos.copy(targetPos);
      this.camLook.copy(targetLook);
      this.initializedCam = true;
    } else {
      // Distance follows tightly; only the heading is smoothed above
      const lerpFactor = 1 - Math.exp(-dt * 12);
      this.camPos.lerp(targetPos, lerpFactor);
      this.camLook.lerp(targetLook, lerpFactor);
    }

    // Keep the chase camera on the vehicle side of walls and the porch roof.
    const ray = this.cameraRay;
    ray.origin.copy(this.position);
    ray.origin.y += p.chaseLookHeight;
    ray.direction.copy(this.camPos).sub(ray.origin);
    const desiredDistance = ray.direction.length();
    if (desiredDistance > 0.001) {
      ray.direction.divideScalar(desiredDistance);
      let clearDistance = desiredDistance;
      for (const box of blockers) {
        if (box.poly) {
          // Rotated real-map buildings: their true outline, not the straight box around them
          const reach = clearDistance + 0.2;
          if (box.maxX < Math.min(ray.origin.x, ray.origin.x + ray.direction.x * reach) - 0.2 || box.minX > Math.max(ray.origin.x, ray.origin.x + ray.direction.x * reach) + 0.2 ||
              box.maxZ < Math.min(ray.origin.z, ray.origin.z + ray.direction.z * reach) - 0.2 || box.minZ > Math.max(ray.origin.z, ray.origin.z + ray.direction.z * reach) + 0.2) continue;
          const t = rayIntoFootprint(ray.origin, ray.direction, box);
          if (t !== null && t > 0) clearDistance = Math.min(clearDistance, Math.max(0, t - 0.25));
          continue;
        }
        this.cameraBox.min.set(box.minX, box.minY ?? 0, box.minZ);
        this.cameraBox.max.set(box.maxX, box.maxY ?? 3, box.maxZ);
        this.cameraBox.expandByScalar(0.18);
        if (this.cameraBox.containsPoint(ray.origin)) continue;
        const hit = ray.intersectBox(this.cameraBox, this.cameraHit);
        if (hit) clearDistance = Math.min(clearDistance, Math.max(0, hit.distanceTo(ray.origin) - 0.05));
      }
      ray.at(clearDistance, camera.position);
    } else {
      camera.position.copy(this.camPos);
    }
    camera.lookAt(this.camLook);
  }

  /** The rider's pose this frame; the scooter puts a foot down when stopped. */
  protected riderPoseNow(pose: AvatarPose): AvatarPose {
    return pose;
  }

  protected onEnter(): void {}
  protected onExit(): void {}
  protected onDynamics(_accel: number, _speedNorm: number, _dt: number): void {}
  protected abstract updateVisuals(dt: number, input: InputState | null): void;
}
