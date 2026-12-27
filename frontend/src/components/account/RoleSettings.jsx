import React, { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import ActionButton from '../ui/action-button';
import ConfirmDialog from '../ui/confirm-dialog';
import { useAccountRole } from '../../context/AccountRoleContext';
import { accountInfo, useAuth } from '../../context/AuthContext';
import { JOKKONOTE_URL, ROLES, roleLabel } from '../../lib/roles';
import { levelInfo } from '../../lib/senia/storage';
import { isSchoolEdition } from '../../lib/edition';

export const classLevelText = (klass) =>
  klass ? [levelInfo(klass.level)?.label || klass.level, klass.series].filter(Boolean).join(' ') : '';

const CHANGE_WARNING = {
  teacher: 'Ton compte devra être validé avant d’accéder à JokkoNote.',
  student: 'SeNia s’adaptera à ton niveau.',
  other: 'Usage libre. Si tu es dans une classe, son niveau reste appliqué.',
};

const JoinClass = ({ focus = false }) => {
  const { account, join } = useAccountRole();
  const input = useRef(null);
  // Arrivé par « Rejoindre ma classe » : le curseur est dans le code, une fois la rubrique en place.
  useEffect(() => {
    if (!focus) return undefined;
    const timer = setTimeout(() => {
      input.current?.scrollIntoView({ block: 'center' });
      input.current?.focus({ preventScroll: true });
    }, 450);
    return () => clearTimeout(timer);
  }, [focus]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    try {
      await join(code);
      setCode('');
      toast.success('Tu as rejoint la classe');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl bg-ui-fill/10 p-4">
      <p className="type-headline">Ma classe</p>
      {account.classes?.length ? <p className="mt-1 type-body">{account.classes.join(', ')}</p> : null}
      {account.class ? (
        <p className="mt-1 type-footnote text-ui-label-2">
          Niveau fixé par ton enseignant : {classLevelText(account.class)}.
        </p>
      ) : null}
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input
          ref={input}
          aria-label="Code de classe"
          placeholder="Code de classe"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          maxLength={12}
          autoComplete="off"
          className="min-h-11 min-w-0 flex-1 rounded-xl bg-ui-fill/15 px-3 font-mono uppercase tracking-widest outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        />
        <ActionButton type="submit" variant="primary" disabled={busy || !code.trim()}>Rejoindre</ActionButton>
      </form>
      <p className="mt-2 type-footnote text-ui-label-2">Seul ton enseignant peut te retirer d’une classe.</p>
    </div>
  );
};

/** Rubrique « Mon rôle » des Réglages : le seul endroit où le rôle se change, avec confirmation. */
const RoleSettings = ({ focusCode = false }) => {
  const { user, signInWithGoogle, signOut } = useAuth();
  const { account, status, change, refresh } = useAccountRole();
  const [next, setNext] = useState(null);
  const [leaving, setLeaving] = useState(false);

  if (!user) {
    return (
      <div className="rounded-2xl bg-ui-fill/10 p-4">
        <p className="type-body">Connecte ton compte Google pour choisir ton rôle et rejoindre ta classe.</p>
        <ActionButton variant="primary" className="mt-3" onClick={signInWithGoogle}>Se connecter avec Google</ActionButton>
      </div>
    );
  }

  const info = accountInfo(user);
  const confirm = async () => {
    try {
      await change(next);
      toast.success(`Ton rôle : ${roleLabel(next)}`);
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      {!account?.role ? (
        <div className="rounded-2xl bg-ui-fill/10 p-4">
          <p className="type-body">
            {status === 'loading' ? 'Chargement…' : 'Ton rôle n’a pas pu être lu. Vérifie ta connexion.'}
          </p>
          <ActionButton variant="plain" onClick={refresh}>Réessayer</ActionButton>
        </div>
      ) : (
        <>
          <div role="radiogroup" aria-label="Mon rôle" className="space-y-2">
            {ROLES.map((r) => (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={account.role === r.id}
                onClick={() => account.role !== r.id && setNext(r.id)}
                className={`block min-h-14 w-full rounded-2xl px-4 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  account.role === r.id ? 'bg-brand-600 text-white' : 'bg-ui-fill/15'
                }`}
              >
                <span className="block type-headline">{r.label}</span>
                <span className="block type-footnote opacity-80">{r.detail}</span>
              </button>
            ))}
          </div>
          {account.role === 'teacher' ? (
            <div className="rounded-2xl bg-ui-fill/10 p-4">
              {account.teacher === 'approved' ? (
                <>
                  <p className="type-body">Compte enseignant validé. Connecte-toi à JokkoNote avec ce même compte Google.</p>
                  <a className="mt-2 inline-block type-body font-semibold text-brand-600 dark:text-brand-300" href={JOKKONOTE_URL} target="_blank" rel="noreferrer">
                    Ouvrir JokkoNote
                  </a>
                </>
              ) : (
                <p className="type-body">Compte en attente de validation. JokkoNote et la création de classes restent fermés d’ici là.</p>
              )}
            </div>
          ) : null}
          {account.teacher !== 'approved' ? <JoinClass focus={focusCode} /> : null}
        </>
      )}

      <div className="rounded-2xl bg-ui-fill/10 p-4">
        <p className="type-body">{info.name}</p>
        <p className="type-footnote text-ui-label-2">{info.email}</p>
        {isSchoolEdition() ? (
          leaving ? (
            <span className="mt-2 flex gap-2">
              <ActionButton variant="plain" onClick={() => setLeaving(false)}>Annuler</ActionButton>
              <ActionButton variant="destructive" onClick={signOut}>Se déconnecter</ActionButton>
            </span>
          ) : (
            <ActionButton variant="plain" className="mt-2" onClick={() => setLeaving(true)}>Se déconnecter</ActionButton>
          )
        ) : null}
      </div>

      <ConfirmDialog
        open={Boolean(next)}
        onOpenChange={(open) => !open && setNext(null)}
        title={`Devenir « ${roleLabel(next)} » ?`}
        description={CHANGE_WARNING[next]}
        confirmLabel="Changer de rôle"
        onConfirm={confirm}
      />
    </div>
  );
};

export default RoleSettings;
