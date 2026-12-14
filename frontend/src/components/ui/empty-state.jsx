import React from 'react';
import { cn } from '@/lib/utils';
import Icon from './icon';

/**
 * Écran vide unique de l'application (spec section 7) : icône de 40 px,
 * un titre, une phrase et, si utile, une action (un <ActionButton>).
 */
const EmptyState = ({ icon, title, children, action, className }) => (
  <div
    className={cn(
      'flex flex-col items-center justify-center px-6 py-16 text-center text-ui-label',
      className
    )}
  >
    {icon ? <Icon icon={icon} size="empty" className="mb-4 text-ui-label-3" /> : null}
    <p className="type-headline">{title}</p>
    {children ? (
      <p className="mt-1.5 max-w-xs type-callout text-ui-label-2">{children}</p>
    ) : null}
    {action ? <div className="mt-5">{action}</div> : null}
  </div>
);

export default EmptyState;
