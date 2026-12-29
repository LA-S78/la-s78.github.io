package app.las78.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

/** A widget with parts to tap that change what it shows: each one on the Home screen keeps its own. */
public abstract class TabbedWidget extends BaseWidget {
  static final String TAB = "tab", SORT = "sort", CHART = "chart";
  private static final String[] KEPT = {TAB, SORT, CHART};
  private static final String SET = "app.las78.widgets.SET";

  @Override
  public void onReceive(Context context, Intent intent) {
    if (!SET.equals(intent.getAction())) {
      super.onReceive(context, intent);
      return;
    }
    int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
    for (String what : KEPT)
      if (intent.hasExtra(what))
        new Settings(context).prefs.edit().putInt(what + "_" + id, intent.getIntExtra(what, 0))
            .apply();
    Widgets.drawOne(context, id);
  }

  static int get(Context context, String what, int id) {
    return id == 0 ? 0 : new Settings(context).prefs.getInt(what + "_" + id, 0);
  }

  /** A tap that sets `what` to `value` on this one widget. */
  static PendingIntent tap(Context context, Class<?> widget, int id, String what, int value) {
    Intent tap =
        new Intent(context, widget)
            .setAction(SET)
            .setData(Uri.fromParts(what, id + "/" + value, null)) // one of its own for each
            .addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
            .putExtra(what, value);
    return PendingIntent.getBroadcast(
        context, 0, tap, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }

  @Override
  public void onDeleted(Context context, int[] ids) {
    SharedPreferences.Editor edit = new Settings(context).prefs.edit();
    for (int id : ids) for (String what : KEPT) edit.remove(what + "_" + id);
    edit.apply();
  }
}
