# Dino Runner: The Lost Valley — Project History

Complete chronological log of all development steps, decisions, and fixes from Codespace creation to current state.

---

## Phase 0: Environment Setup (Pre-Project)

### Codespace Initialization
- **Repository**: `https://github.com/104gowtham/M-com-sem_4-` (later moved to `minigame-prjt`)
- **Git config**: User `GOWTHAM T S` / `lucifer098123@gmail.com`
- **GH CLI**: Authenticated as `104gowtham` with token
- **Node**: v24.22.2, npm 12.2.3
- **Python**: 3.14.2

### Initial Repo State
```
/workspaces/M-com-sem_4-/
├── .git/                    # Existing repo
├── hi.txt                   # "hi" (3 bytes)
├── index.html               # Three.js Low-Poly Parkour game
├── main.js                  # Three.js parkour game logic
├── style.css                # Parkour styling
├── package.json             # { "dependencies": { "opencode-ai": "^1.19.6" } }
├── package-lock.json
└── node_modules/
```

---

## Phase 1: Git Connection & Live Sync (Dec 10, ~03:50-04:00)

### 1.1 Git Status Check
- Remote `origin` → `https://github.com/104gowtham/M-com-sem_4-`
- Branch `main` up to date
- Untracked files: `index.html`, `main.js`, `style.css`, `package*.json`, `node_modules/`

### 1.2 GitHub Auth Verification
- `gh auth status` → Logged in as `104gowtham` (GITHUB_TOKEN)

### 1.3 One-Time Sync (Manual)
```bash
# Added .gitignore (excluded node_modules/)
git add .gitignore index.html main.js package.json package-lock.json style.css
git commit -m "Add web project files"
git pull --rebase origin main
git push origin main
```

### 1.4 Remote URL Update
- GitHub notified: "Repository moved to `https://github.com/104gowtham/minigame-prjt.git`"
- Updated remote: `git remote set-url origin https://github.com/104gowtham/minigame-prjt.git`

### 1.5 Auto-Sync Daemon (Background)
Created `/scripts/auto-sync.sh`:
- **Local → Remote**: `inotifywait` watches for file changes → auto-commit + push
- **Remote → Local**: Polls `origin/main` every 20s → pull --rebase when clean
- **Lock file**: `/tmp/opencode/autosync-<repo>.lock` prevents duplicate runs
- **Log**: `/tmp/opencode/autosync-M-com-sem_4-.log`
- **PID**: 8199 (still running)

---

## Phase 2: Live Reload Dev Server (Dec 10, ~04:00-04:03)

### 2.1 Dev Server Creation
Created `/scripts/dev-server.mjs` (Node.js HTTP server):
- **Port**: 5173, binds `0.0.0.0`
- **SSE endpoint**: `/__livereload` for browser auto-refresh
- **Recursive fs.watch** with 120ms debounce
- **Ignores**: `.git`, `node_modules`, `.DS_Store`
- **Health check**: `/__health` → `{ok: true, root, port}`

### 2.2 Live Reload Integration
- Added EventSource client to `main.js` (connects to `/__livereload`)
- On `reload` message → `location.reload()`

### 2.3 Verification
- `curl http://localhost:5173/__health` → 200 OK
- Edit `style.css` → browser auto-reload confirmed in logs

---

## Phase 3: Project Pivot — Scrap 3D Parkour → Dino Runner (Dec 10, ~04:03-04:11)

### 3.1 Game Plan Document
Created `Game_Plan_Dino_Runner.txt` (original plan):
- **Concept**: Chrome Dino + Souls-like difficulty
- **Tech**: HTML5 Canvas, Vanilla JS, CSS3
- **Core**: One-hit death, no checkpoints, souls/XP, aggressive speed scaling
- **Traps**: 6 types (spike pits, collapsing platforms, bottomless pits, rising lava, falling ceilings, swinging blades)
- **Biomes**: 4 zones (Desert, Jungle, Crystal Caves, Volcano Rim)
- **Bosses**: 1 per biome, multi-phase, no mid-fight checkpoints

### 3.2 Design Philosophy Revision (User Feedback)
> "Dropping shit without warning is just straight up mean... impossible to play unless you got the reflexes of flash"

**Revised principles**:
- **Every threat telegraphs** (visual + audio) before becoming lethal
- Difficulty scales by **shortening telegraph windows**, not removing them
- Minimum telegraph: 0.5s at max difficulty
- Punishing but **fair** — deaths = player error, not surprise

### 3.3 Control Scheme Revision (User Feedback)
> "Not a runner... player can manually control the dino to jump duck, move right, move left"

**New controls**:
- `←/→` or `A/D` — Move left/right
- `Space/↑/W` — Jump (variable height: tap=short, hold=full)
- `↓/S` — Duck (standing) / Slide (moving)
- `Shift` — Sprint / Use power-up
- `Esc` — Pause

### 3.4 Updated Game Plan
Rewrote `Game_Plan_Dino_Runner.txt` with:
- Manual control (not auto-run)
- Fair telegraphing as core philosophy
- Celeste-inspired jump physics (coyote time, jump buffer, variable height)
- Stamina system for sprint/slide/wall-jump
- Hand-crafted levels (not procedural)
- 8 trap types (added quicksand, vine traps)
- Detailed biome designs with unique hazards

---

## Phase 4: Dino Runner Scaffold (Dec 10, ~04:11-04:26)

### 4.1 File Structure Created
```
/workspaces/M-com-sem_4-/
├── index.html      # Canvas + UI shell
├── style.css       # Souls-like dark theme
├── main.js         # Entry point, game loop, state machine
├── player.js       # Player physics & movement
├── terrain.js      # Biomes, traps, level data
├── scripts/
│   ├── auto-sync.sh
│   └── dev-server.mjs
└── Game_Plan_Dino_Runner.txt
```

### 4.2 index.html — Canvas & UI Shell
- `<canvas id="game">` for rendering
- HUD: `#score`, `#souls`, `#deaths`
- `#jump-cooldown` indicator
- `#boss-bar` with `#boss-health`
- `#powerup-slot`
- `#overlay` for start/intro/transition/game-over
- `#achievement-toast` for unlocks
- Mobile touch controls (added later)

### 4.3 style.css — Souls-Like Aesthetic
- CSS custom properties for theming
- Fonts: `Press Start 2P` (titles), `Space Mono` (UI)
- Dark palette: `--bg: #0d0d0d`, `--accent: #ffd700`, `--souls: #ff6b35`
- Responsive: mobile breakpoints at 600px
- UI panels with backdrop-filter blur

### 4.4 player.js — Celeste-Inspired Movement
**Exports**: `PlayerState`, `PlayerConstants`, `Player` class

**Movement**:
- Walk (120px/s) / Run (220px/s) with acceleration/deceleration
- Air control reduced (900/300 px/s²)

**Jump Physics**:
- Tap: -380px/s, Hold max: -520px/s over 0.18s
- Coyote time: 0.1s after leaving ground
- Jump buffer: 0.1s before landing
- Variable height: release early → velocity ×0.4 cutoff

**Advanced**:
- Wall slide (120px/s max fall)
- Wall jump (costs stamina, kicks opposite direction)
- Slide: 300px/s initial, 800px/s² decel, 0.5s duration
- Duck: 18px height (vs 32px standing)
- Stamina: 100 max, 25/s regen, costs for run/slide/wall-jump
- Invincibility frames (shield power-up)

**Collision**: AABB with separate X/Y resolution, one-way platform support

### 4.5 terrain.js — Biomes & Telegraphing Traps
**Exports**: `Biome`, `TileType`, `Trap` base class + 6 trap implementations, `BiomeConfig`, `LevelData`

**Trap Base Class** (ALL telegraph):
```js
telegraphDuration: 1.0s  // warning phase
cycleDuration: 4.0s      // full cycle
active: false            // lethal phase
telegraphing: true       // warning phase
```

**Trap Implementations**:
1. **SpikePitTrap** — Dust puff + red outline 1.2s before spikes extend
2. **CollapsingPlatformTrap** — Cracks + creak 1.5s before crumble (0.5s crumble)
3. **QuicksandTrap** — Always visible, slows to 25% speed (not lethal)
4. **RisingLava** — Constant visible rise (15px/s), glow intensifies
5. **StalactiteTrap** — Shadow grows 1.8s before fall, accelerates down
6. **SwingingBladeTrap** — Always visible, predictable arc, whoosh at extremes

**Biome Configs** (4 zones with color palettes & trap sets):
- Desert: Spike pits, collapsing, quicksand
- Jungle: Vine traps, collapsing, spike pits
- Caves: Crystals (stalactites), collapsing, spike pits
- Volcano: Spike pits, collapsing, lava, geysers

**LevelData** — Hand-crafted Desert level (4000px wide):
- Ground + ascending one-way platforms
- 2 spike pits, 2 collapsing platforms, 2 quicksand zones
- 5 soul collectibles
- Boss arena at x=3500

### 4.6 main.js — Game Loop & State Machine
**States**: `START`, `INTRO`, `PLAYING`, `BOSS`, `TRANSITION`, `OVER`, `ACHIEVEMENTS`, `PAUSED`

**Fixed Timestep Loop** (60Hz):
```js
FIXED_DT = 1/60
MAX_SUBSTEPS = 4
accumulator pattern with interpolation alpha
```

**Input Handling**:
- Keyboard: keydown/keyup → `input` object
- Touch: basic swipe for movement, tap for jump
- Live reload: EventSource on `/__livereload`

**Rendering**:
- Camera follow with lerp (8× dt)
- Screen shake on events
- Biome backgrounds with parallax
- Procedural player/trap/collectible drawing
- HUD updates (score, souls, deaths, stamina bar)

**State Transitions**:
- `START` → SPACE → `INTRO` → SPACE → `PLAYING`
- `PLAYING` → biome exit → `TRANSITION` → SPACE → next biome `INTRO`
- Death → `OVER` → SPACE → `INTRO` (souls lost, death++)

---

## Phase 5: Mobile Touch Controls (Dec 10, ~04:57-04:58)

### 5.1 HTML Buttons Added to index.html
```html
<div id="touch-controls">
  <div id="touch-left">
    <button id="btn-left">←</button>
    <button id="btn-right">→</button>
  </div>
  <div id="touch-right">
    <button id="btn-jump">↑</button>      <!-- Large, gold (primary) -->
    <button id="btn-duck">↓</button>     <!-- Triangle layout -->
    <button id="btn-attack">✚</button>   <!-- Triangle layout -->
  </div>
</div>
```

### 5.2 CSS Styling (style.css)
- **Left zone**: Side-by-side 64px buttons
- **Right zone**: Triangle (YouTube play style)
  - Jump: 80px gold gradient, centered top
  - Duck/Attack: 56px, bottom corners, pulled up by negative margin
- **Pressed state**: Scale 0.92, accent background
- **Media queries**: Show only on `(hover: none) and (pointer: coarse)`

### 5.3 JS Integration (main.js)
- `setupTouchControls()` — maps touchstart/touchend/mousedown/mouseup to `input` object
- Prevents default touch behaviors
- Works with existing keyboard input seamlessly

---

## Phase 6: Codespaces Port Forwarding Issues (Dec 10, ~07:36-07:44)

### 6.1 Problem
- Dev server runs on `localhost:5173` inside Codespace
- GitHub Codespaces forwards via `https://<codespace-name>-5173.app.github.dev`
- **Default: Private** (requires GitHub auth → 401)

### 6.2 Solution
- VS Code → Ports tab → Port 5173 → Right-click → **Port Visibility → Public**
- URL: `https://animated-space-cod-4j4v9qr4qqqgcqxqj-5173.app.github.dev`

### 6.3 Server Restart Required
- Port visibility resets on server restart
- Restarted dev server via `pkill -f dev-server.mjs && nohup node scripts/dev-server.mjs &`

---

## Phase 7: Canvas Rendering Debug (Dec 10, ~07:44-07:49)

### 7.1 Issue: Test Draw on Wrong Canvas Size
- Module-level test draw ran before `resize()` → canvas 300×150 (default)
- Fixed: Moved test draw **inside `resize()`** after canvas sizing

### 7.2 Issue: Game Loop Overwrites Menu
- `render()` drew biome background every frame, even in `START`/`INTRO` states
- Fixed: State-specific rendering
  - `PLAYING`/`BOSS` → full world
  - `START`/`INTRO`/`OVER`/etc → `drawLoadingScreen()` with centered title

### 7.3 Issue: Text Vertical Alignment
- `ctx.textBaseline` default `'alphabetic'` drew text above center
- Fixed: `ctx.textBaseline = 'middle'` + dynamic font sizing

---

## Phase 8: Input Bugs & Fixes (Dec 10, ~07:49-08:00)

### 8.1 SPACE Key Not Working (Action Lock)
**Root causes found & fixed**:

| Bug | Cause | Fix |
|-----|-------|-----|
| State transition in wrong place | `fixedUpdate()` early-returned for non-PLAYING | Moved transition logic **before** early return |
| Jump buffer broken | `input.jumpPressed` reset **before** `player.updateInput()` | Swapped order: `player.updateInput()` FIRST, then reset |
| Rapid double-transition | No cooldown between START→INTRO→PLAYING | Added `stateTransitionCooldown = 0.3s` |

### 8.2 Slide Mechanic Broken
**Issues & Fixes**:

| Bug | Cause | Fix |
|-----|-------|-----|
| Wrong direction | Used `facing` (last move dir) instead of current input | Use `moveDir = RIGHT?1:LEFT?-1:0`; update `facing` |
| Locked on wall hit | `onWall` set `vel.x=0` but slide continued | Cancel slide immediately on `onWall` |
| Movement override | `handleMovement` ran before `handleSlide` | Run `handleSlide` FIRST; skip `handleMovement` when sliding |

### 8.3 Duck State Stuck
- `updateState()` returned early for DUCK but no exit logic
- Added in `handleSlide`: `else if (state === DUCK && !DOWN) state = IDLE`

### 8.4 Jump Not Working
- `input.jumpPressed` consumed by state transition code before player could read it
- Fixed: State transition reads raw `input.jumpPressed` **without consuming**, player reads it in `updateInput()`

---

## Phase 9: Current State (Dec 10, ~08:00)

### 9.1 Working Features
✅ Git connected, auto-sync daemon running  
✅ Live reload dev server on port 5173  
✅ Canvas rendering with proper sizing  
✅ State machine: START → INTRO → PLAYING → TRANSITION → OVER  
✅ SPACE key transitions with 300ms cooldown  
✅ Player movement: walk, run, jump (variable), wall slide/jump  
✅ Slide: directional, decelerates, cancels on wall/air  
✅ Duck: hold down, release to stand  
✅ Coyote time (0.1s) + jump buffer (0.1s)  
✅ Stamina system with regen  
✅ Telegraphing traps: spike pits, collapsing platforms, quicksand  
✅ Desert biome hand-crafted level  
✅ Soul collectibles  
✅ Mobile touch controls (triangle layout)  
✅ Live reload on file changes  

### 9.2 File Sizes (Current)
```
Game_Plan_Dino_Runner.txt   6.7KB
index.html                  1.2KB
style.css                   4.5KB
main.js                     18KB
player.js                   14KB
terrain.js                  19KB
scripts/auto-sync.sh        1.8KB
scripts/dev-server.mjs      2.1KB
```

### 9.3 Latest Commits
```
76f5a87 Fix player mechanics: slide priority, duck exit, jump buffer timing
0bc632e Fix action lock: add 300ms cooldown between state transitions
5b16f79 Fix canvas test draw: run after resize() so canvas has correct dimensions
1d0dedc Fix SPACE key: direct state transitions instead of clicking removed overlay button
099df2b Fix SPACE key: handle state transitions in fixedUpdate before early return
daab476 Fix slide: use movement direction not facing, cancel slide on wall hit
```

---

## Phase 10: Next Steps (Planned)

### 10.1 Immediate
- [ ] Fix camera Y-follow (currently snaps to player, should lerp)
- [ ] Add death screen with soul loss display
- [ ] Implement boss arena system (Sand Worm for Desert)
- [ ] Add biome transition screens with story text

### 10.2 Core Systems
- [ ] Jungle biome (vine traps, predators)
- [ ] Crystal Caves biome (stalactites, lasers)
- [ ] Volcano Rim biome (lava, geysers)
- [ ] Power-ups: Shield, Feather (double jump), Magnet, Speed Boots
- [ ] Achievements system with LocalStorage persistence
- [ ] Soul banking at biome transitions
- [ ] Corpse run mechanic (recover lost souls)

### 10.3 Polish
- [ ] Procedural sound effects (Web Audio API)
- [ ] Particle effects (dust, sparks, soul pickup)
- [ ] Screen shake on trap activation/damage
- [ ] Death animation
- [ ] Settings menu (volume, controls, fullscreen)

---

## Appendix: Key Commands Reference

### Start Dev Server
```bash
cd /workspaces/M-com-sem_4-
nohup node scripts/dev-server.mjs > /tmp/opencode/dev-server.log 2>&1 &
```

### View Logs
```bash
tail -f /tmp/opencode/dev-server.log      # Dev server
tail -f /tmp/opencode/autosync-M-com-sem_4-.log  # Auto-sync
```

### Make Port Public (Codespaces)
VS Code → Ports tab → Port 5173 → Right-click → Port Visibility → Public

### Test URL
```
https://animated-space-cod-4j4v9qr4qqqgcqxqj-5173.app.github.dev
```

### Stop Auto-Sync
```bash
pkill -f auto-sync.sh
```

### Git Status
```bash
git status
git log --oneline -10
```

---

*Last updated: Dec 10, 2026 — Session end*
*Total development time: ~4 hours*
*Lines of code: ~3,500 across 6 core files*