/**
 * Player — Precision platformer movement (Celeste-inspired)
 * Manual control: left/right, jump (variable height), duck/slide
 */

export const PlayerState = {
  IDLE: 'idle',
  WALK: 'walk',
  RUN: 'run',
  JUMP: 'jump',
  FALL: 'fall',
  WALL_SLIDE: 'wallSlide',
  SLIDE: 'slide',
  DUCK: 'duck',
  DEAD: 'dead'
};

export const PlayerConstants = {
  // Movement
  WALK_SPEED: 120,       // px/s
  RUN_SPEED: 220,        // px/s (with Shift)
  ACCELERATION: 1800,    // px/s²
  DECELERATION: 2400,    // px/s² (ground)
  AIR_ACCELERATION: 900, // px/s²
  AIR_DECELERATION: 300, // px/s²

  // Jump
  JUMP_VELOCITY: -380,   // px/s (tap)
  MAX_JUMP_VELOCITY: -520, // px/s (hold)
  JUMP_HOLD_TIME: 0.18,  // s to reach max height
  COYOTE_TIME: 0.1,      // s after leaving ground
  JUMP_BUFFER: 0.1,      // s before landing

  // Gravity
  GRAVITY: 1400,         // px/s²
  MAX_FALL_SPEED: 600,   // px/s
  WALL_SLIDE_SPEED: 120, // px/s

  // Slide
  SLIDE_SPEED: 300,      // px/s initial
  SLIDE_DECEL: 800,      // px/s²
  SLIDE_DURATION: 0.5,   // s

  // Dimensions (px)
  WIDTH: 24,
  HEIGHT: 32,
  DUCK_HEIGHT: 18,
  SLIDE_HEIGHT: 14,

  // Stamina
  MAX_STAMINA: 100,
  STAMINA_REGEN: 25,     // /s
  RUN_COST: 30,          // /s
  SLIDE_COST: 20,        // per slide
  WALL_JUMP_COST: 15,
};

export class Player {
  constructor(x, y) {
    this.pos = { x, y };
    this.vel = { x: 0, y: 0 };
    this.state = PlayerState.IDLE;
    this.facing = 1; // 1 = right, -1 = left
    this.onGround = false;
    this.onWall = false;
    this.wallSide = 0; // -1 = left, 1 = right

    // Jump buffering
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.jumpHeld = false;
    this.jumpTime = 0;
    this.variableJumping = false;

    // Slide
    this.slideTimer = 0;
    this.wasSliding = false;

    // Stamina
    this.stamina = PlayerConstants.MAX_STAMINA;

    // Invincibility (for shield power-up)
    this.invincible = false;
    this.invincibleTimer = 0;

    // Visual
    this.animFrame = 0;
    this.animTimer = 0;
    this.squash = 1; // for jump squash/stretch
  }

  /** Update input state from input manager */
  updateInput(input, dt) {
    this.input = input;

    // Jump buffer
    if (input.jumpPressed) this.jumpBufferTimer = PlayerConstants.JUMP_BUFFER;
    else this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    // Jump hold for variable height
    this.jumpHeld = input.jumpHeld;

    // Coyote time
    if (this.onGround) this.coyoteTimer = PlayerConstants.COYOTE_TIME;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
  }

  update(dt, world) {
    if (this.state === PlayerState.DEAD) return;

    // Invincibility frames
    if (this.invincible) {
      this.invincibleTimer = Math.max(0, this.invincibleTimer - dt);
      if (this.invincibleTimer <= 0) this.invincible = false;
    }

    // Handle slide FIRST so it takes precedence over movement
    this.handleSlide(dt);
    
    // Only handle movement if not sliding
    if (this.state !== PlayerState.SLIDE) {
      this.handleMovement(dt);
    }
    
    this.handleJump(dt);
    this.applyGravity(dt);
    this.checkCollisions(world);
    this.updateState();
    this.updateAnimation(dt);
    this.updateStamina(dt);
  }

  handleMovement(dt) {
    const { LEFT, RIGHT, RUN } = this.input;
    const targetSpeed = RUN ? PlayerConstants.RUN_SPEED : PlayerConstants.WALK_SPEED;
    const accel = this.onGround ? PlayerConstants.ACCELERATION : PlayerConstants.AIR_ACCELERATION;
    const decel = this.onGround ? PlayerConstants.DECELERATION : PlayerConstants.AIR_DECELERATION;

    let dir = 0;
    if (LEFT) dir -= 1;
    if (RIGHT) dir += 1;

    if (dir !== 0) {
      this.facing = dir;
      // Accelerate toward target
      const targetVel = dir * targetSpeed;
      const diff = targetVel - this.vel.x;
      const maxChange = accel * dt;
      if (Math.abs(diff) <= maxChange) this.vel.x = targetVel;
      else this.vel.x += Math.sign(diff) * maxChange;

      // Stamina drain for running
      if (RUN && this.onGround && this.stamina > 0) {
        this.stamina = Math.max(0, this.stamina - PlayerConstants.RUN_COST * dt);
      }
    } else {
      // Decelerate
      const maxChange = decel * dt;
      if (Math.abs(this.vel.x) <= maxChange) this.vel.x = 0;
      else this.vel.x -= Math.sign(this.vel.x) * maxChange;
    }
  }

  handleJump(dt) {
    const canJump = this.onGround || this.coyoteTimer > 0 || this.onWall;
    const jumpBuffered = this.jumpBufferTimer > 0;

    // Wall jump
    if (this.onWall && !this.onGround && jumpBuffered && this.stamina >= PlayerConstants.WALL_JUMP_COST) {
      this.vel.y = PlayerConstants.JUMP_VELOCITY * 1.1;
      this.vel.x = -this.wallSide * PlayerConstants.RUN_SPEED * 0.8;
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.stamina -= PlayerConstants.WALL_JUMP_COST;
      this.variableJumping = true;
      this.jumpTime = 0;
      this.squash = 0.6;
      return;
    }

    // Ground jump
    if (canJump && jumpBuffered && !this.onWall) {
      this.vel.y = PlayerConstants.JUMP_VELOCITY;
      this.jumpBufferTimer = 0;
      this.coyoteTimer = 0;
      this.variableJumping = true;
      this.jumpTime = 0;
      this.squash = 0.6;
      return;
    }

    // Variable jump height: cut velocity if released early
    if (this.variableJumping && !this.jumpHeld && this.vel.y < 0) {
      this.vel.y *= 0.4; // cutoff
      this.variableJumping = false;
    }

    // Continue boosting while held
    if (this.variableJumping && this.jumpHeld) {
      this.jumpTime += dt;
      if (this.jumpTime < PlayerConstants.JUMP_HOLD_TIME) {
        // Boost toward max velocity
        const targetV = PlayerConstants.MAX_JUMP_VELOCITY;
        const diff = targetV - this.vel.y;
        this.vel.y += diff * 0.3; // smooth approach
      } else {
        this.variableJumping = false;
      }
    }
  }

  handleSlide(dt) {
    const { DOWN, LEFT, RIGHT } = this.input;
    const moving = LEFT || RIGHT;
    const moveDir = RIGHT ? 1 : LEFT ? -1 : 0;

    // Start slide - use movement direction, not facing
    if (DOWN && moving && this.onGround && this.state !== PlayerState.SLIDE && this.stamina >= PlayerConstants.SLIDE_COST) {
      this.state = PlayerState.SLIDE;
      this.vel.x = moveDir * PlayerConstants.SLIDE_SPEED;
      this.facing = moveDir; // Update facing to slide direction
      this.slideTimer = PlayerConstants.SLIDE_DURATION;
      this.stamina -= PlayerConstants.SLIDE_COST;
      this.squash = 0.5;
      this.wasSliding = true;
      return;
    }

    // Continue slide
    if (this.state === PlayerState.SLIDE) {
      this.slideTimer -= dt;
      // Decelerate during slide
      const maxChange = PlayerConstants.SLIDE_DECEL * dt;
      if (Math.abs(this.vel.x) <= maxChange) this.vel.x = 0;
      else this.vel.x -= Math.sign(this.vel.x) * maxChange;

      // Exit slide: timer expired OR airborne OR hit wall
      if (this.slideTimer <= 0 || !this.onGround || this.onWall) {
        this.state = PlayerState.IDLE;
        this.wasSliding = false;
      }
    }

    // Duck (standing still + down)
    if (DOWN && !moving && this.onGround) {
      this.state = PlayerState.DUCK;
    } else if (this.state === PlayerState.DUCK && !DOWN) {
      // Exit duck when DOWN released
      this.state = PlayerState.IDLE;
    }
  }

  applyGravity(dt) {
    if (!this.onGround) {
      this.vel.y += PlayerConstants.GRAVITY * dt;
      this.vel.y = Math.min(this.vel.y, PlayerConstants.MAX_FALL_SPEED);
    }

    // Wall slide gravity reduction
    if (this.onWall && !this.onGround && this.vel.y > 0) {
      this.vel.y = Math.min(this.vel.y, PlayerConstants.WALL_SLIDE_SPEED);
    }
  }

  checkCollisions(world) {
    // Broad phase: get nearby solid tiles/entities
    const bounds = this.getBounds();
    const solids = world.getSolidsInBounds(bounds);

    // Reset collision flags
    this.onGround = false;
    this.onWall = false;
    this.wallSide = 0;

    // X-axis collision
    this.pos.x += this.vel.x * (1/60); // fixed step for stability
    const xBounds = this.getBounds();
    for (const solid of solids) {
      if (this.aabbOverlap(xBounds, solid)) {
        if (this.vel.x > 0) {
          this.pos.x = solid.x - this.getWidth() / 2 - 0.01;
          this.vel.x = 0;
          this.onWall = true;
          this.wallSide = 1;
        } else if (this.vel.x < 0) {
          this.pos.x = solid.x + solid.w + this.getWidth() / 2 + 0.01;
          this.vel.x = 0;
          this.onWall = true;
          this.wallSide = -1;
        }
      }
    }

    // Y-axis collision
    this.pos.y += this.vel.y * (1/60);
    const yBounds = this.getBounds();
    for (const solid of solids) {
      if (this.aabbOverlap(yBounds, solid)) {
        if (this.vel.y > 0) {
          // Landing on top
          this.pos.y = solid.y - this.getHeight() / 2 - 0.01;
          this.vel.y = 0;
          this.onGround = true;
          this.variableJumping = false;
        } else if (this.vel.y < 0) {
          // Hit ceiling
          this.pos.y = solid.y + solid.h + this.getHeight() / 2 + 0.01;
          this.vel.y = 0;
        }
      }
    }

    // One-way platforms (drop through with DOWN)
    if (this.input.DOWN && this.vel.y >= 0) {
      const platforms = world.getOneWayPlatformsInBounds(bounds);
      for (const plat of platforms) {
        const prevY = this.pos.y - this.vel.y * (1/60);
        const prevBottom = prevY + this.getHeight() / 2;
        if (prevBottom <= plat.y && this.pos.y + this.getHeight() / 2 >= plat.y) {
          // Land on platform
          this.pos.y = plat.y - this.getHeight() / 2 - 0.01;
          this.vel.y = 0;
          this.onGround = true;
          this.variableJumping = false;
        }
      }
    }
  }

  getWidth() {
    if (this.state === PlayerState.SLIDE) return PlayerConstants.WIDTH * 1.5;
    return PlayerConstants.WIDTH;
  }

  getHeight() {
    switch (this.state) {
      case PlayerState.DUCK: return PlayerConstants.DUCK_HEIGHT;
      case PlayerState.SLIDE: return PlayerConstants.SLIDE_HEIGHT;
      default: return PlayerConstants.HEIGHT;
    }
  }

  getBounds() {
    const w = this.getWidth();
    const h = this.getHeight();
    return {
      x: this.pos.x - w / 2,
      y: this.pos.y - h / 2,
      w, h
    };
  }

  aabbOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  updateState() {
    if (this.state === PlayerState.DEAD || this.state === PlayerState.SLIDE || this.state === PlayerState.DUCK) return;

    if (!this.onGround) {
      if (this.onWall && this.vel.y >= 0) this.state = PlayerState.WALL_SLIDE;
      else if (this.vel.y < 0) this.state = PlayerState.JUMP;
      else this.state = PlayerState.FALL;
    } else {
      if (Math.abs(this.vel.x) > 10) this.state = this.input.RUN ? PlayerState.RUN : PlayerState.WALK;
      else this.state = PlayerState.IDLE;
    }
  }

  updateAnimation(dt) {
    this.animTimer += dt;
    const speed = this.state === PlayerState.RUN ? 10 : this.state === PlayerState.WALK ? 8 : 0;
    if (speed > 0 && this.animTimer > 1/speed) {
      this.animFrame = (this.animFrame + 1) % 4;
      this.animTimer = 0;
    }

    // Squash/stretch recovery
    this.squash += (1 - this.squash) * Math.min(15 * dt, 1);
  }

  updateStamina(dt) {
    if (this.stamina < PlayerConstants.MAX_STAMINA) {
      this.stamina = Math.min(PlayerConstants.MAX_STAMINA, this.stamina + PlayerConstants.STAMINA_REGEN * dt);
    }
  }

  /** Called when player takes damage */
  takeDamage() {
    if (this.invincible) return false;
    this.state = PlayerState.DEAD;
    this.vel = { x: 0, y: 0 };
    return true;
  }

  /** Shield power-up activation */
  activateShield(duration = 10) {
    this.invincible = true;
    this.invincibleTimer = duration;
  }

  /** Render player (procedural drawing) */
  render(ctx, camera) {
    const x = this.pos.x - camera.x;
    const y = this.pos.y - camera.y;
    const w = this.getWidth();
    const h = this.getHeight();
    const sx = this.facing;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, 1);

    // Body squash/stretch
    const sy = this.squash;
    const sx2 = 2 - sy; // volume preservation-ish
    ctx.scale(sx2, sy);

    // Dino body (procedural)
    const bw = w / sx2 / 2;
    const bh = h / sy / 2;

    // Main body
    ctx.fillStyle = '#4a5d4a';
    ctx.beginPath();
    ctx.ellipse(0, 0, bw, bh, 0, 0, Math.PI * 2);
    ctx.fill();

    // Belly
    ctx.fillStyle = '#3a4d3a';
    ctx.beginPath();
    ctx.ellipse(0, bh * 0.3, bw * 0.6, bh * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eye
    const eyeX = bw * 0.4;
    const eyeY = -bh * 0.3;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(eyeX, eyeY, Math.max(2, bw * 0.15), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(eyeX + (this.vel.x > 0 ? 1 : -1), eyeY, Math.max(1, bw * 0.08), 0, Math.PI * 2);
    ctx.fill();

    // Legs (animated)
    if (this.onGround && (this.state === PlayerState.WALK || this.state === PlayerState.RUN)) {
      const legPhase = this.animFrame * Math.PI / 2;
      const legOffset = Math.sin(legPhase) * bh * 0.4;
      // Back leg
      ctx.fillStyle = '#3a4d3a';
      ctx.fillRect(-bw * 0.5, bh * 0.5, bw * 0.4, bh * 0.5 + legOffset);
      // Front leg
      ctx.fillRect(bw * 0.1, bh * 0.5, bw * 0.4, bh * 0.5 - legOffset);
    } else if (this.state === PlayerState.SLIDE) {
      ctx.fillStyle = '#3a4d3a';
      ctx.fillRect(-bw * 0.6, bh * 0.3, bw * 1.2, bh * 0.4);
    } else {
      // Standing legs
      ctx.fillStyle = '#3a4d3a';
      ctx.fillRect(-bw * 0.4, bh * 0.5, bw * 0.35, bh * 0.4);
      ctx.fillRect(bw * 0.05, bh * 0.5, bw * 0.35, bh * 0.4);
    }

    // Tail
    ctx.fillStyle = '#4a5d4a';
    ctx.beginPath();
    ctx.moveTo(-bw, -bh * 0.1);
    ctx.lineTo(-bw * 1.5, -bh * 0.3);
    ctx.lineTo(-bw * 1.3, bh * 0.2);
    ctx.closePath();
    ctx.fill();

    // Invincibility flash
    if (this.invincible && Math.floor(Date.now() / 100) % 2 === 0) {
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 3;
      ctx.strokeRect(-w/2, -h/2, w, h);
    }

    ctx.restore();
  }

  /** Get spawn position for biome start */
  static getSpawnPoint(biome) {
    const spawns = {
      desert: { x: 100, y: 300 },
      jungle: { x: 100, y: 300 },
      caves: { x: 100, y: 400 },
      volcano: { x: 100, y: 300 }
    };
    return spawns[biome] || { x: 100, y: 300 };
  }
}
