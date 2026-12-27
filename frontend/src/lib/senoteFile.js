import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

/**
 * Fichier .senote : un cahier complet et modifiable dans une archive zip.
 *
 *   manifest.json   { format: 'senote', version, createdAt, app, media: [{ file, type }] }
 *   notebook.json   le cahier (pages, traits, textes, réglages)
 *   media/img-<id>  images de pages ;  media/src-<id>  PDF d'origine
 *
 * Ce module est pur : la lecture et l'écriture des images sont passées en paramètre (testable).
 * Toute erreur de lecture est une SenoteFileError au message lisible ; rien n'est importé à moitié.
 */
export const FORMAT = 'senote';
export const VERSION = 1;
export const EXTENSION = '.senote';
export const MIME = 'application/zip';

/** Garde-fous : un fichier hostile ou corrompu ne doit pas saturer la mémoire. */
export const LIMITS = {
  fileBytes: 300 * 1024 * 1024,
  notebookJsonBytes: 50 * 1024 * 1024,
  mediaBytes: 80 * 1024 * 1024,
  totalBytes: 400 * 1024 * 1024,
  entries: 4000,
  sections: 200,
  pages: 3000,
};

export class SenoteFileError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SenoteFileError';
    this.code = code;
  }
}
const fail = (code, message) => {
  throw new SenoteFileError(code, message);
};

const IMG_PREFIX = 'img:';
const MEDIA_NAME = /^media\/(img|src)-([A-Za-z0-9_-]{1,64})$/;
const MEDIA_TYPE = /^(image\/[a-z0-9.+-]{1,40}|application\/pdf)$/i;

/** Migrations : MIGRATIONS[n] transforme un cahier de la version n en version n+1. */
export const MIGRATIONS = {};

/** Chemin de dossiers lu ou écrit : noms non vides, 50 niveaux au plus, 200 caractères chacun. */
const normalizeFolderPath = (value) =>
  Array.isArray(value)
    ? value.filter((s) => typeof s === 'string' && s.trim()).slice(0, 50).map((s) => s.trim().slice(0, 200))
    : [];

const randomId = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-3)}`;

/* ── Parcours ─────────────────────────────────────────────────────────────── */

const walk = (value, fn) => {
  if (Array.isArray(value)) return value.map((v) => walk(v, fn));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, fn)]));
  }
  return fn(value);
};
const pagesOf = (nb) => (nb.sections || []).flatMap((s) => s.pages || []);

/** Images (identifiants sans préfixe) et PDF d'origine utilisés par un cahier. */
export const collectMedia = (nb) => {
  const images = new Set();
  const sources = new Set();
  pagesOf(nb).forEach((p) => {
    if (typeof p?.pdfBackground === 'string' && p.pdfBackground.startsWith(IMG_PREFIX)) {
      images.add(p.pdfBackground.slice(IMG_PREFIX.length));
    }
    (Array.isArray(p?.images) ? p.images : []).forEach((im) => {
      if (typeof im?.src === 'string' && im.src.startsWith(IMG_PREFIX)) images.add(im.src.slice(IMG_PREFIX.length));
    });
    if (typeof p?.pdfSource?.id === 'string') sources.add(p.pdfSource.id);
  });
  return { images: [...images], sources: [...sources] };
};

/* ── Export ───────────────────────────────────────────────────────────────── */

const blobBytes = async (blob) => new Uint8Array(await blob.arrayBuffer());

/**
 * @param notebook  le cahier tel que stocké
 * @param readers   { readImage(id) → Blob|null, readSource(id) → Blob|null }
 * @returns {{ bytes: Uint8Array, missing: number }}  `missing` : médias absents de cet appareil
 */
/** Le sujet d'un examen ou d'un devoir n'est pas dans le cahier : il ne part pas avec lui. */
export const buildSenoteFile = async ({ sujet: _sujet, ...notebook }, readers, { app = '', folderPath = [] } = {}) => {
  const { images, sources } = collectMedia(notebook);
  const files = {};
  const media = [];
  let missing = 0;
  const add = async (file, blob) => {
    if (!blob) {
      missing += 1;
      return;
    }
    files[file] = [await blobBytes(blob), { level: 0 }]; // déjà compressé (JPEG, PDF…)
    media.push({ file, type: blob.type || 'application/octet-stream' });
  };
  for (const id of images) await add(`media/img-${id}`, await readers.readImage(id));
  for (const id of sources) await add(`media/src-${id}`, await readers.readSource(id));

  // Chemin des dossiers du cahier (noms, de la racine au dossier) : l'arborescence voyage avec le fichier.
  const path = normalizeFolderPath(folderPath);
  const manifest = { format: FORMAT, version: VERSION, createdAt: new Date().toISOString(), app, media, ...(path.length ? { folderPath: path } : {}) };
  files['manifest.json'] = [strToU8(JSON.stringify(manifest)), { level: 6 }];
  files['notebook.json'] = [strToU8(JSON.stringify(notebook)), { level: 6 }];
  return { bytes: zipSync(files), missing };
};

export const senoteFileName = (notebook) => {
  const base =
    (notebook?.title || 'Cahier')
      .replace(/[/\\?%*:|"<>]/g, '-')
      .trim()
      .slice(0, 80) || 'Cahier';
  return `${base}${EXTENSION}`;
};

/* ── Lecture et validation ────────────────────────────────────────────────── */

const parseJson = (bytes, what) => {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    return fail('invalid', `${what} est illisible : le fichier est endommagé.`);
  }
};
const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

const validateNotebook = (nb) => {
  if (!isObject(nb)) fail('invalid', 'Le cahier contenu dans ce fichier est invalide.');
  if (!Array.isArray(nb.sections) || nb.sections.length === 0) fail('invalid', 'Ce fichier ne contient aucune page.');
  if (nb.sections.length > LIMITS.sections) fail('too_big', 'Ce cahier contient trop de sections.');
  let pages = 0;
  for (const s of nb.sections) {
    if (!isObject(s) || !Array.isArray(s.pages)) fail('invalid', 'Une section du cahier est invalide.');
    pages += s.pages.length;
    if (pages > LIMITS.pages) fail('too_big', 'Ce cahier contient trop de pages.');
    for (const p of s.pages) if (!isObject(p)) fail('invalid', 'Une page du cahier est invalide.');
  }
  if (nb.title != null && typeof nb.title !== 'string') fail('invalid', 'Le titre du cahier est invalide.');
  let hostile = false;
  const scan = (v, depth) => {
    if (depth > 60) hostile = true;
    else if (Array.isArray(v)) v.forEach((x) => scan(x, depth + 1));
    else if (isObject(v)) {
      if (Object.prototype.hasOwnProperty.call(v, '__proto__')) hostile = true;
      Object.values(v).forEach((x) => scan(x, depth + 1));
    }
  };
  scan(nb, 0);
  if (hostile) fail('invalid', 'Ce fichier contient des données invalides.');
};

/**
 * Lit un fichier .senote.
 * @returns {{ notebook, version, media: Map<string, { blob: Blob, kind: 'img'|'src', id: string }> }}
 */
export const parseSenoteFile = (input) => {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length > LIMITS.fileBytes) fail('too_big', 'Ce fichier est trop volumineux.');
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    fail('not_senote', 'Ce fichier n’est pas un cahier SeNote.');
  }
  let total = 0;
  let count = 0;
  let entries;
  try {
    entries = unzipSync(bytes, {
      filter: (f) => {
        count += 1;
        total += f.originalSize;
        if (count > LIMITS.entries || total > LIMITS.totalBytes) fail('too_big', 'Ce fichier est trop volumineux.');
        if (f.name === 'manifest.json') return f.originalSize <= 1024 * 1024;
        if (f.name === 'notebook.json') {
          if (f.originalSize > LIMITS.notebookJsonBytes) fail('too_big', 'Ce cahier est trop volumineux.');
          return true;
        }
        if (MEDIA_NAME.test(f.name)) {
          if (f.originalSize > LIMITS.mediaBytes) fail('too_big', 'Une image de ce fichier est trop volumineuse.');
          return true;
        }
        return false; // tout le reste est ignoré : aucun chemin du fichier n'est jamais utilisé tel quel
      },
    });
  } catch (e) {
    if (e instanceof SenoteFileError) throw e;
    return fail('invalid', 'Ce fichier est endommagé et ne peut pas être ouvert.');
  }

  if (!entries['manifest.json']) fail('not_senote', 'Ce fichier n’est pas un cahier SeNote.');
  const manifest = parseJson(entries['manifest.json'], 'L’en-tête du fichier');
  if (!isObject(manifest) || manifest.format !== FORMAT) fail('not_senote', 'Ce fichier n’est pas un cahier SeNote.');
  const version = manifest.version;
  if (!Number.isInteger(version) || version < 1) fail('invalid', 'La version de ce fichier est invalide.');
  if (version > VERSION) {
    fail('too_new', 'Ce fichier vient d’une version plus récente de SeNote. Mets l’application à jour pour l’ouvrir.');
  }
  if (!entries['notebook.json']) fail('invalid', 'Ce fichier ne contient pas de cahier.');

  let notebook = parseJson(entries['notebook.json'], 'Le cahier');
  for (let v = version; v < VERSION; v += 1) {
    const migrate = MIGRATIONS[v];
    if (!migrate) fail('invalid', 'Ce fichier est d’un format que cette version ne sait plus lire.');
    notebook = migrate(notebook);
  }
  validateNotebook(notebook);

  const types = new Map();
  (Array.isArray(manifest.media) ? manifest.media : []).forEach((m) => {
    if (isObject(m) && typeof m.file === 'string' && typeof m.type === 'string' && MEDIA_TYPE.test(m.type)) {
      types.set(m.file, m.type);
    }
  });
  const media = new Map();
  for (const [name, data] of Object.entries(entries)) {
    const m = MEDIA_NAME.exec(name);
    const type = types.get(name);
    if (!m || !type) continue; // média sans type déclaré valide : ignoré
    media.set(name, { kind: m[1], id: m[2], blob: new Blob([data], { type }) });
  }
  return { notebook, version, media, folderPath: normalizeFolderPath(manifest.folderPath) };
};

/* ── Préparation de l'import ──────────────────────────────────────────────── */

/**
 * Donne de nouveaux identifiants au cahier (il ne peut ainsi jamais écraser un cahier existant),
 * réécrit les références d'images et retire celles dont le média est absent du fichier.
 * @returns {{ notebook, images: [newId, Blob][], sources: [newId, Blob][] }}
 */
export const prepareImport = ({ notebook, media }, { folderId = null, now = Date.now() } = {}) => {
  const idMap = new Map();
  const fresh = (old, prefix) => {
    const id = randomId(prefix);
    if (typeof old === 'string') idMap.set(old, id);
    return id;
  };
  const images = [];
  const sources = [];
  const imgMap = new Map();
  const srcMap = new Map();
  const mediaFor = (kind, oldId) => media.get(`media/${kind}-${oldId}`);

  const mapPage = (p) => {
    const page = { ...p, id: fresh(p.id, 'page') };
    if (typeof page.pdfBackground === 'string' && page.pdfBackground.startsWith(IMG_PREFIX)) {
      const oldId = page.pdfBackground.slice(IMG_PREFIX.length);
      const item = mediaFor('img', oldId);
      if (item) {
        if (!imgMap.has(oldId)) {
          const id = randomId('img');
          imgMap.set(oldId, id);
          images.push([id, item.blob]);
        }
        page.pdfBackground = `${IMG_PREFIX}${imgMap.get(oldId)}`;
      } else {
        delete page.pdfBackground; // image absente : page blanche plutôt qu'une page cassée
      }
    }
    if (Array.isArray(page.images)) {
      // Images posées sur la page : même règle (une image absente du fichier est simplement retirée).
      page.images = page.images
        .map((im) => {
          if (!isObject(im) || typeof im.src !== 'string' || !im.src.startsWith(IMG_PREFIX)) return null;
          const oldId = im.src.slice(IMG_PREFIX.length);
          const item = mediaFor('img', oldId);
          if (!item) return null;
          if (!imgMap.has(oldId)) {
            const id = randomId('img');
            imgMap.set(oldId, id);
            images.push([id, item.blob]);
          }
          return { ...im, id: randomId('im'), src: `${IMG_PREFIX}${imgMap.get(oldId)}` };
        })
        .filter(Boolean);
    }
    if (isObject(page.pdfSource) && typeof page.pdfSource.id === 'string') {
      const oldId = page.pdfSource.id;
      const item = mediaFor('src', oldId);
      if (item) {
        if (!srcMap.has(oldId)) {
          const id = randomId('src');
          srcMap.set(oldId, id);
          sources.push([id, item.blob]);
        }
        page.pdfSource = { ...page.pdfSource, id: srcMap.get(oldId) };
      } else {
        delete page.pdfSource;
      }
    }
    return page;
  };

  const mapped = notebook.sections.map((s) => ({ ...s, id: fresh(s.id, 'sec'), pages: s.pages.map(mapPage) }));
  const newId = fresh(notebook.id, 'nb');
  // Une référence à un ancien identifiant de page ou de section (signet, dernière page vue…) suit le nouveau.
  const remap = (v) => (typeof v === 'string' && idMap.has(v) ? idMap.get(v) : v);
  const sections = walk(mapped, remap);
  const rest = Object.fromEntries(
    Object.entries(notebook)
      .filter(([k]) => k !== 'sections')
      .map(([k, v]) => [k, walk(v, remap)])
  );
  return {
    notebook: {
      ...rest,
      id: newId,
      title: (notebook.title || 'Cahier importé').slice(0, 200),
      sections,
      folderId,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    },
    images,
    sources,
  };
};
