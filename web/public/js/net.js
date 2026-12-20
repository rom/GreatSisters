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

export async function submitScore(entry) {
  const r = await fetch('api/highscores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
