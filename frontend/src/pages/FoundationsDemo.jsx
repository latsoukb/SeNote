import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Download,
  Eraser,
  Folder,
  FolderInput,
  Highlighter,
  Library as LibraryIcon,
  MoreHorizontal,
  PanelLeft,
  Pen,
  Pencil,
  Plus,
  Redo2,
  Ruler,
  Search,
  Settings,
  Share,
  Star,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useSettings } from '../context/SettingsContext';
import Icon, { ICON_SIZES } from '../components/ui/icon';
import IconButton from '../components/ui/icon-button';
import ActionButton from '../components/ui/action-button';
import {
  Menu,
  MenuContent,
  MenuHeader,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from '../components/ui/menu';
import BottomSheet from '../components/ui/bottom-sheet';
import ConfirmDialog from '../components/ui/confirm-dialog';
import EmptyState from '../components/ui/empty-state';
import { notifyUndo } from '../lib/notify';
import { useLongPress } from '../hooks/useLongPress';

/**
 * Page temporaire du lot 1 : montre les fondations de la refonte pour validation.
 * Accessible en développement seulement, à /fondations. À supprimer à la fin de la refonte.
 * Paramètres : ?theme=light|dark  ?transparency=off  ?show=menu|sheet|confirm|toast
 */

const COVERS = ['#3B82F6', '#10B981', '#F43F5E', '#8B5CF6', '#F59E0B', '#0EA5E9', '#EC4899', '#64748B'];

const Section = ({ title, children }) => (
  <section className="rounded-3xl bg-ui-surface p-5 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
    <h2 className="mb-4 type-footnote font-semibold uppercase tracking-wide text-ui-label-2">
      {title}
    </h2>
    {children}
  </section>
);

const FoundationsDemo = () => {
  const [params] = useSearchParams();
  const show = params.get('show');
  const { theme, setThemePreference } = useTheme();
  const { transparencyOn, updateSettings } = useSettings();

  const [menuOpen, setMenuOpen] = useState(show === 'menu');
  const [sheetOpen, setSheetOpen] = useState(show === 'sheet');
  const [confirmOpen, setConfirmOpen] = useState(show === 'confirm');
  const [tool, setTool] = useState('pen');
  const longPress = useLongPress(() => setMenuOpen(true));
  // Le mode strict de React lance l'effet deux fois en développement.
  const demoToastShown = useRef(false);

  useEffect(() => {
    const t = params.get('theme');
    if (t === 'light' || t === 'dark') setThemePreference(t);
    if (params.get('transparency') === 'off') updateSettings({ transparencyEffects: false });
    if (params.get('transparency') === 'on') updateSettings({ transparencyEffects: true });
    if (show === 'toast' && !demoToastShown.current) {
      demoToastShown.current = true;
      notifyUndo('Dossier supprimé', {
        description: '4 cahiers déplacés dans Tous les cahiers',
        onUndo: () => {},
      });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative min-h-dvh bg-ui-canvas text-ui-label">
      {/* Barre translucide : les couvertures défilent dessous. */}
      <header className="material-bar sticky top-0 z-30 flex h-14 items-center gap-1 px-2">
        <IconButton icon={LibraryIcon} label="Bibliothèque" />
        <IconButton icon={PanelLeft} label="Pages" />
        <span className="ml-1 mr-auto truncate type-headline">Fondations de la refonte</span>
        <div className="flex items-center gap-0.5">
          <IconButton icon={Pen} size="tool" label="Stylo" active={tool === 'pen'} onClick={() => setTool('pen')} />
          <IconButton icon={Eraser} size="tool" label="Gomme" active={tool === 'eraser'} onClick={() => setTool('eraser')} />
          <IconButton icon={Highlighter} size="tool" label="Surligneur" active={tool === 'highlighter'} onClick={() => setTool('highlighter')} />
          <IconButton icon={Type} size="tool" label="Texte" active={tool === 'text'} onClick={() => setTool('text')} />
          <IconButton icon={Ruler} size="tool" label="Instruments" active={tool === 'ruler'} onClick={() => setTool('ruler')} />
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <IconButton icon={Undo2} label="Annuler" />
          <IconButton icon={Redo2} label="Rétablir" disabled />
          <IconButton icon={Share} label="Partager" />
          <IconButton icon={MoreHorizontal} label="Plus" />
        </div>
      </header>

      {/* Bande colorée qui passe sous la barre pour montrer la matière. */}
      <div className="-mt-14 flex gap-3 overflow-hidden px-4 pt-6" aria-hidden="true">
        {COVERS.concat(COVERS).map((c, i) => (
          <div key={i} className="h-24 w-16 shrink-0 rounded-md" style={{ background: c }} />
        ))}
      </div>

      <main className="mx-auto grid max-w-5xl gap-5 px-4 py-6 md:grid-cols-2">
        <Section title="Typographie (police système)">
          <p className="type-large-title">Tous les cahiers</p>
          <p className="mt-2 type-title">Mathématiques</p>
          <p className="mt-2 type-headline">Titre de ligne</p>
          <p className="mt-1 type-body">Texte courant, interligne confortable.</p>
          <p className="mt-1 type-footnote text-ui-label-2">Modifié il y a 2 h · 12 pages</p>
          <p className="mt-1 type-caption text-ui-label-3">Légende</p>
        </Section>

        <Section title="Icônes : Lucide, trait 1.75, 4 tailles">
          <div className="flex items-end gap-6">
            {Object.entries(ICON_SIZES).map(([name, px]) => (
              <div key={name} className="flex flex-col items-center gap-2">
                <Icon icon={BookOpen} size={name} />
                <span className="type-caption text-ui-label-2">
                  {name} · {px}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-1">
            <IconButton icon={Search} label="Rechercher" />
            <IconButton icon={Settings} label="Réglages" />
            <IconButton icon={PanelLeft} label="Barre latérale" badge />
            <IconButton icon={Star} label="Favori" active />
            <IconButton icon={Trash2} label="Supprimer" destructive />
          </div>
          <p className="mt-2 type-caption text-ui-label-3">
            Zones tactiles de 44 px · pastille d&apos;accent pour l&apos;état actif · point rouge = nouveauté
          </p>
        </Section>

        <Section title="Boutons">
          <div className="flex flex-wrap gap-2">
            <ActionButton variant="primary" icon={Plus}>Créer</ActionButton>
            <ActionButton variant="secondary">Annuler</ActionButton>
            <ActionButton variant="plain">Tout sélectionner</ActionButton>
            <ActionButton variant="destructive">Vider la corbeille</ActionButton>
          </div>
        </Section>

        <Section title="Menu (flèche ⌄ ou appui long sur la couverture)">
          <div className="flex items-start gap-4">
            <div className="w-28">
              <div
                {...longPress}
                className="aspect-[3/4] w-full select-none rounded-md shadow-[0_6px_16px_-6px_rgb(0_0_0/0.35)]"
                style={{ background: COVERS[0] }}
              />
              <div className="mt-2 flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <p className="type-footnote font-semibold leading-snug">Histoire-Géo</p>
                  <p className="type-caption text-ui-label-2">il y a 2 h</p>
                </div>
                <Menu open={menuOpen} onOpenChange={setMenuOpen}>
                  <MenuTrigger asChild>
                    <IconButton icon={ChevronDown} size="menu" label="Options du cahier" className="-mr-3 -mt-3" />
                  </MenuTrigger>
                  <MenuContent align="end">
                    <MenuHeader>12 pages</MenuHeader>
                    <MenuItem icon={Pencil}>Renommer</MenuItem>
                    <MenuItem icon={Star}>Ajouter aux favoris</MenuItem>
                    <MenuItem icon={FolderInput}>Déplacer vers…</MenuItem>
                    <MenuItem icon={Download}>Exporter en PDF</MenuItem>
                    <MenuSeparator />
                    <MenuItem icon={Trash2} destructive>Supprimer</MenuItem>
                  </MenuContent>
                </Menu>
              </div>
            </div>
            <p className="type-footnote text-ui-label-2">
              Le menu part de la flèche et y retourne. Supprimer est en rouge et toujours en dernier.
            </p>
          </div>
        </Section>

        <Section title="Feuille, confirmation, notification">
          <div className="flex flex-wrap gap-2">
            <ActionButton onClick={() => setSheetOpen(true)}>Ouvrir une feuille</ActionButton>
            <ActionButton onClick={() => setConfirmOpen(true)}>Suppression définitive</ActionButton>
            <ActionButton
              onClick={() =>
                notifyUndo('Cahier déplacé vers la Corbeille', {
                  description: 'Histoire-Géo',
                  onUndo: () => {},
                })
              }
            >
              Notification avec Annuler
            </ActionButton>
          </div>
        </Section>

        <Section title="Écran vide">
          <EmptyState
            icon={Folder}
            title="Ce dossier est vide"
            action={<ActionButton variant="primary" icon={Plus}>Créer un cahier</ActionButton>}
            className="py-6"
          >
            Les cahiers que vous y rangez apparaîtront ici.
          </EmptyState>
        </Section>

        <Section title="État">
          <p className="type-callout">
            Thème : <strong>{theme === 'dark' ? 'sombre' : 'clair'}</strong> · Transparence :{' '}
            <strong>{transparencyOn ? 'activée' : 'désactivée (barres opaques)'}</strong>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton onClick={() => setThemePreference(theme === 'dark' ? 'light' : 'dark')}>
              Changer de thème
            </ActionButton>
            <ActionButton onClick={() => updateSettings({ transparencyEffects: !transparencyOn })}>
              {transparencyOn ? 'Barres opaques' : 'Barres translucides'}
            </ActionButton>
            <ActionButton variant="plain" icon={ArrowLeft} onClick={() => updateSettings({ transparencyEffects: null })}>
              Transparence automatique
            </ActionButton>
          </div>
        </Section>
      </main>

      <BottomSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Nouveau cahier"
        footer={
          <>
            <ActionButton onClick={() => setSheetOpen(false)}>Annuler</ActionButton>
            <ActionButton variant="primary" onClick={() => setSheetOpen(false)}>Créer</ActionButton>
          </>
        }
      >
        <div className="flex flex-col items-center gap-4 py-2">
          <div className="aspect-[3/4] w-28 rounded-md shadow-[0_8px_20px_-8px_rgb(0_0_0/0.4)]" style={{ background: COVERS[3] }} />
          <div className="flex gap-2">
            {COVERS.map((c) => (
              <span key={c} className="h-7 w-7 rounded-full" style={{ background: c }} />
            ))}
          </div>
          <p className="type-footnote text-ui-label-2">
            Glissez la feuille vers le bas pour la fermer.
          </p>
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Supprimer définitivement 3 cahiers et 5 pages ?"
        confirmLabel="Supprimer définitivement"
        onConfirm={() => {}}
      />
    </div>
  );
};

export default FoundationsDemo;
