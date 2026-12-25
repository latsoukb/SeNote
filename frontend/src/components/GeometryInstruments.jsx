import React, { useEffect, useRef, useState } from 'react';
import { X, RotateCw, Lock, LockOpen, Check, Pin, PinOff } from 'lucide-react';
import { cmToPx } from '../lib/pageDimensions';
import {
  RULER_THICKNESS,
  UNSTICK_DISTANCE,
  getRulerLengthPx,
  setSquareLegsCm,
  setSquareVariant,
  stickSetSquareToRuler,
  PROTRACTOR_RADIUS,
  protractorDirection,
  isOnTracingEdge,
} from '../lib/instrumentSnap';
import { collectSegments, collectSnapPoints, nearestSnapPoint } from '../lib/geometrySnapPoints';
import { arcPoints } from '../lib/shapeGeometry';
import { beginPenSession, endPenSession, isPenBusy, isPenSessionActive } from '../lib/pointerInput';
import { arcCoverage, fullCircleShape, isFullCoverage, lockedArcs } from '../lib/compassLock';
import { PAGE_H, PAGE_W } from '../lib/pageDimensions';

/** Graduations symétriques : 0 au centre, ticks vers les 2 bords (haut + bas) */
const BilateralRulerScale = ({ lengthCm, scale }) => {
  const halfMm = Math.round((lengthCm / 2) * 10);
  const mmPx = cmToPx(0.1) * scale;
  const centerPx = cmToPx(lengthCm / 2) * scale;

  return (
    <>
      {Array.from({ length: halfMm * 2 + 1 }, (_, i) => {
        const mm = i - halfMm;
        const isCm = mm !== 0 && mm % 10 === 0;
        const isHalf = mm !== 0 && mm % 5 === 0;
        const tickLen = (mm === 0 ? 18 : isCm ? 16 : isHalf ? 11 : 6) * scale;
        const pos = centerPx + mm * mmPx;
        const label = mm === 0 ? '0' : isCm ? `${Math.abs(mm / 10)}` : null;

        return (
          <React.Fragment key={mm}>
            <div
              className="absolute bg-slate-600 pointer-events-none"
              style={{ left: pos, top: 0, width: 1, height: tickLen, transform: 'translateX(-50%)' }}
            />
            <div
              className="absolute bg-slate-600 pointer-events-none"
              style={{
                left: pos,
                bottom: 0,
                width: 1,
                height: tickLen,
                transform: 'translateX(-50%)',
              }}
            />
            {label !== null && (
              <>
                <span
                  className="absolute text-slate-600 font-medium select-none pointer-events-none"
                  style={{
                    left: pos,
                    top: tickLen + 2 * scale,
                    transform: 'translateX(-50%)',
                    fontSize: 8 * scale,
                  }}
                >
                  {label}
                </span>
                <span
                  className="absolute text-slate-600 font-medium select-none pointer-events-none"
                  style={{
                    left: pos,
                    bottom: tickLen + 2 * scale,
                    transform: 'translateX(-50%)',
                    fontSize: 8 * scale,
                  }}
                >
                  {label}
                </span>
              </>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
};

/** Graduations le long d'un bord, de l'origine vers l'extrémité */
/** Angles où l'instrument s'aimante en rotation (décision 1 ; équerre : spec section 2). */
const SNAP = {
  ruler: { angles: [0, 90, 180, 270], within: 5 },
  setSquare: { angles: Array.from({ length: 24 }, (_, i) => i * 15), within: 3 },
  compass: { angles: [], within: 0 },
  protractor: { angles: Array.from({ length: 24 }, (_, i) => i * 15), within: 3 },
};

/** Un contact de la main plus ancien que ça a déplacé l'instrument exprès. */
const PALM_FIRST_MS = 700;

const norm360 = (deg) => ((deg % 360) + 360) % 360;

const snapAngle = (deg, type) => {
  const rule = SNAP[type] || SNAP.ruler;
  const n = norm360(deg);
  for (const s of rule.angles) {
    const diff = Math.min(Math.abs(n - s), 360 - Math.abs(n - s));
    if (diff <= rule.within) return Math.round((deg + (((s - n + 540) % 360) - 180)) * 100) / 100;
  }
  return Math.round(deg * 100) / 100;
};

const rotateAround = (p, c, rad) => {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
};

/** Écart signé entre deux angles, en degrés, dans ]-180, 180]. */
const angleDiff = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;
const PIN_SNAP = cmToPx(0.3); // le bord passe à moins de 3 mm d'un sommet : il s'y cale

/**
 * Instrument planté (inst.pin) : le point planté reste fixe, seul le reste tourne autour.
 * Cale la rotation pour qu'un bord (direction rotation + offset) passe par un sommet.
 * Retourne { rotation, ring } ou null.
 */
const snapEdgesToVertices = (deg, pin, points, offsets) => {
  let best = null;
  points.forEach((q) => {
    const dist = Math.hypot(q.x - pin.x, q.y - pin.y);
    if (dist < cmToPx(1)) return;
    const toward = (Math.atan2(q.y - pin.y, q.x - pin.x) * 180) / Math.PI;
    offsets.forEach((o) => {
      const diff = angleDiff(toward - o, deg);
      if (Math.abs(diff) >= 90) return; // le sommet est devant le bord, pas derrière
      const off = dist * Math.abs(Math.sin((diff * Math.PI) / 180));
      if (off <= PIN_SNAP && (!best || Math.abs(diff) < Math.abs(best.diff))) best = { diff, ring: q };
    });
  });
  return best ? { rotation: Math.round((deg + best.diff) * 100) / 100, ring: best.ring } : null;
};

/** Points d'accroche de la page, recalculés seulement quand les traits changent. */
const useSnapPoints = (strokes) => {
  const cache = useRef({ strokes: null, pts: [] });
  return () => {
    if (cache.current.strokes !== strokes) cache.current = { strokes, pts: collectSnapPoints(strokes || []) };
    return cache.current.pts;
  };
};

/** Marque du point planté et anneau bleu du sommet visé. */
const PinMarks = ({ pin, ring, scale }) => (
  <>
    {pin ? (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-40 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-600 ring-2 ring-white"
        style={{ left: pin.x * scale, top: pin.y * scale }}
      />
    ) : null}
    {ring ? (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute z-40 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue-600"
        style={{ left: ring.x * scale, top: ring.y * scale }}
      />
    ) : null}
  </>
);

/** Punaise : petit rond (zone tactile de 40 px). Vert = libre, rouge = planté. */
const PinButton = ({ pos, offset, scale, pinned, onToggle, label }) => (
  <button
    type="button"
    data-instrument-ui
    onPointerDown={(e) => e.stopPropagation()}
    onClick={(e) => {
      e.stopPropagation();
      onToggle();
    }}
    className="pointer-events-auto absolute z-40 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
    style={{ left: pos.x * scale + offset.x, top: pos.y * scale + offset.y }}
    aria-label={pinned ? `Libérer ${label}` : `Planter ${label}`}
    aria-pressed={pinned}
    title={pinned ? 'Libérer' : 'Planter'}
  >
    <span
      className={`flex h-7 w-7 items-center justify-center rounded-full text-white shadow-md ring-1 ring-black/15 ${
        pinned ? 'bg-red-600' : 'bg-green-600'
      }`}
    >
      {pinned ? <PinOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Pin className="h-3.5 w-3.5" aria-hidden="true" />}
    </span>
  </button>
);

/**
 * Gestes sur un instrument (décision 1) :
 * - le stylet posé sur un bord gradué trace : son appui est confié à la page (onDrawPointerDown) ;
 * - ailleurs, le stylet déplace l'instrument comme un doigt (ou la souris), sans écrire ;
 * - deux doigts le font pivoter autour de leur milieu, avec aimantation et angle affiché ;
 * - le bouton de rotation reste (souris, habitudes) : rotation autour du point d'ancrage ;
 * - planté (inst.pin) : un doigt, n'importe où, fait tourner l'instrument autour du point planté,
 *   qui ne bouge pas ; le bouton de rotation aussi.
 */
const useInstrumentGesture = ({
  inst,
  scale,
  layerRef,
  onUpdate,
  onDrawPointerDown,
  constrainMove,
  snapRotation,
  pivotAtAnchor = false,
  pivotSnap,
  onRing,
}) => {
  const snapFn = (deg, type) => (snapRotation ? snapRotation(deg) : snapAngle(deg, type));
  const instRef = useRef(inst);
  instRef.current = inst;
  const [angle, setAngle] = useState(null); // angle affiché pendant une rotation
  const g = useRef({ pointers: new Map(), mode: null });

  const toPage = (cx, cy) => {
    const r = layerRef.current?.getBoundingClientRect();
    return { x: (cx - (r?.left || 0)) / scale, y: (cy - (r?.top || 0)) / scale };
  };

  const begin = () => {
    const st = g.current;
    const cur = instRef.current;
    const pts = [...st.pointers.values()];
    st.pin = null;
    if (cur.pin && pts.length >= 1) {
      st.mode = 'pivot';
      st.pin = { ...cur.pin };
      st.orig = { x: cur.x, y: cur.y, rotation: cur.rotation || 0 };
      const r = layerRef.current?.getBoundingClientRect();
      st.pivotClient = { x: (r?.left || 0) + cur.pin.x * scale, y: (r?.top || 0) + cur.pin.y * scale };
      st.a0 = (Math.atan2(pts[0].y - st.pivotClient.y, pts[0].x - st.pivotClient.x) * 180) / Math.PI;
      setAngle(norm360(st.orig.rotation));
    } else if (pts.length >= 2) {
      const [a, b] = pts;
      st.mode = 'twofinger';
      st.orig = { x: cur.x, y: cur.y, rotation: cur.rotation || 0 };
      st.m0 = toPage((a.x + b.x) / 2, (a.y + b.y) / 2);
      st.a0 = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      setAngle(norm360(st.orig.rotation));
    } else if (pts.length === 1) {
      st.mode = 'move';
      st.stick = null;
      st.orig = { x: cur.x, y: cur.y };
      st.p0 = { ...pts[0] };
      setAngle(null);
    } else {
      st.mode = null;
      setAngle(null);
    }
  };

  const onMove = (ev) => {
    const st = g.current;
    if (!st.pointers.has(ev.pointerId)) return;
    st.pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const type = instRef.current.type;
    if (st.mode === 'move') {
      const p = st.pointers.values().next().value;
      const candidate = { x: st.orig.x + (p.x - st.p0.x) / scale, y: st.orig.y + (p.y - st.p0.y) / scale };
      onUpdate(constrainMove ? constrainMove(candidate, toPage(p.x, p.y), st) : candidate);
    } else if (st.mode === 'twofinger') {
      const [a, b] = [...st.pointers.values()];
      const a1 = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      const m1 = toPage((a.x + b.x) / 2, (a.y + b.y) / 2);
      const rotation = snapFn(st.orig.rotation + (a1 - st.a0), type);
      if (pivotAtAnchor) {
        // Rapporteur : il tourne autour de son centre, qui reste sur le sommet de l'angle.
        onUpdate({ rotation });
        setAngle(norm360(rotation));
        return;
      }
      const delta = ((rotation - st.orig.rotation) * Math.PI) / 180;
      // Le point de l'instrument sous le milieu des doigts y reste.
      const moved = rotateAround({ x: st.orig.x, y: st.orig.y }, st.m0, delta);
      onUpdate({ x: moved.x + (m1.x - st.m0.x), y: moved.y + (m1.y - st.m0.y), rotation });
      setAngle(norm360(rotation));
    } else if (st.mode === 'pivot' || st.mode === 'handle') {
      const pivot = st.pivotClient;
      const a1 = (Math.atan2(ev.clientY - pivot.y, ev.clientX - pivot.x) * 180) / Math.PI;
      const raw = st.orig.rotation + (a1 - st.a0);
      let rotation = snapFn(raw, type);
      if (st.pin) {
        // Planté : le sommet visé attire le bord ; le point planté ne bouge pas.
        const v = pivotSnap?.(raw, st.pin);
        rotation = v ? v.rotation : rotation;
        onRing?.(v ? v.ring : null);
        const moved = rotateAround({ x: st.orig.x, y: st.orig.y }, st.pin, ((rotation - st.orig.rotation) * Math.PI) / 180);
        onUpdate({ x: moved.x, y: moved.y, rotation });
      } else {
        onUpdate({ rotation });
      }
      setAngle(norm360(rotation));
    }
  };

  const endGesture = () => {
    const st = g.current;
    if (st.pen != null) endPenSession();
    st.pen = null;
    st.pointers.clear();
    st.mode = null;
    setAngle(null);
    onRing?.(null);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };

  const onUp = (ev) => {
    const st = g.current;
    if (!st.pointers.has(ev.pointerId)) return;
    if (ev.type === 'pointerup') onMove(ev); // Android garde le dernier point pour le lever
    st.pointers.delete(ev.pointerId);
    if (st.mode === 'handle' || st.pointers.size === 0) {
      endGesture();
      return;
    }
    begin(); // il reste un doigt : on continue en déplacement
  };

  /** La main posée avant la pointe avait pris l'instrument : il revient, le geste est abandonné. */
  const dropPalm = () => {
    const st = g.current;
    if (!st.pointers.size || st.pen != null) return;
    if (Date.now() - st.since < PALM_FIRST_MS && st.before) {
      onUpdate(st.before);
      instRef.current = { ...instRef.current, ...st.before }; // le geste du stylet part de là, sans attendre le rendu
    }
    endGesture();
  };

  const listen = () => {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onBodyPointerDown = (e) => {
    const pen = e.pointerType === 'pen';
    const st = g.current;
    if (pen) {
      dropPalm();
      if (isOnTracingEdge(toPage(e.clientX, e.clientY), instRef.current)) {
        onDrawPointerDown?.(e); // au bord : on trace, la page s'en occupe
        return;
      }
    }
    e.stopPropagation(); // ni défilement, ni page qui tourne
    e.preventDefault();
    // Pendant qu'un stylet travaille, un contact est la main posée.
    if (st.mode === 'handle' || st.pen != null || (e.pointerType === 'touch' && isPenBusy())) return;
    const first = st.pointers.size === 0;
    if (first) {
      const cur = instRef.current;
      st.since = Date.now();
      st.before = { x: cur.x, y: cur.y, rotation: cur.rotation || 0 };
    }
    if (pen) {
      st.pen = e.pointerId;
      beginPenSession();
    }
    st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    begin();
    if (first) listen();
  };

  const onHandlePointerDown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.pointerType === 'pen') dropPalm();
    const st = g.current;
    if (st.pointers.size) return;
    if (e.pointerType === 'pen') {
      st.pen = e.pointerId;
      beginPenSession();
    }
    const cur = instRef.current;
    const r = layerRef.current?.getBoundingClientRect();
    const center = cur.pin || cur;
    st.pin = cur.pin ? { ...cur.pin } : null;
    st.pivotClient = { x: (r?.left || 0) + center.x * scale, y: (r?.top || 0) + center.y * scale };
    st.orig = { x: cur.x, y: cur.y, rotation: cur.rotation || 0 };
    st.a0 = (Math.atan2(e.clientY - st.pivotClient.y, e.clientX - st.pivotClient.x) * 180) / Math.PI;
    st.mode = 'handle';
    st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setAngle(norm360(st.orig.rotation));
    listen();
  };

  return { onBodyPointerDown, onHandlePointerDown, angle };
};

/** Pastille de l'angle, droite (non tournée), au-dessus du point d'ancrage. */
const AnglePill = ({ inst, scale, angle }) =>
  angle == null ? null : (
    <div
      className="pointer-events-none absolute z-40 -translate-x-1/2 rounded-full bg-ui-label px-2.5 py-1 type-footnote font-semibold tabular-nums text-ui-canvas shadow-md"
      style={{ left: inst.x * scale, top: inst.y * scale - 44 }}
      role="status"
    >
      {Math.round(angle) % 360}°
    </div>
  );

const InstrumentControls = ({ instId, canInteract, onHandlePointerDown, onRemove, rotateTitle, removeStyle }) => {
  if (!canInteract) return null;
  return (
    <>
      <button
        type="button"
        onPointerDown={onHandlePointerDown}
        className="absolute -top-3 -right-3 p-1 bg-white rounded-full shadow border cursor-grab touch-none pointer-events-auto"
        aria-label={rotateTitle}
        title={rotateTitle}
      >
        <RotateCw className="w-3 h-3 text-slate-600" />
      </button>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        className={`absolute p-1 bg-red-500 text-white rounded-full shadow pointer-events-auto ${removeStyle ? '' : '-top-3 -left-3'}`}
        style={removeStyle}
        data-remove-for={instId}
        aria-label="Retirer"
      >
        <X className="w-3 h-3" />
      </button>
    </>
  );
};

const GoodNotesRuler = ({ inst, scale, tool, onUpdate, onRemove, layerRef, onDrawPointerDown, strokes }) => {
  const canInteract = tool === 'ruler' || tool === 'pen' || tool === 'highlighter';
  const len = getRulerLengthPx(inst);
  const lengthCm = inst.lengthCm ?? 30;
  const thick = RULER_THICKNESS;
  const instRef = useRef(inst);
  instRef.current = inst;
  const snapPoints = useSnapPoints(strokes);
  const [ring, setRing] = useState(null);

  // Le bout planté est le coin du bord gradué côté croix (en haut à gauche de la règle).
  const cornerOf = (c, rotationDeg) => {
    const t = (rotationDeg * Math.PI) / 180;
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    const lx = -len / 2;
    const ly = -thick / 2;
    return { x: c.x + lx * cos - ly * sin, y: c.y + lx * sin + ly * cos };
  };
  const corner = cornerOf(inst, inst.rotation || 0);

  // Posée près d'un sommet, la règle y cale son coin planté.
  const constrainMove = (candidate) => {
    const rot = instRef.current.rotation || 0;
    const c = cornerOf(candidate, rot);
    const hit = nearestSnapPoint(c, snapPoints());
    setRing(hit);
    return hit ? { x: candidate.x + (hit.x - c.x), y: candidate.y + (hit.y - c.y) } : candidate;
  };
  const { onBodyPointerDown, onHandlePointerDown, angle } = useInstrumentGesture({
    inst,
    scale,
    layerRef,
    onUpdate,
    onDrawPointerDown,
    constrainMove,
    pivotSnap: (deg, pin) => snapEdgesToVertices(deg, pin, snapPoints(), [0]),
    onRing: setRing,
  });
  const togglePin = () => {
    setRing(null);
    onUpdate({ pin: inst.pin ? null : { x: corner.x, y: corner.y } });
  };
  const rad = ((inst.rotation || 0) * Math.PI) / 180;
  const along = { x: Math.cos(rad), y: Math.sin(rad) };
  // Le décalage est en pixels d'écran (l'échelle peut valoir 0 avant la mesure de la page).
  const pinBtn = { x: inst.x - along.x * (len / 2), y: inst.y - along.y * (len / 2) };
  const pinOff = { x: -along.x * 44, y: -along.y * 44 };

  return (
    <>
    <AnglePill inst={inst.pin || inst} scale={scale} angle={angle} />
    <PinMarks pin={inst.pin} ring={ring} scale={scale} />
    {canInteract ? <PinButton pos={pinBtn} offset={pinOff} scale={scale} pinned={Boolean(inst.pin)} onToggle={togglePin} label="la règle" /> : null}
    <div
      data-instrument
      className={`absolute ${canInteract ? 'pointer-events-none z-30' : 'pointer-events-none z-10'}`}
      style={{
        left: inst.x * scale,
        top: inst.y * scale,
        transform: `translate(-50%, -50%) rotate(${inst.rotation || 0}deg)`,
      }}
    >
      <div className="relative" style={{ width: len * scale, height: thick * scale }}>
        <div
          onPointerDown={canInteract ? onBodyPointerDown : undefined}
          className={`absolute inset-x-0 top-[12%] h-[76%] ${
            canInteract ? 'pointer-events-auto cursor-grab touch-none active:cursor-grabbing' : ''
          }`}
        >
          <div
            className="absolute inset-0 rounded-sm shadow-lg border border-slate-400/60"
            style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(2px)' }}
          />
        </div>

        <div className="absolute top-0 left-0 right-0 h-px bg-slate-600/80 pointer-events-none" />
        <div className="absolute bottom-0 left-0 right-0 h-px bg-slate-600/80 pointer-events-none" />
        <BilateralRulerScale lengthCm={lengthCm} scale={scale} />
      </div>
      <InstrumentControls
        instId={inst.id}
        canInteract={canInteract}
        onHandlePointerDown={onHandlePointerDown}
        onRemove={onRemove}
        rotateTitle="Pivoter la règle"
      />
    </div>
    </>
  );
};

/** Graduations d'un côté de l'angle droit : 0 au sommet, un trait par mm, un nombre par cm. */
const LegScale = ({ lengthCm, vertical }) => {
  const mmPx = cmToPx(0.1);
  const count = Math.floor(lengthCm * 10 + 1e-6);
  return (
    <g>
      {Array.from({ length: count + 1 }, (_, mm) => {
        const isCm = mm % 10 === 0;
        const isHalf = mm % 5 === 0;
        const len = isCm ? 15 : isHalf ? 10 : 6;
        const at = mm * mmPx;
        return (
          <g key={mm}>
            {vertical ? (
              <line x1={0} y1={at} x2={len} y2={at} stroke="#334155" strokeWidth={isCm ? 1.1 : 0.8} />
            ) : (
              <line x1={at} y1={0} x2={at} y2={len} stroke="#334155" strokeWidth={isCm ? 1.1 : 0.8} />
            )}
            {isCm && mm > 0 ? (
              <text
                x={vertical ? len + 4 : at}
                y={vertical ? at : len + 10}
                fontSize={10}
                fill="#334155"
                textAnchor={vertical ? 'start' : 'middle'}
                dominantBaseline={vertical ? 'middle' : 'auto'}
                style={{ fontFamily: 'system-ui, sans-serif', fontWeight: 500 }}
              >
                {mm / 10}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
};

/**
 * Équerre (géométrie, spec section 2) : un vrai triangle transparent, 45° ou
 * 30°/60°. Le sommet de l'angle droit est en (x, y) ; le côté A suit la
 * rotation, le côté B est à +90°. Le stylo s'accroche aux trois côtés
 * (lib/instrumentSnap). En la déplaçant près de la règle, elle s'y colle.
 */
const SetSquare = ({ inst, scale, tool, onUpdate, onRemove, layerRef, onDrawPointerDown, ruler, strokes }) => {
  const canInteract = tool === 'ruler' || tool === 'pen' || tool === 'highlighter';
  const variant = setSquareVariant(inst);
  const { a, b } = setSquareLegsCm(inst);
  const La = cmToPx(a);
  const Lb = cmToPx(b);
  const rulerRef = useRef(ruler);
  rulerRef.current = ruler;
  const instRef = useRef(inst);
  instRef.current = inst;
  const snapPoints = useSnapPoints(strokes);
  const [ring, setRing] = useState(null);

  /** Contre la règle : collée, elle ne fait que glisser le long du bord ; tirée de plus de 8 mm, elle se décolle. */
  const constrainMove = (candidate, finger, st) => {
    if (st.stick) {
      const { d, n, pos, f, rotation } = st.stick;
      const dx = finger.x - f.x;
      const dy = finger.y - f.y;
      const perp = dx * n.x + dy * n.y;
      if (Math.abs(perp) <= UNSTICK_DISTANCE) {
        const along = dx * d.x + dy * d.y;
        return { x: pos.x + d.x * along, y: pos.y + d.y * along, rotation };
      }
      st.stick = null;
      return candidate;
    }
    const cur = instRef.current;
    const stuck = stickSetSquareToRuler(cur, { ...candidate, rotation: cur.rotation || 0 }, rulerRef.current);
    if (!stuck) {
      // Loin de la règle : le sommet de l'angle droit s'aimante aux sommets du dessin.
      const hit = nearestSnapPoint(candidate, snapPoints());
      setRing(hit);
      return hit ? { x: hit.x, y: hit.y } : candidate;
    }
    setRing(null);
    st.stick = { pos: { x: stuck.x, y: stuck.y }, rotation: stuck.rotation, f: finger, d: stuck.d, n: stuck.n };
    return { x: stuck.x, y: stuck.y, rotation: stuck.rotation };
  };

  const { onBodyPointerDown, onHandlePointerDown, angle } = useInstrumentGesture({
    inst,
    scale,
    layerRef,
    onUpdate,
    onDrawPointerDown,
    constrainMove,
    pivotSnap: (deg, pin) => snapEdgesToVertices(deg, pin, snapPoints(), [0, 90]),
    onRing: setRing,
  });
  const togglePin = () => {
    setRing(null);
    onUpdate({ pin: inst.pin ? null : { x: inst.x, y: inst.y } });
  };
  const sqRad = ((inst.rotation || 0) * Math.PI) / 180;
  const out = 44 * Math.SQRT1_2; // en pixels d'écran, en diagonale hors de l'équerre
  const pinBtn = { x: inst.x, y: inst.y };
  const pinOff = {
    x: -out * Math.cos(sqRad) + out * Math.sin(sqRad),
    y: -out * Math.sin(sqRad) - out * Math.cos(sqRad),
  };

  // Évidement intérieur, comme une vraie équerre en plastique.
  const inset = cmToPx(variant === '45' ? 2.2 : 1.25);
  const k = inset / Math.min(La, Lb);
  const hole = variant === '45'
    ? `${inset},${inset} ${La - inset * (1 + Math.SQRT2)},${inset} ${inset},${Lb - inset * (1 + Math.SQRT2)}`
    : `${inset},${inset} ${La - inset * 3.732},${inset} ${inset},${Lb - inset * 1.732}`; // cot(15°), cot(30°)

  return (
    <>
      <AnglePill inst={inst} scale={scale} angle={angle} />
      <PinMarks pin={inst.pin} ring={ring} scale={scale} />
      {canInteract ? <PinButton pos={pinBtn} offset={pinOff} scale={scale} pinned={Boolean(inst.pin)} onToggle={togglePin} label="l'équerre" /> : null}
      <div
        data-instrument
        aria-label={variant === '45' ? 'Équerre 45°' : 'Équerre 30°/60°'}
        className={`absolute ${canInteract ? 'pointer-events-none z-30' : 'pointer-events-none z-10'}`}
        style={{
          left: inst.x * scale,
          top: inst.y * scale,
          transform: `rotate(${inst.rotation || 0}deg)`,
          transformOrigin: '0 0',
        }}
      >
        <div className="relative" style={{ width: La * scale, height: Lb * scale }}>
          <svg
            className="absolute inset-0 overflow-visible pointer-events-none"
            width={La * scale}
            height={Lb * scale}
            viewBox={`0 0 ${La} ${Lb}`}
          >
            <defs>
              <mask id={`hole-${inst.id}`}>
                <polygon points={`0,0 ${La},0 0,${Lb}`} fill="white" />
                {k < 0.45 ? <polygon points={hole} fill="black" /> : null}
              </mask>
            </defs>
            <polygon
              points={`0,0 ${La},0 0,${Lb}`}
              fill="rgba(226,236,248,0.62)"
              mask={`url(#hole-${inst.id})`}
              style={{ filter: 'drop-shadow(0 2px 4px rgba(15,23,42,0.18))' }}
            />
            <polygon points={`0,0 ${La},0 0,${Lb}`} fill="none" stroke="#475569" strokeWidth={1.2} />
            {k < 0.45 ? <polygon points={hole} fill="none" stroke="rgba(71,85,105,0.55)" strokeWidth={1} /> : null}
            <LegScale lengthCm={a} />
            <LegScale lengthCm={b} vertical />
          </svg>
          <div
            onPointerDown={canInteract ? onBodyPointerDown : undefined}
            className={`absolute inset-0 ${
              canInteract ? 'pointer-events-auto cursor-grab touch-none active:cursor-grabbing' : ''
            }`}
            style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
          />
        </div>
        <InstrumentControls
          instId={inst.id}
          canInteract={canInteract}
          onHandlePointerDown={onHandlePointerDown}
          onRemove={onRemove}
          rotateTitle="Pivoter l'équerre"
          removeStyle={{ left: -12, top: Lb * scale - 2 }}
        />
      </div>
    </>
  );
};

/* ── Compas (géométrie, spec section 3) ──────────────────────────────── */

const COMPASS_LEG = cmToPx(9); // longueur d'une branche
const MM = cmToPx(0.1);
const VIEW_TILT = 0.62; // raccourci des hauteurs en vue plongeante
const MIN_RADIUS = cmToPx(0.5);
const MAX_RADIUS = COMPASS_LEG * 1.96;
const clampRadius = (r) => Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, r));
const formatCm = (px) => `${(px / cmToPx(1)).toFixed(1).replace('.', ',')} cm`;

/** Pointe, mine et charnière d'un compas (coordonnées de page). */
const compassParts = (inst) => {
  const rad = ((inst.rotation || 0) * Math.PI) / 180;
  const r = inst.radius;
  const N = { x: inst.x, y: inst.y };
  const P = { x: N.x + r * Math.cos(rad), y: N.y + r * Math.sin(rad) };
  const half = Math.min(r / 2, COMPASS_LEG * 0.98);
  // Le compas est debout (90° par rapport à la feuille) : la charnière est à la hauteur h
  // au-dessus du milieu M. Vue plongeante, la hauteur est raccourcie (VIEW_TILT) et se
  // projette droit vers le haut de l'écran, quel que soit l'angle du compas sur la feuille.
  const h = Math.sqrt(COMPASS_LEG * COMPASS_LEG - half * half);
  const perp = { x: 0, y: -1 };
  const M = { x: (N.x + P.x) / 2, y: (N.y + P.y) / 2 };
  const H = { x: M.x, y: M.y - h * VIEW_TILT };
  return { N, P, H, M, perp, rad };
};

/**
 * Compas : on règle l'écartement en tirant la mine (au millimètre, ou en
 * tapant la valeur), on pose la pointe (elle s'aimante aux points d'accroche),
 * puis on fait tourner la mine au stylet : l'arc devient une forme parfaite.
 * Un doigt sur la charnière déplace tout le compas ; deux doigts le font pivoter.
 * Verrouillé (.scratch/compas-verrouille) : centre et rayon figés, chaque geste,
 * n'importe où sur la page, ajoute un arc au même cercle ; Terminer déverrouille
 * et, si le cercle est couvert, remplace les arcs par un cercle parfait.
 */
const Compass = ({
  inst,
  scale,
  tool,
  onUpdate,
  onRemove,
  layerRef,
  onDrawPointerDown,
  strokes,
  penColor,
  penThickness,
  onCommitStroke,
  onMergeLockedArcs,
}) => {
  const canInteract = tool === 'ruler' || tool === 'pen' || tool === 'highlighter';
  const locked = inst.locked || null; // identifiant du verrouillage, ou null
  const instRef = useRef(inst);
  instRef.current = inst;
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const [snapRing, setSnapRing] = useState(null);
  const [preview, setPreview] = useState(null); // arc en cours { start, sweep }
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const toPage = (cx, cy) => {
    const r = layerRef.current?.getBoundingClientRect();
    return { x: (cx - (r?.left || 0)) / scale, y: (cy - (r?.top || 0)) / scale };
  };

  // Charnière : déplacement (la pointe s'aimante) et rotation à deux doigts.
  const constrainMove = (candidate, finger, st) => {
    st.snapPts = st.snapPts || collectSnapPoints(strokesRef.current);
    const hit = nearestSnapPoint(candidate, st.snapPts);
    setSnapRing(hit);
    return hit ? { x: hit.x, y: hit.y } : candidate;
  };
  const { onBodyPointerDown, angle } = useInstrumentGesture({
    inst,
    scale,
    layerRef,
    onUpdate,
    onDrawPointerDown,
    constrainMove,
  });

  /**
   * Gestes sur la pointe et la mine :
   * - un doigt sur la pointe déplace le compas entier (rayon et angle gardés),
   *   la pointe s'aimante aux points d'accroche ;
   * - un doigt sur la mine règle le rayon, au millimètre ;
   * - la pointe tenue, un second doigt trace l'arc : le centre reste fixe, le
   *   rayon réglé est imposé, seul l'angle du doigt compte ; le lever termine
   *   l'arc (et on peut en tracer un autre sans lâcher la pointe) ;
   * - le stylet sur la mine trace de la même façon, rayon verrouillé.
   */
  const startPart = (e, part) => {
    if (!canInteract || instRef.current.locked) return;
    const pen = e.pointerType === 'pen';
    if (e.pointerType === 'touch' && isPenBusy()) return;
    e.stopPropagation();
    e.preventDefault();
    const cur = instRef.current;
    const { N, P, rad } = compassParts(cur);
    const st = {
      id: e.pointerId,
      mode: pen && part === 'pencil' ? 'arc' : part,
      N0: N,
      P0: P,
      c0: { x: e.clientX, y: e.clientY },
      arcId: pen && part === 'pencil' ? e.pointerId : null,
      pen,
    };
    if (st.mode === 'needle') st.snapPts = collectSnapPoints(strokesRef.current);

    const beginArc = (startRad) => {
      st.mode = 'arc';
      st.N0 = compassParts(instRef.current).N; // le centre ne bouge plus
      st.a0 = startRad;
      st.prev = startRad;
      st.sweep = 0;
      onUpdate({ rotation: (startRad * 180) / Math.PI });
      setPreview({ start: startRad, sweep: 0 });
    };
    const finishArc = (commit) => {
      if (st.mode !== 'arc') return;
      if (commit && Math.abs(st.sweep) > 0.03) {
        const shape = {
          type: 'arc',
          cx: st.N0.x,
          cy: st.N0.y,
          r: instRef.current.radius,
          start: st.a0,
          end: st.a0 + st.sweep,
          ccw: st.sweep < 0,
        };
        onCommitStroke?.(shape, arcPoints(shape));
      }
      setPreview(null);
      st.arcId = null;
      st.mode = 'hold'; // la pointe reste tenue : rien ne bouge jusqu'au prochain doigt
    };
    if (pen) beginPenSession(); // la main posée ne compte pas pendant que le stylet agit
    if (st.mode === 'arc') {
      beginArc(rad);
    }

    // Second doigt, où qu'il se pose : il trace (ni page qui défile, ni pincement).
    const capDown = (ev) => {
      if (st.pen || ev.pointerType !== 'touch' || ev.pointerId === st.id) return;
      if (st.mode !== 'needle' && st.mode !== 'hold') return;
      ev.stopPropagation();
      ev.preventDefault();
      st.arcId = ev.pointerId;
      const p = toPage(ev.clientX, ev.clientY);
      const c = compassParts(instRef.current).N;
      setSnapRing(null);
      beginArc(Math.atan2(p.y - c.y, p.x - c.x));
    };
    const capTouch = (ev) => {
      if (st.pen) return;
      ev.stopPropagation();
      if (ev.cancelable && ev.type === 'touchmove') ev.preventDefault();
    };

    const move = (ev) => {
      if (st.mode === 'arc' && ev.pointerId === st.arcId) {
        const p = toPage(ev.clientX, ev.clientY);
        const a = Math.atan2(p.y - st.N0.y, p.x - st.N0.x);
        let d = a - st.prev;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        st.prev = a;
        st.sweep = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, st.sweep + d));
        // Rayon imposé : seule la rotation change.
        onUpdate({ rotation: ((st.a0 + st.sweep) * 180) / Math.PI });
        setPreview({ start: st.a0, sweep: st.sweep });
        return;
      }
      if (ev.pointerId !== st.id) return;
      if (st.mode === 'needle') {
        const raw = {
          x: st.N0.x + (ev.clientX - st.c0.x) / scale,
          y: st.N0.y + (ev.clientY - st.c0.y) / scale,
        };
        const hit = nearestSnapPoint(raw, st.snapPts);
        setSnapRing(hit);
        onUpdate(hit ? { x: hit.x, y: hit.y } : raw);
      } else if (st.mode === 'pencil') {
        const p = toPage(ev.clientX, ev.clientY);
        const r = clampRadius(Math.round(Math.hypot(p.x - st.N0.x, p.y - st.N0.y) / MM) * MM);
        const rotation = (Math.atan2(p.y - st.N0.y, p.x - st.N0.x) * 180) / Math.PI;
        onUpdate({ radius: r, rotation });
      }
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('pointerdown', capDown, true);
      window.removeEventListener('touchstart', capTouch, true);
      window.removeEventListener('touchmove', capTouch, true);
      setSnapRing(null);
    };
    const up = (ev) => {
      if (ev.pointerId === st.arcId && ev.pointerId !== st.id) {
        finishArc(ev.type !== 'pointercancel');
        return;
      }
      if (ev.pointerId !== st.id) return;
      if (ev.type === 'pointerup' && st.mode !== 'arc') move(ev); // dernier point, porté par le lever
      if (st.pen) endPenSession();
      // La pointe lâchée termine aussi un arc en cours.
      finishArc(ev.type !== 'pointercancel');
      stop();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    if (!pen && part === 'needle') {
      window.addEventListener('pointerdown', capDown, true);
      window.addEventListener('touchstart', capTouch, { capture: true, passive: false });
      window.addEventListener('touchmove', capTouch, { capture: true, passive: false });
    }
  };

  /* ── Verrouillé : chaque geste, n'importe où sur la page, ajoute un arc au cercle ── */
  const liveRef = useRef(null);
  liveRef.current = { onUpdate, onCommitStroke, scale };
  useEffect(() => {
    if (!locked || !canInteract) return undefined;
    let arc = null; // { id, touch, pen, a0, prev, sweep }
    const center = () => compassParts(instRef.current).N;
    const angleAt = (ev) => {
      const r = layerRef.current?.getBoundingClientRect();
      const s = liveRef.current.scale;
      const c = center();
      return Math.atan2((ev.clientY - (r?.top || 0)) / s - c.y, (ev.clientX - (r?.left || 0)) / s - c.x);
    };
    const onPage = (ev) => {
      if (ev.target?.closest?.('[data-compass-ui]')) return false;
      const vp = layerRef.current?.closest('[data-page-viewport]') || layerRef.current;
      const r = vp?.getBoundingClientRect();
      return Boolean(r) && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    };
    const end = (commit) => {
      const a = arc;
      arc = null;
      if (!a) return;
      if (a.pen) endPenSession();
      setPreview(null);
      if (commit && Math.abs(a.sweep) > 0.03) {
        const c = center();
        const shape = {
          type: 'arc',
          cx: c.x,
          cy: c.y,
          r: instRef.current.radius,
          start: a.a0,
          end: a.a0 + a.sweep,
          ccw: a.sweep < 0,
          lockId: instRef.current.locked,
        };
        liveRef.current.onCommitStroke?.(shape, arcPoints(shape));
      }
    };
    const down = (ev) => {
      if (arc) {
        if (ev.pointerType === 'touch' && arc.touch) {
          end(false); // second doigt : c'est un pincement, l'arc est abandonné
          return;
        }
        ev.stopPropagation();
        ev.preventDefault();
        return;
      }
      if (!onPage(ev)) return;
      ev.stopPropagation();
      ev.preventDefault();
      if (ev.pointerType === 'touch' && isPenSessionActive()) return; // paume pendant le stylet
      const a0 = angleAt(ev);
      const pen = ev.pointerType !== 'touch';
      if (pen) beginPenSession();
      arc = { id: ev.pointerId, touch: !pen, pen, a0, prev: a0, sweep: 0 };
      liveRef.current.onUpdate({ rotation: (a0 * 180) / Math.PI });
      setPreview({ start: a0, sweep: 0 });
    };
    const move = (ev) => {
      if (!arc || ev.pointerId !== arc.id) return;
      const a = angleAt(ev);
      let d = a - arc.prev;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      arc.prev = a;
      arc.sweep = Math.max(-2 * Math.PI, Math.min(2 * Math.PI, arc.sweep + d));
      liveRef.current.onUpdate({ rotation: ((arc.a0 + arc.sweep) * 180) / Math.PI });
      setPreview({ start: arc.a0, sweep: arc.sweep });
    };
    const up = (ev) => {
      if (arc && ev.pointerId === arc.id) end(ev.type !== 'pointercancel');
    };
    // Un seul doigt qui trace : ni défilement ni tourne de page.
    const touchMove = (ev) => {
      if (arc?.touch && ev.touches.length === 1) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
      }
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('touchmove', touchMove, { capture: true, passive: false });
    return () => {
      end(false);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('touchmove', touchMove, { capture: true });
    };
  }, [locked, canInteract, layerRef]);

  // Progression : part du cercle couverte par les arcs de ce verrouillage (annuler un arc la fait reculer).
  const coverage = locked ? arcCoverage(lockedArcs(strokes, locked).map((st) => st.shape)) : 0;
  const complete = locked && isFullCoverage(coverage);
  const lock = () => onUpdate({ locked: `lock-${Date.now().toString(36)}` });
  const finish = () => {
    if (complete) {
      const { N: c } = compassParts(inst);
      onMergeLockedArcs?.(locked, fullCircleShape({ cx: c.x, cy: c.y, r: inst.radius }));
    }
    onUpdate({ locked: null });
  };

  const onHingeDown = (e) => {
    if (!canInteract || instRef.current.locked) return;
    setSnapRing(null);
    onBodyPointerDown(e);
  };
  const clearRingSoon = () => setTimeout(() => setSnapRing(null), 0);

  const { N, P, H, M, perp } = compassParts(inst);
  // Verrouillé : la barre (progression, Terminer) reste fixe, hors du cercle, pour ne pas
  // se trouver sous le doigt qui trace ; sous le cercle, ou au-dessus faute de place.
  const barGap = 26 / (scale || 1); // en pixels d'écran, quel que soit le zoom
  const below = N.y + inst.radius + barGap;
  const pill = inst.locked
    ? { x: N.x, y: below < PAGE_H - barGap ? below : N.y - inst.radius - barGap }
    : { x: M.x - perp.x * 26, y: M.y - perp.y * 26 };
  const toward = (from, to, len) => {
    const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: from.x + ((to.x - from.x) / d) * len, y: from.y + ((to.y - from.y) / d) * len };
  };
  // Cadenas : au niveau de la pointe, du côté opposé à la mine ; assez loin pour laisser la pointe libre.
  const needleDir = toward(P, N, 1);
  const needleSide = { x: needleDir.x - P.x, y: needleDir.y - P.y };
  const lockPos = { x: N.x, y: N.y };
  const lockOff = { x: needleSide.x * 46, y: needleSide.y * 46 }; // pixels d'écran
  const grip = { x: H.x, y: H.y - 26 }; // poignée au-dessus de la charnière
  // Silhouettes : une branche est une bande qui s'affine vers le bout.
  const taper = (from, to, wFrom, wTo, off = 0) => {
    const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const nx = -(to.y - from.y) / d;
    const ny = (to.x - from.x) / d;
    const pt = (o, w) => `${(o.x + nx * (off + w)).toFixed(1)},${(o.y + ny * (off + w)).toFixed(1)}`;
    return `${pt(from, wFrom)} ${pt(to, wTo)} ${pt(to, -wTo)} ${pt(from, -wFrom)}`;
  };
  const legLen = (a) => Math.hypot(a.x - H.x, a.y - H.y);
  const tipLen = Math.min(20, legLen(N) * 0.35);
  const holderLen = Math.min(40, legLen(P) * 0.6);
  const needleKnee = toward(N, H, tipLen);
  const holderTop = toward(P, H, holderLen);
  const holderBase = toward(P, H, holderLen * 0.6);
  const legNeedle = taper(H, needleKnee, 5.2, 3.2);
  const legNeedleShine = taper(H, needleKnee, 1.6, 1, -1.2);
  const needleTip = taper(needleKnee, N, 2.6, 0.35);
  const legPencil = taper(H, holderTop, 5.2, 3.4);
  const legPencilShine = taper(H, holderTop, 1.6, 1, -1.2);
  const holder = taper(holderTop, holderBase, 5.4, 4.6);
  const leadShape = taper(holderBase, P, 3.2, 0.6);
  const stem = taper(H, grip, 3, 3);
  // Ombre portée sur la feuille : la lumière vient d'en haut à gauche, l'ombre de la charnière
  // tombe sur la feuille, décalée vers la droite et le bas, et rejoint la pointe et la mine.
  const rise = M.y - H.y;
  const S = { x: M.x + rise * 0.3, y: M.y + rise * 0.3 };
  const shadowNeedle = taper(S, N, 5, 1.6);
  const shadowPencil = taper(S, P, 5, 1.6);
  // La branche la plus loin (en haut à l'écran) se dessine d'abord.
  const needleFirst = N.y <= P.y;
  const hit = canInteract ? { pointerEvents: 'auto' } : undefined;

  const applyDraft = () => {
    const v = parseFloat(String(draft).replace(',', '.'));
    if (Number.isFinite(v) && v > 0) onUpdate({ radius: clampRadius(cmToPx(v)) });
    setEditing(false);
  };

  let previewPath = null;
  if (preview && Math.abs(preview.sweep) > 0.001) {
    previewPath = arcPoints({ cx: N.x, cy: N.y, r: inst.radius, start: preview.start, end: preview.start + preview.sweep })
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  }

  return (
    <>
      <svg
        data-instrument
        aria-label="Compas"
        className={`absolute left-0 top-0 overflow-visible ${canInteract ? 'z-30' : 'z-10'}`}
        width={PAGE_W * scale}
        height={PAGE_H * scale}
        viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
        style={{ pointerEvents: 'none' }}
        onPointerUp={clearRingSoon}
      >
        {locked ? (
          // Cercle guide : ce qui reste à tracer.
          <circle
            cx={N.x}
            cy={N.y}
            r={inst.radius}
            fill="none"
            stroke="#2563eb"
            strokeOpacity={0.45}
            strokeWidth={1.2}
            strokeDasharray="6 6"
          />
        ) : null}
        {previewPath ? (
          <path d={previewPath} fill="none" stroke={penColor} strokeWidth={penThickness} strokeLinecap="round" />
        ) : null}
        {/* Compas debout, vu de dessus en plongée : ombre sur la feuille, deux branches, charnière haute */}
        <g aria-hidden="true" fill="#0f172a" opacity={0.24}>
          <polygon points={shadowNeedle} />
          <polygon points={shadowPencil} />
          <ellipse cx={S.x} cy={S.y} rx={9} ry={5} />
          <ellipse cx={N.x} cy={N.y} rx={3.5} ry={2} />
          <ellipse cx={P.x} cy={P.y} rx={3.5} ry={2} />
        </g>
        {needleFirst ? (
          <>
        <g key="n">
          <polygon points={legNeedle} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} strokeLinejoin="round" />
          <polygon points={legNeedleShine} fill="#f8fafc" opacity={0.85} />
          <polygon points={needleTip} fill="#475569" stroke="#1e293b" strokeWidth={0.6} strokeLinejoin="round" />
        </g>
        <g key="p">
          <polygon points={legPencil} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} strokeLinejoin="round" />
          <polygon points={legPencilShine} fill="#f8fafc" opacity={0.85} />
          <polygon points={holder} fill="#94a3b8" stroke="#475569" strokeWidth={0.9} strokeLinejoin="round" />
          <polygon points={leadShape} fill={penColor} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.6} strokeLinejoin="round" />
        </g>
          </>
        ) : (
          <>
        <g key="p">
          <polygon points={legPencil} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} strokeLinejoin="round" />
          <polygon points={legPencilShine} fill="#f8fafc" opacity={0.85} />
          <polygon points={holder} fill="#94a3b8" stroke="#475569" strokeWidth={0.9} strokeLinejoin="round" />
          <polygon points={leadShape} fill={penColor} stroke="#0f172a" strokeOpacity={0.4} strokeWidth={0.6} strokeLinejoin="round" />
        </g>
        <g key="n">
          <polygon points={legNeedle} fill="#cbd5e1" stroke="#64748b" strokeWidth={0.9} strokeLinejoin="round" />
          <polygon points={legNeedleShine} fill="#f8fafc" opacity={0.85} />
          <polygon points={needleTip} fill="#475569" stroke="#1e293b" strokeWidth={0.6} strokeLinejoin="round" />
        </g>
          </>
        )}
        {/* Charnière et poignée moletée */}
        <polygon points={stem} fill="#94a3b8" stroke="#475569" strokeWidth={0.9} strokeLinejoin="round" />
        <circle cx={H.x} cy={H.y} r={11} fill="#94a3b8" stroke="#475569" strokeWidth={1.2} />
        <circle cx={H.x} cy={H.y} r={6.5} fill="#e2e8f0" stroke="#64748b" strokeWidth={0.9} />
        <line x1={H.x - 5} y1={H.y} x2={H.x + 5} y2={H.y} stroke="#64748b" strokeWidth={1.4} strokeLinecap="round" />
        <circle cx={grip.x} cy={grip.y} r={8.5} fill="#cbd5e1" stroke="#475569" strokeWidth={1.2} />
        <circle cx={grip.x} cy={grip.y} r={6.2} fill="none" stroke="#64748b" strokeWidth={2.4} strokeDasharray="1.4 1.4" />
        <circle cx={grip.x} cy={grip.y} r={3} fill="#f1f5f9" />
        {snapRing ? <circle cx={snapRing.x} cy={snapRing.y} r={9} fill="none" stroke="#2563eb" strokeWidth={2} /> : null}

        {locked ? <circle cx={N.x} cy={N.y} r={4} fill="#2563eb" /> : null}
        {/* Zones de prise (invisibles) ; verrouillé, plus rien ne bouge */}
        {canInteract && !locked ? (
          <>
            <line
              x1={N.x} y1={N.y} x2={H.x} y2={H.y}
              stroke="transparent" strokeWidth={22} style={hit} className="touch-none cursor-grab"
              onPointerDown={onHingeDown}
            />
            <line
              x1={P.x} y1={P.y} x2={H.x} y2={H.y}
              stroke="transparent" strokeWidth={22} style={hit} className="touch-none cursor-grab"
              onPointerDown={onHingeDown}
            />
            <circle cx={H.x} cy={H.y} r={24} fill="transparent" style={hit} className="touch-none cursor-grab" onPointerDown={onHingeDown} />
            <line
              x1={H.x} y1={H.y} x2={grip.x} y2={grip.y}
              stroke="transparent" strokeWidth={26} style={hit} className="touch-none cursor-grab"
              onPointerDown={onHingeDown}
            />
            <circle cx={N.x} cy={N.y} r={20} fill="transparent" style={hit} className="touch-none cursor-move" onPointerDown={(e) => startPart(e, 'needle')} />
            <circle cx={P.x} cy={P.y} r={22} fill="transparent" style={hit} className="touch-none cursor-crosshair" onPointerDown={(e) => startPart(e, 'pencil')} />
          </>
        ) : null}
      </svg>

      {/* Rayon : toucher pour taper la valeur exacte */}
      <div
        data-compass-ui
        className="absolute z-40 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1"
        style={{ left: pill.x * scale, top: pill.y * scale, pointerEvents: canInteract ? 'auto' : 'none' }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {locked ? (
          <>
            <span
              role="status"
              className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 type-footnote font-semibold tabular-nums shadow-md ${
                complete ? 'bg-green-600 text-white' : 'bg-blue-600 text-white'
              }`}
              aria-label={complete ? 'Cercle complet' : `Cercle tracé à ${Math.round((coverage * 180) / Math.PI)} degrés sur 360`}
            >
              <Lock className="h-3 w-3" aria-hidden="true" />
              {formatCm(inst.radius)} · {complete ? 'Cercle complet' : `${Math.round((coverage * 180) / Math.PI)}° / 360°`}
            </span>
            {canInteract ? (
              <button
                type="button"
                onClick={finish}
                className="flex items-center gap-1 whitespace-nowrap rounded-full bg-ui-label px-2.5 py-1 type-footnote font-semibold text-ui-canvas shadow-md"
                aria-label="Terminer et déverrouiller le compas"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                Terminer
              </button>
            ) : null}
          </>
        ) : editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyDraft();
            }}
            className="flex items-center gap-1 rounded-full bg-ui-label px-2 py-1 text-ui-canvas shadow-md"
          >
            <input
              autoFocus
              id={`rayon-${inst.id}`}
              inputMode="decimal"
              aria-label="Rayon en centimètres"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={applyDraft}
              className="w-14 bg-transparent text-right type-footnote font-semibold tabular-nums outline-none"
            />
            <span className="type-footnote">cm</span>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft((inst.radius / cmToPx(1)).toFixed(1).replace('.', ','));
              setEditing(true);
            }}
            className="rounded-full bg-ui-label px-2.5 py-1 type-footnote font-semibold tabular-nums text-ui-canvas shadow-md"
            aria-label={`Rayon ${formatCm(inst.radius)} : toucher pour taper la valeur`}
          >
            {formatCm(inst.radius)}
          </button>
        )}
      </div>

      {/* Cadenas : petit rond au niveau de la pointe (zone tactile de 40 px). Vert = déverrouillé,
          rouge = verrouillé ; toucher le cadenas rouge termine, comme Terminer. */}
      {canInteract ? (
        <button
          type="button"
          data-compass-ui
          onPointerDown={(e) => e.stopPropagation()}
          onClick={locked ? finish : lock}
          className="pointer-events-auto absolute z-40 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
          style={{ left: lockPos.x * scale + lockOff.x, top: lockPos.y * scale + lockOff.y }}
          aria-label={locked ? 'Déverrouiller le compas (terminer)' : 'Verrouiller le centre et le rayon'}
          title={locked ? 'Déverrouiller' : 'Verrouiller'}
        >
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full text-white shadow-md ring-1 ring-black/15 ${
              locked ? 'bg-red-600' : 'bg-green-600'
            }`}
          >
            {locked ? <Lock className="h-3.5 w-3.5" aria-hidden="true" /> : <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />}
          </span>
        </button>
      ) : null}

      {canInteract ? (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          data-compass-ui
          className="pointer-events-auto absolute z-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 p-1 text-white shadow"
          style={{ left: (grip.x + 30) * scale, top: grip.y * scale }}
          data-remove-for={inst.id}
          aria-label="Retirer le compas"
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
      <AnglePill inst={{ x: H.x, y: H.y }} scale={scale} angle={angle} />
    </>
  );
};

/* ── Rapporteur (géométrie, spec section 4) ──────────────────────────── */

const ZERO_LINE_SNAP = 3; // degrés
const ZERO_LINE_NEAR = cmToPx(0.3); // le trait doit passer à moins de 3 mm du centre

/**
 * Rapporteur : demi-cercle de 10 cm, double graduation (0 à 180° dans les deux
 * sens). Centre en (x, y), 0° le long de la base (rotation). L'aiguille, tournée
 * au doigt, donne l'angle au degré ; le stylo s'accroche le long de l'aiguille.
 */
const Protractor = ({ inst, scale, tool, onUpdate, onRemove, layerRef, onDrawPointerDown, strokes }) => {
  const canInteract = tool === 'ruler' || tool === 'pen' || tool === 'highlighter';
  const instRef = useRef(inst);
  instRef.current = inst;
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const [snapRing, setSnapRing] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const R = PROTRACTOR_RADIUS;
  const needle = inst.needle ?? 60;

  const toPage = (cx, cy) => {
    const r = layerRef.current?.getBoundingClientRect();
    return { x: (cx - (r?.left || 0)) / scale, y: (cy - (r?.top || 0)) / scale };
  };

  // Le centre s'aimante aux points d'accroche (sommet de l'angle à mesurer).
  const constrainMove = (candidate, finger, st) => {
    st.snapPts = st.snapPts || collectSnapPoints(strokesRef.current);
    const hit = nearestSnapPoint(candidate, st.snapPts);
    setSnapRing(hit);
    return hit ? { x: hit.x, y: hit.y } : candidate;
  };

  // La ligne du 0° s'aligne sur un trait droit qui passe près du centre, à 3° près ; sinon multiples de 15°.
  const snapRotation = (deg) => {
    const cur = instRef.current;
    let best = null;
    collectSegments(strokesRef.current).forEach(([a, b]) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) return;
      const off = Math.abs((cur.x - a.x) * dy - (cur.y - a.y) * dx) / len;
      if (off > ZERO_LINE_NEAR) return;
      const segDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      let diff = (((deg - segDeg) % 180) + 180) % 180;
      if (diff > 90) diff -= 180;
      if (Math.abs(diff) <= ZERO_LINE_SNAP && (!best || Math.abs(diff) < Math.abs(best))) best = diff;
    });
    if (best != null) return Math.round((deg - best) * 100) / 100;
    return snapAngle(deg, 'protractor');
  };

  const { onBodyPointerDown, angle } = useInstrumentGesture({
    inst,
    scale,
    layerRef,
    onUpdate,
    onDrawPointerDown,
    constrainMove,
    snapRotation,
    pivotAtAnchor: true,
    onRing: setSnapRing,
  });
  const togglePin = () => {
    setSnapRing(null);
    onUpdate({ pin: inst.pin ? null : { x: inst.x, y: inst.y } });
  };

  const onKnobDown = (e) => {
    if (!canInteract || (e.pointerType === 'touch' && isPenBusy())) return;
    e.stopPropagation();
    e.preventDefault();
    const pen = e.pointerType === 'pen';
    if (pen) beginPenSession();
    const id = e.pointerId;
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const cur = instRef.current;
      const p = toPage(ev.clientX, ev.clientY);
      const u = protractorDirection(cur, 0);
      const w = protractorDirection(cur, 90);
      const vx = p.x - cur.x;
      const vy = p.y - cur.y;
      let deg = (Math.atan2(vx * w.x + vy * w.y, vx * u.x + vy * u.y) * 180) / Math.PI;
      if (deg < 0) deg = deg < -90 ? 180 : 0; // sous la base : on reste au bord le plus proche
      onUpdate({ needle: Math.round(Math.min(180, Math.max(0, deg))) });
    };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      if (pen) endPenSession();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const applyDraft = () => {
    const v = parseFloat(String(draft).replace(',', '.'));
    if (Number.isFinite(v)) onUpdate({ needle: Math.round(Math.min(180, Math.max(0, v)) * 10) / 10 });
    setEditing(false);
  };

  // Points en coordonnées locales : base le long de +x, haut de l'instrument vers −y.
  const at = (deg, rr) => {
    const t = (deg * Math.PI) / 180;
    return { x: rr * Math.cos(t), y: -rr * Math.sin(t) };
  };
  const knobLocal = at(needle, R + cmToPx(1.2));
  const d = protractorDirection(inst, needle);
  const pillPos = { x: inst.x + d.x * (R + cmToPx(2.2)), y: inst.y + d.y * (R + cmToPx(2.2)) };
  const base = protractorDirection(inst, 0);
  const down = { x: -protractorDirection(inst, 90).x, y: -protractorDirection(inst, 90).y };
  const removeAt = {
    x: inst.x - base.x * (R + 14) + down.x * 14,
    y: inst.y - base.y * (R + 14) + down.y * 14,
  };
  const downOff = cmToPx(0.7); // sous la bande de base, puis 34 px d'écran de plus
  const pinBtn = { x: inst.x + down.x * downOff, y: inst.y + down.y * downOff };
  const pinOff = { x: down.x * 34, y: down.y * 34 };
  const hit = canInteract ? { pointerEvents: 'auto' } : undefined;
  const fmt = (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')}°`;
  const baseH = cmToPx(0.7);

  return (
    <>
      <PinMarks pin={inst.pin} scale={scale} />
      {canInteract ? <PinButton pos={pinBtn} offset={pinOff} scale={scale} pinned={Boolean(inst.pin)} onToggle={togglePin} label="le rapporteur" /> : null}
      <svg
        data-instrument
        aria-label="Rapporteur"
        className={`absolute left-0 top-0 overflow-visible ${canInteract ? 'z-30' : 'z-10'}`}
        width={PAGE_W * scale}
        height={PAGE_H * scale}
        viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
        style={{ pointerEvents: 'none' }}
        onPointerUp={() => setTimeout(() => setSnapRing(null), 0)}
      >
        <g transform={`translate(${inst.x} ${inst.y}) rotate(${inst.rotation || 0})`}>
          {/* Corps : demi-disque transparent et bande de base */}
          <path
            d={`M ${-R - 10} ${baseH} L ${-R - 10} 0 L ${-R} 0 A ${R} ${R} 0 0 1 ${R} 0 L ${R + 10} 0 L ${R + 10} ${baseH} Z`}
            fill="rgba(226,236,248,0.62)"
            stroke="#475569"
            strokeWidth={1.2}
            style={{ filter: 'drop-shadow(0 2px 4px rgba(15,23,42,0.18))' }}
          />
          <path d={`M ${-R * 0.42} 0 A ${R * 0.42} ${R * 0.42} 0 0 1 ${R * 0.42} 0 Z`} fill="rgba(255,255,255,0.55)" stroke="rgba(71,85,105,0.5)" strokeWidth={0.8} />
          <line x1={-R} y1={0} x2={R} y2={0} stroke="#334155" strokeWidth={1} />
          {/* Graduation : un trait par degré, plus long tous les 5° et 10° */}
          {Array.from({ length: 181 }, (_, deg) => {
            const len = deg % 10 === 0 ? 16 : deg % 5 === 0 ? 11 : 6;
            const a = at(deg, R);
            const b = at(deg, R - len);
            return <line key={deg} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#334155" strokeWidth={deg % 10 === 0 ? 1.1 : 0.7} />;
          })}
          {Array.from({ length: 19 }, (_, k) => {
            const deg = k * 10;
            const o = at(deg, R - 26);
            const n = at(deg, R - 42);
            return (
              <g key={`l${deg}`} style={{ fontFamily: 'system-ui, sans-serif' }}>
                <text x={o.x} y={o.y} fontSize={10} fontWeight={600} fill="#1e293b" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${90 - deg} ${o.x} ${o.y})`}>
                  {deg}
                </text>
                <text x={n.x} y={n.y} fontSize={8} fill="#b91c1c" textAnchor="middle" dominantBaseline="middle" transform={`rotate(${90 - deg} ${n.x} ${n.y})`}>
                  {180 - deg}
                </text>
              </g>
            );
          })}
          {/* Centre */}
          <circle cx={0} cy={0} r={4} fill="none" stroke="#111827" strokeWidth={1.2} />
          <line x1={-9} y1={0} x2={9} y2={0} stroke="#111827" strokeWidth={1} />
          <line x1={0} y1={-9} x2={0} y2={4} stroke="#111827" strokeWidth={1} />
          {/* Aiguille */}
          <line x1={0} y1={0} x2={knobLocal.x} y2={knobLocal.y} stroke="#2563eb" strokeWidth={1.6} />
          <circle cx={knobLocal.x} cy={knobLocal.y} r={8} fill="#fff" stroke="#2563eb" strokeWidth={2} />
          {canInteract ? (
            <>
              <path
                d={`M ${-R - 10} ${baseH} L ${-R - 10} 0 L ${-R} 0 A ${R} ${R} 0 0 1 ${R} 0 L ${R + 10} 0 L ${R + 10} ${baseH} Z`}
                fill="transparent"
                style={hit}
                className="touch-none cursor-grab"
                onPointerDown={onBodyPointerDown}
              />
              <circle cx={knobLocal.x} cy={knobLocal.y} r={22} fill="transparent" style={hit} className="touch-none cursor-pointer" onPointerDown={onKnobDown} />
            </>
          ) : null}
        </g>
        {snapRing ? <circle cx={snapRing.x} cy={snapRing.y} r={9} fill="none" stroke="#2563eb" strokeWidth={2} /> : null}
      </svg>

      {/* Angle de l'aiguille : toucher pour taper la valeur exacte */}
      <div
        className="absolute z-40 -translate-x-1/2 -translate-y-1/2"
        style={{ left: pillPos.x * scale, top: pillPos.y * scale, pointerEvents: canInteract ? 'auto' : 'none' }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyDraft();
            }}
            className="flex items-center gap-0.5 rounded-full bg-brand-600 px-2 py-1 text-white shadow-md"
          >
            <input
              autoFocus
              id={`angle-${inst.id}`}
              inputMode="decimal"
              aria-label="Angle en degrés"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={applyDraft}
              className="w-10 bg-transparent text-right type-footnote font-semibold tabular-nums outline-none"
            />
            <span className="type-footnote">°</span>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraft(String(needle).replace('.', ','));
              setEditing(true);
            }}
            className="rounded-full bg-brand-600 px-2.5 py-1 type-footnote font-semibold tabular-nums text-white shadow-md"
            aria-label={`Angle ${fmt(needle)} : toucher pour taper la valeur`}
          >
            {fmt(needle)}
          </button>
        )}
      </div>

      {canInteract ? (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="pointer-events-auto absolute z-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 p-1 text-white shadow"
          style={{ left: removeAt.x * scale, top: removeAt.y * scale }}
          data-remove-for={inst.id}
          aria-label="Retirer le rapporteur"
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
      <AnglePill inst={{ x: inst.x, y: inst.y - R - 20 }} scale={scale} angle={angle} />
    </>
  );
};

const GeometryInstruments = ({
  instruments = [],
  scale,
  tool,
  onChange,
  onDrawPointerDown,
  strokes,
  penColor,
  penThickness,
  onCommitStroke,
  onMergeLockedArcs,
}) => {
  const layerRef = useRef(null);
  if (!instruments.length) return null;

  return (
    <div ref={layerRef} className="absolute inset-0 overflow-visible" style={{ zIndex: 25, pointerEvents: 'none' }}>
      {instruments.map((inst) => {
        const update = (patch) =>
          onChange(instruments.map((i) => (i.id === inst.id ? { ...i, ...patch } : i)));
        const remove = () => onChange(instruments.filter((i) => i.id !== inst.id));

        if (inst.type === 'ruler') {
          return (
            <GoodNotesRuler
              key={inst.id}
              inst={inst}
              scale={scale}
              tool={tool}
              onUpdate={update}
              onRemove={remove}
              layerRef={layerRef}
              onDrawPointerDown={onDrawPointerDown}
              strokes={strokes}
            />
          );
        }
        if (inst.type === 'setSquare') {
          return (
            <SetSquare
              key={inst.id}
              ruler={instruments.find((i) => i.type === 'ruler')}
              inst={inst}
              scale={scale}
              tool={tool}
              onUpdate={update}
              onRemove={remove}
              layerRef={layerRef}
              onDrawPointerDown={onDrawPointerDown}
              strokes={strokes}
            />
          );
        }
        if (inst.type === 'protractor') {
          return (
            <Protractor
              key={inst.id}
              inst={inst}
              scale={scale}
              tool={tool}
              onUpdate={update}
              onRemove={remove}
              layerRef={layerRef}
              onDrawPointerDown={onDrawPointerDown}
              strokes={strokes}
            />
          );
        }
        if (inst.type === 'compass') {
          return (
            <Compass
              key={inst.id}
              inst={inst}
              scale={scale}
              tool={tool}
              onUpdate={update}
              onRemove={remove}
              layerRef={layerRef}
              onDrawPointerDown={onDrawPointerDown}
              strokes={strokes}
              penColor={penColor}
              penThickness={penThickness}
              onCommitStroke={onCommitStroke}
              onMergeLockedArcs={onMergeLockedArcs}
            />
          );
        }
        return null;
      })}
    </div>
  );
};

export default GeometryInstruments;
