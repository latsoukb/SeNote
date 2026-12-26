import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePlanning } from '../../lib/planning/events';
import { syncReminders } from '../../lib/planning/notifications';
import { syncServerReminders } from '../../lib/planning/serverReminders';
import { PUSH_CHANGE } from '../../lib/push/push';
import { isNativeApp } from '../../lib/platform';

/** Tient les rappels à jour (au lancement, à chaque changement et au retour dans l'app). Ne dessine rien. */
const PlanningReminders = () => {
  const events = usePlanning();
  const navigate = useNavigate();

  useEffect(() => {
    const sync = () => {
      syncReminders(events);
      syncServerReminders(events).catch(() => {}); // hors ligne : au prochain retour
    };
    sync();
    const refresh = () => document.visibilityState === 'visible' && sync();
    window.addEventListener(PUSH_CHANGE, sync);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    const hourly = setInterval(refresh, 3600000);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(PUSH_CHANGE, sync);
      window.removeEventListener('online', refresh);
      clearInterval(hourly);
    };
  }, [events]);

  // Déconnexion ou changement de compte : les rappels de ce compte ne doivent plus sonner.
  useEffect(() => () => void syncReminders([]), []);

  // Toucher une notification ouvre l'emploi du temps.
  useEffect(() => {
    if (!isNativeApp()) return undefined;
    let handle = null;
    let gone = false;
    import('@capacitor/local-notifications')
      .then(({ LocalNotifications }) =>
        LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
          if (notification?.extra?.senote === 'planning') navigate('/?view=planning');
        })
      )
      .then((h) => (gone ? h.remove() : (handle = h)))
      .catch(() => {});
    return () => {
      gone = true;
      handle?.remove();
    };
  }, [navigate]);

  return null;
};

export default PlanningReminders;
