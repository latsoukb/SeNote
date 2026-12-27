/**
 * Photos et vocaux des discussions. Avant l'envoi, le fichier attend sur l'appareil (IndexedDB) : il part
 * même après une coupure ou un rechargement. Une fois reçu, il est gardé en mémoire le temps de la visite.
 */
import { prepareImageFile } from '../imageFile';
import { runLocal } from '../localDb';
import { downloadChatMedia, uploadChatMedia } from './api';

const DB = { name: 'senote-chat-media', version: 1, stores: ['waiting'] };
const value = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export const keepWaiting = (clientId, blob) => runLocal(DB, 'waiting', 'readwrite', (s) => void s.put(blob, clientId));
export const readWaiting = (clientId) => runLocal(DB, 'waiting', 'readonly', (s) => value(s.get(clientId)));
export const dropWaiting = (clientId) => runLocal(DB, 'waiting', 'readwrite', (s) => void s.delete(clientId)).catch(() => {});

/** Type accepté par le stockage, et son extension. */
const TYPES = { 'image/jpeg': 'jpg', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' };
export const mediaPath = (me, clientId, mime) => {
  const type = String(mime || '').split(';')[0];
  return TYPES[type] ? { type, path: `${me}/${clientId}.${TYPES[type]}` } : null;
};

/** Photo choisie → JPEG de 1 600 px au plus, sans la position ni les autres données de l'appareil photo. */
export const preparePhoto = async (file) => {
  const { dataUrl, w, h } = await prepareImageFile(file);
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  if (!blob) throw new Error('image');
  return { blob, w, h };
};

/** Dépose le fichier d'un message en attente ; renvoie ce que `send_chat` doit recevoir. */
export const sendWaiting = async (me, item) => {
  const blob = await readWaiting(item.client_id);
  const target = blob && mediaPath(me, item.client_id, blob.type);
  if (!target) throw new Error('file_missing');
  await uploadChatMedia(target.path, blob, target.type);
  return { ...item.media, path: target.path };
};

/* ── Lecture ── */
const MAX_KEPT = 80;
const urls = new Map(); // clé → Promise<adresse locale>

const remember = (key, load) => {
  if (!urls.has(key)) {
    const url = load().then((blob) => {
      if (!blob) throw new Error('absent');
      return URL.createObjectURL(blob);
    });
    urls.set(key, url);
    url.catch(() => urls.delete(key));
    if (urls.size > MAX_KEPT) urls.delete(urls.keys().next().value); // l'image affichée garde son adresse
  }
  return urls.get(key);
};

/** Adresse locale du fichier d'un message, envoyé ou encore en attente. */
export const mediaUrl = (message) =>
  message.media_path ? remember(message.media_path, () => downloadChatMedia(message.media_path)) : remember(message.client_id, () => readWaiting(message.client_id));
