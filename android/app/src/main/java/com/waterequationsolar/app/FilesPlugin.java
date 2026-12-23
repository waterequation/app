package com.waterequationsolar.app;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/** Hands a finished PDF to WhatsApp, a PDF viewer, the share menu or the Downloads folder. */
@CapacitorPlugin(name = "Files")
public class FilesPlugin extends Plugin {

    private static final String[][] WHATSAPP = { { "com.whatsapp", "WhatsApp" }, { "com.whatsapp.w4b", "WhatsApp Business" } };

    @PluginMethod
    public void pdf(PluginCall call) {
        try {
            String action = call.getString("action", "share");
            String name = new File(call.getString("name", "document.pdf")).getName();
            byte[] data = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            if ("save".equals(action) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                save(name, data);
                getActivity().runOnUiThread(() -> Toast.makeText(getContext(), "Saved in Downloads", Toast.LENGTH_LONG).show());
                call.resolve();
                return;
            }
            File folder = new File(getContext().getCacheDir(), "pdf");
            folder.mkdirs();
            File[] old = folder.listFiles();
            long yesterday = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
            if (old != null) for (File f : old) if (f.lastModified() < yesterday) f.delete();
            File file = new File(folder, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(data);
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            getActivity().runOnUiThread(() -> {
                try {
                    if ("whatsapp".equals(action)) whatsapp(call, uri);
                    else if ("open".equals(action)) view(call, uri);
                    else share(call, uri);
                } catch (Exception e) {
                    call.reject("The PDF could not be opened on this phone.", e);
                }
            });
        } catch (Exception e) {
            call.reject("The PDF could not be saved on this phone.", e);
        }
    }

    private void save(String name, byte[] data) throws Exception {
        ContentResolver files = getContext().getContentResolver();
        ContentValues info = new ContentValues();
        info.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        info.put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf");
        info.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
        Uri uri = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, info);
        if (uri == null) throw new Exception("No place to save");
        try (OutputStream out = files.openOutputStream(uri)) {
            out.write(data);
        }
    }

    private Intent sending(PluginCall call, Uri uri) {
        Intent i = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri("", uri));
        String text = call.getString("text");
        if (text != null) i.putExtra(Intent.EXTRA_TEXT, text);
        return i;
    }

    private void whatsapp(PluginCall call, Uri uri) {
        List<String[]> found = new ArrayList<>();
        for (String[] app : WHATSAPP) {
            try {
                getContext().getPackageManager().getPackageInfo(app[0], 0);
                found.add(app);
            } catch (PackageManager.NameNotFoundException ignored) {}
        }
        if (found.isEmpty()) {
            call.reject("WhatsApp is not on this phone.");
        } else if (found.size() == 1) {
            chat(call, uri, found.get(0)[0]);
        } else {
            new AlertDialog.Builder(getActivity())
                .setTitle("Send with")
                .setItems(new String[] { found.get(0)[1], found.get(1)[1] }, (dialog, which) -> chat(call, uri, found.get(which)[0]))
                .setOnCancelListener(dialog -> call.reject("Not sent."))
                .show();
        }
    }

    /** Opens the customer's chat with the PDF attached. When WhatsApp does not know the number, it asks who to send it to. */
    private void chat(PluginCall call, Uri uri, String app) {
        Intent i = sending(call, uri).setPackage(app);
        String number = call.getString("number", "");
        if (!number.isEmpty()) i.putExtra("jid", number + "@s.whatsapp.net");
        try {
            getActivity().startActivity(i);
            call.resolve(new JSObject().put("opened", app));
        } catch (ActivityNotFoundException e) {
            share(call, uri);
        }
    }

    private void view(PluginCall call, Uri uri) {
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/pdf").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            call.resolve();
        } catch (ActivityNotFoundException e) {
            share(call, uri);
        }
    }

    private void share(PluginCall call, Uri uri) {
        getActivity().startActivity(Intent.createChooser(sending(call, uri), null));
        call.resolve();
    }
}
