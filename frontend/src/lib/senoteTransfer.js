import {
  getPageImageBlob,
  getPdfSource,
  hasRoomForPageImages,
  pageImagesAvailable,
  putPageImageBlob,
  putPdfSource,
} from './pageImages';
import { SenoteFileError, buildSenoteFile, parseSenoteFile, prepareImport, senoteFileName, MIME } from './senoteFile';

/** Le cahier sous forme de fichier .senote (Blob). `missing` : médias absents de l'appareil. */
export const notebookToSenoteBlob = async (notebook, { folderPath = [] } = {}) => {
  const { bytes, missing } = await buildSenoteFile(
    notebook,
    { readImage: getPageImageBlob, readSource: getPdfSource },
    { app: 'SeNote', folderPath }
  );
  return { blob: new Blob([bytes], { type: MIME }), missing };
};

/** Exporte un cahier en .senote (téléchargement). Renvoie { missing } : médias absents de l'appareil. */
export const exportNotebookToSenote = async (notebook, options = {}) => {
  const { blob, missing } = await notebookToSenoteBlob(notebook, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = senoteFileName(notebook);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { missing };
};

/**
 * Lit un fichier .senote choisi par l'utilisateur, enregistre ses images sur l'appareil et renvoie
 * le cahier prêt à être ajouté. Rien n'est écrit si le fichier est invalide ou si la place manque.
 */
export const readSenoteForImport = async (file, { folderId = null } = {}) => {
  const parsed = parseSenoteFile(await file.arrayBuffer());
  const { notebook, images, sources } = prepareImport(parsed, { folderId });
  const blobs = [...images, ...sources];
  if (blobs.length) {
    if (!(await pageImagesAvailable())) {
      throw new SenoteFileError('storage', 'Le stockage de cet appareil est indisponible : les images ne peuvent pas être enregistrées.');
    }
    const bytes = blobs.reduce((n, [, b]) => n + b.size, 0);
    if (!(await hasRoomForPageImages(bytes))) {
      throw new SenoteFileError('storage', 'Plus assez de place sur l’appareil pour importer ce cahier.');
    }
    for (const [id, blob] of images) await putPageImageBlob(id, blob);
    for (const [id, blob] of sources) await putPdfSource(id, blob);
  }
  return { notebook, pages: notebook.sections.reduce((n, s) => n + s.pages.length, 0), folderPath: parsed.folderPath };
};
