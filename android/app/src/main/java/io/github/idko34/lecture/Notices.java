package io.github.idko34.lecture;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.HashSet;
import java.util.Set;

/**
 * Des notifications à une date précise, comme le rappel d'un livre prêté. La page web donne la liste complète d'un groupe :
 * [{ id, at (ms), title, text, link (« livre/… »), cover?, actions?: [{ act, text, days? }] }].
 * Chacune est montrée une fois. Un bouton avec `days` la reporte d'autant de jours, un autre la retire ; la page l'apprend par `takeActs`.
 * Comme pour Reminder, une seule alarme est posée, reposée au démarrage et quand l'heure change.
 */
public class Notices extends BroadcastReceiver {
    private static final String RING = "io.github.idko34.lecture.AVIS", ACT = "io.github.idko34.lecture.AVIS_BOUTON";
    private static final String[] GROUPS = {"pret", "sortie"}; // un canal Android par groupe
    private static final int[] NAMES = {R.string.loans_channel, R.string.releases_channel};
    private static final Object LOCK = new Object();

    @Override public void onReceive(Context c, Intent i) {
        if (ACT.equals(i.getAction())) act(c, i.getStringExtra("group"), i.getStringExtra("id"), i.getStringExtra("act"), i.getIntExtra("days", 0));
        plan(c);
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("notices", Context.MODE_PRIVATE); }
    private static NotificationManager manager(Context c) { return c.getSystemService(NotificationManager.class); }
    private static JSONArray array(Context c, String key) {
        try { return new JSONArray(prefs(c).getString(key, "[]")); } catch (JSONException e) { return new JSONArray(); }
    }
    private static int indexOf(String group) {
        for (int i = 0; i < GROUPS.length; i++) if (GROUPS[i].equals(group)) return i;
        return -1;
    }
    /** Un avis reporté à une autre date est un nouvel avis. */
    private static String key(JSONObject n) { return n.optString("id") + "@" + n.optLong("at"); }
    private static Set<String> done(Context c, String group) { return new HashSet<>(prefs(c).getStringSet("done:" + group, new HashSet<>())); }

    /** Remplace les avis d'un groupe. Un avis retiré ou reporté disparaît aussi de la barre de notifications. */
    static void set(Context c, String group, String json) {
        if (indexOf(group) < 0) return;
        synchronized (LOCK) {
            JSONArray next;
            try { next = new JSONArray(json); } catch (JSONException e) { return; }
            JSONArray old = array(c, group);
            if (old.toString().equals(next.toString())) return;
            Set<String> kept = new HashSet<>();
            for (int i = 0; i < next.length(); i++) if (next.optJSONObject(i) != null) kept.add(key(next.optJSONObject(i)));
            for (int i = 0; i < old.length(); i++) if (old.optJSONObject(i) != null && !kept.contains(key(old.optJSONObject(i)))) hide(c, group, old.optJSONObject(i).optString("id"));
            Set<String> done = done(c, group);
            done.retainAll(kept);
            prefs(c).edit().putString(group, next.toString()).putStringSet("done:" + group, done).commit();
            for (int i = 0; i < next.length(); i++) if (next.optJSONObject(i) != null) Covers.fetch(c, next.optJSONObject(i).optString("cover"));
        }
        plan(c);
    }

    /** Les boutons touchés depuis le dernier passage : [{ group, id, act, at, next? }], `next` étant la nouvelle date d'un avis reporté. */
    static String takeActs(Context c) {
        synchronized (LOCK) {
            String s = array(c, "acts").toString();
            prefs(c).edit().remove("acts").commit();
            return s;
        }
    }

    private static void act(Context c, String group, String id, String act, int days) {
        if (indexOf(group) < 0) return;
        synchronized (LOCK) {
            JSONArray all = array(c, group), rest = new JSONArray(), acts = array(c, "acts");
            try {
                for (int i = 0; i < all.length(); i++) {
                    JSONObject n = all.getJSONObject(i);
                    if (!n.optString("id").equals(id)) { rest.put(n); continue; }
                    JSONObject done = new JSONObject().put("group", group).put("id", id).put("act", act).put("at", System.currentTimeMillis());
                    if (days > 0) {
                        long next = later(n.optLong("at"), days, ZonedDateTime.now(ZoneId.systemDefault()));
                        done.put("next", next);
                        rest.put(n.put("at", next));
                    }
                    acts.put(done);
                }
            } catch (JSONException e) { return; }
            prefs(c).edit().putString(group, rest.toString()).putString("acts", acts.toString()).commit();
        }
        hide(c, group, id);
    }

    /** Dans `days` jours, à la même heure que l'avis d'origine. */
    static long later(long at, int days, ZonedDateTime now) {
        return now.toLocalDate().plusDays(days).atTime(Instant.ofEpochMilli(at).atZone(now.getZone()).toLocalTime()).atZone(now.getZone()).toInstant().toEpochMilli();
    }

    static boolean allowed(Context c) {
        return (Build.VERSION.SDK_INT < 33 || c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
                && manager(c).areNotificationsEnabled();
    }
    /** Vrai si les avis de ce groupe peuvent s'afficher : l'appli et le canal sont autorisés. */
    static boolean allowed(Context c, String group) {
        NotificationChannel ch = manager(c).getNotificationChannel(group);
        return allowed(c) && (ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    /** Montre les avis arrivés à leur date, puis pose l'alarme du suivant. Un avis bloqué par Android attend l'autorisation. */
    @SuppressLint("MissingPermission") // canScheduleExactAlarms() le vérifie
    static void plan(Context c) {
        synchronized (LOCK) {
            long now = System.currentTimeMillis(), first = Long.MAX_VALUE;
            for (String group : GROUPS) {
                JSONArray all = array(c, group);
                Set<String> done = done(c, group);
                boolean news = false;
                for (int i = 0; i < all.length(); i++) {
                    JSONObject n = all.optJSONObject(i);
                    if (n == null || done.contains(key(n))) continue;
                    if (n.optLong("at") > now) { first = Math.min(first, n.optLong("at")); continue; }
                    if (!allowed(c, group)) continue;
                    show(c, group, n);
                    done.add(key(n));
                    news = true;
                }
                if (news) prefs(c).edit().putStringSet("done:" + group, done).commit();
            }
            AlarmManager m = c.getSystemService(AlarmManager.class);
            PendingIntent ring = PendingIntent.getBroadcast(c, 0, new Intent(c, Notices.class).setAction(RING), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            if (first == Long.MAX_VALUE) m.cancel(ring);
            else if (Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms()) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, first, ring);
            else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, first, ring);
        }
    }

    private static void hide(Context c, String group, String id) { manager(c).cancel(group + "/" + id, 2); }

    @SuppressLint("MissingPermission") // allowed() le vérifie
    private static void show(Context c, String group, JSONObject n) {
        NotificationManager m = manager(c);
        m.createNotificationChannel(new NotificationChannel(group, c.getString(NAMES[indexOf(group)]), NotificationManager.IMPORTANCE_DEFAULT));
        String id = n.optString("id"), text = n.optString("text");
        Notification.Builder b = new Notification.Builder(c, group)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(n.optString("title"))
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setContentIntent(BookWidget.open(c, n.optString("link")))
                .setAutoCancel(true);
        Bitmap cover = Covers.cached(c, n.optString("cover"));
        if (cover != null) b.setLargeIcon(cover);
        JSONArray actions = n.optJSONArray("actions");
        for (int i = 0; actions != null && i < actions.length(); i++) {
            JSONObject a = actions.optJSONObject(i);
            if (a == null) continue;
            Intent press = new Intent(c, Notices.class).setAction(ACT)
                    .setData(new Uri.Builder().scheme("lecture-avis").appendPath(group).appendPath(id).appendPath(a.optString("act")).build()) // un bouton, un Intent
                    .putExtra("group", group).putExtra("id", id).putExtra("act", a.optString("act")).putExtra("days", a.optInt("days"));
            b.addAction(new Notification.Action.Builder(null, a.optString("text"),
                    PendingIntent.getBroadcast(c, 0, press, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).build());
        }
        m.notify(group + "/" + id, 2, b.build());
    }
}
