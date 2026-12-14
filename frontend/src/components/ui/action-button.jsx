import React from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import Icon from './icon';

const VARIANTS = {
  // Bouton principal : le seul endroit, avec l'outil actif et la sélection, où l'accent apparaît.
  primary: 'bg-brand-600 text-white active:bg-brand-700',
  secondary: 'bg-ui-fill/15 text-ui-label active:bg-ui-fill/25',
  plain: 'text-brand-600 dark:text-brand-400 active:bg-ui-fill/15',
  destructive: 'bg-ui-destructive text-white active:brightness-95',
};

/** Bouton texte de la refonte : 44 px de haut, réagit dès que le doigt se pose. */
const ActionButton = React.forwardRef(
  ({ variant = 'secondary', icon, className, children, ...props }, ref) => (
    <motion.button
      ref={ref}
      type="button"
      whileTap={{ scale: PRESS_SCALE + 0.03 }}
      transition={SPRING_PRESS}
      className={cn(
        'inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-full px-5 type-callout font-semibold outline-none',
        'transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
        'disabled:pointer-events-none disabled:opacity-40',
        VARIANTS[variant],
        className
      )}
      {...props}
    >
      {icon ? <Icon icon={icon} size="menu" /> : null}
      {children}
    </motion.button>
  )
);
ActionButton.displayName = 'ActionButton';

export default ActionButton;
