/**
 * Administration : appels au serveur. `supabase/admin.sql` refuse tout compte qui n'est pas administrateur ;
 * rien ici ne donne un droit.
 */
import { supabase } from '../supabase';

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (!error) return data;
  if (error.message?.includes('not_admin')) throw new Error('Réservé à l’administrateur.');
  if (error.message?.includes('request_gone')) throw new Error('Cette demande a été retirée par son auteur.');
  throw new Error('Impossible pour le moment. Vérifie ta connexion, puis réessaie.');
};

export const fetchOverview = () => rpc('admin_overview');
export const decideTeacher = (userId, approve) => rpc('admin_decide_teacher', { p_user: userId, p_approve: approve });
export const revokeTeacher = (userId) => rpc('admin_revoke_teacher', { p_user: userId });
export const decideDocument = (id, publish) => rpc('admin_document', { p_id: id, p_publish: publish });
export const closeReport = (id) => rpc('admin_close_report', { p_id: id });

/** Adresse temporaire (5 minutes) d'un document signalé. */
export const documentUrl = async (path) => {
  const { data, error } = await supabase.storage.from('library').createSignedUrl(path, 300);
  if (error) throw new Error('Document illisible pour le moment.');
  return data.signedUrl;
};
