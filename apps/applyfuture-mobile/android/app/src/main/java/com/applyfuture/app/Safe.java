package com.applyfuture.app;

import static java.nio.charset.StandardCharsets.UTF_8;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** A few short secrets, locked with a key that never leaves the phone's own safe (the Keystore). */
final class Safe {

    private static final String STORE = "AndroidKeyStore";
    private static final String KEY = "applyfuture";
    /** How many bytes stand before the secret: what makes each locking different. */
    private static final int NONCE = 12;

    private final SharedPreferences box;

    Safe(Context context) {
        box = context.getSharedPreferences("safe", Context.MODE_PRIVATE);
    }

    String get(String name) {
        String kept = box.getString(name, null);
        if (kept == null) return null;
        try {
            byte[] all = Base64.decode(kept, Base64.NO_WRAP);
            Cipher lock = Cipher.getInstance("AES/GCM/NoPadding");
            lock.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, NONCE));
            lock.updateAAD(name.getBytes(UTF_8));
            return new String(lock.doFinal(all, NONCE, all.length - NONCE), UTF_8);
        } catch (GeneralSecurityException | IOException | IllegalArgumentException e) {
            // The phone has lost its key (some do after a repair or a big update): one signs in again.
            box.edit().remove(name).apply();
            return null;
        }
    }

    void set(String name, String value) throws GeneralSecurityException, IOException {
        if (value == null) {
            box.edit().remove(name).commit();
            return;
        }
        Cipher lock = Cipher.getInstance("AES/GCM/NoPadding");
        lock.init(Cipher.ENCRYPT_MODE, key());
        lock.updateAAD(name.getBytes(UTF_8));
        byte[] locked = lock.doFinal(value.getBytes(UTF_8));
        byte[] all = ByteBuffer.allocate(NONCE + locked.length).put(lock.getIV()).put(locked).array();
        // At once, not some time later: the app may be closed right after signing in.
        box.edit().putString(name, Base64.encodeToString(all, Base64.NO_WRAP)).commit();
    }

    private static SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        if (store.getKey(KEY, null) instanceof SecretKey key) return key;
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        maker.init(
            new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return maker.generateKey();
    }
}
