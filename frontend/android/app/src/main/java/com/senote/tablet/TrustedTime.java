package com.senote.tablet;

/**
 * Heure fiable. Le serveur donne l'heure ; ensuite le compteur du processeur, que personne ne règle, la fait avancer
 * jusqu'au prochain redémarrage. Après un redémarrage, on lit l'horloge, mais elle ne peut jamais reculer.
 */
final class TrustedTime {

    /** Tolérance : horloge un peu en avance, corrigée par le réseau. */
    static final long SLACK = 5 * 60_000L;

    static final class Reading {
        final long now;
        final boolean sure;

        Reading(long now, boolean sure) {
            this.now = now;
            this.sure = sure;
        }
    }

    long serverAt;    // heure du serveur au dernier contact
    long elapsedAt;   // compteur du processeur à cet instant
    int boot = -1;    // démarrage pendant lequel il a été lu
    long latest;      // heure la plus tardive déjà vue

    void anchor(long serverNow, long elapsed, int bootCount) {
        serverAt = serverNow;
        elapsedAt = elapsed;
        boot = bootCount;
        latest = serverNow;
    }

    Reading read(long clock, long elapsed, int bootCount) {
        if (serverAt > 0 && boot == bootCount && elapsed >= elapsedAt) {
            long now = serverAt + (elapsed - elapsedAt);
            latest = Math.max(latest, now);
            return new Reading(now, true);
        }
        if (clock + SLACK < latest) return new Reading(latest, false);
        latest = Math.max(latest, clock);
        return new Reading(clock, true);
    }
}
