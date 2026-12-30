export const CONFIG = {
  world: {
    floorY: 0.05,
    groundY: 0,
    boundsHalfSize: 92,
    oceanEdgeX: -78,
    stepUp: 0.6,     // tallest rise a walker steps onto; also separates overlapping levels
    bodyHeight: 1.7, // vertical extent used when testing colliders
  },
  player: {
    eyeHeightStanding: 1.65,
    eyeHeightSeated: 1.18,
    radius: 0.35,
    walkSpeed: 4.3,
    sprintSpeed: 6.8,
    jumpSpeed: 5.7, // clears about 1.15 m: railings and the low compound walls, not the tall ones
    gravity: 14,
    lookSensitivity: 0.0015, // owner: mouse felt too fast
    seatedMaxYawOffset: Math.PI * 0.42,
    seatedMaxPitch: Math.PI * 0.25,
    transitionDuration: 0.65,
    interactDistance: 2.8,
    followDistance: 4.4, // owner: camera felt too close
    cameraRadius: 0.24,
    followPivotHeight: 1.42,
    followDefaultPitch: 0.28,
    followMinPitch: -0.22,
    followMaxPitch: 0.72,
  },
  exit: {
    maxSpeedMs: 0.83, // ~3 km/h
    sideOffset: 1.8,
    rearOffset: 2.8,
  },
  car: {
    maxSpeed: 16,       // ~58 km/h; owner: too fast for the loop
    maxReverseSpeed: 6,
    accel: 5.5,
    brakeDecel: 16,
    coastDecel: 5.5,
    handbrakeDecel: 22,
    turnRate: 1.4,
    steerResponse: 4.0, // how quickly the wheel reaches full lock (1/s); owner: too twitchy
    wheelBaseRadius: 1.45,
    chaseDistance: 6.5,
    chaseHeight: 2.6,
    chaseLookAhead: 3.0,
    chaseLookHeight: 1.0,
    fpOffset: { x: 0.38, y: 1.5, z: 0.1 }, // right-hand drive, SUV seat height
  },
  bike: {
    maxSpeed: 15,       // ~54 km/h; owner: too fast (real top speed is 80)
    maxReverseSpeed: 3,
    accel: 8,
    brakeDecel: 18,
    coastDecel: 4.8,
    handbrakeDecel: 24,
    turnRate: 2.0,
    steerResponse: 5.0,
    maxLeanRad: 0.22,   // ~12.5 deg; a family scooter, not a racing bike
    wheelBaseRadius: 0.85,
    chaseDistance: 4.6,
    chaseHeight: 2.0,
    chaseLookAhead: 2.6,
    chaseLookHeight: 0.95,
    fpOffset: { x: 0, y: 1.32, z: 0.15 },
  },
  friend: { // borrowed seven-seat electric SUV: quick off the line, wider turns than the Jimny
    maxSpeed: 16,
    maxReverseSpeed: 6,
    accel: 6.5,
    brakeDecel: 16,
    coastDecel: 6,
    handbrakeDecel: 22,
    turnRate: 1.3,
    steerResponse: 3.8,
    wheelBaseRadius: 1.5, // larger would block stepping out at exit.sideOffset
    chaseDistance: 7.2,
    chaseHeight: 2.8,
    chaseLookAhead: 3.0,
    chaseLookHeight: 1.1,
    fpOffset: { x: 0.4, y: 1.42, z: 0.05 },
  },
  venue: { // the other friend's compact SUV: lighter and a little nimbler than the XEV 9S
    maxSpeed: 16,
    maxReverseSpeed: 6,
    accel: 5.8,
    brakeDecel: 16,
    coastDecel: 5.5,
    handbrakeDecel: 22,
    turnRate: 1.45,
    steerResponse: 4.0,
    wheelBaseRadius: 1.45,
    chaseDistance: 6.4,
    chaseHeight: 2.5,
    chaseLookAhead: 3.0,
    chaseLookHeight: 1.0,
    fpOffset: { x: 0.36, y: 1.36, z: 0.05 },
  },
  neighborhood: {
    roadCenterSouthZ: 18,
    roadCenterNorthZ: -42,
    roadCenterEastX: 56,
    roadCenterWestX: -56,
    roadWidth: 10,
  },
} as const;
