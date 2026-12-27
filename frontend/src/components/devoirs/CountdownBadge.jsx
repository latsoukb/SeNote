import React from 'react';
import { cn } from '@/lib/utils';
import { TONES } from '../../lib/devoirs/status';

/** Compte à rebours : blanc (du temps), jaune (proche), rouge (urgent), vert (remis). */
const CountdownBadge = ({ state, className }) => (
  <span data-tone={state.tone} className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 type-caption font-semibold tabular-nums', TONES[state.tone], className)}>
    {state.label}
  </span>
);

export default CountdownBadge;
