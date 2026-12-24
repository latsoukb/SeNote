import React from 'react';
import { cn } from '@/lib/utils';
import { quotaInfo } from '../../lib/drive/quota';
import { useSync } from '../../context/SyncContext';

const WARNING = { high: 'Presque plein', full: 'Plein : la sauvegarde va s’arrêter' };

/** Espace du compte Google, sous le profil. L'alerte est écrite, pas seulement colorée. */
const DriveStorageBar = ({ className }) => {
  const { quota } = useSync();
  if (!quota) return null;
  const { ratio, level, label } = quotaInfo(quota);
  return (
    <div className={cn('px-3 py-1.5', className)}>
      {quota.limit ? (
        <div
          role="meter"
          aria-label="Stockage Google utilisé"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuetext={label}
          className="h-1.5 overflow-hidden rounded-full bg-ui-fill/20"
        >
          <div
            className={cn(
              'h-full w-full origin-left rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none',
              level === 'ok' ? 'bg-brand-500' : level === 'high' ? 'bg-amber-500' : 'bg-ui-destructive'
            )}
            style={{ transform: `scaleX(${Math.max(ratio, 0.02)})` }}
          />
        </div>
      ) : null}
      <p className="mt-1 type-caption tabular-nums text-ui-label-2">
        Google : {label}
        {WARNING[level] ? (
          <span className={cn('block font-semibold', level === 'full' ? 'text-ui-destructive' : 'text-ui-label')}>{WARNING[level]}</span>
        ) : null}
      </p>
    </div>
  );
};

export default DriveStorageBar;
