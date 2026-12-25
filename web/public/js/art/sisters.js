// The two sisters, Lova and Maja, drawn as layered vector art.
//
// Everything is drawn from paths every frame, so the characters stay crisp
// at any size: 1.8 tiles tall in the game, full screen in the film
// sequences, on a 4K TV. A character is built from ~40 shapes: legs with
// knees and striped socks, a flaring dress with print and collar, arms with
// hands, a big expressive head with irises, highlights, lashes and blush,
// and hair with secondary motion (braids and ponytails that lag behind and
// swing). The "punk" form swaps the hair for an animated spiky crest.
//
// Coordinates: origin between the feet, y up is negative, facing right.
// The standing figure is about 58 units tall (a tile is 32 units).

import { TAU, clamp, ellipse, mix, shade, starPath, rgba } from '../util.js';

export const SISTERS = {
  lova: {
    id: 'lova',
    skin: '#ffd9bd',
    skinShade: '#f1a98a',
    hair: '#e8783a',
    hairDark: '#b4471f',
    hairLight: '#ffb36b',
    eye: '#2f9b5c',
    dress: '#21b39a',
    dressPrint: 'dots',
    collar: '#fffaf0',
    sock: '#fffaf0',
    sockStripe: '#ff8fa8',
    shoe: '#c92d4f',
    ribbon: '#ff5f8f',
    punkA: '#ff2fa0',
    punkB: '#ffc02e',
    style: 'braids',
  },
  maja: {
    id: 'maja',
    skin: '#f6cfae',
    skinShade: '#dd9f80',
    hair: '#3d3a99',
    hairDark: '#22205e',
    hairLight: '#6e6ad8',
    eye: '#b86a1c',
    dress: '#9a5ce0',
    dressPrint: 'stars',
    collar: '#fff4b8',
    sock: '#2a2f5e',
    sockStripe: '#ffd34a',
    shoe: '#1e2350',
    ribbon: '#ffd34a',
    punkA: '#1fe4ff',
    punkB: '#a8ff3e',
    style: 'bob',
  },
};

const OUTLINE = '#2b1533';

/** Make a colour set from the defaults plus the player's custom colours. */
export function sisterPalette(id, custom = {}) {
  const base = { ...SISTERS[id] };
  if (custom.dress) base.dress = custom.dress;
  if (custom.hair) {
    base.hair = custom.hair;
    base.hairDark = shade(custom.hair, -0.45);
    base.hairLight = shade(custom.hair, 0.35);
  }
  if (custom.punkA) base.punkA = custom.punkA;
  if (custom.punkB) base.punkB = custom.punkB;
  return base;
}

/** Per-character animation state (hair spring, blink timer). */
export function newAnimState(seed = 0) {
  return { sway: 0, swayV: 0, bounce: 0, blinkSeed: seed * 1.37 + 0.5, squash: 0 };
}

/**
 * Advance the secondary motion. vx/vy are the character's velocity in
 * units per second, facing ±1.
 */
export function updateAnim(st, dt, vx, vy, facing) {
  // Hair and dress lag behind the body: a damped spring pulled towards a
  // target angle that depends on the speed and on vertical motion.
  const target = clamp(-vx * facing * 0.0028 + clamp(vy, -600, 600) * 0.0009, -0.9, 0.9);
  const k = 60, d = 9;
  st.swayV += (k * (target - st.sway) - d * st.swayV) * dt;
  st.sway += st.swayV * dt;
  st.squash *= Math.pow(0.0005, dt);
}

function capsule(ctx, x1, y1, x2, y2, w, fill, outline = true) {
  ctx.lineCap = 'round';
  if (outline) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = w + 2.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.strokeStyle = fill;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** Two-segment limb from (x,y); angles are from straight down. */
function limbPoints(x, y, a1, l1, a2, l2) {
  const kx = x + Math.sin(a1) * l1, ky = y + Math.cos(a1) * l1;
  const ex = kx + Math.sin(a1 + a2) * l2, ey = ky + Math.cos(a1 + a2) * l2;
  return { kx, ky, ex, ey };
}

function drawLeg(ctx, p, x, y, a1, a2, back) {
  const L = limbPoints(x, y, a1, 8.5, a2, 8.5);
  const skin = back ? shade(p.skin, -0.12) : p.skin;
  capsule(ctx, x, y, L.kx, L.ky, 5.2, skin);
  // Sock covers the shin, with stripes.
  const sock = back ? shade(p.sock, -0.15) : p.sock;
  capsule(ctx, L.kx, L.ky, L.ex, L.ey, 5, sock);
  ctx.save();
  ctx.strokeStyle = back ? shade(p.sockStripe, -0.15) : p.sockStripe;
  ctx.lineWidth = 1.4;
  for (let i = 1; i <= 3; i++) {
    const t = 0.15 + i * 0.2;
    const sx = L.kx + (L.ex - L.kx) * t, sy = L.ky + (L.ey - L.ky) * t;
    const nx = -(L.ey - L.ky) / 8.5 * 2.4, ny = (L.ex - L.kx) / 8.5 * 2.4;
    ctx.beginPath();
    ctx.moveTo(sx - nx, sy - ny);
    ctx.lineTo(sx + nx, sy + ny);
    ctx.stroke();
  }
  ctx.restore();
  // Shoe: a rounded Mary-Jane with strap, buckle and a shine.
  const ang = (a1 + a2) * 0.6;
  ctx.save();
  ctx.translate(L.ex, L.ey);
  ctx.rotate(-ang * 0.5);
  const shoe = back ? shade(p.shoe, -0.2) : p.shoe;
  ctx.fillStyle = shoe;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-3.2, -1.6);
  ctx.quadraticCurveTo(-3.6, 2.6, 0, 2.8);
  ctx.lineTo(4.6, 2.8);
  ctx.quadraticCurveTo(7.4, 2.6, 6.6, 0);
  ctx.quadraticCurveTo(5.4, -2.2, 1.5, -2.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = shade(shoe, -0.35);
  ctx.fillRect(-3.3, 2.2, 10.2, 0.9);
  ctx.strokeStyle = shade(shoe, -0.3);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(-1.5, -2);
  ctx.lineTo(2.6, -0.6);
  ctx.stroke();
  ctx.fillStyle = '#ffe08a';
  ctx.fillRect(2.2, -1.3, 1.2, 1.2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ellipse(ctx, 4.4, -0.6, 1.3, 0.7, -0.3);
  ctx.fill();
  ctx.restore();
}

function drawArm(ctx, p, x, y, a1, a2, back, holding) {
  const L = limbPoints(x, y, a1, 7, a2, 6.5);
  const sleeve = back ? shade(p.dress, -0.22) : p.dress;
  const skin = back ? shade(p.skin, -0.12) : p.skin;
  capsule(ctx, x, y, L.kx, L.ky, 4.6, sleeve);
  capsule(ctx, L.kx, L.ky, L.ex, L.ey, 3.8, skin);
  // Puffed sleeve cap.
  ctx.fillStyle = sleeve;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1;
  ellipse(ctx, x + Math.sin(a1) * 2, y + 1.6, 3.6, 3.1);
  ctx.fill();
  ctx.stroke();
  // Hand.
  ctx.fillStyle = skin;
  ellipse(ctx, L.ex, L.ey, 2.5, 2.5);
  ctx.fill();
  ctx.stroke();
  if (holding) {
    ctx.fillStyle = '#fff6c0';
    ellipse(ctx, L.ex + 1, L.ey - 1, 3, 3);
    ctx.fill();
  }
  return L;
}

function drawDress(ctx, p, t, sway, flare, punk) {
  const hemY = -11;
  const topY = -28.5;
  const sw = sway * 4;
  const hw = 10.5 + flare;
  ctx.save();
  // Body shape: bodice, waist, flared skirt with a scalloped hem that
  // ripples with the sway.
  ctx.beginPath();
  ctx.moveTo(-5.5, topY);
  ctx.quadraticCurveTo(-7.2, -22, -6, -19);
  ctx.quadraticCurveTo(-hw + sw * 0.5, -14, -hw + sw, hemY);
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const x = -hw + sw + ((2 * hw) * i) / n;
    const y = hemY + (i % 2 ? 1.6 : 0) + Math.sin(t * 9 + i) * 0.35 * Math.abs(flare);
    ctx.lineTo(x, y);
  }
  ctx.quadraticCurveTo(hw * 0.75 + sw * 0.5, -14, 6, -19);
  ctx.quadraticCurveTo(7.2, -22, 5.5, topY);
  ctx.quadraticCurveTo(0, topY - 2, -5.5, topY);
  ctx.closePath();
  const g = ctx.createLinearGradient(-hw, topY, hw, hemY);
  g.addColorStop(0, shade(p.dress, 0.22));
  g.addColorStop(0.55, p.dress);
  g.addColorStop(1, shade(p.dress, -0.3));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
  ctx.clip();
  // Print.
  if (p.dressPrint === 'dots') {
    ctx.fillStyle = rgba('#ffffff', 0.85);
    for (let yy = -26; yy < -9; yy += 4.5) {
      for (let xx = -12; xx < 13; xx += 4.5) {
        const ox = ((yy / 4.5) | 0) % 2 ? 2.25 : 0;
        ellipse(ctx, xx + ox + sw * ((yy + 26) / 17), yy, 0.95, 0.95);
        ctx.fill();
      }
    }
  } else {
    ctx.fillStyle = rgba(p.ribbon, 0.95);
    for (let yy = -25; yy < -9; yy += 6) {
      for (let xx = -12; xx < 13; xx += 6) {
        const ox = ((yy / 6) | 0) % 2 ? 3 : 0;
        starPath(ctx, xx + ox + sw * ((yy + 26) / 17), yy, 1.5, 0.65);
        ctx.fill();
      }
    }
  }
  // Fold shading.
  ctx.strokeStyle = rgba(shade(p.dress, -0.5), 0.35);
  ctx.lineWidth = 1;
  for (const fx of [-5, 0, 5]) {
    ctx.beginPath();
    ctx.moveTo(fx * 0.4, -18);
    ctx.quadraticCurveTo(fx * 0.8 + sw * 0.5, -14, fx * 1.2 + sw, hemY + 1);
    ctx.stroke();
  }
  ctx.restore();
  // Collar (Peter Pan) and waist ribbon.
  ctx.fillStyle = p.collar;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, topY - 0.6);
    ctx.quadraticCurveTo(s * 6.5, topY - 1, s * 5.2, topY + 3.2);
    ctx.quadraticCurveTo(s * 2, topY + 3.4, 0, topY + 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = punk ? '#1d1d2b' : p.ribbon;
  ctx.fillRect(-6.4, -19.6, 12.8, 2.2);
  ctx.strokeRect(-6.4, -19.6, 12.8, 2.2);
  if (punk) {
    // Studded belt.
    ctx.fillStyle = '#e6e9f5';
    for (let i = -5; i <= 5; i += 2.5) {
      ellipse(ctx, i, -18.5, 0.6, 0.6);
      ctx.fill();
    }
  } else {
    // Bow at the back of the waist.
    ctx.fillStyle = p.ribbon;
    ctx.beginPath();
    ctx.moveTo(-6, -18.5);
    ctx.lineTo(-10, -21 + sway * 2);
    ctx.lineTo(-10.5, -16.5 + sway * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

export function eyeOpen(st, t, expr) {
  if (expr === 'sleep' || expr === 'happyClosed') return 0;
  const period = 3.3 + (st.blinkSeed % 1.5);
  const ph = (t + st.blinkSeed) % period;
  if (ph < 0.12) return Math.abs(ph - 0.06) / 0.06;
  return 1;
}

function drawFace(ctx, p, st, t, expr, lookX, lookY) {
  // Head: a soft rounded shape with a gradient for volume.
  const hx = 0, hy = -40;
  const g = ctx.createRadialGradient(hx - 3, hy - 4, 2, hx, hy, 13);
  g.addColorStop(0, shade(p.skin, 0.25));
  g.addColorStop(0.7, p.skin);
  g.addColorStop(1, p.skinShade);
  ctx.fillStyle = g;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(hx - 11, hy - 2);
  ctx.bezierCurveTo(hx - 12, hy - 15, hx + 12, hy - 15, hx + 11.5, hy - 2);
  ctx.bezierCurveTo(hx + 11.5, hy + 7, hx + 5, hy + 11, hx + 1, hy + 11);
  ctx.bezierCurveTo(hx - 5, hy + 11, hx - 11, hy + 7, hx - 11, hy - 2);
  ctx.fill();
  ctx.stroke();
  // Ear (the visible one, at the back side of a 3/4 view).
  ctx.fillStyle = p.skin;
  ellipse(ctx, hx - 9.6, hy + 1, 2.4, 3.2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = p.skinShade;
  ellipse(ctx, hx - 9.6, hy + 1.2, 1, 1.8);
  ctx.fill();

  // Blush.
  ctx.fillStyle = 'rgba(255,110,130,0.35)';
  ellipse(ctx, hx + 7.5, hy + 4.5, 2.6, 1.5);
  ctx.fill();
  ellipse(ctx, hx - 3.5, hy + 4.8, 2.4, 1.4);
  ctx.fill();
  // Freckles for Lova.
  if (p.id === 'lova') {
    ctx.fillStyle = 'rgba(190,100,60,0.55)';
    for (const [fx, fy] of [[6, 3], [7.8, 2.4], [9, 3.6], [-3, 3.2], [-4.6, 2.6]]) {
      ellipse(ctx, hx + fx, hy + fy, 0.45, 0.45);
      ctx.fill();
    }
  }

  // Eyes: 3/4 view, the near eye larger.
  const open = eyeOpen(st, t, expr);
  const eyes = [
    { x: hx + 5.6, y: hy + 0.5, rx: 3.1, ry: 4.1 },
    { x: hx - 2.4, y: hy + 0.6, rx: 2.6, ry: 3.8 },
  ];
  for (const e of eyes) {
    if (open < 0.2 || expr === 'hurt') {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (expr === 'hurt') {
        ctx.moveTo(e.x - 2, e.y - 2);
        ctx.lineTo(e.x + 2, e.y);
        ctx.lineTo(e.x - 2, e.y + 2);
      } else if (expr === 'happyClosed') {
        ctx.arc(e.x, e.y + 1, e.rx, Math.PI * 1.1, Math.PI * 1.9);
      } else {
        ctx.arc(e.x, e.y - 0.5, e.rx, Math.PI * 0.15, Math.PI * 0.85);
      }
      ctx.stroke();
      continue;
    }
    const ry = e.ry * open;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.9;
    ellipse(ctx, e.x, e.y, e.rx, ry);
    ctx.fill();
    ctx.save();
    ctx.clip();
    const ix = e.x + lookX * 0.9, iy = e.y + lookY * 0.8 + 0.4;
    const ig = ctx.createRadialGradient(ix, iy - 1, 0.3, ix, iy, e.rx * 0.95);
    ig.addColorStop(0, shade(p.eye, 0.45));
    ig.addColorStop(0.6, p.eye);
    ig.addColorStop(1, shade(p.eye, -0.5));
    ctx.fillStyle = ig;
    ellipse(ctx, ix, iy, e.rx * 0.82, e.ry * 0.82);
    ctx.fill();
    ctx.fillStyle = '#1a0d1c';
    ellipse(ctx, ix, iy + 0.2, e.rx * 0.38, e.ry * 0.42);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ellipse(ctx, ix + 0.9, iy - 1.4, 0.95, 1.1);
    ctx.fill();
    ellipse(ctx, ix - 0.8, iy + 1.3, 0.45, 0.45);
    ctx.fill();
    // Upper lid shadow.
    ctx.fillStyle = 'rgba(80,30,60,0.18)';
    ctx.fillRect(e.x - e.rx, e.y - ry, e.rx * 2, ry * 0.45);
    ctx.restore();
    // Lashes and lid line.
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, e.rx + 0.2, ry + 0.2, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(e.x + e.rx * 0.8, e.y - ry * 0.6);
    ctx.lineTo(e.x + e.rx + 1.3, e.y - ry - 0.4);
    ctx.moveTo(e.x + e.rx * 0.4, e.y - ry * 0.92);
    ctx.lineTo(e.x + e.rx * 0.6 + 0.7, e.y - ry - 1.4);
    ctx.stroke();
  }
  // Eyebrows.
  ctx.strokeStyle = shade(p.hairDark, -0.1);
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  const browTilt = expr === 'determined' || expr === 'angry' ? 1 : expr === 'sad' || expr === 'worried' ? -1 : 0;
  const by = hy - 5.2 - (expr === 'open' || expr === 'surprised' ? 1.2 : 0);
  ctx.beginPath();
  ctx.moveTo(hx + 3.2, by + browTilt * 0.9);
  ctx.quadraticCurveTo(hx + 5.8, by - 1.2, hx + 8.4, by - browTilt * 0.6);
  ctx.moveTo(hx - 4.4, by - browTilt * 0.6);
  ctx.quadraticCurveTo(hx - 2.4, by - 1, hx - 0.4, by + browTilt * 0.9);
  ctx.stroke();
  // Nose.
  ctx.strokeStyle = shade(p.skinShade, -0.15);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(hx + 2.4, hy + 3.4);
  ctx.quadraticCurveTo(hx + 3.6, hy + 4.4, hx + 2.6, hy + 5);
  ctx.stroke();
  // Mouth.
  ctx.strokeStyle = OUTLINE;
  ctx.fillStyle = '#9b2544';
  ctx.lineWidth = 1;
  const mx = hx + 2.6, my = hy + 7.2;
  ctx.beginPath();
  switch (expr) {
    case 'open':
    case 'surprised':
      ellipse(ctx, mx, my + 0.3, 1.6, 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ff8ca0';
      ellipse(ctx, mx, my + 1.2, 1, 0.8);
      ctx.fill();
      break;
    case 'grin':
    case 'happyClosed':
      ctx.moveTo(mx - 2.8, my - 0.6);
      ctx.quadraticCurveTo(mx, my + 3.6, mx + 2.8, my - 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(mx - 2, my - 0.5, 4, 0.9);
      break;
    case 'hurt':
    case 'sad':
    case 'worried':
      ctx.moveTo(mx - 2, my + 1.2);
      ctx.quadraticCurveTo(mx, my - 0.8, mx + 2, my + 1.2);
      ctx.stroke();
      break;
    case 'determined':
    case 'angry':
      ctx.moveTo(mx - 2, my + 0.3);
      ctx.lineTo(mx + 2.2, my - 0.2);
      ctx.stroke();
      break;
    case 'sleep':
      ellipse(ctx, mx, my + 0.4, 0.9, 0.7);
      ctx.stroke();
      break;
    default:
      ctx.moveTo(mx - 2.2, my);
      ctx.quadraticCurveTo(mx, my + 2, mx + 2.2, my - 0.2);
      ctx.stroke();
  }
}

/** Hair drawn behind the head (braids, ponytail, back volume). */
function drawHairBack(ctx, p, t, sway, punk) {
  if (punk) return;
  const hy = -40;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.2;
  // Back volume.
  const g = ctx.createLinearGradient(0, hy - 14, 0, hy + 10);
  g.addColorStop(0, p.hairLight);
  g.addColorStop(0.45, p.hair);
  g.addColorStop(1, p.hairDark);
  ctx.fillStyle = g;
  if (p.style === 'braids') {
    ctx.beginPath();
    ctx.ellipse(-1, hy - 2, 13, 13.5, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    // Two braids hanging from behind the ears, swinging with the spring.
    for (const side of [-1, 1]) {
      let x = side < 0 ? -9 : 5, y = hy + 5;
      let ang = sway * 1.2 + side * 0.08 + Math.sin(t * 3 + side) * 0.03;
      const segs = 5;
      for (let i = 0; i < segs; i++) {
        const nx = x + Math.sin(-ang) * 4.2;
        const ny = y + Math.cos(ang) * 4.2;
        const r = 2.9 - i * 0.22;
        ctx.fillStyle = i % 2 ? p.hair : p.hairLight;
        ctx.beginPath();
        ctx.ellipse((x + nx) / 2, (y + ny) / 2, r, 2.6, -ang, 0, TAU);
        ctx.fill();
        ctx.stroke();
        x = nx;
        y = ny;
        ang += sway * 0.35;
      }
      // Hair tie and tuft.
      ctx.fillStyle = p.ribbon;
      ellipse(ctx, x, y, 2.2, 1.3, -ang);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = p.hair;
      ctx.beginPath();
      ctx.moveTo(x - 2, y);
      ctx.lineTo(x + Math.sin(-ang) * 4 - 1.2, y + 4.5);
      ctx.lineTo(x + Math.sin(-ang) * 4 + 1.6, y + 4.2);
      ctx.lineTo(x + 2, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else {
    // Bob: rounded volume down to the jaw, and a side ponytail.
    ctx.beginPath();
    ctx.moveTo(-13, hy + 8);
    ctx.bezierCurveTo(-16, hy - 18, 15, hy - 20, 13.5, hy + 6);
    ctx.quadraticCurveTo(6, hy + 10, -13, hy + 8);
    ctx.fill();
    ctx.stroke();
    let x = -11, y = hy - 6;
    let ang = -1.1 + sway * 1.4 + Math.sin(t * 2.5) * 0.05;
    ctx.fillStyle = p.hair;
    ctx.beginPath();
    ctx.moveTo(x, y - 2.5);
    const pts = [];
    for (let i = 0; i < 4; i++) {
      x += Math.sin(-ang) * 4.5 - 0.6;
      y += Math.cos(ang) * 4.5;
      pts.push([x, y]);
      ang += 0.32 + sway * 0.25;
    }
    for (const [px, py] of pts) ctx.lineTo(px - 1.6, py);
    ctx.lineTo(pts[3][0] + 0.6, pts[3][1] + 2.4);
    for (let i = 3; i >= 0; i--) ctx.lineTo(pts[i][0] + 2.4, pts[i][1] - 0.6);
    ctx.lineTo(-11, hy - 3.5 + 2.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.ribbon;
    ellipse(ctx, -11.2, hy - 5.5, 2, 2.6, 0.4);
    ctx.fill();
    ctx.stroke();
  }
}

/** Fringe and top of the hair, drawn over the forehead. */
function drawHairFront(ctx, p, t, sway, punk, punkFx) {
  const hy = -40;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.2;
  if (punk) {
    // The punk crest: shaved sides with stripes, a tall gradient mohawk of
    // spikes that flicker like flames, and a few sparks.
    ctx.fillStyle = shade(p.hairDark, -0.2);
    ctx.beginPath();
    ctx.ellipse(-1, hy - 5, 11.8, 9.2, 0, Math.PI, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = rgba(p.punkA, 0.7);
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-9 + i * 1.3, hy - 2 - i * 2.4);
      ctx.lineTo(-5 + i * 1.3, hy - 5 - i * 2.4);
      ctx.stroke();
    }
    const spikes = 7;
    const g = ctx.createLinearGradient(0, hy - 30, 0, hy - 8);
    g.addColorStop(0, p.punkB);
    g.addColorStop(1, p.punkA);
    ctx.fillStyle = g;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-10, hy - 7);
    for (let i = 0; i < spikes; i++) {
      const u = (i + 0.5) / spikes;
      const a = -Math.PI + u * Math.PI;
      const len = 13 + Math.sin(u * Math.PI) * 9 + Math.sin(t * 14 + i * 1.7) * 1.4 * punkFx;
      const bx = Math.cos(a) * 9, by = hy - 7 + Math.sin(a) * 6;
      const tipA = a - sway * 0.5 - 0.15;
      ctx.lineTo(bx + Math.cos(tipA) * len * 0.35 - 1.6, by + Math.sin(tipA) * len * 0.35);
      ctx.lineTo(bx + Math.cos(tipA) * len, by + Math.sin(tipA) * len);
      ctx.lineTo(bx + Math.cos(tipA) * len * 0.35 + 1.6, by + Math.sin(tipA) * len * 0.35);
    }
    ctx.lineTo(10, hy - 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Inner highlight streaks.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.9;
    for (let i = 1; i < spikes - 1; i += 2) {
      const u = (i + 0.5) / spikes;
      const a = -Math.PI + u * Math.PI - sway * 0.5 - 0.15;
      const bx = Math.cos(-Math.PI + u * Math.PI) * 8, by = hy - 9 + Math.sin(-Math.PI + u * Math.PI) * 5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a) * 9, by + Math.sin(a) * 9);
      ctx.stroke();
    }
    // Spiky fringe.
    ctx.fillStyle = p.punkA;
    ctx.strokeStyle = OUTLINE;
    ctx.beginPath();
    ctx.moveTo(-2, hy - 9);
    ctx.lineTo(4, hy - 1.5);
    ctx.lineTo(5, hy - 8);
    ctx.lineTo(10.5, hy - 2.5);
    ctx.lineTo(9.5, hy - 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Ear stud and lightning earring.
    ctx.fillStyle = '#e6ecff';
    ellipse(ctx, -9.6, hy + 4, 0.8, 0.8);
    ctx.fill();
    ctx.fillStyle = '#ffe14a';
    ctx.beginPath();
    ctx.moveTo(-9.3, hy + 4.6);
    ctx.lineTo(-10.6, hy + 7);
    ctx.lineTo(-9.4, hy + 7);
    ctx.lineTo(-10.2, hy + 9.4);
    ctx.lineTo(-8.2, hy + 6.4);
    ctx.lineTo(-9.4, hy + 6.4);
    ctx.closePath();
    ctx.fill();
    // Sparks around the crest.
    if (punkFx > 0) {
      for (let i = 0; i < 3; i++) {
        const ph = (t * 1.7 + i / 3) % 1;
        const a = -Math.PI * (0.2 + i * 0.3);
        const r = 18 + ph * 12;
        ctx.fillStyle = rgba(i % 2 ? p.punkB : '#ffffff', 1 - ph);
        starPath(ctx, Math.cos(a) * r, hy - 8 + Math.sin(a) * r, 1.6 * (1 - ph) + 0.4, 0.5, 4, t * 3);
        ctx.fill();
      }
    }
    return;
  }
  const g = ctx.createLinearGradient(0, hy - 14, 0, hy + 2);
  g.addColorStop(0, p.hairLight);
  g.addColorStop(0.6, p.hair);
  g.addColorStop(1, p.hairDark);
  ctx.fillStyle = g;
  ctx.beginPath();
  if (p.style === 'braids') {
    // Side-swept fringe with strands.
    ctx.moveTo(-11.5, hy + 1);
    ctx.bezierCurveTo(-13, hy - 16, 12, hy - 17, 12.2, hy - 1);
    ctx.lineTo(10.8, hy - 3);
    ctx.quadraticCurveTo(9.2, hy - 6, 7.5, hy - 4.2);
    ctx.quadraticCurveTo(6, hy - 7.5, 3.4, hy - 5.2);
    ctx.quadraticCurveTo(1.5, hy - 8, -1, hy - 5.8);
    ctx.quadraticCurveTo(-4, hy - 8, -5.5, hy - 4.5);
    ctx.quadraticCurveTo(-8, hy - 4, -8.2, hy + 1.5);
    ctx.closePath();
  } else {
    // Straight-cut bangs of the bob.
    ctx.moveTo(-12.5, hy + 5);
    ctx.bezierCurveTo(-14, hy - 17, 13.5, hy - 18, 12.8, hy + 1);
    ctx.lineTo(11, hy - 3.5);
    for (let i = 0; i < 6; i++) {
      const x = 11 - i * 3.3;
      ctx.lineTo(x - 1.6, hy - 2.6 - (i % 2) * 0.8);
      ctx.lineTo(x - 3.3, hy - 4.2);
    }
    ctx.lineTo(-9, hy + 1);
    ctx.lineTo(-10, hy + 6);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Shine band.
  ctx.strokeStyle = rgba('#ffffff', 0.5);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(-0.5, hy - 3, 9.5, Math.PI * 1.18, Math.PI * 1.55);
  ctx.stroke();
  ctx.strokeStyle = rgba(p.hairDark, 0.55);
  ctx.lineWidth = 0.7;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 3, hy - 13);
    ctx.quadraticCurveTo(i * 3.6 + 1, hy - 9, i * 3.3 + 1.2, hy - 5.5);
    ctx.stroke();
  }
  // Accessory: Lova's bow, Maja's star clip.
  if (p.style === 'braids') {
    ctx.fillStyle = p.ribbon;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1;
    const bx = 5, by = hy - 12;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + s * 5, by - 4 + sway, bx + s * 5.4, by + 1.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ellipse(ctx, bx, by, 1.4, 1.4);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = '#ffd34a';
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.9;
    starPath(ctx, 7.5, hy - 9.5, 3.4, 1.5, 5, -Math.PI / 2 + Math.sin(t * 2) * 0.1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ellipse(ctx, 6.6, hy - 10.6, 0.7, 0.7);
    ctx.fill();
  }
}

/**
 * Pose → joint angles. Returns legs [hip, knee] for front/back, arms
 * [shoulder, elbow] for front/back, body offset and dress flare.
 */
export function sisterPose(name, t, phase) {
  const s = Math.sin(phase), c = Math.cos(phase);
  switch (name) {
    case 'run':
      return {
        lf: [s * 0.85, Math.max(0, -c) * 1.1 + 0.15], lb: [-s * 0.85, Math.max(0, c) * 1.1 + 0.15],
        af: [-s * 0.9, -0.9], ab: [s * 0.9, -0.9], by: -Math.abs(c) * 1.8, lean: 0.08, flare: 1 + Math.abs(s),
      };
    case 'walk':
      return {
        lf: [s * 0.5, Math.max(0, -c) * 0.6], lb: [-s * 0.5, Math.max(0, c) * 0.6],
        af: [-s * 0.45, -0.4], ab: [s * 0.45, -0.4], by: -Math.abs(c) * 0.8, lean: 0.03, flare: 0.5,
      };
    case 'jump':
      return { lf: [0.7, 1.4], lb: [-0.25, 0.9], af: [2.35, 0.45], ab: [-1.1, -0.9], by: 0, lean: 0.05, flare: 2.5 };
    case 'fall':
      return { lf: [0.35, 0.5], lb: [-0.35, 0.6], af: [1.75, 0.5], ab: [-1.9, -0.4], by: 0, lean: -0.02, flare: 3.5 };
    case 'headbutt':
      return { lf: [0.9, 1.6], lb: [0.2, 1.4], af: [-0.35, -0.3], ab: [-0.5, -0.3], by: 0, lean: -0.05, flare: 2.5 };
    case 'crouch':
      return { lf: [1.2, -2.2], lb: [0.9, -2], af: [-0.6, -1.2], ab: [-0.4, -1.2], by: 7, lean: 0.25, flare: 3 };
    case 'throw':
      return { lf: [0.25, 0.1], lb: [-0.25, 0.1], af: [1.55 + Math.sin(t * 20) * 0.15, 0.1], ab: [-0.6, -0.6], by: 0, lean: 0.1, flare: 0.6 };
    case 'hurt':
      return { lf: [-0.4, 0.6], lb: [0.3, 0.5], af: [1.9, 0.6], ab: [-2.1, 0.4], by: -2, lean: -0.25, flare: 3 };
    case 'win':
      return { lf: [0.1, 0], lb: [-0.1, 0], af: [2.55 + Math.sin(t * 8) * 0.25, 0.35], ab: [-2.5, -0.3], by: -Math.abs(Math.sin(t * 6)) * 4, lean: 0, flare: 1.2 };
    case 'sleep':
      return { lf: [0.05, 0], lb: [-0.05, 0], af: [0.25, -1.9], ab: [-0.3, -1.7], by: 0, lean: 0.06, flare: 0 };
    case 'wave':
      return { lf: [0.05, 0], lb: [-0.05, 0], af: [2.45 + Math.sin(t * 9) * 0.3, 0.5], ab: [0.15, -0.2], by: 0, lean: 0, flare: 0.3 };
    case 'dead':
      return { lf: [-0.8, 0.4], lb: [0.8, 0.4], af: [2.2, 0], ab: [-2.2, 0], by: 0, lean: 0, flare: 4 };
    default: {
      // Idle: breathing, a slow weight shift.
      const br = Math.sin(t * 2.2);
      return { lf: [0.06, 0], lb: [-0.08, 0], af: [0.18 + br * 0.04, -0.25], ab: [-0.15 - br * 0.04, -0.3], by: br * 0.5, lean: 0, flare: 0.3 + br * 0.2 };
    }
  }
}

/**
 * Draw a sister. opts:
 *   pal: palette from sisterPalette(); st: animation state;
 *   pose: 'idle'|'walk'|'run'|'jump'|'fall'|'crouch'|'headbutt'|'throw'|'hurt'|'win'|'sleep'|'wave'|'dead'
 *   phase: run cycle phase (radians); t: time (s); facing: ±1;
 *   punk: bool; expr: facial expression; look: [x,y] -1..1;
 *   flash: 0..1 invulnerability flash; shield: water-drop bubble; scale.
 */
export function drawSister(ctx, x, y, o) {
  const p = o.pal;
  const st = o.st || newAnimState();
  const t = o.t || 0;
  const P = sisterPose(o.pose || 'idle', t, o.phase || 0);
  const scale = o.scale || 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * (o.facing || 1), scale);
  // Ground shadow.
  if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(20,0,30,0.28)';
    ellipse(ctx, 0, 0.5, 9 - Math.min(6, Math.abs(P.by)), 2.2);
    ctx.fill();
  }
  const sq = st.squash || 0;
  ctx.scale(1 + sq * 0.25, 1 - sq * 0.25);
  ctx.translate(0, P.by);
  ctx.rotate(P.lean);
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;

  drawArm(ctx, p, -4.5, -26.5, P.ab[0], P.ab[1], true);
  drawLeg(ctx, p, -3, -15, P.lb[0], P.lb[1], true);
  drawLeg(ctx, p, 3, -15, P.lf[0], P.lf[1], false);
  drawDress(ctx, p, t, st.sway, P.flare, o.punk);

  // Head group, tilted a little with the motion.
  ctx.save();
  ctx.translate(0, -29);
  ctx.rotate(-st.sway * 0.12 + (o.pose === 'headbutt' ? -0.25 : 0));
  ctx.translate(0, 29);
  // Neck.
  ctx.fillStyle = p.skinShade;
  ctx.fillRect(-2, -31, 4, 3.5);
  drawHairBack(ctx, p, t, st.sway, o.punk);
  drawFace(ctx, p, st, t, o.expr || exprFor(o.pose), (o.look && o.look[0]) || 0.4, (o.look && o.look[1]) || 0);
  drawHairFront(ctx, p, t, st.sway, o.punk, o.punkFx ?? 1);
  ctx.restore();

  drawArm(ctx, p, 4.5, -26.5, P.af[0], P.af[1], false, o.pose === 'throw');

  if (o.pose === 'sleep') {
    // Floating Z's.
    ctx.fillStyle = '#e0e6ff';
    ctx.font = 'bold 7px sans-serif';
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.5 + i / 3) % 1;
      ctx.globalAlpha = Math.sin(ph * Math.PI);
      ctx.fillText('z', 8 + ph * 10, -50 - ph * 16 - i);
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  if (o.flash) {
    // Invulnerability: a soft white rim drawn as an additive glow.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,255,255,${0.25 * o.flash})`;
    ellipse(ctx, x, y - 28 * scale, 16 * scale, 30 * scale);
    ctx.fill();
    ctx.restore();
  }
  if (o.shield) {
    ctx.save();
    const r = 34 * scale;
    const g = ctx.createRadialGradient(x - r * 0.3, y - 28 * scale - r * 0.3, r * 0.1, x, y - 28 * scale, r);
    g.addColorStop(0, 'rgba(255,255,255,0.35)');
    g.addColorStop(0.7, 'rgba(90,190,255,0.12)');
    g.addColorStop(1, 'rgba(90,190,255,0.45)');
    ctx.fillStyle = g;
    ellipse(ctx, x, y - 28 * scale, r * 0.75 + Math.sin(t * 5) * 0.8, r + Math.cos(t * 5) * 0.8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(200,240,255,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
}

export function exprFor(poseName) {
  switch (poseName) {
    case 'jump': return 'open';
    case 'headbutt': return 'determined';
    case 'hurt': case 'dead': return 'hurt';
    case 'win': return 'happyClosed';
    case 'sleep': return 'sleep';
    case 'throw': return 'determined';
    case 'run': return 'grin';
    default: return 'smile';
  }
}

/** A head-and-shoulders portrait for the HUD and menus. */
export function drawPortrait(ctx, x, y, size, pal, st, t, punk, expr = 'smile') {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, size / 2, 0, TAU);
  const g = ctx.createRadialGradient(x, y - size * 0.2, 1, x, y, size / 2);
  g.addColorStop(0, mix(pal.dress, '#ffffff', 0.6));
  g.addColorStop(1, shade(pal.dress, -0.35));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.clip();
  const sc = size / 34;
  drawSister(ctx, x - 1 * sc, y + 36 * sc, { pal, st, t, punk, expr, scale: sc, shadow: false, pose: 'idle' });
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1.5, size * 0.06);
  ctx.beginPath();
  ctx.arc(x, y, size / 2, 0, TAU);
  ctx.stroke();
  ctx.restore();
}
