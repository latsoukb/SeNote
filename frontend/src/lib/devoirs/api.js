/**
 * Devoirs : appels au serveur. Tout est décidé par `supabase/devoirs.sql` (droits, dates, retard) ;
 * les fichiers sont privés et jamais écrasés.
 */
import { supabase } from '../supabase';

const BUCKET = 'devoirs';
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

const MESSAGES = {
  not_a_teacher: 'Ton compte enseignant n’est pas validé.',
  class_not_found: 'Classe introuvable.',
  title_missing: 'Donne un titre.',
  due_in_past: 'La date limite doit être dans le futur.',
  copy_locked: 'Ta copie est déjà en correction : elle ne peut plus être remplacée.',
  too_late_to_replace: 'La date limite est passée : ta première copie reste celle remise.',
  copy_changed: 'L’élève a remis une nouvelle copie. Rouvre-la avant de la noter.',
  bad_mark: 'Note hors barème.',
  not_allowed: 'Tu n’as pas accès à ce devoir.',
  class_archived: 'Cette classe est archivée.',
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
export const teacherClasses = () => rpc('teacher_classes');
export const copiesOf = (id) => rpc('devoir_copies_of', { p_id: id });
export const updateDevoir = (id, { title, instructions, due }) =>
  rpc('devoir_update', { p_id: id, p_title: title, p_instructions: instructions, p_due: due });
export const returnCopies = (id, student = null) => rpc('devoir_return', { p_id: id, p_student: student });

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

export const createDevoir = async (userId, { classId, title, instructions, due, file, fileName, max }) => {
  const path = file ? await upload(`sujets/${userId}/${crypto.randomUUID()}.pdf`, file) : null;
  return rpc('devoir_create', {
    p_class: classId,
    p_title: title,
    p_instructions: instructions,
    p_due: due,
    p_path: path,
    p_file_name: fileName || null,
    p_max: max,
  });
};

export const submitCopy = async (userId, devoirId, blob) => {
  const path = await upload(`copies/${devoirId}/${userId}/${crypto.randomUUID()}.pdf`, blob);
  return rpc('devoir_submit', { p_id: devoirId, p_path: path });
};

export const gradeCopy = async (devoirId, studentId, { version, mark, comment, corrected }) => {
  const path = corrected ? await upload(`corriges/${devoirId}/${studentId}/${crypto.randomUUID()}.pdf`, corrected) : null;
  return rpc('devoir_grade', { p_id: devoirId, p_student: studentId, p_version: version, p_mark: mark, p_comment: comment, p_corrected: path });
};

/** Les fichiers d'abord (le droit de les effacer vient du devoir), puis le devoir et ses copies. */
export const deleteDevoir = async (id) => {
  const files = await rpc('devoir_files', { p_id: id });
  if (files.length) {
    const { error } = await supabase.storage.from(BUCKET).remove(files);
    if (error) fail(error);
  }
  return rpc('devoir_delete', { p_id: id });
};
