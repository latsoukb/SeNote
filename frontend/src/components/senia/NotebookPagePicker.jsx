import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import Icon from '../ui/icon';
import IconButton from '../ui/icon-button';
import { useNotes } from '../../context/NotesContext';
import { countNotebookPages, getNotebookSections } from '../../lib/notebookSections';
import { snapshotPage } from '../../lib/senia/pageSnapshot';

const Row = ({ children, onClick, disabled }) => (
  <li>
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2 text-left outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-50 [@media(hover:hover)]:hover:bg-ui-fill/10"
    >
      {children}
    </button>
  </li>
);

/** Choisir une page d'un cahier SeNote : cahier, puis page. Renvoie { image, preview } à `onPick`. */
const NotebookPagePicker = ({ open, onOpenChange, onPick }) => {
  const { notebooks } = useNotes();
  const [notebook, setNotebook] = useState(null);
  const [busyKey, setBusyKey] = useState(null);

  const sorted = useMemo(
    () => [...(notebooks || [])].sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)),
    [notebooks]
  );
  const sections = notebook ? getNotebookSections(notebook) : [];

  const close = (next) => {
    onOpenChange(next);
    if (!next) setNotebook(null);
  };

  const choose = async (page, key, label) => {
    setBusyKey(key);
    try {
      const shot = await snapshotPage(page);
      onPick({ ...shot, name: label });
      close(false);
    } catch {
      toast.error('Impossible de joindre cette page', { description: 'Réessaie dans un instant.' });
    } finally {
      setBusyKey(null);
    }
  };

  let pageNumber = 0;
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md" hideClose>
        <DialogClose asChild>
          <IconButton icon={X} label="Fermer" className="absolute right-2 top-2" />
        </DialogClose>
        <div className="flex items-center gap-1 pr-10">
          {notebook ? <IconButton icon={ChevronLeft} label="Retour aux cahiers" onClick={() => setNotebook(null)} /> : null}
          <DialogTitle className="type-headline">{notebook ? notebook.title : 'Joindre une page'}</DialogTitle>
        </div>
        <DialogDescription className="type-footnote text-ui-label-2">
          {notebook ? 'Choisis la page à envoyer à SeNia.' : 'Choisis le cahier qui contient la page.'}
        </DialogDescription>
        {!sorted.length ? (
          <p className="py-6 text-center type-callout text-ui-label-2">Tu n’as pas encore de cahier.</p>
        ) : (
          <ul className="-mx-1 max-h-[55dvh] overflow-y-auto overscroll-contain">
            {notebook
              ? sections.flatMap((section) =>
                  section.pages.map((page) => {
                    pageNumber += 1;
                    const n = pageNumber;
                    const key = `${section.id || section.title}-${n}`;
                    const label = `${notebook.title}, page ${n}`;
                    return (
                      <Row key={key} onClick={() => choose(page, key, label)} disabled={busyKey !== null}>
                        <span className="min-w-0 flex-1 truncate type-callout">
                          Page {n}
                          {sections.length > 1 ? <span className="text-ui-label-2"> · {section.title}</span> : null}
                        </span>
                        {busyKey === key ? <Icon icon={Loader2} size="menu" className="animate-spin motion-reduce:animate-none" /> : null}
                      </Row>
                    );
                  })
                )
              : sorted.map((nb) => (
                  <Row key={nb.id} onClick={() => setNotebook(nb)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate type-callout font-medium">{nb.title}</span>
                      <span className="block type-caption text-ui-label-2">{countNotebookPages(nb)} pages</span>
                    </span>
                    <Icon icon={ChevronRight} size="menu" className="text-ui-label-3" />
                  </Row>
                ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default NotebookPagePicker;
