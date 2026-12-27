import React, { useEffect, useRef, useState } from 'react';
import { ImageOff, Loader2, Pause, Play, X } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import Icon from '../ui/icon';
import IconButton from '../ui/icon-button';
import { mediaUrl } from '../../lib/friends/media';
import { formatSeconds } from '../../lib/audio/timeline';

/** Un seul vocal à la fois. */
let playing = null;

export const Photo = ({ message, author }) => {
  const box = useRef(null);
  const [url, setUrl] = useState(null);
  const [gone, setGone] = useState(false);
  const [open, setOpen] = useState(false);
  const key = message.media_path || message.client_id;

  // Téléchargée seulement quand elle approche de l'écran.
  useEffect(() => {
    let alive = true;
    const load = () => mediaUrl(message).then((u) => alive && setUrl(u)).catch(() => alive && setGone(true));
    setGone(false);
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => {
        alive = false;
      };
    }
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      load();
    }, { rootMargin: '400px' });
    seen.observe(box.current);
    return () => {
      alive = false;
      seen.disconnect();
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const w = message.media_w || 4;
  const h = message.media_h || 3;
  const label = `Photo de ${author}`;
  return (
    <>
      <button
        ref={box}
        type="button"
        disabled={!url}
        onClick={() => setOpen(true)}
        aria-label={gone ? 'Photo indisponible' : `Agrandir : ${label}`}
        // Place réservée d'avance : le fil ne saute pas quand la photo arrive.
        style={{ aspectRatio: `${w} / ${h}`, width: Math.round(Math.min(280, (320 * w) / h)) }}
        className="flex min-h-16 min-w-24 max-w-full items-center justify-center overflow-hidden rounded-xl bg-ui-fill/15 outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        {url ? (
          <img src={url} alt={label} draggable={false} className="h-full w-full object-cover" />
        ) : gone ? (
          <span className="flex flex-col items-center gap-1 p-2 type-caption text-ui-label-2"><Icon icon={ImageOff} size="bar" />Photo indisponible</span>
        ) : (
          <Icon icon={Loader2} size="bar" className="animate-spin text-ui-label-2 motion-reduce:animate-none" />
        )}
      </button>
      {/* Les gestes de la photo agrandie ne remontent pas à la bulle (son appui long ouvrirait le menu). */}
      <span className="contents" onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent hideClose className="max-w-[min(96vw,60rem)] border-0 bg-transparent p-0 shadow-none">
          <DialogTitle className="sr-only">{label}</DialogTitle>
          <DialogDescription className="sr-only">Photo agrandie</DialogDescription>
          <img src={url || undefined} alt={label} className="mx-auto max-h-[88dvh] max-w-full rounded-xl object-contain" />
          <DialogClose asChild>
            <IconButton icon={X} label="Fermer la photo" className="absolute right-2 top-2 rounded-full bg-black/60 text-white" />
          </DialogClose>
        </DialogContent>
      </Dialog>
      </span>
    </>
  );
};

export const Voice = ({ message, author }) => {
  const audio = useRef(null);
  const [state, setState] = useState('idle'); // idle | loading | playing
  const [now, setNow] = useState(0);
  const total = message.media_seconds || 0;

  useEffect(() => () => {
    audio.current?.pause();
    if (playing === audio.current) playing = null;
  }, []);

  const toggle = async () => {
    if (state === 'playing') return audio.current.pause();
    if (!audio.current) {
      setState('loading');
      try {
        const el = new Audio(await mediaUrl(message));
        el.onplay = () => setState('playing');
        el.onpause = () => setState('idle');
        el.ontimeupdate = () => setNow(el.currentTime);
        el.onended = () => {
          el.currentTime = 0;
          setNow(0);
        };
        audio.current = el;
      } catch {
        setState('idle');
        return toast.error('Ce message vocal n’est plus disponible');
      }
    }
    if (playing && playing !== audio.current) playing.pause();
    playing = audio.current;
    try {
      await audio.current.play();
    } catch {
      setState('idle');
      toast.error('Cet appareil ne peut pas lire ce message vocal');
    }
    return undefined;
  };

  const done = total ? Math.min(100, (now / total) * 100) : 0;
  return (
    <div className="flex w-[13.5rem] max-w-full items-center gap-2 py-0.5" role="group" aria-label={`Message vocal de ${author}, ${formatSeconds(total)}`}>
      <IconButton
        icon={state === 'loading' ? Loader2 : state === 'playing' ? Pause : Play}
        label={state === 'playing' ? 'Pause' : 'Écouter le message vocal'}
        disabled={state === 'loading'}
        onClick={toggle}
        className="rounded-full bg-ui-fill/15"
      />
      <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ui-fill/30" aria-hidden="true">
        <div className="h-full rounded-full bg-brand-600 dark:bg-brand-400" style={{ width: `${done}%` }} />
      </div>
      <span className="shrink-0 type-caption tabular-nums text-ui-label-2">{formatSeconds(now || total)}</span>
    </div>
  );
};
