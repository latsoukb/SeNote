package com.senote.tablet;

import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.Intent;
import android.os.Bundle;

/**
 * Mise en service par QR (Android 10 et plus) : Android demande quel mode installer, puis laisse SeNote poser ses
 * règles avant la fin. Protégée par BIND_DEVICE_ADMIN : seul le système peut l'ouvrir.
 */
public class ProvisioningActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent result = new Intent();
        if (DevicePolicyManager.ACTION_GET_PROVISIONING_MODE.equals(getIntent().getAction())) {
            result.putExtra(DevicePolicyManager.EXTRA_PROVISIONING_MODE, DevicePolicyManager.PROVISIONING_MODE_FULLY_MANAGED_DEVICE);
            result.putExtra(DevicePolicyManager.EXTRA_PROVISIONING_SKIP_EDUCATION_SCREENS, true);
        } else {
            SeNoteDeviceAdminReceiver.keepToken(this, getIntent());
            KioskManager.refresh(getApplicationContext(), null);
        }
        setResult(RESULT_OK, result);
        finish();
    }
}
