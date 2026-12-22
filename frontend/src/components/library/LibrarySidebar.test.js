import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import LibrarySidebar from './LibrarySidebar';
import { useEntitlement } from '../../context/EntitlementContext';

jest.mock('../../context/EntitlementContext', () => ({ useEntitlement: jest.fn() }));
jest.mock('../SyncStatus', () => () => null);
jest.mock('../Logo', () => () => null);
jest.mock('./LibraryCards', () => ({ formatRelativeDate: () => '' }));

const render = (premium, props = {}) => {
  useEntitlement.mockReturnValue({ premium, tier: premium ? 'yearly' : null });
  return renderToStaticMarkup(
    <LibrarySidebar view="all" folders={[]} onNavigate={() => {}} account={{ name: 'Awa Diop', email: 'awa@test.sn' }} {...props} />
  );
};

test('compte Premium : la mention apparaît à côté du nom', () => {
  const html = render(true);
  expect(html).toContain('Premium</span>');
  expect(html).toContain('lucide-crown');
  expect(html).not.toContain('rounded-full bg-brand');
  expect(html).toContain('Compte de Awa Diop, Premium');
});

test('compte gratuit : aucune mention', () => {
  expect(render(false)).not.toContain('Premium');
});

test('sans compte (édition école) : aucune mention', () => {
  expect(render(true, { account: null })).not.toContain('Premium');
});
