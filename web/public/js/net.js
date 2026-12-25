// Server API: client defaults and the top 10 tables.

export async function getConfig() {
  try {
    const r = await fetch('api/config', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch {
    return {};
  }
}

export async function getScores(variant = 'all', difficulty = 'all') {
  const q = new URLSearchParams({ variant, difficulty });
  const r = await fetch('api/highscores?' + q, { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return j.entries || [];
}

/** The text key for a refused score: the server's own words are English and technical. */
export function scoreErrorKey(status, message = '') {
  if (status === 429) return 'err.tooMany';
  if (status === 403) return 'err.origin';
  if (status >= 500) return 'err.server';
  return /^name /.test(message) ? 'err.name' : 'err.rejected';
}

export async function submitScore(entry) {
  const r = await fetch('api/highscores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  }).catch(() => {
    throw Object.assign(new Error('offline'), { key: 'hs.offline' });
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { key: scoreErrorKey(r.status, j.error) });
  return j;
}
