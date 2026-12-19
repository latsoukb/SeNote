import React from 'react';

/** Le nom « SeNia » avec « Nia » en bleu, comme « Note » dans SeNote. */
const SeniaName = ({ className = '' }) => (
  <span className={className}>
    Se<span className="text-brand-500">Nia</span>
  </span>
);

export default SeniaName;
