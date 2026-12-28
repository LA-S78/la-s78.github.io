# API map: which endpoint does what

Vercel's free plan allows **12 server functions**: every file in `api/` whose name doesn't
start with `_` is one (**10 used**, 2026-11-29). So most features don't get an endpoint of
their own: they are an *action* or *query* on an existing one, and their code lives in
helper files (`api/_*.js`, which don't count). This page is the one place that says where
each feature is reached and where its code is. Keep it up to date when adding an action.

Each endpoint's own header comment lists what it hosts too.

## Endpoints

| Endpoint | Its own job | Also hosts |
|---|---|---|
| `/api/state` (GET) | The site's public data: `?scope=all \| alliances \| map \| rewards \| version` | Alliance colours from Discord (`colors`), the Stats tab (`stats`, `stats-players`, `stats-player`), tracker lookups (`tracker`), caravan export for sheets (`caravan-export`) |
| `/api/calendar` | GET: the calendar (events, rotation, milestones) | POST `check-reminders`: **the 5-minute timed job** (cron-job.org): Discord reminders, Top 4 race snapshots, the Stats daily snapshot, Sanctuary skins, spotting renamed alliances; POST `check-lantern`: **the 1-minute Lantern check** (its own cron-job.org job, the same secret): the game's Discord message re-coloured when what it shows changed |
| `/api/manage-event` (POST) | Calendar events: `create`, `edit`, `delete` | `roles` (a server's roles for "ping a role"), `optin` (an alliance's choice for a server-wide event's reminder); the Kingdom War battle's settings |
| `/api/dashboard` | The Alliance Dashboard: GET, and POST `save-widget`, `delete-widget`, `move-widget`, `load-source`, `sync-widget`, `sync-data`, `sheet-tabs`, `sheet-grid` | `?steward=…`: **the Steward tools page** (overview, rename / swap / retire, tidy-up, player lookup, quota…); `?positions`: "My members" on the map; `nominate-link`; the Caravan Rotor (`caravan-add`, `caravan-link`, `caravan-suggest`, `caravan-key-create`, `caravan-key-revoke`); `roster-refresh`; `?me=appearance` and `save-my-appearance`: **a person's own Appearance**; `?map-session` and `map-session-*`: **the planning board**, one per season's map, R4s, R5s and Stewards only (before the Gist is read); `?alliance-plan=2` and `alliance-plan-save`: **an alliance's own Season 2 plan** (its R4s and R5s only); `?usage=1` and `?usage=calibrate`: **the free-plan usage card**, Stewards only (before the Gist is read) |
| `/api/nominate` | Nominations for the reward period | `handout` (the King's console), `?pictures`, Fill from sheet (`sheet-tabs`, `sheet-grid`, `sheet-link`) |
| `/api/proposal` | Planner proposals to the war room (`map`, `alliance`, `blacklist`, `rewards`, `override`; `add`, `buyout`) | **Alliance pictures**: upload, Steward review, removal, and serving (`/alliance-images/<file>`, a rewrite in `vercel.json`); **the game's frames and portraits** (`/game-art/<dir>/<file>`); **the lantern's event pictures for Discord** (`/lantern-pic/<file>`, `_lantern_eventpic.js`; a sticker burning, `/lantern-pic/burn.v3.<id>.webp`, `_lantern_burnpic.js`; spare copies merging, `/lantern-pic/merge.v1.<tone>.<new>.<copies>.<signature>.webp`, `_lantern_mergepic.js`); **new stickers from Steward Tools** (`type: lantern_sticker*`, `?new_sticker=list|approved|<id>`, `_lantern_new.js`) |
| `/api/map-image` (GET) | The territory map as a picture (`?view`, `?mode`) for `/map` in Discord | `?card=`: **the calendar cards** drawn for `/calendar` and reminders |
| `/api/interactions` | The Discord bot: checks Discord's signature, then hands each command or button to its `api/_bot_*.js` file | — |
| `/api/register-alliance` (POST) | `/registerbot`'s portal: links an alliance's Discord server | `lookup`: the server's channels and roles for the form |
| `/api/verify` (POST) | Sign-in with Discord: the 30-day login pass (also the Discord Activity's, `activity: true`, which gets Discord's token back for its SDK). Outside the NAP Discord: a pass from an alliance server's Member Role (`member_role_id`) | `phone: link / claim / renew / cancel / cancel-all`: **the Android widgets app's own read-only key** (`_phone_widgets.js`, page `/widgets.html`; `/api/calendar` takes its token as `X-Phone-Access`) |

## Features, and where their code is

| Feature | Reached through | Code |
|---|---|---|
| Alliance list, map, blacklist | `/api/state` | `_alliances.js`, `_map_state.js`, `_gist.js` |
| Alliance colours | `/api/state?scope=colors` (and inside every answer) | `_role_colors.js` |
| The alliance register and permanent IDs | everywhere | `_alliance_register.js`, `_alliance_ids.js`, `_id_stores.js` and the `_*_ids.js` adapters, `_rename.js`, `_tidy_up.js` |
| Calendar page | `/api/calendar` | `_cycle_clock.js` (cycle and rotation clock), `_calendar_events.js`, `_calendar_ids.js`, `_kw_battle.js`, `_event_optins.js`, `_event_types.js` (built) |
| Event editing | `/api/manage-event` | `_kw_battle.js`, `_event_optins.js`, `_guild_roles.js` |
| Discord reminders | `/api/calendar` POST `check-reminders` | `_reminders.js`, `_calendar_cards.js` |
| `/menu` in Discord (opens the Activity) | `/api/interactions` | `_bot_menu.js` |
| **Translate** on a message in Discord (Apps menu) | `/api/interactions` | `_bot_translate.js` (Claude, the store for the day's copies and the month's spend) |
| `/calendar` in Discord | `/api/interactions`, cards via `/api/map-image?card=` | `_bot_calendar.js`, `_calendar_cards.js`, `_card_fonts.js` (built) |
| Capitol rotation and reward cycle | `/api/state`, `/api/calendar`, `/api/nominate` | `_rotation_schedule.js` (the rotation wheel), `_reward_period.js`, `_reward_quota.js` (quotas), `_rewards_ids.js` |
| Nominations and the King's console | `/api/nominate`, `/nominate` in Discord | `_nominations.js`, `_nomination_assign.js`, `_bot_rewards.js` |
| Top 4 race | `/api/calendar` timed job, buttons in Discord | `_ascension.js`, `_race_ids.js`, `_bot_ascension.js` |
| Stats tab | `/api/state?scope=stats…`, timed job | `_stats.js`, `_stats_ids.js`, `_tracker.js` |
| Alliance Dashboard | `/api/dashboard` | `_dashboard.js`, `_dashboard_ids.js`, `_chart_labels.js`, `_google_source.js`, `_sheet_list.js` |
| Caravan Rotor | `/api/dashboard`, `/api/state?scope=caravan-export`, `/caravan` | `_dashboard.js`, `_caravan_export.js`, `_bot_caravan.js` |
| Steward tools page | `/api/dashboard?steward=…` | `_steward_tools.js` |
| Costs (Steward card) | every `api/` function (`withUsage`), every store command (`store()`), `/api/dashboard?usage`; the day's totals: POST `/api/calendar` `save-costs`, from `.github/workflows/costs.yml` (`_scripts/collect_costs.mjs`) | `_usage.js`, `_usage_steward.js`, `_costs.js` (browser: `js/usage-card.js`) |
| A person's Appearance on every device | `/api/dashboard?me=appearance`, `save-my-appearance` | `_appearance.js` (browser: `js/appearance-sync.js`) |
| Alliance pictures | `/api/proposal` | `_alliance_images.js`, `_images_ids.js` |
| Players' frames and portraits | `/api/proposal` (`/game-art/…`) | `_game_art.js`, `_frames.js` |
| The tip jar (Support page, Ko-fi) | `/api/proposal` (`?tip_jar=1` the total, `POST ?kofi=1` Ko-fi's webhook) | `_tip_jar.js` |
| Lantern event pictures (Discord) | `/api/proposal` (`/lantern-pic/…`) | `_lantern_eventpic.js`, `_lantern_burnpic.js` (burn animations), `_lantern_mergepic.js` (merge animations, signed names) |
| Lantern burns and merges told in the game's channel | `/api/dashboard` (the page's `lantern-burn`, `lantern-merge`), `/api/interactions` (the buttons) | `_lantern_announce.js` |
| New stickers (Steward Tools) | `/api/proposal` (`?new_sticker=`, `type: lantern_sticker*`) | `_lantern_new.js` (also edits of stickers in the game and undos: `edit: <id>`, `type: lantern_sticker_undo`; a sent one's details changed: `type: lantern_sticker_meta`; Claude's optional check before sending: `type: lantern_sticker_check`, `_sticker_review.js`); `_scripts/add_stickers.py`; `_sticker_hero.js` (`type: lantern_sticker_hero`: which hero a picture shows, for a hero sticker's rarity; the list is `js/lantern-heroes.js`) |
| Proposals and their review | `/api/proposal`, buttons in Discord | `_bot_proposals.js`, `_accept_proposal.js`, `_standings_proposal.js` |
| The planning board (Discord Activity) | `/api/dashboard?map-session`, `map-session-*` | `_map_session.js` (Upstash Redis, copies in the Gist's `map-boards.json`; live updates through Ably: `_board_push.js`, `?map-session=token`; turn pings: `_board_pings.js`, channel chosen at `?steward=board-pings` / `board-pings-save` in `_steward_tools.js`, card `js/board-pings.js`; browser: `js/map-session.js`, `js/ably.js` (`@ably/pubsub-device`)) |
| Alliance plans (private to each alliance's R4s and R5s) | `/api/dashboard?alliance-plan=2`, `alliance-plan-save` | `_alliance_plans.js` (Gist `alliance-plans.json`; browser: `js/map-alliance-plan.js`) |
| Keep the Lantern Lit (WLO's game) | `/api/interactions` (`/fire`, `/stickers`, `/fire-stats`, `lantern:` buttons), `/api/dashboard?lantern`, `?lantern=round`, `?lantern=push`, `lantern-rarity` (Stewards: rarities worked out now, from Sticker art), `?lantern=access` and `lantern-access` (Stewards: who may play on the website, `_lantern_access.js`, card `js/lantern-access.js`), `lantern-device` (phone alerts: a device saved or forgotten, `_lantern_alerts.js`, Web Push by `_web_push.js`, shown by `sw.js`), `lantern-stoke`, `lantern-claim`, `lantern-catch`, `lantern-give`, `lantern-buy`, `lantern-title`, `lantern-goal`, `lantern-flame`, `lantern-look`, `lantern-shield`, `lantern-search`, `lantern-chip`, `lantern-dry`, `lantern-kindling`, `lantern-wish`, `lantern-reroll` (on hold since 2026-12-19), `lantern-burn`, `lantern-merge`, `lantern-alt`, `lantern-altshow`, `lantern-test`, `lantern-theme` | `_lantern.js` (rules and store, Upstash Redis `ln:`; the message recoloured by the 5-minute check in `calendar.js`), `_lantern_stickers.js` (the set), `_lantern_rarity.js` (rarity from might, once a day, from the tracker: WLO's list and each guest alliance's; players followed by their private tracker ID, kept in `ln:…uids`), `_bot_lantern.js` (the message, replies and album), `_lantern_book.js` (the album as a book picture, R2), `_lantern_profile.js` (the profile card, R2), `_lantern_round.js` and `_lantern_sparks.js`/`_lantern_sparkpic.js` (the spark round, S2; on the page too, S4b, its news through Ably's `lantern:` channel, `_board_push.js`, which also carries the beacon after each stoke, drop and claim, `announceBeacon` in `_lantern.js`), `_lantern_shop.js` (the Hearth's shared upgrades, the Ember Market's boosters, S3b, and the Wandering Trader's weekly goal), `_lantern_titles.js` (titles: level, earned, bought and the Wandering Trader's; the shop's Titles), `_lantern_events.js` (events: the gale, the oil thief, the supply caravan and damp wood, rolled at the 5-minute check, kept on the beacon), `_lantern_looks.js` (frames and album covers, pictures in `images/lantern/looks/`, in each flame colour in `looks/<colour>/` from `_scripts/lantern_looks_colours.mjs`), `_lantern_flames.js` (flame colours; pictures from `_scripts/lantern_flames.mjs` in `images/lantern/flames/`), `_lantern_stats.js` (the leaderboards of `/fire-stats`: sorted sets per day, week and month), `_lantern_engage.js` (the temporary engagement tracker: counts per day by website, Activity and Discord, read by Stewards at `?lantern=engagement`, paused unless resumed there with `&set=on`; `&hold=on|off` sets the sticker timing switch, `revealDrop` in `_lantern.js`; the answer's `drops` is the drop timing log, `logDrop`/`readDropLog`, written through `followDrop`; card `js/lantern-engage.js`), `_lantern_notice.js` (what a player is told about their own stoke, claim or help with an event: one wording for Discord's private reply and the page's toast, which gets it as `notice`), `_lantern_page.js` (the page; browser: `js/lantern.js`, `js/lantern-sparks.js`); pictures in `images/lantern/` (themes in `christmas/`, `newyear/`, each scene two layers, `scene-base.webp` and `scene-light.webp`, and the message's pictures `post-*.webp`, all from `_scripts/lantern_flames.mjs`; season dates from `js/theme-init.js` via the build, `_seasons_data.js`) |
| Territory map picture | `/api/map-image` | `_map_svg.js`, `_centroids.js`, `_cities_data.js`, `_font_data.js` (built) |
| Sanctuary skins (map game view) | timed job, `/api/dashboard` | `_skins.js` |
| Registering an alliance's server | `/api/register-alliance`, `/registerbot` | `_registerbot_checks.js`, `_bot_register.js`, `_bot_schema.js` |
| NAP standings (`/rank`) | `/api/interactions` | `_bot_rank.js`, `_standings.js` |
| Sign-in and roles | `/api/verify`, the bot | `_tokens.js`, `_member.js` (who a Discord user is: alliance, rank, game roles), `_session_fresh.js` (a pass's rank checked again once a day), `_bot_roles.js`, `_officer_roles.js`, `_stewards.js`, `_lantern_access.js` (who may play the Lantern on the website: WLO server roles, `wr` in the pass) |
| Translations of server messages | everywhere | `_messages.js`, `_generated_translations.js` (built), `_command_text.js` |
| Posting to Discord | everywhere | `_discord_send.js`, `_after_response.js` |
| Test site copy | `/devupdate` | `_bot_devupdate.js`, `_test_copy.js` |

Files marked *built* are written by `_scripts/build.rb`; don't edit them by hand.
