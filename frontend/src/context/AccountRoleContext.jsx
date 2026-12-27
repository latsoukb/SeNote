import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { changeRole, chooseRole, fetchAccount, joinClass, readCachedAccount } from '../lib/roles';

const AccountRoleContext = createContext({ account: null, status: 'none' });

/**
 * Rôle et classe du compte connecté. `status` : `none` (sans compte), `loading`, `ready`,
 * `unavailable` (serveur injoignable et rien en mémoire : l'app reste utilisable).
 */
export const AccountRoleProvider = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id || null;
  const [account, setAccount] = useState(() => readCachedAccount(userId));
  const [status, setStatus] = useState(() => (!userId ? 'none' : readCachedAccount(userId) ? 'ready' : 'loading'));

  const apply = useCallback((next) => {
    setAccount(next);
    setStatus('ready');
    return next;
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      apply(await fetchAccount());
    } catch {
      setStatus((s) => (s === 'ready' ? s : 'unavailable'));
    }
  }, [userId, apply]);

  useEffect(() => {
    if (!userId) return undefined;
    refresh();
    // La validation d'un enseignant ou un changement de niveau se voit en revenant sur l'app.
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    // Une notification arrivée (demande d'enseignant, décision) : relu sans attendre.
    const onPush = ({ data }) => data?.type === 'senote-refresh' && refresh();
    navigator.serviceWorker?.addEventListener('message', onPush);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refresh);
    return () => {
      navigator.serviceWorker?.removeEventListener('message', onPush);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refresh);
    };
  }, [userId, refresh]);

  const value = useMemo(
    () => ({
      account,
      status,
      refresh,
      choose: async (role) => apply(await chooseRole(role)),
      change: async (role) => apply(await changeRole(account?.role, role).catch(async (e) => {
        await refresh();
        throw e;
      })),
      join: async (code) => apply(await joinClass(code)),
    }),
    [account, status, refresh, apply]
  );

  return <AccountRoleContext.Provider value={value}>{children}</AccountRoleContext.Provider>;
};

export const useAccountRole = () => useContext(AccountRoleContext);
