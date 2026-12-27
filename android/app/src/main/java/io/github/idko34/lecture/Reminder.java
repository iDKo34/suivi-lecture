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
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * Le rappel de lecture. Une seule alarme est posée à la fois, la prochaine ; Android les oublie au redémarrage,
 * donc ce récepteur la repose aussi au démarrage, après une mise à jour et quand l'heure du téléphone change.
 */
public class Reminder extends BroadcastReceiver {
    private static final String CHANNEL = "rappel", RING = "io.github.idko34.lecture.RAPPEL";

    @Override public void onReceive(Context c, Intent i) {
        Timer t = Timer.get(c);
        boolean reading = t != null && t.running(); // pas de rappel pendant qu'on lit
        if (RING.equals(i.getAction()) && prefs(c).getBoolean("on", false) && !reading) show(c);
        plan(c);
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("reminder", Context.MODE_PRIVATE); }

    /** Jours et heure choisis dans la page : « 21:00 » et « [0,1,…] », dimanche = 0. */
    static void set(Context c, String time, String days) {
        prefs(c).edit().putString("time", time).putString("days", days).commit();
        plan(c);
    }
    static void enable(Context c, boolean on) {
        prefs(c).edit().putBoolean("on", on).commit();
        plan(c);
    }

    /** « off », « on », ou « blocked » quand Android refuse les notifications de l'appli. */
    static String state(Context c) { return !prefs(c).getBoolean("on", false) ? "off" : allowed(c) ? "on" : "blocked"; }

    private static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = m.getNotificationChannel(CHANNEL);
        return m.areNotificationsEnabled() && (ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    /** Le prochain moment après `now`, ou null si aucun jour n'est choisi. */
    static ZonedDateTime next(ZonedDateTime now, String time, String days) {
        try {
            LocalTime at = LocalTime.parse(time);
            JSONArray list = new JSONArray(days);
            LocalDate today = now.toLocalDate();
            for (int d = 0; d <= 7; d++) {
                ZonedDateTime t = today.plusDays(d).atTime(at).atZone(now.getZone());
                if (!t.isAfter(now)) continue;
                for (int i = 0; i < list.length(); i++) if (list.optInt(i, -1) == t.getDayOfWeek().getValue() % 7) return t;
            }
        } catch (JSONException | java.time.DateTimeException ignored) { }
        return null;
    }

    @SuppressLint("MissingPermission") // canScheduleExactAlarms() le vérifie
    static void plan(Context c) {
        AlarmManager m = c.getSystemService(AlarmManager.class);
        PendingIntent ring = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminder.class).setAction(RING), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        SharedPreferences p = prefs(c);
        ZonedDateTime t = p.getBoolean("on", false) ? next(ZonedDateTime.now(ZoneId.systemDefault()), p.getString("time", ""), p.getString("days", "[]")) : null;
        if (t == null) { m.cancel(ring); return; }
        long at = t.toInstant().toEpochMilli();
        // Sans le droit à l'heure exacte (Android 12), le rappel peut arriver quelques minutes plus tard.
        if (Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms()) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring);
        else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring);
    }

    private static String text(Shelf.Book b) {
        if (b == null) return "Choisis ton prochain livre.";
        if (b.done()) return "Tu es à la dernière page.";
        if (b.total <= 0) return b.value > 0 ? "Tu en es à la page " + b.value + "." : "Il t’attend.";
        int left = b.total - b.value;
        return "Il te reste " + left + (b.pct ? "\u00a0%." : left > 1 ? " pages." : " page.");
    }

    @SuppressLint("MissingPermission") // sans autorisation, Android ignore l'envoi
    static void show(Context c) {
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.reminder_channel), NotificationManager.IMPORTANCE_HIGH));
        Shelf.Book b = Shelf.current(c);
        Notification.Builder n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(b == null ? c.getString(R.string.reminder_title) : b.title)
                .setContentText(text(b))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setContentIntent(BookWidget.open(c, b == null ? "" : "livre/" + b.id))
                .setAutoCancel(true);
        if (b != null) {
            Bitmap cover = Covers.cached(c, b.cover);
            n.setColor(b.deep);
            if (cover != null) n.setLargeIcon(cover); // une couverture dessinée répéterait le titre, rogné
        }
        m.notify(1, n.build()); // même numéro : un rappel oublié est remplacé, pas empilé
    }
}
