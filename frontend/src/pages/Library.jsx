import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  BookOpen,
  Check,
  ChevronLeft,
  Folder,
  Menu as MenuIcon,
  CheckSquare,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useNotes } from '../context/NotesContext';
import { useStudentClass } from '../context/StudentClassContext';
import { useAuth, accountInfo } from '../context/AuthContext';
import { useDisplayName } from '../lib/displayName';
import { useEntitlement } from '../context/EntitlementContext';
import SeniaName from '../components/SeniaName';
import { useDeadlineItems } from '../hooks/useDeadlineItems';
import { FOLDER_COLORS } from '../mock/mock';
import { isNativeApp } from '../lib/platform';
import { isPublicEdition, isSchoolEdition } from '../lib/edition';
import { useFriends } from '../context/FriendsContext';
import { useCollab } from '../context/CollabContext';
import FriendsView from '../components/friends/FriendsView';
import { usePlanning } from '../lib/planning/events';
import { useMissedReminders } from '../lib/planning/missed';
import { notifyUndo } from '../lib/notify';
import { parsePdfFile, prepareImportedBackgrounds, SOURCE_DROPPED_MESSAGE } from '../lib/pdfImport';
import IconButton from '../components/ui/icon-button';
import ActionButton from '../components/ui/action-button';
import EmptyState from '../components/ui/empty-state';
import TextPromptDialog from '../components/ui/text-prompt-dialog';
import ConfirmDialog from '../components/ui/confirm-dialog';
import { Menu, MenuContent, MenuHeader, MenuItem, MenuTrigger } from '../components/ui/menu';
import { SettingsTrigger } from '../components/TabletShell';
import TabletItAdminDialog from '../components/TabletItAdminDialog';
import PomodoroButton from '../components/pomodoro/PomodoroButton';
import OpenNotebookTabBar from '../components/OpenNotebookTabBar';
import StudentInbox from '../components/StudentInbox';
import StudentLogin from '../components/StudentLogin';
import StudentWaiting from '../components/StudentWaiting';
import DeadlineView from '../components/DeadlineView';
import DevoirsView from '../components/devoirs/DevoirsView';
import AdminView from '../components/admin/AdminView';
import { useAccountRole } from '../context/AccountRoleContext';
import { useDevoirs } from '../lib/devoirs/store';
import { pending as pendingDevoirs } from '../lib/devoirs/status';
import { isSupabaseConfigured } from '../lib/supabase';
import SeniaLibraryView from '../components/senia/SeniaLibraryView';
import BibliothequeView from '../components/bibliotheque/BibliothequeView';
import PlanningView from '../components/planning/PlanningView';
import ExamsView from '../components/exam/ExamsView';
import { useSeniaEnabled } from '../lib/senia/access';
import LibrarySidebar from '../components/library/LibrarySidebar';
import SidebarDrawer from '../components/library/SidebarDrawer';
import DrivePrompt from '../components/drive/DrivePrompt';
import { loadInkIndex, notebooksWithText } from '../lib/inkSearch';
import ReplayConsent from '../components/ReplayConsent';
import SelectionBar from '../components/library/SelectionBar';
import NewNotebookSheet from '../components/library/NewNotebookSheet';
import TrashView from '../components/library/TrashView';
import { FOLDER_SWATCHES, FolderCard, NewCard, NotebookCard } from '../components/library/LibraryCards';
import FolderBreadcrumb from '../components/library/FolderBreadcrumb';
import { useDragMove } from '../components/library/useDragMove';
import {
  canMoveFolder,
  childFolders,
  descendantIds,
  flattenTree,
  folderChain,
  pathNames,
  repairTree,
  searchTree,
} from '../lib/folderTree';
import { userMessage } from '../lib/userMessage';

const SORT_KEY = 'senote-library-sort';
const SORTS = [
  { id: 'updated', label: 'Dernière modification' },
  { id: 'title', label: 'Titre (A→Z)' },
];

const loadSort = () => {
  try {
    return localStorage.getItem(SORT_KEY) === 'title' ? 'title' : 'updated';
  } catch {
    return 'updated';
  }
};

const byTitle = (a, b) =>
  (a.title || a.name || '').localeCompare(b.title || b.name || '', 'fr', {
    sensitivity: 'base',
    numeric: true,
  });

const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

/** Grille commune : 4 colonnes en portrait, 5 à 6 en paysage (spec section 2). */
const Grid = ({ children }) => (
  <div className="grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] gap-x-6 gap-y-8">
    {children}
  </div>
);

/** Champ de recherche déployé dans la barre du haut. */
const SearchField = ({ value, onChange, onClose }) => {
  const ref = useRef(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">Rechercher un cahier</span>
        <Search
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ui-label-2"
        />
        <input
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onClose()}
          placeholder="Rechercher dans tous les cahiers"
          enterKeyHint="search"
          className="h-10 w-full rounded-xl bg-ui-fill/15 pl-9 pr-9 type-callout text-ui-label outline-none placeholder:text-ui-label-2 focus-visible:ring-2 focus-visible:ring-brand-500"
        />
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Effacer la recherche"
            className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-ui-label-2"
          >
            <X size={16} aria-hidden="true" />
          </button>
        ) : null}
      </label>
      <ActionButton variant="plain" onClick={onClose} className="px-3">
        Annuler
      </ActionButton>
    </div>
  );
};

const Library = () => {
  const navigate = useNavigate();
  const pdfInputRef = useRef(null);
  const senoteInputRef = useRef(null);
  const scrollerRef = useRef(null);
  const largeTitleRef = useRef(null);

  const {
    session: currentStudent,
    enrolled,
    communications,
    newCount,
    syncing,
    syncNow,
    logoutStudent,
    deviceCode,
    lastSyncAt,
  } = useStudentClass();
  const {
    folders: storedFolders,
    notebooks: storedNotebooks,
    trash,
    addNotebook,
    importPdfNotebook,
    addImportedNotebook,
    isNotebookLocked,
    canCreateNotebook,
    deleteNotebook,
    moveNotebookToFolder,
    updateNotebook,
    updateNotebookMeta,
    togglePinNotebook,
    addFolder,
    moveFolder,
    ensureFolders,
    updateFolder,
    deleteFolder,
    restoreFolder,
    restoreNotebookFromTrash,
    permanentlyDeleteNotebook,
    restorePageFromTrash,
    permanentlyDeletePage,
    emptyTrash,
  } = useNotes();
  // Vue sûre de l'arborescence (dossier ou cahier dont le parent manque : affiché à la racine). Rien n'est réécrit.
  const { folders, notebooks } = useMemo(
    () => repairTree(storedFolders, storedNotebooks),
    [storedFolders, storedNotebooks]
  );
  const { pendingCount: deadlinePendingCount } = useDeadlineItems();

  const [searchParams, setSearchParams] = useSearchParams();
  const seniaEnabled = useSeniaEnabled();
  const viewParam = searchParams.get('view');
  const school = isSchoolEdition();
  const { user: authUser } = useAuth();
  const { name: displayName } = useDisplayName(authUser?.id);
  const { openPremium } = useEntitlement();
  const { enabled: friendsEnabled, badge: friendsRawBadge, openShare } = useFriends();
  const { enabled: collabEnabled, openInvite, inviteCount, stopSharing } = useCollab();
  const [endTarget, setEndTarget] = useState(null); // cahier partagé à détacher
  const friendsBadge = friendsRawBadge + (inviteCount || 0);
  const planningBadge = useMissedReminders(usePlanning()).length;
  const { account: role } = useAccountRole();
  // L'écran n'est qu'un affichage : chaque action est refusée par la base aux autres comptes.
  const isAdmin = Boolean(authUser && role?.admin);
  // Réception : la tablette inscrite (école), ou l'élève connecté qui est dans une classe.
  const inClass = Boolean(authUser) && (role?.classes?.length > 0 || communications.some((c) => c.account));
  const mainView =
    viewParam === 'admin' && isAdmin
      ? 'admin'
      : viewParam === 'reception' && (school || inClass)
      ? 'inbox'
      : viewParam === 'echeances' && school
        ? 'deadlines'
        : viewParam === 'senia' && seniaEnabled
          ? 'senia'
          : viewParam === 'friends' && friendsEnabled
            ? 'friends'
            : viewParam === 'devoirs' && isSupabaseConfigured
              ? 'devoirs'
            : viewParam === 'bibliotheque'
              ? 'bibliotheque'
              : viewParam === 'examens' || (isPublicEdition() && viewParam === 'planning')
                ? viewParam
                : 'library';
  const [selectedFolder, setSelectedFolder] = useState('all');
  const { data: devoirs } = useDevoirs();
  const toSubmit = pendingDevoirs(devoirs?.learning).length;
  const devoirsBadge = toSubmit;

  const [itAdminOpen, setItAdminOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(loadSort);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [newNotebookOpen, setNewNotebookOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderColor, setNewFolderColor] = useState(FOLDER_COLORS[0]);
  const [renameTarget, setRenameTarget] = useState(null); // { kind, id, name }
  const [pdfImporting, setPdfImporting] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);

  /** Rubrique affichée : inbox | deadlines | all | pinned | trash | <id de dossier>. */
  const view = mainView === 'library' ? selectedFolder : mainView;
  const currentFolder = folders.find((f) => f.id === selectedFolder) || null;
  const searching = search.trim().length > 0;
  const [inkIndex, setInkIndex] = useState(() => new Map());
  useEffect(() => {
    if (searchOpen) loadInkIndex().then(setInkIndex).catch(() => {});
  }, [searchOpen]);
  const showsNotebookGrid =
    searching || (mainView === 'library' && selectedFolder !== 'trash');

  const navigateTo = (target) => {
    setDrawerOpen(false);
    setSelectMode(false);
    setSelected(new Set());
    if (target === 'inbox') setSearchParams({ view: 'reception' }, { replace: true });
    else if (target === 'deadlines') setSearchParams({ view: 'echeances' }, { replace: true });
    else if (target === 'senia') setSearchParams({ view: 'senia' }, { replace: true });
    else if (target === 'friends') setSearchParams({ view: 'friends' }, { replace: true });
    else if (target === 'devoirs') setSearchParams({ view: 'devoirs' }, { replace: true });
    else if (target === 'admin') setSearchParams({ view: 'admin' }, { replace: true });
    else if (target === 'bibliotheque') setSearchParams({ view: 'bibliotheque' }, { replace: true });
    else if (target === 'planning' || target === 'examens') setSearchParams({ view: target }, { replace: true });
    else {
      setSearchParams({}, { replace: true });
      setSelectedFolder(target);
    }
    scrollerRef.current?.scrollTo({ top: 0 });
  };

  // Rubrique ouverte depuis ailleurs (notification touchée) : rien ne doit la masquer.
  useEffect(() => {
    if (!viewParam) return;
    setDrawerOpen(false);
    setSearchOpen(false);
    setSearch('');
    setSelectMode(false);
  }, [viewParam]);

  // Ouverture directe de la création (?action=new), conservée de l'ancienne bibliothèque.
  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setNewNotebookOpen(true);
      const next = {};
      if (searchParams.get('view') === 'reception') next.view = 'reception';
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Si le dossier affiché disparaît (suppression), revenir à Tous les cahiers.
  useEffect(() => {
    const special = ['all', 'pinned', 'trash'];
    if (!special.includes(selectedFolder) && !folders.some((f) => f.id === selectedFolder)) {
      setSelectedFolder('all');
    }
  }, [folders, selectedFolder]);

  // Le grand titre se réduit en titre compact dans la barre quand on fait défiler.
  useEffect(() => {
    setScrolled(false);
    const el = largeTitleRef.current;
    const root = scrollerRef.current;
    if (!el || !root) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setScrolled(!entry.isIntersecting),
      { root, rootMargin: '-56px 0px 0px 0px', threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [view, searching]);

  /* ── Contenu de la grille ─────────────────────────────────────────────── */

  const sortNotebooks = (list) =>
    [...list].sort(sort === 'title' ? byTitle : (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const folderCompare = sort === 'title' ? byTitle : () => 0;
  /** Dossiers dans l'ordre de l'arborescence, avec leur profondeur (menus, barre latérale). */
  const moveTargetsAll = useMemo(
    () => flattenTree(folders, { compare: folderCompare }).map(({ folder, depth }) => ({ ...folder, depth })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [folders, sort]
  );
  /** Destinations possibles pour un dossier : sans lui-même ni son contenu (pas de boucle). */
  const moveTargetsFor = (folder) =>
    flattenTree(folders, {
      compare: folderCompare,
      exclude: new Set([folder.id, ...descendantIds(folders, folder.id)]),
    }).map(({ folder: f, depth }) => ({ ...f, depth }));

  const chain = currentFolder ? folderChain(folders, currentFolder.id) : [];
  const parentFolder = chain[chain.length - 2] || null;
  const inside = searching ? notebooksWithText(notebooks, inkIndex, search) : null; // mot écrit ou tapé dans les pages
  const hit = searching ? searchTree(folders, notebooks, search, { inside }) : null;
  const searchFolders = hit ? hit.folders : [];
  const hereId = currentFolder ? currentFolder.id : null;
  const showFolders = !searching && (selectedFolder === 'all' || Boolean(currentFolder));
  const visibleFolders = showFolders ? childFolders(folders, hereId).sort(folderCompare) : [];
  const folderItems = searching ? searchFolders : visibleFolders;
  const notebookCountIn = (folderId) => notebooks.filter((n) => (n.folderId ?? null) === folderId).length;
  const subfolderCountIn = (folderId) => childFolders(folders, folderId).length;

  let gridNotebooks = [];
  if (searching) {
    gridNotebooks = sortNotebooks(hit.notebooks);
  } else if (selectedFolder === 'all') {
    gridNotebooks = sortNotebooks(notebooks.filter((n) => !n.folderId));
  } else if (selectedFolder === 'pinned') {
    gridNotebooks = sortNotebooks(notebooks.filter((n) => n.pinned));
  } else if (currentFolder) {
    gridNotebooks = sortNotebooks(notebooks.filter((n) => n.folderId === currentFolder.id));
  }
  const showNewCard = !searching && !selectMode && (selectedFolder === 'all' || Boolean(currentFolder));
  const trashCount = (trash?.notebooks?.length || 0) + (trash?.pages?.length || 0);

  const viewTitle = searching
    ? 'Recherche'
    : view === 'inbox'
      ? 'Réception'
      : view === 'deadlines'
        ? 'Échéances'
        : view === 'senia'
          ? <SeniaName />
        : view === 'bibliotheque'
          ? 'Bibliothèque'
        : view === 'devoirs'
          ? 'Devoirs'
        : view === 'admin'
          ? 'Signalements'
        : view === 'planning'
          ? 'Emploi du temps'
        : view === 'examens'
          ? 'Examens'
        : view === 'friends'
          ? 'Amis'
        : view === 'trash'
          ? 'Corbeille'
          : view === 'pinned'
            ? 'Favoris'
            : currentFolder
              ? currentFolder.name
              : 'Tous les cahiers';

  const fromLabel =
    view === 'pinned' ? 'Favoris' : currentFolder ? currentFolder.name : view === 'all' ? null : viewTitle;
  const viewSubtitle = searching
    ? `${plural(gridNotebooks.length + searchFolders.length, 'résultat', 'résultats')} dans tous les cahiers et dossiers${fromLabel ? ` · depuis ${fromLabel}` : ''}`
    : view === 'all'
      ? `${plural(childFolders(folders, null).length, 'dossier', 'dossiers')} · ${plural(gridNotebooks.length, 'cahier', 'cahiers')}`
      : view === 'trash'
        ? plural(trashCount, 'élément', 'éléments')
        : view === 'inbox'
          ? newCount > 0
            ? `${plural(newCount, 'envoi non lu', 'envois non lus')}`
            : inClass || (currentStudent && enrolled)
              ? 'Tout est lu'
              : null
          : view === 'senia'
            ? (school ? 'Ton répétiteur : il t’aide à trouver la réponse, sans la donner' : 'Ton assistant d’étude : explications, résumés, aide à rédiger')
          : view === 'friends'
            ? 'Messages, demandes d’amis et cahiers reçus'
          : view === 'bibliotheque'
            ? 'Sujets, corrigés et cours, par niveau et par matière'
          : view === 'devoirs'
            ? 'Les devoirs de tes classes, avec leur date limite'
          : view === 'admin'
            ? 'Documents et comptes signalés'
          : view === 'planning'
            ? 'Tes cours et tes programmes, avec des rappels'
          : view === 'examens'
            ? 'Une épreuve en conditions réelles, puis la correction'
          : view === 'deadlines'
            ? deadlinePendingCount + toSubmit > 0
              ? `${plural(deadlinePendingCount + toSubmit, 'travail en cours', 'travaux en cours')}`
              : null
        : view === 'pinned'
          ? plural(gridNotebooks.length, 'cahier', 'cahiers')
          : currentFolder
            ? [subfolderCountIn(currentFolder.id) ? plural(subfolderCountIn(currentFolder.id), 'dossier', 'dossiers') : null, plural(gridNotebooks.length, 'cahier', 'cahiers')].filter(Boolean).join(' · ')
            : null;

  /* ── Actions ──────────────────────────────────────────────────────────── */

  const folderIdForNew = currentFolder ? currentFolder.id : null;

  const handleCreateNotebook = ({ title, cover, template }) => {
    const created = addNotebook(title, cover, template, folderIdForNew);
    setNewNotebookOpen(false);
    if (created) toast.success('Cahier créé', { description: title });
  };

  const handleCreateFolder = (name) => {
    addFolder(name, newFolderColor, 'folder', currentFolder?.id ?? null);
    toast.success('Dossier créé', { description: name });
  };

  const handlePdfImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canCreateNotebook) {
      openPremium('limit');
      return;
    }
    setPdfImporting(true);
    const toastId = toast.loading('Import du PDF…', { description: file.name });
    try {
      const parsed = await parsePdfFile(file);
      const { title } = parsed;
      const backgrounds = await prepareImportedBackgrounds(parsed.backgrounds, file);
      if (backgrounds?.sourceDropped) toast.warning(SOURCE_DROPPED_MESSAGE);
      if (!backgrounds) {
        toast.error('Plus assez de place sur la tablette', {
          id: toastId,
          description: 'Supprime des documents importés avant d’importer celui-ci.',
        });
        return;
      }
      const nb = importPdfNotebook(title, backgrounds, 'cover-paper', folderIdForNew);
      if (!nb) {
        toast.dismiss(toastId);
        return;
      }
      toast.success('PDF importé', {
        id: toastId,
        description: `${plural(backgrounds.length, 'page', 'pages')} — écrivez par-dessus`,
      });
      navigate(`/notebook/${nb.id}`);
    } catch (err) {
      toast.error(userMessage(err, 'Import impossible'), { id: toastId });
    } finally {
      setPdfImporting(false);
    }
  };

  const handleSenoteImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canCreateNotebook) {
      openPremium('limit');
      return;
    }
    setPdfImporting(true);
    const toastId = toast.loading('Import du cahier…', { description: file.name });
    try {
      const { readSenoteForImport } = await import('../lib/senoteTransfer');
      const { notebook, pages, folderPath } = await readSenoteForImport(file, { folderId: folderIdForNew });
      // Sans dossier courant, le fichier retrouve son arborescence (dossiers recréés si absents).
      if (!folderIdForNew && folderPath?.length) notebook.folderId = ensureFolders(folderPath);
      const nb = addImportedNotebook(notebook);
      if (!nb) {
        toast.dismiss(toastId);
        return;
      }
      toast.success('Cahier importé', { id: toastId, description: `${notebook.title} — ${plural(pages, 'page', 'pages')}` });
      navigate(`/notebook/${nb.id}`);
    } catch (err) {
      const known = err?.name === 'SenoteFileError';
      toast.error(known ? 'Fichier .senote non importé' : 'Import impossible', {
        id: toastId,
        description: known ? err.message : 'Le fichier n’a pas pu être lu. Rien n’a été modifié.',
      });
    } finally {
      setPdfImporting(false);
    }
  };

  const handleExportSenote = async (nb) => {
    try {
      toast.loading('Export .senote…', { id: 'export' });
      const { exportNotebookToSenote } = await import('../lib/senoteTransfer');
      const { missing } = await exportNotebookToSenote(nb, { folderPath: pathNames(folders, nb.folderId ?? null) });
      toast.success('Fichier .senote exporté', { id: 'export' });
      if (missing) toast.warning(`${plural(missing, 'image absente', 'images absentes')} de cet appareil, non incluses.`);
    } catch {
      toast.error("Échec de l'export", { id: 'export' });
    }
  };

  const handleDeleteNotebooks = (ids) => {
    const titles = notebooks.filter((n) => ids.includes(n.id)).map((n) => n.title);
    ids.forEach((id) => deleteNotebook(id));
    setSelected(new Set());
    notifyUndo(
      ids.length > 1 ? `${ids.length} cahiers déplacés vers la Corbeille` : 'Cahier déplacé vers la Corbeille',
      {
        description: ids.length > 1 ? undefined : titles[0],
        onUndo: () => ids.forEach((id) => restoreNotebookFromTrash(id)),
      }
    );
  };

  const handleMoveNotebooks = (ids, folderId) => {
    const previous = notebooks
      .filter((n) => ids.includes(n.id))
      .map((n) => ({ id: n.id, folderId: n.folderId ?? null }));
    ids.forEach((id) => moveNotebookToFolder(id, folderId));
    setSelected(new Set());
    const target = folders.find((f) => f.id === folderId);
    notifyUndo(
      `${ids.length > 1 ? `${ids.length} cahiers déplacés` : 'Cahier déplacé'} vers ${target ? `« ${target.name} »` : 'Tous les cahiers'}`,
      { onUndo: () => previous.forEach((p) => moveNotebookToFolder(p.id, p.folderId)) }
    );
  };

  const selectedIds = [...selected];
  const allSelectedFavorites =
    selectedIds.length > 0 &&
    selectedIds.every((id) => notebooks.find((n) => n.id === id)?.pinned);

  const handleToggleFavoritesForSelection = () => {
    const pinned = !allSelectedFavorites;
    selectedIds.forEach((id) => updateNotebookMeta(id, { pinned }));
  };

  const handleDeleteFolder = (folder) => {
    // Si on est dans ce dossier, on remonte au parent avant de le supprimer.
    if (selectedFolder === folder.id) setSelectedFolder(folder.parentId ?? 'all');
    const undo = deleteFolder(folder.id);
    if (!undo) return;
    const dest = undo.parentId ? folders.find((f) => f.id === undo.parentId)?.name || 'le dossier parent' : 'Tous les cahiers';
    const moved = [
      undo.childFolderIds.length ? plural(undo.childFolderIds.length, 'dossier', 'dossiers') : null,
      undo.notebookIds.length ? plural(undo.notebookIds.length, 'cahier', 'cahiers') : null,
    ].filter(Boolean);
    notifyUndo('Dossier supprimé', {
      description: moved.length ? `${moved.join(' et ')} conservé dans ${dest}` : folder.name,
      onUndo: () => restoreFolder(undo),
    });
  };

  const handleMoveFolder = (folder, parentId) => {
    const previous = folder.parentId ?? null;
    if (!moveFolder(folder.id, parentId)) {
      toast.error('Ce dossier ne peut pas entrer dans lui-même');
      return;
    }
    const dest = parentId ? folders.find((f) => f.id === parentId)?.name : 'Tous les cahiers';
    notifyUndo(`« ${folder.name} » déplacé`, {
      description: `Dans ${dest}`,
      onUndo: () => moveFolder(folder.id, previous),
    });
  };

  const handleExport = async (nb) => {
    try {
      toast.loading('Export PDF…', { id: 'export' });
      const { exportNotebookToPdf } = await import('../lib/exportNotebookPdf');
      await exportNotebookToPdf(nb);
      toast.success('PDF exporté', { id: 'export' });
    } catch {
      toast.error("Échec de l'export", { id: 'export' });
    }
  };

  const handleRename = (name) => {
    if (!renameTarget || !name) return;
    if (renameTarget.kind === 'folder') updateFolder(renameTarget.id, { name });
    else updateNotebook(renameTarget.id, { title: name });
  };

  const handleSync = async () => {
    const { ok, newItems } = await syncNow();
    if (ok && newItems?.length) navigateTo('inbox');
    else if (ok) toast.success('Réception à jour');
  };

  const handleSort = (next) => {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      /* préférence non mémorisée */
    }
  };

  const toggleSelect = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  const closeSearch = () => {
    setSearch('');
    setSearchOpen(false);
  };

  /* ── Glisser pour ranger : cahier ou dossier vers un dossier, le fil d'Ariane ou « Sortir » ── */
  const folderOfDrop = (dropId) => (dropId === 'root' ? null : dropId.slice('folder:'.length));
  const canDrop = (item, dropId) => {
    const target = folderOfDrop(dropId);
    if (target !== null && !folders.some((f) => f.id === target)) return false;
    if (item.kind === 'notebook') return target !== (notebooks.find((n) => n.id === item.id)?.folderId ?? null);
    const current = folders.find((f) => f.id === item.id)?.parentId ?? null;
    return target !== current && canMoveFolder(folders, item.id, target);
  };
  const onDropItem = (item, dropId) => {
    const target = folderOfDrop(dropId);
    if (item.kind === 'notebook') {
      handleMoveNotebooks([item.id], target);
      return;
    }
    const previous = folders.find((f) => f.id === item.id)?.parentId ?? null;
    if (!moveFolder(item.id, target)) {
      toast.error('Ce dossier ne peut pas entrer dans lui-même');
      return;
    }
    const dest = target ? folders.find((f) => f.id === target)?.name : 'Tous les cahiers';
    notifyUndo(`« ${item.name} » déplacé`, {
      description: `Dans ${dest}`,
      onUndo: () => moveFolder(item.id, previous),
    });
  };
  const drag = useDragMove({ canDrop, onDrop: onDropItem, scrollerRef });
  const beginDrag = drag.begin;

  const cardActions = {
    folders: moveTargetsAll,
    onDragStart: searching || selectMode ? undefined : beginDrag,
    onToggleSelect: toggleSelect,
    onRename: (nb) => setRenameTarget({ kind: 'notebook', id: nb.id, name: nb.title }),
    onSetCover: (id, cover) => updateNotebookMeta(id, { cover }),
    onToggleFavorite: (id) => togglePinNotebook(id),
    onMove: handleMoveNotebooks,
    onExport: handleExport,
    onExportSenote: isPublicEdition() ? handleExportSenote : undefined,
    onShare: friendsEnabled ? (nb) => openShare({ type: 'notebook', notebook: nb }) : undefined,
    onInvite: collabEnabled ? (nb) => openInvite(nb) : undefined,
    onStopSharing: collabEnabled ? setEndTarget : undefined,
    onDelete: handleDeleteNotebooks,
  };

  const sidebarProps = {
    view,
    onNavigate: navigateTo,
    folders: moveTargetsAll,
    newCount,
    deadlineCount: deadlinePendingCount + toSubmit,
    showDevoirs: isSupabaseConfigured,
    devoirsBadge,
    showAdmin: isAdmin,
    showClass: school || inClass,
    showDeadlines: school && (Boolean(enrolled && deadlinePendingCount > 0) || toSubmit > 0 || view === 'deadlines'),
    showSenia: seniaEnabled,
    showStudy: isPublicEdition(),
    showExams: true,
    showFriends: friendsEnabled,
    friendsBadge,
    planningBadge,
    trashCount,
    onItAdminTap: school && isNativeApp() ? () => setItAdminOpen(true) : undefined,
    student: school ? {
      student: currentStudent,
      deviceCode,
      syncing,
      lastSyncAt,
      onSync: handleSync,
      onLogout: logoutStudent,
      onLogin: () => navigateTo('inbox'),
    } : null,
    account: !school && authUser ? { ...accountInfo(authUser), ...(displayName ? { name: displayName } : {}) } : null,
  };

  /* ── Rendu ────────────────────────────────────────────────────────────── */

  const renderGrid = () => {
    const isEmpty = gridNotebooks.length === 0 && folderItems.length === 0;
    return (
      <>
        {currentFolder ? (
          <FolderBreadcrumb chain={chain} onNavigate={navigateTo} />
        ) : null}
        <Grid>
          {showNewCard ? (
            <NewCard
              allowFolder
              importing={pdfImporting}
              onNewNotebook={() => (canCreateNotebook ? setNewNotebookOpen(true) : openPremium('limit'))}
              onNewFolder={() => {
                setNewFolderColor(FOLDER_COLORS[0]);
                setNewFolderOpen(true);
              }}
              onImportPdf={() => pdfInputRef.current?.click()}
              onImportSenote={isPublicEdition() ? () => senoteInputRef.current?.click() : undefined}
            />
          ) : null}
          {folderItems.map((f) => (
            <FolderCard
              key={f.id}
              folder={f}
              dimmed={selectMode}
              where={searching ? f.where : ''}
              notebookCount={notebookCountIn(f.id)}
              subfolderCount={subfolderCountIn(f.id)}
              moveTargets={moveTargetsFor(f)}
              onOpen={(id) => {
                if (searching) closeSearch();
                navigateTo(id);
              }}
              onRename={(folder) => setRenameTarget({ kind: 'folder', id: folder.id, name: folder.name })}
              onSetColor={(id, color) => updateFolder(id, { color })}
              onShare={friendsEnabled ? (folder) => openShare({ type: 'folder', name: folder.name, notebooks: notebooks.filter((n) => n.folderId === folder.id) }) : undefined}
              onDelete={handleDeleteFolder}
              onMoveFolder={handleMoveFolder}
              onDragStart={searching || selectMode ? undefined : beginDrag}
            />
          ))}
          {gridNotebooks.map((nb) => (
            <NotebookCard
              key={nb.id}
              notebook={nb}
              where={searching ? nb.where : ''}
              openSearch={searching && inside?.has(nb.id) ? search.trim() : ''}
              selectMode={selectMode}
              selected={selected.has(nb.id)}
              locked={isNotebookLocked(nb.id)}
              {...cardActions}
            />
          ))}
        </Grid>
        {isEmpty ? (
          searching ? (
            <EmptyState icon={Search} title="Aucun résultat">
              Aucun cahier ni dossier ne contient « {search.trim()} ».
            </EmptyState>
          ) : view === 'pinned' ? (
            <EmptyState icon={Star} title="Aucun favori">
              Ajoutez un cahier aux favoris depuis son menu pour le retrouver ici.
            </EmptyState>
          ) : currentFolder ? (
            <EmptyState icon={Folder} title="Ce dossier est vide">
              Touchez Nouveau pour y créer un dossier, un cahier ou importer un PDF.
            </EmptyState>
          ) : (
            <EmptyState icon={BookOpen} title="Aucun cahier pour l’instant">
              Touchez Nouveau pour créer votre premier cahier ou importer un PDF.
            </EmptyState>
          )
        ) : null}
      </>
    );
  };

  const renderContent = () => {
    if (showsNotebookGrid) return renderGrid();
    if (view === 'trash') {
      return (
        <TrashView
          trash={trash}
          restoreNotebookFromTrash={restoreNotebookFromTrash}
          permanentlyDeleteNotebook={permanentlyDeleteNotebook}
          restorePageFromTrash={restorePageFromTrash}
          permanentlyDeletePage={permanentlyDeletePage}
        />
      );
    }
    if (view === 'inbox') {
      if (!inClass && !currentStudent) return <StudentLogin />;
      if (!inClass && !enrolled) return <StudentWaiting />;
      return (
        <StudentInbox />
      );
    }
    if (view === 'deadlines') return enrolled || toSubmit || !currentStudent ? <DeadlineView /> : <StudentWaiting />;
    if (view === 'devoirs') return <DevoirsView />;
    if (view === 'admin') return <AdminView />;
    if (view === 'senia') return <SeniaLibraryView />;
    if (view === 'friends') return <FriendsView />;
    if (view === 'bibliotheque') return <BibliothequeView />;
    if (view === 'planning') return <PlanningView />;
    if (view === 'examens') return <ExamsView />;
    return null;
  };

  const sidebarBadge = devoirsBadge > 0 || newCount > 0 || deadlinePendingCount > 0 || planningBadge > 0;
  const canSelect = showsNotebookGrid && gridNotebooks.length > 0;

  return (
    <div className="flex h-dvh flex-col bg-ui-canvas text-ui-label [.tablet-shell_&]:h-auto [.tablet-shell_&]:min-h-0 [.tablet-shell_&]:flex-1">
      <OpenNotebookTabBar activeId={null} />
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handlePdfImport}
      />
      {isPublicEdition() ? <DrivePrompt /> : null}
      {isPublicEdition() ? <ReplayConsent /> : null}
      {isPublicEdition() ? (
        <input ref={senoteInputRef} type="file" accept=".senote,application/zip" className="hidden" onChange={handleSenoteImport} />
      ) : null}

      <div className="relative flex min-h-0 flex-1">
        {/* Paysage : barre latérale fixe */}
        <aside className="hidden w-64 shrink-0 border-r border-ui-separator/70 bg-[hsl(var(--ui-panel))] lg:block">
          <LibrarySidebar {...sidebarProps} />
        </aside>

        {/* Portrait : barre latérale par-dessus la grille */}
        <SidebarDrawer open={drawerOpen} onOpenChange={setDrawerOpen}>
          <LibrarySidebar {...sidebarProps} />
        </SidebarDrawer>

        <div ref={scrollerRef} className="relative min-w-0 flex-1 overflow-y-auto overscroll-contain">
          {/* Barre du haut : translucide, la grille défile dessous. */}
          <header
            className={cn(
              'material-bar sticky top-0 z-30 flex h-14 items-center gap-1 px-2 transition-shadow duration-200',
              scrolled && 'shadow-[0_0.5px_0_hsl(var(--ui-separator))]'
            )}
          >
            <IconButton
              icon={MenuIcon}
              label="Afficher la barre latérale"
              badge={sidebarBadge}
              className="lg:hidden"
              onClick={() => setDrawerOpen(true)}
            />
            {currentFolder && mainView === 'library' && !searchOpen ? (
              <IconButton
                icon={ChevronLeft}
                label={`Retour à ${parentFolder ? parentFolder.name : 'Tous les cahiers'}`}
                onClick={() => navigateTo(parentFolder ? parentFolder.id : 'all')}
                data-drop-id={parentFolder ? `folder:${parentFolder.id}` : 'root'}
              />
            ) : null}

            {searchOpen ? (
              <SearchField value={search} onChange={setSearch} onClose={closeSearch} />
            ) : (
              <>
                <p
                  className={cn(
                    'pointer-events-none hidden min-w-0 flex-1 truncate px-1 text-center type-headline transition-opacity duration-200 min-[360px]:block',
                    scrolled ? 'opacity-100' : 'opacity-0'
                  )}
                  aria-hidden={!scrolled}
                >
                  {viewTitle}
                </p>
                <div className="ml-auto flex items-center gap-0.5">
                  {selectMode ? (
                    <>
                      <ActionButton
                        variant="plain"
                        className="whitespace-nowrap px-2 sm:px-3"
                        onClick={() => setSelected(new Set(gridNotebooks.map((n) => n.id)))}
                      >
                        Tout<span className="hidden min-[420px]:inline">&nbsp;sélectionner</span>
                      </ActionButton>
                      <ActionButton variant="plain" icon={Check} className="px-3 font-bold" onClick={exitSelectMode}>
                        OK
                      </ActionButton>
                    </>
                  ) : (
                    <>
                      <IconButton icon={Search} label="Rechercher" onClick={() => setSearchOpen(true)} />
                      {showsNotebookGrid ? (
                        <Menu>
                          <MenuTrigger asChild>
                            <IconButton icon={ArrowUpDown} label="Trier" />
                          </MenuTrigger>
                          <MenuContent align="end" className="w-[15rem]">
                            <MenuHeader>Trier par</MenuHeader>
                            {SORTS.map((s) => (
                              <MenuItem
                                key={s.id}
                                icon={sort === s.id ? Check : undefined}
                                className={sort === s.id ? 'font-semibold' : 'pl-10'}
                                onSelect={() => handleSort(s.id)}
                              >
                                {s.label}
                              </MenuItem>
                            ))}
                          </MenuContent>
                        </Menu>
                      ) : null}
                      {canSelect ? (
                        <>
                          <IconButton icon={CheckSquare} label="Sélectionner" className="sm:hidden" onClick={() => setSelectMode(true)} />
                          <ActionButton variant="plain" className="hidden px-3 sm:inline-flex" onClick={() => setSelectMode(true)}>
                            Sélectionner
                          </ActionButton>
                        </>
                      ) : null}
                      {view === 'trash' && trashCount > 0 ? (
                        <ActionButton
                          variant="plain"
                          icon={Trash2}
                          className="whitespace-nowrap px-2 text-ui-destructive dark:text-ui-destructive sm:px-3"
                          onClick={() => setEmptyTrashOpen(true)}
                        >
                          Vider<span className="hidden sm:inline">&nbsp;la corbeille</span>
                        </ActionButton>
                      ) : null}
                      <PomodoroButton />
                      <SettingsTrigger />
                    </>
                  )}
                </div>
              </>
            )}
          </header>

          <main className="flex min-h-0 flex-col px-4 pb-32 pt-2 sm:px-6">
            <div ref={largeTitleRef} className="mb-6 mt-2">
              <h1 className="type-large-title text-balance">{viewTitle}</h1>
              {viewSubtitle ? <p className="mt-1 type-callout text-ui-label-2">{viewSubtitle}</p> : null}
            </div>
            {renderContent()}
          </main>
        </div>
      </div>

      <SelectionBar
        visible={selectMode}
        count={selected.size}
        allFavorites={allSelectedFavorites}
        folders={moveTargetsAll}
        onMove={(folderId) => handleMoveNotebooks(selectedIds, folderId)}
        onToggleFavorites={handleToggleFavoritesForSelection}
        onDelete={() => handleDeleteNotebooks(selectedIds)}
      />

      {drag.session
        ? createPortal(
            <div ref={drag.ghostRef} aria-hidden="true" className="pointer-events-none fixed left-0 top-0 z-[90]">
              <div className="-translate-x-1/2 -translate-y-[140%] flex max-w-[14rem] items-center gap-2 rounded-xl bg-[hsl(var(--ui-panel))] px-3 py-2 type-footnote font-semibold text-ui-label shadow-xl ring-1 ring-black/5">
                {drag.session.kind === 'folder' ? <Folder size={16} aria-hidden="true" /> : <BookOpen size={16} aria-hidden="true" />}
                <span className="truncate">{drag.session.name}</span>
              </div>
            </div>,
            document.body
          )
        : null}

      <NewNotebookSheet
        open={newNotebookOpen}
        onOpenChange={setNewNotebookOpen}
        onCreate={handleCreateNotebook}
        folderName={currentFolder?.name}
      />

      <TextPromptDialog
        open={newFolderOpen}
        onOpenChange={setNewFolderOpen}
        title="Nouveau dossier"
        label="Nom"
        placeholder="Nouveau dossier"
        fallback="Nouveau dossier"
        confirmLabel="Créer"
        onConfirm={handleCreateFolder}
      >
        <fieldset className="mt-4">
          <legend className="mb-1.5 type-footnote text-ui-label-2">Couleur</legend>
          <div className="grid grid-cols-4 gap-0.5" role="radiogroup" aria-label="Couleur du dossier">
            {FOLDER_SWATCHES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={newFolderColor === c.color}
                aria-label={c.name}
                onClick={() => setNewFolderColor(c.color)}
                className="flex h-11 w-full items-center justify-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <span
                  className={cn(
                    'h-7 w-7 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]',
                    newFolderColor === c.color &&
                      'ring-2 ring-brand-500 ring-offset-2 ring-offset-[hsl(var(--ui-panel))]'
                  )}
                  style={{ background: c.color }}
                />
              </button>
            ))}
          </div>
        </fieldset>
      </TextPromptDialog>

      <TextPromptDialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => !open && setRenameTarget(null)}
        title={renameTarget?.kind === 'folder' ? 'Renommer le dossier' : 'Renommer le cahier'}
        label="Nom"
        initialValue={renameTarget?.name || ''}
        fallback={renameTarget?.name}
        confirmLabel="Renommer"
        onConfirm={handleRename}
      />

      <ConfirmDialog
        open={Boolean(endTarget)}
        onOpenChange={(open) => !open && setEndTarget(null)}
        title={`${endTarget?.collab?.role === 'owner' ? 'Mettre fin au partage' : 'Quitter le partage'} de « ${endTarget?.title || ''} » ?`}
        description="Chacun garde son cahier. Les prochaines modifications ne seront plus partagées."
        confirmLabel={endTarget?.collab?.role === 'owner' ? 'Mettre fin au partage' : 'Quitter le partage'}
        onConfirm={() => stopSharing(endTarget)}
      />

      <ConfirmDialog
        open={emptyTrashOpen}
        onOpenChange={setEmptyTrashOpen}
        title={`Supprimer définitivement ${[
          trash?.notebooks?.length ? plural(trash.notebooks.length, 'cahier', 'cahiers') : null,
          trash?.pages?.length ? plural(trash.pages.length, 'page', 'pages') : null,
        ]
          .filter(Boolean)
          .join(' et ')} ?`}
        confirmLabel="Vider la corbeille"
        onConfirm={() => {
          emptyTrash();
          toast('Corbeille vidée');
        }}
      />

      {school ? <TabletItAdminDialog open={itAdminOpen} onOpenChange={setItAdminOpen} /> : null}
    </div>
  );
};

export default Library;
