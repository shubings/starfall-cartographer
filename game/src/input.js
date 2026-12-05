// Keyboard, pointer, and touch input. Held movement keys (or a dragged
// virtual joystick) produce a thrust vector; one-shot presses (scan, dock,
// chart, confirm, restart, station keys) are queued as action flags and
// taken once by the game loop. The touch controls only appear after the
// first touch, so keyboard-and-mouse play (and staged screenshots) stay
// clean.

// Touch layout, shared with ui.js so the drawn buttons are the hit areas.
// Coordinates are computed from the canvas size at draw/hit time.
export function touchButtons(viewW, viewH) {
  const right = viewW - 332 - 24; // keep clear of the discovery-log panel
  return [
    { id: "scan", label: "SCAN", x: right - 56, y: viewH - 92, r: 52, action: ACTION_SCAN },
    { id: "dock", label: "DOCK", x: right - 172, y: viewH - 66, r: 38, action: ACTION_DOCK },
    { id: "chart", label: "CHART", x: right - 172, y: viewH - 156, r: 38, action: ACTION_CHART },
  ];
}

export function joystickBase(viewW, viewH) {
  return { x: 118, y: viewH - 118, r: 62 };
}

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
  let touchSeen = false;
  let joyPointerId = null;
  let joyVector = { x: 0, y: 0 };
  let joyKnob = { x: 0, y: 0 };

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
    if (event.pointerType === "touch") {
      touchSeen = true;
      const base = joystickBase(canvas.width, canvas.height);
      const nearJoy = Math.hypot(event.clientX - base.x, event.clientY - base.y) <= base.r + 36;
      if (nearJoy && joyPointerId === null) {
        joyPointerId = event.pointerId;
        updateJoystick(event);
        event.preventDefault();
        return;
      }
      for (const btn of touchButtons(canvas.width, canvas.height)) {
        if (Math.hypot(event.clientX - btn.x, event.clientY - btn.y) <= btn.r) {
          actions |= btn.action;
          event.preventDefault();
          return;
        }
      }
      clicks.push({ x: event.clientX, y: event.clientY });
      return;
    }
    clicks.push({ x: event.clientX, y: event.clientY });
    actions |= ACTION_SCAN;
  });

  function updateJoystick(event) {
    const base = joystickBase(canvas.width, canvas.height);
    let dx = event.clientX - base.x;
    let dy = event.clientY - base.y;
    const m = Math.hypot(dx, dy);
    const max = base.r;
    if (m > max) { dx = (dx / m) * max; dy = (dy / m) * max; }
    joyKnob = { x: dx, y: dy };
    const dead = 8;
    joyVector = m <= dead ? { x: 0, y: 0 } : { x: dx / max, y: dy / max };
  }

  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerId === joyPointerId) updateJoystick(event);
  });

  function endJoystick(event) {
    if (event.pointerId === joyPointerId) {
      joyPointerId = null;
      joyVector = { x: 0, y: 0 };
      joyKnob = { x: 0, y: 0 };
    }
  }
  canvas.addEventListener("pointerup", endJoystick);
  canvas.addEventListener("pointercancel", endJoystick);

  return {
    // Current thrust direction from held keys or the touch joystick,
    // normalised to magnitude <= 1. Keys win while any are held.
    thrustVector() {
      let x = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      let y = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      if (x === 0 && y === 0) return { ...joyVector };
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      return { x, y };
    },
    touchUsed() { return touchSeen; },
    joystickState() {
      return { active: joyPointerId !== null, knobX: joyKnob.x, knobY: joyKnob.y };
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
