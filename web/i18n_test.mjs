// Every text exists in both languages with the same placeholders, and the
// browser's language decides until the player picks one. Run: node web/i18n_test.mjs
import assert from 'node:assert/strict';
import en from './public/js/lang/en.js';
import sv from './public/js/lang/sv.js';

assert.deepEqual(Object.keys(sv).sort(), Object.keys(en).sort());
const holes = (v) => (String(v).match(/\{\w+\}/g) || []).sort();
for (const k of Object.keys(en)) {
  assert.deepEqual(holes(sv[k]), holes(en[k]), k);
  assert.ok(sv[k].length, k);
  if (Array.isArray(en[k])) assert.equal(sv[k].length, en[k].length, k);
}

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const browser = (...languages) => Object.defineProperty(globalThis, 'navigator', { value: { languages }, configurable: true });
browser('sv-SE', 'en');
const S = await import('./public/js/settings.js');
S.applyServerDefaults({ defaultLanguage: 'en' });
assert.equal(S.settings.lang, 'sv');
S.saveSettings();
assert.equal(JSON.parse(store.get('greatsisters.settings.v1')).lang, undefined);
browser('en-GB', 'sv');
assert.equal(S.browserLang(), 'en');
browser('de');
S.applyServerDefaults({ defaultLanguage: 'sv' });
assert.equal(S.settings.lang, 'sv');
S.markLangChosen();
S.saveSettings();
assert.equal(JSON.parse(store.get('greatsisters.settings.v1')).lang, 'sv');
const { scoreErrorKey } = await import('./public/js/net.js');
assert.equal(scoreErrorKey(400, 'name must contain 1-16 letters'), 'err.name');
assert.equal(scoreErrorKey(400, 'implausible score for level 1'), 'err.rejected');
for (const status of [400, 403, 413, 415, 429, 500, 502]) assert.ok(scoreErrorKey(status) in en, status);
console.log('i18n OK');
