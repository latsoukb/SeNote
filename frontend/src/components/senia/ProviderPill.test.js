import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ProviderPill from './ProviderPill';

test.each([
  ['gemini', 'Gemini'],
  ['openai', 'ChatGPT'],
  ['anthropic', 'Claude'],
])('clé %s : pastille %s', (provider, name) => {
  const html = renderToStaticMarkup(<ProviderPill provider={provider} />);
  expect(html).toContain(name);
  expect(html).toContain('via ton IA : ');
});

test.each([undefined, 'groq', 'toString', '__proto__'])('fournisseur %s : mention simple, sans pastille', (provider) => {
  const html = renderToStaticMarkup(<ProviderPill provider={provider} />);
  expect(html).toContain('via ton IA');
  expect(html).not.toContain('rounded-full');
});
