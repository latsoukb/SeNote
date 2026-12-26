import React from 'react';
import GeminiLogo from './GeminiLogo';

/** Pastille à côté de SeNia : la réponse vient de la clé personnelle. Avec Gemini, son logo. */
const ProviderPill = ({ provider }) => {
  // Anciens messages, sans fournisseur enregistré ou d'un fournisseur retiré.
  if (provider !== 'gemini') return <span className="font-normal text-ui-label-2"> · via ton IA</span>;
  return (
    <span className="ml-1.5 inline-block align-[-0.15em] text-[#1f1f1f] dark:text-white" title="Réponse via ton IA : Gemini">
      <span className="sr-only">via ton IA : Gemini</span>
      <GeminiLogo className="h-3.5 w-auto" />
    </span>
  );
};

export default ProviderPill;
