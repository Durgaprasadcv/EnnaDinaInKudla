import * as THREE from 'three';

/** Repeatable 0..1 value for a place or number, so everything looks the same on every visit. */
export const luck = (a: number, b = 0): number => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export const BAYS = 4;    // window designs side by side in the wall texture
export const STOREY = 3.1; // metres per texture row

/** Wall texture: four window designs across and two storeys up, white so the house paint shows through. */
function wallCanvas(lit: boolean): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size * BAYS;
  canvas.height = size * 2;
  const c = canvas.getContext('2d')!;
  const rect = (color: string, x: number, y: number, w: number, h: number): void => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  rect(lit ? '#000' : '#fff', 0, 0, canvas.width, canvas.height);
  for (let row = 0; row < 2; row++) for (let bay = 0; bay < BAYS; bay++) {
    const x = bay * size, y = row * size;
    const [w, h, top] = [[46, 50, 36], [64, 46, 38], [38, 58, 34], [30, 22, 34]][bay];
    const left = x + (size - w) / 2;
    if (lit) {
      if (luck(bay + 1, row + 3) < 0.55) rect(bay % 2 ? '#ffd9a0' : '#ffc06a', left, y + top, w, h);
      continue;
    }
    rect('#dcd6cb', x, y + size - 5, size, 5); // floor line
    rect('#5a3d2c', left - 5, y + top - 5, w + 10, h + 10);
    rect('#39525f', left, y + top, w, h);
    rect('#5c7c8a', left, y + top, w, h * 0.35);
    rect('#5a3d2c', x + size / 2 - 1.5, y + top, 3, h);
    if (h > 30) rect('#5a3d2c', left, y + top + h * 0.35, w, 3);
    rect('#b9b1a3', left - 11, y + top - 13, w + 22, 6); // rain shade
    rect('#8f887c', left - 11, y + top - 7, w + 22, 3);
    rect('#c9c1b2', left - 8, y + top + h + 5, w + 16, 5); // sill
  }
  return canvas;
}

function wallTexture(lit: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(wallCanvas(lit));
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** One material for every house on the map. emissiveIntensity is the evening window glow. */
export const houseMaterial = (): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.88, map: wallTexture(false), emissive: '#ffffff', emissiveMap: wallTexture(true), emissiveIntensity: 0,
});

/** Low, cheap trees drawn many at a time. Kind 0 is a round tree, 1 a tall narrow one, 2 a coconut palm. */
export const TREE_KINDS = 3;
const parts = (list: Array<{ geometry: THREE.BufferGeometry; color: string }>): THREE.BufferGeometry => {
  const position: number[] = [], normal: number[] = [], color: number[] = [];
  for (const { geometry, color: tint } of list) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.computeVertexNormals();
    const c = new THREE.Color(tint), p = flat.attributes.position, n = flat.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i));
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      color.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return out;
};
const trunk = (height: number, foot: number, top: number): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(top, foot, height + 1, 5, 1, true).translate(0, height / 2 - 0.5, 0);
const crown = (r: number, x: number, y: number, z: number, tall = 1): THREE.BufferGeometry =>
  new THREE.IcosahedronGeometry(r, 0).rotateY(x + y).scale(1, 0.82 * tall, 1).translate(x, y, z);
const frond = (turn: number): THREE.BufferGeometry => {
  const g = new THREE.PlaneGeometry(0.55, 2.7, 1, 2).rotateX(-Math.PI / 2).translate(0, 0, 1.35);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, 0.25 - (p.getZ(i) / 2.7) ** 2 * 1.3);
  return g.rotateY(turn).translate(0, 7, 0);
};
export const treeGeometries = (): THREE.BufferGeometry[] => [
  parts([
    { geometry: trunk(2.2, 0.26, 0.17), color: '#6d5039' },
    { geometry: crown(1.9, 0, 3.5, 0), color: '#4b7f3b' },
    { geometry: crown(1.35, 1.1, 3.1, 0.5), color: '#5a9146' },
    { geometry: crown(1.25, -0.9, 3.3, -0.7), color: '#3f7034' },
  ]),
  parts([
    { geometry: trunk(3, 0.2, 0.12), color: '#77604a' },
    { geometry: crown(1.25, 0, 4.1, 0, 1.7), color: '#5b8a3e' },
    { geometry: crown(0.85, 0.35, 5.7, 0.1, 1.4), color: '#6d9c4a' },
  ]),
  parts([
    { geometry: trunk(7, 0.2, 0.12), color: '#8d6e53' },
    ...Array.from({ length: 7 }, (_, i) => ({ geometry: frond((i * Math.PI * 2) / 7), color: i % 2 ? '#3b7d3e' : '#4a8f45' })),
  ]),
];
