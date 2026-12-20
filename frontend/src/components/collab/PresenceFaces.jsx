import React from 'react';
import { cn } from '@/lib/utils';
import { useCollab } from '../../context/CollabContext';
import FriendAvatar from '../friends/FriendAvatar';

/** Visages des personnes qui sont dans le cahier en ce moment (hors moi), qui se chevauchent légèrement. */
export const usePeopleHere = (notebookId, meId) => {
  const { members, presence } = useCollab();
  const byId = new Map((members[notebookId] || []).map((m) => [m.user_id, m]));
  return (presence[notebookId] || [])
    .filter((p) => p.user_id !== meId && p.page && byId.has(p.user_id))
    .map((p) => ({ ...byId.get(p.user_id), page: p.page }));
};

const PresenceFaces = ({ people, size = 28, max = 4, className }) => {
  if (!people.length) return null;
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <div
      className={cn('flex items-center', className)}
      role="group"
      aria-label={`${people.length} ${people.length > 1 ? 'personnes sont' : 'personne est'} dans ce cahier : ${people.map((p) => p.display_name).join(', ')}`}
    >
      {shown.map((p, i) => (
        <span
          key={p.user_id}
          title={p.hint ? `${p.display_name} · ${p.hint}` : p.display_name}
          className="rounded-full ring-2 ring-[hsl(var(--ui-surface))]"
          style={{ marginLeft: i === 0 ? 0 : -size * 0.28 }}
        >
          <FriendAvatar name={p.display_name} url={p.avatar_url} size={size} />
        </span>
      ))}
      {extra > 0 ? (
        <span
          className="flex items-center justify-center rounded-full bg-ui-fill/20 type-caption font-semibold text-ui-label ring-2 ring-[hsl(var(--ui-surface))]"
          style={{ width: size, height: size, marginLeft: -size * 0.28 }}
        >
          +{extra}
        </span>
      ) : null}
    </div>
  );
};

export default PresenceFaces;
