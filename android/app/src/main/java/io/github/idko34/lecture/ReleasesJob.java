package io.github.idko34.lecture;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** La recherche de nouveaux tomes, lancée par Android quand le téléphone a du réseau. */
public class ReleasesJob extends JobService {
    private Thread work;

    @Override public boolean onStartJob(JobParameters p) {
        work = new Thread(() -> { Releases.check(this); jobFinished(p, false); });
        work.start();
        return true;
    }
    /** Interrompue : les séries déjà vues sont gardées, les autres attendent le prochain passage. */
    @Override public boolean onStopJob(JobParameters p) { work.interrupt(); return false; }
}
