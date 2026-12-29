package io.github.idko34.lecture;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Une page web minuscule sur le wifi : la liste des livres choisis, à télécharger depuis le navigateur de la Kobo.
 * Ne sert que ces livres, en lecture seule. Sans rien d'Android, pour s'essayer sur un ordinateur.
 */
final class BookServer {
    /** Un livre : son nom d'origine, montré sur la page, et sa copie. */
    static final class Book {
        final String name;
        final File file;
        volatile boolean sent;
        Book(String name, File file) { this.name = name; this.file = file; }
    }

    static final int PORT = 8080; // fixe tant qu'il est libre, pour que l'adresse mise en favori resserve
    private final ServerSocket socket;
    private final List<Book> books;
    private final Runnable changed;
    volatile boolean seen;

    /** `books` doit supporter d'être lue pendant qu'on la change. `changed` est appelé, hors du fil d'affichage, à chaque visite et à chaque livre parti. */
    BookServer(InetAddress on, List<Book> books, Runnable changed) throws IOException {
        this.books = books;
        this.changed = changed;
        socket = open(on);
        Thread t = new Thread(this::listen, "envoi-kobo");
        t.setDaemon(true);
        t.start();
    }
    private static ServerSocket open(InetAddress on) throws IOException {
        for (int port = PORT; ; port++) {
            ServerSocket s = new ServerSocket();
            try {
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(on, port));
                return s;
            } catch (IOException e) { s.close(); if (port == PORT + 9) throw e; }
        }
    }
    InetAddress address() { return socket.getInetAddress(); }
    String url() { return "http://" + socket.getInetAddress().getHostAddress() + ":" + socket.getLocalPort(); }
    void stop() { try { socket.close(); } catch (IOException ignored) { } }

    private void listen() {
        while (!socket.isClosed()) {
            Socket s;
            try { s = socket.accept(); } catch (IOException e) { if (socket.isClosed()) return; continue; }
            Thread t = new Thread(() -> { try (Socket c = s) { c.setSoTimeout(30000); answer(c); } catch (IOException ignored) { } }, "envoi-kobo-page");
            t.setDaemon(true);
            t.start();
        }
    }

    private void answer(Socket s) throws IOException {
        InputStream in = new BufferedInputStream(s.getInputStream());
        String[] ask = line(in).split(" ");
        for (int i = 0; i < 100 && !line(in).isEmpty(); i++) { } // les en-têtes ne servent pas
        OutputStream out = new BufferedOutputStream(s.getOutputStream(), 1 << 16);
        boolean get = ask[0].equals("GET");
        if (ask.length < 2 || !get && !ask[0].equals("HEAD")) { page(out, "405 Method Not Allowed", "", true); return; }
        List<Book> books = new ArrayList<>(this.books); // la liste peut changer pendant la réponse
        String path = ask[1].split("\\?")[0];
        if (path.equals("/")) {
            page(out, "200 OK", list(books), get);
            if (get) { seen = true; changed.run(); }
            return;
        }
        Book b = null;
        for (int i = 0; i < books.size(); i++) if (path.equals(link(books, i))) b = books.get(i);
        if (b == null) { page(out, "404 Not Found", "<p>Cette page n’existe pas.</p><p><a href=\"/\">Voir les livres</a></p>", get); return; }
        try (InputStream from = new FileInputStream(b.file)) {
            head(out, "200 OK", "application/epub+zip", b.file.length(), "Content-Disposition: attachment; filename=\"" + safe(b.name) + "\"\r\n");
            if (get) {
                byte[] part = new byte[1 << 16];
                for (int n; (n = from.read(part)) > 0; ) out.write(part, 0, n);
            }
            out.flush();
        }
        if (get) { b.sent = true; changed.run(); }
    }
    private static String line(InputStream in) throws IOException {
        StringBuilder b = new StringBuilder();
        for (int c; (c = in.read()) >= 0 && c != '\n'; ) {
            if (b.length() > 8192) throw new IOException("ligne trop longue");
            if (c != '\r') b.append((char) c);
        }
        return b.toString();
    }
    private static void head(OutputStream out, String status, String type, long length, String more) throws IOException {
        out.write(("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + length + "\r\n" + more
                + "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
    }
    private static void page(OutputStream out, String status, String body, boolean full) throws IOException {
        byte[] html = ("<!DOCTYPE html><html lang=\"fr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>Lecture</title>"
                + "<style>body{font-family:sans-serif;font-size:22px;margin:24px;color:#000;background:#fff}"
                + "a.livre{display:block;margin:20px 0;padding:22px;border:3px solid #000;color:#000;text-decoration:none;font-weight:bold;word-wrap:break-word}</style>"
                + "</head><body>" + body + "</body></html>").getBytes(StandardCharsets.UTF_8);
        head(out, status, "text/html; charset=utf-8", html.length, "");
        if (full) out.write(html);
        out.flush();
    }

    private static String link(List<Book> books, int i) { return "/" + (i + 1) + "/" + safe(books.get(i).name); }
    private static String list(List<Book> books) {
        StringBuilder b = new StringBuilder("<h1>Lecture</h1><p>Touche un livre pour le télécharger.</p>");
        for (int i = 0; i < books.size(); i++)
            b.append("<a class=\"livre\" href=\"").append(link(books, i)).append("\">").append(escape(title(books.get(i).name))).append("</a>");
        return b.toString();
    }
    private static String escape(String s) { return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;"); }
    private static String title(String name) { return name.replaceAll("(?i)(\\.kepub)?(\\.epub)?$", "").replace('_', ' '); }

    /**
     * Le nom du fichier sur la Kobo : sans accent ni signe spécial, que son navigateur gère mal, et toujours en .epub,
     * la seule fin qu'il accepte de télécharger. La liseuse affiche le titre écrit dans le livre, pas ce nom.
     */
    static String safe(String name) {
        String end = name.toLowerCase(Locale.ROOT).matches(".*\\.kepub(\\.epub)?") ? ".kepub.epub" : ".epub";
        String s = Normalizer.normalize(title(name).replace("œ", "oe").replace("Œ", "Oe").replace("æ", "ae").replace("Æ", "Ae"), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replaceAll("[^A-Za-z0-9.-]+", "_").replaceAll("^[_.-]+|[_.-]+$", "");
        if (s.length() > 80) s = s.substring(0, 80);
        return (s.isEmpty() ? "livre" : s) + end;
    }
}
