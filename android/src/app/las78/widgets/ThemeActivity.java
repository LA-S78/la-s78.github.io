package app.las78.widgets;

import android.app.Activity;
import android.content.Context;
import android.net.Uri;
import android.os.Bundle;

/**
 * Takes the site's theme from a link, las78widgets://theme?is=…, and is gone before it shows (the
 * site's js/android-app.js says when). Any page or app can open one, so it takes only a theme, as
 * SiteLink does.
 */
public class ThemeActivity extends Activity {
  /** More than the longest theme there is. */
  private static final int MOST = 1000;

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    Uri at = getIntent().getData();
    String theme = at != null && at.isHierarchical() ? at.getQueryParameter("is") : null;
    final Context context = getApplicationContext();
    if (saved == null
        && theme != null
        && theme.length() < MOST
        && new Settings(context).keepSiteTheme(theme))
      new Thread() { // so that the page is back at once
        @Override
        public void run() {
          Widgets.drawAll(context);
        }
      }.start();
    finish();
  }
}
