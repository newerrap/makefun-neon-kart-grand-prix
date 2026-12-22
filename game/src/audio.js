// WebAudio only: no audio files. An engine hum built from a couple of detuned oscillators whose
// pitch tracks speed, plus short generated beeps for countdown/boost/lap/finish/collision.
// Everything starts suspended until the first user gesture (browser autoplay policy), and the
// whole module is a no-op (silently) when WebAudio isn't available at all.

export function createAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) {
    return {
      resume() {},
      setMuted() {},
      isMuted() { return true; },
      updateEngine() {},
      beepCountdown() {},
      beepGo() {},
      beepBoost() {},
      beepLap() {},
      beepFinish() {},
      beepCollision() {},
      beepPad() {},
    };
  }

  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);

  let muted = false;
  function applyMute() {
    master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.05);
  }

  // --- Engine hum: two detuned sawtooth oscillators through a lowpass, gain/pitch follow speed.
  const engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 500;
  const oscA = ctx.createOscillator();
  oscA.type = 'sawtooth';
  oscA.frequency.value = 60;
  const oscB = ctx.createOscillator();
  oscB.type = 'sawtooth';
  oscB.frequency.value = 60.5;
  oscA.connect(engineFilter);
  oscB.connect(engineFilter);
  engineFilter.connect(engineGain);
  engineGain.connect(master);
  let started = false;

  function ensureStarted() {
    if (started) return;
    started = true;
    try {
      oscA.start();
      oscB.start();
    } catch {
      // Already started elsewhere; harmless.
    }
  }

  function resume() {
    ensureStarted();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  /** `speedFrac` 0..1 of max speed, `boosting` bool for a brighter tone while boosting. */
  function updateEngine(speedFrac, boosting, running) {
    const targetGain = running ? 0.07 + speedFrac * 0.11 : 0;
    engineGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);
    const freq = 55 + speedFrac * (boosting ? 230 : 150);
    oscA.frequency.setTargetAtTime(freq, ctx.currentTime, 0.06);
    oscB.frequency.setTargetAtTime(freq * 1.01, ctx.currentTime, 0.06);
    engineFilter.frequency.setTargetAtTime(400 + speedFrac * 1800, ctx.currentTime, 0.1);
  }

  /** A short generated beep/tone, self-contained (its own oscillator + gain envelope). */
  function tone(freq, duration, type, gain, delay) {
    if (muted) return;
    const start = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(gain ?? 0.3, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(g);
    g.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  function setMuted(value) {
    muted = value;
    applyMute();
  }

  return {
    resume,
    setMuted,
    isMuted: () => muted,
    updateEngine,
    beepCountdown: () => tone(440, 0.12, 'square', 0.25),
    beepGo: () => tone(880, 0.28, 'square', 0.32),
    beepBoost: () => tone(660, 0.18, 'sawtooth', 0.28),
    beepLap: () => tone(740, 0.2, 'triangle', 0.25),
    beepFinish: () => {
      tone(523, 0.16, 'square', 0.28, 0);
      tone(659, 0.16, 'square', 0.28, 0.14);
      tone(784, 0.3, 'square', 0.3, 0.28);
    },
    beepCollision: () => tone(120, 0.12, 'sawtooth', 0.3),
    beepPad: () => tone(990, 0.1, 'sine', 0.22),
  };
}
