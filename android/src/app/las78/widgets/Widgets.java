package app.las78.widgets;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.format.DateFormat;
import android.text.style.ForegroundColorSpan;
import android.view.View;
import android.widget.RemoteViews;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.TextStyle;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Draws the widgets, each in the layout that fits its size (Officers, Territory and Standings
 * have files of their own). Times are given as clock times rather than "in 20 minutes": Android
 * redraws a widget about twice an hour, and a clock time stays right in between. The last day
 * before a battle uses Android's own counter, which ticks by itself.
 */
final class Widgets {
  static final int TODAY = 0, DUEL = 1, KW = 2, OVERVIEW = 3, OFFICERS = 4, TERRITORY = 5, STANDINGS = 6;
  static final Class<?>[] CLASSES = {
    TodayWidget.class, DuelWidget.class, KingdomWarWidget.class, OverviewWidget.class,
    OfficersWidget.class, TerritoryWidget.class, StandingsWidget.class
  };
  /** From these on, in dp, a widget has room for two columns, and for the overview's tabs. */
  static final int WIDE = 230, TABS = 200;
  /** What the tabs take from the height. */
  static final int TAB_ROW = 56;
  /** Wide enough for a row's name and all its numbers. */
  static final int ROOMY = 300;
  private static final long HOUR = 3600000L, DAY = 24 * HOUR;
  /** Older than this, the calendar's age is shown. */
  private static final long OLD = 3 * HOUR;
  private static final int LIVE = 0xFF4ADE80;

  private Widgets() {}

  static boolean any(Context context) {
    for (int kind = 0; kind < CLASSES.length; kind++) if (has(context, kind)) return true;
    return false;
  }

  /** Whether one of these is on the Home screen. */
  static boolean has(Context context, int kind) {
    AppWidgetManager manager = AppWidgetManager.getInstance(context);
    return manager != null
        && manager.getAppWidgetIds(new ComponentName(context, CLASSES[kind])).length > 0;
  }

  /** Every widget on the Home screen, and the time to draw them again. */
  static void drawAll(Context context) {
    AppWidgetManager manager = AppWidgetManager.getInstance(context);
    if (manager == null) return;
    long now = System.currentTimeMillis();
    CalendarData data = Store.load(context);
    boolean any = false;
    for (int kind = 0; kind < CLASSES.length; kind++)
      for (int id : manager.getAppWidgetIds(new ComponentName(context, CLASSES[kind]))) {
        any = true;
        draw(context, manager, kind, id, data, now);
      }
    if (!any) return;
    long at = nextChange(data, now);
    long rewards = has(context, OFFICERS) ? Officers.until(context) : 0;
    wakeAt(context, rewards > now ? Math.min(at, rewards) : at);
  }

  /** One that was tapped to show something else. */
  static void drawOne(Context context, int id) {
    AppWidgetManager manager = AppWidgetManager.getInstance(context);
    if (manager == null || id == 0) return;
    for (int kind = 0; kind < CLASSES.length; kind++)
      for (int one : manager.getAppWidgetIds(new ComponentName(context, CLASSES[kind])))
        if (one == id)
          draw(context, manager, kind, id, Store.load(context), System.currentTimeMillis());
  }

  private static void draw(
      Context context, AppWidgetManager manager, int kind, int id, CalendarData data, long now) {
    Bundle o = manager.getAppWidgetOptions(id);
    // Upright, a widget is its least width and greatest height
    int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
    int h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
    boolean tall = kind >= OVERVIEW, large = tall || kind == TODAY;
    manager.updateAppWidget(
        id,
        draw(
            context, kind, id, TabbedWidget.get(context, TabbedWidget.TAB, id), data, now,
            w > 0 ? w : large ? 330 : 160, h > 0 ? h : tall ? 270 : 160));
    // The roster's list asks for its rows again
    if (kind == OFFICERS) manager.notifyAppWidgetViewDataChanged(id, R.id.list);
  }

  /** The next moment something shown starts or ends. */
  static long nextChange(CalendarData data, long now) {
    long at = new Duel(now).until;
    // Midnight here: "13:20" becomes "Mon 13:20" and back
    ZoneId zone = ZoneId.systemDefault();
    at = Math.min(at, day(now).plusDays(1).atStartOfDay(zone).toInstant().toEpochMilli());
    if (data != null)
      for (CalendarData.Event e : data.events) {
        if (e.start > now) at = Math.min(at, e.start);
        if (e.end > now) at = Math.min(at, e.end);
        // The battle's counter takes over a day before
        if (e.typeId.equals("kvk_battle") && e.start - DAY > now) at = Math.min(at, e.start - DAY);
      }
    return at;
  }

  private static void wakeAt(Context context, long at) {
    PendingIntent wake =
        PendingIntent.getBroadcast(
            context, 0, new Intent(context, ClockReceiver.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    // Not an exact alarm (that needs a permission): Android may be some minutes late
    context.getSystemService(AlarmManager.class)
        .setWindow(AlarmManager.RTC, at + 1000, 10 * 60000L, wake);
  }

  /** A layout filled in, and the scene to put behind it. */
  static final class Page {
    final RemoteViews v;
    int scene;
    float strength, at = 1f;

    Page(Context context, int layout) {
      v = new RemoteViews(context.getPackageName(), layout);
    }
  }

  /** `id`: the widget's, or 0 for a picture of one; `tab`: the page chosen by its tabs. */
  static RemoteViews draw(
      Context context, int kind, int id, int tab, CalendarData data, long now, int w, int h) {
    Theme t = new Settings(context).theme(day(now));
    // Larger text on the phone fills a widget as a smaller widget would
    float scale = Math.max(1f, context.getResources().getConfiguration().fontScale);
    int across = Math.round(w / scale), down = Math.round(h / scale);
    Page p =
        kind == OVERVIEW
            ? overview(context, t, id, tab, data, now, across, down)
            : kind == OFFICERS
                ? Officers.draw(context, t, id, tab, now, across, down)
                : page(context, kind, t, data, now, across, down);
    p.v.setImageViewBitmap(
        R.id.backdrop, Backdrop.backdrop(context, t, w, h, p.scene, p.strength, p.at));
    return p.v;
  }

  private static Page page(
      Context context, int kind, Theme t, CalendarData data, long now, int w, int h) {
    if (kind == TODAY) return today(context, t, data, now, w, h);
    if (kind == DUEL) return duel(context, t, now, w, h);
    if (kind == TERRITORY) return Territory.draw(context, t, now, w, h);
    if (kind == STANDINGS) return Standings.draw(context, t, w, h);
    return kingdomWar(context, t, data, now, w, h);
  }

  // --- Overview ---

  private static final int[][] TAB_VIEWS = {
    {R.id.tab0, R.id.tab0_fill, R.id.tab0_line, R.id.tab0_icon, R.id.tab0_name},
    {R.id.tab1, R.id.tab1_fill, R.id.tab1_line, R.id.tab1_icon, R.id.tab1_name},
    {R.id.tab2, R.id.tab2_fill, R.id.tab2_line, R.id.tab2_icon, R.id.tab2_name},
    {R.id.tab3, R.id.tab3_fill, R.id.tab3_line, R.id.tab3_icon, R.id.tab3_name},
  };
  private static final int[] TAB_ICONS = {
    R.drawable.ui_castle, R.drawable.ui_calendar, R.drawable.ui_target, R.drawable.ui_swords,
  };
  private static final String[] TAB_NAMES = {"Overview", "Today", "Duel", "War"};

  static int tabView(int tab) {
    return TAB_VIEWS[tab][0];
  }

  private static Page overview(
      Context context, Theme t, int id, int tab, CalendarData data, long now, int w, int h) {
    if (w < WIDE) return overviewSmall(context, t, data, now, h);
    if (h < TABS) return overviewPage(context, t, data, now, h);
    Page p = new Page(context, R.layout.overview);
    tabs(context, p.v, t, OverviewWidget.class, id, tab, TAB_ICONS, TAB_NAMES);
    int room = h - TAB_ROW;
    Page inside =
        tab == 0
            ? overviewPage(context, t, data, now, room)
            : page(context, tab == 1 ? TODAY : tab == 2 ? DUEL : KW, t, data, now, w, room);
    p.v.removeAllViews(R.id.page);
    p.v.addView(R.id.page, inside.v);
    p.scene = inside.scene;
    p.strength = inside.strength;
    p.at = inside.at;
    return p;
  }

  /** The row of tabs, `tab` chosen. */
  static void tabs(
      Context context, RemoteViews v, Theme t, Class<?> widget, int id, int tab, int[] icons,
      String[] names) {
    for (int i = 0; i < names.length; i++) {
      boolean on = i == tab;
      int[] view = TAB_VIEWS[i];
      chip(v, view[1], view[2], t, on);
      v.setImageViewResource(view[3], icons[i]);
      v.setInt(view[3], "setColorFilter", t.accent);
      text(v, view[4], names[i], on ? t.text : t.muted);
      v.setContentDescription(view[0], names[i] + (on ? ", chosen" : ""));
      // (the widgets' screen, which has no `id`, listens to its own)
      if (id != 0)
        v.setOnClickPendingIntent(
            view[0], TabbedWidget.tap(context, widget, id, TabbedWidget.TAB, i));
    }
  }

  /** A tab's or button's own colours. */
  static void chip(RemoteViews v, int fill, int line, Theme t, boolean on) {
    v.setInt(fill, "setColorFilter", on ? t.dark : t.card);
    v.setInt(fill, "setImageAlpha", on ? 255 : 190);
    v.setInt(line, "setColorFilter", on ? t.accent : t.border);
    v.setInt(line, "setImageAlpha", on ? 255 : 115);
  }

  /** A line each: the Capitol, what's on, the Duel's day and the next battle. */
  private static Page overviewPage(
      Context context, Theme t, CalendarData data, long now, int h) {
    Page p = new Page(context, R.layout.overview_page);
    p.scene = R.drawable.scene_site;
    p.strength = .3f;
    open(context, p.v, android.R.id.background, "");
    p.v.removeAllViews(R.id.rows);
    boolean labels = h >= 145;
    boolean seats = data != null && !data.seats.isEmpty();

    if (seats) {
      CalendarData.Seat s = data.seats.get(0);
      CharSequence next = s.when;
      if (data.seats.size() > 1) {
        CalendarData.Seat n = data.seats.get(1);
        next =
            new SpannableStringBuilder("Next ")
                .append(colored(n, t)).append(" ").append(n.when.replace("Friday", "Fri"));
      }
      RemoteViews r =
          overviewRow(context, t, labels, R.drawable.ui_crown, s.label, s.who, next, t.muted);
      r.setTextColor(R.id.row_name, color(s, t));
      r.setViewVisibility(R.id.row_line, View.INVISIBLE); // nothing above it
      add(context, p.v, r, "calendar.html");
    }

    CalendarData.Event e = data == null ? null : current(data, now);
    RemoteViews event =
        e == null
            ? overviewRow(
                context, t, labels, R.drawable.ui_calendar, "Events",
                data == null ? "Waiting for the calendar" : "Nothing on the calendar", "", t.muted)
            : overviewRow(
                context, t, labels, icon(e), e.live(now) ? "On now" : "Next", e.title,
                when(context, e, now, false), e.live(now) ? LIVE : t.muted);
    if (!seats) event.setViewVisibility(R.id.row_line, View.INVISIBLE);
    add(context, p.v, event, "calendar.html");

    Duel d = new Duel(now);
    add(
        context, p.v,
        overviewRow(
            context, t, labels, R.drawable.ui_target, "Duel · " + d.dayName(), d.name, d.main,
            t.muted),
        "guides/duel.html");

    War war = new War(context, data, now);
    RemoteViews r =
        overviewRow(
            context, t, labels, R.drawable.ui_swords, "Kingdom War", war.big, war.when, t.muted);
    war.show(r, R.id.row_name, R.id.ticking, t);
    add(context, p.v, r, "guides/kingdom.html");
    return p;
  }

  static RemoteViews overviewRow(
      Context context, Theme t, boolean labels, int icon, String label, String name,
      CharSequence when, int color) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.overview_row);
    line(r, R.id.row_line, t);
    r.setImageViewResource(R.id.row_icon, icon);
    r.setInt(R.id.row_icon, "setColorFilter", t.accent);
    r.setViewVisibility(R.id.row_label, labels ? View.VISIBLE : View.GONE);
    text(r, R.id.row_label, label, t.accent);
    text(r, R.id.row_name, name, t.text);
    text(r, R.id.row_when, when, color);
    return r;
  }

  private static void add(Context context, RemoteViews v, RemoteViews row, String page) {
    open(context, row, R.id.row, page);
    v.addView(R.id.rows, row);
  }

  /** What's on (or what's next), and what follows it. */
  private static Page overviewSmall(
      Context context, Theme t, CalendarData data, long now, int h) {
    Page p = new Page(context, R.layout.overview_small);
    p.strength = .45f;
    open(context, p.v, android.R.id.background, "calendar.html");
    CalendarData.Event e = data == null ? null : current(data, now), then = null;
    if (e != null)
      for (CalendarData.Event x : data.events)
        if (then == null && x != e && x.start > now && x.start >= e.start) then = x;
    boolean live = e != null && e.live(now);
    text(p.v, R.id.label, live ? "On now" : "Next", t.accent);
    text(
        p.v, R.id.title,
        data == null ? "Waiting for the calendar" : e == null ? "Nothing yet" : e.title, t.heading);
    text(p.v, R.id.when, e == null ? "" : when(context, e, now, false), live ? LIVE : t.muted);
    if (e != null) p.scene = scene(e);
    p.v.setViewVisibility(R.id.after, then == null || h < 145 ? View.GONE : View.VISIBLE);
    line(p.v, R.id.line, t);
    text(p.v, R.id.after_name, then == null ? "" : (live ? "Next: " : "Then: ") + then.title, t.muted);
    text(p.v, R.id.after_when, then == null ? "" : when(context, then, now, false), t.muted);
    Duel d = new Duel(now);
    p.v.setViewVisibility(R.id.duel, h < 230 ? View.GONE : View.VISIBLE);
    line(p.v, R.id.duel_line, t);
    text(p.v, R.id.duel_label, "Duel · " + d.dayName(), t.accent);
    text(p.v, R.id.duel_name, d.name, t.text);
    text(p.v, R.id.duel_main, d.main, t.muted);
    return p;
  }

  /** The first event under way, else the next. The rewards' last hour is a deadline, not one. */
  private static CalendarData.Event current(CalendarData data, long now) {
    for (CalendarData.Event e : data.events)
      if (e.live(now) && !deadline(e)) return e;
    return data.next(now, null);
  }

  // --- Today ---

  private static Page today(
      Context context, Theme t, CalendarData data, long now, int w, int h) {
    Page p = new Page(context, R.layout.today);
    p.strength = .4f;
    RemoteViews v = p.v;
    boolean small = w < WIDE;
    v.removeAllViews(R.id.rows);
    open(context, v, android.R.id.background, "calendar.html");
    List<CalendarData.Seat> seats = data == null ? null : data.seats;
    int shown = seats == null || small ? 0 : seats.size();
    v.setViewVisibility(R.id.seats, shown > 0 ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.seat2, shown > 1 ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.seat_line, shown > 1 ? View.VISIBLE : View.GONE);
    line(v, R.id.seat_line, t);
    if (shown > 0)
      seat(v, seats.get(0), t, R.id.seat1_label, R.id.seat1_who, R.id.seat1_when);
    if (shown > 1)
      seat(v, seats.get(1), t, R.id.seat2_label, R.id.seat2_who, R.id.seat2_when);

    v.setViewVisibility(R.id.label, small ? View.VISIBLE : View.GONE);
    String note = null, label = "Today";
    if (data == null) {
      row(
          context, v, t, small, R.drawable.ui_calendar,
          small ? "Waiting…" : "Waiting for the calendar", "", t.muted);
    } else {
      List<CalendarData.Event> list = data.today(now);
      int room = Math.max(1, Math.min(6, (h - 20 - (small ? 20 : shown > 0 ? 50 : 0)) / 28));
      if (list.isEmpty()) {
        CalendarData.Event next = data.next(now, null);
        if (next == null) note = "Nothing on the calendar";
        else {
          label = "Next";
          if (!small) row(context, v, t, false, next, "Next: " + next.title, now);
          int left = small ? Math.min(3, room) : 0;
          for (CalendarData.Event e : data.events)
            if (e.end > now && left-- > 0) row(context, v, t, true, e, e.title, now);
          p.scene = scene(next);
        }
      } else {
        int n = Math.min(room, list.size());
        if (list.size() > n && n > 1) n--; // its line says how many more
        for (int i = 0; i < n; i++) row(context, v, t, small, list.get(i), list.get(i).title, now);
        p.scene = scene(list.get(0));
        if (list.size() > n) note = (list.size() - n) + " more today";
      }
      long at = Store.fetchedAt(context);
      if (now - at > OLD) note = (small ? "Updated " : "Last updated ") + clock(context, at, now);
    }
    v.setViewVisibility(R.id.note, note == null ? View.GONE : View.VISIBLE);
    text(v, R.id.note, note == null ? "" : note, t.muted);
    text(v, R.id.label, label, t.accent);
    return p;
  }

  private static void seat(
      RemoteViews v, CalendarData.Seat s, Theme t, int label, int who, int when) {
    text(v, label, s.label, t.accent);
    text(v, who, s.who, color(s, t));
    text(v, when, s.when, t.muted);
  }

  private static int color(CalendarData.Seat s, Theme t) {
    return s.color == 0 ? t.text : Backdrop.readable(s.color);
  }

  /** Whose seat it is, in their colour, for the middle of a line. */
  private static CharSequence colored(CalendarData.Seat s, Theme t) {
    SpannableStringBuilder who = new SpannableStringBuilder(s.who);
    who.setSpan(
        new ForegroundColorSpan(color(s, t)), 0, who.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    return who;
  }

  private static int scene(CalendarData.Event e) {
    return e.type == null ? 0 : e.type.scene;
  }

  private static int icon(CalendarData.Event e) {
    return e.type == null ? R.drawable.ui_calendar : e.type.icon;
  }

  /** The rewards' closing event is the hour before: its end is the deadline. */
  private static boolean deadline(CalendarData.Event e) {
    return e.typeId.equals("rewards_close");
  }

  /** `small`: no "until", and the time within a day, else the weekday alone. */
  private static String when(Context context, CalendarData.Event e, long now, boolean small) {
    boolean live = e.live(now) && !deadline(e);
    if (live && small) return "● now";
    long at = live || deadline(e) ? e.end : e.start;
    if (small && at - now >= DAY)
      return day(at).getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.ENGLISH);
    String when = clock(context, at, small ? at : now);
    return live ? "● until " + when : when;
  }

  private static void row(
      Context context, RemoteViews v, Theme t, boolean small, CalendarData.Event e, String name,
      long now) {
    row(
        context, v, t, small, icon(e), small && e.type != null ? e.type.brief(name) : name,
        when(context, e, now, small), e.live(now) && !deadline(e) ? LIVE : t.muted);
  }

  private static void row(
      Context context, RemoteViews v, Theme t, boolean small, int icon, String name, String when,
      int color) {
    RemoteViews r =
        new RemoteViews(
            context.getPackageName(), small ? R.layout.event_row_small : R.layout.event_row);
    line(r, R.id.row_line, t);
    r.setImageViewResource(R.id.row_icon, icon);
    r.setInt(R.id.row_icon, "setColorFilter", t.accent);
    text(r, R.id.row_name, name, t.text);
    text(r, R.id.row_when, when, color);
    v.addView(R.id.rows, r);
  }

  // --- Duel day ---

  private static Page duel(Context context, Theme t, long now, int w, int h) {
    Duel d = new Duel(now), next = d.tomorrow();
    boolean wide = w >= WIDE;
    Page p = new Page(context, wide ? R.layout.duel_wide : R.layout.duel_small);
    RemoteViews v = p.v;
    open(context, v, android.R.id.background, "guides/duel.html");
    text(v, R.id.label, (wide ? "Alliance Duel · " : "Duel · ") + d.dayName(), t.accent);
    text(v, R.id.title, wide ? d.title : d.name, t.heading);
    text(v, R.id.until, "Until " + clock(context, d.until, d.until), t.muted);
    v.removeAllViews(R.id.tasks1);
    boolean tomorrow = h >= (wide ? 200 : 240);
    v.setViewVisibility(R.id.tomorrow, tomorrow ? View.VISIBLE : View.GONE);
    line(v, R.id.line, t);
    text(v, R.id.tomorrow_label, wide ? "Tomorrow · " + next.title : "Tomorrow", t.accent);
    text(v, R.id.tomorrow_name, next.name, t.text);
    v.setViewVisibility(R.id.tomorrow_name, wide ? View.GONE : View.VISIBLE);
    text(v, R.id.tomorrow_save, next.save, wide ? t.text : t.muted);
    if (wide) {
      v.removeAllViews(R.id.tasks2);
      task(context, v, R.id.tasks1, t, d.main, true);
      for (int i = 0; i < 5; i++)
        task(
            context, v, i % 2 == 0 ? R.id.tasks2 : R.id.tasks1, t,
            i < d.tasks.length ? d.tasks[i] : "", false);
      p.scene = R.drawable.scene_duel;
      p.strength = .45f;
    } else {
      text(v, R.id.main, d.main, t.text);
      v.setImageViewResource(R.id.main_icon, Duel.icon(d.main));
      v.setInt(R.id.main_icon, "setColorFilter", t.accent);
      boolean picture = d.picture != 0 && h >= 120 && w >= 140;
      v.setViewVisibility(R.id.picture, picture ? View.VISIBLE : View.GONE);
      if (picture) v.setImageViewBitmap(R.id.picture, Backdrop.tile(context, d.picture, 42));
      int room = (h - 112 - (tomorrow ? 94 : 0)) / 20;
      for (int i = 0; i < Math.min(room, d.tasks.length); i++) {
        RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.duel_task);
        r.setInt(R.id.task_icon, "setColorFilter", t.accent);
        text(r, R.id.task, d.tasks[i], t.text);
        v.addView(R.id.tasks1, r);
      }
    }
    return p;
  }

  private static void task(
      Context context, RemoteViews v, int list, Theme t, String words, boolean main) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.task_row);
    r.setImageViewResource(
        R.id.task_icon, main ? Duel.icon(words) : R.drawable.dot);
    r.setInt(R.id.task_icon, "setColorFilter", t.accent);
    r.setViewVisibility(R.id.task_icon, words.isEmpty() ? View.INVISIBLE : View.VISIBLE);
    text(r, R.id.task, words, main ? t.heading : t.text);
    v.addView(list, r);
  }

  // --- Kingdom War ---

  /** The next battle: how long until it, and when. */
  private static final class War {
    final String big, when;
    final boolean ticking;
    final long left;

    War(Context context, CalendarData data, long now) {
      CalendarData.Event battle = data == null ? null : data.next(now, "kvk_battle");
      left = battle == null || battle.live(now) ? 0 : battle.start - now;
      ticking = left > 0 && left <= DAY;
      if (data == null) {
        big = "…";
        when = "Waiting for the calendar";
      } else if (battle == null) {
        big = "None yet";
        when = "No battle on the calendar";
      } else if (left == 0) {
        big = "Now";
        when = "Until about " + clock(context, battle.end, now);
      } else {
        big = left / DAY + "d " + (left % DAY) / HOUR + "h";
        when = clock(context, battle.start, now);
      }
    }

    /** In words, or by Android's own counter on the last day. */
    void show(RemoteViews v, int words, int counter, Theme t) {
      if (ticking)
        v.setChronometer(counter, SystemClock.elapsedRealtime() + left, null, true);
      v.setChronometerCountDown(counter, true);
      v.setViewVisibility(counter, ticking ? View.VISIBLE : View.GONE);
      v.setViewVisibility(words, ticking ? View.GONE : View.VISIBLE);
      v.setTextColor(counter, t.text);
      text(v, words, big, t.text);
    }
  }

  private static Page kingdomWar(
      Context context, Theme t, CalendarData data, long now, int w, int h) {
    boolean wide = w >= WIDE + 40; // its two columns are words, not a list
    Page p = new Page(context, wide ? R.layout.kingdom_war_wide : R.layout.kingdom_war);
    p.scene = R.drawable.scene_kvk_battle;
    p.strength = .5f;
    p.at = .78f;
    RemoteViews v = p.v;
    open(context, v, android.R.id.background, "guides/kingdom.html");
    text(v, R.id.label, "Kingdom War", t.accent);
    War war = new War(context, data, now);
    war.show(v, R.id.big, R.id.ticking, t);
    text(v, R.id.when, war.when, t.muted);

    // The reward chests: when they close if they're open, else when they open
    CalendarData.Event open = data == null ? null : data.next(now, "rewards_open");
    CalendarData.Event close = data == null ? null : data.next(now, "rewards_close");
    boolean opens = open != null && open.start > now && (close == null || open.start < close.end);
    long at = opens ? open.start : close != null ? close.end : 0;
    boolean rewards = at > 0 && (wide || h >= 120);
    v.setViewVisibility(R.id.rewards, rewards ? View.VISIBLE : View.GONE);
    line(v, R.id.line, t);
    text(v, R.id.rewards_name, opens ? "Rewards open" : "Rewards close", wide ? t.accent : t.text);
    text(v, R.id.rewards_when, at > 0 ? clock(context, at, now) : "", wide ? t.text : t.muted);
    if (!wide) {
      v.setImageViewResource(R.id.rewards_icon, R.drawable.ui_gift);
      v.setInt(R.id.rewards_icon, "setColorFilter", t.accent);
      return p;
    }

    // Who takes the Capitol next, else who has it
    int seats = data == null ? 0 : data.seats.size();
    boolean capitol = seats > 0 && (!rewards || h >= 130);
    v.setViewVisibility(R.id.capitol, capitol ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.capitol_line, rewards ? View.VISIBLE : View.GONE);
    line(v, R.id.capitol_line, t);
    if (capitol) {
      CalendarData.Seat s = data.seats.get(seats - 1);
      boolean next = s.label.equals("Next");
      text(v, R.id.capitol_name, next ? "Capitol" : s.label, t.accent);
      text(
          v, R.id.capitol_when,
          new SpannableStringBuilder(colored(s, t))
              .append(
                  !next ? "" : s.when.equals("Today") ? " takes it today" : " takes it Fri"),
          t.text);
    }
    v.setViewVisibility(R.id.line, rewards || capitol ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.dates, rewards || capitol ? View.VISIBLE : View.GONE);
    return p;
  }

  // --- Shared ---

  static void text(RemoteViews v, int id, CharSequence words, int color) {
    v.setTextViewText(id, words);
    v.setTextColor(id, color);
  }

  static void line(RemoteViews v, int id, Theme t) {
    v.setInt(id, "setBackgroundColor", Backdrop.alpha(t.border, .45f));
  }

  static LocalDate day(long at) {
    return Instant.ofEpochMilli(at).atZone(ZoneId.systemDefault()).toLocalDate();
  }

  /** "13:20", or "Wed 13:20" on another day than `now`, in the phone's own time and style. */
  static String clock(Context context, long at, long now) {
    String time = DateFormat.getTimeFormat(context).format(new Date(at));
    LocalDate d = day(at);
    if (d.equals(day(now))) return time;
    return d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.ENGLISH) + " " + time;
  }

  /** A tap on `view` opens the site's page in the app. */
  static void open(Context context, RemoteViews v, int view, String page) {
    v.setOnClickPendingIntent(
        view,
        PendingIntent.getActivity(
            context, 0, SiteActivity.at(context, page),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
  }

  /** A tap on `view` opens the widgets' own screen (to sign in). */
  static void openScreen(Context context, RemoteViews v, int view) {
    v.setOnClickPendingIntent(
        view,
        PendingIntent.getActivity(
            context, 0,
            new Intent(context, SettingsActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
  }
}
