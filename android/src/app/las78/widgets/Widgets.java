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
import android.text.format.DateFormat;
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
 * Draws the three widgets. Times are given as clock times rather than "in 20 minutes": Android
 * redraws a widget about twice an hour, and a clock time stays right in between. The last day
 * before a battle uses Android's own counter, which ticks by itself.
 */
final class Widgets {
  static final int TODAY = 0, DUEL = 1, KW = 2;
  static final Class<?>[] CLASSES = {TodayWidget.class, DuelWidget.class, KingdomWarWidget.class};
  private static final long HOUR = 3600000L, DAY = 24 * HOUR;
  /** Older than this, the calendar's age is shown. */
  private static final long OLD = 3 * HOUR;

  private Widgets() {}

  static boolean any(Context context) {
    for (Class<?> c : CLASSES)
      if (AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, c))
          .length > 0) return true;
    return false;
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
        Bundle o = manager.getAppWidgetOptions(id);
        // Upright, a widget is its least width and greatest height
        int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int h = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        manager.updateAppWidget(
            id, draw(context, kind, data, now, w > 0 ? w : kind == TODAY ? 330 : 160,
                h > 0 ? h : 160));
      }
    if (any) wakeAt(context, nextChange(data, now));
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

  static RemoteViews draw(
      Context context, int kind, CalendarData data, long now, int widthDp, int heightDp) {
    Theme t = new Settings(context).theme(day(now));
    if (kind == TODAY) return today(context, t, data, now, widthDp, heightDp);
    if (kind == DUEL) return duel(context, t, now, widthDp, heightDp);
    return kingdomWar(context, t, data, now, widthDp, heightDp);
  }

  // --- Today ---

  private static RemoteViews today(
      Context context, Theme t, CalendarData data, long now, int w, int h) {
    RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.today);
    v.removeAllViews(R.id.rows);
    open(context, v, TODAY, "calendar.html");
    List<CalendarData.Seat> seats = data == null ? null : data.seats;
    int shown = seats == null ? 0 : seats.size();
    v.setViewVisibility(R.id.seats, shown > 0 ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.seat2, shown > 1 ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.seat_line, shown > 1 ? View.VISIBLE : View.GONE);
    line(v, R.id.seat_line, t);
    if (shown > 0)
      seat(v, seats.get(0), t, R.id.seat1_label, R.id.seat1_who, R.id.seat1_when);
    if (shown > 1)
      seat(v, seats.get(1), t, R.id.seat2_label, R.id.seat2_who, R.id.seat2_when);

    String note = null;
    int scene = 0;
    if (data == null) {
      row(context, v, t, R.drawable.ui_calendar, "Waiting for the calendar", "", t.muted);
    } else {
      List<CalendarData.Event> list = data.today(now);
      int room = Math.max(1, Math.min(6, (h - 20 - (shown > 0 ? 50 : 0)) / 28));
      if (list.isEmpty()) {
        CalendarData.Event next = data.next(now, null);
        if (next == null) note = "Nothing on the calendar";
        else {
          row(context, v, t, next, "Next: " + next.title, now);
          scene = scene(next);
        }
      } else {
        int n = Math.min(room, list.size());
        if (list.size() > n && n > 1) n--; // its line says how many more
        for (int i = 0; i < n; i++) row(context, v, t, list.get(i), list.get(i).title, now);
        scene = scene(list.get(0));
        if (list.size() > n) note = (list.size() - n) + " more today";
      }
      long at = Store.fetchedAt(context);
      if (now - at > OLD) note = "Last updated " + clock(context, at, now);
    }
    v.setViewVisibility(R.id.note, note == null ? View.GONE : View.VISIBLE);
    text(v, R.id.note, note == null ? "" : note, t.muted);
    v.setImageViewBitmap(
        R.id.backdrop, Backdrop.backdrop(context, t, w, h, scene, .4f, 1f));
    return v;
  }

  private static void seat(
      RemoteViews v, CalendarData.Seat s, Theme t, int label, int who, int when) {
    text(v, label, s.label, t.accent);
    text(v, who, s.who, s.color == 0 ? t.text : Backdrop.readable(s.color));
    text(v, when, s.when, t.muted);
  }

  private static int scene(CalendarData.Event e) {
    return e.type == null ? 0 : e.type.scene;
  }

  private static void row(
      Context context, RemoteViews v, Theme t, CalendarData.Event e, String name, long now) {
    boolean live = e.live(now);
    // The rewards' closing event is the hour before: its end is the deadline
    boolean deadline = e.typeId.equals("rewards_close");
    String when = clock(context, live || deadline ? e.end : e.start, now);
    row(
        context, v, t, e.type == null ? R.drawable.ui_calendar : e.type.icon, name,
        live && !deadline ? "● until " + when : when, live ? 0xFF4ADE80 : t.muted);
  }

  private static void row(
      Context context, RemoteViews v, Theme t, int icon, String name, String when, int color) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.event_row);
    line(r, R.id.row_line, t);
    r.setImageViewResource(R.id.row_icon, icon);
    r.setInt(R.id.row_icon, "setColorFilter", t.accent);
    text(r, R.id.row_name, name, t.text);
    text(r, R.id.row_when, when, color);
    v.addView(R.id.rows, r);
  }

  // --- Duel day ---

  private static RemoteViews duel(Context context, Theme t, long now, int w, int h) {
    Duel d = new Duel(now);
    boolean wide = w >= 230;
    RemoteViews v =
        new RemoteViews(context.getPackageName(), wide ? R.layout.duel_wide : R.layout.duel_small);
    open(context, v, DUEL, "guides/duel.html");
    String day = d.day == 7 ? "Sunday" : "Day " + d.day;
    text(v, R.id.label, (wide ? "Alliance Duel · " : "Duel · ") + day, t.accent);
    text(v, R.id.title, wide ? d.title : d.name, t.heading);
    text(v, R.id.until, "Until " + clock(context, d.until, d.until), t.muted);
    if (wide) {
      v.removeAllViews(R.id.tasks1);
      v.removeAllViews(R.id.tasks2);
      task(context, v, R.id.tasks1, t, d.main, true);
      for (int i = 0; i < 5; i++)
        task(
            context, v, i % 2 == 0 ? R.id.tasks2 : R.id.tasks1, t,
            i < d.tasks.length ? d.tasks[i] : "", false);
      v.setImageViewBitmap(
          R.id.backdrop,
          Backdrop.backdrop(context, t, w, h, R.drawable.scene_duel, .45f, 1f));
    } else {
      text(v, R.id.main, d.main, t.text);
      boolean picture = d.picture != 0 && h >= 145;
      v.setViewVisibility(R.id.picture, picture ? View.VISIBLE : View.GONE);
      if (picture) v.setImageViewBitmap(R.id.picture, Backdrop.tile(context, d.picture, 56));
      v.setImageViewBitmap(R.id.backdrop, Backdrop.backdrop(context, t, w, h, 0, 0, 0));
    }
    return v;
  }

  private static void task(
      Context context, RemoteViews v, int list, Theme t, String words, boolean main) {
    RemoteViews r = new RemoteViews(context.getPackageName(), R.layout.task_row);
    boolean warn = words.startsWith("Don't");
    r.setImageViewResource(
        R.id.task_icon, !main ? R.drawable.dot : warn ? R.drawable.ui_ban : R.drawable.ui_check);
    r.setInt(R.id.task_icon, "setColorFilter", t.accent);
    r.setViewVisibility(R.id.task_icon, words.isEmpty() ? View.INVISIBLE : View.VISIBLE);
    text(r, R.id.task, words, main ? t.heading : t.text);
    v.addView(list, r);
  }

  // --- Kingdom War ---

  private static RemoteViews kingdomWar(
      Context context, Theme t, CalendarData data, long now, int w, int h) {
    RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.kingdom_war);
    open(context, v, KW, "guides/kingdom.html");
    text(v, R.id.label, "Kingdom War", t.accent);
    CalendarData.Event battle = data == null ? null : data.next(now, "kvk_battle");
    String big, when;
    boolean ticking = false;
    if (data == null) {
      big = "…";
      when = "Waiting for the calendar";
    } else if (battle == null) {
      big = "None yet";
      when = "No battle on the calendar";
    } else if (battle.live(now)) {
      big = "Now";
      when = "Until about " + clock(context, battle.end, now);
    } else {
      long left = battle.start - now;
      ticking = left <= DAY;
      big = left / DAY + "d " + (left % DAY) / HOUR + "h";
      when = clock(context, battle.start, now);
      if (ticking)
        v.setChronometer(R.id.ticking, SystemClock.elapsedRealtime() + left, null, true);
    }
    v.setChronometerCountDown(R.id.ticking, true);
    v.setViewVisibility(R.id.ticking, ticking ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.big, ticking ? View.GONE : View.VISIBLE);
    v.setTextColor(R.id.ticking, t.text);
    text(v, R.id.big, big, t.text);
    text(v, R.id.when, when, t.muted);

    // The reward chests: when they close if they're open, else when they open. The closing
    // event is the hour before, so its end is the deadline.
    CalendarData.Event open = data == null ? null : data.next(now, "rewards_open");
    CalendarData.Event close = data == null ? null : data.next(now, "rewards_close");
    boolean opens = open != null && open.start > now && (close == null || open.start < close.end);
    long at = opens ? open.start : close != null ? close.end : 0;
    v.setViewVisibility(R.id.rewards, at > 0 && h >= 120 ? View.VISIBLE : View.GONE);
    line(v, R.id.line, t);
    v.setImageViewResource(R.id.rewards_icon, R.drawable.ui_gift);
    v.setInt(R.id.rewards_icon, "setColorFilter", t.accent);
    text(v, R.id.rewards_name, opens ? "Rewards open" : "Rewards close", t.text);
    text(v, R.id.rewards_when, at > 0 ? clock(context, at, now) : "", t.muted);
    v.setImageViewBitmap(
        R.id.backdrop,
        Backdrop.backdrop(context, t, w, h, R.drawable.scene_kvk_battle, .5f, .78f));
    return v;
  }

  // --- Shared ---

  private static void text(RemoteViews v, int id, String words, int color) {
    v.setTextViewText(id, words);
    v.setTextColor(id, color);
  }

  private static void line(RemoteViews v, int id, Theme t) {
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

  /** A tap opens the site's page (in its installed app, where the phone has it). */
  private static void open(Context context, RemoteViews v, int kind, String page) {
    Intent go =
        new Intent(Intent.ACTION_VIEW, Uri.parse(Settings.page(page)))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    v.setOnClickPendingIntent(
        android.R.id.background,
        PendingIntent.getActivity(
            context, kind, go, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
  }
}
