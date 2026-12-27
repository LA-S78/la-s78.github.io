package app.las78.widgets;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;

/** The last calendar this phone fetched. Signed in, it has their alliance's events too. */
final class Store {
  private Store() {}

  private static AtomicFile file(Context context) {
    return new AtomicFile(new File(context.getFilesDir(), "calendar.json"));
  }

  /** The saved calendar, or null when there's none yet (or it can't be read). */
  static CalendarData load(Context context) {
    update(context);
    try {
      return CalendarData.parse(new String(file(context).readFully(), StandardCharsets.UTF_8));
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
    AtomicFile f = file(context);
    FileOutputStream out = f.startWrite();
    try {
      out.write(json.getBytes(StandardCharsets.UTF_8));
      f.finishWrite(out);
    } catch (IOException e) {
      f.failWrite(out);
      throw e;
    }
    new Settings(context).prefs.edit().putLong("fetched_at", now).apply();
  }

  /** Forgets the calendar: it may hold an alliance's events that are no longer to be shown. */
  static synchronized void clear(Context context) {
    file(context).delete();
    new Settings(context).prefs.edit().remove("fetched_at").apply();
  }

  /** Version 0.1 asked for an alliance's events by its tag alone: neither is kept. */
  static void update(Context context) {
    if (!new Settings(context).prefs.contains("alliance")) return;
    clear(context);
    new Settings(context).prefs.edit().remove("alliance").apply();
  }

  /** Fetches the calendar and saves it. Not on the main thread. */
  static void fetch(Context context) throws IOException, JSONException {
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
