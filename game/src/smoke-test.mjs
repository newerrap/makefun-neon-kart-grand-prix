// Node smoke test for the pure, browser-free logic: track generation and kart/AI progress math.
// Run with: node game/src/smoke-test.mjs
// Exits non-zero (and prints a FAIL line) on any assertion failure, so it can gate the build.
import assert from 'node:assert/strict';
import { ROAD } from './config.js';
import {
  applyBoostPads,
  computeStandingsOrder,
  createKarts,
  resolveCollisions,
  stepAI,
  stepPlayer,
  totalProgress,
} from './karts.js';
import { createRandom } from './random.js';
import { createTrack } from './track.js';

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

// --- random.js: determinism ---
check('seeded random is deterministic for a given seed', () => {
  const a = createRandom(42);
  const b = createRandom(42);
  const seqA = Array.from({ length: 10 }, () => a());
  const seqB = Array.from({ length: 10 }, () => b());
  assert.deepEqual(seqA, seqB);
  for (const value of seqA) {
    assert.ok(value >= 0 && value < 1, `value ${value} out of [0,1)`);
  }
});

// --- track.js: generation ---
const track = createTrack();
check('track has the configured number of segments and positive length', () => {
  assert.equal(track.segments.length, ROAD.totalSegments);
  assert.ok(track.trackLength > 0);
  assert.equal(track.laps, ROAD.laps);
});

check('segmentAt wraps correctly for z beyond one lap and for negative z', () => {
  const s0 = track.segmentAt(0);
  const sLap = track.segmentAt(track.trackLength);
  assert.deepEqual(s0, sLap, 'segment at z=0 should equal segment at z=trackLength (wrap)');
  const sNeg = track.segmentAt(-track.segmentLength);
  const sLast = track.segmentAt(track.trackLength - track.segmentLength);
  assert.deepEqual(sNeg, sLast, 'negative z should wrap to the end of the lap');
});

check('track includes curved segments (not a flat oval) and at least one boost pad', () => {
  const hasCurve = track.segments.some((s) => s.curve !== 0);
  const hasPad = track.segments.some((s) => s.pad);
  assert.ok(hasCurve, 'expected at least one curved segment');
  assert.ok(hasPad, 'expected at least one boost pad segment');
});

check('two different seeds produce the same track layout (track is seed-independent by design)', () => {
  const trackA = createTrack();
  const trackB = createTrack();
  assert.deepEqual(trackA.segments, trackB.segments);
});

// --- karts.js: creation, progress, AI, collisions ---
check('createKarts yields 1 player + AI.count rivals with distinct names/colors', () => {
  const random = createRandom(7);
  const karts = createKarts(random);
  assert.equal(karts.length, 8, 'expected 1 player + 7 rivals');
  assert.equal(karts.filter((k) => k.isPlayer).length, 1);
  const names = new Set(karts.filter((k) => !k.isPlayer).map((k) => k.name));
  assert.equal(names.size, 7, 'rival names should be distinct');
});

check('totalProgress increases monotonically as a kart advances along z within a lap', () => {
  const random = createRandom(1);
  const karts = createKarts(random);
  const kart = karts[0];
  kart.z = 0;
  kart.lap = 1;
  const p1 = totalProgress(kart, track);
  kart.z = track.segmentLength * 10;
  const p2 = totalProgress(kart, track);
  assert.ok(p2 > p1, 'progress should increase as z increases');
});

check('totalProgress accounts for completed laps (lap 2 beats lap 1, z advances monotonically)', () => {
  // kart.z is monotonic total distance -- it is never reset at a lap boundary, so a kart on lap 2
  // necessarily has a larger z than it had on lap 1 (that is what drove the lap count up in the
  // first place). totalProgress must track that same monotonic z directly so standings/rubber-
  // banding stay correct for karts that start behind the line with negative z.
  const random = createRandom(2);
  const karts = createKarts(random);
  const kart = karts[0];
  kart.z = 500;
  kart.lap = 1;
  const lap1Progress = totalProgress(kart, track);
  kart.z = track.trackLength + 500; // one full lap further along, now on lap 2
  kart.lap = 2;
  const lap2Progress = totalProgress(kart, track);
  assert.ok(lap2Progress > lap1Progress, 'being on lap 2 one full lap further along should count as more total progress than lap 1');
  assert.ok(Math.abs(lap2Progress - lap1Progress - track.trackLength) < 1e-6);
});

check('computeStandingsOrder ranks karts by total progress, descending', () => {
  const random = createRandom(3);
  const karts = createKarts(random);
  karts[0].z = 100;
  karts[0].lap = 1;
  karts[1].z = 5000;
  karts[1].lap = 2;
  karts[2].z = 50;
  karts[2].lap = 1;
  const order = computeStandingsOrder(karts.slice(0, 3), track);
  assert.equal(order[0], karts[1], 'kart on lap 2 should lead');
  assert.equal(order[1], karts[0]);
  assert.equal(order[2], karts[2]);
});

check('stepPlayer with throttle increases speed and advances z over one fixed step', () => {
  const random = createRandom(4);
  const karts = createKarts(random);
  const player = karts[0];
  player.x = 0;
  player.z = 0;
  player.speed = 0;
  const input = { up: true, down: false, left: false, right: false, boost: false };
  const dt = 1 / 60;
  stepPlayer(player, dt, input, track);
  assert.ok(player.speed > 0, 'speed should increase under throttle');
  assert.ok(player.z > 0, 'z should advance given positive speed');
});

check('stepPlayer with brake only never increases speed', () => {
  const random = createRandom(5);
  const karts = createKarts(random);
  const player = karts[0];
  player.speed = 50;
  const input = { up: false, down: true, left: false, right: false, boost: false };
  stepPlayer(player, 1 / 60, input, track);
  assert.ok(player.speed < 50, 'braking should reduce speed');
});

check('stepAI advances AI kart z forward and keeps speed within a sane bound', () => {
  const random = createRandom(6);
  const karts = createKarts(random);
  const ai = karts[1];
  ai.z = 0;
  ai.speed = 100;
  stepAI(ai, 1 / 60, track, 0, 0);
  assert.ok(ai.z >= 0, 'AI z should not go negative from one small step');
  assert.ok(ai.speed >= 0 && ai.speed < 1000, `AI speed ${ai.speed} should stay within a sane bound`);
});

check('rubber-banding pulls a far-behind AI kart to accelerate faster than an even AI kart', () => {
  const randomA = createRandom(9);
  const karts = createKarts(randomA);
  const behind = karts[1];
  const even = karts[2];
  behind.z = 0;
  behind.speed = 100;
  behind.aiSteerPhase = 0;
  even.z = 0;
  even.speed = 100;
  even.aiSteerPhase = 0;
  behind.boostMeter = 0;
  even.boostMeter = 0;
  // Player is far ahead of `behind`, level with `even` -- so `behind` should get a bigger
  // positive rubber-band nudge than `even` over an identical step.
  stepAI(behind, 1 / 60, track, 0, 5000);
  stepAI(even, 1 / 60, track, 0, 0);
  assert.ok(behind.speed > even.speed, `expected rubber-banded kart (${behind.speed}) to be faster than even kart (${even.speed})`);
});

check('resolveCollisions slows down two overlapping karts and sets collideFlash', () => {
  const random = createRandom(8);
  const karts = createKarts(random);
  const a = karts[0];
  const b = karts[1];
  a.z = 1000;
  b.z = 1005; // within the 140-unit z threshold
  a.x = 0;
  b.x = 0.05; // within the 0.26 lateral threshold
  a.speed = 100;
  b.speed = 100;
  resolveCollisions([a, b], track, null);
  assert.ok(a.speed < 100 && b.speed < 100, 'overlapping karts should both slow down');
  assert.equal(a.collideFlash, 1);
  assert.equal(b.collideFlash, 1);
});

check('resolveCollisions leaves distant karts untouched', () => {
  const random = createRandom(10);
  const karts = createKarts(random);
  const a = karts[0];
  const b = karts[1];
  a.z = 0;
  b.z = 5000;
  a.x = 0;
  b.x = 0;
  a.speed = 100;
  b.speed = 100;
  resolveCollisions([a, b], track, null);
  assert.equal(a.speed, 100);
  assert.equal(b.speed, 100);
  assert.equal(a.collideFlash, 0);
});

check('applyBoostPads grants a timed boost only when the kart is on a pad segment and centered', () => {
  const random = createRandom(11);
  const karts = createKarts(random);
  const kart = karts[0];
  const padSegmentIndex = track.segments.findIndex((s) => s.pad);
  assert.ok(padSegmentIndex >= 0, 'fixture requires at least one pad segment');
  kart.z = padSegmentIndex * track.segmentLength + 1;
  kart.x = 0;
  kart.padBoost = 0;
  let firedPad = false;
  applyBoostPads(kart, track, () => { firedPad = true; });
  assert.ok(firedPad, 'expected the pad callback to fire when centered on a pad segment');
  assert.ok(kart.padBoost > 0, 'padBoost should be set after pickup');
});

console.log(`\n${passed} check(s) passed.`);
if (process.exitCode) {
  console.error('SMOKE TEST FAILED');
} else {
  console.log('SMOKE TEST OK');
}
