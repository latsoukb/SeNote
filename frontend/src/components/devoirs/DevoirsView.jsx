import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList, Plus } from 'lucide-react';
import ActionButton from '../ui/action-button';
import EmptyState from '../ui/empty-state';
import CountdownBadge from './CountdownBadge';
import NewDevoirSheet from './NewDevoirSheet';
import StudentDevoirSheet from './StudentDevoirSheet';
import TeacherDevoirSheet from './TeacherDevoirSheet';
import { useAuth } from '../../context/AuthContext';
import { useAccountRole } from '../../context/AccountRoleContext';
import { useSettingsLauncher } from '../TabletShell';
import { refreshDevoirs, useDevoirs, useNow } from '../../lib/devoirs/store';
import { formatDate, formatMark, studentState, teacherState, timeOf } from '../../lib/devoirs/status';

const Card = ({ title, line, detail, state, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-h-24 w-full flex-col gap-1 rounded-2xl bg-ui-surface p-4 text-left shadow-[0_0_0_0.5px_hsl(var(--ui-separator))] outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-brand-500"
  >
    <span className="flex w-full items-start gap-2">
      <span className="min-w-0 flex-1 break-words type-headline">{title}</span>
      <CountdownBadge state={state} />
    </span>
    <span className="type-footnote text-ui-label-2">{line}</span>
    {detail ? <span className="type-footnote font-semibold tabular-nums">{detail}</span> : null}
  </button>
);

const Section = ({ title, children }) =>
  children.length ? (
    <section className="mb-6">
      <h2 className="mb-2 type-headline">{title}</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</div>
    </section>
  ) : null;

/** Rubrique Devoirs, commune aux deux éditions : ce que je donne (enseignant validé) et ce que je rends. */
const DevoirsView = () => {
  const { user } = useAuth();
  const { account } = useAccountRole();
  const { data, status } = useDevoirs();
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const openId = params.get('devoir');
  const teacher = account?.teacher === 'approved';
  const classCount = account?.classes?.length || 0;
  const { openSettings, settingsDialog } = useSettingsLauncher();
  const join = <ActionButton variant="primary" onClick={() => openSettings('classe')}>Rejoindre ma classe</ActionButton>;

  useEffect(() => {
    refreshDevoirs();
  }, [user?.id, classCount]);

  if (!user) {
    return (
      <>
        <EmptyState icon={ClipboardList} title="Aucun devoir" action={join}>
          Les devoirs de ta classe arrivent avec ton compte Google.
        </EmptyState>
        {settingsDialog}
      </>
    );
  }

  const open = (id) => setParams({ view: 'devoirs', devoir: id }, { replace: true });
  const close = () => setParams({ view: 'devoirs' }, { replace: true });
  const teaching = data?.teaching || [];
  const learning = data?.learning || [];
  const taught = teaching.find((d) => d.id === openId);
  const learnt = learning.find((d) => d.id === openId);
  const learner = (list) =>
    list.map((d) => (
      <Card
        key={d.id}
        title={d.title}
        line={`${d.class_name} · ${formatDate(d.due_at)}`}
        detail={d.copy?.returned_at && d.copy.mark !== null ? formatMark(d.copy.mark, d.max_mark) : null}
        state={studentState(d, now)}
        onClick={() => open(d.id)}
      />
    ));

  return (
    <>
      {status === 'unavailable' ? (
        <p className="mb-4 rounded-2xl bg-ui-fill/10 px-4 py-3 type-footnote" role="status">
          Serveur injoignable.{data ? ' Voici la dernière liste reçue.' : ''}
          <ActionButton variant="plain" onClick={refreshDevoirs}>Réessayer</ActionButton>
        </p>
      ) : null}
      {teacher ? (
        <div className="mb-5 flex">
          <ActionButton variant="primary" onClick={() => setCreating(true)}>
            <Plus size={18} aria-hidden="true" /> Nouveau devoir
          </ActionButton>
        </div>
      ) : null}
      <Section title="Devoirs donnés">
        {teaching.map((d) => (
          <Card
            key={d.id}
            title={d.title}
            line={`${d.class_name} · ${formatDate(d.due_at)}`}
            detail={`${d.submitted} / ${d.members} remise${d.submitted > 1 ? 's' : ''}${d.late ? ` · ${d.late} en retard` : ''}${d.returned ? ` · ${d.returned} renvoyée${d.returned > 1 ? 's' : ''}` : ''}`}
            state={teacherState(d, now)}
            onClick={() => open(d.id)}
          />
        ))}
      </Section>
      <Section title="À rendre">{learner(learning.filter((d) => !d.copy && !d.archived).sort((a, b) => timeOf(a.due_at) - timeOf(b.due_at)))}</Section>
      <Section title="Remis">{learner(learning.filter((d) => d.copy && !d.copy.returned_at))}</Section>
      <Section title="Corrigés">{learner(learning.filter((d) => d.copy?.returned_at))}</Section>
      <Section title="Non remis, classe archivée">{learner(learning.filter((d) => !d.copy && d.archived))}</Section>
      {data && !teaching.length && !learning.length ? (
        <EmptyState icon={ClipboardList} title="Aucun devoir" action={teacher ? null : join}>
          {teacher ? 'Touche « Nouveau devoir » pour en donner un à ta classe.' : classCount ? 'Ta classe n’a pas encore de devoir.' : 'Rejoins ta classe avec le code de ton professeur.'}
        </EmptyState>
      ) : !data && status === 'loading' ? (
        <p className="type-body text-ui-label-2">Chargement…</p>
      ) : null}

      {creating ? <NewDevoirSheet userId={user.id} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); refreshDevoirs(); }} /> : null}
      {taught ? (
        <TeacherDevoirSheet key={taught.id} devoir={taught} now={now} openStudent={params.get('copie')} onClose={close} onChanged={refreshDevoirs} />
      ) : null}
      {learnt ? <StudentDevoirSheet key={learnt.id} devoir={learnt} userId={user.id} now={now} onClose={close} onChanged={refreshDevoirs} /> : null}
      {settingsDialog}
    </>
  );
};

export default DevoirsView;
