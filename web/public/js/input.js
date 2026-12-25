// Input: keyboard (two players, rebindable, two keys per action), up to
// two gamepads and on-screen touch controls. The game reads a snapshot per
// player each frame: { left, right, down, jump, fire, jumpPressed, firePressed }.

import { t } from './i18n.js';
import { settings } from './settings.js';

const down = new Set();
const pressedOnce = new Set();
const listeners = [];
let lastActivity = performance.now();
const touchState = { p1: {} };

export function activity() {
  return lastActivity;
}
export function touchActivity() {
  lastActivity = performance.now();
}

window.addEventListener('keydown', (e) => {
  lastActivity = performance.now();
  if (!e.repeat) pressedOnce.add(e.code);
  down.add(e.code);
  for (const l of listeners) if (l(e) === true) {
    e.preventDefault();
    return;
  }
  // Keep game keys from scrolling the page.
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && !isTyping(e)) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  down.delete(e.code);
});
window.addEventListener('blur', () => down.clear());
window.addEventListener('pointerdown', () => (lastActivity = performance.now()), { capture: true, passive: true });

function isTyping(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
}

/** Register a keydown listener; return true from it to swallow the key. */
export function onKey(fn) {
  listeners.unshift(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

export function keyDown(code) {
  return down.has(code);
}

// ---- gamepads -----------------------------------------------------------------

const padPrev = [{}, {}];
function readPad(i) {
  if (!settings.gamepad || !navigator.getGamepads) return null;
  const pads = Array.from(navigator.getGamepads() || []).filter(Boolean);
  const p = pads[i];
  if (!p) return null;
  const b = (n) => !!(p.buttons[n] && p.buttons[n].pressed);
  const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
  const s = {
    left: b(14) || ax < -0.4,
    right: b(15) || ax > 0.4,
    down: b(13) || ay > 0.55,
    jump: b(0) || b(12) || b(3),
    fire: b(2) || b(1) || b(5) || b(7),
    start: b(9),
    select: b(8),
  };
  if (Object.values(s).some(Boolean)) lastActivity = performance.now();
  return s;
}

/** Menu navigation from gamepads: returns edge-triggered presses. */
export function padMenu() {
  const out = { up: false, down: false, left: false, right: false, ok: false, back: false, start: false };
  if (!settings.gamepad || !navigator.getGamepads) return out;
  const pads = Array.from(navigator.getGamepads() || []).filter(Boolean);
  pads.slice(0, 2).forEach((p, i) => {
    const prev = padPrev[i] || {};
    const b = (n) => !!(p.buttons[n] && p.buttons[n].pressed);
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0;
    const cur = { up: b(12) || ay < -0.6, down: b(13) || ay > 0.6, left: b(14) || ax < -0.6, right: b(15) || ax > 0.6, ok: b(0), back: b(1), start: b(9) };
    for (const k of Object.keys(cur)) if (cur[k] && !prev[k]) out[k] = true;
    padPrev[i] = cur;
  });
  if (Object.values(out).some(Boolean)) lastActivity = performance.now();
  return out;
}

// ---- touch --------------------------------------------------------------------

export function setTouch(action, on) {
  touchState.p1[action] = on;
  lastActivity = performance.now();
}

// ---- per player snapshot --------------------------------------------------------

const prevState = { p1: {}, p2: {} };

/**
 * players: number of players in the game. In a one-player game both key
 * sets and the first gamepad control the sister.
 */
export function readPlayer(id, players) {
  const k = settings.keys[id];
  const anyKey = (codes) => codes.some((c) => down.has(c));
  const s = { left: false, right: false, down: false, jump: false, fire: false };
  const sets = players === 1 ? [settings.keys.p1, settings.keys.p2] : [k];
  for (const ks of sets) for (const a of Object.keys(s)) if (anyKey(ks[a] || [])) s[a] = true;
  const pad = readPad(id === 'p1' ? 0 : 1);
  if (pad) for (const a of Object.keys(s)) s[a] = s[a] || pad[a];
  if (players === 1 && id === 'p1') {
    const pad2 = readPad(1);
    if (pad2) for (const a of Object.keys(s)) s[a] = s[a] || pad2[a];
  }
  if (id === 'p1') for (const a of Object.keys(s)) s[a] = s[a] || !!touchState.p1[a];
  const prev = prevState[id];
  s.jumpPressed = s.jump && !prev.jump;
  s.firePressed = s.fire && !prev.fire;
  prevState[id] = { ...s };
  return s;
}

export function clearPressed() {
  pressedOnce.clear();
}

/** Readable key name for the settings screen. */
export function keyName(code) {
  if (!code) return '—';
  const map = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: t('key.space'), ControlRight: 'Ctrl R', ControlLeft: 'Ctrl L',
    ShiftLeft: 'Shift L', ShiftRight: 'Shift R', AltLeft: 'Alt L', AltRight: 'Alt R', Enter: 'Enter', Escape: 'Esc',
  };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}
