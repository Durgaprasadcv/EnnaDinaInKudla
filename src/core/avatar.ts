import * as THREE from 'three';

/**
 * Your character's look. Edit these to match your photo; every body part reads from here.
 * Shared by the walking player, the bike rider and the car driver.
 */
export const MY_LOOK = {
  // From the owner's selfie: warm medium-brown skin, thick messy dark hair,
  // full beard going grey, blue round-neck tee, broad build.
  skin: '#8a5a3c',
  hair: '#1b1715',
  beardColor: '#3e3834', // salt-and-pepper
  hairStyle: 'messy' as 'short' | 'messy' | 'long' | 'bald',
  beard: true,
  mustache: true,
  glasses: false,
  shirt: '#3d6db3',
  pants: '#34496b', // jeans
  shoes: '#e6e8eb',
  heightM: 1.75, // whole figure scales to this
  build: 1.18, // 1 = slim; widens torso, waist and shoulders
};
export type Look = typeof MY_LOOK;

export type AvatarPose = 'stand' | 'walk' | 'run' | 'sit' | 'ride' | 'scooter' | 'scooterStop' | 'drive' | 'jump';

export interface AvatarRig {
  root: THREE.Group;      // feet at y = 0, front faces -Z (yaw = 0 convention)
  body: THREE.Group;      // everything above the hips; leans for running / riding
  hipL: THREE.Group; kneeL: THREE.Group;
  hipR: THREE.Group; kneeR: THREE.Group;
  shoulderL: THREE.Group; elbowL: THREE.Group;
  shoulderR: THREE.Group; elbowR: THREE.Group;
  hand: THREE.Group;      // right hand; attach held items here
  head: THREE.Group;      // turns to glance around while standing
  /** Height of the hip joint above the feet, in metres, after scaling. */
  hipHeight: number;
}

const HIP_Y = 0.92; // in an unscaled 1.75 m figure
const mats = new Map<string, THREE.MeshStandardMaterial>();
const mat = (color: string, roughness = 0.8) => {
  const key = color + roughness;
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness }));
  return mats.get(key)!;
};

function part(geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Tapered limb segment hanging down from its pivot. */
function limb(rTop: number, rBot: number, len: number, m: THREE.Material, parent: THREE.Object3D) {
  return part(new THREE.CylinderGeometry(rTop, rBot, len, 8), m, 0, -len / 2, 0, parent);
}

export function buildAvatar(look: Look = MY_LOOK): AvatarRig {
  const root = new THREE.Group();
  root.name = 'avatar';
  root.userData.moving = true; // see world/mergeStatic.ts
  const scaled = new THREE.Group();
  const s = look.heightM / 1.75;
  scaled.scale.setScalar(s);
  root.add(scaled);

  const skin = mat(look.skin, 0.75);
  const shirt = mat(look.shirt, 0.72);
  const pants = mat(look.pants, 0.82);
  const shoe = mat(look.shoes, 0.6);
  const hairM = mat(look.hair, 0.9);

  // Legs: hip -> knee -> foot
  const leg = (x: number) => {
    const hip = new THREE.Group();
    hip.position.set(x, HIP_Y, 0);
    scaled.add(hip);
    limb(0.085, 0.07, 0.45, pants, hip);
    const knee = new THREE.Group();
    knee.position.y = -0.45;
    hip.add(knee);
    limb(0.068, 0.055, 0.42, pants, knee);
    part(new THREE.BoxGeometry(0.115, 0.035, 0.27), shoe, 0, -0.465, -0.055, knee); // white sole
    part(new THREE.BoxGeometry(0.105, 0.06, 0.22), mat('#2b2f36', 0.7), 0, -0.42, -0.04, knee); // sneaker upper
    return { hip, knee };
  };
  const L = leg(-0.095);
  const R = leg(0.095);

  // Upper body pivots at the hips so it can lean as one piece
  const body = new THREE.Group();
  body.position.y = HIP_Y;
  scaled.add(body);
  const waist = part(new THREE.CylinderGeometry(0.15, 0.14, 0.14, 10), pants, 0, 0.04, 0, body); // waist / belt line
  waist.scale.set(look.build, 1, look.build);
  const torso = part(new THREE.CapsuleGeometry(0.15, 0.26, 4, 10), shirt, 0, 0.3, 0, body);
  torso.scale.set(1.25 * look.build, 1, 0.78 * look.build * look.build); // broad builds carry it in front too
  part(new THREE.CylinderGeometry(0.055 * look.build, 0.065 * look.build, 0.1, 10), skin, 0, 0.56, 0, body); // neck

  const head = new THREE.Group();
  head.position.y = 0.72;
  body.add(head);
  const skull = part(new THREE.SphereGeometry(0.12, 18, 14), skin, 0, 0, 0, head);
  skull.scale.set(1, 1.12, 1.06);
  const dark = mat('#141110', 0.4);
  const white = mat('#f4f1ea', 0.5);
  for (const ex of [-0.042, 0.042]) {
    part(new THREE.SphereGeometry(0.018, 10, 8), white, ex, 0.02, -0.11, head).scale.set(1.25, 0.8, 0.5); // eye white
    part(new THREE.SphereGeometry(0.0095, 8, 6), dark, ex, 0.02, -0.119, head); // iris
    part(new THREE.BoxGeometry(0.042, 0.011, 0.014), mat(look.hair, 0.9), ex, 0.05, -0.115, head).rotation.z = ex > 0 ? -0.12 : 0.12; // eyebrow
    part(new THREE.SphereGeometry(0.026, 8, 6), skin, ex > 0 ? 0.12 : -0.12, 0.0, 0.005, head).scale.set(0.45, 1, 0.8); // ear
  }
  part(new THREE.BoxGeometry(0.026, 0.045, 0.036), skin, 0, -0.012, -0.125, head).rotation.x = -0.15; // nose

  if (look.hairStyle !== 'bald') {
    const cap = part(new THREE.SphereGeometry(0.122, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), hairM, 0, 0.03, 0.012, head);
    cap.scale.set(1.02, 1.12, 1.06);
    if (look.hairStyle === 'long') part(new THREE.BoxGeometry(0.22, 0.2, 0.06), hairM, 0, -0.06, 0.1, head);
    if (look.hairStyle === 'messy') {
      // A few tufts on top for volume
      for (const [tx, tz, r] of [[-0.05, 0.0, 0.06], [0.05, -0.02, 0.058], [0, 0.05, 0.062], [0.02, -0.06, 0.05]]) {
        part(new THREE.SphereGeometry(r, 8, 6), hairM, tx, 0.1, tz, head);
      }
    }
  }
  if (look.beard) {
    const beardM = mat(look.beardColor, 0.95);
    const beard = part(new THREE.SphereGeometry(0.105, 12, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), beardM, 0, -0.02, -0.012, head);
    beard.scale.set(1.08, 1.3, 1.08); // full beard down onto the neck
  }
  if (look.mustache) part(new THREE.BoxGeometry(0.07, 0.015, 0.02), hairM, 0, -0.042, -0.118, head);
  if (look.glasses) {
    const frame = mat('#222222', 0.3);
    for (const ex of [-0.042, 0.042]) part(new THREE.TorusGeometry(0.027, 0.005, 6, 14), frame, ex, 0.02, -0.122, head);
    part(new THREE.BoxGeometry(0.03, 0.006, 0.006), frame, 0, 0.022, -0.124, head);
  }

  // Arms: shoulder -> elbow -> hand
  const arm = (x: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(x, 0.48, 0);
    body.add(shoulder);
    part(new THREE.SphereGeometry(0.07, 16, 12), shirt, 0, 0, 0, shoulder);
    limb(0.05, 0.046, 0.28, skin, shoulder); // upper arm
    part(new THREE.CylinderGeometry(0.07, 0.068, 0.15, 16), shirt, 0, -0.07, 0, shoulder); // tee sleeve
    const elbow = new THREE.Group();
    elbow.position.y = -0.28;
    shoulder.add(elbow);
    limb(0.045, 0.038, 0.25, skin, elbow);
    const hand = new THREE.Group();
    hand.position.y = -0.27;
    elbow.add(hand);
    part(new THREE.BoxGeometry(0.07, 0.09, 0.04), skin, 0, -0.03, 0, hand); // palm and fingers
    part(new THREE.CapsuleGeometry(0.013, 0.03, 3, 6), skin, x > 0 ? -0.035 : 0.035, -0.015, -0.02, hand).rotation.z = x > 0 ? 0.5 : -0.5; // thumb
    return { shoulder, elbow, hand };
  };
  const AL = arm(-0.215 * look.build);
  const AR = arm(0.215 * look.build);

  return {
    root, body,
    hipL: L.hip, kneeL: L.knee, hipR: R.hip, kneeR: R.knee,
    shoulderL: AL.shoulder, elbowL: AL.elbow, shoulderR: AR.shoulder, elbowR: AR.elbow,
    hand: AR.hand,
    head,
    hipHeight: HIP_Y * s,
  };
}

const ease = (cur: number, target: number, k: number) => cur + (target - cur) * k;

/**
 * Blend the rig toward a pose. `phase` drives the walk cycle; `t` is elapsed seconds (idle breathing).
 * Positive hip/shoulder rotation.x swings the limb forward (-Z); negative knee bends the shin back.
 */
export function poseAvatar(rig: AvatarRig, pose: AvatarPose, phase: number, t: number, dt: number, holdingKey = false): void {
  const k = Math.min(1, dt * 12);
  const sw = Math.sin(phase);
  let hipL = 0, hipR = 0, kneeL = -0.04, kneeR = -0.04;
  let shL = 0.04, shR = 0.04, elL = 0.12, elR = 0.12, lean = 0, armOut = 0.08, twist = 0, bob = 0, look = 0;

  switch (pose) {
    case 'walk':
    case 'run': {
      const run = pose === 'run';
      const amt = run ? 0.75 : 0.45;
      hipL = sw * amt; hipR = -sw * amt;
      // Bend the knee of the leg that is swinging through
      kneeL = -(0.1 + Math.max(0, -Math.cos(phase)) * (run ? 1.2 : 0.7));
      kneeR = -(0.1 + Math.max(0, Math.cos(phase)) * (run ? 1.2 : 0.7));
      shL = -sw * amt * 0.9; shR = sw * amt * 0.9;
      elL = elR = run ? 1.2 : 0.3;
      lean = run ? 0.18 : 0.04;
      twist = sw * (run ? 0.12 : 0.07); // shoulders turn against the hips
      bob = Math.abs(Math.cos(phase)) * (run ? 0.045 : 0.025); // up as each leg passes under the body
      break;
    }
    case 'sit':
    case 'drive':
      hipL = hipR = 1.5; kneeL = kneeR = -1.45;
      if (pose === 'drive') { shL = shR = 0.95; elL = elR = 0.55; armOut = 0.02; }
      else { shL = shR = 0.35; elL = elR = 0.9; }
      break;
    case 'scooter': // upright, knees forward, feet flat on the floorboard
      hipL = hipR = 1.35; kneeL = kneeR = -1.25;
      shL = shR = 0.85; elL = elR = 0.5; lean = 0.04; armOut = 0.14;
      break;
    case 'scooterStop': // stopped: left foot down on the road, right foot on the floorboard
      hipL = 0.55; kneeL = -0.35; hipR = 1.35; kneeR = -1.25;
      shL = shR = 0.85; elL = elR = 0.5; lean = 0.02; armOut = 0.14;
      break;
    case 'ride':
      hipL = hipR = 1.25; kneeL = kneeR = -1.75;
      shL = shR = 1.05; elL = elR = 0.35; lean = 0.35; armOut = 0.12;
      break;
    case 'jump': // knees tucked, arms out for balance
      hipL = 1.0; hipR = 0.6; kneeL = -1.3; kneeR = -1.0;
      shL = shR = 0.5; elL = elR = 0.6; lean = 0.15; armOut = 0.7;
      break;
    default: // stand: gentle breathing sway and an occasional look around
      shL = 0.04 + Math.sin(t * 1.6) * 0.03;
      shR = 0.04 - Math.sin(t * 1.6) * 0.03;
      look = Math.sin(t * 0.37) * Math.sin(t * 0.23) * 0.6;
  }
  if (holdingKey && (pose === 'stand' || pose === 'walk' || pose === 'run')) { shR = 0.45; elR = 0.7; }

  rig.hipL.rotation.x = ease(rig.hipL.rotation.x, hipL, k);
  rig.hipR.rotation.x = ease(rig.hipR.rotation.x, hipR, k);
  rig.kneeL.rotation.x = ease(rig.kneeL.rotation.x, kneeL, k);
  rig.kneeR.rotation.x = ease(rig.kneeR.rotation.x, kneeR, k);
  rig.shoulderL.rotation.x = ease(rig.shoulderL.rotation.x, shL, k);
  rig.shoulderR.rotation.x = ease(rig.shoulderR.rotation.x, shR, k);
  rig.shoulderL.rotation.z = ease(rig.shoulderL.rotation.z, -armOut, k);
  rig.shoulderR.rotation.z = ease(rig.shoulderR.rotation.z, armOut, k);
  rig.elbowL.rotation.x = ease(rig.elbowL.rotation.x, elL, k);
  rig.elbowR.rotation.x = ease(rig.elbowR.rotation.x, elR, k);
  rig.body.rotation.x = ease(rig.body.rotation.x, -lean, k);
  rig.body.rotation.y = ease(rig.body.rotation.y, twist, k);
  rig.body.position.y = HIP_Y + bob;
  rig.head.rotation.y = ease(rig.head.rotation.y, look - twist, Math.min(1, dt * 3)); // the head stays facing ahead
  rig.body.scale.y = 1 + Math.sin(t * 1.6) * 0.008; // breathing
}
