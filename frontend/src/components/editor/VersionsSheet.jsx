import React, { useEffect, useState } from 'react';
import { ArrowLeft, History } from 'lucide-react';
import { toast } from 'sonner';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import Icon from '../ui/icon';
import { paperColor } from '../../lib/paper';
import { render } from '../../lib/senia/pageSnapshot';
import { contentSignature, keepVersion, listVersions, readVersion } from '../../lib/versions';

const PREVIEW_PAGES = 12;
const dayOf = (at) => {
  const d = new Date(at);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (d.toDateString() === yesterday.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
};
const hourOf = (at) => new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

const Preview = ({ page, number }) => {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    render(page, 360, 0.75).then((url) => alive && setSrc(url)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [page]);
  return (
    <figure>
      <div className="aspect-[1/1.414] overflow-hidden rounded-lg border border-ui-separator" style={{ backgroundColor: paperColor(page) }}>
        {src ? <img src={src} alt={`Page ${number}`} className="h-full w-full object-contain" /> : null}
      </div>
      <figcaption className="pt-1 text-center type-caption text-ui-label-2">{number}</figcaption>
    </figure>
  );
};

/** Versions précédentes du cahier : regarder, puis remettre. L'état présent est toujours gardé avant. */
const VersionsSheet = ({ open, onOpenChange, notebook, onRestore }) => {
  const [versions, setVersions] = useState(null);
  const [chosen, setChosen] = useState(null); // { meta, sections }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    setChosen(null);
    setVersions(null);
    let alive = true;
    // L'état présent d'abord.
    keepVersion(notebook)
      .catch(() => {})
      .then(() => listVersions(notebook.id))
      // La ligne « maintenant » n'est pas montrée. Un cahier tout juste vidé n'en a pas : sa dernière version reste visible.
      .then((list) => alive && setVersions(list[0]?.sig === contentSignature(notebook) ? list.slice(1) : list))
      .catch(() => alive && setVersions([]));
    return () => {
      alive = false;
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const look = async (meta) => {
    try {
      const data = await readVersion(meta.id);
      if (!data) throw new Error('absente');
      setChosen({ meta, sections: data.sections });
    } catch {
      toast.error('Cette version ne peut pas être relue');
    }
  };

  const restore = async () => {
    setBusy(true);
    try {
      if (await onRestore(chosen.sections, chosen.meta)) onOpenChange(false);
    } catch {
      toast.error('Version non restaurée', { description: 'Rien n’a changé dans le cahier. Réessaie.' });
    } finally {
      setBusy(false);
    }
  };

  const pages = chosen ? chosen.sections.flatMap((s) => s.pages || []) : [];
  const groups = [];
  (versions || []).forEach((v) => {
    const day = dayOf(v.at);
    if (groups[groups.length - 1]?.day !== day) groups.push({ day, items: [] });
    groups[groups.length - 1].items.push(v);
  });

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={chosen ? `${dayOf(chosen.meta.at)}, ${hourOf(chosen.meta.at)}` : 'Versions précédentes'}
      description={chosen ? 'Le cahier tel qu’il était à ce moment.' : 'Gardées sur cet appareil pendant que tu écris.'}
      footer={
        chosen ? (
          <>
            <ActionButton icon={ArrowLeft} onClick={() => setChosen(null)}>Retour</ActionButton>
            <ActionButton variant="primary" disabled={busy} onClick={restore}>Restaurer cette version</ActionButton>
          </>
        ) : null
      }
    >
      {chosen ? (
        <>
          <div className="grid grid-cols-2 gap-3 pb-3 sm:grid-cols-3">
            {pages.slice(0, PREVIEW_PAGES).map((p, i) => <Preview key={p.id} page={p} number={i + 1} />)}
          </div>
          {pages.length > PREVIEW_PAGES ? <p className="pb-3 type-footnote text-ui-label-2">Et {pages.length - PREVIEW_PAGES} autres pages.</p> : null}
        </>
      ) : versions && !groups.length ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center text-ui-label-2">
          <Icon icon={History} size="empty" />
          <p className="max-w-xs type-callout">Pas encore de version plus ancienne. SeNote en garde une toutes les dix minutes d’écriture.</p>
        </div>
      ) : (
        <div className="space-y-4 pb-4">
          {groups.map((g) => (
            <section key={g.day}>
              <h3 className="type-headline first-letter:uppercase">{g.day}</h3>
              <ul className="divide-y divide-ui-separator">
                {g.items.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      onClick={() => look(v)}
                      className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      <span className="type-callout tabular-nums">{hourOf(v.at)}</span>
                      <span className="type-footnote text-ui-label-2">{v.pages} page{v.pages > 1 ? 's' : ''}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </BottomSheet>
  );
};

export default VersionsSheet;
