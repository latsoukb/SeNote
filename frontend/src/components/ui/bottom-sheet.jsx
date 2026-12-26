import React from 'react';
import { Drawer } from 'vaul';
import { cn } from '@/lib/utils';

/**
 * Feuille qui monte du bas (spec section 1). Basée sur vaul : elle suit le
 * doigt et se ferme si on la jette vers le bas (l'élan décide), sinon elle
 * revient en place. Voile sombre derrière : c'est une tâche à part.
 *
 * Usage :
 *   <BottomSheet open={open} onOpenChange={setOpen} title="Nouveau cahier"
 *     footer={<Button>Créer</Button>}>…</BottomSheet>
 */
const BottomSheet = ({
  open,
  onOpenChange,
  title,
  description,
  footer,
  children,
  className,
  bodyClassName,
}) => (
  <Drawer.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground={false} noBodyStyles>
    <Drawer.Portal>
      <Drawer.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <Drawer.Content
        className={cn(
          'material-panel fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-[40rem] flex-col rounded-t-[1.75rem] text-ui-label outline-none',
          'pb-[env(safe-area-inset-bottom,0px)]',
          className
        )}
      >
        <Drawer.Handle className="!mt-2.5 !h-1.5 !w-10 !bg-ui-fill/35" />
        <div className="shrink-0 px-6 pb-3 pt-3">
          <Drawer.Title className="type-title">{title}</Drawer.Title>
          {description ? (
            <Drawer.Description className="mt-1 type-footnote text-ui-label-2">
              {description}
            </Drawer.Description>
          ) : (
            <Drawer.Description className="sr-only">{title}</Drawer.Description>
          )}
        </div>
        <div data-sheet-body className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4', bodyClassName)}>
          {children}
        </div>
        {footer ? (
          <div className="flex shrink-0 justify-end gap-2 border-t border-ui-separator/70 px-6 py-3">
            {footer}
          </div>
        ) : null}
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>
);

export default BottomSheet;
