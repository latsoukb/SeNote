import React from 'react';
import { PAGE_W, PAGE_H } from '../lib/pageDimensions';
import { strokeToSvgPath } from '../lib/strokeSvg';
import { isVariableStroke, variableStrokePath } from '../lib/inkOutline';
import { dashPattern, lineWidthOf } from '../lib/lineStyle';
import { settleLive, useLive } from '../lib/collab/live';

// Un trait enregistré ne change plus : son chemin n'est calculé qu'une fois (page pleine fluide).
const StrokePath = React.memo(function StrokePath({ stroke }) {
  // Plume et Pinceau : contour rempli, épaisseur variable.
  if (isVariableStroke(stroke)) {
    return <path d={variableStrokePath(stroke)} fill={stroke.color} />;
  }
  const d = strokeToSvgPath(stroke);
  if (!d) return null;
  const isHi = stroke.type === 'highlighter';
  return (
    <path
      d={d}
      fill="none"
      stroke={stroke.color}
      strokeWidth={lineWidthOf(stroke)}
      strokeLinecap={isHi ? 'butt' : 'round'}
      strokeLinejoin="round"
      strokeDasharray={dashPattern(stroke)?.join(' ')}
      opacity={isHi ? 0.5 : 1}
      style={isHi ? { mixBlendMode: 'multiply' } : undefined}
    />
  );
});

/** Traits que les autres sont en train d'écrire (cahier partagé). */
const RemoteInk = ({ pageId, strokes }) => {
  const live = useLive(pageId);
  React.useEffect(() => {
    live.strokes.forEach((s) => strokes.some((saved) => saved.id === s.id) && settleLive(s.id));
  }, [live, strokes]);
  return (
    <g className="ink-remote">
      {live.strokes
        .filter((s) => s.points.length && !strokes.some((saved) => saved.id === s.id))
        // Copie : le chemin d'un trait enregistré est mis en cache, celui-ci change à chaque envoi.
        .map((s) => <StrokePath key={`${s.id}:${s.points.length}`} stroke={s} />)}
    </g>
  );
};

const InkSvgLayer = React.forwardRef(function InkSvgLayer(
  { strokes = [], pageId, livePathRef, eraserPreview },
  ref
) {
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
          <StrokePath key={s.id} stroke={s} />
        ))}
      </g>
      <g className="ink-pen">
        {ink.map((s) => (
          <StrokePath key={s.id} stroke={s} />
        ))}
      </g>
      {pageId ? <RemoteInk pageId={pageId} strokes={strokes} /> : null}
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
