import React from 'react';
import { ChevronRight, CircleCheck } from 'lucide-react';
import Icon from '../ui/icon';
import { genreLabel, rangLabel, rankOf } from '../../lib/bibliotheque/rangement';

/** Une ligne de document : titre, puis niveau, matière, année, nature et source. */
const DocumentRow = ({ doc, matiere, kept, onOpen }) => (
  <li className="border-b border-ui-separator/60 last:border-b-0">
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
    >
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words type-body">{doc.titre}</span>
        <span className="block type-caption text-ui-label-2">
          {[rangLabel(rankOf(doc)), matiere, doc.annee, genreLabel(doc.genre), doc.source].filter(Boolean).join(' · ')}
        </span>
      </span>
      {kept ? (
        <>
          <Icon icon={CircleCheck} size="menu" className="shrink-0 text-brand-600 dark:text-brand-400" />
          <span className="sr-only">Disponible hors ligne</span>
        </>
      ) : null}
      <Icon icon={ChevronRight} size="menu" className="shrink-0 text-ui-label-2" />
    </button>
  </li>
);

export default DocumentRow;
