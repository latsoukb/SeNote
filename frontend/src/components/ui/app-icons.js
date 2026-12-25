/**
 * Icônes propres à SeNote, dessinées comme celles de Lucide (grille de 24, trait
 * 1,75 fixé par index.css) : elles se rangent à côté des autres sans détonner.
 * `ExamIcon` et `LibraryIcon` nomment le choix fait dans Lucide, pour que les
 * examens ne reprennent jamais l'icône du Pomodoro (Timer).
 */
import { ClipboardPenLine, DraftingCompass, LibraryBig, Ruler, createLucideIcon } from 'lucide-react';

const path = (d, key) => ['path', { d, key }];

/** SeNia : un robot coiffé du mortier de diplômé. */
export const SeniaIcon = createLucideIcon('senia', [
  path('M12 2 2.5 5.5 12 9l9.5-3.5Z', 'mortier'),
  path('M21.5 5.5V10', 'gland'),
  ['rect', { x: '5', y: '11', width: '14', height: '10', rx: '3', key: 'tete' }],
  path('M7.5 7.5V11', 'calotte-g'),
  path('M16.5 7.5V11', 'calotte-d'),
  path('M9.5 15v1.5', 'oeil-g'),
  path('M14.5 15v1.5', 'oeil-d'),
  path('M2 15v2', 'oreille-g'),
  path('M22 15v2', 'oreille-d'),
]);

const ProtractorIcon = createLucideIcon('protractor', [
  path('M2 18a10 10 0 0 1 20 0Z', 'arc'),
  path('M9 18a3 3 0 0 1 6 0', 'centre'),
  path('M12 8v3', 'h'),
  path('m4.9 10.9 2.1 2.1', 'g'),
  path('m19.1 10.9-2.1 2.1', 'd'),
]);
const SetSquare45Icon = createLucideIcon('set-square-45', [
  path('M3 3v18h18Z', 'bord'),
  path('M7.5 12.5v4h4Z', 'jour'),
]);
const SetSquare3060Icon = createLucideIcon('set-square-30-60', [
  path('M6 2v20h12Z', 'bord'),
  path('M9.5 13v5.5h3.3Z', 'jour'),
]);

export const ExamIcon = ClipboardPenLine;
export const LibraryIcon = LibraryBig;

/** Icône d'un instrument posé (`{ type, variant }`) ; sans instrument, la règle. */
export const instrumentIcon = (inst) => {
  if (inst?.type === 'compass') return DraftingCompass;
  if (inst?.type === 'protractor') return ProtractorIcon;
  if (inst?.type === 'setSquare') return inst.variant === '30-60' ? SetSquare3060Icon : SetSquare45Icon;
  return Ruler;
};
