import * as THREE from 'three';
import './ui/styles.css';
import { GameStore } from './core/events';
import { CONFIG } from './core/config';
import { GameAudio } from './core/audio';
import { TIME_OF_DAY, TIME_ORDER, PRESET_HOUR, MINUTES_PER_DAY, applyTimeAt, clockText } from './core/timeOfDay';
import { InputManager } from './core/input';
import type { AABBCollider, InputState, SeatSpec, VehicleId } from './core/types';
import { DEFAULT_HOUSE_LAYOUT } from './world/houseLayout';
import { buildWorld } from './world/buildWorld';
import { loadLocalMap, type MapWorld } from './world/map/mapWorld';
import { PlayerController, type Seat } from './player/playerController';
import { InteractionSystem } from './player/interaction';
import { blocksBody } from './player/collision';
import { nextWaypoint } from './player/routeGuide';
import { KEY_LABEL, KeysManager } from './items/keysManager';
import { CarController } from './vehicles/carController';
import { BikeController } from './vehicles/bikeController';
import type { VehicleBase } from './vehicles/vehicleBase';
import { Hud } from './ui/hud';
import { GuideMarker, type GuideGoal } from './ui/guideMarker';

declare global {
  interface Window {
    __game?: {
      store: GameStore;
      player: PlayerController;
      car: CarController;
      bike: BikeController;
      keysManager: KeysManager;
      interaction: InteractionSystem;
    };
  }
}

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
    audio.pause();
    input.clearAll();
    input.exitPointerLock();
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
  };

  // World
  const { house, neighborhood, snapshot: world } = buildWorld(DEFAULT_HOUSE_LAYOUT, map);
  let edgeWarned = false;
  scene.add(neighborhood.group);
  scene.add(house.group);
  const lights = { scene, sun, hemi, renderer };
  glow = applyTimeAt(hours, lights);
  const hud = new Hud(hudRoot, resumeGame, world.indoorRects, world.anchors.frontDoorOut);
  const guide = new GuideMarker();
  scene.add(guide.group);
  // Vehicles stay in the courtyard. Filtering keeps the live collider objects (autos move theirs each frame).
  const groundWorld = {
    ...world,
    solidColliders: world.solidColliders.filter((box) => blocksBody(box, CONFIG.world.groundY)),
  };

  // Player & Interaction
  const { chairSeat, standSpot } = world.anchors;
  // Getting up from the desk turns a little left, which puts both keys to the right of the body
  const deskSeat: Seat = { seat: chairSeat, stand: standSpot, eyeHeight: CONFIG.player.eyeHeightSeated, pitch: -0.05, standTurn: 0.45 };
  const player = new PlayerController(deskSeat);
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
  const vehicles: Record<VehicleId, VehicleBase> = { car, bike };
  scene.add(car.group);
  scene.add(bike.group);

  // Headlight beams, as bright as the time of day's night glow
  const headlights = [car, bike].map((v) => {
    const beam = new THREE.SpotLight('#fff3d0', 0, 38, 0.55, 0.5, 1.2);
    beam.position.set(0, 1.0, -1.9);
    beam.target.position.set(0, 0, -12);
    v.group.add(beam, beam.target);
    return beam;
  });
  const setHeadlights = (): void => {
    for (const beam of headlights) beam.intensity = glow * 60;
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
    bed: { prompt: 'E — Sleep', activity: 'Sleeping', notice: 'Good night — E to get up' },
  };
  let rest: { spec: SeatSpec; asleep: boolean; phase: number; amplitude: number } | null = null;
  const endRest = (): void => {
    rest = null;
    house.setTvOn(false);
    house.setSwingAngle(0);
  };
  for (const spec of DEFAULT_HOUSE_LAYOUT.seats) {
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

  for (const item of house.kitchen.interactables) interaction.register(item);
  house.kitchen.notify = (message) => store.showNotice(message);

  /** Swing motion and sleeping through to morning. */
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
  for (const id of ['car', 'bike'] as VehicleId[]) {
    const vehicle = vehicles[id];
    const keysNeeded = id === 'car' ? 'Jimny keys needed — on your desk' : 'Scooter keys needed — on your desk';
    interaction.register({
      id: `vehicle_${id}`,
      kind: id === 'car' ? 'vehicle_car' : 'vehicle_bike',
      position: vehicle.position,
      radius: id === 'car' ? 3.4 : 2.9,
      getPrompt: () => {
        if (store.hasKey(id)) {
          return id === 'car' ? 'E — Enter Jimny' : 'E — Mount scooter';
        }
        return keysNeeded;
      },
      interact: () => {
        if (!store.hasKey(id)) {
          store.showNotice(keysNeeded);
          return;
        }
        // Keep pointer lock active when mounting so driving never triggers a pause.
        player.setAvatarVisible(false);
        vehicle.enter();
        store.setMode(id === 'car' ? 'DRIVING_CAR' : 'RIDING_BIKE');
        store.showNotice(
          id === 'car'
            ? 'Driving Jimny — WASD to drive, C for camera, E/F to exit'
            : 'Riding Scooter — WASD to ride, C for camera, E/F to exit'
        );
      },
    });
  }

  // Dev-only automated QA handle (stripped in production builds)
  if (import.meta.env.DEV) {
    window.__game = { store, player, car, bike, keysManager, interaction };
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

  const guideOnFoot = (): { goal: GuideGoal; objective: string } => {
    const a = world.anchors;
    // With several keys, guide to the nearest vehicle they open.
    const distTo = (id: VehicleId): number => vehicles[id].position.distanceTo(player.position);
    const key = [...store.heldKeys].sort((p, q) => distTo(p) - distTo(q))[0];
    const missing = (['car', 'bike'] as const).find((id) => !store.hasKey(id));
    // After parking, climbing the stair with a key still on the desk means going back for it.
    const goingUp = !key || (missing !== undefined && parked && player.position.y > CONFIG.world.groundY + 0.3);
    if (goingUp !== guideUp) guideStep = null;
    guideUp = goingUp;
    const pts = goingUp ? up : down;
    const i = (guideStep = nextWaypoint(pts, player.position, guideStep));
    const color = !key || goingUp || (!missing && i < pts.length) ? '#ffd166' : key === 'car' ? '#ef473a' : '#3b9eff';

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
    const name = key === 'car' ? 'Jimny' : 'scooter';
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
    input.exitPointerLock();
    input.clearAll();
    car.reset();
    bike.reset();
    keysManager.reset();
    parked = false;
    guideStep = null;
    player.resetToDesk();
    endRest();
    house.kitchen.reset();
    player.updateSeated(0, 0, idleInput, camera);
    store.setMode('SEATED_AT_DESK');
    store.cameraView = 'chase';
    store.speedKmh = 0;
    store.prompt = null;
    store.showNotice('Reset to computer desk');
    hasStarted = false;
    store.setPaused(true);
  };

  const getActiveVehicle = (): VehicleBase | null => {
    if (store.mode === 'DRIVING_CAR') return car;
    if (store.mode === 'RIDING_BIKE') return bike;
    return null;
  };

  const getOtherVehicleCollider = (excludeId: VehicleId): AABBCollider => {
    return excludeId === 'car' ? bike.getCollider() : car.getCollider();
  };

  const handleResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', handleResize);

  // Set initial seated camera frame before first click
  player.updateSeated(0.016, 0, idleInput, camera);

  let lastTime = performance.now();
  let elapsed = 0;

  const tick = (now: number): void => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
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
      store.showNotice(audio.toggleMute() ? 'Sound off (M)' : 'Sound on (M)');
    }

    if (!store.paused) {
      elapsed += dt;
      store.tick(dt);

      if (inputState.timeCyclePressed) {
        // Skip ahead to the next preset hour
        const next = TIME_ORDER.find((id) => PRESET_HOUR[id] > hours + 0.01) ?? TIME_ORDER[0];
        hours = PRESET_HOUR[next];
        store.showNotice(`${TIME_OF_DAY[next].label} (T to skip ahead)`);
      }
      hours = (hours + (dt * 24) / (MINUTES_PER_DAY * 60)) % 24;
      glow = applyTimeAt(hours, lights);
      setHeadlights();
      hud.setClock(clockText(hours), glow > 0.7);

      const mounted = modeSnapshot === 'DRIVING_CAR' ? car : modeSnapshot === 'RIDING_BIKE' ? bike : null;
      if (mounted && inputState.hornPressed) audio.horn(mounted.id);
      const here = mounted ? mounted.position : player.position;
      const seaNear = Math.min(1, Math.max(0, 1 - (here.x - CONFIG.world.oceanEdgeX) / 45));
      audio.update(
        mounted ? mounted.id : null,
        mounted ? Math.min(1, Math.abs(mounted.speed) / CONFIG[mounted.id].maxSpeed) : 0,
        seaNear,
        glow > 0.5
      );
      house.update(elapsed);
      if (map) {
        map.update(here.x, here.z);
        // Soft wall: the ground ends at the map edge, so warn as you get close
        const nearEdge = map.distanceToEdge(here.x, here.z) < 40;
        if (nearEdge && !edgeWarned) store.showNotice('The map ends here. Turn back.');
        edgeWarned = nearEdge;
      }
      // Autos brake for both vehicles, and for you only while you're on foot (your position is stale while mounted).
      neighborhood.update(
        elapsed,
        modeSnapshot === 'WALKING' ? [car.position, bike.position, player.position] : [car.position, bike.position]
      );
      keysManager.update(elapsed);
      player.setHeldKeys(store.heldKeys);

      const activeVehicle =
        modeSnapshot === 'DRIVING_CAR'
          ? car
          : modeSnapshot === 'RIDING_BIKE'
            ? bike
            : null;
      let prompt: string | null = null;
      let speedKmh = 0;

      if (modeSnapshot === 'SEATED_AT_DESK' || modeSnapshot === 'RESTING') {
        if (!player.isTransitioning()) updateRest(dt, inputState.forward);
        player.updateSeated(dt, elapsed, inputState, camera);
        if (!player.isTransitioning()) {
          prompt = !rest ? 'E / Space — Stand up'
            : `${rest.spec.kind === 'swing' ? 'W — Swing higher  •  ' : ''}E / Space — Get up`;
          if (inputState.standPressed) {
            player.beginStandUp(world, () => {
              store.setMode('WALKING');
              if (modeSnapshot === 'SEATED_AT_DESK' && store.heldKeys.length === 0) store.showNotice('Choose the Jimny or scooter keys on your desk');
            });
            endRest();
          }
        }
        car.update(dt, null, groundWorld.solidColliders as AABBCollider[]);
        bike.update(dt, null, groundWorld.solidColliders as AABBCollider[]);
      } else if (modeSnapshot === 'WALKING') {
        const vehicleColliders = [car.getCollider(), bike.getCollider()];
        player.updateWalking(dt, inputState, world, vehicleColliders, camera);

        const target = interaction.update(player.position, camera, !player.isTransitioning(), world.cameraBlockers);
        if (target) {
          prompt = target.getPrompt();
          if (inputState.interactPressed && !player.isTransitioning()) {
            interaction.tryInteract();
          }
        }

        car.update(dt, null, groundWorld.solidColliders as AABBCollider[]);
        bike.update(dt, null, groundWorld.solidColliders as AABBCollider[]);
      } else if (activeVehicle) {
        if (inputState.cameraTogglePressed) {
          store.toggleCameraView();
        }

        const otherCollider = getOtherVehicleCollider(activeVehicle.id);
        const driveColliders = [...groundWorld.solidColliders, otherCollider];
        activeVehicle.update(
          dt,
          inputState,
          driveColliders,
          camera,
          store.cameraView,
          world.groundHeightAt,
          world.cameraBlockers
        );
        const other = activeVehicle.id === 'car' ? bike : car;
        other.update(dt, null, groundWorld.solidColliders as AABBCollider[]);

        speedKmh = activeVehicle.getSpeedKmh();
        if (activeVehicle.canExit()) {
          prompt = `E / F — Exit ${activeVehicle.displayName}`;
          if (inputState.exitPressed) {
            const exitSpot = activeVehicle.getExitPosition(groundWorld, otherCollider);
            if (!exitSpot) {
              store.showNotice('No room to get out here. Move away from walls and try again.');
            } else {
              activeVehicle.exit();
              player.placeAt(exitSpot.x, exitSpot.y, exitSpot.z, exitSpot.yaw);
              store.setMode('WALKING');
              parked = true;
              store.showNotice(
                store.heldKeys.length > 1
                  ? `Exited ${activeVehicle.displayName}. You have both keys.`
                  : `Exited ${activeVehicle.displayName}. The other key is upstairs on your desk.`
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

      store.speedKmh = speedKmh;
      store.prompt = prompt;

      // Guide marker and objective: desk keys -> route -> vehicle; parking when far away
      let goal: GuideGoal | null = null;
      let objective: string | null = null;
      if (modeSnapshot === 'WALKING') {
        ({ goal, objective } = guideOnFoot());
      } else if (activeVehicle) {
        const home = (activeVehicle.id === 'car' ? world.anchors.carSpawn : world.anchors.bikeSpawn).pos;
        if (Math.hypot(activeVehicle.position.x - home[0], activeVehicle.position.z - home[2]) > 25) {
          goal = { x: home[0], y: home[1], z: home[2], color: '#7ee081', height: 3.2 };
          objective = 'Head home: follow the green marker or the HOME pin on the map';
        }
      }
      guide.update(goal, elapsed);
      hud.setObjective(objective);
    }

    const activeVeh = getActiveVehicle();
    const mapPos = activeVeh ? activeVeh.position : player.position;
    const mapYaw = activeVeh ? activeVeh.yaw : player.yaw;
    hud.update(
      {
        mode: store.mode,
        heldKeys: store.heldKeys,
        prompt: store.prompt,
        notice: store.notice,
        speedKmh: store.speedKmh,
        cameraView: store.cameraView,
        pointerLocked: input.isPointerLocked(),
        paused: store.paused,
        playerX: mapPos.x,
        playerZ: mapPos.z,
        playerYaw: mapYaw,
        carPos: { x: car.position.x, y: car.position.y, z: car.position.z },
        bikePos: { x: bike.position.x, y: bike.position.y, z: bike.position.z },
        keyLocation: 'desk',
        activity: rest && (rest.spec.kind !== 'bed' || rest.asleep) ? REST[rest.spec.kind].activity : null,
      },
      hasStarted
    );

    renderer.render(scene, camera);
  };

  requestAnimationFrame(tick);
}

// The real neighbourhood loads only if the owner baked one locally (npm run map:bake); otherwise the road loop
void loadLocalMap().then(bootstrap);
