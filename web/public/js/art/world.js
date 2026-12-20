// The eight dream worlds: palettes, tiles (pre-rendered per world and tile
// size, auto-tiled by neighbours) and parallax backgrounds.

import { TAU, ellipse, mix, shade, starPath, rgba, rng, makeCanvas, roundRect } from '../util.js';

export const TILE = 32;

export const WORLDS = [
  {
    id: 'meadow', sky: ['#ffb6d9', '#ffe2c4', '#c8f0ff'], ground: '#7fd36a', dirt: '#b77a4f', dirtDark: '#7a4a2e',
    brick: '#e98a5a', block: '#ffd23a', far: '#b7a6ff', mid: '#68c27a', accent: '#ff6fa8', particle: 'petal',
    enemies: ['snoozle', 'moth', 'hopper', 'gumdrop'], boss: 'pillowKing', hazard: 'water',
  },
  {
    id: 'candy', sky: ['#5a2a6e', '#b84f9a', '#ffb0c8'], ground: '#ff9ac8', dirt: '#8a4a2e', dirtDark: '#5a2a18',
    brick: '#ff6f8f', block: '#7dffd8', far: '#d66aa8', mid: '#ff7aa8', accent: '#7dffd8', particle: 'sprinkle',
    enemies: ['gumdrop', 'snoozle', 'burr', 'moth'], boss: 'gummyGolem', hazard: 'water',
  },
  {
    id: 'clockwork', sky: ['#1f1840', '#4a3a7a', '#c08a5a'], ground: '#c9a25a', dirt: '#6a5a7a', dirtDark: '#3a2e4e',
    brick: '#b8883a', block: '#ffd36a', far: '#3a2f5e', mid: '#5a4a7e', accent: '#ffd36a', particle: 'gear',
    enemies: ['beetle', 'glim', 'burr', 'hopper'], boss: 'clockOwl', hazard: 'spikes',
  },
  {
    id: 'moonwood', sky: ['#060b2a', '#1c2a6a', '#4a5aa8'], ground: '#4aa88a', dirt: '#3a3a6a', dirtDark: '#1f1f44',
    brick: '#6a7ad8', block: '#c8d0ff', far: '#20306a', mid: '#18284a', accent: '#e8e0ff', particle: 'firefly',
    enemies: ['glim', 'moth', 'hopper', 'snoozle'], boss: 'thornWitch', hazard: 'water',
  },
  {
    id: 'lagoon', sky: ['#0a3a5a', '#1f8aa8', '#a8f0e8'], ground: '#5ae0c8', dirt: '#2a6a8a', dirtDark: '#173e5a',
    brick: '#4ab8d8', block: '#ffe86a', far: '#2a7a9a', mid: '#1f5a7a', accent: '#ffe86a', particle: 'bubble',
    enemies: ['jelly', 'snoozle', 'burr', 'glim'], boss: 'jellyQueen', hazard: 'water',
  },
  {
    id: 'clouds', sky: ['#3a8ae0', '#8ac8ff', '#e8f6ff'], ground: '#ffffff', dirt: '#c8d8f0', dirtDark: '#98a8d0',
    brick: '#a8b8ff', block: '#ffd23a', far: '#ffffff', mid: '#e8f0ff', accent: '#ffd23a', particle: 'feather',
    enemies: ['cloudlet', 'moth', 'glim', 'hopper'], boss: 'stormRam', hazard: 'pit',
  },
  {
    id: 'lava', sky: ['#1a0408', '#6a1410', '#ff7a2a'], ground: '#ff8a3a', dirt: '#5a2a2a', dirtDark: '#2e1212',
    brick: '#c84a2a', block: '#ffd23a', far: '#3a0a10', mid: '#5a1a14', accent: '#ffd23a', particle: 'ember',
    enemies: ['imp', 'burr', 'beetle', 'glim'], boss: 'magmaWyrm', hazard: 'lava',
  },
  {
    id: 'nightmare', sky: ['#050008', '#1f0a3a', '#5a1a6a'], ground: '#a04fff', dirt: '#2a1a3e', dirtDark: '#140a22',
    brick: '#6a3aa8', block: '#ff4f9a', far: '#1a0a2e', mid: '#2a1046', accent: '#ff4f9a', particle: 'wisp',
    enemies: ['glim', 'imp', 'burr', 'cloudlet', 'jelly'], boss: 'nightmareKing', hazard: 'lava',
  },
];

// Tile characters used by the level format (see levels.js).
export const SOLID = new Set(['#', '=', 'B', '?', 'U', 'X']);
export const ONEWAY = new Set(['-']);

const tileCache = new Map();

/** Returns a cache of pre-rendered tile canvases for a world at size ts px. */
export function tileset(worldIdx, ts) {
  const key = worldIdx + ':' + ts;
  let set = tileCache.get(key);
  if (!set) {
    set = { world: WORLDS[worldIdx], ts, map: new Map() };
    tileCache.set(key, set);
    if (tileCache.size > 24) tileCache.delete(tileCache.keys().next().value);
  }
  return set;
}

/** Get (render on first use) the canvas for tile ch with neighbour mask. */
export function tileCanvas(set, ch, mask, variant) {
  const k = ch + mask + '/' + variant;
  let c = set.map.get(k);
  if (!c) {
    c = makeCanvas(set.ts, set.ts);
    const ctx = c.getContext('2d');
    ctx.scale(set.ts / TILE, set.ts / TILE);
    renderTile(ctx, set.world, ch, mask, variant);
    set.map.set(k, c);
  }
  return c;
}

// mask bits: 1 = open above, 2 = open left, 4 = open right, 8 = open below
function renderTile(ctx, w, ch, mask, variant) {
  const R = rng(variant * 7919 + ch.charCodeAt(0) * 31 + mask);
  const S = TILE;
  switch (ch) {
    case '#': {
      // Earth with strata, pebbles and a decorated top surface.
      const g = ctx.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, w.dirt);
      g.addColorStop(1, shade(w.dirt, -0.18));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = rgba(i % 2 ? w.dirtDark : shade(w.dirt, 0.25), 0.55);
        ellipse(ctx, R() * S, R() * S, 1 + R() * 2.6, 0.8 + R() * 1.6);
        ctx.fill();
      }
      ctx.strokeStyle = rgba(w.dirtDark, 0.4);
      ctx.lineWidth = 1;
      ctx.beginPath();
      const sy = 10 + R() * 14;
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(10, sy - 3, 20, sy + 3, S, sy);
      ctx.stroke();
      if (mask & 2) { ctx.fillStyle = rgba(w.dirtDark, 0.5); ctx.fillRect(0, 0, 3, S); }
      if (mask & 4) { ctx.fillStyle = rgba(w.dirtDark, 0.5); ctx.fillRect(S - 3, 0, 3, S); }
      if (mask & 8) { ctx.fillStyle = rgba(w.dirtDark, 0.6); ctx.fillRect(0, S - 3, S, 3); }
      if (mask & 1) topSurface(ctx, w, R, mask);
      break;
    }
    case '=': {
      // Carved stone / crystal block, beveled.
      bevelBlock(ctx, shade(w.far === '#ffffff' ? '#b8c8f0' : w.mid, 0.15), 4);
      ctx.strokeStyle = rgba('#ffffff', 0.25);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(8, 8);
      ctx.lineTo(S - 8, S - 8);
      ctx.moveTo(S - 8, 8);
      ctx.lineTo(8, S - 8);
      ctx.stroke();
      ctx.fillStyle = rgba(w.accent, 0.8);
      starPath(ctx, S / 2, S / 2, 4, 1.6);
      ctx.fill();
      break;
    }
    case 'B': {
      // Breakable dream bricks: two rows of rounded bricks with mortar.
      ctx.fillStyle = shade(w.brick, -0.45);
      ctx.fillRect(0, 0, S, S);
      const rows = [[0, 16], [16, 16]];
      rows.forEach(([y], r) => {
        const off = r % 2 ? -8 : 0;
        for (let x = off; x < S; x += 16) {
          roundRect(ctx, x + 1, y + 1, 14, 14, 2.5);
          const g = ctx.createLinearGradient(0, y, 0, y + 16);
          g.addColorStop(0, shade(w.brick, 0.35));
          g.addColorStop(1, shade(w.brick, -0.15));
          ctx.fillStyle = g;
          ctx.fill();
          ctx.fillStyle = rgba('#ffffff', 0.35);
          ctx.fillRect(x + 3, y + 3, 7, 1.5);
          ctx.fillStyle = rgba('#000000', 0.12);
          ctx.fillRect(x + 4 + R() * 6, y + 7 + R() * 4, 2, 2);
        }
      });
      // Hairline crack hints that it can break.
      ctx.strokeStyle = rgba('#000000', 0.25);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(18, 4);
      ctx.lineTo(22, 10);
      ctx.lineTo(20, 13);
      ctx.stroke();
      break;
    }
    case 'U': {
      // Spent bonus block.
      bevelBlock(ctx, shade(w.block, -0.55), 3);
      ctx.fillStyle = rgba('#000000', 0.25);
      for (const [x, y] of [[6, 6], [S - 8, 6], [6, S - 8], [S - 8, S - 8]]) {
        ellipse(ctx, x + 1, y + 1, 1.6, 1.6);
        ctx.fill();
      }
      break;
    }
    case 'X': {
      // Invisible-ish boss arena wall: dark crystal.
      bevelBlock(ctx, shade(w.far, -0.2), 3);
      break;
    }
    case '-': {
      // One-way platform: a plank / cloud / candy bar depending on world.
      const g = ctx.createLinearGradient(0, 0, 0, 12);
      g.addColorStop(0, shade(w.ground, 0.3));
      g.addColorStop(1, shade(w.ground, -0.3));
      roundRect(ctx, 0, 0, S, 11, 4);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = rgba('#2b1533', 0.7);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = rgba('#ffffff', 0.45);
      ctx.fillRect(3, 2, S - 6, 1.6);
      ctx.fillStyle = rgba('#000000', 0.15);
      for (let x = 6; x < S; x += 10) ctx.fillRect(x, 4, 1, 6);
      break;
    }
    case '^': {
      // Crystal spikes.
      for (let i = 0; i < 4; i++) {
        const x = i * 8;
        ctx.beginPath();
        ctx.moveTo(x, S);
        ctx.lineTo(x + 4, S - 18 - (i % 2) * 5);
        ctx.lineTo(x + 8, S);
        ctx.closePath();
        const g = ctx.createLinearGradient(x, S - 20, x + 8, S);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.4, mix(w.accent, '#c8d0ff', 0.4));
        g.addColorStop(1, shade(w.accent, -0.5));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = '#2b1533';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      break;
    }
  }
}

function bevelBlock(ctx, c, b) {
  const S = TILE;
  ctx.fillStyle = c;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = shade(c, 0.35);
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(S, 0); ctx.lineTo(S - b, b); ctx.lineTo(b, b); ctx.lineTo(b, S - b); ctx.lineTo(0, S);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(c, -0.35);
  ctx.beginPath();
  ctx.moveTo(S, S); ctx.lineTo(0, S); ctx.lineTo(b, S - b); ctx.lineTo(S - b, S - b); ctx.lineTo(S - b, b); ctx.lineTo(S, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b1533';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
}

function topSurface(ctx, w, R, mask) {
  const S = TILE;
  const top = w.ground;
  const g = ctx.createLinearGradient(0, 0, 0, 12);
  g.addColorStop(0, shade(top, 0.35));
  g.addColorStop(1, shade(top, -0.12));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(S, 0);
  ctx.lineTo(S, 9);
  // Wavy underside: grass tufts / icing drips / moss.
  for (let x = S; x >= 0; x -= 4) ctx.lineTo(x, 9 + Math.sin(x * 0.7 + R() * 3) * 2 + (w.id === 'candy' && x % 12 === 0 ? 5 : 0));
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = rgba('#ffffff', 0.45);
  ctx.fillRect(0, 1, S, 1.5);
  // Decorations on top.
  if (w.id === 'meadow' || w.id === 'moonwood') {
    for (let i = 0; i < 3; i++) {
      const x = 3 + R() * 26;
      ctx.strokeStyle = shade(top, -0.25);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, 1);
      ctx.lineTo(x - 1.5, -3);
      ctx.moveTo(x + 2, 1);
      ctx.lineTo(x + 3, -2.5);
      ctx.stroke();
    }
    if (R() < 0.35) {
      const x = 6 + R() * 20;
      ctx.fillStyle = R() < 0.5 ? '#ffffff' : w.accent;
      for (let a = 0; a < 5; a++) {
        ellipse(ctx, x + Math.cos((a * TAU) / 5) * 1.6, -2 + Math.sin((a * TAU) / 5) * 1.6, 1.1, 1.1);
        ctx.fill();
      }
      ctx.fillStyle = '#ffd23a';
      ellipse(ctx, x, -2, 0.9, 0.9);
      ctx.fill();
    }
  } else if (w.id === 'candy') {
    ctx.fillStyle = R() < 0.5 ? '#7dffd8' : '#ffd23a';
    for (let i = 0; i < 4; i++) ctx.fillRect(R() * 28, 2 + R() * 5, 2.4, 1);
  } else if (w.id === 'clockwork' || w.id === 'nightmare') {
    ctx.fillStyle = rgba('#2b1533', 0.4);
    for (let x = 2; x < S; x += 8) ctx.fillRect(x, 4, 1.5, 1.5);
  } else if (w.id === 'lava') {
    ctx.fillStyle = rgba('#ffe14a', 0.7);
    ctx.fillRect(R() * 26, 3, 4, 1.2);
  } else if (w.id === 'clouds') {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) {
      ellipse(ctx, 5 + i * 11, 1, 6, 4);
      ctx.fill();
    }
  }
  ctx.strokeStyle = '#2b1533';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0.5);
  ctx.lineTo(S, 0.5);
  if (mask & 2) { ctx.moveTo(0.5, 0); ctx.lineTo(0.5, 10); }
  if (mask & 4) { ctx.moveTo(S - 0.5, 0); ctx.lineTo(S - 0.5, 10); }
  ctx.stroke();
}

/** Bonus block, drawn live (it shimmers and bumps). */
export function drawBonusBlock(ctx, w, x, y, t, bump = 0) {
  const S = TILE;
  ctx.save();
  ctx.translate(x, y - bump * 8);
  const pulse = 0.5 + 0.5 * Math.sin(t * 4 + x * 0.05);
  const g = ctx.createLinearGradient(0, 0, S, S);
  g.addColorStop(0, shade(w.block, 0.45));
  g.addColorStop(0.5, w.block);
  g.addColorStop(1, shade(w.block, -0.35));
  roundRect(ctx, 0.5, 0.5, S - 1, S - 1, 5);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#2b1533';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.6);
  ctx.lineWidth = 1.4;
  roundRect(ctx, 3, 3, S - 6, S - 6, 3);
  ctx.stroke();
  // Crescent moon and star emblem, glowing.
  ctx.fillStyle = rgba('#ffffff', 0.55 + pulse * 0.45);
  ctx.beginPath();
  ctx.arc(S / 2 - 1, S / 2, 8, Math.PI * 0.35, Math.PI * 1.65);
  ctx.arc(S / 2 + 3, S / 2, 6.5, Math.PI * 1.5, Math.PI * 0.5, true);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = rgba('#ffffff', 0.4 + pulse * 0.6);
  starPath(ctx, S / 2 + 5, S / 2 - 3, 3.2, 1.3);
  ctx.fill();
  ctx.restore();
}

/** Animated liquid (water or lava) tile; top=true for the surface row. */
export function drawLiquid(ctx, kind, x, y, t, top) {
  const S = TILE;
  const lava = kind === 'L';
  const c1 = lava ? '#ffcf3a' : '#8ae8ff';
  const c2 = lava ? '#e8381f' : '#1f6ad8';
  const g = ctx.createLinearGradient(0, y, 0, y + S);
  g.addColorStop(0, top ? c1 : mix(c1, c2, 0.6));
  g.addColorStop(1, c2);
  ctx.fillStyle = g;
  if (top) {
    ctx.beginPath();
    ctx.moveTo(x, y + S);
    for (let i = 0; i <= 8; i++) {
      const px = x + (i * S) / 8;
      ctx.lineTo(px, y + 6 + Math.sin(t * (lava ? 2 : 3) + px * 0.12) * 2.5);
    }
    ctx.lineTo(x + S, y + S);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba('#ffffff', lava ? 0.5 : 0.7);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const px = x + (i * S) / 8;
      const py = y + 6 + Math.sin(t * (lava ? 2 : 3) + px * 0.12) * 2.5;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.stroke();
    if (lava && Math.sin(t * 3 + x) > 0.9) {
      ctx.fillStyle = '#ffe9a0';
      ellipse(ctx, x + 16, y + 4, 3, 2);
      ctx.fill();
    }
  } else {
    ctx.fillRect(x, y, S, S);
    ctx.fillStyle = rgba('#ffffff', lava ? 0.08 : 0.12);
    ctx.fillRect(x + ((t * 20 + y) % S), y + 10, 8, 1.5);
  }
}

// ---------------------------------------------------------------------------
// Parallax backgrounds
// ---------------------------------------------------------------------------

const bgCache = new Map();

/**
 * Two pre-rendered tileable layers (far and mid) for a world, each
 * `width` x `height` pixels (height = view height in pixels).
 */
export function backgroundLayers(worldIdx, height, scale) {
  const key = worldIdx + ':' + height + ':' + scale.toFixed(3);
  let b = bgCache.get(key);
  if (b) return b;
  const w = WORLDS[worldIdx];
  const W = Math.ceil(1024 * scale), H = Math.ceil(height);
  const far = makeCanvas(W, H), mid = makeCanvas(W, H);
  const fctx = far.getContext('2d'), mctx = mid.getContext('2d');
  const u = H / 480; // layout unit relative to a 480-unit-high view
  fctx.scale(W / 1024, u);
  mctx.scale(W / 1024, u);
  drawFar(fctx, w, worldIdx);
  drawMid(mctx, w, worldIdx);
  b = { far, mid, w: W, h: H };
  bgCache.set(key, b);
  if (bgCache.size > 6) bgCache.delete(bgCache.keys().next().value);
  return b;
}

function hills(ctx, base, amp, color, seed, n = 6, H = 480) {
  const R = rng(seed);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push([(i * 1024) / n, base - R() * amp]);
  pts[n][1] = pts[0][1];
  ctx.lineTo(0, pts[0][1]);
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    ctx.bezierCurveTo(x0 + (x1 - x0) / 2, y0 - amp * 0.3, x0 + (x1 - x0) / 2, y1 - amp * 0.3, x1, y1);
  }
  ctx.lineTo(1024, H);
  ctx.closePath();
  ctx.fill();
}

function drawFar(ctx, w, wi) {
  const R = rng(wi * 101 + 7);
  switch (w.id) {
    case 'meadow':
      // Floating islands and a big pastel moon behind soft hills.
      ctx.fillStyle = rgba('#ffffff', 0.55);
      ellipse(ctx, 760, 120, 60, 60);
      ctx.fill();
      for (let i = 0; i < 4; i++) {
        const x = 120 + i * 260, y = 140 + R() * 60;
        ctx.fillStyle = rgba(w.far, 0.8);
        ellipse(ctx, x, y, 50, 12);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - 46, y);
        ctx.lineTo(x, y + 50);
        ctx.lineTo(x + 46, y);
        ctx.fill();
      }
      hills(ctx, 360, 90, mix(w.far, '#ffffff', 0.3), 11, 5);
      break;
    case 'candy':
      for (let i = 0; i < 7; i++) {
        const x = i * 150 + 40, h = 160 + R() * 140;
        ctx.fillStyle = mix(w.far, '#ffffff', 0.15 + R() * 0.2);
        ctx.beginPath();
        ctx.moveTo(x - 50, 480);
        ctx.lineTo(x, 480 - h);
        ctx.lineTo(x + 50, 480);
        ctx.fill();
        ctx.fillStyle = rgba('#ffffff', 0.7);
        ctx.beginPath();
        ctx.moveTo(x - 14, 480 - h + 42);
        ctx.lineTo(x, 480 - h);
        ctx.lineTo(x + 14, 480 - h + 42);
        for (let k = 0; k < 4; k++) ctx.lineTo(x + 10 - k * 7, 480 - h + 42 + (k % 2 ? 10 : 0));
        ctx.fill();
      }
      break;
    case 'clockwork':
      for (let i = 0; i < 5; i++) {
        const x = i * 210 + 60, top = 120 + R() * 100;
        ctx.fillStyle = mix(w.far, '#000000', 0.1);
        ctx.fillRect(x, top, 70, 480 - top);
        ctx.beginPath();
        ctx.moveTo(x - 8, top);
        ctx.lineTo(x + 35, top - 60);
        ctx.lineTo(x + 78, top);
        ctx.fill();
        ctx.fillStyle = rgba('#ffd36a', 0.65);
        ellipse(ctx, x + 35, top + 40, 20, 20);
        ctx.fill();
        ctx.strokeStyle = w.far;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + 35, top + 40);
        ctx.lineTo(x + 35, top + 26);
        ctx.moveTo(x + 35, top + 40);
        ctx.lineTo(x + 46, top + 44);
        ctx.stroke();
        ctx.fillStyle = rgba('#ffd36a', 0.4);
        for (let k = 0; k < 4; k++) ctx.fillRect(x + 12 + (k % 2) * 34, top + 90 + k * 50, 10, 16);
      }
      break;
    case 'moonwood':
      ctx.fillStyle = '#fffbe6';
      ellipse(ctx, 700, 130, 70, 70);
      ctx.fill();
      ctx.fillStyle = rgba('#d8d0a8', 0.5);
      ellipse(ctx, 680, 115, 14, 10);
      ctx.fill();
      ellipse(ctx, 725, 150, 9, 7);
      ctx.fill();
      for (let i = 0; i < 14; i++) {
        const x = R() * 1024, h = 160 + R() * 160;
        ctx.fillStyle = w.far;
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.moveTo(x - 40 + k * 6, 480 - h * (k / 5) - 40);
          ctx.lineTo(x, 480 - h - k * 4 + k * 40);
          ctx.lineTo(x + 40 - k * 6, 480 - h * (k / 5) - 40);
          ctx.fill();
        }
        ctx.fillRect(x - 5, 440, 10, 40);
      }
      break;
    case 'lagoon':
      for (let i = 0; i < 9; i++) {
        const x = R() * 1024, h = 100 + R() * 220, wd = 20 + R() * 30;
        ctx.fillStyle = rgba(mix(w.far, '#a8f0ff', R() * 0.4), 0.85);
        ctx.beginPath();
        ctx.moveTo(x - wd, 480);
        ctx.lineTo(x - wd * 0.6, 480 - h);
        ctx.lineTo(x, 480 - h - 30);
        ctx.lineTo(x + wd * 0.6, 480 - h);
        ctx.lineTo(x + wd, 480);
        ctx.fill();
        ctx.fillStyle = rgba('#ffffff', 0.25);
        ctx.fillRect(x - wd * 0.4, 480 - h, 4, h);
      }
      break;
    case 'clouds':
      for (let i = 0; i < 9; i++) {
        const x = R() * 1024, y = 200 + R() * 220, s = 30 + R() * 40;
        ctx.fillStyle = rgba('#ffffff', 0.6);
        for (let k = 0; k < 5; k++) {
          ellipse(ctx, x + k * s * 0.6, y - Math.sin(k) * s * 0.4, s, s * 0.6);
          ctx.fill();
        }
      }
      // A sky castle silhouette.
      ctx.fillStyle = rgba('#a8c0f0', 0.7);
      ctx.fillRect(420, 150, 160, 80);
      for (let k = 0; k < 4; k++) {
        ctx.fillRect(410 + k * 50, 110, 24, 120);
        ctx.beginPath();
        ctx.moveTo(406 + k * 50, 110);
        ctx.lineTo(422 + k * 50, 80);
        ctx.lineTo(438 + k * 50, 110);
        ctx.fill();
      }
      break;
    case 'lava':
      for (let i = 0; i < 4; i++) {
        const x = i * 270 + 100;
        ctx.fillStyle = w.far;
        ctx.beginPath();
        ctx.moveTo(x - 160, 480);
        ctx.lineTo(x - 30, 200);
        ctx.lineTo(x + 30, 200);
        ctx.lineTo(x + 160, 480);
        ctx.fill();
        const g = ctx.createLinearGradient(0, 200, 0, 300);
        g.addColorStop(0, '#ffcf3a');
        g.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 14, 200, 28, 120);
        ctx.fillStyle = rgba('#5a5050', 0.5);
        ellipse(ctx, x + 10, 170, 40, 22);
        ctx.fill();
        ellipse(ctx, x + 40, 130, 50, 26);
        ctx.fill();
      }
      break;
    case 'nightmare':
      for (let i = 0; i < 6; i++) {
        const x = i * 180 + 40, top = 100 + R() * 120;
        ctx.fillStyle = w.far;
        ctx.fillRect(x, top, 40, 480 - top);
        ctx.beginPath();
        ctx.moveTo(x - 10, top);
        ctx.lineTo(x + 20, top - 80);
        ctx.lineTo(x + 50, top);
        ctx.fill();
        ctx.fillStyle = rgba('#ff4f9a', 0.7);
        ctx.fillRect(x + 15, top + 30, 10, 14);
      }
      ctx.fillStyle = rgba('#ff4f9a', 0.25);
      ellipse(ctx, 512, 100, 120, 120);
      ctx.fill();
      break;
  }
}

function drawMid(ctx, w, wi) {
  const R = rng(wi * 37 + 3);
  switch (w.id) {
    case 'meadow':
      hills(ctx, 410, 70, w.mid, 5, 4);
      for (let i = 0; i < 6; i++) {
        // Lollipop trees.
        const x = R() * 1024, y = 400 + R() * 30;
        ctx.fillStyle = '#8a5a3a';
        ctx.fillRect(x - 3, y - 70, 6, 70);
        ctx.fillStyle = mix(w.accent, '#ffffff', R() * 0.4);
        ellipse(ctx, x, y - 82, 26, 24);
        ctx.fill();
        ctx.fillStyle = rgba('#ffffff', 0.4);
        ellipse(ctx, x - 8, y - 92, 8, 6);
        ctx.fill();
      }
      break;
    case 'candy':
      hills(ctx, 420, 60, shade(w.mid, -0.1), 9, 6);
      for (let i = 0; i < 8; i++) {
        const x = R() * 1024;
        ctx.strokeStyle = i % 2 ? '#ffffff' : '#ff4f6a';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(x, 480);
        ctx.lineTo(x, 340);
        ctx.arc(x + 20, 340, 20, Math.PI, 0);
        ctx.stroke();
      }
      break;
    case 'clockwork':
      for (let i = 0; i < 6; i++) {
        const x = R() * 1024, y = 300 + R() * 150, r = 30 + R() * 50;
        ctx.fillStyle = rgba(shade(w.mid, -0.1), 0.95);
        ctx.beginPath();
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * TAU;
          const rr = k % 2 ? r : r * 1.15;
          ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.fill();
        ctx.fillStyle = w.far;
        ellipse(ctx, x, y, r * 0.35, r * 0.35);
        ctx.fill();
      }
      break;
    case 'moonwood':
      for (let i = 0; i < 9; i++) {
        const x = R() * 1024;
        ctx.fillStyle = w.mid;
        ctx.fillRect(x - 10, 200, 20, 280);
        ellipse(ctx, x, 200, 60, 70);
        ctx.fill();
        // Glowing mushrooms.
        ctx.fillStyle = rgba('#8affea', 0.8);
        ellipse(ctx, x + 18, 470, 10, 6);
        ctx.fill();
      }
      break;
    case 'lagoon':
      hills(ctx, 430, 50, w.mid, 4, 7);
      for (let i = 0; i < 10; i++) {
        const x = R() * 1024;
        ctx.strokeStyle = rgba('#3ae0a8', 0.8);
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x, 480);
        ctx.quadraticCurveTo(x + 20, 420, x - 5, 360 + R() * 40);
        ctx.stroke();
      }
      break;
    case 'clouds':
      for (let i = 0; i < 6; i++) {
        const x = R() * 1024, y = 400 + R() * 40;
        ctx.fillStyle = w.mid;
        for (let k = 0; k < 4; k++) {
          ellipse(ctx, x + k * 40, y - Math.sin(k + 1) * 20, 50, 34);
          ctx.fill();
        }
      }
      break;
    case 'lava':
      hills(ctx, 420, 80, w.mid, 12, 8);
      ctx.fillStyle = rgba('#ff7a2a', 0.5);
      for (let i = 0; i < 6; i++) ctx.fillRect(R() * 1024, 420 + R() * 40, 30 + R() * 60, 3);
      break;
    case 'nightmare':
      for (let i = 0; i < 7; i++) {
        const x = R() * 1024;
        ctx.strokeStyle = w.mid;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(x, 480);
        ctx.bezierCurveTo(x - 40, 400, x + 40, 340, x - 10, 280);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x - 6, 360);
        ctx.lineTo(x - 40, 330);
        ctx.moveTo(x + 4, 320);
        ctx.lineTo(x + 34, 300);
        ctx.stroke();
      }
      break;
  }
}

/** Sky gradient plus world particles, drawn every frame in screen space. */
export function drawSky(ctx, worldIdx, W, H, t, camX, quality = 1) {
  const w = WORLDS[worldIdx];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, w.sky[0]);
  g.addColorStop(0.55, w.sky[1]);
  g.addColorStop(1, w.sky[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Stars for the night worlds.
  if (['moonwood', 'clockwork', 'nightmare', 'lava', 'candy'].includes(w.id)) {
    const R = rng(worldIdx + 99);
    for (let i = 0; i < 90 * quality; i++) {
      const x = (R() * W * 2 - camX * 0.05) % W;
      const y = R() * H * 0.6;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * (0.5 + R() * 2) + i));
      ctx.fillStyle = `rgba(255,255,255,${tw * 0.9})`;
      const s = R() < 0.1 ? 2.2 : 1.2;
      ctx.fillRect((x + W) % W, y, s * (H / 480), s * (H / 480));
    }
  }
}

/** Ambient particles in world space (petals, bubbles, embers, …). */
export function drawAmbient(ctx, worldIdx, camX, viewW, viewH, t, quality = 1) {
  const w = WORLDS[worldIdx];
  const R = rng(worldIdx * 13 + 1);
  const n = Math.round(26 * quality);
  for (let i = 0; i < n; i++) {
    const sp = 10 + R() * 30;
    const baseX = R() * viewW * 1.5;
    const ph = R() * 100;
    let x, y;
    if (w.particle === 'bubble' || w.particle === 'ember' || w.particle === 'wisp' || w.particle === 'firefly') {
      x = ((baseX - camX * 0.6 + Math.sin(t + ph) * 20) % (viewW * 1.5) + viewW * 1.5) % (viewW * 1.5);
      y = viewH - ((t * sp + ph * 40) % (viewH + 40));
    } else {
      x = ((baseX - camX * 0.6 + t * sp) % (viewW * 1.5) + viewW * 1.5) % (viewW * 1.5);
      y = ((t * sp * 0.7 + ph * 40) % (viewH + 40)) - 20;
    }
    x += camX - viewW * 0.25;
    const a = t * 2 + ph;
    switch (w.particle) {
      case 'petal':
        ctx.fillStyle = rgba(i % 2 ? '#ffb6d9' : '#ffffff', 0.8);
        ellipse(ctx, x, y, 3, 1.6, a);
        ctx.fill();
        break;
      case 'sprinkle':
        ctx.fillStyle = ['#7dffd8', '#ffd23a', '#ff6fa8', '#ffffff'][i % 4];
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.fillRect(-3, -0.8, 6, 1.6);
        ctx.restore();
        break;
      case 'gear':
        ctx.strokeStyle = rgba('#ffd36a', 0.35);
        ctx.lineWidth = 1.5;
        ellipse(ctx, x, y, 4, 4);
        ctx.stroke();
        break;
      case 'firefly': {
        const b = 0.5 + 0.5 * Math.sin(t * 3 + ph);
        ctx.fillStyle = rgba('#eaff8a', 0.25 * b);
        ellipse(ctx, x, y, 6, 6);
        ctx.fill();
        ctx.fillStyle = rgba('#ffffff', b);
        ellipse(ctx, x, y, 1.4, 1.4);
        ctx.fill();
        break;
      }
      case 'bubble':
        ctx.strokeStyle = rgba('#ffffff', 0.6);
        ctx.lineWidth = 1;
        ellipse(ctx, x, y, 2 + (i % 4), 2 + (i % 4));
        ctx.stroke();
        break;
      case 'feather':
        ctx.fillStyle = rgba('#ffffff', 0.85);
        ellipse(ctx, x, y, 4, 1.5, Math.sin(a) * 0.8);
        ctx.fill();
        break;
      case 'ember':
        ctx.fillStyle = rgba(i % 2 ? '#ffcf3a' : '#ff6a1f', 0.85);
        ellipse(ctx, x, y, 1.6, 1.6);
        ctx.fill();
        break;
      case 'wisp':
        ctx.fillStyle = rgba('#c05aff', 0.35);
        ellipse(ctx, x, y, 3.5, 3.5);
        ctx.fill();
        break;
    }
  }
}
