package app.las78.widgets;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/** The widgets' own screen: how they look now, the theme and the alliance. */
public class SettingsActivity extends Activity {
  private Settings settings;
  private Theme theme;
  private LinearLayout page;
  private ScrollView scroll;
  private String status = "";
  private boolean loading, again;
  private String newer = ""; // a version newer than this one
  private final int[] tabs = new int[Widgets.CLASSES.length]; // of those pictured here
  private String code; // from a sign-in just made
  private final Handler main = new Handler(Looper.getMainLooper());

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    // Opened from a widget (held, then its settings): keeps the widget
    int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
    if (id != 0)
      setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
    settings = new Settings(this);
    scroll = new ScrollView(this);
    scroll.setFitsSystemWindows(true); // clear of the phone's own bars
    page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setPadding(dp(18), dp(18), dp(18), dp(28));
    page.setFocusableInTouchMode(true); // so the keyboard doesn't open by itself
    scroll.addView(page);
    setContentView(scroll);
  }

  @Override
  protected void onResume() {
    super.onResume();
    code = takeCode();
    if (code != null) status = "Signing in…";
    build();
    refresh();
  }

  private int dp(float n) {
    return Math.round(n * getResources().getDisplayMetrics().density);
  }

  private void build() {
    long now = System.currentTimeMillis();
    theme = settings.theme(Widgets.day(now));
    scroll.setBackgroundColor(theme.dark);
    getWindow().setStatusBarColor(theme.dark);
    getWindow().setNavigationBarColor(theme.dark);
    page.removeAllViews();
    CalendarData data = Store.load(this);

    TextView title = words("Widgets", 24, theme.heading);
    title.setTypeface(Typeface.create("serif", Typeface.BOLD));
    page.addView(title);
    page.addView(
        button(
            "Open the site",
            false,
            new View.OnClickListener() {
              @Override
              public void onClick(View v) {
                startActivity(SiteActivity.at(SettingsActivity.this, ""));
              }
            }));
    if (!newer.isEmpty())
      page.addView(
          words("New version available: " + newer + ". You have " + version() + ".", 15,
              theme.accent));
    page.addView(words("Tap Add to put a widget on your Home screen.", 14, theme.muted));

    int full = Math.min(364, getResources().getConfiguration().screenWidthDp - 36);
    widget(Widgets.OVERVIEW, data, now, full, 270);
    widget(Widgets.TODAY, data, now, full, 168);
    widget(Widgets.DUEL, data, now, full, 168);
    widget(Widgets.KW, data, now, 168, 168);
    widget(Widgets.TERRITORY, data, now, full, 380);
    widget(Widgets.STANDINGS, data, now, full, 270);
    widget(Widgets.OFFICERS, data, now, full, 270);

    theme(now);
    alliance();
    page.addView(words(status, 13, theme.muted));
    page.addView(
        words(
            "The widgets only read the site and collect nothing. Fan-made: not an"
                + " official 37Games app. Version "
                + version() + ".",
            13, theme.muted));
  }

  private void theme(long now) {
    heading("Theme");
    LinearLayout row = new LinearLayout(this);
    page.addView(row);
    boolean follow = settings.follow();
    half(row, true, follow("Same as the site", follow, true));
    half(row, false, follow("Choose here", !follow, false));
    if (follow) {
      page.addView(
          words(
              settings.heardSite()
                  ? "Your widgets change when you change the site's theme."
                  : "Open the site from this app once, and your widgets take its theme.",
              14, theme.muted));
      return;
    }
    choices(Settings.EVERYDAY, settings.everyday(), "theme");
    Switch season = new Switch(this);
    season.setText("Seasonal themes, as on the site");
    season.setTextColor(theme.text);
    season.setTextSize(15);
    season.setMinHeight(dp(48));
    season.setThumbTintList(ColorStateList.valueOf(theme.accent));
    season.setChecked(settings.seasonal());
    season.setOnCheckedChangeListener(
        new CompoundButton.OnCheckedChangeListener() {
          @Override
          public void onCheckedChanged(CompoundButton b, boolean on) {
            change(settings.prefs.edit().putBoolean("seasonal", on));
          }
        });
    page.addView(season);
    String[] running = Seasons.themes(Widgets.day(now));
    if (settings.seasonal() && running.length > 0) {
      page.addView(words("This season's (used until it ends):", 14, theme.muted));
      choices(running, theme.id, "season_theme");
    }
  }

  private Button follow(String name, boolean chosen, final boolean follow) {
    return button(
        name,
        chosen,
        new View.OnClickListener() {
          @Override
          public void onClick(View v) {
            change(settings.prefs.edit().putBoolean("follow", follow));
          }
        });
  }

  /** A button filling half of its row. */
  private void half(LinearLayout row, boolean left, Button b) {
    LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(48), 1);
    half.topMargin = dp(8);
    if (left) half.rightMargin = dp(8);
    row.addView(b, half);
  }

  private void alliance() {
    heading("Your alliance");
    final SignIn me = new SignIn(this);
    if (me.key().isEmpty()) {
      page.addView(
          words(
              me.note().isEmpty()
                  ? "Sign in with Discord to add your alliance's own events, and for R4s and R5s"
                      + " the officers' widget. It opens the site, and the widgets can only"
                      + " read."
                  : me.note(),
              14, theme.muted));
      page.addView(
          button(
              "Sign in with Discord",
              false,
              new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                  startActivity(
                      new Intent(SettingsActivity.this, SiteActivity.class).setData(me.begin()));
                }
              }));
      return;
    }
    page.addView(
        words(
            me.note().isEmpty()
                ? "Signed in. Your widgets show [" + me.alliance() + "]'s events too."
                : me.note(),
            14, theme.muted));
    page.addView(
        button(
            "Sign out",
            false,
            new View.OnClickListener() {
              @Override
              public void onClick(View v) {
                final String key = me.forget();
                Store.clear(SettingsActivity.this);
                status = "";
                redraw();
                new Thread("sign-out") {
                  @Override
                  public void run() {
                    try {
                      SignIn.cancel(key);
                    } catch (Exception e) {
                      Log.w("LA-S78", "Key not cancelled: " + e.getMessage());
                    }
                  }
                }.start();
                refresh();
              }
            }));
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent); // onResume reads it
  }

  /** Back from the site's sign-in page: its code, once. */
  private String takeCode() {
    Uri at = getIntent() == null ? null : getIntent().getData();
    if (at == null || !"las78widgets".equals(at.getScheme())) return null;
    setIntent(new Intent());
    return at.getQueryParameter("code");
  }

  private void heading(String s) {
    TextView v = words(s, 18, theme.heading);
    v.setPadding(0, dp(24), 0, dp(4));
    page.addView(v);
  }

  private TextView words(String s, float size, int color) {
    TextView v = new TextView(this);
    v.setText(s);
    v.setTextSize(size);
    v.setTextColor(color);
    v.setPadding(0, dp(3), 0, dp(3));
    return v;
  }

  private Button button(String s, boolean chosen, View.OnClickListener press) {
    Button b = new Button(this);
    b.setText(s);
    b.setAllCaps(false);
    b.setTextColor(chosen ? theme.dark : theme.text);
    GradientDrawable g = new GradientDrawable();
    g.setCornerRadius(dp(10));
    g.setColor(chosen ? theme.accent : theme.raised);
    g.setStroke(dp(1), theme.border);
    b.setBackground(g);
    b.setStateListAnimator(null);
    b.setSelected(chosen);
    b.setOnClickListener(press);
    LinearLayout.LayoutParams size =
        new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
    size.topMargin = dp(8);
    b.setLayoutParams(size);
    return b;
  }

  /** Themes to choose from, two to a row. */
  private void choices(String[] ids, String chosen, final String key) {
    LinearLayout row = null;
    for (int i = 0; i < ids.length; i++) {
      if (i % 2 == 0) {
        row = new LinearLayout(this);
        page.addView(row);
      }
      final String id = ids[i];
      Button b =
          button(
              Theme.byId(id).name,
              id.equals(chosen),
              new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                  change(settings.prefs.edit().putString(key, id));
                }
              });
      half(row, i % 2 == 0, b);
    }
    if (ids.length % 2 == 1) row.addView(new View(this), new LinearLayout.LayoutParams(0, 1, 1));
  }

  private void widget(final int kind, CalendarData data, long now, int w, int h) {
    FrameLayout frame = new FrameLayout(this);
    LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(dp(w), dp(h));
    size.topMargin = dp(16);
    page.addView(frame, size);
    frame.addView(Widgets.draw(this, kind, 0, tabs[kind], data, now, w, h).apply(this, frame));
    for (int i = 0; i < 4; i++) {
      final int chosen = i;
      View one = frame.findViewById(Widgets.tabView(i));
      if (one == null) break; // it has no tabs, or no more of them
      one.setOnClickListener(
              new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                  tabs[kind] = chosen;
                  redraw();
                }
              });
    }
    final AppWidgetManager manager = getSystemService(AppWidgetManager.class);
    if (manager == null || !manager.isRequestPinAppWidgetSupported()) return;
    String[] names = {
      "Today", "Duel day", "Kingdom War", "Overview", "Officers", "Territory map", "NAP standings"
    };
    page.addView(
        button(
            "Add " + names[kind],
            false,
            new View.OnClickListener() {
              @Override
              public void onClick(View v) {
                manager.requestPinAppWidget(
                    new ComponentName(SettingsActivity.this, Widgets.CLASSES[kind]), null, null);
              }
            }));
  }

  private void change(SharedPreferences.Editor edit) {
    edit.apply();
    redraw();
  }

  private void redraw() {
    final int at = scroll.getScrollY();
    build();
    scroll.post(
        new Runnable() {
          @Override
          public void run() {
            scroll.scrollTo(0, at);
          }
        });
    Widgets.drawAll(this);
  }

  private PackageInfo installed() {
    try {
      return getPackageManager().getPackageInfo(getPackageName(), 0);
    } catch (PackageManager.NameNotFoundException e) {
      throw new IllegalStateException(e); // it's this app
    }
  }

  private String version() {
    return installed().versionName;
  }

  /** The name of a version newer than this one, or "". Not on the main thread. */
  private String findNewer() {
    try {
      Web.Answer a = Web.newest();
      if (a.status != 200) return "";
      JSONObject latest = new JSONObject(a.text);
      return latest.getInt("code") > installed().versionCode ? latest.getString("version") : "";
    } catch (IOException | JSONException e) {
      return ""; // it's only a hint
    }
  }

  /** Asks the site now, and shows what came of it. */
  private void refresh() {
    again = loading;
    if (loading) return;
    loading = true;
    final String finish = code;
    code = null;
    new Thread("calendar") {
      @Override
      public void run() {
        String said;
        try {
          boolean ok = finish == null || new SignIn(SettingsActivity.this).finish(finish);
          boolean whole = Store.fetch(SettingsActivity.this, true);
          long now = System.currentTimeMillis();
          said =
              ok
                  ? "Updated at "
                      + Widgets.clock(SettingsActivity.this, now, now)
                      + (whole ? "" : ", but not every widget. It tries again by itself.")
                  : "That sign-in ran out. Tap Sign in to try again.";
        } catch (Exception e) {
          said = "The site couldn't be reached (" + e.getMessage() + ").";
        }
        final String result = said, found = findNewer();
        main.post(
            new Runnable() {
              @Override
              public void run() {
                loading = false;
                if (isDestroyed()) return;
                status = result;
                newer = found;
                redraw();
                if (again) refresh(); // signed in or out meanwhile
              }
            });
      }
    }.start();
  }
}
