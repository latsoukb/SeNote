package com.senote.tablet;

/**
 * Heure fiable. Le serveur donne l'heure ; ensuite le compteur du processeur, que personne ne règle, la fait avancer
 * jusqu'au prochain redémarrage. Après un redémarrage, on lit l'horloge, mais elle ne peut jamais reculer.
 * Une horloge en arrière bloque la tablette le temps de retrouver le Wi-Fi, 24 heures au plus : une pile vide ne doit
 * pas enfermer un élève sans Internet. Ensuite le temps repart de la dernière heure connue.
 */
final class TrustedTime {

    /** Tolérance : horloge un peu en avance, corrigée par le réseau. */
    static final long SLACK = 5 * 60_000L;
    /** Durée totale de blocage par doute, avant de repartir de la dernière heure connue. */
    static final long DOUBT = 24 * 3_600_000L;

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
    long doubted;     // temps déjà passé dans le doute, tablette allumée
    long doubtAt = -1; // compteur du processeur à la dernière lecture dans le doute
    int doubtBoot = -1;

    void anchor(long serverNow, long elapsed, int bootCount) {
        serverAt = serverNow;
        elapsedAt = elapsed;
        boot = bootCount;
        latest = serverNow;
        doubted = 0;
        doubtAt = -1;
    }

    Reading read(long clock, long elapsed, int bootCount) {
        if (serverAt > 0 && boot == bootCount && elapsed >= elapsedAt) {
            long now = serverAt + (elapsed - elapsedAt);
            latest = Math.max(latest, now);
            return new Reading(now, true);
        }
        if (clock + SLACK < latest) {
            if (doubtBoot == bootCount && doubtAt >= 0 && elapsed > doubtAt) doubted += elapsed - doubtAt;
            doubtBoot = bootCount;
            doubtAt = elapsed;
            if (doubted < DOUBT) return new Reading(latest, false);
            serverAt = latest;
            elapsedAt = elapsed;
            boot = bootCount;
            return new Reading(latest, true);
        }
        latest = Math.max(latest, clock);
        return new Reading(clock, true);
    }
}
