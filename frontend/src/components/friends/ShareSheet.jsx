import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { BookOpen, Check, Folder, Users } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { PRESS_SCALE, SPRING, SPRING_PRESS } from '@/lib/motion';
import { useFriends } from '../../context/FriendsContext';
import { MAX_FOLDER_SHARE, friendlyError, ringPositions } from '../../lib/friends/logic';
import BottomSheet from '../ui/bottom-sheet';
import EmptyState from '../ui/empty-state';
import Icon from '../ui/icon';
import FriendAvatar from './FriendAvatar';

const RING_MAX = 7;

const Face = ({ friend, state, onSend, style }) => {
  const sending = state === 'sending';
  const done = state === 'sent';
  return (
    <div style={style}>
    <motion.button
      type="button"
      onClick={onSend}
      disabled={sending}
      whileTap={{ scale: PRESS_SCALE }}
      transition={SPRING_PRESS}
      aria-label={`Envoyer à ${friend.display_name}`}
      className="flex w-[5.5rem] select-none flex-col items-center gap-1 rounded-2xl p-1 outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
    >
      <span className="relative">
        <motion.span
          className="block rounded-full"
          animate={{ scale: done ? 1.06 : 1 }}
          transition={SPRING}
        >
          <FriendAvatar name={friend.display_name} url={friend.avatar_url} size={60} />
        </motion.span>
        {sending ? (
          <span className="pointer-events-none absolute -inset-1 animate-spin rounded-full border-2 border-brand-500 border-t-transparent motion-reduce:animate-none motion-reduce:border-t-brand-500" />
        ) : null}
        {done ? (
          <motion.span
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={SPRING}
            className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-white ring-2 ring-[hsl(var(--ui-surface))]"
          >
            <Icon icon={Check} size="menu" />
          </motion.span>
        ) : null}
      </span>
      <span className="w-full truncate text-center type-footnote font-medium text-ui-label">{friend.display_name}</span>
    </motion.button>
    </div>
  );
};

/**
 * « Partager à un ami » : les visages des amis autour du cahier, façon AirDrop.
 * On touche un visage, le cahier part en fichier .senote ; l'ami le retrouve dans ses Reçus.
 */
const ShareSheet = ({ target, onClose }) => {
  const { friends, sendTo } = useFriends();
  const reduce = useReducedMotion();
  const [states, setStates] = useState({});
  const open = Boolean(target);

  useEffect(() => {
    if (!target) setStates({});
  }, [target]);

  const list = target ? (target.type === 'folder' ? target.notebooks : [target.notebook]) : [];
  const tooMany = list.length > MAX_FOLDER_SHARE;
  const title = target?.type === 'folder' ? target.name : target?.notebook?.title;
  const what =
    target?.type === 'folder'
      ? `${list.length} ${list.length > 1 ? 'cahiers' : 'cahier'}`
      : 'Cahier';

  const send = async (friend) => {
    if (states[friend.user_id] === 'sending' || !list.length || tooMany) return;
    setStates((s) => ({ ...s, [friend.user_id]: 'sending' }));
    try {
      const { missing } = await sendTo(friend.user_id, list);
      setStates((s) => ({ ...s, [friend.user_id]: 'sent' }));
      toast.success(`Envoyé à ${friend.display_name}`, {
        description: missing ? `${missing} image(s) absente(s) de cet appareil, non incluses.` : 'Il le retrouvera dans ses Reçus.',
      });
    } catch (err) {
      setStates((s) => ({ ...s, [friend.user_id]: 'error' }));
      toast.error('Envoi impossible', { description: friendlyError(err, 'Le cahier n’a pas pu être envoyé. Réessaie.') });
    }
  };

  const ring = friends.length > 0 && friends.length <= RING_MAX;
  const pos = ringPositions(friends.length, 34);

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Partager à un ami"
      description={tooMany ? undefined : 'Touche un visage pour envoyer.'}
    >
      {friends.length === 0 ? (
        <EmptyState icon={Users} title="Aucun ami pour l’instant" className="py-8">
          Ajoute un ami dans la rubrique Amis de la bibliothèque, puis reviens partager tes cahiers.
        </EmptyState>
      ) : tooMany ? (
        <EmptyState icon={Folder} title="Ce dossier est trop grand" className="py-8">
          Un dossier de plus de {MAX_FOLDER_SHARE} cahiers ne peut pas être envoyé d’un coup. Partage ses cahiers un par un.
        </EmptyState>
      ) : (
        <div className="pb-2">
          {ring ? (
            <div className="relative mx-auto aspect-square w-full max-w-[21rem]">
              {[0.34, 0.62, 0.9].map((r, i) => (
                <motion.span
                  key={r}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-1/2 top-1/2 rounded-full border border-ui-separator"
                  style={{ width: `${r * 100}%`, height: `${r * 100}%`, x: '-50%', y: '-50%' }}
                  animate={reduce ? { opacity: 0.7 } : { opacity: [0.25, 0.8, 0.25] }}
                  transition={reduce ? { duration: 0 } : { duration: 3.2, repeat: Infinity, delay: i * 0.5, ease: 'easeInOut' }}
                />
              ))}
              <div className="absolute left-1/2 top-1/2 flex w-24 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-[0_6px_16px_rgb(0_0_0/0.18)]">
                  <Icon icon={target?.type === 'folder' ? Folder : BookOpen} size="tool" />
                </span>
                <span className="w-full truncate type-caption font-semibold">{title}</span>
                <span className="type-caption text-ui-label-2">{what}</span>
              </div>
              {friends.map((f, i) => (
                <Face
                  key={f.user_id}
                  friend={f}
                  state={states[f.user_id]}
                  onSend={() => send(f)}
                  style={{ position: 'absolute', left: `${pos[i].x}%`, top: `${pos[i].y}%`, transform: 'translate(-50%, -50%)' }}
                />
              ))}
            </div>
          ) : (
            <>
              <p className={cn('mb-3 truncate text-center type-callout font-semibold')}>
                {title} <span className="font-normal text-ui-label-2">· {what}</span>
              </p>
              <div className="grid grid-cols-3 justify-items-center gap-y-3 sm:grid-cols-4">
                {friends.map((f) => (
                  <Face key={f.user_id} friend={f} state={states[f.user_id]} onSend={() => send(f)} />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </BottomSheet>
  );
};

export default ShareSheet;
