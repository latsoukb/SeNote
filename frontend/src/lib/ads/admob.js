/**
 * Publicité interstitielle Google AdMob (Android, édition publique). Le plugin est chargé à la
 * demande : en édition école et sur le web, ce code n'est jamais importé ni exécuté.
 *
 * Identifiants : variables d'environnement. Sans elles, ce sont les identifiants de TEST de Google
 * (aucune pub réelle, aucun revenu, aucun compte nécessaire).
 */
const TEST_INTERSTITIAL_ID = 'ca-app-pub-3940256099942544/1033173712';

export const interstitialId = () => process.env.REACT_APP_ADMOB_INTERSTITIAL_ID || TEST_INTERSTITIAL_ID;
export const usingTestAds = () => !process.env.REACT_APP_ADMOB_INTERSTITIAL_ID;

let warned = false;

/**
 * Prépare puis affiche l'interstitiel. Renvoie 'shown' | 'no_consent' | 'unavailable'.
 * Le formulaire de consentement de Google ne s'ouvre que si la loi du pays l'exige (Europe, Royaume-Uni),
 * et seulement au moment où une première pub est sur le point d'apparaître.
 */
export const showInterstitial = async () => {
  // Constante de compilation : en édition école, la suite (et le plugin) est retirée du paquet.
  if (process.env.REACT_APP_EDITION !== 'public') return 'unavailable';
  try {
    const { AdMob, AdmobConsentStatus } = await import('@capacitor-community/admob');
    if (usingTestAds() && !warned && process.env.NODE_ENV === 'production') {
      warned = true;
      console.warn('AdMob : identifiants de test utilisés (REACT_APP_ADMOB_INTERSTITIAL_ID est vide).');
    }
    await AdMob.initialize({});
    let consent = await AdMob.requestConsentInfo({});
    if (consent.status === AdmobConsentStatus.REQUIRED && consent.isConsentFormAvailable) {
      consent = await AdMob.showConsentForm();
    }
    if (consent.status !== AdmobConsentStatus.OBTAINED && consent.status !== AdmobConsentStatus.NOT_REQUIRED) {
      return 'no_consent';
    }
    await AdMob.prepareInterstitial({ adId: interstitialId(), isTesting: usingTestAds() });
    await AdMob.showInterstitial();
    return 'shown';
  } catch (e) {
    console.warn('Publicité indisponible', e?.message || e);
    return 'unavailable';
  }
};
