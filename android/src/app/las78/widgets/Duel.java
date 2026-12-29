package app.las78.widgets;

import java.time.Instant;
import java.time.ZoneOffset;

/**
 * The Alliance Duel's day, from the clock alone (Game Time, UTC-2, so a day starts at 02:00
 * UTC). The words are the site's Alliance Duel guide's (_source/duel.md), shortened.
 */
final class Duel {
  static final long DAY = 86400000L;
  static final long GT_OFFSET = 2 * 3600000L;

  final int day; // 1 Monday ... 6 Saturday, 7 Sunday (no Duel)
  final String name, title, main;
  final String[] tasks; // after `main`
  final String save; // for this day, the day before
  final long until;
  final int picture;

  private static final String[][] DAYS = {
    {"Raven", "Raven Enhancement", "Collect Falcon Quests",
      "Raven Fruit, Essence", "Stamina", "Hero XP", "Gather wood, grain", "Epigraph Chests"},
    {"Territory", "Territory Enhancement", "Don't collect Falcons",
      "UR Caravans", "UR Covert Ops", "Survivors", "Weapon Shards", "Construction"},
    {"Research", "Tech Research", "Collect Falcon Quests",
      "Study Scrolls", "Raven Gear Chests", "Research speed-ups", "Tech Might"},
    {"Heroes", "Hero Enhancement", "Don't collect Falcons",
      "Awakening Shards", "Skill Badges", "Hero Shards", "Hero XP", "Recruit Heroes"},
    {"War prep", "War Preparations", "Collect Falcon Quests",
      "Train troops", "Training speed-ups", "Research speed-ups", "Construction"},
    {"Invasion", "Invasion Day", "Kill enemies",
      "UR Caravans", "UR Covert Ops", "Healing speed-ups", "Training speed-ups", "Other speed-ups"},
    {"Get ready", "Get ready for Monday", "Don't collect Falcons",
      "Finish Falcon Quests", "Send gatherers out", "Save speed-ups", "Save tickets", "Save shards"},
  };
  /** What to keep for each day, shown the day before it. */
  private static final String[] SAVE = {
    "Save Falcons, Raven Fruit, Stamina",
    "Save UR Caravans, building speed-ups",
    "Save Falcons, research speed-ups",
    "Save hero shards, Skill Badges",
    "Save Falcons, training speed-ups",
    "Save UR Caravans, healing speed-ups",
    "No Duel: save up for the week",
  };
  private static final int[] PICTURES = {
    R.drawable.duel_day1, R.drawable.duel_day2, R.drawable.duel_day3,
    R.drawable.duel_day4, R.drawable.duel_day5, R.drawable.duel_day6, 0,
  };

  Duel(long now) {
    long gameDay = Math.floorDiv(now - GT_OFFSET, DAY);
    until = (gameDay + 1) * DAY + GT_OFFSET;
    day = Instant.ofEpochMilli(gameDay * DAY).atZone(ZoneOffset.UTC).getDayOfWeek().getValue();
    String[] d = DAYS[day - 1];
    name = d[0];
    title = d[1];
    main = d[2];
    tasks = java.util.Arrays.copyOfRange(d, 3, d.length);
    picture = PICTURES[day - 1];
    save = SAVE[day - 1];
  }

  Duel tomorrow() {
    return new Duel(until);
  }

  String dayName() {
    return day == 7 ? "Sunday" : "Day " + day;
  }

  /** For the day's main line: a tick, or a "no" sign for "Don't ...". */
  static int icon(String main) {
    return main.startsWith("Don't") ? R.drawable.ui_ban : R.drawable.ui_check;
  }

  static boolean sameGameDay(long a, long b) {
    return Math.floorDiv(a - GT_OFFSET, DAY) == Math.floorDiv(b - GT_OFFSET, DAY);
  }
}
