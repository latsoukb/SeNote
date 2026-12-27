import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BookOpen,
  ChevronDown,
  Download,
  FileDown,
  FileUp,
  Send,
  Folder,
  FolderInput,
  Lock,
  Palette,
  Pencil,
  Star,
  StarOff,
  Trash2,
  Users,
  UserMinus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING_PRESS } from '@/lib/motion';
import { COVER_TEMPLATES, FOLDER_COLORS } from '../../mock/mock';
import { useCardGesture } from '../../hooks/useCardGesture';
import IconButton from '../ui/icon-button';
import {
  Menu,
  MenuContent,
  MenuHeader,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  MenuSwatchGrid,
  MenuTrigger,
} from '../ui/menu';
import { MoveSubmenuItems } from './MoveItems';
import SharedBadge from '../collab/SharedBadge';
import { FolderCover, NewCover, NotebookCover, SelectionCheck, coverColor } from './Covers';
import CustomCoverSheet from './CustomCoverSheet';
import { isPublicEdition } from '../../lib/edition';
import { countNotebookPages } from '../../lib/notebookSections';
import { licenceLabel } from '../../lib/bibliotheque/catalogue';

const COVER_SWATCHES = COVER_TEMPLATES.map(({ id, color, name }) => ({ id, color, name }));
const FOLDER_SWATCHES = FOLDER_COLORS.map((c, i) => ({ id: c, color: c, name: `Couleur ${i + 1}` }));

export const formatRelativeDate = (ts) => {
  if (!ts) return '';
  const d = new Date(ts);
  const diff = Date.now() - d;
  if (diff < 60000) return "à l'instant";
  if (diff < 3600000) return `il y a ${Math.floor(diff / 60000)} min`;
  if (diff < 86400000) return `il y a ${Math.floor(diff / 3600000)} h`;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/** Légende sous une couverture : titre sur 2 lignes, sous-titre, flèche ⌄ du menu. */
const CardCaption = ({ title, subtitle, menu }) => (
  <div className="mt-2.5 flex items-start gap-0.5">
    <div className="min-w-0 flex-1 pt-0.5">
      <p className="line-clamp-2 break-words type-footnote font-semibold leading-snug text-ui-label">
        {title}
      </p>
      {subtitle ? <p className="mt-0.5 truncate type-caption text-ui-label-2">{subtitle}</p> : null}
    </div>
    {menu}
  </div>
);

/** Flèche ⌄ : ancre du menu, zone tactile de 44 px qui déborde vers l'extérieur. */
const MenuChevron = React.forwardRef((props, ref) => (
  <IconButton
    ref={ref}
    icon={ChevronDown}
    size="menu"
    className="-mr-3 -mt-2.5 text-ui-label-2"
    {...props}
  />
));
MenuChevron.displayName = 'MenuChevron';

const pressable = {
  whileTap: { scale: PRESS_SCALE + 0.02 },
  transition: SPRING_PRESS,
};

/* ── Cahier ──────────────────────────────────────────────────────────────── */

export const NotebookCard = ({
  notebook,
  folders,
  where = '',
  openSearch = '', // mot trouvé dans les pages : le cahier s'ouvre dessus
  onDragStart,
  selectMode = false,
  selected = false,
  locked = false,
  onToggleSelect,
  onRename,
  onSetCover,
  onToggleFavorite,
  onMove,
  onExport,
  onExportSenote,
  onShare,
  onInvite,
  onStopSharing,
  onDelete,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickingCover, setPickingCover] = useState(false);
  const gesture = useCardGesture({
    onMenu: () => setMenuOpen(true),
    onDrag: (x, y) => onDragStart?.({ kind: 'notebook', id: notebook.id, name: notebook.title }, x, y),
    disabled: selectMode,
  });
  const pages = countNotebookPages(notebook);
  const created = notebook.createdAt
    ? ` · créé le ${new Date(notebook.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`
    : '';

  const cover = (
    <div className="relative">
      <NotebookCover color={coverColor(notebook.cover)} favorite={notebook.pinned} />
      {notebook.collab ? <SharedBadge notebook={notebook} /> : null}
      {locked ? (
        <span
          className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white"
          title="Lecture seule"
        >
          <Lock size={14} aria-label="Cahier en lecture seule" />
        </span>
      ) : null}
    </div>
  );

  return (
    <div className="min-w-0">
      {selectMode ? (
        <motion.button
          type="button"
          {...pressable}
          onClick={() => onToggleSelect(notebook.id)}
          aria-pressed={selected}
          aria-label={`Sélectionner ${notebook.title}`}
          className={cn('relative block w-full rounded-[7px] outline-none', selected && 'opacity-90')}
        >
          {cover}
          <SelectionCheck selected={selected} />
        </motion.button>
      ) : (
        <motion.div {...pressable}>
          <Link
            to={`/notebook/${notebook.id}`}
            state={openSearch ? { search: openSearch } : undefined}
            className="block select-none rounded-[7px] outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            aria-label={`Ouvrir ${notebook.title}`}
            draggable={false}
            {...gesture}
          >
            {cover}
          </Link>
        </motion.div>
      )}
      {pickingCover ? (
        <CustomCoverSheet open onOpenChange={setPickingCover} notebook={notebook} onSave={(c) => onSetCover(notebook.id, c)} />
      ) : null}
      <CardCaption
        title={notebook.title}
        subtitle={where ? `${where} · ${formatRelativeDate(notebook.updatedAt)}` : formatRelativeDate(notebook.updatedAt)}
        menu={
          selectMode ? null : (
            <Menu open={menuOpen} onOpenChange={setMenuOpen}>
              <MenuTrigger asChild>
                <MenuChevron label={`Options de ${notebook.title}`} />
              </MenuTrigger>
              <MenuContent align="end" className="w-[16rem]">
                <MenuHeader>
                  {plural(pages, 'page', 'pages')}
                  {created}
                  {notebook.origine ? (
                    <span className="mt-1 block font-normal normal-case">
                      Bibliothèque · {notebook.origine.source}
                      {licenceLabel(notebook.origine.licence) ? ` · ${licenceLabel(notebook.origine.licence)}` : ''}
                    </span>
                  ) : null}
                </MenuHeader>
                <MenuItem icon={Pencil} disabled={locked} onSelect={() => onRename(notebook)}>
                  Renommer
                </MenuItem>
                <MenuSub>
                  <MenuSubTrigger icon={Palette}>Couverture</MenuSubTrigger>
                  <MenuSubContent className="min-w-0">
                    <MenuSwatchGrid
                      label="Couleur de la couverture"
                      colors={COVER_SWATCHES}
                      value={notebook.cover}
                      onSelect={(id) => onSetCover(notebook.id, id)}
                    />
                    {isPublicEdition() ? (
                      <MenuItem icon={Palette} onSelect={() => setPickingCover(true)}>
                        Autre couleur…
                      </MenuItem>
                    ) : null}
                  </MenuSubContent>
                </MenuSub>
                <MenuItem
                  icon={notebook.pinned ? StarOff : Star}
                  onSelect={() => onToggleFavorite(notebook.id)}
                >
                  {notebook.pinned ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                </MenuItem>
                <MoveSubmenu
                  folders={folders}
                  currentFolderId={notebook.folderId}
                  onMove={(folderId) => onMove([notebook.id], folderId)}
                />
                <MenuItem icon={Download} onSelect={() => onExport(notebook)}>
                  Exporter en PDF
                </MenuItem>
                {onExportSenote ? (
                  <MenuItem icon={FileDown} onSelect={() => onExportSenote(notebook)}>
                    Exporter en .senote
                  </MenuItem>
                ) : null}
                {onShare ? (
                  <MenuItem icon={Send} onSelect={() => onShare(notebook)}>
                    Partager à un ami
                  </MenuItem>
                ) : null}
                {onInvite ? (
                  <MenuItem icon={Users} onSelect={() => onInvite(notebook)}>
                    {notebook.collab && notebook.collab.role !== 'owner' ? 'Membres du cahier' : 'Inviter un ami'}
                  </MenuItem>
                ) : null}
                {notebook.collab && onStopSharing ? (
                  <MenuItem icon={UserMinus} onSelect={() => onStopSharing(notebook)}>
                    {notebook.collab.role === 'owner' ? 'Mettre fin au partage' : 'Quitter le partage'}
                  </MenuItem>
                ) : null}
                <MenuSeparator />
                <MenuItem icon={Trash2} destructive onSelect={() => onDelete([notebook.id])}>
                  Supprimer
                </MenuItem>
              </MenuContent>
            </Menu>
          )
        }
      />
    </div>
  );
};

/** Sous-menu « Déplacer vers… » d'un cahier. */
export const MoveSubmenu = ({ folders, currentFolderId = undefined, onMove }) => (
  <MenuSub>
    <MenuSubTrigger icon={FolderInput}>Déplacer vers…</MenuSubTrigger>
    <MenuSubContent className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto">
      <MoveSubmenuItems folders={folders} currentFolderId={currentFolderId} onMove={onMove} />
    </MenuSubContent>
  </MenuSub>
);

/* ── Dossier ─────────────────────────────────────────────────────────────── */

export const FolderCard = ({
  folder,
  notebookCount,
  subfolderCount = 0,
  where = '',
  dimmed,
  moveTargets = [],
  onOpen,
  onRename,
  onSetColor,
  onShare,
  onDelete,
  onMoveFolder,
  onDragStart,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const gesture = useCardGesture({
    onMenu: () => setMenuOpen(true),
    onDrag: (x, y) => onDragStart?.({ kind: 'folder', id: folder.id, name: folder.name }, x, y),
    disabled: dimmed,
  });
  const parts = [];
  if (subfolderCount) parts.push(plural(subfolderCount, 'dossier', 'dossiers'));
  parts.push(plural(notebookCount, 'cahier', 'cahiers'));
  const subtitle = where ? `${where} · ${parts.join(' · ')}` : parts.join(' · ');

  return (
    <div
      className={cn('min-w-0 rounded-[10px] transition-transform', dimmed && 'pointer-events-none opacity-40')}
      data-drop-id={`folder:${folder.id}`}
    >
      <motion.button
        type="button"
        {...pressable}
        onClick={() => onOpen(folder.id)}
        aria-label={`Ouvrir le dossier ${folder.name}`}
        className="block w-full select-none rounded-[8px] outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        {...gesture}
      >
        <FolderCover color={folder.color} filled={notebookCount > 0 || subfolderCount > 0} />
      </motion.button>
      <CardCaption
        title={folder.name}
        subtitle={subtitle}
        menu={
          <Menu open={menuOpen} onOpenChange={setMenuOpen}>
            <MenuTrigger asChild>
              <MenuChevron label={`Options du dossier ${folder.name}`} />
            </MenuTrigger>
            <MenuContent align="end" className="w-[15rem]">
              <MenuItem icon={Pencil} onSelect={() => onRename(folder)}>
                Renommer
              </MenuItem>
              <MenuSub>
                <MenuSubTrigger icon={Palette}>Couleur</MenuSubTrigger>
                <MenuSubContent className="min-w-0">
                  <MenuSwatchGrid
                    label="Couleur du dossier"
                    colors={FOLDER_SWATCHES}
                    value={folder.color}
                    onSelect={(color) => onSetColor(folder.id, color)}
                  />
                </MenuSubContent>
              </MenuSub>
              {onShare && notebookCount > 0 ? (
                <MenuItem icon={Send} onSelect={() => onShare(folder)}>
                  Partager à un ami
                </MenuItem>
              ) : null}
              {onMoveFolder ? (
                <MoveSubmenu
                  folders={moveTargets}
                  currentFolderId={folder.parentId ?? null}
                  onMove={(parentId) => onMoveFolder(folder, parentId)}
                />
              ) : null}
              <MenuSeparator />
              <MenuItem icon={Trash2} destructive onSelect={() => onDelete(folder)}>
                Supprimer le dossier
              </MenuItem>
            </MenuContent>
          </Menu>
        }
      />
    </div>
  );
};

/* ── Nouveau ─────────────────────────────────────────────────────────────── */

export const NewCard = ({ onNewNotebook, onNewFolder, onImportPdf, onImportSenote, allowFolder = true, importing }) => (
  <div className="min-w-0">
    <Menu>
      <MenuTrigger asChild>
        <motion.button
          type="button"
          {...pressable}
          aria-label="Nouveau"
          className="block w-full rounded-[7px] outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <NewCover />
        </motion.button>
      </MenuTrigger>
      <MenuContent align="start" side="bottom" className="w-[17rem]">
        <MenuItem icon={BookOpen} onSelect={onNewNotebook}>
          Cahier
        </MenuItem>
        {allowFolder ? (
          <MenuItem icon={Folder} onSelect={onNewFolder}>
            Dossier
          </MenuItem>
        ) : null}
        <MenuItem icon={FileUp} disabled={importing} onSelect={onImportPdf}>
          Importer un PDF
        </MenuItem>
        {onImportSenote ? (
          <MenuItem icon={FileUp} disabled={importing} onSelect={onImportSenote}>
            Importer un .senote
          </MenuItem>
        ) : null}
      </MenuContent>
    </Menu>
    <CardCaption title="Nouveau" subtitle={allowFolder ? 'Cahier, dossier ou PDF' : 'Cahier ou PDF'} />
  </div>
);

export { FOLDER_SWATCHES, COVER_SWATCHES };
