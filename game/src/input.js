// Keyboard and pointer input. Held movement keys produce a thrust vector;
// one-shot presses (scan, dock, chart, confirm, restart, station keys) are
// queued as action flags and taken once by the game loop.

export const ACTION_SCAN = 1;
export const ACTION_DOCK = 2;
export const ACTION_CHART = 4;
export const ACTION_CONFIRM = 8;
export const ACTION_RESTART = 16;
export const ACTION_CANCEL = 32;

const UP = new Set(["ArrowUp", "KeyW"]);
const DOWN = new Set(["ArrowDown", "KeyS"]);
const LEFT = new Set(["ArrowLeft", "KeyA"]);
const RIGHT = new Set(["ArrowRight", "KeyD"]);
const DIGITS = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5 };

export function createInput(canvas) {
  const held = { up: false, down: false, left: false, right: false, brake: false };
  let actions = 0;
  let digitPresses = [];
  let clicks = [];

  window.addEventListener("keydown", (event) => {
    let handled = true;
    if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (event.code === "KeyX") held.brake = true;
    else if (!event.repeat && event.code === "Space") actions |= ACTION_SCAN;
    else if (!event.repeat && event.code === "KeyE") actions |= ACTION_DOCK;
    else if (!event.repeat && (event.code === "Tab" || event.code === "KeyM")) actions |= ACTION_CHART;
    else if (!event.repeat && event.code === "Enter") actions |= ACTION_CONFIRM;
    else if (!event.repeat && event.code === "KeyR") actions |= ACTION_RESTART;
    else if (!event.repeat && event.code === "Escape") actions |= ACTION_CANCEL;
    else if (!event.repeat && DIGITS[event.code]) digitPresses.push(DIGITS[event.code]);
    else handled = false;
    if (handled) event.preventDefault();
  });

  window.addEventListener("keyup", (event) => {
    if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (event.code === "KeyX") held.brake = false;
  });

  window.addEventListener("blur", () => {
    held.up = held.down = held.left = held.right = held.brake = false;
  });

  canvas.addEventListener("pointerdown", (event) => {
    clicks.push({ x: event.clientX, y: event.clientY });
    actions |= ACTION_SCAN;
  });

  return {
    // Current thrust direction from held keys, normalised to magnitude <= 1.
    thrustVector() {
      let x = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      let y = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      return { x, y };
    },
    braking() { return held.brake; },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    takeDigits() {
      const taken = digitPresses;
      digitPresses = [];
      return taken;
    },
    takeClicks() {
      const taken = clicks;
      clicks = [];
      return taken;
    },
  };
}
