# How to…

Step-by-step recipes for common changes. For background on *why* things work this
way, see [`DECISIONS.md`](DECISIONS.md). For setup, see the [README](../README.md).

**The golden rule:** edit the *source* files listed here, never the generated ones
(`guides/`, `collections/`, `_site/`…). Generated files are rebuilt every time and
your edits would vanish. Git ignores them, so they never show up as changes.

- [Preview your changes](#preview-your-changes)
- [Fix text in one language](#fix-text-in-one-language)
- [Change English text that is already translated](#change-english-text-that-is-already-translated)
- [Add a new guide](#add-a-new-guide)
- [Add a UI label](#add-a-ui-label)
- [Add or change text in a tool](#add-or-change-text-in-a-tool)
- [Change styles (CSS) safely](#change-styles-css-safely)
- [Add or change an alliance](#add-or-change-an-alliance)
- [Add a Discord command](#add-a-discord-command)
- [Stay within the free limits](#stay-within-the-free-limits)
- [The Last Asylum Tracker key](#the-last-asylum-tracker-key)
- [Set up alliance images (once)](#set-up-alliance-images-once)
- [Get a change onto the live site](#get-a-change-onto-the-live-site)
- [When the build check fails](#when-the-build-check-fails)

---

## Preview your changes

```bash
bundle exec ruby _scripts/build.rb --lang=en --serve   # quick: one language, ~2 seconds
bundle exec ruby _scripts/build.rb --serve             # everything + the same checks as GitHub
```

Open the address it prints (http://localhost:4000/en/), stop with **Ctrl+C**, and run
it again after each edit. Live data (map colours, rewards, calendar) comes from the
`/api/` server functions, which only run on Vercel, so those parts show errors locally.

---

## Fix text in one language

**Guide text** lives in `_source/<guide>.md`. Each file holds every language, split
into blocks that start with a marker line:

```
=== guide--de--strategy--sanctuary ===               ← the German guide's settings
=== pane--de--strategy--sanctuary--01--strategy ===  ← German section 1
=== pane--de--strategy--sanctuary--02--prereqs ===   ← German section 2
```

Find the block with the right language code (`de`, `en`, `es`, `fr`, `it`, `ru`,
`tr`, `uk`), edit the text below its `---` settings, and leave the marker lines and
settings alone.

| Text you want to fix                         | File                                   |
|----------------------------------------------|----------------------------------------|
| Guide or page content                        | `_source/<name>.md`                    |
| Menu labels, page titles, search placeholder | `_data/<lang>/ui.yml`                  |
| Home page and alliance page wording          | `_data/<lang>/content.yml`             |
| Home page tiles (which, order, who sees them) | `_data/home_tiles.yml`                |
| Server rules                                 | `_data/<lang>/rules.yml`               |
| Survival Battle schedule                     | `_data/<lang>/survival_battle.yml`     |
| Discord bot messages                         | `_source/bot.md` (the `<data lang="…">` block) |
| Reward chest names                           | `_source/rewards.md`                   |

---

## Change English text that is already translated

The Gemini translation only runs once, when a guide is first added. After that,
editing the English block does **not** update the other 7 languages.

For now, either:
- edit each language's block yourself (ask Claude or Gemini to translate the
  changed sentence), or
- for a big rewrite, re-create the whole guide as a draft (see the next recipe),
  which re-translates every language from scratch.

A better way is an open question in `DECISIONS.md`.

---

## Add a new guide

**1. Write the English draft** as `_source/<id>_en.md`, where `<id>` is a short
lowercase name with no spaces (e.g. `farming`). Copy this template:

```
=== guide--en--strategy--farming ===
---
layout: guides
title: "Farming Guide"
subtitle: "Resource Farming"
active_nav: guides
guide_id: "farming"
nav_links:
  - name_key: "farming_basics"
    url: "#basics"
  - name_key: "farming_routes"
    url: "#routes"
---

=== pane--en--strategy--farming--01--basics ===
---
title: "The Basics"
nav_id: "basics"
parent_guide: "farming"
lang: "en"
order: 1
---

Your text here, in Markdown. **Bold**, lists, > quotes and images all work:

![Alt text](/images/guides/farming-map.jpg)

=== pane--en--strategy--farming--02--routes ===
---
title: "Best Routes"
nav_id: "routes"
parent_guide: "farming"
lang: "en"
order: 2
---

More text here.
```

What to change:
- `strategy` in every marker is the category: `strategy`, `events` or `shops`.
- `farming` everywhere is your `<id>`. It must be the same in the markers,
  `guide_id` and every `parent_guide`.
- Each pane (section) needs its own marker, `nav_id`, and `order` (1, 2, 3…).
- Each `nav_links` entry is a tab in the guide's top menu: `name_key` is
  `<id>_<nav_id>`, and `url` is `#` plus that pane's `nav_id`.
- Images go in `images/guides/`. Keep them under 500 KB (save as `.jpg` or `.webp`). Give
  them `class="blueprint-img"`: tapping one then opens it full size (the site's shared picture
  viewer, with Close and Download), with nothing else to add. Several side by side:
  `<div class="guide-shots">` around them.
- A guide made from an English graphic: cut the game screenshots out (no words in them) and
  write the words as text, so every language can read them. Where the sheet's arrows or
  handwriting touch a screenshot, `tools/guide-graphics/clean_annotations.py` shows how to
  remove them by colour and shape instead of cropping into the picture. Map markers can be shown in their
  colours with `<span class="map-pin is-red" aria-hidden="true"></span>` (also `is-bright-red`,
  `is-light-red`, `is-blue`, `is-white`, `is-yellow`).
- Don't use code blocks (lines starting with three backticks): the build removes them.

**2. Add a card to the Guides page** in `_data/guide_directory.yml`, under the same
category. Copy a neighbouring entry and change `key` and `url`:

```yaml
  - key: "farming"
    url: /LANG_CODE/guides/farming.html
    icon: |
      <path d="M12 2v20M2 12h20" />
```

The icon is SVG drawing code; copy one from a similar card, or pick one at
https://lucide.dev (open an icon, copy the `<path …>` lines).

**3. Add the card's label** to the `guides:` section of **all 8**
`_data/<lang>/ui.yml` files (this one is not translated automatically):

```yaml
guides:
  farming: "Farming Guide"     # in _data/de/ui.yml: farming: "Farm-Leitfaden"
```

**4. Preview it:** `bundle exec ruby _scripts/build.rb --lang=en --serve`, then open
http://localhost:4000/en/guides/farming.html. Before translation, the tab labels and
header subtitle may be blank; they are filled in automatically from your pane titles
once the draft is translated.

**5. Publish it** (see [below](#get-a-change-onto-the-live-site)). When the change
reaches `main`, GitHub Actions translates the draft into all 8 languages, saves it as
`_source/farming.md` and deletes `farming_en.md`. Only **one** `_en` draft is
translated per push, so add guides one at a time.

The translation also checks that the section titles (which label the tabs), the
subtitle and the pictures' `alt` descriptions came back translated; anything still in
English is sent to Gemini again on its own.

**Titles still in English in an older guide, or a section wrong in one language?**
Open **Actions → Fill missing translations → Run workflow**, type the guide's id
(e.g. `kill_event`) and run it. Sections that don't match the English (a different
section in their place, or missing) are translated again from the English, leftover
English is translated, the site is built and checked, and a pull request opens to check and
merge. That pull request's usual check shows as failed with no jobs: GitHub doesn't run it
for pull requests a workflow opens. The workflow's own build check stands in for it.

---

## Add a UI label

1. Add the key to **`_data/en/ui.yml` only**, in the section that fits:
   ```yaml
   search:
     guides: "Search guides..."
     events: "Search events..."      # ← new
   ```
2. Use it in a page or include:
   ```liquid
   {{ site.data[site.active_lang].ui.search.events }}
   ```
3. Merge. GitHub translates the new and changed lines into the other 7 languages, as for the tools' text ([Add or change text in a tool](#add-or-change-text-in-a-tool)).
   Until then, other languages show **nothing** for a new key (ui.yml has no English
   fallback), so preview in English. Use `content.yml` instead of `ui.yml` for longer page
   wording.

The exceptions are `guides:` and `nav_anchors:`: the guides fill those themselves (guide
titles and tab names, from their own translations), so a guide card's label is still added
to all 8 files by hand (see "Add a new guide").

---

## Add or change text in a tool

The tools (Alliance Dashboard, editors, cards…) take their words from
`_data/en/tools.yml`. **Edit only the English file**; the other 7 languages are
translated automatically when your change reaches `main`.

1. Add or change the text in `_data/en/tools.yml`, in the section it belongs to:
   ```yaml
   caravan:
     title: "🐪 Caravan Rotor"
     new_week: "🔄 New week"       # ← changed or new
   ```
   Keep `{placeholders}` such as `{name}` or `{n}`: the page fills them in. For singular
   and plural, use two keys ending in `_one` and `_other`.
2. Use it: in a page `{{ "caravan.new_week" | t }}`; in a script `t('caravan.new_week')`
   (the page's front matter lists the sections its scripts use: `strings: [caravan]`).
3. Merge. GitHub asks Gemini for the new and changed **lines**, showing it the whole section
   (`caravan:` here) so each line keeps its context, saves `_data/<lang>/tools.yml` and builds. Until then, and if a translation
   fails, that line shows in English
   (or keeps its earlier translation) and is asked for again on the next push.
   When Gemini refuses or can't answer, Claude translates the rest
   ([Turn on Claude as the translator's backup](#turn-on-claude-as-the-translators-backup-once)).

To fix one translation by hand, correct its line in `_data/<lang>/tools.yml` (or `ui.yml`,
`server.yml`), keeping the same `{placeholders}`. It stays until the English line changes; then
Gemini translates it again, with your wording in front of it. A fix that must outlast even
that goes in `_data/translation_overrides.yml` (language → section → key): it's laid over the
translation on every push, so check it whenever its English changes.
A game term that should always read the same goes in `_data/terminology.json` instead: under
`enforced_terms` for the whole site, or `lantern_terms` for the Lantern's own words (sent only with
the Lantern's page, Discord, sticker and command text). Adding one doesn't change lines already
translated: correct those by hand.
Keep sections to about 25–60 strings. To see what would be sent, run
`ruby _scripts/translate_sections.rb --check`.

**Messages from the server** (errors and confirmations the site's `api/` sends back, such
as "Sign in with Discord…") work the same way, from `_data/en/server.yml` (sections start
with `api_`). In the code, write `say('api_dashboard.chart_removed')` (or
`say('api_dashboard.no_rank', { tag })`) from `api/_messages.js`, and wrap a new endpoint's
handler in `inLanguage(req, …)` so it answers in the page's language (the page sends it
in an `X-Site-Lang` header, added by `js/i18n.js`). Technical messages for administrators
(server set-up, raw Discord errors) can stay as plain English text. The Discord bot works the same way:
its text is in `server.yml` sections starting `bot_`, and `api/interactions.js` already
answers in the user's Discord language, so a bot module only needs `say()`. A new slash command's description,
option descriptions and choice names also go in `server.yml` under `bot_commands` (word for
word as in `.github/discord.json` or `api/_bot_schema.js`), so the command picker shows
them translated; keep them under 100 characters.

---

## Change styles (CSS) safely

Styles live in `_css/style/` (every page) and `_css/portal/` (Discord tool pages and the calendar),
one small numbered file per section. See [`_css/README.md`](../_css/README.md) for how
they're joined and why the order matters.

**For a deliberate visual change** (new colours, a new component), preview it:
`bundle exec ruby _scripts/build.rb --lang=en --serve`, and check it in all three
themes (click the lantern) and on a narrow window.

**For a clean-up that should change *nothing* visible** (removing unused CSS, tidying,
reorganising), prove it with the visual diff tool:

1. First time only:
   ```bash
   cd tools/visual-diff && npm install && npx playwright install chromium && cd ../..
   ```
2. Compare your working copy with `main`:
   ```bash
   node tools/visual-diff/run.mjs --base main --quick   # ~2 min: default theme, desktop
   node tools/visual-diff/run.mjs --base main           # ~10 min: every theme, phone + desktop
   ```
3. Read `tools/visual-diff/output/report.md`. "No differences" means every element on
   every page looks exactly the same. Otherwise it lists each changed property
   (e.g. `padding-bottom: 15px -> 0px`), with before/after/diff screenshots in the
   same folder.

Pixel-only "rendering wobble" listed separately is normal (blur effects); it doesn't
fail the check. Details and limits: [`tools/visual-diff/README.md`](../tools/visual-diff/README.md).

---

## Use an emoji from 2020 or later

Windows 10 stops at the emojis of 2019 and shows a newer one (like the coin 🪙) as an empty box. The
site carries its own small font with the newer ones it uses: 🩵 🩷 🪙 🪵 🪶 🫳. To use another:

1. Check its version on emojipedia.org. Emoji 12.0 or older needs nothing.
2. Get the font again with every character in the list plus the new one: open
   `https://fonts.googleapis.com/css2?family=Noto+Color+Emoji&text=<all of them>` in Chrome, and save
   the `.woff2` file it names over `images/fonts/new-emoji.woff2` (Noto Color Emoji, SIL Open Font
   License).
3. Add its code to both `unicode-range` lines in `_css/style/05-base-variables-themes.css`.

Discord draws its own emojis, so its messages don't need this.

---

## Add or change an alliance

| What                                  | Where                                          |
|---------------------------------------|------------------------------------------------|
| Rank, name, academies, blacklist, colour | The live data (`map-state.json` in the Gist). Change it on the Alliance page, which sends a proposal to Discord for Steward approval |
| The alliance's own Discord server     | Its R5 runs `/registerbot` in Discord. The alliance's tag must already exist in the live data (`map-state.json`), so add the alliance first. Later command updates reach member servers with `/registerbot action:sync` |
| Members who aren't in the NAP Discord | On the `/registerbot` portal, pick the alliance's **Member Role** (optional). Whoever holds it in the alliance's server can sign in to the website as its member (also NAP members with no alliance role; a NAP alliance role always wins); its officers get R4. Leave it empty to let only NAP Discord members sign in |
| Fallback colour, Discord role setting, starting rotation | **`_data/alliances.yml`**, the one list in the code: `colors` (used when an alliance has no colour of its own), `role_settings` (the Vercel setting `DISCORD_<name>` holding the alliance's role ID in the NAP server, for sign-in and map colours) and `starting_rotation`. Add the Vercel setting too |

Rewards and Capitol rotation logic also depend on alliances. Read the "Rewards" entry
in `DECISIONS.md` before changing anything there.

---

## Add a Discord command

Discord commands touch live leadership tools, so get the change reviewed (by Gemini
or Claude) before merging. The pieces:

1. **Register it with Discord:** add the command's definition to
   `.github/discord.json`, under each server profile that should have it (`owner`,
   `nap`, `wlo`). Pushing a change to this file automatically updates Discord
   (`.github/workflows/discord_commands.yml`).
2. **Make it do something:** write a handler, `export async function handleYourCommand(ctx)`,
   in the `api/_bot_*.js` module it belongs to (or a new one), and add it to the
   `COMMANDS` table at the top of `api/interactions.js`. `ctx` holds what every command
   gets (`res`, `interaction`, `options`, `userId`, `lang`, `t`…); look at `/sb` in
   `api/_bot_info.js` for a short example. Discord gives up after **3 seconds**, so slow
   work needs a deferred reply. Buttons work the same way, in the `BUTTONS` table.
3. **Alliance servers:** if registered alliance servers should get it too, add it to
   `ALLIANCE_COMMANDS_SCHEMA` in `api/_bot_schema.js` (one list, used by both
   `/registerbot` and the website's registration).
   A command on a message (the **Apps** menu, like Translate) is `{ name: 'Translate', type: 3 }`:
   no description or options; it gets the message in `interaction.data.resolved.messages`.
4. **Translated replies:** put the message text in `_source/bot.md` (all 8 language
   blocks) and read it via `getBotStrings(lang)`.

---

## Set up the Discord Activity (once)

The site's menu can open inside Discord as an **Activity** (`portal/activity.html`). It
uses the site's existing Discord app (the one the website's sign-in uses), so there's
nothing new to pay for or host. In the [Discord Developer Portal](https://discord.com/developers/applications),
open the app, then:

1. **Activities → Settings:** turn on **Enable Activities**. Discord adds a **Launch**
   command for the app (it shows in the app launcher, the rocket button by the message box).
2. **Activities → URL Mappings:** a root mapping, prefix `/`, target `la-s78.app`. Discord
   loads the site through its own address (`<app id>.discordsays.com`); the site's root
   page sends Discord's launch on to the menu, in the person's language.
   Add two more, for pictures from other sites (an Activity may only load from its own
   address; `js/activity-frame.js` sends them through these):

   | Prefix | Target |
   | --- | --- |
   | `/discord-cdn` | `cdn.discordapp.com` (Discord profile pictures) |
   | `/game-images` | `phs-image.globallap.com` (players' pictures from the game) |
3. **OAuth2 → Redirects:** add `https://127.0.0.1` if no redirect is listed (Discord asks for
   one, though an Activity's sign-in never goes to it); the website's own redirects stay.
4. **Activities → Settings → Supported platforms:** tick Web, iOS and Android.

Then open it from the app launcher in a server where the bot is. Discord signs the person in
(they're asked once to allow it), and the menu shows the tools for their role, Stewards
first. Tools open inside the Activity with a **Portal** button to come back. `/menu` opens it
straight from a command: the main servers get it when this change reaches `main` (the
Discord commands workflow), alliance servers when a Steward runs `/registerbot` → Sync All
Registered Servers. Without step 1, Discord answers `/menu` with "This interaction failed".

## Set up planning together (once)

The planning board (planning the map together in the Discord Activity) lives in a small store,
**Upstash Redis**, added through Vercel (set up 2026-12-14):

1. Vercel → the project → **Storage** → Marketplace → **Upstash for Redis** → plan **Free**,
   region **Washington, D.C. (East)**, **Eviction off** (boards expire by themselves; with
   eviction on, a full store could wipe a board mid-way).
2. **Connect** it to the project for **Production** and **Preview** (Preview is dev.la-s78.app),
   with **Sensitive** on and the Connection Name **empty**, so the settings are
   `KV_REST_API_URL` and `KV_REST_API_TOKEN` (`UPSTASH_REDIS_REST_URL` / `_TOKEN` work too).
3. They reach the site on its next deployment.

One database serves both sites: every key starts with `ms:live:` or `ms:dev:`, set by the
deployment itself. Boards stop at a monthly limit (`CAPS` in `api/_map_session.js`), which follows
the plan chosen on the **Costs** card (Steward Tools, Site tab, "Upstash: its plan and real
figure"): 470,000 commands on the free plan (it has 500,000 a month, dev's included), or
2,500,000, about $5, on pay as you go. No new board opens a little before that (420,000 or
2,400,000). **Choose the plan Upstash is really on**: on the free plan, a higher limit could stop
the game's store too.

**Season 2's board is always open.** It opens by itself, on Free pick, when an R4, R5 or Steward
looks at Season 2's map. Instead of closing it, a Steward presses **Start again**: the old board
is copied and a new one opens, from the live map or the last closed board. The rest of this
section, opening and closing, is Season 1's.

To use it (step 6a, docs/STANDING-BOARD-PLAN.md): open the Territory map in the Activity as a
Steward, press **Plan together**, choose where to start from (the live map, or the last closed
board), how alliances pick (Rounds, Free pick or Steward's call) and the limits, and press
**Open board**. There is one board for each season's map, for the whole server, and it **stays
open until a Steward closes it**: R4s and R5s drop in on their alliance's turn, tap an unclaimed
square and press **Pick** in the card below the map. Members don't see it: they get the regular
maps. Turns can last minutes (planning together live) or 1 to 24 hours (alliances in other time
zones); a turn whose time runs out passes on even when nobody is looking. A mistake? **Undo**
takes back the latest pick or change (press again for the one before); **Pause** stops picks
and the turn timer while you sort something out, and **Resume** carries on. When the board is
ready, **Submit Plan** sends it as a Season 2 map proposal in Discord, approved like any other;
the board stays open, so a rejected proposal loses nothing. **Close board** keeps a copy in the
Gist (`map-boards.json`, made once a day too while it's open), so a Steward can carry on from it.

**How many people:** Discord sets no limit on an Activity; the only limit is the voice
channel's (none by default, at most 99 when one is set). Ours is the store's month: an open
page checks often while things happen (roughly 1,400 commands an hour) and slows to once a
minute when nothing changes (about 200 an hour, with who's here every 2 minutes), so a board left open costs little while it's
quiet. Busy live planning with 25 people for an hour is about 35,000. With live updates (below)
an open page checks only every 5 minutes, so the store is hardly used.

### Live updates through Ably (once, step 6b)

With Ably (a realtime service, free plan) the server sends every change to the open boards at
once, instead of each page asking every few seconds. Without it, everything still works: the
pages just keep checking. A small green dot by the season's name in the board's bar means live
updates are on.

1. Sign up at ably.com (the free plan), with whichever login you will keep: your own email or
   Google, or the website's GitHub account if you keep that one long-term. Turn on two-factor
   sign-in, and invite a second trusted Steward as an admin if you can.
2. Create two **apps**: one for the live site (for example "LA-S78 live") and one for
   dev.la-s78.app ("LA-S78 dev"), so test boards never reach live pages.
3. In each app → **API Keys** → **Create a new API key**, named "planning board", with the
   capabilities **Publish**, **Subscribe** and **Presence**, for all channels, or if you limit
   them, for both `board:*` (the planning board) and `lantern:*` (Keep the Lantern Lit's live
   updates). Copy the whole key (it looks like `xxxxxx.yyyyyy:zzzzzzzz`), with no quotes.
4. Vercel → the project → **Settings** → **Environment Variables**: add `ABLY_API_KEY`,
   **Sensitive**, with the live app's key for **Production** and the dev app's key for
   **Preview**. The keys reach the sites on their next deployment.
5. Discord Developer Portal → the app → **Activities** → **URL Mappings** → add a mapping:
   prefix `/ably`, target `main.realtime.ably.net`. Without it, live updates can't connect inside
   the Activity (the board keeps checking instead).
6. Check: open the Territory map in the Activity as a Steward, open a board, and look for the
   green dot by the season's name. Ably's dashboard (the app → **Stats**) shows the messages and
   connections. Steward Tools' Lantern engagement card also says "Live updates: on" or "off"
   (off: no usable key, so the game's pages only check every 30 seconds and see stickers late),
   with the name of the key in use, to compare with Ably's **API Keys**. If Ably refuses the
   key, Vercel's logs (search `Push (`) give Ably's code: **40160** the key may not use that
   channel (check its channels include `board:*` and `lantern:*`), **40101** or **40400** the
   key itself is wrong or revoked (copy it again into Vercel, then redeploy), **40161** a
   channel rule wants every sender named (the server names itself `la-s78-server` since
   2026-12-20, so this should no longer appear; if it does, look under the Ably app's
   **Settings → Rules** for an "Identified" rule on `board` or `lantern`).
   The game page itself says whether *its* connection works: open **Info ›** under the Stoke
   button for "Live updates: on", "connecting…" or "off (code and reason)". Off there with the
   server's line on means the page can't listen: **channel: 40160** means the Ably key itself
   may not *subscribe* on `lantern:*` (a page's token can't have more rights than the key: in
   Ably → the app → **API Keys** → the key's settings, give `lantern:*` Subscribe as well as
   Publish), **40161** points to the channel rules; **80017** alone is only the page closing its
   own connection (the reason before it is kept); **40168** "not compatible with your account,
   which uses MAU" means `js/ably.js` is an old Ably library: rebuild it from the newest
   `@ably/pubsub-device` (its header says how); a network or browser block shows
   as Ably's 80000s codes. While off, the page checks every 30 seconds and the live feed, instant
   stickers and background alerts don't work.

The free plan allows 6 million messages a month and 200 connections at once; a change sent to
10 open pages is about 10 messages. Never put the key in GitHub or the code: Vercel only.

### Turn pings in Discord (once, step 6c)

When an alliance's turn starts on the planning board (Rounds or Steward's call; not Free pick,
not while paused), the bot posts in one channel of the NAP Discord server: "@MIA, it's your pick
on the Season 2 planning board", when the turn ends (in each reader's own time) and two buttons:
**Open in Discord** starts the Activity on the board, **Open on the website** opens it on
la-s78.app's Territory map. The Steward can turn pings off for a board
in its rules ("Ping each turn in Discord").

1. On the NAP Discord server, make (or choose) a text channel that **only R4s, R5s and Stewards
   can see**: Discord only notifies people who can see the channel, so members aren't pinged.
2. In that channel's permissions, give the bot **View Channel**, **Send Messages** and **Mention
   All Roles** (or make the alliances' tag roles mentionable).
3. Each alliance's tag role on the NAP server is found from its Vercel setting (`DISCORD_MIA`
   and so on, as the sign-in uses), or else by its name (`MIA` or `[MIA]`). An alliance with
   neither is named in bold, without a ping.
4. Steward tools page → **Planning board pings** → choose the channel → **Save**. The bot says
   hello there first; if it can't, nothing is saved and the card says which permissions to give.
   Choose **No pings** to stop them.
5. Boards take the channel when they're opened: close and reopen an open board to start its
   pings.

On dev.la-s78.app the pings go to the test channel and mention nobody, as every test message.

### Try the planning board with people (step 6a)

For the longer test across time zones (a board open for a day or two, with pings and live
updates), work through the checklist in `docs/BOARD-TIME-ZONE-TEST.md`.

The Activity opens the live site (its URL mapping is `la-s78.app`), so a real test is a real
board: start it again on Free pick at the end, and a test proposal is simply rejected.

1. In a voice channel, a Steward starts the Activity and opens **Territory map**; two or three
   R4s/R5s from different alliances and one member join it, at least one on a phone and one
   on a computer.
2. Steward: on Season 2, **Join** → **Start again** → the live map, Rounds, 1 pick a turn, a
   2-minute timer. The R4s and R5s should see the bar within a few seconds, with the map in
   fullscreen, and "N here" should count them; the member should see only the regular map.
   Someone who presses Exit should stay out of fullscreen.
3. Each alliance picks a square on its turn; other alliances can't. Try **Skip turn**, give a
   turn by tapping an alliance in the order, **Undo** and **Pause** / **Resume**.
4. On a phone: turn it sideways, and try fullscreen both ways. Nothing should be hidden under
   Discord's buttons at the top, and every button should be easy to tap.
5. Look at **Live**, **My plan** and (R4/R5) **Alliance plan**, then back to **Board**.
6. Everyone leaves the Activity. A while later, an R4 opens it again: the board is still there.
   With live updates set up, everyone should see the green dot, and each pick should show on the
   other screens straight away.
7. Steward: **Rules** → a 1-hour timer. Leave it for a few hours: the log should show the turns
   that ran out, one an hour, and the right alliance's turn now.
8. Steward: **Submit Plan**, then reject the proposal in Discord: the board stays. **Start
   again** from the live map (the squares are gone), then **Start again** from the last closed
   board: they are back.

Note what looked wrong and on which device, with a screenshot if you can, for the next fixes.

## Post Keep the Lantern Lit (WLO, once)

The game lives in one message in WLO's server (plan: `docs/LANTERN-PLAN.md`).

1. In WLO's server, give the bot these permissions in "🗨️・general": View Channel, Send
   Messages, Embed Links and Read Message History.
2. In that channel, an R5 or a Steward types `/fire`. The bot posts the beacon with its buttons,
   icons only: 🔥 stoke, ✨ claim (while a sticker waits), 📖 my album, 🌐 the journal (the
   website) and 🔄 refresh. That channel is now the game's: anyone there can type
   `/fire` to bring the message back to the bottom when it's buried (the old one is
   deleted). Elsewhere, `/fire` tells players where the game is; an R5 or Steward typing it
   in another channel moves the game there. (Discord's own setting, Server Settings →
   Integrations → the bot → `/fire`, can also limit which channels show the command.)
   The message's colour says what to do: green, stoke it; orange, wait for the cooldown;
   charcoal, the fire is out and anyone can relight it (it can take up to 5 minutes to change;
   **🔄 Refresh** under the message brings it up to date at once).
3. Anyone can type `/fire action:📖 My album` (or press 📖) to see their own
   stickers, privately, as a picture of the field journal; ◀ ▶ turn its pages. (If the
   picture can't be drawn, the album comes as a list instead.) **Profile** under the book (or
   `/fire action:👤 My profile`) shows their card: level, title, stokes, stickers and
   their place in WLO. Both stay private unless the player presses **📣 Share**: the page
   or card they're looking at is then posted as a new message for everyone in that channel,
   and their private copy disappears. A shared album keeps ◀ ▶ and **Profile**, a shared card
   **Album** (no shop, coins or Share), and anyone can press them to turn that message.
   **`/stickers`** opens the same album; its **user** option shows someone else's, and turning
   **hidden** off posts it for everyone (it's private unless turned off). Someone else's
   album, or a public one, has their ◀ ▶ and Profile only.
   **`/fire-stats`** posts the leaderboards (turn **hidden** on to see them privately): two
   menus under it pick the stat (stickers found, Shiny found, stokes, stickers snatched) and
   the time (today, this week, this month, all time; days, weeks from Monday and months follow
   UTC). A sticker counts as snatched when someone else pressed Claim within a minute of its
   claim; it counts once, for whoever claimed it. `/stickers` and `/fire-stats` work in the
   game's channel (Stewards anywhere), like the album.
   When the fire has burned for 1, 2, 3 and 5 days, then every further 5, the bot posts a card
   there with a **Claim** button, for whoever stoked it 5 times since the last one. It pings
   nobody. My album, Profile and the website's Fire tab have the button too.
   Every Monday, soon after 08:00 UTC, the bot posts last week's top three in the game's channel.
   (The game's command was `/lantern` until 16 December 2026; Discord replaced it with `/fire`.)
4. **The game's Steward tools are off** (since 21 December 2026, while the game is being
   tested): spark rounds, events and wipes, from Discord or the page's Test panel, refuse with
   "turned off" on every site. The **Theme menu** is not one of them and always works. To turn
   them on: in Vercel → the project → **Settings → Environment Variables**, add
   `LANTERN_STEWARD_TOOLS` = `on` (Production for the live site, Preview for the test site),
   then redeploy. Delete it (and redeploy) to turn them off again. With them on, the live
   site's Test panel shows only rounds, events and wipes; the test site's shows everything.
   To start again (after live tests, or when the numbers change), a Steward uses the **Test
   panel** in the Fire tab of `/lantern.html` (the four wipes there): **the beacon** (back to cold at
   level 1; players keep everything), **everyone's levels and XP** (stickers stay),
   **everyone's stickers** (levels stay), or **everything**. The message stays where it is.
   None of these can be undone.
   **`/fire`'s Steward actions are also hidden from Discord's menu** (the theme, a spark
   round, the events and the wipes; the page does the same). To show one again, delete its
   `"disabled": true` line in `.github/discord.json` (under `wlo` → `fire` → `action`) and
   merge: Discord's menu updates by itself. A shown action still needs `LANTERN_STEWARD_TOOLS`
   (all but the theme). **Shown now:** the signal lanterns' and the sealed chest's trials (owner, 2026-12-27), which need no `LANTERN_STEWARD_TOOLS`: a trial gives nothing.
5. **Themes.** The Lantern dresses up for the site's seasons by itself: Christmas from 1
   December to 5 January, New Year on 31 December and 1 January (the same dates as the
   site's own seasons, in `js/theme-init.js`; change them there and the Lantern follows), and
   Courtyard the rest of the year (Classic, the brazier alone, is still in the menu). A Steward can pick one instead with the Theme menu in the Fire tab
   of `/lantern.html` (`/fire`'s theme action is turned off, see above); **Automatic** goes back to the dates.
   Wiping doesn't change it.
   **Which events turn up** (owner, 2026-12-29): the same card's switches turn an event, or a whole
   group, off and on for everyone, with no deploy and whatever `LANTERN_STEWARD_TOOLS` says. Off only
   stops it coming by chance: a Steward can still start it, and the rescue caravan after a lost fire
   still comes. Seasonal mode (its switch shows once a group has scenes of its own) keeps seasonal
   events to their scene. A wipe leaves the switches alone. To add an event: its kind goes in a group in
   `EVENT_GROUPS` (`api/_lantern_events.js`), its name in `pool_<kind>` (`_data/en/tools.yml`).
   A group's `scenes` are the only ones its events come in while seasonal mode is on. A new
   event starts switched off until a Steward switches it on. The dice pick a group
   first, evenly between those with an event that may come, then any event in it, equally; with the card's
   **Split between categories** off, every event is as likely as the next.

**Starfire in a colour ("match my flame colour").** Starfire is a switch over the colour worn.
To let it take a colour: make that colour's pictures under `images/lantern/flames/<colour>-starfire/`
and `<colour>-starfire-black/` (the same files as any look; `gold-starfire` for gold), the frames
and covers under `images/lantern/looks/` with their lines in `_css/portal/77-lantern.css`, then add
the colour to `STAR_MATCHED` in `api/_lantern_flames.js`. Nothing else lists the looks: the page
shows the switch once that list is not empty.

The same game is on the page `/lantern.html`: the Lantern tile in the Discord Activity, "Keep
the Lantern Lit" in the account card on the website (WLO members and Stewards), or "Open the
journal" under the game's message. The game is at the top; under it, tabs show one part at a
time: **Album**, **Profile**, **Shop** (the Hearth and the Ember Market), **Trader** (only while
the Wandering Trader is there), **Style** (flame shapes, flame colours and titles) and **Fire** (the fire's
numbers, the Theme menu and, on the test site, the Test panel). The tab chosen is remembered on
that device. In the album, **Duplicates** shows only the stickers with a spare copy to reroll
or burn. Black is not a flame colour but burns over the one worn: its card under the
colours (and its option in Discord's Style menu) turns it on and off. To remake its pictures:
`python3 -I _scripts/lantern_black.py`, then `node _scripts/lantern_flames.mjs` with each
black look's name (`gold-black blue-black …`; one colour's braziers take about five minutes). The rainbow flame's
braziers (both its looks) are made by `python3 -I _scripts/lantern_rainbow.py` from Gemini's frames
and masks in `_art/lantern-rainbow-flame/`, then `node _scripts/lantern_flames.mjs rainbow
rainbow-black` (its script's top says how a new video or mask is fitted). Starfire's braziers (both its looks, all three themes, about ten
minutes) are made by `python3 -I _scripts/lantern_starfire.py` from the sky painting in
`_art/lantern-starfire/`, then `node _scripts/lantern_flames.mjs starfire starfire-black` and
`node _scripts/lantern_looks_colours.mjs starfire starfire-black`. Starfire in a colour: `python3 -I
_scripts/lantern_starfire.py red` (any colours; `all` for every one), add the colour to
`STAR_MATCHED` in `api/_lantern_flames.js` and its frame and cover lines to
`_css/portal/77-lantern.css` (copy another colour's `-starfire` lines), then the same two `node`
commands with `red-starfire red-starfire-black`. The ember styles' graphics
(petals, stars, snow, fireflies, runes) are cut from Gemini's sheets by `python3 -I
_scripts/lantern_embers.py`; read its note on runes before adding one. In a scene, an event's figure stands behind the crates and gifts
at the front; for a new or changed scene, have Gemini mark its objects and floor
(`_art/lantern-scene-masks/`, as DECISIONS says) and run `python3 _scripts/lantern_scene_props.py`. Courtyard's two paintings come from `python3 _scripts/lantern_courtyard.py`; after it, or after changing a scene's `SCENES` numbers in `api/_lantern.js` (and the same two in `_css/portal/77-lantern.css`), `node _scripts/lantern_flames.mjs scene=courtyard` remakes that scene's light and Discord pictures in every flame.

To try it out before players do: dev.la-s78.app/lantern.html has its own game and, for
Stewards, a **Test panel** in the Fire tab, under **Only for testing** (drop stickers, end the cooldown, set the oil and level, work out rarities, and the same four wipes), once `LANTERN_STEWARD_TOOLS` is `on` for Preview in Vercel (see above). The
full checklist: `docs/LANTERN-TEST.md`. Albums are copied to the Gist once a day
(`lantern-albums.json`); if the store ever loses them, ask Claude to put them back from there.

The cooldown is shared: after a stoke, nobody stokes until it ends, and then it must be someone
else (anyone can relight a cold beacon). Stickers' rarity follows each player's might, worked
out once a day from the tracker, as is their type (in-game rank). Each sticker names its
player's in-game name (`player` in `api/_lantern_stickers.js`), used only to find them the
first time: the daily job then remembers their player ID (privately, in the game's store,
never in the repo or on a page) and follows that, so **a rename no longer needs a fix**, and
neither does a move to another alliance the job reads. To add a sticker, ask Claude to compare
against WLO's list on the tracker. **Work out rarities now**, on Steward Tools' Sticker art
(Stickers tab), sets the rarities at once instead of waiting for the daily check, and lists any
sticker whose player it can't find yet (a wrong name, or not in these alliances). It works on
the live site too. (The game's Test panel has the same button, on the test site only.)
A player from **another server** can have a sticker too: they go on a page of their own,
"Guests from afar", which doesn't say where they're from. Give Claude their in-game name and
server (and alliance, if you know it) so their rarity can follow their might.
Stickers that **aren't players** (Brick, say) go on a last page, "Odds & ends": give Claude
the picture, a name and a rarity, which stays as you set it (no rank, no daily change).
**Heroes** (Last Asylum's own characters) work the same way and have their own page,
"Heroes", just before Odds & ends; they start Epic.
**Sticker art** on Steward Tools lists every sticker with its three pictures: **raw** (the
original picture the sticker was made from, as it was sent), **regular** (what players see) and
**Shiny** (the animated one). **Complete** stickers have all three; filter by Complete, Needs
the raw, Needs a Shiny or No picture yet, or search by name. The raw pictures are kept in
`images/lantern/stickers/raw/`; a sticker whose original isn't kept is marked `raw: false`. The list sits in a box of about ten rows that scrolls; tap a picture to open
it. A picture listed but missing from the site shows a red warning.
**Sticker editor** on Steward Tools (Stewards only; "New stickers" until 2026-12-19) makes a sticker from a player's raw picture.
Pick the picture and check the two previews (on the album's colour and on dark). If the
picture has a solid background, the card takes it away (the slider sets how much of the
background colour goes) and adds a white outline; untick either if the picture already has
them. Then give the sticker's name (the id follows it and never changes), who it is (a WLO
player with their exact in-game name or their player ID (either will do; the ID is kept
private, never on the site) and rank, a guest with their alliance's tag and, only if they're on
another server, its number, "A hero" or "Odds & ends": neither of those two asks for a player),
and a rarity (players start Common, odds and ends Rare; a hero starts at its tier in the game, SR
Uncommon, SSR Rare, UR Epic, told from the sticker's name ("Fiery Marlena" is Marlena) or, when the
name matches no hero, from what Claude can read on the picture, and Epic when neither settles it:
the line under the form says which, and the rarity can still be changed; a new hero in the game is
one more line in `js/lantern-heroes.js`, and the portrait sheet made again with its portrait
(`node _scripts/make_hero_sheet.mjs <folder of portraits>`); players' rarity and rank
follow the game from the next day, while a hero or an odds-and-ends sticker keeps its rarity). **Send for approval**: it waits in
the list below until a Steward presses **Approve** or **Reject** (press twice). Approved
stickers join the game with the next site update. Until then, **Edit details** on a sent
sticker changes its name, who it is, rank, rarity or player ID (the id and pictures stay; a
blank player ID keeps the one kept, which is never shown); the list says who changed it. Press **Download approved** above the list
(it saves `approved-stickers-<date>.json`: names and pictures, never player IDs), send that
file to Claude and ask to "add the approved stickers" (`python3 _scripts/add_stickers.py
<file>` writes the pictures and adds the lines). Once that update is live, the list shows them
as **In the game**; **Clear from the list** then frees the store. Nothing about a new sticker
is public until the update. Stickers added this way are marked as tool-made: on **Sticker art** they carry a
"Tool-made" badge, and the **Tool-made** filter lists them for a second look.
**Alt art for a sticker already in the game:** on **Sticker art**, press the empty box with a plus in its **Alt**
column (shown for stickers that have none). The Sticker editor opens with the sticker's name, id, who
it is, rank and rarity filled in and locked, since alt art shares them. Pick the alt's raw
picture, check the previews as for a new sticker, and press **Send the alt art for approval**
(**Cancel the alt art** to stop). It waits in the list like the rest; once approved it goes in
with the next update from the same **Download approved** file (`add_stickers.py` writes
`images/lantern/stickers/alt/<id>.webp`, its raw to `raw/alt/`, and marks the sticker
`alt: true`). Players then unlock it in the game as they do Spartan's.
Once a sticker has alt art, the **Alt** column shows it, and pressing that picture (it has a
small pencil) edits it: the editor loads the alt's raw picture to
remake it (or pick a new raw picture there to replace it); it's approved and added the same
way, the alt before kept as `images/lantern/stickers/old/<id>-alt-<stamp>.webp`. There is no
undo button for an alt: ask Claude to put the kept picture back.
**A Shiny base (a picture of its own for a sticker's Shiny copies):** on **Sticker art**, press the
empty box with a plus in the sticker's **Shiny** column (shown for stickers whose Shiny isn't
animated). The Sticker editor opens with the sticker's details filled in and locked, as for alt
art. Pick the artist's picture (a finished sticker with a see-through background goes in as it is:
leave both switches off), check the previews and press **Send the Shiny base for approval**. Once
approved it goes in with the next update from the same **Download approved** file
(`add_stickers.py` writes `images/lantern/stickers/shiny/<id>-base.webp`, its raw to
`raw/shiny/`, and marks the sticker `shinyBase: <when it was sent>`). From then on a player's
**Shiny** copy of that sticker shows this picture (their album, the sticker's view and its
download, notices, and Discord's album and found-a-sticker card); regular copies keep the
sticker's own picture. The Shiny column then shows the base with a small pencil: press it to
replace it with a new picture the same way (the one before is kept as
`images/lantern/stickers/old/<id>-shiny-<stamp>.webp`). To animate it later, send Claude the
effects as for any animated Shiny: the base stays underneath. A sticker whose Shiny is already
animated can't take a new base here (its effects were drawn to fit): ask Claude.
**Editing a sticker already in the game:** on **Sticker art**, press its **Regular**
picture (the one with a small pencil). The
Sticker editor loads its raw picture (its sticker picture if no raw is kept); take the
background away and outline it as for a new one, check the previews and press **Send the new
picture for approval** (**Cancel the edit** to stop). Its name and details don't change. It
waits in the list with the picture now beside it; once approved, it goes in with the next update
like new stickers (the same **Download approved** file), and the sticker is then marked
tool-made. **Check with Claude first** (the switch beside the send button, off each time) has
Claude look at the cut-out before it's sent, for a new sticker or a remade picture: background
left behind, parts taken away, the subject cut off, outline gaps, specks or text. If it finds
something, it lists it and the button becomes **Send anyway**; fix it and send again (it's
checked again), or send it as it is. About half a cent a check, from the same monthly budget as
Translate (see "Turn on Translate in Discord"). **Undo last edit** (on Sticker art, press twice, once a sticker has been edited) asks
for the picture before to come back, shown in the list beside today's; it needs approval and an
update too, and can be pressed again to go back further. The old pictures are kept in
`images/lantern/stickers/old/`. One edit or undo of a sticker waits at a time.
**Press timing** on Steward Tools (from 2026-12-31) helps spot auto-clickers and macros: for each
player, the time they usually take to press Claim once a sticker shows, how much it varies and
their longest break, over 7 or 14 days. Press a player for more: their first hour against after
three hours, the hours they were active (UTC), and the website and Discord apart. **Worth a look**
needs 20 timed presses and two signs together (times that hardly vary, very quick ones, no break
as long as a night's sleep); the levels are `SIGNS` in `api/_lantern_timing.js`. It is a sign,
never proof: quick players and shared accounts can look the same, and a macro with random delays
won't show. The game does nothing with it. **Pause** stops recording.
Under **How they press** is what the player's own page says of each claim: how long the button had
been on their screen, whether they were already clicking rapidly and how evenly, and whether a real
press was behind it. Rapid clicking by hand is uneven, a simple auto-clicker's is even, and a script
in the page has no real press. A determined cheat can fake all of it.
**Coins** on Steward Tools (Stickers tab, from 2026-12-31) shows how many coins players earned and
spent, over 7 or 31 days, day by day, where they came from and what they went on, and what players
hold now. Tap a day for its numbers, or a row with an arrow for what's in it. Always for everyone
together, never by player. If far more is earned
than spent, coins are piling up: prices may be low, or there's too little to buy.
**Page crashes** on Steward Tools (Site tab, from 2026-12-31) lists what broke in the site's own
scripts on people's screens, over 7 or 31 days: the page, how often, the browsers and languages,
never whose screen. Press one for more; **Copy for Claude** copies what Claude needs to fix it, to
paste into a chat. Once the fix is live, **Mark as fixed** takes it off the list; it comes back as
**New** if it happens again. **Pause** stops recording. A figure of 1,000 in one day is that day's
limit, not the real count.
**Lantern engagement** on Steward Tools (a temporary tracker, from 2026-12-17) shows what
players did over the last 7 or 30 days, split by the website, the Activity and Discord: how
many different players, page opens, stokes, stickers claimed and claims pressed too late, the
average time from a sticker falling to its claim, sparks caught, rerolls, the shop and so on,
the busiest hours (UTC) and the players each day. Its **Events** table (counted even while the tracker
is paused) shows, for each kind of event, how often it ran, how many players joined on average, what
share of those about that was, how often it went well and where they joined
(`api/_lantern_results.js`). Player counts are estimates and no IDs or
names are kept; each day's figures are dropped after 31 days. To stop it, ask Claude to remove
`api/_lantern_engage.js` and its card. Its **Sticker timing** switch (on unless turned off)
holds a sticker that just fell back from the website until a quarter of a second after Discord accepts
the game message's edit (Discord takes a moment to show it to its players), and shows it on every open
page at that same moment, near or far from the server; turn it off to
compare, and the website sees a sticker as soon as it falls, as before. Under the figures, the
**Sticker timing log** lists the last 50 stickers that fell while counting was on: where, with
the timing on or off, how long Discord took to update the game message, when the website was
told, where it was claimed and which side pressed too late, with a line per setting adding up
who won. To compare, leave counting on for a while with the timing on, then a while with it off.
**Close races** above it adds up the stickers, sparks and stokes that two or more players pressed
within a moment of each other, by continent (Discord doesn't say where its players are): how many
were in, how many they won, and the fair share, which is what equal chances would have given. If
the timing is fair the last two stay close; judge it on dozens of races, not a few. It counts even
while the tracker is paused.
**Spark rounds** show on the page and in the Activity too: lanterns appear over the beacon and
sparks rise to them; tap a lantern (or press 1–5) as a spark reaches it. Stokes from the page
can start them, as stokes in Discord do. On the test site, the test panel's "Start a spark
round" starts one at once (on the page alone if the game's message isn't posted there).
A sticker can also have **animated effects for its Shiny copies** (Magtasil, Simba, ThunderKing, Spartan, JJosh, Smut, MattheS, Scotty, Kaspakopf, Brick, Trickee, Pineapple Pizza, Seventy, Puppet, Bocephus): send the
sticker and its effects as separate pictures, plus a looping animation of the effects (a GIF
from Gemini on a black background is fine; Claude has the prompt that works). Plain copies, the
album and Discord show the still picture with the effects on top (or, if you'd rather,
the plain picture stays as it is, as for Brick); a Shiny copy opened in the
album plays the animation (still for anyone whose device asks for less motion).
**Keeping stickers:** a sticker a player owns has a Download button in its view on the page;
a Shiny of an animated sticker also has "Download Shiny (animated)". Stickers a player doesn't
own can't be opened, so they have none. In the Discord Activity the buttons open the picture in
the player's browser to save from there.

**Spark rounds:** a stoke in Discord sometimes turns the game's message into a 30-second
round: sparks rise towards five coloured lanterns and players press the matching button to
catch them, for XP and a small chance of a Shiny; each gets a private summary at the end.
Once the beacon is back, the round's catches ("📜 🏮 Last spark round: …", with any stickers
found) are posted as a message of their own under it, which stays in the channel. An event's
outcome is posted the same way when it ends; the game's message shows only running events. Stewards can start one from the page's Test panel.
Stewards can also start an event now (a gale, an oil thief, a supply caravan, damp wood, a shooting star, a marshmallow, the New Year fireworks, a snowball fight, crackers, a gift swap, a sleeping dragon, a hiding cat) or
end the running one, from the page's Test panel.

**The practice fire (for new players).** In a thread or channel on WLO's server, a Steward types
`/fire-demo`. Its menu starts any event, a fallen sticker or a spark round, for whoever is there;
pretend players (🎭) help, and nothing counts. Once it's there, anyone can type `/fire-demo` in the
same place to bring it back to the bottom (the older post is removed), unless someone is
practising. To take it away, delete the message: then only a Steward can start it again. Discord
hides a quiet thread after a while, so link to it from the game's channel. The bot must be able to
see the thread. On the game page, **Practise events** (beside Info) opens the same for one player
alone.

**A flame colour for Stewards only.** In `api/_lantern_flames.js`, add `steward: true` to a
colour's entry in `FLAMES` to offer it to Stewards alone (page and Discord); everyone still
sees it on the fire when a Steward stokes in it. Take the mark off to release it to all.

**Era and Fire game stickers, and the album's filters.** In the Sticker editor, choose
**Era 1**, **Era 2** or **Fire game** under Kind for something that is not a player or a hero
(from that era of Last Asylum, or from this game itself); it goes on that album page. On the
game page, the **Show** dropdown over the album shows one part of it at a time, and **Owned**
hides stickers not yet found; the two work together, and with Duplicates.

**Ember styles.** On the page's Style tab a player picks what rises from the fire: the fire's
own sparks, or a style bought for 200 coins (petals, stars, snow, fireflies, runes). The fire
shows the last stoker's style, as it does their flame colour. **Match my flame colour** (off
unless they switch it on) tints their style to their flame. Not shown in Discord's picture.

**The rescue caravan.** When a fire of level 5 or more goes out, a rescue caravan comes at the
next 5-minute check and stays 30 minutes. Paid together, its barrel brings the fire back at the
level it had, even if someone relit it meanwhile. It costs 50 coins and 5 a level saved (75 at
level 5, 200 at level 30), and half as much again each time if the fire goes out again before
gaining a level (600 at most). If it leaves unpaid, or 4 players press **Send it away**, the
level is lost and any coins go back. The everyday caravan can be sent away too; sending one
away gives no reward, and the next event needn't wait. A Steward's "caravan now" at a cold
beacon brings the rescue caravan.

**The countdown** under the game's message gives the clock time of the next stoke as well as
"in 12 minutes" (Discord doesn't always redraw the "in…" part on its own; the clock time is
always right; it has seconds, 14:32:05). "Updated" at the bottom says when the message was
last redrawn: while the fire burns that's at least every 5 minutes, or at once with 🔄, so "stoked
… ago" and "goes cold in …" are never more than 5 minutes old either.

**The 1-minute check (once, in cron-job.org).** The message's colour (🟢 ready, 🟠 burning,
⚫ out) changes only when the message is edited, and nothing presses a button when the shared
cooldown ends. The 5-minute job catches it within 5 minutes; a second, light job catches it
within one. In cron-job.org, copy the live site's existing job (the one posting
`{"action":"check-reminders"}` to `https://la-s78.app/api/calendar`), then in the copy:
1. Title: "Lantern 1-minute check".
2. Schedule: every minute.
3. Body: `{"action":"check-lantern"}` (the same URL, the same `Content-Type` and
   `x-reminder-secret` headers).
4. Save, and check its history shows **200** and a reply like `{"lantern":{"shown":"ready:christmas"}}`.

It reads the store once and edits the message only when what it shows has changed; it never
rolls for stickers or events (those stay on the 5-minute job, so the odds don't change), and
reads no Gist. Its cost shows on Steward Tools' Costs card as "1-minute Lantern check". The
dev site needs none (the 5-minute check is enough for testing). To stop it, pause the job.

**Coins:** players earn 🪙 from stokes (3), relights (4) and sparks caught (4), and can spend
them with a duplicate on 🎲 **Reroll** (in their album) for another sticker of the same
rarity (Common 15 … Relic 100; a Shiny copy rerolls into a Shiny). Only a spare of its kind
can be traded: two regular to trade a regular, two Shiny to trade a Shiny, so nobody loses
their last copy of either. The numbers are
`COINS` and `REROLL_COST` in `api/_lantern.js`.

**The shop** (🛒 in the album, `/fire action:🛒 The shop`, or the Shop tab on the page; rerolls on the page are in a sticker's own view): the **Hearth**, three shared
upgrades everyone gives coins to (🪶 Bellows: stokes may flare for twice the oil; 🏺 Oil
Reserve: a slower burn; 🍀 Lucky Embers: more Shiny drops; 5 levels each, 100 to 1,000 coins a
level), and the **Ember Market**, timed XP boosters (one at a time). Levels, goals, effects,
boosters and prices are at the top of `api/_lantern_shop.js`. The Hearth's levels are shown
in the shop (not on the game's message, to keep it short). "Wipe the game" resets the Hearth; "Wipe everyone's levels
and XP" ends boosters but keeps the Hearth.

The numbers (chance, gap, XP, Shiny
chance) are at the top of `api/_lantern_round.js`; `ROUNDS_FROM_STOKES` switches stoke rounds off.
The numbers (chance, gap, length, XP, Shiny chance) are at the top of `api/_lantern_round.js`.

Stickers are listed in `api/_lantern_stickers.js`, pictures in `images/lantern/stickers/`
(WebP, transparent, up to 480 px).

**Guest stickers** are players from another alliance (Seventy of PHNX, LastLxrd of ZRO). They
drop and count like the rest, but have their own pages in the album (an ember-edged leaf under
the journal on the page, their own spreads at the end of the Discord book). To add one, give
Claude the picture, the name and their alliance's tag; their rarity and rank are read from that
alliance's list on the tracker (one more tracker request a day for each guest alliance).

## Add a stamp's picture (Keep the Lantern Lit)

The stamp book's days and rules are in `api/_lantern_stamps.js`. A stamp is given on its day
whether or not its picture is ready, and shows as a plain brown stamp with its name until it is.

1. Cut the stamp out on a transparent picture of 880 × 868, the stamp filling it. A postmark ends at
   the stamp's own edge: nothing hangs over, as it would vanish on dark backgrounds.
2. Save it as `images/lantern/stamps/<kind>-<year>-cut.webp`, such as `spring-2027-cut.webp`. The
   kinds are in `KINDS`: first, spring, midsummer, halloween, birthday, christmas.
3. Add its name (`spring-2027`) to `PICTURES` in `api/_lantern_stamps.js`.

A picture belongs to one year, as its postmark carries the date.

## Choose who may play Keep the Lantern Lit on the website

Steward Tools → **Stickers** → **Who may play Keep the Lantern Lit**. This sets who may play on
the website and in the Discord Activity; Discord's own game message isn't affected, and Stewards
always may.

1. **Everyone in WLO may play** (on by default): every WLO member who signs in.
2. Switch on any of WLO server's roles to let their holders play too, whatever their alliance
   (the testers role is on by default). The list is read from Discord each time the card opens;
   press **Refresh** after adding a role in Discord.
3. Press **Save**. Everyone already signed in sees the change within a minute. Someone who is
   *given* a role in Discord afterwards signs in again on the website once before they can play
   (and losing a role takes effect at their next sign-in).

With both the switch and every role off, only Stewards can play there (the card asks first).

## Turn on phone alerts for Keep the Lantern Lit (once)

Phone alerts need a key pair: a public key (not a secret) and a private key (a secret: only in
Vercel, never in GitHub, Discord or a chat).

1. Steward Tools → **Site** → **Key maker**: choose **Phone alerts key pair** and press
   **Make**. The keys are made in your browser and never sent anywhere.
2. In Vercel → the project → **Settings → Environment Variables**, add `VAPID_PUBLIC_KEY` and
   `VAPID_PRIVATE_KEY` (copy each with its **Copy** button; mark the private one
   **Sensitive**), for **Production and Preview** (one pair serves both sites).
3. Redeploy (Deployments → the latest → Redeploy) for each site, so the functions see them.
4. Check: Steward Tools → **Stickers** → Lantern engagement says "Phone alerts: on, with key
   …" (the last characters of the public key you added).
5. On a phone: open the game's page, press **🔔 Alert me**, turn on **Alerts on this device** and allow notifications. On iPhone
   or iPad, first add the site to the Home Screen (Share → Add to Home Screen) and open it from
   there. Then close the page; on the test site, start a test event (Test panel) to see one.

If the private key is ever shared by mistake, make a new pair the same way and replace both:
every device then signs up again by itself the next time its player opens the page. The Key
maker's **Random secret** makes a long random value for any other password-like setting (for
example `REMINDER_SECRET`), in the same way.

## Turn on Translate in Discord (once)

**Apps → Translate** on any message gives a private translation into the reader's Discord
language, by Claude. It needs an Anthropic API key (a secret: only in Vercel, never in GitHub,
Discord or a chat).

1. At console.anthropic.com: sign in, add a little credit under **Billing**, and set a
   **spend limit** there (for example $10 a month): the hard stop if anything goes wrong.
2. **API Keys → Create Key** (name it after the site), and copy it.
3. In Vercel → the project → **Settings → Environment Variables**, add `ANTHROPIC_API_KEY`,
   marked **Sensitive**, for **Production** (and Preview if you want it on the test site's bot,
   which Discord doesn't call today). Optional: `TRANSLATE_MONTHLY_CENTS` (default 500 = $5 a
   month, for all Claude use: Translate and the Sticker editor's check) and
   `TRANSLATE_DAILY_PER_USER` (default 40).
4. Redeploy the live site (Deployments → the latest → Redeploy).
5. The main servers get the command by themselves when this change reaches `main`
   (`.github/discord.json`). Alliance servers: a Steward runs `/registerbot` → **Sync All
   Registered Servers**.
6. Try it: in Discord, long-press (phone) or right-click (computer) a message → **Apps** →
   **Translate**. Discord translates into the language set in Discord's own settings
   (User Settings → Language).

If the key is ever shared by mistake, delete it in the Console and make a new one.

## Turn on Claude as the translator's backup (once)

New text is translated by Gemini. When Gemini refuses (its free requests for the day are used up,
or it is too busy or too slow), Claude translates the rest of that update, from the same
instructions, game words and lines around it. Without the key below, those lines wait for the
next push, as before. The guides are still translated by Gemini alone.

1. At platform.claude.com, make a new key just for this (**API Keys → Create Key**) and check the
   **spend limit** there: the hard stop.
2. On GitHub: the repository → **Settings → Secrets and variables → Actions → New repository
   secret**. Name: `ANTHROPIC_API_KEY`. Paste the key as its value. Never paste it in a chat.
3. Nothing else: the next update that Gemini refuses uses it.

Claude rests once a calendar month's translations have cost about $10 (`CLAUDE_TRANSLATE_MONTHLY_USD`
in `_scripts/claude_client.rb`); then lines wait for Gemini again. `main` and `dev` count apart.

**What happened, and which lines are Claude's:** `_scripts/translation_log.json` gets an entry for
every update in which Gemini gave no answer, Claude stepped in or lines were left waiting: when,
the update's page on GitHub, Google's reason, each line Claude translated, what it cost, and how
many lines still wait. An update without any of these adds nothing. The last 150 entries are kept.
To check Claude's lines, look them up in `_data/<lang>/tools.yml`, `ui.yml` or `server.yml` and
correct them there.

## Open the tip jar (once)

The Support page (`/en/support.html`) has a lantern that fills with this month's tips on
Ko-fi: £5 the Discord bot, £20 the website, £20 development (£45 in all; `TIERS` in
`api/_tip_jar.js`). A surplus carries into the next month. Until step 1 is done the page says
"Tips open soon" and the Home page shows no tip strip.

1. In `_config.yml`, set `kofi_page` to the name in your Ko-fi address (`ko-fi.com/<name>`),
   or ask Claude to. The page's button and the Home page's strip appear on the next build.
2. On Ko-fi: **Settings → API** (More → API). Set the **Webhook URL** to
   `https://la-s78.app/api/proposal?kofi=1` and copy the **Verification Token** (a secret: never
   in GitHub, Discord or a chat).
3. In Vercel → the project → **Settings → Environment Variables**, add
   `KOFI_VERIFICATION_TOKEN` with that token, marked **Sensitive**, for **Production**.
   Optional: `KOFI_CURRENCY` (default `GBP`; tips in any other currency aren't counted).
   Redeploy the live site.
4. Try it: Ko-fi's API page has **Send Single Donation Test**. The lantern shows it within a
   minute. A test tip counts like a real one, so tell Claude afterwards to take it off.

Only the amount is kept, never a tipper's name, email or message. Ko-fi's one-off tips and
monthly memberships count; shop orders and commissions don't. If the token is ever shared,
use Ko-fi's button to make a new one and change it in Vercel.

## Stay within the free limits

The site runs mostly on free plans. Check these before adding anything that polls, counts or draws pictures (usage review, 2026-12-17):

| Limit | Free | Where to look | What uses it most |
|---|---|---|---|
| Upstash commands | 500,000 a month | Upstash console, the database's Usage tab | Discord stokes and claims (~14–17 commands each), page checks, leaderboards, spark rounds (~17 each); the engagement tracker adds 3–4 to every press while it runs (paused by default, Steward Tools) |
| Vercel Active CPU | 4 hours a month (~8 minutes a day) | Vercel, Usage, Fluid Active CPU | Drawing pictures: album spreads (~0.13–0.3 s each, 0 when already drawn), profile cards (~0.16 s), spark frames (~0.04 s) |
| Vercel function storage | 10 GB | Vercel, Usage, Functions | Every deployment (~100–150 MB with the picture libraries); keep deployment retention on |
| Vercel functions | 12 | the `api/` folder | 10 used: new code goes in `api/_*.js` helpers behind an existing function |
| CDN requests | 1,000,000 a month | Vercel, Usage | Pages and pictures |

The site moved to **Vercel Pro** on 2026-12-27, so passing Vercel's figures above no longer pauses
it: use past the $20 a month included is charged instead. They stay the figures to aim for.

The **Costs** card on Steward Tools (Site tab) shows what each service costs this month, where
Upstash's commands are heading, and which part of the site used what today. Type in Upstash's
real figure now and then to keep its count lined up. If Upstash moves to pay as you go, choose
that under "Upstash: its plan and real figure": the card then estimates its cost, adds it to the
total and warns when the month is heading past a target ($5 until a Steward sets another). The
target is only a warning: it stops nothing. The next section connects the companies.

Rules:

- **No new polling** faster than a minute. Use the live news (Ably, `api/_board_push.js`) and check rarely as a fallback; stop checking when nobody's there.
- **New `api/` functions** must be wrapped in `withUsage` (`api/_usage.js`) like the others, or the card won't count them.
- **Count commands, not requests.** Each command in a store pipeline counts, a Lua script counts as 1 plus each call inside it, and `EXPIRE` counts too: set expiries once an hour per server, not with every write.
- **Work that's done once a day or once a check** belongs in the 5-minute check (`api/calendar.js`), not in players' buttons.
- **Remember what rarely changes** (see `store()`'s memory in `api/_map_session.js`), and never remember locks or the beacon.
- **Read related things as one key.** A hash read whole (`HGETALL`) is one command however many fields it holds, so keep what's always read together in one hash, not several (the spark round's catches: ~95 commands a round as five hashes, 17 as one).
- **Start-up is CPU too.** Load heavy libraries (`@vercel/blob`, sharp, resvg) inside the function that needs them (`await import(...)`), not at the top of a file that every call loads.
- **Prepare fixed picture parts in the build.** `_scripts/lantern_prep.mjs` writes `/images/lantern/prep/`; a new fixed part (a cover, frame, sticker) is prepared by the next deploy, and the server draws it itself until then.
- **Pictures are the CPU cost.** Lay ready pictures on with sharp rather than embedding them in an SVG, encode WebP at `effort: 0`, keep drawn ones, and don't draw on a check.
- If Upstash is close to its limit before the month ends, pay-as-you-go is $0.20 per 100,000 commands (about $5 a month at December 2026's pace).

## Connect the costs card (once)

The **Costs** card on Steward Tools gets its figures once a day from the **Collect costs** job
on GitHub (`.github/workflows/costs.yml`). The keys stay on GitHub, and only the totals reach
the site. A company without a key shows "Not connected yet", and the rest work without it.

Every key goes in the same place: GitHub, the repository, **Settings** → **Secrets and variables**
→ **Actions** → **New repository secret**. Type the name exactly as below. Never paste a key into
a chat, Discord or a file.

1. **Vercel.** Try step 4 first: the key that publishes the site may already be enough. If the
   job says `vercel: not collected (HTTP 403)`, make one that can see billing: Vercel → your
   account (not the team) → **Settings** → **Tokens**, name it "Costs card", choose the team and
   **All Projects** as its scope, pick an expiry and create it. Save it as `VERCEL_BILLING_TOKEN`.
   Vercel has no read-only keys, so this one can change the site too: keep it on GitHub only.
2. **Cloudflare.** On the dashboard's API tokens page, **Create token** → **Start from scratch**,
   with one permission for the account: **Billing Read**. Save it as `CLOUDFLARE_BILLING_TOKEN`.
   Then search the dashboard for "Copy account ID" and save that as `CLOUDFLARE_ACCOUNT_ID`.
   Both must come from the same account.
3. **Ably.** Ably → your account menu → **Access tokens** → **Create new token**, with only
   **Read Stats** ticked. Choose no expiry, or it stops after 30 days. Save it as `ABLY_STATS_TOKEN`.
4. **Try it.** GitHub → **Actions** → **Collect costs** → **Run workflow**. Its log says which
   companies it reached, never any amounts (the log is public). Then reload Steward Tools.

When a key expires, the card keeps the last figures and says when they are from. Make a new key
and save it under the same name.

For a warning the moment spending climbs, use Vercel's own: **Settings** → **Billing** → **Spend
Management**, a team budget of a few dollars (it counts only what's past the $20 included).
Leave **Pause production deployments** off, or reaching it takes the site down.

## The Last Asylum Tracker key

The name checks (and, later, the Top 4 Might snapshots) read alliances from the Last
Asylum Tracker. Its key is yours: log in with Patreon at https://api.lastasylumtracker.com/docs,
create a key under **API keys**, and add it in Vercel as the environment variable
`LAT_API_KEY` (Production). Without it the site works as before, just without the checks.
A free account allows 1,000 requests a day; the site uses a few dozen.

## Set up alliance images (once)

Alliance images are kept in a private Vercel Blob store. To switch them on:

1. In Vercel, open the project → **Storage** → **Create** → **Blob**. Choose **Private** if asked.
2. Connect it to the project for **Production** and **Preview** (Preview is dev.la-s78.app),
   with **Add a read-write token** ticked (Sensitive on is fine). The store is connected with the
   prefix `ALLIANCE_CARD_IMAGES`, so Vercel adds `ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN` itself;
   nothing to copy. (A store connected without a prefix, `BLOB_READ_WRITE_TOKEN`, works too.)
3. Redeploy (or wait for the next deploy). Until then, uploads answer "Alliance images aren't set
   up on the server yet."

Stewards review each image from the link in the war-room post (the test channel on the test site).

## Set up the picture store (once)

The Lantern's biggest pictures (the storm flames, about 840 MB) are to be kept outside the site,
in Cloudflare R2, at a web address of their own. Only pictures anyone may see go there: never
alliance pictures waiting for review, player data or anything else private.

**1. The account and the address**

1. Make a free account at https://dash.cloudflare.com/sign-up and confirm your email address.
   Turn on two-step sign-in (your profile → **Authentication**).
2. Open **Register domains**, search for a name, press **Purchase**. Choose a name with nothing
   personal in it. It renews every year by itself unless you turn that off.
3. Leave la-s78.app where it is. Nothing about it changes.

**2. The store**

1. **Storage & databases → R2 → Overview**: go through the checkout to turn R2 on.
2. **Create bucket**, named `lantern-pictures`. Leave the other choices as they are.
3. In the bucket: **Settings → Custom Domains → Add**. Type `pictures.` and your new address
   (e.g. `pictures.example.com`), then **Continue** and **Connect Domain**. Wait for **Active**.
   Leave the **r2.dev** address off: it's for testing only and is slowed down.
4. **Manage Account → Billing → Billable Usage → Create budget alert**: 1 dollar, your email.
   It warns you; it doesn't stop anything.

**3. The trial picture**

1. In the bucket, **Create folder** `lantern`, and in it `trial`.
2. In `trial`, **Upload** the file `storm-indigo-roaring.webp`. Keep the name exactly.
3. Open `https://pictures.<your address>/lantern/trial/storm-indigo-roaring.webp` in a browser:
   the storm should play.

**4. The Discord Activity**

Discord Developer Portal → the app → **Activities → URL Mappings** → add a mapping: prefix
`/pictures`, target `pictures.<your address>` (no https://). Leave the others as they are.

**5. The site**

Tell Claude the address (it isn't a secret), or put it in `picture_host` in `_config.yml`. After
the next deploy, Stewards see a fire shape menu on the Lantern page's **Fire** tab, under **Only for
testing**: pick a shape, a colour, its strength, and Black or Starfire over it. It shows on your
screen only. A shape the trader hasn't had yet also has **My real stokes**: turned on, everyone sees it from your next stoke. It goes, and such stokes end, by itself on the Monday the Wandering Trader first sells the shape (`SHAPE_TURNS`, `api/_lantern_flames.js`). Try it on the website and in the Activity, on a phone too. (It needs their
pictures in the store, under `lantern/storm/v1/`, `lantern/phoenix/v1/`, `lantern/frostfire/v1/`, `lantern/lava/v1/` and `lantern/crystal/v1/`; the trial picture was for the first test.)

**6. Uploading from Claude**

Claude uploads pictures with a key of its own (2026-12-27): an R2 **Account API token**, **Object
Read & Write**, limited to the `lantern-pictures` bucket. It's saved as `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY` and `R2_ACCOUNT_ID` in the project's cloud environment (Project settings →
Cloud environment), never in GitHub, Discord or a chat. The website itself needs no key. To stop it,
delete the token in Cloudflare (**R2 → API Tokens → Manage**).

- Upload a picture before anything asks for it: an address opened too early answers "not found"
  for a few minutes after the picture is there, and up to 4 hours in that person's browser.
- A changed picture gets a new name. Browsers and Cloudflare keep the old one under the old name.

**7. The coloured flames**

The coloured fires on the Lantern page and in Discord's messages come from the store (2026-12-27).
`images/lantern/flames/` keeps the originals in the repository, but the published site goes without
them. When the store's address fails, the page asks for the picture through the site
(`/lantern-fire/…`, which `api/_lantern_store.js` passes on to the store), and the page then falls back to the gold fire until
the real one arrives. The fire shapes have the same way through the site.
Discord fetches the message's plain fire itself, so that one has no stand-in.

After changing any picture in that folder: run `node _scripts/store_flames.mjs --upload`, then put the
fingerprint it prints in `picture_flames` in `_config.yml`. The build stops until they agree. To put
the pictures back in the site and stop using the store for them, empty `picture_flames`.

**8. The fire shapes' frames and album books**

Each shape's frame and book (2026-12-28) are only in the store: `lantern/looks/<shape>/v1/<look>/`, where
the look is `<colour>[-starfire][-black]` (`gold` for gold; the storm has `indigo` too). In each folder:
`frame.webp` (512 px), `book.webp` (1200 x 777, Discord's album), `book-small.webp` (the shop's
picture), `top`, `mid` and `bot.webp` (the page's book in three, the middle repeating) and the same three
as `page-….webp` (the one-page book on a phone). For a new shape: put its pictures there first, then add it
to `LOOKS` in `api/_lantern_looks.js`, `SHAPE_LOOKS` in `js/lantern.js`, `SHAPE_FACES` in
`api/_lantern_profile.js`, `COVER_PAGES` in `api/_lantern_book.js`, the sizes in
`_css/portal/77-lantern.css` and its `look_frame_…` and `look_cover_…` names in `tools.yml` and
`server.yml`. The trader sells them by himself in that shape's weeks. Changed pictures go in `v2`.

**9. Add a sign to the WIP board**

The WIP board (the Fire tab's **Steward tools**, under **Affects everyone**) hangs a sign over a fire
that isn't finished. To add a sign, send Claude the picture: the sign on a plain background of one
colour that isn't used in it. Claude cuts it out, uploads it to `lantern/signs/v1/<name>/` in the
store, laid out as a fire shape's look (`brazier-<strength>.webp`, `christmas/` and `newyear/`, and
`<scene>/post-<strength>.webp` for Discord), and adds a line to `SIGNS` in `api/_lantern_flames.js`.
Discord's pictures and the plain brazier need 24 frames, even of a still sign: events draw their
moving parts over them. The name is small letters and hyphens. A changed picture needs a new name.

## Test on dev.la-s78.app (test data)

Pushing to the `dev` branch publishes it to **dev.la-s78.app**. It uses its own copy of the
data, so nothing there changes the live site.

**One-time setup** (needs your GitHub and Vercel accounts):

1. **Make the test Gist:** at gist.github.com, create a **secret** gist with one file named
   `map-state.json` containing `{}`. Copy its ID: the last part of its address.
2. **Vercel** (project → Settings → Environment Variables):
   - `TEST_GIST_ID`: the test Gist's ID, for **Production and Preview**. Preview is what the
     test site uses; Production lets the live bot fill it (`/devupdate`).
   - `TEST_CHANNEL_ID` (**Preview**): a Discord channel for test proposals (the bot must be
     able to post there).
   The existing `GIST_TOKEN` is used for the test Gist too, if both Gists are on the same
   GitHub account; otherwise add `TEST_GIST_TOKEN`.
3. **Fill it:** in the owner Discord server, a Steward runs **`/devupdate`**. It copies the
   live data into the test Gist (only reading the live data) and replies privately. Run it
   again whenever you want fresh test data.

What to expect: the test site works like the live one, but proposals go to the test channel
marked 🧪 TEST, and the live bot refuses to approve them (the bot only runs on the live
site). Discord commands themselves always use live data.

---

## Give Claude a test player on dev (once)

The test player (`api/_test_player.js`) has invented data of its own on dev.la-s78.app. Never
paste any of these keys into a chat.

1. **Make its Gist:** at gist.github.com, a **secret** gist with one file named
   `map-state.json` containing `{}`, on the same GitHub account as the others.
2. **Vercel** (project → Settings → Environment Variables), both for **Preview only**:
   - `SANDBOX_GIST_ID`: that Gist's ID, the last part of its address.
   - `TEST_PLAYER_KEY`: a new random password, 32 or more letters and numbers, **Sensitive**.
3. **Claude's cloud environment** → Network secrets: **one** secret for the site
   `dev.la-s78.app`, with two rows under Custom headers (only one secret is sent per site). The
   second row can be added at claude.ai/code in a browser, not in the Android app. Leave each
   row's Prefix empty:
   - the same password, sent as the header `X-Test-Player-Key`;
   - dev's bypass secret (Vercel → Settings → Deployment Protection → Protection Bypass for
     Automation), sent as the header `x-vercel-protection-bypass`.

The data refills itself after every update of dev. To keep it as it is for one update, put
`[keep test data]` in that update's commit message.

---

## Let Claude look at the live game (once)

The view-only player (`api/_live_viewer.js`) opens Keep the Lantern Lit on the live site
without a Discord sign-in. It can look, and change nothing.

1. **Make a key:** a password manager's generator is fine. 32 or more letters and numbers.
   Never paste it into a chat.
2. **Vercel** (project → Settings → Environment Variables): add `LIVE_VIEWER_KEY` with that
   key, for **Production only**, marked **Sensitive**. It works from the next update of the
   live site.
3. **Claude's cloud environment** → Network secrets: the same key, for the site `la-s78.app`,
   sent as the header `X-Live-Viewer-Key`.

To switch it off, delete the key in Vercel and redeploy.

---

## Get a change onto the live site

1. Make your edits on a new branch, not directly on `main`.
2. Open a pull request into `main`. GitHub builds the site and runs the checks;
   a green tick means it built correctly. Nothing is published yet.
3. Merge the pull request. GitHub translates any `_en` drafts, builds, and publishes
   to https://la-s78.app within a few minutes. A Discord message confirms success or
   failure.

Pushing to `dev` publishes a test copy at https://dev.la-s78.app instead.

---

## Use the Alliance Dashboard (for alliance leaders)

Sign in (top right), open your account card and choose **🏰 Alliance Dashboard**.

- **Weekly Rewards** (officers only): whether rewards are open, your chests, the Kingdom
  War result, and whether your list was sent. R5s can open the nomination page from here.
- **Charts and tables:** press **✏️ Edit Dashboard**, then **➕ Add a chart or table**.
  Paste cells from Google Sheets or Excel (header row first), or use **🔗 Google Sheet /
  Doc link** for a sheet shared as "Anyone with the link can view" and press **Load**.
  Choose the type, who can see it (officers only, or all members), and **Save**. Linked
  charts have **🔄 Sync now** to fetch the latest numbers.
- **Stacked bars** (e.g. how often each player scored in each Duel band): choose **Bar**,
  tick the columns that make up each bar, and set **Stacked** to *to 100%* (each bar shows
  the shares) or *totals*. Tick **🚦 Red → yellow → green** when the columns go from low to high (on a single column it colours each bar by rank, best green; on a progress chart, by how close it is to the target). Tick **↕️ Reverse** under it when low is good (e.g. troops lost).
  Blank headings under a merged cell are named for you ("3.6m- (2)"), and counts written
  "2/16" are read as 2. Vertical charts turn sideways on phones.
- **Reading a chart:** as on the map, hover over (or tap) a bar, slice, row or week: it
  lights up and the card under the chart shows its numbers and percentages. A tap keeps it
  until you tap it again or anywhere else.
- **Caravan Rotor:** add players (Game Time windows optional), tap **Pick** when one
  gets a caravan, **🔄 New week** to start again. Tick **👥 Members can view** to let
  members see it.

Stewards can look at (and help with) any alliance's dashboard with **View as**.

## Help a player stuck on an old version

If someone sees an old page, a missing feature, or no "Update" toast, send them:

**https://la-s78.app/reset**

It clears the site's saved copy on their device and opens the newest version; their login
and theme are kept. Signed-in players (and guests) can also tap their account pill in the
header, then **🔄 Update App**. Since November 2026 an installed app normally updates
itself; this is for anyone who doesn't.

## When the build check fails

Run `bundle exec ruby _scripts/build.rb` locally; it prints the same messages.

| Message                                   | Usual cause                                         |
|-------------------------------------------|-----------------------------------------------------|
| `Invalid header [...]`                    | A marker line in `_source/` is mistyped: check the `--` separators and spaces |
| `destination conflict`                    | Two files produce the same page, e.g. two guides with the same `<id>` |
| `Core pages are missing`                  | A `_source/` block for home, rules, alliance or the guide index was deleted or renamed |
| `protocol-relative links`                 | A link was built as `//page.html`; usually a missing language setting |
| `Precache is … KB`                        | Large files were added; keep images under 500 KB    |
| `YAML Exception` / `could not find expected ':'` | A `.yml` file or a `---` settings block has a typo: check indentation (spaces, not tabs) and quotes |
