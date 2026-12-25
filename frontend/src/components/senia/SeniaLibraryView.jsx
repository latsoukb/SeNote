import React, { useState } from 'react';
import { ChevronLeft, Plus, Trash2 } from 'lucide-react';
import { SeniaIcon } from '../ui/app-icons';
import { cn } from '@/lib/utils';
import { useSenia } from '../../context/SeniaContext';
import { useMediaQuery, WIDE_LAYOUT_QUERY } from '../../hooks/useMediaQuery';
import ActionButton from '../ui/action-button';
import IconButton from '../ui/icon-button';
import EmptyState from '../ui/empty-state';
import { formatRelativeDate } from '../library/LibraryCards';
import SeniaConversation from './SeniaConversation';
import { isPublicEdition } from '../../lib/edition';

/**
 * Rubrique SeNia de la bibliothèque (décision 6) : les conversations passées
 * et la conversation choisie. Paysage : liste à gauche, conversation à droite ;
 * portrait : la liste, puis la conversation avec un bouton retour.
 */
const SeniaLibraryView = () => {
  const { conversations, currentId, openConversation, newConversation, deleteConversation } = useSenia();
  const wide = useMediaQuery(WIDE_LAYOUT_QUERY);
  const [showConversation, setShowConversation] = useState(false);

  const list = (
    <div className="flex min-h-0 flex-col">
      <ActionButton
        variant="primary"
        icon={Plus}
        className="mb-4 self-start"
        onClick={() => {
          newConversation();
          setShowConversation(true);
        }}
      >
        Nouvelle conversation
      </ActionButton>
      {conversations.length === 0 ? (
        <EmptyState icon={SeniaIcon} title="Aucune conversation pour l’instant" className="py-8">
          {isPublicEdition()
            ? 'Pose ta première question à SeNia : explications, résumés, aide à rédiger.'
            : 'Pose ta première question à SeNia : il t’aide à trouver la réponse toi-même.'}
        </EmptyState>
      ) : (
        <ul className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
          {conversations.map((c) => {
            const active = wide && c.id === currentId;
            return (
              <li key={c.id} className="flex items-center border-b border-ui-separator/60 last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    openConversation(c.id);
                    setShowConversation(true);
                  }}
                  aria-current={active ? 'true' : undefined}
                  className={cn(
                    'min-h-14 min-w-0 flex-1 px-4 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500',
                    active ? 'bg-brand-500/10' : 'active:bg-ui-fill/10'
                  )}
                >
                  <span className={cn('block truncate type-body', active && 'font-semibold')}>{c.title}</span>
                  <span className="block type-caption text-ui-label-2">
                    {formatRelativeDate(c.updatedAt)} · {c.messages.length} message{c.messages.length > 1 ? 's' : ''}
                  </span>
                </button>
                <IconButton icon={Trash2} size="menu" label={`Effacer « ${c.title} »`} destructive onClick={() => deleteConversation(c.id)} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  const conversation = (
    <div className="flex h-[max(24rem,calc(100dvh-13rem))] flex-col overflow-hidden rounded-2xl bg-[hsl(var(--ui-panel))] shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
      <SeniaConversation className="min-h-0 flex-1" />
    </div>
  );

  if (wide) {
    return (
      <div className="flex min-h-0 flex-1 gap-6">
        <div className="w-80 shrink-0">{list}</div>
        <div className="flex min-w-0 flex-1 flex-col">{conversation}</div>
      </div>
    );
  }

  if (showConversation) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <ActionButton variant="plain" icon={ChevronLeft} className="mb-2 self-start px-2" onClick={() => setShowConversation(false)}>
          Conversations
        </ActionButton>
        {conversation}
      </div>
    );
  }
  return list;
};

export default SeniaLibraryView;
