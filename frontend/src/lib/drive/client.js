/**
 * Appels à l'API Google Drive v3 (portée `drive.file` : uniquement les fichiers créés par SeNote).
 * Sans React ; les erreurs sortent en SyncError (network | auth | quota | notfound | server).
 */
import { SyncError } from '../sync/engine';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FIELDS = 'id,name,size,createdTime,appProperties,parents,mimeType';
/** Espace privé de l'application : rien n'y apparaît dans le Drive de l'utilisateur. */
export const HIDDEN = 'appDataFolder';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

/**
 * Sur Android, Capacitor remplace `fetch` par un client natif qui abîme les corps binaires :
 * l'API Drive acceptant le CORS, on garde le `fetch` de la WebView.
 */
const webFetch = (...args) => ((typeof window !== 'undefined' && window.CapacitorWebFetch) || fetch)(...args);

const errorFrom = async (res) => {
  const text = await res.text().catch(() => '');
  if (/storageQuotaExceeded|storage quota/i.test(text)) return new SyncError('quota', text);
  if (res.status === 404) return new SyncError('notfound', text);
  if (res.status === 429 || res.status >= 500 || /rateLimitExceeded/i.test(text)) return new SyncError('server', text);
  if (res.status === 401 || res.status === 403) return new SyncError('auth', text);
  return new SyncError('server', `Drive ${res.status} ${text}`);
};

export const createDriveClient = ({ getToken, fetchImpl = webFetch }) => {
  const send = async (url, init = {}, retry = true) => {
    const token = await getToken(!retry);
    if (!token) throw new SyncError('auth', 'no_token');
    let res;
    try {
      res = await fetchImpl(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
    } catch (e) {
      throw new SyncError('network', e?.message);
    }
    if (res.status === 401 && retry) return send(url, init, false);
    if (!res.ok) throw await errorFrom(res);
    return res;
  };

  const body = async (res, kind) => {
    try {
      return await res[kind]();
    } catch (e) {
      throw new SyncError('network', e?.message); // coupure pendant la réception
    }
  };

  const json = async (url, init) => body(await send(url, init), 'json');
  const jsonInit = (method, value) => ({ method, headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(value) });

  return {
    /** Tous les fichiers (hors corbeille Drive) portant la propriété `key` = `value`. */
    async list(props, space = 'drive') {
      const clauses = Object.entries(props).map(([k, v]) => `appProperties has { key='${k}' and value='${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' }`);
      const q = [...clauses, 'trashed=false'].join(' and ');
      const out = [];
      let pageToken = '';
      do {
        const params = new URLSearchParams({ q, spaces: space, pageSize: '1000', fields: `nextPageToken,files(${FIELDS})` });
        if (pageToken) params.set('pageToken', pageToken);
        const data = await json(`${API}/files?${params}`);
        out.push(...(data.files || []));
        pageToken = data.nextPageToken || '';
      } while (pageToken);
      return out;
    },

    createFolder: (metadata) => json(`${API}/files?fields=${FIELDS}`, jsonInit('POST', { ...metadata, mimeType: FOLDER_MIME })),

    /** Petit fichier JSON : métadonnées et contenu en un seul envoi. */
    createJson(metadata, value) {
      const boundary = `senote${Math.random().toString(36).slice(2)}`;
      const part = (content) => `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n`;
      return json(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: `${part(JSON.stringify(metadata))}${part(JSON.stringify(value))}--${boundary}--`,
      });
    },

    /** Image ou PDF : envoi « resumable » ; le fichier n'existe dans Drive qu'une fois complet. */
    async createBlob(metadata, blob) {
      const type = blob.type || 'application/octet-stream';
      const start = await send(`${UPLOAD}/files?uploadType=resumable&fields=${FIELDS}`, {
        ...jsonInit('POST', metadata),
        headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(blob.size) },
      });
      const location = start.headers.get('location');
      if (!location) throw new SyncError('server', 'upload sans adresse');
      return body(await send(location, { method: 'PUT', headers: { 'Content-Type': type }, body: blob }), 'json');
    },

    /** Renomme, déplace ou met à la Corbeille de Drive. */
    patch(id, metadata, { addParents, removeParents } = {}) {
      const params = new URLSearchParams({ fields: FIELDS });
      if (addParents) params.set('addParents', addParents);
      if (removeParents) params.set('removeParents', removeParents);
      return json(`${API}/files/${id}?${params}`, jsonInit('PATCH', metadata));
    },

    /** Remplace le contenu d'un fichier existant. */
    async updateBlob(id, blob) {
      const type = blob.type || 'application/octet-stream';
      const start = await send(`${UPLOAD}/files/${id}?uploadType=resumable&fields=${FIELDS}`, {
        method: 'PATCH',
        headers: { 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(blob.size) },
      });
      const location = start.headers.get('location');
      if (!location) throw new SyncError('server', 'upload sans adresse');
      await send(location, { method: 'PUT', headers: { 'Content-Type': type }, body: blob });
    },

    /** L'autorisation donne-t-elle accès à l'espace privé ? (les anciennes connexions : non) */
    async canHide() {
      try {
        await json(`${API}/files?${new URLSearchParams({ spaces: HIDDEN, pageSize: '1', fields: 'files(id)' })}`);
        return true;
      } catch (e) {
        if (e.kind === 'auth' && /scope|insufficient|appdata/i.test(e.message)) return false;
        throw e;
      }
    },

    readJson: async (id) => json(`${API}/files/${id}?alt=media`),
    readBlob: async (id) => body(await send(`${API}/files/${id}?alt=media`), 'blob'),
    copy: (id, metadata) => json(`${API}/files/${id}/copy?fields=${FIELDS}`, jsonInit('POST', metadata)),

    async remove(id) {
      try {
        await send(`${API}/files/${id}`, { method: 'DELETE' });
      } catch (e) {
        if (e.kind !== 'notfound') throw e;
      }
    },

    async about() {
      const data = await json(`${API}/about?fields=storageQuota,user(emailAddress,permissionId)`);
      const q = data.storageQuota || {};
      return {
        email: data.user?.emailAddress || '',
        accountId: data.user?.permissionId || '',
        usage: Number(q.usage || 0),
        limit: q.limit ? Number(q.limit) : null, // absent : espace illimité
      };
    },
  };
};
