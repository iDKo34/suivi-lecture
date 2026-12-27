package io.github.idko34.lecture;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** L'envoi de la sauvegarde, lancé par Android quand le téléphone a du réseau. Un échec est retenté de plus en plus tard. */
public class BackupJob extends JobService {
    @Override public boolean onStartJob(JobParameters p) {
        new Thread(() -> jobFinished(p, Backup.send(this))).start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return true; }
}
