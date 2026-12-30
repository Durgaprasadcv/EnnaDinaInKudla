import * as THREE from 'three';
import type { Interactable, Vec3 } from '../core/types';
import { DEFAULT_HOUSE_LAYOUT } from './houseLayout';
import { keepMoving } from './mergeStatic';

export interface Chores {
  interactables: Interactable[];
  update: (time: number, dt: number, gameHours: number, player: Vec3) => void;
  /** Hours until each plant is thirsty again; 0 is thirsty now. */
  watered: () => number[];
  setWatered: (hours: readonly number[]) => void;
}

export interface ChoresGame {
  notify: (message: string) => void;
  meow: () => void;
  /** Pours the milk being carried into the bowl. */
  pourMilk: () => void;
  carryingMilk: () => boolean;
  lights: { on: () => boolean; toggle: () => void };
  fan: { on: () => boolean; toggle: () => void };
}

const CAT: Vec3 = { x: -2.3, y: 0, z: 10.6 }; // courtyard, clear of the way out to the gate
const POUR_SECONDS = 1.6;
const DRINK_SECONDS = 6;

/** Small things to do at home: thirsty plants on the terrace, a street cat in the courtyard, and the wall switches. */
export function buildChores(parent: THREE.Object3D, game: ChoresGame): Chores {
  const g = keepMoving(new THREE.Group());
  parent.add(g);
  const part = (to: THREE.Object3D, geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    to.add(mesh);
    return mesh;
  };

  // Plants: watered ones flower until they are thirsty again
  const petal = new THREE.SphereGeometry(0.045, 8, 6);
  const plants = DEFAULT_HOUSE_LAYOUT.props.filter((p) => p.id.startsWith('terrace_plant')).map(({ pos: [x, y, z] }, n) => {
    const flowers = new THREE.Group();
    flowers.position.set(x, y + 0.6, z);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, up = 0.05 + (i / 9) * 0.27, out = 0.28 * Math.cos(up * 2.6);
      part(flowers, petal, ['#ff5d7a', '#ffd04c', '#ffffff'][n % 3], Math.cos(a) * out, up, Math.sin(a) * out);
    }
    g.add(flowers);
    return { x, y, z, flowers, hours: 0 };
  });
  const can = new THREE.Group();
  part(can, new THREE.CylinderGeometry(0.08, 0.1, 0.18, 12), '#3f8f6b', 0, 0, 0);
  part(can, new THREE.CylinderGeometry(0.015, 0.02, 0.24, 8), '#3f8f6b', 0, 0.05, -0.17).rotation.x = -0.9;
  g.add(can);
  const drops = Array.from({ length: 8 }, () => part(g, new THREE.SphereGeometry(0.012, 5, 4), '#a9dcf5', 0, 0, 0));
  let pouring: { plant: (typeof plants)[number]; until: number } | null = null;

  // Street cat, facing -Z
  const cat = new THREE.Group();
  cat.position.set(CAT.x, CAT.y, CAT.z);
  const ginger = '#c98545', cream = '#f0dcc0';
  part(cat, new THREE.BoxGeometry(0.15, 0.15, 0.36), ginger, 0, 0.2, 0);
  for (const [x, z] of [[-0.05, -0.13], [0.05, -0.13], [-0.05, 0.13], [0.05, 0.13]]) part(cat, new THREE.BoxGeometry(0.04, 0.14, 0.04), cream, x, 0.07, z);
  const head = new THREE.Group();
  head.position.set(0, 0.3, -0.2);
  part(head, new THREE.BoxGeometry(0.15, 0.13, 0.13), ginger, 0, 0, 0);
  part(head, new THREE.BoxGeometry(0.07, 0.05, 0.03), cream, 0, -0.03, -0.075);
  for (const x of [-0.05, 0.05]) {
    part(head, new THREE.ConeGeometry(0.03, 0.06, 4), ginger, x, 0.09, 0);
    part(head, new THREE.SphereGeometry(0.013, 6, 5), '#1c2a1c', x * 0.7, 0.02, -0.067);
  }
  cat.add(head);
  const tail = new THREE.Group();
  tail.position.set(0, 0.25, 0.17);
  part(tail, new THREE.BoxGeometry(0.035, 0.26, 0.035), ginger, 0, 0.12, 0);
  cat.add(tail);
  g.add(cat);
  part(g, new THREE.CylinderGeometry(0.1, 0.07, 0.05, 14), '#7f8c96', CAT.x + 0.32, 0.03, CAT.z - 0.25);
  const milk = part(g, new THREE.CylinderGeometry(0.085, 0.085, 0.01, 14), '#ffffff', CAT.x + 0.32, 0.055, CAT.z - 0.25);
  let drinkUntil = -1;
  let happyUntil = -1;
  let now = 0;

  const floor = DEFAULT_HOUSE_LAYOUT.floorY;
  const wallSwitch = (id: string, name: string, x: number, z: number, control: { on: () => boolean; toggle: () => void }): Interactable => {
    const plate = part(g, new THREE.BoxGeometry(0.05, 0.14, 0.09), '#fbfbf7', x, floor + 1.25, z);
    if (z > -7) plate.rotation.y = Math.PI / 2;
    return {
      id, kind: 'kitchen', position: { x, y: floor + 1.25, z }, radius: 1.5,
      getPrompt: () => `E — Turn ${control.on() ? 'off' : 'on'} the ${name}`,
      interact: control.toggle,
    };
  };

  return {
    interactables: [
      ...plants.map((plant, i): Interactable => ({
        id: `plant_${i}`, kind: 'kitchen', position: { x: plant.x, y: plant.y + 0.7, z: plant.z }, radius: 1.5,
        getPrompt: () => (pouring?.plant === plant ? 'Watering…' : plant.hours > 0 ? 'This plant is happy' : 'E — Water the plant'),
        interact: () => {
          if (pouring || plant.hours > 0) return;
          pouring = { plant, until: now + POUR_SECONDS };
        },
      })),
      {
        id: 'cat', kind: 'kitchen', position: { x: CAT.x, y: CAT.y + 0.4, z: CAT.z }, radius: 2,
        getPrompt: () => (now < drinkUntil ? 'The cat is drinking…' : game.carryingMilk() ? 'E — Give the cat some milk' : 'E — Pet the cat'),
        interact: () => {
          if (now < drinkUntil) return;
          game.meow();
          happyUntil = now + 4;
          if (game.carryingMilk()) {
            drinkUntil = now + DRINK_SECONDS;
            game.notify('The cat loves it!');
            game.pourMilk(); // may say it was the last of the milk
          } else game.notify('Meow! It would like some milk from the fridge');
        },
      },
      wallSwitch('switch_lights', 'lights', 7.71, -8.75, game.lights),
      wallSwitch('switch_fan', 'fan', 8.4, -6.51, game.fan),
    ],
    watered: () => plants.map((p) => p.hours),
    setWatered: (hours) => plants.forEach((p, i) => { p.hours = hours[i] ?? 0; }),
    update: (time, dt, gameHours, player) => {
      now = time;
      for (const p of plants) {
        p.hours = Math.max(0, p.hours - gameHours);
        const size = p.flowers.scale.x + ((p.hours > 0 ? 1 : 0.001) - p.flowers.scale.x) * Math.min(1, dt * 2);
        p.flowers.scale.setScalar(Math.max(0.001, size));
        p.flowers.visible = size > 0.02;
      }
      if (pouring && now >= pouring.until) {
        pouring.plant.hours = 24;
        pouring = null;
        game.notify(plants.every((p) => p.hours > 0) ? 'All the plants are watered. They will flower for a day' : 'Watered');
      }
      can.visible = pouring !== null;
      drops.forEach((drop, i) => {
        drop.visible = pouring !== null;
        if (!pouring) return;
        const { x, y, z } = pouring.plant, t = (now * 2.2 + i / drops.length) % 1;
        drop.position.set(x + Math.sin(i * 5) * 0.03, y + 1.12 - t * 0.5, z - 0.02 + Math.cos(i * 7) * 0.03);
      });
      if (pouring) {
        can.position.set(pouring.plant.x, pouring.plant.y + 1.2, pouring.plant.z - 0.32);
        can.rotation.set(-0.5, Math.PI, 0); // tipped over the pot
      }

      const drinking = now < drinkUntil;
      milk.visible = drinking;
      const near = Math.hypot(player.x - CAT.x, player.z - CAT.z) < 6 && Math.abs(player.y - CAT.y) < 1.5;
      const want = drinking ? Math.atan2(-0.32, 0.25) : near ? Math.atan2(CAT.x - player.x, CAT.z - player.z) : 0.6;
      const turn = Math.atan2(Math.sin(want - cat.rotation.y), Math.cos(want - cat.rotation.y));
      cat.rotation.y += turn * Math.min(1, dt * 4);
      head.rotation.x = drinking ? -0.9 + Math.sin(time * 9) * 0.08 : near ? 0.25 : 0;
      head.position.y = drinking ? 0.2 : 0.3;
      const lively = now < happyUntil || drinking ? 3 : 1;
      tail.rotation.set(0.5, 0, Math.sin(time * 1.6 * lively) * 0.45);
    },
  };
}
