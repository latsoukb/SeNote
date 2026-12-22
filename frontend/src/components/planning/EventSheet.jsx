import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import { eventError, KINDS, REMINDERS } from '../../lib/planning/events';

const fieldClass =
  'h-11 w-full min-w-0 rounded-xl bg-ui-fill/10 px-3 type-body text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:[color-scheme:dark]';

const Field = ({ label, children }) => (
  <label className="block min-w-0">
    <span className="mb-1.5 block type-footnote text-ui-label-2">{label}</span>
    {children}
  </label>
);

/** Ajout ou modification d'un cours ou d'un programme. `initial.id` : modification. */
const EventSheet = ({ initial, onClose, onSave, onDelete }) => {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState(null);
  useEffect(() => {
    setForm(initial);
    setError(null);
  }, [initial]);
  if (!form) return null;
  const change = (next) => {
    setForm(next);
    setError(null);
  };
  const set = (key) => (e) => change({ ...form, [key]: e.target.value });
  const submit = () => {
    const problem = eventError(form);
    if (problem) setError(problem);
    else onSave(form);
  };

  return (
    <BottomSheet
      open={Boolean(initial)}
      onOpenChange={(open) => !open && onClose()}
      title={form.id ? 'Modifier' : 'Ajouter à l’emploi du temps'}
      footer={
        <>
          {form.id ? (
            <ActionButton variant="destructive" className="mr-auto" onClick={() => onDelete(form)}>
              Supprimer
            </ActionButton>
          ) : null}
          <ActionButton onClick={onClose}>Annuler</ActionButton>
          <ActionButton variant="primary" onClick={submit}>
            Enregistrer
          </ActionButton>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label="Titre">
          <input value={form.title} onChange={set('title')} maxLength={80} placeholder="Ex. : Mathématiques" autoComplete="off" className={fieldClass} />
        </Field>
        <div role="radiogroup" aria-label="Type" className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="radio"
              aria-checked={form.kind === k.id}
              onClick={() => setForm({ ...form, kind: k.id })}
              className={cn(
                'flex min-h-11 items-center gap-2 rounded-full px-4 type-footnote outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                form.kind === k.id ? 'bg-brand-500/15 font-semibold dark:bg-brand-400/20' : 'bg-ui-fill/10 text-ui-label-2'
              )}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: k.color }} aria-hidden="true" />
              {k.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <Field label="Date">
              <input type="date" value={form.date} onChange={set('date')} className={fieldClass} />
            </Field>
          </div>
          <Field label="Début">
            <input type="time" value={form.start} onChange={set('start')} className={fieldClass} />
          </Field>
          <Field label="Fin">
            <input type="time" value={form.end} onChange={set('end')} className={fieldClass} />
          </Field>
        </div>
        <label className="flex min-h-11 items-center gap-3 type-body">
          <input type="checkbox" checked={form.weekly} onChange={(e) => setForm({ ...form, weekly: e.target.checked })} className="h-5 w-5 accent-blue-600" />
          Chaque semaine
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Lieu (facultatif)">
            <input value={form.place} onChange={set('place')} maxLength={60} autoComplete="off" className={fieldClass} />
          </Field>
          <Field label="Rappel">
            <select
              value={form.reminder === null ? '' : String(form.reminder)}
              onChange={(e) => setForm({ ...form, reminder: e.target.value === '' ? null : Number(e.target.value) })}
              className={fieldClass}
            >
              {REMINDERS.map((r) => (
                <option key={String(r.value)} value={r.value === null ? '' : r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {error ? (
          <p role="alert" className="type-footnote font-semibold text-red-600 dark:text-red-400">
            {error}
          </p>
        ) : null}
        <button type="submit" className="sr-only" tabIndex={-1}>
          Enregistrer
        </button>
      </form>
    </BottomSheet>
  );
};

export default EventSheet;
