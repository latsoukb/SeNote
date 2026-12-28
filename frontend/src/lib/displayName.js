import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Nom affiché choisi par l'utilisateur, indépendant de son adresse e-mail (les deux éditions).
 * Le serveur le garde et l'applique partout : amis, messages, groupes, classe, devoirs.
 */
const CHANGE = 'senote:display-name';
const key = (userId) => `senote-display-name:${userId}`;
const read = (userId) => {
  try {
    return (userId && localStorage.getItem(key(userId))) || '';
  } catch {
    return '';
  }
};
const remember = (userId, name) => {
  try {
    localStorage.setItem(key(userId), name || '');
  } catch {
    /* sans stockage : le serveur reste la référence */
  }
  window.dispatchEvent(new Event(CHANGE));
};
const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
};

/** Le nom choisi, tel que cet appareil le connaît ; '' si aucun. */
export const chosenName = read;

/** { name: '' tant qu'aucun nom n'est choisi, save(nom) } */
export const useDisplayName = (userId) => {
  const [name, setName] = useState(() => read(userId));
  useEffect(() => {
    setName(read(userId));
    if (!userId || !supabase) return undefined;
    const update = () => setName(read(userId));
    window.addEventListener(CHANGE, update);
    rpc('my_display_name')
      .then((n) => remember(userId, n))
      .catch(() => {});
    return () => window.removeEventListener(CHANGE, update);
  }, [userId]);
  const save = useCallback(
    async (next) => {
      const saved = await rpc('set_display_name', { p_name: next });
      remember(userId, saved);
      return saved;
    },
    [userId]
  );
  return { name, save };
};
