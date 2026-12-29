package io.github.idko34.lecture;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.BySelector;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;

import org.junit.FixMethodOrder;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.junit.runners.MethodSorters;

import java.io.File;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** Parcours complet : poser le widget, avancer depuis l'écran d'accueil, retrouver la page dans l'appli. */
@FixMethodOrder(MethodSorters.NAME_ASCENDING) // rappelDeLecture demande l'autorisation de notifier : aucun essai ne doit l'accorder avant lui
@RunWith(AndroidJUnit4.class)
public class WidgetTest {
    private final Instrumentation in = InstrumentationRegistry.getInstrumentation();
    private final UiDevice d = UiDevice.getInstance(in);
    private final Context c = in.getTargetContext();

    private void shot(String n) { d.takeScreenshot(new File(c.getExternalFilesDir(null), n + ".png")); }
    private UiObject2 find(BySelector s, String what) {
        UiObject2 o = d.wait(Until.findObject(s), 20000);
        if (o == null) shot("echec");
        assertNotNull("Introuvable : " + what, o);
        return o;
    }
    private String js(MainActivity a, String code) throws Exception {
        String[] out = new String[1];
        CountDownLatch l = new CountDownLatch(1);
        in.runOnMainSync(() -> a.web.evaluateJavascript(code, r -> { out[0] = r; l.countDown(); }));
        assertTrue("JavaScript sans réponse", l.await(20, TimeUnit.SECONDS));
        return out[0];
    }
    private void until(MainActivity a, String code) throws Exception {
        for (int i = 0; i < 60; i++) { if ("true".equals(js(a, code))) return; Thread.sleep(500); }
        shot("echec");
        throw new AssertionError("Jamais vrai : " + code);
    }

    /** L'icône telle qu'Android la découpe, puis sa version à une couleur pour les icônes à thème. */
    @Test public void icone() throws Exception {
        android.graphics.drawable.AdaptiveIconDrawable icon = (android.graphics.drawable.AdaptiveIconDrawable) c.getPackageManager().getApplicationIcon(c.getPackageName());
        android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(864, 432, android.graphics.Bitmap.Config.ARGB_8888);
        android.graphics.Canvas k = new android.graphics.Canvas(b);
        icon.setBounds(0, 0, 432, 432);
        icon.draw(k);
        assertEquals("le marque-page", 0xFFFFE3AC, b.getPixel(270, 150));
        android.graphics.drawable.Drawable mono = icon.getMonochrome();
        assertNotNull("icône à thème", mono);
        mono.setBounds(432, 0, 864, 432);
        mono.setTint(0xFF41392F);
        mono.draw(k);
        try (java.io.OutputStream out = new java.io.FileOutputStream(new File(c.getExternalFilesDir(null), "0-icone.png"))) { b.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, out); }
    }

    /** La clé Google Books n'est acceptée que depuis l'adresse complète de l'appli : le WebView doit bien l'envoyer. */
    @Test public void googleBooksAccepteLaCle() throws Exception {
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative");
        js(a, "window.essai = []; window.vraiFetch = window.fetch; window.fetch = (u, o) => { const p = window.vraiFetch(u, o);"
                + " if (String(u).includes('googleapis.com')) p.then((r) => essai.push(r.status + (String(u).includes('key=') ? ' avec clé' : ' sans clé')), (e) => essai.push(String(e))); return p; };"
                + " location.hash = '#/ajouter'; 0");
        until(a, "!!document.querySelector('#search')");
        js(a, "document.querySelector('#search').q.value = 'Lanfeust de Troy'; document.querySelector('#search').requestSubmit(); 0");
        until(a, "essai.length > 0 && !!document.querySelector('#results .item')");
        shot("8-recherche");
        assertEquals("\"200 avec clé\"", js(a, "essai[0]"));
        in.runOnMainSync(a::finish);
    }

    /** Une fausse liseuse : choix du dossier, lecture du dossier caché, puis relecture sans rien redemander. */
    @Test public void lireUneKobo() throws Exception {
        File made = new File(c.getExternalFilesDir(null), "kobo-essai.sqlite");
        try (android.database.sqlite.SQLiteDatabase db = android.database.sqlite.SQLiteDatabase.openOrCreateDatabase(made, null)) {
            db.execSQL("CREATE TABLE content (ContentID TEXT, ContentType TEXT, BookID TEXT, Title TEXT, Attribution TEXT, ReadStatus INTEGER, ___PercentRead INTEGER)");
            db.execSQL("INSERT INTO content VALUES ('file:///mnt/onboard/Dune.epub', '6', NULL, 'Dune', 'Frank Herbert', 1, 57)");
            db.execSQL("INSERT INTO content VALUES ('ch1', '9', 'file:///mnt/onboard/Dune.epub', 'ch1', NULL, 1, 12)");
        }
        d.executeShellCommand("mkdir -p /sdcard/KOBOeReader/.kobo");
        // Par l'entrée standard : l'interpréteur de commandes n'a pas le droit de lire une base créée par l'appli.
        android.os.ParcelFileDescriptor[] io = in.getUiAutomation().executeShellCommandRw("dd of=/sdcard/KOBOeReader/.kobo/KoboReader.sqlite");
        try (java.io.OutputStream out = new android.os.ParcelFileDescriptor.AutoCloseOutputStream(io[1])) { java.nio.file.Files.copy(made.toPath(), out); }
        try (java.io.InputStream end = new android.os.ParcelFileDescriptor.AutoCloseInputStream(io[0])) { while (end.read() >= 0) { } }
        made.delete();
        assertTrue("la fausse liseuse est en place", d.executeShellCommand("ls -a /sdcard/KOBOeReader/.kobo").contains("KoboReader.sqlite"));
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative");
        assertEquals("false", js(a, "LectureNative.koboKnown()"));
        String ask = "window.recu = null; window.lectureKobo = (r) => { window.recu = r; };"
                + " LectureNative.openKobo(JSON.stringify(['Title', 'ISBN', '___PercentRead']), \"ContentType = 6 AND BookID IS NULL AND ReadStatus > 0\", false); 0";
        js(a, ask);
        Thread.sleep(4000);
        shot("9-kobo-dossier");
        find(By.text("KOBOeReader"), "dossier de la Kobo").click();
        find(By.text(Pattern.compile("(?i)use this folder")), "utiliser ce dossier").click();
        find(By.text(Pattern.compile("(?i)allow")), "autoriser").click();
        until(a, "!!window.recu");
        assertEquals("null", js(a, "recu.error ?? null"));
        assertEquals("\"[{\\\"Title\\\":\\\"Dune\\\",\\\"___PercentRead\\\":\\\"57\\\"}]\"", js(a, "JSON.stringify(recu.rows)"));
        assertEquals("true", js(a, "LectureNative.koboKnown()"));
        js(a, ask);
        until(a, "recu?.rows?.length === 1");
        // Liseuse débranchée : l'accès reste, la réponse le dit.
        d.executeShellCommand("rm -r /sdcard/KOBOeReader");
        js(a, ask);
        until(a, "recu?.error === 'debranchee'");
        in.runOnMainSync(a::finish);
    }

    /** L'image du bilan : dans la galerie, puis proposée au partage, et une couverture Google rendue lisible. */
    @Test public void imageDuBilan() throws Exception {
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative");
        js(a, "const t = document.createElement('canvas'); t.width = 108; t.height = 192; t.getContext('2d').fillRect(0, 0, 50, 50);"
                + " window.mur = t.toDataURL('image/jpeg').split(',')[1]; LectureNative.sendImage('../lecture-2026.jpg', mur, false); 0");
        String[] want = {android.provider.MediaStore.Images.Media.DISPLAY_NAME, android.provider.MediaStore.Images.Media.RELATIVE_PATH, android.provider.MediaStore.Images.Media._ID};
        try (android.database.Cursor q = c.getContentResolver().query(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, want, null, null, null)) {
            assertTrue("l'image est dans la galerie", q != null && q.moveToLast());
            assertTrue(q.getString(0), q.getString(0).contains("lecture-2026"));
            assertEquals("Pictures/Lecture/", q.getString(1));
            Uri kept = android.content.ContentUris.withAppendedId(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, q.getLong(2));
            try (java.io.InputStream s = c.getContentResolver().openInputStream(kept)) {
                android.graphics.Bitmap b = android.graphics.BitmapFactory.decodeStream(s);
                assertNotNull("l'image se lit", b);
                assertEquals(192, b.getHeight());
            }
        }
        js(a, "window.recues = {}; window.lectureImage = (u, d) => { recues[u] = d; };"
                + " LectureNative.fetchImage('https://covers.openlibrary.org/b/id/8739161-M.jpg'); LectureNative.fetchImage('https://openlibrary.org/rien.jpg'); 0");
        until(a, "Object.keys(recues).length === 2");
        assertEquals("true", js(a, "recues['https://covers.openlibrary.org/b/id/8739161-M.jpg'].startsWith('data:image/jpeg;base64,/9j/')"));
        assertEquals("\"\"", js(a, "recues['https://openlibrary.org/rien.jpg']"));
        js(a, "LectureNative.sendImage('lecture-2026.jpg', mur, true); 0");
        Thread.sleep(5000);
        shot("10-partage");
        Uri lent = Uri.parse("content://" + c.getPackageName() + ".images/lecture-2026.jpg");
        try (java.io.InputStream s = c.getContentResolver().openInputStream(lent)) { assertEquals(0xFF, s.read()); }
        assertTrue("le choix de l'appli s'affiche", !c.getPackageName().equals(d.getCurrentPackageName()));
        d.pressBack();
        in.runOnMainSync(a::finish);
    }

    private String online() throws Exception {
        try (java.io.InputStream s = c.getContentResolver().openInputStream(Uri.parse(prefs().getString("uri", "")))) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] part = new byte[4096];
            for (int n; (n = s.read(part)) > 0; ) out.write(part, 0, n);
            return out.toString("UTF-8");
        }
    }
    private android.content.SharedPreferences prefs() { return c.getSharedPreferences("backup", Context.MODE_PRIVATE); }
    private void chooseIn(MainActivity a, String place, String text) throws Exception {
        js(a, "window.reponse = null; window.lectureBackup = (r) => { reponse = r; }; LectureNative.openBackup('" + text + "'); 0");
        Thread.sleep(4000);
        find(By.desc(Pattern.compile("(?i)show roots")), "menu du sélecteur").click();
        Thread.sleep(1500);
        shot("14-choix-" + place);
        find(By.text(place), place).click();
        Thread.sleep(1500);
        find(By.text(Pattern.compile("(?i)save")), "enregistrer").click();
        until(a, "reponse !== null");
    }

    /**
     * Sauvegarde automatique vers un faux espace en ligne (FakeCloud) : refus du téléphone, premier envoi, envoi appli fermée, fichier disparu.
     * L'appli affiche le site déjà en ligne : on n'essaie ici que le pont, pas les Réglages.
     */
    @Test public void sauvegardeAutomatique() throws Exception {
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative");
        chooseIn(a, "Downloads", "un");
        assertEquals("\"telephone\"", js(a, "reponse"));
        assertEquals("false", js(a, "JSON.parse(LectureNative.backupState()).on"));
        chooseIn(a, "Nuage", "une première sauvegarde, assez longue");
        assertEquals("\"\"", js(a, "reponse"));
        assertEquals("true", js(a, "(({ on, at, waiting, error, where }) => on && at > 0 && !waiting && !error && where.endsWith('.nuage'))(JSON.parse(LectureNative.backupState()))"));
        assertEquals("une première sauvegarde, assez longue", online());
        js(a, "LectureNative.keepBackup('une première sauvegarde, assez longue'); 0");
        assertEquals("rien à renvoyer sans changement", "false", js(a, "JSON.parse(LectureNative.backupState()).waiting"));

        // Un texte plus court : rien ne doit rester de l'ancien. L'envoi part sans l'appli, une minute plus tard.
        js(a, "LectureNative.keepBackup('courte'); 0");
        assertEquals("true", js(a, "JSON.parse(LectureNative.backupState()).waiting"));
        d.pressHome();
        in.runOnMainSync(a::finish);
        for (int i = 0; i < 150 && prefs().getBoolean("waiting", false); i++) Thread.sleep(2000);
        assertEquals("envoyée toute seule", "courte", online());
        assertEquals("", prefs().getString("error", ""));

        // Fichier supprimé en ligne : l'appli le dit et garde le changement en attente.
        android.provider.DocumentsContract.deleteDocument(c.getContentResolver(), Uri.parse(prefs().getString("uri", "")));
        MainActivity b = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(b, "!!document.querySelector('h1') && !!window.LectureNative");
        js(b, "window.reponse = null; window.lectureBackup = (r) => { reponse = r; }; LectureNative.keepBackup('perdue'); LectureNative.backupNow(); 0");
        until(b, "reponse !== null");
        assertEquals("\"introuvable true\"", js(b, "(({ error, waiting }) => `${error} ${waiting}`)(JSON.parse(LectureNative.backupState()))"));
        js(b, "LectureNative.stopBackup(); 0");
        assertEquals("false", js(b, "JSON.parse(LectureNative.backupState()).on"));
        in.runOnMainSync(b::finish);
    }

    /** Ce que la Kobo reçoit pour cette adresse : l'en-tête et le contenu. Une prise directe, car l'appli n'a pas le droit de visiter une adresse en http. */
    private byte[] visit(String url, String path) throws Exception {
        Uri u = Uri.parse(url);
        try (java.net.Socket s = new java.net.Socket(u.getHost(), u.getPort())) {
            s.getOutputStream().write(("GET " + path + " HTTP/1.1\r\nHost: " + u.getHost() + "\r\n\r\n").getBytes("US-ASCII"));
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] part = new byte[4096];
            for (int n; (n = s.getInputStream().read(part)) > 0; ) out.write(part, 0, n);
            return out.toByteArray();
        }
    }
    /** Un epub choisi sur le téléphone, puis téléchargé par le wifi comme le ferait la Kobo. */
    @Test public void envoyerUnEpub() throws Exception {
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative");
        js(a, "window.envoi = null; window.lectureSend = (s) => { envoi = s; }; LectureNative.openSend(); 0");
        Thread.sleep(4000);
        // À la première ouverture, la liste des emplacements se remplit encore : l'appui peut tomber sur le voisin.
        for (int i = 0; i < 3 && !d.hasObject(By.text(FakeCloud.BOOK)); i++) {
            find(By.desc(Pattern.compile("(?i)show roots")), "menu du sélecteur").click();
            find(By.text("Nuage"), "Nuage");
            Thread.sleep(3000);
            find(By.text("Nuage"), "Nuage").click();
            d.wait(Until.hasObject(By.text(FakeCloud.BOOK)), 8000);
        }
        find(By.text(FakeCloud.BOOK), "le livre").click();
        until(a, "!!envoi?.url");
        shot("20-envoi");
        assertEquals("\"L’Épée d’essai.epub, false, false\"", js(a, "[envoi.books[0].name, envoi.books[0].sent, envoi.seen].join(', ')"));
        String url = js(a, "envoi.url").replace("\"", "");
        String page = new String(visit(url, "/"), "UTF-8");
        assertTrue(page, page.contains("href=\"/1/L_Epee_d_essai.epub\"") && page.contains("L’Épée d’essai</a>"));
        until(a, "envoi.seen");
        byte[] got = visit(url, "/1/L_Epee_d_essai.epub"), book = FakeCloud.book();
        assertTrue("le livre arrive entier", java.util.Arrays.equals(book, java.util.Arrays.copyOfRange(got, got.length - book.length, got.length)));
        until(a, "envoi.books[0].sent");
        js(a, "LectureNative.stopSend(); 0");
        in.waitForIdleSync();
        try { visit(url, "/"); throw new AssertionError("la page répond encore"); } catch (java.net.ConnectException attendu) { }
        assertEquals("les copies sont effacées", 0, new File(c.getCacheDir(), "envoi").list().length);
        in.runOnMainSync(a::finish);
    }

    @Test public void prochainRappel() {
        java.time.ZonedDateTime samedi = java.time.ZonedDateTime.parse("2026-12-26T21:00:00+01:00[Europe/Paris]");
        assertEquals("déjà passé : le lendemain", samedi.plusDays(1), Reminder.next(samedi, "21:00", "[0,1,2,3,4,5,6]"));
        assertEquals("plus tard le même jour", samedi.plusMinutes(5), Reminder.next(samedi, "21:05", "[6]"));
        assertEquals("une semaine après", samedi.plusDays(7), Reminder.next(samedi, "21:00", "[6]"));
        assertEquals("lundi", samedi.plusDays(2), Reminder.next(samedi, "21:00", "[1,3]"));
        assertEquals("à la même heure après le passage à l'heure d'été", 21, Reminder.next(java.time.ZonedDateTime.parse("2027-03-27T21:00:00+01:00[Europe/Paris]"), "21:00", "[0]").getHour());
        assertEquals("aucun jour", null, Reminder.next(samedi, "21:00", "[]"));
    }

    /** Autorisation, notification, puis appui dessus. essai.sh vérifie ensuite l'alarme, appli fermée et après redémarrage. */
    @Test public void rappelDeLecture() throws Exception {
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative");
        js(a, "localStorage.setItem('lecture:v1', JSON.stringify({books:[{id:'thrawn',title:'Thrawn',authors:['Timothy Zahn'],status:'encours',pages:500,page:460,updatedAt:Date.now()}]})); location.hash='#/'; window.vieille = true; location.reload(); 0");
        until(a, "!window.vieille && !!document.querySelector('h1') && !!window.lectureResume");
        assertEquals("\"off\"", js(a, "LectureNative.reminderState()"));
        js(a, "LectureNative.setReminder('21:00', '[0,1,2,3,4,5,6]'); LectureNative.enableReminder(true); 0");
        shot("11-rappel-autorisation");
        find(By.text(Pattern.compile("(?i)allow")), "autoriser les notifications").click();
        until(a, "LectureNative.reminderState() === 'on'");
        js(a, "LectureNative.tryReminder(); 0");
        d.pressHome();
        d.openNotification();
        UiObject2 n = find(By.text("Il te reste 40 pages."), "la notification");
        Thread.sleep(1500);
        shot("12-rappel");
        n.click();
        until(a, "location.hash === '#/livre/thrawn'");
        assertEquals("l'appli est devant", c.getPackageName(), d.getCurrentPackageName());
        in.runOnMainSync(a::finish);
    }

    /** Avis datés : montré à l'heure sans l'appli, reporté par un bouton, retiré par l'autre, et la page apprend les deux. */
    @Test public void rappelsDates() throws Exception {
        java.time.ZonedDateTime soir = java.time.ZonedDateTime.parse("2027-03-10T18:30:00+01:00[Europe/Paris]");
        assertEquals("30 jours après, à l'heure d'origine", java.time.ZonedDateTime.parse("2027-04-09T10:00:00+02:00[Europe/Paris]").toInstant().toEpochMilli(),
                Notices.later(java.time.ZonedDateTime.parse("2027-03-10T10:00:00+01:00[Europe/Paris]").toInstant().toEpochMilli(), 30, soir));
        in.getUiAutomation().grantRuntimePermission(c.getPackageName(), android.Manifest.permission.POST_NOTIFICATIONS);
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative");
        assertEquals("true", js(a, "LectureNative.noticesAllowed('pret')"));
        js(a, "LectureNative.takeNoticeActs(); window.avis = (id, t, at) => ({ id, at, title: t + ' est chez Léa', text: 'Pense à le récupérer.', link: 'livre/' + id,"
                + " actions: [{ act: 'rendu', text: 'Rendu' }, { act: 'plus', text: 'Dans 1 mois', days: 30 }] });"
                + " LectureNative.setNotices('pret', JSON.stringify([avis('b1', 'Blacksad', Date.now() + 15000)])); 0");
        d.pressHome();
        d.openNotification();
        find(By.text("Blacksad est chez Léa"), "l'avis à son heure");
        Thread.sleep(1500);
        shot("19-pret");
        find(By.text("Dans 1 mois"), "reporter").click();
        assertTrue("l'avis reporté disparaît", d.wait(Until.gone(By.text("Blacksad est chez Léa")), 10000));
        js(a, "LectureNative.setNotices('sortie', JSON.stringify([{ id: 's', at: 1, title: 'Un nouveau tome', text: 'x', link: '' }])); 0");
        find(By.text("Un nouveau tome"), "l'autre groupe, déjà à sa date");
        js(a, "LectureNative.setNotices('sortie', '[]'); 0");
        assertTrue("un avis retiré par la page disparaît", d.wait(Until.gone(By.text("Un nouveau tome")), 10000));
        js(a, "LectureNative.setNotices('pret', JSON.stringify([avis('h', 'La Horde', 1)])); 0");
        find(By.text("La Horde est chez Léa"), "second avis");
        find(By.text("Rendu"), "rendu").click();
        assertTrue("l'avis rendu disparaît", d.wait(Until.gone(By.text("La Horde est chez Léa")), 10000));
        assertEquals("\"b1 plus true,h rendu false\"", js(a, "JSON.parse(LectureNative.takeNoticeActs()).map((x) => `${x.id} ${x.act} ${x.next > Date.now() + 28 * 864e5}`).join()"));
        assertEquals("\"[]\"", js(a, "LectureNative.takeNoticeActs()"));
        d.pressHome();
        in.runOnMainSync(a::finish);
    }

    private static int tome(String title, String series) { return Announcements.volume(title, new Announcements.Series(java.util.List.of(series), "", 0, 0)); }

    /** Les titres tels que les éditeurs les déclarent, puis le tri entre nouveautés, rééditions et homonymes. */
    @Test public void reconnaitLesNouveauxTomes() {
        assertEquals(114, tome("One Piece - Édition originale - Tome 114", "One Piece"));
        assertEquals(17, tome("Spy x Family - tome 17 - collector", "Spy × Family"));
        assertEquals(17, tome("Les Carnets de l'apothicaire T17", "Les Carnets de l’apothicaire"));
        assertEquals(44, tome("Thorgal - Tome 44 - Yggdrasil", "Thorgal"));
        for (String t : new String[]{"One Piece Vivre Card - Saison 01 - Tome 11", "One Piece - Calendrier 2027", "One Piece 1 à 3"}) assertEquals(t, 0, tome(t, "One Piece"));
        assertEquals(0, tome("Jujutsu Kaisen Modulo T01", "Jujutsu Kaisen"));
        String item = "<div class=\"annonce-item\"><a class=\"visuAccueil\" title=\"%s\"\nhref=\"/x\"></a> Parution <img title=\"Paru\"/> %s <input type=\"hidden\" id=\"a\" name=\"a\" value=\"%s\"/></div>";
        java.util.List<Announcements.Item> news = Announcements.readNews(String.format(item, "Saga T13", "06/01/2027", "Vaughan Brian K.") + String.format(item, "Saga T14", "06/01/2027", "Martin Luc")
                + String.format(item, "Saga T05", "06/01/2027", "Vaughan Brian K.") + String.format(item, "Saga T12", "02/09/2026", "Vaughan Brian K."));
        Announcements.Series s = new Announcements.Series(java.util.List.of("Saga"), "Brian K. Vaughan Fiona Staples", 3, 12);
        assertEquals("ni l'homonyme, ni la réédition, ni l'ancien", java.util.Set.of(13), Announcements.pick(s, news, java.time.LocalDate.of(2026, 12, 27)).keySet());
        assertEquals("page changée", null, Announcements.readNews("<html>Maintenance</html>"));
        java.time.ZonedDateTime soir = java.time.ZonedDateTime.parse("2026-12-27T22:30:00+01:00[Europe/Paris]");
        assertEquals(java.time.Instant.parse("2027-02-03T08:00:00Z").toEpochMilli(), Releases.when(java.time.LocalDate.of(2027, 2, 3), soir));
        assertEquals("pas la nuit", java.time.Instant.parse("2026-12-28T08:00:00Z").toEpochMilli(), Releases.when(null, soir));
    }

    /** Un tome trouvé devient une notification, une seule ; la première recherche d'une série reste muette. Puis les vrais sites de la BnF. */
    @Test public void sortiesDesTomes() throws Exception {
        in.getUiAutomation().grantRuntimePermission(c.getPackageName(), android.Manifest.permission.POST_NOTIFICATIONS);
        String watch = "[{\"key\":\"serie d essai\",\"names\":[\"Série d’essai\"],\"people\":\"\",\"after\":3,\"known\":0}]";
        Releases.watch(c, "[]");
        Releases.watch(c, watch);
        java.time.LocalDate today = java.time.LocalDate.now();
        Announcements.Item out = new Announcements.Item("x", "", today.minusDays(2), null), soon = new Announcements.Item("x", "", today.plusDays(9), null);
        Releases.keep(c, "serie d essai", java.util.Map.of(4, out), true);
        d.openNotification();
        assertTrue("première recherche muette", !d.wait(Until.hasObject(By.textStartsWith("Série d’essai")), 4000));
        Releases.keep(c, "serie d essai", java.util.Map.of(4, out, 5, soon, 6, out), true);
        String kept = Releases.state(c);
        assertTrue(kept, kept.contains("\"volume\":5,\"date\":\"" + today.plusDays(9)));
        int hour = java.time.LocalTime.now().getHour();
        if (hour >= 9 && hour < 21) { find(By.text("Série d’essai, tome 6"), "le tome sorti"); Thread.sleep(1000); shot("20-sortie"); }
        assertTrue("le tome à venir attend son jour", !d.hasObject(By.text("Série d’essai, tome 5")));
        d.pressHome();

        Releases.watch(c, "[{\"key\":\"blue lock\",\"names\":[\"Blue Lock\"],\"people\":\"\",\"after\":1,\"known\":0},{\"key\":\"one piece\",\"names\":[\"One Piece\"],\"people\":\"\",\"after\":100,\"known\":0}]");
        Releases.check(c);
        // Écrit sans faire échouer l'essai : le site peut être en panne.
        try (java.io.FileWriter w = new java.io.FileWriter(new File(c.getExternalFilesDir(null), "bnf.txt"))) { w.write(Releases.state(c)); }
        Releases.watch(c, "[]");
        assertEquals("tout est arrêté", null, c.getSystemService(android.app.job.JobScheduler.class).getPendingJob(Releases.DAILY));
    }

    @Test public void widgetEtAppliRestentAccordes() throws Exception {
        MainActivity a = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        until(a, "!!document.querySelector('h1') && !!window.LectureNative && !!window.lectureResume");
        // Une couverture photographiée pour le second livre : fond rouge, rond jaune.
        js(a, "{ const k = document.createElement('canvas'); k.width = 400; k.height = 600; const x = k.getContext('2d'); x.fillStyle = '#b01818'; x.fillRect(0, 0, 400, 600);"
                + "x.fillStyle = '#ffd040'; x.arc(200, 260, 120, 0, 7); x.fill(); localStorage.setItem('lecture:photo:saga', k.toDataURL('image/jpeg', 0.8)); 0 }");
        js(a, "localStorage.setItem('lecture:v1', JSON.stringify({books:["
                + "{id:'dune',title:'Dune',authors:['Frank Herbert'],status:'encours',pages:120,page:80,cover:'https://covers.openlibrary.org/b/id/2137711-M.jpg',updatedAt:Date.now()-9e6},"
                + "{id:'saga',title:'Saga',series:'Saga',volume:2,status:'encours',unit:'pct',pct:40,kind:'comic',cover:'photo:saga',updatedAt:Date.now()-9e7}]})); location.hash='#/'; location.reload()");
        until(a, "!!document.querySelector('.hero')");
        Thread.sleep(5000); // le temps de lire la couleur de la couverture
        js(a, "location.hash='#/reglages'");
        until(a, "document.querySelector('h1').textContent === 'Réglages' && !!document.querySelector('[data-act=pin-widget]')");
        shot("1-reglages");
        // Le site reconnaît la série quand le catalogue répond : « Dune » devient alors « Dune, tome 1 ».
        assertTrue(Shelf.current(c).title, Shelf.current(c).title.matches("Dune(, tome 1)?"));
        assertNotEquals("la page publie la couleur du livre", c.getColor(R.color.card), Shelf.current(c).deep);
        android.graphics.Bitmap photo = Covers.cached(c, "photo:saga");
        assertNotNull("la photo est donnée au widget", photo);
        int red = photo.getPixel(10, 10);
        assertTrue("la photo garde ses couleurs", android.graphics.Color.red(red) > 150 && android.graphics.Color.green(red) < 60);
        js(a, "document.querySelector('[data-act=pin-widget]').click()");
        find(By.text(Pattern.compile("(?i)add( automatically| to home screen)?")), "ajout du widget").click();
        Thread.sleep(3000);
        d.pressHome();
        find(By.text("80 sur 120"), "progression sur le widget");
        find(By.text("67\u00a0%"), "pourcentage à côté des pages");
        Thread.sleep(3000);
        shot("2-widget");
        find(By.text("+10"), "+10").click();
        find(By.text("90 sur 120"), "avancée de 10 pages");
        find(By.text("Page…"), "Page…").click();
        UiObject2 field = find(By.res(c.getPackageName(), "value"), "champ de page");
        shot("3-page");
        field.setText("101");
        Thread.sleep(2000); // l'arrivée du clavier déplace la fenêtre : un appui trop tôt tombe à côté et la ferme
        find(By.text("Enregistrer"), "Enregistrer").click();
        for (int i = 0; i < 20 && Shelf.current(c).value != 101; i++) Thread.sleep(250);
        assertEquals("la page entrée est enregistrée", 101, Shelf.current(c).value);
        find(By.text("101 sur 120"), "page entrée");
        find(By.text("84\u00a0%"), "pourcentage mis à jour");

        // La flèche passe au second livre, suivi en pourcentage.
        find(By.desc("Livre suivant"), "flèche").click();
        find(By.text("40\u00a0%"), "second livre");
        find(By.text("+5\u00a0%"), "+5 %").click();
        find(By.text("45\u00a0%"), "avancée de 5 %");
        shot("4-second-livre");
        find(By.desc("Livre suivant"), "flèche").click();
        find(By.text("101 sur 120"), "retour au premier livre");

        // Une séance : le temps remplace la page, la pause l'arrête, la fin demande la page.
        shot("2b-widget-lire");
        find(By.desc("Lancer le minuteur de lecture"), "Lire").click();
        find(By.text(Pattern.compile("00:0[2-9]")), "le temps défile");
        find(By.text("p.\u00a0101"), "la page reste visible");
        shot("14-minuteur");
        find(By.text("Pause"), "Pause").click();
        find(By.text("Reprendre"), "Reprendre");
        int stopped = Timer.get(c).seconds();
        Thread.sleep(3000);
        assertEquals("la pause arrête le temps", stopped, Timer.get(c).seconds());
        find(By.text(Timer.clock(stopped)), "le temps figé");
        shot("15-pause");
        find(By.text("Reprendre"), "Reprendre").click();
        find(By.text("Pause"), "Pause");
        // On recule le départ de 24 minutes plutôt que d'attendre.
        android.content.SharedPreferences kept = c.getSharedPreferences("timer", Context.MODE_PRIVATE);
        kept.edit().putString("now", new org.json.JSONObject(kept.getString("now", "")).put("before", 24 * 60000).toString()).commit();
        in.runOnMainSync(() -> BookWidget.refresh(c));
        find(By.text(Pattern.compile("24:\\d\\d")), "24 minutes");
        shot("16-minuteur-long");
        find(By.text("Terminer"), "Terminer").click();
        find(By.text("Tu as lu 24 minutes."), "fin de séance");
        shot("17-fin-de-seance");
        find(By.res(c.getPackageName(), "value"), "champ de page").setText("105");
        Thread.sleep(2000);
        find(By.text("Enregistrer"), "Enregistrer").click();
        find(By.text("Séance enregistrée"), "résultat");
        find(By.text("Il te reste environ 1\u00a0h\u00a030 de lecture."), "temps restant");
        shot("18-vitesse");
        org.json.JSONObject done = new org.json.JSONArray(kept.getString("done", "[]")).getJSONObject(0);
        assertEquals("la séance attend l'appli", "dune 101 105 24", done.getString("id") + " " + done.getInt("from") + " " + done.getInt("to") + " " + done.getInt("sec") / 60);
        find(By.text("Fermer"), "Fermer").click();
        find(By.text("105 sur 120"), "page de fin de séance");
        Shelf.set(c, "dune", 101); // la suite repart de la même page
        in.runOnMainSync(() -> BookWidget.refresh(c));
        find(By.text("101 sur 120"), "retour à 101");

        // Dernière page : le widget mène à la note.
        find(By.text("+10"), "+10").click();
        find(By.text("111 sur 120"), "111").getParent();
        find(By.text("+10"), "+10").click();
        find(By.text("J’ai fini"), "J’ai fini");
        shot("5-fini");
        find(By.text("J’ai fini"), "J’ai fini").click();
        until(a, "!!document.querySelector('dialog[open] #fin-stars')");
        Thread.sleep(1500);
        shot("6-note");
        assertEquals("\"lu\"", js(a, "JSON.parse(localStorage['lecture:v1']).books.find(b=>b.id==='dune').status"));
        assertEquals("120", js(a, "JSON.parse(localStorage['lecture:v1']).books.find(b=>b.id==='dune').page"));
        assertEquals("45", js(a, "JSON.parse(localStorage['lecture:v1']).books.find(b=>b.id==='saga').pct"));
        assertEquals("Saga, tome 2", Shelf.current(c).title);
        d.pressBack(); // ferme le panneau, pas l'appli
        until(a, "!document.querySelector('dialog[open]')");
        shot("7-accueil");

        // Le pont n'est jamais offert à un autre site.
        js(a, "location.href='https://example.com/'");
        Thread.sleep(3000);
        String[] url = new String[1];
        in.runOnMainSync(() -> url[0] = a.web.getUrl());
        assertEquals(MainActivity.HOME.getHost(), Uri.parse(url[0]).getHost());
    }
}
