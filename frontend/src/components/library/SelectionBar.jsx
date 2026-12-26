import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FolderInput, Star, StarOff, Trash2 } from 'lucide-react';
import { SPRING } from '@/lib/motion';
import ActionButton from '../ui/action-button';
import { Menu, MenuContent, MenuTrigger } from '../ui/menu';
import { MoveSubmenuItems } from './MoveItems';

/**
 * Barre d'actions de la sélection (spec section 2), en bas de l'écran :
 * Déplacer vers…, Favoris, Supprimer (avec Annuler).
 */
const SelectionBar = ({ visible, count, allFavorites, folders, onMove, onToggleFavorites, onDelete }) => (
  <AnimatePresence>
    {visible ? (
      <motion.div
        key="selection-bar"
        initial={{ y: 96, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 96, opacity: 0 }}
        transition={SPRING}
        className="material-panel fixed bottom-4 left-1/2 z-40 flex w-max max-w-[calc(100vw-1rem)] items-center gap-1 rounded-full p-1.5 pl-4 sm:pl-5"
        style={{ x: '-50%' }}
        role="toolbar"
        aria-label="Actions sur la sélection"
      >
        <span className="mr-2 whitespace-nowrap type-callout font-semibold tabular-nums text-ui-label">
          {count === 0 ? 'Aucun cahier' : `${count} cahier${count > 1 ? 's' : ''}`}
        </span>
        <Menu>
          <MenuTrigger asChild>
            <ActionButton variant="plain" icon={FolderInput} disabled={count === 0} className="px-3">
              <span className="sr-only sm:not-sr-only">Déplacer</span>
            </ActionButton>
          </MenuTrigger>
          <MenuContent side="top" align="center" className="w-[16rem]">
            <MoveSubmenuItems folders={folders} onMove={onMove} />
          </MenuContent>
        </Menu>
        <ActionButton
          variant="plain"
          icon={allFavorites ? StarOff : Star}
          disabled={count === 0}
          onClick={onToggleFavorites}
          className="px-3"
        >
          <span className="sr-only sm:not-sr-only">{allFavorites ? 'Retirer des favoris' : 'Favoris'}</span>
        </ActionButton>
        <ActionButton
          variant="plain"
          icon={Trash2}
          disabled={count === 0}
          onClick={onDelete}
          className="px-3 text-ui-destructive dark:text-ui-destructive"
        >
          <span className="sr-only sm:not-sr-only">Supprimer</span>
        </ActionButton>
      </motion.div>
    ) : null}
  </AnimatePresence>
);

export default SelectionBar;
