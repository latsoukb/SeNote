import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookPlus, Check, FolderInput } from 'lucide-react';
import { cn } from '@/lib/utils';
import BottomSheet from './ui/bottom-sheet';
import ActionButton from './ui/action-button';
import Icon from './ui/icon';
import { NotebookCover, coverColor } from './library/Covers';
import { useNotes } from '../context/NotesContext';
import { getNotebookSections } from '../lib/notebookSections';
import { fetchCommunicationDetail } from '../lib/classSync';
import { getCommBackgrounds } from '../lib/commImport';
import { SOURCE_DROPPED_MESSAGE } from '../lib/pdfImport';
import { commNeedsDetailFetch } from '../lib/commAttachments';
import { toast } from 'sonner';
import { userMessage } from '../lib/userMessage';

/**
 * Importer une communication (PDF, images) dans un nouveau cahier ou à la
 * suite d'un cahier existant. Feuille qui monte du bas (règles de la refonte).
 */
const CommImportDialog = ({ comm, open, onOpenChange }) => {
  const navigate = useNavigate();
  const { notebooks, importPdfNotebook, appendPdfPagesToNotebook } = useNotes();
  const [mode, setMode] = useState('new');
  const [notebookId, setNotebookId] = useState('');
  const [loading, setLoading] = useState(false);

  const runImport = async () => {
    if (!comm) return;
    setLoading(true);
    const toastId = toast.loading('Import en cours…');
    try {
      let source = comm;
      if (commNeedsDetailFetch(source)) {
        source = await fetchCommunicationDetail(source.classId, source.id);
      }
      const backgrounds = await getCommBackgrounds(source);
      if (backgrounds?.sourceDropped) toast.warning(SOURCE_DROPPED_MESSAGE);
      if (!backgrounds?.length) {
        throw new Error('Document non importable');
      }
      const title = comm.title || 'Document';

      if (mode === 'new') {
        const nb = importPdfNotebook(title, backgrounds, 'cover-paper');
        if (!nb) return;
        toast.success('Cahier créé', { id: toastId, description: title });
        onOpenChange(false);
        navigate(`/notebook/${nb.id}`);
      } else {
        if (!notebookId) throw new Error('Choisissez un cahier');
        const nb = notebooks.find((n) => n.id === notebookId);
        const sectionId = getNotebookSections(nb)[0]?.id;
        if (!sectionId) throw new Error('Cahier invalide');
        appendPdfPagesToNotebook(notebookId, sectionId, backgrounds);
        toast.success('Pages ajoutées', {
          id: toastId,
          description: `${backgrounds.length} page${backgrounds.length > 1 ? 's' : ''}`,
        });
        onOpenChange(false);
        navigate(`/notebook/${notebookId}`);
      }
    } catch (err) {
      toast.error(userMessage(err, 'Import impossible'), { id: toastId });
    } finally {
      setLoading(false);
    }
  };

  if (!comm) return null;

  const sorted = [...notebooks].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const canImport = !loading && (mode === 'new' || (notebookId && notebooks.length > 0));

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Importer dans un cahier"
      description={comm.title}
      footer={
        <>
          <ActionButton onClick={() => onOpenChange(false)} disabled={loading}>
            Annuler
          </ActionButton>
          <ActionButton variant="primary" onClick={runImport} disabled={!canImport}>
            {loading ? 'Import…' : 'Importer'}
          </ActionButton>
        </>
      }
    >
      <div role="radiogroup" aria-label="Destination" className="mb-5 grid grid-cols-2 gap-1 rounded-2xl bg-ui-fill/15 p-1">
        {[
          { id: 'new', label: 'Nouveau cahier', icon: BookPlus },
          { id: 'append', label: 'Cahier existant', icon: FolderInput },
        ].map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={mode === o.id}
            onClick={() => setMode(o.id)}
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
          Un cahier « {comm.title || 'Document'} » est créé avec les pages de l’envoi, prêtes à être annotées.
        </p>
      ) : sorted.length === 0 ? (
        <p className="type-callout text-ui-label-2">Aucun cahier pour l’instant : choisis « Nouveau cahier ».</p>
      ) : (
        <ul role="radiogroup" aria-label="Cahier" className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
          {sorted.map((nb) => (
            <li key={nb.id} className="border-b border-ui-separator/60 last:border-b-0">
              <button
                type="button"
                role="radio"
                aria-checked={notebookId === nb.id}
                onClick={() => setNotebookId(nb.id)}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <span className="w-7 shrink-0">
                  <NotebookCover color={coverColor(nb.cover)} />
                </span>
                <span className="min-w-0 flex-1 truncate type-body text-ui-label">{nb.title}</span>
                {notebookId === nb.id ? (
                  <Icon icon={Check} size="bar" className="text-brand-600 dark:text-brand-400" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </BottomSheet>
  );
};

export default CommImportDialog;
