import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExamSession } from '../../lib/exam/store';

/** SeNote déjà ouvert : toucher une notification mène à la discussion (jamais pendant une épreuve). */
const NotificationOpener = () => {
  const navigate = useNavigate();
  const exam = useExamSession();
  const latest = useRef({ navigate, exam });
  latest.current = { navigate, exam };

  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return undefined;
    const open = ({ data }) => {
      if (latest.current.exam) return;
      if (data?.type === 'senote-open') latest.current.navigate(`/?${data.url}`);
      if (data?.type !== 'senote-open-chat') return;
      const chat = data.from ? `&chat=${encodeURIComponent(data.from)}` : '';
      latest.current.navigate(`/?view=friends${chat}`);
    };
    worker.addEventListener('message', open);
    worker.startMessages?.();
    return () => worker.removeEventListener('message', open);
  }, []);
  return null;
};

export default NotificationOpener;
