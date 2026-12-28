/**
 * Édition de SeNote, choisie au moment de fabriquer l'app (REACT_APP_EDITION). Le compte Google, les cahiers, Drive,
 * le Premium et les classes sont les mêmes dans les deux : un élève passe de l'une à l'autre sans rien perdre.
 * - `school` (défaut) : tablettes d'école et site de l'école. Heures de cours, Wi-Fi dans l'app, SeNia fermée ;
 * - `public` : app grand public. Amis, cahiers partagés, paiement, publicité, statistiques.
 * Une valeur absente ou inconnue donne `school`.
 */
export const EDITION = process.env.REACT_APP_EDITION === 'public' ? 'public' : 'school';

export const isPublicEdition = () => EDITION === 'public';
export const isSchoolEdition = () => EDITION === 'school';
