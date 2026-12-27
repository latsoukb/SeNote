import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import ActionButton from '../ui/action-button';
import Sheet, { field } from './Sheet';
import { createDevoir, teacherClasses } from '../../lib/devoirs/api';
import { toPdfFile } from '../../lib/devoirs/files';
import { JOKKONOTE_URL } from '../../lib/roles';

const pad = (n) => String(n).padStart(2, '0');
/** Valeur d'un champ `datetime-local`, à l'heure de l'appareil. */
export const localInput = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const inAWeek = () => {
  const d = new Date(Date.now() + 7 * 86_400_000);
  d.setHours(18, 0, 0, 0);
  return localInput(d);
};

const NewDevoirSheet = ({ userId, onClose, onCreated }) => {
  const [classes, setClasses] = useState(null);
  const [form, setForm] = useState({ classId: '', title: '', instructions: '', due: inAWeek(), max: '20' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));

  useEffect(() => {
    teacherClasses()
      .then((list) => {
        setClasses(list);
        setForm((f) => ({ ...f, classId: f.classId || list[0]?.id || '' }));
      })
      .catch((e) => {
        toast.error(e.message);
        setClasses([]);
      });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    const due = new Date(form.due);
    if (!form.title.trim()) return toast.error('Donne un titre.');
    if (!(due.getTime() > Date.now())) return toast.error('La date limite doit être dans le futur.');
    const max = Number(form.max);
    if (!(max >= 1 && max <= 1000)) return toast.error('Choisis un barème entre 1 et 1000.');
    setBusy(true);
    try {
      await createDevoir(userId, {
        classId: form.classId,
        title: form.title,
        instructions: form.instructions,
        due: due.toISOString(),
        file: file ? await toPdfFile(file) : null,
        fileName: file?.name,
        max,
      });
      toast.success('Devoir envoyé à la classe');
      onCreated();
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Sheet title="Nouveau devoir" onClose={onClose}>
      {classes === null ? (
        <p className="type-body text-ui-label-2">Chargement de tes classes…</p>
      ) : !classes.length ? (
        <p className="type-body">
          Tu n’as pas encore de classe.{' '}
          <a className="font-semibold text-brand-600 dark:text-brand-300" href={JOKKONOTE_URL} target="_blank" rel="noreferrer">Crée-la dans JokkoNote</a>, puis reviens ici.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <label className="block type-footnote text-ui-label-2">Classe
            <select value={form.classId} onChange={change('classId')} className={field}>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.members.length} élève{c.members.length > 1 ? 's' : ''})</option>)}
            </select>
          </label>
          <label className="block type-footnote text-ui-label-2">Titre
            <input value={form.title} onChange={change('title')} maxLength={120} required className={field} />
          </label>
          <label className="block type-footnote text-ui-label-2">Consignes
            <textarea value={form.instructions} onChange={change('instructions')} maxLength={4000} rows={4} className={`${field} py-2`} />
          </label>
          <label className="block type-footnote text-ui-label-2">Document (PDF ou image, facultatif)
            <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFile(e.target.files?.[0] || null)} className={`${field} py-2.5`} />
          </label>
          <div className="flex flex-wrap gap-3">
            <label className="min-w-0 flex-1 basis-52 type-footnote text-ui-label-2">Date limite
              <input type="datetime-local" value={form.due} onChange={change('due')} required className={field} />
            </label>
            <label className="w-24 type-footnote text-ui-label-2">Noté sur
              <input inputMode="numeric" value={form.max} onChange={change('max')} className={field} />
            </label>
          </div>
          <ActionButton type="submit" variant="primary" disabled={busy} className="w-full">
            {busy ? 'Envoi…' : 'Envoyer à la classe'}
          </ActionButton>
        </form>
      )}
    </Sheet>
  );
};

export default NewDevoirSheet;
