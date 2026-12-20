// Internationalisation: English and Swedish. t(key, params) looks the key
// up in the current language, then in English, then returns the key.

import en from './lang/en.js';
import sv from './lang/sv.js';
import { settings } from './settings.js';

const DICTS = { en, sv };
const subs = new Set();

export const LANGUAGES = [
  { id: 'en', name: 'English' },
  { id: 'sv', name: 'Svenska' },
];

export function t(key, params) {
  const d = DICTS[settings.lang] || en;
  let s = d[key] ?? en[key] ?? key;
  if (params && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
  return s;
}

export function setLang(lang) {
  if (!DICTS[lang]) return;
  settings.lang = lang;
  document.documentElement.lang = lang;
  document.title = t('app.title');
  for (const fn of subs) fn(lang);
}

export function onLang(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

/** Inline SVG flag for a language (drawn, so it looks the same everywhere). */
export function flag(lang) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 60 40');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('flag');
  const rect = (x, y, w, h, fill) => {
    const r = document.createElementNS(ns, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: w, height: h, fill })) r.setAttribute(k, v);
    svg.append(r);
  };
  if (lang === 'sv') {
    rect(0, 0, 60, 40, '#006aa7');
    rect(18, 0, 8, 40, '#fecc00');
    rect(0, 16, 60, 8, '#fecc00');
  } else {
    // Union flag.
    rect(0, 0, 60, 40, '#012169');
    const line = (x1, y1, x2, y2, w, c) => {
      const l = document.createElementNS(ns, 'line');
      for (const [k, v] of Object.entries({ x1, y1, x2, y2, stroke: c, 'stroke-width': w })) l.setAttribute(k, v);
      svg.append(l);
    };
    line(0, 0, 60, 40, 8, '#ffffff');
    line(60, 0, 0, 40, 8, '#ffffff');
    line(0, 0, 60, 40, 3, '#c8102e');
    line(60, 0, 0, 40, 3, '#c8102e');
    rect(25, 0, 10, 40, '#ffffff');
    rect(0, 15, 60, 10, '#ffffff');
    rect(27, 0, 6, 40, '#c8102e');
    rect(0, 17, 60, 6, '#c8102e');
  }
  return svg;
}
