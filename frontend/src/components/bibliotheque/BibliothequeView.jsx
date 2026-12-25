import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  BookMarked,
  BookOpen,
  BookPlus,
  Check,
  ChevronDown,
  ClipboardList,
  FileText,
  Columns2,
  FolderInput,
  GraduationCap,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { LibraryIcon } from '../ui/app-icons';
import { cn } from '@/lib/utils';
import { useNotes } from '../../context/NotesContext';
import { useEntitlement } from '../../context/EntitlementContext';
import { useOpenNotebooks } from '../../context/OpenNotebooksContext';
import { useSplit } from '../../context/SplitContext';
import { loadReferenceDoc } from '../../lib/split/referenceDocs';
import { useSenia } from '../../context/SeniaContext';
import { LEVELS, levelInfo } from '../../lib/senia/storage';
import {
  coverForColor,
  DOC_TYPES,
  folderForSubject,
  formatSize,
  licenceLabel,
  typeLabel,
  useCatalogue,
} from '../../lib/bibliotheque/catalogue';
import { downloadDocumentPages, originOf } from '../../lib/bibliotheque/download';
import { SOURCE_DROPPED_MESSAGE } from '../../lib/pdfImport';
import { flattenPages, getNotebookSections } from '../../lib/notebookSections';
import { formatRelativeDate } from '../library/LibraryCards';
import { coverColor, NotebookCover } from '../library/Covers';
import { LevelPicker } from '../senia/SeniaConversation';
import ActionButton from '../ui/action-button';
import BookCard from './BookCard';
import { isPublicEdition } from '../../lib/edition';
import BottomSheet from '../ui/bottom-sheet';
import EmptyState from '../ui/empty-state';
import Icon from '../ui/icon';
import { Menu, MenuContent, MenuHeader, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';
import { userMessage } from '../../lib/userMessage';

const TYPE_ICONS = {
  fascicule: BookOpen,
  livre: BookMarked,
  devoir: ClipboardList,
  annale: GraduationCap,
  document: FileText,
};

const levelLabel = (id) => levelInfo(id)?.label || id;

const chipClass = (selected) =>
  cn(
    'flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
    selected ? 'bg-ui-label text-ui-canvas' : 'bg-ui-fill/15 text-ui-label active:bg-ui-fill/25'
  );

/** Carte d'un document : bandeau à la couleur de la matière, type, titre, infos. */
const DocumentCard = ({ doc, matiere, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="group flex min-h-[9.5rem] flex-col overflow-hidden rounded-2xl bg-ui-surface text-left shadow-[0_0_0_0.5px_hsl(var(--ui-separator)),0_1px_3px_rgb(0_0_0/0.06)] outline-none transition-transform active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-brand-500"
  >
    <span className="flex items-center gap-2 px-4 py-2.5 text-white" style={{ background: matiere?.couleur || '#64748b' }}>
      <Icon icon={TYPE_ICONS[doc.type] || FileText} size="menu" />
      <span className="type-caption font-semibold uppercase tracking-wide">{typeLabel(doc.type)}</span>
      {doc.exemple ? (
        <span className="ml-auto rounded-full bg-white/25 px-2 type-caption font-semibold">Exemple</span>
      ) : null}
    </span>
    <span className="flex flex-1 flex-col px-4 py-3">
      <span className="line-clamp-2 type-headline text-ui-label">{doc.titre}</span>
      <span className="mt-1 type-footnote text-ui-label-2">
        {matiere?.libelle} · {doc.niveaux.map(levelLabel).join(', ')}
      </span>
      <span className="mt-auto pt-2 type-caption text-ui-label-2">
        {doc.pages} page{doc.pages > 1 ? 's' : ''} · {formatSize(doc.taille)} · {doc.source}
      </span>
    </span>
  </button>
);

const InfoRow = ({ label, children }) => (
  <div className="flex gap-4 border-b border-ui-separator/60 py-2.5 last:border-b-0">
    <dt className="w-24 shrink-0 type-footnote text-ui-label-2">{label}</dt>
    <dd className="min-w-0 flex-1 type-callout text-ui-label">{children}</dd>
  </div>
);

/** « au début », « après la page 4 », « à la fin » */
const positionPhrase = (where, pages, afterPageId) => {
  if (where === 'start') return 'au début';
  if (where === 'after') {
    const n = pages.findIndex((p) => p.id === afterPageId) + 1;
    return n ? `après la page ${n}` : 'après une page';
  }
  return 'à la fin';
};

const WHERE_OPTIONS = [
  { id: 'start', label: 'Au début' },
  { id: 'after', label: 'Après une page' },
  { id: 'end', label: 'À la fin' },
];

/** Une ligne de l'aperçu : une page du cahier, ou le bloc qui va être inséré. */
const PreviewRow = ({ children, accent = false }) => (
  <li
    className={cn(
      'flex min-h-10 items-center gap-2 rounded-lg px-3 type-footnote',
      accent
        ? 'bg-brand-500/15 font-semibold text-brand-700 dark:text-brand-200'
        : 'bg-ui-fill/10 text-ui-label-2'
    )}
  >
    {children}
  </li>
);

/**
 * Où mettre le document dans un cahier existant : au début, à la fin, ou après une page.
 * L'aperçu montre la place exacte avant de valider.
 */
const PositionPicker = ({ doc, pages, where, onWhere, afterPageId, onAfterPage, disabled }) => {
  const afterIdx = pages.findIndex((p) => p.id === afterPageId);
  const rows = [];
  const block = (
    <PreviewRow key="new" accent>
      <Icon icon={FolderInput} size="menu" />
      Intercalaire « {doc.titre} » · {doc.pages} page{doc.pages > 1 ? 's' : ''}
    </PreviewRow>
  );
  if (where === 'start') {
    rows.push(block);
    if (pages[0]) rows.push(<PreviewRow key="p-next">Page 1 du cahier</PreviewRow>);
  } else if (where === 'end') {
    if (pages.length) rows.push(<PreviewRow key="p-prev">Page {pages.length} du cahier (la dernière)</PreviewRow>);
    rows.push(block);
  } else if (afterIdx >= 0) {
    rows.push(<PreviewRow key="p-prev">Page {afterIdx + 1} du cahier</PreviewRow>);
    rows.push(block);
    if (pages[afterIdx + 1]) rows.push(<PreviewRow key="p-next">Page {afterIdx + 2} du cahier</PreviewRow>);
  }

  return (
    <div className="mt-5">
      <p className="mb-2 type-footnote font-semibold text-ui-label-2">À quelle place ?</p>
      <div role="radiogroup" aria-label="Place dans le cahier" className="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-ui-fill/15 p-1">
        {WHERE_OPTIONS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={where === o.id}
            disabled={disabled}
            onClick={() => onWhere(o.id)}
            className={cn(
              'flex min-h-11 items-center justify-center rounded-xl px-2 text-center type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              where === o.id ? 'bg-ui-surface text-ui-label shadow-sm' : 'text-ui-label-2'
            )}
          >
            {o.label}
          </button>
        ))}
      </div>

      {where === 'after' ? (
        <div role="radiogroup" aria-label="Page précédente" className="thin-scroll mb-3 flex gap-2 overflow-x-auto pb-1">
          {pages.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={afterPageId === p.id}
              disabled={disabled}
              onClick={() => onAfterPage(p.id)}
              className={cn(chipClass(afterPageId === p.id), 'min-w-11 justify-center tabular-nums')}
            >
              {i + 1}
            </button>
          ))}
        </div>
      ) : null}

      {where === 'after' && afterIdx < 0 ? (
        <p className="type-callout text-ui-label-2">Touche le numéro de la page après laquelle insérer le document.</p>
      ) : (
        <>
          <ul aria-label="Aperçu de la place choisie" className="flex flex-col gap-1.5">
            {rows}
          </ul>
          <p className="mt-2 type-footnote text-ui-label-2" role="status">
            Le document sera inséré {positionPhrase(where, pages, afterPageId)}. Les pages suivantes du cahier sont décalées, aucune n’est perdue.
          </p>
        </>
      )}
    </div>
  );
};

/** Fiche d'un document et téléchargement dans les cahiers (décision 6). */
const DocumentSheet = ({ doc, matiere, open, onOpenChange }) => {
  const navigate = useNavigate();
  const { notebooks, folders, importPdfNotebook, updateNotebookMeta, insertPdfSection, canCreateNotebook, isNotebookLocked } = useNotes();
  const { openPremium } = useEntitlement();
  const { updateNotebookSession, openIds } = useOpenNotebooks();
  const { openReference } = useSplit();
  const [mode, setMode] = useState('new');
  // Pour « Lire à côté » : le cahier ouvert en dernier, sinon le plus récent.
  const [notebookId, setNotebookId] = useState(null);
  const [step, setStep] = useState(null); // { phase, progress } pendant le téléchargement
  const [where, setWhere] = useState('end'); // start | end | after : place dans un cahier existant
  const [afterPageId, setAfterPageId] = useState(null);
  // Un seul téléchargement à la fois : deux appuis rapprochés ne doivent pas créer deux cahiers.
  const runningRef = useRef(false);
  const reducedMotion = useReducedMotion();
  const listRef = useRef(null); // titre + liste des cahiers
  const positionRef = useRef(null); // choix de la place

  // Fait défiler l'intérieur de la fenêtre (jamais la page) jusqu'à une étape, en douceur,
  // ou d'un coup si l'utilisateur a demandé moins d'animations.
  const revealStep = (el) => {
    const box = el?.closest('[data-sheet-body]');
    if (!box) return;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 4;
    box.scrollTo({ top: Math.max(0, top), behavior: reducedMotion ? 'auto' : 'smooth' });
  };
  const revealLater = (getEl) => {
    // Après l'affichage de l'étape (deux images : le contenu est en place).
    requestAnimationFrame(() => requestAnimationFrame(() => revealStep(getEl())));
  };
  useEffect(() => {
    if (open && mode === 'append') revealLater(() => listRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode]);
  useEffect(() => {
    if (open && mode === 'append' && notebookId) revealLater(() => positionRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, notebookId, where]);

  if (!doc) return null;
  const busy = Boolean(step);
  // Ajouter des pages : jamais dans un cahier verrouillé (lecture seule). Lire à côté : permis.
  const sorted = notebooks
    .filter((n) => mode === 'split' || !isNotebookLocked(n.id))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const targetNotebook = notebooks.find((n) => n.id === notebookId) || null;
  const targetPages = targetNotebook ? flattenPages(getNotebookSections(targetNotebook)) : [];
  const positionReady = where !== 'after' || (afterPageId && targetPages.some((p) => p.id === afterPageId));
  const canDownload =
    !busy && (mode === 'new' || (Boolean(notebookId) && (mode === 'split' || positionReady)));
  const folder = folderForSubject(folders, matiere);
  const afterNumber = targetPages.findIndex((p) => p.id === afterPageId) + 1;
  // Le bouton dit où on en est : étape manquante, puis l'action exacte.
  const actionLabel =
    mode === 'split'
      ? 'Ouvrir à côté du cahier'
      : mode === 'new'
        ? 'Télécharger dans mes cahiers'
        : !notebookId
          ? 'Choisir un cahier'
          : where === 'start'
            ? 'Ajouter au début'
            : where === 'end'
              ? 'Ajouter à la fin'
              : afterNumber
                ? `Ajouter après la page ${afterNumber}`
                : 'Choisir une page';

  const run = async () => {
    if (runningRef.current) return;
    if (mode === 'new' && !canCreateNotebook) {
      openPremium('limit');
      return;
    }
    runningRef.current = true;
    setStep({ phase: 'download', progress: 0 });
    try {
      if (mode === 'split') {
        // Lecture de référence : le document n'entre dans aucun cahier et rien n'est enregistré.
        const target = notebooks.find((n) => n.id === notebookId);
        if (!target) throw new Error('Choisis un cahier');
        const ref = await loadReferenceDoc(doc, setStep);
        openReference(doc, ref.pages);
        toast.success('Document ouvert à côté du cahier', { description: `« ${doc.titre} » · ${target.title}` });
        onOpenChange(false);
        navigate(`/notebook/${notebookId}`);
        return;
      }
      const refs = await downloadDocumentPages(doc, setStep);
      if (refs.sourceDropped) toast.warning(SOURCE_DROPPED_MESSAGE);
      const origine = originOf(doc);
      if (mode === 'new') {
        const nb = importPdfNotebook(doc.titre, refs, coverForColor(matiere?.couleur), folder?.id || null);
        if (!nb) return;
        updateNotebookMeta(nb.id, { origine });
        toast.success('Document téléchargé', {
          description: folder ? `Rangé dans « ${folder.name} »` : `${refs.length} pages, prêtes à annoter`,
        });
        onOpenChange(false);
        navigate(`/notebook/${nb.id}`);
      } else {
        if (isNotebookLocked(notebookId)) {
          openPremium('locked');
          return;
        }
        const target = notebooks.find((n) => n.id === notebookId);
        if (!target || !getNotebookSections(target).length) throw new Error('Choisis un cahier');
        if (where === 'after' && !targetPages.some((p) => p.id === afterPageId)) throw new Error('Choisis une page');
        const position = where === 'after' ? { kind: 'after', pageId: afterPageId } : { kind: where };
        const { firstPageIndex } = insertPdfSection(notebookId, doc.titre, refs, { origine }, position);
        // Le cahier s'ouvre sur la première page du document ajouté.
        updateNotebookSession(notebookId, { currentPageIdx: firstPageIndex });
        toast.success('Intercalaire ajouté', { description: `« ${doc.titre} » ${positionPhrase(where, targetPages, afterPageId)} dans ${target.title}` });
        onOpenChange(false);
        navigate(`/notebook/${notebookId}`);
      }
    } catch (err) {
      toast.error('Téléchargement impossible', { description: userMessage(err) });
    } finally {
      runningRef.current = false;
      setStep(null);
    }
  };

  const phaseLabel =
    step?.phase === 'download'
      ? `Téléchargement… ${Math.round((step.progress || 0) * 100)} %`
      : step?.phase === 'convert'
        ? `Préparation des pages… ${Math.round((step.progress || 0) * 100)} %`
        : 'Enregistrement…';
  const overall = step
    ? step.phase === 'download'
      ? step.progress * 0.4
      : step.phase === 'convert'
        ? 0.4 + step.progress * 0.55
        : 0.97
    : 0;

  return (
    <BottomSheet
      open={open}
      onOpenChange={(v) => !busy && onOpenChange(v)}
      title={doc.titre}
      description={`${typeLabel(doc.type)} · ${matiere?.libelle || ''}`}
      footer={
        busy ? (
          <div className="flex w-full items-center gap-3" role="status" aria-live="polite">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ui-fill/20">
              <div className="h-full rounded-full bg-brand-600 transition-[width] duration-200" style={{ width: `${Math.round(overall * 100)}%` }} />
            </div>
            <span className="w-48 shrink-0 text-right type-footnote tabular-nums text-ui-label-2">{phaseLabel}</span>
          </div>
        ) : (
          <>
            <ActionButton onClick={() => onOpenChange(false)}>Annuler</ActionButton>
            <ActionButton variant="primary" onClick={run} disabled={!canDownload}>
              {actionLabel}
            </ActionButton>
          </>
        )
      }
    >
      {doc.description ? <p className="mb-4 type-body text-ui-label">{doc.description}</p> : null}
      <dl className="mb-6 rounded-2xl bg-ui-surface px-4 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
        <InfoRow label="Niveaux">{doc.niveaux.map(levelLabel).join(', ')}{doc.series?.length ? ` (${doc.series.join(', ')})` : ''}</InfoRow>
        <InfoRow label="Pages">
          {doc.pages} · {formatSize(doc.taille)}
        </InfoRow>
        <InfoRow label="Source">{doc.source}</InfoRow>
        <InfoRow label="Licence">{licenceLabel(doc.licence)}</InfoRow>
        {doc.exemple ? <InfoRow label="Statut">Document d’exemple, écrit pour SeNote</InfoRow> : null}
      </dl>

      <p className="mb-2 type-footnote font-semibold text-ui-label-2">Où le mettre ?</p>
      <div role="radiogroup" aria-label="Destination" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-ui-fill/15 p-1">
        {[
          { id: 'new', label: 'Nouveau cahier', icon: BookPlus },
          { id: 'append', label: 'Cahier existant', icon: FolderInput },
          { id: 'split', label: 'Lire à côté', icon: Columns2 },
        ].map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mode === o.id}
            disabled={busy}
            onClick={() => {
              setMode(o.id);
              // Pour lire à côté, on propose d'abord le cahier ouvert en dernier.
              if (o.id === 'split' && !notebookId) {
                const lastOpen = [...(openIds || [])].reverse().find((id) => sorted.some((n) => n.id === id));
                setNotebookId(lastOpen || sorted[0]?.id || null);
              }
            }}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              mode === o.id ? 'bg-ui-surface text-ui-label shadow-sm' : 'text-ui-label-2'
            )}
          >
            <Icon icon={o.icon} size="bar" />
            {o.label}
          </button>
        ))}
      </div>

      {mode === 'new' ? (
        <p className="type-callout text-ui-label-2">
          Un cahier « {doc.titre} » est créé avec les pages du document, prêtes à être annotées
          {folder ? `, et rangé dans le dossier « ${folder.name} »` : ''}.
        </p>
      ) : sorted.length === 0 ? (
        <p className="type-callout text-ui-label-2">Aucun cahier pour l’instant : choisis « Nouveau cahier ».</p>
      ) : (
        <>
          <div ref={listRef} data-step="cahiers" className="scroll-mt-1">
          <p className="mb-2 type-callout text-ui-label-2">
            {mode === 'split'
              ? 'Le document s’ouvre à côté du cahier choisi, en lecture seule : il n’est pas ajouté au cahier.'
              : `Les pages s’ajoutent dans un nouvel intercalaire « ${doc.titre} ». Choisis le cahier, puis l’endroit.`}
          </p>
          <ul role="radiogroup" aria-label="Cahier" className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
            {sorted.map((nb) => (
              <li key={nb.id} className="border-b border-ui-separator/60 last:border-b-0">
                <button
                  type="button"
                  role="radio"
                  aria-checked={notebookId === nb.id}
                  disabled={busy}
                  onClick={() => {
                    setNotebookId(nb.id);
                    setAfterPageId(null);
                  }}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
                >
                  <span className="w-7 shrink-0">
                    <NotebookCover color={coverColor(nb.cover)} />
                  </span>
                  <span className="min-w-0 flex-1 truncate type-body text-ui-label">{nb.title}</span>
                  {notebookId === nb.id ? <Icon icon={Check} size="bar" className="text-brand-600 dark:text-brand-400" /> : null}
                </button>
              </li>
            ))}
          </ul>
          </div>
          {targetNotebook && mode === 'append' ? (
            <div ref={positionRef} data-step="position">
            <PositionPicker
              doc={doc}
              pages={targetPages}
              where={where}
              onWhere={setWhere}
              afterPageId={afterPageId}
              onAfterPage={setAfterPageId}
              disabled={busy}
            />
            </div>
          ) : null}
          {/* Place libre sous la dernière option : le bouton du bas ne la couvre jamais, et chaque étape peut remonter en haut de la fenêtre. */}
          {mode === 'append' ? <div aria-hidden="true" className="h-[45dvh]" /> : null}
        </>
      )}
    </BottomSheet>
  );
};

/**
 * Bibliothèque (spec Bibliothèque, section 4) : s'ouvre sur le niveau de
 * l'élève, matières en puces, filtre par type, documents en cartes.
 */
const BibliothequeView = () => {
  const { status, data, fetchedAt, refresh } = useCatalogue();
  const { level, setLevel } = useSenia();
  const [browseLevel, setBrowseLevel] = useState(null); // autre niveau consulté
  const [subject, setSubject] = useState('all');
  const [type, setType] = useState('all');
  const [openId, setOpenId] = useState(null);

  const shownLevel = browseLevel || level?.level || null;
  const matieres = useMemo(() => new Map((data?.matieres || []).map((m) => [m.id, m])), [data]);
  const forLevel = useMemo(
    () => (data?.documents || []).filter((d) => d.niveaux.includes(shownLevel)),
    [data, shownLevel]
  );
  const subjects = useMemo(
    () => (data?.matieres || []).filter((m) => forLevel.some((d) => d.matiere === m.id)),
    [data, forLevel]
  );
  const docs = forLevel.filter((d) => (subject === 'all' || d.matiere === subject) && (type === 'all' || d.type === type));
  const openDoc = (data?.documents || []).find((d) => d.id === openId) || null;

  if (!level) {
    return (
      <div className="max-w-xl">
        <p className="type-headline text-ui-label">En quelle classe es-tu ?</p>
        <p className="mb-4 mt-1 type-callout text-ui-label-2">
          La Bibliothèque s’ouvre sur les documents de ton niveau. Tu pourras le changer dans Réglages.
        </p>
        <LevelPicker compact value={null} onChange={setLevel} />
      </div>
    );
  }

  if (!data) {
    return status === 'loading' ? (
      <p className="type-callout text-ui-label-2" role="status">
        Chargement de la Bibliothèque…
      </p>
    ) : (
      <EmptyState
        icon={WifiOff}
        title="Bibliothèque indisponible"
        action={
          <ActionButton icon={RefreshCw} onClick={refresh}>
            Réessayer
          </ActionButton>
        }
      >
        Connecte la tablette à Internet pour charger la Bibliothèque une première fois.
      </EmptyState>
    );
  }

  return (
    <div>
      {status === 'offline' ? (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 type-footnote text-amber-800 dark:text-amber-200">
          <Icon icon={WifiOff} size="menu" />
          Hors ligne : catalogue du {formatRelativeDate(fetchedAt)}. Le téléchargement demande une connexion.
        </p>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Menu>
          <MenuTrigger asChild>
            <button type="button" className={cn(chipClass(false), 'bg-brand-500/15 text-brand-700 dark:text-brand-200')}>
              Niveau : {levelLabel(shownLevel)}
              {!browseLevel && level.series ? ` ${level.series}` : ''}
              <Icon icon={ChevronDown} size="menu" />
            </button>
          </MenuTrigger>
          <MenuContent align="start" className="w-[14rem]">
            <MenuHeader>Voir les documents de</MenuHeader>
            {LEVELS.map((l) => (
              <MenuItem
                key={l.id}
                icon={shownLevel === l.id ? Check : undefined}
                onSelect={() => {
                  setBrowseLevel(l.id === level.level ? null : l.id);
                  setSubject('all');
                }}
              >
                {l.label}
                {l.id === level.level ? ' (mon niveau)' : ''}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger asChild>
            <button type="button" className={chipClass(type !== 'all')}>
              {type === 'all' ? 'Tous les types' : DOC_TYPES.find((t) => t.id === type)?.plural}
              <Icon icon={ChevronDown} size="menu" />
            </button>
          </MenuTrigger>
          <MenuContent align="start" className="w-[14rem]">
            <MenuItem icon={type === 'all' ? Check : undefined} onSelect={() => setType('all')}>
              Tous les types
            </MenuItem>
            <MenuSeparator />
            {DOC_TYPES.map((t) => (
              <MenuItem key={t.id} icon={type === t.id ? Check : TYPE_ICONS[t.id]} onSelect={() => setType(t.id)}>
                {t.plural}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      </div>

      {subjects.length > 1 ? (
        <div role="radiogroup" aria-label="Matière" className="thin-scroll -mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
          {[{ id: 'all', libelle: 'Toutes' }, ...subjects].map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={subject === m.id}
              onClick={() => setSubject(m.id)}
              className={chipClass(subject === m.id)}
            >
              {m.couleur ? <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.couleur }} aria-hidden="true" /> : null}
              {m.libelle}
            </button>
          ))}
        </div>
      ) : (
        <div className="mb-5" />
      )}

      {docs.length === 0 ? (
        <EmptyState icon={LibraryIcon} title="Rien pour l’instant" className="py-10">
          {forLevel.length === 0
            ? `Pas encore de documents pour la ${levelLabel(shownLevel)}. De nouveaux documents arrivent régulièrement.`
            : 'Aucun document ne correspond à ces filtres.'}
        </EmptyState>
      ) : (
        <div
          className={cn(
            'grid',
            isPublicEdition() ? 'grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-5 gap-y-6' : 'grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-4'
          )}
        >
          {docs.map((d) => {
            const Card = isPublicEdition() ? BookCard : DocumentCard;
            return <Card key={d.id} doc={d} matiere={matieres.get(d.matiere)} onOpen={() => setOpenId(d.id)} />;
          })}
        </div>
      )}

      <DocumentSheet
        key={openId || 'none'}
        doc={openDoc}
        matiere={openDoc ? matieres.get(openDoc.matiere) : null}
        open={Boolean(openDoc)}
        onOpenChange={(v) => !v && setOpenId(null)}
      />
    </div>
  );
};

export default BibliothequeView;
