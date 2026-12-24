import { useEffect } from 'react';
import { toast } from 'sonner';
import { onPhaseEnd, reload, tick, usePomodoro, getState } from '../../lib/pomodoro/store';
import { endText, ring, syncAlerts } from '../../lib/pomodoro/alerts';

/** Fait avancer le Pomodoro et prévient à chaque fin, où qu'on soit dans l'app. Ne dessine rien. */
const PomodoroRunner = () => {
  const { session, settings } = usePomodoro();

  useEffect(
    () =>
      onPhaseEnd((events) => {
        const last = events[events.length - 1];
        const { title, body } = endText(last.phase, last.next);
        toast(title, { id: 'pomodoro', description: last.onTime ? body : 'Pendant ton absence.' });
        if (last.onTime) ring(last, getState().settings);
      }),
    []
  );

  const running = session?.status === 'running';
  useEffect(() => {
    tick();
    if (!running) return undefined;
    const t = setInterval(() => tick(), 500);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    const refresh = () => {
      tick();
      syncAlerts(getState());
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('storage', reload);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('storage', reload);
    };
  }, []);

  // Seuls ces champs changent les alertes (pas le cahier affiché).
  const key = [session?.status, session?.phase, session?.endsAt, settings.sound, settings.vibration, settings.auto].join();
  useEffect(() => {
    syncAlerts(getState());
  }, [key]);

  // Changement de compte : les alertes de ce compte ne doivent plus sonner.
  useEffect(() => () => void syncAlerts({ session: null, settings: {} }), []);

  return null;
};

export default PomodoroRunner;
