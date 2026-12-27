import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from './attachments';

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const pickMime = () =>
  typeof MediaRecorder === 'undefined' ? '' : MIME_CANDIDATES.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
const extensionFor = (mime) => (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm');

export const voiceSupported = () =>
  typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

/**
 * Enregistrement micro « appuyer pour parler ».
 * `start()` ouvre le micro ; `stop(keep)` le ferme et renvoie { blob, filename, seconds }
 * (ou null si `keep` est faux). Si le doigt se relève avant que le micro soit prêt
 * (fenêtre d'autorisation), l'arrêt est pris en compte dès qu'il l'est.
 */
export const useVoiceRecorder = (maxSeconds = LIMITS.recordSeconds, bitrate = null) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const ref = useRef({ recorder: null, stream: null, chunks: [], timer: null, startedAt: 0, mime: '', starting: false, pendingStop: null, resolve: null });

  const cleanup = useCallback(() => {
    const s = ref.current;
    clearInterval(s.timer);
    s.stream?.getTracks().forEach((t) => t.stop());
    s.recorder = null;
    s.stream = null;
    s.timer = null;
    setRecording(false);
  }, []);

  const finish = useCallback(
    (keep) =>
      new Promise((resolve) => {
        const s = ref.current;
        const recorder = s.recorder;
        if (!recorder || recorder.state === 'inactive') {
          cleanup();
          resolve(null);
          return;
        }
        recorder.onstop = () => {
          const elapsed = (Date.now() - s.startedAt) / 1000;
          const blob = new Blob(s.chunks, { type: s.mime || 'audio/webm' });
          cleanup();
          resolve(keep && blob.size > 0 ? { blob, filename: `voix.${extensionFor(s.mime)}`, seconds: elapsed } : null);
        };
        recorder.stop();
      }),
    [cleanup]
  );

  /** Démarre l'enregistrement. Renvoie une erreur lisible (string) ou null. `onAutoStop(result)` à la limite de durée. */
  const start = useCallback(
    async (onAutoStop) => {
      const s = ref.current;
      if (s.starting || s.recorder) return null;
      if (!voiceSupported()) return 'Le micro n’est pas disponible sur cet appareil.';
      s.starting = true;
      s.pendingStop = null;
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (e) {
        s.starting = false;
        return e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
          ? 'Le micro est refusé. Autorise-le dans les réglages de l’appareil.'
          : 'Impossible d’ouvrir le micro.';
      }
      s.starting = false;
      s.mime = pickMime();
      s.chunks = [];
      s.stream = stream;
      const recorder = new MediaRecorder(stream, { ...(s.mime ? { mimeType: s.mime } : {}), ...(bitrate ? { audioBitsPerSecond: bitrate } : {}) });
      s.mime = recorder.mimeType || s.mime;
      recorder.ondataavailable = (e) => e.data?.size && s.chunks.push(e.data);
      s.recorder = recorder;
      s.startedAt = Date.now();
      recorder.start(250);
      setSeconds(0);
      setRecording(true);
      s.timer = setInterval(() => {
        const elapsed = (Date.now() - s.startedAt) / 1000;
        setSeconds(Math.floor(elapsed));
        if (elapsed >= maxSeconds) finish(true).then((r) => onAutoStop?.(r));
      }, 250);
      if (s.pendingStop) {
        const keep = s.pendingStop.keep;
        s.pendingStop.resolve(finish(keep));
        s.pendingStop = null;
      }
      return null;
    },
    [finish, maxSeconds, bitrate]
  );

  const stop = useCallback(
    (keep = true) => {
      const s = ref.current;
      if (s.starting) return new Promise((resolve) => { s.pendingStop = { keep, resolve }; });
      return finish(keep);
    },
    [finish]
  );

  useEffect(() => () => { finish(false); }, [finish]);

  return { recording, seconds, start, stop };
};
