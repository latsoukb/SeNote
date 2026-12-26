import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronLeft } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useFriends } from '../../context/FriendsContext';
import { useAuth } from '../../context/AuthContext';
import { friendlyError, formatMessageTime } from '../../lib/friends/logic';
import IconButton from '../ui/icon-button';
import FriendAvatar from './FriendAvatar';
import CrownBadge from '../CrownBadge';
import FriendMenu from './FriendActions';

const GAP_MS = 10 * 60 * 1000;

/** Fil de discussion avec un ami : texte seulement. */
const ChatThread = ({ person, onBack, showBack }) => {
  const { user } = useAuth();
  const { threads, outbox, tiers, openThread, closeThread, send } = useFriends();
  const [text, setText] = useState('');
  const scroller = useRef(null);
  const messages = [...(threads[person.user_id] || []), ...(outbox?.[person.user_id] || [])];

  useEffect(() => {
    openThread(person.user_id);
    return closeThread;
  }, [person.user_id, openThread, closeThread]);

  // Reste en bas quand un message arrive, sauf si on est remonté lire l'historique.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (nearBottom || messages.length <= 1 || messages[messages.length - 1]?.pending) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const submit = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    try {
      await send(person.user_id, body);
    } catch (err) {
      setText((typed) => (typed ? `${body}\n${typed}` : body)); // rien n'est perdu
      toast.error('Message non envoyé', { description: friendlyError(err) });
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={`Discussion avec ${person.display_name}`}>
      <header className="flex shrink-0 items-center gap-1 pb-2">
        {showBack ? <IconButton icon={ChevronLeft} label="Retour aux messages" onClick={onBack} /> : null}
        <FriendAvatar name={person.display_name} url={person.avatar_url} size={36} />
        <h2 className="ml-2 flex min-w-0 flex-1 items-center gap-1.5 type-headline">
          <span className="min-w-0 truncate">{person.display_name}</span>
          <CrownBadge tier={tiers[person.user_id]} />
        </h2>
        <FriendMenu person={person} onGone={onBack} />
      </header>

      <div ref={scroller} className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain rounded-2xl bg-ui-fill/10 px-3 py-3">
        {messages.length === 0 ? (
          <p className="px-4 py-10 text-center type-callout text-ui-label-2">
            Dis bonjour à {person.display_name}. Seuls vous deux voyez cette discussion.
          </p>
        ) : null}
        {messages.map((m, i) => {
          const mine = m.sender_id === user?.id;
          const prev = messages[i - 1];
          const gap = !prev || Date.parse(m.created_at) - Date.parse(prev.created_at) > GAP_MS;
          return (
            <React.Fragment key={m.id}>
              {gap ? (
                <p className="py-2 text-center type-caption text-ui-label-3">{formatMessageTime(m.created_at)}</p>
              ) : null}
              <div className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                <p
                  className={cn(
                    m.pending && 'opacity-60',
                    'max-w-[80%] whitespace-pre-wrap break-words rounded-[1.25rem] px-3.5 py-2 type-body',
                    mine ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-ui-surface text-ui-label shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]'
                  )}
                >
                  {m.body}
                  {m.pending ? <span className="sr-only"> (envoi en cours)</span> : null}
                </p>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      <form onSubmit={submit} className="flex shrink-0 items-end gap-2 pt-3">
        <label className="sr-only" htmlFor="chat-input">Message</label>
        <textarea
          id="chat-input"
          value={text}
          rows={1}
          maxLength={2000}
          placeholder="Message"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(hover: hover)').matches) submit(e);
          }}
          className="field-input max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[1.375rem] bg-ui-fill/15 px-4 py-2.5 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
        />
        <IconButton
          type="submit"
          icon={ArrowUp}
          label="Envoyer"
          disabled={!text.trim()}
          className="rounded-full bg-brand-600 text-white disabled:opacity-35"
        />
      </form>
    </section>
  );
};

export default ChatThread;
