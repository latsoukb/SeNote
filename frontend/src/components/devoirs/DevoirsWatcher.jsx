import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { useExamSession } from '../../lib/exam/store';
import { refreshDevoirs, setDevoirsUser, useDevoirs } from '../../lib/devoirs/store';
import { onClassChange } from '../../lib/classLive';
import { announcements } from '../../lib/devoirs/status';

const POLL_MS = 60_000;

/** Tient la liste des devoirs à jour et annonce les nouveautés (jamais pendant une épreuve ni dans un cahier). */
const DevoirsWatcher = () => {
  const { user } = useAuth();
  const { data, userId } = useDevoirs();
  const navigate = useNavigate();
  // Dans un cahier, le message couvrirait les boutons du bas : il attend le retour à l'accueil.
  const writing = useLocation().pathname.startsWith('/notebook/');
  const exam = useExamSession();
  const go = useRef(navigate);
  go.current = navigate;

  useEffect(() => {
    setDevoirsUser(user?.id || null);
    if (!user?.id) return undefined;
    const check = () => document.visibilityState === 'visible' && refreshDevoirs();
    check();
    const timer = setInterval(check, POLL_MS);
    const off = onClassChange(check);
    const onMessage = ({ data: message }) => message?.type === 'senote-refresh' && check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      clearInterval(timer);
      off();
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!userId || !data || exam || writing) return;
    const key = `senote-devoirs-seen:${userId}`;
    let seen;
    try {
      seen = new Set(JSON.parse(localStorage.getItem(key) || '[]'));
    } catch {
      seen = new Set();
    }
    const { keys, fresh } = announcements(data, seen);
    if (!fresh.length) return;
    try {
      localStorage.setItem(key, JSON.stringify([...new Set([...seen, ...keys])].slice(-500)));
    } catch {
      /* annoncé de nouveau au prochain lancement */
    }
    const [first] = fresh;
    toast(fresh.length > 1 ? `${fresh.length} nouveautés dans tes devoirs` : first.title, {
      id: 'devoirs',
      description: fresh.length > 1 ? fresh.slice(0, 3).map((f) => f.body).join(' · ') : first.body,
      duration: 8000,
      action: { label: 'Voir', onClick: () => go.current(`/?view=devoirs${fresh.length > 1 ? '' : `&devoir=${first.devoir}`}`) },
    });
  }, [data, userId, exam, writing]);

  return null;
};

export default DevoirsWatcher;
