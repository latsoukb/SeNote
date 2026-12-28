package com.senote.tablet;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Allumage, début et fin de blocage, heure changée, SeNote mise à jour : l'état est recalculé. */
public class LockReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !KioskManager.isDeviceOwner(context)) return;
        KioskManager.refresh(context, MainActivity.foreground());
        if (!Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(intent.getAction())) SyncJob.schedule(context);
    }
}
