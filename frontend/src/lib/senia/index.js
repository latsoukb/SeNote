import { demoDelay, demoReply } from './demoProvider';
import { isPublicEdition } from '../edition';
import { sendPublic } from './publicProvider';

/**
 * Interface unique de SeNia côté application (spec section 1). Vrai SeNia (serveur) dès qu'un compte est
 * connecté, et toujours en édition publique ; démonstration sur une tablette d'école sans compte.
 * En édition école, l'accès reste réservé au geste IT (voir access.js).
 */
export const isSeniaLive = (user) => isPublicEdition() || Boolean(user);

/**
 * Envoie un message de l'élève et renvoie la réponse de SeNia : { text, kind }.
 * `image` (page jointe) n'est utilisée que par le vrai fournisseur.
 */
export const sendToSenia = async ({ live, history, text, image, images, documents, level, mode, quotaExceeded, onDelta, signal }) => {
  if (live) return sendPublic({ history, text, images: images || (image ? [image] : []), documents: documents || [], level, mode, onDelta, signal });
  await new Promise((r) => setTimeout(r, demoDelay()));
  return demoReply({ history, text, hasPage: Boolean(image), level, quotaExceeded });
};
