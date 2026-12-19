/**
 * Pièces jointes de SeNia (édition publique) : lecture des fichiers de l'appareil et limites.
 * Aucune de ces fonctions n'envoie quoi que ce soit : elles préparent seulement le message.
 */
export const LIMITS = {
  /** Pièces jointes par message. */
  files: 3,
  /** Poids d'un fichier choisi sur l'appareil. */
  fileBytes: 10 * 1024 * 1024,
  /** Caractères lus dans un document ; au-delà, seul le début part. */
  docChars: 30_000,
  /** Plus grand côté d'une image envoyée. */
  imageSide: 1280,
  /** Durée maximale d'un enregistrement vocal. */
  recordSeconds: 120,
};

const TEXT_EXTENSIONS = ['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log'];
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export class AttachmentError extends Error {}

const extensionOf = (name = '') => (name.includes('.') ? name.split('.').pop().toLowerCase() : '');

/** 'image' | 'pdf' | 'text' | 'audio' | null selon le type ou l'extension. */
export const kindOf = (file) => {
  const type = (file?.type || '').toLowerCase();
  const ext = extensionOf(file?.name);
  if (IMAGE_TYPES.includes(type) || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'image';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type.startsWith('audio/') || ['mp3', 'm4a', 'wav', 'ogg', 'webm', 'aac', 'flac', 'mp4', 'mpga'].includes(ext)) return 'audio';
  if (type.startsWith('text/') || TEXT_EXTENSIONS.includes(ext)) return 'text';
  return null;
};

export const formatBytes = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`
    : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

/** Lève une AttachmentError claire si le fichier ne peut pas être joint. */
export const checkFile = (file) => {
  const kind = kindOf(file);
  if (!kind) {
    const ext = extensionOf(file?.name);
    const word = ['doc', 'docx', 'odt', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)
      ? 'Les fichiers Word, PowerPoint et Excel ne sont pas pris en charge. Enregistre-les en PDF pour les joindre.'
      : 'Ce type de fichier n’est pas pris en charge. Tu peux joindre une image, un PDF, un texte ou un audio.';
    throw new AttachmentError(word);
  }
  if (file.size > LIMITS.fileBytes) {
    throw new AttachmentError(
      `« ${file.name} » est trop lourd (${formatBytes(file.size)}). Le maximum est ${formatBytes(LIMITS.fileBytes)}.`
    );
  }
  if (file.size === 0) throw new AttachmentError(`« ${file.name} » est vide.`);
  return kind;
};

/** Garde le début du texte ; `truncated` dit si une partie a été laissée de côté. */
export const clipText = (text, max = LIMITS.docChars) => {
  const clean = String(text || '').replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim();
  return clean.length > max ? { text: clean.slice(0, max), truncated: true } : { text: clean, truncated: false };
};

/** Assemble les morceaux de texte d'une page PDF (fonction pure, testée). */
export const joinPdfItems = (items) =>
  items
    .map((it) => (typeof it.str === 'string' ? it.str + (it.hasEOL ? '\n' : ' ') : ''))
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

const readAsText = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new AttachmentError(`Impossible de lire « ${file.name} ».`));
    reader.readAsText(file);
  });

const extractPdfText = async (file) => {
  // Chargé à la demande : le lecteur de PDF n'alourdit pas le démarrage de l'app.
  const pdfjsLib = await import('pdfjs-dist/webpack.mjs');
  let doc;
  try {
    doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  } catch {
    throw new AttachmentError(`« ${file.name} » n’a pas pu être lu : le PDF est peut-être protégé ou abîmé.`);
  }
  const parts = [];
  let length = 0;
  for (let i = 1; i <= doc.numPages && length <= LIMITS.docChars; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const text = joinPdfItems(content.items);
    if (text) {
      parts.push(text);
      length += text.length;
    }
  }
  doc.destroy?.();
  return parts.join('\n\n');
};

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new AttachmentError(`« ${file.name} » n’est pas une image lisible (formats : PNG, JPEG, WebP).`));
    };
    img.src = url;
  });

const drawScaled = (img, side, quality) => {
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
};

let counter = 0;
const nextId = () => `a${Date.now().toString(36)}${(counter += 1)}`;

/**
 * Prépare un fichier de l'appareil. Renvoie une pièce jointe :
 *  - image    : { kind:'image', image, preview }
 *  - document : { kind:'document', text, truncated }   (texte ou PDF)
 *  - audio    : { kind:'audio', file }                 (à transcrire avant envoi)
 */
export const prepareFile = async (file) => {
  const kind = checkFile(file);
  const base = { id: nextId(), name: file.name || 'fichier', size: file.size };
  if (kind === 'image') {
    const img = await loadImage(file);
    return { ...base, kind: 'image', image: drawScaled(img, LIMITS.imageSide, 0.82), preview: drawScaled(img, 160, 0.7) };
  }
  if (kind === 'audio') return { ...base, kind: 'audio', file };
  const raw = kind === 'pdf' ? await extractPdfText(file) : await readAsText(file);
  const { text, truncated } = clipText(raw);
  if (!text) {
    throw new AttachmentError(
      kind === 'pdf'
        ? `« ${file.name} » ne contient pas de texte : c’est sans doute un document scanné. Joins-le plutôt en photo.`
        : `« ${file.name} » ne contient pas de texte.`
    );
  }
  return { ...base, kind: 'document', text, truncated };
};

/** Transcription d'un audio devenue une pièce jointe de type document. */
export const transcriptAttachment = (audio, text) => {
  const { text: clipped, truncated } = clipText(text);
  return { id: audio.id, name: audio.name, size: audio.size, kind: 'document', fromAudio: true, text: clipped, truncated };
};

/** Pièce jointe → image à envoyer / document à envoyer, pour le fournisseur. */
export const splitAttachments = (attachments) => ({
  images: attachments.filter((a) => a.image).map((a) => a.image),
  documents: attachments
    .filter((a) => a.kind === 'document' && a.text)
    .map((a) => ({ name: a.fromAudio ? `Audio : ${a.name}` : a.name, text: a.text })),
});

/**
 * Documents à renvoyer avec ce message : ceux des 2 derniers messages de l'élève qui en avaient
 * (pour que les questions de suivi gardent leur contexte), puis les nouveaux. 3 au plus, les nouveaux d'abord retenus.
 */
export const withEarlierDocuments = (history, documents) => {
  const room = Math.max(0, LIMITS.files - documents.length);
  const earlier = [];
  let messagesUsed = 0;
  for (let i = history.length - 1; i >= 0 && messagesUsed < 2; i -= 1) {
    const docs = history[i]?.role === 'eleve' ? history[i].docs : null;
    if (!docs?.length) continue;
    messagesUsed += 1;
    earlier.unshift(...docs);
  }
  return [...earlier.slice(Math.max(0, earlier.length - room)), ...documents];
};
