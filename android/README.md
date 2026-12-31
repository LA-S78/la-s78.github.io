# LA Hub (Android)

The site and seven Home screen widgets in one app: **Today** (who holds the Capitol and today's
events), **Duel day**, **Kingdom War**, **Overview** (the three as tabs, and a page with a line from
each), **Territory map**, **NAP standings**, and **Officers** (reward chests, roster and
dashboard charts, for R4s and R5s). It is not part of the website's build.

## The site in the app

- The phone's own browser shows the site full screen inside the app (a "Trusted Web Activity":
  `SiteActivity.java`, `SiteLink.java`), so the sign-in, alerts and saved settings are the
  browser's. A changed site needs no new app.
- The browser hides its address bar only if `/.well-known/assetlinks.json` on the site names this
  app and its signing key. The file is `_deploy/assetlinks.json` (`vercel.json` gives it that
  address, as the deploy leaves out names starting with a dot). **Another signing key needs its
  SHA-256 added there first.** Google Play signs with a key of its own, so that one too.
- The app opens its first page with `?app=android`; `js/main.js` keeps that for the visit and shows
  **Phone Widgets** in the account menu, which opens the widgets' screen. Holding the app's icon
  opens it too, or the map, calendar or Lantern (`res/xml/shortcuts.xml`).
- Each page sends the theme's colours to the app (`js/android-app.js`), a person's own palettes
  included: the first page through a port the browser gives it, those loaded in full after it
  (Appearance is one) by a link that `ThemeActivity.java` takes without showing. A site opened in an
  ordinary browser tab can't do this.

## The widgets

- They read `/api/calendar` about every half hour while a widget is on the Home screen, and what the
  last three show only while those are there: `/api/state?scope=map` hourly, `?scope=stats` every
  three hours (it changes once a day), and the officers' summary each half hour (`Store.java`).
- Signing in with Discord adds the person's alliance's own events. They sign in on the site
  (`/widgets.html`, `portal/widgets.html`), which hands the app a key that can only read
  (`SignIn.java`, the site's `api/_phone_widgets.js`). **Never put a website sign-in pass
  in the app:** it can act as the person.
- `/api/calendar` has no shared cache. Add one before giving the app to many people.
- Colours, icons and pictures come from the site's own files when it is built
  (`tools/generate.mjs`), so a changed theme needs only a new build. The seasons' dates are copied
  from `js/theme-init.js` in `Seasons.java`, and the Duel's words from `_source/duel.md` in
  `Duel.java`: change those by hand. The words are in English only.
- They take the theme the site last sent, or one chosen on the widgets' screen. A season's theme ends
  with the season even if the site isn't opened. A theme changed in a browser tab reaches them the
  next time the app is opened.
- The officers' widget has player names but no IDs. The site checks the key and looks the person's
  rank up each time it is asked. Its roster is the list the site last had, so phones cost no
  tracker requests. The scrolling list (`RosterService.java`) has to be in the widget's own layout,
  not in one placed inside it: Android ignores it there.
- The map's outlines come from the site's `_includes/map.svg` and `map-s2.svg` when the app is built;
  which season's is shown follows the site. A redrawn map needs a new build.
- Each picks its layout by its size (`Widgets.java`); larger text on the phone counts as a smaller
  widget. The overview and the officers' widget need three rows for their tabs. Tabs are taps, as sideways swipes belong to the
  Home screen, and each widget remembers its own.
- The phone's own list of widgets shows `res/drawable-nodpi/preview_*.webp`: pictures of the real
  widgets with example names. Make them again when a widget's look changes.
- Android redraws widgets about twice an hour and may be some minutes late, so times are clock times. The
  last day before a battle uses Android's own ticking counter.

## Building

`build.sh` says what it needs; the result is `build/la-s78-widgets.apk` (not kept here). There is no
Gradle and no outside library. Two traps:

- `ANDROID_JAR` must be Android 12.1's (API 32): Ubuntu's `aapt2` can't read Android 15's.
- The signing key is **never** in this repository (it is public). A build signed with another key
  won't install over the app; it has to be removed first.

For every update, raise the version in `AndroidManifest.xml` and in `_deploy/android-app.json` (the
build checks they agree). The site serves the second one, and the widgets' screen of an older app
then says a new version is available: merge it only once people can get the new app.
