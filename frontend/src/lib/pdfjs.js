/**
 * pdf.js, version « legacy » plus nos compléments, pour les navigateurs anciens,
 * dans la page comme dans le worker. Toujours importer pdf.js d'ici, jamais
 * `pdfjs-dist` directement.
 */
import './pdfPolyfills';
import { GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';

if (typeof window !== 'undefined' && 'Worker' in window) {
  GlobalWorkerOptions.workerPort = new Worker(new URL('./pdfWorker.js', import.meta.url));
}

export * from 'pdfjs-dist/legacy/build/pdf.mjs';
