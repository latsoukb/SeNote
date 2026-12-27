/**
 * Enregistrement d'un cours pendant qu'on écrit. Vit hors de React : changer de page, ouvrir un panneau
 * ou une autre partie de l'application ne coupe pas la prise. Une seule à la fois.
 */
import { useSyncExternalStore } from 'react';
import { makeId } from '../id';
import { saveChunk, saveRecording } from './store';

const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
/** Parole : 32 kbit/s, soit environ 14 Mo par heure. */
const BITRATE = 32_000;
const CHUNK_MS = 5000;
export const MAX_SECONDS = 3 * 3600;

let session = null; // { rec, recorder, stream, timer, paused, seconds, writes }
let view = null; // ce que l'interface voit : { notebookId, seconds, paused }
const listeners = new Set();
const emit = () => {
  view = session ? { notebookId: session.rec.notebookId, seconds: session.seconds, paused: session.paused } : null;
  listeners.forEach((fn) => fn());
};

export const useRecording = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => view
  );

export const recordingSupported = () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

const elapsed = (s) => {
  const last = s.rec.segments[s.rec.segments.length - 1];
  return s.paused ? s.rec.duration : last.from + (Date.now() - last.at) / 1000;
};

/** Démarre. Lève une Error au message lisible. `onEnd(rec | null, error?)` si la prise s'arrête d'elle-même. */
export const startRecording = async (notebookId, onEnd) => {
  if (session) throw new Error('Un enregistrement est déjà en cours.');
  if (!recordingSupported()) throw new Error('Le micro n’est pas disponible sur cet appareil.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true } });
  } catch (e) {
    throw new Error(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'Le micro est refusé. Autorise-le dans les réglages de l’appareil.' : 'Impossible d’ouvrir le micro.');
  }
  if (session) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('Un enregistrement est déjà en cours.');
  }
  const mimeType = MIMES.find((t) => MediaRecorder.isTypeSupported?.(t));
  const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: BITRATE });
  const s = { recorder, stream, paused: false, seconds: 0, writes: Promise.resolve(), failed: null, onEnd };
  s.rec = { id: makeId('rec'), notebookId, startedAt: Date.now(), duration: 0, segments: [], mime: recorder.mimeType || mimeType || 'audio/webm', chunks: 0 };
  recorder.ondataavailable = (e) => {
    if (!e.data?.size) return;
    const n = s.rec.chunks;
    s.rec.chunks += 1;
    const snapshot = { ...s.rec, duration: elapsed(s) };
    s.writes = s.writes
      .then(() => saveChunk(s.rec.id, n, e.data))
      .then(() => saveRecording(snapshot))
      .catch((err) => {
        if (s.failed) return;
        s.failed = err; // plus de place : on garde ce qui est déjà écrit
        if (session === s) stopRecording().then((rec) => onEnd?.(rec, err));
      });
  };
  // Micro débranché ou repris par une autre application.
  stream.getAudioTracks()[0]?.addEventListener('ended', () => session === s && stopRecording().then((rec) => onEnd?.(rec)));
  await new Promise((resolve) => {
    recorder.onstart = resolve;
    recorder.start(CHUNK_MS);
    setTimeout(resolve, 1000);
  });
  s.rec.startedAt = Date.now();
  s.rec.segments = [{ at: s.rec.startedAt, from: 0 }];
  s.timer = setInterval(() => {
    const now = Math.floor(elapsed(s));
    if (now >= MAX_SECONDS) stopRecording().then((rec) => onEnd?.(rec));
    else if (now !== s.seconds) {
      s.seconds = now;
      emit();
    }
  }, 250);
  session = s;
  emit();
};

export const togglePause = () => {
  const s = session;
  if (!s) return;
  if (s.paused) {
    s.recorder.resume();
    s.rec.segments.push({ at: Date.now(), from: s.rec.duration });
    s.paused = false;
  } else {
    s.rec.duration = elapsed(s);
    s.recorder.pause();
    s.paused = true;
  }
  emit();
};

/** Arrête et renvoie l'enregistrement gardé (null si rien n'a été enregistré). */
export const stopRecording = async () => {
  const s = session;
  if (!s) return null;
  s.rec.duration = elapsed(s);
  s.paused = true;
  session = null;
  clearInterval(s.timer);
  emit();
  await new Promise((resolve) => {
    if (s.recorder.state === 'inactive') return resolve();
    s.recorder.onstop = resolve;
    s.recorder.stop();
    return undefined;
  });
  s.stream.getTracks().forEach((t) => t.stop());
  await s.writes;
  if (!s.rec.chunks) return null;
  await saveRecording(s.rec).catch(() => {});
  return s.rec;
};
