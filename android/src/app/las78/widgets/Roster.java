package app.las78.widgets;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** The officers' roster: the list the site last had (api/_phone_roster.js), by name. */
final class Roster {
  /** The game's daily limit on helps, marked when reached (as on the dashboard). */
  private static final int HELP_CAP = 1000;
  private static final int GREEN = 0xFF4ADE80;
  private static final String[] SORTS = {"Might", "Research", "Help"};
  private static final int[][] CHIPS = {
    {R.id.chip0, R.id.chip0_fill, R.id.chip0_line, R.id.chip0_name},
    {R.id.chip1, R.id.chip1_fill, R.id.chip1_line, R.id.chip1_name},
    {R.id.chip2, R.id.chip2_fill, R.id.chip2_line, R.id.chip2_name},
  };

  static final class Member {
    String name;
    double might;
    int level, research, help;
  }

  private final List<Member> members = new ArrayList<Member>();
  /** Today's research and help are known: the list was taken since the game's day began. */
  private boolean today;
  private long takenAt;
  private String day = "";

  private Roster() {}

  static Roster load(Context context, long now) {
    JSONObject all = Store.more(context, Store.OFFICERS);
    JSONObject o = all == null ? null : all.optJSONObject("roster");
    JSONArray list = o == null ? null : o.optJSONArray("members");
    if (list == null) return null;
    Roster r = new Roster();
    r.takenAt = o.optLong("takenAt");
    r.day = o.optString("day");
    r.today = r.takenAt > 0 && Duel.sameGameDay(r.takenAt, now);
    for (int i = 0; i < list.length(); i++) {
      JSONArray m = list.optJSONArray(i);
      if (m == null) continue;
      Member one = new Member();
      one.name = m.optString(0);
      one.might = m.optDouble(1, 0);
      one.level = m.optInt(2);
      one.research = m.optInt(3);
      one.help = m.optInt(4);
      r.members.add(one);
    }
    return r;
  }

  /** `by`: which of SORTS. */
  List<Member> sorted(int by) {
    final int sort = today ? by : 0;
    List<Member> out = new ArrayList<Member>(members);
    Collections.sort(
        out,
        new Comparator<Member>() {
          @Override
          public int compare(Member a, Member b) {
            int n =
                sort == 1
                    ? Integer.compare(b.research, a.research)
                    : sort == 2 ? Integer.compare(b.help, a.help) : 0;
            return n != 0 ? n : Double.compare(b.might, a.might);
          }
        });
    return out;
  }

  /** `only`: where it is narrow, just the number it is sorted by; -1 for them all. */
  RemoteViews row(Context context, Theme t, Member m, int only) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.roster_row);
    Widgets.line(r, R.id.row_line, t);
    Widgets.text(r, R.id.row_name, m.name, t.text);
    Widgets.text(r, R.id.level, m.level > 0 ? "Sanctuary " + m.level : "", t.muted);
    Widgets.text(r, R.id.might, might(m.might), t.text);
    if (!today && only > 0) only = 0;
    shown(r, only <= 0, R.id.might);
    shown(r, today && (only < 0 || only == 1), R.id.research, R.id.research_icon);
    shown(r, today && (only < 0 || only == 2), R.id.help, R.id.help_icon);
    r.setImageViewResource(R.id.research_icon, R.drawable.ui_flask);
    r.setInt(R.id.research_icon, "setColorFilter", t.accent);
    r.setImageViewResource(R.id.help_icon, R.drawable.ui_helping);
    r.setInt(R.id.help_icon, "setColorFilter", t.accent);
    Widgets.text(r, R.id.research, amount(m.research), t.text);
    Widgets.text(r, R.id.help, amount(m.help), m.help >= HELP_CAP ? GREEN : t.text);
    r.setContentDescription(R.id.research, "Research " + m.research);
    r.setContentDescription(R.id.help, "Help " + m.help);
    r.setOnClickFillInIntent(R.id.row, new Intent());
    return r;
  }

  private static void shown(RemoteViews r, boolean on, int... views) {
    for (int id : views) r.setViewVisibility(id, on ? View.VISIBLE : View.GONE);
  }

  /** "184.2M", as on the dashboard. */
  private static String might(double n) {
    return n >= 1e9
        ? String.format(Locale.ROOT, "%.2fB", n / 1e9)
        : String.format(Locale.ROOT, "%.1fM", n / 1e6);
  }

  private static String amount(int n) {
    return n >= 10000
        ? String.format(Locale.ROOT, "%.1fK", n / 1e3)
        : String.format(Locale.ROOT, "%,d", n);
  }

  private String when(Context context, long now, int w) {
    if (takenAt > 0)
      return (today && w >= 330 ? "Research and help, as of " : "As of ")
          + Widgets.clock(context, takenAt, now);
    try {
      return "As of "
          + LocalDate.parse(day).format(DateTimeFormatter.ofPattern("d MMM", Locale.ENGLISH));
    } catch (DateTimeParseException e) {
      return "";
    }
  }

  /** Fills the officers' widget's roster part. `id`: 0 for a picture, whose list can't scroll. */
  void show(Context context, RemoteViews v, Theme t, int id, long now, int w, int h) {
    Widgets.text(v, R.id.roster_title, "Roster · " + members.size(), t.heading);
    Widgets.text(v, R.id.roster_when, when(context, now, w), t.muted);
    v.setViewVisibility(R.id.chips, today ? View.VISIBLE : View.GONE);
    int sort = TabbedWidget.get(context, TabbedWidget.SORT, id);
    for (int i = 0; i < CHIPS.length; i++) {
      Widgets.chip(v, CHIPS[i][1], CHIPS[i][2], t, i == sort);
      Widgets.text(v, CHIPS[i][3], SORTS[i], i == sort ? t.text : t.muted);
      v.setContentDescription(CHIPS[i][0], "Sort by " + SORTS[i] + (i == sort ? ", chosen" : ""));
      if (id != 0)
        v.setOnClickPendingIntent(
            CHIPS[i][0],
            TabbedWidget.tap(context, OfficersWidget.class, id, TabbedWidget.SORT, i));
    }
    v.setViewVisibility(R.id.list, id == 0 ? View.GONE : View.VISIBLE);
    v.setViewVisibility(R.id.roster_rows, id == 0 ? View.VISIBLE : View.GONE);
    if (id == 0) {
      v.removeAllViews(R.id.roster_rows);
      List<Member> all = sorted(0);
      for (int i = 0; i < Math.min(all.size(), h / 40); i++)
        v.addView(R.id.roster_rows, row(context, t, all.get(i), w < Widgets.ROOMY ? 0 : -1));
      return;
    }
    v.setRemoteAdapter(R.id.list, RosterService.of(context, id, w < Widgets.ROOMY));
    // (Android fills in each row's tap, so this one can't be fixed; it only opens our own page)
    v.setPendingIntentTemplate(
        R.id.list,
        PendingIntent.getActivity(
            context, 1, SiteActivity.at(context, "dashboard.html"),
            PendingIntent.FLAG_UPDATE_CURRENT
                | (android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)));
  }
}
