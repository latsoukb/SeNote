/** Erreurs du navigateur ou d'une bibliothèque : leur texte, technique et en anglais, n'est jamais montré. */
const TECHNICAL_NAME = /^(DOMException|(Type|Range|Reference|Syntax|URI|Eval|InvalidState|Abort|Unknown|NotFound|Version|Timeout|Network|Data|DataClone|TransactionInactive|QuotaExceeded|NotSupported|NotAllowed|NotReadable|Security|Constraint|ChunkLoad|FunctionsFetch|FunctionsHttp|Encoding)Error|\w+Exception)$/;
const TECHNICAL_TEXT = /\b(failed|error|undefined|null|cannot|unable|invalid|unexpected|not|could|chunk|database)\b/i;

/** Message à montrer pour cette erreur : le sien s'il a été écrit pour l'utilisateur, sinon `fallback`. */
export const userMessage = (err, fallback = 'Réessaie dans un instant.') => {
  const text = err?.message;
  if (!text || (typeof DOMException !== 'undefined' && err instanceof DOMException)) return fallback;
  return TECHNICAL_NAME.test(err.name || '') || TECHNICAL_TEXT.test(text) ? fallback : text;
};
