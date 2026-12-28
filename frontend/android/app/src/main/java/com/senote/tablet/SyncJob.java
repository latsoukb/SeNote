package com.senote.tablet;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.Bridge;

/**
 * Synchronisation en arrière-plan : écran éteint ou autre appli ouverte, Android réveille SeNote dès qu'il y a du
 * réseau, et la page envoie ce qui attend. Si Android a fermé SeNote, l'envoi attend sa prochaine ouverture :
 * rien n'est perdu, tout est déjà enregistré sur la tablette.
 */
public class SyncJob extends JobService {

    private static final int ID = 41;
    private static final long GIVE_IT = 90_000L;
    private final Handler main = new Handler(Looper.getMainLooper());
    private Runnable end;

    static void schedule(Context ctx) {
        JobScheduler js = (JobScheduler) ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == ID) return;
        js.schedule(new JobInfo.Builder(ID, new ComponentName(ctx, SyncJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60_000L)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        MainActivity activity = MainActivity.current();
        Bridge bridge = activity == null ? null : activity.getBridge();
        if (bridge == null) return false;
        bridge.triggerWindowJSEvent("senote:background-sync");
        end = () -> jobFinished(params, false);
        main.postDelayed(end, GIVE_IT); // garde le processus éveillé le temps de l'envoi
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        if (end != null) main.removeCallbacks(end);
        return false;
    }
}
