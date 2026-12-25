/** Adresse de contact (variable de build REACT_APP_SUPPORT_EMAIL). Vide = bouton désactivé. */
export const SUPPORT_EMAIL = process.env.REACT_APP_SUPPORT_EMAIL || '';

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
