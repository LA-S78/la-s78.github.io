# Review brief: changes since the last maintainer review

For the maintainer (Gemini). Your last review covered **#324–#345**; its follow-ups merged as
**#347** on 27 November 2026. This brief covers **#348–#366**. Everything is merged and live as
of 29 November 2026.

The reasoning for each change is in `docs/DECISIONS.md`. The PR numbers are the place to look
for the details. Which endpoint hosts which feature is now listed in `docs/API-MAP.md` (#358).

## Worth a closer look

These changes touch security, stored data, outside services or the deploy, so a second pair
of eyes matters most here.

1. **A public picture renderer for the calendar (#349–#352).** `/api/calendar` in Discord and
   the reminders now show events as drawn cards, like the site's.
   - **Endpoint:** `GET /api/map-image?card=capitol|alliance|kingdom[&tag=…]&lang=…&v=…`
     (`serveCalendarCard` in `api/_calendar_cards.js`, loaded only when `card` is asked for).
     There's no sign-in: Discord fetches the picture itself.
   - **What it does on each miss:** reads the Gist, builds an SVG, turns it into a PNG with
     `@resvg/resvg-js`, and converts event pictures from WebP with `sharp` (resvg can't read
     WebP). Fonts are Inter, built into `api/_card_fonts.js`.
   - **Caching:** `public, max-age=3600, s-maxage=86400`. `v` is a hash of what the card shows
     (`cardUrl` in `api/_bot_calendar.js`), so a new state gets a new address.
   - **Please check:**
     - Anyone can send random `v` values to skip the edge cache and make the server render
       again (a Gist read plus resvg each time). Should a `v` that doesn't match the current
       state be redirected, as `/api/state` does for Stats (#285)?
     - `card=alliance&tag=X` shows alliance X's events today. `/api/calendar?alliance=X`
       already shows them to anyone, so nothing new is exposed. Is that privacy model what
       you'd expect (alliance events are unlisted, not secret)?
     - Event titles and descriptions go into the SVG through `esc()`.
2. **Reminders as uploaded pictures (#352).** `api/_reminders.js` now posts each reminder as
   a card (`reminderCardPng`) attached with `sendForm` (multipart), plus one line of text with
   the ping. The Kingdom War battle has a reminder of its own (`kwBattleReminderEvent`,
   status kept in `calendar-state.json` → `kw_battle.notification_status`). "Mark as reminded
   before posting" (#257) still applies.
3. **Listing a Discord server's roles and channels (#353, #356).**
   - **`/api/manage-event` `action: 'roles'`** (the event form's "ping a specific role"). It
     needs a signed-in R4/R5 or Steward. It reads the caller's own alliance's registered
     server, or the NAP server for server-wide events (`roleServerFor` in
     `api/_guild_roles.js`), and returns `{ id, name, color }` for roles that aren't
     @everyone and don't belong to a bot.
   - **`/api/register-alliance` `action: 'lookup'`** (the registration form's lists, with a
     Refresh). It needs the signed `/registerbot` link, and then the same access check as
     registering: the bot must be in the server, and the person must own it, have
     Administrator or Manage Server, or be a Steward (`checkServerAccess`, now shared with
     `checkTargetServer` in `api/_registerbot_checks.js`). It returns text and announcement
     channels and roles (`serverChoices`). Nothing is saved.
   - **Please check:** that neither can be used to list a server the caller doesn't manage.
4. **Alliances opting in to server-wide reminders (#355).**
   - **`/api/manage-event` `action: 'optin'`**: R4/R5 for their own alliance only (Stewards
     are refused, since a choice belongs to an alliance). Saved as `optins: { TAG: { on, ping,
     role_id, at } }` on the event. Stewards can close an event to opt-ins (`allow_optin`).
   - `/api/calendar` sends only the requesting alliance's own choice and strips the rest.
   - **Please check:** `role_id` for "ping a role" is checked for shape (17–20 digits) but not
     against the alliance's server. A role from another server would just fail to ping.
     Worth checking it, or fine as is?
5. **Kingdom War battle settings (#354).** Stewards may edit only its description, reminder
   fields and `allow_optin` (`kw_battle` in `calendar-state.json`). Its day, time and length
   follow the rotation and can't be changed, and deleting it is refused.
6. **Registration: the ticket channel is optional (#356).** Nothing reads
   `officer_channel_id` yet (`/suggest` has no handler), so the form greys it out. The API
   accepts it missing; one sent is still checked against the server, and a saved one is kept.
7. **`/api/colors` folded into `/api/state?scope=colors` (#358).** Same answer and caching,
   answered before the Gist is read. That's **10 of 12 functions** now. The four callers
   already coped with a failed colour request, so pages a phone still has saved don't break.
8. **Map plans as a link (#363).** Planner Mode's Share plan gives
   `alliance.html?plan=City_Id:TAG,…#nap-territory`. Nothing is stored on the server.
   - Opening one (`takeSharedPlan` in `js/map.js`) parses the address in the browser and
     saves it as that device's plan in `localStorage`. It asks before replacing a different
     plan, then removes `plan=` from the address.
   - Unknown territories are skipped, and tags must be at most 12 characters with no control
     characters or `< > "`. Owners are shown with `textContent`.
   - **Please check:** the parsing, and that a crafted link can't do more than fill a plan the
     person can see before submitting it.
9. **The tool translator (#365, #366).** Ukrainian `common` and Russian and Ukrainian
   `identity` were refused on every push, because Gemini invented plural forms (`set_few`,
   `expires_other`) beside keys that only look like plurals.
   - `_scripts/translate_sections.rb` now drops any key the English doesn't have (beyond the
     allowed `_few` forms), and a refusal names the key and the problem.
   - Overrides are checked only against their own file, which ends 6 false warnings per run.
   - The three sections have since translated.

## Other changes

**Calendar**
- **#348:** sheet charts read tab dates as day/month when the tab names show it.
- **#350:** the calendar page's event cards are bolder and closer to the Discord cards, and
  titles drop their own "[TAG] " (`shownTitle`, shared with the bot).
- **#351:** the bot recognises an event's type by its title too (`typeOf` and the `match`
  lists in `_data/event_types.yml`), so untyped events get their picture.

**Dashboard**
- **#361:** Compare can pick "Average (everyone)": everyone with points in the columns shown,
  with names that have none left out (as for the bottom 5).
- **#362, #364:** fullscreen for a chart or table: the browser's own fullscreen, or the window
  on iPhones. Back closes it (one `history.pushState`; checked that the dashboard isn't
  reloaded, since Turbo is off there). The info box is pinned to the foot of the screen.

**Code layout (#358, #359, #360)**
- `docs/API-MAP.md` lists each endpoint, what else it hosts, and each feature's helper files.
  Each endpoint's header says what it hosts.
- Helpers renamed where the name didn't say the job: `_register` → `_alliance_register`,
  `_register_checks` → `_registerbot_checks`, `_calendar_helper` → `_cycle_clock`,
  `_cycle_helper` → `_rotation_schedule`, `_rewards_helper` → `_reward_quota`, `_rank_helper`
  → `_standings`. There's no behaviour change, and all 82 `api/` files were loaded to check
  the imports.
- The architecture page (`test/architecture.md`) is up to date, with drafting-paper
  backgrounds behind the charts.

**Docs:** the roadmap (#357), and this brief.

## Questions for you

1. **Card cache-busting (item 1):** redirect a `v` that doesn't match the current state, or
   is the edge cache plus Vercel's limits enough?
2. **Alliance events:** keep them "unlisted" (readable by anyone who names the alliance), or
   should `?alliance=` need that alliance's sign-in?
3. **Opt-in role IDs (item 4):** check them against the alliance's server when saving?
4. **Anything else in the renames (#359)** you'd name differently, now that `docs/API-MAP.md`
   lists them?
