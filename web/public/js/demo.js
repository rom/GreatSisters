// Attract-mode AI: plays a level by itself in demo mode. It runs right,
// plans its jumps by simulating the arc with the game's own collision code,
// headbutts bonus blocks it
// passes under, throws dream balls when it has them and fights bosses by
// jumping on them.

import { TILE as T, SOLID, ONEWAY } from './art/world.js';

// Keep in step with game.js.
const GRAV = 1650, GRAV_HOLD = 1250, MAX_FALL = 760, ACC_A = 1050, JUMP_V = 615;

export class DemoPilot {
  constructor() {
    this.hold = 0;
    this.stuckT = 0;
    this.lastX = 0;
    this.back = 0;
    this.fireT = 0;
    this.steer = 1;
  }

  /**
   * Simulate a jump arc with the game's own collision code. hold is how long
   * the jump button stays down, steer(t) gives -1, 0 or 1. Returns where and
   * whether the arc lands safely.
   */
  simulate(game, p, vx, vy, hold, steer, jumping) {
    const e = { x: p.x, y: p.y, w: p.w, h: p.h, shield: p.shield, onGround: false };
    const speed = 205 * (1 + Math.min(0.15, (p.stats ? p.stats.stamina : 0) * 0.004));
    const dt = 1 / 60;
    for (let t = 0; t < 2.2; t += dt) {
      const d = steer(t);
      const holding = t < hold;
      if (d) vx = Math.max(-speed, Math.min(speed, vx + d * ACC_A * dt));
      else vx *= Math.pow(0.6, dt);
      if (jumping && !holding && vy < -220) {
        vy *= 0.5;
        jumping = false;
      }
      if (vy >= 0) jumping = false;
      vy = Math.min(MAX_FALL, vy + (holding && vy < 0 ? GRAV_HOLD : GRAV) * dt);
      const r = game.move(e, vx * dt, vy * dt);
      if (r.hitX) vx = 0;
      if (r.hitUp) vy = Math.max(vy, 60);
      // Hazards on the way.
      const cx0 = Math.floor((e.x - e.w / 2 + 3) / T), cx1 = Math.floor((e.x + e.w / 2 - 3) / T);
      const cy0 = Math.floor((e.y - e.h + 4) / T), cy1 = Math.floor((e.y - 1) / T);
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const ch = game.tile(cx, cy);
          if (ch === '~' || ch === '^' || (ch === 'L' && !p.shield)) return { ok: false, x: e.x, t };
        }
      }
      if (r.hitDown && t > 0.05) {
        // Landed: safe if the middle of the feet is supported (not just a
        // toe on the edge) and there is no spike there.
        const fc = Math.floor(e.x / T), fr = Math.floor((e.y + 1) / T);
        const under = game.tile(fc, fr);
        let ok = (SOLID.has(under) || ONEWAY.has(under) || (under === 'L' && p.shield)) && game.tile(fc, fr - 1) !== '^';
        // Do not land next to a creature (they move, so look where it will be).
        for (const en of game.enemies) {
          if (!ok) break;
          if (!en.alive || en.flat) continue;
          const ex = en.x + (game.freezeT > 0 ? 0 : (en.vx || 0) * t);
          if (Math.abs(ex - e.x) < 44 && Math.abs(en.y - e.y) < 40) ok = false;
        }
        return { ok, x: e.x, y: e.y, t };
      }
      if (e.y > 15 * T + 40) return { ok: false, x: e.x, t };
    }
    return { ok: false, x: e.x, t: 2.2 };
  }

  input(game, p, dt) {
    const s = { left: false, right: true, down: false, jump: false, fire: false, jumpPressed: false, firePressed: false };
    if (!p || p.dead || p.out) return s;
    const solid = (cx, cy) => SOLID.has(game.tile(cx, cy)) || (game.tile(cx, cy) === 'L' && p.shield);
    const standable = (cx, cy) => solid(cx, cy) || ONEWAY.has(game.tile(cx, cy));
    const cx = Math.floor(p.x / T);
    const feet = Math.floor((p.y - 1) / T);
    const dir = 1;
    let want = false;

    const prize = game.items.find((i) => i.kind === 'key' || i.kind === 'giantDiamond');
    if (prize) {
      // Boss beaten: go and get the dream key.
      const dx = prize.x - p.x;
      s.right = dx > 6;
      s.left = dx < -6;
      if (prize.y < p.y - 60 && Math.abs(dx) < 40) want = true;
    } else if (game.boss) {
      // Boss fight: dance around the boss, jump on it when it is near.
      const b = game.boss;
      const dx = b.x - p.x;
      s.right = dx > 40;
      s.left = dx < -140;
      if (Math.abs(dx) < 120 && p.onGround) want = true;
      if (b.flying && Math.abs(dx) < 60) want = true;
      this.fireT -= dt;
      if (this.fireT <= 0) {
        s.fire = s.firePressed = true;
        this.fireT = 0.3;
      }
    } else {
      // Wall ahead.
      for (let k = 1; k <= 1; k++) if (solid(cx + dir * k, feet) || solid(cx + dir * k, feet - 1)) want = true;
      // Gap or hazard ahead.
      const ahead = cx + dir;
      let ground = false;
      for (let y = feet + 1; y < 15; y++) {
        const ch = game.tile(ahead, y);
        if (ch === '~' || (ch === 'L' && !p.shield)) break;
        if (standable(ahead, y)) {
          ground = true;
          break;
        }
      }
      const nearEdge = (p.x % T) / T > 0.45;
      if (!ground && nearEdge) want = true;
      if (game.tile(ahead, feet) === '^' || game.tile(ahead + 1, feet) === '^') want = (p.x % T) / T > 0.2;
      // Creatures ahead.
      for (const e of game.enemies) {
        if (!e.alive) continue;
        const dx = e.x - p.x;
        if (dx > 0 && dx < 90 && Math.abs(e.y - p.y) < 60) {
          want = true;
          if (p.punk && p.power) {
            s.fire = true;
            s.firePressed = true;
          }
        }
      }
      // Bonus block right above: jump into it.
      const above = game.tile(cx, feet - 3);
      if ((above === '?' || (above === 'B' && p.punk)) && p.onGround && Math.abs((p.x % T) - T / 2) < 8) want = true;
    }

    // Stuck detection: back off and jump.
    if (Math.abs(p.x - this.lastX) < 0.5 && !game.boss) this.stuckT += dt;
    else this.stuckT = 0;
    this.lastX = p.x;
    if (this.stuckT > 0.6) {
      this.back = 0.3;
      this.stuckT = 0;
    }
    if (this.back > 0) {
      this.back -= dt;
      s.right = false;
      s.left = true;
      if (this.back < 0.1) want = true;
    }

    const plain = !game.boss && !prize;
    // Plan the jump: the hold time and steering whose arc lands safely and furthest.
    if (want && p.onGround && this.hold <= 0) {
      let best = null;
      if (plain && this.back <= 0) {
        for (const hold of [0.5, 0.38, 0.28, 0.2, 0.12, 0.05]) {
          for (const steer of [1, 0]) {
            const r = this.simulate(game, p, p.vx, -JUMP_V, hold, () => steer, true);
            if (r.ok && r.x > p.x + 4 && (!best || r.x > best.x + 4)) best = { hold, x: r.x };
          }
        }
        // No safe arc from here: walk on if the floor continues.
        if (!best && standable(cx + 1, feet + 1) && !solid(cx + 1, feet) && !solid(cx + 1, feet - 1)) want = false;
      }
      if (want) {
        this.hold = best ? best.hold : 0.45;
        s.jumpPressed = true;
      }
    }
    // In the air: steer toward the furthest safe landing.
    if (!p.onGround && plain && this.back <= 0 && !s.jumpPressed) {
      const hl = Math.max(0, this.hold);
      let d = 1;
      const opts = [1, 0, -1].map((k) => ({ k, r: this.simulate(game, p, p.vx, p.vy, hl, () => k, p.jumping) }));
      const safe = opts.filter((o) => o.r.ok);
      if (safe.length && !safe.some((o) => o.k === 1)) d = safe.sort((a, b) => b.r.x - a.r.x)[0].k;
      s.right = d > 0;
      s.left = d < 0;
    }
    if (this.hold > 0) {
      this.hold -= dt;
      s.jump = true;
    }
    return s;
  }
}
