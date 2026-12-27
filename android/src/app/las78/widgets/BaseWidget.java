package app.las78.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** What the three widgets share: when they are drawn and fetched. */
public abstract class BaseWidget extends AppWidgetProvider {
  @Override
  public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
    Widgets.drawAll(context);
    RefreshJob.keepRunning(context);
    if (System.currentTimeMillis() - Store.fetchedAt(context) > RefreshJob.PERIOD)
      RefreshJob.soon(context);
  }

  @Override
  public void onAppWidgetOptionsChanged(
      Context context, AppWidgetManager manager, int id, Bundle options) {
    Widgets.drawAll(context); // resized
  }

  @Override
  public void onDisabled(Context context) {
    if (!Widgets.any(context)) RefreshJob.stop(context);
  }
}
