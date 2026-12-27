import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowUp, AudioLines, FileImage, FileText, GraduationCap, MoreHorizontal, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSenia } from '../../context/SeniaContext';
import { CYCLES, LEVELS, SERIES, levelInfo } from '../../lib/senia/storage';
import { isSeniaLive } from '../../lib/senia';
import { useAuth } from '../../context/AuthContext';
import { useAccountRole } from '../../context/AccountRoleContext';
import { isPublicEdition } from '../../lib/edition';
import { useEntitlement } from '../../context/EntitlementContext';
import { useSettingsLauncher } from '../TabletShell';
import IconButton from '../ui/icon-button';
import Icon from '../ui/icon';
import ActionButton from '../ui/action-button';
import SeniaName from '../SeniaName';
import AttachMenu from './AttachMenu';
import AttachmentTray from './AttachmentTray';
import NotebookPagePicker from './NotebookPagePicker';
import VoiceButton from './VoiceButton';
import ProviderPill from './ProviderPill';
import ToggleSwitch from '../ui/toggle-switch';
import { LIMITS, prepareFile, transcriptAttachment } from '../../lib/senia/attachments';
import { transcribeAudio } from '../../lib/senia/transcribe';
import { toast } from 'sonner';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
import { completePartialMarkdown } from '../../lib/senia/markdown';
import { userMessage } from '../../lib/userMessage';

// Le rendu markdown (et KaTeX) n'est chargé qu'à la première réponse affichée, en édition publique.
const Markdown = React.lazy(() => import('./Markdown'));

/** Texte de SeNia qui s'écrit progressivement (sauf si l'appareil demande moins d'animations). */
const RevealText = ({ text, streaming, onDone, markdown = false }) => {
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

  const visible = text.slice(0, shown);
  if (!markdown) return <>{visible}</>;
  const source = shown < text.length ? completePartialMarkdown(visible) : visible;
  return (
    <React.Suspense fallback={<span className="whitespace-pre-wrap">{visible}</span>}>
      <Markdown text={source} />
    </React.Suspense>
  );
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

/** Choix du niveau : le cycle, puis la classe (et la série au lycée). */
export const LevelPicker = ({ value, onChange, compact = false }) => {
  const [cycle, setCycle] = useState(levelInfo(value?.level)?.cycle || null);
  const [levelId, setLevelId] = useState(value?.level || null);
  const [series, setSeries] = useState(value?.series || null);
  const lycee = levelInfo(levelId)?.cycle === 'lycee';
  const complete = levelId && (!lycee || series);

  useEffect(() => {
    if (compact && complete) onChange({ level: levelId, series: lycee ? series : null });
  }, [compact, complete, levelId, series, lycee]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickCycle = (id) => {
    setCycle(id);
    // « Autre » n'a pas de classe : il est choisi d'un seul geste.
    setLevelId(id === 'autre' ? 'autre' : levelInfo(levelId)?.cycle === id ? levelId : null);
    if (id !== 'lycee') setSeries(null);
  };

  const chip = (selected) =>
    cn(
      'min-h-11 rounded-xl px-4 type-callout font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
      selected ? 'bg-brand-600 text-white' : 'bg-ui-fill/15 text-ui-label'
    );

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Niveau" className="flex flex-wrap gap-2">
        {CYCLES.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={cycle === c.id} onClick={() => pickCycle(c.id)} className={chip(cycle === c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      {cycle && cycle !== 'autre' ? (
        <div>
          <p className="mb-2 type-footnote text-ui-label-2">Ta classe</p>
          <div role="radiogroup" aria-label="Classe" className="flex flex-wrap gap-2">
            {LEVELS.filter((l) => l.cycle === cycle).map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={levelId === l.id} onClick={() => setLevelId(l.id)} className={chip(levelId === l.id)}>
                {l.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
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
/** Bouton sous le message « SeNia se repose » : ouvre l'écran de la clé. */
const SaturatedActions = () => {
  const { openSettings, settingsDialog } = useSettingsLauncher();
  return (
    <div className="mt-2">
      <ActionButton variant="primary" onClick={() => openSettings('ia')}>
        Connecte Gemini
      </ActionButton>
      {settingsDialog}
    </div>
  );
};

/** Boutons sous le message « quota atteint » ; Premium n’existe que dans l’édition publique. */
const QuotaActions = ({ premium }) => {
  const { openPremium } = useEntitlement();
  const { openSettings, settingsDialog } = useSettingsLauncher();
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {premium ? (
        <ActionButton variant="primary" onClick={() => openPremium('account')}>
          Passer à Premium
        </ActionButton>
      ) : null}
      <ActionButton variant={premium ? 'secondary' : 'primary'} onClick={() => openSettings('ia')}>
        Connecter Gemini
      </ActionButton>
      {settingsDialog}
    </div>
  );
};

const SeniaConversation = ({ onAttachPage, onClose, className, showHeader = true }) => {
  const publicEdition = isPublicEdition();
  const live = isSeniaLive(useAuth().user);
  const student = useAccountRole().account?.role === 'student';
  const {
    current,
    level,
    levelLocked,
    ownProvider,
    useOwnAi,
    setUseOwnAi,
    setLevel,
    send,
    pending,
    quotaLeft,
    newConversation,
    finishStreaming,
  } = useSenia();
  const [draft, setDraft] = useState('');
  const [page, setPage] = useState(null); // édition école : { image, preview }
  const [attachments, setAttachments] = useState([]); // édition publique
  const [pendingFiles, setPendingFiles] = useState([]); // lectures en cours : { id, name, step }
  const [pickerOpen, setPickerOpen] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const { premium, openPremium } = useEntitlement();
  const draftRef = useRef(null);
  const [editingLevel, setEditingLevel] = useState(false);
  const listRef = useRef(null);
  const messages = current?.messages || [];
  // Pastille à côté du nom : la clé répond (interrupteur), ou vient de répondre en secours.
  const last = [...messages].reverse().find((m) => m.role === 'senia');
  const pill = !live ? null : useOwnAi && ownProvider ? ownProvider : last?.fallback ? last.provider : null;

  // Garder le dernier message visible.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, pending]);

  const submit = async (e) => {
    e?.preventDefault();
    if (pending || pendingFiles.length || (!draft.trim() && !page && !attachments.length)) return;
    const text = draft;
    const attached = page;
    const files = attachments;
    setDraft('');
    setPage(null);
    setAttachments([]);
    await send(live ? { text, attachments: files } : { text, page: attached });
  };

  const room = () => LIMITS.files - attachments.length - pendingFiles.length;

  const addAttachment = (a) => setAttachments((prev) => [...prev, a].slice(0, LIMITS.files));

  /** Lit les fichiers choisis ; un audio est transcrit (Premium) avant d'être joint. */
  const addFiles = async (files) => {
    const free = room();
    if (free <= 0) {
      toast.error(`${LIMITS.files} pièces jointes au maximum par message.`);
      return;
    }
    if (files.length > free) toast(`Seules ${free} pièce${free > 1 ? 's' : ''} jointe${free > 1 ? 's' : ''} ont été ajoutée${free > 1 ? 's' : ''}.`, { description: `Maximum : ${LIMITS.files} par message.` });
    await Promise.all(
      files.slice(0, free).map(async (file) => {
        const id = `p${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
        const setStep = (step) => setPendingFiles((prev) => prev.map((p) => (p.id === id ? { ...p, step } : p)));
        setPendingFiles((prev) => [...prev, { id, name: file.name, step: 'Lecture…' }]);
        try {
          let item = await prepareFile(file);
          if (item.kind === 'audio') {
            if (!premium) {
              openPremium('audio');
              return;
            }
            setStep('Transcription…');
            item = transcriptAttachment(item, await transcribeAudio(item.file, item.name));
          }
          addAttachment(item);
        } catch (e) {
          toast.error('Fichier non joint', { description: userMessage(e, 'Impossible de lire ce fichier.') });
        } finally {
          setPendingFiles((prev) => prev.filter((p) => p.id !== id));
        }
      })
    );
  };

  const addPageShot = (shot) => {
    if (room() <= 0) {
      toast.error(`${LIMITS.files} pièces jointes au maximum par message.`);
      return;
    }
    addAttachment({ id: `pg${Date.now()}`, kind: 'page', name: shot.name || 'Page de cahier', image: shot.image, preview: shot.preview });
  };

  const attachCurrentPage = async () => {
    if (!onAttachPage || attaching) return;
    setAttaching(true);
    try {
      addPageShot({ ...(await onAttachPage()), name: 'Page affichée' });
    } finally {
      setAttaching(false);
    }
  };

  const insertVoiceText = (text) => {
    setDraft((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
    requestAnimationFrame(() => draftRef.current?.focus());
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

  // Un élève indique son niveau avant d'écrire (sauf s'il est fixé par sa classe) ; pour les autres comptes il est facultatif.
  const needsLevel = !levelLocked && (editingLevel || (!level && (!live || student)));

  return (
    <div className={cn('flex min-h-0 flex-col text-ui-label', className)}>
      {showHeader ? (
        <div className="flex h-14 shrink-0 items-center gap-1 px-2">
          <div className="min-w-0 flex-1 px-2">
            <p className="type-headline leading-tight"><SeniaName />{pill ? <ProviderPill provider={pill} /> : null}</p>
            <p className="truncate type-caption text-ui-label-2">
              Ton répétiteur{level ? ` · ${levelLabel(level)}` : ''}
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
              {levelLocked ? null : (
                <MenuItem icon={GraduationCap} onSelect={() => setEditingLevel(true)}>
                  {level ? 'Changer de niveau' : 'Indiquer mon niveau'}
                </MenuItem>
              )}
            </MenuContent>
          </Menu>
          {onClose ? <IconButton icon={X} label="Fermer SeNia" onClick={onClose} /> : null}
        </div>
      ) : null}

      {live && ownProvider ? (
        <label className="mx-3 mb-2 flex min-h-11 shrink-0 cursor-pointer items-center justify-between gap-3 rounded-xl bg-ui-fill/10 px-3">
          <span className="type-footnote font-medium">Passer à Gemini</span>
          <ToggleSwitch checked={useOwnAi} onCheckedChange={setUseOwnAi} />
        </label>
      ) : null}

      {!live ? (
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
                  Écris ta question ou joins ta page. SeNia ne donne pas la solution : il explique, donne des indices et vérifie ta réponse.
                </p>
              </div>
            ) : null}
            {messages.map((m) =>
              m.role === 'eleve' ? (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-500/15 px-3.5 py-2.5 dark:bg-brand-400/20">
                    {m.previews?.length ? (
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {m.previews.map((src, i) => (
                          <img key={i} src={src} alt="Image jointe" className="h-16 max-w-[7rem] rounded-md bg-white object-cover shadow-[0_0_0_0.5px_rgb(0_0_0/0.15)]" />
                        ))}
                      </div>
                    ) : null}
                    {m.files?.length ? (
                      <ul className="mb-2 space-y-1">
                        {m.files.map((f, i) => (
                          <li key={i} className="flex items-center gap-1.5 type-caption text-ui-label-2">
                            <Icon icon={f.fromAudio ? AudioLines : FileText} size="menu" />
                            <span className="truncate">{f.name}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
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
                    <p className="mb-0.5 type-caption font-semibold text-ui-label">
                      <SeniaName />
                      {m.via === 'byok' ? <ProviderPill provider={m.provider} /> : null}
                    </p>
                    {live ? (
                      <div className="type-body">
                        <RevealText
                          markdown
                          text={m.text}
                          streaming={m.streaming}
                          onDone={() => finishStreaming(current.id, m.id)}
                        />
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap type-body">
                        <RevealText
                          text={m.text}
                          streaming={m.streaming}
                          onDone={() => finishStreaming(current.id, m.id)}
                        />
                      </p>
                    )}
                    {live && m.kind === 'quota' ? <QuotaActions premium={publicEdition} /> : null}
                    {live && m.kind === 'saturated' ? <SaturatedActions /> : null}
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
            {!live && page ? (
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
                      <Icon icon={X} size="menu" />
                    </span>
                  </button>
                </div>
                <p className="type-caption text-ui-label-2">Ta page partira avec ton prochain message.</p>
              </div>
            ) : null}
            {live ? <AttachmentTray attachments={attachments} pending={pendingFiles} onRemove={(id) => setAttachments((prev) => prev.filter((x) => x.id !== id))} /> : null}
            <div className="relative flex items-end gap-1">
              {live ? (
                <AttachMenu
                  onFiles={addFiles}
                  onPickNotebookPage={() => setPickerOpen(true)}
                  onAttachCurrentPage={onAttachPage ? attachCurrentPage : undefined}
                  disabled={quotaLeft === 0}
                />
              ) : onAttachPage ? (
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
                  ref={draftRef}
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
                  className={cn(live && 'field-input', 'max-h-32 min-h-11 w-full resize-none rounded-2xl bg-ui-fill/10 px-3.5 py-2.5 type-body text-ui-label outline-none placeholder:text-ui-label-3 focus-visible:ring-2 focus-visible:ring-brand-500')}
                />
              </label>
              {publicEdition ? <VoiceButton onText={insertVoiceText} disabled={pending || quotaLeft === 0} /> : null}
              <IconButton
                type="submit"
                icon={ArrowUp}
                label="Envoyer"
                disabled={pending || pendingFiles.length > 0 || (!draft.trim() && !page && !attachments.length)}
                className="bg-brand-600 text-white disabled:bg-ui-fill/20 disabled:text-ui-label-3 active:bg-brand-700"
              />
            </div>
          </form>
        </>
      )}
      {live ? <NotebookPagePicker open={pickerOpen} onOpenChange={setPickerOpen} onPick={addPageShot} /> : null}
    </div>
  );
};

export default SeniaConversation;
