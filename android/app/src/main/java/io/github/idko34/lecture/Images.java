package io.github.idko34.lecture;

import android.annotation.TargetApi;
import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** L'image du bilan : prêtée à l'appli choisie pour le partage, ou ajoutée à la galerie. Rien d'autre n'est lisible par ici. */
public class Images extends ContentProvider {
    private static final String TYPE = "image/jpeg";

    private static File folder(Context c) { return new File(c.getCacheDir(), "partage"); }

    /** Garde l'image dans le cache et prépare le choix de l'appli ; l'accès ne vaut que pour cette image. */
    static Intent share(Context c, String name, byte[] data) throws IOException {
        File dir = folder(c);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cache");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) if (!f.getName().equals(name)) f.delete();
        try (FileOutputStream out = new FileOutputStream(new File(dir, name))) { out.write(data); }
        Uri uri = new Uri.Builder().scheme("content").authority(c.getPackageName() + ".images").appendPath(name).build();
        Intent send = new Intent(Intent.ACTION_SEND).setType(TYPE).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(null, uri)); // l'aperçu et l'appli choisie reçoivent le droit de lecture
        return Intent.createChooser(send, null);
    }

    /** Depuis Android 10, une appli ajoute ses propres images à la galerie sans permission. */
    @TargetApi(29)
    static void keep(Context c, String name, byte[] data) throws IOException {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        v.put(MediaStore.Images.Media.MIME_TYPE, TYPE);
        v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Lecture");
        v.put(MediaStore.Images.Media.IS_PENDING, 1); // invisible dans la galerie tant que l'image n'est pas complète
        Uri u = c.getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
        if (u == null) throw new IOException("galerie");
        try (OutputStream out = c.getContentResolver().openOutputStream(u)) {
            if (out == null) throw new IOException("galerie");
            out.write(data);
        } catch (IOException e) { c.getContentResolver().delete(u, null, null); throw e; }
        ContentValues done = new ContentValues();
        done.put(MediaStore.Images.Media.IS_PENDING, 0);
        c.getContentResolver().update(u, done, null, null);
    }

    private File file(Uri u) throws FileNotFoundException {
        String name = u.getLastPathSegment();
        File f = new File(folder(getContext()), name == null ? "" : new File(name).getName());
        if (!f.isFile()) throw new FileNotFoundException();
        return f;
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return TYPE; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u, String[] columns, String where, String[] args, String order) {
        String[] names = columns == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : columns;
        MatrixCursor c = new MatrixCursor(names);
        try {
            File f = file(u);
            Object[] row = new Object[names.length];
            for (int i = 0; i < names.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(names[i]) ? f.getName() : OpenableColumns.SIZE.equals(names[i]) ? f.length() : null;
            c.addRow(row);
        } catch (FileNotFoundException ignored) { /* aucune ligne */ }
        return c;
    }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String where, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String where, String[] args) { throw new UnsupportedOperationException(); }
}
