import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  BookPlus,
  Check,
  ChevronDown,
  Columns2,
  Download,
  FolderInput,
  RefreshCw,
  Search,
  Timer,
  Flag,
  Upload,
  WifiOff,
} from 'lucide-react';
import { LibraryIcon } from '../ui/app-icons';
import { cn } from '@/lib/utils';
import { useNotes } from '../../context/NotesContext';
import { useEntitlement } from '../../context/EntitlementContext';
import { useOpenNotebooks } from '../../context/OpenNotebooksContext';
import { useSplit } from '../../context/SplitContext';
import { loadReferenceDoc } from '../../lib/split/referenceDocs';
import { levelInfo } from '../../lib/senia/storage';
import { coverForColor, folderForSubject, formatSize, licenceLabel, useCatalogue } from '../../lib/bibliotheque/catalogue';
import { classeLabel, countByRank, filterDocs, genreLabel, groupDocs, optionsFor, rangLabel, RANGS, rankOf, settle } from '../../lib/bibliotheque/rangement';
import { removeFile, saveToDevice, storedIds } from '../../lib/bibliotheque/files';
import { report, useShared, withdraw } from '../../lib/bibliotheque/shared';
import PublishSheet from './PublishSheet';
import DocumentRow from './DocumentRow';
import DocumentPreview from './DocumentPreview';
import PdfViewer from './PdfViewer';
import SourceLink from './SourceLink';
import { downloadDocumentPages, originOf } from '../../lib/bibliotheque/download';
import { SOURCE_DROPPED_MESSAGE } from '../../lib/pdfImport';
import { flattenPages, getNotebookSections } from '../../lib/notebookSections';
import { formatRelativeDate } from '../library/LibraryCards';
import { coverColor, NotebookCover } from '../library/Covers';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import EmptyState from '../ui/empty-state';
import Icon from '../ui/icon';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { userMessage } from '../../lib/userMessage';

const chipClass = (selected) =>
  cn(
    'flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
    selected ? 'bg-ui-label text-ui-canvas' : 'bg-ui-fill/15 text-ui-label active:bg-ui-fill/30'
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
        <div role="radiogroup" aria-label="Page précédente" className="scroll-row mb-3 flex gap-2 overflow-x-auto pb-1">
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
/** Document publié par un utilisateur : signaler, ou retirer le sien. */
const Moderation = ({ doc, onChanged }) => {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const run = async (action, done) => {
    try {
      await action();
      toast.success(done);
      setAsking(false);
      onChanged();
    } catch (e) {
      toast.error(userMessage(e));
    }
  };
  if (doc.mine) {
    return (
      <div className="mb-4">
        <ActionButton onClick={() => run(() => withdraw(doc.submissionId), 'Document retiré de la Bibliothèque')}>Retirer ma publication</ActionButton>
      </div>
    );
  }
  return asking ? (
    <form
      className="mb-4 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => report(doc.submissionId, reason.trim()), 'Signalement envoyé');
      }}
    >
      <input
        autoFocus
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={500}
        aria-label="Raison du signalement"
        placeholder="Qu’est-ce qui ne va pas ?"
        className="h-11 min-w-0 flex-1 rounded-xl bg-ui-fill/15 px-3 type-body outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      />
      <ActionButton type="submit" variant="primary" disabled={!reason.trim()}>Envoyer</ActionButton>
    </form>
  ) : (
    <div className="mb-4">
      <ActionButton variant="plain" icon={Flag} onClick={() => setAsking(true)}>Signaler</ActionButton>
    </div>
  );
};

const DocumentSheet = ({ doc, matiere, open, onOpenChange, kept, onKept, onRead, answerKey, onOpenDoc, onChanged }) => {
  const navigate = useNavigate();
  const { notebooks, folders, importPdfNotebook, updateNotebookMeta, insertPdfSection, canCreateNotebook, isNotebookLocked } = useNotes();
  const { openPremium } = useEntitlement();
  const { updateNotebookSession, openIds } = useOpenNotebooks();
  const { openReference } = useSplit();
  const [mode, setMode] = useState('new');
  // Pour le document flottant : le cahier ouvert en dernier, sinon le plus récent.
  const [notebookId, setNotebookId] = useState(null);
  const [step, setStep] = useState(null); // { phase, progress } pendant le téléchargement
  const [where, setWhere] = useState('end'); // start | end | after : place dans un cahier existant
  const [afterPageId, setAfterPageId] = useState(null);
  // Un seul téléchargement à la fois : deux appuis rapprochés ne doivent pas créer deux cahiers.
  const runningRef = useRef(false);
  const [saving, setSaving] = useState(false);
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
  // Ajouter des pages : jamais dans un cahier verrouillé (lecture seule). Le document flottant : permis.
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
      ? 'Ouvrir en document flottant'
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
        toast.success('Document ouvert sur le cahier', { description: `« ${doc.titre} » · ${target.title}` });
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
      description={`${genreLabel(doc.genre)} · ${matiere?.libelle || ''}`}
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
            <ActionButton onClick={() => onOpenChange(false)}>Fermer</ActionButton>
            <ActionButton variant="primary" onClick={run} disabled={!canDownload}>
              {actionLabel}
            </ActionButton>
          </>
        )
      }
    >
      <DocumentPreview doc={doc} />
      {doc.description ? <p className="mb-4 type-body text-ui-label">{doc.description}</p> : null}
      <div className="mb-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" onClick={onRead}>Ouvrir</ActionButton>
        <ActionButton
          icon={Download}
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              const where = await saveToDevice(doc);
              onKept();
              toast.success('Document téléchargé', { description: `Copie dans ${where}` });
            } catch (e) {
              toast.error('Téléchargement impossible', { description: userMessage(e) });
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? 'Téléchargement…' : 'Télécharger'}
        </ActionButton>
        {doc.genre === 'sujet' && !doc.submissionId ? (
          <ActionButton icon={Timer} onClick={() => navigate(`/?view=examens&sujet=${encodeURIComponent(doc.id)}`)}>Passer en examen</ActionButton>
        ) : null}
        {answerKey ? <ActionButton onClick={() => onOpenDoc(answerKey.id)}>Voir le corrigé</ActionButton> : null}
      </div>
      {doc.submissionId ? <Moderation doc={doc} onChanged={onChanged} /> : null}
      {kept ? (
        <p className="mb-4 flex items-center justify-between gap-2 type-footnote text-ui-label-2">
          Disponible hors ligne sur cet appareil.
          <ActionButton
            variant="plain"
            onClick={async () => {
              await removeFile(doc.id);
              onKept();
            }}
          >
            Retirer de l’appareil
          </ActionButton>
        </p>
      ) : null}
      <dl className="mb-6 rounded-2xl bg-ui-surface px-4 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
        <InfoRow label="Niveau">{rangLabel(rankOf(doc))}{doc.niveaux?.length ? ` (${doc.niveaux.map((n) => levelInfo(n)?.label || n).join(', ')})` : ''}{doc.serie ? ` · série ${doc.serie}` : ''}</InfoRow>
        <InfoRow label="Matière">{matiere?.libelle}</InfoRow>
        <InfoRow label="Année">{doc.annee || 'Non précisée'}</InfoRow>
        <InfoRow label="Nature">{genreLabel(doc.genre)}</InfoRow>
        <InfoRow label="Fichier">{doc.pages ? `${doc.pages} page${doc.pages > 1 ? 's' : ''} · ` : ''}{formatSize(doc.taille)}</InfoRow>
        <InfoRow label="Source">
          {doc.source}
          <SourceLink doc={doc} className="flex type-footnote" />
        </InfoRow>
        <InfoRow label="Licence">{licenceLabel(doc.licence)}</InfoRow>
      </dl>

      <p className="mb-2 type-footnote font-semibold text-ui-label-2">Où le mettre ?</p>
      <div role="radiogroup" aria-label="Destination" className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-ui-fill/15 p-1">
        {[
          { id: 'new', label: 'Nouveau cahier', icon: BookPlus },
          { id: 'append', label: 'Cahier existant', icon: FolderInput },
          { id: 'split', label: 'Flottant', icon: Columns2 },
        ].map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mode === o.id}
            disabled={busy}
            onClick={() => {
              setMode(o.id);
              // Pour le document flottant, on propose d'abord le cahier ouvert en dernier.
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
              ? 'Le document flotte sur le cahier choisi, en lecture seule : il n’est pas ajouté au cahier.'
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

const PAGE = 60;

/** Une matière repliée : un appui montre ses documents, année par année. */
const Section = ({ group, open, onToggle, rows }) => (
  <section className="mb-2 overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
    <h3>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
      >
        <span className="min-w-0 flex-1 type-headline">{group.titre}</span>
        <span className="type-footnote tabular-nums text-ui-label-2">{group.count}</span>
        <Icon icon={ChevronDown} size="menu" className={cn('text-ui-label-2 transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
    </h3>
    {open
      ? group.years.map((y) => (
          <div key={y.annee}>
            <h4 className="border-t border-ui-separator/60 bg-ui-fill/10 px-4 py-1.5 type-caption font-semibold text-ui-label-2">
              {y.annee || 'Année non précisée'}
            </h4>
            <ul>{y.docs.map(rows)}</ul>
          </div>
        ))
      : null}
  </section>
);

/** Un filtre en pastille : « Toutes … » ou la valeur choisie. */
const FilterMenu = ({ label, allLabel, value, options, onChange, text = String }) => (
  <Menu>
    <MenuTrigger asChild>
      <button type="button" aria-label={`${label} : ${value === 'all' ? allLabel : text(value)}`} className={chipClass(value !== 'all')}>
        {value === 'all' ? allLabel : text(value)}
        <Icon icon={ChevronDown} size="menu" />
      </button>
    </MenuTrigger>
    <MenuContent align="start" className="max-h-[60dvh] w-[18rem] overflow-y-auto">
      {['all', ...options].map((o) => (
        <MenuItem key={o} icon={value === o ? Check : undefined} onSelect={() => onChange(o)}>
          {o === 'all' ? allLabel : text(o)}
        </MenuItem>
      ))}
    </MenuContent>
  </Menu>
);

const NO_FILTER = { matiere: 'all', classe: 'all', filiere: 'all', annee: 'all', genre: 'all', serie: 'all' };

/** Bibliothèque : par niveau, puis matière, puis année ; recherche par mots et filtres. */
const BibliothequeView = () => {
  const { status, data, fetchedAt, refresh } = useCatalogue();
  const shared = useShared();
  const [publishing, setPublishing] = useState(false);
  const [rang, setRang] = useState('all');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // « Choisir une épreuve » depuis les examens : seuls les sujets, et un appui ouvre l'examen.
  const forExam = params.get('epreuves') === '1';
  const [filters, setFilters] = useState(NO_FILTER);
  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [opened, setOpened] = useState(() => new Set());
  const [openId, setOpenId] = useState(null);
  const [reading, setReading] = useState(null);
  const [kept, setKept] = useState(() => new Set());
  const [onlyKept, setOnlyKept] = useState(false);
  const refreshKept = useCallback(() => storedIds().then(setKept), []);
  useEffect(() => {
    refreshKept();
  }, [refreshKept]);
  useEffect(() => setShown(PAGE), [q, rang, filters, onlyKept]);
  const closeReader = useCallback(() => setReading(null), []);

  const names = useMemo(() => Object.fromEntries((data?.matieres || []).map((m) => [m.id, m.libelle])), [data]);
  const everything = useMemo(
    () => [...(data?.documents || []), ...shared.docs.filter((d) => names[d.matiere])],
    [data, shared.docs, names]
  );
  const byId = useMemo(() => new Map(everything.map((d) => [d.id, d])), [everything]);
  const all = useMemo(() => {
    let docs = everything;
    if (forExam) docs = docs.filter((d) => d.genre === 'sujet' && !d.submissionId);
    return onlyKept ? docs.filter((d) => kept.has(d.id)) : docs;
  }, [everything, forExam, kept, onlyKept]);
  const selection = useMemo(() => ({ q, rang, ...filters }), [q, rang, filters]);
  // Une recherche qui contredit les filtres les lâche, plutôt que de montrer une liste vide.
  const effective = useMemo(() => settle(all, names, selection), [all, names, selection]);
  useEffect(() => {
    if (effective === selection) return;
    const { q: _, rang: nextRank, ...nextFilters } = effective;
    setRang(nextRank);
    setFilters(nextFilters);
  }, [effective, selection]);
  const options = useMemo(() => optionsFor(all, names, effective), [all, names, effective]);
  const docs = useMemo(() => filterDocs(all, names, effective), [all, names, effective]);
  // Compteurs : ce que chaque niveau montrerait avec la recherche et les filtres communs à tous.
  const counts = useMemo(
    () => countByRank(filterDocs(all, names, { q, annee: effective.annee, genre: effective.genre })),
    [all, names, q, effective.annee, effective.genre]
  );
  const filtered = Boolean(q.trim()) || rang !== 'all' || onlyKept || Object.values(filters).some((v) => v !== 'all');
  const groups = useMemo(
    () => (q.trim() ? [] : groupDocs(docs, names, effective.rang === 'all', effective.rang)),
    [docs, names, q, effective.rang]
  );
  const choose = (id) => (forExam ? navigate(`/?view=examens&sujet=${encodeURIComponent(id)}`) : setOpenId(id));
  const openDoc = byId.get(openId) || null;
  const matiereOf = (d) => (data?.matieres || []).find((m) => m.id === d.matiere);
  const row = (d) => <DocumentRow key={d.id} doc={d} matiere={names[d.matiere]} kept={kept.has(d.id)} onOpen={() => choose(d.id)} />;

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

  // Matière et série n'ont de sens que dans un niveau : elles repartent à zéro quand il change.
  const pick = (next) => {
    setRang(next);
    setFilters((f) => ({ ...f, matiere: 'all', classe: 'all', filiere: 'all', serie: 'all' }));
  };
  const reset = () => {
    setRang('all');
    setFilters(NO_FILTER);
    setQ('');
    setOnlyKept(false);
  };

  return (
    <div className="max-w-3xl">
      {status === 'offline' ? (
        <p className="mb-3 flex items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 type-footnote text-amber-800 dark:text-amber-200">
          <Icon icon={WifiOff} size="menu" />
          Hors ligne : catalogue du {formatRelativeDate(fetchedAt)}. Les documents déjà ouverts restent disponibles.
        </p>
      ) : null}

      {forExam ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 type-headline">Choisis ton épreuve</p>
          <ActionButton onClick={() => navigate('/?view=examens')}>Retour aux examens</ActionButton>
        </div>
      ) : null}

      <label className="mb-3 flex min-h-11 items-center gap-2 rounded-full bg-ui-fill/15 px-4 focus-within:ring-2 focus-within:ring-brand-500">
        <Icon icon={Search} size="menu" className="text-ui-label-2" />
        <span className="sr-only">Chercher un document</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher : maths S2 2026, corrigé philo…"
          className="min-w-0 flex-1 bg-transparent type-body outline-none placeholder:text-ui-label-2"
        />
      </label>

      <div role="radiogroup" aria-label="Niveau" className="scroll-row -mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1">
        {[{ id: 'all', label: 'Tous' }, ...RANGS.filter((r) => counts[r.id])].map((r) => (
          <button key={r.id} type="button" role="radio" aria-checked={rang === r.id} onClick={() => pick(r.id)} className={chipClass(rang === r.id)}>
            {r.label}
            <span className="type-caption tabular-nums opacity-70">{counts[r.id] || 0}</span>
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[
          { key: 'classe', label: 'Classe', allLabel: 'Toutes les classes', text: classeLabel },
          { key: 'filiere', label: 'Filière', allLabel: 'Toutes les filières' },
          { key: 'matiere', label: 'Matière', allLabel: 'Toutes les matières', text: (id) => names[id] },
          { key: 'annee', label: 'Année', allLabel: 'Toutes les années' },
          { key: 'genre', label: 'Type', allLabel: 'Tous les types', text: genreLabel },
          { key: 'serie', label: 'Série', allLabel: 'Toutes les séries', text: (v) => `Série ${v}` },
        ]
          // La filière n'a de sens qu'à l'université, la série au lycée ; un filtre à choix unique n'apporte rien.
          .filter((m) => m.key !== 'filiere' || rang === 'universite')
          .filter((m) => m.key !== 'serie' || rang === 'lycee' || rang === 'bac')
          .filter((m) => filters[m.key] !== 'all' || options[m.key].length > 1)
          .map(({ key, ...m }) => (
            <FilterMenu key={key} {...m} value={filters[key]} options={options[key]} onChange={setFilter(key)} />
          ))}
        {kept.size || onlyKept ? (
          <button type="button" aria-pressed={onlyKept} onClick={() => setOnlyKept((v) => !v)} className={chipClass(onlyKept)}>
            Hors ligne
          </button>
        ) : null}
        {filtered ? (
          <button type="button" onClick={reset} className="h-11 shrink-0 rounded-full px-3 type-footnote font-semibold text-brand-700 outline-none active:bg-ui-fill/15 focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-brand-300">
            Réinitialiser les filtres
          </button>
        ) : null}
        <span className="ml-auto type-footnote tabular-nums text-ui-label-2" role="status">
          {docs.length} document{docs.length > 1 ? 's' : ''}
        </span>
      </div>

      {shared.available && !forExam ? (
        <div className="mb-4">
          <ActionButton icon={Upload} onClick={() => setPublishing(true)}>Proposer un document</ActionButton>
          {shared.mine.length ? (
            <p className="mt-2 type-footnote text-ui-label-2">
              {shared.mine.map((d) => `« ${d.titre} » : ${d.status === 'rejected' ? 'refusé' : 'en cours de vérification'}`).join(' · ')}
            </p>
          ) : null}
        </div>
      ) : null}

      {docs.length === 0 ? (
        <EmptyState icon={LibraryIcon} title="Rien à afficher" className="py-10">
          {onlyKept && !kept.size ? 'Ouvre un document : il restera disponible sans Internet.' : 'Aucun document ne correspond à cette recherche.'}
        </EmptyState>
      ) : q.trim() ? (
        <>
          <ul aria-label="Résultats" className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
            {docs.slice(0, shown).map(row)}
          </ul>
          {docs.length > shown ? (
            <ActionButton className="mt-3" onClick={() => setShown((n) => n + PAGE)}>
              Afficher plus ({docs.length - shown})
            </ActionButton>
          ) : null}
        </>
      ) : (
        groups.map((g) => (
          <Section
            key={g.key}
            group={g}
            rows={row}
            open={opened.has(g.key) || groups.length === 1}
            onToggle={() =>
              setOpened((set) => {
                const next = new Set(set);
                if (!next.delete(g.key)) next.add(g.key);
                return next;
              })
            }
          />
        ))
      )}

      <DocumentSheet
        key={openId || 'none'}
        doc={openDoc}
        matiere={openDoc ? matiereOf(openDoc) : null}
        open={Boolean(openDoc) && !reading}
        kept={openDoc ? kept.has(openDoc.id) : false}
        onKept={refreshKept}
        onRead={() => setReading(openDoc)}
        answerKey={openDoc?.corrige ? byId.get(openDoc.corrige) : null}
        onOpenDoc={setOpenId}
        onChanged={() => {
          setOpenId(null);
          shared.refresh();
        }}
        onOpenChange={(v) => !v && !reading && setOpenId(null)}
      />
      {publishing ? <PublishSheet open onOpenChange={setPublishing} matieres={data.matieres} onSent={shared.refresh} /> : null}
      {reading ? <PdfViewer doc={reading} onClose={closeReader} onKept={refreshKept} /> : null}
    </div>
  );
};

export default BibliothequeView;
