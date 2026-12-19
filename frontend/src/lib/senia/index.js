import { demoDelay, demoReply } from './demoProvider';
import { isPublicEdition } from '../edition';
import { sendPublic } from './publicProvider';

/**
 * Interface unique de SeNia côté application (spec section 1). Aujourd'hui elle
 * répond avec le module de démonstration ; plus tard, la même fonction appellera
 * `POST /senia/messages` sur le serveur JokkoNote (ticket senia/03), sans que
 * l'interface change.
 */
// Édition école : démonstration cachée derrière le geste IT (inchangée). Édition publique : vrai SeNia.
export const SENIA_MODE = isPublicEdition() ? 'live' : 'demo';

/**
 * Envoie un message de l'élève et renvoie la réponse de SeNia : { text, kind }.
 * `image` (page jointe) n'est utilisée que par le vrai fournisseur.
 */
export const sendToSenia = async ({ history, text, image, images, documents, level, quotaExceeded, onDelta, signal }) => {
  if (isPublicEdition()) return sendPublic({ history, text, images: images || (image ? [image] : []), documents: documents || [], level, onDelta, signal });
  await new Promise((r) => setTimeout(r, demoDelay()));
  return demoReply({ history, text, hasPage: Boolean(image), level, quotaExceeded });
};
