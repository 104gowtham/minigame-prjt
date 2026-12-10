/**
 * Terrain — Biome configs, level data, collision, trap spawning
 * All levels are HAND-CRAFTED (not procedural) for fair design
 */

export const Biome = {
  DESERT: 'desert',
  JUNGLE: 'jungle',
  CAVES: 'caves',
  VOLCANO: 'volcano'
};

export const TileType = {
  SOLID: 'solid',           // Standard ground
  ONE_WAY: 'oneWay',        // Jump-through platform
  SPIKE_PIT: 'spikePit',    // Telegraphing spike trap
  COLLAPSING: 'collapsing', // Crumbling platform
  QUICKSAND: 'quicksand',   // Slowing sand
  LAVA: 'lava',             // Rising lava (dynamic)
  VINE_TRAP: 'vineTrap',    // Snapping vine
  CRYSTAL: 'crystal',       // Shattering crystal
  GEYSER: 'geyser',         // Erupting steam vent
  ICE: 'ice',               // Slippery (unused in biomes but available)
  CONVEYOR: 'conveyor',     // Moving platform (horizontal)
};

/** Base trap class — ALL traps must implement telegraph() */
export class Trap {
  constructor(x, y, w, h, type) {
    this.x = x; this.y = y; this.w = w; this.h = h;
    this.type = type;
    this.active = false;       // Currently lethal
    this.telegraphing = false; // Warning phase
    this.telegraphTimer = 0;
    this.telegraphDuration = 1.0; // Base, overridden per trap
    this.cycleTimer = 0;
    this.cycleDuration = 4.0;  // Full cycle time
    this.warningAlpha = 0;
  }

  /** Override: start telegraph animation */
  startTelegraph() {
    this.telegraphing = true;
    this.telegraphTimer = this.telegraphDuration;
    this.warningAlpha = 0;
  }

  /** Override: become lethal */
  activate() {
    this.telegraphing = false;
    this.active = true;
  }

  /** Override: reset to safe */
  deactivate() {
    this.active = false;
  }

  update(dt) {
    this.cycleTimer += dt;

    if (this.telegraphing) {
      this.telegraphTimer -= dt;
      this.warningAlpha = 1 - this.telegraphTimer / this.telegraphDuration;
      if (this.telegraphTimer <= 0) this.activate();
    } else if (this.active) {
      // Stay active for portion of cycle
      const activePortion = 0.4; // 40% of cycle
      if (this.cycleTimer >= this.cycleDuration * activePortion) {
        this.deactivate();
        if (this.cycleTimer >= this.cycleDuration) this.cycleTimer = 0;
      }
    } else {
      // Wait for next cycle, then telegraph
      const waitPortion = 0.6;
      if (this.cycleTimer >= this.cycleDuration * waitPortion) {
        this.startTelegraph();
      }
    }
  }

  /** Check if point is in lethal zone */
  isLethal(x, y) {
    return this.active && x >= this.x && x <= this.x + this.w && y >= this.y && y <= this.y + this.h;
  }

  /** Render telegraph + active state */
  render(ctx, camera, biomeColors) {
    const x = this.x - camera.x;
    const y = this.y - camera.y;

    if (this.telegraphing) {
      // Warning pulse
      ctx.save();
      ctx.globalAlpha = 0.4 + 0.3 * Math.sin(Date.now() / 80);
      ctx.fillStyle = '#ff3300';
      ctx.fillRect(x, y, this.w, this.h);
      // Outline
      ctx.strokeStyle = '#ffaa00';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, this.w, this.h);
      // Dust particles
      for (let i = 0; i < 3; i++) {
        const px = x + Math.random() * this.w;
        const py = y + Math.random() * this.h;
        ctx.fillStyle = `rgba(255,170,0,${0.5 * this.warningAlpha})`;
        ctx.fillRect(px, py, 2, 2);
      }
      ctx.restore();
    } else if (this.active) {
      // Lethal state
      ctx.fillStyle = '#cc0000';
      ctx.fillRect(x, y, this.w, this.h);
      ctx.fillStyle = '#ff3300';
      // Animated danger pattern
      for (let i = 0; i < this.w; i += 8) {
        const h = 4 + Math.sin(Date.now() / 100 + i) * 3;
        ctx.fillRect(x + i, y + this.h - h, 4, h);
      }
    } else {
      // Dormant - subtle hint
      ctx.fillStyle = 'rgba(255,50,0,0.15)';
      ctx.fillRect(x, y, this.w, this.h);
    }
  }
}

/** Spike Pit — extends from floor */
export class SpikePitTrap extends Trap {
  constructor(x, y, w) {
    super(x, y, w, 24, TileType.SPIKE_PIT);
    this.telegraphDuration = 1.2;
    this.cycleDuration = 5.0;
    this.spikeHeight = 0;
  }

  activate() {
    super.activate();
    this.spikeHeight = this.h;
  }

  deactivate() {
    super.deactivate();
    this.spikeHeight = 0;
  }

  update(dt) {
    super.update(dt);
    // Animate spikes rising/falling
    if (this.telegraphing) {
      this.spikeHeight = (1 - this.telegraphTimer / this.telegraphDuration) * this.h * 0.3;
    } else if (this.active) {
      this.spikeHeight = this.h;
    } else {
      this.spikeHeight = Math.max(0, this.spikeHeight - dt * 300);
    }
  }

  isLethal(x, y) {
    return this.spikeHeight > 4 && x >= this.x && x <= this.x + this.w && y >= this.y + this.h - this.spikeHeight && y <= this.y + this.h;
  }

  render(ctx, camera) {
    const x = this.x - camera.x;
    const y = this.y - camera.y;

    // Base pit
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(x, y, this.w, this.h);

    // Spikes
    const spikes = Math.floor(this.w / 12);
    for (let i = 0; i < spikes; i++) {
      const sx = x + i * 12 + 6;
      const h = this.spikeHeight;
      if (h > 2) {
        const spikeColor = this.active ? '#cc0000' : this.telegraphing ? '#ff6600' : '#333';
        ctx.fillStyle = spikeColor;
        ctx.beginPath();
        ctx.moveTo(sx, y + this.h);
        ctx.lineTo(sx - 5, y + this.h - h);
        ctx.lineTo(sx + 5, y + this.h - h);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Telegraph dust
    if (this.telegraphing) {
      ctx.save();
      ctx.globalAlpha = this.warningAlpha * 0.6;
      ctx.fillStyle = '#ffaa00';
      for (let i = 0; i < 5; i++) {
        ctx.fillRect(x + Math.random() * this.w, y + this.h - 4, 3, 3);
      }
      ctx.restore();
    }
  }
}

/** Collapsing Platform — crumbles after telegraph */
export class CollapsingPlatformTrap extends Trap {
  constructor(x, y, w) {
    super(x, y, w, 16, TileType.COLLAPSING);
    this.telegraphDuration = 1.5;
    this.cycleDuration = 6.0; // One-time use per life
    this.crumbleProgress = 0;
    this.triggered = false;
    this.respawnTimer = 0;
  }

  startTelegraph() {
    if (this.triggered) return; // Already used
    super.startTelegraph();
  }

  activate() {
    super.activate();
    this.triggered = true;
  }

  deactivate() {
    // Once collapsed, stays gone until respawn (checkpoint)
    this.active = false;
    this.crumbleProgress = 1;
    this.respawnTimer = 30; // 30s for checkpoint respawn
  }

  update(dt) {
    if (this.triggered && !this.active) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.triggered = false;
        this.crumbleProgress = 0;
        this.cycleTimer = 0;
      }
      return;
    }
    super.update(dt);

    if (this.active) {
      this.crumbleProgress = Math.min(1, this.crumbleProgress + dt * 2); // Crumble over 0.5s
    }
  }

  isLethal(x, y) {
    // Not lethal directly, but falling through kills via pit below
    return false;
  }

  isSolid() {
    return !this.triggered || this.crumbleProgress < 1;
  }

  render(ctx, camera) {
    const x = this.x - camera.x;
    const y = this.y - camera.y;

    if (!this.isSolid()) return; // Gone

    // Cracks during telegraph
    if (this.telegraphing) {
      ctx.save();
      ctx.strokeStyle = '#ff6600';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const cx = x + (i + 0.5) * this.w / 4;
        const cy = y + this.h / 2;
        const len = this.warningAlpha * 12;
        ctx.beginPath();
        ctx.moveTo(cx - len, cy - len);
        ctx.lineTo(cx + len, cy + len);
        ctx.stroke();
      }
      // Creak sound would play here (via audio.js)
      ctx.restore();
    }

    // Platform body
    const intact = 1 - this.crumbleProgress;
    ctx.fillStyle = this.telegraphing ? '#886644' : '#6a5a4a';
    ctx.fillRect(x, y, this.w * intact, this.h);

    // Crumbling particles
    if (this.active) {
      ctx.fillStyle = '#5a4a3a';
      for (let i = 0; i < 8 * this.crumbleProgress; i++) {
        const px = x + Math.random() * this.w;
        const py = y + this.h + Math.random() * 20 * this.crumbleProgress;
        ctx.fillRect(px, py, 2, 2);
      }
    }
  }
}

/** Quicksand — slows movement, not instant death */
export class QuicksandTrap extends Trap {
  constructor(x, y, w, h) {
    super(x, y, w, h, TileType.QUICKSAND);
    this.telegraphDuration = 0; // Always visible, no cycle
    this.cycleDuration = 0;
    this.sinkOffset = 0;
  }

  update(dt) {
    this.sinkOffset = Math.sin(Date.now() / 400) * 2;
  }

  isLethal(x, y) { return false; } // Not lethal

  getSlowFactor() { return 0.25; } // 25% speed

  render(ctx, camera) {
    const x = this.x - camera.x;
    const y = this.y - camera.y + this.sinkOffset;

    ctx.fillStyle = '#c9b896';
    ctx.fillRect(x, y, this.w, this.h);

    // Ripple effect
    ctx.strokeStyle = 'rgba(200,180,150,0.4)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const ry = y + i * this.h / 3 + Math.sin(Date.now() / 300 + i) * 2;
      ctx.beginPath();
      ctx.moveTo(x, ry);
      ctx.lineTo(x + this.w, ry);
      ctx.stroke();
    }

    // Subtle warning particles
    if (Math.random() < 0.05) {
      ctx.fillStyle = 'rgba(255,200,100,0.5)';
      ctx.fillRect(x + Math.random() * this.w, y + Math.random() * this.h, 2, 2);
    }
  }
}

/** Rising Lava — constant visible rise */
export class RisingLava {
  constructor(y, speed = 15) {
    this.y = y; // Current Y position
    this.targetY = y;
    this.speed = speed; // px/s
    this.glowIntensity = 0;
    this.active = true;
  }

  setTarget(y) { this.targetY = y; }

  update(dt) {
    if (this.y > this.targetY) {
      this.y = Math.max(this.targetY, this.y - this.speed * dt);
    }
    this.glowIntensity = 0.5 + 0.3 * Math.sin(Date.now() / 200);
  }

  isLethal(x, y) {
    return this.active && y >= this.y;
  }

  render(ctx, camera, canvasHeight) {
    const y = this.y - camera.y;
    if (y > canvasHeight) return;

    // Lava body
    const grad = ctx.createLinearGradient(0, y, 0, y + 100);
    grad.addColorStop(0, '#ff3300');
    grad.addColorStop(0.5, '#ff6600');
    grad.addColorStop(1, '#cc2200');
    ctx.fillStyle = grad;
    ctx.fillRect(-camera.x, y, camera.x + 2000, canvasHeight - y + 100);

    // Glow line at surface
    ctx.strokeStyle = `rgba(255,200,0,${this.glowIntensity})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-camera.x, y);
    ctx.lineTo(camera.x + 2000, y);
    ctx.stroke();

    // Bubbles
    ctx.fillStyle = `rgba(255,150,0,${0.4 * this.glowIntensity})`;
    for (let i = 0; i < 15; i++) {
      const bx = -camera.x + (Math.random() * 2000);
      const by = y + Math.random() * 50;
      const r = 2 + Math.random() * 6;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rumble telegraph: screen shake handled in main
  }
}

/** Falling Stalactites (Crystal Caves) */
export class StalactiteTrap extends Trap {
  constructor(x, y, w, fallDistance) {
    super(x, y, w, 32, TileType.CRYSTAL);
    this.fallDistance = fallDistance;
    this.fallen = false;
    this.fallSpeed = 0;
    this.telegraphDuration = 1.8;
    this.cycleDuration = 8.0;
    this.shadowAlpha = 0;
  }

  startTelegraph() {
    if (this.fallen) return;
    super.startTelegraph();
  }

  activate() {
    super.activate();
    this.fallSpeed = 0;
  }

  deactivate() {
    super.deactivate();
    this.fallen = true;
  }

  update(dt) {
    if (this.fallen) return;
    super.update(dt);

    if (this.active) {
      this.fallSpeed += 2000 * dt; // Accelerate down
      this.y += this.fallSpeed * dt;
      if (this.y >= this.y + this.fallDistance) { // Actually track from start
        this.deactivate();
      }
    }
  }

  isLethal(x, y) {
    if (this.fallen) return false; // Already on ground, solid
    return this.active && x >= this.x && x <= this.x + this.w && y >= this.y && y <= this.y + this.h;
  }

  render(ctx, camera) {
    const x = this.x - camera.x;
    const y = this.y - camera.y;

    // Shadow on ground during telegraph
    if (this.telegraphing && !this.fallen) {
      ctx.save();
      ctx.globalAlpha = this.warningAlpha * 0.5;
      ctx.fillStyle = '#000';
      ctx.fillRect(x, camera.canvasHeight - 100, this.w, 8); // Ground level shadow
      ctx.restore();
    }

    // Stalactite body
    ctx.fillStyle = this.fallen ? '#5a5a7a' : this.telegraphing ? '#7a7a9a' : '#6a6a8a';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + this.w / 2, y + this.h);
    ctx.lineTo(x + this.w, y);
    ctx.closePath();
    ctx.fill();

    // Crystalline facets
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + this.w / 2, y);
    ctx.lineTo(x + this.w / 2, y + this.h);
    ctx.stroke();
  }
}

/** Swinging Blade / Pendulum */
export class SwingingBladeTrap {
  constructor(x, y, length, angleRange = Math.PI / 3, speed = 1.2) {
    this.pivotX = x;
    this.pivotY = y;
    this.length = length;
    this.angleRange = angleRange;
    this.speed = speed;
    this.phase = 0;
    this.bladeW = 40;
    this.bladeH = 12;
  }

  update(dt) {
    this.phase += this.speed * dt;
  }

  getBladePos() {
    const angle = Math.sin(this.phase) * this.angleRange;
    return {
      x: this.pivotX + Math.sin(angle) * this.length,
      y: this.pivotY + Math.cos(angle) * this.length,
      angle
    };
  }

  isLethal(x, y) {
    const pos = this.getBladePos();
    const dx = x - pos.x;
    const dy = y - pos.y;
    // Rotated rectangle check (simplified: AABB)
    return Math.abs(dx) < this.bladeW / 2 && Math.abs(dy) < this.bladeH / 2;
  }

  render(ctx, camera) {
    const pos = this.getBladePos();
    const px = pos.x - camera.x;
    const py = pos.y - camera.y;
    const pivotX = this.pivotX - camera.x;
    const pivotY = this.pivotY - camera.y;

    // Chain/rope
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pivotX, pivotY);
    ctx.lineTo(px, py);
    ctx.stroke();

    // Pivot
    ctx.fillStyle = '#333';
    ctx.beginPath();
    ctx.arc(pivotX, pivotY, 6, 0, Math.PI * 2);
    ctx.fill();

    // Blade
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(pos.angle);
    // Blade body
    const grad = ctx.createLinearGradient(-this.bladeW/2, 0, this.bladeW/2, 0);
    grad.addColorStop(0, '#666');
    grad.addColorStop(0.5, '#ccc');
    grad.addColorStop(1, '#666');
    ctx.fillStyle = grad;
    ctx.fillRect(-this.bladeW/2, -this.bladeH/2, this.bladeW, this.bladeH);
    // Edge highlight
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(-this.bladeW/2, -this.bladeH/2, this.bladeW, this.bladeH);
    ctx.restore();

    // Whoosh particles at extremes
    if (Math.abs(Math.sin(this.phase)) > 0.95) {
      ctx.fillStyle = 'rgba(200,200,200,0.6)';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(px + (Math.random()-0.5)*20, py + (Math.random()-0.5)*10, 3, 3);
      }
    }
  }
}

/** Biome Configurations — Color palettes & level data references */
export const BiomeConfig = {
  [Biome.DESERT]: {
    name: 'Desert',
    bgColors: ['#1a1510', '#2a2015', '#3a2a1a'],
    groundColor: '#c9b896',
    platformColor: '#b8a078',
    accentColor: '#d4a574',
    fogColor: '#3a2a1a',
    traps: [TileType.SPIKE_PIT, TileType.COLLAPSING, TileType.QUICKSAND],
    ambientSound: 'wind'
  },
  [Biome.JUNGLE]: {
    name: 'Jungle',
    bgColors: ['#0a150a', '#102510', '#1a351a'],
    groundColor: '#2d5a27',
    platformColor: '#3d6a37',
    accentColor: '#4d8a47',
    fogColor: '#1a351a',
    traps: [TileType.VINE_TRAP, TileType.COLLAPSING, TileType.SPIKE_PIT],
    ambientSound: 'jungle'
  },
  [Biome.CAVES]: {
    name: 'Crystal Caves',
    bgColors: ['#0a0a15', '#151025', '#251a3a'],
    groundColor: '#4a4a6a',
    platformColor: '#5a5a7a',
    accentColor: '#7a7a9a',
    fogColor: '#251a3a',
    traps: [TileType.CRYSTAL, TileType.COLLAPSING, TileType.SPIKE_PIT],
    ambientSound: 'dripping'
  },
  [Biome.VOLCANO]: {
    name: 'Volcano Rim',
    bgColors: ['#1a0a05', '#2a150a', '#3a2010'],
    groundColor: '#5a2a1a',
    platformColor: '#6a3a2a',
    accentColor: '#ff4400',
    fogColor: '#3a2010',
    traps: [TileType.SPIKE_PIT, TileType.COLLAPSING, 'lava', 'geyser'],
    ambientSound: 'rumble'
  }
};

/** Level Data — Hand-crafted per biome (simplified for scaffold) */
export const LevelData = {
  [Biome.DESERT]: {
    width: 4000,
    height: 800,
    spawn: { x: 100, y: 600 },
    solids: [
      // Ground
      { x: 0, y: 720, w: 4000, h: 80, type: TileType.SOLID },
      // Platforms
      { x: 300, y: 580, w: 120, h: 20, type: TileType.ONE_WAY },
      { x: 550, y: 480, w: 100, h: 20, type: TileType.ONE_WAY },
      { x: 800, y: 400, w: 140, h: 20, type: TileType.ONE_WAY },
      { x: 1100, y: 320, w: 120, h: 20, type: TileType.ONE_WAY },
      { x: 1400, y: 260, w: 100, h: 20, type: TileType.ONE_WAY },
      // Higher route
      { x: 1700, y: 480, w: 200, h: 20, type: TileType.SOLID },
      { x: 2000, y: 400, w: 150, h: 20, type: TileType.ONE_WAY },
      { x: 2300, y: 320, w: 120, h: 20, type: TileType.ONE_WAY },
      { x: 2600, y: 240, w: 100, h: 20, type: TileType.ONE_WAY },
      // Ground continues
      { x: 1700, y: 720, w: 2300, h: 80, type: TileType.SOLID },
    ],
    traps: [
      new SpikePitTrap(600, 720, 80),
      new SpikePitTrap(1200, 720, 100),
      new CollapsingPlatformTrap(900, 500, 80),
      new CollapsingPlatformTrap(1500, 420, 100),
      new QuicksandTrap(1800, 700, 200, 40),
      new QuicksandTrap(2500, 700, 150, 40),
    ],
    oneWayPlatforms: [
      { x: 300, y: 580, w: 120, h: 20 },
      { x: 550, y: 480, w: 100, h: 20 },
      { x: 800, y: 400, w: 140, h: 20 },
      { x: 1100, y: 320, w: 120, h: 20 },
      { x: 1400, y: 260, w: 100, h: 20 },
      { x: 2000, y: 400, w: 150, h: 20 },
      { x: 2300, y: 320, w: 120, h: 20 },
      { x: 2600, y: 240, w: 100, h: 20 },
    ],
    collectibles: [
      { x: 400, y: 540, type: 'soul', value: 10 },
      { x: 650, y: 440, type: 'soul', value: 10 },
      { x: 950, y: 360, type: 'soul', value: 15 },
      { x: 1200, y: 280, type: 'soul', value: 15 },
      { x: 1550, y: 220, type: 'soul', value: 20 },
    ],
    boss: { x: 3500, y: 400, type: 'sandWorm' }
  },
  // Other biomes scaffolded similarly...
  [Biome.JUNGLE]: { width: 4000, height: 800, spawn: { x: 100, y: 600 }, solids: [], traps: [], oneWayPlatforms: [], collectibles: [], boss: { x: 3500, y: 400, type: 'guardian' } },
  [Biome.CAVES]: { width: 4000, height: 800, spawn: { x: 100, y: 500 }, solids: [], traps: [], oneWayPlatforms: [], collectibles: [], boss: { x: 3500, y: 300, type: 'crystalGolem' } },
  [Biome.VOLCANO]: { width: 4000, height: 800, spawn: { x: 100, y: 600 }, solids: [], traps: [], oneWayPlatforms: [], collectibles: [], boss: { x: 3500, y: 400, type: 'magmaWyrm' } }
};
