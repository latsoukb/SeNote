import React, { useRef } from 'react';
import { useThumbnail } from '../../lib/bibliotheque/thumbnail';
import { levelInfo } from '../../lib/senia/storage';

/** Un document présenté comme un livre : sa première page, le titre dessous (édition publique). */
const BookCard = ({ doc, matiere, onOpen }) => {
  const ref = useRef(null);
  const thumbnail = useThumbnail(doc, ref);
  const details = [matiere?.libelle, doc.niveaux.map((n) => levelInfo(n)?.label || n).join(', ')].filter(Boolean).join(' · ');
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex min-w-0 flex-col self-start text-left outline-none transition-transform duration-100 active:scale-[0.97] motion-reduce:transition-none"
    >
      <span
        ref={ref}
        className="relative block aspect-[3/4] w-full overflow-hidden rounded-[2px] bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.18),0_1px_2px_rgb(0_0_0/0.12),0_10px_20px_-10px_rgb(0_0_0/0.4)] group-focus-visible:ring-2 group-focus-visible:ring-brand-500 group-focus-visible:ring-offset-2"
      >
        {thumbnail ? (
          <img src={thumbnail} alt="" className="h-full w-full object-cover object-top" />
        ) : (
          <span className="flex h-full items-center justify-center p-3 text-center type-footnote text-[#4b5563]" aria-hidden="true">
            {doc.titre}
          </span>
        )}
        {/* Reliure */}
        <span className="pointer-events-none absolute inset-y-0 left-0 w-[5%] bg-gradient-to-r from-black/15 to-transparent" />
      </span>
      <span className="mt-2.5 line-clamp-2 break-words type-footnote font-semibold leading-snug text-ui-label">{doc.titre}</span>
      <span className="mt-0.5 truncate type-caption text-ui-label-2">{details}</span>
    </button>
  );
};

export default BookCard;
