import * as THREE from 'three';

/**
 * Floating arrow plus ground ring over the player's next goal (keys, door, vehicle, home).
 * Drawn on top of walls so it also shows the way out of the house.
 */
export class GuideMarker {
  readonly group = new THREE.Group();
  private readonly mat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9, depthTest: false });
  private readonly arrow: THREE.Mesh;
  private readonly ring: THREE.Mesh;

  constructor() {
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), this.mat);
    this.arrow.rotation.x = Math.PI; // point down
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.6, 32), this.mat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.06;
    for (const m of [this.arrow, this.ring]) m.renderOrder = 999;
    this.group.add(this.arrow, this.ring);
    this.group.visible = false;
  }

  /** Pass null to hide. `height` is how high the arrow floats over the goal. */
  update(target: { x: number; y: number; z: number; color: string; height?: number } | null, time: number): void {
    this.group.visible = target !== null;
    if (!target) return;
    this.mat.color.set(target.color);
    this.group.position.set(target.x, target.y, target.z);
    this.arrow.position.y = (target.height ?? 2.2) + Math.sin(time * 3) * 0.12;
    this.arrow.rotation.y = time * 1.5;
    const pulse = 1 + Math.sin(time * 3) * 0.08;
    this.ring.scale.set(pulse, pulse, pulse);
  }
}
