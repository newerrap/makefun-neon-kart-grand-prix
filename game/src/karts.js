// Kart state, physics and AI -- no drawing, no browser. Pure functions over plain objects so the
// shot-staging autopilot and the live game loop can both drive the same rules deterministically.
import { AI, AI_COLORS, NAMES, PHYSICS, PLAYER_COLOR, ROAD } from './config.js';

export function createKart(index, isPlayer, name, color, speedVariance) {
  return {
    index,
    isPlayer,
    name,
    color,
    speedVariance,
    x: 0, // lateral offset, -1..1 across the road half-width
    z: 0, // distance along the track (world units), monotonic (not wrapped)
    lap: 1,
    speed: 0,
    tilt: 0,
    driftSpark: 0,
    boosting: 0,
    boostMeter: 0,
    padBoost: 0,
    collideFlash: 0,
    finished: false,
    finishTime: null,
    lapTimes: [],
    lapStart: 0,
    aiSteerPhase: index * 1.7,
  };
}

export function createKarts(random) {
  const karts = [];
  karts.push(createKart(0, true, 'YOU', PLAYER_COLOR, 0));
  for (let i = 0; i < AI.count; i += 1) {
    const variance = (random() * 2 - 1) * AI.baseSpeedVariance;
    karts.push(createKart(i + 1, false, NAMES[i % NAMES.length], AI_COLORS[i % AI_COLORS.length], variance));
  }
  // Stagger the grid start: small z/x offsets so karts don't overlap at the line.
  const order = [...karts];
  order.forEach((kart, gridPos) => {
    kart.z = -(gridPos * 95);
    kart.x = (gridPos % 2 === 0 ? -0.42 : 0.42);
  });
  return karts;
}

function wrapDelta(a, b, trackLength) {
  let d = a - b;
  while (d > trackLength / 2) d -= trackLength;
  while (d < -trackLength / 2) d += trackLength;
  return d;
}

/**
 * Progress used for ranking: total distance covered including completed laps. `kart.z` is
 * already monotonic (it only ever increases, including across lap boundaries -- it is never
 * wrapped or reset), so it is directly comparable between karts. This matters especially at a
 * staggered grid start, where karts queued behind the line begin with a negative z: that must
 * rank BELOW z=0, not wrap around to nearly a full lap of "progress" as a naive `z % trackLength`
 * would produce.
 */
export function totalProgress(kart, track) {
  void track; // kept for API stability/symmetry with other track-aware helpers
  return kart.z;
}

export function computeStandingsOrder(karts, track) {
  return [...karts].sort((a, b) => totalProgress(b, track) - totalProgress(a, track));
}

/**
 * Advance one kart's lateral/physics state given a steering input (-1..1), throttle (0/1),
 * brake (0/1) and boost-request flag. Shared by the player (from input.js) and AI (below).
 * `offRoad` must be supplied by the caller (depends on track width vs kart.x already applied).
 */
function applyPhysics(kart, dt, steer, throttle, brake, wantBoost, track) {
  const curve = track.curveAt(kart.z);
  const offRoad = Math.abs(kart.x) > 1;

  const canBoost = wantBoost && kart.boostMeter >= PHYSICS.boostMeterMax && kart.boosting <= 0;
  if (canBoost) {
    kart.boosting = PHYSICS.boostDuration;
    kart.boostMeter = 0;
  }
  if (kart.boosting > 0) {
    kart.boosting = Math.max(0, kart.boosting - dt);
    kart.boostMeter = Math.max(0, kart.boostMeter - PHYSICS.boostMeterDrainRate * dt * 0.001);
  } else if (!offRoad) {
    kart.boostMeter = Math.min(PHYSICS.boostMeterMax, kart.boostMeter + PHYSICS.boostMeterGain * dt);
  }

  const maxSpeed = offRoad ? PHYSICS.offRoadMaxSpeed : PHYSICS.maxSpeed * (kart.boosting > 0 ? PHYSICS.boostMultiplier : 1);
  const effectiveMax = kart.padBoost > 0 ? Math.max(maxSpeed, PHYSICS.padBoostSpeed) : maxSpeed;

  if (kart.padBoost > 0) kart.padBoost = Math.max(0, kart.padBoost - dt);

  if (brake) {
    kart.speed = Math.max(0, kart.speed - PHYSICS.brake * dt);
  } else if (throttle) {
    const accel = kart.boosting > 0 ? PHYSICS.boostAccel : PHYSICS.accel;
    kart.speed = Math.min(effectiveMax, kart.speed + accel * dt);
  } else {
    kart.speed = Math.max(0, kart.speed - PHYSICS.decel * dt);
  }
  if (offRoad) kart.speed = Math.min(kart.speed, PHYSICS.offRoadMaxSpeed);
  if (kart.speed > effectiveMax) kart.speed = Math.max(effectiveMax, kart.speed - PHYSICS.offRoadDecel * dt);

  const speedFrac = kart.speed / PHYSICS.maxSpeed;
  kart.x += steer * PHYSICS.steerSpeed * dt * (0.35 + 0.65 * Math.min(1, speedFrac));
  kart.x -= curve * PHYSICS.curveSteerPush * kart.speed * dt;

  const drifting = Math.abs(steer) > 0.5 && speedFrac > 0.5;
  const targetTilt = steer * PHYSICS.driftTiltMax * Math.min(1, 0.4 + speedFrac);
  kart.tilt += (targetTilt - kart.tilt) * Math.min(1, dt * 6);
  kart.driftSpark = drifting ? Math.min(1, kart.driftSpark + dt * 4) : Math.max(0, kart.driftSpark - dt * 3);

  kart.z += kart.speed * dt;
  if (kart.collideFlash > 0) kart.collideFlash = Math.max(0, kart.collideFlash - dt * 2.5);

  const lapLength = track.trackLength;
  const lapsCompleted = Math.floor(kart.z / lapLength) + 1;
  if (lapsCompleted > kart.lap && !kart.finished) {
    const lapTime = performance_now_placeholder(kart, lapLength);
    kart.lapTimes.push(lapTime);
    kart.lap = lapsCompleted;
    kart.lapStart = kart.z;
  }
  return offRoad;
}

// `kart.lapStart`/elapsed-time bookkeeping is driven by the caller's race clock (main.js), which
// knows real elapsed seconds; this placeholder keeps applyPhysics pure/self-contained for tests.
function performance_now_placeholder(kart, lapLength) {
  return kart.currentLapElapsed || 0;
}

/** Player physics step: steer/throttle/brake/boost come straight from input.js. */
export function stepPlayer(kart, dt, input, track) {
  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const throttle = input.up ? 1 : 0;
  const brake = input.down ? 1 : 0;
  return applyPhysics(kart, dt, steer, throttle, brake, input.boost, track);
}

/**
 * AI step: steers toward the road center (with a per-kart wander phase for personality),
 * always throttles, and requests boost opportunistically. Rubber-banding adjusts effective
 * top speed based on distance to the player so the pack stays competitive without being unfair.
 */
export function stepAI(kart, dt, track, elapsed, playerProgress) {
  const wander = Math.sin(elapsed * 0.6 + kart.aiSteerPhase) * AI.steerNoise * 0.3;
  const curve = track.curveAt(kart.z);
  const laneTarget = -curve * 0.18 + wander;
  const steer = Math.max(-1, Math.min(1, (laneTarget - kart.x) * 2.2));

  const progress = totalProgress(kart, track);
  const delta = playerProgress - progress; // positive: kart is behind the player
  const rubberBand = Math.max(-1, Math.min(1, delta / AI.rubberBandRange)) * AI.rubberBandStrength;

  const original = PHYSICSBoostForAI(kart);
  const wantBoost = kart.boostMeter >= PHYSICS.boostMeterMax && (rubberBand > 0.08 || Math.sin(elapsed * 0.37 + kart.aiSteerPhase) > 0.7);

  const offRoad = applyPhysics(kart, dt, steer, 1, 0, wantBoost, track);

  // Rubber-band nudges actual speed directly (small, continuous correction) after physics,
  // clamped so it can never exceed the boosted top speed or push a leader backwards below 0.
  const nudge = rubberBand * PHYSICS.accel * dt * 4;
  kart.speed = Math.max(0, Math.min(kart.speed + nudge, PHYSICS.maxSpeed * PHYSICS.boostMultiplier));
  if (offRoad) kart.speed = Math.min(kart.speed, PHYSICS.offRoadMaxSpeed);
  return original;
}

function PHYSICSBoostForAI() {
  return null;
}

/** Pairwise collision check + response: overlapping karts (close z, close x) bump and slow. */
export function resolveCollisions(karts, track, onCollide) {
  const collisionX = ROAD.width * 0.00036; // lateral threshold in the -1..1 kart.x space
  for (let i = 0; i < karts.length; i += 1) {
    for (let j = i + 1; j < karts.length; j += 1) {
      const a = karts[i];
      const b = karts[j];
      const dz = Math.abs(wrapDelta(a.z, b.z, track.trackLength * track.laps * 4));
      if (dz > 140) continue;
      const dx = Math.abs(a.x - b.x);
      if (dx > 0.26) continue;
      const push = (0.26 - dx) * 0.6 * (a.x >= b.x ? 1 : -1);
      a.x += push;
      b.x -= push;
      a.speed *= a.isPlayer || b.isPlayer ? PHYSICS.collisionSlowdown + 0.4 : AI.collisionSlowdown + 0.3;
      b.speed *= a.isPlayer || b.isPlayer ? PHYSICS.collisionSlowdown + 0.4 : AI.collisionSlowdown + 0.3;
      a.collideFlash = 1;
      b.collideFlash = 1;
      if (onCollide) onCollide(a, b);
    }
  }
  void collisionX;
}

/** Boost-pad pickup: if a kart's z lands on a pad segment this step, grant a timed speed boost. */
export function applyBoostPads(kart, track, onPad) {
  const seg = track.segmentAt(kart.z);
  if (seg.pad && kart.padBoost <= 0 && Math.abs(kart.x) < 0.6) {
    kart.padBoost = PHYSICS.padBoostDuration;
    if (onPad) onPad(kart);
  }
}
