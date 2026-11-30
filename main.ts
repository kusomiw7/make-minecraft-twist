/**
 * Upfall Isles — a make-minecraft-01 entry. Runs on Node 22+ and the standard library only.
 *
 * The game is `game/`: static files a desktop browser opens offline — index.html, its ES modules in
 * src/, and three.js vendored under vendor/. This program hands the entry in: it copies game/ and
 * screenshots/ from beside itself into the output directory, then writes dossier.json there (the
 * source outline the judge reads) with the vendored make.fun library left untouched.
 *
 * The game, in short: two floating islands grown into one sparse voxel map — warm Loamfall underfoot
 * and an upside-down Halcyon Reach overhead — and one rule bent, gravity as a sign you can turn over
 * with G. Jump away from the pull, mine and place blocks, climb between the islands, bring back
 * twelve sunstone seams. Falling out of the hollow costs a life. Title screen, HUD, seven carryable
 * blocks, a win and a loss, synthesized sound, no network request.
 *
 * Play locally with `node serve.ts`, then open http://localhost:8080.
 * Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
 *   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
 */

import {
  closeSync, copyFileSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES,
  buildDossier, type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * The scorer's caps (reference/gate.json). Only text_max_bytes changes the dossier's own bytes; the
 * rest are mirrored here so a local run refuses exactly what the scorer would: more than 4
 * screenshots, one over 256 KiB, more than 993 entries under game/ or 48 MiB of game files, or a
 * path over 1000 bytes. game/ gets 993 because /output allows 1000 entries and screenshots/ plus
 * dossier.json share that budget.
 */
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/**
 * Copy a directory tree file by file. fs.cpSync's recursive mode fails with EIO on some Windows/Node
 * builds; this walk is equivalent and names the path when something is not a plain file.
 */
function copyTree(from: string, to: string): void {
  if (lstatSync(from).isDirectory()) {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from)) copyTree(join(from, entry), join(to, entry));
    return;
  }
  if (!lstatSync(from).isFile()) throw new Error(`cannot hand in ${from}: not a regular file`);
  mkdirSync(join(to, '..'), { recursive: true });
  copyFileSync(from, to);
}

mkdirSync(outDir, { recursive: true });
copyTree(join(here, 'game'), join(outDir, 'game'));
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  copyTree(join(here, 'screenshots'), join(outDir, 'screenshots'));
}

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, CAPS));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  // buildDossier stops at the first refusal, and the grader keeps a run's output from you, so this
  // local report prints every refusal it can find, each naming the cap it is over, and exits 1.
  console.error(printRefusals(outDir, 'game', CAPS, error));
  process.exitCode = 1;
}

// ---- refusal report: only ever reached when buildDossier has refused ---------------------------

const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SHOT_NAME_OK = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;
const MAX_REPORTED_PATHS = 5;

const num = (value: number): string => value.toLocaleString('en-US');

function directoryExists(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** True when the file starts with a PNG signature or a JPEG SOI marker. */
function imageHeaderIsValid(path: string): boolean {
  const head = Buffer.alloc(8);
  const handle = openSync(path, 'r');
  try {
    readSync(handle, head, 0, 8, 0);
  } finally {
    closeSync(handle);
  }
  return head.equals(PNG_HEAD) || (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff);
}

/** Every way game/ breaks a rule or a cap, one line each. */
function gameRefusals(entry: string, limits: DossierCaps): string[] {
  const gameDir = join(entry, 'game');
  if (!directoryExists(gameDir)) {
    return ['dossier: game/ is missing or not a directory (it holds static files, index.html at its root)'];
  }

  const maxEntries = limits.game_max_files ?? Infinity;
  const maxBytes = limits.game_max_bytes ?? Infinity;
  const maxPathBytes = limits.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;

  const problems: string[] = [];
  const files: { path: string; bytes: number }[] = [];
  const directories: string[] = [];
  const longPaths: string[] = [];
  let entries = 0;
  let totalBytes = 0;

  // Depth-first walk that keeps paths relative to game/ with forward slashes.
  const queue = [''];
  while (queue.length > 0) {
    const rel = queue.pop() as string;
    const absolute = rel === '' ? gameDir : join(gameDir, rel);
    let listing;
    try {
      listing = readdirSync(absolute, { withFileTypes: true });
    } catch {
      problems.push(`dossier: game/${rel} cannot be read`);
      continue;
    }
    for (const item of listing) {
      const relative = rel === '' ? item.name : `${rel}/${item.name}`;
      const pathBytes = Buffer.byteLength(relative);
      if (pathBytes > maxPathBytes) {
        longPaths.push(`dossier cap: game/${relative} is a path of ${num(pathBytes)} bytes (max ${num(maxPathBytes)})`);
      }
      entries += 1;
      const stats = lstatSync(join(gameDir, relative));
      if (stats.isDirectory()) {
        directories.push(relative);
        queue.push(relative);
      } else if (stats.isFile()) {
        files.push({ path: relative, bytes: stats.size });
        totalBytes += stats.size;
      } else {
        problems.push(`dossier: game/${relative} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  }

  problems.push(...longPaths.slice(0, MAX_REPORTED_PATHS));
  if (longPaths.length > MAX_REPORTED_PATHS) {
    const extra = longPaths.length - MAX_REPORTED_PATHS;
    problems.push(`dossier cap: ... and ${num(extra)} more paths under game/ over ${num(maxPathBytes)} bytes`);
  }

  if (entries > maxEntries) {
    // Point at where the crowding is, so the fix is obvious.
    const perTop = new Map<string, number>();
    for (const path of [...files.map((file) => file.path), ...directories]) {
      const head = path.split('/')[0] as string;
      if (head !== path) perTop.set(head, (perTop.get(head) ?? 0) + 1);
    }
    const worst = [...perTop]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => `game/${name}/ (${num(count)})`);
    const where = worst.length > 0 ? `; the most in ${worst.join(', ')}` : '';
    problems.push(`dossier cap: game/ has ${num(entries)} files and directories (max ${num(maxEntries)})${where}`);
  }

  if (totalBytes > maxBytes) {
    const largest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((file) => `game/${file.path} (${num(file.bytes)} bytes)`);
    problems.push(`dossier cap: game/'s files come to ${num(totalBytes)} bytes (max ${num(maxBytes)}); the largest: ${largest.join(', ')}`);
  }

  const indexFile = files.find((file) => file.path === 'index.html');
  if (directories.includes('index.html')) {
    problems.push('dossier: game/index.html is a directory, not the page');
  } else if (indexFile === undefined) {
    problems.push("dossier: game/index.html is missing (the page a browser opens, at game/'s root)");
  } else if (indexFile.bytes > INDEX_HTML_MAX_BYTES) {
    problems.push(`dossier cap: game/index.html is ${num(indexFile.bytes)} bytes (max ${num(INDEX_HTML_MAX_BYTES)})`);
  }

  return problems;
}

/** Every way screenshots/ breaks a rule or a cap, one line each. */
function screenshotRefusals(entry: string, limits: DossierCaps): string[] {
  const shotsDir = join(entry, 'screenshots');
  if (!directoryExists(shotsDir)) {
    return ['dossier: screenshots/ is missing or not a directory (it holds PNG or JPEG renders, the first by name the cover)'];
  }

  const maxShots = Math.min(limits.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(limits.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);

  let names: string[];
  try {
    names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((item) => item.isFile() && !item.name.startsWith('.'))
      .map((item) => item.name)
      .sort();
  } catch {
    return ['dossier: screenshots/ cannot be read'];
  }

  const problems: string[] = [];
  if (names.length === 0) problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  if (names.length > maxShots) {
    problems.push(`dossier cap: screenshots/ has ${num(names.length)} files (max ${num(maxShots)}): ${names.join(', ')}`);
  }

  for (const name of names) {
    const path = join(shotsDir, name);
    if (!SHOT_NAME_OK.test(name)) {
      problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    const bytes = lstatSync(path).size;
    if (bytes > maxShotBytes) {
      problems.push(`dossier cap: screenshots/${name} is ${num(bytes)} bytes (max ${num(maxShotBytes)})`);
    }
    if (!imageHeaderIsValid(path)) {
      problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (keep a file such as shots.json beside the images, not in screenshots/)`);
    }
  }

  return problems;
}

/**
 * What main.ts prints on stderr when buildDossier refuses: every refusal the audits can find, then
 * buildDossier's own words for the one it stopped at.
 */
function printRefusals(entry: string, root: 'game' | 'app', limits: DossierCaps, error: Error): string {
  let found: string[] = [];
  try {
    found = root === 'game'
      ? [...gameRefusals(entry, limits), ...screenshotRefusals(entry, limits)]
      : [];
  } catch {
    // A file vanished mid-walk; buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${error.message}`;
  const lead = found.length === 1 ? '1 reason' : `${found.length} reasons`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${lead}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${error.message})`,
  ].join('\n');
}
