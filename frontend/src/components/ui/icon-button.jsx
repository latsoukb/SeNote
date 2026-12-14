import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import Icon from './icon';

/**
 * Bouton icône de la refonte (spec section 1).
 * - Zone tactile d'au moins 44 px, quelle que soit la taille de l'icône.
 * - Réagit dès que le doigt se pose (whileTap), pas au relâchement.
 * - État actif : pastille de la couleur d'accent derrière l'icône.
 * - `label` est obligatoire : il sert d'aria-label (pas de bouton muet).
 */
const IconButton = React.forwardRef(
  (
    { icon, label, size = 'bar', active = false, destructive = false, badge, className, ...props },
    ref
  ) => (
    <motion.button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={active || undefined}
      whileTap={{ scale: PRESS_SCALE }}
      transition={SPRING_PRESS}
      className={cn(
        'relative inline-flex min-h-11 min-w-11 shrink-0 select-none items-center justify-center rounded-xl outline-none',
        'transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-brand-500',
        'disabled:pointer-events-none disabled:opacity-35',
        active
          ? 'bg-brand-500/15 text-brand-600 dark:bg-brand-400/20 dark:text-brand-300'
          : destructive
            ? 'text-ui-destructive active:bg-ui-destructive/10'
            : 'text-ui-label/85 active:bg-ui-fill/15 [@media(hover:hover)]:hover:bg-ui-fill/10',
        className
      )}
      {...props}
    >
      <Icon icon={icon} size={size} />
      {badge ? (
        <span
          className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-ui-destructive ring-2 ring-[hsl(var(--ui-bar))]"
          aria-hidden="true"
        />
      ) : null}
    </motion.button>
  )
);
IconButton.displayName = 'IconButton';

export default IconButton;
