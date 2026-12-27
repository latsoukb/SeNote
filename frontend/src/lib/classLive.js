/**
 * La classe en direct (`supabase/direct.sql`) : un numéro change, pour ce compte seul, quand un devoir, une copie,
 * une note, une demande ou un message le concerne. On relit alors les listes habituelles : rien de scolaire ne
 * passe par le canal. Sans réponse du serveur, la relecture périodique continue seule.
 */
import { supabase } from './supabase';

export const CLASS_CHANGED_EVENT = 'senote:class-changed';
const GROUP_MS = 200;
const TRIES = 4;
const REST_MS = 5 * 60_000;

export const watchClass = (userId) => {
  if (!supabase || !userId) return () => {};
  let channel = null;
  let failures = 0;
  let joined = false;
  let retry = null;
  let timer = null;
  const tell = () => {
    clearTimeout(timer);
    timer = setTimeout(() => window.dispatchEvent(new CustomEvent(CLASS_CHANGED_EVENT)), GROUP_MS);
  };
  const close = () => {
    const old = channel;
    channel = null;
    if (old) supabase.removeChannel(old);
  };
  const open = () => {
    failures = 0;
    const mine = supabase
      .channel(`classe:${userId}`, { config: { private: true } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'class_signals', filter: `user_id=eq.${userId}` }, tell);
    channel = mine;
    mine.subscribe((status) => {
      if (channel !== mine) return;
      if (status === 'SUBSCRIBED') {
        failures = 0;
        if (joined) tell(); // reconnecté : ce qui est passé pendant la coupure est relu
        joined = true;
      } else if ((failures += 1) >= TRIES) {
        // Serveur sans direct.sql, ou réseau qui bloque : inutile d'insister à chaque seconde.
        close();
        retry = setTimeout(open, REST_MS);
      }
    });
  };
  open();
  return () => {
    clearTimeout(retry);
    clearTimeout(timer);
    close();
  };
};

/** Appelle `action` à chaque changement ; rend de quoi arrêter. */
export const onClassChange = (action) => {
  window.addEventListener(CLASS_CHANGED_EVENT, action);
  return () => window.removeEventListener(CLASS_CHANGED_EVENT, action);
};
