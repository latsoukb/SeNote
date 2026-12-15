import React, { useRef, useState } from 'react';
import { X, RotateCw } from 'lucide-react';
import { cmToPx } from '../lib/pageDimensions';
import { RULER_THICKNESS, getRulerLengthPx, getSetSquareLegPx } from '../lib/instrumentSnap';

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
const EdgeScale = ({ lengthCm, scale, edge }) => {
  const totalMm = Math.round(lengthCm * 10);
  const mmPx = cmToPx(0.1) * scale;
  const totalPx = cmToPx(lengthCm) * scale;

  const tickStyle = (mm, tickLen) => {
    const pos = mm * mmPx;
    const isCm = mm % 10 === 0;
    const label = isCm ? `${mm / 10}` : null;

    if (edge === 'top') {
      return {
        tick: {
          left: pos,
          bottom: 0,
          width: 1,
          height: tickLen,
          transform: 'translateX(-50%)',
        },
        label: label
          ? {
              left: pos,
              bottom: tickLen + 2 * scale,
              transform: 'translateX(-50%)',
              fontSize: 8 * scale,
            }
          : null,
      };
    }
    if (edge === 'left') {
      return {
        tick: {
          top: pos,
          right: 0,
          width: tickLen,
          height: 1,
          transform: 'translateY(-50%)',
        },
        label: label
          ? {
              top: pos,
              right: tickLen + 2 * scale,
              transform: 'translateY(-50%)',
              fontSize: 8 * scale,
            }
          : null,
      };
    }
    if (edge === 'hypotenuse') {
      return {
        tick: {
          left: pos,
          top: 0,
          width: 1,
          height: tickLen,
          transform: 'translateX(-50%)',
        },
        label: label
          ? {
              left: pos,
              top: tickLen + 2 * scale,
              transform: 'translateX(-50%)',
              fontSize: 7 * scale,
            }
          : null,
      };
    }
    return { tick: {}, label: null };
  };

  return (
    <>
      {Array.from({ length: totalMm + 1 }, (_, mm) => {
        const isCm = mm % 10 === 0;
        const isHalf = mm % 5 === 0;
        const tickLen = (isCm ? 16 : isHalf ? 11 : 6) * scale;
        const { tick, label: labelStyle } = tickStyle(mm, tickLen);

        return (
          <React.Fragment key={mm}>
            <div className="absolute bg-slate-600 pointer-events-none" style={tick} />
            {labelStyle && (
              <span
                className="absolute text-slate-600 font-medium select-none pointer-events-none"
                style={labelStyle}
              >
                {mm / 10}
              </span>
            )}
          </React.Fragment>
        );
      })}
      {edge === 'top' && (
        <span
          className="absolute text-slate-500 select-none pointer-events-none"
          style={{ left: 4 * scale, bottom: 4 * scale, fontSize: 7 * scale }}
        >
          cm
        </span>
      )}
      {edge === 'left' && (
        <span
          className="absolute text-slate-500 select-none pointer-events-none"
          style={{ top: 4 * scale, right: 4 * scale, fontSize: 7 * scale }}
        >
          cm
        </span>
      )}
      {edge === 'hypotenuse' && (
        <span
          className="absolute text-slate-500 select-none pointer-events-none"
          style={{ left: totalPx - 18 * scale, top: 4 * scale, fontSize: 7 * scale }}
        >
          cm
        </span>
      )}
    </>
  );
};

/** Angles où l'instrument s'aimante en rotation (décision 1 ; équerre : spec section 2). */
const SNAP = {
  ruler: { angles: [0, 90, 180, 270], within: 5 },
  setSquare: { angles: Array.from({ length: 24 }, (_, i) => i * 15), within: 3 },
};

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

/**
 * Gestes sur un instrument (décision 1) :
 * - le stylet trace toujours : son appui est confié à la page (onDrawPointerDown) ;
 * - un doigt (ou la souris) déplace l'instrument ;
 * - deux doigts le font pivoter autour de leur milieu, avec aimantation et angle affiché ;
 * - le bouton de rotation reste (souris, habitudes) : rotation autour du point d'ancrage.
 */
const useInstrumentGesture = ({ inst, scale, layerRef, onUpdate, onDrawPointerDown }) => {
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
    if (pts.length >= 2) {
      const [a, b] = pts;
      st.mode = 'twofinger';
      st.orig = { x: cur.x, y: cur.y, rotation: cur.rotation || 0 };
      st.m0 = toPage((a.x + b.x) / 2, (a.y + b.y) / 2);
      st.a0 = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      setAngle(norm360(st.orig.rotation));
    } else if (pts.length === 1) {
      st.mode = 'move';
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
      onUpdate({ x: st.orig.x + (p.x - st.p0.x) / scale, y: st.orig.y + (p.y - st.p0.y) / scale });
    } else if (st.mode === 'twofinger') {
      const [a, b] = [...st.pointers.values()];
      const a1 = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      const m1 = toPage((a.x + b.x) / 2, (a.y + b.y) / 2);
      const rotation = snapAngle(st.orig.rotation + (a1 - st.a0), type);
      const delta = ((rotation - st.orig.rotation) * Math.PI) / 180;
      // Le point de l'instrument sous le milieu des doigts y reste.
      const moved = rotateAround({ x: st.orig.x, y: st.orig.y }, st.m0, delta);
      onUpdate({ x: moved.x + (m1.x - st.m0.x), y: moved.y + (m1.y - st.m0.y), rotation });
      setAngle(norm360(rotation));
    } else if (st.mode === 'handle') {
      const pivot = st.pivotClient;
      const a1 = (Math.atan2(ev.clientY - pivot.y, ev.clientX - pivot.x) * 180) / Math.PI;
      const rotation = snapAngle(st.orig.rotation + (a1 - st.a0), type);
      onUpdate({ rotation });
      setAngle(norm360(rotation));
    }
  };

  const onUp = (ev) => {
    const st = g.current;
    if (!st.pointers.has(ev.pointerId)) return;
    st.pointers.delete(ev.pointerId);
    if (st.mode === 'handle' || st.pointers.size === 0) {
      st.pointers.clear();
      st.mode = null;
      setAngle(null);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      return;
    }
    begin(); // il reste un doigt : on continue en déplacement
  };

  const listen = () => {
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onBodyPointerDown = (e) => {
    // Le stylet trace, même sur l'instrument : la page s'en occupe.
    if (e.pointerType === 'pen') {
      onDrawPointerDown?.(e);
      return;
    }
    e.stopPropagation(); // ni défilement, ni page qui tourne
    e.preventDefault();
    const st = g.current;
    if (st.mode === 'handle') return;
    const first = st.pointers.size === 0;
    st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    begin();
    if (first) listen();
  };

  const onHandlePointerDown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const st = g.current;
    if (st.pointers.size) return;
    const cur = instRef.current;
    const r = layerRef.current?.getBoundingClientRect();
    st.pivotClient = { x: (r?.left || 0) + cur.x * scale, y: (r?.top || 0) + cur.y * scale };
    st.orig = { rotation: cur.rotation || 0 };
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

const InstrumentControls = ({ canInteract, onHandlePointerDown, onRemove, rotateTitle }) => {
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
        className="absolute -top-3 -left-3 p-1 bg-red-500 text-white rounded-full shadow pointer-events-auto"
        aria-label="Retirer"
      >
        <X className="w-3 h-3" />
      </button>
    </>
  );
};

const GoodNotesRuler = ({ inst, scale, tool, onUpdate, onRemove, layerRef, onDrawPointerDown }) => {
  const canInteract = tool === 'ruler' || tool === 'pen' || tool === 'highlighter';
  const len = getRulerLengthPx(inst);
  const lengthCm = inst.lengthCm ?? 30;
  const thick = RULER_THICKNESS;
  const { onBodyPointerDown, onHandlePointerDown, angle } = useInstrumentGesture({
    inst,
    scale,
    layerRef,
    onUpdate,
    onDrawPointerDown,
  });

  return (
    <>
    <AnglePill inst={inst} scale={scale} angle={angle} />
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
        canInteract={canInteract}
        onHandlePointerDown={onHandlePointerDown}
        onRemove={onRemove}
        rotateTitle="Pivoter la règle"
      />
    </div>
    </>
  );
};

const GoodNotesSetSquare = ({ inst, scale, tool, onUpdate, onRemove, layerRef, onDrawPointerDown }) => {
  const canInteract = tool === 'ruler' || tool === 'pen' || tool === 'highlighter';
  const leg = getSetSquareLegPx(inst);
  const legCm = inst.legCm ?? 10;
  const hypoCm = legCm * Math.SQRT2;
  const hypo = leg * Math.SQRT2;
  const thick = RULER_THICKNESS;
  const { onBodyPointerDown, onHandlePointerDown, angle } = useInstrumentGesture({
    inst,
    scale,
    layerRef,
    onUpdate,
    onDrawPointerDown,
  });

  return (
    <>
    <AnglePill inst={inst} scale={scale} angle={angle} />
    <div
      data-instrument
      className={`absolute ${canInteract ? 'pointer-events-none z-30' : 'pointer-events-none z-10'}`}
      style={{
        left: inst.x * scale,
        top: inst.y * scale,
        transform: `rotate(${inst.rotation || 0}deg)`,
        transformOrigin: '0 0',
      }}
    >
      <div className="relative" style={{ width: leg * scale, height: leg * scale }}>
        <svg
          className="absolute inset-0 pointer-events-none"
          width={leg * scale}
          height={leg * scale}
          viewBox={`0 0 ${leg} ${leg}`}
        >
          <polygon
            points={`0,0 ${leg},0 0,${leg}`}
            fill="rgba(255,255,255,0.78)"
            stroke="rgba(100,116,139,0.65)"
            strokeWidth="1.5"
          />
        </svg>

        <div
          onPointerDown={canInteract ? onBodyPointerDown : undefined}
          className={`absolute inset-0 ${
            canInteract ? 'pointer-events-auto cursor-grab touch-none active:cursor-grabbing' : ''
          }`}
          style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
        />

        {/* Côté court horizontal — graduations vers l'extrémité droite */}
        <div
          className="absolute left-0 overflow-visible pointer-events-none"
          style={{ top: -thick * scale, width: leg * scale, height: thick * scale }}
        >
          <EdgeScale lengthCm={legCm} scale={scale} edge="top" />
        </div>

        {/* Côté court vertical — graduations vers l'extrémité basse */}
        <div
          className="absolute top-0 overflow-visible pointer-events-none"
          style={{ left: -thick * scale, width: thick * scale, height: leg * scale }}
        >
          <EdgeScale lengthCm={legCm} scale={scale} edge="left" />
        </div>

        {/* Hypoténuse (côté long) — graduations le long de l'extrémité */}
        <div
          className="absolute overflow-visible pointer-events-none"
          style={{
            left: leg * scale,
            top: 0,
            width: hypo * scale,
            height: thick * scale,
            transformOrigin: '0 0',
            transform: 'rotate(135deg)',
          }}
        >
          <EdgeScale lengthCm={hypoCm} scale={scale} edge="hypotenuse" />
        </div>
      </div>
      <InstrumentControls
        canInteract={canInteract}
        onHandlePointerDown={onHandlePointerDown}
        onRemove={onRemove}
        rotateTitle="Pivoter l'équerre"
      />
    </div>
    </>
  );
};

const GeometryInstruments = ({ instruments = [], scale, tool, onChange, onDrawPointerDown }) => {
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
            />
          );
        }
        if (inst.type === 'setSquare') {
          return (
            <GoodNotesSetSquare
              key={inst.id}
              inst={inst}
              scale={scale}
              tool={tool}
              onUpdate={update}
              onRemove={remove}
              layerRef={layerRef}
              onDrawPointerDown={onDrawPointerDown}
            />
          );
        }
        return null;
      })}
    </div>
  );
};

export default GeometryInstruments;
