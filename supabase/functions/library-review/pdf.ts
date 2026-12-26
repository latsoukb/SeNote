// Ce que le filtre peut savoir d'un PDF : le texte de chaque page, et si quelque chose d'autre y est dessiné.
// Au moindre dessin (image, tracé, dégradé, motif, police dessinée), une personne doit regarder.
// Reçoit unpdf en paramètre : le même code se teste sous Node et tourne sous Deno.
// deno-lint-ignore no-explicit-any
const knownFont = (page: any, name: string) => page.commonObjs.has(name) && !page.commonObjs.get(name).isType3Font;

// deno-lint-ignore no-explicit-any
export const inspect = async (unpdf: any, bytes: Uint8Array): Promise<{ pages: string[]; images: boolean }> => {
  const { OPS } = await unpdf.getResolvedPDFJS();
  const drawing = /^(paint(?!FormXObject)|fill$|eoFill|fillStroke$|stroke$|close(Stroke|FillStroke|EOFillStroke)|shadingFill|set(Fill|Stroke)ColorN|setCharWidth|beginAnnotation)/;
  const visual = new Set(Object.entries(OPS).filter(([name]) => drawing.test(name)).map(([, code]) => code));
  const pdf = await unpdf.getDocumentProxy(bytes);
  const { text } = await unpdf.extractText(pdf, { mergePages: false });
  let images = false;
  for (let n = 1; n <= pdf.numPages && !images; n++) {
    const page = await pdf.getPage(n);
    const ops = await page.getOperatorList();
    images = ops.fnArray.some(
      (fn: number, i: number) =>
        visual.has(fn) ||
        // Police dessinée (Type3) ou introuvable : ses lettres peuvent être n'importe quoi.
        (fn === OPS.setFont && !knownFont(page, ops.argsArray[i][0])),
    );
  }
  return { pages: text, images };
};
