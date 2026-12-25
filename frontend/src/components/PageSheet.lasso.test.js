/** Lasso sur la page : entourer, glisser, options, annuler ; stylet et doigt. */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import PageSheet from './PageSheet';
import { LassoContext } from './LassoSelection';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';

jest.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: {} }) }));
jest.mock('./GeometryInstruments', () => () => null);
jest.mock('./PageObjects', () => ({ PageObjectsOverlay: () => null, PageUnderlay: () => null }));
jest.mock('../lib/pageImages', () => ({ usePageImageSrc: () => null }));
jest.mock('sonner', () => ({ toast: jest.fn() }));
const { toast } = require('sonner');

global.IS_REACT_ACT_ENVIRONMENT = true;
global.ResizeObserver = class {
  observe() {}
  disconnect() {}
};

const fire = (el, type, x, y, kind = 'pen', id = 1) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  const size = kind === 'touch' ? 20 : 1;
  Object.entries({ pointerId: id, pointerType: kind, pressure: kind === 'touch' ? 0 : 0.5, width: size, height: size })
    .forEach(([k, value]) => Object.defineProperty(event, k, { value }));
  act(() => {
    el.dispatchEvent(event);
  });
};

const START = {
  id: 'p1',
  strokes: [{ id: 'a', type: 'pen', color: '#000', thickness: 2, points: [{ x: 100, y: 300 }, { x: 160, y: 320 }] }],
  textBoxes: [{ id: 't', x: 100, y: 340, text: 'Salut', size: 20, width: 200, color: '#000' }],
  images: [],
};

let root;
let host;
let page;
let undo;
const onTranscribe = jest.fn();

const mount = (transcribe = onTranscribe) => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  undo = [];
  const Page = () => {
    const [p, setP] = React.useState(START);
    page = p;
    return (
      <LassoContext.Provider value={{ onTranscribe: transcribe }}>
        <PageSheet page={p} displayWidth={PAGE_W} tool="lasso" color="#000" thickness={2} isActive
          onChange={(patch) => setP((q) => ({ ...q, ...patch }))} pushUndo={(s) => undo.push(s)} />
      </LassoContext.Provider>
    );
  };
  act(() => root.render(<Page />));
  const layer = host.querySelector('[data-pointer-layer]');
  layer.getBoundingClientRect = () => ({ left: 0, top: 0, width: PAGE_W, height: PAGE_H });
  return layer;
};

const lasso = (layer, x, y, w, h, kind = 'pen') => {
  fire(layer, 'pointerdown', x, y, kind);
  [[x + w, y], [x + w, y + h], [x, y + h], [x, y]].forEach(([px, py]) => fire(layer, 'pointermove', px, py, kind));
  fire(layer, 'pointerup', x, y, kind);
};
const box = () => host.querySelector('[data-lasso-box]');
const button = (name) => [...host.querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name);
const click = (el) => act(() => el.click());
const tapBox = (kind = 'pen') => {
  fire(box(), 'pointerdown', 130, 320, kind);
  fire(box(), 'pointerup', 130, 320, kind);
};

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  jest.clearAllMocks();
});

test.each(['pen', 'mouse'])('entourer (%s) sélectionne sans rien écrire', (kind) => {
  lasso(mount(), 80, 280, 150, 120, kind);
  expect(box()).not.toBeNull();
  expect(page).toBe(START);
});

test('un doigt ne trace pas de lasso (il fait défiler)', () => {
  lasso(mount(), 80, 280, 150, 120, 'touch');
  expect(box()).toBeNull();
});

test('sélection vide : message, pas de cadre', () => {
  lasso(mount(), 500, 500, 80, 80);
  expect(box()).toBeNull();
  expect(toast).toHaveBeenCalledWith('Rien dans le lasso', expect.anything());
});

test.each(['pen', 'touch'])('glisser dedans (%s) déplace, annulable', (kind) => {
  lasso(mount(), 80, 280, 150, 120);
  fire(box(), 'pointerdown', 130, 320, kind);
  fire(box(), 'pointermove', 180, 350, kind);
  fire(box(), 'pointerup', 180, 350, kind);
  expect(page.strokes[0].points[0]).toEqual({ x: 150, y: 330 });
  expect(page.textBoxes[0]).toMatchObject({ x: 150, y: 370 });
  expect(undo).toHaveLength(1);
  expect(undo[0].strokes[0].points[0]).toEqual({ x: 100, y: 300 });
  expect(undo[0].textBoxes[0]).toMatchObject({ x: 100, y: 340 });
  expect(button('Supprimer')).toBeUndefined();
});

test('geste interrompu : rien ne bouge', () => {
  lasso(mount(), 80, 280, 150, 120);
  fire(box(), 'pointerdown', 130, 320);
  fire(box(), 'pointermove', 200, 400);
  fire(box(), 'pointercancel', 200, 400);
  expect(page).toBe(START);
  expect(undo).toHaveLength(0);
});

test.each(['pen', 'touch'])('appuyer (%s) ouvre les options ; transcrire', (kind) => {
  lasso(mount(), 80, 280, 150, 120);
  tapBox(kind);
  click(button('Transcrire'));
  expect(onTranscribe).toHaveBeenCalledWith('p1', [expect.objectContaining({ id: 'a' })]);
  expect(undo).toHaveLength(0);
});

test('sans transcription disponible (école), pas de bouton', () => {
  lasso(mount(null), 80, 280, 150, 120);
  tapBox();
  expect(button('Transcrire')).toBeUndefined();
  expect(button('Copier')).toBeDefined();
});

test('supprimer', () => {
  lasso(mount(), 80, 280, 150, 120);
  tapBox();
  click(button('Supprimer'));
  expect(page.strokes).toEqual([]);
  expect(page.textBoxes).toEqual([]);
  expect(box()).toBeNull();
  expect(undo).toHaveLength(1);
});

test('copier puis couleur sur la copie seulement', () => {
  lasso(mount(), 80, 280, 150, 120);
  tapBox();
  click(button('Copier'));
  expect(page.strokes).toHaveLength(2);
  click(button('Couleur'));
  click(button('Couleur #DC2626'));
  expect(page.strokes.map((s) => s.color)).toEqual(['#000', '#DC2626']);
  expect(page.textBoxes.map((s) => s.color)).toEqual(['#000', '#DC2626']);
  expect(undo).toHaveLength(2);
});

test('un doigt qui touche à côté désélectionne', () => {
  const layer = mount();
  lasso(layer, 80, 280, 150, 120);
  fire(layer, 'pointerdown', 600, 800, 'touch', 2);
  fire(layer, 'pointerup', 600, 800, 'touch', 2);
  expect(box()).toBeNull();
});
