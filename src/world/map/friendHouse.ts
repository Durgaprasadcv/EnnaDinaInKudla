import * as THREE from 'three';

const CREAM = '#efe4cc';
const BROWN = '#7b5540';
const SLATE = '#4a5054';
const STONE = '#4e4a4a';
const WOOD = '#5a3222';

/**
 * The friend's two-storey house, stylised. Front faces local +Z; the ground floor's front wall is at z = 4.5
 * and the boundary wall at z = 7.5. About 8 m wide and 9 m deep.
 */
export function buildFriendHouse(): THREE.Group {
  const g = new THREE.Group();
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  // Body, with a footing for sloping ground
  box(8, 9, 6.4, 0, 2.3, -1.3, CREAM);
  box(4.4, 5.4, 2.7, 1, 0.55, 3.15, CREAM); // ground-floor front room
  box(5, 0.18, 0.5, 1.2, 0.5, 4.6, CREAM); // ledge

  // Entrance on the left: patterned dark stone, wooden door, slatted canopy
  box(2.8, 3.1, 0.15, -2.6, 1.7, 1.95, STONE);
  for (let i = 0; i < 14; i++) box(0.5 + (i % 3) * 0.12, 0.13, 0.05, -3.7 + ((i * 0.83) % 2.2), 0.4 + (i % 7) * 0.4, 2.04, i % 2 ? '#7d7672' : '#686161');
  box(1, 2.2, 0.1, -3.2, 1.35, 2.07, WOOD);
  box(2.4, 0.08, 1.7, -2.3, 3.0, 3.1, '#d9d2c4');
  for (let i = 0; i < 6; i++) box(2.4, 0.05, 0.08, -2.3, 2.9, 2.4 + i * 0.28, '#8d8a84');

  // Wooden window with three tall panes
  box(1.9, 2.1, 0.1, 1.75, 1.75, 4.53, WOOD);
  for (const x of [1.15, 1.75, 2.35]) {
    box(0.46, 1.25, 0.06, x, 1.5, 4.58, '#c9c3b4').name = 'window';
    box(0.46, 0.45, 0.06, x, 2.5, 4.58, '#c9c3b4').name = 'window';
  }

  // Balcony: deep recess inside a brown frame, glass railing in front
  box(7.2, 0.25, 2.9, -0.4, 3.3, 3.2, CREAM);
  box(4, 0.55, 0.9, 1.2, 3.4, 4.7, BROWN);
  box(7.4, 0.4, 3.6, -0.3, 6.6, 3.4, BROWN);
  box(7.2, 0.08, 3.4, -0.4, 6.37, 3.3, CREAM);
  box(0.35, 3.4, 3.4, 3.2, 5, 3.4, BROWN);
  box(0.08, 2.9, 3.2, 2.99, 4.9, 3.3, CREAM);
  for (const [x, z] of [[0.4, 3.6], [1.7, 2.7]]) box(0.7, 0.05, 0.7, x, 6.31, z, '#b0225a');
  const glass = new THREE.MeshStandardMaterial({ color: '#8fb4b8', transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.2 });
  const pane = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.8, 0.04), glass);
  pane.position.set(-0.4, 4.05, 4.5);
  g.add(pane);
  for (let i = 0; i <= 4; i++) box(0.05, 1, 0.05, -3.55 + i * 1.575, 3.95, 4.5, '#b9bec2');
  box(6.4, 0.05, 0.07, -0.4, 4.48, 4.5, '#b9bec2');

  // Slate fin down the right side
  box(0.95, 9, 4.6, 3.95, 2.7, 2.6, SLATE);
  for (let y = 0.6; y < 7; y += 0.8) box(0.97, 0.03, 4.62, 3.95, y, 2.6, '#363b3e');

  // Stepped boundary wall in brown and tan bands, with a lamp post and flower pots
  const banded = (x0: number, x1: number, height: number): void => {
    const w = x1 - x0, x = (x0 + x1) / 2;
    box(w, height + 1, 0.4, x, height / 2 - 0.5, 7.5, '#6b4a3c');
    for (let y = 0.25; y < height - 0.1; y += 0.4) box(w + 0.02, 0.17, 0.42, x, y, 7.5, '#b08d64');
    box(w + 0.1, 0.07, 0.52, x, height, 7.5, '#8a6a55');
  };
  banded(-3.5, -2.6, 1.75);
  banded(-2.6, -1, 1.35);
  banded(-1, 0.4, 0.95);
  banded(0.4, 2, 0.6);
  box(0.24, 0.35, 0.24, -3.05, 1.97, 7.5, '#a39a80');
  const flower = new THREE.MeshStandardMaterial({ color: '#d8323c', roughness: 0.8 });
  const leaf = new THREE.MeshStandardMaterial({ color: '#567a3c', roughness: 0.9 });
  const clay = new THREE.MeshStandardMaterial({ color: '#b4532e', roughness: 0.85 });
  for (const [x, y] of [[-1.9, 1.38], [-0.7, 0.98], [-0.1, 0.98], [0.8, 0.63], [1.5, 0.63]]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.3, 10), clay);
    pot.position.set(x, y + 0.15, 7.5);
    const stem = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.6, 6), leaf);
    stem.position.set(x, y + 0.55, 7.5);
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), flower);
    bloom.position.set(x, y + 0.88, 7.5);
    for (const mesh of [pot, stem, bloom]) {
      mesh.castShadow = true;
      g.add(mesh);
    }
  }

  // Slatted gates either side
  const gate = (x0: number, x1: number, color: string): void => {
    for (let x = x0 + 0.08; x < x1; x += 0.2) box(0.1, 1.2, 0.05, x, 0.65, 7.5, color);
    for (const y of [0.25, 1.05]) box(x1 - x0, 0.06, 0.07, (x0 + x1) / 2, y, 7.47, '#5b5d60');
  };
  gate(-6.6, -3.5, '#cfc6c0');
  gate(2, 4.9, '#8c8a88');
  return g;
}
