import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ShieldCheck } from 'lucide-react';
import ActionButton from '../ui/action-button';
import EmptyState from '../ui/empty-state';
import { closeReport, decideDocument, documentUrl, fetchOverview } from '../../lib/admin/api';
import { formatDate } from '../../lib/devoirs/status';
import { userMessage } from '../../lib/userMessage';

/** Liste groupée à la manière d'iOS : une carte, des lignes séparées d'un filet. */
const Group = ({ title, empty, children }) => (
  <section className="mb-6">
    {title ? <h2 className="mb-2 px-1 type-footnote font-semibold uppercase tracking-wide text-ui-label-2">{title}</h2> : null}
    {React.Children.count(children) ? (
      <ul className="divide-y divide-ui-separator/60 overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">{children}</ul>
    ) : (
      <p className="rounded-2xl bg-ui-fill/10 px-4 py-6 text-center type-callout text-ui-label-2">{empty}</p>
    )}
  </section>
);

const Row = ({ title, detail, more, children }) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
    <div className="min-w-0 flex-1 basis-48">
      <p className="break-words type-headline">{title}</p>
      {detail ? <p className="break-all type-footnote text-ui-label-2">{detail}</p> : null}
      {more ? <p className="mt-0.5 break-words type-footnote">{more}</p> : null}
    </div>
    {children ? <div className="flex flex-wrap justify-end gap-2">{children}</div> : null}
  </li>
);

/** Écran réservé à l'administrateur : documents et comptes signalés. */
const AdminView = () => {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await fetchOverview());
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key, action, done) => {
    setBusy(key);
    try {
      await action();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(userMessage(e, 'Impossible pour le moment. Réessaie.'));
    }
    await load();
    setBusy('');
  };

  const openDocument = async (path) => {
    // Fenêtre ouverte pendant le geste : ouverte après l'attente, le navigateur la bloquerait.
    const win = window.open('', '_blank');
    try {
      const url = await documentUrl(path);
      if (win) win.location = url;
      else window.location.assign(url);
    } catch (e) {
      win?.close();
      toast.error(e.message);
    }
  };

  if (!data) {
    return error ? (
      <EmptyState icon={ShieldCheck} title="Signalements indisponibles" action={<ActionButton variant="primary" onClick={load}>Réessayer</ActionButton>}>
        {error}
      </EmptyState>
    ) : (
      <p className="type-body text-ui-label-2">Chargement…</p>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      {error ? <p role="status" className="mb-3 type-footnote">{error} <button type="button" className="underline" onClick={load}>Réessayer</button></p> : null}
      <Group title="Documents à vérifier" empty="Aucun document à vérifier.">
        {data.documents.map((d) => (
          <Row key={d.id} title={d.title} detail={`Déposé par ${d.author || 'un compte supprimé'}`} more={d.reasons.length ? `Signalé : ${d.reasons.join(' · ')}` : 'En attente de vérification'}>
            <ActionButton variant="plain" onClick={() => openDocument(d.file_path)}>Lire</ActionButton>
            <ActionButton variant="secondary" disabled={Boolean(busy)} onClick={() => act(d.id, () => decideDocument(d.id, false), 'Document retiré')}>Retirer</ActionButton>
            <ActionButton variant="primary" disabled={Boolean(busy)} onClick={() => act(d.id, () => decideDocument(d.id, true), 'Document publié')}>Publier</ActionButton>
          </Row>
        ))}
      </Group>
      <Group title="Comptes signalés" empty="Aucun compte signalé.">
        {data.accounts.map((p) => (
          <Row key={p.id} title={p.reported || 'Compte supprimé'} detail={`Signalé par ${p.reporter || 'un compte supprimé'} · ${formatDate(p.created_at)}`} more={p.reason}>
            <ActionButton variant="secondary" disabled={Boolean(busy)} onClick={() => act(p.id, () => closeReport(p.id), 'Signalement classé')}>Classer</ActionButton>
          </Row>
        ))}
      </Group>
    </div>
  );
};

export default AdminView;
