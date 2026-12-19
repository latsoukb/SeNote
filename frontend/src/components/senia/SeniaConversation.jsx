import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowUp, FileImage, GraduationCap, MoreHorizontal, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSenia } from '../../context/SeniaContext';
import { LEVELS, SERIES, levelInfo } from '../../lib/senia/storage';
import { SENIA_MODE } from '../../lib/senia';
import { isPublicEdition } from '../../lib/edition';
import { useEntitlement } from '../../context/EntitlementContext';
import { useSettingsLauncher } from '../TabletShell';
import IconButton from '../ui/icon-button';
import ActionButton from '../ui/action-button';
import SeniaName from '../SeniaName';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';

/** Texte de SeNia qui s'écrit progressivement (sauf si l'appareil demande moins d'animations). */
const RevealText = ({ text, streaming, onDone }) => {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(streaming && !reduced ? 0 : text.length);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!streaming || reduced) {
      setShown(text.length);
      if (streaming) doneRef.current?.();
      return undefined;
    }
    let i = 0;
    const id = setInterval(() => {
      i = Math.min(text.length, i + 3);
      setShown(i);
      if (i >= text.length) {
        clearInterval(id);
        doneRef.current?.();
      }
    }, 18);
    return () => clearInterval(id);
  }, [text, streaming, reduced]);

  return <>{text.slice(0, shown)}</>;
};

const Thinking = () => (
  <div className="flex items-center gap-2 type-footnote text-ui-label-2" role="status">
    <span className="flex gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-pulse rounded-full bg-ui-label-3"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
    <SeniaName /> réfléchit…
  </div>
);

/** Choix du niveau (et de la série au lycée), demandé une seule fois (décision 2). */
export const LevelPicker = ({ value, onChange, compact = false }) => {
  const [levelId, setLevelId] = useState(value?.level || null);
  const [series, setSeries] = useState(value?.series || null);
  const lycee = levelInfo(levelId)?.cycle === 'lycee';
  const complete = levelId && (!lycee || series);

  useEffect(() => {
    if (compact && complete) onChange({ level: levelId, series: lycee ? series : null });
  }, [compact, complete, levelId, series, lycee]); // eslint-disable-line react-hooks/exhaustive-deps

  const chip = (selected) =>
    cn(
      'min-h-11 rounded-xl px-4 type-callout font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
      selected ? 'bg-brand-600 text-white' : 'bg-ui-fill/15 text-ui-label'
    );

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Niveau" className="flex flex-wrap gap-2">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={levelId === l.id}
            onClick={() => {
              setLevelId(l.id);
              if (l.cycle !== 'lycee') setSeries(null);
            }}
            className={chip(levelId === l.id)}
          >
            {l.label}
          </button>
        ))}
      </div>
      {lycee ? (
        <div>
          <p className="mb-2 type-footnote text-ui-label-2">Ta série</p>
          <div role="radiogroup" aria-label="Série" className="flex flex-wrap gap-2">
            {SERIES.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={series === s}
                onClick={() => setSeries(s)}
                className={chip(series === s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {!compact ? (
        <ActionButton
          variant="primary"
          disabled={!complete}
          onClick={() => onChange({ level: levelId, series: lycee ? series : null })}
        >
          Commencer
        </ActionButton>
      ) : null}
    </div>
  );
};

const levelLabel = (lv) => {
  const info = levelInfo(lv?.level);
  if (!info) return null;
  return lv.series ? `${info.label} ${lv.series}` : info.label;
};

/**
 * Conversation avec SeNia (spec section 3). Utilisée dans le panneau de l'écran
 * d'écriture (`onAttachPage` fourni) et dans la rubrique SeNia de la bibliothèque.
 */
/** Boutons sous le message « quota atteint » (édition publique). */
const QuotaActions = () => {
  const { openPremium } = useEntitlement();
  const { openSettings, settingsDialog } = useSettingsLauncher();
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <ActionButton variant="primary" onClick={() => openPremium('account')}>
        Passer à Premium
      </ActionButton>
      <ActionButton variant="secondary" onClick={() => openSettings('ia')}>
        Connecter mon IA
      </ActionButton>
      {settingsDialog}
    </div>
  );
};

const SeniaConversation = ({ onAttachPage, onClose, className, showHeader = true }) => {
  const publicEdition = isPublicEdition();
  const {
    current,
    level,
    setLevel,
    send,
    pending,
    quotaLeft,
    newConversation,
    finishStreaming,
  } = useSenia();
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(null); // { image, preview }
  const [attaching, setAttaching] = useState(false);
  const [editingLevel, setEditingLevel] = useState(false);
  const listRef = useRef(null);
  const messages = current?.messages || [];

  // Garder le dernier message visible.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, pending]);

  const submit = async (e) => {
    e?.preventDefault();
    if (pending || (!draft.trim() && !page)) return;
    const text = draft;
    const attached = page;
    setDraft('');
    setPage(null);
    await send({ text, page: attached });
  };

  const attach = async () => {
    if (!onAttachPage || attaching) return;
    setAttaching(true);
    try {
      setPage(await onAttachPage());
    } finally {
      setAttaching(false);
    }
  };

  // Édition publique : assistant libre, le niveau est facultatif et jamais demandé avant d'écrire.
  const needsLevel = publicEdition ? editingLevel : !level || editingLevel;

  return (
    <div className={cn('flex min-h-0 flex-col text-ui-label', className)}>
      {showHeader ? (
        <div className="flex h-14 shrink-0 items-center gap-1 px-2">
          <div className="min-w-0 flex-1 px-2">
            <p className="type-headline leading-tight"><SeniaName /></p>
            <p className="truncate type-caption text-ui-label-2">
              {publicEdition ? 'Ton assistant d’étude' : 'Ton répétiteur'}{level ? ` · ${levelLabel(level)}` : ''}
            </p>
          </div>
          <Menu>
            <MenuTrigger asChild>
              <IconButton icon={MoreHorizontal} label="Options de SeNia" />
            </MenuTrigger>
            <MenuContent align="end" className="w-[15rem]">
              <MenuItem icon={Plus} onSelect={newConversation}>
                Nouvelle conversation
              </MenuItem>
              <MenuItem icon={GraduationCap} onSelect={() => setEditingLevel(true)}>
                {publicEdition ? 'Indiquer mon niveau' : 'Changer de niveau'}
              </MenuItem>
            </MenuContent>
          </Menu>
          {onClose ? <IconButton icon={X} label="Fermer SeNia" onClick={onClose} /> : null}
        </div>
      ) : null}

      {SENIA_MODE === 'demo' ? (
        <p className="mx-3 mb-2 shrink-0 rounded-xl bg-amber-500/10 px-3 py-1.5 text-center type-caption font-semibold text-amber-800 dark:text-amber-200">
          Démonstration : réponses simulées
        </p>
      ) : null}

      {needsLevel ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <p className="type-headline">En quelle classe es-tu ?</p>
          <p className="mb-4 mt-1 type-callout text-ui-label-2">
            <SeniaName /> adapte ses explications à ton niveau. Tu pourras le changer dans Réglages.
          </p>
          <LevelPicker
            value={level}
            onChange={(v) => {
              setLevel(v);
              setEditingLevel(false);
            }}
          />
        </div>
      ) : (
        <>
          <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-2">
            {messages.length === 0 ? (
              <div className="px-2 py-6 text-center">
                <p className="type-headline">Sur quoi travailles-tu ?</p>
                <p className="mx-auto mt-1 max-w-xs type-callout text-ui-label-2">
                  {publicEdition
                    ? 'Pose ta question, demande un résumé ou une explication, ou joins ta page : SeNia t’aide sur toutes tes matières.'
                    : 'Écris ta question ou joins ta page. SeNia ne te donnera pas la réponse : il t’aide à la trouver toi-même.'}
                </p>
              </div>
            ) : null}
            {messages.map((m) =>
              m.role === 'eleve' ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-500/15 px-3.5 py-2.5 dark:bg-brand-400/20">
                    {m.pagePreview ? (
                      <img
                        src={m.pagePreview}
                        alt="Page jointe"
                        className="mb-2 w-28 rounded-md bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.15)]"
                      />
                    ) : m.pageRemoved ? (
                      <p className="mb-1 type-caption text-ui-label-2">Page jointe (aperçu supprimé)</p>
                    ) : null}
                    {m.text ? <p className="whitespace-pre-wrap type-body">{m.text}</p> : null}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="flex">
                  <div className="max-w-[88%] rounded-2xl rounded-bl-md bg-ui-surface px-3.5 py-2.5 shadow-[0_0_0_0.5px_hsl(var(--ui-separator))]">
                    <p className="mb-0.5 type-caption font-semibold text-ui-label"><SeniaName /></p>
                    <p className="whitespace-pre-wrap type-body">
                      <RevealText
                        text={m.text}
                        streaming={m.streaming}
                        onDone={() => finishStreaming(current.id, m.id)}
                      />
                    </p>
                    {publicEdition && m.kind === 'quota' ? <QuotaActions /> : null}
                  </div>
                </div>
              )
            )}
            {pending && messages[messages.length - 1]?.role !== 'senia' ? <Thinking /> : null}
          </div>

          <form onSubmit={submit} className="shrink-0 border-t border-ui-separator/60 px-3 pb-3 pt-2">
            {quotaLeft <= 5 ? (
              <p className="mb-1.5 type-caption text-ui-label-2">
                {quotaLeft > 0
                  ? `Il te reste ${quotaLeft} message${quotaLeft > 1 ? 's' : ''} aujourd’hui.`
                  : 'Plus de messages pour aujourd’hui : reviens demain.'}
              </p>
            ) : null}
            {page ? (
              <div className="mb-2 flex items-center gap-2">
                <div className="relative">
                  <img src={page.preview} alt="Aperçu de ta page" className="h-20 rounded-md bg-white shadow-[0_0_0_0.5px_rgb(0_0_0/0.15)]" />
                  <button
                    type="button"
                    onClick={() => setPage(null)}
                    aria-label="Retirer la page"
                    className="absolute -right-3 -top-3 flex h-11 w-11 items-center justify-center"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ui-label text-ui-surface shadow">
                      <X size={14} aria-hidden="true" />
                    </span>
                  </button>
                </div>
                <p className="type-caption text-ui-label-2">Ta page partira avec ton prochain message.</p>
              </div>
            ) : null}
            <div className="flex items-end gap-1">
              {onAttachPage ? (
                <IconButton
                  icon={FileImage}
                  label="Joindre ma page"
                  active={Boolean(page)}
                  disabled={attaching || quotaLeft === 0}
                  onClick={attach}
                />
              ) : null}
              <label className="min-w-0 flex-1">
                <span className="sr-only">Ton message à SeNia</span>
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      submit();
                    }
                  }}
                  rows={1}
                  placeholder={quotaLeft === 0 ? 'Reviens demain' : 'Écris ta question…'}
                  disabled={quotaLeft === 0 && messages.length > 0 && messages[messages.length - 1]?.kind === 'quota'}
                  className="max-h-32 min-h-11 w-full resize-none rounded-2xl bg-ui-fill/10 px-3.5 py-2.5 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500"
                />
              </label>
              <IconButton
                type="submit"
                icon={ArrowUp}
                label="Envoyer"
                disabled={pending || (!draft.trim() && !page)}
                className="bg-brand-600 text-white disabled:bg-ui-fill/20 disabled:text-ui-label-3 active:bg-brand-700"
              />
            </div>
          </form>
        </>
      )}
    </div>
  );
};

export default SeniaConversation;
