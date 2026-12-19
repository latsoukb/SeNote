/**
 * Édition de SeNote, choisie au moment de fabriquer l'app (REACT_APP_EDITION) :
 * - `school` (défaut) : l'APK des tablettes d'école — kiosque, Ma classe, JokkoNote…
 * - `public` : l'app grand public (App Store, Play Store) — sans tout ce qui relève de l'école.
 * Valeur lue à la compilation : une valeur absente ou inconnue donne `school`,
 * donc le mode école reste exactement celui d'avant.
 */
export const EDITION = process.env.REACT_APP_EDITION === 'public' ? 'public' : 'school';

export const isPublicEdition = () => EDITION === 'public';
export const isSchoolEdition = () => EDITION === 'school';
