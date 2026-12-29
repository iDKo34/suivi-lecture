package io.github.idko34.lecture;

import android.database.Cursor;
import android.database.MatrixCursor;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract.Document;
import android.provider.DocumentsContract.Root;
import android.provider.DocumentsProvider;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/** Un espace en ligne d'essai, « Nuage » : un seul dossier, dans les fichiers de l'appli de test. */
public class FakeCloud extends DocumentsProvider {
    private static final String[] ROOT = {Root.COLUMN_ROOT_ID, Root.COLUMN_DOCUMENT_ID, Root.COLUMN_TITLE, Root.COLUMN_FLAGS, Root.COLUMN_ICON};
    private static final String[] DOC = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_FLAGS, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED};

    private File file(String id) { return "racine".equals(id) ? getContext().getFilesDir() : new File(getContext().getFilesDir(), id); }
    private void add(MatrixCursor c, String id) {
        boolean top = "racine".equals(id);
        c.newRow().add(Document.COLUMN_DOCUMENT_ID, id).add(Document.COLUMN_DISPLAY_NAME, id)
                .add(Document.COLUMN_MIME_TYPE, top ? Document.MIME_TYPE_DIR : "application/json")
                .add(Document.COLUMN_FLAGS, top ? Document.FLAG_DIR_SUPPORTS_CREATE : Document.FLAG_SUPPORTS_WRITE | Document.FLAG_SUPPORTS_DELETE)
                .add(Document.COLUMN_SIZE, file(id).length()).add(Document.COLUMN_LAST_MODIFIED, file(id).lastModified());
    }

    /** Un livre à envoyer à la Kobo : l'en-tête d'un vrai epub, puis de quoi remplir. */
    static final String BOOK = "L’Épée d’essai.epub";
    static byte[] book() {
        byte[] b = new byte[300000];
        for (int i = 0; i < b.length; i++) b[i] = (byte) (i * 31);
        byte[] top = "PK\3\4..........................mimetypeapplication/epub+zip".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);
        System.arraycopy(top, 0, b, 0, top.length);
        return b;
    }
    @Override public boolean onCreate() {
        try (java.io.FileOutputStream out = new java.io.FileOutputStream(file(BOOK))) { out.write(book()); } catch (IOException e) { return false; }
        return true;
    }
    @Override public Cursor queryRoots(String[] p) {
        MatrixCursor c = new MatrixCursor(p == null ? ROOT : p);
        c.newRow().add(Root.COLUMN_ROOT_ID, "nuage").add(Root.COLUMN_DOCUMENT_ID, "racine").add(Root.COLUMN_TITLE, "Nuage")
                .add(Root.COLUMN_FLAGS, Root.FLAG_SUPPORTS_CREATE).add(Root.COLUMN_ICON, android.R.drawable.ic_menu_upload);
        return c;
    }
    @Override public Cursor queryDocument(String id, String[] p) throws FileNotFoundException {
        if (!file(id).exists()) throw new FileNotFoundException(id);
        MatrixCursor c = new MatrixCursor(p == null ? DOC : p);
        add(c, id);
        return c;
    }
    @Override public Cursor queryChildDocuments(String id, String[] p, String sort) {
        MatrixCursor c = new MatrixCursor(p == null ? DOC : p);
        String[] names = file(id).list();
        if (names != null) for (String n : names) if (n.endsWith(".json") || n.endsWith(".epub")) add(c, n);
        return c;
    }
    @Override public String createDocument(String parent, String type, String name) throws FileNotFoundException {
        try { file(name).createNewFile(); } catch (IOException e) { throw new FileNotFoundException(name); }
        return name;
    }
    @Override public void deleteDocument(String id) { file(id).delete(); }
    @Override public ParcelFileDescriptor openDocument(String id, String mode, CancellationSignal s) throws FileNotFoundException {
        if (!file(id).exists()) throw new FileNotFoundException(id);
        return ParcelFileDescriptor.open(file(id), ParcelFileDescriptor.parseMode(mode));
    }
}
