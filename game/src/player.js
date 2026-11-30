// The delver: one axis-aligned body that walks, jumps, mines and builds. Gravity is stored as a
// sign — +1 pulls down, -1 pulls up — so the signature move costs a single multiply: a jump always
// pushes away from the pull and a fall always travels along it. Falling out of the hollow spends a
// life; twelve sunstones end the run.
import {
  AIR_CONTROL, BLOCK_BY_ID, BLOCK_BY_KEY, FLIP_COOLDOWN, GRAVITY, HOTBAR, JUMP_SPEED, MOVE_SPEED,
  PLAYER, START_LIVES, SUNSTONE_GOAL, TERMINAL_SPEED, VOID_HIGH, VOID_LOW,
} from './config.js';

const HALF = PLAYER.half;
const BODY = PLAYER.height;
const RAISE = 1.02; // height of the one-block ledge a walking delver can hop

/** A fresh body standing on Loamfall with nothing yet in its bag. */
function blankBody(world) {
  const feet = world.spawnGround;
  return {
    x: feet.x,
    y: feet.y,
    z: feet.z,
    vx: 0,
    vy: 0,
    vz: 0,
    gravity: 1,
    grounded: false,
    facing: 0,
    moving: false,
    lives: START_LIVES,
    sunstones: 0,
    inventory: {},
    selected: 0,
    invulnerable: 0,
    flipCooldown: 0,
    respawning: 0,
    isle: 'ground',
    stepTimer: 0,
    walkTime: 0,
    fallSpeed: 0,
    peakY: feet.y,
  };
}

export function createPlayer(world, hooks = {}) {
  const player = blankBody(world);

  /** True when a body with its feet at (x, y, z) would intersect any solid cell. */
  function collides(x, y, z) {
    const x0 = Math.floor(x - HALF + 1e-4);
    const x1 = Math.floor(x + HALF - 1e-4);
    const y0 = Math.floor(y + 1e-4);
    const y1 = Math.floor(y + BODY - 1e-4);
    const z0 = Math.floor(z - HALF + 1e-4);
    const z1 = Math.floor(z + HALF - 1e-4);
    for (let bx = x0; bx <= x1; bx += 1) {
      for (let by = y0; by <= y1; by += 1) {
        for (let bz = z0; bz <= z1; bz += 1) {
          if (world.isSolid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /** Is a surface just behind the body's feet, on the side gravity pulls toward? */
  function floorWithinReach() {
    return collides(player.x, player.y - player.gravity * 0.07, player.z);
  }

  /** Fraction (0..1) of a vertical move that fits before the body meets a block. */
  function fitVertical(from, delta) {
    if (!collides(player.x, from + delta, player.z)) return 1;
    let free = 0;
    let stuck = 1;
    for (let probe = 0; probe < 12; probe += 1) {
      const mid = (free + stuck) / 2;
      if (collides(player.x, from + delta * mid, player.z)) stuck = mid;
      else free = mid;
    }
    return free;
  }

  /** Which island the body's height puts it on, for the HUD only. */
  function refreshIsle() {
    player.isle = player.y > 21 ? 'sky' : 'ground';
  }

  /** Stand the body back on Loamfall, gravity down, briefly untouchable. */
  function respawn() {
    player.x = world.spawnGround.x;
    player.y = world.spawnGround.y;
    player.z = world.spawnGround.z;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.gravity = 1;
    player.invulnerable = 1.4;
    player.respawning = 0.35;
    player.isle = 'ground';
    player.grounded = false;
    player.peakY = player.y;
    hooks.onRespawn?.();
  }

  /** Spend one life; at zero the run is over, otherwise wake up on Loamfall. */
  function loseLife(reason) {
    if (player.invulnerable > 0 || player.respawning > 0) return;
    player.lives -= 1;
    hooks.onHurt?.(reason, player.lives);
    if (player.lives <= 0) {
      player.lives = 0;
      hooks.onLost?.(reason);
      return;
    }
    respawn();
  }

  /** Turn the pull over where the body stands, plus a small shove so the change is felt at once. */
  function flip() {
    if (player.flipCooldown > 0) return false;
    player.gravity *= -1;
    player.vy = -player.gravity * 2.2;
    player.grounded = false;
    player.flipCooldown = FLIP_COOLDOWN;
    player.peakY = player.y;
    player.fallSpeed = 0;
    hooks.onFlip?.(player.gravity);
    return true;
  }

  function stow(key) {
    player.inventory[key] = Math.min(99, (player.inventory[key] ?? 0) + 1);
  }

  /** Break the block the crosshair found: a seam pays a sunstone, anything else fills the bag. */
  function mine(hit) {
    if (!hit) return null;
    const data = BLOCK_BY_ID.get(world.get(hit.x, hit.y, hit.z));
    if (!data || !data.solid) return null;
    world.set(hit.x, hit.y, hit.z, 0);
    hooks.onWorldEdit?.();
    if (data.gem === 'sunstone') {
      player.sunstones += 1;
      hooks.onGem?.(hit, player.sunstones);
      if (player.sunstones >= SUNSTONE_GOAL) hooks.onWin?.();
    } else {
      stow(data.key);
      hooks.onDig?.(hit, data);
    }
    return data;
  }

  /** Set the selected block against the face that was hit, never inside the body. */
  function place(hit) {
    if (!hit) return false;
    const key = HOTBAR[player.selected];
    const data = BLOCK_BY_KEY.get(key);
    if (!data) return false;
    if ((player.inventory[key] ?? 0) <= 0) {
      hooks.onEmpty?.(data);
      return false;
    }
    const x = hit.x + hit.normal[0];
    const y = hit.y + hit.normal[1];
    const z = hit.z + hit.normal[2];
    if (world.isSolid(x, y, z)) return false;
    world.set(x, y, z, data.id);
    if (collides(player.x, player.y, player.z)) {
      world.set(x, y, z, 0); // refuse a placement that would trap the delver
      return false;
    }
    player.inventory[key] -= 1;
    if (player.inventory[key] <= 0) delete player.inventory[key];
    hooks.onWorldEdit?.();
    hooks.onPlace?.(x, y, z, data);
    return true;
  }

  function step(dt, controls) {
    player.flipCooldown = Math.max(0, player.flipCooldown - dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    player.respawning = Math.max(0, player.respawning - dt);

    // Held keys become a direction in camera space.
    const yaw = controls.yaw ?? 0;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    let ix = controls.move?.x ?? 0;
    let iz = controls.move?.z ?? 0;
    const diagonal = Math.hypot(ix, iz);
    if (diagonal > 1) {
      ix /= diagonal;
      iz /= diagonal;
    }
    const desiredX = (fwdX * iz + -fwdZ * ix) * MOVE_SPEED;
    const desiredZ = (fwdZ * iz + fwdX * ix) * MOVE_SPEED;
    const grip = player.grounded ? 16 : 16 * AIR_CONTROL;
    const blend = Math.min(1, grip * dt);
    player.vx += (desiredX - player.vx) * blend;
    player.vz += (desiredZ - player.vz) * blend;
    const pace = Math.hypot(player.vx, player.vz);
    player.moving = pace > 0.6 && player.grounded;
    if (pace > 0.35) player.facing = Math.atan2(player.vx, player.vz);

    if (controls.jump && player.grounded) {
      player.vy = JUMP_SPEED * player.gravity; // away from whichever way is down
      player.grounded = false;
      hooks.onJump?.();
    }

    player.vy -= GRAVITY * player.gravity * dt;
    player.vy = Math.max(-TERMINAL_SPEED, Math.min(TERMINAL_SPEED, player.vy));

    // Horizontal travel, each axis willing to hop a one-block ledge when the feet are planted.
    const moveX = player.vx * dt;
    if (!collides(player.x + moveX, player.y, player.z)) {
      player.x += moveX;
    } else if (player.grounded && moveX !== 0 && !collides(player.x + moveX, player.y + RAISE, player.z)) {
      player.y += RAISE;
      player.x += moveX;
    } else {
      player.vx = 0;
    }
    const moveZ = player.vz * dt;
    if (!collides(player.x, player.y, player.z + moveZ)) {
      player.z += moveZ;
    } else if (player.grounded && moveZ !== 0 && !collides(player.x, player.y + RAISE, player.z + moveZ)) {
      player.y += RAISE;
      player.z += moveZ;
    } else {
      player.vz = 0;
    }

    // Vertical travel is swept to the first contact instead of being stepped through it.
    const fall = player.vy * dt;
    const wasAirborne = !player.grounded;
    const incoming = player.vy;
    if (fall !== 0) {
      const fit = fitVertical(player.y, fall);
      player.y += fall * fit;
      if (fit < 1) {
        const landed = Math.sign(fall) === -player.gravity;
        player.vy = 0;
        player.grounded = landed;
        if (landed && wasAirborne) hooks.onLand?.(Math.abs(incoming));
      } else {
        player.grounded = false;
      }
    }

    if (!player.grounded && floorWithinReach() && player.vy * player.gravity >= 0) {
      player.grounded = true;
      player.vy = 0;
    }
    if (player.grounded && player.vy * player.gravity > 0) player.vy = 0;

    // Footsteps and the walk-bob clock.
    if (player.moving) {
      player.walkTime += dt * Math.min(1.8, 0.5 + pace / MOVE_SPEED);
      player.stepTimer -= dt;
      if (player.stepTimer <= 0) {
        player.stepTimer = 0.34;
        hooks.onStep?.();
      }
    } else {
      player.stepTimer = 0;
    }

    refreshIsle();

    // The hollow: under Loamfall or above the Reach is a fall into nothing. The breathing room is
    // set after the loss, so one fall can never be charged twice in a frame.
    if (!player.respawning && (player.y < VOID_LOW || player.y > VOID_HIGH)) {
      loseLife(player.y < VOID_LOW ? 'fell into the underdark' : 'drifted past the high veil');
      player.respawning = 0.5;
    }
  }

  /** Back to the start of a run: three lives, an empty bag, gravity down, standing on Loamfall. */
  function restart() {
    player.lives = START_LIVES;
    player.sunstones = 0;
    player.inventory = {};
    player.selected = 0;
    player.gravity = 1;
    player.invulnerable = 0;
    player.respawning = 0;
    player.flipCooldown = 0;
    respawn();
  }

  return {
    player,
    step,
    flip,
    mine,
    place,
    restart,
    loseLife,
    collides,
    select(index) {
      player.selected = index;
    },
  };
}
