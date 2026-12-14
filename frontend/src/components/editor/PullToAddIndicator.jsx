import React from 'react';
import { motion, useTransform } from 'framer-motion';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

const R = 22;
const CIRC = 2 * Math.PI * R;
/** Place occupée par l'indicateur depuis le bord (px) : il n'apparaît que dans l'espace libéré. */
const SPACE = 76;

/**
 * Indicateur du « tirer pour ajouter une page » : un + qui apparaît et grandit
 * avec le tirage ; l'anneau se remplit jusqu'au seuil, puis la pastille se remplit
 * de la couleur d'accent (« Relâcher pour ajouter une page »).
 */
const PullToAddIndicator = ({ progress, shift, armed, vertical }) => {
  const opacity = useTransform(progress, [0, 0.15, 1], [0, 1, 1]);
  // L'indicateur monte avec l'espace libéré sous la page : il ne la recouvre jamais.
  const follow = useTransform(shift, (s) => Math.max(0, SPACE - -s));
  const scale = useTransform(progress, [0, 1], [0.5, 1]);
  const dash = useTransform(progress, (p) => CIRC * (1 - p));

  return (
    <motion.div
      aria-hidden={!armed}
      className={cn(
        'pointer-events-none absolute z-20 flex items-center gap-3',
        vertical ? 'inset-x-0 bottom-2.5 justify-center' : 'inset-y-0 right-2.5 flex-col justify-center'
      )}
      style={{ opacity, ...(vertical ? { y: follow } : { x: follow }) }}
    >
      <motion.div className="relative h-14 w-14" style={{ scale }}>
        <svg viewBox="0 0 56 56" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="28" cy="28" r={R} fill="none" strokeWidth="3" className="stroke-ui-fill/30" />
          <motion.circle
            cx="28"
            cy="28"
            r={R}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={CIRC}
            style={{ strokeDashoffset: dash }}
            className="stroke-brand-600 dark:stroke-brand-400"
          />
        </svg>
        <span
          className={cn(
            'absolute inset-[7px] flex items-center justify-center rounded-full transition-colors duration-150',
            armed ? 'bg-brand-600 text-white' : 'bg-ui-surface text-ui-label-2 shadow-sm'
          )}
        >
          <Plus size={24} aria-hidden="true" />
        </span>
      </motion.div>
      <span
        role="status"
        className="material-panel whitespace-nowrap rounded-full px-3 py-1 type-footnote font-semibold text-ui-label"
      >
        {armed ? 'Relâcher pour ajouter une page' : 'Tirer pour ajouter une page'}
      </span>
    </motion.div>
  );
};

export default PullToAddIndicator;
