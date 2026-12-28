package app.las78.widgets;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Locale;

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

  /** The theme now, as the site works it out: the season's while one runs, else the chosen. */
  Theme theme(LocalDate day) {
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
