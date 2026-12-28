import React, { useState } from 'react';
import {
  Columns2,
  Eraser,
  Download,
  FileDown,
  Send,
  FilePlus2,
  FileStack,
  Hash,
  History,
  LayoutGrid,
  Mic,
  MoreHorizontal,
  Redo2,
  Search,
  Settings,
  Share,
  Undo2,
  Users,
} from 'lucide-react';
import { SeniaIcon } from '../ui/app-icons';
import { useLongPress } from '../../hooks/useLongPress';
import { useMediaQuery, WIDE_LAYOUT_QUERY } from '../../hooks/useMediaQuery';
import IconButton from '../ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';

/**
 * Titre du cahier, avec la page affichée en dessous (« Page 3 sur 12 ») :
 * le compteur vit dans la barre et ne recouvre jamais la page.
 * Un tap rend le titre modifiable sur place.
 */
const NotebookTitle = ({ title, onRename, pageIndex, pageCount, sectionTitle }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);

  const save = () => {
    onRename(draft.trim() || 'Sans titre');
    setEditing(false);
  };

  if (editing) {
    return (
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') setEditing(false);
        }}
        autoFocus
        aria-label="Titre du cahier"
        className="h-9 w-48 min-w-0 rounded-lg bg-ui-fill/15 px-2 type-headline text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        setDraft(title);
        setEditing(true);
      }}
      className="flex min-h-11 min-w-0 flex-col justify-center rounded-lg px-2 text-left outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500"
      title="Renommer le cahier"
    >
      <span className="truncate type-headline leading-tight text-ui-label">{title}</span>
      {pageCount ? (
        <span className="truncate type-caption tabular-nums text-ui-label-2" aria-live="polite">
          Page {pageIndex + 1} sur {pageCount}
          {sectionTitle ? ` · ${sectionTitle}` : ''}
        </span>
      ) : null}
    </button>
  );
};

/**
 * Barres de l'écran d'écriture (spec section 3) :
 * - paysage (≥ 1024 px) : une seule barre, navigation | outils | actions ;
 * - portrait : navigation et actions en haut, outils centrés en dessous.
 * Elles sont translucides et posées par-dessus la page, qui défile dessous.
 */
const EditorBars = ({
  title,
  onRename,
  pageIndex,
  pageCount,
  sectionTitle,
  pagesOpen,
  onTogglePages,
  tools,
  onUndo,
  onRedo,
  onAddPage,
  onAddPageOptions,
  onExport,
  onExportSenote,
  onShareToFriend,
  onInvite,
  presence,
  onNotebookStyle,
  onClearPage,
  canClearPage = false,
  onGoToPage,
  onOpenSettings,
  seniaOpen,
  onToggleSenia,
  onRevise,
  onSearch,
  onAudio,
  onVersions,
  splitOpen,
  onSplit,
  focus = false,
}) => {
  const addPageLongPress = useLongPress(onAddPageOptions);
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);

  const nav = (
    <div className="flex min-w-0 shrink items-center gap-0.5">
      {/* Le bouton Accueil est unique : il vit dans la barre des onglets, pas ici. */}
      <IconButton icon={LayoutGrid} label="Pages" active={pagesOpen} onClick={onTogglePages} />
      <div className="hidden min-w-0 min-[480px]:flex">
        <NotebookTitle
          key={title}
          title={title}
          onRename={onRename}
          pageIndex={pageIndex}
          pageCount={pageCount}
          sectionTitle={sectionTitle}
        />
      </div>
      {presence}
    </div>
  );

  const actions = (
    <div className="flex shrink-0 items-center gap-0.5 max-[479px]:gap-0 max-[479px]:[&_button]:min-w-9">
      <IconButton icon={Undo2} label="Annuler" onClick={onUndo} />
      <IconButton icon={Redo2} label="Rétablir" onClick={onRedo} />
      <IconButton
        icon={FilePlus2}
        label="Ajouter une page (appui long : choisir la position et le modèle)"
        onClick={onAddPage}
        {...addPageLongPress}
      />
      {onSplit ? (
        <IconButton
          icon={Columns2}
          label="Un document flottant sur le cahier"
          active={splitOpen}
          onClick={onSplit}
        />
      ) : null}
      {onToggleSenia ? (
        <IconButton
          icon={SeniaIcon}
          label="SeNia, ton répétiteur"
          active={seniaOpen}
          onClick={onToggleSenia}
        />
      ) : null}
      {focus ? null : (
      <>
      <Menu>
        <MenuTrigger asChild>
          <IconButton icon={Share} label="Partager" />
        </MenuTrigger>
        <MenuContent align="end" className="w-[15rem]">
          <MenuItem icon={Download} onSelect={onExport}>
            Exporter en PDF
          </MenuItem>
          {onExportSenote ? (
            <MenuItem icon={FileDown} onSelect={onExportSenote}>
              Exporter en .senote
            </MenuItem>
          ) : null}
          {onShareToFriend ? (
            <MenuItem icon={Send} onSelect={onShareToFriend}>
              Partager à un ami
            </MenuItem>
          ) : null}
          {onInvite ? (
            <MenuItem icon={Users} onSelect={onInvite.action}>
              {onInvite.label}
            </MenuItem>
          ) : null}
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger asChild>
          <IconButton icon={MoreHorizontal} label="Plus d’options" />
        </MenuTrigger>
        <MenuContent align="end" className="w-[16rem]">
          {onSearch ? (
            <MenuItem icon={Search} onSelect={onSearch}>
              Rechercher dans le cahier
            </MenuItem>
          ) : null}
          {onRevise ? (
            <MenuItem icon={SeniaIcon} onSelect={onRevise}>
              Réviser avec SeNia
            </MenuItem>
          ) : null}
          {onAudio ? (
            <MenuItem icon={Mic} onSelect={onAudio}>
              Son du cours
            </MenuItem>
          ) : null}
          {onVersions ? (
            <MenuItem icon={History} onSelect={onVersions}>
              Versions précédentes
            </MenuItem>
          ) : null}
          <MenuSeparator />
          <MenuItem icon={FileStack} onSelect={onNotebookStyle}>
            Papier du cahier
          </MenuItem>
          <MenuItem icon={Hash} onSelect={onGoToPage}>
            Aller à la page…
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={Settings} onSelect={onOpenSettings}>
            Réglages
          </MenuItem>
          {onClearPage ? (
            <>
              <MenuSeparator />
              <MenuItem icon={Eraser} destructive disabled={!canClearPage} onSelect={onClearPage}>
                Effacer la page…
              </MenuItem>
            </>
          ) : null}
        </MenuContent>
      </Menu>
      </>
      )}
    </div>
  );

  return (
    <div className="material-bar shadow-[0_0.5px_0_hsl(var(--ui-separator))]">
      {wide ? (
        // Paysage : une seule rangée
        <div className="flex h-14 items-center gap-2 px-1.5">
          <div className="flex min-w-0 flex-1 basis-0 justify-start">{nav}</div>
          <div className="flex min-w-0 max-w-[56%] shrink justify-center">{tools}</div>
          <div className="flex flex-1 basis-0 justify-end">{actions}</div>
        </div>
      ) : (
        // Portrait : deux rangées
        <>
          <div className="flex h-14 items-center justify-between gap-2 px-1.5">
            {nav}
            {actions}
          </div>
          <div className="flex h-12 items-center justify-center px-2 pb-1">{tools}</div>
        </>
      )}
    </div>
  );
};

export default EditorBars;
