package com.senote.tablet;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.ActivityOptions;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.app.admin.DevicePolicyManager;
import android.app.admin.FactoryResetProtectionPolicy;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.os.UserManager;
import android.provider.Settings;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Tablette d'école (SeNote « Device Owner ») : bloquée sur SeNote pendant les heures de cours, libre le reste du temps.
 * Une tablette ordinaire n'est jamais bloquée. Tout se décide ici, sans réseau et sans la page web.
 */
public final class KioskManager {

    static final String ACTION_TICK = "com.senote.tablet.LOCK_TICK";
    private static final String TAG = "SeNoteLock";
    private static final String PREFS = "senote-lock";

    /** Prévenu quand le blocage commence ou finit (le plugin, s'il est là). */
    interface Listener {
        void onLockChanged();
    }

    static Listener listener;

    static final class Status {
        boolean deviceOwner;
        boolean locked;
        boolean hasSchedule;
        boolean clockDoubt;
        boolean freed;       // libérée en urgence par SeNote
        long freeUntil;
        boolean premium;     // Premium de CETTE tablette, prouvé au serveur par sa puce
        long premiumUntil;
        long until;
        long now;
    }

    private KioskManager() {}

    public static ComponentName adminComponent(Context ctx) {
        return new ComponentName(ctx, SeNoteDeviceAdminReceiver.class);
    }

    public static boolean isDeviceOwner(Context ctx) {
        DevicePolicyManager dpm = (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
        return dpm != null && dpm.isDeviceOwnerApp(ctx.getPackageName());
    }

    public static boolean isLockTaskActive(Context ctx) {
        ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
        if (am == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) return am.getLockTaskModeState() != ActivityManager.LOCK_TASK_MODE_NONE;
        return am.isInLockTaskMode();
    }

    /** Lisible dès l'allumage, avant même le code de l'écran. */
    static SharedPreferences prefs(Context ctx) {
        Context c = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N ? ctx.createDeviceProtectedStorageContext() : ctx;
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static int bootCount(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return 0;
        return Settings.Global.getInt(ctx.getContentResolver(), Settings.Global.BOOT_COUNT, 0);
    }

    private static TrustedTime loadTime(SharedPreferences p) {
        TrustedTime t = new TrustedTime();
        t.serverAt = p.getLong("server_at", 0);
        t.elapsedAt = p.getLong("elapsed_at", 0);
        t.boot = p.getInt("boot", -1);
        t.latest = p.getLong("latest", 0);
        t.doubted = p.getLong("doubted", 0);
        t.doubtAt = p.getLong("doubt_at", -1);
        t.doubtBoot = p.getInt("doubt_boot", -1);
        return t;
    }

    private static void saveTime(SharedPreferences.Editor e, TrustedTime t) {
        e.putLong("server_at", t.serverAt).putLong("elapsed_at", t.elapsedAt).putInt("boot", t.boot).putLong("latest", t.latest)
                .putLong("doubted", t.doubted).putLong("doubt_at", t.doubtAt).putInt("doubt_boot", t.doubtBoot);
    }

    static synchronized Status status(Context ctx) {
        SharedPreferences p = prefs(ctx);
        TrustedTime time = loadTime(p);
        TrustedTime.Reading r = time.read(System.currentTimeMillis(), SystemClock.elapsedRealtime(), bootCount(ctx));
        SharedPreferences.Editor e = p.edit();
        saveTime(e, time);
        e.commit(); // écrit tout de suite : une coupure ne fait pas oublier l'heure

        JSONObject schedule = LockSchedule.parse(p.getString("schedule", null));
        Status s = new Status();
        s.deviceOwner = isDeviceOwner(ctx);
        s.now = r.now;
        s.premiumUntil = p.getLong("premium_until", 0);
        s.premium = s.deviceOwner && s.premiumUntil > r.now;
        s.freeUntil = p.getLong("free_until", 0);
        s.freed = r.sure && s.freeUntil > r.now;
        s.hasSchedule = !LockSchedule.isEmpty(schedule) && !LockSchedule.stale(p.getLong("confirmed_at", 0), r.now);
        if (!s.hasSchedule) return s;
        LockSchedule.State state = LockSchedule.at(schedule, r.now);
        s.until = state.until;
        s.locked = s.deviceOwner && state.locked;
        if (!r.sure) {
            // Horloge reculée : bloquée jusqu'à ce que le réseau redonne l'heure (Wi-Fi accessible dans SeNote).
            s.clockDoubt = true;
            s.locked = s.deviceOwner;
            s.until = 0;
        } else if (s.freed) {
            s.locked = false;
            s.until = s.freeUntil;
        }
        return s;
    }

    /** Horaire reçu du serveur par la page web, avec l'heure du serveur. */
    static synchronized void saveSchedule(Context ctx, JSONObject incoming) {
        SharedPreferences p = prefs(ctx);
        JSONObject stored = LockSchedule.parse(p.getString("schedule", null));
        JSONObject kept = LockSchedule.merge(stored, incoming);
        SharedPreferences.Editor e = p.edit();
        long serverNow = incoming.optLong("now", 0);
        if (serverNow > 1_700_000_000_000L) {
            // Le trajet de la réponse a pris un peu de temps : `age` est mesuré par la page.
            long now = serverNow + Math.max(0, Math.min(60_000, incoming.optLong("age", 0)));
            TrustedTime time = loadTime(p);
            time.anchor(now, SystemClock.elapsedRealtime(), bootCount(ctx));
            saveTime(e, time);
            if (kept == incoming) e.putLong("confirmed_at", now);
        }
        if (kept != null) e.putString("schedule", kept.toString());
        e.commit();
        if (kept != null && isDeviceOwner(ctx)) setSchoolZone(ctx, kept);
    }

    /** Réponse du serveur à la preuve de la puce. `state` : active, revoked, ou un refus. */
    static synchronized void saveTablet(Context ctx, JSONObject answer) {
        SharedPreferences p = prefs(ctx);
        SharedPreferences.Editor e = p.edit();
        String state = answer.optString("state");
        long serverNow = answer.optLong("now", 0);
        if (serverNow > 1_700_000_000_000L) {
            // Même sans compte connecté, le Wi-Fi suffit à remettre la tablette à l'heure.
            TrustedTime time = loadTime(p);
            time.anchor(serverNow + Math.max(0, Math.min(60_000, answer.optLong("age", 0))), SystemClock.elapsedRealtime(), bootCount(ctx));
            saveTime(e, time);
        }
        if ("active".equals(state)) {
            e.putLong("premium_until", answer.optLong("until", 0)).putLong("free_until", answer.optLong("freeUntil", 0));
            JSONArray rescue = answer.optJSONArray("rescue");
            if (rescue != null && rescue.length() > 0) e.putString("rescue", rescue.toString());
        } else {
            e.putLong("premium_until", 0).putLong("free_until", 0);
        }
        e.commit();
        if (isDeviceOwner(ctx)) protectReset(ctx);
    }

    /**
     * Après une remise à zéro par les boutons, Android demande un compte Google de SeNote avant toute utilisation.
     * Marche sur les tablettes certifiées par Google, Android 11 et plus.
     */
    private static void protectReset(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        String saved = prefs(ctx).getString("rescue", null);
        if (saved == null) return;
        attempt("remise à zéro", () -> {
            List<String> accounts = new ArrayList<>();
            try {
                JSONArray list = new JSONArray(saved);
                for (int i = 0; i < list.length(); i++) if (list.optString(i).matches("[0-9]{15,25}")) accounts.add(list.optString(i));
            } catch (org.json.JSONException ignored) {
                return;
            }
            if (accounts.isEmpty()) return; // jamais une protection que personne ne peut ouvrir
            FactoryResetProtectionPolicy now = dpm(ctx).getFactoryResetProtectionPolicy(adminComponent(ctx));
            if (now != null && now.isFactoryResetProtectionEnabled() && now.getFactoryResetProtectionAccounts().equals(accounts)) return;
            dpm(ctx).setFactoryResetProtectionPolicy(adminComponent(ctx), new FactoryResetProtectionPolicy.Builder()
                    .setFactoryResetProtectionAccounts(accounts)
                    .setFactoryResetProtectionEnabled(true)
                    .build());
        });
    }

    private static void setSchoolZone(Context ctx, JSONObject schedule) {
        JSONArray groups = schedule.optJSONArray("groups");
        JSONObject g = groups == null ? null : groups.optJSONObject(0);
        if (g == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return;
        attempt("fuseau", () -> dpm(ctx).setTimeZone(adminComponent(ctx), g.optString("tz", "Africa/Dakar")));
    }

    /**
     * Applique l'état du moment et programme le suivant. Appelé à l'allumage, à chaque début et fin de blocage, au
     * retour dans SeNote et quand l'heure ou l'horaire change. `activity` : SeNote si elle est au premier plan.
     */
    static synchronized Status refresh(Context ctx, Activity activity) {
        Status s = status(ctx);
        if (!s.deviceOwner) return s;
        applyAlways(ctx);
        scheduleTick(ctx, s);
        boolean was = prefs(ctx).getBoolean("locked", false);
        if (s.locked) lock(ctx, activity);
        else unlock(ctx, activity);
        prefs(ctx).edit().putBoolean("locked", s.locked).commit();
        if (was != s.locked && listener != null) listener.onLockChanged();
        return s;
    }

    private static void lock(Context ctx, Activity activity) {
        DevicePolicyManager dpm = dpm(ctx);
        ComponentName admin = adminComponent(ctx);
        String[] only = { ctx.getPackageName() };
        dpm.setLockTaskPackages(admin, only);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            // Ni accueil, ni applis récentes, ni notifications, ni menu d'extinction.
            attempt("barre", () -> dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_SYSTEM_INFO));
        }
        restrict(dpm, admin, UserManager.DISALLOW_CREATE_WINDOWS, true); // bulles et fenêtres d'autres applis
        setHome(ctx, true);
        if (activity != null) {
            if (!isLockTaskActive(ctx)) attempt("verrou", activity::startLockTask);
        } else {
            openSeNote(ctx);
        }
    }

    private static void unlock(Context ctx, Activity activity) {
        DevicePolicyManager dpm = dpm(ctx);
        ComponentName admin = adminComponent(ctx);
        // D'abord quitter le verrou : retirer SeNote de la liste pendant le verrou fermerait la page ouverte.
        if (activity != null && isLockTaskActive(ctx)) attempt("déverrou", activity::stopLockTask);
        else if (activity == null && isLockTaskActive(ctx) && MainActivity.current() != null) {
            attempt("déverrou", MainActivity.current()::stopLockTask);
        }
        dpm.setLockTaskPackages(admin, new String[0]);
        restrict(dpm, admin, UserManager.DISALLOW_CREATE_WINDOWS, false);
        setHome(ctx, false);
    }

    /** Pendant le blocage, le bouton d'accueil et l'allumage ouvrent SeNote. */
    private static void setHome(Context ctx, boolean on) {
        DevicePolicyManager dpm = dpm(ctx);
        ComponentName admin = adminComponent(ctx);
        ComponentName home = new ComponentName(ctx, HomeActivity.class);
        PackageManager pm = ctx.getPackageManager();
        int wanted = on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        boolean change = pm.getComponentEnabledSetting(home) != wanted;
        if (on) {
            if (change) pm.setComponentEnabledSetting(home, wanted, PackageManager.DONT_KILL_APP);
            IntentFilter f = new IntentFilter(Intent.ACTION_MAIN);
            f.addCategory(Intent.CATEGORY_HOME);
            f.addCategory(Intent.CATEGORY_DEFAULT);
            attempt("accueil", () -> {
                dpm.clearPackagePersistentPreferredActivities(admin, ctx.getPackageName());
                dpm.addPersistentPreferredActivity(admin, f, home);
            });
        } else {
            attempt("accueil", () -> dpm.clearPackagePersistentPreferredActivities(admin, ctx.getPackageName()));
            if (change) pm.setComponentEnabledSetting(home, wanted, PackageManager.DONT_KILL_APP);
        }
    }

    static void openSeNote(Context ctx) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        attempt("ouverture", () -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && dpm(ctx).isLockTaskPermitted(ctx.getPackageName())) {
                ctx.startActivity(i, ActivityOptions.makeBasic().setLockTaskEnabled(true).toBundle());
            } else {
                ctx.startActivity(i);
            }
        });
    }

    /** Protections permanentes : ce qui ferait disparaître le blocage reste fermé, même après l'école. */
    private static void applyAlways(Context ctx) {
        DevicePolicyManager dpm = dpm(ctx);
        ComponentName admin = adminComponent(ctx);
        String pkg = ctx.getPackageName();
        restrict(dpm, admin, UserManager.DISALLOW_FACTORY_RESET, true);
        protectReset(ctx);
        restrict(dpm, admin, UserManager.DISALLOW_SAFE_BOOT, true);
        restrict(dpm, admin, UserManager.DISALLOW_ADD_USER, true);
        restrict(dpm, admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES, true); // Play Store permis après l'école
        restrict(dpm, admin, UserManager.DISALLOW_DEBUGGING_FEATURES, !isDebug(ctx));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) restrict(dpm, admin, UserManager.DISALLOW_CONFIG_DATE_TIME, true);
        attempt("désinstallation", () -> dpm.setUninstallBlocked(admin, pkg, true));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            attempt("heure", () -> dpm.setAutoTimeEnabled(admin, true));
            // « Forcer l'arrêt » et « Effacer les données » de SeNote : grisés.
            attempt("arrêt", () -> dpm.setUserControlDisabledPackages(admin, Collections.singletonList(pkg)));
        } else {
            attempt("heure", () -> dpm.setAutoTimeRequired(admin, true));
            restrict(dpm, admin, UserManager.DISALLOW_APPS_CONTROL, true);
        }

        // Anciennes versions : elles cachaient ces applis et interdisaient toute désinstallation, même le soir.
        SharedPreferences p = prefs(ctx);
        if (!p.getBoolean("freed", false)) {
            restrict(dpm, admin, UserManager.DISALLOW_UNINSTALL_APPS, false);
            for (String hidden : new String[] { "com.android.vending", "com.android.chrome", "com.google.android.youtube",
                    "com.zhiliaoapp.musically", "com.ss.android.ugc.trill" }) {
                attempt(hidden, () -> dpm.setApplicationHidden(admin, hidden, false));
            }
            p.edit().putBoolean("freed", true).apply();
        }
        for (String perm : new String[] { "android.permission.POST_NOTIFICATIONS", "android.permission.NEARBY_WIFI_DEVICES",
                "android.permission.ACCESS_FINE_LOCATION", "android.permission.RECORD_AUDIO" }) {
            if (ctx.checkCallingOrSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) continue;
            // Refusé par certaines versions d'Android : la question sera posée à l'élève.
            attempt(perm, () -> dpm.setPermissionGrantState(admin, pkg, perm, DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED));
        }
    }

    /** Réveil à la minute exacte du prochain changement, et au moins une fois par jour. */
    private static void scheduleTick(Context ctx, Status s) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        long wait = 24 * 3_600_000L;
        if (s.clockDoubt) wait = 10 * 60_000L;
        else if (s.until > 0) wait = Math.min(wait, Math.max(0, s.until - s.now) + 500);
        long at = SystemClock.elapsedRealtime() + wait; // compteur du processeur : insensible à l'heure réglée
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent tick = PendingIntent.getBroadcast(ctx, 1, new Intent(ctx, LockReceiver.class).setAction(ACTION_TICK), flags);
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, tick);
            else am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, tick);
        } else {
            am.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, tick);
        }
    }

    /** Réglages Android : après l'école seulement. */
    static boolean openSettings(Activity activity, String type) {
        if (activity == null || status(activity).locked) return false;
        Intent i;
        if ("security".equals(type)) i = new Intent(Settings.ACTION_SECURITY_SETTINGS);
        else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) i = new Intent(Settings.Panel.ACTION_WIFI);
        else i = new Intent(Settings.ACTION_WIFI_SETTINGS);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        activity.startActivity(i);
        return true;
    }

    static boolean isDebug(Context ctx) {
        return (ctx.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private static DevicePolicyManager dpm(Context ctx) {
        return (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
    }

    private static void restrict(DevicePolicyManager dpm, ComponentName admin, String key, boolean on) {
        attempt(key, () -> {
            if (on) dpm.addUserRestriction(admin, key);
            else dpm.clearUserRestriction(admin, key);
        });
    }

    /** Une protection absente sur un modèle n'empêche jamais les autres. */
    private static void attempt(String what, Runnable action) {
        try {
            action.run();
        } catch (Exception e) {
            Log.w(TAG, what + " : " + e);
        }
    }
}
