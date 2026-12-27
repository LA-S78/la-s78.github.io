package app.las78.widgets;

import java.time.LocalDate;

/**
 * Which season is running, by the phone's date, and its themes: the same dates as the site's
 * js/theme-init.js (SEASONS). Change the two together.
 */
final class Seasons {
  private static final String[] LUNAR = {
    "2027-02-06", "2028-01-26", "2029-02-13", "2030-02-03", "2031-01-23", "2032-02-11",
    "2033-01-31", "2034-02-19", "2035-02-08",
  };

  private Seasons() {}

  /** The running season's themes, its own first; empty out of season. */
  static String[] themes(LocalDate day) {
    int md = day.getMonthValue() * 100 + day.getDayOfMonth();
    // The last listed on the site wins where two overlap: New Year over Christmas
    LocalDate easter = easter(day.getYear());
    if (within(day, easter.minusDays(2), easter.plusDays(1)))
      return new String[] {"easter", "spring", "blossom"};
    for (String l : LUNAR) {
      LocalDate first = LocalDate.parse(l);
      if (within(day, first.minusDays(1), first.plusDays(7)))
        return new String[] {"lunar", "jade", "lantern"};
    }
    if (md >= 1024 && md <= 1101) return new String[] {"halloween", "toxic", "void"};
    if (md == 1231 || md == 101) return new String[] {"champagne", "midnight", "silver"};
    if (md >= 1201 || md <= 105) return new String[] {"frost", "holly", "candy"};
    return new String[0];
  }

  private static boolean within(LocalDate day, LocalDate from, LocalDate to) {
    return !day.isBefore(from) && !day.isAfter(to);
  }

  /** Western Easter Sunday (anonymous Gregorian algorithm). */
  static LocalDate easter(int y) {
    int a = y % 19, b = y / 100, c = y % 100, d = b / 4, e = b % 4;
    int f = (b + 8) / 25, g = (b - f + 1) / 3, h = (19 * a + b - d - g + 15) % 30;
    int i = c / 4, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451;
    return LocalDate.of(y, (h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1);
  }
}
