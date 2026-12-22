import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import PlanCards from './PlanCards';
import CrownBadge from './CrownBadge';
import { PLANS, PREMIUM_BENEFITS, tierOf } from '../lib/freemium';

const dom = (el) => new DOMParser().parseFromString(renderToStaticMarkup(el), 'text/html');

test('les trois offres ont exactement les mêmes avantages', () => {
  const cards = [...dom(<PlanCards onChoose={() => {}} />).querySelectorAll('article')];
  expect(cards).toHaveLength(3);
  cards.forEach((c) => expect([...c.querySelectorAll('ul li')].map((li) => li.textContent)).toEqual(PREMIUM_BENEFITS));
});

test('aucune promesse de fonction absente', () => {
  const page = dom(<PlanCards onChoose={() => {}} />).body.textContent;
  expect(page).not.toMatch(/annales|flashcard|quiz|synchronis|historique|priorité|bientôt/i);
});

test('couronnes : bronze, argent, or ; rien sans Premium', () => {
  expect(PLANS.map((p) => dom(<CrownBadge tier={p.id} />).querySelector('[role=img]').getAttribute('aria-label'))).toEqual([
    'Premium mensuel',
    'Premium annuel',
    'Premium à vie',
  ]);
  expect(renderToStaticMarkup(<CrownBadge tier={null} />)).toBe('');
  expect(renderToStaticMarkup(<CrownBadge tier="toString" />)).toBe('');
});

test('un abonnement échu n’a plus de couronne', () => {
  expect(tierOf({ plan: 'yearly', premium_until: '2000-01-01' })).toBeNull();
  expect(tierOf({ plan: 'lifetime' })).toBe('lifetime');
});

const mount = (props) => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  act(() => root.render(<PlanCards onChoose={() => {}} {...props} />));
  const cards = [...host.querySelectorAll('li[data-depth]')];
  const depths = () => cards.map((c) => c.dataset.depth);
  // React déduit pointerenter/leave de pointerover/out.
  const pointer = (i, type, pointerType) =>
    act(() => {
      const e = new MouseEvent(type, { bubbles: true, relatedTarget: document.body });
      Object.defineProperty(e, 'pointerType', { value: pointerType });
      cards[i].dispatchEvent(e);
    });
  return { host, cards, depths, pointer, done: () => { act(() => root.unmount()); host.remove(); } };
};

test('survol : la carte avance, les autres reculent, puis tout revient au repos', () => {
  const t = mount();
  expect(t.depths()).toEqual(['rest', 'rest', 'rest']);
  t.pointer(2, 'pointerover', 'mouse');
  expect(t.depths()).toEqual(['back', 'back', 'front']);
  t.pointer(2, 'pointerout', 'mouse');
  expect(t.depths()).toEqual(['rest', 'rest', 'rest']);
  t.done();
});

test('toucher : la carte reste avancée après le doigt levé', () => {
  const t = mount({ selected: 'yearly' });
  expect(t.depths()).toEqual(['back', 'front', 'back']);
  t.pointer(0, 'pointerover', 'touch');
  t.pointer(0, 'pointerdown', 'touch');
  t.pointer(0, 'pointerout', 'touch');
  expect(t.depths()).toEqual(['front', 'back', 'back']);
  t.done();
});

test('clavier : le bouton qui reçoit le focus fait avancer sa carte', () => {
  const t = mount();
  act(() => t.cards[1].querySelector('button').focus());
  expect(t.depths()).toEqual(['back', 'front', 'back']);
  t.done();
});

test('plus de badge « Le plus populaire »', () => {
  expect(dom(<PlanCards onChoose={() => {}} />).body.textContent).not.toMatch(/populaire/i);
});
