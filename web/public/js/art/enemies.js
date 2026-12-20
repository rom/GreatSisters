// Dream creatures, bosses and collectible items, drawn as vector art.
// Origin of a creature is the middle of its feet (bottom centre).

import { TAU, ellipse, mix, shade, starPath, rgba, diamondPath, roundRect } from '../util.js';
import { drawSister, sisterPalette, newAnimState } from './sisters.js';

const OUT = '#2b1533';

function outlineFill(ctx, fill, lw = 1.3) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = lw;
  ctx.stroke();
}

function eye(ctx, x, y, r, look = 0.3, lid = 0, iris = '#1a0d1c', angry = 0) {
  ctx.fillStyle = '#fff';
  ellipse(ctx, x, y, r, r * 1.1);
  ctx.fill();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = iris;
  ellipse(ctx, x + look * r * 0.4, y + r * 0.1, r * 0.5, r * 0.6);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ellipse(ctx, x + look * r * 0.4 + r * 0.2, y - r * 0.2, r * 0.18, r * 0.18);
  ctx.fill();
  if (lid > 0) {
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.save();
    ellipse(ctx, x, y, r + 0.3, r * 1.1 + 0.3);
    ctx.clip();
    ctx.fillStyle = shade(iris === '#1a0d1c' ? '#7a5aa8' : iris, -0.1);
    ctx.fillRect(x - r - 1, y - r * 1.2 - 1, r * 2 + 2, r * 2.2 * lid + 1);
    ctx.restore();
    ctx.strokeStyle = OUT;
    ctx.beginPath();
    ctx.moveTo(x - r, y - r * 1.1 + r * 2.2 * lid);
    ctx.lineTo(x + r, y - r * 1.1 + r * 2.2 * lid);
    ctx.stroke();
  }
  if (angry) {
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - r * 1.1, y - r * 1.4 - angry);
    ctx.lineTo(x + r * 1.1, y - r * 0.9);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// Enemies
// ---------------------------------------------------------------------------

export const ENEMY_SIZE = {
  snoozle: [26, 22], moth: [26, 20], beetle: [28, 20], hopper: [24, 22], glim: [24, 22],
  jelly: [24, 28], imp: [22, 26], burr: [24, 22], gumdrop: [24, 24], cloudlet: [30, 20],
};

function drawSnoozle(ctx, t, s) {
  const sq = Math.sin(t * 6) * 0.08 + (s.squash || 0);
  ctx.save();
  ctx.scale(1 + sq, 1 - sq);
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.bezierCurveTo(-16, -20, 14, -24, 14, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -22, 0, 0);
  g.addColorStop(0, s.tint || '#9fe0ff');
  g.addColorStop(1, shade(s.tint || '#9fe0ff', -0.35));
  outlineFill(ctx, g);
  // Belly sheen.
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ellipse(ctx, -5, -13, 4, 2.5, -0.5);
  ctx.fill();
  // Sleepy half-closed eyes and a drool bubble.
  eye(ctx, 2, -10, 3.4, 0.6, 0.55);
  eye(ctx, 9, -10, 3, 0.6, 0.55);
  const b = (t * 0.6) % 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 0.8;
  ellipse(ctx, 13 + b * 2, -4 - b * 2, 1 + b * 2.5, 1 + b * 2.5);
  ctx.stroke();
  // Nightcap with pompom, flopping.
  ctx.beginPath();
  ctx.moveTo(-10, -15);
  ctx.quadraticCurveTo(-2, -30, 8, -18);
  const tipx = -14 + Math.sin(t * 3) * 2, tipy = -26;
  ctx.moveTo(-10, -15);
  ctx.quadraticCurveTo(-8, -28, tipx, tipy);
  ctx.quadraticCurveTo(-2, -26, 8, -18);
  ctx.closePath();
  outlineFill(ctx, '#ff6f9a', 1.1);
  ctx.fillStyle = '#fff';
  ellipse(ctx, tipx, tipy, 2.6, 2.6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffe6ee';
  ctx.beginPath();
  ctx.ellipse(-1, -16.5, 10, 2.4, -0.15, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMoth(ctx, t) {
  const flap = Math.sin(t * 22);
  ctx.translate(0, -10);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.rotate(-flap * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.bezierCurveTo(6, -16, 16, -14, 14, -3);
    ctx.bezierCurveTo(16, 4, 8, 8, 0, 2);
    const g = ctx.createRadialGradient(8, -5, 1, 8, -5, 12);
    g.addColorStop(0, '#fff6e0');
    g.addColorStop(1, '#d9b8ff');
    outlineFill(ctx, g, 1);
    ctx.fillStyle = '#a77ef2';
    ellipse(ctx, 9, -5, 2.6, 2.6);
    ctx.fill();
    ctx.fillStyle = '#ffd36a';
    ellipse(ctx, 9, -5, 1.1, 1.1);
    ctx.fill();
    ctx.restore();
  }
  // Pillow body with stitched seams.
  roundRect(ctx, -5, -6, 10, 13, 4);
  outlineFill(ctx, '#fff2f8', 1.1);
  ctx.strokeStyle = '#d7a3c8';
  ctx.setLineDash([1.2, 1.2]);
  ctx.lineWidth = 0.7;
  roundRect(ctx, -3.6, -4.6, 7.2, 10.2, 3);
  ctx.stroke();
  ctx.setLineDash([]);
  eye(ctx, -1.8, -1.5, 1.8, 0.5);
  eye(ctx, 2.2, -1.5, 1.8, 0.5);
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-1, -6);
  ctx.quadraticCurveTo(-4, -12, -6, -11);
  ctx.moveTo(1, -6);
  ctx.quadraticCurveTo(4, -12, 6, -11);
  ctx.stroke();
}

function drawBeetle(ctx, t, s) {
  const step = Math.sin(t * 14);
  // Legs.
  ctx.strokeStyle = '#3a2a1f';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    const lx = -8 + i * 8, ph = i % 2 ? step : -step;
    ctx.beginPath();
    ctx.moveTo(lx, -5);
    ctx.lineTo(lx + ph * 2 - 2, -1);
    ctx.lineTo(lx + ph * 2.5, 0);
    ctx.stroke();
  }
  // Brass shell with a clock face.
  ctx.beginPath();
  ctx.moveTo(-14, -4);
  ctx.bezierCurveTo(-14, -22, 12, -22, 13, -4);
  ctx.closePath();
  const g = ctx.createLinearGradient(-14, -20, 12, -2);
  g.addColorStop(0, '#ffe39a');
  g.addColorStop(0.5, '#d39a3a');
  g.addColorStop(1, '#8a5a1c');
  outlineFill(ctx, g);
  ctx.fillStyle = '#fff8e6';
  ellipse(ctx, -1, -10, 7, 5.5);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    ctx.beginPath();
    ctx.moveTo(-1 + Math.cos(a) * 5.6, -10 + Math.sin(a) * 4.4);
    ctx.lineTo(-1 + Math.cos(a) * 6.4, -10 + Math.sin(a) * 5);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  const a1 = t * 3, a2 = t * 0.4;
  ctx.beginPath();
  ctx.moveTo(-1, -10);
  ctx.lineTo(-1 + Math.cos(a1) * 4.6, -10 + Math.sin(a1) * 3.6);
  ctx.moveTo(-1, -10);
  ctx.lineTo(-1 + Math.cos(a2) * 3, -10 + Math.sin(a2) * 2.4);
  ctx.stroke();
  // Head and wind-up key.
  ctx.beginPath();
  ctx.arc(13, -7, 5, 0, TAU);
  outlineFill(ctx, '#5a4030', 1.1);
  eye(ctx, 15, -8, 2.2, 0.8, 0, '#1a0d1c', s.angry ? 1 : 0);
  ctx.save();
  ctx.translate(-14, -10);
  ctx.rotate(t * 6);
  ctx.fillStyle = '#c9ced9';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 0.9;
  ellipse(ctx, 0, -4, 2.6, 2);
  ctx.fill();
  ctx.stroke();
  ellipse(ctx, 0, 4, 2.6, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-0.8, -3, 1.6, 6);
  ctx.restore();
}

function drawHopper(ctx, t, s) {
  const crouch = s.air ? -0.2 : Math.max(0, Math.sin(t * 4)) * 0.25;
  ctx.save();
  ctx.scale(1 + crouch * 0.4, 1 - crouch);
  // Back legs.
  ctx.fillStyle = '#3e9b4c';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1;
  ellipse(ctx, -8, -4, 6, 4, 0.3);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-12, -1);
  ctx.bezierCurveTo(-14, -24, 12, -26, 12, -4);
  ctx.quadraticCurveTo(0, 2, -12, -1);
  const g = ctx.createLinearGradient(0, -24, 0, 0);
  g.addColorStop(0, '#9be36a');
  g.addColorStop(1, '#2f8a49');
  outlineFill(ctx, g);
  // Thorn crest.
  ctx.fillStyle = '#6a3d8a';
  for (let i = 0; i < 4; i++) {
    const x = -7 + i * 4.5;
    ctx.beginPath();
    ctx.moveTo(x - 2, -17 + Math.abs(i - 1.5));
    ctx.lineTo(x + 0.5, -25 + Math.abs(i - 1.5) * 1.5);
    ctx.lineTo(x + 2.5, -17 + Math.abs(i - 1.5));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#f7ffd8';
  ellipse(ctx, 3, -5, 7, 3.4);
  ctx.fill();
  eye(ctx, 4, -14, 3.6, 0.7, 0.15, '#7a1f1f');
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(4, -7);
  ctx.quadraticCurveTo(8, -5, 11, -7);
  ctx.stroke();
  ctx.restore();
}

function drawGlim(ctx, t) {
  ctx.translate(0, -12);
  const flap = Math.sin(t * 16);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.rotate(flap * 0.4 - 0.2);
    ctx.beginPath();
    ctx.moveTo(6, -2);
    ctx.lineTo(18, -10);
    ctx.lineTo(16, -3);
    ctx.lineTo(21, -2);
    ctx.lineTo(15, 2);
    ctx.lineTo(17, 6);
    ctx.lineTo(7, 3);
    ctx.closePath();
    outlineFill(ctx, '#4b2a6e', 1);
    ctx.restore();
  }
  const g = ctx.createRadialGradient(-2, -3, 1, 0, 0, 10);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#d8d0ff');
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, TAU);
  outlineFill(ctx, g);
  // Veins.
  ctx.strokeStyle = 'rgba(220,60,90,0.6)';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + 0.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 8.5, Math.sin(a) * 8.5);
    ctx.quadraticCurveTo(Math.cos(a + 0.3) * 6, Math.sin(a + 0.3) * 6, Math.cos(a) * 4.5, Math.sin(a) * 4.5);
    ctx.stroke();
  }
  const lx = Math.sin(t * 1.3) * 2;
  const ig = ctx.createRadialGradient(lx + 2, 0, 0.5, lx + 2, 0, 5);
  ig.addColorStop(0, '#ffd25a');
  ig.addColorStop(1, '#e0458a');
  ctx.fillStyle = ig;
  ellipse(ctx, lx + 2, 0, 4.6, 4.6);
  ctx.fill();
  ctx.fillStyle = '#16061f';
  ellipse(ctx, lx + 2.4, 0, 1.4, 3.2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ellipse(ctx, lx + 3.6, -1.8, 1, 1);
  ctx.fill();
}

function drawJelly(ctx, t) {
  const pulse = Math.sin(t * 4);
  ctx.translate(0, -16);
  ctx.strokeStyle = rgba('#ff9ae0', 0.8);
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 5; i++) {
    const x = -8 + i * 4;
    ctx.beginPath();
    ctx.moveTo(x, 2);
    for (let k = 1; k <= 4; k++) ctx.lineTo(x + Math.sin(t * 5 + i + k) * 1.8, 2 + k * 3.4 - pulse);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-12 - pulse, 3);
  ctx.bezierCurveTo(-13 - pulse, -16, 13 + pulse, -16, 12 + pulse, 3);
  for (let i = 0; i < 6; i++) ctx.quadraticCurveTo(10 - i * 4.4, 6, 8 - i * 4.4, 3);
  ctx.closePath();
  const g = ctx.createRadialGradient(-3, -8, 1, 0, -3, 15);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.5, 'rgba(255,140,220,0.85)');
  g.addColorStop(1, 'rgba(170,70,220,0.9)');
  outlineFill(ctx, g, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ellipse(ctx, -4, -7, 3, 1.6, -0.4);
  ctx.fill();
  eye(ctx, -3, -3, 2.2, 0.2);
  eye(ctx, 3.5, -3, 2.2, 0.2);
}

function drawImp(ctx, t, s) {
  const bob = Math.sin(t * 10) * 1;
  // Flame hair.
  for (let i = 0; i < 5; i++) {
    const x = -6 + i * 3;
    const h = 8 + Math.sin(t * 18 + i * 2) * 3 + (i === 2 ? 4 : 0);
    ctx.beginPath();
    ctx.moveTo(x - 3, -18 + bob);
    ctx.quadraticCurveTo(x, -18 - h + bob, x + 3, -18 + bob);
    ctx.fillStyle = i % 2 ? '#ffd23a' : '#ff6a1f';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.bezierCurveTo(-12, -24 + bob, 12, -24 + bob, 9, 0);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -22, 0, 0);
  g.addColorStop(0, '#ff9a3c');
  g.addColorStop(1, '#c22a1f');
  outlineFill(ctx, g);
  ctx.fillStyle = '#ffe7a0';
  ellipse(ctx, 1, -6 + bob, 4.5, 3.4);
  ctx.fill();
  eye(ctx, -1, -13 + bob, 2.4, 0.8, 0, '#1a0d1c', 1);
  eye(ctx, 5, -13 + bob, 2.2, 0.8, 0, '#1a0d1c', 1);
  ctx.fillStyle = OUT;
  ctx.beginPath();
  ctx.moveTo(0, -8 + bob);
  ctx.lineTo(6, -8 + bob);
  ctx.lineTo(3, -5.5 + bob);
  ctx.closePath();
  ctx.fill();
  if (s.frozen) return;
  // Embers.
  for (let i = 0; i < 3; i++) {
    const ph = (t * 1.5 + i / 3) % 1;
    ctx.fillStyle = rgba('#ffcf4a', 1 - ph);
    ellipse(ctx, Math.sin(i * 2.3 + t) * 7, -20 - ph * 14, 1.1, 1.1);
    ctx.fill();
  }
}

function drawBurr(ctx, t, s) {
  ctx.save();
  ctx.translate(0, -11);
  ctx.rotate((s.roll || 0));
  ctx.beginPath();
  const n = 12;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * TAU;
    const r = i % 2 ? 9 : 13;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  const g = ctx.createRadialGradient(-3, -3, 1, 0, 0, 13);
  g.addColorStop(0, '#d6b0ff');
  g.addColorStop(1, '#5e2a8a');
  outlineFill(ctx, g, 1.1);
  ctx.restore();
  eye(ctx, -2, -12, 2.6, 0.6, 0, '#1a0d1c', 1.5);
  eye(ctx, 4, -12, 2.6, 0.6, 0, '#1a0d1c', 1.5);
}

function drawGumdrop(ctx, t, s) {
  const step = Math.sin(t * 12);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1;
  ellipse(ctx, -5 + step * 2, -1.5, 3.6, 2);
  ctx.fill();
  ctx.stroke();
  ellipse(ctx, 5 - step * 2, -1.5, 3.6, 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-11, -3);
  ctx.bezierCurveTo(-11, -26, 11, -26, 11, -3);
  ctx.closePath();
  const c = s.tint || '#ff4f8b';
  const g = ctx.createLinearGradient(-10, -22, 10, -2);
  g.addColorStop(0, shade(c, 0.45));
  g.addColorStop(1, shade(c, -0.3));
  outlineFill(ctx, g);
  // Sugar crystals.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 3 + (i % 4) * 2;
    ctx.fillRect(Math.cos(a) * r - 0.5, -13 + Math.sin(a) * r * 0.8 - 0.5, 1.1, 1.1);
  }
  eye(ctx, -2, -11, 2.8, 0.7);
  eye(ctx, 4, -11, 2.6, 0.7);
  ctx.strokeStyle = OUT;
  ctx.beginPath();
  ctx.arc(1.5, -6.5, 2.2, 0.2, Math.PI - 0.2);
  ctx.stroke();
}

function drawCloudlet(ctx, t) {
  ctx.translate(0, -12);
  const g = ctx.createLinearGradient(0, -10, 0, 8);
  g.addColorStop(0, '#d8dcef');
  g.addColorStop(1, '#6a6f94');
  ctx.beginPath();
  ctx.arc(-8, 0, 7, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(-2, -6, 7, Math.PI, Math.PI * 1.9);
  ctx.arc(7, -3, 7, Math.PI * 1.3, Math.PI * 0.5);
  ctx.closePath();
  outlineFill(ctx, g);
  eye(ctx, -3, -1, 2.3, 0.4, 0.3, '#1a0d1c', 1);
  eye(ctx, 4, -1, 2.3, 0.4, 0.3, '#1a0d1c', 1);
  ctx.strokeStyle = '#ffe14a';
  ctx.lineWidth = 1.3;
  if (Math.sin(t * 7) > 0.6) {
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-2, 11);
    ctx.lineTo(1, 11);
    ctx.lineTo(-1, 16);
    ctx.stroke();
  }
}

const ENEMY_DRAW = {
  snoozle: drawSnoozle, moth: drawMoth, beetle: drawBeetle, hopper: drawHopper, glim: drawGlim,
  jelly: drawJelly, imp: drawImp, burr: drawBurr, gumdrop: drawGumdrop, cloudlet: drawCloudlet,
};

/** s: { facing, squash, frozen, dead, tint, roll, air, angry } */
export function drawEnemy(ctx, type, x, y, t, s = {}) {
  ctx.save();
  ctx.translate(x, y);
  if (s.dead) {
    ctx.rotate(Math.PI);
    ctx.translate(0, 20);
  }
  ctx.scale(s.facing || 1, 1);
  if (s.flat) ctx.scale(1.3, 0.35);
  // Shadow.
  ctx.fillStyle = 'rgba(20,0,30,0.22)';
  ellipse(ctx, 0, 0.5, 10, 2);
  ctx.fill();
  (ENEMY_DRAW[type] || drawSnoozle)(ctx, s.frozen ? 0 : t, s);
  ctx.restore();
  if (s.frozen) {
    const [w, h] = ENEMY_SIZE[type] || [24, 24];
    ctx.save();
    ctx.fillStyle = 'rgba(150,220,255,0.35)';
    ctx.strokeStyle = 'rgba(230,250,255,0.9)';
    ctx.lineWidth = 1;
    roundRect(ctx, x - w / 2 - 3, y - h - 6, w + 6, h + 6, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Bosses
// ---------------------------------------------------------------------------

export const BOSS_SIZE = {
  pillowKing: [96, 84], gummyGolem: [100, 110], clockOwl: [100, 96], thornWitch: [80, 100],
  jellyQueen: [110, 110], stormRam: [120, 90], magmaWyrm: [110, 120], nightmareKing: [120, 140],
};

function crown(ctx, x, y, w, h, gem = '#ff3d7f') {
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x - w / 2, y - h * 0.6);
  ctx.lineTo(x - w / 4, y - h * 0.25);
  ctx.lineTo(x, y - h);
  ctx.lineTo(x + w / 4, y - h * 0.25);
  ctx.lineTo(x + w / 2, y - h * 0.6);
  ctx.lineTo(x + w / 2, y);
  ctx.closePath();
  const g = ctx.createLinearGradient(x, y - h, x, y);
  g.addColorStop(0, '#fff3a0');
  g.addColorStop(1, '#d99a1e');
  outlineFill(ctx, g, 1.4);
  ctx.fillStyle = gem;
  ellipse(ctx, x, y - h * 0.32, w * 0.07, w * 0.07);
  ctx.fill();
  ctx.stroke();
}

function bossPillowKing(ctx, t, s) {
  const sq = Math.sin(t * 5) * 0.05 + (s.squash || 0);
  ctx.save();
  ctx.scale(1 + sq, 1 - sq);
  roundRect(ctx, -48, -70, 96, 70, 26);
  const g = ctx.createLinearGradient(0, -70, 0, 0);
  g.addColorStop(0, '#fff8ff');
  g.addColorStop(1, '#d7b6f0');
  outlineFill(ctx, g, 2);
  ctx.strokeStyle = '#b48ad8';
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1.2;
  roundRect(ctx, -42, -64, 84, 58, 22);
  ctx.stroke();
  ctx.setLineDash([]);
  // Corner tassels.
  for (const [cx, cy] of [[-46, -66], [46, -66], [-46, -4], [46, -4]]) {
    ctx.fillStyle = '#ffcf4a';
    ellipse(ctx, cx, cy, 4, 4);
    ctx.fill();
    ctx.strokeStyle = OUT;
    ctx.stroke();
  }
  const hurt = s.hurt > 0;
  eye(ctx, -14, -38, 9, Math.sin(t) * 0.6, hurt ? 0 : 0.35, '#5a2a8a', 3);
  eye(ctx, 14, -38, 9, Math.sin(t) * 0.6, hurt ? 0 : 0.35, '#5a2a8a', 3);
  ctx.fillStyle = '#7a2348';
  ctx.beginPath();
  ctx.ellipse(0, -18, 12, hurt ? 8 : 4, 0, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = OUT;
  ctx.stroke();
  crown(ctx, 0, -66, 46, 26);
  ctx.restore();
}

function bossGummyGolem(ctx, t, s) {
  const step = Math.sin(t * 4);
  const col = ['#ff4f8b', '#ffd23a', '#4fe08b', '#4fb8ff'];
  // Legs.
  for (const sx of [-1, 1]) {
    roundRect(ctx, sx * 22 - 12, -30 + (sx > 0 ? step : -step) * 3, 24, 30, 8);
    outlineFill(ctx, col[sx > 0 ? 2 : 3], 1.6);
  }
  // Body of stacked gummy cubes.
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const x = -36 + c * 24, y = -60 - r * 18 + Math.sin(t * 3 + c + r) * 1.5;
      roundRect(ctx, x, y, 24, 20, 6);
      const k = col[(r + c) % 4];
      const g = ctx.createLinearGradient(x, y, x + 24, y + 20);
      g.addColorStop(0, shade(k, 0.5));
      g.addColorStop(1, shade(k, -0.2));
      outlineFill(ctx, g, 1.4);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ellipse(ctx, x + 7, y + 5, 3.5, 2);
      ctx.fill();
    }
  }
  // Arms swinging lollipops.
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.translate(sx * 40, -80);
    ctx.rotate(sx * (0.4 + Math.sin(t * 3) * 0.5));
    roundRect(ctx, -7, 0, 14, 30, 6);
    outlineFill(ctx, col[sx > 0 ? 0 : 1], 1.4);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-1.2, 28, 2.4, 16);
    ctx.beginPath();
    ctx.arc(0, 50, 9, 0, TAU);
    outlineFill(ctx, '#ff7ac0', 1.2);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 50, 5, t * 4, t * 4 + Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();
  }
  // Head.
  roundRect(ctx, -22, -122, 44, 38, 12);
  outlineFill(ctx, '#ffd23a', 1.8);
  eye(ctx, -9, -105, 6, Math.sin(t) * 0.7, 0, '#1a0d1c', 2);
  eye(ctx, 9, -105, 6, Math.sin(t) * 0.7, 0, '#1a0d1c', 2);
  ctx.fillStyle = OUT;
  ctx.fillRect(-10, -94, 20, 4);
}

function bossClockOwl(ctx, t, s) {
  const flap = Math.sin(t * (s.flying ? 12 : 3));
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.translate(sx * 30, -60);
    ctx.scale(sx, 1);
    ctx.rotate(-0.3 + flap * 0.5);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 0; i < 5; i++) ctx.lineTo(20 + i * 6, -10 + i * 10);
    ctx.lineTo(10, 36);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -10, 40, 40);
    g.addColorStop(0, '#d9b170');
    g.addColorStop(1, '#6b4523');
    outlineFill(ctx, g, 1.6);
    ctx.strokeStyle = '#3c2512';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(4, i * 6);
      ctx.lineTo(18 + i * 6, -8 + i * 10);
      ctx.stroke();
    }
    ctx.restore();
  }
  ellipse(ctx, 0, -46, 36, 44);
  const g = ctx.createLinearGradient(0, -90, 0, 0);
  g.addColorStop(0, '#e8c88c');
  g.addColorStop(1, '#8a5a2c');
  outlineFill(ctx, g, 2);
  // Chest clock with gears.
  ctx.save();
  ctx.translate(0, -30);
  ctx.rotate(t);
  ctx.fillStyle = '#b8882c';
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    const r = i % 2 ? 18 : 21;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = OUT;
  ctx.stroke();
  ctx.restore();
  ellipse(ctx, 0, -30, 15, 15);
  outlineFill(ctx, '#fffaf0', 1.4);
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(Math.cos(t * 2) * 11, -30 + Math.sin(t * 2) * 11);
  ctx.moveTo(0, -30);
  ctx.lineTo(Math.cos(t * 0.3) * 7, -30 + Math.sin(t * 0.3) * 7);
  ctx.stroke();
  // Face: big monocle eyes.
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#4b2e14';
    ellipse(ctx, sx * 14, -66, 14, 14);
    ctx.fill();
    eye(ctx, sx * 14, -66, 10, Math.sin(t * 0.7) * 0.6, s.hurt > 0 ? 0.6 : 0, '#ff8a1f');
    ctx.strokeStyle = '#ffd36a';
    ctx.lineWidth = 2;
    ellipse(ctx, sx * 14, -66, 12, 12);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(-5, -56);
  ctx.lineTo(5, -56);
  ctx.lineTo(0, -46);
  ctx.closePath();
  outlineFill(ctx, '#ffb02e', 1.2);
  // Ear tufts.
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(sx * 18, -84);
    ctx.lineTo(sx * 30, -104);
    ctx.lineTo(sx * 30, -80);
    ctx.closePath();
    outlineFill(ctx, '#8a5a2c', 1.4);
  }
}

function bossThornWitch(ctx, t, s) {
  const bob = Math.sin(t * 2) * 3;
  ctx.translate(0, bob);
  // Bramble skirt.
  ctx.beginPath();
  ctx.moveTo(-26, -40);
  for (let i = 0; i <= 8; i++) ctx.lineTo(-30 + i * 7.5, -2 + (i % 2 ? -8 : 0) + Math.sin(t * 4 + i) * 2);
  ctx.lineTo(26, -40);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -40, 0, 0);
  g.addColorStop(0, '#3e7a3a');
  g.addColorStop(1, '#1d3d22');
  outlineFill(ctx, g, 1.6);
  ctx.strokeStyle = '#7a3a5a';
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(-22 + i * 14, -36);
    ctx.bezierCurveTo(-30 + i * 14, -24, -14 + i * 14, -18, -20 + i * 14, -6);
    ctx.stroke();
  }
  // Torso and arms.
  roundRect(ctx, -14, -66, 28, 30, 8);
  outlineFill(ctx, '#5a2a6e', 1.4);
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.translate(sx * 14, -60);
    ctx.rotate(sx * (0.9 + Math.sin(t * 3 + sx) * 0.4));
    roundRect(ctx, -4, 0, 8, 26, 4);
    outlineFill(ctx, '#5a2a6e', 1.2);
    ctx.fillStyle = '#b9e6a8';
    ellipse(ctx, 0, 28, 4.5, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Face.
  ellipse(ctx, 0, -78, 14, 15);
  outlineFill(ctx, '#b9e6a8', 1.6);
  eye(ctx, -5, -80, 4, 0.5, 0, '#d61f5a', 2);
  eye(ctx, 6, -80, 4, 0.5, 0, '#d61f5a', 2);
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-5, -70);
  ctx.quadraticCurveTo(0, -67 + (s.hurt > 0 ? 3 : -2), 6, -70);
  ctx.stroke();
  // Thorny hat.
  ctx.beginPath();
  ctx.moveTo(-22, -88);
  ctx.quadraticCurveTo(0, -94, 22, -88);
  ctx.lineTo(8, -96);
  ctx.quadraticCurveTo(14 + Math.sin(t * 2) * 4, -124, 26 + Math.sin(t * 2) * 6, -128);
  ctx.quadraticCurveTo(-4, -118, -8, -96);
  ctx.closePath();
  outlineFill(ctx, '#2a1d3e', 1.6);
  ctx.fillStyle = '#ff4f8b';
  ellipse(ctx, 0, -93, 4, 3);
  ctx.fill();
}

function bossJellyQueen(ctx, t, s) {
  const pulse = Math.sin(t * 3);
  ctx.strokeStyle = 'rgba(255,150,230,0.85)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const x = -42 + i * 12;
    ctx.beginPath();
    ctx.moveTo(x, -40);
    for (let k = 1; k <= 6; k++) ctx.lineTo(x + Math.sin(t * 3 + i + k * 0.8) * 5, -40 + k * 7 - pulse * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-55 - pulse * 3, -40);
  ctx.bezierCurveTo(-58, -120, 58, -120, 55 + pulse * 3, -40);
  for (let i = 0; i < 10; i++) ctx.quadraticCurveTo(50 - i * 11, -30, 44 - i * 11, -40);
  ctx.closePath();
  const g = ctx.createRadialGradient(-15, -90, 4, 0, -70, 60);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.5, 'rgba(120,200,255,0.85)');
  g.addColorStop(1, 'rgba(110,60,220,0.95)');
  outlineFill(ctx, g, 2);
  // Inner glowing organs.
  ctx.fillStyle = rgba('#ffe86a', 0.5 + 0.3 * pulse);
  ellipse(ctx, 0, -70, 16, 10);
  ctx.fill();
  eye(ctx, -16, -62, 7, Math.sin(t) * 0.5, 0.2, '#1a0d1c', 2);
  eye(ctx, 16, -62, 7, Math.sin(t) * 0.5, 0.2, '#1a0d1c', 2);
  crown(ctx, 0, -104, 34, 20, '#4fe0ff');
  if (s.charging) {
    ctx.strokeStyle = 'rgba(255,255,150,0.9)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const a = t * 9 + i;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 50, -70 + Math.sin(a) * 50);
      ctx.lineTo(Math.cos(a + 0.2) * 62, -70 + Math.sin(a + 0.2) * 62);
      ctx.stroke();
    }
  }
}

function bossStormRam(ctx, t, s) {
  // Cloud body.
  const g = ctx.createLinearGradient(0, -90, 0, -10);
  g.addColorStop(0, '#e6e9f8');
  g.addColorStop(1, '#5a5f88');
  ctx.beginPath();
  const bumps = [[-40, -40, 22], [-18, -62, 26], [12, -66, 26], [38, -46, 22], [10, -30, 26], [-22, -28, 24]];
  for (const [bx, by, r] of bumps) {
    ctx.moveTo(bx + r, by);
    ctx.arc(bx, by, r, 0, TAU);
  }
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 2;
  for (const [bx, by, r] of bumps) {
    ctx.beginPath();
    ctx.arc(bx, by, r, Math.PI * 0.9, Math.PI * 2.1);
    ctx.stroke();
  }
  // Ram head with curled horns.
  ellipse(ctx, 50, -54, 20, 17);
  outlineFill(ctx, '#3a3f66', 1.8);
  for (const sy of [0]) {
    ctx.strokeStyle = '#ffd36a';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(42, -66 + sy, 12, Math.PI * 0.2, Math.PI * 1.8);
    ctx.stroke();
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(42, -66, 15.5, Math.PI * 0.2, Math.PI * 1.8);
    ctx.arc(42, -66, 8.5, Math.PI * 1.8, Math.PI * 0.2, true);
    ctx.stroke();
  }
  eye(ctx, 58, -56, 5, 0.8, 0, '#ffe14a', 2);
  // Lightning crackle.
  if (Math.sin(t * 6) > 0.3 || s.charging) {
    ctx.strokeStyle = '#fff36a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    let x = -10, y = -10;
    ctx.moveTo(x, y);
    for (let i = 0; i < 4; i++) {
      x += Math.sin(t * 40 + i) * 8;
      y += 8;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function bossMagmaWyrm(ctx, t, s) {
  const segs = 8;
  for (let i = segs - 1; i >= 0; i--) {
    const x = Math.sin(t * 2 + i * 0.6) * 14 - i * 6;
    const y = -i * 13;
    const r = 18 - i * 0.8;
    ellipse(ctx, x, y, r, r * 0.9);
    const g = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, r);
    g.addColorStop(0, '#ffcf5a');
    g.addColorStop(0.5, '#e8481f');
    g.addColorStop(1, '#6a1408');
    outlineFill(ctx, g, 1.6);
    // Cooling crust plates.
    ctx.fillStyle = 'rgba(40,10,10,0.55)';
    ellipse(ctx, x + 4, y - 4, r * 0.4, r * 0.25, 0.4);
    ctx.fill();
  }
  // Head.
  const hx = Math.sin(t * 2 + 8 * 0.6) * 14 - 8 * 6 + 10, hy = -8 * 13 - 8;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.beginPath();
  ctx.moveTo(-20, 10);
  ctx.quadraticCurveTo(-26, -20, 4, -22);
  ctx.quadraticCurveTo(34, -18, 34, 4);
  ctx.quadraticCurveTo(14, 18, -20, 10);
  outlineFill(ctx, '#c2321a', 2);
  ctx.fillStyle = '#ffd25a';
  ctx.beginPath();
  ctx.moveTo(8, 6);
  ctx.lineTo(34, 4);
  ctx.lineTo(20, 12 + (s.charging ? 8 : 0));
  ctx.closePath();
  ctx.fill();
  eye(ctx, 8, -8, 6, 0.8, 0, '#ffe14a', 2.5);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-14 + i * 8, -16);
    ctx.lineTo(-18 + i * 8, -32 - i * 2);
    ctx.lineTo(-8 + i * 8, -18);
    ctx.closePath();
    outlineFill(ctx, '#3a0d08', 1.2);
  }
  ctx.restore();
}

function bossNightmareKing(ctx, t, s) {
  // Cloak made of shifting darkness with eyes in it.
  ctx.beginPath();
  ctx.moveTo(-30, -100);
  ctx.bezierCurveTo(-70, -60, -70 + Math.sin(t * 2) * 6, -10, -60, 0);
  for (let i = 0; i < 8; i++) ctx.lineTo(-60 + i * 15 + 7, -10 + Math.sin(t * 4 + i) * 5);
  ctx.lineTo(60, 0);
  ctx.bezierCurveTo(70 + Math.sin(t * 2) * 6, -10, 70, -60, 30, -100);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -100, 0, 0);
  g.addColorStop(0, '#2a1446');
  g.addColorStop(1, '#07020f');
  outlineFill(ctx, g, 2);
  for (let i = 0; i < 6; i++) {
    const ex = Math.sin(i * 2.1) * 40, ey = -20 - (i % 3) * 22;
    const open = Math.max(0, Math.sin(t * 1.5 + i * 1.3));
    if (open > 0.2) eye(ctx, ex, ey, 4 * open + 1, Math.sin(t + i) * 0.8, 0, '#ff2f6a');
  }
  // Masked face.
  ellipse(ctx, 0, -110, 24, 26);
  const fg = ctx.createLinearGradient(0, -136, 0, -84);
  fg.addColorStop(0, '#f2f0ff');
  fg.addColorStop(1, '#9a92c8');
  outlineFill(ctx, fg, 2);
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#12061f';
    ctx.beginPath();
    ctx.moveTo(sx * 4, -116);
    ctx.quadraticCurveTo(sx * 16, -126, sx * 18, -112);
    ctx.quadraticCurveTo(sx * 12, -106, sx * 4, -116);
    ctx.fill();
    ctx.fillStyle = s.hurt > 0 ? '#ffffff' : '#ff2f6a';
    ellipse(ctx, sx * 11, -115, 2.4, 2.4);
    ctx.fill();
  }
  ctx.strokeStyle = '#12061f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-10, -96);
  for (let i = 0; i <= 6; i++) ctx.lineTo(-10 + i * 3.4, -96 + (i % 2 ? 3 : 0));
  ctx.stroke();
  crown(ctx, 0, -132, 50, 30, '#a04fff');
  // Orbiting nightmare orbs.
  for (let i = 0; i < 3; i++) {
    const a = t * 1.8 + (i * TAU) / 3;
    const ox = Math.cos(a) * 70, oy = -70 + Math.sin(a) * 30;
    const og = ctx.createRadialGradient(ox, oy, 1, ox, oy, 9);
    og.addColorStop(0, '#ffffff');
    og.addColorStop(0.4, '#c05aff');
    og.addColorStop(1, 'rgba(80,0,140,0)');
    ctx.fillStyle = og;
    ellipse(ctx, ox, oy, 9, 9);
    ctx.fill();
  }
}

const BOSS_DRAW = {
  pillowKing: bossPillowKing, gummyGolem: bossGummyGolem, clockOwl: bossClockOwl, thornWitch: bossThornWitch,
  jellyQueen: bossJellyQueen, stormRam: bossStormRam, magmaWyrm: bossMagmaWyrm, nightmareKing: bossNightmareKing,
};

/** s: { facing, hurt (s remaining), charging, flying, dead } */
export function drawBoss(ctx, kind, x, y, t, s = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s.facing || 1, 1);
  if (s.dead) {
    ctx.globalAlpha = Math.max(0, 1 - s.dead);
    ctx.rotate(s.dead * 0.6);
  }
  ctx.fillStyle = 'rgba(20,0,30,0.25)';
  ellipse(ctx, 0, 1, 40, 6);
  ctx.fill();
  if (s.hurt > 0 && Math.floor(s.hurt * 20) % 2) ctx.filter = 'brightness(2.2)';
  (BOSS_DRAW[kind] || bossPillowKing)(ctx, t, s);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export const GEM_COLORS = ['#ff4f9a', '#4fd8ff', '#ffd23a', '#7dff6a', '#b37bff'];

function glow(ctx, x, y, r, color, a = 0.5) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, a));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ellipse(ctx, x, y, r, r);
  ctx.fill();
}

export function drawGem(ctx, x, y, t, color = '#4fd8ff', size = 12) {
  const spin = Math.cos(t * 3);
  glow(ctx, x, y, size * 1.3, color, 0.35);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(Math.max(0.15, Math.abs(spin)), 1);
  diamondPath(ctx, 0, 0, size, size * 1.05);
  const g = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  g.addColorStop(0, shade(color, 0.6));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, -0.4));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = shade(color, -0.6);
  ctx.lineWidth = 1;
  ctx.stroke();
  // Facets.
  ctx.strokeStyle = rgba('#ffffff', 0.6);
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, -size * 0.18);
  ctx.lineTo(size * 0.5, -size * 0.18);
  ctx.moveTo(-size * 0.15, -size * 0.5);
  ctx.lineTo(-size * 0.25, -size * 0.18);
  ctx.lineTo(0, size * 0.5);
  ctx.moveTo(size * 0.15, -size * 0.5);
  ctx.lineTo(size * 0.25, -size * 0.18);
  ctx.lineTo(0, size * 0.5);
  ctx.stroke();
  ctx.restore();
  // Twinkle.
  const tw = (t * 0.8 + x * 0.01) % 1;
  if (tw < 0.25) {
    ctx.fillStyle = rgba('#ffffff', 1 - tw * 4);
    starPath(ctx, x + size * 0.3, y - size * 0.35, 3, 0.8, 4);
    ctx.fill();
  }
}

export function drawItem(ctx, kind, x, y, t, opts = {}) {
  ctx.save();
  switch (kind) {
    case 'gem':
      drawGem(ctx, x, y, t, opts.color, 12);
      break;
    case 'bigGem':
      drawGem(ctx, x, y, t, opts.color || '#ff4f9a', 20);
      break;
    case 'firewheel': {
      glow(ctx, x, y, 18, '#ff7a1f', 0.55);
      ctx.translate(x, y);
      ctx.rotate(t * 8);
      for (let i = 0; i < 8; i++) {
        ctx.rotate(TAU / 8);
        ctx.beginPath();
        ctx.moveTo(4, -2);
        ctx.quadraticCurveTo(12, -6, 11, 2);
        ctx.quadraticCurveTo(8, 1, 4, 2);
        ctx.fillStyle = i % 2 ? '#ffd23a' : '#ff5a1f';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, TAU);
      outlineFill(ctx, '#fff3b0', 1.1);
      ctx.fillStyle = '#ff5a1f';
      starPath(ctx, 0, 0, 3.4, 1.4, 5, t * 3);
      ctx.fill();
      break;
    }
    case 'dreamball': {
      glow(ctx, x, y, 16, '#b37bff', 0.5);
      const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 8);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#d6a8ff');
      g.addColorStop(1, '#6a2ad8');
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, TAU);
      outlineFill(ctx, g, 1.1);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 5, t * 4, t * 4 + 2);
      ctx.stroke();
      break;
    }
    case 'homing': {
      glow(ctx, x, y, 18, '#4fd8ff', 0.5);
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 3) * 0.3);
      starPath(ctx, 0, 0, 10, 4.5);
      const g = ctx.createLinearGradient(0, -10, 0, 10);
      g.addColorStop(0, '#e0fbff');
      g.addColorStop(1, '#2aa8e0');
      outlineFill(ctx, g, 1.2);
      ctx.fillStyle = OUT;
      ellipse(ctx, -2.5, -1, 1, 1.5);
      ctx.fill();
      ellipse(ctx, 2.5, -1, 1, 1.5);
      ctx.fill();
      // Trail arcs (it "seeks").
      ctx.strokeStyle = 'rgba(160,240,255,0.7)';
      ctx.beginPath();
      ctx.arc(0, 0, 13, t * 5, t * 5 + 1.2);
      ctx.stroke();
      break;
    }
    case 'clock': {
      glow(ctx, x, y, 16, '#9fe0ff', 0.45);
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, TAU);
      outlineFill(ctx, '#ffd36a', 1.3);
      ctx.beginPath();
      ctx.arc(x, y, 6.6, 0, TAU);
      outlineFill(ctx, '#fffaf0', 0.8);
      ctx.fillStyle = '#ffd36a';
      ctx.fillRect(x - 2, y - 13, 4, 3);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(t * 4) * 5, y + Math.sin(t * 4) * 5);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - 3.5);
      ctx.stroke();
      break;
    }
    case 'lightning': {
      glow(ctx, x, y, 18, '#fff36a', 0.55);
      ctx.translate(x, y);
      ctx.beginPath();
      ctx.moveTo(2, -12);
      ctx.lineTo(-7, 1);
      ctx.lineTo(-1, 1);
      ctx.lineTo(-3, 12);
      ctx.lineTo(7, -2);
      ctx.lineTo(1, -2);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -12, 0, 12);
      g.addColorStop(0, '#fffbd0');
      g.addColorStop(1, '#ffb800');
      outlineFill(ctx, g, 1.2);
      break;
    }
    case 'waterdrop': {
      glow(ctx, x, y, 16, '#4fb8ff', 0.5);
      ctx.translate(x, y + Math.sin(t * 3) * 1.5);
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.bezierCurveTo(4, -5, 8, -1, 8, 3);
      ctx.bezierCurveTo(8, 8, 4, 10, 0, 10);
      ctx.bezierCurveTo(-4, 10, -8, 8, -8, 3);
      ctx.bezierCurveTo(-8, -1, -4, -5, 0, -11);
      const g = ctx.createRadialGradient(-2, 0, 1, 0, 2, 10);
      g.addColorStop(0, '#e6f8ff');
      g.addColorStop(1, '#1f7ae0');
      outlineFill(ctx, g, 1.2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ellipse(ctx, -3, 1, 1.6, 2.6, 0.3);
      ctx.fill();
      break;
    }
    case 'heart': {
      glow(ctx, x, y, 16, '#ff4f7a', 0.45);
      ctx.translate(x, y + Math.sin(t * 4) * 1.2);
      const s = 1 + Math.sin(t * 8) * 0.06;
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.bezierCurveTo(-12, 0, -8, -11, 0, -5);
      ctx.bezierCurveTo(8, -11, 12, 0, 0, 8);
      const g = ctx.createLinearGradient(0, -9, 0, 8);
      g.addColorStop(0, '#ff9ab0');
      g.addColorStop(1, '#e0204f');
      outlineFill(ctx, g, 1.2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ellipse(ctx, -4, -4, 2, 1.3, -0.5);
      ctx.fill();
      break;
    }
    case 'lollipop': {
      ctx.fillStyle = '#fff';
      ctx.fillRect(x - 1, y, 2, 12);
      ctx.beginPath();
      ctx.arc(x, y - 2, 7, 0, TAU);
      outlineFill(ctx, '#ff7ac0', 1);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y - 2, 4, t * 4, t * 4 + 4.4);
      ctx.stroke();
      break;
    }
    case 'moonShard': {
      glow(ctx, x, y, 20, '#e8e0ff', 0.6);
      ctx.translate(x, y + Math.sin(t * 2) * 2);
      ctx.rotate(Math.sin(t) * 0.2);
      ctx.beginPath();
      ctx.arc(0, 0, 10, Math.PI * 0.3, Math.PI * 1.7);
      ctx.arc(4, 0, 8, Math.PI * 1.55, Math.PI * 0.45, true);
      ctx.closePath();
      const g = ctx.createLinearGradient(-10, -10, 10, 10);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#b7a6ff');
      outlineFill(ctx, g, 1.2);
      ctx.fillStyle = 'rgba(160,140,230,0.6)';
      ellipse(ctx, -5, -2, 1.6, 1.6);
      ctx.fill();
      ellipse(ctx, -4, 4, 1, 1);
      ctx.fill();
      break;
    }
    case 'key': {
      glow(ctx, x, y, 22, '#ffd36a', 0.6);
      ctx.translate(x, y + Math.sin(t * 2.5) * 2);
      ctx.rotate(Math.sin(t * 1.5) * 0.2);
      ctx.beginPath();
      ctx.arc(0, -6, 7, 0, TAU);
      ctx.moveTo(4, -6);
      ctx.arc(0, -6, 3, 0, TAU, true);
      outlineFill(ctx, '#ffd36a', 1.2);
      ctx.fillStyle = '#ffd36a';
      ctx.fillRect(-1.8, 0, 3.6, 13);
      ctx.strokeRect(-1.8, 0, 3.6, 13);
      ctx.fillRect(1.8, 7, 4, 2.4);
      ctx.fillRect(1.8, 11, 3, 2.4);
      ctx.fillStyle = '#ff4f9a';
      starPath(ctx, 0, -6, 2.4, 1);
      ctx.fill();
      break;
    }
    case 'giantDiamond': {
      const s = opts.size || 60;
      glow(ctx, x, y, s * 1.6, '#bff6ff', 0.55);
      // Rays.
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * 0.3);
      for (let i = 0; i < 12; i++) {
        ctx.rotate(TAU / 12);
        ctx.fillStyle = rgba(i % 2 ? '#ffffff' : '#bff6ff', 0.18);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 2.2, -s * 0.12);
        ctx.lineTo(s * 2.2, s * 0.12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.translate(x, y + Math.sin(t * 1.5) * 3);
      diamondPath(ctx, 0, 0, s, s * 0.95);
      const g = ctx.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, '#aef4ff');
      g.addColorStop(0.7, '#6ab8ff');
      g.addColorStop(1, '#b37bff');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = '#3a5aa8';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const h = s * 0.95;
      ctx.moveTo(-s * 0.5, -h * 0.18);
      ctx.lineTo(s * 0.5, -h * 0.18);
      for (const k of [-0.3, -0.1, 0.1, 0.3]) {
        ctx.moveTo(k * s, -h * 0.5);
        ctx.lineTo(k * s * 1.4, -h * 0.18);
        ctx.lineTo(0, h * 0.5);
      }
      ctx.stroke();
      ctx.fillStyle = '#fff';
      starPath(ctx, s * 0.2, -h * 0.3, 6 + Math.sin(t * 6) * 2, 1.5, 4);
      ctx.fill();
      break;
    }
    case 'spring': {
      const c = opts.compress || 0;
      ctx.strokeStyle = '#c9ced9';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) ctx.lineTo(x + (i % 2 ? 7 : -7), y - 2 - i * (2.4 - c * 1.6));
      ctx.stroke();
      roundRect(ctx, x - 12, y - 18 + c * 10, 24, 5, 2);
      outlineFill(ctx, '#ff4f8b', 1.1);
      roundRect(ctx, x - 12, y - 3, 24, 4, 1.5);
      outlineFill(ctx, '#5a5f88', 1.1);
      break;
    }
    case 'checkpoint': {
      const on = opts.on;
      ctx.fillStyle = '#c9ced9';
      ctx.fillRect(x - 1.5, y - 52, 3, 52);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 1.5, y - 52, 3, 52);
      ctx.beginPath();
      const w = Math.sin(t * 5) * 2;
      ctx.moveTo(x + 1.5, y - 52);
      ctx.quadraticCurveTo(x + 12, y - 48 + w, x + 22, y - 46);
      ctx.quadraticCurveTo(x + 12, y - 42 - w, x + 1.5, y - 38);
      outlineFill(ctx, on ? '#ffd23a' : '#8a8fb0', 1);
      if (on) {
        ctx.fillStyle = '#fff';
        starPath(ctx, x + 10, y - 45.5, 3.4, 1.4);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y - 54, 3, 0, TAU);
      outlineFill(ctx, on ? '#ffd23a' : '#c9ced9', 1);
      break;
    }
    default:
      ctx.fillStyle = '#fff';
      ellipse(ctx, x, y, 5, 5);
      ctx.fill();
  }
  ctx.restore();
}

/** The dream gate at the end of each level: an arch with a swirling portal. */
export function drawGate(ctx, x, y, t, color = '#b37bff', locked = false) {
  ctx.save();
  ctx.translate(x, y);
  // Portal swirl.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.lineTo(-26, -60);
  ctx.arc(0, -60, 26, Math.PI, 0);
  ctx.lineTo(26, 0);
  ctx.closePath();
  ctx.clip();
  const g = ctx.createRadialGradient(0, -45, 2, 0, -45, 60);
  g.addColorStop(0, locked ? '#444' : '#ffffff');
  g.addColorStop(0.3, locked ? '#222' : mix(color, '#ffffff', 0.4));
  g.addColorStop(1, locked ? '#111' : shade(color, -0.6));
  ctx.fillStyle = g;
  ctx.fillRect(-30, -100, 60, 100);
  if (!locked) {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      const r = 6 + i * 8;
      ctx.arc(0, -45, r, t * (1.5 + i * 0.3) + i, t * (1.5 + i * 0.3) + i + 2.2);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const ph = (t * 0.5 + i / 8) % 1;
      const a = i * 2.4 + t;
      ctx.fillStyle = rgba('#ffffff', 1 - ph);
      ellipse(ctx, Math.cos(a) * 30 * (1 - ph), -45 + Math.sin(a) * 30 * (1 - ph), 1.4, 1.4);
      ctx.fill();
    }
  }
  ctx.restore();
  // Stone arch with moon keystone.
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 1.5;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      roundRect(ctx, sx * 26 - (sx > 0 ? 0 : 10), -15 - i * 15, 10, 15, 2);
      const sg = ctx.createLinearGradient(0, -60, 0, 0);
      sg.addColorStop(0, '#e6e0ff');
      sg.addColorStop(1, '#8a82c0');
      outlineFill(ctx, sg, 1.2);
    }
  }
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    ctx.save();
    ctx.translate(Math.cos(a) * 31, -60 + Math.sin(a) * 31);
    ctx.rotate(a + Math.PI / 2);
    roundRect(ctx, -6, -5, 12, 10, 2);
    outlineFill(ctx, i === 3 ? '#ffd36a' : '#c8c0f0', 1.2);
    ctx.restore();
  }
  ctx.fillStyle = color;
  starPath(ctx, 0, -91, 4, 1.8);
  ctx.fill();
  ctx.restore();
}

/** Dev gallery (web/public/dev/gallery.html). */
export function drawGallery(ctx, t, W, H) {
  const types = Object.keys(ENEMY_DRAW);
  types.forEach((k, i) => drawEnemy(ctx, k, 80 + i * 75, 750, t, { facing: 1 }));
  const items = ['gem', 'firewheel', 'dreamball', 'homing', 'clock', 'lightning', 'waterdrop', 'heart', 'lollipop', 'moonShard', 'key', 'spring', 'checkpoint'];
  items.forEach((k, i) => drawItem(ctx, k, 820 + (i % 7) * 60, 700 + Math.floor(i / 7) * 60, t, { color: GEM_COLORS[i % 5], on: true }));
  drawGate(ctx, 1290, 790, t);
  drawItem(ctx, 'giantDiamond', 1470, 720, t, { size: 70 });
  const bosses = Object.keys(BOSS_DRAW);
  bosses.forEach((k, i) => {
    ctx.save();
    ctx.translate(90 + i * 190, 990);
    ctx.scale(0.75, 0.75);
    drawBoss(ctx, k, 0, 0, t, { facing: -1 });
    ctx.restore();
  });
}

export { drawSister, sisterPalette, newAnimState };
