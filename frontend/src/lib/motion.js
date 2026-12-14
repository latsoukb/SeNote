/**
 * Réglages centraux des animations (spec section 1 « Animations »).
 * Tous les écrans de la refonte passent par ce fichier : aucun ressort ni durée
 * ne doit être écrit en dur dans un composant.
 *
 * Les ressorts framer-motion se règlent par `bounce` (0 = aucun rebond) et
 * `duration` (temps de réponse perçu), l'équivalent web de l'amortissement et
 * de la « response » d'Apple.
 */

/** Par défaut : amorti, sans rebond. Menus, feuilles, changements de rubrique. */
export const SPRING = { type: 'spring', bounce: 0, duration: 0.35 };

/** Retour visuel au toucher : très court, sans rebond. */
export const SPRING_PRESS = { type: 'spring', bounce: 0, duration: 0.15 };

/**
 * Léger rebond, réservé aux gestes lancés avec de l'élan : tourner la page,
 * refermer le panneau d'un glissement, jeter une feuille vers le bas.
 */
export const SPRING_MOMENTUM = { type: 'spring', bounce: 0.2, duration: 0.4 };

/** Remplacement des déplacements quand l'appareil demande moins d'animations. */
export const FADE = { type: 'tween', ease: 'easeOut', duration: 0.2 };

/** Échelle appliquée pendant l'appui sur un bouton. */
export const PRESS_SCALE = 0.94;

/** Durée d'un appui long (ms) et tolérance de mouvement avant annulation (px). */
export const LONG_PRESS_MS = 450;
export const GESTURE_SLOP_PX = 10;

/**
 * Où le geste aurait mené par son élan (fonction utilisée par Apple dans
 * « Designing Fluid Interfaces »). `velocity` en px/s.
 * decelerationRate ≈ 0.998 : défilement normal ; 0.99 : plus nerveux.
 */
export const project = (velocity, decelerationRate = 0.998) =>
  ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);

/** Point d'arrêt le plus proche de la position projetée. */
export const nearestSnapPoint = (value, points) =>
  points.reduce((best, p) => (Math.abs(p - value) < Math.abs(best - value) ? p : best));

/**
 * Cible d'un relâchement : on projette l'élan puis on choisit le point d'arrêt
 * le plus proche. Renvoie la cible et la vitesse à transmettre au ressort.
 */
export const releaseTarget = (position, velocity, points, decelerationRate) => ({
  target: nearestSnapPoint(position + project(velocity, decelerationRate), points),
  velocity,
});

/**
 * Résistance au-delà d'une limite : plus on tire, moins l'élément suit.
 * `overshoot` : distance au-delà de la limite ; `dimension` : taille de l'élément.
 */
export const rubberband = (overshoot, dimension, constant = 0.55) =>
  (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));

/** Transition à utiliser selon la préférence « réduire les animations ». */
export const transitionFor = (reducedMotion, spring = SPRING) =>
  reducedMotion ? FADE : spring;

/**
 * Tourner la page au doigt sur la tablette (ADR 0001). Valeurs validées sur la
 * tablette avec le prototype du lot 5 (valeurs par défaut jugées « parfaites »).
 */
export const PAGE_TURN = {
  /** Décélération pour projeter l'élan au relâchement. */
  decelerationRate: 0.998,
  /** Seuil : part de la page que la position projetée doit dépasser. */
  distance: 0.25,
  /** Ressort de fin de geste (avec la vitesse du doigt). */
  spring: { type: 'spring', bounce: 0.2, duration: 0.45 },
  /** Résistance au premier / dernier bord. */
  resistance: 0.55,
  /** Page zoomée : distance à tirer au-delà du bord pour tourner la page (px). */
  edgePull: 120,
  /** Écart entre deux pages pendant la transition (px). */
  gap: 24,
};

/** « Tirer pour ajouter une page » sur le web (défilement continu). */
export const PULL_TO_ADD = {
  /** Distance à tirer au-delà du bas de la dernière page (px). */
  threshold: 120,
  /** Résistance du déplacement visuel : au seuil, la page a libéré ~100 px pour l'indicateur. */
  resistance: 0.9,
  /** Molette / pavé tactile : part du défilement comptée comme tirage. */
  wheelFactor: 0.6,
  /** Molette : fin du geste après ce délai sans mouvement (ms). */
  wheelReleaseMs: 220,
};
