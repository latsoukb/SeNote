package com.senote.tablet;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

public class InstallResultReceiver extends BroadcastReceiver {

    public static final String ACTION = "com.senote.tablet.INSTALL_COMPLETE";

    private static ApkInstaller.Callback callback;

    static void setCallback(ApkInstaller.Callback next) {
        callback = next;
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        int state = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (state == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            // Tablette ordinaire : Android demande de confirmer, puis rappelle avec le résultat.
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return;
        }

        ApkInstaller.Callback current = callback;
        callback = null;

        if (current == null) return;

        if (state == PackageInstaller.STATUS_SUCCESS) {
            current.onSuccess();
            return;
        }

        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        if (message == null || message.isEmpty()) {
            message = "Installation refusée (code " + state + ")";
        }
        current.onError(message);
    }
}
