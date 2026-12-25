import React, { useState } from 'react';
import { toast } from 'sonner';
import BottomSheet from '../ui/bottom-sheet';
import ActionButton from '../ui/action-button';
import { useAuth } from '../../context/AuthContext';
import { publish, PUBLISH_LICENCES } from '../../lib/bibliotheque/shared';
import { GENRES, RANGS } from '../../lib/bibliotheque/rangement';
import { userMessage } from '../../lib/userMessage';

const field = 'h-11 w-full rounded-xl bg-ui-fill/15 px-3 type-body text-ui-label outline-none focus-visible:ring-2 focus-visible:ring-brand-500';
const Field = ({ label, children }) => (
  <label className="mb-3 block">
    <span className="mb-1 block type-footnote font-semibold text-ui-label-2">{label}</span>
    {children}
  </label>
);

const RESULTS = {
  published: ['Document publié', 'Il est visible dans la Bibliothèque.'],
  review: ['Document reçu', 'Une personne va le vérifier avant sa publication.'],
  rejected: ['Document refusé', 'Il ne peut pas être publié dans une bibliothèque scolaire.'],
};

/** Proposer un PDF : fiche complète, droit confirmé, puis filtre automatique et vérification humaine. */
const PublishSheet = ({ open, onOpenChange, matieres, onSent }) => {
  const { user } = useAuth();
  const [info, setInfo] = useState({ titre: '', niveau: '', matiere: '', annee: '', genre: 'cours', source: '', licence: '' });
  const [file, setFile] = useState(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setInfo((v) => ({ ...v, [key]: e.target.value }));
  const year = info.annee === '' || (Number(info.annee) >= 1990 && Number(info.annee) <= 2100);
  const ready = file && agree && year && info.titre.trim().length >= 4 && info.source.trim().length >= 3 && info.niveau && info.matiere && info.licence;

  const send = async () => {
    setBusy(true);
    try {
      const status = await publish(user.id, file, info);
      const [title, description] = RESULTS[status] || RESULTS.review;
      (status === 'rejected' ? toast.error : toast.success)(title, { description });
      onSent();
      onOpenChange(false);
    } catch (e) {
      toast.error('Envoi impossible', { description: userMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={(v) => !busy && onOpenChange(v)}
      title="Proposer un document"
      description="Il sera lu par une IA, puis par une personne au moindre doute. Ton nom n’est pas affiché."
      footer={
        <>
          <ActionButton onClick={() => onOpenChange(false)} disabled={busy}>Annuler</ActionButton>
          <ActionButton variant="primary" onClick={send} disabled={!ready || busy}>{busy ? 'Envoi…' : 'Envoyer'}</ActionButton>
        </>
      }
    >
      <Field label="Fichier PDF (10 Mo au plus)">
        <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full type-footnote file:mr-3 file:h-11 file:rounded-full file:border-0 file:bg-ui-fill/15 file:px-4 file:text-ui-label" />
      </Field>
      <Field label="Titre">
        <input value={info.titre} onChange={set('titre')} maxLength={160} className={field} />
      </Field>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Field label="Niveau">
          <select value={info.niveau} onChange={set('niveau')} className={field}>
            <option value="">Choisir</option>
            {RANGS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </Field>
        <Field label="Matière">
          <select value={info.matiere} onChange={set('matiere')} className={field}>
            <option value="">Choisir</option>
            {matieres.map((m) => <option key={m.id} value={m.id}>{m.libelle}</option>)}
          </select>
        </Field>
        <Field label="Année (facultatif)">
          <input value={info.annee} onChange={set('annee')} inputMode="numeric" maxLength={4} aria-invalid={!year} className={field} />
        </Field>
        <Field label="Nature">
          <select value={info.genre} onChange={set('genre')} className={field}>
            {Object.entries(GENRES).filter(([id]) => id !== 'article').map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Source (auteur, établissement, organisme)">
        <input value={info.source} onChange={set('source')} maxLength={200} className={field} />
      </Field>
      <Field label="Droit de le partager">
        <select value={info.licence} onChange={set('licence')} className={field}>
          <option value="">Choisir</option>
          {PUBLISH_LICENCES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </Field>
      <label className="flex min-h-11 items-start gap-3 type-footnote">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" />
        J’ai le droit de publier ce document et il ne contient aucune information personnelle. Il pourra être retiré.
      </label>
    </BottomSheet>
  );
};

export default PublishSheet;
