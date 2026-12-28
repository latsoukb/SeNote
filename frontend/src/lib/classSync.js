/**
 * Messages de l'enseignant (`supabase/messages.sql`) : un élève connecté et accepté lit ceux de ses classes.
 */

import { supabase } from './supabase';

export const COMM_TYPES = {
  MESSAGE: 'message',
  PDF: 'pdf',
  IMAGE: 'image',
};

const supabaseUrl = () => (process.env.REACT_APP_SUPABASE_URL || '').replace(/\/$/, '');
const supabaseKey = () => process.env.REACT_APP_SUPABASE_ANON_KEY || '';

export const isSyncConfigured = () => Boolean(supabaseUrl() && supabaseKey());

const accountRpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw Object.assign(new Error('Messages indisponibles'), { missing: error.code === 'PGRST202' });
  return data;
};
/** Serveur plus ancien que l'application : aucun message, sans alerte. */
export const fetchAccountMessages = () =>
  accountRpc('my_class_messages').catch((e) => {
    if (e.missing) return [];
    throw e;
  });

/** Le message avec ses fichiers, pour ce compte seulement. */
export const fetchCommunicationDetail = async (comm) => accountRpc('my_class_message', { p_id: comm.id });

export const markCommunicationSeen = (comm) => accountRpc('my_class_message_seen', { p_id: comm.id });
