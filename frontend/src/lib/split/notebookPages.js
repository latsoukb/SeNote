import { render } from '../senia/pageSnapshot';
import { PAGE_W } from '../pageDimensions';

/**
 * Second cahier, en lecture seule : chaque page est dessinée en image (gabarit, traits, textes),
 * au même rendu que l'export, à la résolution native du cahier. Rien n'est écrit dans le cahier.
 */
export const renderNotebookPage = (page) => render(page, PAGE_W, 0.86);
