/**
 * Dino Runner: The Lost Valley — Template Ready
 * Canvas + UI structure in place. Game logic not yet implemented.
 */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

let width = 0, height = 0, dpr = 1;

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = canvas.width = Math.floor(window.innerWidth * dpr);
  height = canvas.height = Math.floor(window.innerHeight * dpr);
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  ctx.scale(dpr, dpr);
  drawPlaceholder();
}
window.addEventListener('resize', resize);
resize();

function drawPlaceholder() {
  const cw = canvas.width / dpr;
  const ch = canvas.height / dpr;
  ctx.clearRect(0, 0, cw, ch);
  
  // Dark vignette background
  const grad = ctx.createRadialGradient(cw/2, ch/2, 0, cw/2, ch/2, Math.max(cw, ch));
  grad.addColorStop(0, '#1a1a1a');
  grad.addColorStop(1, '#050505');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);
  
  // Title
  ctx.font = 'bold 24px "Press Start 2P", cursive';
  ctx.fillStyle = '#ffd700';
  ctx.textAlign = 'center';
  ctx.fillText('DINO RUNNER', cw/2, ch/2 - 40);
  
  // Subtitle
  ctx.font = '12px "Space Mono", monospace';
  ctx.fillStyle = '#888';
  ctx.fillText('The Lost Valley — Souls Edition', cw/2, ch/2 - 10);
  
  // Status
  ctx.font = '11px "Space Mono", monospace';
  ctx.fillStyle = '#555';
  ctx.fillText('Template ready — game logic pending', cw/2, ch/2 + 30);
  ctx.fillText('Edit main.js to implement', cw/2, ch/2 + 50);
}

// Show UI shell
document.getElementById('ui').classList.remove('hidden');

// Expose basic API for future implementation
window.DinoRunner = {
  canvas, ctx,
  get width() { return canvas.width / dpr; },
  get height() { return canvas.height / dpr; },
  resize,
  states: {
    START: 'start', INTRO: 'intro', PLAYING: 'playing',
    BOSS: 'boss', TRANSITION: 'transition', OVER: 'over', ACHIEVEMENTS: 'achievements'
  }
};

console.log('[Dino Runner] Template loaded. Canvas ready.', window.DinoRunner);
