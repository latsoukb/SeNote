import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { isNativeApp } from '../lib/platform';
import {
  NATIVE_AUTH_REDIRECT,
  readStoredUser,
  supabase,
  takeWebAuthCode,
} from '../lib/supabase';
import { userMessage } from '../lib/userMessage';
import { releasePush } from '../lib/push/push';
import { refuseDuringSchool } from '../lib/kioskLock';

const AuthContext = createContext({
  enabled: false,
  ready: true,
  user: null,
  signInWithGoogle: async () => {},
  signOut: async () => {},
});

/** Nom, e-mail et photo du compte, tels que Google les fournit. */
export const accountInfo = (user) => {
  const meta = user?.user_metadata || {};
  return {
    name: meta.full_name || meta.name || user?.email || 'Mon compte',
    email: user?.email || '',
    avatarUrl: meta.avatar_url || meta.picture || null,
  };
};

/**
 * Compte Google (Supabase Auth), le même dans les deux éditions.
 *
 * Hors ligne : l'utilisateur vient du stockage local et n'est retiré que par
 * une déconnexion explicite ou un refus de Supabase (`SIGNED_OUT`), jamais par
 * un simple échec réseau. L'authentification ne touche pas aux cahiers locaux.
 */
export const AuthProvider = ({ children }) => {
  const enabled = Boolean(supabase);
  const [user, setUser] = useState(readStoredUser);
  const [ready, setReady] = useState(!enabled);

  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        releasePush().catch(() => {}); // cet appareil ne reçoit plus les messages du compte parti
      }
      else if (session?.user) setUser(session.user);
      // INITIAL_SESSION sans session (jeton périmé, pas de réseau) : on garde l'utilisateur mémorisé.
    });

    const finish = async (code) => {
      try {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) throw error;
      } catch (e) {
        toast.error('Connexion impossible', { description: userMessage(e) });
      }
    };

    (async () => {
      const code = takeWebAuthCode();
      if (code) await finish(code);
      else {
        // Jeton périmé et réseau absent ou lent : le compte mémorisé ouvre les cahiers sans attendre la réponse.
        const session = supabase.auth.getSession().catch(() => {});
        await (readStoredUser() ? Promise.race([session, new Promise((done) => setTimeout(done, 2000))]) : session);
      }
      if (!cancelled) setReady(true);
    })();

    let appListener;
    if (isNativeApp()) {
      (async () => {
        const { App } = await import('@capacitor/app');
        appListener = await App.addListener('appUrlOpen', async ({ url }) => {
          if (!url?.startsWith(NATIVE_AUTH_REDIRECT)) return;
          try {
            const { Browser } = await import('@capacitor/browser');
            await Browser.close();
          } catch {
            /* onglet déjà fermé */
          }
          const query = url.split('?')[1]?.split('#')[0] || '';
          const code = new URLSearchParams(query).get('code');
          if (code) await finish(code);
          else toast.error('Connexion annulée');
        });
      })();
    }

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
      appListener?.remove?.();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase || (await refuseDuringSchool('La connexion Google s’ouvre dans le navigateur'))) return;
    const native = isNativeApp();
    const redirectTo = native
      ? NATIVE_AUTH_REDIRECT
      : `${window.location.origin}${process.env.PUBLIC_URL || ''}/`;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      // Google garde sa propre session : sans cette demande, il reprendrait le dernier compte sans rien proposer.
      options: { redirectTo, skipBrowserRedirect: native, queryParams: { prompt: 'select_account' } },
    });
    if (error) {
      toast.error('Connexion impossible', { description: userMessage(error) });
      return;
    }
    if (native && data?.url) {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url: data.url });
    }
  }, []);

  /** Ferme la session de cet appareil seulement : les cahiers locaux restent intacts. */
  const signOut = useCallback(async () => {
    if (!supabase || (await refuseDuringSchool('Garde ta session ouverte pendant les cours'))) return;
    // Avant de fermer la session : le serveur oublie cet appareil. Sans réseau, on n'attend pas.
    await Promise.race([releasePush().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      /* la session locale est retirée quoi qu'il arrive */
    }
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ enabled, ready, user, signInWithGoogle, signOut }),
    [enabled, ready, user, signInWithGoogle, signOut]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
