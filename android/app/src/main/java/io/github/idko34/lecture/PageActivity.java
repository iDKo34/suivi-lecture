package io.github.idko34.lecture;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.graphics.drawable.Drawable;
import android.os.Bundle;
import android.widget.EditText;
import android.widget.TextView;

/** Petite fenêtre ouverte par « Page… » sur le widget. */
public class PageActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        String id = getIntent().getData().getSchemeSpecificPart().substring("page/".length());
        Shelf.Book b = Shelf.find(this, id);
        if (b == null) { finish(); return; }
        setContentView(R.layout.page);
        Drawable card = getDrawable(R.drawable.card).mutate();
        card.setTint(b.deep);
        getWindow().setBackgroundDrawable(card);
        TextView ok = findViewById(R.id.save);
        ok.setBackgroundTintList(ColorStateList.valueOf(b.light));
        ok.setTextColor(b.on);
        ((TextView) findViewById(R.id.title)).setText(b.title);
        ((TextView) findViewById(R.id.hint)).setText(b.pct ? "Pourcentage lu" : b.total > 0 ? "Page atteinte, sur " + b.total : "Page atteinte");
        EditText value = findViewById(R.id.value);
        value.setBackgroundTintList(ColorStateList.valueOf(b.light));
        if (b.value > 0) value.setText(String.valueOf(b.value));
        value.requestFocus();
        Runnable save = () -> {
            String s = value.getText().toString();
            if (s.isEmpty()) return;
            int v = Integer.parseInt(s);
            if (b.total > 0 && v > b.total) { value.setError(b.pct ? "100 au maximum" : "Ce livre a " + b.total + " pages"); return; }
            Shelf.set(this, id, v);
            BookWidget.refresh(this);
            finish();
        };
        value.setOnEditorActionListener((v, a, e) -> { save.run(); return true; });
        ok.setOnClickListener(v -> save.run());
        findViewById(R.id.cancel).setOnClickListener(v -> finish());
    }
}
