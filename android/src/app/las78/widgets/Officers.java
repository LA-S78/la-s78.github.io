package app.las78.widgets;

import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * For an R4 or R5 (the site decides, each time it is asked: api/_phone_officers.js): their
 * alliance's reward chests this week and whether its list was sent, its roster (Roster) and its
 * dashboard's charts (Charts), with a tab for each where there is room.
 */
final class Officers {
  private static final int WARNING = 0xFFFBBF24;
  private static final int[] SET_A = {R.id.counta0, R.id.counta1, R.id.counta2};
  private static final int[] SET_B = {R.id.countb0, R.id.countb1, R.id.countb2};

  private Officers() {}

  /** When the rewards next open or close, or 0 when it isn't known. */
  static long until(Context context) {
    JSONObject all = Store.more(context, Store.OFFICERS);
    JSONObject r = all == null ? null : all.optJSONObject("rewards");
    return r == null ? 0 : r.optLong("until");
  }

  private static final int[] ICONS = {
    R.drawable.ui_gift, R.drawable.ui_users, R.drawable.ui_bar_chart,
  };
  private static final String[] NAMES = {"Rewards", "Roster", "Charts"};

  static Widgets.Page draw(Context context, Theme t, int id, int tab, long now, int w, int h) {
    boolean known =
        !new SignIn(context).key().isEmpty()
            && Store.more(context, Store.OFFICERS) != null
            && !Store.more(context, Store.OFFICERS).optBoolean("refused");
    if (!known) return rewards(context, t, now, w, h);
    if (w < Widgets.WIDE || h < Widgets.TABS)
      return tab == 0 ? rewards(context, t, now, w, h) : tooSmall(context, t, id, tab, w, h);

    Widgets.Page p = new Widgets.Page(context, R.layout.officers_tabs);
    Widgets.tabs(context, p.v, t, OfficersWidget.class, id, tab, ICONS, NAMES);
    int room = h - Widgets.TAB_ROW;
    Roster roster = tab == 1 ? Roster.load(context, now) : null;
    p.v.setViewVisibility(R.id.page, roster == null ? View.VISIBLE : View.GONE);
    p.v.setViewVisibility(R.id.roster, roster == null ? View.GONE : View.VISIBLE);
    p.v.removeAllViews(R.id.page);
    if (roster != null) {
      roster.show(context, p.v, t, id, now, w, room - 70);
      return p;
    }
    if (tab == 1) {
      p.v.addView(
          R.id.page,
          message(
              context, t, "Roster", "No list yet. It comes once an officer opens the dashboard.").v);
    } else {
      Widgets.Page inside =
          tab == 0
              ? rewards(context, t, now, w, room)
              : Charts.draw(
                  context, t, id,
                  Store.more(context, Store.OFFICERS).optJSONArray("charts"), w, room);
      p.v.addView(R.id.page, inside.v);
    }
    return p;
  }

  /** A page with nothing to show, and why. */
  static Widgets.Page message(Context context, Theme t, String title, String words) {
    Widgets.Page p = new Widgets.Page(context, R.layout.note_page);
    Widgets.text(p.v, R.id.title, title, t.heading);
    Widgets.text(p.v, R.id.note, words, t.text);
    Widgets.open(context, p.v, android.R.id.background, "dashboard.html");
    return p;
  }

  /** The roster or a chart was chosen, then the widget made smaller. A tap brings the rewards. */
  private static Widgets.Page tooSmall(Context context, Theme t, int id, int tab, int w, int h) {
    Widgets.Page p = new Widgets.Page(context, R.layout.officers_message);
    p.v.setImageViewResource(R.id.icon, ICONS[tab]);
    p.v.setInt(R.id.icon, "setColorFilter", t.accent);
    p.v.setViewVisibility(R.id.icon, h < 130 ? View.GONE : View.VISIBLE);
    Widgets.text(p.v, R.id.title, "Too small for " + (tab == 1 ? "the roster" : "charts"), t.text);
    String more = w < Widgets.WIDE ? h < Widgets.TABS ? "wider and taller" : "wider" : "taller";
    Widgets.text(p.v, R.id.note, "Make the widget " + more + ", or tap for the rewards.", t.muted);
    if (id != 0)
      p.v.setOnClickPendingIntent(
          android.R.id.background,
          TabbedWidget.tap(context, OfficersWidget.class, id, TabbedWidget.TAB, 0));
    return p;
  }

  private static Widgets.Page rewards(Context context, Theme t, long now, int w, int h) {
    boolean small = w < Widgets.WIDE;
    Widgets.Page p =
        new Widgets.Page(context, small ? R.layout.officers_small : R.layout.officers);
    RemoteViews v = p.v;
    v.removeAllViews(R.id.rows);
    SignIn me = new SignIn(context);
    JSONObject all = me.key().isEmpty() ? null : Store.more(context, Store.OFFICERS);
    JSONObject r = all == null ? null : all.optJSONObject("rewards");
    String tag = me.alliance().isEmpty() ? "" : "[" + me.alliance() + "] ";
    if (r == null) {
      // Nothing to show: why, and what to do
      boolean out = me.key().isEmpty(), refused = all != null;
      Widgets.text(v, R.id.label, tag + "Officers", t.accent);
      Widgets.text(
          v, R.id.title, out ? "Sign in" : refused ? small ? "R4, R5 only" : "Officers only" : "Waiting…", t.heading);
      Widgets.text(v, R.id.when, "", t.muted);
      if (!small || h >= 135)
        v.addView(
          R.id.rows,
          note(
              context, t,
              out
                  ? "Tap to sign in with Discord. This widget is for R4s and R5s."
                  : refused
                      ? "This widget is for your alliance's R4s and R5s."
                      : "Waiting for the site."));
      if (out) Widgets.openScreen(context, v, android.R.id.background);
      else Widgets.open(context, v, android.R.id.background, "dashboard.html");
      return p;
    }
    Widgets.open(context, v, android.R.id.background, "dashboard.html");
    tag = "[" + all.optString("alliance") + "] ";
    // Past the time it changes, what was heard is last period's
    boolean over = r.optLong("until") <= now;
    boolean open = r.optBoolean("open") != over;
    Widgets.text(v, R.id.label, tag + (small ? "Rewards" : "Officers"), t.accent);
    Widgets.text(
        v, R.id.title,
        (small ? "" : w < 260 ? "Rewards " : "Weekly rewards ") + (small ? open ? "Open" : "Closed" : open ? "open" : "closed"),
        t.heading);
    Widgets.text(
        v, R.id.when,
        over ? "" : (open ? "Until " : "Opens ") + Widgets.clock(context, r.optLong("until"), now),
        t.muted);
    if (over) {
      v.addView(R.id.rows, note(context, t, "Waiting for the new week's chests."));
      return p;
    }

    JSONArray first = r.optJSONArray("chests"), second = r.optJSONArray("warChests");
    boolean ifWon = r.optBoolean("ifWon");
    int room = h - (small ? 82 : 70); // under the heading
    if (!r.optBoolean("ranked")) {
      if (room >= 60) v.addView(R.id.rows, note(context, t, "Not in the standings: no chests."));
    } else if (small) {
      if (room >= 66) v.addView(R.id.rows, chests(context, t, first, null, "", "", false));
      if (room >= 104 && second != null)
        v.addView(R.id.rows, chests(context, t, null, second, "", ifWon ? "if won" : "", true));
    } else if (room >= 130) {
      v.addView(R.id.rows, chests(context, t, first, null, "King's Commendation", "", false));
      if (second != null)
        v.addView(
            R.id.rows,
            chests(context, t, null, second, ifWon ? "If the war is won" : "King of Battle", "", true));
    } else {
      // Both on one line, where they fit
      boolean both = second != null && w >= 325;
      String note =
          second == null ? "" : !both ? "+ war chests" : !ifWon ? "" : "if won";
      v.addView(R.id.rows, chests(context, t, first, both ? second : null, note, "", false));
    }

    JSONObject list = r.optJSONObject("list");
    boolean late = list == null && open;
    String said =
        list == null
            ? open ? small ? "List not sent" : "List not sent yet" : "No list while closed"
            : small ? "List sent" : "List sent · " + count(list.optInt("names"), "name");
    int empty = list == null ? 0 : list.optInt("empty");
    String more =
        small ? ""
            : list == null ? late ? "Tap to open" : ""
            : empty > 0 ? empty + " empty"
            : list.optInt("reserves") > 0 ? count(list.optInt("reserves"), "reserve") : "";
    RemoteViews row =
        Widgets.overviewRow(
            context, t, false,
            late ? R.drawable.ui_warning : list == null ? R.drawable.ui_gift : R.drawable.ui_check,
            "", said, more, empty > 0 ? WARNING : t.muted);
    if (late) row.setInt(R.id.row_icon, "setColorFilter", WARNING);
    if (small) row.setTextViewTextSize(R.id.row_name, 2, 13);
    v.addView(R.id.rows, row);
    return p;
  }

  private static String count(int n, String one) {
    return n + " " + one + (n == 1 ? "" : "s");
  }

  private static RemoteViews note(Context context, Theme t, String words) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.note);
    Widgets.text(r, R.id.note, words, t.text);
    return r;
  }

  private static RemoteViews chests(
      Context context, Theme t, JSONArray first, JSONArray second, String note, String under,
      boolean line) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.officers_chests);
    if (line) Widgets.line(r, R.id.row_line, t);
    r.setInt(R.id.icon_a, "setColorFilter", t.accent);
    r.setImageViewResource(R.id.icon_a, R.drawable.ui_crown);
    r.setInt(R.id.icon_b, "setColorFilter", t.accent);
    r.setImageViewResource(R.id.icon_b, R.drawable.ui_swords);
    r.setViewVisibility(R.id.set_a, first == null ? View.GONE : View.VISIBLE);
    r.setViewVisibility(R.id.set_b, second == null ? View.GONE : View.VISIBLE);
    r.setContentDescription(R.id.set_a, words("King's Commendation", first));
    r.setContentDescription(R.id.set_b, words("King of Battle", second));
    for (int i = 0; i < 3; i++) {
      Widgets.text(r, SET_A[i], first == null ? "" : "" + first.optInt(i), t.text);
      Widgets.text(r, SET_B[i], second == null ? "" : "" + second.optInt(i), t.text);
    }
    r.setViewVisibility(R.id.gap, first == null || second == null ? View.GONE : View.VISIBLE);
    Widgets.text(r, R.id.row_when, note, t.muted);
    r.setViewVisibility(R.id.row_when, note.isEmpty() ? View.GONE : View.VISIBLE);
    Widgets.text(r, R.id.row_under, under, t.muted);
    r.setViewVisibility(R.id.row_under, under.isEmpty() ? View.GONE : View.VISIBLE);
    return r;
  }

  private static String words(String name, JSONArray n) {
    return n == null
        ? null
        : name + ": " + n.optInt(0) + " gold, " + n.optInt(1) + " purple, " + n.optInt(2) + " blue";
  }
}
