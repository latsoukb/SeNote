import React from 'react';
import { Loader2, ScanText } from 'lucide-react';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import Icon from '../ui/icon';

/**
 * « Écriture → texte » : l'écriture choisie est lue, puis le texte est proposé à la relecture.
 * Rien n'est changé sur la page tant qu'on n'a pas choisi : remplacer l'écriture, l'ajouter à côté, ou annuler.
 */
const HandwritingSheet = ({ state, onChangeText, onReplace, onAdd, onClose, onRetry }) => {
  const open = Boolean(state);
  const working = state?.status === 'working';
  const failed = state?.status === 'error';
  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Écriture en texte"
      description={working ? 'SeNia lit ton écriture…' : failed ? undefined : 'Relis et corrige si besoin.'}
    >
      {state ? (
        <div className="pb-3">
          {state.preview ? (
            <img src={state.preview} alt="Écriture sélectionnée" draggable={false} className="mb-3 max-h-32 w-full rounded-2xl bg-white object-contain ring-1 ring-ui-separator" />
          ) : null}
          {working ? (
            <div className="flex min-h-20 items-center justify-center gap-2 text-ui-label-2" role="status">
              <Icon icon={Loader2} size="tool" className="animate-spin motion-reduce:animate-none" />
              <span className="type-callout">Lecture en cours</span>
            </div>
          ) : failed ? (
            <div className="space-y-3">
              <p className="type-callout text-ui-label" role="alert">
                {state.message}
              </p>
              <div className="flex justify-end gap-2">
                <ActionButton variant="secondary" onClick={onClose}>
                  Fermer
                </ActionButton>
                {state.retry ? (
                  <ActionButton variant="primary" icon={ScanText} onClick={onRetry}>
                    Réessayer
                  </ActionButton>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="sr-only" htmlFor="hw-text">
                Texte reconnu
              </label>
              <textarea
                id="hw-text"
                value={state.text}
                onChange={(e) => onChangeText(e.target.value)}
                rows={Math.min(8, Math.max(3, state.text.split('\n').length + 1))}
                className="field-input w-full resize-none rounded-2xl bg-ui-fill/15 px-4 py-3 type-body text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <ActionButton variant="plain" onClick={onClose}>
                  Annuler
                </ActionButton>
                <ActionButton variant="secondary" disabled={!state.text.trim()} onClick={onAdd}>
                  Ajouter à côté
                </ActionButton>
                <ActionButton variant="primary" disabled={!state.text.trim()} onClick={onReplace}>
                  Remplacer l’écriture
                </ActionButton>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </BottomSheet>
  );
};

export default HandwritingSheet;
