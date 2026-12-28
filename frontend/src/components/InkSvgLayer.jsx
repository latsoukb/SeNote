import React from 'react';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';
import { strokeToSvgPath } from '../lib/strokeSvg';
import { isVariableStroke, variableStrokePath } from '../lib/inkOutline';
import { dashPattern, lineWidthOf } from '../lib/lineStyle';
import { onLivePaint, settleLive, shownStroke, useLiveStrokes } from '../lib/collab/live';
import { paintStroke } from '../lib/paintStroke';
import { highlighterOn, inkOn } from '../lib/paper';
import { eraseStrokes } from '../lib/eraser';

const NO_STROKES = [];

// Un trait enregistré ne change plus : son chemin n'est calculé qu'une fois (page pleine fluide).
const StrokePath = React.memo(function StrokePath({ stroke, dark }) {
  // Plume et Pinceau : contour rempli, épaisseur variable.
  if (isVariableStroke(stroke)) {
    return <path d={variableStrokePath(stroke)} fill={inkOn(stroke.color, dark)} />;
  }
  const d = strokeToSvgPath(stroke);
  if (!d) return null;
  const isHi = stroke.type === 'highlighter';
  return (
    <path
      d={d}
      fill="none"
      stroke={inkOn(stroke.color, dark)}
      strokeWidth={lineWidthOf(stroke)}
      strokeLinecap={isHi ? 'butt' : 'round'}
      strokeLinejoin="round"
      strokeDasharray={dashPattern(stroke)?.join(' ')}
      opacity={isHi ? highlighterOn(dark).opacity : 1}
      style={isHi ? { mixBlendMode: highlighterOn(dark).blend } : undefined}
    />
  );
});

/** Traits que les autres sont en train d'écrire (cahier partagé) : redessinés à chaque image, sans rendu React. */
const RemoteInk = ({ entries, strokes, dark }) => {
  const paths = React.useRef(new Map());
  const writing = entries.filter((e) => e.meta.type !== 'erase' && !strokes.some((saved) => saved.id === e.id));
  React.useEffect(() => {
    entries.forEach((e) => strokes.some((saved) => saved.id === e.id) && settleLive(e.id));
  }, [entries, strokes]);
  const painted = React.useRef(new Map());
  const paint = React.useCallback((onScreen) => {
    paths.current.forEach(({ el, entry }, id) => {
      const stroke = shownStroke(entry);
      const key = `${stroke.points.length}:${entry.at}:${dark}`;
      if (painted.current.get(id) === key) return;
      painted.current.set(id, key);
      paintStroke(el, stroke, dark);
      onScreen?.add(id);
    });
  }, [dark]);
  React.useEffect(() => onLivePaint(paint), [paint]);
  React.useLayoutEffect(() => paint());
  return (
    <g className="ink-remote">
      {writing.map((entry) => (
        <path
          key={entry.id}
          ref={(el) => {
            if (el) paths.current.set(entry.id, { el, entry });
            else {
              paths.current.delete(entry.id);
              painted.current.delete(entry.id);
            }
          }}
        />
      ))}
    </g>
  );
};

/** La gomme d'un autre, tant que sa version enregistrée n'est pas arrivée : appliquée à l'affichage. */
const useRemoteErasing = (entries, saved) => {
  const erasers = entries.filter((e) => e.meta.type === 'erase');
  const shown = erasers.reduce((list, e) => {
    const next = eraseStrokes(list, e.points, e.meta.radius);
    return next.length === list.length && next.every((s, i) => s === list[i]) ? list : next;
  }, saved);
  React.useEffect(() => {
    // Finie et déjà dans les traits enregistrés : l'aperçu ne sert plus.
    erasers.forEach((e) => {
      if (!e.done) return;
      const next = eraseStrokes(saved, e.points, e.meta.radius);
      if (next.length === saved.length && next.every((s, i) => s === saved[i])) settleLive(e.id);
    });
  });
  return shown;
};

const InkSvgLayer = React.forwardRef(function InkSvgLayer(
  { strokes: saved = NO_STROKES, pageId, livePathRef, eraserPreview, dark = false },
  ref
) {
  const remote = useLiveStrokes(pageId);
  const strokes = useRemoteErasing(remote, saved);
  const hi = strokes.filter((s) => s.type === 'highlighter');
  const ink = strokes.filter((s) => s.type !== 'highlighter');

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      style={{ zIndex: 5 }}
      aria-hidden
    >
      <g className="ink-highlighter">
        {hi.map((s) => (
          <StrokePath key={s.id} stroke={s} dark={dark} />
        ))}
      </g>
      <g className="ink-pen">
        {ink.map((s) => (
          <StrokePath key={s.id} stroke={s} dark={dark} />
        ))}
      </g>
      {remote.length ? <RemoteInk entries={remote} strokes={saved} dark={dark} /> : null}
      <path
        ref={livePathRef}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {eraserPreview && (
        <circle
          cx={eraserPreview.x}
          cy={eraserPreview.y}
          r={eraserPreview.r}
          fill="none"
          stroke="rgba(100,116,139,0.45)"
          strokeWidth={1.5}
          strokeDasharray="4 4"
        />
      )}
    </svg>
  );
});

export default React.memo(InkSvgLayer);
