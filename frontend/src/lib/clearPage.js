/**
 * « Effacer la page » : retire tout ce qui est posé sur la page (traits, textes, images, caches, instruments),
 * jamais la page, ni son papier, ni le document importé, ni la marge.
 */
const LAYERS = [
  ['strokes', 'stroke'],
  ['textBoxes', 'text'],
  ['instruments', 'instrument'],
  ['images', 'image'],
  ['masks', 'mask'],
];

/** Ce qui serait effacé, par couche. `mayErase(kind, id)` : dans un cahier partagé, limite aux éléments permis. */
export const clearablePart = (page, mayErase = () => true) => {
  const removed = {};
  LAYERS.forEach(([layer, kind]) => {
    const list = (page?.[layer] || []).filter((e) => mayErase(kind, e.id));
    if (list.length) removed[layer] = list;
  });
  return Object.keys(removed).length ? removed : null;
};

/** Modification de page qui retire `removed` et garde tout le reste (ce qu'un autre vient d'écrire, par exemple). */
export const withoutPart = (page, removed) => {
  const patch = {};
  Object.entries(removed).forEach(([layer, list]) => {
    const gone = new Set(list.map((e) => e.id));
    patch[layer] = (page[layer] || []).filter((e) => !gone.has(e.id));
  });
  return patch;
};

/** L'inverse : remet ce qui manque, sous ce qui a été écrit depuis. */
export const withPart = (page, removed) => {
  const patch = {};
  Object.entries(removed).forEach(([layer, list]) => {
    const here = new Set((page[layer] || []).map((e) => e.id));
    patch[layer] = [...list.filter((e) => !here.has(e.id)), ...(page[layer] || [])];
  });
  return patch;
};
