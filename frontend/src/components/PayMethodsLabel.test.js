import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PayMethodsLabel from './PayMethodsLabel';

test('les deux moyens de paiement sont nommés, les logos restent décoratifs', () => {
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(<PayMethodsLabel />);
  expect(root.textContent.replace(/\s+/g, ' ').trim()).toBe('Payer avec Wave ou Orange Money');
  const logos = [...root.querySelectorAll('img')];
  expect(logos).toHaveLength(2);
  logos.forEach((img) => expect(img.getAttribute('alt')).toBe(''));
});
