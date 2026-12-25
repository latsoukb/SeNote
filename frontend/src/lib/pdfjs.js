/**
 * pdf.js, version « legacy » plus nos compléments, pour les navigateurs anciens.
 * Toujours importer pdf.js d'ici, jamais `pdfjs-dist` directement.
 *
 * Le worker est `public/pdf.worker.mjs` (généré par craco.config.js) : un fichier
 * du même site, sans découpage webpack. Pas de `workerPort` : pdf.js crée lui-même
 * le worker à partir de cette URL, et retombe sur ce même fichier s'il le faut.
 */
import './pdfPolyfills';
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

GlobalWorkerOptions.workerSrc = `${(process.env.PUBLIC_URL || '').replace(/\/$/, '')}/pdf.worker.mjs`;

export * from 'pdfjs-dist/legacy/build/pdf.mjs';
