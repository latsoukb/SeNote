import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExamSession } from '../../lib/exam/store';
import { takePendingOpen } from '../../lib/push/pendingOpen';

/** Toucher une notification mène à ce qu'elle annonce (jamais pendant une épreuve). */
const NotificationOpener = () => {
  const navigate = useNavigate();
  const exam = useExamSession();
  const latest = useRef({ navigate, exam });
  latest.current = { navigate, exam };
  const done = useRef(0); // le message et la destination gardée disent la même chose : une seule fois

  useEffect(() => {
    const go = (target) => {
      if (!target?.path || latest.current.exam || (target.at && target.at <= done.current)) return;
      done.current = target.at || done.current;
      latest.current.navigate(`/?${target.path}`);
    };
    const check = () => {
      if (document.visibilityState === 'visible' && !latest.current.exam) takePendingOpen().then(go).catch(() => {});
    };
    const onMessage = ({ data }) => {
      if (data?.type === 'senote-open') go({ path: data.url, at: data.at });
    };
    const worker = navigator.serviceWorker;
    worker?.addEventListener('message', onMessage);
    worker?.startMessages?.();
    const events = [[document, 'visibilitychange'], [window, 'pageshow'], [window, 'focus']];
    events.forEach(([on, name]) => on.addEventListener(name, check));
    check(); // app fermée : elle vient d'être ouverte par la notification
    return () => {
      worker?.removeEventListener('message', onMessage);
      events.forEach(([on, name]) => on.removeEventListener(name, check));
    };
  }, []);
  return null;
};

export default NotificationOpener;
