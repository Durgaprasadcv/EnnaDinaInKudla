import * as THREE from 'three';
import type { Interactable } from '../core/types';
import { keepMoving } from './mergeStatic';

export interface Kitchen {
  interactables: Interactable[];
  /** Set by the game to show a short message. */
  notify: (message: string) => void;
  update: (time: number) => void;
  reset: () => void;
  /** Whatever is being carried. The game keeps it in the hand, or in front of you when seated. */
  held: THREE.Group;
  carrying: () => boolean;
  /** "Drink chai" or "Eat Maggi" when there is some left to have, else null. */
  meal: () => string | null;
  /** One sip or one bite. */
  have: () => void;
  /** 0 to 1: how far the hand is on its way to the mouth. */
  lift: () => number;
  /** Leaving in a vehicle: food stays home, dirty dishes go in the basin. True if something was put down. */
  putDown: () => boolean;
  holding: () => string | null;
  /** Something bought at a shop. */
  buy: (what: 'chai' | 'milk') => void;
  /** Hand your glass of chai to someone, who gives back an empty one. */
  shareChai: () => void;
  /** Pour the milk you are carrying; false without any. */
  pourMilk: () => boolean;
  /** Milk in the fridge, and whether there is more in your bag. */
  stock: () => { milk: number; bag: boolean };
  setStock: (stock: { milk: number; bag: boolean }) => void;
}

const FULL_FRIDGE = 3; // helpings of milk

type Dish = 'chai' | 'maggi';
type Carried = 'milk' | 'packet' | Dish | 'dirty chai' | 'dirty maggi';

const COOK_SECONDS = 5;
const WASH_SECONDS = 3;
const HELPINGS = 3; // sips in a glass, bites on a plate
const NAME: Record<Dish, string> = { chai: 'chai', maggi: 'Maggi' };
const WARE: Record<Dish, string> = { chai: 'glass', maggi: 'plate' };

function box(parent: THREE.Object3D, size: [number, number, number], pos: [number, number, number], color: string, glow = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: glow })
  );
  mesh.position.set(...pos);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Chai and Maggi from start to finish: milk or a packet, the stove, eat or drink, then wash up and put it on the rack.
 * There is one glass and one plate, so a dirty one has to be washed before it can be used again.
 */
export function buildKitchen(parent: THREE.Object3D, floorY: number): Kitchen {
  const g = keepMoving(new THREE.Group());
  g.position.y = floorY;
  parent.add(g);

  // Fridge: a lit shelf panel on the front, hidden by a door hinged at the wall side
  box(g, [0.57, 1.5, 0.01], [8.1, 0.88, -5.57], '#f4f8ff', 0.5);
  for (const y of [0.5, 0.9, 1.3]) {
    box(g, [0.57, 0.02, 0.06], [8.1, y, -5.54], '#b8c4cc');
    ['#e2574c', '#f3c65f', '#4c8a4a'].forEach((color, i) => (y === 0.9 && i === 1) || box( // the milk stands there
      g, [0.09, 0.14, 0.05], [7.93 + i * 0.17, y + 0.08, -5.54], color));
  }
  const door = new THREE.Group();
  door.position.set(7.78, 0.86, -5.5);
  box(door, [0.64, 1.66, 0.04], [0.32, 0, 0], '#c3c8cc');
  box(door, [0.03, 0.5, 0.04], [0.58, 0.1, 0.04], '#6d747a');
  g.add(door);

  // Stove, chai pan and glass on the east counter
  box(g, [0.46, 0.04, 0.7], [12.15, 0.9, -4.9], '#22262a');
  const flame = box(g, [0.16, 0.02, 0.16], [12.15, 0.93, -4.9], '#3f8cff', 1.5);
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.12, 14), new THREE.MeshStandardMaterial({ color: '#b9bec4', metalness: 0.7, roughness: 0.3 }));
  pan.position.set(12.15, 1.0, -4.9);
  g.add(pan);
  const round = (parent: THREE.Object3D, top: number, bottom: number, height: number, y: number, color: string): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.4 }));
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  };
  // Things you can carry; each stands on its own origin
  const glass = new THREE.Group();
  round(glass, 0.04, 0.032, 0.1, 0.05, '#dfe9ec');
  const chaiInside = round(glass, 0.041, 0.034, 0.075, 0.045, '#b5703a');
  const plate = new THREE.Group();
  round(plate, 0.12, 0.08, 0.02, 0.01, '#f4f6f7');
  const noodles = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const strand = new THREE.Mesh(new THREE.TorusGeometry(0.035 + (i % 3) * 0.013, 0.009, 5, 14), new THREE.MeshStandardMaterial({ color: i % 2 ? '#f0c04c' : '#e5ab36', roughness: 0.6 }));
    strand.position.set(Math.cos(i * 2.4) * 0.025, 0.03 + i * 0.006, Math.sin(i * 2.4) * 0.025);
    strand.rotation.set(Math.PI / 2 + Math.sin(i * 5) * 0.35, Math.cos(i * 3) * 0.35, 0);
    noodles.add(strand);
  }
  plate.add(noodles);
  const milk = new THREE.Group();
  box(milk, [0.08, 0.15, 0.07], [0, 0.075, 0], '#f7fafc');
  box(milk, [0.082, 0.05, 0.072], [0, 0.06, 0], '#3a7fd0');
  const packet = new THREE.Group();
  const drawPacket = (parent: THREE.Object3D, x: number, z: number): void => {
    box(parent, [0.13, 0.1, 0.035], [x, 0.05, z], '#f4c91f');
    box(parent, [0.132, 0.03, 0.037], [x, 0.055, z], '#d3342c');
  };
  drawPacket(packet, 0, 0);
  const stock = new THREE.Group(); // the packets on the south counter
  stock.position.set(9.6, 0.88, -3.35);
  for (let i = 0; i < 3; i++) drawPacket(stock, i * 0.02, i * -0.05);
  g.add(stock);
  // Dish rack beside the basin
  for (const z of [-3.5, -3.24]) box(g, [0.42, 0.015, 0.015], [11.5, 0.95, z], '#aab2b8');
  for (const x of [11.3, 11.5, 11.7]) box(g, [0.015, 0.07, 0.27], [x, 0.915, -3.37], '#aab2b8');

  const held = keepMoving(new THREE.Group());
  const put = (thing: THREE.Object3D, parent: THREE.Object3D, x = 0, y = 0, z = 0): void => {
    if (thing.parent !== parent) parent.add(thing);
    thing.position.set(x, y, z);
  };
  const steam = [0, 1, 2].map(() => {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false }));
    g.add(puff);
    return puff;
  });

  // Sink under the window on the south counter
  box(g, [0.56, 0.02, 0.4], [10.8, 0.885, -3.42], '#8f979e');
  box(g, [0.04, 0.3, 0.04], [10.8, 1.03, -3.2], '#d3d8dc');
  box(g, [0.04, 0.04, 0.2], [10.8, 1.18, -3.28], '#d3d8dc');
  const water = box(g, [0.025, 0.27, 0.025], [10.8, 1.03, -3.37], '#9fd8f2', 0.3);

  let fridgeOpen = false;
  let tapOn = false;
  let hands: Carried | null = null;
  let helpings = 0;
  let borrowed = false; // the tea shop's glass goes back to the shop
  let milkLeft = FULL_FRIDGE;
  let bag = false;
  let pot: Dish | null = null;
  let readyAt = 0;
  let basin: Dish[] = []; // dirty, or washed and waiting for the rack
  let washed = false;
  let washedAt = 0; // 0: not washing
  let closeAt = 0;
  let liftedAt = -9;
  let now = 0;
  let last = 0;
  let wasHot = false;

  const cooked = (): boolean => pot !== null && now >= readyAt;
  const meal = (): Dish | null => (hands === 'chai' || hands === 'maggi' ? hands : null);
  const dirty = (): Dish | null => (hands === 'dirty chai' ? 'chai' : hands === 'dirty maggi' ? 'maggi' : null);
  const inUse = (dish: Dish): boolean => meal() === dish || dirty() === dish || basin.includes(dish);
  const mealText = (): string | null => {
    const dish = meal();
    return dish && `${dish === 'chai' ? 'Drink' : 'Eat'} ${NAME[dish]}`;
  };
  const have = (): void => {
    const dish = meal();
    if (!dish || now - liftedAt < 0.9) return;
    liftedAt = now;
    if (--helpings > 0) return;
    if (borrowed) {
      hands = null;
      borrowed = false;
      kitchen.notify('Ahh, good chaa! You gave the glass back');
      return;
    }
    hands = `dirty ${dish}`;
    kitchen.notify(`${dish === 'chai' ? 'Ahh, good chai' : 'That was tasty'}. Now take the ${WARE[dish]} to the basin`);
  };
  const useMilk = (): void => {
    hands = null;
    if (--milkLeft === 0 && !bag) kitchen.notify('That was the last of the milk. Buy some at Kudla Stores, near the tea shop');
  };
  /** What the stove would cook with what you are holding. */
  const ingredient = (): Dish | null => (hands === 'milk' ? 'chai' : hands === 'packet' ? 'maggi' : null);

  const kitchen: Kitchen = {
    notify: () => {},
    interactables: [
      {
        id: 'fridge',
        kind: 'kitchen',
        position: { x: 8.1, y: floorY + 1, z: -5.4 },
        radius: 1.8,
        getPrompt: () => (hands === 'milk' ? 'E — Put the milk back' : !fridgeOpen ? 'E — Open fridge' : bag ? 'E — Put the milk in the fridge' : hands ? 'E — Close fridge' : milkLeft ? 'E — Take milk' : 'No milk left. Buy some at Kudla Stores'),
        interact: () => {
          if (hands === 'milk') hands = null;
          else if (fridgeOpen && bag) {
            bag = false;
            milkLeft = FULL_FRIDGE;
            closeAt = now + 6;
            return;
          } else if (fridgeOpen && !hands && milkLeft) hands = 'milk';
          else {
            fridgeOpen = !fridgeOpen;
            closeAt = now + 8; // swings shut by itself if you walk off
            return;
          }
          closeAt = now + 0.7;
        },
      },
      {
        id: 'maggi',
        kind: 'kitchen',
        position: { x: 9.6, y: floorY + 1.1, z: -3.5 },
        radius: 1.5,
        getPrompt: () => (hands === 'packet' ? 'E — Put the Maggi back' : hands ? 'Your hands are full' : 'E — Take a Maggi packet'),
        interact: () => {
          if (hands === 'packet') hands = null;
          else if (!hands) hands = 'packet';
        },
      },
      {
        id: 'stove',
        kind: 'kitchen',
        position: { x: 11.95, y: floorY + 1.1, z: -4.9 },
        radius: 1.8,
        getPrompt: () => {
          if (pot) {
            if (!cooked()) return `${pot === 'chai' ? 'Chai' : 'Maggi'} is cooking…`;
            return hands ? 'Your hands are full' : pot === 'chai' ? 'E — Pour the chai' : 'E — Serve the Maggi';
          }
          const dish = ingredient();
          if (dish) return inUse(dish) ? `Wash the ${WARE[dish]} in the basin first` : dish === 'chai' ? 'E — Make chai' : 'E — Cook Maggi';
          if (meal()) return `E — ${mealText()}`;
          return dirty() ? 'Take it to the basin to wash' : 'Get milk from the fridge, or a Maggi packet';
        },
        interact: () => {
          if (pot) {
            if (!cooked() || hands) return;
            hands = pot;
            helpings = HELPINGS;
            pot = null;
            if (hands === 'maggi') kitchen.notify('Take it to the sofa and sit down to eat');
            return;
          }
          const dish = ingredient();
          if (!dish) have();
          else if (!inUse(dish)) {
            pot = dish;
            if (dish === 'chai') useMilk();
            else hands = null;
            readyAt = now + COOK_SECONDS;
          }
        },
      },
      {
        id: 'tap',
        kind: 'kitchen',
        position: { x: 10.8, y: floorY + 1.1, z: -3.6 },
        radius: 1.8,
        getPrompt: () => {
          const dish = dirty();
          if (washedAt) return 'Washing up…';
          if (dish) return `E — Put the ${WARE[dish]} in the basin`;
          if (basin.length) return washed ? 'E — Keep it on the rack' : 'E — Wash up';
          return tapOn ? 'E — Turn off tap' : 'E — Turn on tap';
        },
        interact: () => {
          const dish = dirty();
          if (washedAt) return;
          if (dish) {
            basin.push(dish);
            hands = null;
            washed = false;
          } else if (!basin.length) tapOn = !tapOn;
          else if (washed) {
            basin = [];
            washed = false;
            kitchen.notify('All clean and put away');
          } else {
            tapOn = true;
            washedAt = now + WASH_SECONDS;
          }
        },
      },
    ],
    held,
    carrying: () => hands !== null,
    meal: mealText,
    have,
    lift: () => Math.sin(Math.PI * Math.min(1, Math.max(0, (now - liftedAt) / 0.9))),
    holding: () => hands,
    buy: (what) => {
      if (what === 'milk') {
        if (bag || milkLeft === FULL_FRIDGE) kitchen.notify(bag ? 'You already have milk in your bag' : 'The fridge at home is already full of milk');
        else {
          bag = true;
          kitchen.notify('Milk is in your bag. Put it in the fridge at home');
        }
      } else if (hands) kitchen.notify('Your hands are full');
      else {
        hands = 'chai';
        helpings = HELPINGS;
        borrowed = true;
      }
    },
    shareChai: () => {
      if (hands !== 'chai') return;
      hands = borrowed ? null : 'dirty chai';
      borrowed = false;
    },
    pourMilk: () => {
      if (hands !== 'milk') return false;
      useMilk();
      return true;
    },
    stock: () => ({ milk: milkLeft, bag }),
    setStock: (stock) => {
      milkLeft = Math.min(FULL_FRIDGE, Math.max(0, stock.milk));
      bag = stock.bag;
    },
    putDown: () => {
      if (!hands) return false;
      const dish = borrowed ? null : meal() ?? dirty();
      borrowed = false;
      if (dish) {
        basin.push(dish);
        washed = false;
      }
      hands = null;
      return true;
    },
    update: (time) => {
      const dt = Math.min(0.05, Math.max(0, time - last));
      last = now = time;
      const hot = cooked();
      if (hot && !wasHot) kitchen.notify(pot === 'chai' ? 'Chai is ready' : 'Maggi is ready');
      wasHot = hot;
      if (fridgeOpen && now >= closeAt) fridgeOpen = false;
      if (washedAt && now >= washedAt) {
        washedAt = 0;
        washed = true;
        tapOn = false;
      }
      door.rotation.y += ((fridgeOpen ? -1.55 : 0) - door.rotation.y) * Math.min(1, dt * 8);
      water.visible = tapOn;
      flame.visible = pot !== null && !hot;

      const place = (thing: THREE.Object3D, dish: Dish, rackX: number): void => {
        if (meal() === dish || dirty() === dish) put(thing, held);
        else if (basin.includes(dish)) put(thing, g, dish === 'chai' ? 10.68 : 10.88, 0.9, -3.45);
        else if (hot && pot === dish) put(thing, g, 12.02, 0.88, -4.35);
        else put(thing, g, rackX, 0.93, -3.37);
      };
      place(glass, 'chai', 11.4);
      place(plate, 'maggi', 11.6);
      chaiInside.visible = hands === 'chai' || (hot && pot === 'chai');
      chaiInside.scale.y = hands === 'chai' ? (helpings + 0.5) / (HELPINGS + 0.5) : 1;
      noodles.visible = hands === 'maggi' || (hot && pot === 'maggi');
      noodles.scale.setScalar(hands === 'maggi' ? (helpings + 1) / (HELPINGS + 1) : 1);
      if (hands === 'milk') put(milk, held);
      else put(milk, g, 8.1, 0.91, -5.53);
      milk.visible = hands === 'milk' || milkLeft > 0;
      packet.visible = hands === 'packet';
      put(packet, held);

      steam.forEach((puff, i) => {
        puff.visible = pot !== null;
        const t = (time * 0.5 + i / 3) % 1;
        const [x, y, z] = hot ? [12.02, 0.98, -4.35] : [12.15, 1.08, -4.9];
        puff.position.set(x + Math.sin(time * 2 + i) * 0.03, y + t * 0.45, z);
        puff.scale.setScalar((hot ? 0.5 : 1) * (0.5 + t));
        (puff.material as THREE.MeshBasicMaterial).opacity = 0.4 * (1 - t);
      });
    },
    reset: () => {
      fridgeOpen = tapOn = false;
      hands = pot = null;
      milkLeft = FULL_FRIDGE;
      bag = borrowed = false;
      basin = [];
      washed = false;
      washedAt = 0;
    },
  };
  kitchen.update(0);
  return kitchen;
}
