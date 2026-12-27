/**
 * Messages prof → tablette (JokkoNote → SeNote), dans Supabase (`supabase/messages.sql`).
 * Une tablette n'a pas de compte : elle présente son identifiant.
 */

export const COMM_TYPES = {
  MESSAGE: 'message',
  PDF: 'pdf',
  IMAGE: 'image',
};

const DEVICE_KEY = 'senote-device-id';
const NAME_KEY = 'senote-student-name';

const supabaseUrl = () => (process.env.REACT_APP_SUPABASE_URL || '').replace(/\/$/, '');
const supabaseKey = () => process.env.REACT_APP_SUPABASE_ANON_KEY || '';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const fetchWithRetry = async (url, options = {}, retries = 3) => {
  let lastError;
  for (let attempt = 0; attempt < retries; attempt += 1) {
    try {
      const res = await fetch(url, options);
      if (res.ok) return res;
      if (res.status >= 500 && attempt < retries - 1) {
        await wait(800 * (attempt + 1));
        continue;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
      if (attempt < retries - 1) await wait(800 * (attempt + 1));
    }
  }
  throw lastError || new Error('Sync impossible');
};

export const getOrCreateDeviceId = () => {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = `dev-${crypto.randomUUID()}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return `dev-${Date.now()}`;
  }
};

export const getDeviceCode = (deviceId) =>
  (deviceId || '').replace(/^dev-/, '').slice(0, 8).toUpperCase();

export const getStoredStudentName = () => {
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
};

export const saveStoredStudentName = (name) => {
  try {
    localStorage.setItem(NAME_KEY, name.trim());
  } catch {
    /* ignore */
  }
};

export const isSyncConfigured = () => Boolean(supabaseUrl() && supabaseKey());

const rpc = async (name, args) => {
  const res = await fetchWithRetry(`${supabaseUrl()}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: supabaseKey(), 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  return res.status === 204 ? null : res.json();
};

export const fetchStudentInbox = async (deviceId) => {
  if (!isSyncConfigured()) return { enrolled: false, classIds: [], communications: [] };
  return rpc('jokko_inbox', { p_device: deviceId });
};

/** Le message avec ses fichiers, pour cette tablette seulement. */
export const fetchCommunicationDetail = async (classId, commId) => {
  if (!isSyncConfigured()) throw new Error('Sync non configuré');
  return rpc('jokko_message', { p_device: getOrCreateDeviceId(), p_class: classId, p_id: commId });
};

export const markCommunicationSeen = async (classId, commId, { deviceId, displayName }) => {
  if (!isSyncConfigured()) return;
  await rpc('jokko_seen', { p_device: deviceId, p_class: classId, p_id: commId, p_name: displayName || '' });
};
