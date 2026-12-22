// Keyboard input only: arrow keys / WASD for accelerate+brake+steer, Space/Shift for boost,
// P to pause, M to mute, Enter/click to confirm (start/restart). Held-key state is read every
// frame via controls(); one-shot key presses are queued as actions and drained once per frame
// so a tap can't be read twice or missed between frames.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const HELD_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'Space', 'ShiftLeft', 'ShiftRight',
]);

export function createInput(canvas) {
  const held = new Set();
  let pendingActions = 0;
  let gestureReceived = false;
  const gestureListeners = [];

  function fireGesture() {
    if (gestureReceived) return;
    gestureReceived = true;
    for (const listener of gestureListeners) listener();
  }

  function onKeyDown(event) {
    if (HELD_KEYS.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
    }
    if (event.code === 'Enter' || event.code === 'NumpadEnter') pendingActions |= ACTION_CONFIRM;
    else if (event.code === 'KeyP') pendingActions |= ACTION_PAUSE;
    else if (event.code === 'KeyM') pendingActions |= ACTION_MUTE;
    else if (event.code === 'KeyR') pendingActions |= ACTION_CONFIRM; // restart reuses confirm on end screen
    fireGesture();
  }

  function onKeyUp(event) {
    if (HELD_KEYS.has(event.code)) held.delete(event.code);
  }

  function onPointerDown() {
    pendingActions |= ACTION_CONFIRM;
    fireGesture();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('blur', () => held.clear());

  /** Read the live control state for the player kart: accel/brake 0 or 1, steer -1..1, boost bool. */
  function controls() {
    const up = held.has('ArrowUp') || held.has('KeyW');
    const down = held.has('ArrowDown') || held.has('KeyS');
    const left = held.has('ArrowLeft') || held.has('KeyA');
    const right = held.has('ArrowRight') || held.has('KeyD');
    const boost = held.has('Space') || held.has('ShiftLeft') || held.has('ShiftRight');
    let steer = 0;
    if (left) steer -= 1;
    if (right) steer += 1;
    return { accel: up ? 1 : 0, brake: down ? 1 : 0, steer, boost };
  }

  /** Drain and return one-shot actions queued since the last call. */
  function takeActions() {
    const actions = pendingActions;
    pendingActions = 0;
    return actions;
  }

  /** Register a callback fired once, on the first user gesture (key or pointer), so audio can
   * start only after a real interaction (autoplay policies). */
  function onFirstGesture(listener) {
    if (gestureReceived) listener();
    else gestureListeners.push(listener);
  }

  return { controls, takeActions, onFirstGesture };
}
