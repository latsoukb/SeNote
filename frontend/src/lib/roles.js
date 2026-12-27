/**
 * Rôle du compte Google (élève ou autre) et classe rejointe. Tout est décidé par le serveur
 * (`supabase/roles.sql`) : l'app ne fait qu'afficher et demander. La copie locale sert hors ligne.
 */
import { supabase } from './supabase';

export const ROLES = [
  { id: 'student', label: 'Élève', detail: 'SeNia t’aide selon ton niveau, sans jamais donner la solution.' },
  { id: 'other', label: 'Autre', detail: 'Usage libre. SeNia guide aussi sans donner la solution.' },
];
export const roleLabel = (id) => ROLES.find((r) => r.id === id)?.label || '';

const KEY = 'senote-account';

/** Les comptes d'avant 2.26 pouvaient porter un troisième rôle : il vaut « autre ». */
const known = (account) => (account?.role && !roleLabel(account.role) ? { ...account, role: 'other' } : account);

export const readCachedAccount = (userId) => {
  try {
    const cached = JSON.parse(localStorage.getItem(KEY) || 'null');
    return userId && cached?.user_id === userId ? known(cached) : null;
  } catch {
    return null;
  }
};

const remember = (data) => {
  const account = known(data);
  try {
    localStorage.setItem(KEY, JSON.stringify(account));
  } catch {
    /* sans copie locale : redemandé au prochain lancement */
  }
  return account;
};

const MESSAGES = {
  role_already_chosen: 'Ton rôle est déjà choisi. Tu peux le changer dans les Réglages.',
  role_changed_elsewhere: 'Ton rôle a changé sur un autre appareil. Vérifie-le, puis recommence.',
  class_not_found: 'Aucune classe avec ce code. Vérifie-le avec ton enseignant.',
  role_missing: 'Choisis d’abord ton rôle.',
  own_class: 'C’est ta propre classe.',
  too_many_requests: 'Tu as déjà dix demandes en attente.',
};

const call = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    const code = Object.keys(MESSAGES).find((c) => error.message?.includes(c));
    throw Object.assign(new Error(code ? MESSAGES[code] : 'Impossible pour le moment. Vérifie ta connexion, puis réessaie.'), { code });
  }
  return remember(data);
};

export const fetchAccount = () => call('my_account');
export const chooseRole = (role) => call('choose_role', { p_role: role });
export const changeRole = (from, to) => call('change_role', { p_from: from, p_to: to });
export const joinClass = (code) => call('join_class', { p_code: code });
