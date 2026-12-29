import * as THREE from 'three';
import { buildAvatar, MY_LOOK, poseAvatar, type AvatarRig, type Look } from '../core/avatar';
import type { AABBCollider, Interactable, Vec3 } from '../core/types';

/** Something said in Tulu, with its English meaning. */
type Line = readonly [tulu: string, english: string];

export const GREETINGS: readonly Line[] = [
  ['Namaskara! Encha ullar?', 'Hello! How are you?'],
  ['Enchina vishesha?', "What's new?"],
  ['Vanas aanda?', 'Have you eaten?'],
  ['Tulu barpunda?', 'Do you speak Tulu?'],
  ['Barsa barpundu!', 'Rain is coming!'],
  ['Yaan sowkhya.', 'I am well.'],
  ['Bokka thikkuga!', 'See you later!'],
  ['Eer thikudu mast santosha aand.', 'It was a pleasure to meet you.'],
];

export interface People {
  interactables: Interactable[];
  /** Set by the game to show what someone says. */
  notify: (message: string) => void;
  /** Make anyone talkable. `position` may be a live object that moves. */
  addTalker: (id: string, name: string, position: Vec3, lines: readonly Line[], prompt?: (next: number) => string, onTalk?: () => void) => void;
  update: (time: number, dt: number) => void;
}

/** Moves something from its spot beside the practice loop to its spot in another world. `near` is the x of what it belongs to. */
export type Place = (x: number, z: number, yaw: number, near: number) => { x: number; y: number; z: number; yaw: number };

/** Shopkeepers and regulars who stay in one place. */
export function buildPeople(group: THREE.Group, colliders: AABBCollider[], place: Place = (x, z, yaw) => ({ x, y: 0, z, yaw })): People {
  const rigs: AvatarRig[] = [];
  const people: People = {
    interactables: [],
    notify: () => {},
    addTalker: (id, name, position, lines, prompt = () => `E — Talk to ${name}`, onTalk) => {
      let next = 0;
      people.interactables.push({
        id,
        kind: 'person',
        position,
        radius: 2.8,
        chatName: name,
        getPrompt: () => prompt(next),
        interact: () => {
          const [tulu, english] = lines[next];
          next = (next + 1) % lines.length;
          people.notify(`${name}: “${tulu}” — ${english}`);
          onTalk?.();
        },
      });
    },
    update: (time, dt) => {
      for (const rig of rigs) poseAvatar(rig, 'stand', 0, time, dt);
    },
  };

  const stand = (id: string, name: string, homeX: number, homeZ: number, homeYaw: number, look: Partial<Look>, lines: readonly Line[], prompt?: (next: number) => string, near = homeX): void => {
    const { x, y, z, yaw } = place(homeX, homeZ, homeYaw, near);
    const rig = buildAvatar({ ...MY_LOOK, beard: false, mustache: false, build: 1.05, ...look });
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = yaw;
    group.add(rig.root);
    rigs.push(rig);
    colliders.push({ id, minX: x - 0.28, maxX: x + 0.28, minZ: z - 0.28, maxZ: z + 0.28, minY: y, maxY: y + 1.8 });
    people.addTalker(id, name, { x, y: y + 1.2, z }, lines, prompt);
  };

  /** A shopkeeper hands over the next thing on the menu each time. */
  const keeper = (id: string, name: string, x: number, shopX: number, look: Partial<Look>, menu: ReadonlyArray<readonly [item: string, tulu: string, english: string]>): void =>
    stand(id, name, x, 25.5, 0, look, menu.map(([, tulu, english]) => [tulu, english] as const), (next) => `E — Get ${menu[next][0]}`, shopX);

  keeper('store_keeper', 'Shopkeeper', -15.3, -12, { shirt: '#e7e2d3', pants: '#e7e2d3', mustache: true }, [
    ['a goli soda', 'Namaskara! Enchina bodu?', 'Hello! What would you like? Here, a cold goli soda'],
    ['banana chips', 'Yedde undu!', "It's good! Fresh banana chips"],
    ['chikki', 'Solmelu!', 'Thank you! Enjoy the chikki'],
  ]);
  keeper('tea_keeper', 'Chaa anna', 9.2, 12, { shirt: '#5a7fb0', pants: '#3a3d45', hairStyle: 'short' }, [
    ['hot chaa', 'Bale, kullule. Chaa parpara?', 'Come, sit. Will you have tea?'],
    ['Mangalore buns', 'Yedde undu!', "It's good! Hot Mangalore buns"],
    ['a glass of water', 'Niiru dettonle.', 'Here, have some water.'],
  ]);
  keeper('oota_keeper', 'Oota akka', -26.3, -23.5, { shirt: '#b8336a', pants: '#b8336a', hairStyle: 'long', heightM: 1.62 }, [
    ['neer dosa and kori gassi', 'Bale, kullule. Vanas aanda?', 'Come, sit. Have you eaten? Neer dosa and kori gassi for you'],
    ['a fish fry meal', 'Yedde undu!', "It's good! Fish fry, rice and curry"],
    ['goli baje', 'Solmelu!', 'Thank you! Hot goli baje with chutney'],
  ]);

  stand('temple_ajja', 'Ajja', -22, -51.5, Math.PI, { shirt: '#f2f2f2', pants: '#f2f2f2', hairStyle: 'bald', beard: true, beardColor: '#d8d4cc' }, [
    ['Namaskara, bale.', 'Hello, come'],
    ['Encha ullar?', 'How are you?'],
    ['Yedde aavad!', 'May good things happen!'],
    ['Kuda bale.', 'Come again.'],
  ], undefined, -24);
  stand('bus_akka', 'Akka', 22.4, -33.4, Math.PI, { shirt: '#e0a030', pants: '#7a2f50', hairStyle: 'long', heightM: 1.6 }, [
    ['Bus barpundu.', 'The bus is coming'],
    ['Onji nimisha unthule.', 'Please wait a moment.'],
    ['Enchina vishesha?', "What's new?"],
    ['Yaan barpe.', "I'm off, see you"],
  ], undefined, 24);
  return people;
}
