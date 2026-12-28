import React, { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue } from 'framer-motion';
import { ArrowDownToLine, ArrowUpToLine, Eraser, LayoutTemplate, Trash2 } from 'lucide-react';
import { releaseTarget, SPRING, SPRING_MOMENTUM } from '@/lib/motion';
import { useLongPress } from '../../hooks/useLongPress';
import { isPdfPage } from '../../lib/pageTemplates';
import { paperColor } from '../../lib/paper';
import PageLiveThumbnail from '../PageLiveThumbnail';
import { Menu, MenuContent, MenuHeader, MenuItem, MenuSeparator, MenuTrigger } from '../ui/menu';

/** Marge autour du panneau flottant. */
const GAP = 8;

/** Une miniature : tap = aller à la page ; appui long = menu de la page. */
const Thumbnail = ({ page, index, current, canDelete, canClear, onGo, onInsert, onStyle, onClear, onDelete }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const longPress = useLongPress(() => setMenuOpen(true));
  const ref = useRef(null);

  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  return (
    <div ref={ref} className="min-w-0">
      <Menu open={menuOpen} onOpenChange={setMenuOpen}>
        <MenuTrigger asChild>
          {/* Le menu ne s'ouvre que par appui long : le tap va à la page. */}
          <button
            type="button"
            onPointerDown={(e) => {
              longPress.onPointerDown(e);
              e.preventDefault();
            }}
            onPointerMove={longPress.onPointerMove}
            onPointerUp={longPress.onPointerUp}
            onPointerCancel={longPress.onPointerCancel}
            onPointerLeave={longPress.onPointerLeave}
            onContextMenu={longPress.onContextMenu}
            onClickCapture={longPress.onClickCapture}
            onClick={() => onGo(index)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onGo(index);
              }
            }}
            aria-label={`Page ${index + 1}${current ? ' (page affichée)' : ''}`}
            aria-current={current ? 'page' : undefined}
            className={`block aspect-[3/4] w-full overflow-hidden rounded-lg outline-none transition-shadow duration-150 focus-visible:ring-2 focus-visible:ring-brand-500 ${
              current
                ? 'shadow-[0_0_0_3px_hsl(var(--brand-500))]'
                : 'shadow-[0_0_0_0.5px_rgb(0_0_0/0.15),0_2px_6px_-2px_rgb(0_0_0/0.25)]'
            }`}
            style={{ backgroundColor: paperColor(page) }}
          >
            <PageLiveThumbnail page={page} />
          </button>
        </MenuTrigger>
        <MenuContent side="right" align="start" className="w-[15rem]">
          <MenuHeader>Page {index + 1}</MenuHeader>
          <MenuItem icon={ArrowUpToLine} onSelect={() => onInsert(index, 'before')}>
            Insérer une page avant
          </MenuItem>
          <MenuItem icon={ArrowDownToLine} onSelect={() => onInsert(index, 'after')}>
            Insérer une page après
          </MenuItem>
          {!isPdfPage(page) ? (
            <MenuItem icon={LayoutTemplate} onSelect={() => onStyle(page)}>
              Papier de cette page
            </MenuItem>
          ) : null}
          <MenuSeparator />
          {onClear ? (
            <MenuItem icon={Eraser} destructive disabled={!canClear} onSelect={() => onClear(page)}>
              Effacer la page…
            </MenuItem>
          ) : null}
          <MenuItem icon={Trash2} destructive disabled={!canDelete} onSelect={() => onDelete(page, index)}>
            Supprimer la page
          </MenuItem>
        </MenuContent>
      </Menu>
      <p
        className={`mt-1.5 text-center type-caption tabular-nums ${
          current ? 'font-semibold text-brand-600 dark:text-brand-400' : 'text-ui-label-2'
        }`}
      >
        {index + 1}
      </p>
    </div>
  );
};

/**
 * Panneau des pages (spec section 5) : il flotte par-dessus la page, sans
 * la pousser ni la redimensionner, et sans voile (on peut continuer à écrire).
 * Il entre et ressort par la gauche ; on le referme en le faisant glisser
 * vers la gauche, l'élan décide.
 */
const PagesPanel = ({
  open,
  onOpenChange,
  top,
  wide,
  pages,
  sectionStarts = {},
  currentIndex,
  onGo,
  onInsert,
  onStyle,
  onClear,
  canClear = () => false,
  onDelete,
}) => {
  const width = wide ? 300 : 188;
  const hidden = -(width + GAP * 2);
  const x = useMotionValue(open ? 0 : hidden);

  useEffect(() => {
    const controls = animate(x, open ? 0 : hidden, open ? SPRING : SPRING_MOMENTUM);
    return () => controls.stop();
  }, [open, hidden, x]);

  const settle = (velocityX) => {
    const { target } = releaseTarget(x.get(), velocityX, [hidden, 0], 0.99);
    const nextOpen = target === 0;
    if (nextOpen === open) animate(x, target, { ...SPRING_MOMENTUM, velocity: velocityX });
    onOpenChange(nextOpen);
  };

  return (
    <motion.aside
      aria-label="Pages du cahier"
      aria-hidden={!open}
      inert={!open}
      drag="x"
      dragConstraints={{ left: hidden, right: 0 }}
      dragElastic={{ left: 0, right: 0.04 }}
      dragMomentum={false}
      onDragEnd={(_, info) => settle(info.velocity.x)}
      style={{ x, width, top: top + GAP, left: GAP, bottom: GAP, touchAction: 'pan-y' }}
      className="material-panel pages-panel absolute z-30 flex flex-col rounded-2xl"
    >
      <div className="flex h-11 shrink-0 items-center justify-between px-4">
        <p className="type-footnote font-semibold text-ui-label">Pages</p>
        <p className="type-caption tabular-nums text-ui-label-2">
          {currentIndex + 1} / {pages.length}
        </p>
      </div>
      <div
        className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-1 ${
          wide ? 'grid grid-cols-2 content-start gap-x-4 gap-y-3' : 'flex flex-col gap-3'
        }`}
      >
        {pages.map((p, idx) => (
          <React.Fragment key={p.id}>
            {sectionStarts[idx] ? (
              <p className="col-span-full min-w-0 truncate border-t border-ui-separator/60 pt-2 type-caption font-semibold text-ui-label-2 first:border-t-0 first:pt-0">
                {sectionStarts[idx]}
              </p>
            ) : null}
          <Thumbnail
            page={p}
            index={idx}
            current={idx === currentIndex}
            canDelete={pages.length > 1}
            onGo={onGo}
            onInsert={onInsert}
            onStyle={onStyle}
            onClear={onClear}
            canClear={canClear(p, idx)}
            onDelete={onDelete}
          />
          </React.Fragment>
        ))}
      </div>
    </motion.aside>
  );
};

export default PagesPanel;
