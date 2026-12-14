import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Les quatre tailles d'icône autorisées (spec section 1 « Icônes »).
 * Le trait (1.75) est fixé pour toute l'application dans index.css (svg.lucide).
 */
export const ICON_SIZES = {
  menu: 16, // menus, à côté d'un texte
  bar: 20, // barres et listes
  tool: 24, // barre d'outils d'écriture
  empty: 40, // écrans vides
};

/** Icône Lucide à une taille de l'échelle : <Icon icon={Star} size="bar" />. */
const Icon = ({ icon: LucideIcon, size = 'bar', className, ...props }) => (
  <LucideIcon
    size={ICON_SIZES[size]}
    aria-hidden="true"
    focusable="false"
    className={cn('shrink-0', className)}
    {...props}
  />
);

export default Icon;
