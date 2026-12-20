import { friendlyError } from '../friends/logic';

const ERRORS = {
  not_friends: 'Tu ne peux inviter que tes amis.',
  too_many_members: 'Un cahier partagé accepte 8 personnes au plus.',
  too_many_notebooks: 'Tu as atteint la limite de 50 cahiers partagés.',
  notebook_full: 'Ce cahier est plein : il ne peut plus recevoir d’éléments.',
  invalid_role: 'Ce droit n’existe pas.',
  not_allowed: 'Tu n’as pas ce droit sur ce cahier.',
  not_found: 'Ce cahier n’est plus partagé, ou l’invitation n’existe plus.',
};

/** Messages lisibles pour les erreurs des fonctions SQL du partage de cahiers. */
export const collabError = (err, fallback) => {
  const text = String(err?.message || err || '');
  const key = Object.keys(ERRORS).find((k) => text.includes(k));
  return key ? ERRORS[key] : friendlyError(err, fallback);
};
