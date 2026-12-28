import { useEffect } from 'react';
import { toast } from 'sonner';
import { isNativeApp } from '../../lib/platform';
import { proveTablet, TABLET_PREMIUM } from '../../lib/school/tablet';
import { SUPPORT_EMAIL } from '../../lib/support';

const EVERY_MS = 15 * 60_000;
const HELP = `Écris à ${SUPPORT_EMAIL}. Tes cahiers restent ouverts.`;

/** Chaque refus dit quoi faire : aucun ne ferme SeNote ni les cahiers. */
const SAY = {
  active: [TABLET_PREMIUM, 'Tout compte connecté ici en profite. Ailleurs, chaque compte garde son offre.'],
  revoked: ['Le Premium de cette tablette est arrêté', HELP],
  used: ['Le QR de cette tablette a déjà servi sur une autre', HELP],
  not_genuine: ['SeNote n’a pas pu vérifier cette tablette', HELP],
  wrong_model: ['Cette tablette n’est pas du modèle prévu pour son QR', HELP],
  wrong_serial: ['Cette tablette n’est pas dans la liste des tablettes vendues', HELP],
  invalid: ['Le QR de cette tablette n’est plus valable', HELP],
};

/** Prouve la tablette au serveur, avec ou sans compte connecté : le Wi-Fi suffit. Ne dessine rien. */
const TabletGuard = () => {
  useEffect(() => {
    if (!isNativeApp()) return undefined;
    const update = async () => {
      const result = await proveTablet();
      if (SAY[result]) (result === 'active' ? toast.success : toast)(SAY[result][0], { id: 'senote-tablette', description: SAY[result][1], duration: 12000 });
    };
    update();
    const visible = () => document.visibilityState === 'visible' && update();
    const timer = setInterval(update, EVERY_MS);
    window.addEventListener('online', update);
    window.addEventListener('senote:background-sync', update);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', update);
      window.removeEventListener('senote:background-sync', update);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  return null;
};

export default TabletGuard;
