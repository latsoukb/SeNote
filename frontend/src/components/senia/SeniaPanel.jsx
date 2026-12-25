import React, { useEffect, useRef } from 'react';
import { animate, motion, useDragControls, useMotionValue } from 'framer-motion';
import { releaseTarget, SPRING, SPRING_MOMENTUM } from '@/lib/motion';
import { startPanelDrag } from '@/lib/panelDrag';
import SeniaConversation from './SeniaConversation';
import { isPublicEdition } from '../../lib/edition';

const GAP = 8;
const WIDTH = 380;

/**
 * Panneau SeNia de l'écran d'écriture (décision 6) :
 * - paysage : flotte à droite, par-dessus la page, sans voile (miroir du
 *   panneau des pages) ; se ferme en le faisant glisser vers la droite ;
 * - portrait : monte du bas sur environ la moitié de l'écran ; se ferme vers le bas.
 * On peut continuer à écrire sur la page pendant qu'il est ouvert.
 */
const SeniaPanel = ({ open, onOpenChange, top, wide, onAttachPage }) => {
  // Un décalage par axe, liés tous les deux dans les deux orientations : les échanger
  // à la rotation laissait la fermeture s'arrêter en route.
  const x = useMotionValue(wide ? 10000 : 0); // hors écran tant que la taille n'est pas connue
  const y = useMotionValue(wide ? 0 : 10000);
  const offset = wide ? x : y;
  // Portrait : le glissement de fermeture part de la poignée, pas de la conversation
  // (sinon faire défiler les messages fermerait le panneau).
  const dragControls = useDragControls();
  const hiddenOffset = wide ? WIDTH + GAP * 2 : (typeof window !== 'undefined' ? window.innerHeight : 1200);

  // La tablette tournée change d'axe et de course : le panneau se replace d'un coup,
  // sinon il reste affiché alors qu'il est fermé (et sa croix ne répond plus).
  const shownWide = useRef(wide);
  useEffect(() => {
    const target = open ? 0 : hiddenOffset;
    if (shownWide.current !== wide) {
      shownWide.current = wide;
      (wide ? y : x).jump(0);
      offset.jump(target);
      return undefined;
    }
    const controls = animate(offset, target, open ? SPRING : SPRING_MOMENTUM);
    return () => controls.stop();
  }, [open, wide, hiddenOffset, offset, x, y]);

  const settle = (velocity) => {
    const { target } = releaseTarget(offset.get(), velocity, [0, hiddenOffset], 0.99);
    const nextOpen = target === 0;
    if (nextOpen === open) animate(offset, target, { ...SPRING_MOMENTUM, velocity });
    onOpenChange(nextOpen);
  };

  const common = {
    'aria-label': isPublicEdition() ? 'SeNia, ton assistant d’étude' : 'SeNia, ton répétiteur',
    'aria-hidden': !open,
    inert: !open,
    dragMomentum: false,
    className: 'material-panel absolute z-30 flex flex-col overflow-hidden',
  };

  if (wide) {
    return (
      <motion.aside
        {...common}
        drag="x"
        dragListener={false}
        dragControls={dragControls}
        onPointerDown={startPanelDrag(dragControls)}
        dragConstraints={{ left: 0, right: hiddenOffset }}
        dragElastic={{ left: 0.04, right: 0 }}
        onDragEnd={(_, info) => settle(info.velocity.x)}
        style={{ x, y, width: WIDTH, top: top + GAP, right: GAP, bottom: GAP, touchAction: 'pan-y' }}
        className={`${common.className} rounded-2xl`}
      >
        <SeniaConversation onAttachPage={onAttachPage} onClose={() => onOpenChange(false)} className="h-full" />
      </motion.aside>
    );
  }

  return (
    <motion.aside
      {...common}
      drag="y"
      dragListener={false}
      dragControls={dragControls}
      dragConstraints={{ top: 0, bottom: hiddenOffset }}
      dragElastic={{ top: 0.04, bottom: 0 }}
      onDragEnd={(_, info) => settle(info.velocity.y)}
      style={{ x, y, height: '55%', left: 0, right: 0, bottom: 0 }}
      className={`${common.className} rounded-t-[1.75rem] pb-[env(safe-area-inset-bottom,0px)]`}
    >
      <div
        className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center"
        onPointerDown={(e) => dragControls.start(e)}
        aria-hidden="true"
      >
        <span className="h-1.5 w-10 rounded-full bg-ui-fill/35" />
      </div>
      <SeniaConversation onAttachPage={onAttachPage} onClose={() => onOpenChange(false)} className="min-h-0 flex-1" />
    </motion.aside>
  );
};

export default SeniaPanel;
