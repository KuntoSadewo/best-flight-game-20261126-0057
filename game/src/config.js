// Kestrel Run — one place for the numbers every other file shares: the
// world size, the aeroplane's limits, the camera and the palette. Keeping
// them here means the flight model, the renderer and the cockpit all agree.

export const WORLD = {
  // The flyable square, in metres, centred on the origin.
  halfSize: 4200,
  seaLevel: 0,
};

export const PLANE = {
  name: 'Kestrel K-4',
  stallSpeed: 26, // m/s, below this the wing gives up
  maxSpeed: 98, // m/s at full throttle in level flight
  rotateSpeed: 31, // m/s, ground speed where the nose may lift
  maxRoll: 0.95, // radians of bank the controls can ask for
  maxPitchUp: 0.52,
  maxPitchDown: -0.55,
  gearHeight: 2.2, // metres from ground to fuselage reference point
  fuelCapacity: 100,
  fuelBurnPerSecond: 0.34, // at full throttle
};

export const CAMERA = {
  chaseDistance: 26, // metres behind the aeroplane
  chaseHeight: 8.5, // metres above it
  lookAhead: 140, // metres in front the camera aims at
  fovScale: 0.5, // focal length as a fraction of screen height
  near: 4,
  far: 5200,
};

export const SCORING = {
  ringPoints: 250,
  takeoffPoints: 100,
  landingBasePoints: 600,
  landingPerfectBonus: 400,
};

export const PALETTE = {
  skyTop: '#2e63a8',
  skyHorizon: '#cfe4f2',
  sunGlow: 'rgba(255, 236, 180, 0.55)',
  sea: '#1d5f8a',
  seaDeep: '#174c70',
  sand: '#d9c48a',
  grass: '#69a24b',
  runway: '#4a4d52',
  runwayMarking: '#f2f2ee',
  river: '#2a6f9e',
  townRoof: '#9c5b47',
  ringNext: '#ffb02e',
  ringWaiting: '#37c8b4',
  ringPassed: '#7d8a99',
};
