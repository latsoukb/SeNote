import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import ConfirmDialog from '../ui/confirm-dialog';
import Sheet, { field } from './Sheet';
import CountdownBadge from './CountdownBadge';
import { localInput } from './NewDevoirSheet';
import { useNotes } from '../../context/NotesContext';
import { copiesOf, deleteDevoir, downloadFile, gradeCopy, returnCopies, updateDevoir } from '../../lib/devoirs/api';
import { copyToPdf, findCorrection, notebookFromPdf, sujetFromPdf } from '../../lib/devoirs/files';
import { formatDate, formatMark, parseMark, teacherState } from '../../lib/devoirs/status';

const copyStatus = (c) => {
  if (!c.file_path) return { tone: 'white', label: 'Pas remis' };
  if (c.returned_at) return { tone: 'green', label: 'Renvoyée' };
  if (c.graded_at) return { tone: 'yellow', label: 'Notée, à renvoyer' };
  return c.late ? { tone: 'red', label: 'Remise en retard' } : { tone: 'green', label: 'Remise' };
};

const CopyRow = ({ devoir, copy, open, onToggle, onReload }) => {
  const navigate = useNavigate();
  const { notebooks, addDevoirNotebook } = useNotes();
  const [mark, setMark] = useState(copy.mark === null ? '' : String(copy.mark).replace('.', ','));
  const [comment, setComment] = useState(copy.comment);
  const [busy, setBusy] = useState('');
  const correction = findCorrection(notebooks, devoir.id, copy.student_id, copy.file_path);

  const run = (label, action) => async () => {
    setBusy(label);
    try {
      await action();
    } catch (e) {
      toast.error(e.message || 'Impossible pour le moment.');
    } finally {
      setBusy('');
    }
  };

  const correct = run('open', async () => {
    if (correction) return navigate(`/notebook/${correction.id}`);
    const sujet = devoir.file_path ? await sujetFromPdf(await downloadFile(devoir.file_path), devoir.title) : null;
    const nb = await notebookFromPdf(await downloadFile(copy.file_path), `Correction · ${copy.name} · ${devoir.title}`.slice(0, 120), {
      id: devoir.id, kind: 'correction', studentId: copy.student_id, version: copy.file_path, name: copy.name, title: devoir.title,
    }, sujet);
    addDevoirNotebook(nb);
    return navigate(`/notebook/${nb.id}`);
  });

  const save = async () => {
    const value = parseMark(mark, devoir.max_mark);
    if (Number.isNaN(value)) throw new Error(`La note va de 0 à ${devoir.max_mark}.`);
    await gradeCopy(devoir.id, copy.student_id, {
      version: copy.file_path,
      mark: value,
      comment,
      corrected: correction ? await copyToPdf(correction) : null,
    });
  };

  return (
    <li className="rounded-2xl bg-ui-fill/10">
      <button type="button" onClick={onToggle} disabled={!copy.file_path} aria-expanded={open} className="flex min-h-14 w-full items-center gap-2 px-4 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
        <span className="min-w-0 flex-1">
          <span className="block truncate type-headline">{copy.name}</span>
          <span className="block type-footnote text-ui-label-2">
            {copy.submitted_at ? `${formatDate(copy.submitted_at)}${copy.late ? ' · en retard' : ''}` : 'Aucune copie'}
            {copy.mark !== null ? ` · ${formatMark(copy.mark, devoir.max_mark)}` : ''}
          </span>
        </span>
        <CountdownBadge state={copyStatus(copy)} />
      </button>
      {open ? (
        <div className="space-y-3 px-4 pb-4">
          <ActionButton variant="secondary" className="w-full" onClick={correct} disabled={Boolean(busy)}>
            {busy === 'open' ? 'Ouverture…' : correction ? 'Reprendre la correction' : 'Corriger au stylo rouge'}
          </ActionButton>
          <label className="block type-footnote text-ui-label-2">Note sur {devoir.max_mark}
            <input inputMode="decimal" value={mark} onChange={(e) => setMark(e.target.value)} className={cn(field, 'max-w-32')} />
          </label>
          <label className="block type-footnote text-ui-label-2">Appréciation
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} rows={2} className={cn(field, 'py-2')} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <ActionButton variant="secondary" disabled={Boolean(busy)} onClick={run('save', async () => { await save(); toast.success('Note enregistrée'); await onReload(); })}>
              {busy === 'save' ? 'Enregistrement…' : 'Enregistrer'}
            </ActionButton>
            <ActionButton variant="primary" disabled={Boolean(busy)} onClick={run('return', async () => {
              await save();
              await returnCopies(devoir.id, copy.student_id);
              toast.success(`Copie renvoyée à ${copy.name}`);
              await onReload();
            })}>
              {busy === 'return' ? 'Envoi…' : copy.returned_at ? 'Mettre à jour' : 'Renvoyer'}
            </ActionButton>
          </div>
        </div>
      ) : null}
    </li>
  );
};

const TeacherDevoirSheet = ({ devoir, now, onClose, onChanged, openStudent }) => {
  const { notebooks } = useNotes();
  const [copies, setCopies] = useState(null);
  const [open, setOpen] = useState(openStudent || null);
  const [due, setDue] = useState(() => localInput(new Date(devoir.due_at)));
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setCopies(await copiesOf(devoir.id));
    } catch (e) {
      toast.error(e.message);
      setCopies([]);
    }
  }, [devoir.id]);
  useEffect(() => {
    load();
  }, [load]);
  const reload = async () => {
    await Promise.all([load(), onChanged()]);
  };

  const ready = (copies || []).filter((c) => c.graded_at && !c.returned_at);
  const returnAll = async () => {
    setBusy(true);
    try {
      // Des traits ajoutés après la note : la copie corrigée est renvoyée à jour.
      for (const c of ready) {
        const nb = findCorrection(notebooks, devoir.id, c.student_id, c.file_path);
        if (nb && nb.updatedAt > Date.parse(c.graded_at)) {
          await gradeCopy(devoir.id, c.student_id, { version: c.file_path, mark: c.mark, comment: c.comment, corrected: await copyToPdf(nb) });
        }
      }
      const n = await returnCopies(devoir.id);
      toast.success(`${n} copie${n > 1 ? 's' : ''} renvoyée${n > 1 ? 's' : ''}`);
      await reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const moveDue = async () => {
    try {
      await updateDevoir(devoir.id, { title: devoir.title, instructions: devoir.instructions, due: new Date(due).toISOString() });
      toast.success('Date limite changée');
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const remove = async () => {
    try {
      await deleteDevoir(devoir.id);
      toast.success('Devoir supprimé');
      await onChanged();
      onClose();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <Sheet title={devoir.title} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2">
        <CountdownBadge state={teacherState(devoir, now)} />
        <span className="type-footnote text-ui-label-2">{devoir.class_name} · {formatDate(devoir.due_at)}</span>
      </div>
      {devoir.instructions ? <p className="mt-3 whitespace-pre-wrap type-body">{devoir.instructions}</p> : null}
      {devoir.archived ? (
        <p className="mt-3 rounded-2xl bg-ui-fill/10 px-4 py-3 type-footnote">
          Classe archivée : les copies et les notes sont conservées. Restaure la classe dans JokkoNote pour recevoir de nouvelles remises.
        </p>
      ) : null}

      <h3 className="mt-5 type-headline">
        Copies {copies ? `(${copies.filter((c) => c.file_path).length} sur ${copies.length})` : ''}
      </h3>
      {copies === null ? (
        <p className="mt-2 type-body text-ui-label-2">Chargement…</p>
      ) : !copies.length ? (
        <p className="mt-2 type-body text-ui-label-2">Aucun élève dans cette classe.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {copies.map((c) => (
            <CopyRow
              key={`${c.student_id}:${c.file_path}:${c.graded_at}`}
              devoir={devoir}
              copy={c}
              open={open === c.student_id}
              onToggle={() => setOpen((o) => (o === c.student_id ? null : c.student_id))}
              onReload={reload}
            />
          ))}
        </ul>
      )}
      {ready.length ? (
        <ActionButton variant="primary" className="mt-3 w-full" onClick={returnAll} disabled={busy}>
          {busy ? 'Envoi…' : `Renvoyer les copies notées (${ready.length})`}
        </ActionButton>
      ) : null}

      {devoir.archived ? null : <div className="mt-6 flex flex-wrap items-end gap-2 border-t border-ui-separator/70 pt-4">
        <label className="min-w-0 flex-1 basis-52 type-footnote text-ui-label-2">Date limite
          <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
        </label>
        <ActionButton variant="secondary" onClick={moveDue} disabled={!due || new Date(due).getTime() === Date.parse(devoir.due_at)}>Changer</ActionButton>
      </div>}
      <ActionButton variant="destructive" className="mt-3" onClick={() => setDeleting(true)}>Supprimer le devoir</ActionButton>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Supprimer « ${devoir.title} » ?`}
        description="Les copies, les notes et les corrections de la classe seront effacées pour tout le monde."
        confirmLabel="Supprimer"
        onConfirm={remove}
      />
    </Sheet>
  );
};

export default TeacherDevoirSheet;
