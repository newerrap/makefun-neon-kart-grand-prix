// Boot, screen-state machine and the live game loop. Reads ?seed=/?shot= from the URL, wires up
// input/audio/track/karts/render, and either runs the real-time loop (requestAnimationFrame with
// a fixed-timestep-ish dt clamp) or, when ?shot= is present, stages one deterministic screenshot
// frame via shots.js and signals window.__shotReady for the harness to capture.
import { createAudio } from './audio.js';
import { BEST_LAP_KEY, COUNTDOWN_SECONDS, MAX_FRAME, STEP } from './config.js';
import { createInput } from './input.js';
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
import {
  createRenderer,
  SCREEN_COUNTDOWN,
  SCREEN_FINISH,
  SCREEN_PAUSED,
  SCREEN_PLAY,
  SCREEN_TITLE,
} from './render.js';
import { stageShot } from './shots.js';
import { createTrack } from './track.js';

function readBestLap() {
  try {
    const raw = window.localStorage.getItem(BEST_LAP_KEY);
    const value = raw === null ? null : Number(raw);
    return value && isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeBestLap(seconds) {
  try {
    window.localStorage.setItem(BEST_LAP_KEY, String(seconds));
  } catch {
    // Storage disabled (private browsing, quota, etc.) -- best lap just won't persist.
  }
}

function setStatus(message) {
  const node = document.getElementById('status');
  if (node) node.textContent = message;
}

function createRaceState(seed) {
  const random = createRandom(seed);
  const track = createTrack();
  const karts = createKarts(random);
  const player = karts.find((k) => k.isPlayer);
  return {
    random,
    track,
    karts,
    player,
    camera: { x: 0, y: 0, z: player.z },
    raceTime: 0,
    bestLap: readBestLap() ?? Infinity,
    lastLap: null,
    countdownSeconds: COUNTDOWN_SECONDS,
    standings: null,
    position: 1,
    lapDisplay: 1,
  };
}

function updateCamera(state) {
  state.camera.z = state.player.z - 260;
  state.camera.x = state.player.x * 0.6;
  state.camera.y = 0;
}

function updatePositions(state) {
  const order = computeStandingsOrder(state.karts, state.track);
  order.forEach((kart, index) => {
    kart.position = index + 1;
  });
  state.position = state.player.position;
  state.lapDisplay = Math.min(state.player.lap, state.track.laps);
}

function buildStandings(state) {
  const order = computeStandingsOrder(state.karts, state.track);
  return order.map((kart, index) => ({
    position: index + 1,
    name: kart.name,
    color: kart.color,
    isPlayer: kart.isPlayer,
    totalTime: kart.finishTime !== null ? kart.finishTime : state.raceTime,
    bestLap: kart.lapTimes.length ? Math.min(...kart.lapTimes) : NaN,
  }));
}

export function boot(canvas, params) {
  const seed = Number(params.get('seed')) || 1;
  const shot = params.get('shot');

  const renderer = createRenderer(canvas);
  const audio = createAudio();
  const input = createInput(canvas);

  let screen = SCREEN_TITLE;
  let state = createRaceState(seed);
  let gestureReceived = false;

  function resetRace() {
    state = createRaceState(seed);
    updateCamera(state);
    updatePositions(state);
  }
  resetRace();

  function startCountdown() {
    screen = SCREEN_COUNTDOWN;
    state.countdownSeconds = COUNTDOWN_SECONDS;
    setStatus('Get ready: 3, 2, 1, go!');
  }

  function finishRace() {
    screen = SCREEN_FINISH;
    state.standings = buildStandings(state);
    const best = state.player.lapTimes.length ? Math.min(...state.player.lapTimes) : null;
    if (best !== null && best < state.bestLap) {
      state.bestLap = best;
      writeBestLap(best);
    }
    audio.beepFinish();
    setStatus(`Race complete. You finished ${state.player.position} of ${state.karts.length}.`);
  }

  function stepRace(dt) {
    state.raceTime += dt;
    const playerProgress = totalProgress(state.player, state.track);
    for (const kart of state.karts) {
      kart.currentLapElapsed = state.raceTime - (kart.lapStartTime || 0);
      const previousLap = kart.lap;
      if (kart.isPlayer) {
        stepPlayer(kart, dt, input.state, state.track);
      } else {
        stepAI(kart, dt, state.track, state.raceTime, playerProgress);
      }
      applyBoostPads(kart, state.track, () => audio.beepPad());
      if (kart.lap > previousLap) {
        const lapTime = state.raceTime - (kart.lapStartTime || 0);
        kart.lapTimes[kart.lapTimes.length - 1] = lapTime;
        kart.lapStartTime = state.raceTime;
        if (kart.isPlayer) {
          state.lastLap = lapTime;
          if (lapTime < state.bestLap) {
            state.bestLap = lapTime;
            writeBestLap(lapTime);
          }
          audio.beepLap();
        }
        if (kart.lap > state.track.laps && !kart.finished) {
          kart.finished = true;
          kart.finishTime = state.raceTime;
        }
      }
    }
    resolveCollisions(state.karts, state.track, (a, b) => {
      if (a.isPlayer || b.isPlayer) audio.beepCollision();
    });
    updateCamera(state);
    updatePositions(state);

    if (input.state.boost && state.player.boosting > 0) audio.beepBoost();
    const speedFrac = state.player.speed / (260 * 1.55);
    audio.updateEngine(Math.min(1, speedFrac), state.player.boosting > 0, true);

    if (state.player.finished) {
      finishRace();
    }
  }

  function stepCountdown(dt) {
    state.countdownSeconds -= dt;
    if (Math.ceil(state.countdownSeconds) !== Math.ceil(state.countdownSeconds + dt) && state.countdownSeconds > 0) {
      audio.beepCountdown();
    }
    if (state.countdownSeconds <= 0) {
      audio.beepGo();
      screen = SCREEN_PLAY;
      for (const kart of state.karts) kart.lapStartTime = 0;
      setStatus('Go! Race underway.');
    }
    updateCamera(state);
  }

  function stepTitle(dt) {
    // Gentle ambient motion behind the title panel: karts idle-drift forward slowly.
    for (const kart of state.karts) {
      kart.z += 18 * dt;
      kart.tilt *= 0.9;
    }
    updateCamera(state);
  }

  function handleGesture() {
    if (gestureReceived) return;
    gestureReceived = true;
    audio.resume();
  }

  function handleConfirm() {
    handleGesture();
    if (screen === SCREEN_TITLE) {
      startCountdown();
    } else if (screen === SCREEN_FINISH) {
      resetRace();
      screen = SCREEN_TITLE;
    }
  }

  canvas.addEventListener('pointerdown', handleConfirm);
  window.addEventListener('keydown', (event) => {
    handleGesture();
    if (event.key === 'Enter') handleConfirm();
    if ((event.key === 'r' || event.key === 'R') && screen === SCREEN_FINISH) {
      resetRace();
      screen = SCREEN_TITLE;
    }
    if (event.key === 'p' || event.key === 'P') {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        setStatus('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        setStatus('Resumed.');
      }
    }
    if (event.key === 'm' || event.key === 'M') {
      audio.setMuted(!audio.isMuted());
    }
  });

  if (shot) {
    stageShot(shot, state, { input, audio });
    updateCamera(state);
    updatePositions(state);
    if (shot === 'start') screen = SCREEN_TITLE;
    else if (shot === 'end') {
      screen = SCREEN_FINISH;
      if (!state.standings) state.standings = buildStandings(state);
    } else {
      screen = SCREEN_PLAY;
    }
    renderer.draw(state, screen);
    renderer.draw(state, screen);
    window.__shotReady = true;
    return;
  }

  let last = performance.now();
  function loop(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    if (dt < 0) dt = 0;

    input.poll();

    if (screen === SCREEN_TITLE) stepTitle(dt);
    else if (screen === SCREEN_COUNTDOWN) stepCountdown(dt);
    else if (screen === SCREEN_PLAY) stepRace(dt);
    // SCREEN_PAUSED / SCREEN_FINISH: no simulation advance.

    renderer.draw(state, screen);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

const canvas = document.getElementById('game');
if (canvas) {
  boot(canvas, new URLSearchParams(window.location.search));
}
