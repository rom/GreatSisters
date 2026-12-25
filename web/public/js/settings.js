// Player settings and saved progress (localStorage), with defaults that
// the server can override through GET /api/config.

const KEY = 'greatsisters.settings.v1';
const PROGRESS = 'greatsisters.progress.v1';

export const DIFFICULTIES = ['superEasy', 'easy', 'normal', 'hard', 'superHard', 'insane'];
export const VARIANTS = ['dream', 'timeAttack', 'oneLife'];
export const THEMES = ['dusk', 'amiga', 'pastel', 'neon', 'contrast'];
export const VIEWS = ['3d', '2d'];
export const LANGS = ['en', 'sv'];
export const ACTIONS = ['left', 'right', 'down', 'jump', 'fire'];

/** Gameplay tuning for each difficulty. */
export const DIFF = {
  superEasy: { lives: 9, hearts: 5, enemy: 0.35, speed: 0.7, time: 1.6, boss: 0.5, score: 0.5, shots: 1.5 },
  easy: { lives: 6, hearts: 4, enemy: 0.55, speed: 0.85, time: 1.3, boss: 0.75, score: 0.75, shots: 1.25 },
  normal: { lives: 4, hearts: 3, enemy: 0.75, speed: 1, time: 1, boss: 1, score: 1, shots: 1 },
  hard: { lives: 3, hearts: 2, enemy: 0.9, speed: 1.12, time: 0.9, boss: 1.3, score: 1.5, shots: 1 },
  superHard: { lives: 2, hearts: 1, enemy: 1, speed: 1.25, time: 0.8, boss: 1.6, score: 2, shots: 0.85 },
  insane: { lives: 1, hearts: 1, enemy: 1, speed: 1.45, time: 0.65, boss: 2, score: 3, shots: 0.7 },
};

export function defaultKeys() {
  return {
    p1: { left: ['ArrowLeft'], right: ['ArrowRight'], down: ['ArrowDown'], jump: ['ArrowUp', 'Space'], fire: ['KeyX', 'ControlRight'] },
    p2: { left: ['KeyA'], right: ['KeyD'], down: ['KeyS'], jump: ['KeyW', 'KeyG'], fire: ['KeyE', 'ShiftLeft'] },
  };
}

/** The first of the browser's languages that the game has, or null. */
export function browserLang() {
  const list = navigator.languages?.length ? navigator.languages : [navigator.language || ''];
  return list.map((l) => String(l).toLowerCase().split('-')[0]).find((l) => LANGS.includes(l)) || null;
}

export function defaults() {
  return {
    lang: browserLang() || 'en',
    difficulty: 'normal',
    variant: 'dream',
    players: 1,
    sister: 'lova',
    musicVol: 0.6,
    sfxVol: 0.8,
    muted: false,
    keys: defaultKeys(),
    gamepad: true,
    touch: 'auto',
    theme: 'dusk',
    crt: false,
    shake: true,
    reducedMotion: false,
    showFps: false,
    quality: 'high',
    view: '3d',
    demoIdle: 30,
    colors: { lova: {}, maja: {} },
    name: '',
  };
}

function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}

function save(key, v) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode or quota: keep it in memory */
  }
}

export const settings = Object.assign(defaults(), load(KEY) || {});
// Fill keys added in newer versions.
settings.keys = Object.assign(defaultKeys(), settings.keys || {});
for (const p of ['p1', 'p2']) settings.keys[p] = Object.assign(defaultKeys()[p], settings.keys[p]);
settings.colors = Object.assign({ lova: {}, maja: {} }, settings.colors || {});

let explicitLang = !!(load(KEY) && load(KEY).lang);

export function saveSettings() {
  // A language the player did not pick is not saved: the browser keeps deciding.
  save(KEY, explicitLang ? settings : { ...settings, lang: undefined });
}

/** Apply server defaults for values the player never chose. */
export function applyServerDefaults(cfg) {
  const stored = load(KEY) || {};
  if (cfg.defaultLanguage && !explicitLang && !stored.lang && !browserLang()) settings.lang = cfg.defaultLanguage;
  if (cfg.defaultDifficulty && !stored.difficulty) settings.difficulty = cfg.defaultDifficulty;
  if (cfg.defaultVariant && !stored.variant) settings.variant = cfg.defaultVariant;
  if (VIEWS.includes(cfg.defaultView) && !stored.view) settings.view = cfg.defaultView;
  if (typeof cfg.demoIdleSeconds === 'number') settings.demoIdle = cfg.demoIdleSeconds;
}

export function markLangChosen() {
  explicitLang = true;
}

export function resetSettings() {
  const lang = settings.lang;
  Object.assign(settings, defaults(), { lang });
  saveSettings();
}

// ---- progress ------------------------------------------------------------------

export const progress = Object.assign(
  { unlocked: 1, keys: [], shards: {}, best: {}, run: null, stats: { lova: base(), maja: base() } },
  load(PROGRESS) || {},
);

function base() {
  return { xp: 0, stamina: 0, strength: 0 };
}

export function saveProgress() {
  save(PROGRESS, progress);
}

export function resetProgress() {
  Object.assign(progress, { unlocked: 1, keys: [], shards: {}, best: {}, run: null, stats: { lova: base(), maja: base() } });
  saveProgress();
}

/** XP → character level (gentle curve). */
export function xpLevel(xp) {
  return 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 120));
}
export function xpForLevel(lv) {
  return (lv - 1) * (lv - 1) * 120;
}
