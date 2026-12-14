import React from 'react';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import Icon from './icon';

/**
 * Menu de la refonte (spec section 1).
 * - Il part de l'élément qui l'ouvre (transform-origin fourni par Radix) et y
 *   retourne en se fermant.
 * - Lignes de 44 px minimum, icônes de 16 px.
 * - Pour l'ouvrir par appui long sur une carte : contrôler `open` et étaler
 *   useLongPress(() => setOpen(true)) sur la carte ; le déclencheur (flèche ⌄)
 *   reste l'ancre du menu.
 */
const Menu = DropdownMenuPrimitive.Root;
const MenuTrigger = DropdownMenuPrimitive.Trigger;
const MenuGroup = DropdownMenuPrimitive.Group;
const MenuSub = DropdownMenuPrimitive.Sub;

const contentClass =
  'material-panel z-50 min-w-[14rem] overflow-hidden rounded-2xl p-1.5 text-ui-label outline-none ' +
  'origin-[--radix-dropdown-menu-content-transform-origin] ' +
  'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 ' +
  'data-[state=closed]:fade-out-0 data-[state=open]:zoom-in-90 data-[state=closed]:zoom-out-95 ' +
  'duration-200 motion-reduce:data-[state=open]:zoom-in-100 motion-reduce:data-[state=closed]:zoom-out-100';

const MenuContent = React.forwardRef(
  ({ className, sideOffset = 6, collisionPadding = 12, ...props }, ref) => (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        ref={ref}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          contentClass,
          'max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto',
          className
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  )
);
MenuContent.displayName = 'MenuContent';

const itemClass =
  'relative flex min-h-11 cursor-default select-none items-center gap-3 rounded-xl px-3 type-callout outline-none ' +
  'data-[highlighted]:bg-ui-fill/15 data-[disabled]:pointer-events-none data-[disabled]:opacity-40';

/** Ligne de menu. `destructive` : en rouge (Supprimer), toujours en dernier. */
const MenuItem = React.forwardRef(({ className, icon, destructive, children, ...props }, ref) => (
  <DropdownMenuPrimitive.Item
    ref={ref}
    className={cn(itemClass, destructive && 'text-ui-destructive', className)}
    {...props}
  >
    {icon ? <Icon icon={icon} size="menu" /> : null}
    <span className="min-w-0 flex-1 truncate">{children}</span>
  </DropdownMenuPrimitive.Item>
));
MenuItem.displayName = 'MenuItem';

const MenuSubTrigger = React.forwardRef(({ className, icon, children, ...props }, ref) => (
  <DropdownMenuPrimitive.SubTrigger
    ref={ref}
    className={cn(itemClass, 'data-[state=open]:bg-ui-fill/15', className)}
    {...props}
  >
    {icon ? <Icon icon={icon} size="menu" /> : null}
    <span className="min-w-0 flex-1 truncate">{children}</span>
    <Icon icon={ChevronRight} size="menu" className="text-ui-label-3" />
  </DropdownMenuPrimitive.SubTrigger>
));
MenuSubTrigger.displayName = 'MenuSubTrigger';

const MenuSubContent = React.forwardRef(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.SubContent
      ref={ref}
      collisionPadding={12}
      className={cn(contentClass, className)}
      {...props}
    />
  </DropdownMenuPrimitive.Portal>
));
MenuSubContent.displayName = 'MenuSubContent';

const MenuSeparator = React.forwardRef(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Separator
    ref={ref}
    className={cn('mx-3 my-1 h-px bg-ui-separator', className)}
    {...props}
  />
));
MenuSeparator.displayName = 'MenuSeparator';

/**
 * Grille de pastilles de couleur dans un menu (couverture, couleur de dossier).
 * 4 colonnes de 44 px : chaque pastille garde une zone tactile complète.
 */
const MenuSwatchGrid = ({ colors, value, onSelect, label }) => (
  <DropdownMenuPrimitive.Group aria-label={label} className="grid grid-cols-4 gap-0.5 px-1 py-1">
    {colors.map(({ id, color, name }) => (
      <DropdownMenuPrimitive.Item
        key={id}
        onSelect={() => onSelect(id)}
        aria-label={name}
        aria-checked={value === id}
        role="menuitemradio"
        className="flex h-11 w-11 items-center justify-center rounded-xl outline-none data-[highlighted]:bg-ui-fill/15"
      >
        <span
          className={cn(
            'h-7 w-7 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]',
            value === id && 'ring-2 ring-brand-500 ring-offset-2 ring-offset-[hsl(var(--ui-panel))]'
          )}
          style={{ background: color }}
        />
      </DropdownMenuPrimitive.Item>
    ))}
  </DropdownMenuPrimitive.Group>
);

/** En-tête discret du menu (ex. « 12 pages · créé le 3 mars »). */
const MenuHeader = ({ className, ...props }) => (
  <div className={cn('px-3 pb-1.5 pt-2 type-caption text-ui-label-2', className)} {...props} />
);

export {
  Menu,
  MenuTrigger,
  MenuContent,
  MenuItem,
  MenuGroup,
  MenuSub,
  MenuSubTrigger,
  MenuSubContent,
  MenuSeparator,
  MenuHeader,
  MenuSwatchGrid,
};
