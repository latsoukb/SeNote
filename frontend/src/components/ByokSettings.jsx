import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardPaste, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import ActionButton from './ui/action-button';
import Icon from './ui/icon';
import SeniaName from './SeniaName';
import { cn } from '@/lib/utils';
import { PROVIDERS, clearByok, detectProvider, loadByok, maskKey, onByokChange, saveByok, testByokKey } from '../lib/senia/byok';

const Step = ({ n, title, children }) => (
  <li className="flex gap-3">
    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-500/15 type-footnote font-semibold text-brand-700 dark:text-brand-200">
      {n}
    </span>
    <div className="min-w-0 flex-1 space-y-2">
      <p className="type-body font-semibold leading-7 text-ui-label">{title}</p>
      {children}
    </div>
  </li>
);

/** Rubrique « Connecte Gemini » : la clé reste sur cet appareil et n'est jamais envoyée à SeNote. */
const ByokSettings = () => {
  const [saved, setSaved] = useState(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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

  const valid = Boolean(detectProvider(value));

  const change = (text) => {
    setValue(text);
    setError('');
  };

  const paste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) return change(text);
    } catch {
      /* lecture du presse-papiers refusée ou absente : on explique comment coller à la main */
    }
    setError('Impossible de coller automatiquement : appuie longuement dans la case, puis choisis « Coller ».');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await testByokKey(value);
      await saveByok('gemini', value);
      setValue('');
      toast.success('Gemini est connecté', { description: 'Active « Passer à Gemini » dans SeNia pour qu’il réponde.' });
    } catch (err) {
      setError(err?.message || 'Le test n’a pas abouti. Réessaie.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    await clearByok();
    toast('Clé supprimée de cet appareil');
  };

  if (saved) {
    return (
      <div className="space-y-3">
        <p className="flex items-center gap-2 type-body font-semibold text-ui-label">
          <Icon icon={CheckCircle2} size="bar" className="text-brand-600 dark:text-brand-400" /> Gemini est connecté
        </p>
        <p className="type-footnote text-ui-label-2">
          Clé {maskKey(saved.key)}. Dans <SeniaName />, allume « Passer à Gemini » pour que Gemini réponde avec ta clé. Éteint, SeNia
          répond avec son service gratuit, et ta clé prend le relais seulement si ton quota du jour est atteint ou si le service est
          saturé. Une pastille « Gemini » indique quand c’est ta clé.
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

  return (
    <div className="space-y-5">
      <p className="type-footnote text-ui-label-2">
        Gemini est l’IA de Google. Avec ta clé gratuite, <SeniaName /> continue de répondre quand ton quota du jour est atteint. Il te faut
        un compte Google.
      </p>

      <ol className="space-y-5">
        <Step n={1} title="Crée ta clé">
          <p className="type-footnote text-ui-label-2">
            Ouvre Google AI Studio, connecte-toi avec Google et accepte les conditions. Touche « Create API key » (Créer une clé API). Si une
            clé est déjà affichée, garde-la. Ne mets pas de carte bancaire.
          </p>
          <a
            href={PROVIDERS.gemini.keyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-brand-500/15 px-4 type-footnote font-semibold text-brand-700 outline-none focus-visible:ring-2 focus-visible:ring-brand-500 dark:text-brand-200"
          >
            Ouvrir Google AI Studio <Icon icon={ExternalLink} size="menu" />
          </a>
        </Step>
        <Step n={2} title="Copie la clé">
          <p className="type-footnote text-ui-label-2">
            Touche le bouton de copie à côté de la clé. Elle commence par « AQ. » ou « AIza ». Puis reviens ici.
          </p>
        </Step>
        <Step n={3} title="Colle-la ici">
          <div className="flex gap-2">
            <input
              type="password"
              form="byok-form"
              aria-label="Ta clé Gemini"
              value={value}
              onChange={(e) => change(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="Ta clé Gemini"
              className="field-input h-12 min-w-0 flex-1 rounded-xl bg-ui-fill/10 px-3 font-mono text-sm text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
            />
            <ActionButton variant="secondary" onClick={paste}>
              <Icon icon={ClipboardPaste} size="menu" /> Coller
            </ActionButton>
          </div>
          {value.trim() ? (
            <p className={cn('type-footnote', valid ? 'text-ui-label' : 'text-ui-destructive')} role="status">
              {valid ? 'C’est bien une clé Gemini.' : 'Ce n’est pas une clé Gemini complète. Recopie-la : elle commence par « AQ. » ou « AIza ».'}
            </p>
          ) : null}
        </Step>
        <Step n={4} title="Teste">
          <form id="byok-form" onSubmit={submit} className="space-y-2">
            <ActionButton type="submit" variant="primary" disabled={!valid || busy}>
              {busy ? 'Test en cours…' : 'Tester ma clé'}
            </ActionButton>
            {error ? (
              <p className="type-footnote text-ui-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </form>
          <p className="type-footnote text-ui-label-2">Si le test réussit, la clé est enregistrée. C’est fini.</p>
        </Step>
      </ol>

      <p className="type-caption text-ui-label-3">
        La clé est gardée sur cet appareil seulement et n’est jamais envoyée à SeNote. Google réserve ces clés aux 18 ans et plus, et peut
        relire et réutiliser ce que tu envoies avec une clé gratuite : n’écris rien de personnel.
      </p>
    </div>
  );
};

export default ByokSettings;
