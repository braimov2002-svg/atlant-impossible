package com.applyfuture.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.res.Configuration;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * What the pages need of the phone and Capacitor has not (src/bridge.ts). Its methods run one after
 * another on a thread of their own, so they may write files.
 */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {

    /** More than this at once is no set of papers but a whole gallery. */
    private static final int MOST = 30;

    private Safe safe;
    /** Files on their way to other apps, and those that came from them. */
    private File handed;
    private File arrived;
    private String theme = "auto";

    @Override
    public void load() {
        safe = new Safe(getContext());
        handed = new File(getContext().getCacheDir(), "handed");
        arrived = new File(getContext().getCacheDir(), "arrived");
        // Whoever was given them last time has read them by now.
        execute(() -> empty(handed));
    }

    // --- the safe -------------------------------------------------------------

    @PluginMethod
    public void get(PluginCall call) {
        String value = safe.get(call.getString("name", ""));
        call.resolve(new JSObject().put("value", value == null ? JSObject.NULL : value));
    }

    @PluginMethod
    public void set(PluginCall call) {
        try {
            safe.set(call.getString("name", ""), call.getString("value"));
            call.resolve();
        } catch (GeneralSecurityException | IOException e) {
            call.reject("The safe does not take it", e);
        }
    }

    // --- files for other apps ---------------------------------------------------

    @PluginMethod
    public void write(PluginCall call) {
        try {
            String path = call.getString("path");
            File file = path == null ? place(handed, call.getString("name", "")) : inside(handed, path);
            try (OutputStream out = new FileOutputStream(file, true)) {
                out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            }
            call.resolve(new JSObject().put("path", file.getPath()));
        } catch (IOException | IllegalArgumentException e) {
            call.reject("The file could not be written", e);
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        try {
            File file = inside(handed, call.getString("path", ""));
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            getActivity().startActivity(
                new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, call.getString("type"))
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            );
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("no_reader");
        } catch (IOException e) {
            call.reject("The file is gone", e);
        }
    }

    @PluginMethod
    public void save(PluginCall call) {
        Intent ask = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type"))
            .putExtra(Intent.EXTRA_TITLE, clean(call.getString("name", "")));
        try {
            startActivityForResult(call, ask, "chosen");
        } catch (ActivityNotFoundException e) {
            call.reject("no_reader");
        }
    }

    @ActivityCallback
    private void chosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri to = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (to == null) {
            call.resolve(new JSObject().put("done", false));
            return;
        }
        execute(() -> {
            try (OutputStream out = getContext().getContentResolver().openOutputStream(to, "w")) {
                if (out == null) throw new FileNotFoundException();
                Files.copy(inside(handed, call.getString("path", "")).toPath(), out);
                call.resolve(new JSObject().put("done", true));
            } catch (IOException | SecurityException e) {
                call.reject("The file could not be saved", e);
            }
        });
    }

    // --- files from other apps: «Share» -------------------------------------------

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        // Opened from the list of recent apps, Android hands over the last intent once more.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        List<Uri> uris = shared(intent);
        if (!uris.isEmpty()) execute(() -> take(uris));
    }

    private static List<Uri> shared(Intent intent) {
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            uris.add(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class));
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            List<Uri> many = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (many != null) uris.addAll(many);
        }
        return uris;
    }

    private void take(List<Uri> uris) {
        empty(arrived);
        ContentResolver from = getContext().getContentResolver();
        JSArray files = new JSArray();
        for (Uri uri : uris) {
            if (files.length() == MOST) break;
            // Only what another app gives away: an address of our own files would let it make us send them.
            if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) continue;
            if (String.valueOf(uri.getAuthority()).startsWith(getContext().getPackageName())) continue;
            try (InputStream in = from.openInputStream(uri)) {
                if (in == null) continue;
                // The page asks for it by its address, where a «#» of a name would have another meaning.
                File file = place(arrived, "file");
                Files.copy(in, file.toPath());
                String type = from.getType(uri);
                files.put(new JSObject().put("path", file.getPath()).put("name", nameOf(uri)).put("type", type == null ? "" : type));
            } catch (IOException | SecurityException e) {
                // This one could not be read; the others can.
            }
        }
        if (files.length() > 0) notifyListeners("shared", new JSObject().put("files", files), true);
    }

    private String nameOf(Uri uri) {
        String[] columns = { OpenableColumns.DISPLAY_NAME };
        try (Cursor row = getContext().getContentResolver().query(uri, columns, null, null, null)) {
            if (row != null && row.moveToFirst() && row.getString(0) != null) return clean(row.getString(0));
        } catch (RuntimeException e) {
            // An app that does not answer such questions.
        }
        return clean(String.valueOf(uri.getLastPathSegment()));
    }

    // --- the colour around the page -----------------------------------------------

    @PluginMethod
    public void look(PluginCall call) {
        theme = call.getString("theme", "auto");
        getActivity().runOnUiThread(() -> {
            paint();
            call.resolve();
        });
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration changed) {
        super.handleOnConfigurationChanged(changed);
        // After Capacitor, which paints in the colour of the phone and not in the one chosen here.
        View window = getActivity().getWindow().getDecorView();
        window.post(() -> window.post(this::paint));
    }

    /** Behind the clock and the buttons of phones whose browser cannot draw there itself. */
    private void paint() {
        int night = getContext().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        boolean dark = theme.equals("dark") || (theme.equals("auto") && night == Configuration.UI_MODE_NIGHT_YES);
        getActivity().getWindow().getDecorView().setBackgroundColor(getContext().getColor(dark ? R.color.paper_dark : R.color.paper_light));
    }

    // --- folders ------------------------------------------------------------------

    /** A new place for a file: two of the same name do not meet. */
    private static File place(File folder, String name) throws IOException {
        File own = new File(folder, UUID.randomUUID().toString());
        if (!own.mkdirs()) throw new IOException("No room for " + own);
        return new File(own, clean(name));
    }

    /** The file at this address, if it is one of those in the folder. */
    private static File inside(File folder, String path) throws IOException {
        File file = new File(path).getCanonicalFile();
        if (!file.toPath().startsWith(folder.getCanonicalFile().toPath()) || !file.isFile()) throw new FileNotFoundException(path);
        return file;
    }

    /** A name every phone can store, with its ending. */
    static String clean(String name) {
        String plain = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("^\\.+", "").trim();
        int dot = plain.lastIndexOf('.');
        String end = dot > 0 && plain.length() - dot <= 10 ? plain.substring(dot) : "";
        String start = plain.substring(0, plain.length() - end.length());
        // Counted in bytes, a name of Cyrillic letters is twice as long.
        return (start.isEmpty() ? "file" : start.substring(0, Math.min(start.length(), 100))) + end;
    }

    private static void empty(File folder) {
        File[] files = folder.listFiles();
        if (files == null) return;
        for (File file : files) {
            empty(file);
            file.delete();
        }
    }
}
