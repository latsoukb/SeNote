import { demoDelay, demoReply } from './demoProvider';

/**
 * Interface unique de SenIA côté application (spec section 1). Aujourd'hui elle
 * répond avec le module de démonstration ; plus tard, la même fonction appellera
 * `POST /senia/messages` sur le serveur JokkoNote (ticket senia/03), sans que
 * l'interface change.
 */
export const SENIA_MODE = 'demo';

/**
 * Envoie un message de l'élève et renvoie la réponse de SenIA : { text, kind }.
 * `image` (page jointe) n'est utilisée que par le vrai fournisseur.
 */
export const sendToSenia = async ({ history, text, image, level, quotaExceeded }) => {
  await new Promise((r) => setTimeout(r, demoDelay()));
  return demoReply({ history, text, hasPage: Boolean(image), level, quotaExceeded });
};
