import { installPenTap } from './penTap';

const fire = (el, type, props = {}) => {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: 10, ...props });
  Object.defineProperties(e, { pointerType: { value: props.pointerType || 'pen' }, pointerId: { value: 1 } });
  el.dispatchEvent(e);
};

describe('appui au stylet', () => {
  let button;
  let clicks;
  let uninstall;
  beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = '<button><span>Rendre</span></button><input type="text" /><div data-page-viewport></div>';
    button = document.querySelector('button');
    clicks = jest.fn();
    document.body.addEventListener('click', clicks);
    document.elementFromPoint = () => null;
    uninstall = installPenTap(window);
  });
  afterEach(() => {
    uninstall();
    document.body.removeEventListener('click', clicks);
    jest.useRealTimers();
  });
  const press = (el, { hold = 0, to = {}, pointerType } = {}) => {
    fire(el, 'pointerdown', { pointerType });
    jest.advanceTimersByTime(hold);
    fire(el, 'pointerup', { pointerType, ...to });
    jest.advanceTimersByTime(500);
  };

  test('appui posé sans clic du navigateur : un clic, un seul', () => {
    press(button.firstChild, { hold: 700 });
    expect(clicks).toHaveBeenCalledTimes(1);
  });
  test('doigt et souris : rien n’est ajouté', () => {
    press(button, { pointerType: 'touch' });
    press(button, { pointerType: 'mouse' });
    expect(clicks).not.toHaveBeenCalled();
  });
  test('glissé, défilé, oublié posé : pas de clic', () => {
    press(button, { to: { clientX: 60 } });
    fire(button, 'pointerdown');
    fire(button, 'pointercancel');
    fire(button, 'pointerup');
    press(button, { hold: 2500 });
    expect(clicks).not.toHaveBeenCalled();
  });
  test('glisser d’image et sélection de mot pendant un appui au stylet : bloqué, permis sinon', () => {
    const send = (type) => button.firstChild.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    expect(send('dragstart')).toBe(true);
    expect(send('selectstart')).toBe(true);
    fire(button, 'pointerdown');
    expect(send('dragstart')).toBe(false);
    expect(send('selectstart')).toBe(false);
  });
  test('champ de saisie et page d’écriture : laissés au navigateur', () => {
    press(document.querySelector('input'), { hold: 700 });
    press(document.querySelector('[data-page-viewport]'), { hold: 700 });
    expect(clicks).not.toHaveBeenCalled();
  });
  test('relevé sur un autre élément (menu ouvert entre-temps) : pas de clic', () => {
    document.elementFromPoint = () => document.body;
    press(button, { hold: 700 });
    expect(clicks).not.toHaveBeenCalled();
  });
});
