// Keyboard and mouse, folded into one small object the loop reads. Movement is held keys, actions
// (flip, pause, confirm, mute) are queued presses so nothing is missed between frames, and the
// mouse is either pointer-locked or dragged to orbit. Clicks are queued and consumed by the step.
export function createInput(canvas) {
  const held = new Set();
  const queued = new Set();
  let yaw = 0.5;
  let pitch = 0.34;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let mineQueued = false;
  let placeQueued = false;
  let mineHeld = false;
  let wheel = 0;
  let locked = false;

  const axis = (positive, negative) => (held.has(positive) ? 1 : 0) - (held.has(negative) ? 1 : 0);

  function onKeyDown(event) {
    const code = event.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) event.preventDefault();
    if (event.repeat) return;
    held.add(code);
    if (code === 'KeyG') queued.add('flip');
    if (code === 'Escape' || code === 'KeyP') queued.add('pause');
    if (code === 'Enter' || code === 'Space') queued.add('confirm');
    if (code === 'KeyM') queued.add('mute');
    if (code === 'KeyR') queued.add('restart');
    if (/^Digit[1-7]$/.test(code)) queued.add(`slot:${Number(code.slice(5)) - 1}`);
  }
  function onKeyUp(event) {
    held.delete(event.code);
  }
  function onMouseMove(event) {
    if (locked || dragging) {
      yaw -= event.movementX * 0.0026;
      pitch = Math.min(1.18, Math.max(-0.2, pitch + event.movementY * 0.0022));
    }
  }
  function onMouseDown(event) {
    if (event.button === 0) {
      mineHeld = true;
      // Queue the swing before anything can throw: a refused pointer lock (headless, or a
      // browser policy) must never eat the click the player just made.
      mineQueued = true;
      if (!locked) {
        try {
          canvas.requestPointerLock?.();
        } catch {
          // Pointer lock is a convenience; dragging to look still works without it.
        }
      }
    }
    if (event.button === 2) placeQueued = true;
    if (event.button === 1) dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
  }
  function onMouseUp(event) {
    if (event.button === 0) mineHeld = false;
    if (event.button === 1) dragging = false;
  }
  function onWheel(event) {
    event.preventDefault();
    wheel += Math.sign(event.deltaY);
  }
  function onContext(event) {
    event.preventDefault();
  }
  function onLockChange() {
    locked = document.pointerLockElement === canvas;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContext);
  document.addEventListener('pointerlockchange', onLockChange);
  window.addEventListener('blur', () => held.clear());

  return {
    move() {
      return {
        x: axis('KeyD', 'KeyA') + axis('ArrowRight', 'ArrowLeft'),
        z: axis('KeyW', 'KeyS') + axis('ArrowUp', 'ArrowDown'),
      };
    },
    held,
    get yaw() {
      return yaw;
    },
    get pitch() {
      return pitch;
    },
    setLook(nextYaw, nextPitch) {
      yaw = nextYaw;
      pitch = nextPitch;
    },
    jump() {
      return held.has('Space');
    },
    takeActions() {
      const actions = new Set(queued);
      queued.clear();
      return actions;
    },
    takeClicks() {
      const clicks = { mine: mineQueued, place: placeQueued };
      mineQueued = false;
      placeQueued = false;
      return clicks;
    },
    get mineHeld() {
      return mineHeld;
    },
    takeWheel() {
      const value = wheel;
      wheel = 0;
      return value;
    },
    get locked() {
      return locked;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onLockChange);
    },
  };
}
