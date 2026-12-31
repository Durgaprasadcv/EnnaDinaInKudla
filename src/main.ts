import * as THREE from 'three';
import './ui/styles.css';
import { GameStore } from './core/events';
import { CONFIG } from './core/config';
import { GameAudio } from './core/audio';
import { TIME_OF_DAY, TIME_ORDER, PRESET_HOUR, MINUTES_PER_DAY, applyTimeAt, clockText, realSunOffset } from './core/timeOfDay';
import { InputManager } from './core/input';
import type { AABBCollider, InputState, SeatSpec, Vec3, VehicleId } from './core/types';
import { buildChores } from './world/chores';
import { Weather, skyDirection, umbrella, type Cover } from './world/weather';
import { UMBRELLA_RAIN } from './world/people';
import { clearSave, readSave, saveSpot, writeSave } from './core/save';
import { DEFAULT_HOUSE_LAYOUT } from './world/houseLayout';
import { buildWorld } from './world/buildWorld';
import { PRACTICE_TOUR, tourDestination, tourGuide } from './world/driveTour';
import { loadLocalMap, type MapWorld } from './world/map/mapWorld';
import { PlayerController, type Seat } from './player/playerController';
import { InteractionSystem } from './player/interaction';
import { blocksBody, isCircleBlocked } from './player/collision';
import { nextWaypoint } from './player/routeGuide';
import { KEY_LABEL, KeysManager } from './items/keysManager';
import { CarController } from './vehicles/carController';
import { BikeController } from './vehicles/bikeController';
import { FriendCarController } from './vehicles/friendCarController';
import { VenueController } from './vehicles/venueController';
import { VENUE_HOME } from './world/friend';
import type { Rickshaw } from './world/streetLife';
import type { VehicleBase } from './vehicles/vehicleBase';
import { Hud } from './ui/hud';
import { ChatBox } from './ui/chatBox';
import { TouchControls } from './ui/touchControls';
import { GREETINGS, repliesTo } from './world/talk';
import { touchWords } from './ui/touchWords';
import { GuideMarker, type GuideGoal } from './ui/guideMarker';
import { Together, alongIn, isSharedVehicle, roleIn, type Role, type SharedVehicle, type Spot } from './net/together';
import { LOOKS, OtherPlayer, PASSENGER_SEAT } from './net/otherPlayer';
import { SharedSky, hoursTo, hornVolume } from './net/sharedSky';
import { TogetherMenu } from './ui/togetherMenu';
import { PlayerChat } from './ui/playerChat';

declare global {
  interface Window {
    __game?: {
      map: MapWorld | null;
      weather: Weather;
      chores: ReturnType<typeof buildChores>;
      store: GameStore;
      player: PlayerController;
      car: CarController;
      bike: BikeController;
      friendCar: FriendCarController;
      venue: VenueController;
      keysManager: KeysManager;
      interaction: InteractionSystem;
      together: Together;
      otherPlayer: OtherPlayer;
      readonly hours: number;
    };
  }
}

/** Who you are: at home, or a friend who opened an invite link and starts at their own house. */
const ROLE: Role = roleIn(location.hash);
/** The real map and the practice loop keep separate saves, and so does playing as a friend. */
const slotFor = (map: MapWorld | null): string => `kudla-save-${map ? 'map' : 'loop'}${ROLE === 'home' ? '' : `-${ROLE}`}`;
/** Where the friend with the Venue starts and parks. */
const venueHome = (map: MapWorld | null): typeof VENUE_HOME => {
  if (!map) return VENUE_HOME;
  const { venue, friend } = map.manifest.street;
  if (venue) return venue;
  const [x, y, z] = friend?.car ?? [0, 0, 30]; // a map baked before there was one: behind the XEV 9S
  return { stand: friend?.stand ?? [x, y, z], car: [x + Math.sin(friend?.yaw ?? 0) * 6, y, z + Math.cos(friend?.yaw ?? 0) * 6], yaw: friend?.yaw ?? 0 };
};

function bootstrap(map: MapWorld | null): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9ad1f5');
  scene.fog = new THREE.Fog('#c2e3f8', 65, 195);

  const camera = new THREE.PerspectiveCamera(
    65,
    window.innerWidth / window.innerHeight,
    0.08,
    300
  );

  // Warm sunlit Kudla lighting
  const hemi = new THREE.HemisphereLight('#d9f0ff', '#6c7c4e', 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fff2d6', 2.0);
  sun.position.set(28, 42, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 140;
  sun.shadow.camera.left = -58;
  sun.shadow.camera.right = 58;
  sun.shadow.camera.top = 58;
  sun.shadow.camera.bottom = -58;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Core systems
  const store = new GameStore();
  let hasStarted = false;
  const audio = new GameAudio();
  let hours = PRESET_HOUR.morning + 1; // 8 AM start; a full day takes MINUTES_PER_DAY real minutes
  let glow = 0;

  const pauseGame = (): void => {
    store.setPaused(true);
    chat.close();
    playerChat.close();
    audio.pause();
    input.clearAll();
    input.exitPointerLock();
    saveNow();
  };

  const input = new InputManager(canvas, {
    onEscape: () => pauseGame(),
    onFocusLost: () => pauseGame(),
    onPointerLockLost: () => pauseGame(),
  });

  const resumeGame = (): void => {
    hasStarted = true;
    store.setPaused(false);
    input.clearAll();
    audio.start(); // needs this click as the user gesture
    // Request pointer lock if possible; if refused, click-and-drag fallback still works.
    input.requestPointerLock();
    togetherMenu.play();
  };

  // World
  const { house, neighborhood, friend, snapshot: world } = buildWorld(DEFAULT_HOUSE_LAYOUT, map);
  if (map) {
    scene.fog = new THREE.Fog('#c2e3f8', 140, 520); // hills and streets reach much further than the practice loop
    camera.far = 700;
    camera.updateProjectionMatrix();
    scene.add(sun.target);
    renderer.shadowMap.autoUpdate = false;
  }
  let frame = 0;
  const MOONLIT = new THREE.Color('#8fa3cc');
  let edgeWarned = false;
  let seaChecked = -1, seaDistance = Infinity;
  scene.add(neighborhood.group);
  scene.add(friend.group);
  scene.add(house.group);
  const lights = { scene, sun, hemi, renderer };
  glow = applyTimeAt(hours, lights);
  const hud = new Hud(hudRoot, resumeGame, world.indoorRects, world.anchors.frontDoorOut);
  const showVoice = (): void => hud.setTuluVoice(audio.tuluVoice());
  showVoice();
  window.speechSynthesis?.addEventListener?.('voiceschanged', showVoice);
  const touch = new TouchControls(input, canvas, () => pauseGame());
  if (touch.active) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // phones: smooth before sharp
  if (map) hud.setRealMap(map.manifest.overview, map.manifest.street.route, friend.carSpawn.pos, map.manifest.yawDeg, map.manifest.seaMask);
  const guide = new GuideMarker();
  scene.add(guide.group);
  // Vehicles stay in the courtyard. Filtering keeps the live collider objects (autos move theirs each frame).
  const groundWorld = {
    ...world,
    solidColliders: [] as AABBCollider[],
  };
  /** The world within 45 m: enough for bodies, the camera and sight lines, among thousands of map buildings. */
  const nearWorld = { ...world };
  /** Redone every frame: map tiles come and go, and hills change which things are solid at a vehicle's height. */
  const refreshNear = (x: number, z: number, vehicleY: number): void => {
    const close = (box: AABBCollider): boolean => box.minX < x + 45 && box.maxX > x - 45 && box.minZ < z + 45 && box.maxZ > z - 45;
    nearWorld.solidColliders = world.solidColliders.filter(close);
    nearWorld.cameraBlockers = world.cameraBlockers.filter(close);
    groundWorld.solidColliders = nearWorld.solidColliders.filter((box) => blocksBody(box, vehicleY)) as AABBCollider[];
  };
  refreshNear(0, 0, CONFIG.world.groundY);

  // Player & Interaction
  const { chairSeat, standSpot } = world.anchors;
  // Getting up from the desk turns a little left, which puts both keys to the right of the body
  const deskSeat: Seat = { seat: chairSeat, stand: standSpot, eyeHeight: CONFIG.player.eyeHeightSeated, pitch: -0.05, standTurn: 0.45 };
  const player = new PlayerController(deskSeat, LOOKS[ROLE]);
  scene.add(player.avatar);
  const interaction = new InteractionSystem();

  // Both keys lie on the desk
  const keysManager = new KeysManager({ car: world.anchors.keyCar, bike: world.anchors.keyBike }, store);
  scene.add(keysManager.group);
  for (const item of keysManager.getInteractables()) {
    interaction.register(item);
  }

  // Vehicles parked in the courtyard
  const car = new CarController(world.anchors.carSpawn);
  const bike = new BikeController(world.anchors.bikeSpawn);
  const friendCar = new FriendCarController(friend.carSpawn);
  const venueSpot = venueHome(map);
  const venue = new VenueController({ pos: venueSpot.car, yaw: venueSpot.yaw });
  const vehicles: Record<VehicleId, VehicleBase> = { car, bike, friend: friendCar, venue };
  const allVehicles = Object.values(vehicles);
  const visibleVehicles = () => allVehicles.filter((vehicle) => vehicle.group.visible);
  if (ROLE !== 'home') for (const v of allVehicles) v.dressRider(LOOKS[ROLE]);
  if (ROLE === 'friend') friend.setPlayed(true); // that is you
  for (const v of allVehicles) scene.add(v.group);
  let driving: VehicleId | null = null;
  const tour = map ? (map.manifest.street.tour ?? []) : PRACTICE_TOUR;
  let tourAt = 0;
  let roomTourAt = 0;
  let sentTourAt = -1;
  const nextTourStop = (): number => together.on ? roomTourAt : tourAt;

  // The friend can ride along in any vehicle, beside or behind the driver
  let friendRide: VehicleId | null = null;
  const friendNear = (v: VehicleBase): boolean => {
    const at = friendRide ? vehicles[friendRide].position : friend.position;
    return Math.hypot(at.x - v.position.x, at.z - v.position.z) < 9;
  };

  // The friend hands over the car keys, and takes them back
  const FRIEND_SAYS = [GREETINGS[0], GREETINGS[1], GREETINGS[2]];
  let friendSaid = 0;
  interaction.register({
    id: 'friend',
    kind: 'friend',
    position: friend.position,
    chat: () => chat.open('Friend', FRIEND_SAYS[friendSaid++ % FRIEND_SAYS.length], repliesTo(FRIEND_SAYS[(friendSaid - 1) % FRIEND_SAYS.length])),
    radius: 3,
    getPrompt: () => (house.kitchen.holding() === 'chai' ? 'E — Give your friend the chai' : store.hasKey('friend') ? 'E — Give the XEV 9S keys back' : 'E — Ask to borrow the XEV 9S'),
    interact: () => {
      if (house.kitchen.holding() === 'chai') {
        house.kitchen.shareChai();
        audio.say('Yedde undu! Solmelu!');
        store.showNotice('Friend: “Yedde undu! Solmelu!” — It\'s good! Thank you!', 4);
        return;
      }
      const had = store.hasKey('friend');
      store.setHeldKeys(had ? store.heldKeys.filter((k) => k !== 'friend') : [...store.heldKeys, 'friend']);
      audio.say(had ? 'Solmelu!' : 'Bale, poyi!');
      store.showNotice(had ? 'Friend: “Solmelu!” — Thank you!' : 'Friend: “Bale, poyi!” — Come, let\'s go! Here are the keys. Stop beside me and press G to take me along', 5);
    },
  });

  // One headlight beam, moved to whichever vehicle is being driven; as bright as the night glow
  const beam = new THREE.SpotLight('#fff3d0', 0, 38, 0.55, 0.5, 1.2);
  beam.position.set(0, 1.0, -1.9);
  beam.target.position.set(0, 0, -12);
  car.group.add(beam, beam.target);
  const setHeadlights = (): void => {
    if (driving) vehicles[driving].group.add(beam, beam.target);
    beam.intensity = driving ? glow * 60 : 0;
    for (const v of allVehicles) v.night = glow > 0.5;
  };
  setHeadlights();

  // Register chair interactable (sit back down)
  interaction.register({
    id: 'computer_chair',
    kind: 'chair',
    position: {
      x: world.anchors.chairSeat.pos[0],
      y: world.anchors.chairSeat.pos[1] + 0.9,
      z: world.anchors.chairSeat.pos[2],
    },
    radius: 2.3,
    getPrompt: () => 'E — Sit at computer',
    interact: () => {
      if (store.mode !== 'WALKING' || player.isTransitioning()) return;
      player.beginSitDown(deskSeat, world, camera, () => {
        store.setMode('SEATED_AT_DESK');
        store.showNotice('Back at your computer');
      });
    },
  });

  // Every other place to rest: sofa, chairs, beds and the swing
  const REST: Record<SeatSpec['kind'], { prompt: string; activity: string; notice: string }> = {
    tv: { prompt: 'E — Sit and watch TV', activity: 'Watching TV', notice: 'Watching TV — E to get up' },
    chair: { prompt: 'E — Sit down', activity: 'Sitting', notice: 'Taking a break — E to get up' },
    swing: { prompt: 'E — Sit on the swing', activity: 'On the swing', notice: 'Hold W to swing higher, S to slow down' },
    beach: { prompt: 'E — Sit and watch the sunset', activity: 'Watching the sunset', notice: 'Sit back. The sun is on its way down' },
    bed: { prompt: 'E — Sleep', activity: 'Sleeping', notice: 'Good night — E to get up' },
  };
  let rest: { spec: SeatSpec; asleep: boolean; phase: number; amplitude: number } | null = null;
  const endRest = (): void => {
    rest = null;
    house.setTvOn(false);
    house.setSwingAngle(0);
  };
  // The street benches belong to the practice loop; the house seats are always there
  for (const spec of DEFAULT_HOUSE_LAYOUT.seats.filter((s) => !map || s.seat.pos[1] > 0)) {
    const [x, y, z] = spec.seat.pos;
    interaction.register({
      id: `seat_${spec.id}`,
      kind: 'seat',
      position: { x, y: y + 0.9, z },
      radius: CONFIG.player.interactDistance,
      getPrompt: () => REST[spec.kind].prompt,
      interact: () => {
        if (store.mode !== 'WALKING' || player.isTransitioning()) return;
        player.beginSitDown(spec, world, camera, () => {
          store.setMode('RESTING');
          // Lying down just after dawn is only a rest, not another whole day of sleep
          const asleep = spec.kind === 'bed' && !(hours >= PRESET_HOUR.morning && hours < PRESET_HOUR.morning + 0.5);
          rest = { spec, asleep, phase: 0, amplitude: 0 };
          house.setTvOn(spec.kind === 'tv');
          store.showNotice(spec.kind === 'bed' && !asleep ? 'Good morning' : REST[spec.kind].notice);
        });
      },
    });
  }

  // Rickshaws: wave one down, sit in the back, get off anywhere on its route
  let ride: Rickshaw | null = null;
  let hailed: { auto: Rickshaw; left: number } | null = null; // a waved-down rickshaw waits a while, then drives on
  let gettingOff = false;
  const BACK_SEAT = { eyeHeight: 1.42, ahead: -0.62, left: 0.36 }; // beside the driver's back, not behind it
  const seatIn = (r: Rickshaw): [number, number, number] => [
    r.position.x - Math.sin(r.yaw) * BACK_SEAT.ahead - Math.cos(r.yaw) * BACK_SEAT.left,
    r.position.y,
    r.position.z - Math.cos(r.yaw) * BACK_SEAT.ahead + Math.sin(r.yaw) * BACK_SEAT.left,
  ];
  const endRide = (): void => {
    if (ride) ride.hold = false;
    if (hailed) hailed.auto.hold = false;
    ride = hailed = null;
    gettingOff = false;
  };
  for (const auto of neighborhood.rickshaws) {
    const near = (): boolean => Math.hypot(auto.position.x - player.position.x, auto.position.z - player.position.z) < 3.2;
    interaction.register({
      id: 'rickshaw',
      kind: 'rickshaw',
      position: auto.position,
      radius: 11,
      getPrompt: () => (auto.speed > 0.3 ? 'E — Stop this rickshaw' : near() ? 'E — Ride the rickshaw' : 'Walk over to the rickshaw'),
      interact: () => {
        if (store.mode !== 'WALKING' || player.isTransitioning()) return;
        if (auto.speed > 0.3 || !near()) {
          if (hailed && hailed.auto !== auto) hailed.auto.hold = false;
          hailed = { auto, left: 15 };
          auto.hold = true;
          return;
        }
        auto.hold = true;
        hailed = null;
        ride = auto;
        const seat = { pos: seatIn(auto), yaw: auto.yaw };
        player.beginSitDown({ seat, stand: seat, eyeHeight: BACK_SEAT.eyeHeight, pitch: 0 }, world, camera, () => {
          store.setMode('RESTING');
          auto.hold = false;
          audio.say('Bale, kullule!');
          store.showNotice('Driver: “Bale, kullule!” — Come, sit! Press E when you want to get off', 5);
        });
      },
    });
  }
  /** Rolls the waiting time, carries the passenger along, and lets them out beside the road once stopped. */
  const updateRide = (dt: number, getOff: boolean): void => {
    if (hailed && (hailed.left -= dt) <= 0) {
      hailed.auto.hold = false;
      hailed = null;
    }
    if (!ride || store.mode !== 'RESTING' || player.isTransitioning()) return;
    player.carrySeat(...seatIn(ride), ride.yaw);
    if (getOff) ride.hold = gettingOff = true;
    if (!gettingOff || ride.speed > 0.05) return;
    const { x, z } = ride.position;
    const colliders = [...groundWorld.solidColliders.filter((c) => !c.id.startsWith('auto_')), ...visibleVehicles().map((v) => v.getCollider())];
    // Kerb side first (traffic keeps left), then the other side
    const spot = [1, -1].map((side) => [x - Math.cos(ride!.yaw) * 1.9 * side, z + Math.sin(ride!.yaw) * 1.9 * side])
      .find(([sx, sz]) => world.groundHeightAt(sx, sz) !== null && !isCircleBlocked(sx, sz, CONFIG.player.radius, colliders));
    if (!spot) { // hemmed in: roll on and try again
      ride.hold = gettingOff = false;
      store.showNotice('No room to get off here');
      return;
    }
    player.setStandSpot(spot[0], world.groundHeightAt(spot[0], spot[1]) ?? 0, spot[1], ride.yaw);
    player.beginStandUp(world, () => {
      store.setMode('WALKING');
      endRide();
      audio.say('Solmelu!');
      store.showNotice('Driver: “Solmelu!” — Thank you!', 3);
    });
  };

  for (const item of house.kitchen.interactables) interaction.register(item);
  house.kitchen.notify = (message) => store.showNotice(message);
  scene.add(house.kitchen.held);
  /** Carried food and dishes: level in the hand, or in front of you when seated. */
  const holdDish = (): void => {
    const { held, lift } = house.kitchen;
    const up = lift();
    if (store.mode === 'WALKING') {
      held.rotation.set(0, player.handAt(held.position), 0);
      held.position.y += 0.02 + up * 0.22;
    } else {
      held.position.set(0.04, -0.22 + up * 0.08, -0.55 + up * 0.15);
      camera.updateMatrixWorld();
      camera.localToWorld(held.position);
      held.rotation.set(0, camera.rotation.y, 0);
    }
  };
  for (const item of neighborhood.people.interactables) interaction.register(item);
  neighborhood.people.talk = (name, opening, replies) => chat.open(name, opening, replies);
  neighborhood.people.talking = () => chat.isOpen;

  const chores = buildChores(scene, {
    notify: (message) => store.showNotice(message, 4),
    meow: () => audio.meow(),
    pourMilk: () => house.kitchen.pourMilk(),
    carryingMilk: () => house.kitchen.holding() === 'milk',
    lights: house.lights,
    fan: house.fan,
  });
  for (const item of chores.interactables) interaction.register(item);
  neighborhood.people.onBell = () => audio.bell();

  // Showers; every roof of the house keeps them out
  const { rooms, blocks, floorY, ceilingHeight } = DEFAULT_HOUSE_LAYOUT;
  const covers: Cover[] = [
    ...rooms.map((r) => ({ minX: r.min[0], maxX: r.max[0], minZ: r.min[1], maxZ: r.max[1], top: floorY + ceilingHeight })),
    ...blocks.filter((b) => b.kind !== 'rail').map((b) => ({ minX: b.min[0], maxX: b.max[0], minZ: b.min[2], maxZ: b.max[2], top: b.max[1] })),
    { minX: -0.1, maxX: 9.1, minZ: -3, maxZ: 6.1, top: floorY + ceilingHeight + 0.12 }, // terrace canopy
  ];
  const weather = new Weather(scene, covers);
  const yawDeg = map?.manifest.yawDeg ?? 0;
  const myUmbrella = umbrella('#24272b');
  scene.add(myUmbrella);
  const RAIN_SKY = new THREE.Color('#8d99a3'), rainSky = new THREE.Color();
  /** Grey light, wet roads and sound. Call after the time of day has set the lights. */
  const applyRain = (indoors: boolean): void => {
    const { rain } = weather;
    neighborhood.people.rain = rain;
    neighborhood.setWet(rain);
    audio.setRain(rain * (indoors ? 0.35 : 1));
    if (!rain) return;
    sun.intensity *= 1 - rain * 0.75;
    if (!map) { // rain at night was black here: low clouds throw the town's light back (the real map's nights are brighter already)
      const clouds = rain * Math.max(0, glow * 2 - 1); // after sunset only
      hemi.color.lerp(MOONLIT, clouds * 0.4);
      hemi.intensity *= 1 + clouds * 0.8;
    }
    rainSky.copy(RAIN_SKY).multiplyScalar(1 - glow * 0.86);
    (scene.background as THREE.Color).lerp(rainSky, rain * 0.85);
    scene.fog?.color.lerp(rainSky, rain * 0.85);
  };

  // The beach is the last stop before home on the Kudla drive
  const beachLeg = tour.find((leg) => leg.name === 'Beach');
  const beach = beachLeg && tourDestination(beachLeg);
  const atBeach = (): boolean => beach !== undefined && Math.hypot(player.position.x - beach.x, player.position.z - beach.z) < 30;
  /** Sit down on the sand right here, facing where the sun goes down. */
  const watchSunset = (): void => {
    const west = new THREE.Vector3();
    skyDirection(18.3, yawDeg, west);
    const yaw = Math.atan2(-west.x, -west.z);
    const here = { pos: player.position.toArray(), yaw };
    const spec: SeatSpec = { id: 'beach', kind: 'beach', seat: here, stand: here, eyeHeight: 0.95, pitch: 0.06 };
    player.beginSitDown(spec, world, camera, () => {
      store.setMode('RESTING');
      const sunset = hours >= 17.4 && hours < 18.5; // already going down
      rest = { spec, asleep: !sunset, phase: 0, amplitude: 0 };
      store.showNotice(REST.beach.notice);
    });
  };

  // A friend who gets in would like a lift to the next stop of the Kudla drive
  let lift: string | null = null;
  const askLift = (): boolean => {
    lift = hud.tourEnabled ? tour[nextTourStop()]?.name ?? null : null;
    return lift !== null;
  };

  /** Swing motion, the sun going down, and sleeping through to morning. */
  const updateRest = (dt: number, forward: number): void => {
    if (!rest) return;
    if (rest.spec.kind === 'swing') {
      const { pos, yaw } = rest.spec.seat;
      const length = house.swingPivotY - (pos[1] + rest.spec.eyeHeight);
      const target = forward > 0 ? 0.45 : forward < 0 ? 0.03 : 0.18;
      rest.amplitude += (target - rest.amplitude) * Math.min(1, dt * 0.6);
      rest.phase += dt * Math.sqrt(9.81 / length);
      const angle = rest.amplitude * Math.sin(rest.phase);
      house.setSwingAngle(angle);
      const out = length * Math.sin(angle);
      player.seatShift.set(-Math.sin(yaw) * out, length * (1 - Math.cos(angle)), -Math.cos(yaw) * out);
    } else if (rest.spec.kind === 'beach') {
      // Hurry to the late afternoon once, then let the evening run at its own pace
      if (rest.asleep) {
        const left = (17.4 - hours + 24) % 24;
        hours = (hours + Math.min(left, dt * 1.6)) % 24;
        rest.asleep = left > dt * 1.6;
      }
    } else if (rest.asleep) {
      const left = (PRESET_HOUR.morning - hours + 24) % 24;
      if (dt >= left) { // one hour a second
        hours = PRESET_HOUR.morning;
        rest.asleep = false;
        store.showNotice('Good morning');
      } else {
        hours = (hours + dt) % 24;
      }
    }
  };

  // Register vehicle interactables
  const VEHICLE_TEXT: Record<VehicleId, { name: string; enter: string; need: string; color: string }> = {
    car: { name: 'Jimny', enter: 'E — Enter Jimny', need: 'Jimny keys needed — on your desk', color: '#ef473a' },
    bike: { name: 'scooter', enter: 'E — Mount scooter', need: 'Scooter keys needed — on your desk', color: '#3b9eff' },
    friend: { name: 'XEV 9S', enter: 'E — Enter XEV 9S', need: 'XEV 9S keys needed — ask your friend', color: '#f3f5f6' },
    venue: { name: 'Venue', enter: 'E — Enter Venue', need: 'Your friend has the Venue keys', color: '#79a9dc' },
  };
  // Rear doors open and close by hand when you stand right beside them
  for (const v of allVehicles) {
    v.openableDoors.forEach((door, n) => interaction.register({
      id: `door_${v.id}_${n}`,
      kind: 'vehicle_door',
      available: () => v.group.visible,
      position: door.spot,
      radius: 0.75,
      getPrompt: () => (door.isOpen() ? 'E — Close rear door' : 'E — Open rear door'),
      interact: door.toggle,
    }));
  }
  const rideAccess = new Set<SharedVehicle>();
  const canDrive = (id: VehicleId): boolean =>
    store.hasKey(id) || (isSharedVehicle(id) && together.on && rideAccess.has(id));
  for (const id of Object.keys(vehicles) as VehicleId[]) {
    const vehicle = vehicles[id];
    const keysNeeded = VEHICLE_TEXT[id].need;
    interaction.register({
      id: `vehicle_${id}`,
      kind: `vehicle_${id}`,
      position: vehicle.position,
      available: () => vehicle.group.visible,
      radius: { car: 3.4, bike: 2.9, friend: 4.8, venue: 3.4 }[id],
      getPrompt: () => {
        if (canDrive(id)) {
          return VEHICLE_TEXT[id].enter;
        }
        return keysNeeded;
      },
      interact: () => {
        if (!canDrive(id)) {
          store.showNotice(keysNeeded);
          return;
        }
        // Keep pointer lock active when mounting so driving never triggers a pause.
        const takeSeat = (): void => {
          if (!vehicle.group.visible) return;
          player.setAvatarVisible(false);
          vehicle.enter();
          driving = id;
          store.setMode(id === 'bike' ? 'RIDING_BIKE' : 'DRIVING_CAR');
          store.showNotice(
            id === 'bike'
              ? 'Riding Scooter — WASD to ride, C for camera, E/F to exit'
              : `Driving ${vehicle.displayName} — WASD to drive, C for camera, E/F to exit`
          );
        };
        // Step in: walk to the door as it swings open, then sit into the seat
        vehicle.swingDoor(player.position.x, player.position.z, 1.5);
        const path = vehicle.boardingPath(player.position.x, player.position.z);
        if (path) player.beginBoarding(path, takeSeat);
        else takeSeat();
      },
    });
  }

  // E starts a conversation; Enter does with the friend, whose E is about the car keys
  const typing = (open: boolean): void => {
    input.clearAll();
    input.typing = open;
    if (open) input.exitPointerLock();
    else if (!store.paused) input.requestPointerLock();
  };
  const chat = new ChatBox(document.body, (open) => {
    typing(open);
    if (!open) audio.hush();
  }, (text, who) => audio.say(text, who));
  chat.picked = (reply) => { if (reply.gives) house.kitchen.buy(reply.gives); };
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Enter' || event.repeat || chat.isOpen || playerChat.isOpen || store.paused) return;
    const talk = store.mode === 'WALKING' ? interaction.getCurrentTarget()?.chat : undefined;
    if (!talk && together.status !== 'together') return;
    event.preventDefault();
    if (talk) talk();
    else playerChat.open(); // nobody to talk to here: type to the friend you are playing with
  });

  // Playing together: you see each other, each in your own game
  const roomServer = ((import.meta.env.VITE_ROOM_URL ?? import.meta.env.VITE_CHAT_URL) as string | undefined)?.trim() ?? '';
  const bakeId = map?.manifest.mapId;
  const roomWorld = !map ? 'loop' : bakeId && /^[a-f0-9]{64}$/.test(bakeId) ? `map:${bakeId}` : null;
  const together: Together = new Together(roomServer, roomWorld, ROLE, (): string => togetherMenu.name);
  const togetherMenu: TogetherMenu = new TogetherMenu(hudRoot, together, (message) => store.showNotice(message, 5));
  const otherPlayer = new OtherPlayer();
  const playerChat: PlayerChat = new PlayerChat(hudRoot, together, typing, (text) => otherPlayer.say(text));
  touch.onChat = () => { if (!store.paused && !chat.isOpen) playerChat.open(); };
  const pendingParking = new Map<SharedVehicle, number[]>();
  together.onPark = (id, pose) => pendingParking.set(id, pose);
  const resetChatRoom = together.onRoomChange;
  together.onRoomChange = () => {
    resetChatRoom();
    roomTourAt = 0;
    sentTourAt = -1;
    pendingParking.clear();
    rideAccess.clear();
  };
  let seenBefore = false;
  scene.add(otherPlayer.group);

  // One time of day and one weather for you both, and each other's horn
  const sharedSky = new SharedSky((ROLE === 'home' ? 0 : 1) + Math.random() * 0.9);
  let catchUp = 0; // hours still to go to their time of day; eased, so the sun does not jump
  let napping = false;
  /** You moved the time on, so your friend's moves too. */
  const movedTime = (): void => {
    catchUp = 0;
    if (together.status === 'together') sharedSky.changed();
  };
  const barsa = (): void => {
    const { x, y, z } = getActiveVehicle()?.position ?? player.position;
    if (store.mode !== 'SEATED_AT_DESK') store.showNotice(weather.sheltered(x, y + 1.5, z) ? 'Barsa! — It has started to rain' : 'Barsa! — Rain! Watch the wet roads', 4);
  };
  const updateRoomMenu = together.onStatus;
  together.onStatus = (status, before) => {
    sentTourAt = -1;
    updateRoomMenu(status, before);
  };
  together.onTell = (kind, values) => {
    if (kind === 'tour') {
      const [stop] = values;
      if (values.length === 1 && typeof stop === 'number' && Number.isInteger(stop) && stop > roomTourAt && stop <= tour.length) {
        roomTourAt = stop;
      }
      return;
    }
    if (kind === 'horn') {
      const their = together.other(performance.now())?.spot, here = getActiveVehicle()?.position ?? player.position, id = values[0];
      if (their && typeof id === 'string' && Object.hasOwn(vehicles, id)) audio.horn(id as VehicleId, hornVolume(Math.hypot(their.x - here.x, their.z - here.z)));
      return;
    }
    const heard = sharedSky.hear(values);
    if (!heard) return;
    const { sky, moved } = heard, gap = hoursTo(hours, sky.hours);
    catchUp = Math.abs(gap) > 0.02 ? gap : 0;
    if (moved) store.showNotice(`${together.name} moved the time on`);
    if (weather.follow(sky.pouring, sky.left)) barsa();
  };
  /** Call every frame. While your game stands still, your friend's clock runs on. */
  const updateSky = (now: number, still: boolean): void => {
    if (together.status !== 'together') return sharedSky.reset();
    if (still) sharedSky.stoodStill(now);
    const asleep = rest?.asleep === true;
    if (asleep && !napping) movedTime();
    napping = asleep;
    const tell = still ? null : sharedSky.tell(now, { hours, ...weather.sky }, asleep);
    if (tell) together.tell('sky', tell);
  };

  // Riding along with the friend you are playing with: they drive, you look around
  let aboard: VehicleBase | null = null; // their vehicle, as it is in your game
  let aloneFor = 0; // seconds without a word from them
  let guest: VehicleId | null = null; // the vehicle of yours they sit in
  const seatEye = new THREE.Vector3(), rideSpot: Vec3 = { x: 0, y: 1e6, z: 0 };
  /** Where your eyes are in the passenger seat, tilted with the vehicle on a slope. */
  const passengerEye = (v: VehicleBase): [number, number, number] => {
    v.group.updateMatrixWorld(true);
    v.bodyTilt.localToWorld(seatEye.set(...PASSENGER_SEAT[v.id].eye));
    return [seatEye.x, seatEye.y, seatEye.z];
  };
  const endAboard = (): void => {
    aboard = otherPlayer.carriesYou = null;
  };
  const passengerOffer = (): VehicleBase | null => together.other(performance.now())?.away === false ? otherPlayer.offersSeat() : null;
  interaction.register({
    id: 'ride_along',
    kind: 'ride_along',
    position: rideSpot,
    radius: 3.8,
    available: () => passengerOffer() !== null,
    getPrompt: () => `E — Ride with ${together.name}`,
    interact: () => {
      const v = passengerOffer();
      if (!v || store.mode !== 'WALKING' || player.isTransitioning()) return;
      if (house.kitchen.putDown()) store.showNotice('You left the kitchen things here');
      v.swingDoor(v.position.x - Math.cos(v.yaw) * 2, v.position.z + Math.sin(v.yaw) * 2); // the passenger's door
      aboard = v;
      aloneFor = 0;
      otherPlayer.carriesYou = v.id;
      const seat = { pos: passengerEye(v), yaw: v.yaw };
      player.beginSitDown({ seat, stand: seat, eyeHeight: 0, pitch: -0.04 }, world, camera, () => {
        store.setMode('RESTING');
        if (isSharedVehicle(v.id)) rideAccess.add(v.id);
        store.showNotice(`Riding with ${together.name}. Look around; press E to get out when stopped`, 5);
      });
    },
  });
  /** Carries you along, and lets you out beside the vehicle once it has stopped. */
  const updateAboard = (dt: number, getOut: boolean, seen: ReturnType<Together['other']>): void => {
    if (!aboard || store.mode !== 'RESTING' || player.isTransitioning()) return;
    const v = aboard;
    player.carrySeat(...passengerEye(v), v.yaw);
    aloneFor = seen ? 0 : aloneFor + dt;
    const driverAway = seen?.away || aloneFor > 5;
    const driverLeft = seen && !seen.away && seen.spot.place !== v.id;
    const rideEnded = driverAway || driverLeft;
    if (!getOut && !rideEnded) return;
    if (!rideEnded && !v.canExit()) return store.showNotice(`Ask ${together.name} to stop first`);
    const nearbyVehicles = visibleVehicles().filter((one) => !isSharedVehicle(v.id) || one.id !== v.id);
    const spot = v.getExitPosition(groundWorld, nearbyVehicles.map((one) => one.getCollider()), true);
    if (!spot && !rideEnded) return store.showNotice('No room to get out here');
    const { x, y, z } = spot ?? { x: v.position.x, y: world.groundHeightAt(v.position.x, v.position.z) ?? v.position.y, z: v.position.z };
    player.setStandSpot(x, y, z, v.yaw);
    v.swingDoor(x, z);
    endAboard();
    player.beginStandUp(world, () => store.setMode('WALKING'));
    if (driverAway) store.showNotice(`${together.name} is away, so you got out`);
    else if (driverLeft) store.showNotice(`${together.name} left the vehicle, so you got out`);
  };
  /** They got into or out of a vehicle of yours. */
  const updateGuest = (now: VehicleId | null): void => {
    if (now === guest) return;
    if (now) {
      vehicles[now].swingDoor(vehicles[now].position.x - Math.cos(vehicles[now].yaw) * 2, vehicles[now].position.z + Math.sin(vehicles[now].yaw) * 2);
      if (friendRide === now) { // one passenger seat: the neighbour lets them have it
        const v = vehicles[now], spot = v.getExitPosition(groundWorld, otherColliders(now), true) ?? { x: v.position.x - Math.cos(v.yaw) * 1.8, y: v.position.y, z: v.position.z + Math.sin(v.yaw) * 1.8 };
        friend.getOut(spot.x, spot.y, spot.z);
        friendRide = null;
        lift = null;
      }
      store.showNotice(`${together.name} is riding with you`, 4);
    } else if (guest) store.showNotice(`${together.name} got out`);
    guest = now;
  };
  /** A friend starts on foot at their own house, beside their car, with its key. */
  const startAsFriend = (): void => {
    if (ROLE === 'home') return;
    const { position: at, yaw } = vehicles[ROLE];
    const theirs = ROLE === 'friend' ? friend.home : { x: venueSpot.stand[0], z: venueSpot.stand[2] };
    refreshNear(at.x, at.z, at.y);
    // At their door, or else behind or ahead of the car: the first place with room for the camera at their back
    const spots = [[theirs.x, theirs.z], ...[4.5, -4.5].map((d) => [at.x + Math.sin(yaw) * d, at.z + Math.cos(yaw) * d])];
    const roomy = ([x, z]: number[]): boolean => {
      const away = Math.hypot(x - at.x, z - at.z) || 1;
      return [0, 1.5, 3, 4.4].every((d) => !isCircleBlocked(x + ((x - at.x) / away) * d, z + ((z - at.z) / away) * d, 0.45, groundWorld.solidColliders));
    };
    const [x, z] = spots.find(roomy) ?? spots[0];
    store.setHeldKeys([ROLE]);
    player.placeAt(x, world.groundHeightAt(x, z) ?? at.y, z, Math.atan2(x - at.x, z - at.z));
    store.setMode('WALKING');
    player.updateWalking(0.016, idleInput, nearWorld, visibleVehicles().map((v) => v.getCollider()), camera);
  };
  const mySpot = (): Spot => {
    const v = driving && vehicles[driving];
    if (v) {
      const [x, y, z, yaw, pitch, roll] = v.parking();
      return { place: v.id, x, y, z, yaw, pitch, roll, speed: v.speed, steer: v.steerAngle, signal: v.signal === 'left' ? -1 : v.signal ? 1 : 0 };
    }
    if (aboard) {
      const { x, y, z } = aboard.position;
      return { place: `in_${aboard.id}`, x, y, z, yaw: aboard.yaw, pitch: 0, roll: 0, speed: 0, steer: 0, signal: 0 };
    }
    const { x, y, z } = player.position;
    const seated = store.mode === 'SEATED_AT_DESK' || store.mode === 'RESTING';
    const { yaw, pose } = player.showing();
    const place = seated ? 'sit' : store.paused ? 'stand' : pose === 'walk' || pose === 'run' || pose === 'jump' ? pose : 'stand';
    return { place, x, y, z, yaw: seated ? player.yaw : yaw, pitch: 0, roll: 0, speed: 0, steer: 0, signal: 0 };
  };

  // Dev-only automated QA handle (stripped in production builds)
  if (import.meta.env.DEV) {
    window.__game = { weather, chores, store, player, car, bike, friendCar, venue, keysManager, interaction, map, together, otherPlayer, get hours() { return hours; } };
  }

  const idleInput: InputState = {
    forward: 0,
    turn: 0,
    sprint: false,
    handbrake: false,
    interactPressed: false,
    standPressed: false,
    exitPressed: false,
    cameraTogglePressed: false,
    resetPressed: false,
    timeCyclePressed: false,
    mutePressed: false,
    hornPressed: false,
    indicatorLeftPressed: false,
    indicatorRightPressed: false,
    passengerPressed: false,
    jumpPressed: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    pointerLocked: false,
    paused: true,
  };

  // Guide state: last waypoint, its direction, and whether a vehicle has just been parked
  const down = [world.anchors.standSpot.pos, ...DEFAULT_HOUSE_LAYOUT.route.map((r) => r.pos)];
  const up = down.slice(1).reverse();
  let guideStep: number | null = null;
  let guideUp = false;
  let parked = false;
  store.events.on('keyChanged', () => { parked = false; });

  /** On the real map, a far goal becomes the next stretch of road toward it. `way` is 1 toward the friend, -1 toward home. */
  const alongRoute = (goal: GuideGoal, from: THREE.Vector3, way: 1 | -1): GuideGoal => {
    const route = map?.manifest.street.route ?? [];
    const n = route.length / 3;
    if (n < 2 || Math.hypot(goal.x - from.x, goal.z - from.z) < 45) return goal;
    let best = 0, near = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(route[i * 3] - from.x, route[i * 3 + 2] - from.z);
      if (d < near) [best, near] = [i, d];
    }
    const i = Math.max(0, Math.min(n - 1, near > 60 ? best : best + way * 6)); // off the route: lead back to it
    return { ...goal, x: route[i * 3], y: route[i * 3 + 1], z: route[i * 3 + 2] };
  };

  const guideOnFoot = (): { goal: GuideGoal; objective: string } => {
    const a = world.anchors;
    // With several keys, guide to the nearest vehicle they open.
    const distTo = (id: VehicleId): number => vehicles[id].position.distanceTo(player.position);
    // Away from the house everything is outdoors, however high the hill
    const { x: px, y: py, z: pz } = player.position;
    const upstairs = py > CONFIG.world.groundY + 0.3 && px > -7 && px < 13 && pz > -14 && pz < 12;
    if (!upstairs) {
      const atFriends = Math.hypot(player.position.x - friend.position.x, player.position.z - friend.position.z) < 25;
      const nearest = [...store.heldKeys].sort((p, q) => distTo(p) - distTo(q))[0];
      if (atFriends && !store.hasKey('friend')) {
        return { goal: { ...friend.position, y: friend.position.y - 1.2, color: '#7ee081', height: 2.4 }, objective: 'Say hi to your friend and press E' };
      }
      const theirs = nearest === 'venue' ? 'venue' : nearest === 'friend' || (atFriends && distTo('friend') < 25) ? 'friend' : null;
      if (theirs) {
        const { x, y, z } = vehicles[theirs].position;
        return { goal: { x, y, z, color: VEHICLE_TEXT[theirs].color, height: 3 }, objective: `Walk to the ${VEHICLE_TEXT[theirs].name} and press E` };
      }
    }
    const key = store.heldKeys.filter((k) => k === 'car' || k === 'bike').sort((p, q) => distTo(p) - distTo(q))[0];
    const missing = (['car', 'bike'] as const).find((id) => !store.hasKey(id));
    // After parking, climbing the stair with a key still on the desk means going back for it.
    const goingUp = !key || (missing !== undefined && parked && upstairs);
    if (goingUp !== guideUp) guideStep = null;
    guideUp = goingUp;
    const pts = goingUp ? up : down;
    const i = (guideStep = nextWaypoint(pts, { x: px, y: upstairs ? py : CONFIG.world.groundY, z: pz }, guideStep));
    const color = !key || goingUp || (!missing && i < pts.length) ? '#ffd166' : VEHICLE_TEXT[key].color;

    if (i < pts.length) {
      const [x, y, z] = pts[i];
      return {
        goal: { x, y, z, color },
        objective: !goingUp
          ? DEFAULT_HOUSE_LAYOUT.route[i - 1].objective
          : key ? `Go up to your desk for the ${KEY_LABEL[missing!]}` : 'Go back to your desk for a key',
      };
    }
    if (!key || goingUp) {
      const [c, b] = [a.keyCar.pos, a.keyBike.pos];
      return {
        goal: { x: (c[0] + b[0]) / 2, y: c[1], z: (c[2] + b[2]) / 2, color, height: 0.4, small: true },
        objective: key ? `Pick up the ${KEY_LABEL[missing!]} on your desk` : 'Choose a key on your desk',
      };
    }
    const { x, y, z } = vehicles[key].position;
    const { name } = VEHICLE_TEXT[key];
    return {
      goal: { x, y, z, color, height: key === 'car' ? 3.0 : 2.4 },
      objective: !missing
        ? 'Take the Jimny or the scooter: walk up and press E'
        : parked
        ? `Take the ${name} again, or go up to your desk for the ${KEY_LABEL[missing]}`
        : `Walk to the ${name} and press E`,
    };
  };

  const resetAll = (): void => {
    clearSave(SLOT);
    hud.welcomeBack = false;
    spot = null;
    tourAt = 0;
    hud.setTour(null);
    chat.close();
    playerChat.close();
    input.exitPointerLock();
    input.clearAll();
    for (const v of allVehicles) v.reset();
    friend.reset();
    friendRide = null;
    driving = null;
    keysManager.reset();
    parked = false;
    guideStep = null;
    player.resetToDesk();
    endRest();
    endRide();
    endAboard();
    house.kitchen.reset();
    chores.setWatered([]);
    weather.set(false);
    lift = null;
    player.updateSeated(0, 0, idleInput, camera);
    store.setMode('SEATED_AT_DESK');
    store.cameraView = 'chase';
    store.speedKmh = 0;
    store.prompt = null;
    store.showNotice(ROLE === 'home' ? 'Reset to computer desk' : 'Back at your house');
    hasStarted = false;
    store.setPaused(true);
    startAsFriend();
    if (ROLE !== 'home') void map?.loadAround(player.position.x, player.position.z).then(startAsFriend); // their hill may have been unloaded
  };

  // Progress is saved every few seconds, on pause and when the page closes; the real map and the practice loop apart
  const SLOT = slotFor(map);
  let spot: number[] | null = null; // last place on foot, for closing the game on a bench or half way into a car
  let savedAt = 0;
  const saveNow = (): void => {
    if (!hasStarted) return;
    if (ride || aboard || (store.mode === 'WALKING' && !player.isTransitioning())) spot = [...player.position.toArray(), player.yaw];
    // A friend's car, driven without its key: next time you stand beside it, as a save with you in it would not open
    const own = driving && store.hasKey(driving) ? driving : null;
    if (driving && !own) {
      const [x, y, z, yaw] = vehicles[driving].parking();
      spot = [x + Math.cos(yaw) * CONFIG.exit.sideOffset, y, z - Math.sin(yaw) * CONFIG.exit.sideOffset, yaw];
    }
    const [homeX, , homeZ] = world.anchors.frontDoorOut.pos;
    const out = spot && (ROLE !== 'home' || Math.hypot(spot[0] - homeX, spot[2] - homeZ) > 30);
    if (ROLE !== 'home' && !driving && !spot) return;
    writeSave(SLOT, {
      hours, tourAt, muted: audio.muted, friendIn: friendRide, keys: [...store.heldKeys],
      vehicles: { car: car.parking(), bike: bike.parking(), friend: friendCar.parking(), venue: venue.parking() },
      at: own ?? (out ? spot! : 'desk'), ...house.kitchen.stock(), watered: chores.watered(),
    });
  };
  window.addEventListener('pagehide', saveNow);

  /** Put everything back as saved. The camera needs one frame, as the game opens paused. */
  const restore = (): void => {
    const save = readSave(SLOT);
    const place = save && saveSpot(save);
    // An unavailable saved tile gets the same role-specific spawn as a fresh game.
    if (!save || (place && world.groundHeightAt(place[0], place[2], place[1]) === null)) {
      startAsFriend();
      return;
    }
    hours = save.hours;
    glow = applyTimeAt(hours, lights);
    tourAt = Math.min(save.tourAt, tour.length);
    store.setHeldKeys(save.keys);
    for (const v of allVehicles) {
      const parked = save.vehicles[v.id];
      if (parked) v.parkAt(parked);
    }
    house.kitchen.setStock(save);
    chores.setWatered(save.watered);
    if (save.friendIn) {
      friendRide = save.friendIn;
      friend.getIn(vehicles[friendRide].bodyTilt, PASSENGER_SEAT[friendRide]);
      askLift();
    }
    if (save.muted) document.body.classList.toggle('muted', audio.toggleMute());
    hud.welcomeBack = true;
    if (!place) return;
    refreshNear(place[0], place[2], place[1]);
    if (typeof save.at === 'string') {
      driving = save.at as VehicleId;
      player.setAvatarVisible(false);
      vehicles[driving].enter();
      store.setMode(driving === 'bike' ? 'RIDING_BIKE' : 'DRIVING_CAR');
      vehicles[driving].update(0.016, idleInput, [...groundWorld.solidColliders, ...otherColliders(driving)], camera, store.cameraView, world.groundHeightAt, nearWorld.cameraBlockers);
    } else {
      spot = place;
      player.placeAt(place[0], place[1], place[2], place[3]);
      store.setMode('WALKING');
      player.updateWalking(0.016, idleInput, nearWorld, visibleVehicles().map((v) => v.getCollider()), camera);
    }
  };

  const getActiveVehicle = (): VehicleBase | null => {
    return driving ? vehicles[driving] : null;
  };

  const otherColliders = (excludeId: VehicleId): AABBCollider[] =>
    visibleVehicles().filter((v) => v.id !== excludeId).map((v) => v.getCollider());

  const handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    // Held upright, a phone would see only a narrow slice: widen the view
    camera.fov = w >= h ? 65 : Math.min(84, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(27)) / camera.aspect)));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', handleResize);
  handleResize();

  // Set initial seated camera frame before first click
  player.updateSeated(0.016, 0, idleInput, camera);
  restore();

  let lastTime = performance.now();
  let elapsed = 0;

  const tick = (now: number): void => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    const standstill = now - lastTime > 1000; // the page was in the background
    lastTime = now;

    // Snapshot mode and pause state at the start of the frame
    const modeSnapshot = store.mode;
    const pausedSnapshot = store.paused;
    const inputState = input.sample(modeSnapshot, pausedSnapshot);

    // Handle global reset (R) BEFORE the pause gate
    if (inputState.resetPressed) {
      resetAll();
    }
    // Mute (M) also works while paused
    if (inputState.mutePressed) {
      const muted = audio.toggleMute();
      store.showNotice(muted ? 'Sound off (M)' : 'Sound on (M)');
      document.body.classList.toggle('muted', muted); // the pause menu shows on or off
    }

    // The other player comes first, also while paused as their game runs on: you may be sitting in their vehicle
    const seen = together.other(now);
    seenBefore = seen !== null;
    // While your friend plays, the neighbour they stand for is not also waiting at their house
    if (ROLE === 'home' && !friendRide) friend.setPlayed(seenBefore && together.role === 'friend');
    otherPlayer.update(seen, together.name, together.role, dt, now / 1000, camera.position, vehicles, together.role !== 'home' && store.hasKey(together.role));
    for (const [id, pose] of pendingParking) {
      if (seen?.spot.place === id) continue;
      if (!vehicles[id].isOccupied) vehicles[id].parkAt(pose);
      pendingParking.delete(id);
    }
    updateGuest(seen && alongIn(seen.spot.place));
    const offer = passengerOffer();
    Object.assign(rideSpot, offer ? { x: offer.position.x, y: offer.position.y + 1, z: offer.position.z } : { x: 0, y: 1e6, z: 0 });

    if (!store.paused) {
      elapsed += dt;
      store.tick(dt);
      if (elapsed - savedAt > 3) {
        savedAt = elapsed;
        saveNow();
      }

      if (inputState.timeCyclePressed) {
        // Skip ahead to the next preset hour
        const next = TIME_ORDER.find((id) => PRESET_HOUR[id] > hours + 0.01) ?? TIME_ORDER[0];
        hours = PRESET_HOUR[next];
        movedTime();
        store.showNotice(`${TIME_OF_DAY[next].label} (T to skip ahead)`);
      }
      const step = catchUp * Math.min(1, dt * 4);
      catchUp -= step;
      hours = (hours + step + 24 + (dt * 24) / (MINUTES_PER_DAY * 60)) % 24;
      glow = applyTimeAt(hours, lights);
      setHeadlights();
      hud.setClock(clockText(hours), weather.rain > UMBRELLA_RAIN ? '☂' : glow > 0.7 ? '☾' : '☀');

      const mounted = getActiveVehicle();
      if (mounted && inputState.hornPressed) {
        audio.horn(mounted.id);
        together.tell('horn', [mounted.id]);
      }
      const here = mounted ? mounted.position : player.position;
      // The waves get louder as you near the water: the real coast on the real map, the beach strip on the loop
      if (map && elapsed - seaChecked > 0.5) {
        seaChecked = elapsed;
        seaDistance = map.distanceToSea(here.x, here.z);
      }
      const seaNear = map
        ? Math.min(1, Math.max(0, 1 - seaDistance / 160))
        : Math.min(1, Math.max(0, 1 - (here.x - CONFIG.world.oceanEdgeX) / 45));
      const moving = mounted ?? aboard; // the engine, also as a passenger
      audio.update(
        moving ? moving.id : null,
        moving ? Math.min(1, Math.abs(moving.speed) / CONFIG[moving.id].maxSpeed) : 0,
        seaNear,
        glow > 0.5
      );
      house.update(elapsed, mounted ? undefined : player.position);
      if (map) {
        map.update(here.x, here.z);
        map.animateSea(elapsed);
        // Keep the sharp shadow area around the player; whole metres stop the shadows from shimmering
        sun.target.position.set(Math.round(here.x), Math.round(here.y), Math.round(here.z));
        map.setGlow(glow);
        hemi.color.lerp(MOONLIT, glow * 0.75);
        hemi.groundColor.lerp(MOONLIT, glow * 0.35);
        hemi.intensity *= 1.45 + glow * 1.1; // light bounces between houses and earth, so shaded walls are never black. Nights get more: there are no street lamps on the map
        sun.position.set(...realSunOffset(hours, map.manifest.yawDeg ?? 0)).add(sun.target.position);
        // Soft wall: the ground ends at the map edge, so warn as you get close
        const nearEdge = map.distanceToEdge(here.x, here.z) < 40;
        if (nearEdge && !edgeWarned) store.showNotice('The map ends here. Turn back.');
        edgeWarned = nearEdge;
      }
      const indoors = weather.sheltered(here.x, here.y + 1.5, here.z);
      if (weather.update(dt)) barsa();
      applyRain(indoors);
      chores.update(elapsed, dt, (dt * 24) / (MINUTES_PER_DAY * 60), here);
      friend.update(elapsed, dt, here);
      // Autos brake for every vehicle, and for you only while you're on foot (your position is stale while mounted).
      neighborhood.update(
        elapsed,
        [
          ...visibleVehicles().map((v) => ({ x: v.position.x, z: v.position.z, clear: v.id === 'bike' ? 1.5 : 2.7 })),
          ...(modeSnapshot === 'WALKING' ? [player.position] : []),
        ]
      );
      keysManager.update(elapsed);
      player.setHeldKeys(store.heldKeys);
      myUmbrella.visible = weather.rain > UMBRELLA_RAIN && modeSnapshot === 'WALKING' && !indoors && !house.kitchen.carrying() && !player.isTransitioning();
      player.carrying = house.kitchen.carrying() || myUmbrella.visible;

      const activeVehicle = mounted;
      refreshNear(here.x, here.z, activeVehicle ? activeVehicle.position.y : aboard ? aboard.position.y : ride ? ride.position.y : CONFIG.world.groundY);
      let prompt: string | null = null;
      let speedKmh = 0;

      if (modeSnapshot === 'SEATED_AT_DESK' || modeSnapshot === 'RESTING') {
        if (!player.isTransitioning()) updateRest(dt, inputState.forward);
        updateRide(dt, inputState.standPressed);
        updateAboard(dt, inputState.standPressed, seen);
        player.updateSeated(dt, elapsed, inputState, camera);
        if (!player.isTransitioning()) {
          if (aboard) speedKmh = aboard.getSpeedKmh();
          prompt = aboard ? (aboard.canExit() ? 'E / Space — Get out' : null)
            : ride ? (gettingOff ? 'Pulling over…' : 'E / Space — Get off here')
            : !rest ? 'E / Space — Stand up'
            : `${rest.spec.kind === 'swing' ? 'W — Swing higher  •  ' : ''}E / Space — Get up`;
          const meal = ride || aboard || rest?.spec.kind === 'bed' ? null : house.kitchen.meal();
          if (meal) {
            prompt = `G — ${meal}  •  ${prompt}`;
            if (inputState.passengerPressed) house.kitchen.have();
          }
          if (inputState.standPressed && !ride && !aboard) {
            player.beginStandUp(world, () => {
              store.setMode('WALKING');
            });
            endRest();
          }
        }
        for (const v of allVehicles) v.update(dt, null, groundWorld.solidColliders as AABBCollider[]);
      } else if (modeSnapshot === 'WALKING') {
        updateRide(dt, false);
        const vehicleColliders = visibleVehicles().map((v) => v.getCollider());
        player.updateWalking(dt, inputState, nearWorld, vehicleColliders, camera);

        const target = interaction.update(player.position, camera, !player.isTransitioning(), nearWorld.cameraBlockers);
        if (target) {
          prompt = target.getPrompt();
          if (target.chat) prompt += '  •  Enter — Chat';
          if (inputState.interactPressed && !player.isTransitioning()) {
            interaction.tryInteract();
          }
        } else if (house.kitchen.meal() === 'Drink chai' && !player.isTransitioning()) {
          prompt = 'E — Drink chai'; // Maggi is eaten sitting down
          if (inputState.interactPressed) house.kitchen.have();
        } else if (atBeach() && !player.isTransitioning()) {
          prompt = REST.beach.prompt;
          if (inputState.interactPressed) watchSunset();
        }

        for (const v of allVehicles) v.update(dt, null, groundWorld.solidColliders as AABBCollider[]);
      } else if (activeVehicle) {
        if (house.kitchen.putDown()) store.showNotice('You left the kitchen things at home');
        if (inputState.cameraTogglePressed) {
          store.toggleCameraView();
        }

        const others = otherColliders(activeVehicle.id);
        const driveColliders = [...groundWorld.solidColliders, ...others];
        activeVehicle.update(
          dt,
          inputState,
          driveColliders,
          camera,
          store.cameraView,
          world.groundHeightAt,
          nearWorld.cameraBlockers
        );
        for (const v of allVehicles) {
          if (v !== activeVehicle) v.update(dt, null, groundWorld.solidColliders as AABBCollider[]);
        }

        speedKmh = activeVehicle.getSpeedKmh();
        if (activeVehicle.canExit()) {
          prompt = `E / F — Exit ${activeVehicle.displayName}`;
          const hasFriend = friendRide === activeVehicle.id;
          const room = guest !== activeVehicle.id; // the friend you play with may have the seat
          if (hasFriend || (room && friendNear(activeVehicle))) prompt += hasFriend ? '  •  G — Drop off friend' : '  •  G — Pick up friend';
          if (inputState.passengerPressed && hasFriend) {
            const spot = activeVehicle.getExitPosition(groundWorld, others, true); // the friend uses the passenger side
            if (spot) {
              activeVehicle.swingDoor(spot.x, spot.z);
              friend.getOut(spot.x, spot.y, spot.z);
              friendRide = null;
              audio.say('Solmelu!');
              const stop = tour.find((l) => l.name === lift);
              const there = stop && Math.hypot(spot.x - tourDestination(stop).x, spot.z - tourDestination(stop).z) < 45;
              store.showNotice(there ? (lift === 'Home' ? 'Friend: “Solmelu!” — Now, how about some chai?' : 'Friend: “Mast solmelu!” — Just where I wanted to go. Thank you!') : 'Friend: “Solmelu!” — Thanks for the ride!', 5);
              lift = null;
            } else {
              store.showNotice('No room for your friend to get out here');
            }
          } else if (inputState.passengerPressed && room && friendNear(activeVehicle)) {
            friendRide = activeVehicle.id;
            // The friend gets in at the passenger (left) door
            activeVehicle.swingDoor(activeVehicle.position.x - Math.cos(activeVehicle.yaw) * 2, activeVehicle.position.z + Math.sin(activeVehicle.yaw) * 2);
            friend.getIn(activeVehicle.bodyTilt, PASSENGER_SEAT[friendRide]);
            audio.say('Bale, poyi!');
            store.showNotice(`Friend: “Bale, poyi!” — ${askLift() ? (lift === 'Home' ? 'Take me to your place for chai!' : `Can you drop me at the ${lift!.toLowerCase()}?`) : 'Come, let\'s go!'}`, 5);
          }
          if (inputState.exitPressed) {
            const exitSpot = activeVehicle.getExitPosition(groundWorld, others);
            if (!exitSpot) {
              store.showNotice('No room to get out here. Move away from walls and try again.');
            } else {
              // Step out: the door swings open, you rise from the seat and walk clear
              activeVehicle.swingDoor(exitSpot.x, exitSpot.z, 1.5);
              const path = activeVehicle.boardingPath(exitSpot.x, exitSpot.z);
              activeVehicle.exit();
              if (isSharedVehicle(activeVehicle.id)) together.park(activeVehicle.id, activeVehicle.parking());
              driving = null;
              player.placeAt(exitSpot.x, exitSpot.y, exitSpot.z, exitSpot.yaw);
              if (path) player.beginAlighting(path, exitSpot);
              store.setMode('WALKING');
              parked = true;
              store.showNotice(
                store.hasKey('car') && store.hasKey('bike')
                  ? `Exited ${activeVehicle.displayName}. You have both your keys.`
                  : `Exited ${activeVehicle.displayName}.${store.hasKey('car') || store.hasKey('bike') ? ' Your other key is upstairs on your desk.' : ''}`
              );
            }
          }
        } else {
          prompt = 'Slow down to a stop to exit';
          if (inputState.exitPressed) {
            store.showNotice('Too fast to get off. Brake (S or Space) to a stop, then press E');
          }
        }
      }

      holdDish();
      if (myUmbrella.visible) myUmbrella.rotation.y = player.handAt(myUmbrella.position);
      weather.draw(dt, camera, hours, yawDeg);
      store.speedKmh = speedKmh;
      store.prompt = prompt;

      // Guide marker and objective: desk keys -> route -> vehicle; parking when far away
      let goal: GuideGoal | null = null;
      let objective: string | null = null;
      const touring = activeVehicle?.id === 'car' || activeVehicle?.id === 'bike';
      let leg = touring && hud.tourEnabled ? tour[nextTourStop()] : undefined;
      if (activeVehicle && leg) {
        const stop = tourDestination(leg);
        if (Math.hypot(activeVehicle.position.x - stop.x, activeVehicle.position.z - stop.z) < 6) {
          const visited = leg.name;
          if (together.on) roomTourAt++;
          else tourAt++;
          leg = tour[nextTourStop()];
          store.showNotice(friendRide && lift === visited
            ? `Reached ${visited}. Stop here and drop off your friend`
            : leg ? `Reached ${visited}. Next stop: ${leg.name}.` : `Reached ${visited}. Kudla drive complete!`, 5);
        }
      }
      hud.setTour(leg ?? null);
      if (modeSnapshot === 'WALKING') {
        ({ goal, objective } = guideOnFoot());
      } else if (activeVehicle && leg) {
        const next = tourGuide(leg, activeVehicle.position);
        // The route's points can be far apart on a hilly road: stand the marker on the real ground
        goal = { ...next, y: world.groundHeightAt(next.x, next.z) ?? next.y, color: '#f5cc7c', height: 2.3 };
        objective = `Kudla drive · ${nextTourStop() + 1} of ${tour.length} · ${leg.name}`;
      } else if (activeVehicle) {
        const home = { car: world.anchors.carSpawn, bike: world.anchors.bikeSpawn, friend: friend.carSpawn, venue: { pos: venueSpot.car } }[activeVehicle.id].pos;
        if (ROLE !== 'home') {
          objective = seenBefore ? `${together.name} is on the small map in orange` : 'Drive to your friend: follow HOME on the small map';
        } else if (!store.hasKey('friend') && !friend.riding) {
          goal = alongRoute({ ...friend.position, y: friend.position.y - 1.2, color: '#7ee081', height: 3.2 }, activeVehicle.position, 1);
          objective = 'Visit your friend: follow the green marker';
        } else if (Math.hypot(activeVehicle.position.x - home[0], activeVehicle.position.z - home[2]) > 25) {
          goal = alongRoute({ x: home[0], y: home[1], z: home[2], color: '#7ee081', height: 3.2 }, activeVehicle.position, activeVehicle.id === 'friend' ? 1 : -1);
          objective = activeVehicle.id === 'friend'
            ? 'Enjoy the drive. The green marker leads back to your friend'
            : 'Head home: follow the green marker or the HOME pin on the map';
        }
      }
      guide.update(goal, elapsed, camera.position);
      hud.setObjective(touch.active ? touchWords(objective) : objective);
    }

    if (together.status === 'together' && roomTourAt !== sentTourAt) {
      together.tell('tour', [roomTourAt]);
      sentTourAt = roomTourAt;
    }
    together.send(mySpot(), now); // also while paused
    updateSky(now, store.paused || standstill);
    hud.setOther(seen && { x: seen.spot.x, z: seen.spot.z, name: together.name });

    const activeVeh = getActiveVehicle();
    const mapPos = activeVeh ? activeVeh.position : player.position;
    const mapYaw = activeVeh ? activeVeh.yaw : player.yaw;
    hud.update(
      {
        mode: store.mode,
        heldKeys: store.heldKeys,
        prompt: store.prompt,
        notice: touch.active ? touchWords(store.notice) : store.notice,
        speedKmh: store.speedKmh,
        cameraView: store.cameraView,
        pointerLocked: input.isPointerLocked(),
        paused: store.paused,
        playerX: mapPos.x,
        playerZ: mapPos.z,
        playerYaw: mapYaw,
        carPos: { x: car.position.x, y: car.position.y, z: car.position.z },
        bikePos: { x: bike.position.x, y: bike.position.y, z: bike.position.z },
        friendCarPos: ROLE === 'venue' ? venue.position : friendCar.position,
        keyLocation: 'desk',
        activity: aboard ? `Riding with ${together.name}` : ride ? 'In a rickshaw' : rest && (rest.spec.kind !== 'bed' || rest.asleep) ? REST[rest.spec.kind].activity : driving === 'friend' || driving === 'venue' ? `Driving ${VEHICLE_TEXT[driving].name}` : null,
      },
      hasStarted
    );

    if (map) renderer.shadowMap.needsUpdate = frame++ % 3 === 0; // thousands of buildings: redraw their shadows less often
    playerChat.update(dt, store.paused);
    touch.update(store.mode, store.paused, store.prompt, chat.isOpen || playerChat.isOpen, together.status === 'together');
    renderer.render(scene, camera);
  };

  requestAnimationFrame(tick);
}

// The owner can load a baked map in development, and in the full-map build (npm run build:full, for a few friends).
// The public build (npm run build) always uses the fictional loop.
if (import.meta.env.DEV || import.meta.env.VITE_FULL_MAP === '1') {
  void loadLocalMap().then(async (map) => {
    const save = map && readSave(slotFor(map));
    if (map) {
      const place = save && saveSpot(save);
      if (place) await map.loadAround(place[0], place[2]);
      if (ROLE !== 'home' && (!place || map.heightAt(place[0], place[2]) === null)) {
        const stand = ROLE === 'venue' ? venueHome(map).stand : map.manifest.street.friend?.stand ?? venueHome(map).stand;
        await map.loadAround(stand[0], stand[2]);
      }
    }
    bootstrap(map);
  });
} else {
  bootstrap(null);
}
