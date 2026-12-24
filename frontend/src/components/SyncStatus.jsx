import React from 'react';
import { useReducedMotion } from 'framer-motion';
import { Cloud, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';
import Icon from './ui/icon';
import { useSync } from '../context/SyncContext';
import { syncLabel } from '../lib/sync/labels';

const ICONS = { ok: Cloud, pending: Cloud, busy: RefreshCw, offline: CloudOff, error: TriangleAlert };

/**
 * État de la synchronisation des cahiers, discret, sous le compte (édition publique).
 * Toute la ligne est un bouton de 44 px : toucher relance la synchronisation, ou connecte Drive.
 */
const SyncStatus = () => {
  const sync = useSync();
  const reduceMotion = useReducedMotion();
  if (!sync.enabled) return null;
  const label = syncLabel(sync);
  return (
    <button
      type="button"
      onClick={sync.connected && !sync.needsReconnect ? sync.syncNow : sync.connect}
      disabled={label.tone === 'busy'}
      aria-live="polite"
      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left outline-none transition-colors duration-100 focus-visible:ring-2 focus-visible:ring-brand-500 active:bg-ui-fill/15 [@media(hover:hover)]:hover:bg-ui-fill/10"
    >
      <Icon
        icon={ICONS[label.tone]}
        size="menu"
        className={cn('mx-2 text-ui-label-2', label.tone === 'error' && 'text-ui-destructive', label.tone === 'busy' && !reduceMotion && 'animate-spin')}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate type-footnote font-medium text-ui-label">{label.title}</span>
        {label.detail ? <span className="block truncate type-caption text-ui-label-2">{label.detail}</span> : null}
      </span>
    </button>
  );
};

export default SyncStatus;
