# Upfall Isles

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/kusomiw7/make-minecraft-twist/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/kusomiw7/make-minecraft-twist/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

Two islands float in a hollow at dusk. **Loamfall** is the warm one underfoot: turf over claystone,
a slate heart, chalk strata, and a rim that crumbles away into a tapered keel. **Halcyon Reach** hangs
above it upside down, its flat walkable face pointed down at the hollow, stalactites dripping off the
belly and moonrock spires growing up toward the stars.

One rule of the genre is bent: **gravity is a sign you can turn over.** Press <kbd>G</kbd> and you
fall upward. Jumps always push away from the pull, so the same jump that hops a ledge on Loamfall
throws you onto the ceiling of the Reach. Mine the seams of both isles for twelve sunstones, build
towers and decks out of what you dig, and don't fall out of the hollow (it costs a life, and you only
have three).

## Play

```sh
node serve.ts
```

Then open <http://localhost:8080>.

No install, no build step, no network request: the whole game is `game/index.html` plus its ES
modules, with three.js vendored beside them.

### Controls

| Input | Action |
| --- | --- |
| <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> | walk |
| <kbd>Space</kbd> | jump, always against gravity |
| <kbd>G</kbd> | flip gravity |
| Left mouse | mine the highlighted block |
| Right mouse | place the selected block |
| <kbd>1</kbd>–<kbd>7</kbd> or mouse wheel | choose a block |
| <kbd>Esc</kbd> or <kbd>P</kbd> | pause |
| <kbd>M</kbd> | mute |
| <kbd>R</kbd> | restart the run |

The camera looks around under pointer lock; where the browser refuses the lock, hold the middle
mouse button and drag instead.

## What is in here

- `game/` — the game as static files. `index.html` carries the page, the stylesheet and the HUD;
  `src/config.js` holds the tuning table and the block alphabet; `src/world.js` grows both islands and
  casts the voxel rays; `src/player.js` does signed-gravity movement, mining and building;
  `src/render.js` merges the meshes and draws the dusk sky, flora and the delver; `src/effects.js`
  sprays debris; `src/audio.js` synthesizes every sound with WebAudio; `src/input.js` folds keyboard
  and mouse into one object; `src/shots.js` stages the screenshot scenes; `src/main.js` boots, owns
  the HUD and overlays, and runs the fixed-step frame loop.
- `game/vendor/three.min.js` — the vendored renderer.
- `screenshots/` — four renders of the real game; the first by name is the cover.
- `shots.json` — the scene behind each screenshot.
- `serve.ts` — a small static server for `game/` on port 8080.
- `main.ts` — the hand-in: copies `game/` and `screenshots/` into the output directory and writes
  `dossier.json` using the vendored make.fun library.

Hand the entry in locally with:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

(`/output` is the default inside the grader's container.)

## Screenshot scenes

Every render is a real frame of the real game, staged with a query string:

| Scene | Query |
| --- | --- |
| title | `?shot=title&seed=7` |
| upfall | `?shot=upfall&seed=7` |
| build | `?shot=build&seed=7` |
| victory | `?shot=victory&seed=7` |

## License

MIT. See [LICENSE](LICENSE).

Built for make.fun's Make Minecraft bounty — <https://make.fun/?ref=razveed6>
