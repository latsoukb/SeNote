/**
 * Vidéo à côté du cahier (Notes+). Seuls les lecteurs officiels intégrables de YouTube et de Vimeo sont
 * utilisés (on ne télécharge rien) ; les vidéos du téléphone sont lues localement, sans envoi.
 */
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{6,12}$/;

const hostOf = (u) => u.hostname.replace(/^(www|m|music)\./, '');

/** { provider, id, embedUrl, titre } ou null si le lien n'est pas une vidéo YouTube / Vimeo reconnue. */
export const parseVideoUrl = (input) => {
  let text = String(input || '').trim();
  if (!text) return null;
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  let u;
  try {
    u = new URL(text);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = hostOf(u);
  const parts = u.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' && YT_ID.test(parts[0] || '')) return youtube(parts[0], u);
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id =
      parts[0] === 'watch' ? u.searchParams.get('v') : ['embed', 'shorts', 'live', 'v'].includes(parts[0]) ? parts[1] : null;
    if (YT_ID.test(id || '')) return youtube(id, u);
    return null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = [...parts].reverse().find((p) => VIMEO_ID.test(p));
    if (!id) return null;
    const hash = u.searchParams.get('h') || (parts.length >= 2 && /^[0-9a-f]{8,}$/i.test(parts[parts.length - 1]) ? parts[parts.length - 1] : null);
    const q = hash && /^[0-9a-f]+$/i.test(hash) ? `?h=${hash}` : '';
    return { provider: 'vimeo', id, embedUrl: `https://player.vimeo.com/video/${id}${q}`, titre: 'Vidéo Vimeo' };
  }
  return null;
};

const youtube = (id, u) => {
  const t = parseInt(u.searchParams.get('t') || u.searchParams.get('start') || '', 10);
  const start = Number.isFinite(t) && t > 0 ? `?start=${t}&rel=0` : '?rel=0';
  return { provider: 'youtube', id, embedUrl: `https://www.youtube-nocookie.com/embed/${id}${start}`, titre: 'Vidéo YouTube' };
};

export const MAX_LOCAL_VIDEO = 2 * 1024 * 1024 * 1024; // lue en place, jamais copiée : la limite ne protège que le lecteur

export const isPlayableVideoFile = (file) => Boolean(file) && (/^video\//.test(file.type) || /\.(mp4|m4v|mov|webm|ogv)$/i.test(file.name || ''));
