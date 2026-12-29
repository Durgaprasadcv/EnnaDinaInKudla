export const CONFIG = {
  world: {
    floorY: 0.05,
    groundY: 0,
    boundsHalfSize: 92,
    oceanEdgeX: -78,
    keyHookOffsetX: 0.24,
  },
  player: {
    eyeHeightStanding: 1.65,
    eyeHeightSeated: 1.18,
    radius: 0.35,
    walkSpeed: 4.3,
    sprintSpeed: 6.8,
    lookSensitivity: 0.0024,
    seatedMaxYawOffset: Math.PI * 0.42,
    seatedMaxPitch: Math.PI * 0.25,
    transitionDuration: 0.65,
    interactDistance: 2.8,
    followDistance: 3.4,
    cameraRadius: 0.24,
    followPivotHeight: 1.42,
    followDefaultPitch: 0.28,
    followMinPitch: -0.22,
    followMaxPitch: 0.72,
    houseCeilingY: 2.95,
  },
  exit: {
    maxSpeedMs: 0.83, // ~3 km/h
    sideOffset: 1.8,
    rearOffset: 2.8,
  },
  car: {
    maxSpeed: 22,       // ~79 km/h
    maxReverseSpeed: 8,
    accel: 8.0,
    brakeDecel: 16,
    coastDecel: 5.5,
    handbrakeDecel: 22,
    turnRate: 1.65,
    wheelBaseRadius: 1.45,
    chaseDistance: 6.5,
    chaseHeight: 2.6,
    chaseLookAhead: 3.0,
    chaseLookHeight: 1.0,
    fpOffset: { x: 0.38, y: 1.5, z: 0.1 }, // right-hand drive, SUV seat height
  },
  bike: {
    maxSpeed: 22,       // 80 km/h, electric scooter top speed
    maxReverseSpeed: 4.5,
    accel: 14,
    brakeDecel: 18,
    coastDecel: 4.8,
    handbrakeDecel: 24,
    turnRate: 3.4,      // ~4 m turning circle at 50 km/h (car: ~8.5 m)
    steerResponse: 13,  // how fast the bars reach full lock (car uses the 8.5 default)
    maxLeanRad: 0.48,   // ~27.5 deg
    wheelBaseRadius: 0.85,
    chaseDistance: 4.6,
    chaseHeight: 2.0,
    chaseLookAhead: 2.6,
    chaseLookHeight: 0.95,
    fpOffset: { x: 0, y: 1.32, z: 0.15 },
  },
  neighborhood: {
    roadCenterSouthZ: 18,
    roadCenterNorthZ: -42,
    roadCenterEastX: 56,
    roadCenterWestX: -56,
    roadWidth: 10,
  },
} as const;
