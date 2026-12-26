import React, { useId, useRef } from 'react';
import EntryScreen from '../entry/EntryScreen';
import ActionButton from './action-button';

/**
 * Écran de code (accès de l'école, verrou de la tablette) : un champ et un bouton, sur le même écran d'entrée
 * que la connexion. Rien n'est signalé en erreur tant qu'un code n'a pas été envoyé.
 */
const GateScreen = ({ title, description, value, onChange, onSubmit, error, label, submitLabel, inputProps, fixed, footer }) => {
  const id = useId();
  const field = useRef(null);
  const submit = (e) => {
    e.preventDefault();
    if (!value.trim()) {
      field.current?.focus();
      return;
    }
    onSubmit(e);
    field.current?.select();
  };
  return (
    <EntryScreen as="form" fixed={fixed} footer={footer} onSubmit={submit} noValidate>
      {title ? <h2 className="entry-text type-headline">{title}</h2> : null}
      {description ? <p className={`${title ? 'mt-1' : 'entry-text'} type-body text-ui-label-2`}>{description}</p> : null}
      <label htmlFor={id} className="entry-action mb-1.5 block type-footnote font-semibold text-ui-label-2">
        {label}
      </label>
      <input
        ref={field}
        id={id}
        type="password"
        value={value}
        onChange={onChange}
        autoFocus
        aria-invalid={error || undefined}
        aria-describedby={error ? `${id}-erreur` : undefined}
        className="entry-field"
        {...inputProps}
      />
      {error ? (
        <p id={`${id}-erreur`} role="alert" className="mt-2 type-footnote text-ui-destructive">
          Ce code n’est pas le bon. Vérifie-le, puis réessaie.
        </p>
      ) : null}
      <ActionButton type="submit" variant="primary" className="entry-cta mt-4 w-full">
        {submitLabel}
      </ActionButton>
    </EntryScreen>
  );
};

export default GateScreen;
