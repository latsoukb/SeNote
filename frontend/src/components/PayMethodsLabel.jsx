import React from 'react';
import waveLogo from '../assets/payments/wave.png';
import orangeMoneyLogo from '../assets/payments/orange-money.png';

/** Logo devant le nom du moyen de paiement ; les deux restent ensemble à la ligne. */
const Method = ({ logo, name }) => (
  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
    <img src={logo} alt="" width="24" height="24" className="h-6 w-6 shrink-0 rounded-md ring-1 ring-white/50" />
    {name}
  </span>
);

/** Contenu du bouton de paiement : « Payer avec Wave ou Orange Money », avec les logos. */
const PayMethodsLabel = () => (
  <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
    <span>Payer avec</span> <Method logo={waveLogo} name="Wave" /> <span>ou</span>{' '}
    <Method logo={orangeMoneyLogo} name="Orange Money" />
  </span>
);

export default PayMethodsLabel;
