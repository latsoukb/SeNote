import React from 'react';
import { useNavigate } from 'react-router-dom';
import { House, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNotes } from '../context/NotesContext';
import { useOpenNotebooks } from '../context/OpenNotebooksContext';
import Icon from './ui/icon';

/**
 * Onglets : les cahiers ouverts (voir CONTEXT.md). La rangée n'apparaît qu'à
 * partir de deux cahiers ouverts (sauf dans l'éditeur, où elle porte l'unique bouton Accueil), dans la même matière que les barres
 * (spec section 3).
 */
const OpenNotebookTabBar = ({ activeId = null, alwaysShow = false }) => {
  const navigate = useNavigate();
  const { notebooks } = useNotes();
  const { openIds, closeNotebook } = useOpenNotebooks();

  // Un cahier = un onglet, même si son identifiant se trouve plusieurs fois dans la liste.
  const openTabs = [...new Set(openIds)].filter((id) => notebooks.some((n) => n.id === id));
  // Dans l'éditeur la barre reste là même avec un seul cahier : c'est la seule place du bouton Accueil.
  // À l'accueil, un seul onglet ouvert suffit pour qu'on le voie et qu'on le rouvre d'un toucher.
  if (openTabs.length < 2 && !alwaysShow && !(openTabs.length === 1 && activeId === null)) return null;

  const titleFor = (id) => notebooks.find((n) => n.id === id)?.title || 'Cahier';

  const handleClose = (id, e) => {
    e.stopPropagation();
    const remaining = openTabs.filter((x) => x !== id);
    closeNotebook(id);
    if (activeId === id) {
      navigate(remaining.length > 0 ? `/notebook/${remaining[remaining.length - 1]}` : '/');
    }
  };

  return (
    <div
      role="tablist"
      aria-label="Cahiers ouverts"
      className="material-bar relative z-40 flex h-11 shrink-0 items-center gap-1 overflow-x-auto px-1.5 shadow-[0_0.5px_0_hsl(var(--ui-separator))] thin-scroll"
    >
      <button
        type="button"
        onClick={() => navigate('/')}
        aria-label="Accueil"
        className={cn(
          'flex h-9 w-11 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
          activeId === null
            ? 'bg-ui-surface text-ui-label shadow-sm'
            : 'text-ui-label-2 active:bg-ui-fill/15'
        )}
      >
        <Icon icon={House} size="menu" />
      </button>

      {openTabs.map((id) => {
        const active = id === activeId;
        return (
          <div
            key={id}
            role="tab"
            aria-selected={active}
            tabIndex={0}
            onClick={() => !active && navigate(`/notebook/${id}`)}
            onKeyDown={(e) => e.key === 'Enter' && !active && navigate(`/notebook/${id}`)}
            className={cn(
              'flex h-9 min-w-0 max-w-[13rem] shrink-0 cursor-default select-none items-center rounded-lg pl-3 outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              active
                ? 'bg-ui-surface text-ui-label shadow-sm'
                : 'text-ui-label-2 active:bg-ui-fill/15'
            )}
          >
            <span className="min-w-0 flex-1 truncate type-footnote font-medium">{titleFor(id)}</span>
            <button
              type="button"
              onClick={(e) => handleClose(id, e)}
              aria-label={`Fermer ${titleFor(id)}`}
              className="-my-1 flex h-11 w-9 shrink-0 items-center justify-center text-ui-label-3 outline-none active:text-ui-label"
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default OpenNotebookTabBar;
