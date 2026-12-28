// Mock data for SeNote - simulates user's notebooks library

// `color` : couverture mate et unie (refonte, spec section 2) ; `gradient` : ancien rendu.
export const COVER_TEMPLATES = [
  { id: 'cover-blue', color: '#3E6CC9', name: 'Bleu', gradient: 'linear-gradient(135deg, #3B82F6 0%, #1E40AF 100%)' },
  { id: 'cover-emerald', color: '#1E9470', name: 'Émeraude', gradient: 'linear-gradient(135deg, #10B981 0%, #047857 100%)' },
  { id: 'cover-cyan', color: '#1D93AD', name: 'Cyan', gradient: 'linear-gradient(135deg, #06B6D4 0%, #0E7490 100%)' },
  { id: 'cover-rose', color: '#CF4560', name: 'Rose', gradient: 'linear-gradient(135deg, #F43F5E 0%, #9F1239 100%)' },
  { id: 'cover-violet', color: '#7556CC', name: 'Violet', gradient: 'linear-gradient(135deg, #8B5CF6 0%, #5B21B6 100%)' },
  { id: 'cover-slate', color: '#4A5566', name: 'Ardoise', gradient: 'linear-gradient(135deg, #475569 0%, #1E293B 100%)' },
  { id: 'cover-paper', color: '#E6DCC3', name: 'Papier', gradient: 'linear-gradient(135deg, #FDF6E3 0%, #E7DFC6 100%)' },
  { id: 'cover-leather', color: '#744528', name: 'Cuir', gradient: 'linear-gradient(135deg, #92400E 0%, #451A03 100%)' },
];

export const FOLDER_COLORS = [
  { color: '#3B82F6', name: 'Bleu' },
  { color: '#10B981', name: 'Vert' },
  { color: '#06B6D4', name: 'Cyan' },
  { color: '#F43F5E', name: 'Rouge' },
  { color: '#8B5CF6', name: 'Violet' },
  { color: '#64748B', name: 'Ardoise' },
  { color: '#EC4899', name: 'Rose' },
  { color: '#0891B2', name: 'Bleu canard' },
  { color: '#F97316', name: 'Orange' },
  { color: '#EAB308', name: 'Jaune' },
  { color: '#84CC16', name: 'Vert clair' },
];

const makePage = (template = 'seyes') => ({
  id: `page-${Math.random().toString(36).slice(2, 10)}`,
  template,
  strokes: [],
  textBoxes: [],
  createdAt: Date.now(),
});

export const initialFolders = [];
export const initialNotebooks = [];

export const PEN_COLORS = [
  '#0F172A',
  '#2563EB',
  '#DC2626',
  '#16A34A',
  '#6366F1',
  '#9333EA',
  '#0891B2',
  '#EC4899',
  '#FFFFFF',
];

export const HIGHLIGHTER_COLORS = [
  '#FFF700', // jaune fluo
  '#00FF41', // vert néon
  '#FF2D95', // rose fluo
  '#00CFFF', // bleu cyan
  '#FF1493', // rose vif
  '#CCFF00', // lime
  '#FF00FF', // magenta
];

export const newPage = makePage;

/** `bg` : fond de page (référence ou image), ou { src, pdfSource } quand l'original est gardé. */
export const newPdfPage = (bg) => ({
  id: `page-${Math.random().toString(36).slice(2, 10)}`,
  template: 'pdf',
  pdfBackground: typeof bg === 'object' && bg ? bg.src : bg,
  ...(typeof bg === 'object' && bg?.pdfSource ? { pdfSource: bg.pdfSource } : {}),
  strokes: [],
  textBoxes: [],
  createdAt: Date.now(),
});

export const newFolder = (name = 'Nouveau dossier', color = FOLDER_COLORS[0].color, symbol = null) => ({
  id: `folder-${Math.random().toString(36).slice(2, 10)}`,
  name,
  color,
  icon: 'folder',
  // Icône de matière (lib/folderSymbols.js) : absente quand il n'y en a pas, comme sur les anciens dossiers.
  ...(symbol ? { symbol } : {}),
  createdAt: Date.now(),
});

export const newSection = (title = 'Onglet 1', pageTemplate = 'seyes') => ({
  id: `sec-${Math.random().toString(36).slice(2, 10)}`,
  title,
  pages: [makePage(pageTemplate)],
});

export const newNotebook = (
  title = 'Nouveau cahier',
  cover = 'cover-blue',
  pageTemplate = 'seyes',
  folderId = null
) => ({
  id: `nb-${Math.random().toString(36).slice(2, 10)}`,
  title,
  cover,
  pageTemplate,
  folderId,
  pinned: false,
  sections: [newSection('Onglet 1', pageTemplate)],
  updatedAt: Date.now(),
  createdAt: Date.now(),
});
