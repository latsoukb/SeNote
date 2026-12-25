/** Choix de police : aperçu de chaque police, choix, mémorisation et ordre par dernière utilisation. */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import TextBoxToolbar, { TEXT_FONTS } from './TextBoxToolbar';
import { RECENT_FONTS_KEY } from '../lib/textFontRecent';

jest.mock('../mock/mock', () => ({ PEN_COLORS: ['#000000', '#ff0000'] }));

global.IS_REACT_ACT_ENVIRONMENT = true;

let host;
let root;

const render = (box, onChange) => {
  act(() => {
    root.render(<TextBoxToolbar box={box} onChange={onChange} />);
  });
};

const openPicker = () => {
  act(() => {
    host.querySelector('button[aria-haspopup="listbox"]').click();
  });
};

const optionIds = () => [...host.querySelectorAll('[role="option"] button')].map((b) => b.dataset.id);

const pick = (id) => {
  act(() => {
    host.querySelector(`[role="option"] button[data-id="${id}"]`).click();
  });
};

beforeEach(() => {
  localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

test('chaque police est listée avec un aperçu rendu dans sa propre police', () => {
  render({ id: 'b1', x: 0, y: 0, size: 16, fontFamily: 'sans' }, jest.fn());
  openPicker();
  const options = [...host.querySelectorAll('[role="option"]')];
  expect(options).toHaveLength(TEXT_FONTS.length);
  options.forEach((li) => {
    const id = li.querySelector('button').dataset.id;
    const expected = TEXT_FONTS.find((f) => f.id === id).family;
    const previews = [...li.querySelectorAll('span')];
    expect(previews).toHaveLength(2); // « Aa » + phrase d'aperçu
    previews.forEach((p) => expect(p.style.fontFamily).toBe(expected));
    expect(li.textContent).toContain('Bonjour le monde');
  });
  expect(options.map((li) => li.querySelector('button').dataset.id)).toEqual(TEXT_FONTS.map((f) => f.id));
});

test('choisir une police la règle, la mémorise et la place en tête à l’ouverture suivante', () => {
  const onChange = jest.fn();
  render({ id: 'b1', x: 0, y: 0, size: 16, fontFamily: 'sans' }, onChange);
  openPicker();
  pick('baltime');
  expect(onChange).toHaveBeenCalledWith({ fontFamily: 'baltime' });
  expect(JSON.parse(localStorage.getItem(RECENT_FONTS_KEY))).toEqual(['baltime']);

  render({ id: 'b1', x: 0, y: 0, size: 16, fontFamily: 'baltime' }, onChange);
  openPicker();
  expect(optionIds()[0]).toBe('baltime');
  expect(optionIds().slice(1)).toEqual(['sans', 'serif', 'mono', 'hand']);
});

test('la dernière police utilisée remonte après une seconde utilisation', () => {
  const onChange = jest.fn();
  render({ id: 'b1', x: 0, y: 0, size: 16, fontFamily: 'sans' }, onChange);
  openPicker();
  pick('mono');
  render({ id: 'b1', x: 0, y: 0, size: 16, fontFamily: 'mono' }, onChange);
  openPicker();
  pick('hand');
  render({ id: 'b1', x: 0, y: 0, size: 16, fontFamily: 'hand' }, onChange);
  openPicker();
  expect(optionIds().slice(0, 2)).toEqual(['hand', 'mono']);
});

test('une police mémorisée survit au redémarrage (relecture du stockage)', () => {
  localStorage.setItem(RECENT_FONTS_KEY, JSON.stringify(['serif']));
  render({ id: 'b1', x: 0, y: 0, size: 16, fontFamily: 'sans' }, jest.fn());
  openPicker();
  expect(optionIds()[0]).toBe('serif');
});
