import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import ActionButton from '../ui/action-button';
import EmptyState from '../ui/empty-state';
import ClassList from '../account/ClassList';
import StudentDevoirSheet from './StudentDevoirSheet';
import TeacherNotice from '../account/TeacherNotice';
import { useAuth } from '../../context/AuthContext';
import { useAccountRole } from '../../context/AccountRoleContext';
import { useSettingsLauncher } from '../TabletShell';
import { refreshDevoirs, useDevoirs, useNow } from '../../lib/devoirs/store';
import { devoirYear, formatDate, formatMark, schoolYear, schoolYearLabel, studentState, timeOf, TONES } from '../../lib/devoirs/status';

const Card = ({ title, line, detail, state, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    data-tone={state.tone}
    className={`flex min-h-24 w-full flex-col gap-1 rounded-2xl p-4 text-left outline-none active:brightness-95 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 ${TONES[state.tone]}`}
  >
    <span className="break-words type-headline">{title}</span>
    <span className="type-footnote">{line}</span>
    <span className="mt-auto pt-1 type-callout font-semibold tabular-nums">{state.label}</span>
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

/** Rubrique Devoirs de l'élève, commune aux deux éditions. L'enseignant travaille dans JokkoNote. */
const DevoirsView = () => {
  const { user } = useAuth();
  const { account } = useAccountRole();
  const { data, status } = useDevoirs();
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const openId = params.get('devoir');
  const thisYear = schoolYear(now);
  const [year, setYear] = useState(null); // null : l'année en cours
  const shown = year ?? thisYear;
  const teacher = account?.role === 'teacher';
  const classCount = account?.classes?.length || 0;
  const waiting = account?.join_requests?.some((r) => r.status === 'pending');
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
  const allLearning = data?.learning || [];
  const years = [...new Set([thisYear, ...allLearning.map(devoirYear)])].sort((a, b) => b - a);
  const learning = allLearning.filter((d) => devoirYear(d) === shown);
  const learnt = allLearning.find((d) => d.id === openId);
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
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        {years.length > 1 ? (
          <label className="flex items-center gap-2 type-footnote text-ui-label-2">
            Année scolaire
            <select value={shown} onChange={(e) => setYear(Number(e.target.value))} className="min-h-11 rounded-full bg-ui-fill/15 px-4 type-callout font-semibold text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
              {years.map((y) => <option key={y} value={y}>{schoolYearLabel(y)}{y < thisYear ? ' · archive' : ''}</option>)}
            </select>
          </label>
        ) : data ? <p className="type-footnote text-ui-label-2">Année scolaire {schoolYearLabel(thisYear)}</p> : <span />}
      </div>
      {teacher ? <TeacherNotice className="mb-5" /> : null}
      <ClassList accepted={false} className="mb-5" />
      {shown < thisYear ? (
        <p className="mb-4 rounded-2xl bg-ui-fill/10 px-4 py-3 type-footnote">Archive {schoolYearLabel(shown)} : devoirs, copies et notes sont conservés.</p>
      ) : null}
      <Section title="À rendre">{learner(learning.filter((d) => !d.copy && !d.archived).sort((a, b) => timeOf(a.due_at) - timeOf(b.due_at)))}</Section>
      <Section title="Remis">{learner(learning.filter((d) => d.copy && !d.copy.returned_at))}</Section>
      <Section title="Corrigés">{learner(learning.filter((d) => d.copy?.returned_at))}</Section>
      <Section title="Non remis, classe fermée">{learner(learning.filter((d) => !d.copy && d.archived))}</Section>
      {data && !learning.length && !teacher ? (
        <EmptyState icon={ClipboardList} title="Aucun devoir" action={join}>
          {classCount
            ? 'Ta classe n’a pas encore de devoir.'
            : waiting
              ? 'Les devoirs s’afficheront quand ton professeur aura accepté ta demande.'
              : 'Rejoins ta classe avec le code de ton professeur.'}
        </EmptyState>
      ) : !data && status === 'loading' ? (
        <p className="type-body text-ui-label-2">Chargement…</p>
      ) : null}

      {learnt ? <StudentDevoirSheet key={learnt.id} devoir={learnt} userId={user.id} now={now} onClose={close} onChanged={refreshDevoirs} /> : null}
      {settingsDialog}
    </>
  );
};

export default DevoirsView;
