import en from '../locales/en.json';
import ru from '../locales/ru.json';

type Dict = Record<string, string>;

/** Add a language: drop a JSON file in src/locales and register it here. */
const DICTS: Record<string, Dict> = { en, ru };
export const LANGUAGES: { code: string; native: string }[] = [
  { code: 'ru', native: 'Русский' },
  { code: 'en', native: 'English' },
];

let current = 'en';
const listeners: (() => void)[] = [];

export function resolveLanguage(platformLang: string | null, saved: string | null): string {
  const pick = (l: string | null | undefined) => {
    if (!l) return null;
    const code = l.toLowerCase().split(/[-_]/)[0];
    return DICTS[code] ? code : null;
  };
  return pick(saved) ?? pick(platformLang) ?? pick(navigator.language) ?? 'en';
}

export function setLanguage(code: string) {
  current = DICTS[code] ? code : 'en';
  document.documentElement.lang = current;
  listeners.forEach((l) => l());
}

export function getLanguage() { return current; }
export function onLanguageChange(cb: () => void) { listeners.push(cb); }

/** Translate a key; `{name}` placeholders are filled from vars. English is the fallback. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = DICTS[current]?.[key] ?? DICTS.en[key] ?? key;
  if (vars) for (const k in vars) s = s.split(`{${k}}`).join(String(vars[k]));
  return s;
}

const SUFFIX = ['', 'K', 'M', 'B', 'T', 'Qa'];
/** Short money format: 950, 1.2K, 3.4M; decimal separator follows the language. */
export function fmt(n: number): string {
  n = Math.floor(n);
  if (Math.abs(n) < 10000) return n.toLocaleString(current === 'ru' ? 'ru-RU' : 'en-US');
  let i = 0;
  let v = n;
  while (Math.abs(v) >= 1000 && i < SUFFIX.length - 1) { v /= 1000; i++; }
  const str = (v >= 100 ? v.toFixed(0) : v.toFixed(1)).replace(/\.0$/, '');
  return (current === 'ru' ? str.replace('.', ',') : str) + SUFFIX[i];
}

/** mm:ss, or h:mm:ss above an hour. */
export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function fmtDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? t('time.hm', { h, m }) : t('time.m', { m: Math.max(1, m) });
}
