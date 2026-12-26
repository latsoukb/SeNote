import ActionButton from '../ui/action-button';
import { useSync } from '../../context/SyncContext';
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArchiveRestore, ChevronDown, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { useLongPress } from '../../hooks/useLongPress';
import EmptyState from '../ui/empty-state';
import IconButton from '../ui/icon-button';
import ConfirmDialog from '../ui/confirm-dialog';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import PageLiveThumbnail from '../PageLiveThumbnail';
import { NotebookCover, coverColor } from './Covers';
import { formatRelativeDate } from './LibraryCards';

const Grid = ({ children }) => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] gap-x-6 gap-y-8">{children}</div>
);

/**
 * Élément de la Corbeille : couverture grisée (cahier) ou miniature (page),
 * « Supprimé il y a… », menu par flèche ou appui long : Restaurer,
 * Supprimer définitivement (avec confirmation).
 */
const TrashItem = ({ visual, title, subtitle, onRestore, onDelete }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const longPress = useLongPress(() => setMenuOpen(true));
  return (
    <div className="min-w-0">
      <motion.button
        type="button"
        whileTap={{ scale: PRESS_SCALE + 0.02 }}
        transition={SPRING_PRESS}
        onClick={() => setMenuOpen(true)}
        aria-label={`${title} : options`}
        className="block w-full select-none rounded-[7px] outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        {...longPress}
      >
        {visual}
      </motion.button>
      <div className="mt-2.5 flex items-start gap-0.5">
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="line-clamp-2 break-words type-footnote font-semibold leading-snug text-ui-label">{title}</p>
          <p className="mt-0.5 truncate type-caption text-ui-label-2">{subtitle}</p>
        </div>
        <Menu open={menuOpen} onOpenChange={setMenuOpen}>
          <MenuTrigger asChild>
            <IconButton icon={ChevronDown} size="menu" label={`Options de ${title}`} className="-mr-3 -mt-2.5 text-ui-label-2" />
          </MenuTrigger>
          <MenuContent align="end" className="w-[16rem]">
            <MenuItem icon={ArchiveRestore} onSelect={onRestore}>
              Restaurer
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={Trash2} destructive onSelect={onDelete}>
              Supprimer définitivement
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  );
};

/** Contenu de la Corbeille (spec section 7) : même grille que la bibliothèque. */
const TrashView = ({
  trash,
  restoreNotebookFromTrash,
  permanentlyDeleteNotebook,
  restorePageFromTrash,
  permanentlyDeletePage,
}) => {
  const [confirm, setConfirm] = useState(null); // { title, run }
  const notebooks = trash?.notebooks || [];
  const { enabled: canRecover, recoverLost } = useSync();
  const [searching, setSearching] = useState(false);
  const recover = async () => {
    setSearching(true);
    try {
      const found = await recoverLost();
      toast(found ? `${found} cahier${found > 1 ? 's retrouvés' : ' retrouvé'}` : 'Aucun cahier disparu trouvé', {
        description: found ? 'Ils sont dans la Corbeille : restaure ceux que tu veux garder.' : undefined,
      });
    } catch (e) {
      toast.error('Recherche impossible', { description: 'Vérifie ta connexion, puis réessaie.' });
    } finally {
      setSearching(false);
    }
  };
  const recovery = canRecover ? (
    <ActionButton variant="plain" onClick={recover} disabled={searching}>
      {searching ? 'Recherche…' : 'Retrouver des cahiers disparus'}
    </ActionButton>
  ) : null;
  const pages = trash?.pages || [];

  if (notebooks.length === 0 && pages.length === 0) {
    return (
      <EmptyState icon={Trash2} title="La Corbeille est vide">
        Les cahiers et les pages supprimés apparaissent ici. On peut les restaurer tant qu’ils y sont.
        {recovery ? <span className="mt-3 block">{recovery}</span> : null}
      </EmptyState>
    );
  }

  return (
    <div className="space-y-10">
      {notebooks.length > 0 ? (
        <section>
          <h2 className="mb-4 type-headline">Cahiers</h2>
          <Grid>
            {notebooks.map((nb) => (
              <TrashItem
                key={nb.id}
                title={nb.title}
                subtitle={`Supprimé ${formatRelativeDate(nb.deletedAt)}`}
                visual={
                  <div className="opacity-60 grayscale-[70%]">
                    <NotebookCover color={coverColor(nb.cover)} />
                  </div>
                }
                onRestore={() => {
                  if (restoreNotebookFromTrash(nb.id)) toast.success('Cahier restauré', { description: nb.title });
                }}
                onDelete={() =>
                  setConfirm({
                    title: `Supprimer définitivement le cahier « ${nb.title} » ?`,
                    run: () => {
                      permanentlyDeleteNotebook(nb.id);
                      toast('Cahier supprimé définitivement');
                    },
                  })
                }
              />
            ))}
          </Grid>
        </section>
      ) : null}
      {pages.length > 0 ? (
        <section>
          <h2 className="mb-4 type-headline">Pages</h2>
          <Grid>
            {pages.map((entry) => (
              <TrashItem
                key={entry.id}
                title={entry.notebookTitle}
                subtitle={`Page supprimée ${formatRelativeDate(entry.deletedAt)}`}
                visual={
                  <div className="aspect-[3/4] w-full overflow-hidden rounded-[7px] bg-white opacity-70 grayscale-[40%] shadow-[0_0_0_0.5px_rgb(0_0_0/0.15),0_6px_14px_-8px_rgb(0_0_0/0.35)]">
                    <PageLiveThumbnail page={entry.page} />
                  </div>
                }
                onRestore={() => {
                  restorePageFromTrash(entry.id);
                  toast.success('Page restaurée', { description: entry.notebookTitle });
                }}
                onDelete={() =>
                  setConfirm({
                    title: `Supprimer définitivement cette page de « ${entry.notebookTitle} » ?`,
                    run: () => {
                      permanentlyDeletePage(entry.id);
                      toast('Page supprimée définitivement');
                    },
                  })
                }
              />
            ))}
          </Grid>
        </section>
      ) : null}

      {recovery ? <div className="text-center">{recovery}</div> : null}

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm?.title}
        confirmLabel="Supprimer définitivement"
        onConfirm={() => confirm?.run()}
      />
    </div>
  );
};

export default TrashView;
