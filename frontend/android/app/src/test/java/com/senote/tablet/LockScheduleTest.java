package com.senote.tablet;

import static org.junit.Assert.*;

import org.json.JSONObject;
import org.junit.Test;

import java.text.SimpleDateFormat;
import java.util.Locale;
import java.util.TimeZone;

/** Le lundi 2027-01-04 sert de repère. */
public class LockScheduleTest {

    private static final String SCHOOL = "{account:'awa',groups:[{tz:'Africa/Dakar',closures:[],lessons:["
            + "{day:1,start:'10:15',end:'12:00'},{day:1,start:'08:00',end:'10:00'},{day:1,start:'15:00',end:'17:00'},"
            + "{day:3,start:'09:00',end:'11:00'}]}]}";

    private static JSONObject json(String s) {
        JSONObject o = LockSchedule.parse(s);
        assertNotNull(s, o);
        return o;
    }

    private static long at(String when, String tz) {
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT);
            f.setTimeZone(TimeZone.getTimeZone(tz));
            return f.parse(when).getTime();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static long dakar(String when) {
        return at(when, "Africa/Dakar");
    }

    private static void check(String schedule, String when, boolean locked, String until) {
        LockSchedule.State s = LockSchedule.at(json(schedule), dakar(when));
        assertEquals(when, locked, s.locked);
        assertEquals(when, until == null ? 0 : dakar(until), s.until);
    }

    @Test
    public void bloqueDuPremierAuDernierCoursPausesComprises() {
        check(SCHOOL, "2027-01-04 07:59:59", false, "2027-01-04 08:00:00");
        check(SCHOOL, "2027-01-04 08:00:00", true, "2027-01-04 17:00:00");
        check(SCHOOL, "2027-01-04 10:05:00", true, "2027-01-04 17:00:00"); // récréation
        check(SCHOOL, "2027-01-04 13:30:00", true, "2027-01-04 17:00:00"); // midi
        check(SCHOOL, "2027-01-04 16:59:59", true, "2027-01-04 17:00:00");
        check(SCHOOL, "2027-01-04 17:00:00", false, "2027-01-06 09:00:00"); // mardi sans cours
        check(SCHOOL, "2027-01-04 00:00:00", false, "2027-01-04 08:00:00");
    }

    @Test
    public void weekEndEtChangementDAnnee() {
        check(SCHOOL, "2027-01-09 09:30:00", false, "2027-01-11 08:00:00");
        check(SCHOOL, "2027-01-10 23:59:59", false, "2027-01-11 08:00:00");
        check(SCHOOL, "2026-12-31 23:59:00", false, "2027-01-04 08:00:00");
        String sunday = SCHOOL.replace("day:3", "day:7");
        check(sunday, "2027-01-10 10:00:00", true, "2027-01-10 11:00:00");
    }

    @Test
    public void joursSansCours() {
        String closed = SCHOOL.replace("closures:[]", "closures:[{from:'2027-01-04',to:'2027-01-06'}]");
        check(closed, "2027-01-04 09:00:00", false, "2027-01-11 08:00:00");
        check(closed, "2027-01-06 10:00:00", false, "2027-01-11 08:00:00");
        check(closed, "2027-01-11 10:00:00", true, "2027-01-11 17:00:00");
        String summer = SCHOOL.replace("closures:[]", "closures:[{from:'2027-01-01',to:'2027-07-20'}]");
        check(summer, "2027-01-04 09:00:00", false, "2027-07-21 09:00:00");
    }

    @Test
    public void deuxClassesFormentUneSeuleJournee() {
        String two = "{account:'awa',groups:[{tz:'Africa/Dakar',closures:[],lessons:[{day:1,start:'08:00',end:'10:00'}]},"
                + "{tz:'Africa/Dakar',closures:[],lessons:[{day:1,start:'14:00',end:'16:00'}]}]}";
        check(two, "2027-01-04 12:00:00", true, "2027-01-04 16:00:00");
        // Une des deux écoles fermée : seuls les cours de l'autre comptent.
        String half = two.replaceFirst("closures:\\[\\]", "closures:[{from:'2027-01-04',to:'2027-01-04'}]");
        check(half, "2027-01-04 09:00:00", false, "2027-01-04 14:00:00");
    }

    @Test
    public void heureDeLEcolePasCelleDeLaTablette() {
        TimeZone before = TimeZone.getDefault();
        try {
            for (String tz : new String[] { "Asia/Tokyo", "America/Montreal", "Pacific/Kiritimati" }) {
                TimeZone.setDefault(TimeZone.getTimeZone(tz));
                check(SCHOOL, "2027-01-04 08:00:00", true, "2027-01-04 17:00:00");
                check(SCHOOL, "2027-01-04 17:00:00", false, "2027-01-06 09:00:00");
            }
        } finally {
            TimeZone.setDefault(before);
        }
        // Paris : la journée garde ses heures le jour du changement d'heure (dimanche 28 mars 2027).
        String paris = SCHOOL.replace("Africa/Dakar", "Europe/Paris").replace("day:3", "day:7");
        LockSchedule.State s = LockSchedule.at(json(paris), at("2027-03-28 09:00:00", "Europe/Paris"));
        assertTrue(s.locked);
        assertEquals(at("2027-03-28 11:00:00", "Europe/Paris"), s.until);
    }

    @Test
    public void horaireVideOuAbimeNeBloquePas() {
        for (String s : new String[] { "{}", "{groups:[]}", "{groups:[{tz:'Africa/Dakar',lessons:[]}]}", "{groups:[null]}",
                "{groups:[{tz:'Africa/Dakar',lessons:[{day:1,start:'abc',end:'10:00'},{day:1,start:'12:00',end:'09:00'},null]}]}" }) {
            assertFalse(s, LockSchedule.at(json(s), dakar("2027-01-04 09:00:00")).locked);
        }
        assertNull(LockSchedule.parse("pas du json"));
        assertFalse(LockSchedule.at(null, 0).locked);
    }

    @Test
    public void changerDeCompteNeDebloquePas() {
        JSONObject awa = json(SCHOOL);
        JSONObject other = json("{account:'grand frère',groups:[]}");
        assertSame(awa, LockSchedule.merge(awa, other));
        assertSame(awa, LockSchedule.merge(awa, json("{groups:[]}")));
        assertSame(awa, LockSchedule.merge(awa, null));
        JSONObject left = json("{account:'awa',groups:[]}");
        assertSame(left, LockSchedule.merge(awa, left));
        JSONObject moved = json(SCHOOL.replace("'awa'", "'modou'"));
        assertSame(moved, LockSchedule.merge(awa, moved));
        assertSame(other, LockSchedule.merge(null, other));
    }

    @Test
    public void horaireJamaisReconfirmeFinitParLacher() {
        long now = dakar("2027-01-04 09:00:00");
        assertFalse(LockSchedule.stale(now - 59L * 86_400_000, now));
        assertTrue(LockSchedule.stale(now - 61L * 86_400_000, now));
        assertFalse(LockSchedule.stale(0, now));
    }

    /* ── Heure ── */

    private static final long HOUR = 3_600_000L;

    @Test
    public void heureReglee_sansEffetTantQueLaTabletteResteAllumee() {
        TrustedTime t = new TrustedTime();
        long nine = dakar("2027-01-04 09:00:00");
        t.anchor(nine, 1000, 7);
        assertEquals(nine + HOUR, t.read(nine + 5 * 24 * HOUR, 1000 + HOUR, 7).now); // avancée au samedi
        assertEquals(nine + 2 * HOUR, t.read(0, 1000 + 2 * HOUR, 7).now);            // remise à 1970
    }

    @Test
    public void heureReculeeApresRedemarrage_estReperee() {
        TrustedTime t = new TrustedTime();
        long nine = dakar("2027-01-04 09:00:00");
        t.anchor(nine, 1000, 7);
        assertTrue(t.read(nine + HOUR, 500, 8).sure);
        TrustedTime.Reading back = t.read(nine - 24 * HOUR, 900, 9);
        assertFalse(back.sure);
        assertTrue(t.read(nine + HOUR - 60_000, 950, 9).sure); // petite dérive : tolérée
        t.anchor(nine + 3 * HOUR, 1200, 9);                    // le réseau revient
        assertTrue(t.read(nine - 24 * HOUR, 1300, 9).sure);
    }

    @Test
    public void horlogeCassee_jamaisEnfermePlusDe24Heures() {
        TrustedTime t = new TrustedTime();
        long nine = dakar("2027-01-04 09:00:00");
        t.anchor(nine, 1000, 7);
        assertFalse(t.read(0, 0, 8).sure);
        assertFalse(t.read(0, 10 * HOUR, 8).sure);
        assertFalse(t.read(0, 100, 9).sure);        // rallumée : les 10 heures comptent encore
        assertFalse(t.read(0, 100 + 13 * HOUR, 9).sure);
        TrustedTime.Reading r = t.read(0, 100 + 14 * HOUR, 9);
        assertTrue(r.sure);                          // 24 heures : le temps repart de lundi 9 h
        assertEquals(nine, r.now);
        assertEquals(nine + 9 * HOUR, t.read(0, 100 + 23 * HOUR, 9).now); // 18 h : cours finis, tablette libre
        assertTrue(t.read(0, 50, 10).sure);          // rallumée encore : plus d'attente
        t.anchor(nine + 48 * HOUR, 60, 10);          // le Wi-Fi revient : tout repart à zéro
        assertFalse(t.read(0, 10, 11).sure);
    }

    @Test
    public void eteindreNeFaitPasPasserLeDoute() {
        TrustedTime t = new TrustedTime();
        t.anchor(dakar("2027-01-04 09:00:00"), 1000, 7);
        for (int boot = 8; boot < 60; boot++) assertFalse(t.read(0, 0, boot).sure);
    }

    @Test
    public void journeeAbsurde_libereeApres14Heures() {
        String typo = SCHOOL.replace("end:'17:00'", "end:'23:59'");
        check(typo, "2027-01-04 21:59:59", true, "2027-01-04 22:00:00");
        check(typo, "2027-01-04 22:00:00", false, "2027-01-06 09:00:00");
    }

    @Test
    public void examen_uneClasseLibereeLAutreNon() {
        String exam = SCHOOL.replace("closures:[]", "closures:[{from:'2027-01-04',to:'2027-01-04',label:'Examen'}]");
        check(exam, "2027-01-04 09:00:00", false, "2027-01-06 09:00:00");
        check(SCHOOL, "2027-01-04 09:00:00", true, "2027-01-04 17:00:00");
    }

    @Test
    public void premiereUtilisationSansServeur() {
        TrustedTime t = new TrustedTime();
        assertTrue(t.read(dakar("2027-01-04 09:00:00"), 10, 1).sure);
    }
}
