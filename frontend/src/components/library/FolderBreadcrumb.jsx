import React from 'react';
import { ChevronRight } from 'lucide-react';

/**
 * Fil d'Ariane de la bibliothèque : « Tous les cahiers › Année › Cours ».
 * Chaque niveau est un bouton (le retour d'un niveau est dans la barre du haut).
 * Pendant un glisser, chaque niveau est une cible de dépôt (`data-drop-id`).
 */
const FolderBreadcrumb = ({ chain, onNavigate }) => {
  if (!chain.length) return null;

  const crumbs = [{ id: 'all', name: 'Tous les cahiers', dropId: 'root' }, ...chain.map((f) => ({ id: f.id, name: f.name, dropId: `folder:${f.id}` }))];

  return (
    <nav aria-label="Fil d’Ariane" className="-ml-1 mb-3 flex min-w-0 items-center type-footnote">
      <ol className="flex min-w-0 items-center scroll-row overflow-x-auto whitespace-nowrap">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={c.id} className="flex min-w-0 shrink-0 items-center">
              {i > 0 ? <ChevronRight size={14} aria-hidden="true" className="mx-0.5 shrink-0 text-ui-label-3" /> : null}
              {last ? (
                <span aria-current="location" className="truncate px-1 font-semibold text-ui-label">
                  {c.name}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate(c.id)}
                  data-drop-id={c.dropId}
                  className="max-w-[12rem] truncate rounded-md px-1 py-0.5 text-ui-label-2 outline-none hover:text-ui-label focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  {c.name}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default FolderBreadcrumb;
