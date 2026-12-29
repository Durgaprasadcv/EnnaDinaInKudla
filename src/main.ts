import * as THREE from 'three';
import './ui/styles.css';
import { GameStore } from './core/events';
import { CONFIG } from './core/config';
import { GameAudio } from './core/audio';
import { TIME_OF_DAY, TIME_ORDER, PRESET_HOUR, MINUTES_PER_DAY, applyTimeAt, clockText } from './core/timeOfDay';
import { InputManager } from './core/input';
import type { AABBCollider, InputState, VehicleId } from './core/types';
import { DEFAULT_HOUSE_LAYOUT } from './world/houseLayout';
import { buildWorld } from './world/buildWorld';
import { PlayerController } from './player/playerController';
import { InteractionSystem } from './player/interaction';
import { KeysManager } from './items/keysManager';
import { CarController } from './vehicles/carController';
import { BikeController } from './vehicles/bikeController';
import type { VehicleBase } from './vehicles/vehicleBase';
import { Hud } from './ui/hud';
import { GuideMarker } from './ui/guideMarker';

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

function bootstrap(): void {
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
  const { house, neighborhood, snapshot: world } = buildWorld(DEFAULT_HOUSE_LAYOUT);
  scene.add(neighborhood.group);
  scene.add(house.group);
  const lights = { scene, sun, hemi, renderer };
  glow = applyTimeAt(hours, lights);
  const hud = new Hud(hudRoot, resumeGame, world.indoorRects, world.anchors.frontDoorOut);
  const guide = new GuideMarker();
  scene.add(guide.group);
  let passedFrontDoor = false; // latched once the player reaches the door with keys in hand

  // Player & Interaction
  const player = new PlayerController(
    world.anchors.chairSeat,
    house.chairStandPosition
  );
  scene.add(player.avatar);
  const interaction = new InteractionSystem();

  // Keys on entryway hook
  const keysManager = new KeysManager(house.keyHookBoardPosition, store);
  scene.add(keysManager.group);
  for (const item of keysManager.getInteractables()) {
    interaction.register(item);
  }

  // Vehicles parked on driveway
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
      y: 0.9,
      z: world.anchors.chairSeat.pos[2],
    },
    radius: 2.3,
    getPrompt: () => 'E — Sit at computer',
    interact: () => {
      if (store.mode !== 'WALKING' || player.isTransitioning()) return;
      player.beginSitDown(camera, () => {
        store.setMode('SEATED_AT_DESK');
        store.showNotice('Back at your computer');
      });
    },
  });

  // Register vehicle interactables
  for (const id of ['car', 'bike'] as VehicleId[]) {
    const vehicle = vehicles[id];
    interaction.register({
      id: `vehicle_${id}`,
      kind: id === 'car' ? 'vehicle_car' : 'vehicle_bike',
      position: vehicle.position,
      radius: id === 'car' ? 3.4 : 2.9,
      getPrompt: () => {
        if (store.heldKey === id) {
          return id === 'car' ? 'E — Drive Car' : 'E — Ride Scooter';
        }
        return id === 'car'
          ? 'Need Car Keys (Red) from entryway hook'
          : 'Need Scooter Keys (Blue) from entryway hook';
      },
      interact: () => {
        if (store.heldKey !== id) {
          store.showNotice(
            id === 'car'
              ? 'Grab the red Car Keys from the hook inside the front door!'
              : 'Grab the blue Scooter Keys from the hook inside the front door!'
          );
          return;
        }
        // Keep pointer lock active when mounting so driving never triggers a pause.
        player.setAvatarVisible(false);
        vehicle.enter();
        store.setMode(id === 'car' ? 'DRIVING_CAR' : 'RIDING_BIKE');
        store.showNotice(
          id === 'car'
            ? 'Driving Car — WASD to drive, C for camera, E/F to exit'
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

  const resetAll = (): void => {
    input.exitPointerLock();
    input.clearAll();
    car.reset();
    bike.reset();
    keysManager.reset();
    player.resetToDesk();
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
      // Autos brake for both vehicles, and for you only while you're on foot (your position is stale while mounted).
      neighborhood.update(
        elapsed,
        modeSnapshot === 'WALKING' ? [car.position, bike.position, player.position] : [car.position, bike.position]
      );
      keysManager.update(elapsed);
      player.setHeldKey(store.heldKey);

      const activeVehicle =
        modeSnapshot === 'DRIVING_CAR'
          ? car
          : modeSnapshot === 'RIDING_BIKE'
            ? bike
            : null;
      let prompt: string | null = null;
      let speedKmh = 0;

      if (modeSnapshot === 'SEATED_AT_DESK') {
        player.updateSeated(dt, elapsed, inputState, camera);
        if (!player.isTransitioning()) {
          prompt = 'E / Space — Stand up from computer';
          if (inputState.standPressed) {
            player.beginStandUp(world, () => {
              store.setMode('WALKING');
              store.showNotice('Grab Car (red) or Scooter (blue) keys by the front door!');
            });
          }
        }
        car.update(dt, null, world.solidColliders as AABBCollider[]);
        bike.update(dt, null, world.solidColliders as AABBCollider[]);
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

        car.update(dt, null, world.solidColliders as AABBCollider[]);
        bike.update(dt, null, world.solidColliders as AABBCollider[]);
      } else if (activeVehicle) {
        if (inputState.cameraTogglePressed) {
          store.toggleCameraView();
        }

        const otherCollider = getOtherVehicleCollider(activeVehicle.id);
        const driveColliders = [...world.solidColliders, otherCollider];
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
        other.update(dt, null, world.solidColliders as AABBCollider[]);

        speedKmh = activeVehicle.getSpeedKmh();
        if (activeVehicle.canExit()) {
          prompt = `E / F — Exit ${activeVehicle.displayName}`;
          if (inputState.exitPressed) {
            const exitSpot = activeVehicle.getExitPosition(world, otherCollider);
            if (!exitSpot) {
              store.showNotice('No room to get out here. Move away from walls and try again.');
            } else {
              activeVehicle.exit();
              player.placeAt(exitSpot.x, exitSpot.y, exitSpot.z, exitSpot.yaw);
              store.setMode('WALKING');
              store.showNotice(`Exited ${activeVehicle.displayName}. Swap keys at the hook to take the other vehicle.`);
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

      // Guide marker and objective: keys -> front door -> vehicle; home when far away
      const a = world.anchors;
      const floor = CONFIG.world.floorY;
      let goal: { x: number; y: number; z: number; color: string; height?: number } | null = null;
      let objective: string | null = null;
      if (modeSnapshot === 'WALKING' && !player.isTransitioning()) {
        const key = store.heldKey;
        if (!key) {
          passedFrontDoor = false;
          goal = { x: a.keyHook.pos[0], y: floor, z: a.keyHook.pos[2], color: '#ffd166', height: a.keyHook.pos[1] + 0.7 };
          objective = 'Get the red car keys or blue scooter keys from the hook';
        } else {
          const door = a.frontDoorOut.pos;
          if (Math.hypot(player.position.x - door[0], player.position.z - door[2]) < 1.5) passedFrontDoor = true;
          const v = key === 'car' ? car : bike;
          const color = key === 'car' ? '#ef473a' : '#3b9eff';
          if (!passedFrontDoor) {
            goal = { x: door[0], y: floor, z: door[2], color };
            objective = 'Head out of the front door';
          } else {
            goal = { x: v.position.x, y: v.position.y, z: v.position.z, color, height: key === 'car' ? 3.0 : 2.4 };
            objective = key === 'car' ? 'Walk to the car and press E' : 'Walk to the scooter and press E';
          }
        }
      } else if (activeVehicle) {
        const home = a.carSpawn.pos;
        if (Math.hypot(activeVehicle.position.x - home[0], activeVehicle.position.z - home[2]) > 25) {
          goal = { x: home[0], y: floor, z: home[2], color: '#7ee081', height: 3.2 };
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
        heldKey: store.heldKey,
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
      },
      hasStarted
    );

    renderer.render(scene, camera);
  };

  requestAnimationFrame(tick);
}

bootstrap();
