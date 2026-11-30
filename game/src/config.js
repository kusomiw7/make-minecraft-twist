// Every number the game is tuned by, plus the block library. Block ids are the world's alphabet:
// the mesher reads a cell's id to pick its colour, mining reads it to decide gem or ordinary rock,
// and the two islands draw from separate palettes so the warm floor and the cold ceiling read apart.
// Colours are multiplied per face by a shade, so a merged island mesh still reads as separate cubes.

export const STEP = 1 / 60;
export const REACH = 7;
export const GRAVITY = 26;
export const JUMP_SPEED = 8.6;
export const MOVE_SPEED = 5.4;
export const AIR_CONTROL = 0.72;
export const TERMINAL_SPEED = 30;
export const FLIP_COOLDOWN = 0.45;
export const PLAYER = { half: 0.31, height: 1.72, eye: 1.4 };
export const CAMERA = { distance: 9.2, minPitch: -0.22, maxPitch: 1.18, shoulder: 0.9 };
export const START_LIVES = 3;
export const SUNSTONE_GOAL = 12;
export const VOID_LOW = -16;
export const VOID_HIGH = 70;

// Loamfall is the warm island you start on; Halcyon Reach hangs above it upside down.
export const ISLANDS = {
  ground: { name: 'Loamfall', center: [0, 0], radius: 19, top: 9, gems: 8, tone: 'warm' },
  sky: { name: 'Halcyon Reach', center: [2, -2], radius: 14, underside: 34, gems: 8, tone: 'cool' },
};

// id, key, display name, base colour, solidity, whether the player may carry it, and which island
// it belongs to (or gem kind for a sunstone seam).
export const BLOCKS = [
  { id: 0, key: 'air', name: 'Air', color: 0x000000, solid: false, placeable: false },
  { id: 1, key: 'fernmoss', name: 'Fernmoss', color: 0x7fc24b, solid: true, placeable: true, island: 'ground' },
  { id: 2, key: 'claystone', name: 'Claystone', color: 0xc46a41, solid: true, placeable: true, island: 'ground' },
  { id: 3, key: 'slate', name: 'Slate', color: 0x6f8195, solid: true, placeable: true, island: 'ground' },
  { id: 4, key: 'chalk', name: 'Chalk', color: 0xecdfbd, solid: true, placeable: true, island: 'ground' },
  { id: 5, key: 'emberseam', name: 'Emberseam', color: 0xffa23f, solid: true, placeable: false, gem: 'sunstone', island: 'ground' },
  { id: 6, key: 'skystone', name: 'Skystone', color: 0x9490cf, solid: true, placeable: true, island: 'sky' },
  { id: 7, key: 'cloudclay', name: 'Cloudclay', color: 0xdcd2f0, solid: true, placeable: true, island: 'sky' },
  { id: 8, key: 'moonrock', name: 'Moonrock', color: 0x5f5a9e, solid: true, placeable: true, island: 'sky' },
  { id: 9, key: 'duskpearl', name: 'Duskpearl', color: 0x6ff0df, solid: true, placeable: false, gem: 'sunstone', island: 'sky' },
  { id: 10, key: 'glowmoss', name: 'Glowmoss', color: 0x53cdb9, solid: true, placeable: true, island: 'sky' },
];

export const BLOCK_BY_ID = new Map(BLOCKS.map((b) => [b.id, b]));
export const BLOCK_BY_KEY = new Map(BLOCKS.map((b) => [b.key, b]));

// Seven carryable blocks, one key each, in hotbar order.
export const HOTBAR = ['fernmoss', 'claystone', 'slate', 'chalk', 'skystone', 'cloudclay', 'glowmoss'];

// Which block id a seam takes on each island, and the two colours the effects and markers use.
export const GEM_BLOCK = { ground: 5, sky: 9 };
export const GEM_TINT = {
  ground: { core: 0xffb15e, glow: 0xff7a3d, name: 'emberseam' },
  sky: { core: 0x8ffff0, glow: 0x3fd6e8, name: 'duskpearl' },
};
