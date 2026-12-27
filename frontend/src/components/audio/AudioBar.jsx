import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Pause, Play, Pointer, Square, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import ActionButton from '../ui/action-button';
import BottomSheet from '../ui/bottom-sheet';
import ConfirmDialog from '../ui/confirm-dialog';
import IconButton from '../ui/icon-button';
import { formatSeconds, timelineOf, writtenAt } from '../../lib/audio/timeline';
import { deleteRecording, listRecordings, readRecordingBlob } from '../../lib/audio/store';
import { startRecording, stopRecording, togglePause, useRecording } from '../../lib/audio/recorder';
import { setPageMarks } from '../../lib/pageMarks';

const titleOf = (rec) => new Date(rec.startedAt).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const Bar = ({ children, label }) => (
  <div role="group" aria-label={label} className="material-panel pointer-events-auto flex w-full max-w-md items-center gap-1 rounded-2xl p-1.5 text-ui-label">
    {children}
  </div>
);

/** Écoute : ce qui s'écrivait s'allume sur la page ; toucher un mot fait entendre ce moment. */
const Player = ({ rec, pages, onPage, onClose }) => {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [pointing, setPointing] = useState(true); // toucher un mot ; coupé, on écrit en écoutant
  const measuring = useRef(false);
  const [url, setUrl] = useState(null);
  const timeline = useMemo(() => timelineOf(rec, pages), [rec, pages]);
  const line = useRef(timeline);
  line.current = timeline;
  const goPage = useRef(onPage);
  goPage.current = onPage;

  useEffect(() => {
    let alive = true;
    let made = null;
    readRecordingBlob(rec)
      .then((blob) => {
        if (!alive) return;
        if (!blob.size) throw new Error('vide');
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => {
        if (!alive) return;
        toast.error('Cet enregistrement ne peut pas être relu');
        onClose();
      });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [rec]); // eslint-disable-line react-hooks/exhaustive-deps

  const seek = useCallback((second, play) => {
    const el = audio.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(rec.duration, second));
    setNow(el.currentTime);
    if (play) el.play().catch(() => {});
  }, [rec.duration]);

  // Repère posé sur la page : seulement quand les traits allumés changent.
  const shown = useRef('');
  useEffect(() => {
    const onTap = (stroke) => {
      const hit = line.current.find((t) => t.id === stroke.id);
      if (hit) seek(hit.second - 1, true);
      else toast('Rien n’a été enregistré pendant ce trait', { id: 'audio-no-sound' });
    };
    const current = playing || now > 0 ? writtenAt(line.current, now) : null;
    const key = `${current?.pageId || '-'}:${current ? [...current.ids].join() : ''}:${pointing}`;
    if (shown.current === key) return;
    const pageChanged = current && !shown.current.startsWith(`${current.pageId}:`);
    shown.current = key;
    setPageMarks({ audio: { current, onTap: pointing ? onTap : null } });
    if (pageChanged && playing) goPage.current(current.pageId);
  }, [now, playing, seek, pointing]);
  useEffect(() => () => {
    shown.current = '';
    setPageMarks({ audio: null });
  }, []);

  return (
    <Bar label="Écoute">
      <audio
        ref={audio}
        src={url || undefined}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          // Son enregistré en direct : sans durée écrite, le navigateur doit le parcourir une fois avant de pouvoir s'y déplacer.
          if (Number.isFinite(e.currentTarget.duration)) return;
          measuring.current = true;
          e.currentTarget.currentTime = 1e7;
        }}
        onTimeUpdate={(e) => {
          if (measuring.current) {
            measuring.current = false;
            e.currentTarget.currentTime = 0;
          } else setNow(e.currentTarget.currentTime);
        }}
      />
      <IconButton
        icon={playing ? Pause : Play}
        label={playing ? 'Pause' : 'Écouter'}
        disabled={!url}
        onClick={() => (playing ? audio.current.pause() : audio.current.play().catch(() => toast.error('Lecture impossible sur cet appareil')))}
      />
      <input
        type="range"
        min={0}
        max={Math.max(1, Math.ceil(rec.duration))}
        step={1}
        value={Math.min(now, rec.duration)}
        onChange={(e) => seek(Number(e.target.value))}
        aria-label="Position dans l’enregistrement"
        aria-valuetext={formatSeconds(now)}
        className="h-11 min-w-0 flex-1 accent-brand-600"
      />
      <span className="shrink-0 px-1 type-footnote tabular-nums text-ui-label-2">{formatSeconds(now)} / {formatSeconds(rec.duration)}</span>
      <IconButton icon={Pointer} label="Toucher un mot pour l’entendre (coupé : écrire en écoutant)" active={pointing} onClick={() => setPointing((v) => !v)} />
      <IconButton icon={X} label="Fermer l’écoute" onClick={onClose} />
    </Bar>
  );
};

/** Enregistrement et écoute d'un cours, liés à ce qui s'écrit. La liste s'ouvre depuis le menu du cahier. */
const AudioBar = ({ notebookId, pages, top, sheetOpen, onSheetOpenChange, onPage, canRecord }) => {
  const live = useRecording();
  const mine = live?.notebookId === notebookId;
  const [list, setList] = useState([]);
  const [listening, setListening] = useState(null);
  const [starting, setStarting] = useState(false);
  const [doomed, setDoomed] = useState(null);

  const refresh = useCallback(() => listRecordings(notebookId).then(setList).catch(() => setList([])), [notebookId]);
  useEffect(() => {
    if (sheetOpen) refresh();
  }, [sheetOpen, refresh]);
  useEffect(() => setListening(null), [notebookId]);

  const ended = (rec, error) => {
    if (error) toast.error('Enregistrement arrêté', { description: 'Il n’y a plus assez de place sur cet appareil. Le début est gardé.' });
    else toast('Enregistrement terminé', { description: rec ? formatSeconds(rec.duration) : undefined });
    refresh();
  };

  const start = async () => {
    setStarting(true);
    try {
      await startRecording(notebookId, ended);
      setListening(null);
      onSheetOpenChange(false);
    } catch (err) {
      toast.error('Enregistrement impossible', { description: err.message });
    } finally {
      setStarting(false);
    }
  };

  const stop = async () => {
    const rec = await stopRecording();
    if (rec) toast.success('Enregistrement gardé', { description: `${formatSeconds(rec.duration)}, sur cet appareil.`, action: { label: 'Écouter', onClick: () => setListening(rec) } });
    refresh();
  };

  return (
    <>
      {mine || listening ? (
        <div className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-3 max-sm:pr-16 sm:px-20" style={{ top: top + 8 }}>
          {mine ? (
            <Bar label="Enregistrement en cours">
              <span className="flex min-h-11 min-w-0 flex-1 items-center gap-2 pl-2 type-callout font-semibold" role="status">
                <Mic size={20} aria-hidden="true" className={live.paused ? 'text-ui-label-2' : 'text-ui-destructive'} />
                {live.paused ? 'En pause' : 'Enregistre'}
              </span>
              <span className="px-2 type-callout tabular-nums">{formatSeconds(live.seconds)}</span>
              <IconButton icon={live.paused ? Mic : Pause} label={live.paused ? 'Reprendre' : 'Mettre en pause'} onClick={togglePause} />
              <IconButton icon={Square} label="Arrêter et garder" onClick={stop} />
            </Bar>
          ) : (
            <Player key={listening.id} rec={listening} pages={pages} onPage={onPage} onClose={() => setListening(null)} />
          )}
        </div>
      ) : null}

      <BottomSheet
        open={sheetOpen}
        onOpenChange={onSheetOpenChange}
        title="Son du cours"
        description="Enregistre pendant que tu écris, puis touche un mot pour réentendre ce moment."
        footer={
          canRecord ? (
            <ActionButton variant="primary" icon={Mic} disabled={starting || Boolean(live)} onClick={start}>
              {live ? 'Enregistrement en cours' : 'Enregistrer'}
            </ActionButton>
          ) : null
        }
      >
        <div className="pb-4">
          <p className="type-callout text-ui-label-2">Demande d’abord l’accord de la personne qui parle. Le son reste sur cet appareil : il n’est ni envoyé, ni sauvegardé dans Drive.</p>
          <ul className="mt-3 divide-y divide-ui-separator">
            {list.filter((r) => !mine || r.duration > 0).map((rec) => (
              <li key={rec.id} className="flex items-center">
                <button
                  type="button"
                  disabled={mine}
                  onClick={() => {
                    setListening(rec);
                    onSheetOpenChange(false);
                  }}
                  className="min-h-14 min-w-0 flex-1 rounded-xl py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-40"
                >
                  <span className="block type-callout font-semibold first-letter:uppercase">{titleOf(rec)}</span>
                  <span className="block type-footnote tabular-nums text-ui-label-2">{formatSeconds(rec.duration)}</span>
                </button>
                <IconButton icon={Trash2} size="menu" label="Supprimer cet enregistrement" disabled={mine} onClick={() => setDoomed(rec)} className="text-ui-label-2" />
              </li>
            ))}
          </ul>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={Boolean(doomed)}
        onOpenChange={(o) => !o && setDoomed(null)}
        title="Supprimer cet enregistrement ?"
        description="Le son est effacé de cet appareil. Ton écriture reste."
        confirmLabel="Supprimer"
        onConfirm={async () => {
          const rec = doomed;
          setDoomed(null);
          if (listening?.id === rec.id) setListening(null);
          await deleteRecording(rec.id).catch(() => toast.error('Suppression impossible. Réessaie.'));
          refresh();
        }}
      />
    </>
  );
};

export default AudioBar;
