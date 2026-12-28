package app.las78.widgets;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the person chose, kept on the phone only. */
final class Settings {
  static final String[] EVERYDAY = {"default", "sanctuary", "miasma", "frost"};
  private static final String[] LANGUAGES = {"de", "en", "es", "fr", "it", "ru", "tr", "uk"};
  final SharedPreferences prefs;

  Settings(Context context) {
    prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE);
  }

  String everyday() {
    return prefs.getString("theme", "default");
  }

  boolean seasonal() {
    return prefs.getBoolean("seasonal", true);
  }

  String seasonTheme() {
    return prefs.getString("season_theme", "");
  }

  /** Whether the widgets take the site's theme (once it has been heard) or one chosen here. */
  boolean follow() {
    return prefs.getBoolean("follow", true);
  }

  boolean heardSite() {
    return prefs.contains("site_theme");
  }

  /**
   * The page's theme (js/android-app.js): its id, its everyday theme for when a season is over,
   * and its colours in Theme's order. False when it is no news or not a theme.
   */
  boolean keepSiteTheme(String message) {
    try {
      JSONObject o = new JSONObject(message).getJSONObject("theme");
      fromSite(o); // throws when it isn't one
      if (message.equals(prefs.getString("site_theme", ""))) return false;
    } catch (JSONException e) {
      return false;
    }
    prefs.edit().putString("site_theme", message).apply();
    return follow();
  }

  private static Theme fromSite(JSONObject o) throws JSONException {
    JSONArray hex = o.getJSONArray("colours");
    int[] c = new int[8];
    for (int i = 0; i < c.length; i++) {
      if (!hex.getString(i).matches("#[0-9a-f]{6}")) throw new JSONException("Not a colour");
      c[i] = Color.parseColor(hex.getString(i));
    }
    return new Theme(
        o.getString("id"), "", c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]);
  }

  /** The site's theme as last heard, or null. A season's theme goes when the season does. */
  private Theme site(LocalDate day) {
    try {
      JSONObject o = new JSONObject(prefs.getString("site_theme", "{}")).getJSONObject("theme");
      String id = o.getString("id");
      boolean seasons = Theme.byId(id).id.equals(id) && !Arrays.asList(EVERYDAY).contains(id);
      if (seasons && !Arrays.asList(Seasons.themes(day)).contains(id))
        return Theme.byId(o.optString("everyday"));
      return fromSite(o);
    } catch (JSONException e) {
      return null; // not heard yet
    }
  }

  /** The theme now: the site's, or worked out from the choice here as the site would. */
  Theme theme(LocalDate day) {
    Theme site = follow() ? site(day) : null;
    if (site != null) return site;
    String[] season = seasonal() ? Seasons.themes(day) : new String[0];
    if (season.length == 0) return Theme.byId(everyday());
    return Theme.byId(
        Arrays.asList(season).contains(seasonTheme()) ? seasonTheme() : season[0]);
  }

  /** A page of the site in the phone's language, or in English. */
  static String page(String path) {
    String lang = Locale.getDefault().getLanguage();
    return "https://la-s78.app/"
        + (Arrays.asList(LANGUAGES).contains(lang) ? lang : "en")
        + "/"
        + path;
  }
}
