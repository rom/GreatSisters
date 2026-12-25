// The game itself: physics, the sisters, power-ups, creatures, bosses,
// scoring and drawing of one level. The UI (ui.js) creates a Game per
// level, feeds it input every frame and listens for its events.

import { TAU, clamp, lerp, rng, ellipse, rgba, starPath, roundRect } from './util.js';
import { TILE, WORLDS, SOLID, ONEWAY, tileset, tileCanvas, drawBonusBlock, drawLiquid, backgroundLayers, drawSky, drawAmbient } from './art/world.js';
import { drawSister, sisterPalette, newAnimState, updateAnim, drawPortrait } from './art/sisters.js';
import { drawEnemy, drawBoss, drawItem, drawGate, ENEMY_SIZE, BOSS_SIZE, GEM_COLORS } from './art/enemies.js';
import { generateLevel, ROWS, LEVEL_COUNT, worldOf } from './levels.js';
import { DIFF, settings, xpLevel, xpForLevel } from './settings.js';
import { audio } from './audio.js';

const T = TILE;
export const VIEW_H = ROWS * T; // 480 units

const GRAV = 1650;
const GRAV_HOLD = 1250;
const MAX_FALL = 760;
const RUN = 205;
const ACC_G = 1500;
const ACC_A = 1050;
const FRICTION = 1900;
const JUMP_V = 615;
const STOMP_V = 420;

const FLYERS = new Set(['moth', 'glim', 'jelly', 'cloudlet']);

export class Game {
  /**
   * o: { level, players: [{id:'p1', sister:'lova', lives, score, stats, punk, power}],
   *      difficulty, variant, demo, t (translate fn), events (fn(name, data)) }
   */
  constructor(o) {
    this.o = o;
    this.n = o.level;
    this.L = generateLevel(o.level);
    this.world = this.L.world;
    this.W = WORLDS[this.world];
    this.diff = DIFF[o.difficulty] || DIFF.normal;
    this.variant = o.variant || 'dream';
    this.tr = o.t || ((k) => k);
    this.emit = o.events || (() => {});
    this.demo = !!o.demo;
    this.R = rng(this.L.seed + 17);
    this.grid = this.L.grid.map((r) => r.slice());
    this.cols = this.L.w;
    this.time = 0;
    this.timeLeft = this.L.timeLimit * this.diff.time * (this.variant === 'timeAttack' ? 0.6 : 1);
    this.state = 'intro';
    this.stateT = 0;
    this.camX = 0;
    this.shake = 0;
    this.flash = 0;
    this.freezeT = 0;
    this.particles = [];
    this.shots = [];
    this.eshots = [];
    this.bolts = [];
    this.bumps = new Map();
    this.combo = 0;
    this.levelScore = 0;
    this.gemsThisLevel = 0;
    this.shards = 0;
    this.shardTotal = this.L.items.filter((i) => i.kind === 'moonShard').length;
    this.checkpoint = { x: this.L.start.x * T + T / 2, y: (this.L.start.y + 1) * T };
    this.cpReached = new Set();
    this.arenaLocked = false;
    this.boss = null;
    this.bossDefeated = false;
    this.ended = false;
    this.warnedTime = false;

    // Players.
    this.players = o.players.map((p, i) => this.makePlayer(p, i));
    // Items.
    this.items = this.L.items.map((it) => ({
      ...it, x: it.x * T + T / 2, y: it.y * T + T / 2, t: this.R() * 10, color: GEM_COLORS[Math.floor(this.R() * GEM_COLORS.length)],
      vy: 0, vx: 0, static: true, compress: 0,
    }));
    for (const it of this.items) if (it.kind === 'spring') it.y = (Math.floor(it.y / T) + 1) * T;
    // Enemies: density depends on the difficulty.
    this.enemies = this.L.entities
      .filter((e) => e.density < this.diff.enemy || e.density < 0.12)
      .map((e) => this.makeEnemy(e.type, e.x * T + T / 2, (e.y + 1) * T));
    if (this.L.boss) {
      const b = this.L.boss;
      this.bossInfo = b;
    }
  }

  makePlayer(p, i) {
    const st = p.stats || { xp: 0, stamina: 0, strength: 0 };
    const maxHearts = this.variant === 'oneLife' ? 1 : Math.min(8, this.diff.hearts + Math.floor(st.stamina / 5));
    return {
      id: p.id, idx: i, sister: p.sister, pal: sisterPalette(p.sister, settings.colors[p.sister]),
      x: this.checkpoint.x + i * 36, y: this.checkpoint.y, vx: 0, vy: 0, w: 18, h: 44, facing: 1,
      onGround: false, coyote: 0, jumpBuf: 0, jumping: false,
      punk: !!p.punk, power: p.power || 0, shield: false,
      hearts: maxHearts, maxHearts, lives: p.lives, score: p.score || 0, gems: p.gems || 0, stats: { ...st },
      inv: 2, dead: false, deadT: 0, out: p.lives <= 0, st: newAnimState(i + 1), phase: 0, throwT: 0, headT: 0,
      shotCd: 0, inGate: false, gateT: 0, transform: 0, landT: 0, stompChain: 0,
    };
  }

  makeEnemy(type, x, y) {
    const [w, h] = ENEMY_SIZE[type] || [24, 22];
    const sp = (type === 'beetle' ? 52 : type === 'imp' ? 70 : type === 'burr' ? 58 : 40) * this.diff.speed;
    return {
      type, x, y, w: w - 4, h: h - 2, vx: -sp, vy: 0, speed: sp, facing: -1, alive: true, deadT: 0, flat: false,
      t: this.R() * 10, homeX: x, homeY: y - (FLYERS.has(type) ? 0 : 0), fly: FLYERS.has(type), state: 0, timer: 1 + this.R() * 2,
      onGround: false, roll: 0, active: false,
    };
  }

  // ---- tiles ------------------------------------------------------------------

  tile(cx, cy) {
    if (cy < 0) return '.';
    if (cy >= ROWS || cx < 0 || cx >= this.cols) return cx < 0 || cx >= this.cols ? 'X' : '.';
    return this.grid[cy][cx];
  }

  setTile(cx, cy, c) {
    if (cy >= 0 && cy < ROWS && cx >= 0 && cx < this.cols && this.grid[cy][cx] !== c) {
      this.grid[cy][cx] = c;
      this.tileVersion = (this.tileVersion || 0) + 1; // the 3D view rebuilds its tiles
    }
  }

  solidFor(ch, e) {
    if (SOLID.has(ch)) return true;
    if (ch === 'L' && e && e.shield) return true;
    return false;
  }

  /** Move an entity with tile collisions. Returns { hitX, hitUp, hitDown, heads[] }. */
  move(e, dx, dy, opts = {}) {
    const res = { hitX: false, hitUp: false, hitDown: false, heads: [] };
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 8));
    const sx = dx / steps, sy = dy / steps;
    e.onGround = false;
    for (let s = 0; s < steps; s++) {
      if (sx) {
        e.x += sx;
        const x0 = Math.floor((e.x - e.w / 2) / T), x1 = Math.floor((e.x + e.w / 2 - 0.01) / T);
        const y0 = Math.floor((e.y - e.h + 1) / T), y1 = Math.floor((e.y - 1) / T);
        for (let cy = y0; cy <= y1; cy++) {
          for (const cx of sx > 0 ? [x1] : [x0]) {
            if (this.solidFor(this.tile(cx, cy), e)) {
              e.x = sx > 0 ? cx * T - e.w / 2 - 0.01 : (cx + 1) * T + e.w / 2 + 0.01;
              res.hitX = true;
            }
          }
        }
      }
      if (sy) {
        const prevBottom = e.y;
        e.y += sy;
        const x0 = Math.floor((e.x - e.w / 2 + 1) / T), x1 = Math.floor((e.x + e.w / 2 - 1) / T);
        if (sy > 0) {
          const cy = Math.floor((e.y - 0.01) / T);
          for (let cx = x0; cx <= x1; cx++) {
            const ch = this.tile(cx, cy);
            const top = cy * T;
            if (this.solidFor(ch, e) || (ONEWAY.has(ch) && !opts.dropThrough && prevBottom <= top + 0.5)) {
              e.y = top;
              res.hitDown = true;
              e.onGround = true;
            }
          }
        } else {
          const cy = Math.floor((e.y - e.h) / T);
          for (let cx = x0; cx <= x1; cx++) {
            if (this.solidFor(this.tile(cx, cy), e)) {
              e.y = (cy + 1) * T + e.h;
              res.hitUp = true;
              res.heads.push([cx, cy]);
            }
          }
        }
      }
    }
    // Ground probe when standing still.
    if (!dy || !res.hitDown) {
      const cy = Math.floor((e.y + 0.5) / T);
      const x0 = Math.floor((e.x - e.w / 2 + 1) / T), x1 = Math.floor((e.x + e.w / 2 - 1) / T);
      if (Math.abs(e.y - cy * T) < 0.6) {
        for (let cx = x0; cx <= x1; cx++) {
          const ch = this.tile(cx, cy);
          if (this.solidFor(ch, e) || (ONEWAY.has(ch) && !opts.dropThrough)) e.onGround = true;
        }
      }
    }
    return res;
  }

  // ---- update -----------------------------------------------------------------

  update(dt, inputs) {
    dt = Math.min(dt, 1 / 30);
    this.time += dt;
    this.stateT += dt;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.flash = Math.max(0, this.flash - dt * 2);
    for (const [k, v] of this.bumps) {
      const nv = v - dt * 5;
      if (nv <= 0) this.bumps.delete(k);
      else this.bumps.set(k, nv);
    }
    this.updateParticles(dt);

    if (this.state === 'intro') {
      for (const p of this.players) updateAnim(p.st, dt, 0, 0, 1);
      if (this.stateT > (this.demo ? 0.6 : 1.8)) this.setState('play');
      this.updateCamera(dt, true);
      return;
    }
    if (this.state === 'clear' || this.state === 'won') {
      for (const p of this.players) {
        updateAnim(p.st, dt, 0, 0, 1);
        if (p.inGate) p.gateT += dt;
      }
      for (const it of this.items) it.t += dt;
      if (this.state === 'clear' && this.stateT > 2.6 && !this.ended) {
        this.ended = true;
        this.emit('clear', this.summary());
      }
      return;
    }
    if (this.state === 'gameover') {
      if (this.stateT > 2.5 && !this.ended) {
        this.ended = true;
        this.emit('gameover', this.summary());
      }
      return;
    }
    if (this.state === 'transform') {
      // Short freeze while a sister turns punk.
      for (const p of this.players) {
        p.transform = Math.max(0, p.transform - dt);
        updateAnim(p.st, dt, 0, -300, p.facing);
      }
      if (this.stateT > 0.55) this.setState('play');
      return;
    }

    // --- play ---
    if (!this.arenaLocked || this.boss) {
      this.timeLeft -= dt;
      if (this.timeLeft < 30 && !this.warnedTime) {
        this.warnedTime = true;
        audio.sfx('warn');
        this.emit('hurry');
      }
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        for (const p of this.players) if (!p.dead && !p.out) this.killPlayer(p);
      }
    }
    this.freezeT = Math.max(0, this.freezeT - dt);
    this.players.forEach((p, i) => this.updatePlayer(p, inputs[i] || {}, dt));
    this.updateEnemies(dt);
    if (this.boss) this.updateBoss(dt);
    this.updateShots(dt);
    this.updateItems(dt);
    this.updateCamera(dt, false);
    this.checkArena();

    const alive = this.players.filter((p) => !p.out);
    if (!alive.length && !this.players.some((p) => p.dead)) {
      this.setState('gameover');
      audio.stopSong();
      audio.sfx('gameover');
    }
  }

  setState(s) {
    this.state = s;
    this.stateT = 0;
  }

  updatePlayer(p, inp, dt) {
    if (p.out) return;
    if (p.dead) {
      p.deadT += dt;
      p.vy += GRAV * dt;
      p.y += p.vy * dt;
      updateAnim(p.st, dt, 0, p.vy, p.facing);
      if (p.deadT > 1.6) this.respawn(p);
      return;
    }
    p.inv = Math.max(0, p.inv - dt);
    p.throwT = Math.max(0, p.throwT - dt);
    p.headT = Math.max(0, p.headT - dt);
    p.shotCd = Math.max(0, p.shotCd - dt);
    p.landT = Math.max(0, p.landT - dt);
    const speed = RUN * (1 + Math.min(0.15, p.stats.stamina * 0.004));
    let dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    p.crouch = !!inp.down && p.onGround && !dir;
    if (p.crouch) dir = 0;
    if (dir) {
      p.facing = dir;
      const acc = p.onGround ? ACC_G : ACC_A;
      p.vx += dir * acc * dt;
      if (Math.sign(p.vx) !== dir && p.onGround) p.vx += dir * FRICTION * dt * 0.6;
      p.vx = clamp(p.vx, -speed, speed);
    } else if (p.onGround) {
      const f = FRICTION * dt;
      p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
    } else {
      p.vx *= Math.pow(0.6, dt);
    }
    // Jump with buffer and coyote time; down+jump drops through platforms.
    if (inp.jumpPressed) p.jumpBuf = 0.13;
    p.jumpBuf = Math.max(0, p.jumpBuf - dt);
    p.coyote = p.onGround ? 0.1 : Math.max(0, p.coyote - dt);
    let drop = false;
    if (p.jumpBuf > 0 && p.coyote > 0) {
      if (inp.down && this.onOneWay(p)) {
        drop = true;
        p.y += 2;
      } else {
        p.vy = -JUMP_V;
        p.jumping = true;
        audio.sfx('jump');
        p.st.squash = -0.4;
      }
      p.jumpBuf = 0;
      p.coyote = 0;
    }
    if (p.jumping && !inp.jump && p.vy < -220) {
      p.vy *= 0.5;
      p.jumping = false;
    }
    if (p.vy >= 0) p.jumping = false;
    p.vy = Math.min(MAX_FALL, p.vy + (inp.jump && p.vy < 0 ? GRAV_HOLD : GRAV) * dt);
    const wasGround = p.onGround;
    const vyBefore = p.vy;
    const r = this.move(p, p.vx * dt, p.vy * dt, { dropThrough: drop || (inp.down && inp.jump) });
    if (r.hitX) p.vx = 0;
    if (r.hitDown) {
      if (!wasGround && vyBefore > 250) {
        p.st.squash = 0.5;
        p.landT = 0.12;
        audio.sfx('land');
        this.dust(p.x, p.y, 4);
      }
      p.vy = 0;
      p.stompChain = 0;
    }
    if (r.hitUp) {
      p.vy = Math.max(p.vy, 60);
      p.jumping = false;
      // Headbutt the block nearest to the head's centre.
      const heads = r.heads.sort((a, b) => Math.abs((a[0] + 0.5) * T - p.x) - Math.abs((b[0] + 0.5) * T - p.x));
      if (heads.length) this.headbutt(p, heads[0][0], heads[0][1]);
      p.headT = 0.25;
    }
    // Keep inside the level and (in co-op) the camera.
    const minX = (this.arenaLocked ? this.arenaMin : this.camX) + p.w / 2 + 2;
    const maxX = this.arenaLocked ? this.arenaMax - p.w / 2 - 2 : this.players.length > 1 ? this.camX + this.viewW - p.w / 2 - 2 : this.cols * T;
    if (p.x < minX) {
      p.x = minX;
      if (p.vx < 0) p.vx = 0;
    }
    if (p.x > maxX) {
      p.x = maxX;
      if (p.vx > 0) p.vx = 0;
    }
    // Fire.
    if (inp.firePressed && p.punk && p.power > 0 && p.shotCd <= 0) this.fire(p);

    // Hazards.
    const cx0 = Math.floor((p.x - p.w / 2 + 3) / T), cx1 = Math.floor((p.x + p.w / 2 - 3) / T);
    const cy0 = Math.floor((p.y - p.h + 4) / T), cy1 = Math.floor((p.y - 1) / T);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const ch = this.tile(cx, cy);
        if (ch === '^' && p.y > cy * T + 14) this.hurtPlayer(p, true);
        if (ch === '~') return this.killPlayer(p, 'water');
        if (ch === 'L' && !p.shield) return this.killPlayer(p, 'lava');
      }
    }
    if (p.shield && p.onGround && this.tile(Math.floor(p.x / T), Math.floor(p.y / T)) === 'L' && this.R() < 0.3) {
      this.particles.push({ x: p.x + (this.R() - 0.5) * 16, y: p.y, vx: 0, vy: -40, life: 0.6, max: 0.6, type: 'smoke', size: 5, color: '#ffffff' });
    }
    if (p.y > (ROWS + 1) * T) return this.killPlayer(p, 'fall');

    // Exit gate.
    const ex = this.L.exit.x * T + T / 2;
    if (!this.L.boss || this.bossDefeated) {
      if (Math.abs(p.x - ex) < 22 && p.y > (this.L.exit.y - 3) * T && !this.L.boss) this.reachGate(p);
    }

    // Anim.
    p.phase += Math.abs(p.vx) * dt * 0.075;
    updateAnim(p.st, dt, p.vx, p.vy, p.facing);
  }

  onOneWay(p) {
    const cy = Math.floor((p.y + 1) / T);
    return ONEWAY.has(this.tile(Math.floor(p.x / T), cy));
  }

  headbutt(p, cx, cy) {
    const ch = this.tile(cx, cy);
    const key = cx + ',' + cy;
    if (ch === '?') {
      this.setTile(cx, cy, 'U');
      this.bumps.set(key, 1);
      let content = this.L.blocks.get(key) || 'gems';
      if (content === 'power') content = !p.punk ? 'firewheel' : p.power === 0 ? 'dreamball' : p.power === 1 ? 'homing' : 'bigGem';
      const x = cx * T + T / 2, y = cy * T - 4;
      if (content === 'gems') {
        for (let i = 0; i < 3; i++) {
          this.items.push({ kind: 'gem', x, y, vx: (i - 1) * 50, vy: -420 - i * 30, t: 0, color: GEM_COLORS[i], popping: 0.5, collectTo: p });
        }
        audio.sfx('block');
      } else {
        this.items.push({ kind: content, x, y: y - 4, vx: content === 'firewheel' ? p.facing * 90 : 0, vy: -180, t: 0, rising: 0.35, color: '#ff4f9a' });
        audio.sfx('block');
      }
      this.bumpKill(cx, cy, p);
    } else if (ch === 'B') {
      if (p.punk) {
        this.setTile(cx, cy, '.');
        this.addScore(p, 50);
        audio.sfx('brick');
        this.shake = Math.max(this.shake, 0.25);
        const c = this.W.brick;
        for (let i = 0; i < 8; i++) {
          this.particles.push({
            x: cx * T + 8 + (i % 2) * 16, y: cy * T + 8 + Math.floor(i / 4) * 16, vx: (i % 2 ? 1 : -1) * (60 + this.R() * 120),
            vy: -300 - this.R() * 200, life: 1.2, max: 1.2, type: 'debris', size: 7, color: c, rot: this.R() * 6, vr: (this.R() - 0.5) * 20,
          });
        }
        this.bumpKill(cx, cy, p);
      } else {
        this.bumps.set(key, 1);
        audio.sfx('bump');
        this.bumpKill(cx, cy, p);
      }
    } else if (ch === 'U' || ch === '=' || ch === '#') {
      audio.sfx('bump');
    }
  }

  /** Enemies standing on a bumped block are knocked out. */
  bumpKill(cx, cy, p) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (Math.abs(e.y - cy * T) < 4 && Math.abs(e.x - (cx * T + T / 2)) < T) this.killEnemy(e, p, 'knock');
    }
    for (const it of this.items) {
      if (it.kind === 'gem' && it.static && Math.abs(it.x - (cx * T + T / 2)) < 8 && Math.abs(it.y - (cy * T - T / 2)) < 8) this.collect(p, it);
    }
  }

  fire(p) {
    const mine = this.shots.filter((s) => s.owner === p).length;
    const max = Math.round((p.power === 2 ? 3 : 2) * this.diff.shots);
    if (mine >= max) return;
    p.shotCd = 0.18;
    p.throwT = 0.25;
    const homing = p.power === 2;
    this.shots.push({
      owner: p, kind: homing ? 'homing' : 'ball', x: p.x + p.facing * 14, y: p.y - 30, vx: p.facing * (homing ? 300 : 330), vy: homing ? -40 : -120,
      life: homing ? 2.2 : 1.6, t: 0, r: homing ? 8 : 7,
    });
    audio.sfx(homing ? 'homing' : 'throw');
  }

  hurtPlayer(p, spikes = false) {
    if (p.inv > 0 || p.dead || this.state !== 'play') return;
    if (p.punk) {
      p.punk = false;
      p.power = 0;
      p.inv = 2;
      audio.sfx('unpunk');
      this.sparkle(p.x, p.y - 44, p.pal.punkA, 10);
      p.vy = -300;
      return;
    }
    p.hearts--;
    if (p.hearts <= 0) {
      this.killPlayer(p, spikes ? 'spikes' : 'hit');
      return;
    }
    p.inv = 2;
    p.vy = -320;
    p.vx = -p.facing * 120;
    audio.sfx('hurt');
    this.shake = Math.max(this.shake, 0.3);
  }

  killPlayer(p, why = 'hit') {
    if (p.dead || p.out) return;
    p.dead = true;
    p.deadT = 0;
    p.vy = why === 'fall' ? 0 : -520;
    p.vx = 0;
    p.punk = false;
    p.power = 0;
    p.shield = false;
    p.lives--;
    audio.sfx(why === 'water' || why === 'lava' ? 'water' : 'die');
    if (why === 'water' || why === 'lava') this.splash(p.x, p.y, why === 'lava' ? '#ff7a2a' : '#8ae8ff');
    this.shake = 0.4;
    this.emit('death', { player: p.id, why });
  }

  respawn(p) {
    p.dead = false;
    if (p.lives <= 0) {
      p.out = true;
      return;
    }
    const buddy = this.players.find((q) => q !== p && !q.dead && !q.out);
    if (buddy) {
      p.x = buddy.x - buddy.facing * 30;
      p.y = buddy.y - 4;
      for (let i = 0; i < 20 && this.solidFor(this.tile(Math.floor(p.x / T), Math.floor((p.y - 2) / T))); i++) p.y -= T;
    } else {
      p.x = this.checkpoint.x;
      p.y = this.checkpoint.y;
      if (!this.arenaLocked) this.timeLeft = Math.max(this.timeLeft, this.L.timeLimit * this.diff.time * (this.variant === 'timeAttack' ? 0.6 : 1));
      this.camX = clamp(p.x - this.viewW * 0.35, 0, this.cols * T - this.viewW);
      // Clear enemies right next to the respawn point.
      for (const e of this.enemies) if (e.alive && Math.abs(e.x - p.x) < 120) e.x += 160;
    }
    if (this.arenaLocked) {
      p.x = clamp(p.x, this.arenaMin + 30, this.arenaMax - 30);
      p.y = (this.bossInfo.y) * T;
    }
    p.vx = p.vy = 0;
    p.hearts = p.maxHearts;
    p.inv = 2.5;
    this.warnedTime = false;
  }

  addScore(p, n, x, y) {
    const v = Math.round(n * this.diff.score * (this.variant === 'timeAttack' ? 1.25 : 1));
    if (p) p.score += v;
    this.levelScore += v;
    if (x !== undefined) this.popup(x, y, String(v));
  }

  reachGate(p) {
    if (this.state !== 'play') return;
    p.inGate = true;
    this.finish();
  }

  finish() {
    audio.stopSong();
    audio.sfx('clear');
    const secs = Math.floor(this.timeLeft);
    const timeBonus = secs * (this.variant === 'timeAttack' ? 150 : 50);
    this.timeBonus = Math.round(timeBonus * this.diff.score);
    const lead = this.players.find((q) => !q.out) || this.players[0];
    lead.score += this.timeBonus;
    this.levelScore += this.timeBonus;
    for (const q of this.players) if (!q.out && q.dead) {
      q.dead = false;
      q.x = lead.x;
      q.y = lead.y;
    }
    this.setState('clear');
  }

  summary() {
    return {
      level: this.n, levelScore: this.levelScore, timeBonus: this.timeBonus || 0, gems: this.gemsThisLevel, shards: this.shards,
      shardTotal: this.shardTotal, players: this.players.map((p) => ({
        id: p.id, sister: p.sister, score: p.score, lives: Math.max(0, p.lives), gems: p.gems, punk: p.punk && !p.dead, power: p.dead ? 0 : p.power,
        stats: p.stats, out: p.out,
      })),
      boss: !!this.L.boss, final: this.n === LEVEL_COUNT, time: this.time,
    };
  }

  // ---- enemies ------------------------------------------------------------------

  updateEnemies(dt) {
    const frozen = this.freezeT > 0;
    const left = this.camX - 3 * T, right = this.camX + this.viewW + 3 * T;
    for (const e of this.enemies) {
      if (!e.alive) {
        e.deadT += dt;
        if (!e.flat) {
          e.vy += GRAV * dt;
          e.y += e.vy * dt;
          e.x += e.vx * dt;
        }
        continue;
      }
      if (!e.active) {
        if (e.x < right && e.x > left) e.active = true;
        else continue;
      }
      if (e.x < this.camX - 10 * T) continue;
      e.t += dt;
      if (frozen) {
        this.touchEnemy(e, true);
        continue;
      }
      const target = this.nearestPlayer(e.x, e.y);
      switch (e.type) {
        case 'moth': {
          e.x += e.vx * 0.8 * dt;
          if (Math.abs(e.x - e.homeX) > 3 * T) e.vx = -Math.sign(e.x - e.homeX) * e.speed;
          e.y = e.homeY + Math.sin(e.t * 2.2) * 18;
          e.facing = Math.sign(e.vx) || 1;
          break;
        }
        case 'glim': {
          if (target && e.state === 0 && Math.abs(target.x - e.x) < 150 && target.y > e.y) {
            e.state = 1;
            e.timer = 0;
            e.sx = e.x;
            e.sy = e.y;
            e.tx = target.x;
          }
          if (e.state === 1) {
            e.timer += dt;
            const u = Math.min(1, e.timer / 1.2);
            e.x = lerp(e.sx, e.tx + (e.tx - e.sx), u);
            e.y = e.sy + Math.sin(u * Math.PI) * 110;
            e.facing = Math.sign(e.tx - e.sx) || 1;
            if (u >= 1) {
              e.state = 2;
              e.timer = 0;
              e.homeX = e.x;
            }
          } else {
            e.y = e.homeY + Math.sin(e.t * 3) * 6;
            e.x += Math.sin(e.t * 0.8) * 20 * dt;
            if (e.state === 2 && (e.timer += dt) > 2) e.state = 0;
          }
          break;
        }
        case 'jelly':
          e.y = e.homeY + Math.sin(e.t * 1.6) * 40;
          e.x = e.homeX + Math.sin(e.t * 0.7) * 20;
          break;
        case 'cloudlet': {
          if (target) e.x += clamp(target.x - e.x, -1, 1) * e.speed * 0.6 * dt;
          e.y = e.homeY - 40 + Math.sin(e.t * 2) * 6;
          e.facing = target && target.x < e.x ? -1 : 1;
          if ((e.timer -= dt) <= 0) {
            e.timer = 2.4 / this.diff.speed;
            this.eshots.push({ kind: 'rain', x: e.x, y: e.y - 2, vx: 0, vy: 120, r: 4, life: 3, g: 600 });
          }
          break;
        }
        case 'hopper': {
          e.vy += GRAV * dt;
          if (e.onGround) {
            e.vx = 0;
            if ((e.timer -= dt) <= 0) {
              e.timer = 1.2 + this.R();
              e.facing = target && target.x < e.x ? -1 : 1;
              e.vy = -480;
              e.vx = e.facing * 110 * this.diff.speed;
            }
          }
          const r = this.move(e, e.vx * dt, e.vy * dt);
          if (r.hitDown || r.hitUp) e.vy = 0;
          if (r.hitX) e.vx = -e.vx;
          break;
        }
        default: {
          // Walkers turn at walls and at ledges.
          e.vy = Math.min(MAX_FALL, e.vy + GRAV * dt);
          const r = this.move(e, e.vx * dt, e.vy * dt);
          if (r.hitDown) e.vy = 0;
          if (r.hitX) e.vx = -e.vx;
          if (e.onGround) {
            const fx = e.x + Math.sign(e.vx) * (e.w / 2 + 2);
            const below = this.tile(Math.floor(fx / T), Math.floor((e.y + 4) / T));
            if (!SOLID.has(below) && !ONEWAY.has(below)) e.vx = -e.vx;
          }
          e.facing = Math.sign(e.vx) || e.facing;
          if (e.type === 'burr') e.roll += e.vx * dt * 0.1;
          if (e.y > (ROWS + 2) * T) e.alive = false;
        }
      }
      this.touchEnemy(e, false);
    }
    this.enemies = this.enemies.filter((e) => e.alive || e.deadT < 2.5);
  }

  touchEnemy(e, frozen) {
    for (const p of this.players) {
      if (p.dead || p.out || !e.alive) continue;
      if (Math.abs(p.x - e.x) > (p.w + e.w) / 2 || p.y < e.y - e.h || p.y - p.h > e.y) continue;
      const fromAbove = p.vy > 40 && p.y - p.vy * (1 / 60) <= e.y - e.h + 10;
      const spiky = e.type === 'burr' || (e.type === 'imp' && !p.shield);
      if (fromAbove && (!spiky || frozen)) {
        this.killEnemy(e, p, 'stomp');
        p.vy = -STOMP_V - (p.jumping ? 120 : 0);
        p.stompChain++;
        continue;
      }
      if (!frozen) this.hurtPlayer(p);
    }
  }

  killEnemy(e, p, how) {
    if (!e.alive) return;
    e.alive = false;
    e.deadT = 0;
    if (how === 'stomp') {
      e.flat = true;
      audio.sfx('stomp');
      const chain = p ? Math.min(8, p.stompChain + 1) : 1;
      this.addScore(p, 200 * chain, e.x, e.y - e.h);
      this.dust(e.x, e.y, 5);
    } else {
      e.vy = -380;
      e.vx = (p ? Math.sign(e.x - p.x) || 1 : 1) * 80;
      audio.sfx('hit');
      this.addScore(p, 300, e.x, e.y - e.h);
    }
    this.sparkle(e.x, e.y - e.h / 2, '#ffffff', 6);
  }

  nearestPlayer(x, y) {
    let best = null, bd = Infinity;
    for (const p of this.players) {
      if (p.dead || p.out) continue;
      const d = Math.abs(p.x - x) + Math.abs(p.y - y) * 0.5;
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  // ---- shots and projectiles ---------------------------------------------------

  updateShots(dt) {
    for (const s of this.shots) {
      s.t += dt;
      s.life -= dt;
      if (s.kind === 'homing') {
        const tgt = this.nearestTarget(s.x, s.y);
        if (tgt) {
          const dx = tgt.x - s.x, dy = tgt.y - s.y;
          const d = Math.hypot(dx, dy) || 1;
          s.vx += (dx / d) * 1400 * dt;
          s.vy += (dy / d) * 1400 * dt;
          const sp = Math.hypot(s.vx, s.vy);
          if (sp > 380) {
            s.vx *= 380 / sp;
            s.vy *= 380 / sp;
          }
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (this.solidFor(this.tile(Math.floor(s.x / T), Math.floor(s.y / T)))) s.life = 0;
        if (this.R() < 0.6) this.particles.push({ x: s.x, y: s.y, vx: 0, vy: 0, life: 0.3, max: 0.3, type: 'spark', size: 3, color: '#8ae8ff' });
      } else {
        s.vy += 1300 * dt;
        s.x += s.vx * dt;
        if (this.solidFor(this.tile(Math.floor(s.x / T), Math.floor(s.y / T)))) s.life = 0;
        s.y += s.vy * dt;
        const cy = Math.floor((s.y + s.r) / T);
        const ch = this.tile(Math.floor(s.x / T), cy);
        if (s.vy > 0 && (SOLID.has(ch) || ONEWAY.has(ch))) {
          s.y = cy * T - s.r;
          s.vy = -330;
        }
      }
      if (s.x < this.camX - 40 || s.x > this.camX + this.viewW + 40 || s.y > (ROWS + 1) * T) s.life = 0;
      // Hits.
      for (const e of this.enemies) {
        if (!e.alive || s.life <= 0) continue;
        if (Math.abs(e.x - s.x) < e.w / 2 + s.r && s.y > e.y - e.h - s.r && s.y < e.y + s.r) {
          this.killEnemy(e, s.owner, 'shot');
          s.life = 0;
        }
      }
      const b = this.boss;
      if (b && !b.dead && s.life > 0 && Math.abs(b.x - s.x) < b.w / 2 + s.r && s.y > b.y - b.h && s.y < b.y + 4) {
        this.damageBoss(1 + Math.floor(s.owner.stats.strength / 10), s.owner);
        s.life = 0;
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);

    for (const s of this.eshots) {
      s.life -= dt;
      s.vy += (s.g || 0) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.t = (s.t || 0) + dt;
      if (s.kind !== 'orb' && s.kind !== 'ring' && this.solidFor(this.tile(Math.floor(s.x / T), Math.floor(s.y / T)))) s.life = 0;
      if (this.freezeT > 0 && s.kind !== 'ring') s.life = 0;
      for (const p of this.players) {
        if (p.dead || p.out || s.life <= 0) continue;
        if (Math.abs(p.x - s.x) < p.w / 2 + s.r && s.y > p.y - p.h - s.r && s.y < p.y + s.r) {
          if ((s.kind === 'fire' || s.kind === 'ember') && p.shield) {
            s.life = 0;
            continue;
          }
          this.hurtPlayer(p);
          s.life = 0;
        }
      }
    }
    this.eshots = this.eshots.filter((s) => s.life > 0 && s.y < (ROWS + 2) * T);

    for (const b of this.bolts) {
      b.t += dt;
      if (b.t > 0.9 && !b.struck) {
        b.struck = true;
        this.flash = 0.4;
        audio.sfx('lightning');
        for (const p of this.players) if (!p.dead && Math.abs(p.x - b.x) < 22) this.hurtPlayer(p);
      }
    }
    this.bolts = this.bolts.filter((b) => b.t < 1.2);
  }

  nearestTarget(x, y) {
    let best = null, bd = 420;
    for (const e of this.enemies) {
      if (!e.alive || !e.active) continue;
      const d = Math.hypot(e.x - x, e.y - e.h / 2 - y);
      if (d < bd) {
        bd = d;
        best = { x: e.x, y: e.y - e.h / 2 };
      }
    }
    if (this.boss && !this.boss.dead) {
      const d = Math.hypot(this.boss.x - x, this.boss.y - this.boss.h / 2 - y);
      if (d < bd + 200) best = { x: this.boss.x, y: this.boss.y - this.boss.h / 2 };
    }
    return best;
  }

  // ---- items ---------------------------------------------------------------------

  updateItems(dt) {
    for (const it of this.items) {
      if (it.gone) continue;
      it.t += dt;
      if (it.popping !== undefined) {
        it.vy += 1400 * dt;
        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.popping -= dt;
        if (it.popping <= 0) this.collect(it.collectTo, it);
        continue;
      }
      if (it.rising !== undefined) {
        if (it.rising > 0) {
          it.rising -= dt;
          it.y -= 60 * dt;
        } else if (it.kind === 'firewheel') {
          // The fire wheel rolls away, like a dream wanting to be chased.
          const e = it;
          e.w = 18;
          e.h = 18;
          if (!e.vx) e.vx = 90;
          e.vy = Math.min(MAX_FALL, (e.vy || 0) + GRAV * dt);
          if (e.y0 === undefined) {
            e.y += e.h / 2;
            e.y0 = 1;
          }
          const r = this.move(e, e.vx * dt, e.vy * dt);
          if (r.hitDown) e.vy = 0;
          if (r.hitX) e.vx = -e.vx;
          if (e.y > (ROWS + 1) * T) e.gone = true;
        } else {
          it.y += Math.sin(it.t * 3) * 0.2;
        }
      }
      if (it.kind === 'spring') {
        it.compress = Math.max(0, it.compress - dt * 4);
        for (const p of this.players) {
          if (p.dead || p.out) continue;
          if (Math.abs(p.x - it.x) < 16 && p.vy >= 0 && p.y >= it.y - 20 && p.y <= it.y - 8) {
            p.y = it.y - 16;
            p.vy = -1020;
            p.jumping = false;
            it.compress = 1;
            audio.sfx('spring');
          }
        }
        continue;
      }
      if (it.kind === 'key' && it.landed === undefined) {
        it.vy = (it.vy || 0) + 600 * dt;
        it.y += it.vy * dt;
        const groundY = this.bossInfo.y * T - 30;
        if (it.y > groundY) {
          it.y = groundY;
          it.vy = 0;
          it.landed = true;
        }
      }
      const hy = it.kind === 'firewheel' && it.y0 ? it.y - 9 : it.y;
      for (const p of this.players) {
        if (p.dead || p.out || it.gone) continue;
        if (Math.abs(p.x - it.x) < p.w / 2 + 11 && hy > p.y - p.h - 10 && hy < p.y + 8) this.collect(p, it);
      }
    }
    this.items = this.items.filter((i) => !i.gone);
    // Checkpoints.
    for (const cp of this.L.checkpoints) {
      const key = cp.x;
      if (this.cpReached.has(key)) continue;
      for (const p of this.players) {
        if (!p.dead && !p.out && p.x > cp.x * T) {
          this.cpReached.add(key);
          this.checkpoint = { x: cp.x * T + T / 2, y: (cp.y + 1) * T };
          audio.sfx('checkpoint');
          this.popup(cp.x * T, cp.y * T - 40, this.tr('game.checkpoint'));
        }
      }
    }
  }

  collect(p, it) {
    if (it.gone) return;
    it.gone = true;
    if (!p) p = this.players[0];
    const x = it.x, y = it.y;
    switch (it.kind) {
      case 'gem':
      case 'bigGem': {
        const n = it.kind === 'bigGem' ? 10 : 1;
        p.gems += n;
        this.gemsThisLevel += n;
        this.addScore(p, 100 * n);
        audio.sfx(n > 1 ? 'bigGem' : 'gem');
        this.sparkle(x, y, it.color || '#4fd8ff', 4);
        if (Math.floor((p.gems - n) / 100) < Math.floor(p.gems / 100)) this.extraLife(p);
        break;
      }
      case 'firewheel':
        p.punk = true;
        this.transform(p);
        this.addScore(p, 1000, x, y);
        break;
      case 'dreamball':
        p.punk = true;
        p.power = Math.max(p.power, 1);
        this.transform(p);
        this.addScore(p, 1000, x, y);
        break;
      case 'homing':
        p.punk = true;
        p.power = 2;
        audio.sfx('power');
        this.sparkle(x, y, '#8ae8ff', 14);
        this.addScore(p, 1500, x, y);
        this.emit('power', { player: p.id, kind: 'homing' });
        break;
      case 'clock':
        this.freezeT = 8;
        audio.sfx('clock');
        this.addScore(p, 500, x, y);
        this.emit('power', { player: p.id, kind: 'clock' });
        break;
      case 'lightning': {
        audio.sfx('lightning');
        this.flash = 1;
        this.shake = 0.6;
        for (const e of this.enemies) if (e.alive && e.x > this.camX - 20 && e.x < this.camX + this.viewW + 20) this.killEnemy(e, p, 'zap');
        this.eshots.length = 0;
        if (this.boss && !this.boss.dead) this.damageBoss(3, p, true);
        this.addScore(p, 500, x, y);
        this.emit('power', { player: p.id, kind: 'lightning' });
        break;
      }
      case 'waterdrop':
        p.shield = true;
        audio.sfx('water');
        this.splash(x, y, '#8ae8ff');
        this.addScore(p, 500, x, y);
        this.emit('power', { player: p.id, kind: 'waterdrop' });
        break;
      case 'heart':
        if (p.hearts < p.maxHearts) p.hearts++;
        else this.addScore(p, 1000);
        audio.sfx('power');
        this.sparkle(x, y, '#ff4f7a', 8);
        break;
      case 'lollipop':
        this.addScore(p, 500, x, y);
        audio.sfx('bigGem');
        break;
      case 'moonShard':
        this.shards++;
        this.addScore(p, 2000, x, y);
        audio.sfx('shard');
        this.sparkle(x, y, '#e8e0ff', 16);
        this.emit('shard', { n: this.shards, total: this.shardTotal });
        break;
      case 'key':
        audio.sfx('key');
        this.sparkle(x, y, '#ffd36a', 24);
        this.addScore(p, 5000, x, y);
        p.inGate = false;
        this.finish();
        break;
      case 'giantDiamond':
        audio.sfx('diamond');
        this.addScore(p, 50000, x, y);
        this.flash = 1;
        this.finish();
        break;
      default:
        break;
    }
  }

  transform(p) {
    p.transform = 0.6;
    audio.sfx('punk');
    this.sparkle(p.x, p.y - 40, p.pal.punkA, 20);
    this.sparkle(p.x, p.y - 40, p.pal.punkB, 12);
    if (!this.demo) this.setState('transform');
    this.emit('power', { player: p.id, kind: 'punk' });
  }

  extraLife(p) {
    p.lives++;
    audio.sfx('oneup');
    this.popup(p.x, p.y - 60, this.tr('game.oneUp'));
  }

  // ---- boss ----------------------------------------------------------------------

  checkArena() {
    const b = this.bossInfo;
    if (!b || this.arenaLocked) return;
    const lead = Math.max(...this.players.filter((p) => !p.out && !p.dead).map((p) => p.x), 0);
    if (lead > (b.arenaX + 3) * T) {
      this.arenaLocked = true;
      this.arenaMin = (b.arenaX - 1) * T + T;
      this.arenaMax = (b.arenaX + b.arenaW) * T;
      for (let y = 0; y < b.y; y++) this.setTile(b.arenaX - 1, y, 'X');
      for (const p of this.players) if (!p.out && p.x < this.arenaMin + 20) {
        p.x = this.arenaMin + 30;
        p.y = b.y * T;
      }
      const [w, h] = BOSS_SIZE[b.kind];
      const hp = Math.round((10 + this.world * 3) * this.diff.boss);
      this.boss = {
        kind: b.kind, x: b.x * T, y: b.y * T, w: w * 0.8, h: h * 0.85, vx: 0, vy: 0, hp, maxHp: hp, t: 0, timer: 2, phase: 0,
        hurt: 0, dead: 0, facing: -1, flying: false, charging: false, onGround: true, mode: 'idle',
      };
      this.checkpoint = { x: this.arenaMin + 40, y: b.y * T };
      audio.sfx('bossRoar');
      audio.playSong('boss', this.n);
      this.shake = 0.8;
      this.emit('boss', { kind: b.kind });
    }
  }

  damageBoss(n, p, force) {
    const b = this.boss;
    if (!b || b.dead || (b.hurt > 0 && !force)) return;
    b.hp -= n;
    b.hurt = 0.9;
    audio.sfx('bossHit');
    this.shake = 0.3;
    this.sparkle(b.x, b.y - b.h / 2, '#ffffff', 10);
    this.addScore(p, 500);
    if (b.hp <= 0) {
      b.hp = 0;
      b.dead = 0.001;
      audio.sfx('bossDie');
      this.shake = 1.2;
      this.flash = 0.8;
      this.eshots.length = 0;
      this.bolts.length = 0;
      for (const e of this.enemies) if (e.alive) this.killEnemy(e, p, 'zap');
      this.addScore(p, 10000 * (1 + this.world * 0.25), b.x, b.y - b.h);
      this.emit('bossDown', { kind: b.kind });
    }
  }

  updateBoss(dt) {
    const b = this.boss;
    b.t += dt;
    b.hurt = Math.max(0, b.hurt - dt);
    if (b.dead) {
      b.dead += dt * 0.5;
      if (Math.random() < 0.3) this.sparkle(b.x + (Math.random() - 0.5) * b.w, b.y - Math.random() * b.h, '#ffd36a', 3);
      if (b.dead >= 1 && !this.bossDefeated) {
        this.bossDefeated = true;
        const final = this.n === LEVEL_COUNT;
        this.items.push({ kind: final ? 'giantDiamond' : 'key', x: (this.arenaMin + this.arenaMax) / 2, y: this.bossInfo.y * T - (final ? 90 : 140), t: 0, vy: 0, size: 56, landed: final ? true : undefined });
        this.boss = null;
      }
      return;
    }
    if (this.freezeT > 0) {
      this.bossContact(b);
      return;
    }
    const sp = this.diff.speed;
    const tgt = this.nearestPlayer(b.x, b.y) || { x: b.x, y: b.y };
    const angry = b.hp < b.maxHp / 2 ? 1.35 : 1;
    b.timer -= dt * sp * angry;
    const ground = this.bossInfo.y * T;
    const midX = (this.arenaMin + this.arenaMax) / 2;
    const aim = (spd, kind, ox = 0, oy = -b.h * 0.6, g = 0, r = 6) => {
      const sx = b.x + ox, sy = b.y + oy;
      const dx = tgt.x - sx, dy = tgt.y - 24 - sy;
      const d = Math.hypot(dx, dy) || 1;
      this.eshots.push({ kind, x: sx, y: sy, vx: (dx / d) * spd, vy: (dy / d) * spd - (g ? 200 : 0), g, r, life: 4 });
    };
    switch (b.kind) {
      case 'pillowKing': {
        b.vy += GRAV * 0.8 * dt;
        b.y += b.vy * dt;
        b.x += b.vx * dt;
        if (b.y >= ground) {
          if (b.vy > 300) {
            this.shake = 0.35;
            audio.sfx('land');
            for (let i = 0; i < 6; i++) this.particles.push({ x: b.x + (Math.random() - 0.5) * 80, y: b.y - 20, vx: (Math.random() - 0.5) * 120, vy: -80 - Math.random() * 80, life: 2, max: 2, type: 'feather', size: 5, color: '#ffffff' });
            if (Math.random() < 0.35 && this.enemies.filter((e) => e.alive).length < 3) this.enemies.push(Object.assign(this.makeEnemy('snoozle', b.x, ground - 4), { active: true }));
          }
          b.y = ground;
          b.vy = 0;
          b.vx = 0;
          if (b.timer <= 0) {
            b.timer = 1.1;
            b.facing = tgt.x < b.x ? -1 : 1;
            b.vy = -700 - Math.random() * 200;
            b.vx = clamp((tgt.x - b.x) * 0.9, -260, 260);
          }
        }
        break;
      }
      case 'gummyGolem': {
        b.facing = tgt.x < b.x ? -1 : 1;
        b.x += b.facing * 50 * sp * dt;
        if (b.timer <= 0) {
          b.timer = 1.6;
          aim(320, 'lolli', b.facing * 30, -90, 700, 8);
          if (angry > 1) aim(260, 'lolli', -b.facing * 30, -90, 700, 8);
        }
        break;
      }
      case 'clockOwl': {
        b.flying = true;
        if (b.mode === 'idle') {
          b.x = midX + Math.sin(b.t * 0.9) * (this.arenaMax - this.arenaMin) * 0.38;
          b.y = ground - 200 + Math.sin(b.t * 2) * 20;
          b.facing = tgt.x < b.x ? -1 : 1;
          if (b.timer <= 0) {
            b.mode = 'swoop';
            b.sx = b.x;
            b.sy = b.y;
            b.tx = tgt.x;
            b.st = 0;
          }
          if (Math.random() < dt * 0.8) this.eshots.push({ kind: 'gear', x: b.x, y: b.y - 40, vx: 0, vy: 0, g: 600, r: 7, life: 3 });
        } else {
          b.st += dt * sp;
          const u = Math.min(1, b.st / 1.4);
          b.x = lerp(b.sx, b.tx * 2 - b.sx, u);
          b.y = b.sy + Math.sin(u * Math.PI) * 180;
          if (u >= 1) {
            b.mode = 'idle';
            b.timer = 2.5;
            b.t = Math.asin(clamp((b.x - midX) / ((this.arenaMax - this.arenaMin) * 0.38), -1, 1)) / 0.9;
          }
        }
        break;
      }
      case 'thornWitch': {
        b.flying = true;
        b.y = ground - 100 + Math.sin(b.t * 1.5) * 30;
        b.facing = tgt.x < b.x ? -1 : 1;
        if (b.timer <= 0) {
          b.timer = 1.8;
          b.phase++;
          if (b.phase % 3 === 0) {
            // Vanish and reappear somewhere else.
            this.sparkle(b.x, b.y - 50, '#7aff8a', 16);
            b.x = clamp(tgt.x + (Math.random() < 0.5 ? -1 : 1) * 220, this.arenaMin + 60, this.arenaMax - 60);
            this.sparkle(b.x, b.y - 50, '#7aff8a', 16);
          } else {
            for (let i = -1; i <= 1; i++) {
              aim(260, 'thorn', 0, -60, 0, 5);
              const s = this.eshots[this.eshots.length - 1];
              const a = Math.atan2(s.vy, s.vx) + i * 0.25;
              s.vx = Math.cos(a) * 260;
              s.vy = Math.sin(a) * 260;
            }
            audio.sfx('shoot');
          }
        }
        break;
      }
      case 'jellyQueen': {
        b.flying = true;
        b.x += clamp(tgt.x - b.x, -1, 1) * 40 * dt;
        b.y = ground - 140 + Math.sin(b.t * 1.2) * 50;
        b.charging = b.timer < 0.8;
        if (b.timer <= 0) {
          b.timer = 2.8;
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * TAU;
            this.eshots.push({ kind: 'spark', x: b.x, y: b.y - 70, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, r: 6, life: 3 });
          }
          audio.sfx('shoot');
        }
        break;
      }
      case 'stormRam': {
        b.flying = true;
        b.x = midX + Math.sin(b.t * 0.7) * (this.arenaMax - this.arenaMin) * 0.4;
        // Swoops low now and then, so it can be reached from the low platforms.
        b.y = ground - 165 + Math.sin(b.t * 1.4) * 70 + Math.sin(b.t * 2.3) * 8;
        b.facing = Math.cos(b.t * 0.7) > 0 ? 1 : -1;
        b.charging = b.timer < 0.5;
        if (b.timer <= 0) {
          b.timer = 1.7;
          this.bolts.push({ x: tgt.x, t: 0 });
          if (angry > 1) this.bolts.push({ x: tgt.x + (Math.random() < 0.5 ? -90 : 90), t: -0.3 });
        }
        break;
      }
      case 'magmaWyrm': {
        // Hidden in the lava under the floor, it bursts up somewhere, spits
        // fire, and dives again. It is vulnerable while up.
        if (b.mode === 'idle') {
          b.y = ground + 140;
          if (b.timer <= 0) {
            b.mode = 'rise';
            b.x = clamp(tgt.x + (Math.random() - 0.5) * 240, this.arenaMin + 60, this.arenaMax - 60);
            b.facing = tgt.x < b.x ? -1 : 1;
            b.st = 0;
            this.shake = 0.4;
          }
        } else {
          b.st += dt * sp;
          if (b.st < 0.6) b.y = ground + 140 - (b.st / 0.6) * 140;
          else if (b.st < 2.4) {
            b.y = ground;
            if (Math.floor(b.st * 2) !== Math.floor((b.st - dt * sp) * 2)) {
              aim(280, 'fire', b.facing * 30, -120, 300, 7);
              audio.sfx('shoot');
            }
          } else if (b.st < 3) b.y = ground + ((b.st - 2.4) / 0.6) * 140;
          else {
            b.mode = 'idle';
            b.timer = 1;
          }
        }
        break;
      }
      case 'nightmareKing': {
        b.flying = true;
        b.y = ground - 60 + Math.sin(b.t * 1.4) * 40;
        b.x += clamp(tgt.x - b.x, -1, 1) * 30 * dt;
        b.facing = tgt.x < b.x ? -1 : 1;
        if (b.timer <= 0) {
          b.phase++;
          b.timer = angry > 1 ? 1.3 : 1.9;
          const m = b.phase % 4;
          if (m === 0) {
            this.sparkle(b.x, b.y - 70, '#c05aff', 20);
            b.x = clamp(tgt.x + (Math.random() < 0.5 ? -1 : 1) * 260, this.arenaMin + 80, this.arenaMax - 80);
          } else if (m === 1) {
            for (let i = 0; i < 3; i++) {
              const a = b.t * 1.8 + (i * TAU) / 3;
              this.eshots.push({ kind: 'orb', x: b.x + Math.cos(a) * 70, y: b.y - 70 + Math.sin(a) * 30, vx: 0, vy: 0, r: 8, life: 4 });
              const s = this.eshots[this.eshots.length - 1];
              const dx = tgt.x - s.x, dy = tgt.y - 24 - s.y, d = Math.hypot(dx, dy) || 1;
              s.vx = (dx / d) * 200;
              s.vy = (dy / d) * 200;
            }
          } else if (m === 2) {
            if (this.enemies.filter((e) => e.alive).length < 3) {
              const e = this.makeEnemy('glim', b.x, b.y - 40);
              e.active = true;
              e.homeY = b.y - 100;
              this.enemies.push(e);
            }
          } else {
            this.bolts.push({ x: tgt.x, t: 0 });
          }
          audio.sfx('shoot');
        }
        break;
      }
    }
    b.x = clamp(b.x, this.arenaMin + b.w / 2, this.arenaMax - b.w / 2);
    this.bossContact(b);
  }

  bossContact(b) {
    const vulnerable = b.kind !== 'magmaWyrm' || b.y <= this.bossInfo.y * T + 30;
    for (const p of this.players) {
      if (p.dead || p.out) continue;
      if (Math.abs(p.x - b.x) > (p.w + b.w) / 2 - 4 || p.y < b.y - b.h || p.y - p.h > b.y) continue;
      const fromAbove = p.vy > 0 && p.y <= b.y - b.h * 0.7;
      if (fromAbove && vulnerable) {
        p.vy = -STOMP_V - 160;
        this.damageBoss(1 + Math.floor(p.stats.strength / 15), p);
      } else if (vulnerable || b.y < this.bossInfo.y * T + 60) {
        this.hurtPlayer(p);
        p.vx = Math.sign(p.x - b.x) * 260;
      }
    }
  }

  // ---- camera, particles ---------------------------------------------------------

  setView(viewW) {
    this.viewW = viewW;
  }

  updateCamera(dt, snap) {
    const ps = this.players.filter((p) => !p.out);
    if (!ps.length) return;
    let target;
    if (ps.length === 1) target = ps[0].x - this.viewW * 0.38;
    else {
      const xs = ps.filter((p) => !p.dead).map((p) => p.x);
      if (!xs.length) return;
      target = (Math.min(...xs) + Math.max(...xs)) / 2 - this.viewW / 2;
    }
    let lo = 0, hi = this.cols * T - this.viewW;
    if (this.arenaLocked) {
      const mid = (this.arenaMin + this.arenaMax) / 2;
      lo = hi = clamp(mid - this.viewW / 2, 0, this.cols * T - this.viewW);
      if (this.arenaMax - this.arenaMin > this.viewW) {
        lo = this.arenaMin - T;
        hi = this.arenaMax + T - this.viewW;
      }
    }
    target = clamp(target, lo, Math.max(lo, hi));
    this.camX = snap ? target : lerp(this.camX, target, 1 - Math.pow(0.0008, dt));
    if (this.players.length > 1 && !this.arenaLocked) {
      // Co-op: never let the camera leave a sister behind.
      const minX = Math.min(...ps.filter((p) => !p.dead).map((p) => p.x));
      this.camX = Math.min(this.camX, minX - 30);
      this.camX = clamp(this.camX, 0, Math.max(0, this.cols * T - this.viewW));
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.life -= dt;
      if (p.type === 'text') {
        p.y -= 40 * dt;
        continue;
      }
      if (p.type === 'feather') {
        p.vy = Math.min(p.vy + 60 * dt, 40);
        p.x += (p.vx + Math.sin(p.life * 5) * 30) * dt;
        p.y += p.vy * dt;
        continue;
      }
      if (p.type === 'debris' || p.type === 'drop') p.vy += 1500 * dt;
      if (p.type === 'smoke') p.vx *= 0.95;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.rot !== undefined) p.rot += (p.vr || 0) * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 600) this.particles.splice(0, this.particles.length - 600);
  }

  sparkle(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 60 + Math.random() * 180;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + Math.random() * 0.4, max: 1, type: 'star', size: 3 + Math.random() * 3, color });
    }
  }

  dust(x, y, n) {
    for (let i = 0; i < n; i++) this.particles.push({ x: x + (Math.random() - 0.5) * 16, y, vx: (Math.random() - 0.5) * 80, vy: -20 - Math.random() * 40, life: 0.5, max: 0.5, type: 'smoke', size: 4 + Math.random() * 3, color: '#ffffff' });
  }

  splash(x, y, color) {
    for (let i = 0; i < 14; i++) this.particles.push({ x, y: y - 4, vx: (Math.random() - 0.5) * 200, vy: -200 - Math.random() * 300, life: 0.9, max: 0.9, type: 'drop', size: 3, color });
  }

  popup(x, y, text) {
    this.particles.push({ x, y, vx: 0, vy: 0, life: 1, max: 1, type: 'text', text, color: '#ffffff' });
  }

  // ---- drawing -------------------------------------------------------------------

  /** ctx is set up by the caller so that 1 unit = scale px, origin top-left. */
  render(ctx, W, H, scale, opts = {}) {
    const t = this.time;
    const viewW = W / scale;
    this.viewW = viewW;
    const q = settings.quality === 'low' ? 0.4 : 1;
    let sx = 0, sy = 0;
    if (this.shake > 0 && settings.shake && !settings.reducedMotion) {
      sx = (Math.random() - 0.5) * this.shake * 14;
      sy = (Math.random() - 0.5) * this.shake * 14;
    }
    const camX = this.camX;
    // Sky (screen space).
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawSky(ctx, this.world, W, H, t, camX, q);
    // Parallax layers.
    const bg = backgroundLayers(this.world, H, scale);
    for (const [img, f] of [[bg.far, 0.15], [bg.mid, 0.4]]) {
      const off = -((camX * scale * f) % bg.w);
      for (let x = off; x < W; x += bg.w) ctx.drawImage(img, Math.floor(x), 0);
    }
    ctx.setTransform(scale, 0, 0, scale, -camX * scale + sx * scale, sy * scale);
    if (q > 0.5) drawAmbient(ctx, this.world, camX, viewW, VIEW_H, t, q);

    this.drawTiles(ctx, scale, camX, viewW, t, sx, sy);

    // Gate and checkpoints.
    if (!this.L.boss) drawGate(ctx, this.L.exit.x * T + T / 2, this.L.exit.y * T, t, WORLDS[this.world].accent);
    for (const cp of this.L.checkpoints) drawItem(ctx, 'checkpoint', cp.x * T + T / 2, (cp.y + 1) * T, t, { on: this.cpReached.has(cp.x) });

    // Items.
    for (const it of this.items) {
      if (it.x < camX - 60 || it.x > camX + viewW + 60) continue;
      const y = it.kind === 'firewheel' && it.y0 ? it.y - 9 : it.y;
      if (it.kind === 'spring') drawItem(ctx, 'spring', it.x, it.y, t, { compress: it.compress });
      else drawItem(ctx, it.kind, it.x, y + (it.static && it.kind === 'gem' ? Math.sin(it.t * 2) * 2 : 0), it.t, { color: it.color, size: 56 });
    }

    // Enemies.
    const frozen = this.freezeT > 0;
    for (const e of this.enemies) {
      if (e.x < camX - 60 || e.x > camX + viewW + 60) continue;
      if (!e.alive && e.flat && e.deadT > 0.6) continue;
      drawEnemy(ctx, e.type, e.x, e.y, e.t, { facing: e.facing, frozen: frozen && e.alive, dead: !e.alive && !e.flat, flat: e.flat, roll: e.roll, air: !e.onGround });
    }
    // Boss.
    if (this.boss) {
      const b = this.boss;
      drawBoss(ctx, b.kind, b.x, b.y, frozen ? 0 : b.t, { facing: b.facing, hurt: b.hurt, charging: b.charging, flying: b.flying, dead: b.dead });
    }
    // Lightning bolts (warnings and strikes).
    for (const bo of this.bolts) {
      if (bo.t < 0) continue;
      if (!bo.struck) {
        ctx.fillStyle = rgba('#fff36a', 0.2 + 0.2 * Math.sin(bo.t * 30));
        ctx.fillRect(bo.x - 18, 0, 36, VIEW_H);
      } else {
        ctx.strokeStyle = '#fffbe0';
        ctx.lineWidth = 5;
        ctx.beginPath();
        let x = bo.x;
        ctx.moveTo(x, 0);
        for (let y = 0; y < this.bossInfo.y * T; y += 30) {
          x = bo.x + (Math.random() - 0.5) * 30;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    // Players.
    for (const p of this.players) {
      if (p.out) continue;
      if (p.inGate && this.state === 'clear') {
        const a = Math.max(0, 1 - p.gateT * 1.2);
        if (a <= 0) continue;
        drawSister(ctx, p.x, p.y, { pal: p.pal, st: p.st, t, pose: 'win', facing: 1, punk: p.punk, alpha: a, scale: 1 - p.gateT * 0.3 });
        continue;
      }
      if (p.inv > 0 && !p.dead && Math.floor(p.inv * 12) % 2 && this.state === 'play') continue;
      drawSister(ctx, p.x, p.y, {
        pal: p.pal, st: p.st, t, facing: p.facing, punk: p.punk, pose: this.poseOf(p), phase: p.phase,
        shield: p.shield, flash: p.transform > 0 ? 1 : 0,
      });
      if (this.players.length > 1) {
        ctx.fillStyle = p.idx ? '#7dd8ff' : '#ff8ac0';
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.idx ? 'P2' : 'P1', p.x, p.y - 72 - (p.punk ? 14 : 0));
      }
    }

    // Shots.
    for (const s of this.shots) drawItem(ctx, s.kind === 'homing' ? 'homing' : 'dreamball', s.x, s.y, s.t * 3);
    for (const s of this.eshots) this.drawEnemyShot(ctx, s, t);

    // Particles.
    for (const p of this.particles) {
      const a = clamp(p.life / (p.max || 1), 0, 1);
      switch (p.type) {
        case 'text':
          ctx.font = 'bold 12px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = rgba('#2b1533', a);
          ctx.strokeText(p.text, p.x, p.y);
          ctx.fillStyle = rgba('#fff6c0', a);
          ctx.fillText(p.text, p.x, p.y);
          break;
        case 'star':
          ctx.fillStyle = rgba(p.color, a);
          starPath(ctx, p.x, p.y, p.size * a + 0.5, p.size * 0.4 * a + 0.2, 4, p.life * 6);
          ctx.fill();
          break;
        case 'debris':
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot || 0);
          ctx.fillStyle = p.color;
          ctx.strokeStyle = '#2b1533';
          ctx.lineWidth = 1;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
          ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
          ctx.restore();
          break;
        case 'smoke':
          ctx.fillStyle = rgba(p.color, a * 0.5);
          ellipse(ctx, p.x, p.y, p.size * (2 - a), p.size * (2 - a));
          ctx.fill();
          break;
        case 'feather':
          ctx.fillStyle = rgba('#ffffff', Math.min(1, a * 2));
          ellipse(ctx, p.x, p.y, 5, 2, Math.sin(p.life * 4));
          ctx.fill();
          break;
        default:
          ctx.fillStyle = rgba(p.color, a);
          ellipse(ctx, p.x, p.y, p.size, p.size);
          ctx.fill();
      }
    }

    // Screen effects.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.freezeT > 0) {
      ctx.fillStyle = `rgba(150,220,255,${0.12 + 0.04 * Math.sin(t * 6)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.flash > 0 && !settings.reducedMotion) {
      ctx.fillStyle = `rgba(255,255,240,${this.flash * 0.7})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.state === 'gameover') {
      ctx.fillStyle = `rgba(10,0,20,${Math.min(0.6, this.stateT * 0.4)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (!opts.noHud) this.drawHud(ctx, W, H, scale);
    this.drawBanner(ctx, W, H, scale);
  }

  /**
   * The 2D layer over the 3D view: screen tints, score pop-ups and player
   * labels (placed with project(x, y) → [px, py] in canvas pixels, or null
   * when off screen), the HUD and the banners. The canvas is transparent.
   */
  renderOverlay(ctx, W, H, scale, project) {
    const t = this.time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    for (const p of this.particles) {
      if (p.type !== 'text') continue;
      const s = project(p.x, p.y);
      if (!s) continue;
      const a = clamp(p.life / (p.max || 1), 0, 1);
      ctx.font = `bold ${Math.round(13 * scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3 * scale;
      ctx.strokeStyle = rgba('#2b1533', a);
      ctx.strokeText(p.text, s[0], s[1]);
      ctx.fillStyle = rgba('#fff6c0', a);
      ctx.fillText(p.text, s[0], s[1]);
    }
    if (this.players.length > 1) {
      for (const p of this.players) {
        if (p.out || p.dead) continue;
        const s = project(p.x, p.y - 74 - (p.punk ? 16 : 0));
        if (!s) continue;
        ctx.font = `bold ${Math.round(10 * scale)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3 * scale;
        ctx.strokeStyle = 'rgba(20,8,40,0.7)';
        ctx.strokeText(p.idx ? 'P2' : 'P1', s[0], s[1]);
        ctx.fillStyle = p.idx ? '#7dd8ff' : '#ff8ac0';
        ctx.fillText(p.idx ? 'P2' : 'P1', s[0], s[1]);
      }
    }
    if (this.freezeT > 0) {
      ctx.fillStyle = `rgba(150,220,255,${0.1 + 0.04 * Math.sin(t * 6)})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.flash > 0 && !settings.reducedMotion) {
      ctx.fillStyle = `rgba(255,255,240,${this.flash * 0.6})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.state === 'gameover') {
      ctx.fillStyle = `rgba(10,0,20,${Math.min(0.6, this.stateT * 0.4)})`;
      ctx.fillRect(0, 0, W, H);
    }
    this.drawHud(ctx, W, H, scale);
    this.drawBanner(ctx, W, H, scale);
  }

  drawTiles(ctx, scale, camX, viewW, t, sx, sy) {
    const set = tileset(this.world, Math.max(8, Math.round(T * scale)));
    const x0 = Math.max(0, Math.floor(camX / T) - 1), x1 = Math.min(this.cols - 1, Math.ceil((camX + viewW) / T) + 1);
    const W = this.W;
    // Pixel-snapped tile blits to avoid seams.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const ox = -camX * scale + sx * scale, oy = sy * scale;
    for (let cy = 0; cy < ROWS; cy++) {
      const py0 = Math.round(cy * T * scale + oy), py1 = Math.round((cy + 1) * T * scale + oy);
      for (let cx = x0; cx <= x1; cx++) {
        const ch = this.grid[cy][cx];
        if (ch === '.' || ch === '?' || ch === '~' || ch === 'L') continue;
        if (this.bumps.has(cx + ',' + cy)) continue;
        const px0 = Math.round(cx * T * scale + ox), px1 = Math.round((cx + 1) * T * scale + ox);
        let mask = 0;
        if (ch === '#') {
          const open = (c) => !(c === '#');
          if (open(this.tile(cx, cy - 1))) mask |= 1;
          if (cx > 0 && open(this.tile(cx - 1, cy))) mask |= 2;
          if (cx < this.cols - 1 && open(this.tile(cx + 1, cy))) mask |= 4;
          if (cy < ROWS - 1 && open(this.tile(cx, cy + 1))) mask |= 8;
        }
        const variant = (cx * 7 + cy * 13) % 4;
        ctx.drawImage(tileCanvas(set, ch, mask, variant), px0, py0, px1 - px0, py1 - py0);
      }
    }
    ctx.restore();
    // Live tiles: bonus blocks, bumped blocks, liquids.
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const ch = this.grid[cy][cx];
        const key = cx + ',' + cy;
        const bump = this.bumps.get(key);
        if (ch === '?') drawBonusBlock(ctx, W, cx * T, cy * T, t, bump ? Math.sin(bump * Math.PI) : 0);
        else if (bump !== undefined && ch !== '.') {
          ctx.drawImage(tileCanvas(set, ch, 0, 0), cx * T, cy * T - Math.sin(bump * Math.PI) * 8, T, T);
        } else if (ch === '~' || ch === 'L') drawLiquid(ctx, ch, cx * T, cy * T, t, this.tile(cx, cy - 1) !== ch);
      }
    }
  }

  drawEnemyShot(ctx, s, t) {
    switch (s.kind) {
      case 'rain':
        ctx.fillStyle = '#8ae8ff';
        ellipse(ctx, s.x, s.y, 2.5, 4);
        ctx.fill();
        break;
      case 'lolli':
        drawItem(ctx, 'lollipop', s.x, s.y, t * 3);
        break;
      case 'thorn':
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(Math.atan2(s.vy, s.vx));
        ctx.fillStyle = '#3e7a3a';
        ctx.strokeStyle = '#2b1533';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-6, -3);
        ctx.lineTo(-6, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      case 'gear':
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(t * 6);
        ctx.fillStyle = '#c9a25a';
        ctx.strokeStyle = '#2b1533';
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * TAU, r = i % 2 ? 6 : 8;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        break;
      case 'fire':
      case 'ember': {
        const g = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, 10);
        g.addColorStop(0, '#fff6c0');
        g.addColorStop(0.5, '#ff8a1f');
        g.addColorStop(1, 'rgba(255,50,0,0)');
        ctx.fillStyle = g;
        ellipse(ctx, s.x, s.y, 10, 10);
        ctx.fill();
        break;
      }
      default: {
        const c = s.kind === 'spark' ? '#fff36a' : '#c05aff';
        const g = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, 10);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.5, c);
        g.addColorStop(1, rgba(c, 0));
        ctx.fillStyle = g;
        ellipse(ctx, s.x, s.y, 10, 10);
        ctx.fill();
      }
    }
  }

  poseOf(p) {
    if (p.dead) return 'dead';
    if (this.state === 'clear') return 'win';
    if (p.transform > 0) return 'win';
    if (p.inv > 1.6 && !p.punk) return 'hurt';
    if (p.throwT > 0) return 'throw';
    if (!p.onGround) {
      if (p.headT > 0 && p.punk) return 'headbutt';
      return p.vy < 0 ? 'jump' : 'fall';
    }
    if (p.crouch) return 'crouch';
    if (Math.abs(p.vx) > 140) return 'run';
    if (Math.abs(p.vx) > 10) return 'walk';
    return 'idle';
  }

  drawHud(ctx, W, H, scale) {
    // The player panels and the centre panel need about 660 units side by
    // side; shrink the HUD on narrow (portrait) screens so they never overlap.
    const u = Math.min(Math.max(0.6, Math.min(scale, H / 480)), W / 660);
    const pad = 8 * u;
    ctx.save();
    ctx.textBaseline = 'middle';
    // Player panels.
    this.players.forEach((p, i) => {
      const pw = 210 * u, ph = 50 * u;
      const x = i === 0 ? pad : W - pad - pw;
      const y = pad;
      ctx.fillStyle = 'rgba(20,8,40,0.55)';
      roundRect(ctx, x, y, pw, ph, 12 * u);
      ctx.fill();
      ctx.strokeStyle = rgba(p.pal.dress, 0.9);
      ctx.lineWidth = 2 * u;
      ctx.stroke();
      drawPortrait(ctx, x + 25 * u, y + ph / 2, 40 * u, p.pal, p.st, this.time, p.punk, p.dead ? 'hurt' : 'smile');
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${12 * u}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      const name = this.tr('sister.' + p.sister);
      ctx.fillText(name, x + 50 * u, y + 13 * u);
      ctx.font = `${10 * u}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText('×' + Math.max(0, p.lives), x + 50 * u + ctx.measureText(name).width + 22 * u, y + 13 * u);
      // Hearts.
      for (let h = 0; h < p.maxHearts; h++) {
        drawMiniHeart(ctx, x + 56 * u + h * 13 * u, y + 30 * u, 5 * u, h < p.hearts);
      }
      // Score + gems.
      ctx.textAlign = 'right';
      ctx.font = `bold ${12 * u}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(p.score).padStart(7, '0'), x + pw - 10 * u, y + 13 * u);
      ctx.font = `${11 * u}px system-ui, sans-serif`;
      ctx.fillStyle = '#9fe8ff';
      ctx.fillText('◆ ' + p.gems, x + pw - 10 * u, y + 30 * u);
      // XP bar.
      const lv = xpLevel(p.stats.xp);
      const a = xpForLevel(lv), b2 = xpForLevel(lv + 1);
      const frac = clamp((p.stats.xp - a) / (b2 - a), 0, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x + 50 * u, y + 41 * u, pw - 60 * u, 4 * u);
      ctx.fillStyle = '#ffd36a';
      ctx.fillRect(x + 50 * u, y + 41 * u, (pw - 60 * u) * frac, 4 * u);
      ctx.textAlign = 'left';
      ctx.font = `${8 * u}px system-ui, sans-serif`;
      ctx.fillStyle = '#ffd36a';
      // Power icons.
      let ix = x + pw + 14 * u;
      const icons = [];
      if (p.punk) icons.push(p.power === 2 ? 'homing' : p.power === 1 ? 'dreamball' : 'firewheel');
      if (p.shield) icons.push('waterdrop');
      for (const ic of icons) {
        ctx.save();
        ctx.translate(i === 0 ? ix : x - (ix - x - pw), y + 18 * u);
        ctx.scale(u, u);
        drawItem(ctx, ic, 0, 0, this.time);
        ctx.restore();
        ix += 26 * u;
      }
    });
    // Centre: level and timer.
    const cx = W / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20,8,40,0.55)';
    roundRect(ctx, cx - 95 * u, pad, 190 * u, 50 * u, 12 * u);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${11 * u}px system-ui, sans-serif`;
    ctx.fillText(`${this.world + 1}-${((this.n - 1) % 5) + 1}  ${this.tr('level.' + this.n)}`, cx, pad + 13 * u, 180 * u);
    const tl = Math.ceil(this.timeLeft);
    ctx.font = `bold ${16 * u}px system-ui, sans-serif`;
    ctx.fillStyle = tl < 30 && Math.floor(this.time * 3) % 2 ? '#ff6a6a' : '#ffffff';
    ctx.fillText('⏱ ' + tl, cx - 30 * u, pad + 33 * u);
    // Shards.
    for (let i = 0; i < this.shardTotal; i++) {
      ctx.globalAlpha = i < this.shards ? 1 : 0.3;
      ctx.save();
      ctx.translate(cx + 30 * u + i * 18 * u, pad + 33 * u);
      ctx.scale(0.75 * u, 0.75 * u);
      drawItem(ctx, 'moonShard', 0, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Boss bar.
    if (this.boss) {
      const b = this.boss;
      const bw = Math.min(W * 0.6, 480 * u);
      const by = H - 26 * u;
      ctx.fillStyle = 'rgba(20,8,40,0.7)';
      roundRect(ctx, cx - bw / 2 - 6 * u, by - 16 * u, bw + 12 * u, 30 * u, 8 * u);
      ctx.fill();
      ctx.fillStyle = '#3a1a3a';
      ctx.fillRect(cx - bw / 2, by, bw, 8 * u);
      const g = ctx.createLinearGradient(cx - bw / 2, 0, cx + bw / 2, 0);
      g.addColorStop(0, '#ff4f9a');
      g.addColorStop(1, '#ffd36a');
      ctx.fillStyle = g;
      ctx.fillRect(cx - bw / 2, by, (bw * b.hp) / b.maxHp, 8 * u);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${10 * u}px system-ui, sans-serif`;
      ctx.fillText(this.tr('boss.' + b.kind), cx, by - 6 * u);
    }
    if (this.freezeT > 0) {
      ctx.fillStyle = '#bff6ff';
      ctx.font = `bold ${12 * u}px system-ui, sans-serif`;
      ctx.fillText('❄ ' + Math.ceil(this.freezeT), cx, pad + 64 * u);
    }
    if (this.demo) {
      ctx.fillStyle = `rgba(255,255,255,${0.6 + 0.4 * Math.sin(this.time * 4)})`;
      ctx.font = `bold ${18 * u}px system-ui, sans-serif`;
      ctx.fillText(this.tr('demo.banner'), cx, H - 30 * u);
    }
    ctx.restore();
  }

  drawBanner(ctx, W, H, scale) {
    const u = Math.max(0.6, H / 480);
    let text = null, sub = null, a = 1;
    if (this.state === 'intro') {
      text = `${this.tr('game.world')} ${this.world + 1}-${((this.n - 1) % 5) + 1}`;
      sub = this.tr('level.' + this.n);
      a = Math.min(1, this.stateT * 3, (1.8 - this.stateT) * 3);
    } else if (this.state === 'clear') {
      text = this.L.boss ? this.tr('game.bossCleared') : this.tr('game.clear');
      sub = `${this.tr('game.timeBonus')} ${this.timeBonus}`;
      a = Math.min(1, this.stateT * 3);
    } else if (this.state === 'gameover') {
      text = this.tr('game.over');
      a = Math.min(1, this.stateT * 2);
    } else if (this.arenaLocked && this.boss && this.boss.t < 2.2) {
      text = this.tr('boss.' + this.boss.kind);
      sub = this.tr('game.bossFight');
      a = Math.min(1, this.boss.t * 3, (2.2 - this.boss.t) * 3);
    }
    if (!text || a <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${40 * u}px system-ui, sans-serif`;
    ctx.lineWidth = 8 * u;
    ctx.strokeStyle = '#2b1533';
    ctx.strokeText(text, W / 2, H * 0.4);
    const g = ctx.createLinearGradient(0, H * 0.4 - 20 * u, 0, H * 0.4 + 20 * u);
    g.addColorStop(0, '#fff6c0');
    g.addColorStop(1, '#ff8ac0');
    ctx.fillStyle = g;
    ctx.fillText(text, W / 2, H * 0.4);
    if (sub) {
      ctx.font = `bold ${20 * u}px system-ui, sans-serif`;
      ctx.lineWidth = 5 * u;
      ctx.strokeText(sub, W / 2, H * 0.4 + 40 * u);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sub, W / 2, H * 0.4 + 40 * u);
    }
    ctx.restore();
  }
}

function drawMiniHeart(ctx, x, y, s, full) {
  ctx.beginPath();
  ctx.moveTo(x, y + s);
  ctx.bezierCurveTo(x - s * 1.6, y, x - s, y - s * 1.3, x, y - s * 0.5);
  ctx.bezierCurveTo(x + s, y - s * 1.3, x + s * 1.6, y, x, y + s);
  ctx.fillStyle = full ? '#ff4f7a' : 'rgba(255,255,255,0.18)';
  ctx.fill();
  ctx.strokeStyle = full ? '#ffd0dc' : 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export { worldOf };
