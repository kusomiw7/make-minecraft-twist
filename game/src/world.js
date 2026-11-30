// The world itself: two floating islands carved into one sparse voxel grid. Loamfall is the warm
// island below with a terraced plateau and a pointed keel; Halcyon Reach hangs above it upside
// down, its flat walkable face aimed at the hollow. The map holds only non-air cells, the renderer
// walks it to merge faces, and a grid ray walk finds whatever sits under the crosshair.
import { BLOCK_BY_ID, GEM_BLOCK, ISLANDS } from './config.js';

const SPAN = 512;
const OFFSET = 64;
const keyOf = (x, y, z) => ((x + OFFSET) * SPAN + (y + OFFSET)) * SPAN + (z + OFFSET);

/** mulberry32: a tiny deterministic generator, so one seed always grows the same pair of isles. */
export function createRandom(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A cheap integer hash in [0, 1) for per-cell decisions: strata, moss, crystals, blossoms. */
function hash2(x, z, salt) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

/** Smoothed value noise in [-1, 1] over a lattice. */
function noise2(x, z, salt = 0) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const tx = smooth(x - xi);
  const tz = smooth(z - zi);
  const a = hash2(xi, zi, salt);
  const b = hash2(xi + 1, zi, salt);
  const c = hash2(xi, zi + 1, salt);
  const d = hash2(xi + 1, zi + 1, salt);
  const top = a + (b - a) * tx;
  const bottom = c + (d - c) * tx;
  return (top + (bottom - top) * tz) * 2 - 1;
}

/** Two octaves of value noise: broad hills with a finer ridge on top. */
function fbm(x, z, salt = 0) {
  return noise2(x, z, salt) * 0.68 + noise2(x * 2.1 + 5.2, z * 2.1 - 3.7, salt + 11) * 0.32;
}

/** Grow both islands from one random source and return the world and the helpers the game needs. */
export function createWorld(random) {
  const blocks = new Map();
  const gems = [];
  const salt = Math.floor(random() * 100000);

  const get = (x, y, z) => blocks.get(keyOf(x, y, z)) ?? 0;
  const set = (x, y, z, id) => {
    if (id === 0) blocks.delete(keyOf(x, y, z));
    else blocks.set(keyOf(x, y, z), id);
  };
  const blockAt = (x, y, z) => BLOCK_BY_ID.get(get(x, y, z));
  const isSolid = (x, y, z) => (BLOCK_BY_ID.get(get(x, y, z))?.solid ?? false);

  // ---- Loamfall --------------------------------------------------------------------------
  // A broad turf plateau: an organic outline, slow hills, a terraced rim that falls away into a
  // tapered keel, and strata of claystone, slate and chalk inside it.
  const g = ISLANDS.ground;
  const [gcx, gcz] = g.center;
  const topMap = new Map();
  for (let x = -g.radius - 2; x <= g.radius + 2; x += 1) {
    for (let z = -g.radius - 2; z <= g.radius + 2; z += 1) {
      const d = Math.hypot(x - gcx, z - gcz) / g.radius;
      if (d > 0.9 + noise2(x * 0.26, z * 0.26, salt) * 0.09) continue;
      const rim = Math.min(1, Math.max(0, (d - 0.64) / 0.28));
      const plateau = g.top + 1.2 + fbm(x * 0.062, z * 0.062, salt) * 2.6 + fbm(x * 0.17, z * 0.17, salt + 9) * 0.9;
      const cliff = Math.pow(rim, 1.9) * (10 + fbm(x * 0.13, z * 0.13, salt + 11) * 4);
      const top = Math.round((plateau - cliff) / 2) * 2;
      const bottom = Math.round(top - 4 - (1 - d) * 7.5 - Math.abs(fbm(x * 0.19, z * 0.19, salt + 3)) * 3);
      topMap.set(`${x},${z}`, top);
      for (let y = bottom; y <= top; y += 1) {
        const depth = top - y;
        let id = 3; // slate heart
        if (depth === 0) id = fbm(x * 0.23, z * 0.23, salt + 7) > 0.87 ? 4 : 1; // chalk patches in the turf
        else if (depth <= 2) id = 2; // claystone skin
        else if (depth <= 5) id = 3;
        else if (Math.sin(y * 0.82 + fbm(x * 0.09, z * 0.09, salt + 5) * 2.2) > 0.84) id = 4; // chalk strata
        else if (hash2(x, z * 31 + y, salt) > 0.93) id = 2; // claystone knots
        if (depth === 1 && rim > 0.72 && hash2(x + 7, y * 5, z, salt + 41) > 0.6) id = 1; // moss over the rim
        set(x, y, z, id);
      }
    }
  }

  // ---- Halcyon Reach ---------------------------------------------------------------------
  // Upside down: the walkable ceiling is the low face, the rock piles upward into a crown aimed
  // at the sky, and a scatter of stalactites hangs down into the hollow.
  const s = ISLANDS.sky;
  const [scx, scz] = s.center;
  const bellyMap = new Map();
  for (let x = scx - s.radius - 2; x <= scx + s.radius + 2; x += 1) {
    for (let z = scz - s.radius - 2; z <= scz + s.radius + 2; z += 1) {
      const d = Math.hypot(x - scx, z - scz) / s.radius;
      if (d > 0.9 + noise2(x * 0.3 + 9, z * 0.3 - 4, salt + 21) * 0.06) continue;
      const rim = Math.min(1, Math.max(0, (d - 0.5) / 0.42));
      const belly = Math.round(s.underside + 0.4 + (1 - d * d) * 0.8 + fbm(x * 0.15, z * 0.15, salt + 13) * 0.9 + Math.pow(rim, 2.2) * 3.2);
      const crown = Math.round(belly + 4 + (1 - d) * 7 + Math.abs(fbm(x * 0.19, z * 0.19, salt + 17)) * 3);
      bellyMap.set(`${x},${z}`, belly);
      for (let y = belly; y <= crown; y += 1) {
        const depth = y - belly;
        let id = 8; // moonrock
        if (depth === 0) id = rim > 0.42 && hash2(x * 3, y, z * 7, salt + 61) > 0.45 ? 10 : 6; // skystone face, mossed at the rim
        else if (depth <= 2) id = 7; // cloudclay
        else if (depth <= 4) id = 6;
        else if (Math.sin(y * 0.9 + fbm(x * 0.1, z * 0.1, salt + 19) * 2.4) > 0.7) id = 7; // pale strata
        else if (hash2(x * 13 + y, z, salt + 31) > 0.88) id = 7;
        set(x, y, z, id);
      }
      if (d < 0.66 && hash2(x * 5, z * 11, salt + 71) > 0.82) {
        const drop = 1 + Math.floor(hash2(z, x, salt + 73) * 2);
        for (let k = 1; k <= drop; k += 1) set(x, belly - k, z, 6);
        bellyMap.set(`${x},${z}`, belly - drop);
      }
    }
  }

  // Outcrops, plinths and a worn pit, so the turf is a place to walk rather than a flat plate.
  function dressGround() {
    for (let i = 0; i < 7; i += 1) {
      const angle = hash2(i, 1, 91) * Math.PI * 2;
      const radius = (0.2 + hash2(i, 2, 93) * 0.5) * g.radius;
      const x = Math.round(gcx + Math.cos(angle) * radius);
      const z = Math.round(gcz + Math.sin(angle) * radius);
      const top = topMap.get(`${x},${z}`);
      if (top === undefined) continue;
      set(x, top + 1, z, 3);
      set(x + 1, top + 1, z, 4);
      set(x, top + 1, z + 1, 2);
      set(x + 1, top + 1, z + 1, 3);
      if (hash2(i, 5, 99) > 0.5) set(x, top + 2, z, 1);
      if (hash2(i, 6, 101) > 0.4) set(x + 2, top + 1, z, 1);
      if (hash2(i, 7, 103) > 0.55) set(x + 1, top + 2, z + 1, 1);
    }
    for (const [sx, sz, h] of [[7, -8, 3], [-9, 7, 2]]) {
      const top = topMap.get(`${sx},${sz}`);
      if (top === undefined) continue;
      for (let dy = 1; dy <= h; dy += 1) set(sx, top + dy, sz, dy === h ? 3 : 4);
    }
    const pitX = 4;
    const pitZ = 3;
    const ptop = topMap.get(`${pitX},${pitZ}`);
    if (ptop !== undefined) {
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          if (Math.abs(dx) + Math.abs(dz) > 1) continue;
          set(pitX + dx, ptop, pitZ + dz, 0);
          set(pitX + dx, ptop - 1, pitZ + dz, 3);
        }
      }
    }
  }

  // Moonrock spires above the Reach and hanging keel stones under Loamfall.
  function dressSky() {
    for (let i = 0; i < 9; i += 1) {
      const angle = hash2(i, 11, 107) * Math.PI * 2;
      const radius = (0.1 + hash2(i, 12, 109) * 0.55) * s.radius;
      const x = Math.round(scx + Math.cos(angle) * radius);
      const z = Math.round(scz + Math.sin(angle) * radius);
      let summit = null;
      for (let y = 58; y >= s.underside; y -= 1) {
        if (isSolid(x, y, z)) {
          summit = y;
          break;
        }
      }
      if (summit === null) continue;
      const high = 1 + Math.floor(hash2(i, 13, 111) * 4);
      for (let dy = 1; dy <= high; dy += 1) set(x, summit + dy, z, dy === high ? 7 : 8);
    }
    for (let i = 0; i < 10; i += 1) {
      const angle = hash2(i, 21, 113) * Math.PI * 2;
      const radius = hash2(i, 22, 115) * g.radius * 0.55;
      const x = Math.round(gcx + Math.cos(angle) * radius);
      const z = Math.round(gcz + Math.sin(angle) * radius);
      let bottom = null;
      for (let y = 16; y >= -20; y -= 1) {
        if (isSolid(x, y, z)) {
          bottom = y;
          break;
        }
      }
      if (bottom === null) continue;
      const drop = 1 + Math.floor(hash2(i, 23, 117) * 3);
      for (let dy = 1; dy <= drop; dy += 1) set(x, bottom - dy, z, dy === drop ? 3 : 2);
    }
  }
  dressGround();
  dressSky();

  // ---- Sunstone seams --------------------------------------------------------------------
  // Eight per island, spread across the walkable surface: ground seams sit one block under the
  // turf, sky seams are the ceiling face itself, so reaching either island's seams means digging.
  function placeGems(island, count, surface) {
    const used = new Set();
    let tries = 0;
    const meta = ISLANDS[island];
    while (gems.filter((gem) => gem.island === island).length < count && tries < 4000) {
      tries += 1;
      const angle = random() * Math.PI * 2;
      const radius = meta.radius * (0.22 + random() * 0.5);
      const x = Math.round(meta.center[0] + Math.cos(angle) * radius);
      const z = Math.round(meta.center[1] + Math.sin(angle) * radius);
      const spot = `${x},${z}`;
      if (used.has(spot)) continue;
      const y = surface(spot);
      if (y === null) continue;
      used.add(spot);
      set(x, y, z, GEM_BLOCK[island]);
      gems.push({ x, y, z, island, kind: GEM_BLOCK[island] });
    }
  }
  placeGems('ground', ISLANDS.ground.gems, (spot) => {
    const top = topMap.get(spot);
    return top === undefined ? null : top - 1;
  });
  placeGems('sky', ISLANDS.sky.gems, (spot) => bellyMap.get(spot) ?? null);

  /** Highest solid block in a column, or null for the hollow. */
  function surfaceAt(x, z) {
    for (let y = 60; y >= -16; y -= 1) if (isSolid(x, y, z)) return y;
    return null;
  }

  /** Feet height of the first standable spot on Loamfall, searching only below the Reach. */
  function groundHeight(x, z) {
    for (let y = 20; y >= -16; y -= 1) if (isSolid(x, y, z)) return y + 1;
    return null;
  }

  /** Lowest solid block of the sky island in this column (its walkable ceiling), or null. */
  function ceilingAt(x, z) {
    for (let y = 21; y <= 60; y += 1) if (isSolid(x, y, z)) return y;
    return null;
  }

  /**
   * Amanatides-Woo grid walk from origin along dir, up to maxDist. Returns the first solid cell,
   * the face normal it was entered through, and the distance; null when the ray reaches the hollow.
   */
  function raycast(origin, dir, maxDist) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = dir.x > 0 ? 1 : -1;
    const stepY = dir.y > 0 ? 1 : -1;
    const stepZ = dir.z > 0 ? 1 : -1;
    const tDeltaX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
    const tDeltaY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
    const tDeltaZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
    const firstHit = (cell, step, start, delta) => {
      if (delta === Infinity) return Infinity;
      const boundary = cell + (step > 0 ? 1 : 0);
      return (boundary - start) * (step > 0 ? 1 : -1) * delta;
    };
    let tMaxX = firstHit(x, stepX, origin.x, tDeltaX);
    let tMaxY = firstHit(y, stepY, origin.y, tDeltaY);
    let tMaxZ = firstHit(z, stepZ, origin.z, tDeltaZ);
    let normal = [0, 0, 0];
    let dist = 0;
    for (let guard = 0; guard < 512 && dist <= maxDist; guard += 1) {
      if (isSolid(x, y, z)) return { x, y, z, normal, dist, blockId: get(x, y, z) };
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        dist = tMaxX;
        tMaxX += tDeltaX;
        normal = [-stepX, 0, 0];
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        dist = tMaxY;
        tMaxY += tDeltaY;
        normal = [0, -stepY, 0];
      } else {
        z += stepZ;
        dist = tMaxZ;
        tMaxZ += tDeltaZ;
        normal = [0, 0, -stepZ];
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
    spawnGround: { x: gcx + 0.5, y: (topMap.get(`${gcx},${gcz}`) ?? 9) + 1.02, z: gcz + 0.5 },
    spawnSky: { x: scx + 0.5, y: (bellyMap.get(`${scx},${scz}`) ?? 34) - 1.02, z: scz + 0.5 },
  };
}

export { noise2, fbm, hash2 };
