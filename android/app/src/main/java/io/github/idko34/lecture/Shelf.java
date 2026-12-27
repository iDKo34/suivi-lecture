package io.github.idko34.lecture;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Copie des livres en cours pour le widget, et file des avancées faites hors de l'appli.
 * La page web reste la référence : elle publie ses livres ici et reprend la file à son ouverture.
 */
final class Shelf {
    private static final Object LOCK = new Object();

    static final class Book {
        String id, title, cover;
        boolean pct;
        int value, total;
        int count; // nombre de livres en cours
        int deep, light, on; // couleurs de la couverture, choisies par la page web
        int seconds; // temps des séances où le livre a avancé
        double read; // ce qu'elles ont fait avancer, dans l'unité du livre

        int percent() { return total > 0 ? Math.min(100, Math.round(value * 100f / total)) : 0; }
        boolean done() { return total > 0 && value >= total; }
        String unit() { return pct ? "pct" : "pages"; }
        String hint() { return pct ? "Pourcentage lu" : total > 0 ? "Page atteinte, sur " + total : "Page atteinte"; }
        String tooFar() { return pct ? "100 au maximum" : "Ce livre a " + total + " pages"; }
        /** Secondes de lecture jusqu'à la fin, ou 0 si l'on ne peut pas encore le dire. */
        double remaining() { return total > value && read > 0 && seconds >= Timer.SURE ? (total - value) * seconds / read : 0; }
        String big() { return pct ? value + "\u00a0%" : String.valueOf(value); }
        String small() { return pct ? "" : total > 0 ? " sur " + total : value > 1 ? " pages" : " page"; }
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("shelf", Context.MODE_PRIVATE); }

    private static JSONArray array(Context c, String key) {
        try { return new JSONArray(prefs(c).getString(key, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }

    static void publish(Context c, String json) {
        synchronized (LOCK) {
            try { prefs(c).edit().putString("books", new JSONArray(json).toString()).commit(); } catch (JSONException ignored) { }
        }
        // Livre fini ou retiré depuis l'appli pendant une séance : le temps lu n'est pas perdu.
        Timer t = Timer.get(c);
        if (t != null && find(c, t.id) == null) Timer.end(c, t.seconds(), null);
    }

    static String takePending(Context c) {
        synchronized (LOCK) {
            String s = array(c, "pending").toString();
            prefs(c).edit().remove("pending").commit();
            return s;
        }
    }

    /** Le livre affiché : celui de la séance de lecture, sinon celui choisi avec la flèche s'il est toujours en cours, sinon le plus récent. */
    static Book current(Context c) {
        JSONArray all = array(c, "books");
        if (all.length() == 0) return null;
        Timer t = Timer.get(c);
        int timed = t == null ? -1 : indexOf(all, t.id);
        if (timed >= 0) return read(c, all, timed);
        return read(c, all, Math.max(0, indexOf(all, prefs(c).getString("shown", ""))));
    }

    static Book find(Context c, String id) {
        JSONArray all = array(c, "books");
        int i = indexOf(all, id);
        return i < 0 ? null : read(c, all, i);
    }

    static void showNext(Context c) {
        JSONArray all = array(c, "books");
        if (all.length() == 0) return;
        int i = (Math.max(0, indexOf(all, prefs(c).getString("shown", ""))) + 1) % all.length();
        prefs(c).edit().putString("shown", read(c, all, i).id).commit();
    }

    static void add(Context c, String id, int delta) {
        synchronized (LOCK) {
            Book b = find(c, id);
            if (b != null) set(c, id, b.value + delta);
        }
    }

    static void set(Context c, String id, int value) {
        synchronized (LOCK) {
            JSONArray all = array(c, "books");
            int i = indexOf(all, id);
            if (i < 0) return;
            Book b = read(c, all, i);
            int v = Math.max(0, b.total > 0 ? Math.min(b.total, value) : value);
            try {
                all.getJSONObject(i).put(b.pct ? "pct" : "page", v);
                JSONArray pending = array(c, "pending");
                JSONObject u = new JSONObject().put("id", id).put("unit", b.unit()).put("value", v).put("at", System.currentTimeMillis());
                // Seule la dernière avancée d'un livre compte.
                JSONArray kept = new JSONArray();
                for (int k = 0; k < pending.length(); k++) if (!id.equals(pending.getJSONObject(k).optString("id"))) kept.put(pending.get(k));
                kept.put(u);
                prefs(c).edit().putString("books", all.toString()).putString("pending", kept.toString()).commit();
            } catch (JSONException ignored) { }
        }
    }

    /** Compte une séance tout de suite ; la page web publiera le même total après l'avoir reprise. */
    static void addTime(Context c, String id, int seconds, int read) {
        synchronized (LOCK) {
            JSONArray all = array(c, "books");
            JSONObject o = all.optJSONObject(indexOf(all, id));
            if (o == null) return;
            try {
                o.put("sec", o.optInt("sec") + seconds).put("read", o.optDouble("read", 0) + read);
                prefs(c).edit().putString("books", all.toString()).commit();
            } catch (JSONException ignored) { }
        }
    }

    private static int indexOf(JSONArray all, String id) {
        for (int i = 0; i < all.length(); i++) {
            JSONObject o = all.optJSONObject(i);
            if (o != null && o.optString("id").equals(id)) return i;
        }
        return -1;
    }

    private static int color(JSONObject o, String key, int fallback) {
        try { return Color.parseColor(o.optString(key)); } catch (IllegalArgumentException | StringIndexOutOfBoundsException e) { return fallback; }
    }

    private static Book read(Context c, JSONArray all, int i) {
        JSONObject o = all.optJSONObject(i);
        if (o == null) o = new JSONObject();
        Book b = new Book();
        b.id = o.optString("id");
        b.title = o.optString("title");
        b.cover = o.optString("cover");
        b.pct = "pct".equals(o.optString("unit"));
        b.value = o.optInt(b.pct ? "pct" : "page");
        b.total = b.pct ? 100 : o.optInt("pages");
        b.count = all.length();
        b.seconds = o.optInt("sec");
        b.read = o.optDouble("read", 0);
        b.deep = color(o, "deep", c.getColor(R.color.card));
        b.light = color(o, "light", c.getColor(R.color.accent));
        b.on = color(o, "on", c.getColor(R.color.on_accent));
        return b;
    }

    private Shelf() { }
}
