import React from 'react';
import { Crown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TIERS } from '../lib/freemium';

const COLORS = {
  monthly: 'text-[#A9622B] dark:text-[#D89258]', // bronze
  yearly: 'text-[#7C8798] dark:text-[#C9D2DE]', // argent
  lifetime: 'text-[#C9920E] dark:text-[#F2C14E]', // or
};

/** Couronne de l'offre (rien sans Premium). `decorative` : le texte voisin dit déjà l'offre. */
const CrownBadge = ({ tier, size = 14, decorative = false, className }) => {
  if (!tier || !Object.prototype.hasOwnProperty.call(TIERS, tier)) return null;
  return (
    <span
      className={cn('inline-flex shrink-0', COLORS[tier], className)}
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': TIERS[tier].label, title: TIERS[tier].label })}
    >
      <Crown size={size} aria-hidden="true" className="fill-current" />
    </span>
  );
};

export default CrownBadge;
