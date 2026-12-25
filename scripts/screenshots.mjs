#!/usr/bin/env node
// Captures the README screenshots by driving the real game in headless
// Chromium (Playwright).
//
//   node scripts/screenshots.mjs [baseURL] [outDir]
//
// Without a baseURL it builds nothing but starts bin/greatsisters (run
// `make build` first) on a free port with an empty data directory, serving
// web/public from disk, and stops it again at the end. Output: docs/images/.
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const out = resolve(process.argv[3] || 'docs/images');
mkdirSync(out, { recursive: true });

let server = null;
let dataDir = null;
let base = process.argv[2];
if (!base) {
  const port = 8000 + Math.floor(Math.random() * 900);
  dataDir = mkdtempSync(join(tmpdir(), 'greatsisters-shots-'));
  const args = ['-addr', '127.0.0.1', '-port', String(port), '-data-dir', dataDir, '-static', 'web/public', '-log-level', 'warn'];
  if (process.getuid && process.getuid() === 0) args.push('-allow-root');
  server = spawn(resolve('bin/greatsisters'), args, { stdio: ['ignore', 'inherit', 'inherit'] });
  // Never leave the server behind, also not when a shot fails.
  process.on('exit', () => server.kill());
  process.on('uncaughtException', (e) => {
    console.error(e);
    process.exit(1);
  });
  process.on('unhandledRejection', (e) => {
    console.error(e);
    process.exit(1);
  });
  base = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(base + 'api/health')).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
}
base = base.replace(/\/?$/, '/');

const wait = (p, ms) => p.waitForTimeout(ms);
// JPEG keeps the repository small; the art survives quality 86 well.
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 86 });

// WebGL for the 3D view: software rendering (SwiftShader) works headless.
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const page = async (url, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, ...opts });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && m.text().includes('3D view unavailable'))) errors.push(`${url}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${url}: pageerror: ${e.message}`));
  await p.goto(base + url);
  return { p, ctx };
};
const take = async (name, url, fn, opts) => {
  const { p, ctx } = await page(url, opts);
  await wait(p, 1500);
  if (fn) await fn(p);
  await shot(p, name);
  await ctx.close();
  console.log('  ' + name);
};
// Let the demo pilot play for a while, in game time. Software WebGL in a
// headless browser draws few frames per second, so the shots advance the
// game directly instead of waiting in real time.
const play = (p, secs, setup) => p.evaluate(async ([secs, setup]) => {
  const { DemoPilot } = await import('/js/demo.js');
  const g = window.__gs.game;
  const pilots = g.players.map(() => new DemoPilot());
  for (let i = 0; i < secs * 60; i++) {
    for (const q of g.players) { q.lives = 9; if (setup.punk) q.punk = true; if (setup.power) q.power = setup.power; if (setup.shield) q.shield = true; }
    g.update(1 / 60, g.players.map((q, k) => pilots[k].input(g, q, 1 / 60)));
  }
  g.timeLeft = Math.max(g.timeLeft, 200);
}, [secs, setup || {}]);

// Title screen with the sisters and the language flags.
await take('title', '?lang=en', (p) => wait(p, 4000));

// The same first level in the classic 2D view, for comparison.
await take('level1-2d', '?lang=en&level=1&view=2d', async (p) => {
  await play(p, 4.2);
  await wait(p, 600);
});

// Sister / difficulty / variant setup, in Swedish.
await take('setup-sv', '?lang=sv&screen=setup&players=2');

// First level: the Dream Meadow, in 3D.
await take('level1', '?lang=en&level=1', async (p) => {
  await play(p, 4.2);
  await wait(p, 1200);
});

// Punk transformation and dream balls in the Clockwork Castle.
await take('punk', '?lang=en&level=12', async (p) => {
  await play(p, 3.5, { punk: true, power: 1 });
  await p.keyboard.press('KeyX');
  await play(p, 0.15);
  await p.keyboard.press('KeyX');
  await wait(p, 1200);
});

// Two players in the Candy Caverns.
await take('coop', '?lang=en&level=7&players=2', async (p) => {
  await play(p, 4.5);
  await wait(p, 1200);
});

// Boss: the Thorn Witch of the Moonwood.
await take('boss', '?lang=en&level=20', async (p) => {
  await p.evaluate(() => {
    const g = window.__gs.game;
    g.players[0].x = (g.L.boss.arenaX + 3) * 32;
  });
  await play(p, 5.5, { punk: true, power: 2 });
  await wait(p, 1200);
});

// The Ember Dreams with the water-drop shield.
await take('lava', '?lang=en&level=33', async (p) => {
  await play(p, 4.5, { shield: true, punk: true });
  await wait(p, 1200);
});

// Level cleared: XP, stamina and strength.
await take('cleared', '?lang=en&level=4', async (p) => {
  await play(p, 3);
  await p.evaluate(() => { const g = window.__gs.game; g.reachGate(g.players[0]); });
  await play(p, 3.2);
  await wait(p, 1500);
});

// The intro film.
await take('film', '?lang=en&film=intro', async (p) => {
  await wait(p, 1500);
  await p.keyboard.press('Enter');
  await wait(p, 3200);
});

// Online help, in Swedish.
await take('help-sv', '?lang=sv&screen=help');

// Settings: key bindings.
await take('settings', '?lang=en&screen=settings&tab=controls');

// Top 10.
await take('top10', '?lang=en', async (p) => {
  await p.evaluate(async () => {
    const rows = [
      ['Lova', 184200, 27, 'dream', 'hard', 'lova', 2900],
      ['Maja', 151750, 22, 'dream', 'normal', 'maja', 2400],
      ['Sisters', 98400, 14, 'dream', 'easy', 'both', 1500],
    ];
    for (const [name, score, level, variant, difficulty, hero, s] of rows) {
      await fetch('api/highscores', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, score, level, variant, difficulty, hero, durationMs: s * 1000, gems: level * 40 }),
      });
    }
  });
  await p.goto(base + '?lang=en&screen=highscores');
  await wait(p, 1500);
});

// Phone, portrait, with the touch controls.
await take('phone', '?lang=en&level=2', async (p) => {
  await play(p, 3.5);
  await wait(p, 1500);
}, { ...devices['iPhone 13'] });

// The attract-mode demo.
await take('demo', '?lang=en&demo', async (p) => {
  await wait(p, 1500);
  await play(p, 5);
  await wait(p, 1200);
});

// Settings: the 3D/2D view and look.
await take('settings-look', '?lang=en&screen=settings&tab=look');

// Cover for the arcade launcher catalog (960×600): the title scene without the menu.
{
  const { p, ctx } = await page('?lang=en', { viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 });
  await wait(p, 2500);
  await p.addStyleTag({ content: '.menu, .topbar, .foot { display: none !important; }' });
  await wait(p, 300);
  await p.screenshot({ path: resolve('deploy/arcadelauncher/greatsisters.jpg'), type: 'jpeg', quality: 88 });
  await ctx.close();
  console.log('  deploy/arcadelauncher/greatsisters.jpg');
}

await browser.close();
if (server) server.kill();
if (dataDir) rmSync(dataDir, { recursive: true, force: true });
if (errors.length) {
  console.error('Errors while taking screenshots:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`Screenshots written to ${out}`);
