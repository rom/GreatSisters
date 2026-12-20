// Film sequences: the intro (two sisters, a book of dreams, and a fall
// into the dream world), and the ending. Each shot is drawn in a 960×540
// stage scaled to the screen, with camera moves, subtitles and music.

import { TAU, clamp, ease, ellipse, rgba, starPath, roundRect, mix } from './util.js';
import { drawSister, sisterPalette, newAnimState, updateAnim } from './art/sisters.js';
import { drawItem, drawGate, drawBoss } from './art/enemies.js';
import { backgroundLayers, drawSky } from './art/world.js';
import { settings } from './settings.js';

const SW = 960, SH = 540;

function bedroom(ctx, t, morning) {
  // Wall with wallpaper stripes.
  const wall = ctx.createLinearGradient(0, 0, 0, SH);
  wall.addColorStop(0, morning ? '#ffe2c8' : '#2a2350');
  wall.addColorStop(1, morning ? '#f4b8a0' : '#171338');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, SW, SH);
  ctx.fillStyle = morning ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.04)';
  for (let x = 0; x < SW; x += 48) ctx.fillRect(x, 0, 20, 400);
  for (let x = 24; x < SW; x += 96) {
    for (let y = 30; y < 400; y += 70) {
      ctx.fillStyle = morning ? 'rgba(255,140,180,0.25)' : 'rgba(255,220,140,0.12)';
      starPath(ctx, x, y + (x % 3) * 10, 6, 2.5);
      ctx.fill();
    }
  }
  // Window with moon or sun.
  const wx = 600, wy = 70, ww = 220, wh = 190;
  const sky = ctx.createLinearGradient(0, wy, 0, wy + wh);
  sky.addColorStop(0, morning ? '#8ad0ff' : '#0a0f35');
  sky.addColorStop(1, morning ? '#ffe6b0' : '#2a3a8a');
  ctx.fillStyle = sky;
  ctx.fillRect(wx, wy, ww, wh);
  if (morning) {
    const g = ctx.createRadialGradient(wx + 160, wy + 60, 5, wx + 160, wy + 60, 80);
    g.addColorStop(0, '#fffbe0');
    g.addColorStop(0.3, '#ffe88a');
    g.addColorStop(1, 'rgba(255,230,140,0)');
    ctx.fillStyle = g;
    ctx.fillRect(wx, wy, ww, wh);
  } else {
    ctx.fillStyle = '#fffbe6';
    ellipse(ctx, wx + 150, wy + 60, 30, 30);
    ctx.fill();
    ctx.fillStyle = '#0a0f35';
    ellipse(ctx, wx + 162, wy + 52, 26, 26);
    ctx.fill();
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i))})`;
      ctx.fillRect(wx + ((i * 53) % ww), wy + ((i * 37) % wh), 2, 2);
    }
  }
  ctx.strokeStyle = morning ? '#fff4e6' : '#4a3a7a';
  ctx.lineWidth = 10;
  ctx.strokeRect(wx, wy, ww, wh);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + wh / 2);
  ctx.lineTo(wx + ww, wy + wh / 2);
  ctx.stroke();
  // Curtains.
  for (const [cx, dir] of [[wx - 20, 1], [wx + ww + 20, -1]]) {
    ctx.fillStyle = morning ? '#ff8ab0' : '#6a3a8a';
    ctx.beginPath();
    ctx.moveTo(cx - 30 * dir, 50);
    ctx.lineTo(cx + 40 * dir, 50);
    ctx.quadraticCurveTo(cx + 10 * dir + Math.sin(t) * 3, 180, cx + 30 * dir, 300);
    ctx.lineTo(cx - 30 * dir, 300);
    ctx.closePath();
    ctx.fill();
  }
  // Floor.
  const fl = ctx.createLinearGradient(0, 400, 0, SH);
  fl.addColorStop(0, morning ? '#c8885a' : '#3a2a4a');
  fl.addColorStop(1, morning ? '#8a5a3a' : '#1f1530');
  ctx.fillStyle = fl;
  ctx.fillRect(0, 400, SW, 140);
  ctx.strokeStyle = 'rgba(0,0,0,0.15)';
  ctx.lineWidth = 2;
  for (let x = -100; x < SW; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 400);
    ctx.lineTo(x - 60, SH);
    ctx.stroke();
  }
  // Rug.
  ctx.fillStyle = morning ? '#7ad8c0' : '#3a5a7a';
  ellipse(ctx, 480, 470, 260, 40);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ellipse(ctx, 480, 470, 230, 30);
  ctx.stroke();
}

function bed(ctx, x, y, color, blanket, t) {
  // Wooden bed with a carved star headboard. blanket === 'only' draws just
  // the blanket, on top of a sister lying in the bed.
  if (blanket === 'only') return drawBlanket(ctx, x, y, color, t);
  ctx.fillStyle = '#8a5a3a';
  roundRect(ctx, x - 110, y - 150, 30, 160, 10);
  ctx.fill();
  roundRect(ctx, x + 90, y - 90, 24, 100, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd36a';
  starPath(ctx, x - 95, y - 140, 12, 5);
  ctx.fill();
  ctx.fillStyle = '#6a4028';
  ctx.fillRect(x - 100, y - 30, 200, 30);
  // Mattress + pillow.
  ctx.fillStyle = '#fffaf0';
  roundRect(ctx, x - 90, y - 60, 180, 34, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, x - 88, y - 82, 60, 28, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.stroke();
  if (blanket) drawBlanket(ctx, x, y, color, t);
}

function drawBlanket(ctx, x, y, color, t) {
  {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - 40, y - 60 + Math.sin(t * 1.5) * 1.5);
    ctx.quadraticCurveTo(x + 20, y - 80 + Math.sin(t * 1.5) * 2, x + 92, y - 56);
    ctx.lineTo(x + 96, y - 20);
    ctx.lineTo(x - 44, y - 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    for (let i = 0; i < 5; i++) {
      starPath(ctx, x - 20 + i * 24, y - 44, 4, 1.6);
      ctx.fill();
    }
  }
}

function sleepingHead(ctx, x, y, pal, st, t) {
  // A sister lying in bed: draw the figure rotated, mostly under the blanket.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 2);
  drawSister(ctx, 0, 0, { pal, st, t, pose: 'sleep', expr: 'sleep', scale: 1.6, shadow: false });
  ctx.restore();
}

function lampGlow(ctx, x, y, a) {
  const g = ctx.createRadialGradient(x, y, 5, x, y, 260);
  g.addColorStop(0, `rgba(255,220,140,${0.55 * a})`);
  g.addColorStop(1, 'rgba(255,220,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 260, y - 260, 520, 520);
  ctx.fillStyle = '#ffd36a';
  ctx.beginPath();
  ctx.moveTo(x - 24, y);
  ctx.lineTo(x + 24, y);
  ctx.lineTo(x + 14, y - 30);
  ctx.lineTo(x - 14, y - 30);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6a4028';
  ctx.fillRect(x - 3, y, 6, 40);
  ctx.fillRect(x - 30, y + 40, 60, 46);
}

function book(ctx, x, y, s, t, glowA) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#6a2a6a';
  roundRect(ctx, -84, -54, 168, 108, 8);
  ctx.fill();
  for (const sx of [-1, 1]) {
    ctx.fillStyle = '#fff6e0';
    ctx.beginPath();
    ctx.moveTo(0, -48);
    ctx.quadraticCurveTo(sx * 40, -56, sx * 78, -48);
    ctx.lineTo(sx * 78, 48);
    ctx.quadraticCurveTo(sx * 40, 40, 0, 48);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,60,0.3)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(sx * 10, -30 + i * 12);
      ctx.lineTo(sx * (i % 3 === 2 ? 50 : 68), -30 + i * 12);
      ctx.stroke();
    }
  }
  ctx.restore();
  if (glowA > 0) {
    ctx.save();
    ctx.globalAlpha = glowA;
    drawItem(ctx, 'giantDiamond', x + 40 * s, y - 6 * s, t, { size: 34 * s });
    ctx.restore();
  }
}

function swirl(ctx, t, a) {
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createRadialGradient(480, 270, 10, 480, 270, 560);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.2, '#d6a8ff');
  g.addColorStop(0.6, '#5a2aa8');
  g.addColorStop(1, '#0a0420');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SW, SH);
  for (let i = 0; i < 160; i++) {
    const r = ((i * 37 + t * 140) % 600);
    const ang = i * 2.4 + t * (0.6 + (i % 5) * 0.1) + r * 0.006;
    const x = 480 + Math.cos(ang) * r, y = 270 + Math.sin(ang) * r * 0.7;
    ctx.fillStyle = rgba(['#ffffff', '#ffd36a', '#ff8ac0', '#8ae8ff'][i % 4], clamp(r / 300, 0, 1));
    starPath(ctx, x, y, 2 + r * 0.01, 0.8 + r * 0.004, 4, ang);
    ctx.fill();
  }
  ctx.restore();
}

function stageFor(kind) {
  const lova = sisterPalette('lova', settings.colors.lova);
  const maja = sisterPalette('maja', settings.colors.maja);
  const sL = newAnimState(1), sM = newAnimState(2);
  const shots = {
    intro: [
      {
        d: 6, sub: 'intro.1', draw(ctx, t) {
          bedroom(ctx, t, false);
          lampGlow(ctx, 480, 330, 1);
          bed(ctx, 250, 470, '#21b39a', false, t);
          bed(ctx, 710, 470, '#9a5ce0', false, t);
          // Sitting on the rug, reading together.
          drawSister(ctx, 400, 480, { pal: lova, st: sL, t, pose: 'idle', facing: 1, scale: 3, expr: 'smile', look: [0.8, 0.6] });
          drawSister(ctx, 560, 480, { pal: maja, st: sM, t, pose: 'idle', facing: -1, scale: 3, expr: 'grin', look: [0.8, 0.6] });
          book(ctx, 480, 420, 0.7, t, 0);
        },
        cam: [1, 1.15, 480, 330],
      },
      {
        d: 5.5, sub: 'intro.2', draw(ctx, t) {
          ctx.fillStyle = '#1f1530';
          ctx.fillRect(0, 0, SW, SH);
          lampGlow(ctx, 160, 140, 0.8);
          book(ctx, 480, 290, 2.6, t, clamp(t / 2, 0, 1));
          ctx.save();
          ctx.fillStyle = '#7a4a3a';
          ctx.font = 'italic bold 22px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.fillText('✦', 300, 230);
          ctx.restore();
        },
        cam: [1.05, 1.2, 560, 280],
      },
      {
        d: 6, sub: 'intro.3', draw(ctx, t) {
          bedroom(ctx, t, false);
          lampGlow(ctx, 480, 330, clamp(1 - t / 1.5, 0, 1));
          bed(ctx, 250, 470, '#21b39a', false, t);
          bed(ctx, 710, 470, '#9a5ce0', false, t);
          sleepingHead(ctx, 244, 412, lova, sL, t);
          sleepingHead(ctx, 704, 412, maja, sM, t);
          bed(ctx, 250, 470, '#21b39a', 'only', t);
          bed(ctx, 710, 470, '#9a5ce0', 'only', t);
          // Dream stars begin to fall from the window.
          for (let i = 0; i < 30; i++) {
            const ph = (t * 0.25 + i / 30) % 1;
            ctx.fillStyle = rgba(['#ffd36a', '#ff8ac0', '#8ae8ff'][i % 3], ph * clamp(t - 1.5, 0, 1));
            starPath(ctx, 710 - ph * 500 + Math.sin(i) * 120, 160 + ph * 320, 4, 1.6, 4, t + i);
            ctx.fill();
          }
          if (t > 4) swirl(ctx, t, (t - 4) / 2);
        },
        cam: [1.1, 1, 480, 300],
      },
      {
        d: 6, sub: 'intro.4', draw(ctx, t) {
          swirl(ctx, t + 6, 1);
          updateAnim(sL, 1 / 60, 0, 400, 1);
          ctx.save();
          ctx.translate(380, 260 + Math.sin(t * 1.4) * 20);
          ctx.rotate(Math.sin(t * 0.8) * 0.5);
          drawSister(ctx, 0, 60, { pal: lova, st: sL, t, pose: 'fall', facing: 1, scale: 2.4, expr: 'surprised', shadow: false });
          ctx.restore();
          ctx.save();
          ctx.translate(590, 230 + Math.cos(t * 1.2) * 24);
          ctx.rotate(-Math.sin(t * 0.7) * 0.6);
          drawSister(ctx, 0, 60, { pal: maja, st: sM, t, pose: 'wave', facing: -1, scale: 2.4, expr: 'grin', shadow: false });
          ctx.restore();
        },
        cam: [1.2, 0.95, 480, 270],
      },
      {
        d: 6.5, sub: 'intro.5', draw(ctx, t, H) {
          drawSky(ctx, 0, SW, SH, t, 0);
          const bg = backgroundLayers(0, SH, SH / 480);
          ctx.drawImage(bg.far, -t * 8, 0);
          ctx.drawImage(bg.mid, -t * 20, 0);
          ctx.fillStyle = '#7fd36a';
          ctx.fillRect(0, 450, SW, 90);
          ctx.fillStyle = '#b77a4f';
          ctx.fillRect(0, 470, SW, 70);
          drawGate(ctx, 820, 450, t, '#ff6fa8');
          drawItem(ctx, 'giantDiamond', 820, 120, t, { size: 40 });
          drawSister(ctx, 380, 450, { pal: lova, st: sL, t, pose: t > 3 ? 'win' : 'idle', facing: 1, scale: 2.6, expr: 'determined' });
          drawSister(ctx, 520, 450, { pal: maja, st: sM, t, pose: t > 3.3 ? 'win' : 'idle', facing: 1, scale: 2.6, expr: 'grin' });
        },
        cam: [1, 1.08, 520, 300],
      },
    ],
    ending: [
      {
        d: 7, sub: 'ending.1', draw(ctx, t) {
          ctx.fillStyle = '#0a0420';
          ctx.fillRect(0, 0, SW, SH);
          swirl(ctx, t, 0.6);
          drawItem(ctx, 'giantDiamond', 480, 220, t, { size: 120 });
          drawSister(ctx, 360, 470, { pal: lova, st: sL, t, pose: 'win', facing: 1, scale: 2.8 });
          drawSister(ctx, 600, 470, { pal: maja, st: sM, t, pose: 'win', facing: -1, scale: 2.8 });
          if (t > 5) {
            ctx.fillStyle = `rgba(255,255,255,${clamp((t - 5) / 2, 0, 1)})`;
            ctx.fillRect(0, 0, SW, SH);
          }
        },
        cam: [1, 1.15, 480, 260],
      },
      {
        d: 7, sub: 'ending.2', draw(ctx, t) {
          bedroom(ctx, t, true);
          bed(ctx, 250, 470, '#21b39a', false, t);
          bed(ctx, 710, 470, '#9a5ce0', false, t);
          const up = clamp((t - 1) / 1.5, 0, 1);
          drawSister(ctx, 330, 440, { pal: lova, st: sL, t, pose: up < 1 ? 'idle' : 'wave', facing: 1, scale: 2.2, expr: up < 1 ? 'sleep' : 'surprised' });
          drawSister(ctx, 640, 440, { pal: maja, st: sM, t, pose: up < 1 ? 'idle' : 'win', facing: -1, scale: 2.2, expr: up < 1 ? 'sleep' : 'happyClosed' });
          bed(ctx, 250, 470, '#21b39a', true, t);
          bed(ctx, 710, 470, '#9a5ce0', true, t);
          // A tiny diamond on the nightstand.
          ctx.fillStyle = '#8a5a3a';
          ctx.fillRect(445, 380, 70, 90);
          drawItem(ctx, 'bigGem', 480, 362, t, { color: '#8ae8ff' });
        },
        cam: [1.15, 1, 480, 360],
      },
      {
        d: 9, sub: 'ending.3', draw(ctx, t) {
          ctx.fillStyle = '#120828';
          ctx.fillRect(0, 0, SW, SH);
          for (let i = 0; i < 80; i++) {
            ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * Math.abs(Math.sin(t + i))})`;
            ctx.fillRect((i * 97) % SW, (i * 53) % SH, 2, 2);
          }
          drawSister(ctx, 380, 420, { pal: lova, st: sL, t, pose: 'wave', facing: 1, scale: 2.4, punk: true });
          drawSister(ctx, 580, 420, { pal: maja, st: sM, t, pose: 'wave', facing: -1, scale: 2.4, punk: true });
        },
        cam: [1, 1, 480, 270],
      },
    ],
  };
  return shots[kind];
}

export class Cutscene {
  constructor(kind, tr) {
    this.kind = kind;
    this.tr = tr;
    this.shots = stageFor(kind);
    this.i = 0;
    this.t = 0;
    this.done = false;
    this.total = 0;
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    this.total += dt;
    if (this.t >= this.shots[this.i].d) {
      this.t = 0;
      this.i++;
      if (this.i >= this.shots.length) {
        this.done = true;
        this.i = this.shots.length - 1;
      }
    }
  }

  next() {
    this.t = this.shots[this.i].d;
    this.update(0);
  }

  render(ctx, W, H) {
    const shot = this.shots[this.i];
    const t = this.t;
    const [z0, z1, fx, fy] = shot.cam || [1, 1, 480, 270];
    const u = ease(clamp(t / shot.d, 0, 1));
    const z = settings.reducedMotion ? 1 : z0 + (z1 - z0) * u;
    const s = Math.max(W / SW, H / SH) * z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(s, 0, 0, s, W / 2 - fx * s + (480 - fx) * s * (z - 1) * 0, H / 2 - fy * s);
    ctx.save();
    shot.draw(ctx, t, H);
    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // Fade between shots.
    const fade = Math.min(t / 0.5, (shot.d - t) / 0.5, 1);
    if (fade < 1) {
      ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`;
      ctx.fillRect(0, 0, W, H);
    }
    // Letterbox bars.
    const bar = H * 0.08;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
    // Subtitles.
    const text = this.tr(shot.sub);
    const fs = Math.max(16, Math.min(40, H * 0.034));
    ctx.font = `600 ${fs}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = wrap(ctx, text, W * 0.8);
    const a = clamp(Math.min(t / 0.6, (shot.d - t) / 0.4), 0, 1);
    lines.forEach((ln, i) => {
      const y = H - bar - fs * 1.4 * (lines.length - i) + fs * 0.2;
      ctx.lineWidth = fs * 0.25;
      ctx.strokeStyle = `rgba(0,0,0,${0.8 * a})`;
      ctx.strokeText(ln, W / 2, y);
      ctx.fillStyle = `rgba(255,250,235,${a})`;
      ctx.fillText(ln, W / 2, y);
    });
    ctx.font = `${Math.max(11, fs * 0.5)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.textAlign = 'right';
    ctx.fillText(this.tr('film.skip'), W - fs, bar / 2);
  }
}

function wrap(ctx, text, maxW) {
  const words = String(text).split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const tryL = cur ? cur + ' ' + w : w;
    if (ctx.measureText(tryL).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = tryL;
  }
  if (cur) lines.push(cur);
  return lines;
}

export { mix, TAU };
