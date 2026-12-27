package io.github.idko34.lecture;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.res.ColorStateList;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.TextView;

import java.util.Locale;

/** Fin de séance, ouverte par « Terminer » sur le widget : la page atteinte, puis la vitesse. */
public class SessionActivity extends Activity {
    private static final int LONG = 3 * 3600; // au-delà, le minuteur a sans doute été oublié : la durée se corrige

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Timer.pause(this); // fermer la fenêtre laisse la séance en pause
        BookWidget.refresh(this);
        Timer t = Timer.get(this);
        Shelf.Book b = t == null ? null : Shelf.find(this, t.id);
        if (b == null) { finish(); return; }
        Drawable card = getDrawable(R.drawable.card).mutate();
        card.setTint(b.deep);
        getWindow().setBackgroundDrawable(card);
        setContentView(R.layout.session_end);
        main(R.id.save, b);
        int spent = t.seconds();
        boolean tooLong = spent >= LONG;
        ((TextView) findViewById(R.id.title)).setText(b.title);
        ((TextView) findViewById(R.id.spent)).setText("Tu as lu " + Timer.duration(spent) + "." + (tooLong ? " Minuteur oublié ? Corrige la durée." : ""));
        EditText minutes = field(R.id.minutes, b), value = field(R.id.value, b);
        findViewById(R.id.fix).setVisibility(tooLong ? View.VISIBLE : View.GONE);
        minutes.setText(String.valueOf(Math.round(spent / 60f)));
        ((TextView) findViewById(R.id.hint)).setText(b.hint());
        if (b.value > 0) value.setText(String.valueOf(b.value));
        value.requestFocus();
        Runnable save = () -> {
            String s = value.getText().toString(), m = minutes.getText().toString();
            if (s.isEmpty()) { value.setError(b.pct ? "Entre un pourcentage" : "Entre une page"); return; }
            int v = Integer.parseInt(s);
            if (b.total > 0 && v > b.total) { value.setError(b.tooFar()); return; }
            int seconds = spent;
            if (tooLong) {
                if (m.isEmpty() || Integer.parseInt(m) > 1440) { minutes.setError("Entre une durée de 0 à 1440 minutes"); return; }
                seconds = Integer.parseInt(m) * 60;
            }
            int read = t.unit.equals(b.unit()) ? Math.max(0, v - t.from) : 0;
            Shelf.set(this, b.id, v);
            Timer.end(this, seconds, v);
            if (seconds >= Timer.SHORT && read > 0) Shelf.addTime(this, b.id, seconds, read);
            BookWidget.refresh(this);
            if (seconds < Timer.SHORT) finish(); else result(Shelf.find(this, b.id), seconds, read);
        };
        value.setOnEditorActionListener((v, a, e) -> { save.run(); return true; });
        findViewById(R.id.save).setOnClickListener(v -> save.run());
        findViewById(R.id.resume).setOnClickListener(v -> { Timer.resume(this); BookWidget.refresh(this); finish(); });
    }

    private EditText field(int id, Shelf.Book b) {
        EditText e = findViewById(id);
        e.setBackgroundTintList(ColorStateList.valueOf(b.light));
        return e;
    }
    private void main(int id, Shelf.Book b) {
        TextView v = findViewById(id);
        v.setBackgroundTintList(ColorStateList.valueOf(b.light));
        v.setTextColor(b.on);
    }

    private void result(Shelf.Book b, int seconds, int read) {
        if (b == null) { finish(); return; }
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        setContentView(R.layout.session_result);
        boolean rated = read > 0 && seconds >= Timer.SURE;
        ((TextView) findViewById(R.id.first)).setText(read > 0 ? read + (b.pct ? "\u00a0%" : "") : Timer.duration(seconds));
        ((TextView) findViewById(R.id.first_label)).setText(read == 0 ? "de lecture" : b.pct ? "en plus" : read > 1 ? "pages lues" : "page lue");
        findViewById(R.id.speed).setVisibility(rated ? View.VISIBLE : View.GONE);
        if (rated) {
            double rate = read * 3600.0 / seconds;
            ((TextView) findViewById(R.id.second)).setText(rate < 10 ? String.format(Locale.FRANCE, "%.1f", rate) : String.valueOf(Math.round(rate)));
            ((TextView) findViewById(R.id.second_label)).setText(b.pct ? "% par heure" : "pages par heure");
        }
        TextView left = findViewById(R.id.left);
        String text = b.done() ? "Tu es à la dernière page." : b.remaining() > 0 ? "Il te reste environ " + Timer.about(b.remaining()) + " de lecture."
                : b.seconds < Timer.SURE ? "Ta vitesse se calcule à partir de 5 minutes de lecture." : "";
        left.setText(text);
        left.setVisibility(text.isEmpty() ? View.GONE : View.VISIBLE);
        TextView close = findViewById(R.id.close);
        if (b.done()) { main(R.id.close, b); close.setText(R.string.finish); }
        close.setOnClickListener(v -> {
            if (b.done()) try { BookWidget.open(this, "fini/" + b.id).send(); } catch (PendingIntent.CanceledException ignored) { }
            finish();
        });
    }
}
