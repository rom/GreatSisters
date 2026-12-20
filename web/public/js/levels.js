// Level generator. The 40 levels are built deterministically from a seed
// per level out of hand-designed "chunks" (gaps, brick rows, platform
// runs, pillars, spike strips, bonus rooms...). The chunk rules keep every
// level completable: gaps are never wider than a running jump, steps never
// higher than a jump, platforms never further apart than a jump. Every
// fifth level ends in a boss arena.
//
// Tile characters:
//   .  empty           #  ground           =  stone block (solid)
//   B  dream brick (punk headbutt breaks it)
//   ?  bonus block     U  spent block      X  arena wall
//   -  one-way platform                    ^  spikes
//   ~  water (deadly)  L  lava (deadly unless the water drop protects)

import { rng } from './util.js';
import { WORLDS } from './art/world.js';

export const LEVEL_COUNT = 40;
export const ROWS = 15;
export const LEVELS_PER_WORLD = 5;

export function worldOf(level) {
  return Math.floor((level - 1) / LEVELS_PER_WORLD);
}
export function isBossLevel(level) {
  return level % LEVELS_PER_WORLD === 0;
}

class Grid {
  constructor(w) {
    this.w = w;
    this.cells = Array.from({ length: ROWS }, () => new Array(w).fill('.'));
  }
  get(x, y) {
    if (y < 0 || y >= ROWS || x < 0 || x >= this.w) return '.';
    return this.cells[y][x];
  }
  set(x, y, c) {
    if (y < 0 || y >= ROWS || x < 0 || x >= this.w) return;
    this.cells[y][x] = c;
  }
  column(x, top, c = '#') {
    for (let y = top; y < ROWS; y++) this.set(x, y, c);
  }
}

/**
 * Generate level n (1-based). Returns
 * { n, world, w, grid, blocks: Map("x,y" → content), entities[], items[],
 *   start:{x,y}, checkpoints[], exit:{x,y}, boss, timeLimit, seed }
 */
export function generateLevel(n) {
  const world = worldOf(n);
  const W = WORLDS[world];
  const seed = 0x51573 + n * 7919;
  const R = rng(seed);
  const d = (n - 1) / (LEVEL_COUNT - 1); // 0..1
  const boss = isBossLevel(n);
  const length = boss ? 70 : 130 + n * 4 + R.int(0, 20);
  const arena = boss ? 30 : 0;
  const width = length + arena + 14;
  const g = new Grid(width);
  const blocks = new Map();
  const entities = [];
  const items = [];
  const hazard = W.hazard;
  let gy = 12; // ground surface row
  let x = 0;
  let powerPlaced = 0;

  const ground = (x0, w, top = gy) => {
    for (let i = 0; i < w; i++) g.column(x0 + i, top);
  };
  const enemy = (ex, ey, type) => {
    const t = type || R.pick(W.enemies);
    const flying = t === 'moth' || t === 'glim' || t === 'jelly' || t === 'cloudlet';
    entities.push({ type: t, x: ex, y: flying ? ey - 2 - R.int(0, 2) : ey, density: R(), flying });
  };
  const gem = (gx, gy2) => items.push({ kind: 'gem', x: gx, y: gy2 });
  const gemArc = (x0, w, y0, h = 2) => {
    for (let i = 0; i < w; i++) {
      const u = w === 1 ? 0.5 : i / (w - 1);
      gem(x0 + i, y0 - Math.round(Math.sin(u * Math.PI) * h));
    }
  };
  const bonus = (bx, by, content) => {
    g.set(bx, by, '?');
    blocks.set(bx + ',' + by, content);
  };
  const shard = (sx, sy) => items.push({ kind: 'moonShard', x: sx, y: sy });
  const pitFill = (x0, w) => {
    for (let i = 0; i < w; i++) {
      if (hazard === 'water' || hazard === 'lava') {
        const c = hazard === 'water' ? '~' : 'L';
        g.set(x0 + i, 13, c);
        g.set(x0 + i, 14, c);
      }
    }
  };
  // The power-up chain block: the game decides what it gives (fire wheel,
  // dream ball, homing star) from the player's state.
  const powerBlock = (bx, by) => {
    bonus(bx, by, 'power');
    powerPlaced++;
  };
  const special = () => {
    const r = R();
    if (hazard === 'lava' && r < 0.35) return 'waterdrop';
    if (r < 0.3) return 'clock';
    if (r < 0.5) return 'lightning';
    if (r < 0.75) return 'heart';
    return 'lollipop';
  };

  const shardsWanted = 3;
  let shardsPlaced = 0;

  // ---- chunks -------------------------------------------------------------
  const chunks = {
    flat() {
      const w = R.int(6, 10);
      ground(x, w);
      if (R.chance(0.5 + d * 0.4)) enemy(x + R.int(2, w - 2), gy - 1);
      if (R.chance(0.5)) gemArc(x + 2, Math.min(4, w - 3), gy - 2);
      return w;
    },
    gap() {
      const lead = 3;
      ground(x, lead);
      const gw = Math.min(4, R.int(2, 2 + Math.round(d * 2.4)));
      pitFill(x + lead, gw);
      gemArc(x + lead - 1, gw + 2, gy - 3, 2);
      ground(x + lead + gw, 3);
      return lead + gw + 3;
    },
    step() {
      const dir = gy >= 12 ? -1 : gy <= 8 ? 1 : R.chance(0.5) ? -1 : 1;
      const h = R.int(1, 2);
      const w = R.int(6, 9);
      ground(x, 3);
      gy = Math.max(8, Math.min(12, gy + dir * h));
      ground(x + 3, w - 3);
      if (R.chance(0.4)) enemy(x + w - 2, gy - 1);
      return w;
    },
    bricks() {
      const w = R.int(8, 12);
      ground(x, w);
      const by = gy - 4;
      const bw = R.int(4, 7);
      const bx = x + 2;
      for (let i = 0; i < bw; i++) g.set(bx + i, by, 'B');
      // Bonus blocks mixed into the row.
      const q = R.int(1, 2);
      for (let k = 0; k < q; k++) {
        const qx = bx + R.int(0, bw - 1);
        if (!powerPlaced || (R.chance(0.35) && powerPlaced < 3)) powerBlock(qx, by);
        else bonus(qx, by, R.chance(0.2) ? special() : 'gems');
      }
      // Gems on top of the bricks, a shard sometimes.
      gemArc(bx, bw, by - 1, 0);
      if (shardsPlaced < shardsWanted && R.chance(0.35)) {
        shard(bx + Math.floor(bw / 2), by - 2);
        shardsPlaced++;
      }
      if (R.chance(0.6)) enemy(x + w - 2, gy - 1);
      return w;
    },
    platforms() {
      // A pit crossed by one-way platforms.
      ground(x, 2);
      const n2 = R.int(2, 4);
      let px = x + 2;
      let py = gy - R.int(2, 3);
      const start = px;
      for (let i = 0; i < n2; i++) {
        const pw = R.int(2, 3);
        for (let k = 0; k < pw; k++) g.set(px + k, py, '-');
        gem(px + 1, py - 1);
        if (i === n2 - 1 && shardsPlaced < shardsWanted && R.chance(0.4)) {
          shard(px + 1, py - 3);
          shardsPlaced++;
        }
        if (R.chance(d * 0.6)) enemy(px + 1, py - 1, R.chance(0.5) ? 'moth' : undefined);
        px += pw + R.int(1, 3);
        py = Math.max(5, Math.min(gy - 1, py + R.int(-1, 1)));
      }
      pitFill(start, px - start);
      ground(px, 3);
      return px - x + 3;
    },
    pillars() {
      const w = R.int(9, 12);
      ground(x, w);
      const h = R.int(2, 3);
      const p1 = x + 2, p2 = x + w - 3;
      for (let y = gy - h; y < gy; y++) {
        g.set(p1, y, '=');
        g.set(p2, y, '=');
      }
      enemy(x + Math.floor(w / 2), gy - 1);
      gem(p1, gy - h - 1);
      gem(p2, gy - h - 1);
      return w;
    },
    spikes() {
      const w = R.int(7, 9);
      ground(x, w);
      const sw = R.int(2, 3);
      const sx = x + Math.floor((w - sw) / 2);
      for (let i = 0; i < sw; i++) g.set(sx + i, gy - 1, '^');
      gemArc(sx - 1, sw + 2, gy - 3, 1);
      return w;
    },
    pyramid() {
      const h = R.int(2, 4);
      const w = h * 2 + 4;
      ground(x, w);
      for (let i = 0; i < h; i++) {
        for (let y = gy - 1 - i; y < gy; y++) {
          g.set(x + 2 + i, y, '=');
          g.set(x + w - 3 - i, y, '=');
        }
      }
      for (let y = gy - h; y < gy; y++) {
        g.set(x + 2 + h, y, '=');
        g.set(x + 1 + h, y, '=');
      }
      if (shardsPlaced < shardsWanted && R.chance(0.3)) {
        shard(x + 1 + h, gy - h - 3);
        shardsPlaced++;
      } else gem(x + 1 + h, gy - h - 2);
      return w;
    },
    bonusRoom() {
      // A high ledge full of gems; a spring gets you up.
      const w = 10;
      ground(x, w);
      items.push({ kind: 'spring', x: x + 2, y: gy - 1 });
      const ly = Math.max(3, gy - 7);
      for (let i = 4; i < 9; i++) g.set(x + i, ly, '-');
      for (let i = 4; i < 9; i++) gem(x + i, ly - 1);
      if (shardsPlaced < shardsWanted) {
        shard(x + 6, ly - 3);
        shardsPlaced++;
      }
      bonus(x + 8, ly - 3, special());
      return w;
    },
    gauntlet() {
      const w = R.int(10, 14);
      ground(x, w);
      const n2 = R.int(2, 2 + Math.round(d * 3));
      for (let i = 0; i < n2; i++) enemy(x + 2 + Math.floor(((w - 3) * i) / n2), gy - 1);
      bonus(x + Math.floor(w / 2), gy - 4, R.chance(0.5) ? 'gems' : special());
      return w;
    },
    tunnel() {
      const w = R.int(8, 11);
      ground(x, w);
      const cy = gy - 3;
      for (let i = 1; i < w - 1; i++) g.set(x + i, cy, 'B');
      for (let i = 2; i < w - 2; i += 2) gem(x + i, gy - 1);
      // Treasure above the ceiling for punks.
      for (let i = 2; i < w - 2; i++) gem(x + i, cy - 1);
      if (shardsPlaced < shardsWanted && R.chance(0.5)) {
        shard(x + Math.floor(w / 2), cy - 2);
        shardsPlaced++;
      }
      if (R.chance(0.5)) enemy(x + w - 3, gy - 1, 'burr');
      return w;
    },
  };
  const weights = [
    ['flat', 3], ['gap', 2 + d * 3], ['step', 2], ['bricks', 3], ['platforms', 1 + d * 2], ['pillars', 2],
    ['spikes', 1 + d * 2], ['pyramid', 1.5], ['bonusRoom', 0.8], ['gauntlet', 1 + d * 3], ['tunnel', 1.5],
  ];
  const total = weights.reduce((a, [, w]) => a + w, 0);
  const pickChunk = () => {
    let r = R() * total;
    for (const [k, w] of weights) if ((r -= w) <= 0) return k;
    return 'flat';
  };

  // ---- build -----------------------------------------------------------------
  // Opening: flat ground with a power block right away (the dream begins).
  ground(0, 14);
  x = 14;
  powerBlock(8, gy - 4);
  g.set(7, gy - 4, 'B');
  g.set(9, gy - 4, 'B');
  gemArc(3, 4, gy - 2, 1);

  const checkpoints = [];
  let lastKind = '';
  while (x < length - 12) {
    let k = pickChunk();
    if (k === lastKind && k !== 'flat') k = 'flat';
    lastKind = k;
    x += chunks[k]();
    if (!checkpoints.length && x > length * 0.5 && !boss) {
      ground(x, 4);
      checkpoints.push({ x: x + 2, y: gy - 1 });
      x += 4;
    }
  }
  // Any shards still missing go on high spots near the end.
  while (shardsPlaced < shardsWanted) {
    const sx = 20 + Math.floor(((length - 40) * (shardsPlaced + 1)) / 4);
    let top = 0;
    while (top < ROWS && g.get(sx, top) === '.') top++;
    shard(sx, Math.max(2, top - 4));
    for (let i = -1; i <= 1; i++) if (g.get(sx + i, top - 2) === '.') g.set(sx + i, top - 2, '-');
    shardsPlaced++;
  }
  // Finale.
  let exit = null;
  let bossInfo = null;
  if (boss) {
    gy = 12;
    ground(x, width - x);
    const ax = x + 4;
    // Arena walls (left wall closes when the fight starts, see game.js).
    for (let y = 0; y < gy; y++) g.set(width - 2, y, 'X');
    for (let y = 0; y < gy; y++) g.set(width - 1, y, 'X');
    // Floating platforms to dodge and jump from.
    for (const [px, py] of [[ax + 6, gy - 4], [ax + 15, gy - 6], [ax + 24, gy - 4]]) {
      for (let i = 0; i < 3; i++) g.set(px + i, py, '-');
    }
    bonus(ax + 2, gy - 4, 'power');
    bonus(ax + 27, gy - 4, hazard === 'lava' ? 'waterdrop' : 'heart');
    bossInfo = { kind: W.boss, arenaX: ax, arenaW: width - 2 - ax, x: ax + 20, y: gy };
    exit = { x: width - 5, y: gy };
  } else {
    ground(x, width - x);
    gy = Math.min(gy, 12);
    for (let i = x; i < width; i++) g.column(i, gy);
    exit = { x: width - 7, y: gy };
    gemArc(width - 12, 4, gy - 2, 1);
  }

  // Remove enemies that ended up inside blocks or over pits.
  const solidAt = (cx, cy) => '#=B?UX'.includes(g.get(cx, cy));
  const clean = entities.filter((e) => !solidAt(e.x, e.y) && (e.flying || solidAt(e.x, e.y + 1)));

  const timeLimit = Math.round(90 + width * 0.75);
  return {
    n, world, w: width, grid: g.cells, blocks, entities: clean, items, start: { x: 3, y: 11 },
    checkpoints, exit, boss: bossInfo, timeLimit, seed, hazard,
  };
}

/** A tiny level for the help screen's animated demo and the tests. */
export function levelSummary(n) {
  const L = generateLevel(n);
  return { n, world: L.world, width: L.w, enemies: L.entities.length, items: L.items.length, boss: !!L.boss };
}
