import React from 'react';

const NAMES = { gemini: 'Gemini', openai: 'ChatGPT', anthropic: 'Claude' };

/** Pastille à côté de SeNia : la réponse vient de la clé personnelle, chez ce fournisseur. */
const ProviderPill = ({ provider }) => {
  const name = Object.prototype.hasOwnProperty.call(NAMES, provider) ? NAMES[provider] : null;
  // Anciens messages, sans fournisseur enregistré.
  if (!name) return <span className="font-normal text-ui-label-2"> · via ton IA</span>;
  return (
    <span
      className="ml-1.5 inline-block rounded-full bg-ui-fill/15 px-2 align-middle type-caption font-medium text-ui-label-2"
      title={`Réponse via ton IA : ${name}`}
    >
      <span className="sr-only">via ton IA : </span>
      {name}
    </span>
  );
};

export default ProviderPill;
