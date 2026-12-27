package io.github.idko34.lecture;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.DocumentsContract;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;

/**
 * La sauvegarde automatique : un fichier choisi une fois dans un espace en ligne (Google Drive), réécrit après chaque changement.
 * La page confie son texte à `keep`, qui le garde ici ; l'envoi part une minute plus tard, dès qu'il y a du réseau, même appli fermée.
 */
final class Backup {
    private static final Object LOCK = new Object(), SENDING = new Object();
    private static final int JOB = 1;
    private static final long WAIT = 60_000;
    private static final int ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("backup", Context.MODE_PRIVATE); }
    private static File copy(Context c) { return new File(c.getFilesDir(), "sauvegarde.json"); }
    private static Uri target(Context c) { String s = prefs(c).getString("uri", null); return s == null ? null : Uri.parse(s); }

    static Intent chooser() {
        return new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, "Lecture, sauvegarde automatique.json").addFlags(ACCESS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
    }

    /** Garde le texte à envoyer. Renvoie faux s'il est déjà celui de la dernière fois. */
    static boolean store(Context c, String text) throws IOException {
        byte[] data = text.getBytes(StandardCharsets.UTF_8);
        synchronized (LOCK) {
            File f = copy(c), next = new File(f.getPath() + ".tmp");
            if (f.exists() && Arrays.equals(data, Files.readAllBytes(f.toPath()))) return false;
            try (FileOutputStream out = new FileOutputStream(next)) { out.write(data); }
            Files.move(next.toPath(), f.toPath(), StandardCopyOption.REPLACE_EXISTING);
            prefs(c).edit().putBoolean("waiting", true).commit();
            return true;
        }
    }
    static void keep(Context c, String text) {
        if (target(c) == null) return;
        try { store(c, text); } catch (IOException e) { fail(c, "envoi"); return; }
        if (prefs(c).getBoolean("waiting", false)) plan(c);
    }

    private static void plan(Context c) {
        c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(JOB, new ComponentName(c, BackupJob.class))
                .setMinimumLatency(WAIT).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
    }

    /** Retient le fichier choisi. Renvoie '' ou la raison du refus : « telephone » (il serait perdu avec lui) ou « refus ». */
    static String choose(Context c, Uri u) {
        String host = String.valueOf(u.getAuthority());
        if (host.startsWith("com.android.")) { // stockage du téléphone, carte SD, Téléchargements
            try { DocumentsContract.deleteDocument(c.getContentResolver(), u); } catch (FileNotFoundException | RuntimeException ignored) { }
            return "telephone";
        }
        try { c.getContentResolver().takePersistableUriPermission(u, ACCESS); } catch (SecurityException e) { return "refus"; }
        Uri old = target(c);
        if (old != null && !old.equals(u)) release(c, old);
        synchronized (LOCK) { prefs(c).edit().clear().putString("uri", u.toString()).putBoolean("waiting", true).commit(); }
        return "";
    }
    private static void release(Context c, Uri u) {
        try { c.getContentResolver().releasePersistableUriPermission(u, ACCESS); } catch (SecurityException ignored) { }
    }

    /** N'envoie plus rien. Le fichier déjà en ligne reste où il est. */
    static void stop(Context c) {
        c.getSystemService(JobScheduler.class).cancel(JOB);
        Uri u = target(c);
        synchronized (LOCK) { prefs(c).edit().clear().commit(); copy(c).delete(); }
        if (u != null) release(c, u);
    }

    private static void fail(Context c, String why) {
        synchronized (LOCK) { if (target(c) != null) prefs(c).edit().putBoolean("waiting", true).putString("error", why).commit(); }
    }

    /** Écrit le fichier en ligne. Renvoie vrai s'il faudra réessayer. À appeler hors du fil d'affichage. */
    static boolean send(Context c) {
        synchronized (SENDING) {
            Uri u; byte[] data;
            synchronized (LOCK) {
                u = target(c);
                if (u == null || !prefs(c).getBoolean("waiting", false)) return false;
                try { data = Files.readAllBytes(copy(c).toPath()); } catch (IOException e) { fail(c, "envoi"); return false; } // la page redonnera son texte
                prefs(c).edit().putBoolean("waiting", false).commit(); // un changement pendant l'envoi le remettra
            }
            try (OutputStream out = c.getContentResolver().openOutputStream(u, "wt")) {
                if (out == null) throw new IOException("vide");
                out.write(data);
            } catch (FileNotFoundException | SecurityException e) { fail(c, "introuvable"); return true; }
            catch (IOException | RuntimeException e) { fail(c, "envoi"); return true; }
            synchronized (LOCK) { if (u.equals(target(c))) prefs(c).edit().putLong("at", System.currentTimeMillis()).remove("error").commit(); }
            return false;
        }
    }

    /** { on, at, waiting, error, where } ; `at` vaut 0 avant le premier envoi. */
    static JSONObject state(Context c) {
        SharedPreferences p = prefs(c);
        Uri u = target(c);
        try {
            return new JSONObject().put("on", u != null).put("at", p.getLong("at", 0)).put("waiting", p.getBoolean("waiting", false))
                    .put("error", p.getString("error", "")).put("where", u == null ? "" : u.getAuthority());
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private Backup() { }
}
