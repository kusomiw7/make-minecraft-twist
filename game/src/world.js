// The world is two floating islands carved into one sparse voxel map. Only non-air cells are kept,
// keyed by a single packed integer, so a Map lookup stays cheap even while the mesher walks many
// thousands of cubes.
//
// Loamfall, below: turf over claystone, a slate heart, chalk strata, and a rim dropping into a
// tapered keel. Halcyon Reach, above: the same shape inverted, its flat face looking down at the
// hollow, its rock piling up into a crown, stalactites dripping off the belly.
//
// Both islands grow from one seed, so ?seed=N always produces the same pair.
import { BLOCK_BY_ID, GEM_BLOCK, ISLANDS } from './config.js';

const SPAN = 512; // cells per axis in the packed key
const PIVOT = 64; // keeps y from -16 to 70 (and the islands' x/z) positive in the key

/** Pack a world cell into one integer. */
export function keyOf(x, y, z) {
  return ((x + PIVOT) * SPAN + (y + PIVOT)) * SPAN + (z + PIVOT);
}

/** The [x, y, z] a packed key stands for; the mesher decodes every cell with this. */
export function unpackKey(key) {
  const z = (key % SPAN) - PIVOT;
  const y = (Math.floor(key / SPAN) % SPAN) - PIVOT;
  const x = Math.floor(key / (SPAN * SPAN)) - PIVOT;
  return [x, y, z];
}

/** mulberry32: 32 bits of state, deterministic, plenty for level building. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A cheap integer hash in [0, 1) for per-cell choices: strata, moss, crystals, blossoms. */
export function hash2(x, z, salt) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smoothed value noise in [-1, 1] over an integer lattice. */
export function noise2(x, z, salt = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const nw = hash2(ix, iz, salt);
  const ne = hash2(ix + 1, iz, salt);
  const sw = hash2(ix, iz + 1, salt);
  const se = hash2(ix + 1, iz + 1, salt);
  const north = nw + (ne - nw) * sx;
  const south = sw + (se - sw) * sx;
  return (north + (south - north) * sz) * 2 - 1;
}

/** Two octaves: broad hills plus a finer ridge. */
export function fbm(x, z, salt = 0) {
  return noise2(x, z, salt) * 0.68 + noise2(x * 2.1 + 5.2, z * 2.1 - 3.7, salt + 11) * 0.32;
}

const between01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const cellKey = (x, z) => `${x},${z}`;

/** Grow both islands from `random` and hand back the map plus the queries the game needs. */
export function createWorld(random) {
  const blocks = new Map();
  const gems = [];
  const salt = Math.floor(random() * 100000);

  /** Read a cell's block id (0 for air). */
  const get = (x, y, z) => blocks.get(keyOf(x, y, z)) ?? 0;
  /** Write a cell; writing 0 erases it, which keeps the map sparse. */
  const set = (x, y, z, id) => {
    if (id === 0) blocks.delete(keyOf(x, y, z));
    else blocks.set(keyOf(x, y, z), id);
  };
  const blockAt = (x, y, z) => BLOCK_BY_ID.get(get(x, y, z));
  const isSolid = (x, y, z) => (BLOCK_BY_ID.get(get(x, y, z))?.solid ?? false);

  // ---- Loamfall: a turf plateau with slow hills and a steep, terraced rim ---------------------
  const ground = ISLANDS.ground;
  const gx = ground.center[0];
  const gz = ground.center[1];
  const turfTop = new Map(); // "x,z" -> y of the turf cell

  for (let x = -ground.radius - 2; x <= ground.radius + 2; x += 1) {
    for (let z = -ground.radius - 2; z <= ground.radius + 2; z += 1) {
      const edge = Math.hypot(x - gx, z - gz) / ground.radius;
      if (edge > 0.9 + noise2(x * 0.26, z * 0.26, salt) * 0.09) continue;
      const rim = between01((edge - 0.64) / 0.28);
      const plateau = ground.top + 1.2
        + fbm(x * 0.062, z * 0.062, salt) * 2.6
        + fbm(x * 0.17, z * 0.17, salt + 9) * 0.9;
      const cliff = Math.pow(rim, 1.9) * (10 + fbm(x * 0.13, z * 0.13, salt + 11) * 4);
      const top = Math.round((plateau - cliff) / 2) * 2;
      const bottom = Math.round(
        top - 4 - (1 - edge) * 7.5 - Math.abs(fbm(x * 0.19, z * 0.19, salt + 3)) * 3,
      );
      turfTop.set(cellKey(x, z), top);

      for (let y = bottom; y <= top; y += 1) {
        const depth = top - y;
        let id = 3;
        if (depth === 0) id = fbm(x * 0.23, z * 0.23, salt + 7) > 0.87 ? 4 : 1;
        else if (depth <= 2) id = 2;
        else if (depth > 5) {
          if (Math.sin(y * 0.82 + fbm(x * 0.09, z * 0.09, salt + 5) * 2.2) > 0.84) id = 4;
          else if (hash2(x, z * 31 + y, salt) > 0.93) id = 2;
        }
        if (depth === 1 && rim > 0.72 && hash2(x + 7, y * 5, z) > 0.6) id = 1;
        set(x, y, z, id);
      }
    }
  }

  // ---- Halcyon Reach: the same recipe, flipped -------------------------------------------------
  const sky = ISLANDS.sky;
  const sx = sky.center[0];
  const sz = sky.center[1];
  const bellyOf = new Map(); // "x,z" -> the lowest (walkable) cell of the Reach

  for (let x = sx - sky.radius - 2; x <= sx + sky.radius + 2; x += 1) {
    for (let z = sz - sky.radius - 2; z <= sz + sky.radius + 2; z += 1) {
      const edge = Math.hypot(x - sx, z - sz) / sky.radius;
      if (edge > 0.9 + noise2(x * 0.3 + 9, z * 0.3 - 4, salt + 21) * 0.06) continue;
      const rim = between01((edge - 0.5) / 0.42);
      const belly = Math.round(
        sky.underside + 0.4 + (1 - edge * edge) * 0.8
        + fbm(x * 0.15, z * 0.15, salt + 13) * 0.9 + Math.pow(rim, 2.2) * 3.2,
      );
      const crown = Math.round(belly + 4 + (1 - edge) * 7 + Math.abs(fbm(x * 0.19, z * 0.19, salt + 17)) * 3);
      bellyOf.set(cellKey(x, z), belly);

      for (let y = belly; y <= crown; y += 1) {
        const depth = y - belly;
        let id = 8;
        if (depth === 0) id = rim > 0.42 && hash2(x * 3, y, z * 7) > 0.45 ? 10 : 6;
        else if (depth <= 2) id = 7;
        else if (depth <= 4) id = 6;
        else if (Math.sin(y * 0.9 + fbm(x * 0.1, z * 0.1, salt + 19) * 2.4) > 0.7) id = 7;
        else if (hash2(x * 13 + y, z, salt + 31) > 0.88) id = 7;
        set(x, y, z, id);
      }

      // A stalactite shortens the ceiling under the belly, so the Reach is not a flat lid.
      if (edge < 0.66 && hash2(x * 5, z * 11, salt + 71) > 0.82) {
        const drop = 1 + Math.floor(hash2(z, x, salt + 73) * 2);
        for (let k = 1; k <= drop; k += 1) set(x, belly - k, z, 6);
        bellyOf.set(cellKey(x, z), belly - drop);
      }
    }
  }

  // ---- Set dressing: outcrops, pillars, a worn pit, spires and keel stones --------------------

  for (let i = 0; i < 7; i += 1) {
    const turn = hash2(i, 1, 91) * Math.PI * 2;
    const out = (0.2 + hash2(i, 2, 93) * 0.5) * ground.radius;
    const x = Math.round(gx + Math.cos(turn) * out);
    const z = Math.round(gz + Math.sin(turn) * out);
    const top = turfTop.get(cellKey(x, z));
    if (top === undefined) continue;
    set(x, top + 1, z, 3);
    set(x + 1, top + 1, z, 4);
    set(x, top + 1, z + 1, 2);
    set(x + 1, top + 1, z + 1, 3);
    if (hash2(i, 5, 99) > 0.5) set(x, top + 2, z, 1);
    if (hash2(i, 6, 101) > 0.4) set(x + 2, top + 1, z, 1);
    if (hash2(i, 7, 103) > 0.55) set(x + 1, top + 2, z + 1, 1);
  }

  for (const [px, pz, height] of [[7, -8, 3], [-9, 7, 2]]) {
    const top = turfTop.get(cellKey(px, pz));
    if (top === undefined) continue;
    for (let dy = 1; dy <= height; dy += 1) set(px, top + dy, pz, dy === height ? 3 : 4);
  }

  const pitX = 4;
  const pitZ = 3;
  const pitTop = turfTop.get(cellKey(pitX, pitZ));
  if (pitTop !== undefined) {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        if (Math.abs(dx) + Math.abs(dz) > 1) continue;
        set(pitX + dx, pitTop, pitZ + dz, 0);
        set(pitX + dx, pitTop - 1, pitZ + dz, 3);
      }
    }
  }

  // Moonrock spires rising off the Reach's crown.
  for (let i = 0; i < 9; i += 1) {
    const turn = hash2(i, 11, 107) * Math.PI * 2;
    const out = (0.1 + hash2(i, 12, 109) * 0.55) * sky.radius;
    const x = Math.round(sx + Math.cos(turn) * out);
    const z = Math.round(sz + Math.sin(turn) * out);
    let summit = null;
    for (let y = 58; y >= sky.underside; y -= 1) {
      if (isSolid(x, y, z)) {
        summit = y;
        break;
      }
    }
    if (summit === null) continue;
    const high = 1 + Math.floor(hash2(i, 13, 111) * 4);
    for (let dy = 1; dy <= high; dy += 1) set(x, summit + dy, z, dy === high ? 7 : 8);
  }

  // Keel stones hanging under Loamfall.
  for (let i = 0; i < 10; i += 1) {
    const turn = hash2(i, 21, 113) * Math.PI * 2;
    const out = hash2(i, 22, 115) * ground.radius * 0.55;
    const x = Math.round(gx + Math.cos(turn) * out);
    const z = Math.round(gz + Math.sin(turn) * out);
    let keel = null;
    for (let y = 16; y >= -20; y -= 1) {
      if (isSolid(x, y, z)) {
        keel = y;
        break;
      }
    }
    if (keel === null) continue;
    const drop = 1 + Math.floor(hash2(i, 23, 117) * 3);
    for (let dy = 1; dy <= drop; dy += 1) set(x, keel - dy, z, dy === drop ? 3 : 2);
  }

  // ---- Sunstone seams -------------------------------------------------------------------------
  // Eight per island, spread over the walkable face. Loamfall's sit one cell under the turf and the
  // Reach's are the ceiling itself, so either set means digging through rock to reach it.
  function seedSeams(isle, count, floorOf) {
    const meta = ISLANDS[isle];
    const used = new Set();
    let taken = 0;
    let attempts = 0;
    while (taken < count && attempts < 4000) {
      attempts += 1;
      const turn = random() * Math.PI * 2;
      const out = meta.radius * (0.22 + random() * 0.5);
      const x = Math.round(meta.center[0] + Math.cos(turn) * out);
      const z = Math.round(meta.center[1] + Math.sin(turn) * out);
      const spot = cellKey(x, z);
      if (used.has(spot)) continue;
      const y = floorOf(spot);
      if (y === null || y === undefined) continue;
      used.add(spot);
      set(x, y, z, GEM_BLOCK[isle]);
      gems.push({ x, y, z, island: isle, kind: GEM_BLOCK[isle] });
      taken += 1;
    }
  }

  seedSeams('ground', ISLANDS.ground.gems, (spot) => {
    const top = turfTop.get(spot);
    return top === undefined ? null : top - 1;
  });
  seedSeams('sky', ISLANDS.sky.gems, (spot) => bellyOf.get(spot) ?? null);

  // ---- Queries used by the player, camera and crosshair ---------------------------------------

  /** Highest solid cell in a column, or null when the column is empty. */
  function surfaceAt(x, z) {
    for (let y = 60; y >= -16; y -= 1) if (isSolid(x, y, z)) return y;
    return null;
  }

  /** Feet height of the first standable spot on Loamfall (the best turf below the Reach). */
  function groundHeight(x, z) {
    for (let y = 20; y >= -16; y -= 1) if (isSolid(x, y, z)) return y + 1;
    return null;
  }

  /** Lowest solid cell of the Reach in a column: its walkable ceiling, or null. */
  function ceilingAt(x, z) {
    for (let y = 21; y <= 60; y += 1) if (isSolid(x, y, z)) return y;
    return null;
  }

  /**
   * Amanatides-Woo voxel walk from `origin` along `dir`, at most `maxDist`. Returns the first solid
   * cell, the face it was entered through and how far the ray travelled; null if it only finds sky.
   * The crosshair and the camera's line-of-sight pull-in both use this.
   */
  function raycast(origin, dir, maxDist) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const sxStep = dir.x > 0 ? 1 : -1;
    const syStep = dir.y > 0 ? 1 : -1;
    const szStep = dir.z > 0 ? 1 : -1;
    const sxDelta = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
    const syDelta = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
    const szDelta = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
    // Distance from the origin to the first cell wall along one axis.
    const toWall = (cell, step, start, delta) => {
      if (delta === Infinity) return Infinity;
      const wall = cell + (step > 0 ? 1 : 0);
      return (wall - start) * (step > 0 ? 1 : -1) * delta;
    };
    let nextX = toWall(x, sxStep, origin.x, sxDelta);
    let nextY = toWall(y, syStep, origin.y, syDelta);
    let nextZ = toWall(z, szStep, origin.z, szDelta);
    let normal = [0, 0, 0];
    let dist = 0;
    for (let guard = 0; guard < 512 && dist <= maxDist; guard += 1) {
      if (isSolid(x, y, z)) return { x, y, z, normal, dist, blockId: get(x, y, z) };
      if (nextX < nextY && nextX < nextZ) {
        x += sxStep;
        dist = nextX;
        nextX += sxDelta;
        normal = [-sxStep, 0, 0];
      } else if (nextY < nextZ) {
        y += syStep;
        dist = nextY;
        nextY += syDelta;
        normal = [0, -syStep, 0];
      } else {
        z += szStep;
        dist = nextZ;
        nextZ += szDelta;
        normal = [0, 0, -szStep];
      }
    }
    return null;
  }

  return {
    blocks,
    gems,
    get,
    set,
    blockAt,
    isSolid,
    surfaceAt,
    groundHeight,
    ceilingAt,
    raycast,
    spawnGround: { x: gx + 0.5, y: (turfTop.get(cellKey(gx, gz)) ?? 9) + 1.02, z: gz + 0.5 },
    spawnSky: { x: sx + 0.5, y: (bellyOf.get(cellKey(sx, sz)) ?? 34) - 1.02, z: sz + 0.5 },
  };
}
