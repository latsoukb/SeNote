import React from 'react';
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import { cn } from '@/lib/utils';
import ActionButton from './action-button';

/**
 * Confirmation, réservée aux suppressions définitives (spec section 1).
 * Tout ce qui peut être annulé passe par notifyUndo, jamais par ici.
 * - `title` dit précisément ce qui sera perdu (« Supprimer définitivement 3 cahiers ? »).
 * - Le bouton de confirmation est rouge et porte le nom de l'action.
 * - « Annuler » reçoit le focus par défaut (Radix AlertDialog).
 */
const ConfirmDialog = ({
  open,
  onOpenChange,
  title,
  description = 'Cette action est irréversible.',
  confirmLabel,
  onConfirm,
  cancelLabel = 'Annuler',
}) => (
  <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Overlay
        className="fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0"
      />
      <AlertDialogPrimitive.Content
        className={cn(
          'material-panel fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl p-6 text-ui-label outline-none',
          'duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0',
          'data-[state=open]:zoom-in-95 data-[state=closed]:zoom-out-95 motion-reduce:data-[state=open]:zoom-in-100'
        )}
      >
        <AlertDialogPrimitive.Title className="type-headline">{title}</AlertDialogPrimitive.Title>
        <AlertDialogPrimitive.Description className="mt-2 type-callout text-ui-label-2">
          {description}
        </AlertDialogPrimitive.Description>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <AlertDialogPrimitive.Cancel asChild>
            <ActionButton variant="secondary">{cancelLabel}</ActionButton>
          </AlertDialogPrimitive.Cancel>
          <AlertDialogPrimitive.Action asChild>
            <ActionButton variant="destructive" onClick={onConfirm}>
              {confirmLabel}
            </ActionButton>
          </AlertDialogPrimitive.Action>
        </div>
      </AlertDialogPrimitive.Content>
    </AlertDialogPrimitive.Portal>
  </AlertDialogPrimitive.Root>
);

export default ConfirmDialog;
