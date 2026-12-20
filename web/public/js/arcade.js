// Integration with the arcade launcher (https://github.com/rom/arcadelauncher).
//
// Inside the launcher the game runs in an iframe and the launcher's bridge
// script (injected before our scripts) handles "hold Esc to leave",
// gamepad remapping and boss mode. GreatSisters cooperates with it:
//   * A short Esc tap pauses the game, so the bridge can still time a long
//     hold for "exit".
//   * "Back to the arcade" dispatches an Escape keydown and keeps it held;
//     the bridge sees it and, after its hold time, posts "exit".
//   * Scores are POSTed to /api/highscores; the bridge reports the round as
//     finished to the launcher.
//   * When the bridge freezes the game (boss mode) the page reports hidden
//     and the game pauses on visibilitychange.
// Outside the launcher, "Quit" returns to a configured URL (server flag
// -launcher-url, or ?return= on the page URL; http(s) only).

export const framed = (() => {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
})();

let syntheticEsc = false;

export function isSyntheticEscape() {
  return syntheticEsc;
}

function safeUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw, window.location.href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.href;
  } catch {
    return null;
  }
}

export function returnUrl(serverUrl) {
  const q = new URLSearchParams(window.location.search).get('return');
  return safeUrl(q) || safeUrl(serverUrl);
}

export function canQuit(serverUrl) {
  return framed || !!returnUrl(serverUrl);
}

export function quitToLauncher(serverUrl) {
  if (framed) {
    syntheticEsc = true;
    const ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
    try {
      Object.defineProperty(ev, 'keyCode', { get: () => 27 });
    } catch {
      /* ignore */
    }
    window.dispatchEvent(ev);
    window.setTimeout(() => {
      syntheticEsc = false;
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));
    }, 4000);
    return;
  }
  const url = returnUrl(serverUrl);
  if (url) window.location.href = url;
}
