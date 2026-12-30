package app.las78.widgets;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Something shown starts or ends now, or the phone's clock or language changed: draw again. */
public class ClockReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    Widgets.drawAll(context);
    // The rewards just opened or closed: what the officers' widget says is the last period's
    long until = Widgets.has(context, Widgets.OFFICERS) ? Officers.until(context) : 0;
    if (until > 0 && until <= System.currentTimeMillis()) RefreshJob.soon(context);
  }
}
