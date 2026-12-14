import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Download, BookPlus, Loader2, FileText, Image as ImageIcon, SearchX } from 'lucide-react';
import IconButton from '../components/ui/icon-button';
import ActionButton from '../components/ui/action-button';
import EmptyState from '../components/ui/empty-state';
import Icon from '../components/ui/icon';
import { useStudentClass } from '../context/StudentClassContext';
import { COMM_TYPES, fetchCommunicationDetail } from '../lib/classSync';
import { canImportComm } from '../lib/commImport';
import { commNeedsDetailFetch, getCommAttachments } from '../lib/commAttachments';
import CommImportDialog from '../components/CommImportDialog';
import DeadlineBadge from '../components/DeadlineBadge';
import DeadlineDoneButton from '../components/DeadlineDoneButton';

const isPdfAttachment = (att) =>
  att.type === COMM_TYPES.PDF || att.mimeType === 'application/pdf';

const isImageAttachment = (att) =>
  att.type === COMM_TYPES.IMAGE || att.mimeType?.startsWith('image/');

const CommViewer = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    getCommunicationById,
    upsertCommunication,
    markCommunicationSeen,
    isCommunicationDone,
  } = useStudentClass();
  const summary = getCommunicationById(id);
  const [comm, setComm] = useState(summary || null);
  const [loading, setLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    if (!summary) {
      setComm(null);
      return;
    }
    if (!commNeedsDetailFetch(summary)) {
      setComm(summary);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetchCommunicationDetail(summary.classId, summary.id)
      .then((full) => {
        if (cancelled) return;
        upsertCommunication(full);
        setComm(full);
      })
      .catch(() => {
        if (!cancelled) setComm(summary);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [summary, upsertCommunication]);

  useEffect(() => {
    if (comm) markCommunicationSeen(comm);
  }, [comm, markCommunicationSeen]);

  if (!summary && !comm) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-ui-canvas text-ui-label">
        <EmptyState
          icon={SearchX}
          title="Envoi introuvable"
          action={<ActionButton variant="primary" onClick={() => navigate('/?view=reception')}>Revenir à la Réception</ActionButton>}
        >
          Il a peut-être été retiré par le professeur.
        </EmptyState>
      </div>
    );
  }

  const view = comm || summary;
  const attachments = getCommAttachments(view);
  const downloadable = attachments.filter((a) => a.dataUrl);
  const needsDetail = commNeedsDetailFetch(view);

  const downloadFile = (att) => {
    if (!att.dataUrl) return;
    const a = document.createElement('a');
    a.href = att.dataUrl;
    a.download = att.fileName || 'fichier';
    a.click();
  };

  const downloadAll = () => downloadable.forEach(downloadFile);

  return (
    <div className="min-h-dvh flex flex-col bg-ui-canvas text-ui-label">
      <header className="material-bar sticky top-0 z-10 flex h-14 items-center gap-1 px-1.5 shadow-[0_0.5px_0_hsl(var(--ui-separator))]">
        <IconButton icon={ChevronLeft} label="Revenir à la Réception" onClick={() => navigate('/?view=reception')} />
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate type-headline">{view.title}</p>
          <p className="truncate type-caption text-ui-label-2">
            {view.teacherName}
            {attachments.length > 1 && ` · ${attachments.length} fichiers`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {canImportComm(view) && (
            <ActionButton
              variant="primary"
              icon={BookPlus}
              onClick={() => setImportOpen(true)}
              disabled={loading || needsDetail}
            >
              Importer
            </ActionButton>
          )}
          {downloadable.length === 1 && (
            <IconButton icon={Download} label="Télécharger" onClick={() => downloadFile(downloadable[0])} />
          )}
          {downloadable.length > 1 && (
            <ActionButton variant="plain" icon={Download} onClick={downloadAll}>
              Tout télécharger
            </ActionButton>
          )}
        </div>
      </header>

      {view.deadlineAt && (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 pt-4 sm:flex-row sm:items-center sm:px-8">
          <div className="min-w-0 flex-1">
            <DeadlineBadge
              deadlineAt={view.deadlineAt}
              done={isCommunicationDone(view.id)}
              variant="banner"
            />
          </div>
          <DeadlineDoneButton commId={view.id} className="self-end sm:self-auto" />
        </div>
      )}

      <main className="flex-1 p-4 sm:p-8 max-w-3xl mx-auto w-full">
        {loading && (
          <div className="mb-4 flex items-center gap-2 type-callout text-ui-label-2">
            <Icon icon={Loader2} size="menu" className="animate-spin" />
            Chargement du contenu…
          </div>
        )}
        {view.body && (
          <p className="mb-6 whitespace-pre-wrap type-body leading-relaxed">{view.body}</p>
        )}

        {attachments.length > 1 && (
          <ul className="mb-6 flex flex-wrap gap-2">
            {attachments.map((att, idx) => (
              <li key={`${att.fileName}-${idx}`}>
                <ActionButton
                  variant="secondary"
                  icon={isPdfAttachment(att) ? FileText : ImageIcon}
                  className="max-w-full"
                  disabled={!att.dataUrl}
                  onClick={() => downloadFile(att)}
                >
                  <span className="truncate">{att.fileName || `Fichier ${idx + 1}`}</span>
                </ActionButton>
              </li>
            ))}
          </ul>
        )}

        {attachments.map((att, idx) => {
          if (!att.dataUrl) return null;
          if (isImageAttachment(att)) {
            return (
              <figure key={`${att.fileName}-${idx}`} className="mb-6">
                {attachments.length > 1 && (
                  <figcaption className="mb-2 type-footnote text-ui-label-2">{att.fileName}</figcaption>
                )}
                <img
                  src={att.dataUrl}
                  alt={att.fileName || view.title}
                  className="max-w-full rounded-xl shadow-[0_0_0_0.5px_hsl(var(--ui-separator)),0_8px_20px_-10px_rgb(0_0_0/0.35)]"
                />
              </figure>
            );
          }
          if (isPdfAttachment(att)) {
            return (
              <figure key={`${att.fileName}-${idx}`} className="mb-6">
                {attachments.length > 1 && (
                  <figcaption className="mb-2 type-footnote text-ui-label-2">{att.fileName}</figcaption>
                )}
                <iframe
                  title={att.fileName || view.title}
                  src={att.dataUrl}
                  className="h-[70vh] w-full rounded-xl bg-white shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]"
                />
              </figure>
            );
          }
          return null;
        })}

        {view.type === COMM_TYPES.MESSAGE && !view.body && attachments.length === 0 && (
          <p className="type-callout italic text-ui-label-2">Message sans texte.</p>
        )}
      </main>

      <CommImportDialog comm={view} open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
};

export default CommViewer;
