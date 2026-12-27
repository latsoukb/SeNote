/** Urgence échéance : rouge < 24h, jaune < 3j, vert au-delà (l'ordre des listes s'appuie dessus). */

const DAY = 24 * 60 * 60 * 1000;

export const getDeadlineUrgency = (deadlineAt) => {
  if (!deadlineAt) return null;
  const ms = Number(deadlineAt) - Date.now();
  if (ms <= 0) return 'red';
  if (ms <= DAY) return 'red';
  if (ms <= 3 * DAY) return 'yellow';
  return 'green';
};

export const getDeadlineDisplayUrgency = (deadlineAt, done) => {
  if (done) return 'done';
  return getDeadlineUrgency(deadlineAt);
};

/** La même couleur de carte que les devoirs (`TONES`) : blanc, jaune, rouge, vert (fait), gris (passée). */
export const deadlineTone = (deadlineAt, done) => {
  if (done) return 'green';
  if (Number(deadlineAt) <= Date.now()) return 'grey';
  const urgency = getDeadlineUrgency(deadlineAt);
  return urgency === 'green' ? 'white' : urgency;
};

export const DEADLINE_STYLES = {
  red: { label: 'Urgent' },
  yellow: { label: 'Bientôt' },
  green: { label: 'À faire' },
  done: { label: 'Terminé' },
};

export const formatDeadline = (deadlineAt) => {
  if (!deadlineAt) return '';
  return new Date(Number(deadlineAt)).toLocaleString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const formatDeadlineStatus = (deadlineAt, done) => {
  if (done) return 'Travail terminé';
  return formatDeadlineCountdown(deadlineAt);
};

export const formatDeadlineCountdown = (deadlineAt) => {
  if (!deadlineAt) return '';
  const ms = Number(deadlineAt) - Date.now();
  if (ms <= 0) return 'Échéance dépassée';
  const h = Math.floor(ms / (60 * 60 * 1000));
  const d = Math.floor(h / 24);
  if (d >= 1) return `${d} jour${d > 1 ? 's' : ''} restant${d > 1 ? 's' : ''}`;
  if (h >= 1) return `${h} h restantes`;
  const m = Math.max(1, Math.floor(ms / (60 * 1000)));
  return `${m} min restantes`;
};
