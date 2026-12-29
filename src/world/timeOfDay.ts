import * as THREE from 'three';

const NIGHT_SKY = new THREE.Color('#0b1530');
const DUSK_SKY = new THREE.Color('#f2a36b');
const DAY_SKY = new THREE.Color('#9ad1f5');
const NOON_SUN = new THREE.Color('#fff2d6');
const LOW_SUN = new THREE.Color('#ffb070');
const tmp = new THREE.Color();

/** Sun, sky and fog follow a game clock. One in-game day lasts `minutesPerDay` real minutes. */
export class DayCycle {
  hours: number;
  /** 0 at night, 1 in full daylight; audio and anything else can read it. */
  daylight = 1;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly sun: THREE.DirectionalLight,
    private readonly hemi: THREE.HemisphereLight,
    startHour = 8,
    private readonly minutesPerDay = 12
  ) {
    this.hours = startHour;
    this.apply();
  }

  update(dt: number): void {
    this.hours = (this.hours + (dt * 24) / (this.minutesPerDay * 60)) % 24;
    this.apply();
  }

  get clockText(): string {
    const h = Math.floor(this.hours);
    const m = Math.floor((this.hours - h) * 60);
    const icon = this.daylight > 0.5 ? '☀' : '☾';
    return `${icon} ${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }

  private apply(): void {
    const angle = ((this.hours - 6) / 12) * Math.PI; // sunrise 6:00, noon overhead, sunset 18:00
    const elevation = Math.sin(angle);
    const day = THREE.MathUtils.clamp((elevation + 0.08) / 0.4, 0, 1);
    const low = 1 - THREE.MathUtils.clamp(elevation / 0.45, 0, 1); // 1 near the horizon
    this.daylight = day;

    this.sun.position.set(Math.cos(angle) * 55, Math.max(6, elevation * 50), 26);
    this.sun.intensity = 2.0 * day;
    this.sun.color.copy(NOON_SUN).lerp(LOW_SUN, low);
    this.hemi.intensity = 0.22 + 0.73 * day;

    tmp.copy(DAY_SKY).lerp(DUSK_SKY, low * day * 0.8).lerp(NIGHT_SKY, 1 - day);
    (this.scene.background as THREE.Color).copy(tmp);
    this.scene.fog?.color.copy(tmp).lerp(DAY_SKY, 0.15 * day);
  }
}
