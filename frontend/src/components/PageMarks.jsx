import React from 'react';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';
import { useAudioMark, useFoundMark } from '../lib/pageMarks';
import { nearestStroke } from '../lib/audio/timeline';

const NONE = [];
const points = (s) => (s.points || []).map((p) => `${p.x},${p.y}`).join(' ');

/** Repères de recherche et d'écoute (voir lib/pageMarks). Rien n'est ajouté à la page elle-même. */
const PageMarks = ({ pageId, strokes }) => {
  const found = useFoundMark(pageId);
  const audio = useAudioMark();
  if (!found && !audio) return null;
  const now = audio?.current?.pageId === pageId ? audio.current.ids : null;
  const lit = now ? strokes.filter((s) => now.has(s.id)) : NONE;
  const tappable = Boolean(audio?.onTap);
  const tap = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const at = { x: ((e.clientX - r.left) / r.width) * PAGE_W, y: ((e.clientY - r.top) / r.height) * PAGE_H };
    const stroke = nearestStroke(strokes, at);
    if (stroke) audio.onTap(stroke);
  };
  return (
    <svg
      viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
      preserveAspectRatio="none"
      data-page-marks
      onClick={tappable ? tap : undefined}
      className={`absolute inset-0 h-full w-full text-brand-600 ${tappable ? 'cursor-pointer' : 'pointer-events-none'}`}
      // Au-dessus de l'écriture et des zones de texte, mais sous les barres (30) : leurs boutons restent touchables.
      style={{ zIndex: 21 }}
      aria-hidden="true"
    >
      {/* Un SVG vide ne reçoit pas le toucher : ce fond le capte. */}
      {tappable ? <rect width={PAGE_W} height={PAGE_H} fill="transparent" /> : null}
      {found ? (
        <rect
          x={found.box.x - 8}
          y={found.box.y - 6}
          width={found.box.w + 16}
          height={found.box.h + 12}
          rx="8"
          fill="#FACC15"
          fillOpacity="0.32"
          stroke="#CA8A04"
          strokeWidth="2"
        />
      ) : null}
      {lit.map((s) => (
        <polyline key={s.id} points={points(s)} fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth={(s.thickness || 2) + 9} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
};

export default PageMarks;
