package app.las78.widgets;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The site's calendar (/api/calendar), as the home page's "Now" card reads it. */
final class CalendarData {
  static final class Seat {
    String label, who, when;
    int color; // 0: none of its own
  }

  static final class Event {
    String title;
    String typeId;
    EventType type;
    long start, end;

    boolean live(long now) {
      return start <= now && now < end;
    }
  }

  final List<Seat> seats = new ArrayList<Seat>();
  final List<Event> events = new ArrayList<Event>(); // timed ones, soonest first

  static CalendarData parse(String json) throws JSONException {
    CalendarData out = new CalendarData();
    JSONObject data = new JSONObject(json);
    out.readSeats(data, data.getJSONObject("status"));
    JSONArray list = data.getJSONArray("events");
    for (int i = 0; i < list.length(); i++) {
      JSONObject e = list.getJSONObject(i);
      if (e.optBoolean("allDay")) continue;
      Event ev = new Event();
      try {
        ev.start = OffsetDateTime.parse(e.getString("start")).toInstant().toEpochMilli();
        String end = text(e, "end");
        ev.end =
            end == null ? ev.start : OffsetDateTime.parse(end).toInstant().toEpochMilli();
      } catch (RuntimeException badTime) {
        continue; // an event without a readable time isn't shown, as on the home page
      }
      ev.title = title(e);
      ev.type = EventType.of(text(e, "event_type"), ev.title);
      ev.typeId = ev.type == null ? "" : ev.type.id;
      if (ev.typeId.equals("capitol_capture")) continue; // it's the seats above
      out.events.add(ev);
    }
    Collections.sort(
        out.events,
        new Comparator<Event>() {
          @Override
          public int compare(Event a, Event b) {
            return Long.compare(a.start, b.start);
          }
        });
    return out;
  }

  /** optString gives "null" for a JSON null. */
  private static String text(JSONObject o, String key) {
    return o.isNull(key) ? null : o.optString(key, null);
  }

  /** js/capitol-now.js capitolViews: who holds the Capitol and who takes it next. */
  private void readSeats(JSONObject data, JSONObject status) {
    JSONObject pause = status.optJSONObject("pause");
    JSONObject frozen = pause == null ? null : pause.optJSONObject("capitol");
    if (frozen != null) {
      Seat s = new Seat();
      String king = text(frozen, "king");
      String holder = text(data, "capitolHolder");
      s.label = king == null ? "Capitol" : "King";
      s.who = king == null ? "No King yet" : holder == null ? "[" + king + "]" : holder;
      s.when = "No capture";
      s.color = color(text(data, "capitolHolderColor"));
      seats.add(s);
      return;
    }
    int now = status.optInt("currentWeekNumber");
    boolean captured = status.optBoolean("capitolCaptured");
    JSONArray weeks = status.optJSONArray("rotation");
    JSONObject holder = week(weeks, captured ? now : now - 1);
    JSONObject next = week(weeks, captured ? now + 1 : now);
    if (holder != null) seats.add(seat(holder, "Holds the Capitol", ""));
    if (next != null)
      seats.add(
          seat(
              next,
              "Next",
              !captured && status.optBoolean("isCaptureDay") ? "Today" : "Friday"));
  }

  private static JSONObject week(JSONArray weeks, int n) {
    for (int i = 0; weeks != null && i < weeks.length(); i++) {
      JSONObject w = weeks.optJSONObject(i);
      if (w != null && w.optInt("week") == n) return w;
    }
    return null;
  }

  private static Seat seat(JSONObject week, String label, String when) {
    Seat s = new Seat();
    String tag = text(week, "tag");
    s.label = label;
    s.who = tag == null ? "Rank #" + week.optInt("seat") : "[" + tag + "]";
    s.when = when;
    s.color = color(text(week, "color"));
    return s;
  }

  static int color(String hex) {
    if (hex == null || !hex.matches("#[0-9a-fA-F]{6}")) return 0;
    return 0xFF000000 | Integer.parseInt(hex.substring(1), 16);
  }

  /** js/home-now.js titleOf: the site's own milestones by key; others without their "[TAG] ". */
  private static String title(JSONObject e) {
    JSONObject i18n = e.optJSONObject("i18n");
    String key = i18n == null ? "" : i18n.optString("key");
    if (key.equals("kw_battle")) return "Kingdom War Battle";
    if (key.equals("rewards_open")) return "Rewards open";
    if (key.equals("rewards_close")) return "Rewards close";
    String title = e.optString("title").trim();
    int close = title.indexOf(']');
    if (title.startsWith("[") && close > 0) {
      String inside = title.substring(1, close).trim();
      String scope = text(e, "scope");
      if (inside.equalsIgnoreCase("global")
          || inside.equalsIgnoreCase(scope == null ? "global" : scope.trim()))
        return title.substring(close + 1).trim();
    }
    return title;
  }

  /** Under way, and today's to come (Game Time's day). */
  List<Event> today(long now) {
    List<Event> out = new ArrayList<Event>();
    for (Event e : events)
      if (e.end > now && (e.start <= now || Duel.sameGameDay(e.start, now))) out.add(e);
    return out;
  }

  /** The first that hasn't ended, of a type (null: any), or null. */
  Event next(long now, String type) {
    for (Event e : events)
      if (e.end > now && (type == null || type.equals(e.typeId))) return e;
    return null;
  }
}
