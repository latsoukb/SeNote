/**
 * Adresse de contact. Provisoire : à remplacer par l'adresse du domaine dès qu'il existe
 * (ou via la variable de build REACT_APP_SUPPORT_EMAIL, qui prime sur cette valeur).
 */
export const SUPPORT_EMAIL = process.env.REACT_APP_SUPPORT_EMAIL || 'latsoukb02@gmail.com';

export const FAQ = [
  {
    q: 'Comment écrire avec le stylet ?',
    a: 'Le stylet écrit et efface. Le doigt fait défiler la page et zoome. Tu peux inverser ce choix dans Réglages › Écriture.',
  },
  {
    q: 'Mes cahiers sont-ils sauvegardés ?',
    a: 'Oui, sur cet appareil. Connecte Google Drive pour les retrouver sur tes autres appareils. Sans réseau, tout continue et part au retour d’Internet.',
  },
  {
    q: 'Comment passer à Premium ?',
    a: 'Réglages › Compte › Passer à Premium. Tu choisis une formule : mensuelle, annuelle ou à vie.',
  },
  {
    q: 'Comment renouveler mon abonnement ?',
    a: 'Réglages › Compte › Abonnement › Renouveler. L’abonnement mensuel ou annuel n’est pas prélevé automatiquement.',
  },
  {
    q: 'Que se passe-t-il à la fin de mon abonnement ?',
    a: 'Tes données ne sont jamais supprimées. Au-delà de 3 cahiers, les autres passent en lecture seule. Tu peux toujours les exporter en PDF.',
  },
  {
    q: 'Comment couper les statistiques anonymes ?',
    a: 'Réglages › Confidentialité › Statistiques anonymes. Désactive l’interrupteur quand tu veux.',
  },
];

/** Tablette SeNote : ce qui se passe quand ça va mal. Mêmes règles que public/conditions.html, à changer ensemble. */
export const TABLET_FAQ = [
  { q: 'Elle est cassée ou en panne', a: 'Écris-nous avec les 4 derniers caractères de son numéro de série. Si la garantie s’applique, une autre tablette reçoit le Premium, et l’ancienne le perd. Tes cahiers reviennent de ton Drive.' },
  { q: 'J’en rachète une autre', a: 'Chaque tablette SeNote neuve a son propre Premium à vie. Le même compte Google marche sur les deux.' },
  { q: 'Je la vends ou je la donne', a: 'Le Premium reste sur la tablette, pour son nouveau propriétaire. Avant, attends « À jour » dans Compte, puis touche « Libérer cet appareil ».' },
  { q: 'On me l’a volée', a: 'Écris-nous vite : nous arrêtons son Premium, même si elle est remise à zéro. Change aussi le mot de passe de ton compte Google.' },
  { q: 'Elle a été remise à zéro', a: 'Android peut demander un compte Google de SeNote : écris-nous. Ensuite, scanne le QR d’origine de la tablette : son Premium revient. Tes cahiers reviennent de ton Drive.' },
  { q: 'J’ai perdu mon compte Google', a: 'Récupère-le sur accounts.google.com/signin/recovery : tes cahiers sont dans son Drive. Si c’est impossible, un nouveau compte garde le Premium de la tablette, et ton enseignant t’accepte à nouveau avec le code de classe.' },
  { q: 'Elle reste bloquée alors qu’il n’y a pas cours', a: 'Connecte le Wi‑Fi : elle relit l’horaire. L’école peut libérer la classe tout de suite, et SeNote cette seule tablette. Sans Internet, elle se libère à la fin des cours du jour.' },
];
