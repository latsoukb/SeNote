/** Aide aux tests de la calculatrice : taper des touches et lire l'écran. */
import { KEYS } from './keys';
import { renderLcd } from './lcd';
import { initialState, press } from './machine';

export const random = () => 0.5;
export const start = (mode = 'COMP', prefs = {}) => initialState({ mode, ...prefs });
const SHORT = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '=': 'eq', '.': 'dot', '(': 'open', ')': 'close', S: 'shift', A: 'alpha' };
/** type(état, '1+2=') ou type(état, 'S 7 01') : mots séparés par des espaces, sinon caractère par caractère. */
export const type = (s, text) => text.split(' ').reduce((st, word) => {
  const ids = word in KEYS ? [word] : [...word].map((ch) => SHORT[ch] ?? ch);
  return ids.reduce((acc, id) => {
    if (!(id in KEYS)) throw new Error(`touche inconnue ${id}`);
    return press(acc, id, { random });
  }, st);
}, s);
export const screen = (s) => renderLcd(s).lines;
export const last = (s) => { const l = screen(s); return l[l.length - 1]; };
export const calc = (text, mode, prefs) => last(type(start(mode, prefs), text));
