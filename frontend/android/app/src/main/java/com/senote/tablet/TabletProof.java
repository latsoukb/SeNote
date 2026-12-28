package com.senote.tablet;

import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.os.Build;
import android.security.AttestedKeyPair;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.cert.Certificate;
import java.security.spec.ECGenParameterSpec;

/**
 * Carte d'identité de la tablette : une clé créée dans la puce, qui n'en sort jamais. Le serveur vérifie les
 * certificats de Google qui l'accompagnent (`supabase/functions/tablet`). Copier SeNote, ses données ou le compte
 * sur un autre appareil ne copie pas cette clé.
 */
final class TabletProof {

    private static final String TAG = "SeNoteProof";
    private static final String KEY = "senote-tablette";
    private static final String ID_KEY = "senote-numero";

    private TabletProof() {}

    private static KeyStore store() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        return ks;
    }

    /** Empreinte de la clé publique, ou vide s'il n'y a pas encore de clé. */
    static String keyId() {
        try {
            Certificate c = store().getCertificate(KEY);
            return c == null ? "" : hex(sha256(c.getPublicKey().getEncoded()));
        } catch (Exception e) {
            return "";
        }
    }

    /** Nouvelle clé, et ses certificats. Le défi du serveur y est gravé par la puce. */
    static JSONArray create(String nonce) throws Exception {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) throw new Exception("Android trop ancien");
        KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
        g.initialize(spec(KEY, nonce.getBytes(StandardCharsets.UTF_8)));
        g.generateKeyPair();
        return chain(store().getCertificateChain(KEY));
    }

    /**
     * Numéro de série et modèle, attestés par la puce : seul le gestionnaire de la tablette peut les demander. Ils
     * permettent de reconnaître la même tablette après une remise à zéro. Null si ce modèle ne sait pas le faire.
     */
    static JSONArray identity(Context ctx, String nonce) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || !KioskManager.isDeviceOwner(ctx)) return null;
        DevicePolicyManager dpm = (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
        try {
            ByteArrayOutputStream bound = new ByteArrayOutputStream();
            bound.write(nonce.getBytes(StandardCharsets.UTF_8));
            bound.write(store().getCertificate(KEY).getPublicKey().getEncoded());
            AttestedKeyPair pair = dpm.generateKeyPair(KioskManager.adminComponent(ctx), KeyProperties.KEY_ALGORITHM_EC,
                    spec(ID_KEY, sha256(bound.toByteArray())), DevicePolicyManager.ID_TYPE_BASE_INFO | DevicePolicyManager.ID_TYPE_SERIAL);
            return pair == null ? null : chain(pair.getAttestationRecord().toArray(new Certificate[0]));
        } catch (Exception | LinkageError e) {
            Log.w(TAG, "numéro de série non attesté : " + e);
            return null;
        } finally {
            try {
                dpm.removeKeyPair(KioskManager.adminComponent(ctx), ID_KEY);
            } catch (Exception ignored) {
                // Jamais créée
            }
        }
    }

    static String sign(String nonce) throws Exception {
        PrivateKey key = (PrivateKey) store().getKey(KEY, null);
        if (key == null) throw new Exception("Pas de clé");
        Signature s = Signature.getInstance("SHA384withECDSA");
        s.initSign(key);
        s.update(("senote-tablet-proof:" + nonce).getBytes(StandardCharsets.UTF_8));
        return b64(s.sign());
    }

    private static KeyGenParameterSpec spec(String alias, byte[] challenge) {
        return new KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp384r1"))
                .setDigests(KeyProperties.DIGEST_SHA384)
                .setAttestationChallenge(challenge)
                .build();
    }

    private static JSONArray chain(Certificate[] certs) throws Exception {
        JSONArray out = new JSONArray();
        for (Certificate c : certs) out.put(b64(c.getEncoded()));
        return out;
    }

    private static String b64(byte[] b) {
        return Base64.encodeToString(b, Base64.NO_WRAP);
    }

    private static byte[] sha256(byte[] b) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(b);
    }

    private static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x));
        return s.toString();
    }
}
