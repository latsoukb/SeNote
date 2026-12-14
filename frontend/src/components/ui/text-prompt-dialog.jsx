import React, { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '@/lib/utils';
import ActionButton from './action-button';

/**
 * Petite fenêtre de saisie : renommer un cahier ou un dossier, nommer un
 * nouveau dossier. `children` ajoute des réglages sous le champ (couleur…).
 * Entrée valide ; un champ vide garde `fallback`.
 */
const TextPromptDialog = ({
  open,
  onOpenChange,
  title,
  label,
  initialValue = '',
  placeholder,
  fallback,
  confirmLabel = 'OK',
  onConfirm,
  children,
}) => {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  const submit = (e) => {
    e?.preventDefault();
    onConfirm((value.trim() || fallback || '').trim());
    onOpenChange(false);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
            inputRef.current?.select();
          }}
          className={cn(
            'material-panel fixed left-1/2 top-[38%] z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl p-6 text-ui-label outline-none',
            'duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0',
            'data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95 motion-reduce:data-[state=open]:zoom-in-100'
          )}
        >
          <form onSubmit={submit}>
            <DialogPrimitive.Title className="type-headline">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">{label || title}</DialogPrimitive.Description>
            <label className="mt-4 block">
              {label ? <span className="mb-1.5 block type-footnote text-ui-label-2">{label}</span> : null}
              <input
                ref={inputRef}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={placeholder}
                className="h-11 w-full rounded-xl bg-ui-fill/10 px-3 type-body text-ui-label outline-none ring-brand-500 placeholder:text-ui-label-3 focus-visible:ring-2"
              />
            </label>
            {children}
            <div className="mt-6 flex justify-end gap-2">
              <DialogPrimitive.Close asChild>
                <ActionButton variant="secondary">Annuler</ActionButton>
              </DialogPrimitive.Close>
              <ActionButton type="submit" variant="primary">
                {confirmLabel}
              </ActionButton>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

export default TextPromptDialog;
