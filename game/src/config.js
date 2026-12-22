// Every tuning number and colour in one place. The track is a fixed-width pseudo-3D road
// (OutRun-style segmented projection); the renderer projects it to whatever canvas size the
// window gives it, so nothing here depends on screen size.

/** Logical road width in world units, and how many segments make up one full lap. */
export const ROAD = {
  segmentLength: 200,
  width: 2000,
  lanes: 3,
  rumbleLengthSegments: 3,
  totalSegments: 480, // one lap
  laps: 3,
};

/** Camera / projection constants (classic pseudo-3D racer setup). */
export const CAMERA = {
  height: 1200, // eye height above the road surface, in world units
  depth: 0.2, // perspective divisor (smaller = wider field of view)
  drawDistance: 180, // segments drawn ahead
  fogDistance: 140,
};

export const PHYSICS = {
  maxSpeed: 230, // world units / s
  accel: 95,
  brake: 160,
  decel: 40, // natural engine braking
  offRoadDecel: 130,
  offRoadMaxSpeed: 110,
  centrifugal: 0.3,
  steerSpeed: 3.2, // how fast playerX moves per second at full steer, scaled by speed
  curveSteerPush: 0.00014,
  boostMultiplier: 1.55,
  boostAccel: 260,
  boostDuration: 1.6,
  boostMeterMax: 100,
  boostMeterGain: 26, // per second while driving (not boosting)
  boostMeterDrainRate: 100 / 1.6, // drains to 0 over boostDuration
  driftTiltMax: 0.46,
  collisionSlowdown: 0.45,
  padBoostSpeed: 255,
  padBoostDuration: 1.1,
};

export const AI = {
  count: 7,
  baseSpeedVariance: 0.085, // +/- fraction of max speed per kart identity
  rubberBandStrength: 0.42, // how strongly far karts catch up / leaders get reined in
  rubberBandRange: 2600, // world-units distance over which rubber-banding ramps up
  steerNoise: 0.35,
  overtakeLaneBias: 0.6,
  collisionSlowdown: 0.6,
};

export const NAMES = ['Vexon', 'Lady Chrome', 'Dr. Nitro', 'Razor Fin', 'Glitch', 'Baron Wolf', 'Nova Jet'];
export const AI_COLORS = ['#ff3b6b', '#3bd6ff', '#ffd23b', '#7a3bff', '#3bff7a', '#ff8c3b', '#ff3bf0'];
export const PLAYER_COLOR = '#17e8c2';

export const STEP = 1 / 60;
export const MAX_FRAME = 0.25;

export const COUNTDOWN_SECONDS = 3.6; // 3-2-1-GO

/** Where the best lap is kept between visits (this browser only). */
export const BEST_LAP_KEY = 'neon-kart.bestlap';

export const PALETTE = {
  skyTop: '#2b0f54',
  skyMid: '#8a1f6b',
  skyBottom: '#ff7a3c',
  sun: '#ffe34d',
  sunHalo: 'rgba(255, 140, 90, 0.35)',
  mountainFar: '#3a1458',
  mountainNear: '#56205f',
  cityGlow: '#ff4fd8',
  road: '#543e7a',
  roadDark: '#443165',
  rumbleLight: '#ff4fd8',
  rumbleDark: '#33225b',
  grassLight: '#3e1e7e',
  grassDark: '#35196b',
  laneMark: '#f6f0ff',
  text: '#f6f0ff',
  textDim: '#c9b9ff',
  accent: '#17e8c2',
  accent2: '#ffd23b',
  danger: '#ff3b6b',
  panelBg: 'rgba(18, 8, 36, 0.86)',
  panelBorder: '#ff4fd8',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
