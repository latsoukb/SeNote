import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
