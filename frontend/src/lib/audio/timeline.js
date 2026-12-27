/**
 * Lien entre un enregistrement et l'écriture, sans rien ajouter aux cahiers : l'identifiant d'un trait
 * contient l'heure où il a été commencé (`s-<ms>-…`).
 */
import { getStrokeBounds } from '../shapeGeometry';

/** Heure (ms) où le trait a été commencé, ou null (trait importé, ancien format). */
export const strokeTime = (stroke) => {
  const m = /^s-(\d{13})-/.exec(stroke?.id || '');
  return m ? Number(m[1]) : null;
};

/** L'horloge de l'enregistrement ne compte pas les pauses : `segments` = [{ at, from }] (heure, seconde). */
export const secondsAt = (recording, time) => {
  const segments = recording.segments?.length ? recording.segments : [{ at: recording.startedAt, from: 0 }];
  let hit = null;
  for (const s of segments) if (time >= s.at) hit = s;
  if (!hit) return null;
  const next = segments[segments.indexOf(hit) + 1];
  const seconds = hit.from + (time - hit.at) / 1000;
  const end = next ? next.from : recording.duration;
  return seconds > end + 0.5 ? null : Math.min(seconds, end);
};

/** Traits écrits pendant l'enregistrement : [{ id, pageId, second }], dans l'ordre. */
export const timelineOf = (recording, pages) =>
  pages
    .flatMap((p) =>
      (p.strokes || []).map((s) => {
        const time = strokeTime(s);
        const second = time === null ? null : secondsAt(recording, time);
        return second === null ? null : { id: s.id, pageId: p.id, second };
      })
    )
    .filter(Boolean)
    .sort((a, b) => a.second - b.second);

/** Ce qui s'écrivait à la seconde `now` : les traits des `span` dernières secondes, sur la page du dernier. */
export const writtenAt = (timeline, now, span = 3) => {
  const recent = timeline.filter((t) => t.second <= now + 0.2 && t.second > now - span);
  const last = recent[recent.length - 1];
  return last ? { pageId: last.pageId, ids: new Set(recent.filter((t) => t.pageId === last.pageId).map((t) => t.id)) } : null;
};

/** Trait le plus proche d'un point de la page, à `reach` unités au plus. */
export const nearestStroke = (strokes, at, reach = 28) => {
  let best = null;
  let distance = reach;
  for (const s of strokes || []) {
    const b = getStrokeBounds(s);
    if (!b || at.x < b.x - reach || at.x > b.x + b.w + reach || at.y < b.y - reach || at.y > b.y + b.h + reach) continue;
    for (const p of s.points || []) {
      const d = Math.hypot(p.x - at.x, p.y - at.y);
      if (d < distance) {
        distance = d;
        best = s;
      }
    }
  }
  return best;
};

export const formatSeconds = (value) => {
  const s = Math.max(0, Math.floor(value || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
};
