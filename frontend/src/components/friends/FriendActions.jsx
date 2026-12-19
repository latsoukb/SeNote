import React, { useState } from 'react';
import { MoreHorizontal, Flag, Ban, UserMinus } from 'lucide-react';
import { toast } from 'sonner';
import { useFriends } from '../../context/FriendsContext';
import { friendlyError } from '../../lib/friends/logic';
import IconButton from '../ui/icon-button';
import ConfirmDialog from '../ui/confirm-dialog';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';

const REASONS = ['Spam ou publicité', 'Harcèlement ou insultes', 'Contenu choquant', 'Autre'];

/** Menu « … » d'un ami : retirer, bloquer, signaler. */
const FriendMenu = ({ person, onGone }) => {
  const { remove, block, report } = useFriends();
  const [confirm, setConfirm] = useState(null); // 'remove' | 'block'
  const [reporting, setReporting] = useState(false);
  const name = person.display_name;

  const run = async (fn, done) => {
    try {
      await fn();
      toast.success(done);
      onGone?.();
    } catch (e) {
      toast.error('Action impossible', { description: friendlyError(e) });
    }
  };

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <IconButton icon={MoreHorizontal} label={`Options pour ${name}`} className="text-ui-label-2" />
        </MenuTrigger>
        <MenuContent align="end" className="w-[15rem]">
          <MenuItem icon={UserMinus} onSelect={() => setConfirm('remove')}>
            Retirer de mes amis
          </MenuItem>
          <MenuItem icon={Flag} onSelect={() => setReporting(true)}>
            Signaler
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={Ban} destructive onSelect={() => setConfirm('block')}>
            Bloquer
          </MenuItem>
        </MenuContent>
      </Menu>

      <ConfirmDialog
        open={confirm === 'remove'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Retirer ${name} de tes amis ?`}
        description="Vous ne pourrez plus vous écrire ni vous envoyer de cahiers. Tu pourras le redemander plus tard."
        confirmLabel="Retirer"
        onConfirm={() => run(() => remove(person.user_id), `${name} retiré de tes amis`)}
      />
      <ConfirmDialog
        open={confirm === 'block'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Bloquer ${name} ?`}
        description="Cette personne ne pourra plus te trouver, t’écrire ni te demander en ami. Elle ne sera pas prévenue."
        confirmLabel="Bloquer"
        onConfirm={() => run(() => block(person.user_id), `${name} bloqué`)}
      />
      <BottomSheet
        open={reporting}
        onOpenChange={setReporting}
        title={`Signaler ${name}`}
        description="Dis-nous pourquoi. Nous examinons les signalements ; la personne n’est pas prévenue."
      >
        <div className="flex flex-col gap-2 pb-2">
          {REASONS.map((reason) => (
            <ActionButton
              key={reason}
              variant="secondary"
              className="justify-start"
              onClick={() =>
                run(() => report(person.user_id, reason), 'Signalement envoyé, merci').finally(() => setReporting(false))
              }
            >
              {reason}
            </ActionButton>
          ))}
        </div>
      </BottomSheet>
    </>
  );
};

export default FriendMenu;
