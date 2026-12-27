import React, { useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { Loader2, Mic } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import IconButton from '../ui/icon-button';
import Icon from '../ui/icon';
import { useEntitlement } from '../../context/EntitlementContext';
import { transcribeAudio } from '../../lib/senia/transcribe';
import { useVoiceRecorder } from '../../lib/senia/useVoiceRecorder';
import { capture } from '../../lib/pointer';
import { userMessage } from '../../lib/userMessage';

const MIN_SECONDS = 0.6;
/** Distance (px) au-delà de laquelle relâcher hors du bouton annule l'enregistrement. */
const CANCEL_DISTANCE = 48;

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Appuyer pour parler. Maintenir pour enregistrer, relâcher pour transcrire ; relâcher
 * loin du bouton annule. Le texte revient par `onText`, modifiable avant l'envoi.
 * Un compte gratuit est conduit à l'écran Premium (le serveur refuse aussi : 403).
 */
const VoiceButton = ({ onText, disabled }) => {
  const { premium, openPremium } = useEntitlement();
  const { recording, seconds, start, stop } = useVoiceRecorder();
  const reduceMotion = useReducedMotion();
  const [transcribing, setTranscribing] = useState(false);
  const [outside, setOutside] = useState(false);
  const holding = useRef(false);
  const button = useRef(null);

  const transcribe = async (result) => {
    if (!result) return;
    if (result.seconds < MIN_SECONDS) {
      toast('Maintiens le bouton pour parler', { description: 'Relâche quand tu as fini.' });
      return;
    }
    setTranscribing(true);
    try {
      onText(await transcribeAudio(result.blob, result.filename));
    } catch (e) {
      if (e?.code === 'premium') openPremium('voice');
      else toast.error('Transcription impossible', { description: userMessage(e) });
    } finally {
      setTranscribing(false);
    }
  };

  const begin = async () => {
    if (holding.current || transcribing) return;
    holding.current = true;
    const error = await start((auto) => {
      holding.current = false;
      transcribe(auto);
    });
    if (error) {
      holding.current = false;
      toast.error('Micro indisponible', { description: error });
    }
  };

  const end = async (keep) => {
    if (!holding.current) return;
    holding.current = false;
    setOutside(false);
    transcribe(await stop(keep));
  };

  const isOutside = (e) => {
    const r = button.current?.getBoundingClientRect();
    if (!r) return false;
    return (
      e.clientX < r.left - CANCEL_DISTANCE ||
      e.clientX > r.right + CANCEL_DISTANCE ||
      e.clientY < r.top - CANCEL_DISTANCE ||
      e.clientY > r.bottom + CANCEL_DISTANCE
    );
  };

  const keyHandlers = {
    onKeyDown: (e) => {
      if (!premium || e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return;
      e.preventDefault();
      begin();
    },
    onKeyUp: (e) => {
      if (e.key === ' ' || e.key === 'Enter') end(true);
    },
  };

  return (
    <>
      {recording || transcribing ? (
        <div
          role="status"
          aria-live="polite"
          className="material-panel absolute inset-x-0 bottom-full mb-2 flex min-h-11 items-center gap-3 rounded-2xl px-4 py-2"
        >
          {recording ? (
            <>
              <span
                aria-hidden="true"
                className={cn('h-2.5 w-2.5 shrink-0 rounded-full bg-ui-destructive', !reduceMotion && 'animate-pulse')}
              />
              <p className="min-w-0 flex-1 type-callout">
                <span className="font-semibold tabular-nums">{clock(seconds)}</span>
                <span className="text-ui-label-2">
                  {outside ? ' · Relâche pour annuler' : ' · Relâche pour transcrire'}
                </span>
              </p>
            </>
          ) : (
            <>
              <Icon icon={Loader2} size="menu" className={cn('text-ui-label-2', !reduceMotion && 'animate-spin')} />
              <p className="type-callout text-ui-label-2">Transcription en cours…</p>
            </>
          )}
        </div>
      ) : null}
      <IconButton
        ref={button}
        icon={Mic}
        label={premium ? 'Parler à SeNia : maintiens pour enregistrer' : 'Parler à SeNia (Premium)'}
        active={recording}
        disabled={disabled || transcribing}
        className="touch-none"
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (!premium) openPremium('voice');
        }}
        onPointerDown={(e) => {
          if (!premium || e.button > 0) return;
          capture(e.currentTarget, e.pointerId);
          begin();
        }}
        onPointerMove={(e) => {
          if (holding.current) setOutside(isOutside(e));
        }}
        onPointerUp={(e) => end(!isOutside(e))}
        onPointerCancel={() => end(false)}
        {...keyHandlers}
      />
    </>
  );
};

export default VoiceButton;
