package com.senote.tablet;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.Window;

import com.getcapacitor.BridgeActivity;

import java.lang.ref.WeakReference;

public class MainActivity extends BridgeActivity {

    private static WeakReference<MainActivity> alive = new WeakReference<>(null);
    private static boolean resumed;

    /** SeNote ouverte, même derrière une autre appli ou écran éteint. */
    static MainActivity current() {
        return alive.get();
    }

    static MainActivity foreground() {
        return resumed ? alive.get() : null;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        alive = new WeakReference<>(this);
        registerPlugin(KioskPlugin.class);
        registerPlugin(WifiConnectPlugin.class);
        super.onCreate(savedInstanceState);
        if (getWindow() != null) {
            KioskPlugin.applySystemBars(getWindow(), false);
        }
        hideSystemBars(getWindow());
        SyncJob.schedule(this);
        keepLot(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        keepLot(intent);
    }

    /** Tablette mise en service par câble : le lot arrive par `senote://tablette?lot=…` au lieu du QR. */
    private void keepLot(Intent intent) {
        Uri link = intent == null ? null : intent.getData();
        if (link == null || !"senote".equals(link.getScheme()) || !"tablette".equals(link.getHost())) return;
        String lot = link.getQueryParameter("lot");
        if (lot != null && lot.matches("[0-9a-f]{40,80}")) KioskManager.prefs(this).edit().putString("lot", lot).apply();
    }

    @Override
    public void onResume() {
        super.onResume();
        resumed = true;
        hideSystemBars(getWindow());
        KioskManager.refresh(getApplicationContext(), this);
    }

    @Override
    public void onPause() {
        resumed = false;
        super.onPause();
    }

    @Override
    public void onDestroy() {
        if (alive.get() == this) alive = new WeakReference<>(null);
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars(getWindow());
    }

    static void hideSystemBars(Window window) {
        if (window == null) return;
        View decor = window.getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }
}
