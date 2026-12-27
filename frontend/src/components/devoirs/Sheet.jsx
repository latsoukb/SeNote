import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';

/** Fenêtre d'un devoir : plein écran sur téléphone, centrée ailleurs, et qui défile. */
const Sheet = ({ title, onClose, children }) => (
  <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <Dialog.Content
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="fixed inset-0 z-50 flex flex-col bg-ui-surface text-ui-label outline-none sm:inset-auto sm:left-1/2 sm:top-1/2 sm:max-h-[88dvh] sm:w-[36rem] sm:max-w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:shadow-2xl"
      >
        <header className="flex items-center gap-2 border-b border-ui-separator/70 py-2 pl-5 pr-2">
          <Dialog.Title className="min-w-0 flex-1 truncate type-headline">{title}</Dialog.Title>
          <Dialog.Close aria-label="Fermer" className="flex h-11 w-11 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
            <X size={20} aria-hidden="true" />
          </Dialog.Close>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);

export const field = 'min-h-11 w-full rounded-xl bg-ui-fill/15 px-3 type-body text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

export default Sheet;
