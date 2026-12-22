import React from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { PLANS, PREMIUM_BENEFITS } from '../lib/freemium';
import CrownBadge from './CrownBadge';
import Icon from './ui/icon';

/**
 * Les trois offres en grandes cartes : Mensuel à gauche, Annuel au centre (mis en avant),
 * À vie à droite. Sur petit écran elles s'empilent, l'offre populaire en premier.
 * `selected` met une carte en évidence (page de paiement) ; `onChoose(planId)` : bouton « Choisir ».
 */
const PlanCards = ({ selected, onChoose, disabled = false, className }) => (
  <ul className={cn('grid grid-cols-1 items-stretch gap-4 md:grid-cols-3 md:gap-5', className)} aria-label="Offres">
    {PLANS.map((plan) => {
      const chosen = selected === plan.id;
      return (
        <li key={plan.id} className={cn('relative flex', plan.popular && 'order-first md:order-none')}>
          {plan.popular ? (
            <span className="absolute left-1/2 top-0 z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-brand-600 px-3 py-1 type-caption font-semibold text-white shadow-[0_2px_8px_rgb(0_0_0/0.2)]">
              Le plus populaire
            </span>
          ) : null}
          <article
            aria-label={`Offre ${plan.name}`}
            className={cn(
              'flex w-full flex-col rounded-3xl bg-ui-surface p-5 text-ui-label',
              plan.popular
                ? 'shadow-[0_0_0_2px_hsl(var(--brand-500)),0_14px_34px_rgb(0_0_0/0.12)] md:-my-3 md:py-8'
                : 'shadow-[0_0_0_0.5px_hsl(var(--ui-separator)),0_4px_14px_rgb(0_0_0/0.05)]',
              chosen && !plan.popular && 'shadow-[0_0_0_2px_hsl(var(--brand-500))]'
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
                'transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40',
                plan.popular || chosen
                  ? 'bg-brand-600 text-white active:bg-brand-700'
                  : 'bg-ui-fill/15 text-ui-label active:bg-ui-fill/25'
              )}
            >
              {chosen ? <Icon icon={Check} size="menu" /> : null}
              {chosen ? 'Choisi' : 'Choisir'}
            </motion.button>
          </article>
        </li>
      );
    })}
  </ul>
);

export default PlanCards;
