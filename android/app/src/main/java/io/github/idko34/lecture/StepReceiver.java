package io.github.idko34.lecture;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class StepReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String[] p = i.getData().getSchemeSpecificPart().split("/", 3);
        switch (p[0]) {
            case "start": Timer.start(c, p[2]); break;
            case "pause": Timer.pause(c); break;
            case "resume": Timer.resume(c); break;
            default:
                int delta = Integer.parseInt(p[1]);
                if (delta == 0) Shelf.showNext(c); else Shelf.add(c, p[2], delta);
        }
        BookWidget.refresh(c);
    }
}
