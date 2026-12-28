/** Sauvegarde qui n'avance plus : dit une fois par jour, même si la barre latérale est fermée. */
const DAY = 86_400_000;
export const LATE_MS = 3 * DAY;

/**
 * Depuis quand des modifications attendent (0 : rien n'attend). Remis à zéro seulement par une synchronisation
 * réussie : à l'ouverture, l'état n'est pas encore connu, et le compte repartait de zéro à chaque lancement.
 */
export const waitingSince = ({ status, pending, lastSyncAt }, since = 0, now = Date.now()) => {
  if (pending) return since || now;
  return status === 'idle' && lastSyncAt ? 0 : since;
};

/** { id, title, description } à montrer maintenant, ou null. `since` : première fois où des modifications attendaient. */
export const syncAlert = ({ status, error, pending, connected, quotaLevel }, { since = 0, told = {} } = {}, now = Date.now()) => {
  const fresh = (id) => now - (told[id] || 0) >= DAY;
  if (!connected) return null;
  if (status === 'error' && error === 'quota') {
    return fresh('full') ? { id: 'full', title: 'Ton Drive est plein', description: 'Tes cahiers restent sur cet appareil, mais ne sont plus sauvegardés. Libère de la place dans Google Drive, Gmail ou Photos.' } : null;
  }
  if (pending && since && now - since >= LATE_MS) {
    const days = Math.floor((now - since) / DAY);
    return fresh('late') ? { id: 'late', title: `Rien n’est sauvegardé depuis ${days} jours`, description: `${pending} modification${pending > 1 ? 's attendent' : ' attend'} sur cet appareil. Connecte-toi à Internet et laisse SeNote ouverte un moment.` } : null;
  }
  if (quotaLevel === 'full' || quotaLevel === 'high') {
    return fresh('high') ? { id: 'high', title: 'Ton Drive est presque plein', description: 'Libère de la place dans Google Drive, Gmail ou Photos : sinon la sauvegarde s’arrêtera.' } : null;
  }
  return null;
};
