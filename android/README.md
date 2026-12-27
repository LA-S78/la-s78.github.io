# LA-S78 Widgets (Android)

A small app with three Home screen widgets: **Today** (who holds the Capitol and today's events),
**Duel day** and **Kingdom War**. It is not part of the website's build, and merging it changes
nothing on the site.

- It reads one thing, `/api/calendar`, about every half hour while a widget is on the Home screen.
- Signing in with Discord adds the person's alliance's own events. They sign in on the site
  (`/widgets.html`, `portal/widgets.html`), which hands the app a key that can only read the
  calendar (`SignIn.java`, the site's `api/_phone_widgets.js`). **Never put a website sign-in pass
  in the app:** it can act as the person.
- `/api/calendar` has no shared cache. Add one before giving the app to many people.
- Colours, icons and pictures come from the site's own files when it is built
  (`tools/generate.mjs`), so a changed theme needs only a new build. The seasons' dates are copied
  from `js/theme-init.js` in `Seasons.java`, and the Duel's words from `_source/duel.md` in
  `Duel.java`: change those by hand. The words are in English only.
- It can't see which theme the site is using, so the theme is chosen in the app. The site's
  seasonal themes come and go by themselves. Custom palettes aren't supported.
- Android redraws widgets about twice an hour and may be some minutes late, so times are clock times. The
  last day before a battle uses Android's own ticking counter.

## Building

`build.sh` says what it needs; the result is `build/la-s78-widgets.apk` (not kept here). There is no
Gradle and no outside library. Two traps:

- `ANDROID_JAR` must be Android 12.1's (API 32): Ubuntu's `aapt2` can't read Android 15's.
- The signing key is **never** in this repository (it is public). A build signed with another key
  won't install over the app; it has to be removed first. Raise `versionCode` in
  `AndroidManifest.xml` for every update.
