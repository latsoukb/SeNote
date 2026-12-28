/**
 * Premium à vie d'une tablette d'école. L'app n'accorde rien : elle présente au serveur le jeton du lot (déposé par
 * le QR de mise en service) et l'empreinte de la tablette ; le serveur lie la tablette au premier compte Google.
 */
import { supabase } from '../supabase';
import { Kiosk } from '../../plugins/kiosk';

const KEY = 'senote-tablet-claim';
const DONE = ['granted', 'yours'];

const remembered = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
};

/** `granted`, `yours`, `taken`, `full`, `invalid`, ou null (rien à faire, ou serveur injoignable : réessayé plus tard). */
export const claimTablet = async (userId) => {
  if (!supabase || !userId) return null;
  const last = remembered();
  if (last?.userId === userId && DONE.includes(last.result)) return null;
  const { token, device } = await Kiosk.getTabletClaim();
  if (!token || !device) return null;
  const { data, error } = await supabase.rpc('claim_tablet', { p_token: token, p_device: device });
  if (error || !data) return null;
  const again = last?.userId === userId && last.result === data;
  try {
    localStorage.setItem(KEY, JSON.stringify({ userId, result: data }));
  } catch {
    /* redemandé au prochain lancement : le serveur répondra « yours » */
  }
  return again ? null : data;
};
