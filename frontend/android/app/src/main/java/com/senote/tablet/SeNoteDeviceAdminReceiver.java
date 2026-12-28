package com.senote.tablet;

import android.app.admin.DeviceAdminReceiver;
import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.content.Intent;
import android.os.PersistableBundle;

public class SeNoteDeviceAdminReceiver extends DeviceAdminReceiver {

    @Override
    public void onEnabled(Context context, Intent intent) {
        KioskManager.refresh(context, null);
    }

    /** Fin de la mise en service par QR : le jeton du lot est gardé jusqu'au premier compte Google. */
    @Override
    public void onProfileProvisioningComplete(Context context, Intent intent) {
        keepToken(context, intent);
        KioskManager.refresh(context, null);
        KioskManager.openSeNote(context);
    }

    static void keepToken(Context context, Intent intent) {
        PersistableBundle extras = intent.getParcelableExtra(DevicePolicyManager.EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE);
        String token = extras == null ? null : extras.getString("senote_lot");
        if (token != null && !token.isEmpty()) KioskManager.prefs(context).edit().putString("lot", token).commit();
    }
}
