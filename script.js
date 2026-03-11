'use strict';

// ============================================================
//  CONFIGURATION
// ============================================================
const CELL = 48;
const PLAYER_SPEED = 200;
const PLAYER_COLLISION_R = 10;
const PLAYER_VISUAL_R = 14;
const ALTAR_RANGE = 64;
const WAVE_MAX_R = 130;
const PHASE_A = 0;
const PHASE_B = 1;
const TOUCH_DEADZONE = 12;
const TOUCH_JOY_MAX = 50;
const TOUCH_BTN_PHASE_R = 44;
const TOUCH_BTN_SMALL = 36;

const COL = {
  phaseA: '#00e5ff', phaseAGlow: '#0077aa', phaseADim: '#004466',
  phaseB: '#cc44ff', phaseBGlow: '#8822aa', phaseBDim: '#440066',
  wall: '#1a1a3e', wallEdge: '#2d2d5c', wallInner: '#111130',
  floor: '#0d0d2b', floorLine: '#161640',
  altarBase: '#665533', altarActive: '#ffd700', altarGlow: '#ffaa00',
  bridgeA: 'rgba(0,229,255,0.5)', bridgeB: 'rgba(204,68,255,0.5)',
  barrierA: 'rgba(255,60,60,0.35)', barrierB: 'rgba(255,60,60,0.35)',
  gateOff: '#443322', gateOn: '#ffd700',
  white: '#ffffff', textMain: '#c8d8e8', textSub: '#8899aa',
  bg: '#050510',
};

// ============================================================
//  UTILITY
// ============================================================
function lerp(a, b, t) { return a + (b - a) * t; }
function dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function rnd(lo, hi) { return lo + Math.random() * (hi - lo); }
function phaseColor(phase) { return phase === PHASE_A ? COL.phaseA : COL.phaseB; }
function phaseGlow(phase) { return phase === PHASE_A ? COL.phaseAGlow : COL.phaseBGlow; }
function phaseDim(phase) { return phase === PHASE_A ? COL.phaseADim : COL.phaseBDim; }

// roundRect polyfill for older browsers
if (!CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function(x, y, w, h, r) {
    if (typeof r === 'number') r = [r, r, r, r];
    const [tl, tr, br, bl] = r;
    this.moveTo(x + tl, y);
    this.lineTo(x + w - tr, y); this.quadraticCurveTo(x + w, y, x + w, y + tr);
    this.lineTo(x + w, y + h - br); this.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    this.lineTo(x + bl, y + h); this.quadraticCurveTo(x, y + h, x, y + h - bl);
    this.lineTo(x, y + tl); this.quadraticCurveTo(x, y, x + tl, y);
    this.closePath(); return this;
  };
}

// ============================================================
//  SOUND MANAGER  (Web Audio API)
// ============================================================
class SoundManager {
  constructor() { this.ctx = null; }

  init() {
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (_) { this.ctx = null; }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  _tone(freq, type, dur, vol, freqEnd) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, this.ctx.currentTime);
    if (freqEnd !== undefined) o.frequency.linearRampToValueAtTime(freqEnd, this.ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(); o.stop(this.ctx.currentTime + dur);
  }

  playPhaseSwitch(phase) {
    if (phase === PHASE_A) { this._tone(300, 'sine', 0.15, 0.18, 700); this._tone(450, 'triangle', 0.12, 0.08, 900); }
    else { this._tone(700, 'sine', 0.15, 0.18, 300); this._tone(900, 'triangle', 0.12, 0.08, 450); }
  }

  playAltarActivate() {
    this._tone(528, 'triangle', 0.6, 0.15);
    this._tone(792, 'sine', 0.5, 0.10);
    this._tone(1056, 'sine', 0.4, 0.06);
  }

  playGateOpen() {
    this._tone(100, 'sine', 1.0, 0.20, 300);
    this._tone(150, 'triangle', 0.8, 0.12, 450);
  }

  playStageClear() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      setTimeout(() => this._tone(f, 'sine', 0.35, 0.13), i * 150);
    });
  }
}

// ============================================================
//  INPUT MANAGER
// ============================================================
class InputManager {
  constructor() {
    this.keys = {};
    this.justPressed = {};

    // Touch support
    this.isTouchDevice = () => window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    this.touches = {};
    this.touchJoystickId = null;
    this.joystickX = 0;
    this.joystickY = 0;
    this.buttonPhasePressed = false;
    this.buttonRestartPressed = false;
    this.buttonMenuPressed = false;

    // Button geometry (set by Game)
    this.buttonPhase = null;
    this.buttonRestart = null;
    this.buttonMenu = null;
    this.joystickBase = null;

    this._down = this._down.bind(this);
    this._up = this._up.bind(this);
    this._touchStart = this._touchStart.bind(this);
    this._touchMove = this._touchMove.bind(this);
    this._touchEnd = this._touchEnd.bind(this);

    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('touchstart', this._touchStart, { passive: false });
    window.addEventListener('touchmove', this._touchMove, { passive: false });
    window.addEventListener('touchend', this._touchEnd, { passive: false });
  }

  _down(e) {
    if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
    if (!this.keys[e.code]) this.justPressed[e.code] = true;
    this.keys[e.code] = true;
  }

  _up(e) { this.keys[e.code] = false; }

  _touchStart(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const x = t.clientX, y = t.clientY;
      this.touches[t.identifier] = { x, y, id: t.identifier };

      // Check button hits
      if (this.buttonPhase && this._hitTestButton(x, y, this.buttonPhase)) {
        this.buttonPhasePressed = true;
        this.touches[t.identifier].type = 'phase';
      } else if (this.buttonRestart && this._hitTestButton(x, y, this.buttonRestart)) {
        this.buttonRestartPressed = true;
        this.touches[t.identifier].type = 'restart';
      } else if (this.buttonMenu && this._hitTestButton(x, y, this.buttonMenu)) {
        this.buttonMenuPressed = true;
        this.touches[t.identifier].type = 'menu';
      } else if (this.touchJoystickId === null) {
        // Start joystick if not already active
        this.touchJoystickId = t.identifier;
        this.touches[t.identifier].type = 'joystick';
      }
    }
  }

  _touchMove(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (!this.touches[t.identifier]) continue;

      this.touches[t.identifier].x = t.clientX;
      this.touches[t.identifier].y = t.clientY;

      // Update joystick if this is the joystick touch
      if (t.identifier === this.touchJoystickId) {
        const bx = this.joystickBase.cx;
        const by = this.joystickBase.cy;
        const dx = t.clientX - bx;
        const dy = t.clientY - by;
        const dist = Math.hypot(dx, dy);

        if (dist > TOUCH_DEADZONE) {
          const angle = Math.atan2(dy, dx);
          const maxDist = Math.min(TOUCH_JOY_MAX, dist);
          this.joystickX = Math.cos(angle) * (maxDist / TOUCH_JOY_MAX);
          this.joystickY = Math.sin(angle) * (maxDist / TOUCH_JOY_MAX);
        } else {
          this.joystickX = 0;
          this.joystickY = 0;
        }
      }
    }
  }

  _touchEnd(e) {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (!this.touches[t.identifier]) continue;

      const touch = this.touches[t.identifier];
      if (touch.type === 'phase') this.buttonPhasePressed = false;
      if (touch.type === 'restart') this.buttonRestartPressed = false;
      if (touch.type === 'menu') this.buttonMenuPressed = false;
      if (t.identifier === this.touchJoystickId) {
        this.touchJoystickId = null;
        this.joystickX = 0;
        this.joystickY = 0;
      }

      delete this.touches[t.identifier];
    }
  }

  _hitTestButton(x, y, btn) {
    return x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h;
  }

  getMovementVector() {
    let vx = 0, vy = 0;

    // Keyboard input
    if (this.left) vx -= 1;
    if (this.right) vx += 1;
    if (this.up) vy -= 1;
    if (this.down) vy += 1;

    // Touch joystick input
    vx += this.joystickX;
    vy += this.joystickY;

    // Normalize
    const len = Math.hypot(vx, vy);
    if (len > 1) { vx /= len; vy /= len; }

    return { vx, vy, len: Math.hypot(vx, vy) };
  }

  setButtonLayout(buttonPhase, buttonRestart, buttonMenu, joystickBase) {
    this.buttonPhase = buttonPhase;
    this.buttonRestart = buttonRestart;
    this.buttonMenu = buttonMenu;
    this.joystickBase = joystickBase;
  }

  isDown(code) { return !!this.keys[code]; }

  wasPressed(code) {
    if (this.justPressed[code]) { this.justPressed[code] = false; return true; }
    return false;
  }

  clearJust() { this.justPressed = {}; }

  get left()  { return this.isDown('ArrowLeft')  || this.isDown('KeyA'); }
  get right() { return this.isDown('ArrowRight') || this.isDown('KeyD'); }
  get up()    { return this.isDown('ArrowUp')    || this.isDown('KeyW'); }
  get down()  { return this.isDown('ArrowDown')  || this.isDown('KeyS'); }
}

// ============================================================
//  PARTICLE SYSTEM
// ============================================================
class Particle {
  constructor(x, y, vx, vy, life, color, size) {
    this.x = x; this.y = y; this.vx = vx; this.vy = vy;
    this.life = life; this.maxLife = life;
    this.color = color; this.size = size;
  }
  update(dt) {
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.life -= dt;
    this.vx *= 0.98; this.vy *= 0.98;
  }
  get alpha() { return clamp(this.life / this.maxLife, 0, 1); }
  get alive() { return this.life > 0; }
}

class ParticleSystem {
  constructor() { this.particles = []; }

  emit(x, y, count, opts) {
    for (let i = 0; i < count; i++) {
      const angle = rnd(0, Math.PI * 2);
      const speed = rnd(opts.speedMin || 20, opts.speedMax || 80);
      this.particles.push(new Particle(
        x + rnd(-4, 4), y + rnd(-4, 4),
        Math.cos(angle) * speed, Math.sin(angle) * speed,
        rnd(opts.lifeMin || 0.3, opts.lifeMax || 0.8),
        opts.color || COL.white,
        rnd(opts.sizeMin || 1, opts.sizeMax || 3)
      ));
    }
  }

  emitDirectional(x, y, count, angle, spread, opts) {
    for (let i = 0; i < count; i++) {
      const a = angle + rnd(-spread, spread);
      const speed = rnd(opts.speedMin || 40, opts.speedMax || 120);
      this.particles.push(new Particle(
        x, y, Math.cos(a) * speed, Math.sin(a) * speed,
        rnd(opts.lifeMin || 0.4, opts.lifeMax || 1.0),
        opts.color || COL.white,
        rnd(opts.sizeMin || 1, opts.sizeMax || 3)
      ));
    }
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      this.particles[i].update(dt);
      if (!this.particles[i].alive) this.particles.splice(i, 1);
    }
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }

  draw(ctx, camX, camY) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      ctx.globalAlpha = p.alpha * 0.8;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - camX, p.y - camY, p.size * p.alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ============================================================
//  CAMERA
// ============================================================
class Camera {
  constructor() { this.x = 0; this.y = 0; this.tx = 0; this.ty = 0; }

  follow(px, py, canvasW, canvasH, levelW, levelH) {
    this.tx = px - canvasW / 2;
    this.ty = py - canvasH / 2;
    this.tx = clamp(this.tx, 0, Math.max(0, levelW - canvasW));
    this.ty = clamp(this.ty, 0, Math.max(0, levelH - canvasH));
    if (levelW <= canvasW) this.tx = (levelW - canvasW) / 2;
    if (levelH <= canvasH) this.ty = (levelH - canvasH) / 2;
  }

  update(dt) {
    const spd = 8;
    this.x = lerp(this.x, this.tx, 1 - Math.exp(-spd * dt));
    this.y = lerp(this.y, this.ty, 1 - Math.exp(-spd * dt));
  }
}

// ============================================================
//  LEVEL DATA
// ============================================================
const LEVELS = [
  // ---- STAGE 1: 覚醒 ----
  {
    name: 'Stage 1',
    title: '覚醒',
    subtitle: 'Awakening',
    poem: '位相を合わせ、眠る祭壇を目覚めさせよ',
    startPhase: PHASE_B,
    map: [
      '##############',
      '#.....#......#',
      '#.P...#......#',
      '#.....#......#',
      '#.....A..a...#',
      '#.....#......#',
      '#.....#......#',
      '##############',
    ],
    hints: [
      { gx: 2, gy: 3, text: 'WASD / 矢印キーで移動', range: 80 },
      { gx: 5, gy: 4, text: 'SPACE → 位相Aに切替で橋が出現', range: 100 },
      { gx: 9, gy: 4, text: '位相Aのまま祭壇に近づけ', range: 90 },
    ],
  },
  // ---- STAGE 2: 共鳴 ----
  {
    name: 'Stage 2',
    title: '共鳴',
    subtitle: 'Resonance',
    poem: '波は世界の姿を変える',
    map: [
      '################',
      '#.......#......#',
      '#.P.....#..a...#',
      '#.......#......#',
      '#.......A......#',
      '#.......#......#',
      '#.......#......#',
      '#.......#......#',
      '#.......x..b...#',
      '#.......#......#',
      '################',
    ],
    hints: [
      { gx: 8, gy: 4, text: '位相Aで光の橋が現れる', range: 90 },
      { gx: 8, gy: 8, text: '位相Bでバリアが消える', range: 90 },
    ],
  },
  // ---- STAGE 3: 干渉 ----
  {
    name: 'Stage 3',
    title: '干渉',
    subtitle: 'Interference',
    poem: '干渉の先に、道は開かれる',
    map: [
      '####################',
      '#.......#..........#',
      '#.P.....#..........#',
      '#.......#..........#',
      '#.......A..........#',
      '#.......#..#.......#',
      '#.......#..#.......#',
      '#.......#..#.......#',
      '#.......#..#.......#',
      '#.......#..B..b....#',
      '#.......#..#.......#',
      '#.......#a.#...c...#',
      '####################',
    ],
    hints: [
      { gx: 10, gy: 6, text: '複数の壁を越え、すべての祭壇を起動せよ', range: 120 },
    ],
  },
  // ---- STAGE 4: 神殿 ----
  {
    name: 'Stage 4',
    title: '神殿',
    subtitle: 'Temple Core',
    poem: 'すべての共鳴が門を開く',
    map: [
      '######################',
      '#.....#........#.....#',
      '#.P...#........#.....#',
      '#.....#........#.....#',
      '#.....#........#.....#',
      '#.....#........#..a..#',
      '#.....A........y.....#',
      '#.....#....G...#.....#',
      '#.....#........#.....#',
      '#.....x........B.....#',
      '#.....#........#..b..#',
      '#.....#........#.....#',
      '#.....#...c....#.....#',
      '#.....#........#.....#',
      '######################',
    ],
    hints: [],
  },
];

// ============================================================
//  EXPANDING RING  (shockwave / wave effect)
// ============================================================
class Ring {
  constructor(x, y, maxR, dur, color) {
    this.x = x; this.y = y; this.maxR = maxR; this.dur = dur;
    this.color = color; this.t = 0;
  }
  update(dt) { this.t += dt; }
  get alive() { return this.t < this.dur; }
  get progress() { return clamp(this.t / this.dur, 0, 1); }
  draw(ctx, camX, camY) {
    const p = this.progress;
    const r = this.maxR * p;
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.6;
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 3 * (1 - p) + 1;
    ctx.beginPath();
    ctx.arc(this.x - camX, this.y - camY, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

// ============================================================
//  GAME CLASS
// ============================================================
class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = new InputManager();
    this.sound = new SoundManager();
    this.particles = new ParticleSystem();
    this.camera = new Camera();
    this.rings = [];
    this.time = 0;
    this.state = 'title';
    this.stateTimer = 0;
    this.currentLevel = 0;
    this.grid = [];
    this.gridW = 0;
    this.gridH = 0;
    this.objects = [];
    this.player = { x: 0, y: 0, phase: PHASE_A, trail: [] };
    this.altarsActivated = 0;
    this.altarsTotal = 0;
    this.allAltarsActive = false;
    this.gateOpened = false;
    this.gateOpenAnim = 0;
    this.hints = [];
    this.bgStars = [];
    this.soundInited = false;
    this.titleParticleTimer = 0;
    this._resize();
    window.addEventListener('resize', () => this._resize());
    this.canvas.addEventListener('click', (e) => this._onClick(e));
    this._generateStars();
  }

  _resize() {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.W = window.innerWidth;
    this.H = window.innerHeight;

    // Setup touch button layouts
    const pad = 16;
    const btnR = TOUCH_BTN_PHASE_R;
    const btnSmall = TOUCH_BTN_SMALL;

    const buttonPhase = {
      x: this.W - pad - btnR * 2,
      y: this.H - pad - btnR * 2,
      w: btnR * 2,
      h: btnR * 2,
      cx: this.W - pad - btnR,
      cy: this.H - pad - btnR,
      r: btnR,
    };

    const buttonRestart = {
      x: pad,
      y: this.H - pad - btnSmall,
      w: btnSmall,
      h: btnSmall,
      cx: pad + btnSmall / 2,
      cy: this.H - pad - btnSmall / 2,
      r: btnSmall / 2,
    };

    const buttonMenu = {
      x: this.W - pad - btnSmall,
      y: this.H - pad - btnSmall,
      w: btnSmall,
      h: btnSmall,
      cx: this.W - pad - btnSmall / 2,
      cy: this.H - pad - btnSmall / 2,
      r: btnSmall / 2,
    };

    const joystickBase = {
      cx: pad + TOUCH_JOY_MAX + 20,
      cy: this.H - pad - TOUCH_JOY_MAX - 20,
      r: TOUCH_JOY_MAX,
    };

    this.input.setButtonLayout(buttonPhase, buttonRestart, buttonMenu, joystickBase);
  }

  _generateStars() {
    this.bgStars = [];
    for (let i = 0; i < 200; i++) {
      this.bgStars.push({
        x: rnd(0, 3000), y: rnd(0, 2000),
        size: rnd(0.5, 2.2),
        brightness: rnd(0.2, 0.9),
        twinkleSpeed: rnd(0.5, 3),
        layer: Math.random() < 0.3 ? 1 : 0,
      });
    }
  }

  _initSound() {
    if (!this.soundInited) { this.sound.init(); this.soundInited = true; }
    this.sound.resume();
  }

  // ---- LEVEL LOADING ----
  loadLevel(idx) {
    const lvl = LEVELS[idx];
    this.currentLevel = idx;
    this.objects = [];
    this.grid = [];
    this.hints = lvl.hints.map(h => ({ ...h, shown: false }));
    this.altarsActivated = 0;
    this.altarsTotal = 0;
    this.allAltarsActive = false;
    this.gateOpened = false;
    this.gateOpenAnim = 0;
    this.player.phase = lvl.startPhase !== undefined ? lvl.startPhase : PHASE_A;
    this.player.trail = [];
    this.particles.particles = [];
    this.rings = [];

    const mapRows = lvl.map;
    this.gridH = mapRows.length;
    this.gridW = mapRows[0].length;

    for (let gy = 0; gy < this.gridH; gy++) {
      this.grid[gy] = [];
      for (let gx = 0; gx < this.gridW; gx++) {
        const ch = mapRows[gy][gx];
        switch (ch) {
          case '#': this.grid[gy][gx] = 1; break;
          case '.': this.grid[gy][gx] = 0; break;
          case 'P':
            this.grid[gy][gx] = 0;
            this.player.x = gx * CELL + CELL / 2;
            this.player.y = gy * CELL + CELL / 2;
            break;
          case 'a':
            this.grid[gy][gx] = 0;
            this.objects.push({ type: 'altar', gx, gy, phase: PHASE_A, active: false, activateAnim: 0 });
            this.altarsTotal++;
            break;
          case 'b':
            this.grid[gy][gx] = 0;
            this.objects.push({ type: 'altar', gx, gy, phase: PHASE_B, active: false, activateAnim: 0 });
            this.altarsTotal++;
            break;
          case 'c':
            this.grid[gy][gx] = 0;
            this.objects.push({ type: 'altar', gx, gy, phase: PHASE_A, active: false, activateAnim: 0 });
            this.altarsTotal++;
            break;
          case 'A':
            this.grid[gy][gx] = 1;
            this.objects.push({ type: 'bridge', gx, gy, phase: PHASE_A, anim: 0 });
            break;
          case 'B':
            this.grid[gy][gx] = 1;
            this.objects.push({ type: 'bridge', gx, gy, phase: PHASE_B, anim: 0 });
            break;
          case 'x':
            this.grid[gy][gx] = 0;
            this.objects.push({ type: 'barrier', gx, gy, blockPhase: PHASE_A, anim: 0 });
            break;
          case 'y':
            this.grid[gy][gx] = 0;
            this.objects.push({ type: 'barrier', gx, gy, blockPhase: PHASE_B, anim: 0 });
            break;
          case 'G':
            this.grid[gy][gx] = 0;
            this.objects.push({ type: 'gate', gx, gy, open: false, anim: 0 });
            break;
          default:
            this.grid[gy][gx] = 0;
        }
      }
    }
    this.camera.x = this.player.x - this.W / 2;
    this.camera.y = this.player.y - this.H / 2;
    this.camera.tx = this.camera.x;
    this.camera.ty = this.camera.y;
  }

  // ---- COLLISION ----
  _objAt(gx, gy) {
    return this.objects.find(o => o.gx === gx && o.gy === gy);
  }

  isWalkable(gx, gy) {
    if (gx < 0 || gy < 0 || gy >= this.gridH || gx >= this.gridW) return false;
    const obj = this._objAt(gx, gy);
    if (obj) {
      if (obj.type === 'bridge') return obj.phase === this.player.phase;
      if (obj.type === 'barrier') return obj.blockPhase !== this.player.phase;
      if (obj.type === 'gate') return obj.open;
    }
    return this.grid[gy][gx] === 0;
  }

  canMoveTo(px, py) {
    const r = PLAYER_COLLISION_R;
    return this.isWalkable(Math.floor((px - r) / CELL), Math.floor((py - r) / CELL))
        && this.isWalkable(Math.floor((px + r) / CELL), Math.floor((py - r) / CELL))
        && this.isWalkable(Math.floor((px - r) / CELL), Math.floor((py + r) / CELL))
        && this.isWalkable(Math.floor((px + r) / CELL), Math.floor((py + r) / CELL));
  }

  // ---- STATE MANAGEMENT ----
  setState(s) {
    this.state = s;
    this.stateTimer = 0;
  }

  // ---- MAIN LOOP ----
  start() {
    let last = 0;
    const loop = (ts) => {
      const dt = Math.min((ts - last) / 1000, 0.05);
      last = ts;
      this.time += dt;
      this.update(dt);
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ---- UPDATE ----
  update(dt) {
    this.stateTimer += dt;

    switch (this.state) {
      case 'title': this._updateTitle(dt); break;
      case 'stageIntro': this._updateStageIntro(dt); break;
      case 'playing': this._updatePlaying(dt); break;
      case 'stageClear': this._updateStageClear(dt); break;
      case 'gameComplete': this._updateGameComplete(dt); break;
    }

    this.particles.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].update(dt);
      if (!this.rings[i].alive) this.rings.splice(i, 1);
    }
  }

  _updateTitle(dt) {
    // Title screen ambient particles
    this.titleParticleTimer += dt;
    if (this.titleParticleTimer > 0.15) {
      this.titleParticleTimer = 0;
      this.particles.emit(rnd(0, this.W), rnd(0, this.H), 1, {
        speedMin: 5, speedMax: 20, lifeMin: 1.5, lifeMax: 3,
        color: Math.random() < 0.5 ? COL.phaseA : COL.phaseB,
        sizeMin: 1, sizeMax: 2.5,
      });
    }

    if (this.input.wasPressed('Space') || this.input.wasPressed('Enter')) {
      this._initSound();
      this.currentLevel = 0;
      this.loadLevel(0);
      this.setState('stageIntro');
    }
  }

  _updateStageIntro(dt) {
    const touchSkip = this.input.isTouchDevice() && (this.input.buttonPhasePressed || this.input.buttonMenuPressed);
    if (this.stateTimer > 2.5 || this.input.wasPressed('Space') || this.input.wasPressed('Enter') || touchSkip) {
      if (this.input.buttonPhasePressed) this.input.buttonPhasePressed = false;
      if (this.input.buttonMenuPressed) this.input.buttonMenuPressed = false;
      this.setState('playing');
    }
  }

  _updatePlaying(dt) {
    // Phase switch (keyboard or touch)
    if (this.input.wasPressed('Space') || this.input.buttonPhasePressed) {
      if (this.input.buttonPhasePressed) this.input.buttonPhasePressed = false;
      this.player.phase = this.player.phase === PHASE_A ? PHASE_B : PHASE_A;
      this.sound.playPhaseSwitch(this.player.phase);
      this.rings.push(new Ring(this.player.x, this.player.y, 120, 0.5, phaseColor(this.player.phase)));
      this.particles.emit(this.player.x, this.player.y, 20, {
        speedMin: 60, speedMax: 150, lifeMin: 0.3, lifeMax: 0.7,
        color: phaseColor(this.player.phase), sizeMin: 1.5, sizeMax: 3,
      });
    }

    // Restart (keyboard or touch)
    if (this.input.wasPressed('KeyR') || this.input.buttonRestartPressed) {
      if (this.input.buttonRestartPressed) this.input.buttonRestartPressed = false;
      this.loadLevel(this.currentLevel);
      return;
    }

    // Back to title (keyboard or touch)
    if (this.input.wasPressed('Escape') || this.input.buttonMenuPressed) {
      if (this.input.buttonMenuPressed) this.input.buttonMenuPressed = false;
      this.setState('title');
      this.particles.particles = [];
      this.rings = [];
      return;
    }

    // Player movement
    const mov = this.input.getMovementVector();
    const { vx, vy, len } = mov;

    const nx = this.player.x + vx * PLAYER_SPEED * dt;
    const ny = this.player.y + vy * PLAYER_SPEED * dt;
    if (this.canMoveTo(nx, this.player.y)) this.player.x = nx;
    if (this.canMoveTo(this.player.x, ny)) this.player.y = ny;

    // Trail
    if (len > 0) {
      this.player.trail.push({ x: this.player.x, y: this.player.y, life: 0.4, maxLife: 0.4 });
      if (this.player.trail.length > 25) this.player.trail.shift();
      // Movement particles
      if (Math.random() < 0.4) {
        this.particles.emit(this.player.x, this.player.y, 1, {
          speedMin: 10, speedMax: 30, lifeMin: 0.2, lifeMax: 0.5,
          color: phaseColor(this.player.phase), sizeMin: 1, sizeMax: 2,
        });
      }
    }
    for (const t of this.player.trail) t.life -= dt;
    this.player.trail = this.player.trail.filter(t => t.life > 0);

    // Update bridge/barrier animations
    for (const obj of this.objects) {
      if (obj.type === 'bridge') {
        const target = obj.phase === this.player.phase ? 1 : 0;
        obj.anim = lerp(obj.anim, target, 1 - Math.exp(-6 * dt));
      }
      if (obj.type === 'barrier') {
        const target = obj.blockPhase === this.player.phase ? 1 : 0;
        obj.anim = lerp(obj.anim, target, 1 - Math.exp(-6 * dt));
      }
      if (obj.type === 'altar' && obj.active) {
        obj.activateAnim = Math.min(1, obj.activateAnim + dt * 2);
      }
    }

    // Gate open animation
    if (this.gateOpened) {
      this.gateOpenAnim = Math.min(1, this.gateOpenAnim + dt);
    }

    // Check altars
    this._checkAltars();

    // Check gate passage (stage 4 only)
    if (this.allAltarsActive) {
      const gate = this.objects.find(o => o.type === 'gate');
      if (gate) {
        if (!gate.open && !this.gateOpened) {
          gate.open = true;
          this.gateOpened = true;
          this.sound.playGateOpen();
          const gx = gate.gx * CELL + CELL / 2;
          const gy = gate.gy * CELL + CELL / 2;
          this.rings.push(new Ring(gx, gy, 200, 1.2, COL.gateOn));
          this.particles.emit(gx, gy, 40, {
            speedMin: 30, speedMax: 100, lifeMin: 0.8, lifeMax: 1.5,
            color: COL.altarActive, sizeMin: 2, sizeMax: 4,
          });
        }
        // Check if player reached the gate
        const gdist = dist(this.player.x, this.player.y, gate.gx * CELL + CELL / 2, gate.gy * CELL + CELL / 2);
        if (gate.open && gdist < CELL * 0.8) {
          this._triggerStageClear();
        }
      } else {
        // No gate in this level → clear when all altars active
        this._triggerStageClear();
      }
    }

    // Ambient particles near player
    if (Math.random() < 0.12) {
      this.particles.emit(
        this.player.x + rnd(-100, 100), this.player.y + rnd(-100, 100), 1,
        { speedMin: 3, speedMax: 10, lifeMin: 1, lifeMax: 2.5,
          color: phaseColor(this.player.phase), sizeMin: 0.5, sizeMax: 1.5 }
      );
    }

    // Altar proximity attraction particles
    for (const obj of this.objects) {
      if (obj.type !== 'altar' || obj.active) continue;
      const ax = obj.gx * CELL + CELL / 2;
      const ay = obj.gy * CELL + CELL / 2;
      const d = dist(this.player.x, this.player.y, ax, ay);
      if (d < ALTAR_RANGE * 2 && this.player.phase === obj.phase && Math.random() < 0.3) {
        const angle = Math.atan2(ay - this.player.y, ax - this.player.x);
        const startDist = rnd(30, 60);
        this.particles.emitDirectional(
          ax + Math.cos(angle + Math.PI) * startDist,
          ay + Math.sin(angle + Math.PI) * startDist,
          1, angle, 0.3,
          { speedMin: 20, speedMax: 50, lifeMin: 0.3, lifeMax: 0.6,
            color: phaseColor(obj.phase), sizeMin: 1, sizeMax: 2.5 }
        );
      }
    }

    // Camera
    const lvlW = this.gridW * CELL;
    const lvlH = this.gridH * CELL;
    this.camera.follow(this.player.x, this.player.y, this.W, this.H, lvlW, lvlH);
    this.camera.update(dt);
  }

  _checkAltars() {
    let count = 0;
    for (const obj of this.objects) {
      if (obj.type !== 'altar') continue;
      if (obj.active) { count++; continue; }
      const ax = obj.gx * CELL + CELL / 2;
      const ay = obj.gy * CELL + CELL / 2;
      const d = dist(this.player.x, this.player.y, ax, ay);
      if (d < ALTAR_RANGE && this.player.phase === obj.phase) {
        obj.active = true;
        obj.activateAnim = 0;
        count++;
        this.sound.playAltarActivate();
        this.particles.emitDirectional(ax, ay, 30, -Math.PI / 2, 0.5, {
          speedMin: 60, speedMax: 180, lifeMin: 0.6, lifeMax: 1.4,
          color: COL.altarActive, sizeMin: 2, sizeMax: 4,
        });
        this.rings.push(new Ring(ax, ay, 100, 0.8, COL.altarActive));
      }
    }
    this.altarsActivated = count;
    this.allAltarsActive = count >= this.altarsTotal;
  }

  _triggerStageClear() {
    if (this.state !== 'playing') return;
    this.setState('stageClear');
    this.sound.playStageClear();
    this.rings.push(new Ring(this.player.x, this.player.y, 400, 1.5, COL.white));
    this.particles.emit(this.player.x, this.player.y, 60, {
      speedMin: 30, speedMax: 150, lifeMin: 1, lifeMax: 2,
      color: COL.altarActive, sizeMin: 2, sizeMax: 5,
    });
  }

  _updateStageClear(dt) {
    if (this.stateTimer > 3) {
      if (this.currentLevel < LEVELS.length - 1) {
        this.loadLevel(this.currentLevel + 1);
        this.setState('stageIntro');
      } else {
        this.setState('gameComplete');
      }
    }
  }

  _updateGameComplete(dt) {
    // Ambient particles
    this.titleParticleTimer += dt;
    if (this.titleParticleTimer > 0.1) {
      this.titleParticleTimer = 0;
      this.particles.emit(rnd(0, this.W), rnd(0, this.H), 1, {
        speedMin: 5, speedMax: 30, lifeMin: 1.5, lifeMax: 3,
        color: COL.altarActive, sizeMin: 1, sizeMax: 3,
      });
    }
    const touchReturn = this.input.isTouchDevice() && (this.input.buttonPhasePressed || this.input.buttonMenuPressed);
    if (this.stateTimer > 3 && (this.input.wasPressed('Space') || this.input.wasPressed('Enter') || this.input.wasPressed('Escape') || touchReturn)) {
      if (this.input.buttonPhasePressed) this.input.buttonPhasePressed = false;
      if (this.input.buttonMenuPressed) this.input.buttonMenuPressed = false;
      this.setState('title');
      this.particles.particles = [];
      this.rings = [];
    }
  }

  _onClick(e) {
    if (this.state === 'title') {
      this._initSound();
      this.currentLevel = 0;
      this.loadLevel(0);
      this.setState('stageIntro');
    }
  }

  // ============================================================
  //  RENDERING
  // ============================================================
  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);

    switch (this.state) {
      case 'title': this._renderTitle(ctx); break;
      case 'stageIntro': this._renderStageIntro(ctx); break;
      case 'playing':
      case 'stageClear':
        this._renderPlaying(ctx);
        if (this.state === 'stageClear') this._renderStageClearOverlay(ctx);
        break;
      case 'gameComplete': this._renderGameComplete(ctx); break;
    }
  }

  // ---- TITLE ----
  _renderTitle(ctx) {
    // Background
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, '#050520');
    grad.addColorStop(1, '#0a0a30');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);

    // Stars
    this._drawBgStars(ctx, 0, 0);

    // Particles
    this.particles.draw(ctx, 0, 0);

    // Rings
    for (const r of this.rings) r.draw(ctx, 0, 0);

    // Central glow
    const cx = this.W / 2, cy = this.H / 2 - 40;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 200);
    g.addColorStop(0, 'rgba(100,60,200,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 200, cy - 200, 400, 400);
    ctx.restore();

    // Title text
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.save();
    ctx.shadowColor = COL.phaseA;
    ctx.shadowBlur = 30;
    ctx.fillStyle = COL.white;
    ctx.font = 'bold 42px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('Phase of Superposition', cx, cy - 20);
    ctx.restore();

    ctx.fillStyle = COL.textSub;
    ctx.font = '16px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('— 重ね合わせの位相 —', cx, cy + 30);

    // Start prompt
    const blink = Math.sin(this.time * 3) * 0.3 + 0.7;
    ctx.globalAlpha = blink;
    ctx.fillStyle = COL.phaseA;
    ctx.font = '20px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    const isTouch = this.input.isTouchDevice();
    ctx.fillText(isTouch ? 'TAP TO START' : 'CLICK or PRESS SPACE TO START', cx, cy + 100);
    ctx.globalAlpha = 1;

    // Controls
    ctx.fillStyle = COL.textSub;
    ctx.font = '14px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    if (isTouch) {
      ctx.fillText('ジョイスティック: 移動  大ボタン: 位相切替', cx, this.H - 50);
    } else {
      ctx.fillText('移動: WASD / 矢印キー    位相切替: SPACE    リスタート: R', cx, this.H - 50);
    }

    // Draw touch UI on title screen
    if (isTouch && this.input.buttonPhase) {
      // Show touch buttons preview
      this._drawTouchUI(ctx);
    }
  }

  // ---- STAGE INTRO ----
  _renderStageIntro(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, '#050520');
    grad.addColorStop(1, '#0a0a30');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);
    this._drawBgStars(ctx, 0, 0);

    const lvl = LEVELS[this.currentLevel];
    const cx = this.W / 2, cy = this.H / 2;
    const fadeIn = clamp(this.stateTimer / 0.8, 0, 1);
    ctx.globalAlpha = fadeIn;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.save();
    ctx.shadowColor = COL.phaseA;
    ctx.shadowBlur = 20;
    ctx.fillStyle = COL.white;
    ctx.font = 'bold 36px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(lvl.name, cx, cy - 50);
    ctx.restore();

    ctx.fillStyle = COL.phaseA;
    ctx.font = '28px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(lvl.title, cx, cy);

    ctx.fillStyle = COL.textSub;
    ctx.font = '16px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(lvl.subtitle, cx, cy + 35);

    ctx.fillStyle = COL.textMain;
    ctx.font = 'italic 18px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(`"${lvl.poem}"`, cx, cy + 90);

    ctx.globalAlpha = 1;

    // Touch UI on stage intro
    if (this.input.isTouchDevice() && this.input.buttonPhase) {
      this._drawTouchUI(ctx);
    }
  }

  // ---- PLAYING ----
  _renderPlaying(ctx) {
    const camX = this.camera.x;
    const camY = this.camera.y;

    // Background
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, this.player.phase === PHASE_A ? '#040418' : '#0a0418');
    grad.addColorStop(1, this.player.phase === PHASE_A ? '#080830' : '#100830');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);

    this._drawBgStars(ctx, camX * 0.1, camY * 0.1);

    // Nebula patches
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const nebulaColor = this.player.phase === PHASE_A ? 'rgba(0,100,180,' : 'rgba(120,30,160,';
    for (let i = 0; i < 3; i++) {
      const nx = ((200 + i * 400 - camX * 0.05) % (this.W + 300) + this.W + 300) % (this.W + 300) - 150;
      const ny = ((150 + i * 300 - camY * 0.05) % (this.H + 300) + this.H + 300) % (this.H + 300) - 150;
      const nr = 120 + i * 30;
      const ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
      ng.addColorStop(0, nebulaColor + '0.04)');
      ng.addColorStop(0.5, nebulaColor + '0.02)');
      ng.addColorStop(1, nebulaColor + '0)');
      ctx.fillStyle = ng;
      ctx.fillRect(nx - nr, ny - nr, nr * 2, nr * 2);
    }
    ctx.restore();

    // Grid: determine visible range
    const startGX = Math.max(0, Math.floor(camX / CELL) - 1);
    const startGY = Math.max(0, Math.floor(camY / CELL) - 1);
    const endGX = Math.min(this.gridW, Math.ceil((camX + this.W) / CELL) + 1);
    const endGY = Math.min(this.gridH, Math.ceil((camY + this.H) / CELL) + 1);

    // Draw floors
    for (let gy = startGY; gy < endGY; gy++) {
      for (let gx = startGX; gx < endGX; gx++) {
        const sx = gx * CELL - camX;
        const sy = gy * CELL - camY;
        if (this.grid[gy] && this.grid[gy][gx] === 0) {
          ctx.fillStyle = COL.floor;
          ctx.fillRect(sx, sy, CELL, CELL);
          // Subtle grid lines
          ctx.strokeStyle = COL.floorLine;
          ctx.lineWidth = 0.5;
          ctx.strokeRect(sx, sy, CELL, CELL);
        }
      }
    }

    // Draw walls
    for (let gy = startGY; gy < endGY; gy++) {
      for (let gx = startGX; gx < endGX; gx++) {
        if (this.grid[gy] && this.grid[gy][gx] === 1) {
          const obj = this._objAt(gx, gy);
          if (obj && obj.type === 'bridge') continue; // draw bridges separately
          const sx = gx * CELL - camX;
          const sy = gy * CELL - camY;
          ctx.fillStyle = COL.wallInner;
          ctx.fillRect(sx, sy, CELL, CELL);
          // Edge highlight
          ctx.fillStyle = COL.wallEdge;
          ctx.fillRect(sx, sy, CELL, 2);
          ctx.fillRect(sx, sy, 2, CELL);
          ctx.fillStyle = COL.wall;
          ctx.fillRect(sx + 2, sy + 2, CELL - 4, CELL - 4);
        }
      }
    }

    // Draw bridges
    this._drawBridges(ctx, camX, camY);

    // Draw barriers
    this._drawBarriers(ctx, camX, camY);

    // Draw gates
    this._drawGates(ctx, camX, camY);

    // Draw altars
    this._drawAltars(ctx, camX, camY);

    // Draw player wave field
    this._drawWaveField(ctx, camX, camY);

    // Draw player trail
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const t of this.player.trail) {
      const a = (t.life / t.maxLife) * 0.3;
      ctx.globalAlpha = a;
      ctx.fillStyle = phaseColor(this.player.phase);
      ctx.beginPath();
      ctx.arc(t.x - camX, t.y - camY, 4 * (t.life / t.maxLife), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Draw player
    this._drawPlayer(ctx, camX, camY);

    // Particles
    this.particles.draw(ctx, camX, camY);

    // Rings
    for (const r of this.rings) r.draw(ctx, camX, camY);

    // Hints
    this._drawHints(ctx, camX, camY);

    // HUD
    this._drawHUD(ctx);

    // Touch UI
    if (this.input.isTouchDevice()) this._drawTouchUI(ctx);
  }

  _drawBgStars(ctx, offsetX, offsetY) {
    for (const s of this.bgStars) {
      const parallax = s.layer === 1 ? 0.3 : 0.15;
      const sx = ((s.x - offsetX * parallax) % (this.W + 100) + this.W + 100) % (this.W + 100) - 50;
      const sy = ((s.y - offsetY * parallax) % (this.H + 100) + this.H + 100) % (this.H + 100) - 50;
      const twinkle = (Math.sin(this.time * s.twinkleSpeed + s.x) * 0.3 + 0.7) * s.brightness;
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = COL.white;
      ctx.beginPath();
      ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawBridges(ctx, camX, camY) {
    for (const obj of this.objects) {
      if (obj.type !== 'bridge') continue;
      const sx = obj.gx * CELL - camX;
      const sy = obj.gy * CELL - camY;
      const color = obj.phase === PHASE_A ? COL.phaseA : COL.phaseB;
      const alpha = obj.anim;

      // Ghost outline (always visible but faint)
      ctx.save();
      ctx.globalAlpha = 0.1 + alpha * 0.1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(sx + 4, sy + 4, CELL - 8, CELL - 8);
      ctx.setLineDash([]);
      ctx.restore();

      if (alpha > 0.05) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.7;
        // Bridge platform
        const grad = ctx.createLinearGradient(sx, sy, sx, sy + CELL);
        grad.addColorStop(0, color);
        grad.addColorStop(0.5, 'rgba(255,255,255,0.3)');
        grad.addColorStop(1, color);
        ctx.fillStyle = grad;
        ctx.fillRect(sx + 2, sy + 2, CELL - 4, CELL - 4);

        // Energy flow lines
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.4;
        const flowOffset = (this.time * 60) % CELL;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        for (let i = -1; i < 3; i++) {
          const ly = sy + (flowOffset + i * CELL / 3) % CELL;
          if (ly >= sy && ly <= sy + CELL) {
            ctx.beginPath();
            ctx.moveTo(sx + 6, ly);
            ctx.lineTo(sx + CELL - 6, ly);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
  }

  _drawBarriers(ctx, camX, camY) {
    for (const obj of this.objects) {
      if (obj.type !== 'barrier') continue;
      const sx = obj.gx * CELL - camX;
      const sy = obj.gy * CELL - camY;
      const alpha = obj.anim;

      if (alpha > 0.05) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.5;
        // Barrier membrane
        const grad = ctx.createRadialGradient(sx + CELL / 2, sy + CELL / 2, 0, sx + CELL / 2, sy + CELL / 2, CELL / 2);
        grad.addColorStop(0, 'rgba(255,50,50,0.4)');
        grad.addColorStop(0.7, 'rgba(255,100,50,0.2)');
        grad.addColorStop(1, 'rgba(255,50,50,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(sx, sy, CELL, CELL);

        // Pulsing border
        const pulse = Math.sin(this.time * 4) * 0.2 + 0.8;
        ctx.globalAlpha = alpha * 0.6 * pulse;
        ctx.strokeStyle = '#ff4444';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx + 3, sy + 3, CELL - 6, CELL - 6);

        // Cross pattern
        ctx.globalAlpha = alpha * 0.3;
        ctx.beginPath();
        ctx.moveTo(sx + 8, sy + 8);
        ctx.lineTo(sx + CELL - 8, sy + CELL - 8);
        ctx.moveTo(sx + CELL - 8, sy + 8);
        ctx.lineTo(sx + 8, sy + CELL - 8);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _drawGates(ctx, camX, camY) {
    for (const obj of this.objects) {
      if (obj.type !== 'gate') continue;
      const cx = obj.gx * CELL + CELL / 2 - camX;
      const cy = obj.gy * CELL + CELL / 2 - camY;

      ctx.save();
      if (obj.open) {
        // Open gate: golden portal
        const openProg = clamp(this.gateOpenAnim, 0, 1);
        ctx.globalCompositeOperation = 'lighter';

        // Outer ring
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = COL.gateOn;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, CELL / 2 * openProg, 0, Math.PI * 2);
        ctx.stroke();

        // Inner glow
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, CELL / 2 * openProg);
        g.addColorStop(0, 'rgba(255,215,0,0.4)');
        g.addColorStop(1, 'rgba(255,215,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, CELL / 2 * openProg, 0, Math.PI * 2);
        ctx.fill();

        // Rotating ring segments
        ctx.globalAlpha = 0.4 * openProg;
        for (let i = 0; i < 8; i++) {
          const a = (this.time * 0.5 + i * Math.PI / 4);
          ctx.beginPath();
          ctx.arc(cx, cy, CELL / 2 - 4, a, a + Math.PI / 6);
          ctx.stroke();
        }
      } else {
        // Closed gate: dim ring
        ctx.globalAlpha = 0.3 + Math.sin(this.time * 2) * 0.1;
        ctx.strokeStyle = COL.gateOff;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, CELL / 2 - 4, 0, Math.PI * 2);
        ctx.stroke();

        // Dim center
        ctx.globalAlpha = 0.15;
        ctx.fillStyle = COL.gateOff;
        ctx.beginPath();
        ctx.arc(cx, cy, CELL / 3, 0, Math.PI * 2);
        ctx.fill();

        // Gate label
        ctx.globalAlpha = 0.4 + Math.sin(this.time * 2) * 0.1;
        ctx.fillStyle = COL.gateOff;
        ctx.font = '10px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('門', cx, cy + CELL / 2 + 10);
      }
      ctx.restore();
    }
  }

  _drawAltars(ctx, camX, camY) {
    for (const obj of this.objects) {
      if (obj.type !== 'altar') continue;
      const cx = obj.gx * CELL + CELL / 2 - camX;
      const cy = obj.gy * CELL + CELL / 2 - camY;
      const aColor = phaseColor(obj.phase);
      const isNearby = dist(this.player.x, this.player.y, obj.gx * CELL + CELL / 2, obj.gy * CELL + CELL / 2) < ALTAR_RANGE * 1.5;
      const phaseMatch = this.player.phase === obj.phase;

      ctx.save();
      if (obj.active) {
        // Activated altar: bright golden glow
        const prog = obj.activateAnim;
        ctx.globalCompositeOperation = 'lighter';

        // Light pillar
        ctx.globalAlpha = 0.2 * prog;
        const pillarGrad = ctx.createLinearGradient(cx, cy - 200, cx, cy);
        pillarGrad.addColorStop(0, 'rgba(255,215,0,0)');
        pillarGrad.addColorStop(1, 'rgba(255,215,0,0.5)');
        ctx.fillStyle = pillarGrad;
        ctx.fillRect(cx - 6, cy - 200 * prog, 12, 200 * prog);

        // Main glow
        ctx.globalAlpha = 0.8;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 20);
        g.addColorStop(0, COL.altarActive);
        g.addColorStop(0.5, aColor);
        g.addColorStop(1, 'rgba(255,215,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, 20, 0, Math.PI * 2);
        ctx.fill();

        // Star shape
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = COL.white;
        this._drawStar(ctx, cx, cy, 5, 8, 4);
      } else {
        // Inactive altar
        const pulse = isNearby && phaseMatch ? (Math.sin(this.time * 5) * 0.3 + 0.7) : 0.4;

        // Base glow
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = pulse * 0.5;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 18);
        g.addColorStop(0, aColor);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();

        // Hexagonal base
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = aColor;
        ctx.lineWidth = 1.5;
        this._drawHexagon(ctx, cx, cy, 12);
        ctx.stroke();

        // Center dot
        ctx.globalAlpha = pulse;
        ctx.fillStyle = aColor;
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();

        // Proximity indicator
        if (isNearby && phaseMatch) {
          ctx.globalAlpha = pulse * 0.3;
          ctx.strokeStyle = aColor;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, 22 + Math.sin(this.time * 3) * 4, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Orbiting particles
        for (let i = 0; i < 2; i++) {
          const orbAngle = this.time * 1.5 + i * Math.PI;
          const orbR = 16;
          const ox = cx + Math.cos(orbAngle) * orbR;
          const oy = cy + Math.sin(orbAngle) * orbR;
          ctx.globalAlpha = 0.5;
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = aColor;
          ctx.beginPath();
          ctx.arc(ox, oy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Phase label
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = aColor;
        ctx.font = 'bold 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(obj.phase === PHASE_A ? 'A' : 'B', cx, cy + 16);
      }
      ctx.restore();
    }
  }

  _drawStar(ctx, cx, cy, points, outerR, innerR) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i * Math.PI / points) - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  }

  _drawHexagon(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI / 3) - Math.PI / 6;
      if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.closePath();
  }

  _drawWaveField(ctx, camX, camY) {
    const px = this.player.x - camX;
    const py = this.player.y - camY;
    const color = phaseColor(this.player.phase);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Multiple expanding rings
    for (let i = 0; i < 3; i++) {
      const phase = ((this.time * 1.5 + i * 0.33) % 1);
      const r = WAVE_MAX_R * phase;
      const alpha = (1 - phase) * 0.15;
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 * (1 - phase);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPlayer(ctx, camX, camY) {
    const px = this.player.x - camX;
    const py = this.player.y - camY;
    const color = phaseColor(this.player.phase);
    const glow = phaseGlow(this.player.phase);

    ctx.save();

    // Outer aura
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.3;
    const auraG = ctx.createRadialGradient(px, py, 0, px, py, PLAYER_VISUAL_R * 2.5);
    auraG.addColorStop(0, color);
    auraG.addColorStop(0.4, glow);
    auraG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = auraG;
    ctx.beginPath();
    ctx.arc(px, py, PLAYER_VISUAL_R * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Inner glow
    ctx.globalAlpha = 0.7;
    const innerG = ctx.createRadialGradient(px, py, 0, px, py, PLAYER_VISUAL_R);
    innerG.addColorStop(0, COL.white);
    innerG.addColorStop(0.3, color);
    innerG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = innerG;
    ctx.beginPath();
    ctx.arc(px, py, PLAYER_VISUAL_R, 0, Math.PI * 2);
    ctx.fill();

    // Bright core
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = COL.white;
    ctx.beginPath();
    ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawHints(ctx, camX, camY) {
    const lvl = LEVELS[this.currentLevel];
    for (const hint of this.hints) {
      const hx = hint.gx * CELL + CELL / 2;
      const hy = hint.gy * CELL + CELL / 2;
      const d = dist(this.player.x, this.player.y, hx, hy);
      if (d < hint.range) {
        const alpha = clamp(1 - d / hint.range, 0, 0.85);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';

        // Background panel
        ctx.font = '13px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
        const metrics = ctx.measureText(hint.text);
        const tw = metrics.width + 20;
        const tx = hx - camX;
        const ty = hy - camY - 30;

        ctx.fillStyle = 'rgba(10,10,40,0.7)';
        ctx.beginPath();
        ctx.roundRect(tx - tw / 2, ty - 18, tw, 24, 6);
        ctx.fill();

        ctx.fillStyle = COL.textMain;
        ctx.fillText(hint.text, tx, ty + 2);
        ctx.restore();
      }
    }
  }

  _drawTouchUI(ctx) {
    if (!this.input.buttonPhase) return;

    ctx.save();
    const pad = 16;
    const btnR = TOUCH_BTN_PHASE_R;
    const btnSmall = TOUCH_BTN_SMALL;

    // Joystick background
    const jx = this.input.joystickBase.cx;
    const jy = this.input.joystickBase.cy;
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = COL.textMain;
    ctx.beginPath();
    ctx.arc(jx, jy, TOUCH_JOY_MAX, 0, Math.PI * 2);
    ctx.fill();

    // Joystick thumb
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = COL.phaseA;
    const thumbX = jx + this.input.joystickX * (TOUCH_JOY_MAX - 8);
    const thumbY = jy + this.input.joystickY * (TOUCH_JOY_MAX - 8);
    ctx.beginPath();
    ctx.arc(thumbX, thumbY, 12, 0, Math.PI * 2);
    ctx.fill();

    // Phase button (large circle, bottom-right)
    ctx.globalAlpha = this.input.buttonPhasePressed ? 0.8 : 0.5;
    ctx.fillStyle = phaseColor(this.player.phase);
    ctx.beginPath();
    ctx.arc(this.input.buttonPhase.cx, this.input.buttonPhase.cy, btnR, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.strokeStyle = phaseColor(this.player.phase);
    ctx.lineWidth = 2;
    ctx.stroke();

    // Phase label
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = this.player.phase === PHASE_A ? '#001133' : '#220033';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.player.phase === PHASE_A ? 'A' : 'B', this.input.buttonPhase.cx, this.input.buttonPhase.cy);

    // Restart button (small, bottom-left)
    ctx.globalAlpha = this.input.buttonRestartPressed ? 0.8 : 0.5;
    ctx.fillStyle = COL.textSub;
    ctx.beginPath();
    ctx.roundRect(this.input.buttonRestart.x, this.input.buttonRestart.y, btnSmall, btnSmall, 4);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.strokeStyle = COL.textSub;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('R', this.input.buttonRestart.cx, this.input.buttonRestart.cy);

    // Menu button (small, bottom-right corner)
    ctx.globalAlpha = this.input.buttonMenuPressed ? 0.8 : 0.5;
    ctx.fillStyle = COL.textSub;
    ctx.beginPath();
    ctx.roundRect(this.input.buttonMenu.x, this.input.buttonMenu.y, btnSmall, btnSmall, 4);
    ctx.fill();

    ctx.globalAlpha = 1;
    ctx.strokeStyle = COL.textSub;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⋯', this.input.buttonMenu.cx, this.input.buttonMenu.cy);

    ctx.restore();
  }

  _drawHUD(ctx) {
    const lvl = LEVELS[this.currentLevel];
    const isTouch = this.input.isTouchDevice();
    const pad = isTouch ? 16 : 20;

    ctx.save();

    // Stage name (top-left)
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(10,10,40,0.6)';
    ctx.beginPath();
    ctx.roundRect(pad - 8, pad - 6, 180, 34, 8);
    ctx.fill();
    ctx.fillStyle = COL.textMain;
    ctx.font = isTouch ? '13px "Segoe UI"' : '15px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(`${lvl.name} — ${lvl.title}`, pad, pad);

    // Phase indicator (top-right)
    const phaseText = this.player.phase === PHASE_A ? 'Phase A' : 'Phase B';
    const phaseCol = phaseColor(this.player.phase);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(10,10,40,0.6)';
    ctx.beginPath();
    ctx.roundRect(this.W - pad - 130, pad - 6, 138, 34, 8);
    ctx.fill();
    ctx.fillStyle = phaseCol;
    ctx.font = isTouch ? 'bold 13px "Segoe UI"' : 'bold 15px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(phaseText, this.W - pad, pad);

    // Phase dot
    ctx.beginPath();
    ctx.arc(this.W - pad - 100, pad + 10, 6, 0, Math.PI * 2);
    ctx.fillStyle = phaseCol;
    ctx.fill();

    // Altar counter (bottom-center, repositioned for mobile)
    const counterY = isTouch ? this.H - pad - 90 : this.H - pad - 30;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(10,10,40,0.6)';
    const counterW = 160;
    ctx.beginPath();
    ctx.roundRect(this.W / 2 - counterW / 2, counterY, counterW, 34, 8);
    ctx.fill();

    ctx.fillStyle = this.allAltarsActive ? COL.altarActive : COL.textMain;
    ctx.font = isTouch ? '13px "Segoe UI"' : '15px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(`祭壇 ${this.altarsActivated} / ${this.altarsTotal}`, this.W / 2, counterY + 32);

    // Controls hint (top-center, only for desktop)
    if (!isTouch) {
      ctx.textAlign = 'center';
      ctx.fillStyle = COL.textSub;
      ctx.font = '11px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
      ctx.globalAlpha = 0.5;
      ctx.fillText('移動: WASD/矢印  位相: SPACE  リスタート: R  メニュー: ESC', this.W / 2, this.H - pad);
    }

    ctx.restore();
  }

  // ---- STAGE CLEAR OVERLAY ----
  _renderStageClearOverlay(ctx) {
    const prog = clamp(this.stateTimer / 1.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = prog * 0.3;
    ctx.fillStyle = COL.white;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = clamp((this.stateTimer - 0.3) / 0.5, 0, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.shadowColor = COL.altarActive;
    ctx.shadowBlur = 30;
    ctx.fillStyle = COL.white;
    ctx.font = 'bold 40px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('STAGE CLEAR', this.W / 2, this.H / 2);

    ctx.shadowBlur = 0;
    ctx.fillStyle = COL.altarActive;
    ctx.font = '18px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    const lvl = LEVELS[this.currentLevel];
    ctx.fillText(`${lvl.title} — ${lvl.subtitle}`, this.W / 2, this.H / 2 + 40);
    ctx.restore();
  }

  // ---- GAME COMPLETE ----
  _renderGameComplete(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, '#0a0520');
    grad.addColorStop(0.5, '#150a30');
    grad.addColorStop(1, '#0a0520');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.W, this.H);

    this._drawBgStars(ctx, 0, 0);
    this.particles.draw(ctx, 0, 0);

    const cx = this.W / 2, cy = this.H / 2;
    const fadeIn = clamp(this.stateTimer / 2, 0, 1);
    ctx.globalAlpha = fadeIn;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Central glow
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx, cy - 30, 0, cx, cy - 30, 250);
    g.addColorStop(0, 'rgba(255,215,0,0.15)');
    g.addColorStop(0.5, 'rgba(100,60,200,0.08)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.restore();

    ctx.save();
    ctx.shadowColor = COL.altarActive;
    ctx.shadowBlur = 40;
    ctx.fillStyle = COL.white;
    ctx.font = 'bold 38px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('Phase of Superposition', cx, cy - 60);
    ctx.restore();

    ctx.fillStyle = COL.altarActive;
    ctx.font = 'italic 22px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('"宇宙の記憶が、いま目覚めた"', cx, cy);

    ctx.fillStyle = COL.textMain;
    ctx.font = '16px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('すべてのステージをクリアしました', cx, cy + 50);

    if (this.stateTimer > 3) {
      const blink = Math.sin(this.time * 3) * 0.3 + 0.7;
      ctx.globalAlpha = blink * fadeIn;
      ctx.fillStyle = COL.phaseA;
      ctx.font = '16px "Segoe UI", "Helvetica Neue", Arial, sans-serif';
      const isTouch = this.input.isTouchDevice();
      ctx.fillText(isTouch ? 'TAP TO RETURN' : 'PRESS SPACE TO RETURN', cx, cy + 110);
    }

    ctx.globalAlpha = 1;

    // Touch UI on game complete
    if (this.input.isTouchDevice() && this.input.buttonPhase) {
      this._drawTouchUI(ctx);
    }
  }
}

// ============================================================
//  INITIALIZATION
// ============================================================
window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('gameCanvas');
  const game = new Game(canvas);
  window._game = game; // debug access
  game.start();
});
