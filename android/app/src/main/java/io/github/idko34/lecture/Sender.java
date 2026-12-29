package io.github.idko34.lecture;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;

/** Prête des epub à la Kobo sur le wifi (voir BookServer), à partir de copies effacées à l'arrêt. */
final class Sender {
    private final Context c;
    private final Runnable changed;
    private final List<BookServer.Book> books = new CopyOnWriteArrayList<>();
    private BookServer server;
    private String error = "";
    private int refused, turn;

    Sender(Context c, Runnable changed) { this.c = c; this.changed = changed; clean(); }

    /** Tous les fichiers : beaucoup de téléphones ne reconnaissent pas le type des epub. Le tri se fait dans `add`. */
    static Intent chooser() {
        return new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
    }
    static List<Uri> chosen(Intent data) {
        List<Uri> all = new ArrayList<>();
        ClipData many = data == null ? null : data.getClipData();
        for (int i = 0; many != null && i < many.getItemCount(); i++) all.add(many.getItemAt(i).getUri());
        if (all.isEmpty() && data != null && data.getData() != null) all.add(data.getData());
        return all;
    }

    /** Copie les livres choisis puis ouvre la page. Long : à appeler hors du fil d'affichage. */
    void add(List<Uri> uris) {
        int mine;
        synchronized (this) { mine = turn; error = ""; refused = 0; }
        for (Uri u : uris) {
            File copy = null;
            try {
                String name = name(u);
                copy = File.createTempFile("livre", ".epub", dir());
                try (InputStream from = c.getContentResolver().openInputStream(u); OutputStream to = new FileOutputStream(copy)) {
                    if (from == null) throw new IOException("illisible");
                    byte[] part = new byte[1 << 16];
                    for (int n; (n = from.read(part)) > 0; ) to.write(part, 0, n);
                }
                synchronized (this) {
                    if (mine != turn) { copy.delete(); return; } // arrêté pendant la copie
                    if (isEpub(name, copy)) books.add(new BookServer.Book(name, copy)); else { copy.delete(); refused++; }
                }
            } catch (IOException | RuntimeException e) { // fichier en ligne sans réseau, accès refusé, téléphone plein
                if (copy != null) copy.delete();
                synchronized (this) { error = "copie"; }
            }
        }
        synchronized (this) { if (mine == turn && !books.isEmpty()) open(); }
        changed.run();
    }

    /** Ouvre la page, ou la rouvre si le téléphone a changé de wifi. */
    private void open() {
        InetAddress a = wifi(c);
        if (server != null && server.address().equals(a)) return;
        if (server != null) { server.stop(); server = null; }
        if (a == null) { error = "wifi"; return; }
        try { server = new BookServer(a, books, changed); if ("wifi".equals(error)) error = ""; } catch (IOException e) { error = "page"; }
    }
    synchronized boolean active() { return !books.isEmpty(); }
    synchronized void refresh() { if (active()) open(); }
    synchronized void stop() {
        turn++;
        if (server != null) server.stop();
        server = null;
        books.clear();
        error = "";
        refused = 0;
        clean();
    }

    /** { url, seen, error: '' | wifi | copie | page, refused, books: [{ name, sent }] } */
    synchronized JSONObject state() {
        try {
            JSONArray all = new JSONArray();
            for (BookServer.Book b : books) all.put(new JSONObject().put("name", b.name).put("sent", b.sent));
            return new JSONObject().put("url", server == null ? "" : server.url()).put("seen", server != null && server.seen)
                    .put("error", error).put("refused", refused).put("books", all);
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private File dir() throws IOException {
        File d = new File(c.getCacheDir(), "envoi");
        if (!d.isDirectory() && !d.mkdirs()) throw new IOException("dossier");
        return d;
    }
    private void clean() {
        File[] old = new File(c.getCacheDir(), "envoi").listFiles();
        if (old != null) for (File f : old) f.delete();
    }
    private String name(Uri u) {
        try (Cursor q = c.getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (q != null && q.moveToFirst() && q.getString(0) != null) return q.getString(0);
        }
        return "livre.epub";
    }
    /** Un epub est un zip ; son nom, ou l'étiquette placée au début, le distingue des autres. */
    private static boolean isEpub(String name, File f) throws IOException {
        byte[] top = new byte[58];
        int n = 0;
        try (InputStream in = new java.io.FileInputStream(f)) { for (int k; n < top.length && (k = in.read(top, n, top.length - n)) > 0; ) n += k; }
        String s = new String(top, 0, n, StandardCharsets.ISO_8859_1);
        return s.startsWith("PK\3\4") && (name.toLowerCase(Locale.ROOT).matches(".*\\.k?epub") || s.startsWith("mimetypeapplication/epub+zip", 30));
    }

    /** L'adresse du téléphone sur le wifi, ou sur celui qu'il partage ; null sans wifi. */
    @SuppressWarnings("deprecation") // getAllNetworks : avec un VPN, le réseau « actif » n'est pas le wifi
    static InetAddress wifi(Context c) {
        ConnectivityManager m = c.getSystemService(ConnectivityManager.class);
        for (Network n : m.getAllNetworks()) {
            NetworkCapabilities can = m.getNetworkCapabilities(n);
            LinkProperties link = m.getLinkProperties(n);
            if (can == null || link == null || !can.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || can.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue;
            for (LinkAddress a : link.getLinkAddresses()) if (a.getAddress() instanceof Inet4Address) return a.getAddress();
        }
        try {
            for (NetworkInterface i : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!i.isUp() || !i.getName().matches("(wlan|swlan|ap|softap).*")) continue;
                for (InetAddress a : Collections.list(i.getInetAddresses())) if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a;
            }
        } catch (SocketException | NullPointerException ignored) { } // aucune interface
        return null;
    }
}
