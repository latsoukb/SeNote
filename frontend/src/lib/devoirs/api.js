/**
 * Devoirs, côté élève : appels au serveur. Tout est décidé par `supabase/devoirs.sql` (droits, dates, retard) ;
 * les fichiers sont privés et jamais écrasés.
 */
import { supabase } from '../supabase';

const BUCKET = 'devoirs';
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

const MESSAGES = {
  copy_locked: 'Ta copie est déjà en correction : elle ne peut plus être remplacée.',
  too_late_to_replace: 'La date limite est passée : ta première copie reste celle remise.',
  not_allowed: 'Tu n’as pas accès à ce devoir.',
  class_archived: 'Cette classe est archivée.',
  devoir_archived: 'Ce devoir a été retiré par ton professeur.',
};

const fail = (error) => {
  const code = Object.keys(MESSAGES).find((c) => error?.message?.includes(c));
  throw Object.assign(new Error(code ? MESSAGES[code] : 'Impossible pour le moment. Vérifie ta connexion, puis réessaie.'), { code });
};

const rpc = async (name, args) => {
  if (!supabase) fail();
  const { data, error } = await supabase.rpc(name, args);
  if (error) fail(error);
  return data;
};

export const listDevoirs = () => rpc('devoirs_list');

const upload = async (path, blob) => {
  if (blob.size > MAX_FILE_BYTES) throw new Error('Le fichier dépasse 20 Mo.');
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'application/pdf' });
  if (error) fail(error);
  return path;
};

export const downloadFile = async (path) => {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error) fail(error);
  return data;
};

export const submitCopy = async (userId, devoirId, blob) => {
  const path = await upload(`copies/${devoirId}/${userId}/${crypto.randomUUID()}.pdf`, blob);
  return rpc('devoir_submit', { p_id: devoirId, p_path: path });
};
