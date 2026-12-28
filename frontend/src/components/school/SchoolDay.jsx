import { useCallback, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { onClassChange } from '../../lib/classLive';
import { refreshTimetable } from '../../lib/school/timetable';

const EVERY_MS = 15 * 60_000;

/** Garde l'horaire de l'école à jour. Ne dessine rien. */
const SchoolDay = () => {
  const userId = useAuth().user?.id;

  const update = useCallback(() => {
    if (userId && navigator.onLine !== false) refreshTimetable(userId).catch(() => {});
  }, [userId]);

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
