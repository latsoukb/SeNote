import React from 'react';
import { Clock, RefreshCw, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import Logo from './Logo';
import ActionButton from './ui/action-button';
import Icon from './ui/icon';
import { useStudentClass } from '../context/StudentClassContext';

/**
 * Attente d'inscription : l'élève montre son code de tablette au professeur.
 * C'est l'un des rares endroits où le code apparaît (avec le bloc élève de la
 * bibliothèque et Réglages › À propos), parce que c'est sa raison d'être.
 */
const StudentWaiting = () => {
  const { session, deviceCode, syncing, syncNow, syncError, lastSyncAt } = useStudentClass();

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center text-ui-label">
      <Logo size="lg" className="mb-6" />
      <Icon icon={Clock} size="empty" className="mb-4 text-ui-label-3" />
      <h2 className="type-title">Demande envoyée</h2>
      <p className="mb-6 mt-2 max-w-sm type-callout text-ui-label-2">
        {session?.displayName ? `Bonjour ${session.displayName}. ` : ''}Montre ce code à ton professeur pour qu’il t’inscrive dans sa classe.
      </p>
      <div className="mb-6 rounded-3xl bg-ui-surface px-10 py-5 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
        <p className="type-footnote text-ui-label-2">Code de cette tablette</p>
        <p className="my-1 font-mono text-4xl font-semibold tracking-[0.2em] text-ui-label">{deviceCode}</p>
        <p className="type-caption text-ui-label-3">Valable uniquement sur cette tablette</p>
      </div>
      {syncError ? (
        <p className="mb-4 flex max-w-sm items-start gap-2 rounded-2xl bg-amber-500/10 px-4 py-3 text-left type-footnote text-amber-800 dark:text-amber-200">
          <Icon icon={WifiOff} size="menu" className="mt-0.5" />
          Connexion au serveur impossible ({syncError}). Vérifie la 4G ou le partage de connexion, puis réessaie.
        </p>
      ) : null}
      {lastSyncAt && !syncError ? (
        <p className="mb-3 type-footnote text-ui-label-2">
          Dernière vérification à{' '}
          {new Date(lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </p>
      ) : null}
      <ActionButton
        variant="secondary"
        icon={RefreshCw}
        onClick={syncNow}
        disabled={syncing}
        className={cn(syncing && '[&_svg]:animate-spin')}
      >
        Vérifier à nouveau
      </ActionButton>
      <p className="mt-6 max-w-xs type-footnote text-ui-label-3">
        Le professeur doit inscrire ce code exact, celui de la tablette affichée ici.
      </p>
    </div>
  );
};

export default StudentWaiting;
