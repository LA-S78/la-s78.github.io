package app.las78.widgets;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.widget.Toast;

/**
 * The app's front door: the site, full screen, shown by the phone's browser (SiteLink), so the
 * sign-in, alerts and saved settings are the browser's own. This screen stays empty underneath
 * and closes when the person goes back out of the site.
 */
public class SiteActivity extends Activity {
  private static final String OPENED = "opened";
  private static final int PATIENCE = 4000;

  private boolean opened, bound;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final Runnable tired =
      new Runnable() {
        @Override
        public void run() {
          openPlainly();
        }
      };
  private String browser;
  private final ServiceConnection connection =
      new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
          if (opened || isFinishing()) return;
          SiteLink link = new SiteLink(SiteActivity.this, service);
          if (!link.open()) {
            openPlainly();
            return;
          }
          if (start(link.page(address(), browser, color()))) link.validate();
          else openPlainly();
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {}
      };

  /** Opens a page of the site in the app, in place of any page open there. */
  static Intent at(Context context, String page) {
    return new Intent(context, SiteActivity.class)
        .setData(Uri.parse(Settings.page(page)))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
  }

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    if (saved != null && saved.getBoolean(OPENED)) {
      finish(); // back out of the site, and Android had closed this screen meanwhile
      return;
    }
    int color = color();
    getWindow().getDecorView().setBackgroundColor(color);
    getWindow().setStatusBarColor(color);
    getWindow().setNavigationBarColor(color);
    browser = browser();
    bound =
        browser != null
            && bindService(
                new Intent(SiteLink.SERVICE).setPackage(browser), connection, BIND_AUTO_CREATE);
    if (bound) main.postDelayed(tired, PATIENCE);
    else openPlainly();
  }

  @Override
  protected void onRestart() {
    super.onRestart();
    if (opened) finish(); // back out of the site
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    super.onSaveInstanceState(out);
    out.putBoolean(OPENED, opened);
  }

  @Override
  protected void onDestroy() {
    main.removeCallbacks(tired);
    if (bound) unbindService(connection);
    super.onDestroy();
  }

  private int color() {
    return new Settings(this).theme(Widgets.day(System.currentTimeMillis())).dark;
  }

  /** The page asked for, if it is the site's (any app may start this one), else the front page. */
  private Uri address() {
    Uri at = getIntent().getData();
    if (at != null && "las78page".equals(at.getScheme())) { // res/xml/shortcuts.xml
      String part = at.getFragment();
      at =
          Uri.parse(
              Settings.page(at.getSchemeSpecificPart()) + (part == null ? "" : "#" + part));
    }
    if (at == null || !"https".equals(at.getScheme()) || !"la-s78.app".equals(at.getAuthority()))
      at = Uri.parse(Settings.page(""));
    return at.buildUpon() // js/main.js
        .appendQueryParameter("app", "android")
        .appendQueryParameter("links", "1") // this version has ThemeActivity
        .build();
  }

  /**
   * The person's own browser if it can show a site full screen, else one that can, or null.
   * Always their default first (owner, 2026-12-28), so the app looks like the site as they know
   * it, with the same sign-in and theme.
   */
  private String browser() {
    PackageManager all = getPackageManager();
    ResolveInfo own =
        all.resolveActivity(
            new Intent(Intent.ACTION_VIEW, Uri.parse("https://la-s78.app"))
                .addCategory(Intent.CATEGORY_BROWSABLE),
            PackageManager.MATCH_DEFAULT_ONLY);
    String found = null;
    for (ResolveInfo r :
        all.queryIntentServices(
            new Intent(SiteLink.SERVICE), PackageManager.GET_RESOLVED_FILTER)) {
      if (r.filter == null || !r.filter.hasCategory(SiteLink.FULL_SCREEN)) continue;
      String name = r.serviceInfo.packageName;
      if (own != null && name.equals(own.activityInfo.packageName)) return name;
      if (found == null) found = name;
    }
    return found;
  }

  private boolean start(Intent page) {
    try {
      startActivity(page);
    } catch (ActivityNotFoundException e) {
      return false;
    }
    opened = true;
    main.removeCallbacks(tired);
    return true;
  }

  /** No browser here can show it inside the app: the page in whatever browser there is. */
  private void openPlainly() {
    if (opened || isFinishing()) return;
    if (!start(new Intent(Intent.ACTION_VIEW, address())))
      Toast.makeText(this, "No browser was found to open the site with.", Toast.LENGTH_LONG).show();
    finish();
  }
}
