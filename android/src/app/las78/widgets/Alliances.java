package app.las78.widgets;

import java.util.Iterator;
import java.util.Locale;
import org.json.JSONObject;

/** The registered alliances, as the site's map and standings send them, by tag. */
final class Alliances {
  private final JSONObject all;

  Alliances(JSONObject all) {
    this.all = all == null ? new JSONObject() : all;
  }

  /**
   * The registered tag meant by one written another way, or null (the site's findTag): as it
   * is first, as two alliances' tags can differ by a letter's case alone.
   */
  String find(String tag) {
    if (tag == null) return null;
    String want = tag.replaceAll("[\\[\\]\\s]", "");
    if (all.has(want)) return want;
    String found = null;
    for (Iterator<String> i = all.keys(); i.hasNext(); ) {
      String t = i.next();
      if (!t.toLowerCase(Locale.ROOT).equals(want.toLowerCase(Locale.ROOT))) continue;
      if (found != null) return null; // it could be either
      found = t;
    }
    return found;
  }

  /** The alliance itself, or the one it is an academy of. Null when it isn't registered. */
  String family(String tag) {
    String own = find(tag);
    if (own == null) return null;
    JSONObject a = all.optJSONObject(own);
    String parent = a == null || a.isNull("parent_tag") ? null : find(a.optString("parent_tag"));
    return parent == null ? own : parent;
  }

  /** Its colour, or 0. */
  int color(String tag) {
    JSONObject a = tag == null ? null : all.optJSONObject(tag);
    return a == null ? 0 : CalendarData.color(a.optString("color"));
  }

  /** Its place in the NAP; those without one come after. */
  int rank(String tag) {
    JSONObject a = tag == null ? null : all.optJSONObject(tag);
    return a == null ? 999 : a.optInt("rank", 999);
  }
}
