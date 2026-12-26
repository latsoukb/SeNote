/** Logique pure des amis et de la messagerie (testée). */

const CODE = /^[A-HJ-NP-Z2-9]{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Ce que l'utilisateur a tapé : une adresse e-mail, un code d'ami, ou rien d'exploitable. */
export const parseLookup = (input) => {
  const q = String(input || '').trim();
  if (!q) return null;
  if (q.includes('@')) return EMAIL.test(q) && q.length <= 254 ? { kind: 'email', value: q } : null;
  const code = q.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return CODE.test(code) ? { kind: 'code', value: code } : null;
};

/** ABCDEFGH → ABCD-EFGH */
export const formatFriendCode = (code = '') => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';

/** Messages d'erreur lisibles pour les erreurs renvoyées par les fonctions SQL. */
const ERRORS = {
  rate_limited: 'Trop d’essais en peu de temps. Réessaie dans une minute.',
  not_allowed: 'Tu ne peux écrire qu’à tes amis.',
  too_many_friends: 'Tu as atteint la limite de 200 amis.',
  too_many_requests: 'Trop de demandes en attente. Attends des réponses avant d’en envoyer d’autres.',
  too_many_shares: 'Trop de partages en attente. Attends que tes amis les ouvrent.',
  too_big: 'Ce cahier est trop volumineux pour être partagé (25 Mo au maximum).',
  invalid_message: 'Le message est vide ou trop long (2 000 caractères au maximum).',
  invalid_target: 'Cette personne est introuvable.',
  not_found: 'Cette demande n’existe plus.',
  file_missing: 'L’envoi du fichier a échoué. Réessaie.',
};
export const friendlyError = (err, fallback = 'Une erreur est survenue. Réessaie.') => {
  const text = String(err?.message || err || '');
  const key = Object.keys(ERRORS).find((k) => text.includes(k));
  if (key) return ERRORS[key];
  if (/Failed to fetch|NetworkError|network/i.test(text)) return 'Pas de connexion. Réessaie quand tu es en ligne.';
  return fallback;
};

/** Sépare les lignes de list_friends en amis, demandes reçues et demandes envoyées. */
export const splitFriends = (rows = []) => ({
  friends: rows.filter((r) => r.status === 'accepted'),
  incoming: rows.filter((r) => r.status === 'pending' && r.direction === 'in'),
  outgoing: rows.filter((r) => r.status === 'pending' && r.direction === 'out'),
});

/** Ajoute des messages à une liste : sans doublon, du plus ancien au plus récent. */
export const mergeMessages = (list = [], incoming = []) => {
  const byId = new Map(list.map((m) => [m.id, m]));
  incoming.forEach((m) => byId.set(m.id, { ...byId.get(m.id), ...m }));
  return [...byId.values()].sort((a, b) => {
    const d = Date.parse(a.created_at) - Date.parse(b.created_at);
    return d || String(a.id).localeCompare(String(b.id));
  });
};

/** Un message vient d'arriver : la liste des discussions se met à jour sans attendre le serveur. */
export const applyIncoming = (conversations = [], msg, read = false) => {
  const old = conversations.find((c) => c.user_id === msg.sender_id);
  if (old && Date.parse(old.last_at) >= Date.parse(msg.created_at)) return conversations;
  const next = {
    user_id: msg.sender_id,
    last_body: msg.body,
    last_at: msg.created_at,
    last_from_me: false,
    unread: read ? 0 : (old?.unread || 0) + 1,
  };
  return [next, ...conversations.filter((c) => c !== old)];
};

/** Nombre total de messages non lus. */
export const totalUnread = (conversations = []) => conversations.reduce((n, c) => n + (c.unread || 0), 0);

/** Heure d'un message : « 14:05 », « hier », « 12 mars ». */
export const formatMessageTime = (iso, now = Date.now()) => {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const n = new Date(now);
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(n) - startOf(d)) / 86_400_000);
  if (days <= 0) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (days === 1) return 'hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

/** Positions (en %, centre 50/50) de n visages répartis sur un cercle, le premier en haut. */
export const ringPositions = (n, radius = 38) =>
  Array.from({ length: n }, (_, i) => {
    const a = (-Math.PI / 2) + (2 * Math.PI * i) / n;
    return { x: 50 + radius * Math.cos(a), y: 50 + radius * Math.sin(a) };
  });

/** Plafond de cahiers envoyés d'un coup (un dossier). */
export const MAX_FOLDER_SHARE = 10;
