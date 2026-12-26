import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ProviderPill from './ProviderPill';

test('clé Gemini : logo en couleurs, et le nom pour les lecteurs d’écran', () => {
  const html = renderToStaticMarkup(<ProviderPill provider="gemini" />);
  expect(html).toContain('<svg');
  expect(html).toContain('via ton IA : Gemini');
  ['#f74646', '#fbbc05', '#0ebc5f', '#3186ff'].forEach((c) => expect(html).toContain(c));
});

test('deux pastilles à l’écran : des dégradés aux identifiants distincts', () => {
  const html = renderToStaticMarkup(
    <>
      <ProviderPill provider="gemini" />
      <ProviderPill provider="gemini" />
    </>
  );
  const ids = [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map((m) => m[1]);
  expect(ids).toHaveLength(6);
  expect(new Set(ids).size).toBe(6);
});

test.each([undefined, 'groq', 'openai', 'anthropic', 'toString', '__proto__'])('fournisseur %s : mention simple, sans logo', (provider) => {
  const html = renderToStaticMarkup(<ProviderPill provider={provider} />);
  expect(html).toContain('via ton IA');
  expect(html).not.toContain('<svg');
});
