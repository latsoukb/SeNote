import installNoBounce, { canScroll } from './noBounce';

const box = (parent, { scroll = 0, size = 0, client = 100, overflow = 'auto' } = {}) => {
  const el = document.createElement('div');
  el.style.overflowY = overflow;
  Object.defineProperty(el, 'scrollHeight', { value: size || client });
  Object.defineProperty(el, 'clientHeight', { value: client });
  el.scrollTop = scroll;
  parent.appendChild(el);
  return el;
};

test('en haut de la liste, tirer vers le bas n’est pas un défilement ; vers le haut, si', () => {
  const list = box(document.body, { size: 500 });
  expect(canScroll(list, 0, 40)).toBe(false);
  expect(canScroll(list, 0, -40)).toBe(true);
  list.scrollTop = 400;
  expect(canScroll(list, 0, 40)).toBe(true);
  expect(canScroll(list, 0, -40)).toBe(false);
});

test('une zone intérieure au bout laisse défiler celle qui la contient', () => {
  const outer = box(document.body, { size: 500, scroll: 50 });
  const inner = box(outer, { size: 300 });
  expect(canScroll(inner, 0, 40)).toBe(true);
  expect(canScroll(box(document.body), 0, 40)).toBe(false);
  expect(canScroll(box(document.body, { size: 500, overflow: 'hidden' }), 0, -40)).toBe(false);
});

test('glissement bloqué sur une barre, libre sur un curseur et au pincement', () => {
  installNoBounce();
  const bar = box(document.body);
  const range = document.createElement('input');
  document.body.appendChild(range);
  const drag = (el, fingers = 1) => {
    const touches = Array.from({ length: fingers }, () => ({ clientX: 0, clientY: 0 }));
    const start = new Event('touchstart', { bubbles: true });
    Object.defineProperty(start, 'touches', { value: touches });
    el.dispatchEvent(start);
    const move = new Event('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(move, 'touches', { value: touches.map(() => ({ clientX: 0, clientY: 60 })) });
    el.dispatchEvent(move);
    return move.defaultPrevented;
  };
  expect(drag(bar)).toBe(true);
  expect(drag(range)).toBe(false);
  expect(drag(bar, 2)).toBe(false);
});
