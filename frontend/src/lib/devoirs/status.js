/** Devoirs : calculs purs (couleur du compte à rebours, textes, note). Les dates viennent du serveur. */
const HOUR = 3600_000;
const DAY = 24 * HOUR;
export const SOON_MS = 3 * DAY;

export const timeOf = (iso) => new Date(iso).getTime();

/** « 3 j 4 h », « 5 h 12 min », « 12 min » : arrondi à la minute supérieure. */
export const duration = (ms) => {
  const min = Math.max(1, Math.ceil(Math.abs(ms) / 60_000));
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  if (d) return h ? `${d} j ${h} h` : `${d} j`;
  if (h) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  return `${min} min`;
};

/**
 * État d'un devoir reçu. `tone` : white (du temps), yellow (3 jours ou moins), red (24 h ou moins, ou
 * dépassé), green (remis).
 */
export const studentState = (devoir, now) => {
  const copy = devoir.copy;
  if (copy?.returned_at) return { id: 'returned', tone: 'green', label: 'Corrigé' };
  if (copy) return { id: 'done', tone: 'green', label: copy.late ? 'Remis en retard' : 'Remis' };
  if (devoir.archived) return { id: 'archived', tone: 'white', label: 'Classe archivée' };
  const left = timeOf(devoir.due_at) - now;
  if (left <= 0) return { id: 'overdue', tone: 'red', label: `En retard de ${duration(left)}` };
  const tone = left <= DAY ? 'red' : left <= SOON_MS ? 'yellow' : 'white';
  return { id: 'todo', tone, label: `Reste ${duration(left)}` };
};

/** Pour l'enseignant : le temps qu'il reste à la classe. */
export const teacherState = (devoir, now) => {
  if (devoir.archived) return { id: 'archived', tone: 'white', label: 'Classe archivée' };
  const left = timeOf(devoir.due_at) - now;
  if (left <= 0) return { id: 'closed', tone: 'white', label: 'Date passée' };
  return { id: 'open', tone: left <= DAY ? 'red' : left <= SOON_MS ? 'yellow' : 'white', label: `Reste ${duration(left)}` };
};

export const TONES = {
  white: 'bg-white text-slate-900 ring-1 ring-slate-300 dark:ring-white/40',
  yellow: 'bg-amber-300 text-amber-950',
  red: 'bg-red-600 text-white',
  green: 'bg-emerald-700 text-white',
};

export const formatDate = (iso) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** « 15,5 » → 15.5 ; null si vide ; NaN si ce n'est pas une note entre 0 et `max`. */
export const parseMark = (text, max) => {
  const raw = String(text ?? '').trim().replace(',', '.');
  if (!raw) return null;
  const value = /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
  return value >= 0 && value <= max ? value : NaN;
};

export const formatMark = (mark, max) => `${String(mark).replace('.', ',')} / ${max}`;

/** À rendre, du plus urgent au moins urgent. Une classe archivée n'attend plus rien. */
export const pending = (learning, now) =>
  (learning || []).filter((d) => !d.copy && !d.archived).sort((a, b) => timeOf(a.due_at) - timeOf(b.due_at));

const pad = (n) => String(n).padStart(2, '0');
/** La date limite dans l'emploi du temps : une demi-heure qui finit à l'heure limite, sans franchir minuit. */
export const planningEvents = (learning) =>
  (learning || [])
    .filter((d) => !d.copy && !d.archived)
    .map((d) => {
      const due = new Date(d.due_at);
      const end = Math.max(30, due.getHours() * 60 + due.getMinutes());
      const clock = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
      return {
        id: `devoir:${d.id}`,
        devoirId: d.id,
        title: `À rendre : ${d.title}`.slice(0, 80),
        kind: 'devoir',
        date: `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`,
        start: clock(end - 30),
        end: clock(end),
        weekly: false,
        place: String(d.class_name || '').slice(0, 60),
        reminder: null,
      };
    });

/** Ce qui est nouveau depuis la dernière fois : clés à retenir et annonces à faire. */
export const announcements = (data, seen) => {
  const items = [];
  (data?.learning || []).forEach((d) => {
    if (!d.copy && !d.archived) items.push({ key: `new:${d.id}:${d.due_at}`, devoir: d.id, title: 'Devoir à rendre', body: `${d.title} · ${formatDate(d.due_at)}` });
    if (d.copy?.returned_at) items.push({ key: `ret:${d.id}:${d.copy.returned_at}`, devoir: d.id, title: 'Copie corrigée', body: d.title });
  });
  (data?.teaching || []).forEach((d) => {
    if (d.submitted > d.graded) items.push({ key: `sub:${d.id}:${d.submitted}`, devoir: d.id, title: 'Copie à corriger', body: `${d.title} · ${d.submitted} remise(s)` });
  });
  return { keys: items.map((i) => i.key), fresh: items.filter((i) => !seen.has(i.key)) };
};
