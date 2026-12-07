// Keyboard and mouse input. Held keys steer the controlled player; one-shot
// presses (pass, shoot, confirm, pause) are queued as flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// The mouse steers too: hold the left button to run toward the pointer, click to
// pass toward it, right-click to shoot toward it.
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const PASS = new Set(['Space', 'KeyJ']);
const SHOOT = new Set(['KeyK', 'KeyX']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let passPressed = false;
  let shootPressed = false;
  let pointerX = NaN;
  let pointerY = NaN;
  let pointerHeld = false;
  let pointerDownAt = 0;
  let pointerDownX = 0;
  let pointerDownY = 0;

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code) || DOWN.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code)) {
      keys.add(event.code);
      event.preventDefault();
    } else if (PASS.has(event.code)) {
      if (!event.repeat) {
        passPressed = true;
        // Space is also "confirm": it kicks off from the title screen.
        actions |= ACTION_CONFIRM;
      }
      event.preventDefault();
    } else if (SHOOT.has(event.code)) {
      if (!event.repeat) shootPressed = true;
      event.preventDefault();
    } else if (SPRINT.has(event.code)) {
      keys.add(event.code);
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    keys.clear();
    pointerHeld = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    const point = canvasPoint(event);
    pointerX = point.x;
    pointerY = point.y;
    if (event.button === 2) {
      shootPressed = true;
      return;
    }
    pointerHeld = true;
    pointerDownAt = performance.now();
    pointerDownX = point.x;
    pointerDownY = point.y;
    // A click is also "confirm": it starts the match from the title screen.
    actions |= ACTION_CONFIRM;
  });
  canvas.addEventListener('pointermove', (event) => {
    const point = canvasPoint(event);
    pointerX = point.x;
    pointerY = point.y;
  });
  canvas.addEventListener('pointerup', (event) => {
    const point = canvasPoint(event);
    pointerX = point.x;
    pointerY = point.y;
    if (event.button !== 0) return;
    pointerHeld = false;
    // A quick tap (not a hold-and-drag) is a pass toward the pointer.
    const moved = Math.hypot(point.x - pointerDownX, point.y - pointerDownY);
    if (performance.now() - pointerDownAt < 260 && moved < 14) passPressed = true;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function direction() {
    let x = 0;
    let y = 0;
    for (const code of keys) {
      if (LEFT.has(code)) x -= 1;
      else if (RIGHT.has(code)) x += 1;
      else if (UP.has(code)) y -= 1;
      else if (DOWN.has(code)) y += 1;
    }
    if (x === 0 && y === 0 && pointerHeld && Number.isFinite(pointerX)) {
      // No keys: steer toward the pointer while it is held.
      return { mx: pointerX, my: pointerY, pointer: true };
    }
    return { mx: x, my: y, pointer: false };
  }

  return {
    /**
     * The movement for this frame: keyboard axes, or the pointer position when the
     * mouse is steering. Pass and shoot are one-shot flags, consumed here.
     */
    read(playerX, playerY) {
      const dir = direction();
      let mx = dir.mx;
      let my = dir.my;
      if (dir.pointer) {
        const dx = dir.mx - playerX;
        const dy = dir.my - playerY;
        const d = Math.hypot(dx, dy);
        if (d > 12) {
          mx = dx / d;
          my = dy / d;
        } else {
          mx = 0;
          my = 0;
        }
      } else {
        const length = Math.hypot(mx, my);
        if (length > 0) {
          mx /= length;
          my /= length;
        }
      }
      const out = {
        mx,
        my,
        sprint: [...keys].some((code) => SPRINT.has(code)),
        pass: passPressed,
        shoot: shootPressed,
        aimX: pointerX,
        aimY: pointerY,
      };
      passPressed = false;
      shootPressed = false;
      return out;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** A click anywhere (mouse or touch) counts as confirm on the title screen. */
    confirmOnClick() {
      actions |= ACTION_CONFIRM;
    },
  };
}
