# Neon Kart Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/newerrap/makefun-neon-kart-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/newerrap/makefun-neon-kart-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

A pseudo-3D (OutRun-style) arcade kart racer built with plain Canvas 2D — no images, no audio
files, no external libraries. The road, sky, mountains, karts and every HUD element are drawn
from vector shapes and gradients; the engine hum and sound effects are synthesized live with the
Web Audio API.

Race three laps of a sunset/neon circuit against seven rival karts, each with their own name,
color and driving personality. Rivals rubber-band to stay competitive, jostle for position, and
slow down when they clip you. Grab boost pads and bank your boost meter for a burst of speed,
watch your lean and drift sparks through the curves, and chase a new best lap.

## Controls

| Action            | Keys                         |
|-------------------|-------------------------------|
| Steer             | Arrow Left/Right or A / D    |
| Accelerate        | Arrow Up or W                |
| Brake             | Arrow Down or S               |
| Boost (when full) | Space or Shift                |
| Pause / resume    | P                              |
| Mute / unmute     | M                              |
| Start / confirm   | Enter or click/tap the canvas |
| Restart after race| R or Enter                    |

Audio only starts after your first key press or click/tap, in line with browser autoplay policy.

## How to run

```
node serve.ts
```

then open `http://localhost:8080` in a browser. The game boots from `game/index.html`, which
loads the modular source under `game/src/` as ES modules — no build step required.

Useful URL parameters:

- `?seed=N` — deterministic race seed. The track layout is fixed, but the AI's early wander and
  the RNG stream are seeded so behavior is reproducible for a given seed.
- `?shot=start|play|end&seed=1` — renders a single representative frame for the named scene
  (title/grid, mid-race action, or finish/podium) and sets `window.__shotReady = true` once
  painted, for automated screenshotting.

## Features

- **Pseudo-3D segmented road** — classic far-to-near projected trapezoid strips, with curves,
  hills, rumble strips, dashed lane markings and glowing boost-pad stripes.
- **Sunset/neon world** — gradient sky with a scanlined sun, parallax mountain/city silhouettes,
  neon poles and palms lining the track.
- **Detailed kart sprites** — layered body, spoiler, wheels, helmet/driver, headlights, exhaust
  flames while boosting, drift sparks while cornering hard, and a steering lean/tilt animation.
  The player's kart is drawn large at bottom-center; AI karts scale with distance.
- **7 AI rivals** with distinct names and colors, rubber-banding (falling-behind karts get a
  speed nudge, leaders get reined in), collision slowdown, and lane-biased overtaking behavior.
- **Full race structure** — title screen with kart grid and controls, 3-2-1-GO countdown, 3 laps,
  live position (1st–8th by total progress), lap timer and best lap (saved across visits), a
  speedometer with boost meter, a progress minimap, and a finish screen with full standings and
  total time.
- **Off-road and boost pads** — drifting off the road caps your top speed and drags you down;
  boost pads grant a timed speed burst independent of your boost meter.
- **Generated audio** — a WebAudio engine hum that tracks speed and boosting, plus countdown,
  go, boost, lap, finish and collision beeps. Fully mutable, never autoplays before a gesture.
- **Responsive canvas** — devicePixelRatio-aware sizing with a fixed logical viewport scaled and
  letterboxed to fit any window.
- **Deterministic shot scenes** — `?shot=` scenes replay the same simulation rules headlessly
  with a lightweight autopilot so start/play/end screenshots are reproducible per seed.

## Source layout

```
game/
  index.html        canvas + status region, loads src/main.js as a module
  src/
    config.js       tuning constants, palette, physics/AI parameters
    random.js       seeded PRNG (mulberry32) for deterministic races
    track.js        track/segment generation and geometry queries
    karts.js        kart state, player/AI physics, collisions, boost pads
    input.js        keyboard input mapping
    audio.js        WebAudio engine hum + generated beeps
    render.js        all drawing: road projection, sky, karts, HUD, panels
    shots.js        deterministic screenshot-scene staging
    main.js         boot, screen state machine, game loop
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3p9rrtqq&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
