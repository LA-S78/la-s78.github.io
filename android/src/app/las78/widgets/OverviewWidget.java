package app.las78.widgets;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** The other widgets in one, with a tab for each. Drawn in Widgets. */
public class OverviewWidget extends BaseWidget {
  /** A tab was tapped: which, on which widget. */
  static final String TAB = "app.las78.widgets.TAB";

  @Override
  public void onReceive(Context context, Intent intent) {
    if (!TAB.equals(intent.getAction())) {
      super.onReceive(context, intent);
      return;
    }
    int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
    new Settings(context).prefs.edit().putInt("tab_" + id, intent.getIntExtra(TAB, 0)).apply();
    Widgets.drawOne(context, id);
  }

  static int tab(Context context, int id) {
    return new Settings(context).prefs.getInt("tab_" + id, 0);
  }

  @Override
  public void onDeleted(Context context, int[] ids) {
    SharedPreferences.Editor edit = new Settings(context).prefs.edit();
    for (int id : ids) edit.remove("tab_" + id);
    edit.apply();
  }
}
