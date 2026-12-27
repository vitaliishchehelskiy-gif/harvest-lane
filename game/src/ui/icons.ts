/**
 * Icons of the Playgama build. Texts and data keep short emoji codes, and this module turns every code into the
 * game's own picture: renders of its 3D models (one atlas, see tools/render-icons.mjs) or vector symbols.
 * In the other builds `rich` returns its input untouched.
 */

import { iconsUrl } from '../platform/files';

/** Atlas cells in drawing order, COLS per row. */
export const ATLAS = [
  'tomato', 'corn', 'egg', 'milk', 'truffle', 'juice', 'cheese', 'pie', 'honey', 'apple',
  'cider', 'icecream', 'wheat', 'flour', 'bread', 'pumpkin', 'gingerbread', 'fish', 'smoked', 'carrot',
  'potato', 'cucumber', 'strawberry', 'cabbage', 'chips', 'pickles', 'jam', 'salad', 'burger', 'chicken',
  'cow', 'pig', 'beehive', 'crow', 'rabbit', 'dog-brown', 'dog-black', 'dog-white', 'dog-spotted', 'truck',
  'courier', 'trophy', 'tractor', 'board', 'bench', 'flowers', 'fountain', 'arch', 'scarecrow', 'tent',
  'house', 'farmer', 'gourmet', 'granny', 'hat-cap', 'hat-straw', 'hat-cowboy', 'hat-beanie', 'hat-crown', 'fit-blue',
  'fit-red', 'fit-green', 'fit-purple', 'fit-gold', 'tourist', 'chef', 'fisher', 'artist', 'knight', 'astronaut',
  'wizard', 'detective', 'pirate', 'king', 'gift', 'bin', 'crate', 'stall', 'pier', 'smokehouse',
] as const;
export const COLS = 10;
type Cell = typeof ATLAS[number];

const MODEL: Record<string, Cell> = {
  '🍅': 'tomato', '🌽': 'corn', '🥚': 'egg', '🥛': 'milk', '🍄': 'truffle', '🧃': 'juice', '🧀': 'cheese', '🥧': 'pie', '🍯': 'honey', '🍎': 'apple',
  '🍾': 'cider', '🍦': 'icecream', '🌾': 'wheat', '🥡': 'flour', '🍞': 'bread', '🎃': 'pumpkin', '🍪': 'gingerbread', '🐟': 'fish', '🍢': 'smoked', '🥕': 'carrot',
  '🥔': 'potato', '🥒': 'cucumber', '🍓': 'strawberry', '🥬': 'cabbage', '🍟': 'chips', '🫙': 'pickles', '🥫': 'jam', '🥗': 'salad', '🍔': 'burger', '🐔': 'chicken',
  '🐄': 'cow', '🐷': 'pig', '🐝': 'beehive', '🐦‍⬛': 'crow', '🐦': 'crow', '🐇': 'rabbit', '🐕': 'dog-brown', '🐕‍🦺': 'dog-black', '🐩': 'dog-white', '🐶': 'dog-spotted',
  '🚚': 'truck', '🚲': 'courier', '🏆': 'trophy', '🚜': 'tractor', '📋': 'board', '🪑': 'bench', '🌷': 'flowers', '⛲': 'fountain', ':ic-arch:': 'arch',
  ':ic-scarecrow:': 'scarecrow', '🎪': 'tent', '🏡': 'house', '🧑‍🌾': 'farmer', '🎩': 'gourmet', '👵': 'granny',
  '🧢': 'hat-cap', '👒': 'hat-straw', '🤠': 'hat-cowboy', '🧶': 'hat-beanie', ':ic-hat-crown:': 'hat-crown',
  '🟦': 'fit-blue', '🟥': 'fit-red', '🟩': 'fit-green', '🟪': 'fit-purple', '🟨': 'fit-gold',
  '📸': 'tourist', '👨‍🍳': 'chef', ':ic-fisher:': 'fisher', '🎨': 'artist', '🛡️': 'knight', '🧑‍🚀': 'astronaut', '🧙': 'wizard', '🕵️': 'detective', '🏴‍☠️': 'pirate', '👑': 'king',
  '🎁': 'gift', '🗑️': 'bin', '🧺': 'crate', '🛒': 'stall', '🎣': 'pier', ':ic-smokehouse:': 'smokehouse',
};

/** Things that share an emoji with something else but have a picture of their own here. */
const OWN = new Set(['arch', 'scarecrow', 'fisher', 'hat-crown', 'smokehouse']);
export const own = (id: string, code: string) => (__PORTAL__ && OWN.has(id) ? `:ic-${id}:` : code);

const cloud = (fill: string) => `<path d="M9 21a5 5 0 0 1 .6-10A7 7 0 0 1 23 12.5a4.3 4.3 0 0 1 0 8.5z" fill="${fill}" stroke="#7f98ad" stroke-width="1.3"/>`;
const petals = (n: number, r: number, d: number, fill: string, core: string) =>
  Array.from({ length: n }, (_, i) => `<ellipse cx="16" cy="${16 - d}" rx="${r}" ry="${r * 1.4}" fill="${fill}" transform="rotate(${(360 / n) * i} 16 16)"/>`).join('') + core;
const STAR = 'M16 3l3.9 8.3 9.1 1.2-6.7 6.3 1.7 9L16 23.4 8 27.8l1.7-9L3 12.5l9.1-1.2z';

/** Coloured symbols, 32 x 32. */
const COLOR: Record<string, string> = {
  gem: '<path d="M9 5h14l6 8-13 15L3 13z" fill="#4db8ff"/><path d="M9 5l3 8H3zM23 5l-3 8h9z" fill="#8ad6ff"/><path d="M12 13h8l-4 15z" fill="#2b93e6"/><path d="M9 5h14l-3 8h-8z" fill="#c9efff"/>',
  star: `<path d="${STAR}" fill="#ffc72e" stroke="#e39a00" stroke-width="1.5" stroke-linejoin="round"/>`,
  star2: `<path d="${STAR}" fill="#ffdf6b" stroke="#e39a00" stroke-width="1.5" stroke-linejoin="round"/><circle cx="16" cy="16.5" r="3.5" fill="#fff6cf"/>`,
  sparkle: '<path d="M13 4c1 7 3 9 10 10-7 1-9 3-10 10-1-7-3-9-10-10 7-1 9-3 10-10z" fill="#ffc72e"/><path d="M24 18c.5 3.5 1.5 4.5 5 5-3.5.5-4.5 1.5-5 5-.5-3.5-1.5-4.5-5-5 3.5-.5 4.5-1.5 5-5z" fill="#ff9f1c"/>',
  bolt: '<path d="M18 2L6 18h8l-2 12 14-17h-9z" fill="#ffc72e" stroke="#e39a00" stroke-width="1.5" stroke-linejoin="round"/>',
  fire: '<path d="M16 2c1 6 9 9 9 18a9 9 0 0 1-18 0c0-4 2-6 3.5-8 .5 2 1.5 3 2.5 3 1-4-.5-8 3-13z" fill="#ff7a2a"/><path d="M16 15c.5 3 4.5 4 4.5 8a4.5 4.5 0 0 1-9 0c0-3.5 3.5-4 4.5-8z" fill="#ffd23f"/>',
  coin: '<circle cx="16" cy="16" r="13" fill="#e69a00"/><circle cx="16" cy="15" r="12" fill="#ffc72e"/><circle cx="16" cy="15" r="7.5" fill="none" stroke="#e69a00" stroke-width="2"/>',
  purse: '<path d="M11 9h10c6 5 8 10 8 14 0 4-3 6-13 6S3 27 3 23c0-4 2-9 8-14z" fill="#c98a4a"/><path d="M10 3l3 2 3-2 3 2 3-2-1 6H11z" fill="#dda565"/><rect x="10" y="8" width="12" height="2.5" rx="1.2" fill="#8a5a2a"/><circle cx="16" cy="19" r="5.5" fill="#ffc72e" stroke="#e69a00" stroke-width="1.5"/>',
  shoe: '<path d="M4 9l7-1c2 4 5 6 9 7 6 1.5 9 3 9 8H4z" fill="#e8453c"/><path d="M4 22h25v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="#fff" stroke="#b9c4cc"/><path d="M13 12l3-2M16 14.5l3-2" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
  sun: `${Array.from({ length: 8 }, (_, i) => `<rect x="14.7" y="1.5" width="2.6" height="6" rx="1.3" fill="#ff9f1c" transform="rotate(${i * 45} 16 16)"/>`).join('')}<circle cx="16" cy="16" r="7" fill="#ffc72e"/>`,
  cloud: `<circle cx="22" cy="10" r="6.5" fill="#ffc72e"/>${cloud('#fff')}`,
  rain: `${cloud('#d5e4f0')}<path d="M10 24l-1.5 4M16 24l-1.5 4M22 24l-1.5 4" stroke="#3f9bf0" stroke-width="2.4" stroke-linecap="round"/>`,
  snow: `${cloud('#e6eff6')}<g fill="#6fbdf5"><circle cx="9.5" cy="26" r="1.8"/><circle cx="16" cy="28" r="1.8"/><circle cx="22.5" cy="26" r="1.8"/></g>`,
  moon: '<path d="M20 3a13 13 0 1 0 9 19A11 11 0 0 1 20 3z" fill="#ffd76a" stroke="#e39a00" stroke-width="1.2"/>',
  flake: `<g stroke="#4fb0ee" stroke-width="2.2" stroke-linecap="round">${[0, 60, 120].map((a) => `<path d="M16 3v26M12.5 5.5L16 9l3.5-3.5M12.5 26.5L16 23l3.5 3.5" fill="none" transform="rotate(${a} 16 16)"/>`).join('')}</g>`,
  blossom: petals(5, 4.6, 7.5, '#ff9ec4', '<circle cx="16" cy="16" r="3.6" fill="#ffd23f"/>'),
  sunflower: petals(10, 2.6, 9.5, '#ffc72e', '<circle cx="16" cy="16" r="6" fill="#7a4a22"/>'),
  leaf: '<path d="M27 4C13 4 5 10 5 19c0 3 1 5 2 6 1 1 3 2 6 2 9 0 14-9 14-23z" fill="#e8812a"/><path d="M4 29C9 21 14 15 21 10" stroke="#a4521a" stroke-width="2" stroke-linecap="round" fill="none"/>',
  question: '<circle cx="16" cy="16" r="13" fill="#aab6bf"/><path d="M11.5 12.5a4.5 4.5 0 1 1 6.5 4c-1.5.8-2 1.5-2 3" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="16" cy="24" r="1.9" fill="#fff"/>',
  hand: '<path d="M12 15V5.5a2.5 2.5 0 0 1 5 0V13l1.3-.1a2.4 2.4 0 0 1 2.4 1.5 2.5 2.5 0 0 1 3 1.4c2.3-.3 3.3 1.2 3.3 3.2 0 6-2 11-8.5 11-5 0-6.5-2-8.5-5.5L6 19c-1-2 1.5-4 3.3-2.5z" fill="#fff" stroke="#23323b" stroke-width="1.8" stroke-linejoin="round"/>',
  sad: '<circle cx="16" cy="16" r="13" fill="#ffcf4a" stroke="#dd9a10" stroke-width="1.5"/><circle cx="11.5" cy="13.5" r="1.9" fill="#4a3412"/><circle cx="20.5" cy="13.5" r="1.9" fill="#4a3412"/><path d="M11 22.5c3-3 7-3 10 0" stroke="#4a3412" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
  sleep: '<g fill="none" stroke="#5b86d6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 16h9L4 27h9" stroke-width="3"/><path d="M17 5h9l-9 11h9" stroke-width="3.4"/></g>',
  book: '<path d="M5 5h9a3 3 0 0 1 2 1 3 3 0 0 1 2-1h9v20h-9a3 3 0 0 0-2 1.5A3 3 0 0 0 14 25H5z" fill="#ff9f1c"/><path d="M7.5 7.5H14c1 0 1.5.5 1.5 1V24c-.5-.7-1-1-1.5-1H7.5zM24.5 7.5H18c-1 0-1.5.5-1.5 1V24c.5-.7 1-1 1.5-1h6.5z" fill="#fff7e6"/>',
  plate: '<circle cx="16" cy="16" r="9" fill="#fff" stroke="#b9c4cc" stroke-width="1.5"/><circle cx="16" cy="16" r="5" fill="#eef3f6"/><path d="M3.5 5v6M6 5v6M4.7 11v16M28 5c-2 2-2.5 6-2 10h1.5v12" stroke="#7d8b95" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
};
const line = (d: string) => `<path d="${d}" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
/** One-colour symbols: they take the colour of the text around them. */
const MONO: Record<string, string> = {
  close: line('M8 8l16 16M24 8L8 24'),
  check: line('M6 17l7 7L26 8'),
  ad: '<path fill-rule="evenodd" d="M5 5h22a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zm7.5 5v10l9-5z"/><rect x="10" y="27" width="12" height="2.5" rx="1.2"/>',
  sound: `<path d="M3 12h5l8-7v22l-8-7H3z"/>${line('M20.5 11.5a6 6 0 0 1 0 9M24.5 7.5a12 12 0 0 1 0 17')}`,
  muted: `<path d="M3 12h5l8-7v22l-8-7H3z"/>${line('M21 12l8 8M29 12l-8 8')}`,
  globe: '<g fill="none" stroke="#000" stroke-width="2.6"><circle cx="16" cy="16" r="12.5"/><ellipse cx="16" cy="16" rx="5.5" ry="12.5"/><path d="M4 12h24M4 20h24"/></g>',
};
const SYMBOL: Record<string, string> = {
  '💎': 'gem', '⭐': 'star', '🌟': 'star2', '✨': 'sparkle', '⚡': 'bolt', '🔥': 'fire', '🪙': 'coin', '💰': 'purse', '👟': 'shoe', '☀️': 'sun', '⛅': 'cloud',
  '🌧️': 'rain', '🌨️': 'snow', '🌙': 'moon', '❄️': 'flake', '🌸': 'blossom', '🌻': 'sunflower', '🍂': 'leaf', '❔': 'question', '👆': 'hand', '😕': 'sad',
  '💤': 'sleep', '📒': 'book', '🍽️': 'plate', '✕': 'close', '✓': 'check', '▶': 'ad', ':ic-sound:': 'sound', ':ic-muted:': 'muted', ':ic-globe:': 'globe',
};

const MARKUP = new Map<string, string>();
let codes: RegExp | null = null;

/** Builds the lookup, adds the style sheet and waits for the atlas, so that no icon appears late. */
export async function loadIcons(): Promise<void> {
  if (!__PORTAL__) return;
  const rows = Math.ceil(ATLAS.length / COLS);
  ATLAS.forEach((name, i) => {
    const x = ((i % COLS) / (COLS - 1)) * 100, y = (Math.floor(i / COLS) / (rows - 1)) * 100;
    for (const code in MODEL) if (MODEL[code] === name) MARKUP.set(code, `<i class="ic ic-3d" style="background-position:${x.toFixed(2)}% ${y.toFixed(2)}%"></i>`);
  });
  for (const code in SYMBOL) MARKUP.set(code, `<i class="ic ${SYMBOL[code] in MONO ? 'ic-mono ' : ''}ic-${SYMBOL[code]}"></i>`);

  const uri = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>`)}")`;
  const css = [`.ic-3d{background-image:url(${iconsUrl()});background-size:${COLS * 100}% ${rows * 100}%}`];
  for (const k in COLOR) css.push(`.ic-${k}{background-image:${uri(COLOR[k])}}`);
  for (const k in MONO) css.push(`.ic-${k}{-webkit-mask-image:${uri(MONO[k])};mask-image:${uri(MONO[k])}}`);
  const style = document.createElement('style');
  style.textContent = css.join('\n');
  document.head.append(style);

  // Longest first: some codes begin with a shorter one.
  const keys = [...MARKUP.keys()].sort((a, b) => b.length - a.length);
  codes = new RegExp(keys.map((k) => k.replace(/\uFE0F$/, '')).join('|'), 'gu');
  for (const k of keys) MARKUP.set(k.replace(/\uFE0F$/, ''), MARKUP.get(k)!);

  const img = new Image();
  img.src = iconsUrl();
  try { await img.decode(); } catch { /* the page still works, only without these pictures */ }
}

/** Replaces the icon codes in an HTML string. */
export function rich(html: string): string {
  if (!__PORTAL__ || !codes) return html;
  return html.replace(codes, (code) => MARKUP.get(code)!).replace(/\uFE0F/g, '');
}

/** Puts plain text into an element, with its icon codes drawn. */
export function setText(el: HTMLElement, text: string) {
  if (!__PORTAL__) { el.textContent = text; return; }
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = rich(safe);
  if (html === safe) { el.append(text); return; }
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  el.append(tpl.content);
}
