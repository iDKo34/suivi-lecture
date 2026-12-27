package io.github.idko34.lecture;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Locale;

/**
 * Le minuteur de lecture : une séance à la fois, gardée sur le téléphone pour survivre à un redémarrage.
 * Les séances finies attendent ici que la page web les reprenne.
 */
final class Timer {
    static final int SHORT = 60, SURE = 300; // en secondes : trop court pour compter ; assez long pour une vitesse
    private static final int DAY = 86400;

    String id, unit;
    int from;
    private long before, since; // millisecondes déjà comptées ; départ du compte en cours, 0 en pause

    boolean running() { return since > 0; }
    long millis() { return before + (running() ? Math.max(0, System.currentTimeMillis() - since) : 0); }
    int seconds() { return (int) Math.min(DAY, millis() / 1000); }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("timer", Context.MODE_PRIVATE); }

    static Timer get(Context c) {
        try {
            JSONObject o = new JSONObject(prefs(c).getString("now", "{}"));
            if (!o.has("id")) return null;
            Timer t = new Timer();
            t.id = o.getString("id");
            t.unit = o.getString("unit");
            t.from = o.getInt("from");
            t.before = o.getLong("before");
            t.since = o.getLong("since");
            return t;
        } catch (JSONException e) { return null; }
    }

    private void keep(Context c) {
        try {
            JSONObject o = new JSONObject().put("id", id).put("unit", unit).put("from", from).put("before", before).put("since", since);
            prefs(c).edit().putString("now", o.toString()).commit();
        } catch (JSONException e) { throw new IllegalStateException(e); }
    }

    static synchronized void start(Context c, String id) {
        Shelf.Book b = Shelf.find(c, id);
        if (b == null || get(c) != null) return; // un double appui ne remet pas le compte à zéro
        Timer t = new Timer();
        t.id = id;
        t.unit = b.unit();
        t.from = b.value;
        t.since = System.currentTimeMillis();
        t.keep(c);
    }

    static synchronized void pause(Context c) {
        Timer t = get(c);
        if (t == null || !t.running()) return;
        t.before = t.millis();
        t.since = 0;
        t.keep(c);
    }

    static synchronized void resume(Context c) {
        Timer t = get(c);
        if (t == null || t.running()) return;
        t.since = System.currentTimeMillis();
        t.keep(c);
    }

    /** Termine la séance. `to` : la page atteinte, ou null quand le livre a quitté les lectures en cours depuis l'appli. */
    static synchronized void end(Context c, int seconds, Integer to) {
        Timer t = get(c);
        if (t == null) return;
        SharedPreferences.Editor e = prefs(c).edit().remove("now");
        if (seconds >= SHORT) try {
            JSONArray all = new JSONArray(prefs(c).getString("done", "[]"));
            all.put(new JSONObject().put("id", t.id).put("unit", t.unit).put("from", t.from).put("to", to == null ? JSONObject.NULL : to)
                    .put("sec", Math.min(DAY, seconds)).put("at", System.currentTimeMillis()));
            e.putString("done", all.toString());
        } catch (JSONException x) { throw new IllegalStateException(x); }
        e.commit();
    }

    static synchronized String take(Context c) {
        String s = prefs(c).getString("done", "[]");
        prefs(c).edit().remove("done").commit();
        return s;
    }

    /** « 24:36 », comme l'affiche Android quand le minuteur tourne. */
    static String clock(int s) {
        return s < 3600 ? String.format(Locale.ROOT, "%02d:%02d", s / 60, s % 60) : String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60);
    }

    static String duration(int seconds) {
        int m = Math.round(seconds / 60f);
        if (m < 60) return m + (m > 1 ? " minutes" : " minute");
        return m / 60 + "\u00a0h" + (m % 60 == 0 ? "" : String.format(Locale.ROOT, "\u00a0%02d", m % 60));
    }

    /** Une estimation, arrondie d'autant plus qu'elle est longue. */
    static String about(double seconds) {
        int step = seconds < 3600 ? 5 : seconds < 3 * 3600 ? 15 : seconds < 20 * 3600 ? 30 : 60;
        return duration((int) Math.max(1, Math.round(seconds / 60 / step)) * step * 60);
    }

    private Timer() { }
}
