import React from 'react';
import { useReducedMotion } from 'framer-motion';
import { AudioLines, FileText, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import Icon from '../ui/icon';
import { formatBytes } from '../../lib/senia/attachments';

const RemoveButton = ({ name, onRemove }) => (
  <button
    type="button"
    onClick={onRemove}
    aria-label={`Retirer ${name}`}
    className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center outline-none focus-visible:[&>span]:ring-2 focus-visible:[&>span]:ring-brand-500"
  >
    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ui-label text-ui-surface shadow">
      <Icon icon={X} size="menu" className="h-3.5 w-3.5" />
    </span>
  </button>
);

const Chip = ({ children }) => (
  <div className="relative flex min-h-14 max-w-[15rem] items-start gap-2.5 rounded-2xl bg-ui-fill/10 px-3 py-2">{children}</div>
);

/** Aperçu des pièces jointes avant l'envoi : vignette ou puce, retirable. `pending` : lectures en cours. */
const AttachmentTray = ({ attachments, pending = [], onRemove }) => {
  const reduceMotion = useReducedMotion();
  if (!attachments.length && !pending.length) return null;
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-3 pr-3 pt-3" aria-label="Pièces jointes">
      {attachments.map((a) => (
        <li key={a.id} className="relative">
          {a.preview ? (
            <div className="relative">
              <img
                src={a.preview}
                alt={a.kind === 'page' ? 'Aperçu de ta page' : `Aperçu de ${a.name}`}
                className="h-16 max-w-[8rem] rounded-xl bg-white object-cover shadow-[0_0_0_0.5px_rgb(0_0_0/0.15)]"
              />
              <RemoveButton name={a.name} onRemove={() => onRemove(a.id)} />
            </div>
          ) : (
            <Chip>
              <Icon icon={a.fromAudio ? AudioLines : FileText} size="bar" className="mt-0.5 text-ui-label-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate type-footnote font-semibold">{a.name}</p>
                <p className="line-clamp-2 type-caption text-ui-label-2">{a.text}</p>
                <p className="type-caption text-ui-label-3">
                  {a.truncated ? 'Début seulement (30 000 caractères)' : a.size ? formatBytes(a.size) : ''}
                </p>
              </div>
              <RemoveButton name={a.name} onRemove={() => onRemove(a.id)} />
            </Chip>
          )}
        </li>
      ))}
      {pending.map((p) => (
        <li key={p.id}>
          <Chip>
            <Icon icon={Loader2} size="bar" className={cn('mt-0.5 text-ui-label-2', !reduceMotion && 'animate-spin')} />
            <div className="min-w-0 flex-1">
              <p className="truncate type-footnote font-semibold">{p.name}</p>
              <p className="type-caption text-ui-label-2">{p.step}</p>
            </div>
          </Chip>
        </li>
      ))}
    </ul>
  );
};

export default AttachmentTray;
