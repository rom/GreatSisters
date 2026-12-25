// GreatSisters front-end entry: screens (title, setup, game, pause,
// results, top 10, settings, help, films, demo) and the main loop.

import { el, clamp, formatTime, TAU } from './util.js';
import { t, setLang, onLang, flag, LANGUAGES } from './i18n.js';
import {
  settings, saveSettings, applyServerDefaults, markLangChosen, resetSettings, progress, saveProgress, resetProgress,
  DIFFICULTIES, VARIANTS, THEMES, ACTIONS, DIFF, defaultKeys, xpLevel,
} from './settings.js';
import { readPlayer, onKey, activity, padMenu, setTouch, keyName, touchActivity } from './input.js';
import { audio } from './audio.js';
import { Game, VIEW_H } from './game.js';
import { DemoPilot } from './demo.js';
import { Cutscene } from './cutscenes.js';
import { LEVEL_COUNT, worldOf, isBossLevel } from './levels.js';
import { WORLDS, backgroundLayers, drawSky, drawAmbient, TILE } from './art/world.js';
import { drawSister, sisterPalette, newAnimState, updateAnim, drawPortrait } from './art/sisters.js';
import { drawItem, drawEnemy, drawGate, drawBoss, GEM_COLORS } from './art/enemies.js';
import { getConfig, getScores, submitScore } from './net.js';
import { framed, canQuit, quitToLauncher } from './arcade.js';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const ui = document.getElementById('ui');
const touchEl = document.getElementById('touch');
let server = { version: 'dev' };

const app = {
  mode: 'title', // title | game | film | demo
  screen: null, // name of the DOM screen shown
  game: null,
  film: null,
  run: null,
  paused: false,
  pilot: null,
  titleT: 0,
  W: 0,
  H: 0,
  fps: 0,
};

// ---------------------------------------------------------------------------
// Canvas sizing: fill the window, cap the backing store at 4K.
// ---------------------------------------------------------------------------

function resize() {
  const dpr = window.devicePixelRatio || 1;
  const cw = window.innerWidth, ch = window.innerHeight;
  const cap = Math.min(dpr, 3840 / cw, 2160 / ch, settings.quality === 'low' ? 1 : 4);
  const r = Math.max(0.5, cap);
  canvas.width = Math.round(cw * r);
  canvas.height = Math.round(ch * r);
  canvas.style.width = cw + 'px';
  canvas.style.height = ch + 'px';
  app.W = canvas.width;
  app.H = canvas.height;
  app.dpr = r;
  document.documentElement.style.setProperty('--vh', ch / 100 + 'px');
  // The pause button sits under the HUD; on letterboxed (portrait) screens
  // it goes into the free band above the game when there is room.
  const g = gameRect();
  const top = g.y / r, gh = g.h / r;
  document.documentElement.style.setProperty('--pause-top', (top >= 56 ? top - 48 : top + gh * 0.124 + 6) + 'px');
  updateTouch();
}
window.addEventListener('resize', resize);

/** The rectangle the game is drawn into (letterboxed on portrait screens). */
function gameRect() {
  const W = app.W, H = app.H;
  const minAspect = 1.2;
  if (W / H >= minAspect) return { x: 0, y: 0, w: W, h: H };
  const h = Math.round(W / minAspect);
  return { x: 0, y: Math.round((H - h) * 0.28), w: W, h };
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

function show(name, ...children) {
  app.screen = name;
  ui.replaceChildren(...children);
  ui.dataset.screen = name;
  ui.hidden = !children.length;
  // Menus over a running level dim and blur the scene (and its HUD) behind them.
  ui.classList.toggle('over-game', app.mode === 'game' && name !== 'game');
  const first = ui.querySelector('[autofocus], .menu button:not([disabled])') || ui.querySelector('.panel button:not([disabled])') || ui.querySelector('button:not([disabled])');
  if (first && !('ontouchstart' in window)) first.focus({ preventScroll: true });
  updateTouch();
}

/** The language flags; `corner` puts them in the top right corner of the screen. */
function langBar(corner = false) {
  const bar = el('div', {
    class: corner ? 'langbar lang-corner' : 'langbar', role: 'radiogroup', 'aria-label': 'Language · Språk',
    onmousedown: (e) => e.preventDefault(), // keep the focus where it is
  });
  for (const L of LANGUAGES) {
    const b = el('button', {
      class: 'flagbtn', type: 'button', role: 'radio', lang: L.id, title: L.name, 'aria-label': L.name,
      'aria-checked': String(settings.lang === L.id),
      onclick: () => {
        markLangChosen();
        setLang(L.id);
        saveSettings();
        audio.sfx('select');
      },
    });
    b.append(flag(L.id));
    bar.append(b);
  }
  return bar;
}

// ---------------------------------------------------------------------------
// 3D view: three.js is loaded only when the 3D view is used.
// ---------------------------------------------------------------------------

const view3d = { r: null, loading: false, failed: false, box: '' };

function want3d() {
  return settings.view === '3d' && !view3d.failed;
}

function ensure3d() {
  if (view3d.r || view3d.loading || view3d.failed) return;
  view3d.loading = true;
  import('./three3d/renderer.js').then((mod) => {
    if (!mod.webglAvailable()) throw new Error('WebGL is not available');
    const r = new mod.Renderer3D();
    r.setQuality(settings.quality);
    r.canvas.style.display = 'none';
    canvas.before(r.canvas);
    view3d.r = r;
  }).catch((err) => {
    console.warn('3D view unavailable, using 2D:', err);
    view3d.failed = true;
  }).finally(() => {
    view3d.loading = false;
  });
}

function hide3d() {
  if (view3d.r && view3d.r.canvas.style.display !== 'none') view3d.r.canvas.style.display = 'none';
}

function toggleView() {
  settings.view = settings.view === '3d' ? '2d' : '3d';
  saveSettings();
  audio.sfx('select');
  if (want3d()) ensure3d();
  for (const b of ui.querySelectorAll('.viewbtn')) b.textContent = settings.view === '3d' ? '3D' : '2D';
  if (app.screen === 'settings') openSettings();
}

function topBar(extra = []) {
  return el('div', { class: 'topbar' },
    langBar(true),
    el('div', { class: 'topbar-right' },
      ...extra,
      el('button', { class: 'iconbtn viewbtn', title: t('view.toggle'), 'aria-label': t('view.toggle'), onclick: () => toggleView(), text: settings.view === '3d' ? '3D' : '2D' }),
      el('button', { class: 'iconbtn', title: t('menu.help'), 'aria-label': t('menu.help'), onclick: () => openHelp(), text: '?' }),
      el('button', { class: 'iconbtn', title: t('menu.settings'), 'aria-label': t('menu.settings'), onclick: () => openSettings(), text: '⚙' }),
      el('button', { class: 'iconbtn', title: t('menu.fullscreen'), 'aria-label': t('menu.fullscreen'), onclick: toggleFullscreen, text: '⛶' }),
      el('button', { class: 'iconbtn', title: t('settings.mute'), 'aria-label': t('settings.mute'), onclick: toggleMute, text: settings.muted ? '🔇' : '🔊' }),
    ));
}

let backStack = [];
function pushBack(fn) {
  backStack.push(fn);
}
function goBack() {
  const fn = backStack.pop();
  if (fn) {
    audio.sfx('back');
    fn();
  }
}

function btn(label, onclick, attrs = {}) {
  return el('button', {
    ...attrs, onclick: (e) => {
      audio.unlock();
      audio.sfx('select');
      onclick(e);
    },
  }, label);
}

// ---- title -------------------------------------------------------------------

function titleScreen() {
  app.mode = 'title';
  app.game = null;
  app.film = null;
  app.paused = false;
  backStack = [];
  audio.playSong('title', 7);
  const menu = el('nav', { class: 'menu', 'aria-label': t('app.title') });
  const run = progress.run;
  if (run && run.level > 1) menu.append(btn(t('menu.continue', { level: run.level }), () => continueRun()));
  menu.append(
    btn(t('menu.play1'), () => setupScreen(1)),
    btn(t('menu.play2'), () => setupScreen(2)),
    btn(t('menu.highscores'), () => openHighscores()),
    btn(t('menu.settings'), () => openSettings()),
    btn(t('menu.help'), () => openHelp()),
    btn(t('menu.intro'), () => playFilm('intro', titleScreen)),
    btn(t('menu.demo'), () => startDemo()),
  );
  if (canQuit(server.launcherUrl)) menu.append(btn(t('menu.quit'), () => quitToLauncher(server.launcherUrl), { class: 'quit' }));
  show('title',
    topBar(),
    el('header', { class: 'logo' },
      el('h1', {}, el('span', { class: 'l1', text: 'Great' }), el('span', { class: 'l2', text: 'Sisters' })),
      el('p', { class: 'tagline', text: t('app.tagline') })),
    menu,
    el('footer', { class: 'foot', text: t('menu.version', { v: server.version || 'dev' }) + (framed ? ' · arcade' : '') }),
  );
  app.titleT = 0;
}

// ---- setup -------------------------------------------------------------------

function setupScreen(players, keep) {
  pushBack(titleScreen);
  const choice = keep || { sister: settings.sister, difficulty: settings.difficulty, variant: settings.variant, level: 1 };
  const maxLevel = server.unlockAllLevels ? LEVEL_COUNT : Math.max(1, progress.unlocked);
  const portraitRow = el('div', { class: 'sisters' });
  const drawCards = () => {
    portraitRow.replaceChildren();
    for (const id of ['lova', 'maja']) {
      const c = el('canvas', { width: 220, height: 260, class: 'portrait', 'aria-hidden': 'true' });
      const card = el('button', {
        class: 'sistercard' + (players === 1 && choice.sister === id ? ' active' : '') + (players === 2 ? ' fixed' : ''),
        'aria-pressed': String(choice.sister === id),
        onclick: () => {
          if (players === 2) return;
          choice.sister = id;
          audio.sfx('move');
          drawCards();
        },
      }, c, el('strong', { text: t('sister.' + id) + (players === 2 ? (id === 'lova' ? ' – P1' : ' – P2') : '') }), el('small', { text: t('sister.' + id + '.desc') }));
      portraitRow.append(card);
      paintPortrait(c, id, choice.sister === id || players === 2);
    }
  };
  drawCards();
  const diffSel = selectOf(DIFFICULTIES.map((d) => [d, t('diff.' + d)]), choice.difficulty, (v) => (choice.difficulty = v));
  const varSel = selectOf(VARIANTS.map((d) => [d, t('variant.' + d)]), choice.variant, (v) => {
    choice.variant = v;
    varDesc.textContent = t('variant.' + v + '.desc');
  });
  const varDesc = el('p', { class: 'hint', text: t('variant.' + choice.variant + '.desc') });
  const levels = [];
  for (let i = 1; i <= LEVEL_COUNT; i++) {
    const locked = i > maxLevel;
    levels.push([String(i), `${worldOf(i) + 1}-${((i - 1) % 5) + 1} ${t('level.' + i)}${isBossLevel(i) ? ' ★' : ''}${locked ? ' (' + t('menu.locked') + ')' : ''}`, locked]);
  }
  const lvlSel = selectOf(levels, String(choice.level), (v) => (choice.level = Number(v)));
  app.relang = () => {
    backStack.pop();
    setupScreen(players, choice);
  };
  show('setup',
    topBar(),
    el('div', { class: 'panel wide' },
      el('h2', { text: players === 1 ? t('menu.chooseSister') : t('menu.play2') }),
      portraitRow,
      el('div', { class: 'formgrid' },
        el('label', {}, t('menu.difficulty'), diffSel),
        el('label', {}, t('menu.variant'), varSel),
        el('label', {}, t('menu.startLevel'), lvlSel),
      ),
      varDesc,
      el('div', { class: 'row' },
        btn(t('menu.back'), goBack, { class: 'secondary' }),
        btn(t('menu.start'), () => {
          settings.sister = choice.sister;
          settings.difficulty = choice.difficulty;
          settings.variant = choice.variant;
          saveSettings();
          newRun(players, choice);
        }, { class: 'primary', autofocus: true }),
      ),
    ),
  );
}

function selectOf(options, value, onchange) {
  const s = el('select', { onchange: (e) => onchange(e.target.value) });
  for (const [v, label, disabled] of options) s.append(el('option', { value: v, selected: v === value, disabled: !!disabled }, label));
  return s;
}

function paintPortrait(c, id, active) {
  const g = c.getContext('2d');
  const pal = sisterPalette(id, settings.colors[id]);
  const st = newAnimState(id === 'lova' ? 1 : 2);
  const grd = g.createLinearGradient(0, 0, 0, 260);
  grd.addColorStop(0, active ? '#ffd6ec' : '#4a3a6a');
  grd.addColorStop(1, active ? pal.dress : '#2a1f40');
  g.fillStyle = grd;
  g.fillRect(0, 0, 220, 260);
  drawSister(g, 110, 245, { pal, st, t: 1.2, pose: active ? 'wave' : 'idle', facing: id === 'lova' ? 1 : -1, scale: 3.7, expr: active ? 'grin' : 'smile' });
}

// ---- runs ----------------------------------------------------------------------

function newRun(players, choice) {
  const diff = DIFF[choice.difficulty];
  const lives = choice.variant === 'oneLife' ? 1 : diff.lives;
  const L = choice.level;
  const startStats = () => ({ xp: (L - 1) * 260, stamina: L - 1, strength: L - 1 });
  const ids = players === 2 ? ['lova', 'maja'] : [choice.sister];
  app.run = {
    level: L, difficulty: choice.difficulty, variant: choice.variant, startedAt: Date.now(), playMs: 0, continued: false,
    players: ids.map((s, i) => ({ id: 'p' + (i + 1), sister: s, lives, score: 0, gems: 0, stats: startStats(), punk: false, power: 0 })),
  };
  if (L === 1 && !progress.seenIntro) {
    progress.seenIntro = true;
    saveProgress();
    playFilm('intro', () => startLevel());
  } else startLevel();
}

function continueRun() {
  const r = JSON.parse(JSON.stringify(progress.run));
  const diff = DIFF[r.difficulty] || DIFF.normal;
  for (const p of r.players) {
    if (p.lives <= 0) {
      p.lives = r.variant === 'oneLife' ? 1 : diff.lives;
      p.score = 0;
      r.continued = true;
    }
  }
  app.run = r;
  startLevel();
}

function saveRun() {
  progress.run = JSON.parse(JSON.stringify(app.run));
  saveProgress();
}

function startLevel() {
  const run = app.run;
  app.mode = 'game';
  app.paused = false;
  backStack = [];
  saveRun();
  const g = new Game({
    level: run.level, players: run.players, difficulty: run.difficulty, variant: run.variant, t, events: gameEvent,
  });
  app.game = g;
  const w = WORLDS[worldOf(run.level)];
  audio.playSong(w.id, run.level);
  show('game', gameHud());
}

function gameHud() {
  return el('button', { class: 'pausebtn', 'aria-label': t('touch.pause'), title: t('touch.pause') + ' (P)', onclick: () => pauseGame(true), text: '❚❚' });
}

function gameEvent(name, data) {
  if (app.mode === 'demo') {
    if (name === 'clear' || name === 'gameover' || name === 'death') setTimeout(() => app.mode === 'demo' && titleScreen(), name === 'death' ? 1500 : 200);
    return;
  }
  if (name === 'clear') levelCleared(data);
  else if (name === 'gameover') gameOver(data);
}

function levelCleared(sum) {
  const run = app.run;
  run.playMs += sum.time * 1000;
  const xpGain = Math.round(100 + sum.levelScore / 40 + sum.shards * 60);
  const before = run.players.map((p) => xpLevel(p.stats.xp));
  run.players = sum.players.map((p, i) => {
    const stats = { xp: p.stats.xp + xpGain, stamina: p.stats.stamina + 1, strength: p.stats.strength + 1 };
    progress.stats[p.sister] = { ...stats };
    return { ...run.players[i], score: p.score, lives: p.lives, gems: p.gems, punk: p.punk, power: p.power, stats };
  });
  const shardKey = run.level;
  progress.shards[shardKey] = Math.max(progress.shards[shardKey] || 0, sum.shards);
  if (sum.boss && !progress.keys.includes(worldOf(run.level))) progress.keys.push(worldOf(run.level));
  const nextLevel = run.level + 1;
  progress.unlocked = Math.max(progress.unlocked, Math.min(LEVEL_COUNT, nextLevel));
  if (sum.final) {
    progress.run = null;
    saveProgress();
    audio.playSong('ending', 3);
    playFilm('ending', () => finalScreen(true));
    return;
  }
  run.level = nextLevel;
  saveRun();
  audio.playSong('title', 11);
  const stat = (k, v, plus) => el('div', { class: 'stat' }, el('span', { text: t(k) }), el('b', { text: String(v) }), plus ? el('em', { text: plus }) : null);
  const makeCards = () => run.players.map((p, i) => {
    const lv = xpLevel(p.stats.xp);
    const c = el('canvas', { width: 120, height: 120, class: 'mini', 'aria-hidden': 'true' });
    const g2 = c.getContext('2d');
    drawPortrait(g2, 60, 60, 110, sisterPalette(p.sister, settings.colors[p.sister]), newAnimState(i), 1, p.punk, 'grin');
    return el('div', { class: 'card' }, c,
      el('h3', { text: t('sister.' + p.sister) + ' · ' + t('clear.level', { lv }) + (lv > before[i] ? ' ⬆ ' + t('clear.levelUp') : '') }),
      stat('clear.xp', p.stats.xp, '+' + xpGain),
      stat('clear.stamina', p.stats.stamina, '+1'),
      stat('clear.strength', p.stats.strength, '+1'),
      stat('hs.score', p.score));
  });
  const draw = () => {
    const lines = [];
    if (sum.boss) lines.push(el('p', { class: 'keymsg', text: '🗝 ' + t('clear.key', { n: progress.keys.length }) }));
    show('clear',
      langBar(true),
      el('div', { class: 'panel' },
        el('h2', { text: t('clear.title', { level: sum.level }) }),
        ...lines,
        el('div', { class: 'stats' },
          stat('clear.score', sum.levelScore),
          stat('game.timeBonus', sum.timeBonus),
          stat('clear.gems', sum.gems),
          stat('clear.shards', `${sum.shards}/${sum.shardTotal}`)),
        el('div', { class: 'cards' }, ...makeCards()),
        el('div', { class: 'row' },
          btn(t('menu.quitToTitle'), titleScreen, { class: 'secondary' }),
          btn(t('clear.next') + ' → ' + t('level.' + run.level), () => startLevel(), { class: 'primary', autofocus: true })),
      ));
  };
  app.relang = draw;
  draw();
  audio.sfx('xp');
}

function gameOver(sum) {
  const run = app.run;
  run.playMs += sum.time * 1000;
  // Continue later from this level with fresh lives (score resets).
  run.players = run.players.map((p, i) => ({ ...p, lives: 0, score: sum.players[i].score }));
  saveRun();
  finalScreen(false, sum);
}

async function finalScreen(won) {
  const run = app.run;
  const score = Math.max(...run.players.map((p) => p.score));
  const total = run.players.reduce((a, p) => a + p.score, 0);
  const best = run.players.length > 1 ? total : score;
  app.mode = 'title';
  app.game = null;
  audio.playSong(won ? 'ending' : 'intro', 5);
  const status = el('p', { class: 'hint', role: 'status' });
  let say = () => ''; // the status line, in the current language
  const tell = (fn) => {
    say = fn;
    status.textContent = fn();
  };
  const nameIn = el('input', { type: 'text', maxlength: 16, value: settings.name || '', 'aria-label': t('hs.name'), autocomplete: 'nickname', spellcheck: 'false' });
  const nameLabel = el('span');
  const saveBtn = el('button', { type: 'submit', class: 'primary' });
  const form = el('form', { class: 'nameform', hidden: true }, el('label', {}, nameLabel, nameIn), saveBtn);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nameIn.value.trim();
    if (!name) return;
    settings.name = name;
    saveSettings();
    try {
      const res = await submitScore({
        name, score: best, level: run.level, variant: run.variant, difficulty: run.difficulty,
        hero: run.players.length > 1 ? 'both' : run.players[0].sister, durationMs: Math.round(run.playMs),
        gems: run.players.reduce((a, p) => a + p.gems, 0),
      });
      tell(() => t('over.saved', { rank: res.rank || '?' }));
      form.hidden = true;
      audio.sfx('oneup');
    } catch (err) {
      tell(() => t('over.notSaved', { err: err.key ? t(err.key) : err.message }));
    }
  });
  const draw = () => {
    nameLabel.textContent = t('over.enterName');
    nameIn.setAttribute('aria-label', t('hs.name'));
    saveBtn.textContent = t('over.save');
    status.textContent = say();
    show('over',
      langBar(true),
      el('div', { class: 'panel' },
        el('h2', { class: won ? 'won' : '', text: won ? t('won.title') : t('over.title') }),
        won ? el('p', { text: t('won.text') }) : null,
        el('p', { class: 'big', text: t('over.score', { score: best }) }),
        el('p', { text: t('over.reached', { level: run.level }) + ' · ' + t('diff.' + run.difficulty) + ' · ' + t('variant.' + run.variant) }),
        form, status,
        el('div', { class: 'row' },
          btn(t('over.title2'), titleScreen, { class: 'secondary' }),
          btn(t('over.again'), () => setupScreen(run.players.length), { class: 'primary' })),
      ));
  };
  app.relang = draw;
  draw();
  if (run.continued || best <= 0) return;
  try {
    const list = await getScores(run.variant, run.difficulty);
    const max = server.maxScores || 10;
    if (list.length < max || best > list[list.length - 1].score) {
      form.hidden = false;
      nameIn.focus();
    }
  } catch {
    tell(() => t('hs.offline'));
  }
}

// ---- pause ------------------------------------------------------------------------

function pauseGame(on) {
  if (app.mode !== 'game' || !app.game) return;
  if (app.game.state === 'clear' || app.game.state === 'gameover') return;
  app.paused = on;
  audio.setDuck(on ? 0.35 : 1);
  if (on) {
    audio.sfx('pause');
    show('pause',
      topBar(),
      el('div', { class: 'panel' },
        el('h2', { text: t('menu.paused') }),
        el('nav', { class: 'menu' },
          btn(t('menu.resume'), () => pauseGame(false), { autofocus: true }),
          btn(t('menu.restartLevel'), () => startLevel()),
          btn(t('menu.settings'), () => openSettings()),
          btn(t('menu.help'), () => openHelp()),
          btn(t('menu.quitToTitle'), () => titleScreen()),
          canQuit(server.launcherUrl) ? btn(t('menu.quit'), () => quitToLauncher(server.launcherUrl), { class: 'quit' }) : null,
        )));
    backStack = [() => pauseGame(false)];
  } else {
    show('game', gameHud());
    backStack = [];
  }
}

// ---- highscores --------------------------------------------------------------

async function openHighscores() {
  const back = app.screen === 'title' ? titleScreen : () => titleScreen();
  pushBack(back);
  const state = { variant: settings.variant, difficulty: 'all' };
  const table = el('div', { class: 'hstable', role: 'region', 'aria-live': 'polite' });
  const load = async () => {
    table.replaceChildren(el('p', { class: 'hint', text: '…' }));
    try {
      const rows = await getScores(state.variant, state.difficulty);
      if (!rows.length) {
        table.replaceChildren(el('p', { class: 'hint', text: t('hs.empty') }));
        return;
      }
      const tb = el('tbody');
      rows.slice(0, 10).forEach((r, i) => tb.append(el('tr', { class: i < 3 ? 'top' + (i + 1) : '' },
        el('td', { text: String(i + 1) }),
        el('td', {}, heroBadge(r.hero), r.name),
        el('td', { class: 'num', text: String(r.score) }),
        el('td', { class: 'num', text: String(r.level) }),
        el('td', { text: t('diff.' + r.difficulty) }),
        el('td', { text: new Date(r.date).toLocaleDateString(settings.lang === 'sv' ? 'sv-SE' : 'en-GB') }))));
      table.replaceChildren(el('table', {},
        el('thead', {}, el('tr', {}, ...['hs.rank', 'hs.name', 'hs.score', 'hs.level', 'hs.diff', 'hs.date'].map((k) => el('th', { text: t(k) })))), tb));
    } catch {
      table.replaceChildren(el('p', { class: 'hint', text: t('hs.offline') }));
    }
  };
  const vs = selectOf([['all', t('hs.all')], ...VARIANTS.map((v) => [v, t('variant.' + v)])], state.variant, (v) => {
    state.variant = v;
    load();
  });
  const ds = selectOf([['all', t('hs.all')], ...DIFFICULTIES.map((v) => [v, t('diff.' + v)])], state.difficulty, (v) => {
    state.difficulty = v;
    load();
  });
  show('highscores', topBar(),
    el('div', { class: 'panel wide' },
      el('h2', { text: '🏆 ' + t('hs.title') }),
      el('div', { class: 'formgrid' }, el('label', {}, t('menu.variant'), vs), el('label', {}, t('menu.difficulty'), ds)),
      table,
      el('div', { class: 'row' }, btn(t('menu.back'), goBack, { class: 'secondary', autofocus: true }))));
  load();
}

function heroBadge(h) {
  const c = el('span', { class: 'hero hero-' + (h || 'none'), title: h ? (h === 'both' ? 'Lova & Maja' : t('sister.' + h)) : '' });
  return c;
}

// ---- settings ----------------------------------------------------------------------

let settingsTab = 'general';
function openSettings(tab) {
  const prev = app.screen;
  const ret = prev === 'pause' ? () => pauseGame(true) : titleScreen;
  if (app.screen !== 'settings') pushBack(ret);
  if (tab) settingsTab = tab;
  const tabs = ['general', 'controls', 'look', 'sound'];
  const body = el('div', { class: 'tabbody' });
  const tabBar = el('div', { class: 'tabs', role: 'tablist' }, ...tabs.map((k) => el('button', {
    role: 'tab', class: settingsTab === k ? 'active' : '', 'aria-selected': String(settingsTab === k),
    onclick: () => {
      settingsTab = k;
      audio.sfx('move');
      openSettings();
    },
  }, t('settings.tab.' + k))));
  const save = () => {
    saveSettings();
    applySettings();
  };
  const check = (key, label) => el('label', { class: 'check' }, el('input', {
    type: 'checkbox', checked: !!settings[key], onchange: (e) => {
      settings[key] = e.target.checked;
      save();
    },
  }), label);
  const range = (key, label) => el('label', {}, label, el('input', {
    type: 'range', min: 0, max: 1, step: 0.05, value: settings[key], oninput: (e) => {
      settings[key] = Number(e.target.value);
      save();
    },
  }));
  if (settingsTab === 'general') {
    body.append(
      el('div', { class: 'field' }, el('span', { text: t('settings.language') }), langBar()),
      el('div', { class: 'formgrid' },
        el('label', {}, t('settings.difficulty'), selectOf(DIFFICULTIES.map((d) => [d, t('diff.' + d)]), settings.difficulty, (v) => {
          settings.difficulty = v;
          save();
        })),
        el('label', {}, t('settings.variant'), selectOf(VARIANTS.map((d) => [d, t('variant.' + d)]), settings.variant, (v) => {
          settings.variant = v;
          save();
        })),
        el('label', {}, t('settings.name'), el('input', {
          type: 'text', maxlength: 16, value: settings.name, onchange: (e) => {
            settings.name = e.target.value.trim();
            save();
          },
        })),
        el('label', {}, t('settings.demoIdle'), el('input', {
          type: 'number', min: 0, max: 600, value: settings.demoIdle, onchange: (e) => {
            settings.demoIdle = clamp(Number(e.target.value) || 0, 0, 600);
            save();
          },
        })),
      ),
      el('div', { class: 'row' },
        btn(t('settings.resetProgress'), () => {
          if (window.confirm(t('settings.resetProgress.confirm'))) {
            resetProgress();
            openSettings();
          }
        }, { class: 'danger' }),
        btn(t('settings.resetAll'), () => {
          resetSettings();
          applySettings();
          openSettings();
        }, { class: 'secondary' })),
    );
  } else if (settingsTab === 'controls') {
    for (const p of ['p1', 'p2']) {
      const grid = el('div', { class: 'keygrid' });
      for (const a of ACTIONS) {
        const codes = settings.keys[p][a];
        grid.append(el('span', { class: 'act', text: t('action.' + a) }));
        for (let slot = 0; slot < 2; slot++) {
          const b = el('button', {
            class: 'keybtn', title: slot ? t('settings.keys.alt') : '', onclick: () => {
              b.textContent = '…';
              b.classList.add('listening');
              hint.textContent = t('settings.keys.press');
              const off = onKey((e) => {
                off();
                if (e.code === 'Escape') {
                  openSettings();
                  return true;
                }
                const list = settings.keys[p][a].slice();
                if (e.code === 'Backspace') list.splice(slot, 1);
                else {
                  // A key belongs to one action only.
                  for (const pp of ['p1', 'p2']) for (const aa of ACTIONS) settings.keys[pp][aa] = settings.keys[pp][aa].filter((c) => c !== e.code);
                  list[slot] = e.code;
                }
                settings.keys[p][a] = list.filter(Boolean);
                save();
                openSettings();
                return true;
              });
            },
          }, keyName(codes[slot]));
          grid.append(b);
        }
      }
      body.append(el('h3', { text: t('settings.keys.' + p) }), grid);
    }
    const hint = el('p', { class: 'hint', role: 'status' });
    body.append(hint,
      el('div', { class: 'row' }, btn(t('settings.keys.reset'), () => {
        settings.keys = defaultKeys();
        save();
        openSettings();
      }, { class: 'secondary' })),
      check('gamepad', t('settings.gamepad')),
      el('label', {}, t('settings.touch'), selectOf(['auto', 'on', 'off'].map((v) => [v, t('settings.touch.' + v)]), settings.touch, (v) => {
        settings.touch = v;
        save();
      })));
  } else if (settingsTab === 'look') {
    body.append(
      el('label', {}, t('settings.theme'), selectOf(THEMES.map((v) => [v, t('theme.' + v)]), settings.theme, (v) => {
        settings.theme = v;
        save();
      })),
      el('label', {}, t('settings.view'), selectOf(['3d', '2d'].map((v) => [v, t('view.' + v)]), settings.view, (v) => {
        settings.view = v;
        save();
        if (want3d()) ensure3d();
        for (const b of ui.querySelectorAll('.viewbtn')) b.textContent = v === '3d' ? '3D' : '2D';
      })),
      ...(view3d.failed ? [el('p', { class: 'note', text: t('view.unavailable') })] : []),
      el('label', {}, t('settings.quality'), selectOf(['high', 'low'].map((v) => [v, t('settings.quality.' + v)]), settings.quality, (v) => {
        settings.quality = v;
        save();
        resize();
        if (view3d.r) view3d.r.setQuality(v);
      })),
      check('crt', t('settings.crt')),
      check('shake', t('settings.shake')),
      check('reducedMotion', t('settings.reducedMotion')),
      check('showFps', t('settings.fps')),
      el('h3', { text: t('settings.colors') }));
    for (const id of ['lova', 'maja']) {
      const pal = sisterPalette(id, settings.colors[id]);
      const prev = el('canvas', { width: 240, height: 150, class: 'colorprev', 'aria-hidden': 'true' });
      const paint = () => {
        const g = prev.getContext('2d');
        g.clearRect(0, 0, 240, 150);
        const p2 = sisterPalette(id, settings.colors[id]);
        drawSister(g, 65, 140, { pal: p2, st: newAnimState(1), t: 1, pose: 'idle', scale: 2.2 });
        drawSister(g, 175, 140, { pal: p2, st: newAnimState(2), t: 1, pose: 'win', scale: 2.2, punk: true });
      };
      const picker = (k) => el('label', { class: 'color' }, t('settings.color.' + k), el('input', {
        type: 'color', value: settings.colors[id][k] || pal[k], oninput: (e) => {
          settings.colors[id][k] = e.target.value;
          save();
          paint();
        },
      }));
      body.append(el('div', { class: 'colorrow' },
        el('strong', { text: t('sister.' + id) }), prev,
        el('div', { class: 'pickers' }, picker('dress'), picker('hair'), picker('punkA'), picker('punkB'),
          btn(t('settings.color.reset'), () => {
            settings.colors[id] = {};
            save();
            openSettings();
          }, { class: 'secondary small' }))));
      paint();
    }
  } else {
    body.append(range('musicVol', t('settings.music')), range('sfxVol', t('settings.sfx')), check('muted', t('settings.mute')));
  }
  show('settings', topBar(),
    el('div', { class: 'panel wide' },
      el('h2', { text: t('settings.title') }), tabBar, body,
      el('div', { class: 'row' }, btn(t('menu.back'), goBack, { class: 'primary' }))));
}

function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.classList.toggle('crt', !!settings.crt);
  document.documentElement.classList.toggle('reduced', !!settings.reducedMotion);
  audio.setVolumes(settings.musicVol, settings.sfxVol);
  audio.setMuted(settings.muted);
  updateTouch();
}

function toggleMute() {
  settings.muted = !settings.muted;
  saveSettings();
  applySettings();
  const b = ui.querySelectorAll('.iconbtn');
  b.forEach((x) => {
    if (x.textContent === '🔇' || x.textContent === '🔊') x.textContent = settings.muted ? '🔇' : '🔊';
  });
}

function toggleFullscreen() {
  const d = document;
  if (!d.fullscreenElement) d.documentElement.requestFullscreen?.().catch(() => {});
  else d.exitFullscreen?.();
}

// ---- help ---------------------------------------------------------------------------

function openHelp() {
  const ret = app.screen === 'pause' ? () => pauseGame(true) : titleScreen;
  pushBack(ret);
  const sec = (id, ...kids) => el('section', { id: 'help-' + id }, el('h3', { text: t('help.' + id + '.t') }), ...kids);
  const list = (key) => el('ul', {}, ...t(key).map((s) => el('li', { text: s })));
  const iconRow = (kind, text, draw) => {
    const c = el('canvas', { width: 64, height: 64, class: 'icon', 'aria-hidden': 'true' });
    const g = c.getContext('2d');
    g.scale(2, 2);
    draw(g);
    return el('div', { class: 'iconrow' }, c, el('p', { text }));
  };
  const powers = ['firewheel', 'dreamball', 'homing', 'clock', 'lightning', 'waterdrop', 'heart', 'lollipop', 'gem', 'moonShard', 'key', 'spring'];
  const enemies = ['snoozle', 'moth', 'beetle', 'hopper', 'glim', 'jelly', 'imp', 'burr', 'gumdrop', 'cloudlet'];
  const toc = el('nav', { class: 'toc' });
  const ids = ['story', 'goal', 'controls', 'power', 'enemies', 'bosses', 'progress', 'variants', 'coop', 'tips', 'launcher'];
  for (const id of ids) toc.append(el('a', { href: '#help-' + id, onclick: (e) => {
    e.preventDefault();
    document.getElementById('help-' + id)?.scrollIntoView({ behavior: settings.reducedMotion ? 'auto' : 'smooth' });
  } }, t('help.' + id + '.t')));
  const bossStrip = el('canvas', { width: 960, height: 170, class: 'bossstrip', 'aria-hidden': 'true' });
  const bg = bossStrip.getContext('2d');
  ['pillowKing', 'gummyGolem', 'clockOwl', 'thornWitch', 'jellyQueen', 'stormRam', 'magmaWyrm', 'nightmareKing'].forEach((k, i) => {
    bg.save();
    bg.translate(60 + i * 120, 160);
    bg.scale(0.75, 0.75);
    drawBoss(bg, k, 0, 0, 1.3, { facing: -1 });
    bg.restore();
  });
  show('help', topBar(),
    el('div', { class: 'panel wide help' },
      el('h2', { text: t('help.title') }),
      toc,
      el('div', { class: 'helpbody' },
        sec('story', el('p', { text: t('help.story') })),
        sec('goal', list('help.goal')),
        sec('controls', list('help.controls')),
        sec('power', ...powers.map((k) => iconRow(k, t('help.power.' + k), (g) => {
          if (k === 'spring') drawItem(g, 'spring', 16, 28, 1);
          else drawItem(g, k, 16, 16, 1, { color: '#4fd8ff' });
        }))),
        sec('enemies', ...enemies.map((k) => iconRow(k, t('help.enemy.' + k), (g) => drawEnemy(g, k, 16, 28, 1, { facing: -1 })))),
        sec('bosses', bossStrip, el('p', { text: t('help.bosses') })),
        sec('progress', el('p', { text: t('help.progress') })),
        sec('variants', el('p', { text: t('help.variants') })),
        sec('coop', el('p', { text: t('help.coop') })),
        sec('tips', list('help.tips')),
        sec('launcher', el('p', { text: t('help.launcher') })),
      ),
      el('div', { class: 'row' }, btn(t('help.close'), goBack, { class: 'primary' }))));
}

// ---- films and demo ----------------------------------------------------------------

function playFilm(kind, then) {
  app.mode = 'film';
  app.film = new Cutscene(kind, t);
  app.filmThen = then;
  audio.playSong(kind === 'ending' ? 'ending' : 'intro', 1);
  show('film', el('button', { class: 'skipbtn', onclick: () => endFilm(), text: '⏭' }));
}

function endFilm() {
  if (app.mode !== 'film') return;
  const then = app.filmThen;
  app.film = null;
  app.filmThen = null;
  then();
}

const DEMO_LEVELS = [1, 2, 3, 6, 7, 11, 16, 21, 26, 31];
function startDemo() {
  const level = DEMO_LEVELS[Math.floor(Math.random() * DEMO_LEVELS.length)];
  app.mode = 'demo';
  app.pilot = new DemoPilot();
  app.demoT = 0;
  app.game = new Game({
    level, players: [{ id: 'p1', sister: Math.random() < 0.5 ? 'lova' : 'maja', lives: 1, score: 0, stats: { xp: 0, stamina: 4, strength: 4 }, punk: false }],
    difficulty: 'easy', variant: 'dream', demo: true, t, events: gameEvent,
  });
  audio.playSong(WORLDS[worldOf(level)].id, level);
  show('demo');
  app.demoStart = activity();
}

// ---------------------------------------------------------------------------
// Touch controls
// ---------------------------------------------------------------------------

function touchWanted() {
  if (settings.touch === 'on') return true;
  if (settings.touch === 'off') return false;
  return window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
}

function updateTouch() {
  const on = touchWanted() && app.mode === 'game' && !app.paused;
  touchEl.hidden = !on;
}

function buildTouch() {
  const pad = (action, label, cls) => {
    const b = el('button', { class: 'tbtn ' + cls, 'aria-label': t('action.' + action), text: label });
    const set = (v) => (e) => {
      e.preventDefault();
      audio.unlock();
      setTouch(action, v);
      b.classList.toggle('on', v);
    };
    b.addEventListener('pointerdown', set(true));
    b.addEventListener('pointerup', set(false));
    b.addEventListener('pointercancel', set(false));
    b.addEventListener('pointerleave', set(false));
    return b;
  };
  touchEl.replaceChildren(
    el('div', { class: 'tleft' }, pad('left', '◀', 'l'), pad('down', '▼', 'd'), pad('right', '▶', 'r')),
    el('div', { class: 'tright' }, pad('fire', '✦', 'f'), pad('jump', '▲', 'j')),
  );
}

// ---------------------------------------------------------------------------
// Keyboard: global keys
// ---------------------------------------------------------------------------

onKey((e) => {
  audio.unlock();
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') && e.code !== 'Escape') return false;
  if (app.mode === 'film') {
    if (e.code === 'Escape') endFilm();
    else if (['Enter', 'Space', 'ArrowRight'].includes(e.code)) app.film.next();
    return true;
  }
  if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey && !Object.values(settings.keys).some((pk) => Object.values(pk).some((l) => l.includes('KeyV')))) {
    toggleView();
    return true;
  }
  if (app.mode === 'demo') {
    titleScreen();
    return true;
  }
  if (e.code === 'KeyM') {
    toggleMute();
    return true;
  }
  if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey) {
    toggleFullscreen();
    return true;
  }
  if (app.mode === 'game') {
    if (e.code === 'KeyP' || (e.code === 'Escape' && !e.repeat)) {
      if (app.screen === 'game') pauseGame(true);
      else if (app.screen === 'pause') pauseGame(false);
      else goBack();
      return e.code === 'KeyP';
    }
    return false;
  }
  if (e.code === 'Escape') {
    if (backStack.length) goBack();
    return false;
  }
  if ((e.code === 'F1' || e.code === 'KeyH') && app.screen === 'title') {
    openHelp();
    return true;
  }
  return false;
});

// Menu navigation with arrow keys (focus moves between buttons and fields).
window.addEventListener('keydown', (e) => {
  if (app.mode === 'game' && app.screen === 'game') return;
  if (!['ArrowUp', 'ArrowDown'].includes(e.code)) return;
  if (e.target && e.target.tagName === 'SELECT') return;
  const items = Array.from(ui.querySelectorAll('button:not([disabled]), select, input, a[href]')).filter((x) => x.offsetParent !== null);
  if (!items.length) return;
  const i = items.indexOf(document.activeElement);
  const n = e.code === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
  items[n].focus();
  audio.sfx('move');
  e.preventDefault();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && app.mode === 'game' && !app.paused) pauseGame(true);
});

canvas.addEventListener('pointerdown', () => {
  audio.unlock();
  if (app.mode === 'film') app.film.next();
  else if (app.mode === 'demo') titleScreen();
});

// ---------------------------------------------------------------------------
// Title scene (drawn behind the title menu)
// ---------------------------------------------------------------------------

const titleState = { lova: newAnimState(1), maja: newAnimState(2) };
function drawTitle(dt) {
  app.titleT += dt;
  const W = app.W, H = app.H, t2 = app.titleT;
  const scale = H / VIEW_H;
  const world = Math.floor(t2 / 20) % WORLDS.length;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawSky(ctx, world, W, H, t2, t2 * 30);
  const bg = backgroundLayers(world, H, scale);
  for (const [img, f] of [[bg.far, 6], [bg.mid, 16]]) {
    const off = -((t2 * f * scale) % bg.w);
    for (let x = off; x < W; x += bg.w) ctx.drawImage(img, Math.floor(x), 0);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  const vw = W / scale;
  drawAmbient(ctx, world, t2 * 30, vw, VIEW_H, t2, 1);
  // Ground strip.
  const w = WORLDS[world];
  const gy = VIEW_H - 54;
  const g = ctx.createLinearGradient(0, gy, 0, VIEW_H);
  g.addColorStop(0, w.ground);
  g.addColorStop(0.18, w.ground);
  g.addColorStop(0.2, w.dirt);
  g.addColorStop(1, w.dirtDark);
  ctx.fillStyle = g;
  ctx.fillRect(0, gy, vw, VIEW_H - gy);
  // The sisters on either side of the menu.
  updateAnim(titleState.lova, dt, 0, 0, 1);
  updateAnim(titleState.maja, dt, 0, 0, -1);
  const big = Math.min(3.2, (VIEW_H * 0.42) / 58);
  const punk = Math.floor(t2 / 6) % 2 === 1;
  if (vw > 560) {
    drawSister(ctx, vw * 0.14, gy + 2, { pal: sisterPalette('lova', settings.colors.lova), st: titleState.lova, t: t2, pose: punk ? 'win' : 'wave', facing: 1, scale: big, punk });
    drawSister(ctx, vw * 0.86, gy + 2, { pal: sisterPalette('maja', settings.colors.maja), st: titleState.maja, t: t2 + 0.7, pose: punk ? 'wave' : 'idle', facing: -1, scale: big, punk });
  } else {
    drawSister(ctx, vw * 0.25, gy + 2, { pal: sisterPalette('lova', settings.colors.lova), st: titleState.lova, t: t2, pose: 'wave', facing: 1, scale: 1.6, punk });
    drawSister(ctx, vw * 0.75, gy + 2, { pal: sisterPalette('maja', settings.colors.maja), st: titleState.maja, t: t2 + 0.7, pose: 'idle', facing: -1, scale: 1.6, punk });
  }
  // Floating gems and the far-away diamond.
  for (let i = 0; i < 7; i++) {
    const x = ((i * 157 + t2 * 20) % (vw + 60)) - 30;
    drawItem(ctx, 'gem', x, 70 + Math.sin(t2 + i) * 20 + (i % 3) * 40, t2 + i, { color: GEM_COLORS[i % 5] });
  }
  if (vw > 560) drawItem(ctx, 'giantDiamond', vw * 0.86, 90, t2, { size: 30 });
  // Creatures strolling by.
  const ex = vw - ((t2 * 40) % (vw + 200)) + 100;
  drawEnemy(ctx, w.enemies[0], ex, gy, t2, { facing: -1 });
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------

let last = performance.now();
let fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fpsAcc += dt;
  fpsN++;
  if (fpsAcc > 0.5) {
    app.fps = Math.round(fpsN / fpsAcc);
    fpsAcc = 0;
    fpsN = 0;
  }
  // Gamepad menu navigation.
  const pm = padMenu();
  if (app.mode !== 'game' || app.screen !== 'game') {
    if (pm.down || pm.up) {
      const items = Array.from(ui.querySelectorAll('button:not([disabled]), select, input')).filter((x) => x.offsetParent !== null);
      if (items.length) {
        const i = items.indexOf(document.activeElement);
        items[pm.down ? (i + 1) % items.length : (i - 1 + items.length) % items.length].focus();
        audio.sfx('move');
      }
    }
    if (pm.ok && document.activeElement && document.activeElement.click) document.activeElement.click();
    if (pm.back) goBack();
    if (app.mode === 'film' && (pm.ok || pm.start)) app.film.next();
    if (app.mode === 'demo' && (pm.ok || pm.start)) titleScreen();
  }
  if (pm.start && app.mode === 'game') pauseGame(!app.paused);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (app.mode === 'film' && app.film) {
    app.film.update(dt);
    app.film.render(ctx, app.W, app.H);
    if (app.film.done) endFilm();
  } else if ((app.mode === 'game' || app.mode === 'demo') && app.game) {
    const g = app.game;
    const r = gameRect();
    if (app.mode === 'demo') {
      app.demoT += dt;
      if (activity() > app.demoStart + 200) {
        titleScreen();
      } else if (app.demoT > 50) titleScreen();
    }
    const scale = r.h / VIEW_H;
    g.setView(r.w / scale);
    if (!app.paused && app.mode === 'demo') g.update(dt, [app.pilot.input(g, g.players[0], dt)]);
    else if (!app.paused) {
      const n = g.players.length;
      g.update(dt, g.players.map((p) => readPlayer(p.id, n)));
    }
    if (app.game === g && want3d() && view3d.r) {
      // 3D: WebGL canvas under the game rectangle, HUD on the 2D canvas above.
      const R3 = view3d.r, d = app.dpr;
      const box = `${r.x / d}px,${r.y / d}px,${r.w / d}px,${r.h / d}px`;
      if (view3d.box !== box || R3.canvas.style.display === 'none') {
        Object.assign(R3.canvas.style, { display: 'block', left: r.x / d + 'px', top: r.y / d + 'px', width: r.w / d + 'px', height: r.h / d + 'px' });
        view3d.box = box;
      }
      R3.render(g, r.w / d, r.h / d, d);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0a0418';
      ctx.fillRect(0, 0, app.W, app.H);
      ctx.clearRect(r.x, r.y, r.w, r.h);
      const project = (x, y) => R3.project(x, y, r.w, r.h);
      if (r.x === 0 && r.y === 0) g.renderOverlay(ctx, r.w, r.h, scale, project);
      else {
        const off = offscreen(r.w, r.h);
        g.renderOverlay(off.getContext('2d'), r.w, r.h, scale, project);
        ctx.drawImage(off, r.x, r.y);
      }
    } else if (app.game === g) {
      if (want3d()) ensure3d();
      hide3d();
      ctx.fillStyle = '#0a0418';
      ctx.fillRect(0, 0, app.W, app.H);
      ctx.save();
      ctx.translate(r.x, r.y);
      ctx.beginPath();
      ctx.rect(0, 0, r.w, r.h);
      ctx.clip();
      const tr = ctx.getTransform();
      const wrapped = {
        __proto__: ctx,
      };
      void wrapped;
      // Render with an offset: Game.render resets transforms, so draw into
      // an offscreen canvas when letterboxed, else straight to the screen.
      if (r.x === 0 && r.y === 0) g.render(ctx, r.w, r.h, scale);
      else {
        const off = offscreen(r.w, r.h);
        g.render(off.getContext('2d'), r.w, r.h, scale);
        ctx.setTransform(tr);
        ctx.drawImage(off, 0, 0);
      }
      ctx.restore();
    }
  } else if (want3d() && view3d.r) {
    // 3D title backdrop behind the menus.
    app.titleT += dt;
    updateAnim(titleState.lova, dt, 0, 0, 1);
    updateAnim(titleState.maja, dt, 0, 0, -1);
    const R3 = view3d.r, d = app.dpr;
    const box = `0,0,${app.W / d},${app.H / d}`;
    if (view3d.box !== box || R3.canvas.style.display === 'none') {
      Object.assign(R3.canvas.style, { display: 'block', left: '0px', top: '0px', width: app.W / d + 'px', height: app.H / d + 'px' });
      view3d.box = box;
    }
    R3.renderTitle({
      t: app.titleT, w: app.W / d, h: app.H / d, pr: d, wide: app.W / app.H > 1.2,
      pals: [sisterPalette('lova', settings.colors.lova), sisterPalette('maja', settings.colors.maja)],
      states: [titleState.lova, titleState.maja], punk: Math.floor(app.titleT / 6) % 2 === 1,
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, app.W, app.H);
  } else {
    if (want3d()) ensure3d();
    hide3d();
    drawTitle(dt);
    if (app.screen === 'title' && settings.demoIdle > 0 && performance.now() - activity() > settings.demoIdle * 1000 && app.titleT > settings.demoIdle) startDemo();
  }
  if (settings.showFps) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(app.W - 90 * app.dpr, app.H - 26 * app.dpr, 90 * app.dpr, 26 * app.dpr);
    ctx.fillStyle = '#9f9';
    ctx.font = `${14 * app.dpr}px monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(app.fps + ' fps', app.W - 84 * app.dpr, app.H - 13 * app.dpr);
  }
  requestAnimationFrame(frame);
}

let offCanvas = null;
function offscreen(w, h) {
  if (!offCanvas) offCanvas = document.createElement('canvas');
  if (offCanvas.width !== w || offCanvas.height !== h) {
    offCanvas.width = w;
    offCanvas.height = h;
  }
  return offCanvas;
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function boot() {
  if (!ctx) {
    document.body.textContent = t('err.noCanvas');
    return;
  }
  resize();
  buildTouch();
  const cfg = await getConfig();
  server = Object.assign(server, cfg);
  applyServerDefaults(cfg);
  setLang(settings.lang);
  applySettings();
  onLang(() => {
    // Rebuild the current screen in the new language.
    buildTouch();
    const s = app.screen;
    if (s === 'title') titleScreen();
    else if (s === 'settings') openSettings();
    else if (s === 'help') {
      backStack.pop();
      openHelp();
    } else if (s === 'highscores') {
      backStack.pop();
      openHighscores();
    } else if (s === 'pause') pauseGame(true);
    else if (s === 'setup' || s === 'clear' || s === 'over') app.relang();
  });
  // Unlock audio on the first gesture and start the title music.
  const unlock = () => {
    audio.unlock();
    audio.resume();
    touchActivity();
  };
  window.addEventListener('pointerdown', unlock, { once: false, passive: true });
  window.addEventListener('keydown', unlock, { once: false });
  const params = new URLSearchParams(location.search);
  // ?lang=sv|en picks the language for this visit (without saving it).
  const ql = (params.get('lang') || '').toLowerCase();
  if (LANGUAGES.some((L) => L.id === ql)) {
    markLangChosen();
    settings.lang = ql;
    setLang(ql);
  }
  // ?view=3d|2d picks the view for this visit.
  if (['3d', '2d'].includes(params.get('view'))) settings.view = params.get('view');
  if (want3d()) ensure3d();
  titleScreen();
  // Deep links used by docs/screenshots and the tests: ?lang=sv, ?view=2d, ?demo, ?level=N, ?screen=help|settings|highscores, ?film=intro
  if (params.has('demo')) startDemo();
  else if (params.get('film')) playFilm(params.get('film'), titleScreen);
  else if (params.get('level')) {
    const n = clamp(Number(params.get('level')) || 1, 1, LEVEL_COUNT);
    const players = params.get('players') === '2' ? 2 : 1;
    newRun(players, { sister: params.get('sister') || settings.sister, difficulty: params.get('difficulty') || settings.difficulty, variant: settings.variant, level: n });
    if (app.mode === 'film') endFilm();
  } else if (params.get('screen') === 'help') openHelp();
  else if (params.get('screen') === 'settings') openSettings(params.get('tab') || undefined);
  else if (params.get('screen') === 'highscores') openHighscores();
  else if (params.get('screen') === 'setup') setupScreen(Number(params.get('players')) || 1);
  window.__gs = app; // for tests and debugging
  requestAnimationFrame(frame);
}

boot();

export { formatTime, TAU, TILE, drawGate };
