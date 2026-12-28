import { createLucideIcon } from 'lucide-react';

/**
 * Icônes de matière des dossiers, dessinées pour SeNote (grille de 24, trait fixé par index.css).
 * Enregistrées dans `folder.symbol`, et non dans l'ancien champ `icon` : une version plus ancienne de
 * l'app y remet « folder » et l'enverrait à tous les appareils ; elle garde en revanche les champs qu'elle ne connaît pas.
 */
const make = (name, shapes) =>
  createLucideIcon(name, shapes.map((s, i) => (typeof s === 'string' ? ['path', { d: s, key: i }] : [s[0], { ...s[1], key: i }])));

export const FOLDER_SYMBOLS = [
  { id: 'maths', name: 'Maths', icon: make('sn-maths', ['M2.5 13.5H5l3 6.5L12.5 4H21', 'm14 10.5 6 7', 'm20 10.5-6 7']) },
  { id: 'code', name: 'Code', icon: make('sn-code', [['rect', { x: 2.5, y: 4, width: 19, height: 16, rx: 3 }], 'm7 9 3.5 3L7 15', 'M13 15.5h4']) },
  {
    id: 'sciences',
    name: 'Sciences',
    icon: make('sn-sciences', ['M9 3h6', 'M10.2 3v6.2L4.9 18A2 2 0 0 0 6.6 21h10.8a2 2 0 0 0 1.7-3l-5.3-8.8V3', 'M7.4 14.5h9.2', 'M10.5 17.7h.01', 'M14 17.2h.01']),
  },
  {
    id: 'langues',
    name: 'Langues',
    icon: make('sn-langues', [
      'M5 3h8a2.5 2.5 0 0 1 2.5 2.5v4A2.5 2.5 0 0 1 13 12H8.5L5 15v-3a2.5 2.5 0 0 1-2.5-2.5v-4A2.5 2.5 0 0 1 5 3Z',
      'm6.8 9.3 2.2-4 2.2 4',
      'M7.8 7.8h2.4',
      'M19 9a2.5 2.5 0 0 1 2.5 2.5v4A2.5 2.5 0 0 1 19 18v3l-3.5-3H12a2.5 2.5 0 0 1-2.3-1.6',
    ]),
  },
  {
    id: 'histoire',
    name: 'Histoire',
    icon: make('sn-histoire', ['M4 3.5h16', 'M6.5 3.5c0 2 1 3.5 2.5 3.5h6c1.5 0 2.5-1.5 2.5-3.5', 'M8 7v10', 'M12 7v10', 'M16 7v10', 'M6 17h12', 'M4 20.5h16']),
  },
  {
    id: 'geographie',
    name: 'Géographie',
    icon: make('sn-geographie', [['circle', { cx: 10.5, cy: 9.5, r: 6 }], 'M4.5 9.5h12', 'M10.5 3.5c1.9 1.8 2.6 3.8 2.6 6s-.7 4.2-2.6 6c-1.9-1.8-2.6-3.8-2.6-6s.7-4.2 2.6-6Z', 'M17.4 3.6a9 9 0 0 1-11 14', 'M11.5 18.5v3', 'M7.5 21.5h8']),
  },
  { id: 'musique', name: 'Musique', icon: make('sn-musique', [['circle', { cx: 6, cy: 17.5, r: 2.7 }], ['circle', { cx: 16.8, cy: 15.5, r: 2.7 }], 'M8.7 17.5V6l10.8-2.5v12', 'M8.7 10 19.5 7.5']) },
  {
    id: 'art',
    name: 'Art',
    icon: make('sn-art', ['M12 3a9 9 0 0 0 0 18c1.7 0 2.2-1.1 1.8-2.4-.5-1.6.4-2.9 2-2.9h2.1c1.8 0 3.1-1.4 3.1-3.3C20.8 7 16.9 3 12 3Z', 'M7.3 12.3h.01', 'M9 8h.01', 'M13.5 6.8h.01', 'M17.2 9.8h.01']),
  },
  {
    id: 'sport',
    name: 'Sport',
    icon: make('sn-sport', [['circle', { cx: 12, cy: 12, r: 9 }], 'm12 8 3.8 2.8-1.4 4.4H9.6l-1.4-4.4Z', 'M12 8V3', 'm15.8 10.8 4.8-1.5', 'm14.4 15.2 2.9 4', 'm9.6 15.2-2.9 4', 'M8.2 10.8 3.4 9.3']),
  },
  { id: 'business', name: 'Business', icon: make('sn-business', ['M3.5 3.5V18a2.5 2.5 0 0 0 2.5 2.5h14.5', 'm7.5 15 3.8-4.3 3 2.6L20 6.5', 'M15.8 6.5H20v4.2']) },
  {
    id: 'droit',
    name: 'Droit',
    icon: make('sn-droit', ['M12 3v17.5', 'M8 20.5h8', 'M4.8 6.5h14.4', 'M4.8 6.5 2.2 13a2.7 2.7 0 0 0 5.2 0Z', 'M19.2 6.5 16.6 13a2.7 2.7 0 0 0 5.2 0Z']),
  },
  {
    id: 'sante',
    name: 'Santé',
    icon: make('sn-sante', ['M12 20.5C6 16.6 3 13 3 9a4.8 4.8 0 0 1 9-2.4A4.8 4.8 0 0 1 21 9c0 4-3 7.6-9 11.5Z', 'M6.3 12h2.9l1.7-3 2.6 5 1.6-2h2.6']),
  },
  {
    id: 'physique',
    name: 'Physique',
    icon: make('sn-physique', [
      ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, transform: 'rotate(35 12 12)' }],
      ['ellipse', { cx: 12, cy: 12, rx: 9.5, ry: 3.8, transform: 'rotate(-35 12 12)' }],
      'M12 12h.01',
    ]),
  },
  { id: 'geometrie', name: 'Géométrie', icon: make('sn-geometrie', ['M3.5 20.5V5.2c0-.9 1-1.3 1.7-.7L20 18.8c.6.6.2 1.7-.7 1.7Z', 'M7.5 16.5v-4.2l4.3 4.2Z', 'M14.5 4.5a8 8 0 0 1 5 5']) },
  { id: 'statistiques', name: 'Statistiques', icon: make('sn-statistiques', [['rect', { x: 3.5, y: 12, width: 4.5, height: 8.5, rx: 1.2 }], ['rect', { x: 9.75, y: 3.5, width: 4.5, height: 17, rx: 1.2 }], ['rect', { x: 16, y: 8, width: 4.5, height: 12.5, rx: 1.2 }]]) },
  { id: 'economie', name: 'Économie', icon: make('sn-economie', [['circle', { cx: 9, cy: 9, r: 6 }], 'M17.2 9.5a6 6 0 1 1-7.7 7.7', 'M7.5 7 9 5.8v6.4']) },
  { id: 'lecture', name: 'Lecture', icon: make('sn-lecture', ['M12 6.5C10 4.8 7 4.2 3 4.5v13.7c4-.3 7 .3 9 2 2-1.7 5-2.3 9-2V4.5c-4-.3-7 .3-9 2Z', 'M12 6.5v13.7', 'M6 8.7c1.2 0 2.2.2 3 .6']) },
  { id: 'etudes', name: 'Études', icon: make('sn-etudes', ['m12 4.5 10 4.7-10 4.7L2 9.2Z', 'M6.5 11.5v4.7c1.6 1.5 3.4 2.3 5.5 2.3s3.9-.8 5.5-2.3v-4.7', 'M22 9.2v6.3']) },
  { id: 'projets', name: 'Projets', icon: make('sn-projets', [['rect', { x: 3, y: 7.5, width: 18, height: 12.5, rx: 2.5 }], 'M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5', 'M3 12.5c5.5 2.5 12.5 2.5 18 0', 'M12 13.5v2']) },
  { id: 'personnel', name: 'Personnel', icon: make('sn-personnel', [['circle', { cx: 12, cy: 8, r: 4.5 }], 'M3.5 20.5c.8-4 4-6 8.5-6s7.7 2 8.5 6', 'M10.3 8.7c.9 1 2.5 1 3.4 0']) },
];

const byId = new Map(FOLDER_SYMBOLS.map((s) => [s.id, s]));

/** Icône choisie pour un dossier, ou null (aucune, ou venue d'une version plus récente). */
export const folderSymbol = (folder) => byId.get(folder?.symbol)?.icon || null;
