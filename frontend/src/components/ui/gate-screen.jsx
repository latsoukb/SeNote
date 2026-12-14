import React from 'react';
import { cn } from '@/lib/utils';
import Logo from '../Logo';
import ActionButton from './action-button';

/**
 * Écran de code (accès bêta, verrou de la tablette) : une carte au centre,
 * un champ de code et un bouton. Partagé pour que les deux se ressemblent.
 */
const GateScreen = ({ title, description, value, onChange, onSubmit, error, placeholder, submitLabel, inputProps, fixed }) => (
  <div
    className={cn(
      'flex items-center justify-center bg-ui-canvas px-4 text-ui-label',
      fixed ? 'fixed inset-0 z-[100]' : 'min-h-dvh'
    )}
  >
    <form
      onSubmit={onSubmit}
      className="material-panel w-full max-w-sm rounded-3xl p-8 text-center"
    >
      <div className="mb-6 flex justify-center">
        <Logo size="md" />
      </div>
      <h1 className="type-title">{title}</h1>
      <p className="mb-6 mt-1 type-callout text-ui-label-2">{description}</p>
      <input
        type="password"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoFocus
        aria-invalid={error || undefined}
        className={cn(
          'mb-3 h-12 w-full rounded-xl bg-ui-fill/10 px-3 text-center text-lg tracking-[0.3em] text-ui-label outline-none placeholder:tracking-normal placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500',
          error && 'ring-2 ring-ui-destructive'
        )}
        {...inputProps}
      />
      {error ? <p className="mb-3 type-footnote text-ui-destructive">Code incorrect. Réessaie.</p> : null}
      <ActionButton type="submit" variant="primary" className="w-full">
        {submitLabel}
      </ActionButton>
    </form>
  </div>
);

export default GateScreen;
