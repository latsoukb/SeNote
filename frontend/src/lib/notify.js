import { toast } from 'sonner';

/** Durée d'affichage d'une notification qui propose « Annuler » (ms). */
export const UNDO_DURATION_MS = 6000;

/**
 * Notification d'une action réversible, avec un bouton « Annuler »
 * (spec section 1 « Suppressions »). Remplace toute fenêtre de confirmation
 * pour ce qui peut être rattrapé : envoi à la Corbeille, suppression de dossier…
 *
 *   notifyUndo('Cahier déplacé vers la Corbeille', {
 *     description: nb.title,
 *     onUndo: () => restoreNotebookFromTrash(nb.id),
 *   });
 */
export const notifyUndo = (message, { description, onUndo, undoLabel = 'Annuler' } = {}) =>
  toast(message, {
    description,
    duration: UNDO_DURATION_MS,
    action: onUndo ? { label: undoLabel, onClick: onUndo } : undefined,
  });
