import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Coffee, Pause, Timer, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SPRING } from '@/lib/motion';
import IconButton from '../ui/icon-button';
import ActionButton from '../ui/action-button';
import PomodoroControls, { CycleDots } from './PomodoroControls';
import PomodoroSheet from './PomodoroSheet';
import { PHASE_LABELS, formatClock, remainingMs, setNotebook } from '../../lib/pomodoro/engine';
import { dispatch, rememberNotebook, useNow, usePomodoro } from '../../lib/pomodoro/store';

const MORPH = {
  initial: { opacity: 0, scale: 0.9 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.9, transition: { duration: 0.12 } },
  transition: SPRING,
};

/**
 * La pastille de l'éditeur : un seul élément, en haut à droite (la paume repose en bas).
 * Un appui la déplie ; toucher ailleurs la referme sans avaler le geste, le trait s'écrit.
 */
const PomodoroPill = ({ notebookId, top = 0, hidden = false }) => {
  const { session } = usePomodoro();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const card = useRef(null);
  const layer = useRef(null);
  const now = useNow(session?.status === 'running');

  const activate = () => (session ? setOpen(true) : setSheet(true));

  // Stylet posé sur la pastille. Un appui bref l'ouvre, comme le doigt.
  // Un trait qui sort de la pastille est transmis au cahier, qui l'écrit à partir du point de pose.
  // Pendant l'appui, la couche laisse passer le stylet ; le doigt n'est pas concerné.
  const penPress = (e) => {
    if (e.pointerType !== 'pen' || e.button > 0) return;
    const TAP_SLOP = 8;
    const start = { x: e.clientX, y: e.clientY };
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: e.pointerId,
      pointerType: 'pen',
      isPrimary: e.isPrimary,
      button: 0,
      buttons: e.buttons,
      clientX: e.clientX,
      clientY: e.clientY,
      screenX: e.screenX,
      screenY: e.screenY,
      pressure: e.pressure,
      tiltX: e.tiltX,
      tiltY: e.tiltY,
      width: e.width,
      height: e.height,
    };
    const el = layer.current;
    let forwarded = false;
    el?.setAttribute('data-pen-through', '');
    const cleanup = () => {
      el?.removeAttribute('data-pen-through');
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
    };
    function move(m) {
      if (m.pointerId !== e.pointerId || forwarded) return;
      if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < TAP_SLOP) return;
      forwarded = true;
      // La couche est déjà transparente : le point sous la pose est l'élément du cahier.
      document.elementFromPoint(start.x, start.y)?.dispatchEvent(new PointerEvent('pointerdown', init));
    }
    function up(u) {
      if (u.pointerId !== e.pointerId) return;
      cleanup();
      if (!forwarded) activate();
    }
    function cancel(c) {
      if (c.pointerId !== e.pointerId) return;
      cleanup();
    }
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
  };

  // La session suit le cahier affiché.
  const sessionId = session?.id;
  useEffect(() => {
    rememberNotebook(notebookId);
    dispatch((state, at) => setNotebook(state, notebookId, at));
  }, [notebookId, sessionId]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => !card.current?.contains(e.target) && setOpen(false);
    const escape = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  useEffect(() => {
    if (!session) setOpen(false);
  }, [session]);

  if (hidden) return null;
  const clock = session ? formatClock(remainingMs(session, now)) : '';
  const icon = session?.status === 'paused' ? Pause : session?.phase === 'focus' ? Timer : Coffee;
  const PillIcon = icon;
  const status = session?.status === 'paused' ? 'en pause' : session?.status === 'waiting' ? 'à lancer' : '';

  return (
    <>
      {!sheet ? (
        // Pastille et carte dans la même case : pendant le fondu, l'une ne pousse pas l'autre.
        // (Pas de mode popLayout : il remplace la `ref` qui distingue la carte du reste de l'écran.)
        // Sans session, une pastille « Pomodoro » permet d'en lancer une depuis le cahier.
        <div ref={layer} className="pointer-events-none absolute right-3 z-30 grid items-start justify-items-end [&>*]:col-start-1 [&>*]:row-start-1" style={{ top: top + 10 }}>
          <AnimatePresence initial={false}>
            {open && session ? (
              <motion.div
                key="card"
                ref={card}
                {...MORPH}
                role="dialog"
                aria-label="Pomodoro"
                className="material-panel pointer-events-auto w-[19rem] origin-top-right select-none rounded-3xl p-3 text-ui-label"
              >
                <div className="flex items-start gap-2 pl-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 type-footnote font-semibold text-ui-label-2">
                      {PHASE_LABELS[session.phase]}
                      <CycleDots session={session} />
                    </p>
                    <p role="timer" className="text-[2.75rem] font-semibold leading-tight tracking-[-0.02em] tabular-nums">
                      {clock}
                    </p>
                  </div>
                  <IconButton icon={X} size="menu" label="Replier" onClick={() => setOpen(false)} />
                </div>
                <div className="mt-1">
                  <PomodoroControls session={session} compact />
                </div>
                <ActionButton
                  variant="plain"
                  className="mt-1 w-full"
                  onClick={() => {
                    setOpen(false);
                    setSheet(true);
                  }}
                >
                  Historique et réglages
                </ActionButton>
              </motion.div>
            ) : session ? (
              <motion.button
                key="pill"
                type="button"
                {...MORPH}
                whileTap={{ scale: 0.94 }}
                onPointerDown={penPress}
                onClick={() => setOpen(true)}
                aria-label={`Pomodoro, ${PHASE_LABELS[session.phase]} ${status}, ${clock} restantes. Ouvrir les commandes`}
                className={cn(
                  'material-panel pointer-events-auto flex h-11 origin-top-right select-none items-center gap-2 rounded-full pl-3.5 pr-4 text-ui-label outline-none',
                  'focus-visible:ring-2 focus-visible:ring-brand-500'
                )}
              >
                <PillIcon
                  size={17}
                  aria-hidden="true"
                  className={session.phase === 'focus' ? 'text-brand-600 dark:text-brand-400' : 'text-emerald-600 dark:text-emerald-400'}
                />
                <span className={cn('type-callout font-semibold tabular-nums', status && 'text-ui-label-2')}>{clock}</span>
              </motion.button>
            ) : (
              <motion.button
                key="idle"
                type="button"
                {...MORPH}
                whileTap={{ scale: 0.94 }}
                onPointerDown={penPress}
                onClick={() => setSheet(true)}
                aria-label="Ouvrir le Pomodoro"
                title="Pomodoro"
                className={cn(
                  'material-panel pointer-events-auto flex h-11 w-11 origin-top-right select-none items-center justify-center rounded-full text-ui-label outline-none',
                  'focus-visible:ring-2 focus-visible:ring-brand-500'
                )}
              >
                <Timer size={18} aria-hidden="true" className="text-ui-label-2" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      ) : null}
      <PomodoroSheet open={sheet} onOpenChange={setSheet} />
    </>
  );
};

export default PomodoroPill;
