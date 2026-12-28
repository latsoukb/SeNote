import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useEntitlement } from '../../context/EntitlementContext';
import { onClassChange } from '../../lib/classLive';
import { isNativeApp } from '../../lib/platform';
import { claimTablet } from '../../lib/school/tablet';
import { refreshTimetable } from '../../lib/school/timetable';

const EVERY_MS = 15 * 60_000;

const CLAIM = {
  granted: ['Premium à vie activé', 'Il est lié à ton compte Google : tu le gardes sur tes autres appareils.'],
  taken: ['Le Premium de cette tablette est déjà lié à un autre compte', 'Reconnecte-toi avec le premier compte Google utilisé ici, ou parles-en à ton école.'],
  full: ['Premium de la tablette non activé', 'Toutes les tablettes de ce lot sont déjà activées. Parles-en à ton école.'],
  invalid: ['Premium de la tablette non activé', 'Le code de mise en service n’est plus valable. Parles-en à ton école.'],
};

/** Garde l'horaire de l'école à jour et active le Premium d'une tablette neuve. Ne dessine rien. */
const SchoolDay = () => {
  const userId = useAuth().user?.id;
  const { refresh } = useEntitlement();

  const update = useCallback(async () => {
    if (!userId || navigator.onLine === false) return;
    refreshTimetable(userId).catch(() => {});
    if (!isNativeApp()) return;
    const result = await claimTablet(userId).catch(() => null);
    if (result === 'granted' || result === 'yours') refresh?.();
    if (CLAIM[result]) (result === 'granted' ? toast.success : toast)(CLAIM[result][0], { description: CLAIM[result][1], duration: 12000 });
  }, [userId, refresh]);

  useEffect(() => {
    if (!userId) return undefined;
    update();
    const visible = () => document.visibilityState === 'visible' && update();
    const off = onClassChange(update);
    const timer = setInterval(update, EVERY_MS);
    window.addEventListener('online', update);
    window.addEventListener('senote:background-sync', update);
    document.addEventListener('visibilitychange', visible);
    return () => {
      off();
      clearInterval(timer);
      window.removeEventListener('online', update);
      window.removeEventListener('senote:background-sync', update);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [userId, update]);

  return null;
};

export default SchoolDay;
