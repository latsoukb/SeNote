import { HINT_MS, watchScrollRows } from './scrollHint';

test('la barre apparaît pendant le défilement puis disparaît, et seulement sur les rangées', () => {
  jest.useFakeTimers();
  const stop = watchScrollRows();
  document.body.innerHTML = '<div id="a" class="scroll-row"></div><div id="b"></div>';
  const [a, b] = ['a', 'b'].map((id) => document.getElementById(id));
  a.dispatchEvent(new Event('scroll'));
  b.dispatchEvent(new Event('scroll'));
  expect([a.hasAttribute('data-scrolling'), b.hasAttribute('data-scrolling')]).toEqual([true, false]);
  jest.advanceTimersByTime(HINT_MS - 100);
  a.dispatchEvent(new Event('scroll')); // le défilement continue : elle reste
  jest.advanceTimersByTime(HINT_MS - 100);
  expect(a.hasAttribute('data-scrolling')).toBe(true);
  jest.advanceTimersByTime(200);
  expect(a.hasAttribute('data-scrolling')).toBe(false);
  stop();
  jest.useRealTimers();
});
