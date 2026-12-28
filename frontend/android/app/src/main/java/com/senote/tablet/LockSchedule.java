package com.senote.tablet;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.GregorianCalendar;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Heures de blocage calculées à partir de l'emploi du temps. Aucun appel Android : testé sur l'ordinateur.
 * Chaque jour de cours : du début du premier cours à la fin du dernier, pauses comprises, à l'heure de l'école.
 */
final class LockSchedule {

    /** Bloqué maintenant ou non, et l'instant du prochain changement (0 : aucun prévu). */
    static final class State {
        final boolean locked;
        final long until;

        State(boolean locked, long until) {
            this.locked = locked;
            this.until = until;
        }
    }

    private static final long DAY = 86_400_000L;
    /** Assez pour voir la reprise après la plus longue fermeture permise (200 jours). */
    private static final int HORIZON_DAYS = 215;
    /** Une journée plus longue est une erreur de saisie : la tablette se libère quand même. */
    private static final int MAX_MINUTES = 14 * 60;

    private LockSchedule() {}

    static boolean isEmpty(JSONObject schedule) {
        JSONArray groups = schedule == null ? null : schedule.optJSONArray("groups");
        if (groups == null) return true;
        for (int i = 0; i < groups.length(); i++) {
            JSONObject g = groups.optJSONObject(i);
            JSONArray lessons = g == null ? null : g.optJSONArray("lessons");
            if (lessons != null && lessons.length() > 0) return false;
        }
        return true;
    }

    static State at(JSONObject schedule, long now) {
        if (isEmpty(schedule)) return new State(false, 0);
        for (long[] w : windows(schedule, now)) {
            if (w[1] <= now) continue;
            return w[0] <= now ? new State(true, w[1]) : new State(false, w[0]);
        }
        return new State(false, 0);
    }

    /** Une plage par jour de cours, triées, jamais superposées. */
    static List<long[]> windows(JSONObject schedule, long now) {
        JSONArray groups = schedule.optJSONArray("groups");
        List<String> zones = new ArrayList<>();
        for (int i = 0; groups != null && i < groups.length(); i++) {
            JSONObject g = groups.optJSONObject(i);
            String tz = g == null ? null : zone(g);
            if (tz != null && !zones.contains(tz)) zones.add(tz);
        }
        List<long[]> all = new ArrayList<>();
        for (String tz : zones) {
            Calendar day = new GregorianCalendar(TimeZone.getTimeZone(tz), Locale.ROOT);
            day.setTimeInMillis(now);
            day.add(Calendar.DAY_OF_MONTH, -1);
            for (int i = 0; i < HORIZON_DAYS; i++) {
                long[] w = dayWindow(groups, tz, day);
                if (w != null) all.add(w);
                day.add(Calendar.DAY_OF_MONTH, 1);
            }
        }
        Collections.sort(all, (a, b) -> Long.compare(a[0], b[0]));
        List<long[]> merged = new ArrayList<>();
        for (long[] w : all) {
            long[] last = merged.isEmpty() ? null : merged.get(merged.size() - 1);
            if (last != null && w[0] <= last[1]) last[1] = Math.max(last[1], w[1]);
            else merged.add(w);
        }
        return merged;
    }

    private static long[] dayWindow(JSONArray groups, String tz, Calendar day) {
        int weekday = (day.get(Calendar.DAY_OF_WEEK) + 5) % 7 + 1; // 1 = lundi … 7 = dimanche
        String date = String.format(Locale.ROOT, "%04d-%02d-%02d",
                day.get(Calendar.YEAR), day.get(Calendar.MONTH) + 1, day.get(Calendar.DAY_OF_MONTH));
        int first = Integer.MAX_VALUE;
        int last = -1;
        for (int i = 0; i < groups.length(); i++) {
            JSONObject g = groups.optJSONObject(i);
            if (g == null || !tz.equals(zone(g)) || closed(g.optJSONArray("closures"), date)) continue;
            JSONArray lessons = g.optJSONArray("lessons");
            for (int k = 0; lessons != null && k < lessons.length(); k++) {
                JSONObject l = lessons.optJSONObject(k);
                if (l == null || l.optInt("day") != weekday) continue;
                int start = minutes(l.optString("start"));
                int end = minutes(l.optString("end"));
                if (start < 0 || end <= start) continue;
                first = Math.min(first, start);
                last = Math.max(last, end);
            }
        }
        return last < 0 ? null : new long[] { instant(day, first), instant(day, Math.min(last, first + MAX_MINUTES)) };
    }

    private static String zone(JSONObject g) {
        return g.optString("tz", "Africa/Dakar");
    }

    private static boolean closed(JSONArray closures, String date) {
        for (int i = 0; closures != null && i < closures.length(); i++) {
            JSONObject c = closures.optJSONObject(i);
            // Dates ISO : l'ordre alphabétique est celui du calendrier.
            if (c != null && c.optString("from", "9").compareTo(date) <= 0 && c.optString("to", "").compareTo(date) >= 0) return true;
        }
        return false;
    }

    /** « 08:15 » → 495 ; -1 si ce n'est pas une heure. */
    static int minutes(String hhmm) {
        if (hhmm == null || !hhmm.matches("([01]\\d|2[0-3]):[0-5]\\d|24:00")) return -1;
        return Integer.parseInt(hhmm.substring(0, 2)) * 60 + Integer.parseInt(hhmm.substring(3));
    }

    private static long instant(Calendar day, int minutes) {
        Calendar c = (Calendar) day.clone();
        c.set(Calendar.HOUR_OF_DAY, minutes / 60);
        c.set(Calendar.MINUTE, minutes % 60);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /**
     * Garder ou remplacer l'horaire enregistré. Se connecter avec un autre compte, sans classe, ne débloque pas :
     * un horaire ne s'efface que sur la réponse du serveur pour le compte qui l'a reçu.
     */
    static JSONObject merge(JSONObject stored, JSONObject incoming) {
        if (incoming == null || incoming.optJSONArray("groups") == null || incoming.optString("account").isEmpty()) return stored;
        if (isEmpty(stored) || !isEmpty(incoming)) return incoming;
        return stored.optString("account").equals(incoming.optString("account")) ? incoming : stored;
    }

    static JSONObject parse(String json) {
        try {
            return json == null || json.isEmpty() ? null : new JSONObject(json);
        } catch (JSONException e) {
            return null;
        }
    }

    /** Horaire que le serveur n'a plus confirmé depuis longtemps (élève parti, tablette donnée) : il ne bloque plus. */
    static boolean stale(long confirmedAt, long now) {
        return confirmedAt > 0 && now - confirmedAt > 60 * DAY;
    }
}
