import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING, SPRING_PRESS } from '@/lib/motion';
import { PLANS, PREMIUM_BENEFITS } from '../lib/freemium';
import CrownBadge from './CrownBadge';
import Icon from './ui/icon';

/** Position d'une carte : au repos, avancée, ou en retrait quand une autre avance. */
const DEPTH = {
  rest: { scale: 1, y: 0, opacity: 1 },
  front: { scale: 1.035, y: -8, opacity: 1 },
  back: { scale: 0.965, y: 0, opacity: 0.72 },
};

/**
 * Les trois offres en grandes cartes, à égalité : Mensuel, Annuel, À vie (empilées sur petit écran).
 * La carte survolée, touchée, atteinte au clavier ou choisie avance ; les autres reculent.
 * `selected` : offre choisie (page de paiement) ; `onChoose(planId)` : bouton « Choisir ».
 */
const PlanCards = ({ selected, onChoose, disabled = false, className }) => {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(null);
  const [touched, setTouched] = useState(null);
  const active = hovered ?? touched ?? selected ?? null;
  // Le survol n'existe qu'à la souris : au doigt, la carte reste avancée après le toucher.
  const hover = (id) => (e) => e.pointerType === 'mouse' && setHovered(id);

  return (
    <ul className={cn('grid grid-cols-1 items-stretch gap-4 md:grid-cols-3 md:gap-5', className)} aria-label="Offres">
      {PLANS.map((plan) => {
        const chosen = selected === plan.id;
        const depth = active === null ? 'rest' : active === plan.id ? 'front' : 'back';
        const { opacity, ...move } = DEPTH[depth];
        return (
          <motion.li
            key={plan.id}
            data-depth={depth}
            className={cn('relative flex', depth === 'front' && 'z-10')}
            initial={false}
            // « Moins d'animations » : plus de déplacement, seulement le fondu et l'ombre.
            animate={reduced ? { opacity } : { opacity, ...move }}
            transition={SPRING}
            onPointerEnter={hover(plan.id)}
            onPointerLeave={hover(null)}
            onPointerDown={() => setTouched(plan.id)}
            onFocus={() => setTouched(plan.id)}
          >
            <article
              aria-label={`Offre ${plan.name}`}
              className={cn(
                'flex w-full flex-col rounded-3xl bg-ui-surface p-5 text-ui-label transition-shadow duration-300',
                depth === 'front'
                  ? 'shadow-[0_0_0_2px_hsl(var(--brand-500)),0_18px_40px_rgb(0_0_0/0.16)]'
                  : 'shadow-[0_0_0_0.5px_hsl(var(--ui-separator)),0_4px_14px_rgb(0_0_0/0.05)]'
              )}
            >
              <h3 className="flex items-center gap-2 type-headline">
                <CrownBadge tier={plan.id} size={18} />
                {plan.name}
              </h3>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-1.5">
                <span className="text-[2rem] font-bold leading-none tracking-[-0.02em] tabular-nums">{plan.price}</span>
                {plan.period.startsWith('/') ? <span className="type-callout text-ui-label-2">{plan.period}</span> : null}
              </p>
              <p className="mt-1.5 type-footnote text-ui-label-2">{plan.perMonth}</p>
              {plan.extra !== plan.note ? <p className="type-footnote text-ui-label-2">{plan.extra}</p> : null}

              <ul className="my-5 flex-1 space-y-2.5" aria-label={`Avantages de l’offre ${plan.name}`}>
                {PREMIUM_BENEFITS.map((b) => (
                  <li key={b} className="flex items-start gap-2.5 type-callout">
                    <Icon icon={Check} size="menu" className="mt-[3px] text-brand-600" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>

              <motion.button
                type="button"
                whileTap={{ scale: PRESS_SCALE + 0.03 }}
                transition={SPRING_PRESS}
                disabled={disabled}
                aria-pressed={selected !== undefined ? chosen : undefined}
                onClick={() => onChoose(plan.id)}
                className={cn(
                  'inline-flex min-h-11 w-full select-none items-center justify-center gap-2 rounded-full px-5 type-callout font-semibold outline-none',
                  'transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40',
                  depth === 'front'
                    ? 'bg-brand-600 text-white active:bg-brand-700'
                    : 'bg-ui-fill/15 text-ui-label active:bg-ui-fill/25'
                )}
              >
                {chosen ? <Icon icon={Check} size="menu" /> : null}
                {chosen ? 'Choisi' : 'Choisir'}
              </motion.button>
            </article>
          </motion.li>
        );
      })}
    </ul>
  );
};

export default PlanCards;
