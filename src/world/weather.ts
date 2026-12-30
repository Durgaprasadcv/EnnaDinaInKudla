import * as THREE from 'three';

/** Something overhead that keeps the rain off whatever is below `top`. */
export interface Cover { minX: number; maxX: number; minZ: number; maxZ: number; top: number }

const DROPS = 1300;
const REACH = 14; // metres around the camera
const FALL = 13; // m/s
const DRY_SECONDS: [number, number] = [170, 330];
const WET_SECONDS: [number, number] = [70, 130];

/** An open umbrella, held at its origin. */
export function umbrella(color: string): THREE.Group {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.95, 6), new THREE.MeshStandardMaterial({ color: '#3a3d42' }));
  stick.position.y = 0.4;
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.26, 8, 1, true), new THREE.MeshStandardMaterial({ color, roughness: 0.7, side: THREE.DoubleSide }));
  top.position.y = 0.88;
  top.castShadow = true;
  g.add(stick, top);
  g.visible = false;
  return g;
}

/** Which way the sun stands in the sky (or the moon after dark): it rises in the east and sets in the sea to the west. */
export function skyDirection(hours: number, yawDeg: number, out: THREE.Vector3): boolean {
  const day = hours >= 6 && hours < 18.6;
  const arc = Math.PI * (day ? (hours - 6) / 12.6 : ((hours - 18.6 + 24) % 24) / 11.4);
  const east = Math.cos(arc), south = 0.25 * Math.sin(arc), yaw = (yawDeg * Math.PI) / 180;
  out.set(east * Math.cos(yaw) - south * Math.sin(yaw), Math.sin(arc) * 0.9 + 0.01, east * Math.sin(yaw) + south * Math.cos(yaw)).normalize();
  return day;
}

/** Showers that come and go, and the sun and moon behind them. */
export class Weather {
  /** 0 dry to 1 pouring. */
  rain = 0;
  private pouring = false;
  private left: number;
  private readonly at = new Float32Array(DROPS * 3); // each drop: x, y, z
  private readonly lines: THREE.LineSegments;
  private readonly disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly dir = new THREE.Vector3();

  constructor(scene: THREE.Scene, private readonly covers: readonly Cover[], private readonly random: () => number = Math.random) {
    this.left = 100 + random() * 60; // the first shower comes soon
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#cfe0ea', transparent: true, opacity: 0.6, depthWrite: false }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, toneMapped: false }));
    this.disc.frustumCulled = false;
    this.disc.renderOrder = -1;
    scene.add(this.lines, this.disc);
    for (let i = 0; i < DROPS; i++) this.at[i * 3 + 1] = -1e9;
  }

  /** Start or stop a shower now. */
  set(pouring: boolean): void {
    const [low, high] = pouring ? WET_SECONDS : DRY_SECONDS;
    this.pouring = pouring;
    this.left = low + this.random() * (high - low);
  }

  get sky(): { pouring: boolean; left: number } { return { pouring: this.pouring, left: Math.max(0, this.left) }; }

  /** Go by the weather of the friend you are playing with. Returns true when that starts a shower. */
  follow(pouring: boolean, left: number): boolean {
    const began = pouring && !this.pouring;
    this.pouring = pouring;
    this.left = left + 5; // theirs changes first, and tells us
    return began;
  }

  /** Whether something overhead keeps the rain off this point. */
  sheltered(x: number, y: number, z: number): boolean {
    return this.roofOver(x, z) > y;
  }

  private roofOver(x: number, z: number): number {
    let top = -Infinity;
    for (const c of this.covers) if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) top = Math.max(top, c.top);
    return top;
  }

  /** Returns true when a shower has just begun. */
  update(dt: number): boolean {
    this.left -= dt;
    const began = this.left <= 0 && !this.pouring;
    if (this.left <= 0) this.set(!this.pouring);
    this.rain += Math.sign((this.pouring ? 1 : 0) - this.rain) * Math.min(Math.abs((this.pouring ? 1 : 0) - this.rain), dt / 6);
    return began;
  }

  draw(dt: number, camera: THREE.PerspectiveCamera, hours: number, yawDeg: number): void {
    const eye = camera.position;
    const day = skyDirection(hours, yawDeg, this.dir);
    const far = camera.far * 0.9, low = Math.max(0, 1 - this.dir.y * 2.2);
    this.disc.position.copy(eye).addScaledVector(this.dir, far);
    this.disc.lookAt(eye);
    this.disc.scale.setScalar(far * (day ? 0.028 + low * 0.022 : 0.022));
    if (day) this.disc.material.color.setRGB(1, 0.93 - low * 0.42, 0.7 - low * 0.52);
    else this.disc.material.color.set('#dfe6f5');
    this.disc.material.opacity = 1 - this.rain;
    this.disc.visible = this.rain < 0.98;

    this.lines.visible = this.rain > 0.02;
    if (!this.lines.visible) return;
    const count = Math.floor(DROPS * this.rain), { at } = this;
    const position = this.lines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const out = position.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const k = i * 3, o = i * 6;
      at[k + 1] -= FALL * dt;
      if (at[k + 1] < eye.y - 7 || Math.abs(at[k] - eye.x) > REACH || Math.abs(at[k + 2] - eye.z) > REACH) {
        at[k] = eye.x + (this.random() * 2 - 1) * REACH;
        at[k + 1] = eye.y - 6 + this.random() * 14;
        at[k + 2] = eye.z + (this.random() * 2 - 1) * REACH;
      }
      const [x, y, z] = [at[k], at[k + 1], at[k + 2]];
      // Under a roof, or right at the lens: fold the drop to nothing
      const hidden = Math.hypot(x - eye.x, z - eye.z) < 1.4 || this.sheltered(x, y, z);
      out.set([x, y, z, x + 0.03, hidden ? y : y + 0.38, z], o);
      if (hidden) out[o + 3] = x;
    }
    this.lines.geometry.setDrawRange(0, count * 2);
    position.needsUpdate = true;
  }
}
