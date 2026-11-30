// Boot and the one loop. Title, play, paused, won, lost. Fixed 1/60 s simulation beats, so physics
// is stable while rendering runs at whatever the display does. The HUD is DOM, the world is one
// merged three.js mesh, and every state change goes through setMode so audio, overlay and HUD never
// disagree. ?shot=title|upfall|build|victory paints a staged scene for the screenshots.
import { BLOCK_BY_KEY, CAMERA, HOTBAR, PLAYER, REACH, START_LIVES, SUNSTONE_GOAL } from './config.js';
import { createAudio } from './audio.js';
import { createEffects } from './effects.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createRenderer } from './render.js';
import { createWorld, createRandom } from './world.js';
import { stageShot, SHOT_NAMES } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.2;
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261130;

const canvas = document.getElementById('game');
const overlay = document.getElementById('overlay');
const hud = document.getElementById('hud');
const toastEl = document.getElementById('toast');
const livesEl = document.getElementById('lives');
const sunEl = document.getElementById('sungems');
const gravityEl = document.getElementById('gravity');
const gravLabel = document.getElementById('gravlabel');
const isleValue = document.getElementById('islevalue');
const isleBox = document.getElementById('islename');
const hotbarEl = document.getElementById('hotbar');
const crosshair = document.getElementById('crosshair');

const audio = createAudio();
const world = createWorld(createRandom(seed));
const view = createRenderer(canvas);
view.syncWorld(world);
const effects = createEffects(view.scene);
const input = createInput(canvas);

const MODE = { title: 'title', play: 'play', paused: 'paused', won: 'won', lost: 'lost' };
const game = {
  mode: MODE.title,
  time: 0,
  started: false,
  reason: '',
  shots: 0,
  best: 0,
};
try {
  game.best = Number.parseFloat(window.localStorage.getItem('upfall-best') ?? '0') || 0;
} catch {
  game.best = 0;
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
    toast(`Sunstone found — ${runner.player.sunstones} of ${SUNSTONE_GOAL}`, 1900);
  },
  onPlace: (x, y, z, data) => {
    audio.place();
    effects.burst(x + 0.5, y + 0.5, z + 0.5, data.color, 6, 2.2);
  },
  onEmpty: (data) => toast(`No ${data.name} left — mine more`, 1300),
  onJump: () => audio.jump(),
  onLand: () => audio.land(),
  onStep: () => audio.step(),
  onFlip: (gravity) => {
    audio.flip();
    effects.screenFlash(0.24);
    toast(gravity < 0 ? 'Gravity reversed — falling up' : 'Gravity restored — falling down', 1600);
    updateHud();
  },
  onHurt: (reason) => {
    audio.hurt();
    effects.screenFlash(0.8);
    toast(`Lost a life: ${reason}`, 2200);
    updateHud();
  },
  onRespawn: () => {
    effects.screenFlash(0.5);
    toast('The isles pull you back to Loamfall', 1600);
  },
  onLost: (reason) => {
    game.reason = reason;
    setMode(MODE.lost);
  },
  onWin: () => {
    setMode(MODE.won);
  },
});
const player = runner.player;

// ---- HUD ----------------------------------------------------------------------------------

function buildHotbar() {
  hotbarEl.innerHTML = '';
  HOTBAR.forEach((key, index) => {
    const data = BLOCK_BY_KEY.get(key);
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.dataset.index = String(index);
    slot.innerHTML = `<span class="num">${index + 1}</span><span class="swatch" style="background:#${data.color.toString(16).padStart(6, '0')}"></span><span class="count" data-count>0</span>`;
    hotbarEl.appendChild(slot);
  });
}

function updateHud() {
  sunEl.textContent = String(player.sunstones);
  livesEl.innerHTML = '';
  for (let i = 0; i < START_LIVES; i += 1) {
    const dot = document.createElement('span');
    dot.className = i < player.lives ? 'life' : 'life spent';
    livesEl.appendChild(dot);
  }
  gravityEl.classList.toggle('up', player.gravity < 0);
  gravLabel.textContent = player.gravity < 0 ? 'Gravity up' : 'Gravity down';
  const sky = player.isle === 'sky';
  isleValue.textContent = sky ? 'Halcyon Reach' : 'Loamfall';
  isleValue.classList.toggle('sky', sky);
  isleBox.querySelector('.k').textContent = sky ? 'You hang beneath' : 'You stand on';
  [...hotbarEl.children].forEach((slot, index) => {
    const key = HOTBAR[index];
    const count = player.inventory[key] ?? 0;
    slot.classList.toggle('sel', player.selected === index);
    slot.classList.toggle('empty', count === 0);
    slot.querySelector('[data-count]').textContent = String(count);
  });
}

let toastTimer = 0;
function toast(text, ms = 1700) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), ms);
}

// ---- screens ------------------------------------------------------------------------------

function overlayMarkup(kind) {
  if (kind === 'title') {
    return `<div class="card">
      <div class="kicker">A voxel sandscape in two worlds</div>
      <h1 class="title">Upfall<span class="line2">Isles</span></h1>
      <p class="sub">Two islands float in the hollow: warm Loamfall below, upside-down Halcyon Reach above.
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
  if (kind === 'paused') {
    return `<div class="card">
      <div class="kicker">Held between the isles</div>
      <h2 class="big">Suspended</h2>
      <p class="sub">Gravity waits on your word. ${player.sunstones} of ${SUNSTONE_GOAL} sunstones gathered, ${player.lives} ${player.lives === 1 ? 'life' : 'lives'} left.</p>
      <div class="keys">
        <span class="key"><kbd>Esc</kbd> or <kbd>P</kbd> resume</span>
        <span class="key"><kbd>R</kbd> restart the run</span>
        <span class="key"><kbd>M</kbd> mute sound</span>
      </div>
      <button class="cta" type="button">Keep falling</button>
    </div>`;
  }
  if (kind === 'won') {
    const time = Math.floor(game.time);
    const stamp = `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`;
    return `<div class="card">
      <div class="kicker">Twelve seams reopened</div>
      <h2 class="big win">Both isles alight</h2>
      <p class="sub">Every sunstone is out of the dark. Loamfall and the Reach burn amber and pearl, and the hollow finally has a floor of light.</p>
      <div class="stats-row">
        <div>Sunstones<b>${player.sunstones} / ${SUNSTONE_GOAL}</b></div>
        <div>Time<b>${stamp}</b></div>
        <div>Lives left<b>${player.lives}</b></div>
      </div>
      <button class="cta" type="button">Descend again</button>
      <div class="small">Press R for a fresh pair of isles</div>
    </div>`;
  }
  return `<div class="card">
    <div class="kicker">The hollow keeps what falls</div>
    <h2 class="big lose">Lost to the hollow</h2>
    <p class="sub">${game.reason ? game.reason.replace(/^./, (c) => c.toUpperCase()) : 'You fell past the isles'}. ${player.sunstones} of ${SUNSTONE_GOAL} sunstones were gathered before the fall.</p>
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
  overlay.innerHTML = overlayMarkup(game.mode);
  overlay.className = game.mode === MODE.title ? 'open title-mode' : 'open';
  hud.classList.toggle('live', game.mode !== MODE.title);
  const cta = overlay.querySelector('.cta');
  cta?.addEventListener('click', (event) => {
    event.stopPropagation();
    if (game.mode === MODE.title) startRun(true);
    else if (game.mode === MODE.paused) resume();
    else startRun(true);
  });
}

function setMode(mode) {
  game.mode = mode;
  crosshair.style.display = mode === MODE.play ? '' : 'none';
  if (mode === MODE.won) {
    audio.win();
    game.shots += 1;
    const score = game.time;
    if (!game.best || score < game.best) {
      game.best = score;
      try {
        window.localStorage.setItem('upfall-best', String(score));
      } catch {
        /* storage can be off; the best is then only for this visit */
      }
    }
  }
  if (mode === MODE.lost) audio.lose();
  if (mode === MODE.paused) document.exitPointerLock?.();
  paintOverlay();
  updateHud();
}

function lockPointer() {
  try {
    canvas.requestPointerLock?.();
  } catch {
    // The game plays with drag-to-look where pointer lock is refused.
  }
}

function startRun(fresh) {
  audio.wake();
  if (fresh) {
    // A new run reopens every seam, so a lost sunstone or a finished run never leaves the goal
    // unreachable. Builds the player made stay standing.
    for (const gem of world.gems) world.set(gem.x, gem.y, gem.z, gem.kind);
    view.syncWorld(world);
    runner.restart();
    effects.screenFlash(0.3);
  }
  game.time = 0;
  setMode(MODE.play);
  updateHud();
  lockPointer();
}

function resume() {
  setMode(MODE.play);
  lockPointer();
}

// ---- play loop ----------------------------------------------------------------------------

let mineCooldown = 0;
let placeCooldown = 0;
let target = null;

function aim() {
  const origin = view.camera.position;
  const dir = new (origin.constructor)(0, 0, -1).applyQuaternion(view.camera.quaternion);
  const hit = world.raycast(origin, dir, CAMERA.distance + REACH + 4);
  if (!hit) return null;
  const head = { x: player.x, y: player.y + PLAYER.height * 0.5, z: player.z };
  const near = Math.hypot(hit.x + 0.5 - head.x, hit.y + 0.5 - head.y, hit.z + 0.5 - head.z);
  if (near > REACH + 3.2) return null;
  return hit;
}

function doMine() {
  const hit = target;
  if (!hit) return;
  const broken = runner.mine(hit);
  if (broken) {
    updateHud();
    view.syncWorld(world);
    target = aim();
  }
}

function doPlace() {
  if (!target) return;
  if (runner.place(target)) {
    updateHud();
    view.syncWorld(world);
    target = aim();
  }
}

function handleActions(actions) {
  for (const action of actions) {
    if (action === 'flip' && game.mode === MODE.play) {
      runner.flip();
      updateHud();
    } else if (action === 'pause' && game.mode === MODE.play) setMode(MODE.paused);
    else if (action === 'pause' && game.mode === MODE.paused) resume();
    else if (action === 'restart') {
      if (game.mode === MODE.play || game.mode === MODE.paused) startRun(true);
      else if (game.mode === MODE.won || game.mode === MODE.lost) startRun(true);
    } else if (action === 'mute') {
      audio.wake();
      toast(audio.toggleMute() ? 'Sound muted' : 'Sound on', 1200);
    } else if (action === 'confirm') {
      if (game.mode === MODE.title) startRun(true);
      else if (game.mode === MODE.paused) resume();
      else if (game.mode === MODE.won || game.mode === MODE.lost) startRun(true);
    } else if (action.startsWith('slot:')) {
      runner.select(Number(action.slice(5)));
      updateHud();
    }
  }
}

let last = performance.now();
let acc = 0;
let frameTick = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;
  frameTick += 1;

  handleActions(input.takeActions());
  const wheel = input.takeWheel();
  if (wheel !== 0 && game.mode === MODE.play) {
    runner.select((player.selected + wheel + HOTBAR.length * 4) % HOTBAR.length);
    updateHud();
    audio.wake();
    audio.ui();
  }

  if (game.mode === MODE.play) {
    acc = Math.min(acc + dt, STEP * 6);
    mineCooldown -= dt;
    placeCooldown -= dt;
    const clicks = input.takeClicks();
    while (acc >= STEP) {
      acc -= STEP;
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
    if (clicks.mine || (input.mineHeld && mineCooldown <= 0)) {
      if (mineCooldown <= 0) {
        doMine();
        mineCooldown = 0.2;
      }
    }
    if (clicks.place && placeCooldown <= 0) {
      doPlace();
      placeCooldown = 0.18;
    }
    view.draw(player, input.yaw, input.pitch, dt);
    updateHud();
  } else if (game.mode === MODE.title) {
    titleDrift(now);
    view.draw(player, titleYaw, 0.42, dt, { pos: titleCam.pos, target: titleTarget });
  } else {
    view.draw(player, input.yaw, input.pitch, dt);
  }

  effects.update(dt);
}

// The title screen slowly circles the pair of islands.
let titleYaw = 0.6;
const titleCam = { pos: { x: 0, y: 0, z: 0 } };
const titleTarget = { x: 0, y: 22, z: 0 };
let titleClock = 0;
function titleDrift() {
  titleClock += 0.0026;
  const r = 62;
  const angle = 0.9 + Math.sin(titleClock) * 0.55;
  titleCam.pos.x = Math.sin(angle) * r;
  titleCam.pos.y = 30 + Math.sin(titleClock * 0.7) * 5;
  titleCam.pos.z = Math.cos(angle) * r;
  titleTarget.y = 22;
}

// ---- shots --------------------------------------------------------------------------------

function runShot(name) {
  document.body.classList.add('shot');
  const paintScene = stageShot(name, {
    game, player, runner, world, view, effects, MODE, setMode, paintOverlay, updateHud, toast,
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

buildHotbar();
overlay.addEventListener('click', () => {
  if (game.mode === MODE.title) startRun(true);
  else if (game.mode === MODE.paused || game.mode === MODE.won || game.mode === MODE.lost) {
    /* the button is the target; the backdrop does nothing */
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.mode === MODE.play) setMode(MODE.paused);
});
window.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && game.mode === MODE.play) document.exitPointerLock?.();
});

if (shotName) {
  if (!SHOT_NAMES.includes(shotName)) console.warn(`unknown shot ${shotName}`);
  runShot(SHOT_NAMES.includes(shotName) ? shotName : 'title');
} else {
  paintOverlay();
  updateHud();
  requestAnimationFrame(frame);
}

// For the headless smoke test and the browser console.
Object.assign(window, { renderer: view.renderer, scene: view.scene, camera: view.camera, game: { player, world, state: game, runner, input } });
