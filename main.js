/**
 * Dino Runner: The Lost Valley — Main Entry Point
 * Game loop, state machine, camera, input, rendering
 */

import { Player, PlayerState, PlayerConstants } from './player.js';
import { Biome, BiomeConfig, LevelData, TileType, SpikePitTrap, CollapsingPlatformTrap, QuicksandTrap, RisingLava, StalactiteTrap, SwingingBladeTrap } from './terrain.js';

// ============ CONSTANTS ============
const GameState = {
  START: 'start',
  INTRO: 'intro',
  PLAYING: 'playing',
  BOSS: 'boss',
  TRANSITION: 'transition',
  OVER: 'over',
  ACHIEVEMENTS: 'achievements',
  PAUSED: 'paused'
};

const FIXED_DT = 1/60;
const MAX_SUBSTEPS = 4;

// ============ GLOBALS ============
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let width = 0, height = 0, dpr = 1;
let currentState = GameState.START;
let currentBiome = Biome.DESERT;
let player = null;
let camera = { x: 0, y: 0, shake: 0, shakeIntensity: 0 };
let level = null;
let traps = [];
let risingLava = null;
let souls = 0;
let bankedSouls = 0;
let deathCount = 0;
let distanceTraveled = 0;
let gameTime = 0;
let lastFrameTime = 0;
let accumulator = 0;

// Input state
const input = {
  LEFT: false, RIGHT: false, UP: false, DOWN: false,
  JUMP: false, RUN: false, ACTION: false, PAUSE: false,
  jumpPressed: false, jumpHeld: false
};

// UI elements
const scoreEl = document.getElementById('score');
const soulsEl = document.getElementById('souls');
const deathsEl = document.getElementById('deaths');
const jumpCooldownEl = document.getElementById('jump-cooldown');
const bossBarEl = document.getElementById('boss-bar');
const bossHealthEl = document.getElementById('boss-health');
const powerupSlotEl = document.getElementById('powerup-slot');
const overlayEl = document.getElementById('overlay');
const overlayContentEl = document.getElementById('overlay-content');
const achievementToastEl = document.getElementById('achievement-toast');

// ============ INIT ============
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssWidth = window.innerWidth;
  const cssHeight = window.innerHeight;
  width = canvas.width = Math.floor(cssWidth * dpr);
  height = canvas.height = Math.floor(cssHeight * dpr);
  canvas.style.width = cssWidth + 'px';
  canvas.style.height = cssHeight + 'px';
  
  // Test draw after resize (canvas now has correct dimensions)
  console.log('[resize] CSS:', cssWidth, 'x', cssHeight, 'Canvas:', width, 'x', height, 'dpr:', dpr);
  ctx.fillStyle = '#1a0a0a';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ffd700';
  const fontSize = Math.max(16, Math.min(32, cssWidth / 20));
  ctx.font = `${fontSize}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CANVAS WORKS - Dino Runner loading...', width/2, height/2);
  
  // Also draw a crosshair at center for debugging
  ctx.strokeStyle = '#ff0000';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width/2 - 20, height/2);
  ctx.lineTo(width/2 + 20, height/2);
  ctx.moveTo(width/2, height/2 - 20);
  ctx.lineTo(width/2, height/2 + 20);
  ctx.stroke();
  
  console.log('[resize] Test draw complete, text at:', width/2, height/2, 'font:', fontSize);
}
window.addEventListener('resize', resize);
resize();

// Live reload (dev server)
if (location.protocol.startsWith('http')) {
  try {
    const es = new EventSource('/__livereload');
    es.onmessage = (e) => { if (e.data === 'reload') location.reload(); };
    es.onerror = () => {};
  } catch {}
}

// Input handling (code-tracked to avoid stuck keys on Shift/blur combos)
const keysDown = new Set();
const LEFT_CODES = new Set(['ArrowLeft', 'KeyA']);
const RIGHT_CODES = new Set(['ArrowRight', 'KeyD']);
const UP_CODES = new Set(['ArrowUp', 'KeyW', 'Space']);
const DOWN_CODES = new Set(['ArrowDown', 'KeyS']);
const RUN_CODES = new Set(['ShiftLeft', 'ShiftRight']);
let lastHDir = 0; // -1 left, 1 right (last-pressed wins)

function syncInputFromKeys() {
  const left = [...LEFT_CODES].some((k) => keysDown.has(k));
  const right = [...RIGHT_CODES].some((k) => keysDown.has(k));
  if (left && right) {
    // conflict: keep last pressed direction so character doesn't lock
    input.LEFT = lastHDir < 0;
    input.RIGHT = lastHDir > 0;
  } else {
    input.LEFT = left;
    input.RIGHT = right;
  }
  input.UP = [...UP_CODES].some((k) => keysDown.has(k));
  input.DOWN = [...DOWN_CODES].some((k) => keysDown.has(k));
  input.RUN = [...RUN_CODES].some((k) => keysDown.has(k));
  input.JUMP = input.UP;
  input.jumpHeld = input.UP;
  input.ACTION = keysDown.has('KeyE');
  // PAUSE is one-frame (set on keydown), don't derive from held state
}

function resetInput() {
  keysDown.clear();
  lastHDir = 0;
  input.LEFT = input.RIGHT = input.UP = input.DOWN = false;
  input.JUMP = input.RUN = input.ACTION = input.PAUSE = false;
  input.jumpPressed = false;
  input.jumpHeld = false;
}

window.addEventListener('keydown', (e) => {
  const code = e.code;
  const isGameKey = LEFT_CODES.has(code) || RIGHT_CODES.has(code) || UP_CODES.has(code) || DOWN_CODES.has(code) || RUN_CODES.has(code) || code === 'KeyE' || code === 'Escape';
  if (isGameKey) e.preventDefault();

  if (e.repeat) {
    // keep held state consistent, but don't re-trigger one-frame presses
    keysDown.add(code);
    syncInputFromKeys();
    return;
  }

  keysDown.add(code);
  if (LEFT_CODES.has(code)) lastHDir = -1;
  if (RIGHT_CODES.has(code)) lastHDir = 1;
  if (UP_CODES.has(code)) input.jumpPressed = true; // one-frame, consumed in fixedUpdate
  if (code === 'Escape') input.PAUSE = true; // one-frame
  syncInputFromKeys();
});

window.addEventListener('keyup', (e) => {
  const code = e.code;
  const isGameKey = LEFT_CODES.has(code) || RIGHT_CODES.has(code) || UP_CODES.has(code) || DOWN_CODES.has(code) || RUN_CODES.has(code) || code === 'KeyE' || code === 'Escape';
  if (isGameKey) e.preventDefault();

  keysDown.delete(code);
  // if active direction was released but the other is still held, switch to it
  if (LEFT_CODES.has(code) && ![...LEFT_CODES].some((k) => keysDown.has(k))) {
    if ([...RIGHT_CODES].some((k) => keysDown.has(k))) lastHDir = 1;
  }
  if (RIGHT_CODES.has(code) && ![...RIGHT_CODES].some((k) => keysDown.has(k))) {
    if ([...LEFT_CODES].some((k) => keysDown.has(k))) lastHDir = -1;
  }
  syncInputFromKeys();
});

window.addEventListener('blur', resetInput);

// ===== TOUCH BUTTON CONTROLS =====
function setupTouchControls() {
  const btnLeft = document.getElementById('btn-left');
  const btnRight = document.getElementById('btn-right');
  const btnJump = document.getElementById('btn-jump');
  const btnDuck = document.getElementById('btn-duck');
  const btnAttack = document.getElementById('btn-attack');

  const buttons = [btnLeft, btnRight, btnJump, btnDuck, btnAttack];

  // Prevent default touch behaviors on buttons
  buttons.forEach(btn => {
    if (!btn) return;
    btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      pressTouchBtn(btn);
    }, { passive: false });
    btn.addEventListener('touchend', (e) => {
      e.preventDefault();
      releaseTouchBtn(btn);
    }, { passive: false });
    btn.addEventListener('touchcancel', (e) => releaseTouchBtn(btn), { passive: true });
    // Mouse support for testing on desktop
    btn.addEventListener('mousedown', (e) => { e.preventDefault(); pressTouchBtn(btn); });
    btn.addEventListener('mouseup', (e) => releaseTouchBtn(btn));
    btn.addEventListener('mouseleave', (e) => releaseTouchBtn(btn));
  });

  function pressTouchBtn(btn) {
    if (!btn) return;
    btn.classList.add('pressed');
    const id = btn.id;
    if (id === 'btn-left') { input.LEFT = true; input.RIGHT = false; }
    else if (id === 'btn-right') { input.RIGHT = true; input.LEFT = false; }
    else if (id === 'btn-jump') { input.UP = true; input.JUMP = true; input.jumpPressed = true; input.jumpHeld = true; }
    else if (id === 'btn-duck') { input.DOWN = true; }
    else if (id === 'btn-attack') { input.ACTION = true; }
  }

  function releaseTouchBtn(btn) {
    if (!btn) return;
    btn.classList.remove('pressed');
    const id = btn.id;
    if (id === 'btn-left') input.LEFT = false;
    else if (id === 'btn-right') input.RIGHT = false;
    else if (id === 'btn-jump') { input.UP = false; input.JUMP = false; input.jumpHeld = false; }
    else if (id === 'btn-duck') input.DOWN = false;
    else if (id === 'btn-attack') input.ACTION = false;
  }
}

// Initialize touch controls after DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupTouchControls);
} else {
  setupTouchControls();
}

// ============ STATE MACHINE ============
function changeState(newState) {
  currentState = newState;
  console.log('[State]', newState);

  switch (newState) {
    case GameState.START:
      showOverlay('DINO RUNNER', 'The Lost Valley — Souls Edition', 'Press SPACE to begin');
      break;
    case GameState.INTRO:
      showOverlay('CHAPTER 1: DESERT', 'The volcano erupts. You run.', 'Press SPACE to enter');
      break;
    case GameState.PLAYING:
      hideOverlay();
      initLevel(currentBiome);
      break;
    case GameState.OVER:
      showOverlay('YOU DIED', `Souls lost: ${souls}<br>Total deaths: ${deathCount + 1}`, 'Press SPACE to try again', true);
      break;
    case GameState.TRANSITION:
      bankedSouls += souls;
      souls = 0;
      showOverlay('BIOME COMPLETE', `Souls banked: ${bankedSouls}`, 'Press SPACE to continue');
      break;
  }
}

function showOverlay(title, text, btnText, isDeath = false) {
  overlayContentEl.innerHTML = `
    <h1>${title}</h1>
    <p>${text}</p>
    <button class="btn" id="overlay-btn">${btnText}</button>
  `;
  overlayEl.classList.add('visible');
  document.getElementById('overlay-btn').onclick = () => {
    overlayEl.classList.remove('visible');
    if (isDeath) {
      deathCount++;
      souls = 0;
      changeState(GameState.INTRO);
    } else if (currentState === GameState.START) {
      changeState(GameState.INTRO);
    } else if (currentState === GameState.INTRO) {
      changeState(GameState.PLAYING);
    } else if (currentState === GameState.TRANSITION) {
      advanceBiome();
    }
  };
}

function hideOverlay() {
  overlayEl.classList.remove('visible');
}

function advanceBiome() {
  const biomes = [Biome.DESERT, Biome.JUNGLE, Biome.CAVES, Biome.VOLCANO];
  const idx = biomes.indexOf(currentBiome);
  if (idx < biomes.length - 1) {
    currentBiome = biomes[idx + 1];
    changeState(GameState.INTRO);
  } else {
    // Game complete
    showOverlay('VICTORY', `You reached the Lost Valley!<br>Total souls: ${bankedSouls}<br>Deaths: ${deathCount}`, 'Play again');
  }
}

// ============ LEVEL INIT ============
function initLevel(biome) {
  level = LevelData[biome];
  const config = BiomeConfig[biome];

  // Spawn player
  const spawn = level.spawn || { x: 100, y: 600 };
  player = new Player(spawn.x, spawn.y);

  // Reset traps
  traps = (level.traps || []).map(t => {
    // Clone trap instances
    if (t instanceof SpikePitTrap) return new SpikePitTrap(t.x, t.y, t.w);
    if (t instanceof CollapsingPlatformTrap) return new CollapsingPlatformTrap(t.x, t.y, t.w);
    if (t instanceof QuicksandTrap) return new QuicksandTrap(t.x, t.y, t.w, t.h);
    if (t instanceof StalactiteTrap) return new StalactiteTrap(t.x, t.y, t.w, t.fallDistance);
    if (t instanceof SwingingBladeTrap) return new SwingingBladeTrap(t.pivotX, t.pivotY, t.length);
    return t;
  });

  // Rising lava for volcano
  if (biome === Biome.VOLCANO) {
    risingLava = new RisingLava(level.height + 100, 20);
  } else {
    risingLava = null;
  }

  // Camera
  camera.x = Math.max(0, player.pos.x - width / dpr / 2);
  camera.y = Math.max(0, player.pos.y - height / dpr / 2);

  // Reset timers
  gameTime = 0;
  distanceTraveled = 0;
  lastFrameTime = performance.now();
  accumulator = 0;
}

// ============ WORLD QUERIES (for player collision) ============
const world = {
  getSolidsInBounds(bounds) {
    const results = [];
    const expanded = { x: bounds.x - 50, y: bounds.y - 50, w: bounds.w + 100, h: bounds.h + 100 };
    for (const solid of level.solids) {
      if (solid.type === TileType.SOLID && aabbOverlap(expanded, solid)) {
        results.push(solid);
      }
    }
    return results;
  },
  getOneWayPlatformsInBounds(bounds) {
    const results = [];
    const expanded = { x: bounds.x - 20, y: bounds.y - 20, w: bounds.w + 40, h: bounds.h + 40 };
    for (const plat of level.oneWayPlatforms) {
      if (aabbOverlap(expanded, plat)) results.push(plat);
    }
    return results;
  }
};

function aabbOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// ============ GAME LOOP ============
function gameLoop(timestamp) {
  const dt = Math.min((timestamp - lastFrameTime) / 1000, 0.1);
  lastFrameTime = timestamp;

  accumulator += dt;
  let subSteps = 0;

  while (accumulator >= FIXED_DT && subSteps < MAX_SUBSTEPS) {
    fixedUpdate(FIXED_DT);
    accumulator -= FIXED_DT;
    subSteps++;
  }

  const alpha = accumulator / FIXED_DT;
  render(alpha);

  requestAnimationFrame(gameLoop);
}

// State transition cooldown (module scope, not reset each frame)
let stateTransitionCooldown = 0;

function fixedUpdate(dt) {
  // Handle state transitions for non-playing states FIRST
  if (currentState === GameState.START || currentState === GameState.INTRO || currentState === GameState.OVER) {
    // Cooldown to prevent rapid transitions
    if (stateTransitionCooldown > 0) {
      stateTransitionCooldown -= dt;
    }

    // SPACE to dismiss overlay from START/INTRO/OVER (use raw input before player consumes it)
    if (input.jumpPressed && stateTransitionCooldown <= 0) {
      console.log('[fixedUpdate] SPACE pressed in state:', currentState);
      stateTransitionCooldown = 0.3; // 300ms cooldown
      if (currentState === GameState.START) changeState(GameState.INTRO);
      else if (currentState === GameState.INTRO) changeState(GameState.PLAYING);
      else if (currentState === GameState.OVER) { deathCount++; souls = 0; changeState(GameState.INTRO); }
    }
    return;
  } else {
    stateTransitionCooldown = 0;
  }

  if (currentState !== GameState.PLAYING && currentState !== GameState.BOSS) return;

  gameTime += dt;

  // Update input for player FIRST (so it can consume jumpPressed for jump buffer)
  player.updateInput(input, dt);
  
  // THEN reset one-frame input flags
  input.jumpPressed = false;

  player.update(dt, world);

  // Update traps
  for (const trap of traps) trap.update(dt);
  if (risingLava) risingLava.update(dt);

  // Check trap collisions
  checkHazards();

  // Check collectibles
  checkCollectibles();

  // Camera follow
  updateCamera(dt);

  // Check biome exit
  if (player.pos.x >= level.width - 200) {
    changeState(GameState.TRANSITION);
  }

  // Update distance
  distanceTraveled = Math.max(distanceTraveled, player.pos.x);

  // Handle pause
  if (input.PAUSE) {
    input.PAUSE = false;
    if (currentState === GameState.PLAYING || currentState === GameState.BOSS) {
      changeState(GameState.PAUSED);
    }
  }
}

function checkHazards() {
  const bounds = player.getBounds();
  const cx = player.pos.x;
  const cy = player.pos.y;

  // Spike pits, collapsing platforms, etc.
  for (const trap of traps) {
    if (trap.isLethal && trap.isLethal(cx, cy)) {
      if (player.takeDamage()) {
        changeState(GameState.OVER);
        return;
      }
    }
  }

  // Rising lava
  if (risingLava && risingLava.isLethal(cx, cy)) {
    if (player.takeDamage()) changeState(GameState.OVER);
  }

  // Fall off world
  if (cy > level.height + 200) {
    if (player.takeDamage()) changeState(GameState.OVER);
  }
}

function checkCollectibles() {
  const bounds = player.getBounds();
  for (let i = level.collectibles.length - 1; i >= 0; i--) {
    const c = level.collectibles[i];
    if (aabbOverlap(bounds, { x: c.x - 8, y: c.y - 8, w: 16, h: 16 })) {
      souls += c.value || 10;
      level.collectibles.splice(i, 1);
      showAchievement(`+${c.value} SOULS`);
    }
  }
}

function updateCamera(dt) {
  const cw = width / dpr;
  const ch = height / dpr;
  const targetX = Math.max(0, Math.min(level.width - cw, player.pos.x - cw / 2));
  const targetY = Math.max(0, Math.min(level.height - ch, player.pos.y - ch / 2));

  camera.x += (targetX - camera.x) * Math.min(1, dt * 8);
  camera.y += (targetY - camera.y) * Math.min(1, dt * 8);

  // Screen shake
  if (camera.shake > 0) {
    camera.shake -= dt;
    camera.shakeIntensity *= 0.9;
    camera.x += (Math.random() - 0.5) * camera.shakeIntensity * 20;
    camera.y += (Math.random() - 0.5) * camera.shakeIntensity * 20;
  }
}

// ============ RENDER ============
function render(alpha) {
  const cw = width / dpr;
  const ch = height / dpr;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cw, ch);

  // State-specific rendering
  if (currentState === GameState.PLAYING || currentState === GameState.BOSS) {
    // Camera transform
    ctx.translate(-camera.x, -camera.y);

    // Background
    drawBackground();

    // Level solids
    drawSolids();

    // One-way platforms
    drawOneWayPlatforms();

    // Traps
    for (const trap of traps) trap.render(ctx, camera, BiomeConfig[currentBiome]);

    // Rising lava
    if (risingLava) risingLava.render(ctx, camera, ch);

    // Collectibles
    drawCollectibles();

    // Player (interpolated)
    if (player) player.render(ctx, camera);

    ctx.restore();

    // UI (screen space)
    drawUI();
  } else {
    // START, INTRO, OVER, TRANSITION, ACHIEVEMENTS, PAUSED - show centered loading/title
    ctx.restore();
    drawLoadingScreen(cw, ch);
  }
}

function drawLoadingScreen(cw, ch) {
  // Dark background
  ctx.fillStyle = '#0d0d0d';
  ctx.fillRect(0, 0, cw, ch);

  // Centered text
  ctx.fillStyle = '#ffd700';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  const fontSize = Math.max(18, Math.min(36, cw / 18));
  ctx.font = `bold ${fontSize}px "Press Start 2P", cursive`;
  ctx.fillText('DINO RUNNER', cw/2, ch/2 - 60);
  
  ctx.font = `${Math.max(12, fontSize * 0.5)}px "Space Mono", monospace`;
  ctx.fillStyle = '#ccc';
  ctx.fillText('The Lost Valley — Souls Edition', cw/2, ch/2 - 10);
  
  ctx.font = `${Math.max(11, fontSize * 0.4)}px "Space Mono", monospace`;
  ctx.fillStyle = '#888';
  if (currentState === GameState.START) {
    ctx.fillText('Press SPACE or tap JUMP to begin', cw/2, ch/2 + 50);
  } else if (currentState === GameState.INTRO) {
    ctx.fillText('Press SPACE or tap JUMP to enter Desert', cw/2, ch/2 + 50);
  } else if (currentState === GameState.OVER) {
    ctx.fillText('Press SPACE or tap JUMP to try again', cw/2, ch/2 + 50);
  } else {
    ctx.fillText('Loading...', cw/2, ch/2 + 50);
  }

  // Crosshair for debugging
  ctx.strokeStyle = 'rgba(255,0,0,0.3)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cw/2 - 30, ch/2);
  ctx.lineTo(cw/2 + 30, ch/2);
  ctx.moveTo(cw/2, ch/2 - 30);
  ctx.lineTo(cw/2, ch/2 + 30);
  ctx.stroke();
}

function drawBackground() {
  const config = BiomeConfig[currentBiome];
  const cw = width / dpr;
  const ch = height / dpr;

  // Gradient sky
  const grad = ctx.createLinearGradient(0, camera.y, 0, camera.y + ch);
  grad.addColorStop(0, config.bgColors[0]);
  grad.addColorStop(0.5, config.bgColors[1]);
  grad.addColorStop(1, config.bgColors[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(camera.x, camera.y, cw, ch);

  // Parallax layers (simple)
  ctx.fillStyle = config.fogColor + '40';
  for (let i = 0; i < 5; i++) {
    const lx = camera.x * 0.1 + i * 400 + gameTime * 10;
    const ly = camera.y + ch * 0.6 + i * 50;
    ctx.fillRect(lx % (cw + 400) - 200, ly, 200, 100);
  }
}

function drawSolids() {
  const config = BiomeConfig[currentBiome];
  for (const solid of level.solids) {
    if (solid.type !== TileType.SOLID) continue;
    ctx.fillStyle = config.groundColor;
    ctx.fillRect(solid.x, solid.y, solid.w, solid.h);
    // Top highlight
    ctx.fillStyle = lighten(config.groundColor, 20);
    ctx.fillRect(solid.x, solid.y, solid.w, 4);
  }
}

function drawOneWayPlatforms() {
  const config = BiomeConfig[currentBiome];
  for (const plat of level.oneWayPlatforms) {
    ctx.fillStyle = config.platformColor;
    ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
    // Top line
    ctx.strokeStyle = lighten(config.platformColor, 30);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plat.x, plat.y);
    ctx.lineTo(plat.x + plat.w, plat.y);
    ctx.stroke();
    // Subtle arrow indicators
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let x = plat.x + 10; x < plat.x + plat.w; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, plat.y + 4);
      ctx.lineTo(x + 4, plat.y + 10);
      ctx.lineTo(x + 8, plat.y + 4);
      ctx.fill();
    }
  }
}

function drawCollectibles() {
  for (const c of level.collectibles) {
    const pulse = 1 + 0.2 * Math.sin(Date.now() / 200);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(pulse, pulse);
    // Soul orb
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 12);
    grad.addColorStop(0, '#ffd700');
    grad.addColorStop(1, '#ff6b35');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    // Inner glow
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawUI() {
  const cw = width / dpr;
  const ch = height / dpr;

  // HUD updates
  scoreEl.textContent = Math.floor(distanceTraveled / 10);
  soulsEl.textContent = souls;
  deathsEl.textContent = deathCount;

  // Jump cooldown indicator
  if (player) {
    const canJump = player.onGround || player.coyoteTimer > 0 || player.onWall;
    jumpCooldownEl.classList.toggle('ready', canJump);
    jumpCooldownEl.classList.toggle('hidden', !canJump && player.state !== PlayerState.JUMP && player.state !== PlayerState.FALL);
  }

  // Stamina bar (draw manually)
  if (player && (player.stamina < PlayerConstants.MAX_STAMINA || input.RUN)) {
    drawStaminaBar();
  }
}

function drawStaminaBar() {
  const cw = width / dpr;
  const barW = 200, barH = 8;
  const x = cw / 2 - barW / 2;
  const y = ch - 40;

  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(x, y, barW, barH);
  ctx.fillStyle = '#ffd700';
  ctx.fillRect(x, y, barW * (player.stamina / PlayerConstants.MAX_STAMINA), barH);
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, barW, barH);
}

function showAchievement(text) {
  achievementToastEl.textContent = text;
  achievementToastEl.classList.add('show');
  setTimeout(() => achievementToastEl.classList.remove('show'), 2500);
}

// ============ UTILS ============
function lighten(hex, percent) {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, (num >> 16) + percent);
  const g = Math.min(255, ((num >> 8) & 0xFF) + percent);
  const b = Math.min(255, (num & 0xFF) + percent);
  return `#${(r << 16 | g << 8 | b).toString(16).padStart(6, '0')}`;
}

// ============ START ============
changeState(GameState.START);
requestAnimationFrame(gameLoop);

// Debug overlay
const debugEl = document.createElement('div');
debugEl.id = 'debug-overlay';
debugEl.style.cssText = 'position:fixed;top:10px;right:10px;background:rgba(0,0,0,0.8);color:#0f0;padding:10px;font-family:monospace;font-size:11px;z-index:1000;pointer-events:none;border:1px solid #0f0;border-radius:4px;';
document.body.appendChild(debugEl);

function updateDebug() {
  if (!player) {
    debugEl.textContent = `State: ${currentState}\nPlayer: not spawned\nBiome: ${currentBiome}`;
    return;
  }
  debugEl.textContent = `State: ${currentState}\nBiome: ${currentBiome}\nPos: ${player.pos.x.toFixed(0)}, ${player.pos.y.toFixed(0)}\nVel: ${player.vel.x.toFixed(0)}, ${player.vel.y.toFixed(0)}\nPState: ${player.state}\nGround: ${player.onGround} Wall: ${player.onWall}\nStamina: ${player.stamina.toFixed(0)}\nInput: L=${input.LEFT} R=${input.RIGHT} U=${input.UP} D=${input.DOWN} RUN=${input.RUN} JP=${input.jumpPressed}\nKeys: ${[...keysDown].join(',')}\nTraps: ${traps.length} Time: ${gameTime.toFixed(1)}`;
}
setInterval(updateDebug, 100);

// Global error handler
window.addEventListener('error', (e) => {
  console.error('Global error:', e.error);
  debugEl.style.background = 'rgba(150,0,0,0.9)';
  debugEl.style.borderColor = '#f00';
  debugEl.textContent += '\n\nERROR: ' + (e.error?.message || e.message);
});

console.log('[Dino Runner] Initialized. State:', currentState);
