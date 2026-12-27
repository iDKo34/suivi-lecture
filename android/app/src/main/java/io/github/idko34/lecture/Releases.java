package io.github.idko34.lecture;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Les nouveaux tomes des séries suivies. La page donne ses séries à `watch` ; une recherche a lieu une fois par jour, même appli fermée.
 * Nouveautés Éditeurs (BnF) donne la date déclarée par l'éditeur ; le catalogue général rattrape ceux qui ne déclarent rien, après la sortie.
 * Ces services sont gratuits et partagés : une demande à la fois, espacées, et chaque série tous les deux jours.
 */
final class Releases {
    private static final Object LOCK = new Object(), CHECKING = new Object();
    static final int DAILY = 2, SOON = 3;
    private static final long HOUR = 3600_000L, EVERY = 44 * HOUR, PAUSE = 1500;
    private static final int MOST = 40; // séries par passage : Android arrête une tâche de plus de dix minutes
    private static final String NEWS = "https://nouveautes-editeurs.bnf.fr", CATALOGUE = "https://catalogue.bnf.fr/api/SRU";

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("releases", Context.MODE_PRIVATE); }
    private static JSONArray watched(Context c) {
        try { return new JSONArray(prefs(c).getString("watch", "[]")); } catch (JSONException e) { return new JSONArray(); }
    }
    private static JSONObject found(Context c) {
        try { return new JSONObject(prefs(c).getString("found", "{}")); } catch (JSONException e) { return new JSONObject(); }
    }

    /** Les séries à suivre : [{ key, names: [], people, after, known }]. Une liste vide arrête tout. */
    static void watch(Context c, String json) {
        boolean fresh = false;
        synchronized (LOCK) {
            JSONArray next;
            try { next = new JSONArray(json); } catch (JSONException e) { return; }
            JSONObject had = found(c), kept = new JSONObject();
            try {
                for (int i = 0; i < next.length(); i++) {
                    String key = next.getJSONObject(i).getString("key");
                    if (had.has(key)) kept.put(key, had.get(key)); else fresh = true;
                }
            } catch (JSONException e) { return; }
            if (!next.toString().equals(watched(c).toString())) prefs(c).edit().putString("watch", next.toString()).putString("found", kept.toString()).commit();
            announce(c);
        }
        JobScheduler jobs = c.getSystemService(JobScheduler.class);
        if (watched(c).length() == 0) { jobs.cancel(DAILY); jobs.cancel(SOON); return; }
        ComponentName job = new ComponentName(c, ReleasesJob.class);
        // Le poser à nouveau remettrait son délai à zéro.
        if (jobs.getPendingJob(DAILY) == null) jobs.schedule(new JobInfo.Builder(DAILY, job).setPeriodic(24 * HOUR).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
        if (fresh && jobs.getPendingJob(SOON) == null) jobs.schedule(new JobInfo.Builder(SOON, job).setMinimumLatency(20_000).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
    }

    /** { at, error, found: { clé: [{ volume, date }] } } ; `at` : la dernière recherche réussie, `date` vide si seul le catalogue connaît le tome. */
    static String state(Context c) {
        JSONObject out = new JSONObject(), all = found(c), lists = new JSONObject();
        try {
            for (java.util.Iterator<String> k = all.keys(); k.hasNext(); ) { String key = k.next(); lists.put(key, all.getJSONObject(key).getJSONArray("list")); }
            return out.put("at", prefs(c).getLong("at", 0)).put("error", prefs(c).getBoolean("error", false)).put("found", lists).toString();
        } catch (JSONException e) { return "{\"at\":0,\"error\":true,\"found\":{}}"; }
    }

    /** Cherche les séries dont c'est le tour. À appeler hors du fil d'affichage. */
    static void check(Context c) {
        synchronized (CHECKING) {
            JSONArray all = watched(c);
            int asked = 0, failed = 0, row = 0;
            for (int i = 0; i < all.length() && asked < MOST && row < 3 && !Thread.currentThread().isInterrupted(); i++) {
                JSONObject s = all.optJSONObject(i);
                if (s == null || System.currentTimeMillis() - lastCheck(c, s) < EVERY) continue;
                asked++;
                try {
                    look(c, s);
                    row = 0;
                    Thread.sleep(PAUSE);
                } catch (IOException | JSONException e) { failed++; row++; }
                catch (InterruptedException e) { return; }
            }
            SharedPreferences.Editor e = prefs(c).edit();
            if (asked > failed) e.putLong("at", System.currentTimeMillis());
            if (asked > 0) e.putBoolean("error", failed == asked);
            e.commit();
        }
    }
    private static long lastCheck(Context c, JSONObject s) {
        JSONObject o = found(c).optJSONObject(s.optString("key"));
        return o == null ? 0 : o.optLong("at");
    }

    private static void look(Context c, JSONObject o) throws IOException, JSONException, InterruptedException {
        List<String> names = new ArrayList<>();
        JSONArray list = o.getJSONArray("names");
        for (int i = 0; i < list.length(); i++) names.add(list.getString(i));
        Announcements.Series s = new Announcements.Series(names, o.optString("people"), o.optInt("after"), o.optInt("known"));
        String query = names.get(0).replace('×', 'x').replace('’', '\'').replaceAll("[^\\p{L}\\p{N}' ]+", " ").replaceAll(" +", " ").trim();
        List<Announcements.Item> items = Announcements.readNews(news(query));
        if (items == null) throw new IOException("page inattendue");
        Thread.sleep(PAUSE);
        List<Announcements.Item> late = null;
        try { late = Announcements.readCatalogue(catalogue(Announcements.norm(query))); } catch (IOException ignored) { } // un complément
        if (late != null) items.addAll(late);
        keep(c, o.getString("key"), Announcements.pick(s, items, LocalDate.now()), late != null);
    }

    /** `whole` : les deux sources ont répondu, donc un tome qui n'y est plus est retiré. */
    static void keep(Context c, String key, Map<Integer, Announcements.Item> tomes, boolean whole) throws JSONException {
        ZonedDateTime now = ZonedDateTime.now(ZoneId.systemDefault());
        synchronized (LOCK) {
            JSONObject all = found(c), had = all.optJSONObject(key);
            JSONArray old = had == null ? new JSONArray() : had.getJSONArray("list"), next = new JSONArray();
            Set<Integer> same = new HashSet<>();
            for (int i = 0; i < old.length(); i++) {
                JSONObject t = old.getJSONObject(i);
                Announcements.Item n = tomes.get(t.getInt("volume"));
                if (n == null && whole) continue;
                String date = n == null || n.date == null ? t.getString("date") : n.date.toString();
                // Un avis déjà donné ne l'est pas deux fois ; un avis à venir suit la date de l'éditeur.
                if (t.getLong("when") > now.toInstant().toEpochMilli() && !date.isEmpty()) t.put("when", when(LocalDate.parse(date), now));
                next.put(t.put("date", date));
                same.add(t.getInt("volume"));
            }
            for (Map.Entry<Integer, Announcements.Item> e : tomes.entrySet()) {
                if (same.contains(e.getKey())) continue;
                LocalDate d = e.getValue().date;
                boolean out = d == null || !d.isAfter(now.toLocalDate());
                // À la première recherche d'une série, les tomes déjà sortis sont montrés dans l'appli sans notification.
                next.put(new JSONObject().put("volume", e.getKey()).put("date", d == null ? "" : d.toString()).put("when", out && had == null ? 0 : when(d, now)));
            }
            prefs(c).edit().putString("found", all.put(key, new JSONObject().put("at", System.currentTimeMillis()).put("list", next)).toString()).commit();
            announce(c);
        }
    }
    /** Le matin de la sortie ; pour un tome déjà sorti, tout de suite, mais ni la nuit ni tard le soir. */
    static long when(LocalDate date, ZonedDateTime now) {
        LocalTime nine = LocalTime.of(9, 0);
        ZonedDateTime t = date != null && date.isAfter(now.toLocalDate()) ? date.atTime(nine).atZone(now.getZone())
                : now.toLocalTime().isBefore(nine) ? now.with(nine) : now.getHour() >= 21 ? now.plusDays(1).with(nine) : now;
        return t.toInstant().toEpochMilli();
    }

    private static void announce(Context c) {
        JSONArray all = watched(c), out = new JSONArray();
        JSONObject found = found(c);
        ZoneId zone = ZoneId.systemDefault();
        try {
            for (int i = 0; i < all.length(); i++) {
                JSONObject s = all.getJSONObject(i), f = found.optJSONObject(s.getString("key"));
                JSONArray list = f == null ? new JSONArray() : f.getJSONArray("list");
                for (int k = 0; k < list.length(); k++) {
                    JSONObject t = list.getJSONObject(k);
                    int v = t.getInt("volume");
                    if (t.getLong("when") == 0 || v <= s.optInt("after")) continue; // 0 : pas d'avis ; ou tome obtenu entre-temps
                    LocalDate day = java.time.Instant.ofEpochMilli(t.getLong("when")).atZone(zone).toLocalDate(), date = t.getString("date").isEmpty() ? null : LocalDate.parse(t.getString("date"));
                    String text = date == null ? "Il vient de sortir." : date.equals(day) ? "Il sort aujourd’hui." : "Sorti le " + date.format(DateTimeFormatter.ofPattern(date.getDayOfMonth() == 1 ? "'1er' MMMM" : "d MMMM", Locale.FRENCH)) + ".";
                    out.put(new JSONObject().put("id", s.getString("key") + "#" + v).put("at", t.getLong("when"))
                            .put("title", s.getJSONArray("names").getString(0) + ", tome " + v).put("text", text).put("link", "livres/serie/" + s.getString("key")));
                }
            }
        } catch (JSONException e) { return; }
        Notices.set(c, "sortie", out.toString());
    }

    private static String enc(String s) throws IOException { return URLEncoder.encode(s, "UTF-8"); }
    /** Le site n'a pas d'autre accès que son formulaire. Chaque recherche a sa session, sinon les mots s'ajoutent aux précédents. */
    private static String news(String query) throws IOException {
        Matcher m = Pattern.compile("/accueil;jsessionid=\\w+").matcher(ask(NEWS + "/accueil", null));
        if (!m.find()) throw new IOException("page inattendue");
        return ask(NEWS + m.group(), "page=1&action=ADD_FILTER&category=MOTS_DU_TITRE&sortIndex=1&modeAffichage=gridMode&onRebondBySearch=true&refineValue=" + enc(query)
                + "&secondCategory=&filterToSuppress=&secondFilter=&sousUnivers=&stepAnnonce=&date_parution=&datepicker3=&keyword=");
    }
    private static String catalogue(String query) throws IOException {
        int year = LocalDate.now().getYear();
        return ask(CATALOGUE + "?version=1.2&operation=searchRetrieve&recordSchema=unimarcXchange&maximumRecords=50&query="
                + enc("bib.title all \"" + query + "\" and bib.publicationdate any \"" + (year - 1) + " " + year + " " + (year + 1) + "\""), null);
    }
    private static String ask(String url, String form) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        try {
            h.setConnectTimeout(15000);
            h.setReadTimeout(30000);
            if (form != null) {
                h.setDoOutput(true);
                h.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
                try (OutputStream out = h.getOutputStream()) { out.write(form.getBytes(StandardCharsets.UTF_8)); }
            }
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            try (InputStream in = h.getInputStream()) {
                byte[] part = new byte[16384];
                for (int n; (n = in.read(part)) > 0; ) {
                    all.write(part, 0, n);
                    if (all.size() > 4_000_000) throw new IOException("trop long");
                }
            }
            return all.toString("UTF-8");
        } finally { h.disconnect(); }
    }

    private Releases() { }
}
