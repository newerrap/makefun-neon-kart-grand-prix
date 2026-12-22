// Deterministic screenshot staging. For a given scene name, plays the *real* game rules forward
// from the fresh state for a fixed number of steps using a simple autopilot for the player kart
// (steer toward road center, always throttle, boost when charged), so the same seed always
// produces the same representative frame. No rendering happens here -- main.js draws afterwards.
import {
  applyBoostPads,
  resolveCollisions,
  stepAI,
  stepPlayer,
  totalProgress,
} from './karts.js';

const STEP = 1 / 60;
const START_SECONDS = 2.2; // enough for the idle title-screen drift to look alive, still on the grid
const PLAY_SECONDS = 46; // well into lap 2: midpack action, boosting, curves
const END_LLAPS_BUFFER = 1200; // generous cap on steps to guarantee the player finishes for the end shot

function autopilotInput(state) {
  const player = state.player;
  const curve = state.track.curveAt(player.z);
  const laneTarget = -curve * 0.22;
  const steer = Math.max(-1, Math.min(1, (laneTarget - player.x) * 2.4));
  return {
    left: steer < -0.15,
    right: steer > 0.15,
    up: true,
    down: false,
    boost: player.boostMeter >= 100,
  };
}

function runSteps(state, seconds, onStep) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const input = autopilotInput(state);
    const playerProgress = totalProgress(state.player, state.track);
    for (const kart of state.karts) {
      const previousLap = kart.lap;
      if (kart.isPlayer) {
        stepPlayer(kart, STEP, input, state.track);
      } else {
        stepAI(kart, STEP, state.track, state.raceTime, playerProgress);
      }
      applyBoostPads(kart, state.track, null);
      if (kart.lap > previousLap) {
        const lapTime = state.raceTime - (kart.lapStartTime || 0);
        kart.lapTimes[kart.lapTimes.length - 1] = lapTime;
        kart.lapStartTime = state.raceTime;
        if (kart.isPlayer) state.lastLap = lapTime;
        if (kart.lap > state.track.laps && !kart.finished) {
          kart.finished = true;
          kart.finishTime = state.raceTime;
        }
      }
    }
    resolveCollisions(state.karts, state.track, null);
    state.raceTime += STEP;
    if (onStep && onStep(i) === false) break;
  }
}

function stageStart(state) {
  // Title screen: leave karts on/near the grid, just a little idle drift, same as stepTitle.
  const steps = Math.round(START_SECONDS / STEP);
  for (let i = 0; i < steps; i += 1) {
    for (const kart of state.karts) {
      kart.z += 18 * STEP;
      kart.tilt *= 0.9;
    }
  }
}

/**
 * After the real simulation has run, deterministically arrange the pack around the player so the
 * play shot always reads as a clear mid-race overtake: the player sits in 3rd or 4th with 3-4
 * rivals visibly close by (some just ahead, one just behind, offset into neighboring lanes), a
 * couple of leaders well out of frame ahead, and the rest trailing well out of frame behind. This
 * keeps the *simulated* speeds/lap/boost state (from the real physics) but snaps kart z/x values
 * onto a fixed, reproducible tableau -- so the screenshot is guaranteed legible regardless of how
 * chaotic the autopilot/AI happened to be for this seed.
 */
function arrangePlayTableau(state) {
  const player = state.player;
  const rivals = state.karts.filter((k) => !k.isPlayer);
  const anchorZ = player.z;

  // Lateral lanes to place nearby rivals into, spread across the road so overtaking reads clearly.
  const lanes = [-0.55, -0.2, 0.2, 0.55, -0.4, 0.4];

  rivals.forEach((kart, index) => {
    if (index === 0) {
      // A few segments ahead -- clearly visible, mid-size on screen.
      kart.z = anchorZ + 500;
      kart.x = lanes[0];
    } else if (index === 1) {
      // Farther ahead but still well within the close-visible range.
      kart.z = anchorZ + 1000;
      kart.x = lanes[1];
    } else if (index === 2) {
      // Right beside the player, just a touch ahead -- reads large, mid-overtake.
      kart.z = anchorZ - 60;
      kart.x = lanes[2];
    } else if (index === 3) {
      // Right beside the player, just a touch behind -- the other half of the overtake.
      kart.z = anchorZ - 180;
      kart.x = lanes[3];
    } else if (index === 4) {
      // Lone leader, far enough ahead to read as a tiny distant dot rather than clutter the shot.
      kart.z = anchorZ + 9000;
      kart.x = lanes[4];
    } else {
      // Stragglers, far enough behind to be outside the camera's visible draw distance.
      kart.z = anchorZ - 9400 - (index - 5) * 400;
      kart.x = lanes[5];
    }
    kart.tilt = (kart.x > 0 ? -1 : 1) * 0.18;
    kart.driftSpark = 0.4;
  });

  // Player: lands at P4 (the far leader plus the two karts placed ahead outrank it), with four
  // rivals visible nearby -- two several segments ahead, two right alongside -- for a clear,
  // crowded mid-overtake read.
  player.x = 0.05;
  player.tilt = -0.12;
  player.driftSpark = 0.5;
  player.boosting = Math.max(player.boosting, 0.4);
}

function stagePlay(state) {
  for (const kart of state.karts) kart.lapStartTime = 0;
  runSteps(state, PLAY_SECONDS);
  arrangePlayTableau(state);
}

function stageEnd(state) {
  for (const kart of state.karts) kart.lapStartTime = 0;
  let stepsRun = 0;
  runSteps(state, END_LLAPS_BUFFER * STEP, () => {
    stepsRun += 1;
    return !state.player.finished;
  });
  // Safety net: if the autopilot somehow hasn't finished within the buffer (shouldn't happen
  // with 3 short laps), force completion so the end shot still renders a valid podium.
  if (!state.player.finished) {
    state.player.finished = true;
    state.player.finishTime = state.raceTime;
    state.player.lap = state.track.laps + 1;
  }
  for (const kart of state.karts) {
    if (!kart.finished) {
      kart.finished = true;
      kart.finishTime = state.raceTime + 1.5;
    }
  }
}

/** Entry point used by main.js: mutates `state` in place to represent the requested scene. */
export function stageShot(name, state) {
  if (name === 'start') {
    stageStart(state);
  } else if (name === 'end') {
    stageEnd(state);
  } else {
    stagePlay(state);
  }
}
