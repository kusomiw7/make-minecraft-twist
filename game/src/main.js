// Boot, and the single animation loop: title, play, paused, won, lost. Physics advances in fixed
// 1/60 s beats so it behaves the same at any display rate; the HUD is DOM, the isles are two merged
// three.js meshes, and every mode change goes through enterMode so sound, overlay and HUD can never
// disagree. ?shot=title|upfall|build|victory stages a screenshot scene and sets window.__shotReady
// once it has painted.
import {
  BLOCK_BY_KEY, CAMERA, HOTBAR, PLAYER, REACH, START_LIVES, STEP, SUNSTONE_GOAL,
} from './config.js';
import { createAudio } from './audio.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createRenderer } from './render.js';
import { createRandom, createWorld } from './world.js';
import { SHOT_NAMES, stageShot } from './shots.js';

const LONGEST_FRAME = 0.2;
const query = new URLSearchParams(window.location.search);
const shotName = query.get('shot');
const seedArg = Number.parseInt(query.get('seed') ?? '', 10);
const seed = Number.isInteger(seedArg) ? seedArg : 20261130;

const canvas = document.getElementById('game');
const overlay = document.getElementById('overlay');
const hud = document.getElementById('hud');
const toastText = document.getElementById('toast');
const livesRow = document.getElementById('lives');
const sunCount = document.getElementById('sungems');
const gravityBox = document.getElementById('gravity');
const gravityLabel = document.getElementById('gravlabel');
const isleValue = document.getElementById('islevalue');
const isleBox = document.getElementById('islename');
const hotbarRow = document.getElementById('hotbar');
const crosshair = document.getElementById('crosshair');

const audio = createAudio();
const world = createWorld(createRandom(seed));
const view = createRenderer(canvas);
view.syncWorld(world);
const effects = createEffects(view.scene);
const input = createInput(canvas);

const MODE = Object.freeze({ title: 'title', play: 'play', paused: 'paused', won: 'won', lost: 'lost' });
const game = { mode: MODE.title, time: 0, reason: '', shots: 0, best: 0 };
try {
  game.best = Number.parseFloat(window.localStorage.getItem('upfall-best') ?? '0') || 0;
} catch {
  game.best = 0; // storage can be off; the best then lasts only this visit
}

const runner = createPlayer(world, {
  onWorldEdit: () => view.syncWorld(world),
  onDig: (hit, data) => {
    audio.dig();
    effects.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, data.color, 14, 4.4);
  },
  onGem: (hit) => {
    audio.gem();
    effects.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, 0xffd68a, 26, 6.2);
    effects.screenFlash(0.34);
    showToast(`Sunstone found — ${runner.player.sunstones} of ${SUNSTONE_GOAL}`, 1900);
  },
  onPlace: (x, y, z, data) => {
    audio.place();
    effects.burst(x + 0.5, y + 0.5, z + 0.5, data.color, 6, 2.2);
  },
  onEmpty: (data) => showToast(`No ${data.name} left — mine more`, 1300),
  onJump: () => audio.jump(),
  onLand: () => audio.land(),
  onStep: () => audio.step(),
  onFlip: (gravity) => {
    audio.flip();
    effects.screenFlash(0.24);
    showToast(gravity < 0 ? 'Gravity reversed — falling up' : 'Gravity restored — falling down', 1600);
    refreshHud();
  },
  onHurt: (reason) => {
    audio.hurt();
    effects.screenFlash(0.8);
    showToast(`Lost a life: ${reason}`, 2200);
    refreshHud();
  },
  onRespawn: () => {
    effects.screenFlash(0.5);
    showToast('The isles pull you back to Loamfall', 1600);
  },
  onLost: (reason) => {
    game.reason = reason;
    enterMode(MODE.lost);
  },
  onWin: () => enterMode(MODE.won),
});
const player = runner.player;

// ---- HUD ------------------------------------------------------------------------------------

function makeHotbar() {
  hotbarRow.innerHTML = '';
  HOTBAR.forEach((key, index) => {
    const block = BLOCK_BY_KEY.get(key);
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.dataset.index = String(index);
    const swatch = block.color.toString(16).padStart(6, '0');
    slot.innerHTML = `<span class="num">${index + 1}</span>`
      + `<span class="swatch" style="background:#${swatch}"></span>`
      + '<span class="count" data-count>0</span>';
    hotbarRow.appendChild(slot);
  });
}

// The HUD is redrawn every frame, so rarely changing pieces keep their nodes: only text is
// rewritten, and the life pips are rebuilt only when a life is actually spent.
let shownLives = -1;
const shownCounts = new Map();

function drawLives() {
  livesRow.innerHTML = '';
  for (let i = 0; i < START_LIVES; i += 1) {
    const pip = document.createElement('span');
    pip.className = i < player.lives ? 'life' : 'life spent';
    livesRow.appendChild(pip);
  }
  shownLives = player.lives;
}

function refreshHud() {
  sunCount.textContent = String(player.sunstones);
  if (player.lives !== shownLives) drawLives();

  const upsideDown = player.gravity < 0;
  gravityBox.classList.toggle('up', upsideDown);
  gravityLabel.textContent = upsideDown ? 'Gravity up' : 'Gravity down';

  const underReach = player.isle === 'sky';
  isleValue.textContent = underReach ? 'Halcyon Reach' : 'Loamfall';
  isleValue.classList.toggle('sky', underReach);
  isleBox.querySelector('.k').textContent = underReach ? 'You hang beneath' : 'You stand on';

  [...hotbarRow.children].forEach((slot, index) => {
    const count = player.inventory[HOTBAR[index]] ?? 0;
    slot.classList.toggle('sel', player.selected === index);
    slot.classList.toggle('empty', count === 0);
    if (shownCounts.get(index) !== count) {
      slot.querySelector('[data-count]').textContent = String(count);
      shownCounts.set(index, count);
    }
  });
}

let toastTimer = 0;
function showToast(text, ms = 1700) {
  toastText.textContent = text;
  toastText.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastText.classList.remove('show'), ms);
}

// ---- screens --------------------------------------------------------------------------------

function titleCard() {
  return `<div class="card">
      <div class="kicker">A voxel sandscape in two worlds</div>
      <h1 class="title">Upfall<span class="line2">Isles</span></h1>
      <p class="sub">Two isles float in the hollow: warm Loamfall below, upside-down Halcyon Reach above.
      Press <b>G</b> to turn gravity around and fall upward. Mine twelve sunstones from both isles' seams.</p>
      <div class="keys">
        <span class="key"><kbd>WASD</kbd> walk</span>
        <span class="key"><kbd>Space</kbd> jump</span>
        <span class="key"><kbd>G</kbd> flip gravity</span>
        <span class="key"><kbd>LMB</kbd> mine</span>
        <span class="key"><kbd>RMB</kbd> build</span>
        <span class="key"><kbd>1–7</kbd> blocks</span>
        <span class="key"><kbd>Esc</kbd> pause</span>
      </div>
      <button class="cta" type="button">Step off the edge</button>
      <div class="hint">Click to begin · sound on</div>
    </div>`;
}

function pausedCard() {
  return `<div class="card">
      <div class="kicker">Held between the isles</div>
      <h2 class="big">Suspended</h2>
      <p class="sub">Gravity waits on your word. ${player.sunstones} of ${SUNSTONE_GOAL} sunstones gathered,
      ${player.lives} ${player.lives === 1 ? 'life' : 'lives'} left.</p>
      <div class="keys">
        <span class="key"><kbd>Esc</kbd> or <kbd>P</kbd> resume</span>
        <span class="key"><kbd>R</kbd> restart the run</span>
        <span class="key"><kbd>M</kbd> mute sound</span>
      </div>
      <button class="cta" type="button">Keep falling</button>
    </div>`;
}

function wonCard() {
  const seconds = Math.floor(game.time);
  const stamp = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return `<div class="card">
      <div class="kicker">Twelve seams reopened</div>
      <h2 class="big win">Both isles alight</h2>
      <p class="sub">Every sunstone is out of the dark. Loamfall and the Reach burn amber and pearl, and the
      hollow finally has a floor of light.</p>
      <div class="stats-row">
        <div>Sunstones<b>${player.sunstones} / ${SUNSTONE_GOAL}</b></div>
        <div>Time<b>${stamp}</b></div>
        <div>Lives left<b>${player.lives}</b></div>
      </div>
      <button class="cta" type="button">Descend again</button>
      <div class="small">Press R for a fresh pair of isles</div>
    </div>`;
}

function lostCard() {
  const reason = game.reason ? game.reason.replace(/^./, (c) => c.toUpperCase()) : 'You fell past the isles';
  return `<div class="card">
    <div class="kicker">The hollow keeps what falls</div>
    <h2 class="big lose">Lost to the hollow</h2>
    <p class="sub">${reason}. ${player.sunstones} of ${SUNSTONE_GOAL} sunstones were gathered before the fall.</p>
    <div class="stats-row">
      <div>Sunstones<b>${player.sunstones} / ${SUNSTONE_GOAL}</b></div>
      <div>Lives left<b>0</b></div>
      <div>Best<b>${game.best ? game.best.toFixed(1) + 's' : '—'}</b></div>
    </div>
    <button class="cta" type="button">Climb back up</button>
    <div class="small">Press R to try the isles again</div>
  </div>`;
}

function paintOverlay() {
  if (game.mode === MODE.play) {
    overlay.className = '';
    overlay.innerHTML = '';
    hud.classList.add('live');
    return;
  }
  const cards = { title: titleCard, paused: pausedCard, won: wonCard, lost: lostCard };
  overlay.innerHTML = (cards[game.mode] ?? lostCard)();
  overlay.className = game.mode === MODE.title ? 'open title-mode' : 'open';
  hud.classList.toggle('live', game.mode !== MODE.title);
  overlay.querySelector('.cta')?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (game.mode === MODE.paused) resumeRun();
    else beginRun(true);
  });
}

function enterMode(mode) {
  game.mode = mode;
  crosshair.style.display = mode === MODE.play ? '' : 'none';
  if (mode === MODE.won) {
    audio.win();
    game.shots += 1;
    if (!game.best || game.time < game.best) {
      game.best = game.time;
      try {
        window.localStorage.setItem('upfall-best', String(game.time));
      } catch {
        // storage refused: the best simply lasts this visit
      }
    }
  }
  if (mode === MODE.lost) audio.lose();
  if (mode === MODE.paused) document.exitPointerLock?.();
  paintOverlay();
  refreshHud();
}

function grabPointer() {
  try {
    // Chrome returns a promise and rejects it where the document cannot take the lock (headless, or
    // a policy); catching it keeps a refusal out of the console.
    canvas.requestPointerLock?.()?.catch?.(() => {});
  } catch {
    // Where pointer lock is refused the game still looks around by dragging.
  }
}

function beginRun(fresh) {
  audio.wake();
  if (fresh) {
    // A new run reopens every seam, so a sunstone lost to the void can never make the goal
    // unreachable. Blocks the player built stay where they were put.
    for (const gem of world.gems) world.set(gem.x, gem.y, gem.z, gem.kind);
    view.syncWorld(world);
    runner.restart();
    effects.screenFlash(0.3);
  }
  game.time = 0;
  enterMode(MODE.play);
  refreshHud();
  grabPointer();
}

function resumeRun() {
  enterMode(MODE.play);
  grabPointer();
}

// ---- play loop ------------------------------------------------------------------------------

let mineCooldown = 0;
let placeCooldown = 0;
let target = null;

/** What the crosshair points at: the first block along the camera ray, within arm's reach. */
function aim() {
  const origin = view.camera.position;
  const direction = origin.clone().set(0, 0, -1).applyQuaternion(view.camera.quaternion);
  const hit = world.raycast(origin, direction, CAMERA.distance + REACH + 4);
  if (!hit) return null;
  const chest = { x: player.x, y: player.y + PLAYER.height * 0.5, z: player.z };
  const gap = Math.hypot(hit.x + 0.5 - chest.x, hit.y + 0.5 - chest.y, hit.z + 0.5 - chest.z);
  return gap > REACH + 3.2 ? null : hit;
}

function editWith(action) {
  if (!target) return;
  if (action(target)) {
    refreshHud();
    view.syncWorld(world);
    target = aim();
  }
}

function handleActions(actions) {
  for (const action of actions) {
    if (action === 'flip' && game.mode === MODE.play) {
      runner.flip();
      refreshHud();
    } else if (action === 'pause') {
      if (game.mode === MODE.play) enterMode(MODE.paused);
      else if (game.mode === MODE.paused) resumeRun();
    } else if (action === 'restart') {
      if (game.mode !== MODE.title) beginRun(true);
    } else if (action === 'mute') {
      audio.wake();
      showToast(audio.toggleMute() ? 'Sound muted' : 'Sound on', 1200);
    } else if (action === 'confirm') {
      if (game.mode === MODE.paused) resumeRun();
      else if (game.mode !== MODE.play) beginRun(true);
    } else if (action.startsWith('slot:')) {
      runner.select(Number(action.slice(5)));
      refreshHud();
    }
  }
}

let previous = performance.now();
let accumulator = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - previous) / 1000, LONGEST_FRAME);
  previous = now;

  handleActions(input.takeActions());

  const ticks = input.takeWheel();
  if (ticks !== 0 && game.mode === MODE.play) {
    audio.wake();
    runner.select((player.selected + ticks + HOTBAR.length * 4) % HOTBAR.length);
    refreshHud();
    audio.ui();
  }

  if (game.mode === MODE.play) {
    accumulator = Math.min(accumulator + dt, STEP * 6);
    mineCooldown -= dt;
    placeCooldown -= dt;
    const clicks = input.takeClicks();
    while (accumulator >= STEP) {
      accumulator -= STEP;
      game.time += STEP;
      runner.step(STEP, { move: input.move(), jump: input.jump(), yaw: input.yaw });
    }
    target = aim();
    if (target) {
      view.highlight.visible = true;
      view.highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
      crosshair.classList.add('hit');
    } else {
      view.highlight.visible = false;
      crosshair.classList.remove('hit');
    }
    if ((clicks.mine || input.mineHeld) && mineCooldown <= 0) {
      editWith(runner.mine);
      mineCooldown = 0.2;
    }
    if (clicks.place && placeCooldown <= 0) {
      editWith(runner.place);
      placeCooldown = 0.18;
    }
    view.draw(player, input.yaw, input.pitch, dt);
    refreshHud();
  } else if (game.mode === MODE.title) {
    driftTitle();
    view.draw(player, titleYaw, 0.42, dt, { pos: titleCam, target: { x: 0, y: 22, z: 0 } });
  } else {
    view.draw(player, input.yaw, input.pitch, dt);
  }

  effects.update(dt);
}

// The title screen circles the pair of isles slowly, framing the hollow between them.
let titleYaw = 0.6;
const titleCam = { x: 0, y: 30, z: 0 };
let titleClock = 0;

function driftTitle() {
  titleClock += 0.0026;
  const angle = 0.9 + Math.sin(titleClock) * 0.55;
  const orbit = 62;
  titleCam.x = Math.sin(angle) * orbit;
  titleCam.y = 30 + Math.sin(titleClock * 0.7) * 5;
  titleCam.z = Math.cos(angle) * orbit;
}

// ---- shots ----------------------------------------------------------------------------------

function runShot(name) {
  document.body.classList.add('shot');
  const paintScene = stageShot(name, {
    game, player, runner, world, view, effects, MODE, setMode: enterMode,
    paintOverlay, updateHud: refreshHud, toast: showToast,
  });
  let painted = 0;
  const paint = () => {
    paintScene(0.18);
    painted += 1;
    if (painted < 4) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
}

makeHotbar();
overlay.addEventListener('click', () => {
  if (game.mode === MODE.title) beginRun(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.mode === MODE.play) enterMode(MODE.paused);
});
window.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && game.mode === MODE.play) document.exitPointerLock?.();
});

const recognized = shotName !== null && SHOT_NAMES.includes(shotName);
if (shotName !== null && !recognized) console.warn(`unknown shot ${shotName}`);
if (shotName !== null) {
  runShot(recognized ? shotName : 'title');
} else {
  paintOverlay();
  refreshHud();
  requestAnimationFrame(frame);
}

// Handy from the console, and what the headless smoke test reaches for.
Object.assign(window, {
  renderer: view.renderer,
  scene: view.scene,
  camera: view.camera,
  game: { player, world, state: game, runner, input },
});
