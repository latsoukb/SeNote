package com.senote.tablet;

import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Kiosk")
public class KioskPlugin extends Plugin {

    @Override
    public void load() {
        KioskManager.listener = () -> notifyListeners("lockChanged", describe());
    }

    private JSObject describe() {
        KioskManager.Status s = KioskManager.status(getContext());
        JSObject ret = new JSObject();
        ret.put("deviceOwner", s.deviceOwner);
        ret.put("locked", s.locked);
        ret.put("hasSchedule", s.hasSchedule);
        ret.put("clockDoubt", s.clockDoubt);
        ret.put("until", s.until);
        ret.put("now", s.now);
        ret.put("freed", s.freed);
        ret.put("freeUntil", s.freeUntil);
        ret.put("premium", s.premium);
        ret.put("premiumUntil", s.premiumUntil);
        ret.put("lockTaskActive", KioskManager.isLockTaskActive(getContext()));
        return ret;
    }

    /** Horaire du serveur : gardé sur la tablette, il s'applique ensuite sans réseau. */
    @PluginMethod
    public void setSchedule(PluginCall call) {
        JSObject schedule = call.getObject("schedule");
        if (schedule == null) {
            call.reject("Horaire manquant");
            return;
        }
        getActivity().runOnUiThread(() -> {
            KioskManager.saveSchedule(getContext(), schedule);
            KioskManager.refresh(getContext(), MainActivity.foreground());
            call.resolve(describe());
        });
    }

    /** Ce que la tablette sait d'elle-même : son QR, et sa clé si elle en a une. Rien sur une tablette ordinaire. */
    @PluginMethod
    public void getTablet(PluginCall call) {
        JSObject ret = new JSObject();
        boolean owner = KioskManager.isDeviceOwner(getContext());
        ret.put("token", owner ? KioskManager.prefs(getContext()).getString("lot", "") : "");
        ret.put("keyId", owner ? TabletProof.keyId() : "");
        call.resolve(ret);
    }

    /** La puce crée une clé et la fait certifier. Quelques secondes : jamais sur le fil de l'écran. */
    @PluginMethod
    public void attestTablet(PluginCall call) {
        String nonce = call.getString("nonce", "");
        work(call, () -> {
            JSObject ret = new JSObject();
            ret.put("chain", TabletProof.create(nonce));
            org.json.JSONArray id = TabletProof.identity(getContext(), nonce);
            ret.put("idChain", id == null ? org.json.JSONObject.NULL : id);
            return ret;
        });
    }

    @PluginMethod
    public void signTablet(PluginCall call) {
        String nonce = call.getString("nonce", "");
        work(call, () -> {
            JSObject ret = new JSObject();
            ret.put("signature", TabletProof.sign(nonce));
            return ret;
        });
    }

    @PluginMethod
    public void setTablet(PluginCall call) {
        JSObject answer = call.getObject("answer");
        if (answer == null) {
            call.reject("Réponse manquante");
            return;
        }
        getActivity().runOnUiThread(() -> {
            KioskManager.saveTablet(getContext(), answer);
            KioskManager.refresh(getContext(), MainActivity.foreground());
            call.resolve(describe());
        });
    }

    private void work(PluginCall call, java.util.concurrent.Callable<JSObject> job) {
        new Thread(() -> {
            try {
                if (!KioskManager.isDeviceOwner(getContext())) throw new Exception("Tablette non gérée par SeNote");
                call.resolve(job.call());
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }).start();
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String uri = call.getString("uri");
        if (uri == null || uri.trim().isEmpty()) {
            call.reject("URI APK manquante");
            return;
        }

        getActivity().runOnUiThread(() -> {
            call.setKeepAlive(true);
            bridge.saveCall(call);
            ApkInstaller.install(
                    getContext(),
                    uri,
                    new ApkInstaller.Callback() {
                        @Override
                        public void onSuccess() {
                            getActivity()
                                    .runOnUiThread(
                                            () -> {
                                                PluginCall saved = bridge.getSavedCall(call.getCallbackId());
                                                if (saved != null) {
                                                    saved.resolve();
                                                    bridge.releaseCall(saved);
                                                }
                                            });
                        }

                        @Override
                        public void onError(String message) {
                            getActivity()
                                    .runOnUiThread(
                                            () -> {
                                                PluginCall saved = bridge.getSavedCall(call.getCallbackId());
                                                if (saved != null) {
                                                    saved.reject(message);
                                                    bridge.releaseCall(saved);
                                                }
                                            });
                        }
                    });
        });
    }

    @PluginMethod
    public void getBuildInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("debug", KioskManager.isDebug(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(describe());
    }

    @PluginMethod
    public void getDeviceStatus(PluginCall call) {
        JSObject ret = DeviceStatusHelper.read(getContext());
        ret.put("lockTaskActive", KioskManager.isLockTaskActive(getContext()));
        call.resolve(ret);
    }

    /** Réglages Android (Wi-Fi, code de l'écran) : refusés pendant les heures de cours. */
    @PluginMethod
    public void openSystemSettings(PluginCall call) {
        String type = call.getString("type", "wifi");
        getActivity().runOnUiThread(() -> {
            if (KioskManager.openSettings(getActivity(), type)) call.resolve();
            else call.reject("LOCKED");
        });
    }

    @PluginMethod
    public void setSystemBars(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> {
            applySystemBars(getActivity().getWindow(), dark);
            call.resolve();
        });
    }

    static void applySystemBars(Window window, boolean dark) {
        if (window == null) return;

        if (dark) {
            window.setStatusBarColor(Color.BLACK);
            window.setNavigationBarColor(Color.BLACK);
            setLightBarIcons(window, false);
        } else {
            window.setStatusBarColor(Color.WHITE);
            window.setNavigationBarColor(Color.WHITE);
            setLightBarIcons(window, true);
        }
    }

    private static void setLightBarIcons(Window window, boolean light) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = window.getInsetsController();
            if (controller == null) return;
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (light) {
                controller.setSystemBarsAppearance(mask, mask);
            } else {
                controller.setSystemBarsAppearance(0, mask);
            }
            return;
        }

        View decorView = window.getDecorView();
        int flags = decorView.getSystemUiVisibility();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (light) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            } else {
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (light) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            } else {
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
        }
        decorView.setSystemUiVisibility(flags);
    }
}
