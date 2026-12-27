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
  invalid_name: 'Ce nom ne convient pas : de 2 à 40 caractères, sans « @ ».',
  invalid_group: 'Choisis au moins un ami, et 31 au maximum.',
  group_full: 'Un groupe compte 32 personnes au maximum.',
  'row-level security': 'Tu as envoyé beaucoup de photos et de vocaux aujourd’hui. Réessaie demain.',
  not_in_group: 'Tu ne fais plus partie de ce groupe.',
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
  incoming.forEach((m) => {
    const old = byId.get(m.id);
    const next = { ...old, ...m };
    // Une réponse arrivée en retard ne retire pas un accusé déjà reçu.
    if (old?.delivered_at && !m.delivered_at) next.delivered_at = old.delivered_at;
    if (old?.read_at && !m.read_at) next.read_at = old.read_at;
    if (old?.kind === 'deleted') Object.assign(next, { kind: 'deleted', body: old.body, media_path: null, reply_to: null });
    byId.set(m.id, next);
  });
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

/* ── Messagerie ── */

/** Une erreur du réseau (ou le plafond d'envoi) : le message reste en attente et repartira tout seul. */
export const isRetryable = (err) => {
  const text = String(err?.message || err || '');
  return /rate_limited|Failed to fetch|NetworkError|network|Load failed|timeout|fetch/i.test(text) || err?.status >= 500;
};

/** Identifiant donné par l'appareil : un message renvoyé après une coupure n'arrive qu'une fois. */
export const newClientId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (Number(c) ^ (Math.floor(Math.random() * 256) & (15 >> (Number(c) / 4)))).toString(16)
  );
};

const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
const clock = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const formatClock = (iso) => clock(new Date(iso));

/** Séparateur d'un fil : « Aujourd’hui », « Hier », « lundi », « 12 mars 2025 ». */
export const dayLabel = (iso, now = Date.now()) => {
  const d = new Date(iso);
  const n = new Date(now);
  const days = Math.round((startOfDay(n) - startOfDay(d)) / 86_400_000);
  if (days <= 0) return 'Aujourd’hui';
  if (days === 1) return 'Hier';
  if (days < 7) return d.toLocaleDateString('fr-FR', { weekday: 'long' });
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) });
};

/** Sous le nom d'un ami : « en ligne », « vu hier à 14:05 », ou rien (présence masquée). */
export const presenceLabel = (presence, now = Date.now()) => {
  if (!presence) return '';
  if (presence.online) return 'en ligne';
  const d = new Date(presence.last_seen);
  if (!Number.isFinite(d.getTime())) return '';
  const day = dayLabel(presence.last_seen, now);
  const relative = day === 'Aujourd’hui' ? 'aujourd’hui' : day === 'Hier' ? 'hier' : null;
  return `vu ${relative || `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`} à ${clock(d)}`;
};

/** État d'un de MES messages : 'sent', 'delivered' ou 'read'. */
export const receiptOf = (message, me, members) => {
  if (!members) return message.read_at ? 'read' : message.delivered_at ? 'delivered' : 'sent';
  const at = Date.parse(message.created_at);
  const others = members.filter((m) => m.user_id !== me && Date.parse(m.joined_at) <= at);
  if (!others.length) return 'sent';
  if (others.every((m) => Date.parse(m.last_read_at) >= at)) return 'read';
  return others.every((m) => Date.parse(m.last_delivered_at) >= at) ? 'delivered' : 'sent';
};

/** Ce qu'une citation montre d'un message. */
export const quoteOf = (message) => {
  if (!message) return 'Message plus ancien';
  if (message.kind === 'voice') return 'Message vocal';
  return message.body;
};
/** Une photo sans légende : « Photo » ne s'écrit pas sous l'image. */
export const captionOf = (message) => (message.kind === 'image' && message.body === 'Photo' ? '' : message.body);

/** Recherche sans accents ni majuscules. */
export const fold = (text) =>
  String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Discussions à deux et groupes en une seule liste, la plus récente en haut.
 * Une ligne : { id, isGroup, name, avatar, body, at, fromMe, sender, unread }.
 */
export const chatRows = (conversations = [], people = new Map(), groups = [], me = null) => [
  ...conversations
    .filter((c) => people.has(c.user_id))
    .map((c) => ({
      id: c.user_id,
      isGroup: false,
      name: people.get(c.user_id).display_name,
      avatar: people.get(c.user_id).avatar_url,
      body: c.last_body,
      at: c.last_at,
      fromMe: c.last_from_me,
      unread: c.unread || 0,
    })),
  ...groups.map((g) => ({
    id: g.id,
    isGroup: true,
    name: g.name,
    avatar: null,
    body: g.last_body,
    at: g.last_at,
    fromMe: g.last_sender === me,
    sender: g.last_sender_name,
    unread: g.unread || 0,
  })),
].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
