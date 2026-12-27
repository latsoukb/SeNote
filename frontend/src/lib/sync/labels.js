/** Textes de l'état de synchronisation (barre latérale et Réglages). */
export const relativeTime = (ms, now = Date.now()) => {
  if (!ms) return '';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return 'à l’instant';
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `le ${new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
};

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/** { title, detail, tone } pour un état { status, pending, lastSyncAt }. */
export const syncLabel = ({ status, pending, lastSyncAt, error }, now = Date.now()) => {
  if (status === 'disconnected') return { title: 'Drive non connecté', detail: 'Touche pour connecter', tone: 'offline' };
  if (status === 'error' && (error === 'auth' || error === 'scope')) return { title: 'Reconnecte Google Drive', detail: 'Tes cahiers restent sur cet appareil', tone: 'error' };
  if (status === 'error' && error === 'quota') return { title: 'Drive plein', detail: 'Libère de la place : rien n’est perdu ici', tone: 'error' };
  if (status === 'syncing') return { title: 'Synchronisation…', tone: 'busy' };
  if (status === 'offline') {
    return {
      title: 'Hors ligne',
      detail: pending ? `${plural(pending, 'modification sera envoyée', 'modifications seront envoyées')} au retour du réseau` : 'Tes cahiers restent disponibles',
      tone: 'offline',
    };
  }
  if (status === 'error') return { title: 'Synchronisation impossible', detail: 'Touche pour réessayer', tone: 'error' };
  if (pending) return { title: plural(pending, 'modification à envoyer', 'modifications à envoyer'), tone: 'pending' };
  return { title: 'À jour', detail: lastSyncAt ? relativeTime(lastSyncAt, now) : undefined, tone: 'ok' };
};
