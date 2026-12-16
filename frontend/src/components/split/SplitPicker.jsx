import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Clock, FileText, WifiOff } from 'lucide-react';
import { useSplit } from '../../context/SplitContext';
import { typeLabel, useCatalogue } from '../../lib/bibliotheque/catalogue';
import { loadReferenceDoc } from '../../lib/split/referenceDocs';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import Icon from '../ui/icon';

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Choix du document à lire à côté du cahier (depuis l'éditeur). Les documents viennent de la
 * Bibliothèque ; ceux déjà ouverts sont proposés en premier et se rouvrent à la dernière page lue.
 */
const SplitPicker = ({ open, onOpenChange }) => {
  const { reference, recents, openReference, closeReference } = useSplit();
  const { status, data } = useCatalogue();
  const [query, setQuery] = useState('');
  const [step, setStep] = useState(null);
  const running = useRef(false);

  const matieres = useMemo(() => new Map((data?.matieres || []).map((m) => [m.id, m])), [data]);
  const catalogueDocs = data?.documents || [];
  const recentIds = new Set(recents.map((d) => d.id));
  const q = fold(query);
  const match = (d) => !q || fold(d.titre).includes(q) || fold(matieres.get(d.matiere)?.libelle).includes(q);
  const recentList = recents.filter(match);
  const others = catalogueDocs.filter((d) => !recentIds.has(d.id) && match(d));
  const busy = Boolean(step);

  const pick = async (doc) => {
    if (running.current) return;
    running.current = true;
    setStep({ phase: 'download', progress: 0 });
    try {
      const ref = await loadReferenceDoc(doc, setStep);
      openReference(doc, ref.pages);
      onOpenChange(false);
    } catch (err) {
      toast.error('Ouverture impossible', { description: err.message });
    } finally {
      running.current = false;
      setStep(null);
    }
  };

  const Row = ({ doc, recent }) => (
    <li className="border-b border-ui-separator/60 last:border-b-0">
      <button
        type="button"
        disabled={busy}
        onClick={() => pick(doc)}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left outline-none active:bg-ui-fill/10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 disabled:opacity-50"
      >
        <Icon icon={recent ? Clock : FileText} size="bar" className="text-ui-label-2" />
        <span className="min-w-0 flex-1">
          <span className="block truncate type-body text-ui-label">{doc.titre}</span>
          <span className="block truncate type-footnote text-ui-label-2">
            {[matieres.get(doc.matiere)?.libelle, doc.type ? typeLabel(doc.type) : null, doc.pages ? `${doc.pages} p.` : null]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      </button>
    </li>
  );

  const label =
    step?.phase === 'convert' ? `Préparation des pages… ${Math.round((step.progress || 0) * 100)} %` : `Téléchargement… ${Math.round((step?.progress || 0) * 100)} %`;

  return (
    <BottomSheet
      open={open}
      onOpenChange={(v) => !busy && onOpenChange(v)}
      title="Un document à côté du cahier"
      description="Il reste en lecture seule : il ne modifie ni ton cahier ni le document d’origine."
      footer={
        busy ? (
          <p className="w-full text-right type-footnote tabular-nums text-ui-label-2" role="status" aria-live="polite">
            {label}
          </p>
        ) : (
          <>
            {reference ? (
              <ActionButton
                onClick={() => {
                  closeReference();
                  onOpenChange(false);
                }}
              >
                Fermer le document ouvert
              </ActionButton>
            ) : null}
            <ActionButton onClick={() => onOpenChange(false)}>Annuler</ActionButton>
          </>
        )
      }
    >
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Chercher un document"
        aria-label="Chercher un document"
        className="mb-4 h-11 w-full rounded-xl bg-ui-fill/15 px-3 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
      />
      {status === 'error' && !catalogueDocs.length && !recentList.length ? (
        <p className="flex items-center gap-2 type-callout text-ui-label-2">
          <Icon icon={WifiOff} size="menu" />
          Connecte la tablette à Internet pour charger la Bibliothèque.
        </p>
      ) : null}
      {recentList.length ? (
        <>
          <p className="mb-2 type-footnote font-semibold text-ui-label-2">Ouverts récemment</p>
          <ul className="mb-5 overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
            {recentList.map((d) => (
              <Row key={d.id} doc={d} recent />
            ))}
          </ul>
        </>
      ) : null}
      {others.length ? (
        <>
          <p className="mb-2 type-footnote font-semibold text-ui-label-2">Bibliothèque</p>
          <ul className="overflow-hidden rounded-2xl bg-ui-surface shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
            {others.map((d) => (
              <Row key={d.id} doc={d} />
            ))}
          </ul>
        </>
      ) : null}
    </BottomSheet>
  );
};

export default SplitPicker;
