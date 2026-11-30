// The four screenshot scenes, each a real state of the real game: title over the two islands,
// the delver hanging under Halcyon Reach with gravity reversed, a bridge built outward from
// Loamfall, and the win screen after all twelve sunstones. No image trickery: the same meshes,
// lights, HUD and overlays the player sees are staged here and painted by the normal renderer.
export const SHOT_NAMES = ['title', 'upfall', 'build', 'victory'];

function removeGems(world, count) {
  const taken = world.gems.slice(0, count);
  for (const gem of taken) world.set(gem.x, gem.y, gem.z, 0);
}

function fillBag(player, bag) {
  player.inventory = { ...bag };
}

export function stageShot(name, ctx) {
  const { game, player, world, view, effects, MODE, setMode, updateHud, toast } = ctx;

  if (name === 'title') {
    // A hero stands on Loamfall's rim and looks up at the Reach, the two islands layered
    // under the title card rather than a map view of them.
    const hx = 9;
    const hz = 5;
    const floor = world.groundHeight(hx, hz) ?? world.spawnGround.y;
    player.x = hx + 0.5;
    player.y = floor + 0.02;
    player.z = hz + 0.5;
    player.gravity = 1;
    player.facing = -2.2;
    player.isle = 'ground';
    setMode(MODE.title);
    game.time = 0;
    const free = { pos: { x: 30, y: 17, z: 36 }, target: { x: 2, y: 24, z: -1 } };
    return (dt) => view.draw(player, -2.2, 0.3, dt, free);
  }

  if (name === 'upfall') {
    const x = Math.round(world.spawnSky.x);
    const z = Math.round(world.spawnSky.z);
    const ceiling = world.ceilingAt(x, z) ?? 34;
    // A short ledge mined out of the ceiling: the delver hangs beneath the open seam.
    for (let dx = 1; dx <= 3; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) world.set(x + dx, ceiling, z + dz, 0);
    }
    removeGems(world, 3);
    view.syncWorld(world);
    player.sunstones = 3;
    player.lives = 3;
    player.gravity = -1;
    player.grounded = true;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.respawning = 0;
    player.invulnerable = 0;
    player.x = x + 0.5;
    player.y = ceiling - 1.02;
    player.z = z + 0.5;
    player.facing = 1.9;
    player.isle = 'sky';
    fillBag(player, { fernmoss: 9, claystone: 6, slate: 4, chalk: 3, skystone: 7, cloudclay: 2 });
    setMode(MODE.play);
    updateHud();
    toast('Gravity reversed — falling up', 9000);
    effects.burst(x + 1.5, ceiling, z + 0.5, 0xffb35c, 18, 3.6);
    const free = {
      pos: { x: player.x + 8, y: player.y - 4, z: player.z + 11 },
      target: { x: player.x - 0.5, y: player.y + 1.4, z: player.z },
    };
    return (dt) => view.draw(player, 1.9, 0.2, dt, free);
  }

  if (name === 'build') {
    const baseX = 7;
    const baseZ = 2;
    const ground = world.groundHeight(baseX + 1, baseZ + 1) ?? 10;
    const towerTop = ground + 8;
    // A tower raised in layers: slate footing, claystone body, chalk courses, a skystone crown,
    // with a jutting deck and a glowmoss lamp aimed at the Reach above.
    for (let dy = 1; dy <= 7; dy += 1) {
      const size = dy <= 2 ? 1 : 0;
      for (let dx = -1 - size; dx <= 1 + size; dx += 1) {
        for (let dz = -1 - size; dz <= 1 + size; dz += 1) {
          const edge = Math.abs(dx) === 1 + size || Math.abs(dz) === 1 + size;
          if (dy > 2 && !edge) continue; // hollow upper floors
          world.set(baseX + dx, ground + dy, baseZ + dz, dy % 3 === 0 ? 4 : dy <= 2 ? 3 : 2);
        }
      }
    }
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) world.set(baseX + dx, towerTop, baseZ + dz, 4);
    }
    for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) world.set(baseX + px, towerTop + 1, baseZ + pz, 6);
    // A deck jutting out toward the hollow, and a lamp at its end.
    for (let dz = -5; dz <= -3; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) world.set(baseX + dx, towerTop, baseZ + dz, 2);
    }
    world.set(baseX - 1, towerTop + 1, baseZ - 5, 10);
    world.set(baseX + 1, towerTop + 1, baseZ - 5, 6);
    view.syncWorld(world);
    removeGems(world, 5);
    player.sunstones = 5;
    player.lives = 2;
    player.gravity = 1;
    player.grounded = true;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.x = baseX + 0.5;
    player.y = towerTop + 1.02;
    player.z = baseZ + 0.5;
    player.facing = 2.4;
    fillBag(player, { fernmoss: 12, claystone: 8, slate: 5, chalk: 4, skystone: 2, glowmoss: 1 });
    setMode(MODE.play);
    updateHud();
    toast('Tower raised — 5 sunstones found', 9000);
    effects.burst(baseX + 0.5, towerTop + 2.5, baseZ - 5.5, 0x53cdb9, 14, 2.6);
    const free = {
      pos: { x: player.x + 13, y: player.y + 5, z: player.z + 17 },
      target: { x: player.x - 1, y: player.y + 3, z: player.z },
    };
    return (dt) => view.draw(player, 2.4, 0.2, dt, free);
  }

  // victory: all sixteen seams opened, the win card over the Reach.
  removeGems(world, world.gems.length);
  view.syncWorld(world);
  player.sunstones = 12;
  player.lives = 2;
  player.gravity = -1;
  player.grounded = true;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.x = world.spawnSky.x;
  player.y = (world.ceilingAt(Math.round(world.spawnSky.x), Math.round(world.spawnSky.z)) ?? 34) - 1.02;
  player.z = world.spawnSky.z;
    player.facing = 2.4;
  player.isle = 'sky';
  fillBag(player, { fernmoss: 4, claystone: 2, slate: 9, chalk: 1, skystone: 11, cloudclay: 3 });
  game.time = 226;
  ctx.setMode(MODE.won);
  updateHud();
  const free = { pos: { x: 26, y: 19, z: 30 }, target: { x: 1, y: 27, z: -1 } };
  return (dt) => view.draw(player, 2.4, 0.2, dt, free);
}
