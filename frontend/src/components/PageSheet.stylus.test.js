/** Stylet : un trait n'appartient qu'à son pointeur ; la paume ne le coupe pas et n'y ajoute rien. */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import PageSheet from './PageSheet';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';
import { PEN_REST_MS, isPenBusy, isPenSessionActive } from '../lib/pointerInput';

jest.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings: {} }) }));
jest.mock('./GeometryInstruments', () => () => null);
jest.mock('./PageObjects', () => ({ PageObjectsOverlay: () => null, PageUnderlay: () => null }));
jest.mock('../lib/pageImages', () => ({ usePageImageSrc: () => null }));

global.IS_REACT_ACT_ENVIRONMENT = true;
global.ResizeObserver = class {
  observe() {}
  disconnect() {}
};

const fire = (el, type, init) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: init.x, clientY: init.y });
  Object.entries({ pointerId: init.id, pointerType: init.kind, pressure: 0.5, width: init.kind === 'touch' ? 60 : 1, height: init.kind === 'touch' ? 60 : 1 })
    .forEach(([k, value]) => Object.defineProperty(event, k, { value }));
  act(() => {
    el.dispatchEvent(event);
  });
};

let root;
let host;
let strokes;

const mount = () => {
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  strokes = [];
  const Page = () => {
    const [page, setPage] = React.useState({ id: 'p1', strokes: [] });
    strokes = page.strokes;
    return (
      <PageSheet page={page} displayWidth={PAGE_W} tool="pen" color="#000" thickness={2} isActive
        onChange={(patch) => setPage((p) => ({ ...p, ...patch }))} pushUndo={() => {}} />
    );
  };
  act(() => root.render(<Page />));
  const layer = host.querySelector('[data-pointer-layer]');
  layer.getBoundingClientRect = () => ({ left: 0, top: 0, width: PAGE_W, height: PAGE_H });
  return layer;
};

const pen = (layer, type, x, y = 100, id = 1) => fire(layer, type, { id, kind: 'pen', x, y });
const palm = (layer, type, x = 400, y = 600) => fire(layer, type, { id: 9, kind: 'touch', x, y });
const xs = (stroke) => stroke.points.map((p) => p.x);

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

test.each(['pointerup', 'pointercancel'])('la paume (%s) ne coupe pas le trait', (end) => {
  const layer = mount();
  pen(layer, 'pointerdown', 10);
  pen(layer, 'pointermove', 20);
  palm(layer, 'pointerdown');
  palm(layer, end);
  pen(layer, 'pointermove', 30);
  pen(layer, 'pointerup', 30);
  expect(strokes).toHaveLength(1);
  expect(xs(strokes[0])).toEqual([10, 20, 30]);
});

test('la paume qui glisse n’ajoute aucun point au trait', () => {
  const layer = mount();
  pen(layer, 'pointerdown', 10);
  palm(layer, 'pointermove', 500, 900);
  pen(layer, 'pointermove', 20);
  pen(layer, 'pointerup', 20);
  expect(xs(strokes[0])).toEqual([10, 20]);
});

test('levée perdue : le trait précédent est gardé, le suivant s’écrit', () => {
  const layer = mount();
  pen(layer, 'pointerdown', 10);
  pen(layer, 'pointermove', 20);
  pen(layer, 'pointerdown', 100, 100, 2);
  pen(layer, 'pointermove', 120, 100, 2);
  pen(layer, 'pointerup', 120, 100, 2);
  expect(strokes.map(xs)).toEqual([[10, 20], [100, 120]]);
  expect(isPenSessionActive()).toBe(false);
});

test('évènements enchaînés sans nouveau rendu : aucun point perdu', () => {
  const layer = mount();
  const raw = (type, x) => {
    const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 100 });
    Object.defineProperty(e, 'pointerId', { value: 1 });
    Object.defineProperty(e, 'pointerType', { value: 'pen' });
    layer.dispatchEvent(e);
  };
  act(() => {
    raw('pointerdown', 10);
    raw('pointermove', 20);
    raw('pointermove', 30);
    raw('pointerup', 30);
  });
  expect(xs(strokes[0])).toEqual([10, 20, 30]);
});

test('lettres rapprochées : la main posée reste ignorée juste après la levée', () => {
  jest.useFakeTimers();
  const layer = mount();
  pen(layer, 'pointerdown', 10);
  pen(layer, 'pointerup', 10);
  expect(isPenBusy()).toBe(true);
  jest.advanceTimersByTime(PEN_REST_MS + 1);
  expect(isPenBusy()).toBe(false);
  jest.useRealTimers();
});
