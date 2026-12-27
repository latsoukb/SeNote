import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Bell, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import ActionButton from '../ui/action-button';
import ConfirmDialog from '../ui/confirm-dialog';
import EmptyState from '../ui/empty-state';
import { useAccountRole } from '../../context/AccountRoleContext';
import { closeReport, decideDocument, decideTeacher, documentUrl, fetchOverview, revokeTeacher } from '../../lib/admin/api';
import { enablePush, PUSH_CHANGE, pushState } from '../../lib/push/push';
import { levelInfo } from '../../lib/senia/storage';
import { formatDate } from '../../lib/devoirs/status';
import { userMessage } from '../../lib/userMessage';

const PUBLIC_URL = 'https://senote-20v.pages.dev';

const NOTICE = {
  off: 'Reçois une notification à chaque nouvelle demande, sur cet appareil.',
  install: 'Sur iPhone ou iPad, ajoute d’abord SeNote à l’écran d’accueil (Partager), puis reviens ici.',
  denied: 'Les notifications sont bloquées pour ce site : autorise-les dans les réglages du navigateur.',
  unsupported: `Pour être prévenu à chaque demande, ouvre ${PUBLIC_URL.replace('https://', '')} avec ce compte et active les notifications.`,
};

const Notifications = () => {
  const [state, setState] = useState(pushState);
  useEffect(() => {
    const read = () => setState(pushState());
    window.addEventListener(PUSH_CHANGE, read);
    return () => window.removeEventListener(PUSH_CHANGE, read);
  }, []);
  if (state === 'on') return null;
  const enable = async () => {
    try {
      setState(await enablePush());
    } catch (e) {
      toast.error(userMessage(e, 'Notifications impossibles sur cet appareil.'));
    }
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-ui-fill/10 px-4 py-3">
      <Bell size={20} aria-hidden="true" className="shrink-0 text-ui-label-2" />
      <p className="min-w-0 flex-1 basis-56 type-footnote">{NOTICE[state]}</p>
      {state === 'off' ? <ActionButton variant="primary" onClick={enable}>Activer</ActionButton> : null}
    </div>
  );
};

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

const levelText = (c) => [levelInfo(c.level)?.label || c.level, c.series].filter(Boolean).join(' ') || 'Niveau libre';
const count = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

/** Écran réservé à l'administrateur : demandes, enseignants, classes, signalements. */
const AdminView = () => {
  const { refresh: refreshAccount, account } = useAccountRole();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('requests');
  const [busy, setBusy] = useState('');
  const [revoking, setRevoking] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await fetchOverview());
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);
  // `requests` change quand une demande arrive (notification, retour sur l'app) : la liste est relue.
  useEffect(() => {
    load();
  }, [load, account?.requests]);

  const act = async (key, action, done) => {
    setBusy(key);
    try {
      await action();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(userMessage(e, 'Impossible pour le moment. Réessaie.'));
    }
    await Promise.all([load(), refreshAccount()]);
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
      <EmptyState icon={ShieldCheck} title="Administration indisponible" action={<ActionButton variant="primary" onClick={load}>Réessayer</ActionButton>}>
        {error}
      </EmptyState>
    ) : (
      <p className="type-body text-ui-label-2">Chargement…</p>
    );
  }

  const tabs = [
    ['requests', 'Demandes', data.requests.length],
    ['teachers', 'Enseignants', data.teachers.length],
    ['classes', 'Classes', data.classes.length],
    ['reports', 'Signalements', data.documents.length + data.accounts.length],
  ];

  return (
    <div className="mx-auto w-full max-w-3xl">
      <Notifications />
      <div role="tablist" aria-label="Administration" className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-ui-fill/10 p-1 sm:grid-cols-4">
        {tabs.map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn('min-h-11 rounded-xl px-2 type-footnote font-semibold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-brand-500', tab === id ? 'bg-ui-surface shadow-sm' : 'text-ui-label-2')}
          >
            {label}{n ? ` · ${n}` : ''}
          </button>
        ))}
      </div>
      {error ? <p role="status" className="mb-3 type-footnote">{error} <button type="button" className="underline" onClick={load}>Réessayer</button></p> : null}

      {tab === 'requests' ? (
        <>
          <Group title="En attente" empty="Aucune demande en attente.">
            {data.requests.map((r) => (
              <Row key={r.user_id} title={r.name} detail={r.email} more={`Demandé le ${formatDate(r.asked_at)}`}>
                <ActionButton variant="secondary" disabled={Boolean(busy)} onClick={() => act(r.user_id, () => decideTeacher(r.user_id, false), 'Demande refusée')}>Refuser</ActionButton>
                <ActionButton variant="primary" disabled={Boolean(busy)} onClick={() => act(r.user_id, () => decideTeacher(r.user_id, true), `${r.name} est enseignant`)}>Valider</ActionButton>
              </Row>
            ))}
          </Group>
          {data.rejected.length ? (
            <Group title="Refusées">
              {data.rejected.map((r) => (
                <Row key={r.user_id} title={r.name} detail={r.email}>
                  <ActionButton variant="secondary" disabled={Boolean(busy)} onClick={() => act(r.user_id, () => decideTeacher(r.user_id, true), `${r.name} est enseignant`)}>Valider</ActionButton>
                </Row>
              ))}
            </Group>
          ) : null}
        </>
      ) : null}

      {tab === 'teachers' ? (
        <Group empty="Aucun enseignant validé.">
          {data.teachers.map((t) => (
            <Row key={t.user_id} title={t.name} detail={t.email} more={`${count(t.classes, 'classe')} · validé le ${formatDate(t.approved_at)}`}>
              <ActionButton variant="secondary" disabled={Boolean(busy)} onClick={() => setRevoking(t)}>Retirer</ActionButton>
            </Row>
          ))}
        </Group>
      ) : null}

      {tab === 'classes' ? (
        <Group empty="Aucune classe.">
          {data.classes.map((c) => (
            <Row
              key={c.id}
              title={c.archived ? `${c.name} · archivée` : c.name}
              detail={`${c.teacher || 'Compte supprimé'} · ${levelText(c)}`}
              more={`${count(c.members, 'élève')} · ${count(c.devoirs, 'devoir')}`}
            />
          ))}
        </Group>
      ) : null}

      {tab === 'reports' ? (
        <>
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
        </>
      ) : null}

      <ConfirmDialog
        open={Boolean(revoking)}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={`Retirer la validation de ${revoking?.name} ?`}
        description="JokkoNote et la création de devoirs lui seront fermés. Ses classes, les devoirs et les copies sont conservés."
        confirmLabel="Retirer"
        onConfirm={() => act(revoking.user_id, () => revokeTeacher(revoking.user_id), 'Validation retirée')}
      />
    </div>
  );
};

export default AdminView;
