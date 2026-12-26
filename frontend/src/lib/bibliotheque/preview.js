/**
 * Aperçu d'un document sans le télécharger en entier : pdf.js ne demande au serveur que les morceaux
 * du fichier dont il a besoin pour les pages regardées (requêtes `Range`).
 */
import { documentUrl } from './catalogue';
import { keptBuffer } from './files';
import { sharedUrl } from './shared';

/** Nombre de pages feuilletables avant d'ouvrir le document. */
export const PREVIEW_PAGES = 5;
export const CHUNK = 64 * 1024;

const fetchRange = async (url, begin, end) => {
  const res = await fetch(url, { headers: { Range: `bytes=${begin}-${end - 1}` } });
  if (!res.ok) throw new Error(`Aperçu impossible (${res.status})`);
  const data = new Uint8Array(await res.arrayBuffer());
  // Un serveur qui ignore `Range` renvoie tout le fichier : on le prend tel quel.
  return res.status === 206 ? { data, whole: false } : { data, whole: true };
};

/**
 * La tâche pdf.js d'un aperçu. La taille annoncée par le catalogue dit où finit le fichier ;
 * si elle est fausse ou absente, ou si les morceaux sont refusés, le fichier est lu en entier.
 */
export const openPreview = async (doc) => {
  const pdfjs = await import('../pdfjs');
  const kept = await keptBuffer(doc.id);
  if (kept) return pdfjs.getDocument({ data: kept });
  // Sans réseau, on s'arrête là : démarrer pdf.js hors ligne peut lui faire échouer son chargement, et il ne réessaie pas.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('Pas de connexion');
  const url = doc.path ? await sharedUrl(doc.path) : documentUrl(doc);
  const whole = () => pdfjs.getDocument({ url, disableAutoFetch: true });
  const length = Number(doc.taille);
  if (!(length > CHUNK)) return whole();
  let first;
  try {
    first = await fetchRange(url, 0, CHUNK);
  } catch {
    return whole();
  }
  if (first.whole) return pdfjs.getDocument({ data: first.data });
  const transport = new pdfjs.PDFDataRangeTransport(length, first.data);
  let task = null;
  transport.requestDataRange = (begin, end) => {
    fetchRange(url, begin, end).then(
      ({ data }) => transport.onDataRange(begin, data),
      () => task?.destroy()
    );
  };
  task = pdfjs.getDocument({ range: transport, length, rangeChunkSize: CHUNK, disableAutoFetch: true, disableStream: true });
  return task;
};
