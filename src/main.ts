import * as THREE from 'three';
import './ui/styles.css';
import { CONFIG } from './core/config';
import { GameStore } from './core/events';
import { InputManager } from './core/input';
import type { AABBCollider, VehicleId } from './core/types';
import { DEFAULT_HOUSE_LAYOUT } from './world/houseLayout';
import { buildHouse } from './world/buildHouse';
import { buildNeighborhood } from './world/buildNeighborhood';
import { PlayerController } from './player/playerController';
import { InteractionSystem } from './player/interaction';
import { KeysManager } from './items/keysManager';
import { CarController } from './vehicles/carController';
import { BikeController } from './vehicles/bikeController';
import type { VehicleBase } from './vehicles/vehicleBase';
import { Hud } from './ui/hud';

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
  const input = new InputManager(canvas);
  const hud = new Hud(hudRoot);

  // World
  const house = buildHouse(DEFAULT_HOUSE_LAYOUT);
  const neighborhood = buildNeighborhood();
  scene.add(neighborhood.group);
  scene.add(house.group);

  const staticColliders: AABBCollider[] = [...house.colliders, ...neighborhood.colliders];

  // Player & Interaction
  const player = new PlayerController(
    DEFAULT_HOUSE_LAYOUT.anchors.chairSeat,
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
  const car = new CarController(DEFAULT_HOUSE_LAYOUT.anchors.carSpawn);
  const bike = new BikeController(DEFAULT_HOUSE_LAYOUT.anchors.bikeSpawn);
  const vehicles: Record<VehicleId, VehicleBase> = { car, bike };
  scene.add(car.group);
  scene.add(bike.group);

  // Register chair interactable (sit back down)
  interaction.register({
    id: 'computer_chair',
    kind: 'chair',
    position: {
      x: DEFAULT_HOUSE_LAYOUT.anchors.chairSeat.pos[0],
      y: 0.9,
      z: DEFAULT_HOUSE_LAYOUT.anchors.chairSeat.pos[2],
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
      position: vehicle.position, // live Vector3 reference
      radius: id === 'car' ? 3.4 : 2.9,
      getPrompt: () => {
        if (store.heldKey === id) {
          return id === 'car' ? 'E — Drive Car' : 'E — Ride Bike';
        }
        return id === 'car'
          ? 'Need Car Keys (Red) from entryway hook'
          : 'Need Bike Keys (Blue) from entryway hook';
      },
      interact: () => {
        if (store.heldKey !== id) {
          store.showNotice(
            id === 'car'
              ? 'Grab the red Car Keys from the hook inside the front door!'
              : 'Grab the blue Bike Keys from the hook inside the front door!'
          );
          return;
        }
        input.exitPointerLock();
        player.setAvatarVisible(false);
        vehicle.enter();
        store.setMode(id === 'car' ? 'DRIVING_CAR' : 'RIDING_BIKE');
        store.showNotice(
          id === 'car'
            ? 'Driving Car — WASD to drive, C for camera, E/F to exit'
            : 'Riding Bike — WASD to ride, C for camera, E/F to exit'
        );
      },
    });
  }

  // Click canvas requests pointer lock for desk look or walking mouse orbit
  canvas.addEventListener('click', () => {
    if (store.mode === 'WALKING' || store.mode === 'SEATED_AT_DESK') {
      input.requestPointerLock();
    }
  });

  const resetAll = (): void => {
    car.reset();
    bike.reset();
    keysManager.reset();
    player.resetToDesk();
    store.setMode('SEATED_AT_DESK');
    store.speedKmh = 0;
    store.showNotice('Reset to computer desk');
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

  // Welcome notice
  store.showNotice('Press E or Space to stand up from your desk', 4.5);

  let lastTime = performance.now();
  let elapsed = 0;

  const tick = (now: number): void => {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;

    const inputState = input.sample();
    store.tick(dt);

    if (inputState.resetPressed) {
      resetAll();
    }

    house.update(elapsed);
    neighborhood.update(elapsed);
    keysManager.update(elapsed);
    player.setHeldKey(store.heldKey);

    const activeVehicle = getActiveVehicle();
    let prompt: string | null = null;
    let speedKmh = 0;

    if (store.mode === 'SEATED_AT_DESK') {
      player.updateSeated(dt, elapsed, inputState, camera);
      if (!player.isTransitioning()) {
        prompt = 'E / Space — Stand up from computer';
        if (inputState.interactPressed || inputState.standPressed) {
          player.beginStandUp(staticColliders, () => {
            store.setMode('WALKING');
            store.showNotice('Grab Car (red) or Bike (blue) keys by the front door!');
          });
        }
      }
      car.update(dt, null, staticColliders);
      bike.update(dt, null, staticColliders);
    } else if (store.mode === 'WALKING') {
      const walkColliders = [
        ...staticColliders,
        car.getCollider(),
        bike.getCollider(),
      ];
      player.updateWalking(dt, inputState, walkColliders, camera);

      const target = interaction.update(player.position, camera, !player.isTransitioning());
      if (target) {
        prompt = target.getPrompt();
        if (inputState.interactPressed && !player.isTransitioning()) {
          interaction.tryInteract();
        }
      }

      car.update(dt, null, staticColliders);
      bike.update(dt, null, staticColliders);
    } else if (activeVehicle) {
      if (inputState.cameraTogglePressed) {
        store.toggleCameraView();
      }

      const driveColliders = [
        ...staticColliders,
        getOtherVehicleCollider(activeVehicle.id),
      ];
      activeVehicle.update(dt, inputState, driveColliders, camera, store.cameraView);
      const other = activeVehicle.id === 'car' ? bike : car;
      other.update(dt, null, staticColliders);

      speedKmh = activeVehicle.getSpeedKmh();
      if (activeVehicle.canExit()) {
        prompt = `E / F — Exit ${activeVehicle.displayName}`;
        if (inputState.exitPressed) {
          const exitSpot = activeVehicle.getExitPosition([
            ...staticColliders,
            getOtherVehicleCollider(activeVehicle.id),
          ]);
          activeVehicle.exit();
          player.placeAt(exitSpot.x, exitSpot.y, exitSpot.z, exitSpot.yaw);
          store.setMode('WALKING');
          store.showNotice(`Exited ${activeVehicle.displayName}`);
        }
      } else {
        prompt = `Slow below ${Math.round(CONFIG.exit.maxSpeedMs * 3.6)} km/h to exit`;
        if (inputState.exitPressed) {
          store.showNotice('Hold S or Space to slow down before exiting!');
        }
      }
    }

    store.speedKmh = speedKmh;
    store.prompt = prompt;

    const mapPos = activeVehicle ? activeVehicle.position : player.position;
    const mapYaw = activeVehicle ? activeVehicle.yaw : player.yaw;

    hud.update(
      {
        mode: store.mode,
        heldKey: store.heldKey,
        prompt: store.prompt,
        notice: store.notice,
        speedKmh: store.speedKmh,
        cameraView: store.cameraView,
        pointerLocked: inputState.pointerLocked,
        playerX: mapPos.x,
        playerZ: mapPos.z,
        playerYaw: mapYaw,
      },
      {
        playerX: mapPos.x,
        playerZ: mapPos.z,
        playerYaw: mapYaw,
        carPos: { x: car.position.x, y: car.position.y, z: car.position.z },
        bikePos: { x: bike.position.x, y: bike.position.y, z: bike.position.z },
      }
    );

    renderer.render(scene, camera);
  };

  requestAnimationFrame(tick);
}

bootstrap();
