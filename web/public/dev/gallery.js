// Developer gallery: every character, enemy, boss and item in all poses.
import { drawSister, sisterPalette, newAnimState } from '../js/art/sisters.js';
const c = document.getElementById('c');
const ctx = c.getContext('2d');
const W = 1600, H = 1000;
c.width = W; c.height = H;
const poses = ['idle', 'walk', 'run', 'jump', 'fall', 'headbutt', 'crouch', 'throw', 'hurt', 'win', 'sleep', 'wave'];
const mods = {};
try { Object.assign(mods, await import('../js/art/enemies.js')); } catch (e) { /* not yet */ }
function frame(now) {
  const t = new URLSearchParams(location.search).has('t') ? Number(new URLSearchParams(location.search).get('t')) : now / 1000;
  ctx.fillStyle = '#2a2050'; ctx.fillRect(0, 0, W, H);
  ['lova', 'maja'].forEach((id, row) => {
    const pal = sisterPalette(id);
    poses.forEach((p, i) => {
      for (const punk of [false, true]) {
        const st = newAnimState(i);
        st.sway = p === 'run' ? 0.4 : 0;
        drawSister(ctx, 70 + i * 128, 170 + row * 330 + (punk ? 150 : 0), { pal, st, t, pose: p, phase: t * 12, facing: 1, punk, scale: 2 });
      }
    });
  });
  if (mods.drawGallery) mods.drawGallery(ctx, t, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
