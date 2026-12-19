import React from 'react';
import { useAuth } from '../context/AuthContext';
import { setActiveAccount } from '../lib/accountScope';

/**
 * Sépare les données par compte. Le compte actif est fixé avant que les enfants ne lisent le
 * stockage, et ils sont recréés (`key`) quand le compte change : un autre compte sur le même
 * appareil repart de ses propres cahiers, conversations et clé personnelle. En édition école,
 * `user` est toujours nul : rien ne change.
 */
const AccountScope = ({ children }) => {
  const { user } = useAuth();
  setActiveAccount(user?.id || null);
  return <React.Fragment key={user?.id || 'none'}>{children}</React.Fragment>;
};

export default AccountScope;
