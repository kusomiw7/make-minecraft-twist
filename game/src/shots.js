// The four screenshot scenes. Each one is a real state of the real game — the same meshes, lights,
// HUD and overlays a player sees — arranged here and painted by the ordinary renderer, so a
// screenshot never shows anything the game itself cannot do:
//   title    the delver on Loamfall's rim, both isles layered under the title card
//   upfall   the delver hanging beneath Halcyon Reach with gravity reversed
//   build    a tower and sky deck raised outward from Loamfall into the hollow
//   victory  the win card after the last sunstone comes out of the dark
export const SHOT_NAMES = ['title', 'upfall', 'build', 'victory'];

/** Turn the first `count` seams to air and leave their beacons gone. */
function stripSeams(world, count) {
  for (const gem of world.gems.slice(0, count)) world.set(gem.x, gem.y, gem.z, 0);
}

/** Park the body somewhere with no leftover motion, facing `turn`. */
function stand(player, x, y, z, turn, gravity) {
  player.x = x;
  player.y = y;
  player.z = z;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.gravity = gravity;
  player.grounded = true;
  player.respawning = 0;
  player.invulnerable = 0;
  player.facing = turn;
  player.isle = gravity < 0 ? 'sky' : 'ground';
}

export function stageShot(name, ctx) {
  const { game, player, world, view, effects, MODE, setMode, updateHud, toast } = ctx;

  if (name === 'title') {
    // A hero on Loamfall's rim looking up, so the isles read as two layers under the card rather
    // than as a map view.
    const hx = 9;
    const hz = 5;
    const floor = world.groundHeight(hx, hz) ?? world.spawnGround.y;
    stand(player, hx + 0.5, floor + 0.02, hz + 0.5, -2.2, 1);
    setMode(MODE.title);
    game.time = 0;
    const free = { pos: { x: 30, y: 17, z: 36 }, target: { x: 2, y: 24, z: -1 } };
    return (dt) => view.draw(player, -2.2, 0.3, dt, free);
  }

  if (name === 'upfall') {
    const x = Math.round(world.spawnSky.x);
    const z = Math.round(world.spawnSky.z);
    const ceiling = world.ceilingAt(x, z) ?? 34;
    // Cut a short ledge in the ceiling so the delver hangs under an open, lit seam.
    for (let dx = 1; dx <= 3; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) world.set(x + dx, ceiling, z + dz, 0);
    }
    stripSeams(world, 3);
    view.syncWorld(world);
    player.sunstones = 3;
    player.lives = 3;
    stand(player, x + 0.5, ceiling - 1.02, z + 0.5, 1.9, -1);
    player.inventory = { fernmoss: 9, claystone: 6, slate: 4, chalk: 3, skystone: 7, cloudclay: 2 };
    setMode(MODE.play);
    updateHud();
    toast('Gravity reversed — falling up', 9000);
    effects.burst(x + 1.5, ceiling, z + 0.5, 0xffb35c, 18, 3.6);
    const free = {
      pos: { x: player.x + 14, y: player.y - 9, z: player.z + 19 },
      target: { x: player.x - 0.5, y: player.y + 3.5, z: player.z },
    };
    return (dt) => view.draw(player, 1.9, 0.2, dt, free);
  }

  if (name === 'build') {
    const baseX = 7;
    const baseZ = 2;
    const floor = world.groundHeight(baseX + 1, baseZ + 1) ?? 10;
    const deck = floor + 8;
    // A layered tower — slate footing, claystone body, chalk courses, a skystone crown — plus a
    // deck jutting into the hollow with a glowmoss lamp at its far end.
    for (let dy = 1; dy <= 7; dy += 1) {
      const flare = dy <= 2 ? 1 : 0;
      for (let dx = -1 - flare; dx <= 1 + flare; dx += 1) {
        for (let dz = -1 - flare; dz <= 1 + flare; dz += 1) {
          const onEdge = Math.abs(dx) === 1 + flare || Math.abs(dz) === 1 + flare;
          if (dy > 2 && !onEdge) continue;
          world.set(baseX + dx, floor + dy, baseZ + dz, dy % 3 === 0 ? 4 : dy <= 2 ? 3 : 2);
        }
      }
    }
    for (let dx = -2; dx <= 2; dx += 1) {
      for (let dz = -2; dz <= 2; dz += 1) world.set(baseX + dx, deck, baseZ + dz, 4);
    }
    for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      world.set(baseX + px, deck + 1, baseZ + pz, 6);
    }
    for (let dz = -5; dz <= -3; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) world.set(baseX + dx, deck, baseZ + dz, 2);
    }
    world.set(baseX - 1, deck + 1, baseZ - 5, 10);
    world.set(baseX + 1, deck + 1, baseZ - 5, 6);

    view.syncWorld(world);
    stripSeams(world, 5);
    player.sunstones = 5;
    player.lives = 2;
    stand(player, baseX + 0.5, deck + 1.02, baseZ + 0.5, 2.4, 1);
    player.inventory = { fernmoss: 12, claystone: 8, slate: 5, chalk: 4, skystone: 2, glowmoss: 1 };
    setMode(MODE.play);
    updateHud();
    toast('Tower raised — 5 sunstones found', 9000);
    effects.burst(baseX + 0.5, deck + 2.5, baseZ - 5.5, 0x53cdb9, 14, 2.6);
    const free = {
      pos: { x: player.x + 13, y: player.y + 5, z: player.z + 17 },
      target: { x: player.x - 1, y: player.y + 3, z: player.z },
    };
    return (dt) => view.draw(player, 2.4, 0.2, dt, free);
  }

  // victory: every seam taken and the win card over the Reach.
  stripSeams(world, world.gems.length);
  view.syncWorld(world);
  player.sunstones = 12;
  player.lives = 2;
  const ceiling = world.ceilingAt(Math.round(world.spawnSky.x), Math.round(world.spawnSky.z)) ?? 34;
  stand(player, world.spawnSky.x, ceiling - 1.02, world.spawnSky.z, 2.4, -1);
  player.inventory = { fernmoss: 4, claystone: 2, slate: 9, chalk: 1, skystone: 11, cloudclay: 3 };
  game.time = 226;
  setMode(MODE.won);
  updateHud();
  const free = { pos: { x: 26, y: 19, z: 30 }, target: { x: 1, y: 27, z: -1 } };
  return (dt) => view.draw(player, 2.4, 0.2, dt, free);
}
