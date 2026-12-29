package app.las78.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** What the widgets share: when they are drawn and fetched. */
public abstract class BaseWidget extends AppWidgetProvider {
  @Override
  public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
    Widgets.drawAll(context);
    RefreshJob.keepRunning(context);
    // A new kind of widget has nothing to show yet
    if (System.currentTimeMillis() - Store.fetchedAt(context) > RefreshJob.PERIOD
        || missing(context, Widgets.OFFICERS, Store.OFFICERS)
        || missing(context, Widgets.TERRITORY, Store.MAP)
        || missing(context, Widgets.STANDINGS, Store.STATS)) RefreshJob.soon(context);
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

  private static boolean missing(Context context, int kind, String name) {
    return Widgets.has(context, kind)
        && System.currentTimeMillis() - Store.moreAt(context, name) > 6 * RefreshJob.PERIOD;
  }
}
