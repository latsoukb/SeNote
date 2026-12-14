import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookPlus,
  FileText,
  Image as ImageIcon,
  Inbox,
  MessageSquare,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStudentClass } from '../context/StudentClassContext';
import { COMM_TYPES } from '../lib/classSync';
import { canImportComm } from '../lib/commImport';
import { commAttachmentCount } from '../lib/commAttachments';
import CommImportDialog from './CommImportDialog';
import DeadlineBadge from './DeadlineBadge';
import DeadlineDoneButton from './DeadlineDoneButton';
import ActionButton from './ui/action-button';
import EmptyState from './ui/empty-state';
import Icon from './ui/icon';

const TYPE_META = {
  [COMM_TYPES.MESSAGE]: { label: 'Message', plural: 'Messages', icon: MessageSquare },
  [COMM_TYPES.PDF]: { label: 'PDF', plural: 'PDF', icon: FileText },
  [COMM_TYPES.IMAGE]: { label: 'Image', plural: 'Images', icon: ImageIcon },
};

const FILTERS = ['all', COMM_TYPES.MESSAGE, COMM_TYPES.PDF, COMM_TYPES.IMAGE];

const formatWhen = (ts) =>
  new Date(ts).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Réception (spec section 7) : les communications du professeur. La
 * structure est conservée ; elle suit les règles communes de la refonte.
 * Le grand titre « Réception » est affiché par la bibliothèque.
 */
const StudentInbox = () => {
  const {
    session,
    communications,
    syncing,
    lastSyncAt,
    syncNow,
    markCommunicationSeen,
    isCommUnread,
    isCommunicationDone,
    syncConfigured,
    syncError,
  } = useStudentClass();
  const [filter, setFilter] = useState('all');
  const [importComm, setImportComm] = useState(null);

  const filtered = communications.filter((c) => filter === 'all' || c.type === filter);
  const classCount = session?.classIds?.length || 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div
          role="radiogroup"
          aria-label="Type d’envoi"
          className="flex gap-1 rounded-2xl bg-ui-fill/15 p-1"
        >
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'min-h-10 rounded-xl px-4 type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                filter === f ? 'bg-ui-surface text-ui-label shadow-sm' : 'text-ui-label-2'
              )}
            >
              {f === 'all' ? 'Tout' : TYPE_META[f]?.plural || f}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="type-footnote text-ui-label-2">
            {classCount ? `${classCount} classe${classCount > 1 ? 's' : ''}` : null}
            {classCount && lastSyncAt ? ' · ' : null}
            {lastSyncAt ? `synchro ${formatWhen(lastSyncAt)}` : null}
          </span>
          <ActionButton
            variant="plain"
            icon={RefreshCw}
            onClick={syncNow}
            disabled={syncing || !syncConfigured}
            className={cn('px-3', syncing && '[&_svg]:animate-spin')}
          >
            Actualiser
          </ActionButton>
        </div>
      </div>

      {syncConfigured && syncError ? (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-amber-500/10 px-4 py-3 text-amber-800 dark:text-amber-200">
          <Icon icon={WifiOff} size="bar" className="mt-0.5" />
          <p className="type-callout">
            Connexion au serveur difficile : nouvel essai automatique. <span className="text-ui-label-2">({syncError})</span>
          </p>
        </div>
      ) : null}

      {!syncConfigured ? (
        <EmptyState icon={WifiOff} title="Réception indisponible">
          Le serveur de synchronisation n’est pas configuré sur cette installation.
        </EmptyState>
      ) : filtered.length === 0 ? (
        <EmptyState icon={Inbox} title={filter === 'all' ? 'Aucun envoi pour l’instant' : 'Aucun envoi de ce type'}>
          Les messages, PDF et images de ton professeur arrivent ici.
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {filtered.map((comm) => {
            const meta = TYPE_META[comm.type] || TYPE_META[COMM_TYPES.MESSAGE];
            const unread = isCommUnread(comm.id);
            const importable = canImportComm(comm);
            const fileCount = commAttachmentCount(comm);
            const done = isCommunicationDone(comm.id);

            return (
              <li
                key={comm.id}
                className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]"
              >
                <Link
                  to={`/view/${comm.id}`}
                  onClick={() => markCommunicationSeen(comm)}
                  className="flex items-start gap-3 p-4 outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
                >
                  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ui-fill/15 text-ui-label-2">
                    <Icon icon={meta.icon} size="bar" />
                    {unread ? (
                      <span
                        className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-ui-destructive ring-2 ring-[hsl(var(--ui-surface))]"
                        aria-label="Non lu"
                      />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={cn('truncate type-body text-ui-label', unread && 'font-semibold')}>
                        {comm.title || meta.label}
                      </span>
                      {fileCount > 1 ? (
                        <span className="rounded-full bg-ui-fill/15 px-2 type-caption leading-6 text-ui-label-2">
                          {fileCount} fichiers
                        </span>
                      ) : null}
                      <DeadlineBadge deadlineAt={comm.deadlineAt} done={done} />
                    </span>
                    <span className="block type-footnote text-ui-label-2">
                      {comm.teacherName} · {formatWhen(comm.createdAt)}
                    </span>
                    {comm.body ? (
                      <span className="mt-1 line-clamp-2 block type-callout text-ui-label-2">{comm.body}</span>
                    ) : null}
                  </span>
                </Link>
                {comm.deadlineAt || importable ? (
                  <div className="flex flex-wrap justify-end gap-2 border-t border-ui-separator/60 px-3 py-2">
                    {importable ? (
                      <ActionButton variant="plain" icon={BookPlus} onClick={() => setImportComm(comm)}>
                        Importer dans un cahier
                      </ActionButton>
                    ) : null}
                    {comm.deadlineAt ? <DeadlineDoneButton commId={comm.id} /> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <CommImportDialog
        comm={importComm}
        open={Boolean(importComm)}
        onOpenChange={(open) => !open && setImportComm(null)}
      />
    </div>
  );
};

export default StudentInbox;
