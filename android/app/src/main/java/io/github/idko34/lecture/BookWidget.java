package io.github.idko34.lecture;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

public class BookWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { m.updateAppWidget(ids, build(c)); }

    static void refresh(Context c) {
        AppWidgetManager.getInstance(c).updateAppWidget(new ComponentName(c, BookWidget.class), build(c));
    }

    static RemoteViews build(Context c) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        Shelf.Book b = Shelf.current(c);
        boolean any = b != null;
        v.setViewVisibility(R.id.cover, any ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.bar, any && b.total > 0 ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.buttons, any ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.next, any && b.count > 1 ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.title, any ? b.title : c.getString(R.string.widget_empty));
        v.setTextViewText(R.id.detail, any ? b.detail() : c.getString(R.string.widget_empty_hint));
        v.setOnClickPendingIntent(R.id.open, open(c, any ? "livre/" + b.id : ""));
        v.setInt(R.id.card, "setColorFilter", any ? b.deep : c.getColor(R.color.card));
        if (!any) return v;
        if (Build.VERSION.SDK_INT >= 31) { // avant Android 12, la barre et « J'ai fini » gardent la couleur par défaut
            v.setColorStateList(R.id.bar, "setProgressTintList", ColorStateList.valueOf(b.light));
            v.setColorStateList(R.id.finish, "setBackgroundTintList", ColorStateList.valueOf(b.light));
            v.setTextColor(R.id.finish, b.on);
        }

        Bitmap cover = Covers.cached(c, b.cover);
        if (cover != null) v.setImageViewBitmap(R.id.cover, cover); else v.setImageViewResource(R.id.cover, R.drawable.cover_empty);
        v.setProgressBar(R.id.bar, 100, b.percent(), false);
        String unit = b.pct ? "\u00a0%" : "";
        v.setTextViewText(R.id.one, "+1" + unit);
        v.setTextViewText(R.id.ten, (b.pct ? "+5" : "+10") + unit);
        v.setContentDescription(R.id.one, b.pct ? "Avancer de 1 %" : "Avancer d’une page");
        v.setContentDescription(R.id.ten, b.pct ? "Avancer de 5 %" : "Avancer de 10 pages");
        v.setTextViewText(R.id.other, c.getString(b.pct ? R.string.other_pct : R.string.other_page));
        v.setContentDescription(R.id.other, b.pct ? "Entrer un pourcentage" : "Entrer une page");
        // Dernière page atteinte : le bouton mène à la note et à la suite, « Page… » reste pour corriger.
        v.setViewVisibility(R.id.one, b.done() ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.ten, b.done() ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.finish, b.done() ? View.VISIBLE : View.GONE);
        v.setOnClickPendingIntent(R.id.one, step(c, b.id, 1));
        v.setOnClickPendingIntent(R.id.ten, step(c, b.id, b.pct ? 5 : 10));
        v.setOnClickPendingIntent(R.id.next, step(c, "", 0));
        v.setOnClickPendingIntent(R.id.finish, open(c, "fini/" + b.id));
        Intent page = new Intent(c, PageActivity.class).setData(Uri.fromParts("lecture", "page/" + b.id, null))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        v.setOnClickPendingIntent(R.id.other, PendingIntent.getActivity(c, 0, page, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        return v;
    }

    private static PendingIntent open(Context c, String path) {
        Intent i = new Intent(c, MainActivity.class).setData(Uri.fromParts("lecture", path, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Une adresse différente par bouton : sans elle, Android confondrait les actions. */
    private static PendingIntent step(Context c, String id, int delta) {
        Intent i = new Intent(c, StepReceiver.class).setData(Uri.fromParts("lecture", "step/" + delta + "/" + id, null));
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
