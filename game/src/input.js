// Keyboard and mouse folded into the one object the frame loop reads. Movement is held keys;
// discrete moves (flip, pause, restart, mute, slot picks) are queued so a fast press is never lost
// between frames. Looking around uses pointer lock when the browser grants it and a middle-button
// drag when it does not; clicks and wheel ticks are queued as well, and only the frame that consumes
// them clears them.
export function createInput(canvas) {
  const held = new Set();
  const pending = new Set();

  let yaw = 0.5;
  let pitch = 0.34;
  let dragging = false;
  let locked = false;
  let mineQueued = false;
  let placeQueued = false;
  let mineDown = false;
  let wheelTicks = 0;

  const axis = (positive, negative) => (held.has(positive) ? 1 : 0) - (held.has(negative) ? 1 : 0);

  function requestLock() {
    if (locked) return;
    try {
      // Recent Chrome returns a promise and rejects it where the document cannot take the lock
      // (headless, or a policy); swallowing that keeps the console clean.
      canvas.requestPointerLock?.()?.catch?.(() => {});
    } catch {
      // Pointer lock is a convenience here; dragging still looks around.
    }
  }

  function onKeyDown(event) {
    const code = event.code;
    if (code === 'Space' || code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat) return;
    held.add(code);
    if (/^Digit[1-7]$/.test(code)) {
      pending.add(`slot:${Number(code.slice(5)) - 1}`);
      return;
    }
    const command = {
      KeyG: 'flip',
      Escape: 'pause',
      KeyP: 'pause',
      Enter: 'confirm',
      Space: 'confirm',
      KeyM: 'mute',
      KeyR: 'restart',
    }[code];
    if (command) pending.add(command);
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onMouseMove(event) {
    if (!locked && !dragging) return;
    yaw -= event.movementX * 0.0026;
    pitch = Math.min(1.18, Math.max(-0.2, pitch + event.movementY * 0.0022));
  }

  function onMouseDown(event) {
    if (event.button === 0) {
      mineDown = true;
      // Queue the swing before asking for the lock: a refused lock must not eat the click.
      mineQueued = true;
      requestLock();
    } else if (event.button === 2) {
      placeQueued = true;
    } else if (event.button === 1) {
      dragging = true;
    }
  }

  function onMouseUp(event) {
    if (event.button === 0) mineDown = false;
    if (event.button === 1) dragging = false;
  }

  function onWheel(event) {
    event.preventDefault();
    wheelTicks += Math.sign(event.deltaY);
  }

  const onContextMenu = (event) => event.preventDefault();
  const onLockChange = () => {
    locked = document.pointerLockElement === canvas;
  };
  const onBlur = () => held.clear();

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onLockChange);

  return {
    held,
    move() {
      return {
        x: axis('KeyD', 'KeyA') + axis('ArrowRight', 'ArrowLeft'),
        z: axis('KeyW', 'KeyS') + axis('ArrowUp', 'ArrowDown'),
      };
    },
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
      const actions = new Set(pending);
      pending.clear();
      return actions;
    },
    takeClicks() {
      const clicks = { mine: mineQueued, place: placeQueued };
      mineQueued = false;
      placeQueued = false;
      return clicks;
    },
    get mineHeld() {
      return mineDown;
    },
    takeWheel() {
      const ticks = wheelTicks;
      wheelTicks = 0;
      return ticks;
    },
    get locked() {
      return locked;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('pointerlockchange', onLockChange);
    },
  };
}
