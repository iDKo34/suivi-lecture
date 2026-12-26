package io.github.idko34.lecture;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.os.Build;
import android.os.storage.StorageManager;
import android.os.storage.StorageVolume;
import android.provider.DocumentsContract;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** Lit la progression sur une Kobo branchée, par une copie de sa base. Rien n'est jamais écrit sur la liseuse. */
final class Kobo {
    private static final String BASE = "KoboReader.sqlite";

    /** Le dossier choisi la dernière fois, dont l'accès est gardé en lecture seule ; null la première fois. */
    static Uri known(Context c) {
        Uri last = null;
        long at = -1;
        for (UriPermission p : c.getContentResolver().getPersistedUriPermissions())
            if (p.isReadPermission() && DocumentsContract.isTreeUri(p.getUri()) && p.getPersistedTime() > at) { last = p.getUri(); at = p.getPersistedTime(); }
        return last;
    }

    /** Garde l'accès à ce dossier, et à lui seul. */
    static void remember(Context c, Uri tree) {
        ContentResolver r = c.getContentResolver();
        try { r.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { return; }
        for (UriPermission p : r.getPersistedUriPermissions()) if (!p.getUri().equals(tree)) forget(c, p.getUri());
    }
    static void forget(Context c, Uri tree) {
        try { c.getContentResolver().releasePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (SecurityException ignored) { }
    }

    /** Le choix du dossier, ouvert directement sur la Kobo quand Android la signale. */
    static Intent chooser(Context c) {
        Intent plain = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        if (Build.VERSION.SDK_INT >= 29) for (StorageVolume v : c.getSystemService(StorageManager.class).getStorageVolumes()) {
            String name = v.getDescription(c);
            if (v.isRemovable() && name != null && name.toLowerCase(Locale.ROOT).contains("kobo")) return v.createOpenDocumentTreeIntent();
        }
        return plain;
    }

    /** Réponse pour la page : { rows: [...] } ou { error: absent | debranchee | illisible }. */
    static JSONObject read(Context c, Uri tree, String columns, String where) {
        File copy = new File(c.getCacheDir(), "kobo.sqlite");
        try {
            clean(copy);
            if (!copyBase(c, tree, copy)) return error(rootAnswers(c, tree) ? "absent" : "debranchee");
            return new JSONObject().put("rows", rows(copy, new JSONArray(columns), where));
        } catch (Exception e) { // câble arraché, base abîmée, accès repris : la page explique quoi faire
            return error(e instanceof IOException || e instanceof SecurityException ? "debranchee" : "illisible");
        } finally { clean(copy); }
    }
    private static JSONObject error(String what) {
        try { return new JSONObject().put("error", what); } catch (JSONException e) { throw new IllegalStateException(e); }
    }
    private static void clean(File copy) {
        for (String end : new String[]{"", "-wal", "-shm", "-journal"}) new File(copy.getPath() + end).delete();
    }

    /** Le dossier .kobo est caché : on le demande par son nom, sans passer par la liste des fichiers. */
    private static boolean copyBase(Context c, Uri tree, File to) throws IOException {
        String id = DocumentsContract.getTreeDocumentId(tree);
        String dir = id.endsWith(":") || id.endsWith("/") ? id : id + "/";
        for (String path : new String[]{dir + ".kobo/" + BASE, dir + BASE}) {
            if (!copy(c, tree, path, to)) continue;
            // Les dernières pages lues peuvent attendre dans ce fichier voisin, s'il existe.
            copy(c, tree, path + "-wal", new File(to.getPath() + "-wal"));
            return true;
        }
        return false;
    }
    private static boolean copy(Context c, Uri tree, String id, File to) throws IOException {
        InputStream in;
        try { in = c.getContentResolver().openInputStream(DocumentsContract.buildDocumentUriUsingTree(tree, id)); }
        catch (FileNotFoundException | IllegalArgumentException | SecurityException e) { return false; }
        if (in == null) return false;
        try (InputStream from = in; OutputStream out = new FileOutputStream(to)) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = from.read(b)) > 0; ) out.write(b, 0, n);
        }
        return true;
    }
    private static boolean rootAnswers(Context c, Uri tree) {
        Uri root = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (Cursor q = c.getContentResolver().query(root, new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID}, null, null, null)) {
            return q != null && q.moveToFirst();
        } catch (RuntimeException e) { return false; }
    }

    /** Les livres de la base ; une colonne absente de cette version de la liseuse est ignorée. */
    static JSONArray rows(File base, JSONArray columns, String where) throws JSONException {
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(base.getPath(), null, SQLiteDatabase.OPEN_READWRITE | SQLiteDatabase.NO_LOCALIZED_COLLATORS)) {
            List<String> have, cols = new ArrayList<>();
            try (Cursor q = db.rawQuery("SELECT * FROM content LIMIT 0", null)) { have = Arrays.asList(q.getColumnNames()); }
            for (int i = 0; i < columns.length(); i++) if (have.contains(columns.getString(i))) cols.add(columns.getString(i));
            JSONArray all = new JSONArray();
            try (Cursor q = db.query("content", cols.toArray(new String[0]), where, null, null, null, null)) {
                while (q.moveToNext()) {
                    JSONObject o = new JSONObject();
                    for (int i = 0; i < cols.size(); i++) if (!q.isNull(i)) o.put(cols.get(i), q.getString(i));
                    all.put(o);
                }
            }
            return all;
        }
    }

    private Kobo() { }
}
