import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import ActionButton from './ui/action-button';
import Icon from './ui/icon';
import SeniaName from './SeniaName';
import { cn } from '@/lib/utils';
import {
  PROVIDERS,
  clearByok,
  detectProvider,
  loadByok,
  maskKey,
  onByokChange,
  saveByok,
  testByokKey,
} from '../lib/senia/byok';

const STEPS = [
  'Crée une clé API chez ton fournisseur d’IA (lien ci-dessous).',
  'Copie la clé.',
  'Colle-la ici : SeNia reconnaît le fournisseur tout seul.',
];

/** Rubrique « Connecte ton IA » : la clé reste sur cet appareil et n'est jamais envoyée à SeNote. */
const ByokSettings = () => {
  const [saved, setSaved] = useState(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState('gemini');

  useEffect(() => {
    let alive = true;
    const refresh = () => loadByok().then((v) => alive && setSaved(v));
    refresh();
    const off = onByokChange(refresh);
    return () => {
      alive = false;
      off();
    };
  }, []);

  const detected = detectProvider(value);
  const provider = detected ? PROVIDERS[detected] : null;

  const submit = async (e) => {
    e.preventDefault();
    if (!detected || busy) return;
    setBusy(true);
    try {
      await testByokKey(detected, value.trim());
      await saveByok(detected, value);
      setValue('');
      toast.success(`${PROVIDERS[detected].name} connecté`, { description: 'Active « Utiliser mon IA » dans SeNia pour qu’elle réponde.' });
    } catch (err) {
      toast.error('Clé non enregistrée', { description: err?.message || 'Réessaie.' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await clearByok();
    toast('Clé supprimée de cet appareil');
  };

  if (saved) {
    const p = PROVIDERS[saved.provider];
    return (
      <div className="space-y-3">
        <p className="type-body font-semibold text-ui-label">{p.name} est connecté</p>
        <p className="type-footnote text-ui-label-2">
          Clé {maskKey(saved.key)}. Dans <SeniaName />, l’interrupteur « Utiliser mon IA » fait répondre ta clé. Éteint, SeNia répond
          avec son service gratuit, et ta clé ne prend le relais que si ton quota du jour est atteint ou s’il est saturé. Une pastille
          indique quand c’est ta clé. Les frais éventuels sont facturés par {p.name}.
        </p>
        <ActionButton variant="destructive" onClick={remove}>
          Supprimer la clé
        </ActionButton>
        <p className="type-caption text-ui-label-3">
          La clé est gardée sur cet appareil seulement. Elle n’est jamais envoyée à SeNote ni sauvegardée sur Drive.
        </p>
      </div>
    );
  }

  const g = PROVIDERS[guide];
  return (
    <div className="space-y-4">
      <p className="type-footnote text-ui-label-2">
        Utilise ton propre compte d’IA : à la demande (interrupteur dans <SeniaName />), ou en secours quand ton quota du jour est atteint
        ou que le service est saturé. Tes messages partent alors directement chez ton fournisseur.
      </p>
      <ol className="space-y-1.5">
        {STEPS.map((s, i) => (
          <li key={s} className="flex gap-2 type-footnote text-ui-label">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-500/15 type-caption font-semibold text-brand-700 dark:text-brand-200">
              {i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>

      <div role="radiogroup" aria-label="Fournisseur" className="grid grid-cols-3 gap-1 rounded-2xl bg-ui-fill/15 p-1">
        {Object.values(PROVIDERS).map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={guide === p.id}
            onClick={() => setGuide(p.id)}
            className={cn(
              'min-h-11 rounded-xl px-1 type-footnote font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
              guide === p.id ? 'bg-ui-surface text-ui-label shadow-sm' : 'text-ui-label-2'
            )}
          >
            {p.name}
          </button>
        ))}
      </div>
      <p className="type-footnote text-ui-label-2">{g.keyHint}</p>
      <a
        href={g.keyUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 type-footnote font-semibold text-brand-600 dark:text-brand-400"
      >
        Créer ma clé {g.name} <Icon icon={ExternalLink} size="menu" />
      </a>

      <form onSubmit={submit} className="space-y-2">
        <label className="block">
          <span className="mb-1 block type-footnote text-ui-label-2">Ta clé</span>
          <input
            type="password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="Colle ta clé ici"
            className="field-input h-12 w-full rounded-xl bg-ui-fill/10 px-3 font-mono text-sm text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
          />
        </label>
        {value.trim() ? (
          <p className={cn('type-footnote', provider ? 'text-ui-label' : 'text-ui-destructive')} role="status">
            {provider ? `Clé ${provider.name} reconnue.` : 'Clé non reconnue : elle doit venir de Gemini, ChatGPT (OpenAI) ou Claude.'}
          </p>
        ) : null}
        <ActionButton type="submit" variant="primary" disabled={!provider || busy}>
          {busy ? 'Vérification…' : 'Tester et enregistrer'}
        </ActionButton>
      </form>
      <p className="type-caption text-ui-label-3">
        La clé est gardée sur cet appareil seulement et n’est jamais envoyée à SeNote. Le fournisseur te facture ce que tu utilises (Gemini a un palier gratuit).
      </p>
    </div>
  );
};

export default ByokSettings;
