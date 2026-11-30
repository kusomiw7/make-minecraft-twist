// The single table of numbers that shapes Upfall Isles, plus the block alphabet everything else
// speaks in. A world cell stores only a block id: 0 means air, and each other id names one colour,
// one solidity flag and, for seams, the sunstone it pays out. Face shading lives in the mesher, so a
// single colour per block is all the art a cube needs.
//
// The two isles use separate palettes on purpose — warm earth below, cold stone above — so the
// hollow between them reads as two different countries even in one flat merged mesh.

export const STEP = 1 / 60; // one fixed simulation beat, in seconds

// The delver's body and the hollow around it.
export const REACH = 7; // furthest block the crosshair may mine or build against
export const GRAVITY = 26;
export const JUMP_SPEED = 8.6;
export const MOVE_SPEED = 5.4;
export const AIR_CONTROL = 0.72;
export const TERMINAL_SPEED = 30;
export const FLIP_COOLDOWN = 0.45;
export const PLAYER = { half: 0.31, height: 1.72, eye: 1.4 };
export const CAMERA = { distance: 9.2, minPitch: -0.22, maxPitch: 1.18, shoulder: 0.9 };

// The run's budget.
export const START_LIVES = 3;
export const SUNSTONE_GOAL = 12;
export const VOID_LOW = -16;
export const VOID_HIGH = 70;

// Loamfall: warm, wide, underneath. Halcyon Reach: smaller, colder, overhead and inverted, so its
// walkable face looks down into the hollow.
export const ISLANDS = {
  ground: { name: 'Loamfall', center: [0, 0], radius: 19, top: 9, gems: 8, tone: 'warm' },
  sky: { name: 'Halcyon Reach', center: [2, -2], radius: 14, underside: 34, gems: 8, tone: 'cool' },
};

/** One block entry. `gem` marks a seam: it is never carried or placed, only broken for a sunstone. */
function block(id, key, name, color, island, gem) {
  return { id, key, name, color, solid: true, placeable: !gem, island, gem };
}

export const BLOCKS = [
  { id: 0, key: 'air', name: 'Air', color: 0x000000, solid: false, placeable: false },
  block(1, 'fernmoss', 'Fernmoss', 0x7fc24b, 'ground'),
  block(2, 'claystone', 'Claystone', 0xc46a41, 'ground'),
  block(3, 'slate', 'Slate', 0x6f8195, 'ground'),
  block(4, 'chalk', 'Chalk', 0xecdfbd, 'ground'),
  block(5, 'emberseam', 'Emberseam', 0xffa23f, 'ground', 'sunstone'),
  block(6, 'skystone', 'Skystone', 0x9490cf, 'sky'),
  block(7, 'cloudclay', 'Cloudclay', 0xdcd2f0, 'sky'),
  block(8, 'moonrock', 'Moonrock', 0x5f5a9e, 'sky'),
  block(9, 'duskpearl', 'Duskpearl', 0x6ff0df, 'sky', 'sunstone'),
  block(10, 'glowmoss', 'Glowmoss', 0x53cdb9, 'sky'),
];

/** id -> block record. */
export const BLOCK_BY_ID = new Map(BLOCKS.map((entry) => [entry.id, entry]));

/** key -> block record, for the hotbar and for placement. */
export const BLOCK_BY_KEY = new Map(BLOCKS.map((entry) => [entry.key, entry]));

// The seven blocks a delver can carry, one digit key each, drawn left to right on the hotbar.
export const HOTBAR = ['fernmoss', 'claystone', 'slate', 'chalk', 'skystone', 'cloudclay', 'glowmoss'];

// Which seam id belongs to each isle, and the two tints the effects use when one is broken.
export const GEM_BLOCK = { ground: 5, sky: 9 };
export const GEM_TINT = {
  ground: { core: 0xffb15e, glow: 0xff7a3d, name: 'emberseam' },
  sky: { core: 0x8ffff0, glow: 0x3fd6e8, name: 'duskpearl' },
};
