import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import ActionButton from '../ui/action-button';
import CorrectedCopy from './CorrectedCopy';
import Sheet, { field } from './Sheet';
import { useNotes } from '../../context/NotesContext';
import { downloadFile, submitCopy } from '../../lib/devoirs/api';
import { blankWork, copyToPdf, findWork, notebookFromPdf, sujetFromPdf } from '../../lib/devoirs/files';
import { formatDate, formatMark, studentState, timeOf, TONES } from '../../lib/devoirs/status';
import { userMessage } from '../../lib/userMessage';

const StudentDevoirSheet = ({ devoir, userId, now, onClose, onChanged }) => {
  const navigate = useNavigate();
  const { notebooks, addDevoirNotebook } = useNotes();
  const work = findWork(notebooks, devoir.id);
  const [chosen, setChosen] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState('');
  const [reading, setReading] = useState(false);
  const copy = devoir.copy;
  const late = timeOf(devoir.due_at) <= now;
  const source = notebooks.find((n) => n.id === chosen) || work;
  // Après la date limite, une première copie passe encore (en retard) ; une copie remise ne se remplace plus.
  const canSubmit = !devoir.archived && (!copy || (!copy.locked && !late));

  const run = (label, action) => async () => {
    setBusy(label);
    try {
      await action();
    } catch (e) {
      toast.error(userMessage(e, 'Impossible pour le moment.'));
    } finally {
      setBusy('');
    }
  };

  const meta = { id: devoir.id, title: devoir.title, dueAt: devoir.due_at };
  const start = run('start', async () => {
    if (work) return navigate(`/notebook/${work.id}`);
    const tag = { ...meta, kind: 'travail' };
    const sujet = devoir.file_path ? await sujetFromPdf(await downloadFile(devoir.file_path), devoir.title) : null;
    const nb = blankWork(devoir.title, tag, sujet);
    addDevoirNotebook(nb);
    return navigate(`/notebook/${nb.id}`);
  });

  const submit = run('submit', async () => {
    const result = await submitCopy(userId, devoir.id, await copyToPdf(source));
    setConfirming(false);
    toast.success(result.late ? 'Copie remise, en retard' : 'Copie remise', { description: formatDate(result.submitted_at) });
    await onChanged();
  });

  const openReturned = run('open', async () => {
    const found = notebooks.find((n) => n.devoir?.id === devoir.id && n.devoir.kind === 'corrigee' && n.devoir.version === copy.returned_at);
    if (found) return navigate(`/notebook/${found.id}`);
    const sujet = devoir.file_path ? await sujetFromPdf(await downloadFile(devoir.file_path), devoir.title) : null;
    const nb = await notebookFromPdf(await downloadFile(copy.corrected_path || copy.file_path), `Corrigé · ${devoir.title}`.slice(0, 120),
      { ...meta, kind: 'corrigee', version: copy.returned_at }, sujet);
    addDevoirNotebook(nb);
    return navigate(`/notebook/${nb.id}`);
  });

  return (
    <Sheet title={devoir.title} onClose={onClose}>
      <div data-tone={studentState(devoir, now).tone} className={`rounded-2xl px-4 py-3 ${TONES[studentState(devoir, now).tone]}`}>
        <p className="type-headline tabular-nums">{studentState(devoir, now).label}</p>
        <p className="type-footnote">{devoir.class_name} · à rendre le {formatDate(devoir.due_at)}</p>
      </div>
      {devoir.instructions ? <p className="mt-3 whitespace-pre-wrap type-body">{devoir.instructions}</p> : null}
      {devoir.file_name ? <p className="mt-2 type-footnote text-ui-label-2">Document : {devoir.file_name}</p> : null}

      {copy?.returned_at ? (
        <section className="mt-4 rounded-2xl bg-ui-fill/10 p-4" aria-label="Correction">
          {copy.mark !== null ? <p className="type-title tabular-nums">{formatMark(copy.mark, devoir.max_mark)}</p> : null}
          {copy.comment ? <p className="mt-1 whitespace-pre-wrap type-body">{copy.comment}</p> : null}
          <ActionButton variant="primary" className="mt-3" onClick={() => setReading(true)}>
            Voir ma copie corrigée
          </ActionButton>
        </section>
      ) : null}

      {reading ? <CorrectedCopy devoir={devoir} onClose={() => setReading(false)} onKeep={openReturned} keeping={busy === 'open'} /> : null}

      {copy ? (
        <p className="mt-3 type-footnote text-ui-label-2">
          Remise le {formatDate(copy.submitted_at)}{copy.late ? ', en retard' : ''}.
        </p>
      ) : null}

      {!copy?.returned_at ? (
        <div className="mt-4 space-y-3">
          <ActionButton variant={copy ? 'secondary' : 'primary'} className="w-full" onClick={start} disabled={Boolean(busy)}>
            {busy === 'start' ? 'Ouverture…' : work ? 'Continuer mon travail' : 'Commencer dans un cahier'}
          </ActionButton>
          {canSubmit ? (
            <>
              <label className="block type-footnote text-ui-label-2">Cahier à remettre
                <select value={source?.id || ''} onChange={(e) => { setChosen(e.target.value); setConfirming(false); }} className={field}>
                  {!source ? <option value="">Choisis un cahier</option> : null}
                  {notebooks.filter((n) => !n.devoir || n.devoir.id === devoir.id).map((n) => <option key={n.id} value={n.id}>{n.title}</option>)}
                </select>
              </label>
              {confirming ? (
                <div className="rounded-2xl bg-ui-fill/10 p-3" role="alert">
                  <p className="type-body">Envoyer « {source.title} » à ton professeur ?{late ? ' La date est passée : la copie sera marquée en retard.' : ''}</p>
                  <div className="mt-2 flex justify-end gap-2">
                    <ActionButton variant="secondary" onClick={() => setConfirming(false)} disabled={Boolean(busy)}>Annuler</ActionButton>
                    <ActionButton variant="primary" onClick={submit} disabled={Boolean(busy)}>{busy === 'submit' ? 'Envoi…' : 'Oui, remettre'}</ActionButton>
                  </div>
                </div>
              ) : (
                <ActionButton variant={copy ? 'secondary' : 'primary'} className="w-full" onClick={() => setConfirming(true)} disabled={!source || Boolean(busy)}>
                  {copy ? 'Remplacer ma copie' : late ? 'Remettre en retard' : 'Remettre ma copie'}
                </ActionButton>
              )}
            </>
          ) : (
            <p className="type-footnote text-ui-label-2">
              {devoir.removed ? 'Ton professeur a retiré ce devoir : on ne remet plus de copie.' : devoir.archived ? 'La classe est fermée : on ne remet plus de copie.' : copy.locked ? 'Ton professeur corrige ta copie.' : 'La date est passée : ta copie ne peut plus être remplacée.'}
            </p>
          )}
        </div>
      ) : null}
    </Sheet>
  );
};

export default StudentDevoirSheet;
