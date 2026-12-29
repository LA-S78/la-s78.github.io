package app.las78.widgets;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.util.Log;

/** Fetches what the widgets show about every half hour while a widget is on the Home screen. */
public class RefreshJob extends JobService {
  private static final int EVERY = 1, NOW = 2;
  static final long PERIOD = 30 * 60000L;

  private static JobInfo.Builder job(Context context, int id) {
    return new JobInfo.Builder(id, new ComponentName(context, RefreshJob.class))
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
  }

  static void keepRunning(Context context) {
    JobScheduler jobs = context.getSystemService(JobScheduler.class);
    if (jobs.getPendingJob(EVERY) == null)
      jobs.schedule(job(context, EVERY).setPeriodic(PERIOD).setPersisted(true).build());
  }

  static void soon(Context context) {
    context.getSystemService(JobScheduler.class).schedule(job(context, NOW).build());
  }

  static void stop(Context context) {
    context.getSystemService(JobScheduler.class).cancel(EVERY);
  }

  @Override
  public boolean onStartJob(final JobParameters params) {
    new Thread("calendar") {
      @Override
      public void run() {
        boolean failed = false;
        try {
          failed = !Store.fetch(RefreshJob.this, false);
        } catch (Exception e) {
          Log.w("LA-S78", "Calendar not fetched: " + e.getMessage());
          failed = true;
        }
        Widgets.drawAll(RefreshJob.this);
        // The half-hourly one comes round again by itself; the other tries again, ever later
        jobFinished(params, failed && params.getJobId() == NOW);
      }
    }.start();
    return true;
  }

  @Override
  public boolean onStopJob(JobParameters params) {
    return params.getJobId() == NOW;
  }
}
