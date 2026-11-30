// The player: an axis-aligned body that walks, jumps, mines and builds, with gravity as a signed
// number so flipping it is one multiply. Gravity +1 pulls down, -1 pulls up; jumping always pushes
// against gravity. Falling into the hollow below or above costs a life and puts you back on
// Loamfall, and twelve sunstones end the run.
import {
  AIR_CONTROL, FLIP_COOLDOWN, GRAVITY, HOTBAR, ISLANDS, JUMP_SPEED, MOVE_SPEED, PLAYER,
  REACH, START_LIVES, STEP, SUNSTONE_GOAL, TERMINAL_SPEED, VOID_HIGH, VOID_LOW, BLOCK_BY_KEY, BLOCK_BY_ID,
} from './config.js';

const HALF = PLAYER.half;
const HEIGHT = PLAYER.height;

export function createPlayer(world, hooks = {}) {
  const player = {
    x: world.spawnGround.x,
    y: world.spawnGround.y,
    z: world.spawnGround.z,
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
    peakY: world.spawnGround.y,
  };

  /** Is any solid block overlapping the body at (x, y, z)? y is the feet. */
  function collides(x, y, z) {
    const x0 = Math.floor(x - HALF + 1e-4);
    const x1 = Math.floor(x + HALF - 1e-4);
    const y0 = Math.floor(y + 1e-4);
    const y1 = Math.floor(y + HEIGHT - 1e-4);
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

  function groundedProbe() {
    return collides(player.x, player.y - player.gravity * 0.07, player.z);
  }

  /** 0..1 of the way a vertical move can go before it meets a block. */
  function sweepVertical(from, delta) {
    if (!collides(player.x, from + delta, player.z)) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i += 1) {
      const mid = (lo + hi) / 2;
      if (collides(player.x, from + delta * mid, player.z)) hi = mid;
      else lo = mid;
    }
    return lo;
  }

  function refreshIsland() {
    if (player.y > 21) player.isle = 'sky';
    else player.isle = 'ground';
  }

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

  /** Lose one life; at zero the run ends, otherwise come back on Loamfall. */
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

  /** Flip gravity in place: the signature move. */
  function flip() {
    if (player.flipCooldown > 0) return false;
    player.gravity *= -1;
    // A small shove in the new pull direction, so the flip reads at once.
    player.vy = -player.gravity * 2.2;
    player.grounded = false;
    player.flipCooldown = FLIP_COOLDOWN;
    player.peakY = player.y;
    player.fallSpeed = 0;
    hooks.onFlip?.(player.gravity);
    return true;
  }

  function addBlock(key) {
    player.inventory[key] = Math.min(99, (player.inventory[key] ?? 0) + 1);
  }

  /** Break the block the crosshair found. Gems become sunstones; everything else goes in the bag. */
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
      addBlock(data.key);
      hooks.onDig?.(hit, data);
    }
    return data;
  }

  /** Place the selected block against the face the crosshair found, if it would not trap the body. */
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
    // Refuse a placement that would swallow the delver: undo rather than suffocate.
    if (collides(player.x, player.y, player.z)) {
      world.set(x, y, z, 0);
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

    const yaw = controls.yaw ?? 0;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;
    let ix = (controls.move?.x ?? 0);
    let iz = (controls.move?.z ?? 0);
    const mag = Math.hypot(ix, iz);
    if (mag > 1) {
      ix /= mag;
      iz /= mag;
    }
    const wantX = (fwdX * iz + rightX * ix) * MOVE_SPEED;
    const wantZ = (fwdZ * iz + rightZ * ix) * MOVE_SPEED;
    const accel = player.grounded ? 16 : 16 * AIR_CONTROL;
    const blend = Math.min(1, accel * dt);
    player.vx += (wantX - player.vx) * blend;
    player.vz += (wantZ - player.vz) * blend;
    const speed = Math.hypot(player.vx, player.vz);
    player.moving = speed > 0.6 && player.grounded;
    if (speed > 0.35) player.facing = Math.atan2(player.vx, player.vz);

    if (controls.jump && player.grounded) {
      // Jumping pushes against gravity: +y when gravity pulls down, -y when it pulls up.
      player.vy = JUMP_SPEED * player.gravity;
      player.grounded = false;
      hooks.onJump?.();
    }

    player.vy -= GRAVITY * player.gravity * dt;
    player.vy = Math.max(-TERMINAL_SPEED, Math.min(TERMINAL_SPEED, player.vy));

    // Horizontal movement, with a one-block step up when walking into a low ledge.
    const dx = player.vx * dt;
    if (!collides(player.x + dx, player.y, player.z)) {
      player.x += dx;
    } else if (player.grounded && dx !== 0 && !collides(player.x + dx, player.y + 1.02, player.z)) {
      player.y += 1.02;
      player.x += dx;
    } else {
      player.vx = 0;
    }
    const dz = player.vz * dt;
    if (!collides(player.x, player.y, player.z + dz)) {
      player.z += dz;
    } else if (player.grounded && dz !== 0 && !collides(player.x, player.y + 1.02, player.z + dz)) {
      player.y += 1.02;
      player.z += dz;
    } else {
      player.vz = 0;
    }

    // Vertical movement: sweep the body to contact rather than stepping past it, then land.
    const dy = player.vy * dt;
    const wasAirborne = !player.grounded;
    const fallBefore = player.vy;
    if (dy !== 0) {
      const amount = sweepVertical(player.y, dy);
      player.y += dy * amount;
      if (amount < 1) {
        // Moving with gravity (+y when it pulls up, -y when it pulls down) is a landing.
        const landing = Math.sign(dy) === -player.gravity;
        player.vy = 0;
        player.grounded = landing;
        if (landing && wasAirborne) hooks.onLand?.(Math.abs(fallBefore));
      } else {
        player.grounded = false;
      }
    }

    if (!player.grounded && groundedProbe() && player.vy * player.gravity >= 0) {
      player.grounded = true;
      player.vy = 0;
    }
    if (player.grounded && player.vy * player.gravity > 0) player.vy = 0;

    // Footsteps and the run bob.
    if (player.moving) {
      player.walkTime += dt * Math.min(1.8, 0.5 + speed / MOVE_SPEED);
      player.stepTimer -= dt;
      if (player.stepTimer <= 0) {
        player.stepTimer = 0.34;
        hooks.onStep?.();
      }
    } else {
      player.stepTimer = 0;
    }

    refreshIsland();

    // The hollow: past the bottom of Loamfall or the top of the Reach, a fall into nothing.
    // The flag is set after the loss so the same guard cannot swallow the life it just took.
    if (!player.respawning && (player.y < VOID_LOW || player.y > VOID_HIGH)) {
      loseLife(player.y < VOID_LOW ? 'fell into the underdark' : 'drifted past the high veil');
      player.respawning = 0.5;
      return;
    }
    void ISLANDS;
    void STEP;
  }

  /** Put the run back to its start: three lives, no sunstones, the ground island, gravity down. */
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

  return { player, step, flip, mine, place, restart, loseLife, collides, select: (index) => { player.selected = index; } };
}
