import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from './AuthContext';
import { onClassChange, watchClass } from '../lib/classLive';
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

  const last = useRef(account);
  const apply = useCallback((next) => {
    // Décision de l'enseignant arrivée depuis la dernière lecture : annoncée ici aussi (l'école n'a pas de push).
    if (last.current?.user_id === next?.user_id) {
      for (const { name, status: was } of last.current?.join_requests || []) {
        if (was !== 'pending') continue;
        if (next.classes?.includes(name)) toast.success('Demande acceptée', { description: name });
        else if (next.join_requests?.some((r) => r.name === name && r.status === 'rejected')) {
          toast.error('Demande refusée', { description: name });
        }
      }
    }
    last.current = next;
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
    const unwatch = watchClass(userId);
    const off = onClassChange(refresh);
    // Un changement de niveau se voit en revenant sur l'app.
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    // Une notification arrivée (décision sur une classe) : relu sans attendre.
    const onPush = ({ data }) => data?.type === 'senote-refresh' && refresh();
    navigator.serviceWorker?.addEventListener('message', onPush);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', refresh);
    return () => {
      off();
      unwatch();
      navigator.serviceWorker?.removeEventListener('message', onPush);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', refresh);
    };
  }, [userId, refresh]);

  // Tant qu'une demande attend, la réponse est relue chaque minute.
  const waiting = account?.join_requests?.some((r) => r.status === 'pending');
  useEffect(() => {
    if (!userId || !waiting) return undefined;
    const timer = setInterval(() => document.visibilityState === 'visible' && refresh(), 60_000);
    return () => clearInterval(timer);
  }, [userId, waiting, refresh]);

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
