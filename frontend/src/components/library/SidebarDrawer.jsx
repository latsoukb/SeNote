import React, { useCallback, useEffect } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { releaseTarget, SPRING, SPRING_MOMENTUM } from '@/lib/motion';

const WIDTH = 288;

/**
 * Barre latérale en portrait (spec section 2) : elle passe par-dessus la grille.
 * - Elle s'ouvre par le bouton, ou en glissant depuis le bord gauche (elle suit le doigt).
 * - On la referme en la faisant glisser vers la gauche : l'élan décide.
 * - Toutes les animations partent de la position affichée (interruptibles).
 * Masquée à partir de 1024 px de large (paysage) : la barre y est fixe.
 */
const SidebarDrawer = ({ open, onOpenChange, children }) => {
  const x = useMotionValue(open ? 0 : -WIDTH);
  const scrimOpacity = useTransform(x, [-WIDTH, 0], [0, 1]);

  useEffect(() => {
    const controls = animate(x, open ? 0 : -WIDTH, open ? SPRING : SPRING_MOMENTUM);
    return () => controls.stop();
  }, [open, x]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onOpenChange(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  /** Fin d'un glissement : l'élan choisit entre ouvert (0) et fermé (-WIDTH). */
  const settle = useCallback(
    (velocityX) => {
      const { target } = releaseTarget(x.get(), velocityX, [-WIDTH, 0], 0.99);
      const nextOpen = target === 0;
      // Même état qu'avant : relancer l'animation à la main (l'effet ne repartira pas).
      if (nextOpen === open) animate(x, target, { ...SPRING_MOMENTUM, velocity: velocityX });
      onOpenChange(nextOpen);
    },
    [x, open, onOpenChange]
  );

  return (
    <div className="lg:hidden">
      {/* Bord gauche : glisser vers la droite ouvre la barre, en suivant le doigt. */}
      {!open ? (
        <motion.div
          aria-hidden="true"
          className="fixed bottom-0 left-0 top-24 z-30 w-4"
          style={{ touchAction: 'pan-y' }}
          onPan={(_, info) => x.set(Math.min(0, Math.max(-WIDTH, -WIDTH + info.offset.x)))}
          onPanEnd={(_, info) => settle(info.velocity.x)}
        />
      ) : null}
      <motion.div
        aria-hidden="true"
        className="fixed inset-0 z-40 bg-black/30"
        style={{ opacity: scrimOpacity, pointerEvents: open ? 'auto' : 'none' }}
        onClick={() => onOpenChange(false)}
      />
      <motion.aside
        role="dialog"
        aria-modal={open}
        aria-label="Navigation de la bibliothèque"
        aria-hidden={!open}
        inert={!open}
        drag="x"
        dragConstraints={{ left: -WIDTH, right: 0 }}
        dragElastic={{ left: 0, right: 0.04 }}
        dragMomentum={false}
        onDragEnd={(_, info) => settle(info.velocity.x)}
        style={{ x, width: WIDTH, touchAction: 'pan-y' }}
        className="material-panel fixed bottom-0 left-0 top-0 z-50 rounded-r-3xl pt-[env(safe-area-inset-top,0px)]"
      >
        {children}
      </motion.aside>
    </div>
  );
};

export default SidebarDrawer;
