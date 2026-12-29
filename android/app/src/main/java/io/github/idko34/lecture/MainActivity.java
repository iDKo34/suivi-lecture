package io.github.idko34.lecture;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Affiche l'appli web en plein écran et lui donne accès au widget, aux fichiers et à la caméra. */
public class MainActivity extends Activity {
    static final Uri HOME = Uri.parse("https://idko34.github.io/suivi-lecture/");
    private static final int FILE = 1, SAVE = 2, CAMERA = 3, KOBO = 4, NOTIFY = 5, BACKUP = 6, SEND = 7;
    private static final long SEND_LIMIT = 20 * 60 * 1000; // un envoi oublié s'arrête tout seul

    private FrameLayout root;
    WebView web; // lu par le test
    private View offline;
    private boolean failed;
    private ValueCallback<Uri[]> picking;
    private PermissionRequest asking;
    private byte[] toSave;
    private String koboColumns, koboWhere;
    private Sender sender;
    private final Runnable endSend = () -> { stopSend(); answerSend(); };

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.bg));
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) root.setOnApplyWindowInsetsListener((v, in) -> {
            android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "LectureNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        sender = new Sender(this, () -> runOnUiThread(this::answerSend));
        Reminder.plan(this); // un arrêt forcé de l'appli efface les alarmes
        Notices.plan(this);
        if (state == null || web.restoreState(state) == null) web.loadUrl(target(getIntent()));
    }

    private static boolean ours(Uri u) {
        return "https".equals(u.getScheme()) && HOME.getHost().equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith(HOME.getPath());
    }
    private static String target(Intent i) {
        Uri d = i == null ? null : i.getData();
        return HOME + "#/" + (d == null || !"lecture".equals(d.getScheme()) ? "" : Uri.encode(d.getSchemeSpecificPart(), "/"));
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.getData() != null) web.loadUrl(target(i)); // même page : seule la partie après # change
    }
    @Override protected void onResume() {
        super.onResume();
        web.evaluateJavascript("window.lectureResume && lectureResume()", null);
        if (sender.active()) { sender.refresh(); answerSend(); } // le wifi a pu changer
    }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onDestroy() { stopSend(); root.removeAllViews(); web.destroy(); super.onDestroy(); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.lectureBack && lectureBack())", r -> {
            if ("true".equals(r)) return;
            if (web.canGoBack()) web.goBack(); else finish();
        });
    }

    private void askWhere(String name, byte[] data, String type) {
        toSave = data;
        try {
            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE);
        } catch (ActivityNotFoundException e) { toSave = null; say("Ce téléphone ne propose pas d’enregistrer un fichier."); }
    }
    private void browse(Uri u) {
        if (!"https".equals(u.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException e) { say("Aucune appli ne peut ouvrir ce lien."); }
    }
    private void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private final class Client extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            // Rien d'autre que l'appli ne s'affiche ici : le pont ne doit pas être offert à un autre site.
            if (ours(r.getUrl())) return false;
            if (r.isForMainFrame()) browse(r.getUrl());
            return true;
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            failed = true;
            web.setVisibility(View.GONE);
            if (offline == null) {
                offline = getLayoutInflater().inflate(R.layout.offline, root, false);
                offline.findViewById(R.id.retry).setOnClickListener(b -> { failed = false; web.loadUrl(target(getIntent())); });
                root.addView(offline);
            }
        }
        @Override public void onPageFinished(WebView v, String url) {
            if (failed) return;
            web.setVisibility(View.VISIBLE);
            if (offline != null) { root.removeView(offline); offline = null; }
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest r) {
            boolean camera = false;
            for (String x : r.getResources()) camera |= PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x);
            if (!camera || !HOME.getHost().equals(r.getOrigin().getHost())) { r.deny(); return; }
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { grant(r); return; }
            asking = r;
            requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
        }
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = cb;
            // Pour une sauvegarde, tous les fichiers : beaucoup de téléphones ne reconnaissent pas le type des .json.
            String[] types = p.getAcceptTypes();
            boolean image = types != null && types.length == 1 && "image/*".equals(types[0]);
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(image ? "image/*" : "*/*"), FILE);
            return true;
        }
    }
    private static void grant(PermissionRequest r) { r.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code == NOTIFY) Notices.plan(this); // un avis attendait peut-être l'autorisation
        if (code != CAMERA || asking == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) grant(asking); else asking.deny();
        asking = null;
    }

    private void readKobo(Uri tree) {
        String columns = koboColumns, where = koboWhere;
        new Thread(() -> {
            JSONObject r = Kobo.read(this, tree, columns, where);
            // Un mauvais dossier n'est pas gardé : l'appui suivant redemandera la Kobo.
            if ("absent".equals(r.optString("error"))) Kobo.forget(this, tree);
            runOnUiThread(() -> answerKobo(r));
        }).start();
    }
    private void answerKobo(JSONObject r) {
        if (!isDestroyed()) web.evaluateJavascript("window.lectureKobo && lectureKobo(" + r + ")", null);
    }

    /** `refused` : pourquoi le fichier choisi ne convient pas, ou ''. */
    private void answerBackup(String refused) {
        if (!isDestroyed()) web.evaluateJavascript("window.lectureBackup && lectureBackup(" + JSONObject.quote(refused) + ")", null);
    }
    private void sendBackup() {
        new Thread(() -> { Backup.send(this); runOnUiThread(() -> answerBackup("")); }).start();
    }

    /** Donne à la page l'état de l'envoi. Tant qu'il dure, l'écran reste allumé : appli en veille, la Kobo n'aurait plus de réponse. */
    private void answerSend() {
        if (isDestroyed()) return;
        root.removeCallbacks(endSend);
        if (sender.active()) {
            root.postDelayed(endSend, SEND_LIMIT);
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
        web.evaluateJavascript("window.lectureSend && lectureSend(" + sender.state() + ")", null);
    }
    private void stopSend() {
        root.removeCallbacks(endSend);
        sender.stop();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code == SEND) {
            List<Uri> books = result == RESULT_OK ? Sender.chosen(data) : List.of();
            if (books.isEmpty()) answerSend(); else new Thread(() -> sender.add(books)).start();
        }
        Uri u = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == BACKUP && u != null) {
            String refused = Backup.choose(this, u);
            if (refused.isEmpty()) sendBackup(); else answerBackup(refused);
        }
        if (code == KOBO) {
            if (u == null || koboColumns == null) { answerKobo(new JSONObject()); return; } // choix annulé
            Kobo.remember(this, u);
            readKobo(u);
        }
        if (code == FILE && picking != null) {
            picking.onReceiveValue(u == null ? null : new Uri[]{u});
            picking = null;
        }
        if (code == SAVE && toSave != null) {
            if (u != null) try (OutputStream out = getContentResolver().openOutputStream(u, "wt")) {
                out.write(toSave);
                say("Fichier enregistré.");
            } catch (IOException e) { say("Le fichier n’a pas pu être enregistré."); }
            toSave = null;
        }
    }

    /** Appelé depuis la page, hors du fil d'affichage. */
    private final class Bridge {
        @JavascriptInterface public void publish(String books) {
            Shelf.publish(MainActivity.this, books);
            BookWidget.refresh(MainActivity.this);
            try {
                JSONArray a = new JSONArray(books);
                for (int i = 0; i < a.length(); i++) Covers.fetch(MainActivity.this, a.getJSONObject(i).optString("cover"));
            } catch (JSONException ignored) { }
        }
        @JavascriptInterface public boolean hasPhoto(String key) { return Covers.has(MainActivity.this, key); }
        @JavascriptInterface public void keepPhoto(String key, String data) { Covers.keep(MainActivity.this, key, data); }
        @JavascriptInterface public String takePending() { return Shelf.takePending(MainActivity.this); }
        /** Les séances du minuteur finies depuis le dernier passage. */
        @JavascriptInterface public String takeSessions() { return Timer.take(MainActivity.this); }
        @JavascriptInterface public boolean koboKnown() { return Kobo.known(MainActivity.this) != null; }
        /** Lit la Kobo branchée ; la première fois, ou si `choose`, demande d'abord où elle est. Réponse dans lectureKobo(). */
        @JavascriptInterface public void openKobo(String columns, String where, boolean choose) {
            runOnUiThread(() -> {
                koboColumns = columns;
                koboWhere = where;
                Uri tree = choose ? null : Kobo.known(MainActivity.this);
                if (tree != null) { readKobo(tree); return; }
                try { startActivityForResult(Kobo.chooser(MainActivity.this), KOBO); }
                catch (ActivityNotFoundException e) { say("Ce téléphone ne permet pas de choisir un dossier."); answerKobo(new JSONObject()); }
            });
        }
        /** Choisit des epub à prêter à la Kobo sur le wifi. L'état arrive dans lectureSend(), à chaque changement. */
        @JavascriptInterface public void openSend() {
            runOnUiThread(() -> {
                try { startActivityForResult(Sender.chooser(), SEND); }
                catch (ActivityNotFoundException e) { say("Ce téléphone ne permet pas de choisir un fichier."); answerSend(); }
            });
        }
        @JavascriptInterface public void stopSend() { runOnUiThread(MainActivity.this::stopSend); }
        @JavascriptInterface public void openUrl(String url) { runOnUiThread(() -> browse(Uri.parse(url))); }
        @JavascriptInterface public void saveFile(String name, String text, String type) {
            runOnUiThread(() -> {
                askWhere(name, text.getBytes(StandardCharsets.UTF_8), type);
            });
        }
        /** L'image du bilan, en base64 : partagée, ou ajoutée à la galerie. */
        @JavascriptInterface public void sendImage(String name, String base64, boolean share) {
            String safe = name.replaceAll("[^\\w.-]", "");
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                if (share) {
                    Intent chooser = Images.share(MainActivity.this, safe, data);
                    runOnUiThread(() -> startActivity(chooser));
                } else if (Build.VERSION.SDK_INT >= 29) {
                    Images.keep(MainActivity.this, safe, data);
                    runOnUiThread(() -> say("Image ajoutée à ta galerie."));
                } else runOnUiThread(() -> askWhere(safe, data, "image/jpeg"));
            } catch (IOException | IllegalArgumentException e) { runOnUiThread(() -> say("L’image n’a pas pu être enregistrée.")); }
        }
        /** Une couverture que la page n'a pas le droit de lire. Réponse dans lectureImage(). */
        @JavascriptInterface public void fetchImage(String url) {
            Covers.read(url, data -> runOnUiThread(() -> {
                if (!isDestroyed()) web.evaluateJavascript("window.lectureImage && lectureImage(" + JSONObject.quote(url) + "," + JSONObject.quote(data) + ")", null);
            }));
        }
        /** Rappel de lecture. L'état est relu par la page au retour au premier plan, donc aussi après la demande d'autorisation. */
        @JavascriptInterface public String reminderState() { return Reminder.state(MainActivity.this); }
        @JavascriptInterface public void setReminder(String time, String days) { Reminder.set(MainActivity.this, time, days); }
        @JavascriptInterface public void enableReminder(boolean on) {
            Reminder.enable(MainActivity.this, on);
            if (on) askNotify();
        }
        /** Avis datés d'un groupe, voir Notices. */
        @JavascriptInterface public void setNotices(String group, String list) { Notices.set(MainActivity.this, group, list); }
        @JavascriptInterface public String takeNoticeActs() { return Notices.takeActs(MainActivity.this); }
        @JavascriptInterface public boolean noticesAllowed(String group) { return Notices.allowed(MainActivity.this, group); }
        @JavascriptInterface public void askNotify() {
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFY));
        }
        /** Nouveaux tomes des séries suivies, voir Releases. Réponse dans lectureReleases() après une recherche demandée. */
        @JavascriptInterface public void watchSeries(String list) { Releases.watch(MainActivity.this, list); }
        @JavascriptInterface public String releases() { return Releases.state(MainActivity.this); }
        @JavascriptInterface public void checkReleases() {
            new Thread(() -> {
                Releases.check(MainActivity.this);
                runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("window.lectureReleases && lectureReleases()", null); });
            }).start();
        }
        @JavascriptInterface public void tryReminder() { Reminder.show(MainActivity.this); }
        @JavascriptInterface public void notificationSettings() {
            runOnUiThread(() -> startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())));
        }
        /** Sauvegarde automatique : le texte est gardé avant le choix du fichier, au cas où Android fermerait l'appli entre-temps. */
        @JavascriptInterface public void openBackup(String text) {
            try { Backup.store(MainActivity.this, text); } catch (IOException e) { runOnUiThread(() -> say("Le stockage du téléphone est plein.")); return; }
            runOnUiThread(() -> {
                try { startActivityForResult(Backup.chooser(), BACKUP); }
                catch (ActivityNotFoundException e) { say("Ce téléphone ne permet pas de choisir un fichier."); }
            });
        }
        @JavascriptInterface public void keepBackup(String text) { Backup.keep(MainActivity.this, text); }
        @JavascriptInterface public String backupState() { return Backup.state(MainActivity.this).toString(); }
        @JavascriptInterface public void backupNow() { sendBackup(); }
        @JavascriptInterface public void stopBackup() { Backup.stop(MainActivity.this); }
        /** Version installée, comparée par la page à celle en ligne. */
        @JavascriptInterface public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
            catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
        }
        @JavascriptInterface public void pinWidget() {
            runOnUiThread(() -> {
                AppWidgetManager m = AppWidgetManager.getInstance(MainActivity.this);
                if (!m.isRequestPinAppWidgetSupported() || !m.requestPinAppWidget(new ComponentName(MainActivity.this, BookWidget.class), null, null))
                    say("Appuie longtemps sur l’écran d’accueil, puis choisis Widgets et Lecture.");
            });
        }
    }
}
