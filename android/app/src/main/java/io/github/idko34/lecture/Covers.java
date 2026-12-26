package io.github.idko34.lecture;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Couvertures du widget, gardées en petit dans le cache de l'appli. */
final class Covers {
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    private static final int MAX_BYTES = 3_000_000;

    private static File file(Context c, String url) { return new File(c.getCacheDir(), "cover-" + Integer.toHexString(url.hashCode()) + ".png"); }

    static Bitmap cached(Context c, String url) {
        if (url.isEmpty()) return null;
        File f = file(c, url);
        return f.exists() ? BitmapFactory.decodeFile(f.getPath()) : null;
    }

    static void fetch(Context context, String url) {
        Context c = context.getApplicationContext();
        if (!url.startsWith("https://") || file(c, url).exists()) return;
        WORK.execute(() -> {
            try {
                Bitmap b = download(url);
                if (b == null) return;
                float k = Math.min(1f, 240f / b.getHeight());
                Bitmap small = Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * k)), Math.max(1, Math.round(b.getHeight() * k)), true);
                File tmp = new File(c.getCacheDir(), "cover.tmp");
                try (FileOutputStream out = new FileOutputStream(tmp)) { small.compress(Bitmap.CompressFormat.PNG, 100, out); }
                if (tmp.renameTo(file(c, url))) BookWidget.refresh(c);
            } catch (IOException ignored) { /* sans réseau, le widget garde son rectangle uni */ }
        });
    }

    private static Bitmap download(String url) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(10000);
        h.setReadTimeout(15000);
        try (InputStream in = h.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) {
                out.write(buf, 0, n);
                if (out.size() > MAX_BYTES) return null;
            }
            byte[] data = out.toByteArray();
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, o);
            o.inJustDecodeBounds = false;
            o.inSampleSize = Math.max(1, o.outHeight / 480);
            return BitmapFactory.decodeByteArray(data, 0, data.length, o);
        } finally { h.disconnect(); }
    }

    private Covers() { }
}
