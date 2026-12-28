/**
 * Séparation des données par compte sur un même appareil (les deux éditions).
 *
 * Le premier compte qui se connecte sur l'appareil en devient le « propriétaire » : il garde les
 * clés de stockage historiques (aucune copie, donc aucun risque de perte pour les cahiers déjà
 * présents). Tout autre compte reçoit des clés suffixées par son identifiant et ne voit rien du
 * premier. Sans compte (tablette d'avant 2.28), les clés restent celles d'origine.
 */
const OWNER_KEY = 'senote-device-owner';

let active = null;

const readOwner = () => {
  try {
    return localStorage.getItem(OWNER_KEY);
  } catch {
    return null;
  }
};

/** Vrai si un compte Google a déjà servi sur cet appareil. */
export const hasDeviceOwner = () => Boolean(readOwner());

/** Définit le compte actif (appelé avant que les données ne soient lues). */
export const setActiveAccount = (userId) => {
  active = userId || null;
  if (active && !readOwner()) {
    try {
      localStorage.setItem(OWNER_KEY, active);
    } catch {
      /* propriétaire non mémorisé : ce compte reste sur les clés d'origine */
    }
  }
};

export const getActiveAccount = () => active;

/** Suffixe de ce compte : '' pour le propriétaire de l'appareil ou sans compte. */
export const accountSuffix = () => {
  if (!active) return '';
  const owner = readOwner();
  return !owner || owner === active ? '' : `:${active}`;
};

/** Clé de stockage propre au compte actif. */
export const scopedKey = (base) => `${base}${accountSuffix()}`;
