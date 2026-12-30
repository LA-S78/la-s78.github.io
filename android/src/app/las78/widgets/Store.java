package app.las78.widgets;

import android.content.Context;
import android.util.AtomicFile;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What this phone last fetched: the calendar (signed in, with their alliance's events), and what
 * the officers', map and standings widgets show, for those on the Home screen.
 */
final class Store {
  static final String OFFICERS = "officers", MAP = "map", STATS = "stats";
  private static final long HOUR = 3600000L;

  private Store() {}

  private static AtomicFile file(Context context, String name) {
    return new AtomicFile(new File(context.getFilesDir(), name + ".json"));
  }

  /** The saved calendar, or null when there's none yet (or it can't be read). */
  static CalendarData load(Context context) {
    update(context);
    try {
      return CalendarData.parse(new String(file(context, "calendar").readFully(), StandardCharsets.UTF_8));
    } catch (IOException | JSONException e) {
      return null;
    }
  }

  static long fetchedAt(Context context) {
    return new Settings(context).prefs.getLong("fetched_at", 0);
  }

  static synchronized void save(Context context, String json, long now)
      throws IOException, JSONException {
    CalendarData.parse(json); // an answer that isn't a calendar never replaces a good one
    write(file(context, "calendar"), json);
    new Settings(context).prefs.edit().putLong("fetched_at", now).apply();
  }

  private static void write(AtomicFile f, String json) throws IOException {
    FileOutputStream out = f.startWrite();
    try {
      out.write(json.getBytes(StandardCharsets.UTF_8));
      f.finishWrite(out);
    } catch (IOException e) {
      f.failWrite(out);
      throw e;
    }
  }

  /** What a widget of its own kind shows, or null when there's none yet. */
  static JSONObject more(Context context, String name) {
    try {
      return new JSONObject(
          new String(file(context, name).readFully(), StandardCharsets.UTF_8));
    } catch (IOException | JSONException e) {
      return null;
    }
  }

  static long moreAt(Context context, String name) {
    return new Settings(context).prefs.getLong(name + "_at", 0);
  }

  static synchronized void saveMore(Context context, String name, String json, long now)
      throws IOException, JSONException {
    new JSONObject(json);
    write(file(context, name), json);
    new Settings(context).prefs.edit().putLong(name + "_at", now).apply();
  }

  /** Forgets what may hold an alliance's own things that are no longer to be shown. */
  static synchronized void clear(Context context) {
    file(context, "calendar").delete();
    new Settings(context).prefs.edit().remove("fetched_at").apply();
    clearOfficers(context);
  }

  private static synchronized void clearOfficers(Context context) {
    file(context, OFFICERS).delete();
  }

  /** Version 0.1 asked for an alliance's events by its tag alone: neither is kept. */
  static void update(Context context) {
    if (!new Settings(context).prefs.contains("alliance")) return;
    clear(context);
    new Settings(context).prefs.edit().remove("alliance").apply();
  }

  /**
   * Fetches the calendar, and what the other widgets on the Home screen show (`all`: whether
   * they are there or not, for the widgets' own screen). Whether all of it came; throws when
   * the calendar didn't. Not on the main thread.
   */
  static boolean fetch(Context context, boolean all) throws IOException, JSONException {
    boolean whole = true;
    // First, as it can find that the sign-in was ended
    if (all || Widgets.has(context, Widgets.OFFICERS)) {
      try {
        officers(context);
      } catch (IOException | JSONException e) {
        whole = missed(OFFICERS, e);
      }
    }
    calendar(context);
    try {
      long now = System.currentTimeMillis();
      if (all || (Widgets.has(context, Widgets.TERRITORY) && now - moreAt(context, MAP) > .9 * HOUR))
        state(context, MAP, "territory_ownership");
      // (new once a day)
      if (all
          || (Widgets.has(context, Widgets.STANDINGS) && now - moreAt(context, STATS) > 2.9 * HOUR))
        state(context, STATS, "nap");
    } catch (IOException | JSONException e) {
      whole = missed("map or standings", e);
    }
    return whole;
  }

  private static boolean missed(String what, Exception e) {
    Log.w("LA-S78", "Not fetched, " + what + ": " + e.getMessage());
    return false;
  }

  /** `has`: what a good answer holds; another never replaces one. */
  private static void state(Context context, String scope, String has)
      throws IOException, JSONException {
    Web.Answer a = Web.state(scope);
    if (a.status != 200) throw new IOException("HTTP " + a.status);
    new JSONObject(a.text).get(has);
    saveMore(context, scope, a.text, System.currentTimeMillis());
  }

  /** The officers' summary: the site checks the phone's key and the person's rank each time. */
  private static void officers(Context context) throws IOException, JSONException {
    SignIn me = new SignIn(context);
    String key = me.key();
    if (key.isEmpty()) {
      clearOfficers(context);
      return;
    }
    Web.Answer a = Web.post(new JSONObject().put("phone", "officers").put("key", key));
    if (!key.equals(me.key())) return; // signed in or out meanwhile
    if (a.status == 401) {
      me.end();
      clearOfficers(context);
    } else if (a.status == 403) {
      saveMore(context, OFFICERS, "{\"refused\":true}", System.currentTimeMillis());
    } else if (a.status == 200) {
      new JSONObject(a.text).getJSONObject("rewards");
      saveMore(context, OFFICERS, a.text, System.currentTimeMillis());
    } else throw new IOException("HTTP " + a.status); // not now: what was heard stays
  }

  private static void calendar(Context context) throws IOException, JSONException {
    SignIn me = new SignIn(context);
    String key = me.key();
    String access = me.access();
    Web.Answer a = Web.calendar(access);
    if (a.status == 401 && access != null) {
      me.dropAccess();
      a = Web.calendar(me.access());
    }
    if (a.status != 200) throw new IOException("HTTP " + a.status);
    // Signed in or out meanwhile: that change's own fetch is the one to keep. (The site ending
    // the sign-in empties the key too, but then this is already the server's calendar alone.)
    String keyNow = me.key();
    if (!key.equals(keyNow) && !(keyNow.isEmpty() && SignIn.ENDED.equals(me.note()))) return;
    save(context, a.text, System.currentTimeMillis());
  }
}
