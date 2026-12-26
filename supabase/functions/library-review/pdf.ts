// Ce que le filtre peut savoir d'un PDF : le texte de chaque page, et s'il contient des images.
// Reçoit unpdf en paramètre : le même code se teste sous Node et tourne sous Deno.
// deno-lint-ignore no-explicit-any
export const inspect = async (unpdf: any, bytes: Uint8Array): Promise<{ pages: string[]; images: boolean }> => {
  const { OPS } = await unpdf.getResolvedPDFJS();
  const paint = new Set(Object.entries(OPS).filter(([name]) => /^paint.*(Image|Jpeg)/.test(name)).map(([, code]) => code));
  const pdf = await unpdf.getDocumentProxy(bytes);
  const { text } = await unpdf.extractText(pdf, { mergePages: false });
  let images = false;
  for (let n = 1; n <= pdf.numPages && !images; n++) {
    const page = await pdf.getPage(n);
    const ops = await page.getOperatorList();
    images = ops.fnArray.some((fn: number) => paint.has(fn));
  }
  return { pages: text, images };
};
