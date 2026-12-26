package io.github.idko34.lecture;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/** Couvertures du widget, gardées à sa taille dans le cache de l'appli. */
final class Covers {
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    private static final ExecutorService PICTURES = Executors.newFixedThreadPool(4);
    private static final int MAX_BYTES = 3_000_000;

    private static File file(Context c, String url) { return new File(c.getCacheDir(), "couverture-" + Integer.toHexString(url.hashCode()) + ".png"); }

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
                Bitmap b = download(url.replaceFirst("-M\\.jpg$", "-L.jpg")); // la grande image d'Open Library
                if (b == null) return;
                store(c, url, b);
            } catch (IOException ignored) { /* sans réseau, le widget garde son rectangle uni */ }
        });
    }

    private static void store(Context c, String key, Bitmap b) throws IOException {
        float k = Math.min(1f, 600f / b.getHeight());
        Bitmap small = Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * k)), Math.max(1, Math.round(b.getHeight() * k)), true);
        File tmp = new File(c.getCacheDir(), "cover.tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) { small.compress(Bitmap.CompressFormat.PNG, 100, out); }
        if (tmp.renameTo(file(c, key))) BookWidget.refresh(c);
    }

    /** Une couverture pour l'image du bilan, « data:image/jpeg;base64,… », ou vide si elle est introuvable. */
    static void read(String url, Consumer<String> answer) {
        PICTURES.execute(() -> {
            String data = "";
            try {
                Bitmap b = url.startsWith("https://") ? download(url) : null;
                if (b != null) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    b.compress(Bitmap.CompressFormat.JPEG, 92, out);
                    data = "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                }
            } catch (IOException ignored) { /* la page dessine le titre à la place */ }
            answer.accept(data);
        });
    }

    static boolean has(Context c, String key) { return file(c, key).exists(); }

    /** Une photo prise dans l'appli : la page envoie l'image elle-même, « data:image/…;base64,… ». */
    static void keep(Context context, String key, String data) {
        Context c = context.getApplicationContext();
        if (!key.startsWith("photo:") || data.length() > MAX_BYTES) return;
        WORK.execute(() -> {
            try {
                byte[] raw = Base64.decode(data.substring(data.indexOf(',') + 1), Base64.DEFAULT);
                Bitmap b = BitmapFactory.decodeByteArray(raw, 0, raw.length);
                if (b != null) store(c, key, b);
            } catch (IOException | IllegalArgumentException ignored) { /* le widget garde la couverture dessinée */ }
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
            o.inSampleSize = Math.max(1, o.outHeight / 1200);
            return BitmapFactory.decodeByteArray(data, 0, data.length, o);
        } finally { h.disconnect(); }
    }

    /** Une couverture simple, avec le titre, pour les livres sans image. */
    static Bitmap drawn(String title, int back, int ink) {
        Bitmap b = Bitmap.createBitmap(300, 450, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(b);
        canvas.drawColor(back);
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(ink);
        p.setTypeface(Typeface.DEFAULT_BOLD);
        p.setTextSize(44);
        canvas.translate(26, 30);
        StaticLayout.Builder.obtain(title, 0, title.length(), p, 248).setMaxLines(7).setEllipsize(TextUtils.TruncateAt.END).build().draw(canvas);
        return b;
    }

    private Covers() { }
}
