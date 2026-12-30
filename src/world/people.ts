import * as THREE from 'three';
import { buildAvatar, MY_LOOK, poseAvatar, type AvatarRig, type Look } from '../core/avatar';
import type { AABBCollider, Interactable, Vec3 } from '../core/types';
import { keepMoving } from './mergeStatic';
import { order, repliesTo, type Line, type Reply } from './talk';
import { umbrella } from './weather';

export interface People {
  interactables: Interactable[];
  /** Set by the game to start a conversation. */
  talk: (name: string, opening: Line, replies: Reply[]) => void;
  /** Make anyone talkable. `position` may be a live object that moves. */
  addTalker: (id: string, name: string, position: Vec3, lines: readonly Line[], menu?: readonly Reply[], onTalk?: () => void) => void;
  /** Set by the game: whether a conversation is open. */
  talking: () => boolean;
  /** Set by the game: the temple bell was rung. */
  onBell: () => void;
  /** Set by the game: 0 dry to 1 pouring. Umbrellas go up. */
  rain: number;
  update: (time: number, dt: number) => void;
}

export const UMBRELLA_RAIN = 0.3;

/** Moves something from its spot beside the practice loop to its spot in another world. `near` is the x of what it belongs to. */
export type Place = (x: number, z: number, yaw: number, near: number) => { x: number; y: number; z: number; yaw: number };

/** Shopkeepers and regulars who stay in one place. */
export function buildPeople(group: THREE.Group, colliders: AABBCollider[], place: Place = (x, z, yaw) => ({ x, y: 0, z, yaw })): People {
  const rigs: Array<{ rig: AvatarRig; cover: THREE.Group | null }> = [];
  let bellRung = -99, clock = 0;
  const bell = keepMoving(new THREE.Group());
  const people: People = {
    interactables: [],
    talk: () => {},
    talking: () => false,
    onBell: () => {},
    rain: 0,
    addTalker: (id, name, position, lines, menu, onTalk) => {
      let next = 0;
      people.interactables.push({
        id,
        kind: 'person',
        position,
        radius: 2.8,
        getPrompt: () => `E — Talk to ${name}`,
        interact: () => {
          const line = lines[next];
          next = (next + 1) % lines.length;
          people.talk(name, line, [...(menu ?? repliesTo(line))]);
          onTalk?.();
        },
      });
    },
    update: (time, dt) => {
      clock = time;
      for (const { rig, cover } of rigs) {
        if (cover) cover.visible = people.rain > UMBRELLA_RAIN;
        poseAvatar(rig, 'stand', 0, time, dt, cover?.visible);
      }
      const since = time - bellRung;
      bell.rotation.x = since < 4 ? Math.sin(since * 7) * 0.55 * Math.exp(-since) : 0;
    },
  };

  const stand = (id: string, name: string, homeX: number, homeZ: number, homeYaw: number, look: Partial<Look>, lines: readonly Line[], menu?: readonly Reply[], near = homeX): void => {
    const { x, y, z, yaw } = place(homeX, homeZ, homeYaw, near);
    const rig = buildAvatar({ ...MY_LOOK, beard: false, mustache: false, build: 1.05, ...look });
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = yaw;
    group.add(rig.root);
    const cover = id.endsWith('_keeper') ? null : umbrella(id === 'bus_akka' ? '#2f6fb5' : '#24272b'); // shopkeepers have their awnings
    if (cover) {
      cover.position.set(0.27, 1.2, -0.3);
      rig.root.add(cover);
    }
    rigs.push({ rig, cover });
    colliders.push({ id, minX: x - 0.28, maxX: x + 0.28, minZ: z - 0.28, maxZ: z + 0.28, minY: y, maxY: y + 1.8 });
    people.addTalker(id, name, { x, y: y + 1.2, z }, lines, menu);
  };

  /** A shopkeeper asks what you would like; the replies are the menu. */
  const keeper = (id: string, name: string, x: number, shopX: number, look: Partial<Look>, lines: readonly Line[], menu: readonly Reply[]): void =>
    stand(id, name, x, 25.5, 0, look, lines, menu, shopX);
  const WHAT: Line = ['Namaskara! Enchina bodu?', 'Hello! What would you like?'];

  keeper('store_keeper', 'Shopkeeper', -15.3, -12, { shirt: '#e7e2d3', pants: '#e7e2d3', mustache: true }, [WHAT], [
    order('Per', 'Milk', ['Dettonle. Solmelu!', 'Here, take it. Thank you!'], 'milk'), order('Goli soda', 'A goli soda'), order('Banana chips', 'Banana chips'),
  ]);
  keeper('tea_keeper', 'Chaa anna', 9.2, 12, { shirt: '#5a7fb0', pants: '#3a3d45', hairStyle: 'short' }, [['Bale, kullule. Chaa bodu?', 'Come, sit. Would you like tea?'], WHAT], [
    order('Chaa', 'Tea', undefined, 'chai'), order('Buns', 'Mangalore buns'), order('Niiru', 'Water', ['Niiru dettonle.', 'Here, have some water.']),
  ]);
  keeper('oota_keeper', 'Oota akka', -26.3, -23.5, { shirt: '#b8336a', pants: '#b8336a', hairStyle: 'long', heightM: 1.62 }, [['Bale, kullule. Vanas aanda?', 'Come, sit. Have you eaten?'], WHAT], [
    order('Neer dosa', 'Neer dosa'), order('Fish fry', 'Fish fry'), order('Goli baje', 'Goli baje', ['Dettonle. Solmelu!', 'Here, take it. Thank you!']),
  ]);

  stand('temple_ajja', 'Ajja', -22, -51.5, Math.PI, { shirt: '#f2f2f2', pants: '#f2f2f2', hairStyle: 'bald', beard: true, beardColor: '#d8d4cc' }, [
    ['Namaskara, bale.', 'Hello, come.'],
    ['Encha ullar?', 'How are you?'],
    ['Yedde aavad!', 'May good things happen!'],
    ['Kuda bale.', 'Come again.'],
  ], undefined, -24);
  stand('bus_akka', 'Akka', 22.4, -33.4, Math.PI, { shirt: '#e0a030', pants: '#7a2f50', hairStyle: 'long', heightM: 1.6 }, [
    ['Bus barpundu.', 'The bus is coming.'],
    ['Onji nimisha unthule.', 'Please wait a moment.'],
    ['Enchina vishesha?', "What's new?"],
    ['Yaan barpe.', "I'm off, see you!"],
  ], undefined, 24);
  // Temple bell on a frame beside the steps
  const at = place(-26.4, -51.9, 0, -24);
  const frame = new THREE.Group();
  frame.position.set(at.x, at.y, at.z);
  frame.rotation.y = at.yaw;
  const wood = new THREE.MeshStandardMaterial({ color: '#6e4a2e', roughness: 0.8 });
  const brass = new THREE.MeshStandardMaterial({ color: '#d9a441', metalness: 0.7, roughness: 0.3 });
  const add = (to: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number): void => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true;
    to.add(mesh);
  };
  for (const x of [-0.5, 0.5]) add(frame, new THREE.BoxGeometry(0.1, 2.3, 0.1), wood, x, 1.15);
  add(frame, new THREE.BoxGeometry(1.2, 0.1, 0.12), wood, 0, 2.3);
  bell.position.y = 2.25;
  add(bell, new THREE.CylinderGeometry(0.012, 0.012, 0.35, 6), brass, 0, -0.17);
  add(bell, new THREE.CylinderGeometry(0.09, 0.2, 0.32, 16), brass, 0, -0.48);
  add(bell, new THREE.SphereGeometry(0.05, 8, 6), brass, 0, -0.66);
  frame.add(bell);
  group.add(frame);
  people.interactables.push({
    id: 'temple_bell',
    kind: 'person',
    position: { x: at.x, y: at.y + 1.3, z: at.z },
    radius: 2.4,
    getPrompt: () => 'E — Ring the temple bell',
    interact: () => {
      if (clock - bellRung < 1) return;
      bellRung = clock;
      people.onBell();
    },
  });
  return people;
}
