# Keep the Lantern Lit: plan

Status: **L1–L3 live; R1 live (shared cooldown, rarity from might); R2 live: the sticker book and the profile card in Discord; R3 live: the page's sort and profile card; themes built (2026-12-15).** Next: the test with WLO players (`docs/LANTERN-TEST.md`), then L4. A small game for WLO, first
mocked up with Gemini (a single HTML file with placeholder art and test buttons). This plan
turns it into a real, shared game on the site's own stack, in small steps like the planning
board's.

## The game

WLO keeps a beacon lit together. Its oil burns down slowly; anyone in WLO can **stoke** it now
and then to top it up. A stoke sometimes shakes loose a **sticker** of a WLO player, which
anyone can **claim**: the first to press Claim gets it (owner, 2026-12-14: no countdown, no
fake rivals). Stickers fill each player's **album** (the field journal), and stoking and
claiming earn **XP** towards a level.

### Decided by the owner (2026-12-14)

- **WLO only** to start. Other alliances later, if they agree and send their own stickers.
- **Sticker pictures** come from in-game avatars: nothing private.
- **Drops:** first to grab wins. No 8-second race, no rivals snatching.
- **Private replies:** whoever stokes or claims is told, privately, what they got: the
  sticker, or the XP for stoking.
- **XP and levels:** added (they weren't in the mock-up).
- **Where:** a message in Discord with Stoke, Claim and Album buttons; the album in the
  Activity too; the website as well where there's a good place for it.
- **Sticker XP** scales with rarity (owner, 2026-12-14).
- **The cooldown** between stokes starts very short and grows with the beacon's level; the burn
  rate follows it, so the beacon is easy to keep lit but still needs attention, and 100% is
  reachable with moderate effort, never round the clock (owner, 2026-12-14).
- **The channel:** WLO's "🗨️・general" (owner, 2026-12-14).
- **The pictures:** the brazier's four animated pictures and the five avatars are taken from the
  mock-up itself (they were written into it).
- **The look:** the site's own style first. Keep what fits from the mock-up, change what
  doesn't (below).
- The mock-up's placeholder sticker ("Everyone's…") never goes live.

## Rules (R1, owner, 2026-12-14)

The first rules (L1) gave each player their own cooldown. After trying it, the owner chose **one
cooldown for everyone**, and **never the same player twice in a row**: after a stoke, nobody
stokes until the cooldown ends, and then it must be someone else. A cold beacon can be relit
by anyone at any time, the last stoker too (otherwise one player alone could never restart
it). The owner also chose **rarity from might** and **rank as the sticker's type** (below).

| | Rule | Why |
|---|---|---|
| A stoke | +12% oil; from cold, a relight gives +40% | Fewer stokes now (one per cooldown for all of WLO), so each counts for more |
| The cooldown (shared) | 1 minute at beacon level 1, ×1.1 each level, 15 minutes at level 30 (the top level) | Close to the tree game players know (13 minutes after ten weeks). Was ×1.5 to 4 hours at level 15, then ×1.21 to 4 hours at level 30, which reached 13 minutes in about 2½ days (owner, 2026-12-16) |
| Not twice in a row | the next stoke must be someone else's, unless the beacon has gone cold | It takes the alliance, not one player (owner) |
| Oil burns down | full to cold in 12 hours (20 cooldowns if that's longer, which no level is now) | Lasts a night; with cooldowns this short, it was tied to the cooldown until 2026-12-16 and went cold in 20 minutes at level 1 |
| Beacon level | level *n* → *n*+1 takes 3 × (2*n*+3) stokes (15, 21, 27…), up to level 30 | Level 15 after 756 stokes, level 30 after 2,871; with steady play about 5 minutes a stoke after a week, 9 after two, 14 after a month (owner, 2026-12-16: was 2*n*+3) |
| Drop chance | 50% a stoke at a 4-hour cooldown, less while cooldowns are shorter (in proportion), never under 15%: with today's cooldowns (15 minutes at most), 15% | Kept on the 4-hour scale when the cooldowns were shortened, so the same wait pays the same; doubled for a day on 2026-12-16, then back (owner: "revert the sticker drop chance from stoking back to 15%") |
| Stickers falling on their own | 30% at each 5-minute check while the fire burns, if none is waiting (owner, 2026-12-16) | Something to come back for between stokes; unclaimed, the next ones are lost on purpose |
| Waiting drops | one at a time; it waits until someone claims it | First to grab wins |
| Rarity | from might, worked out once a day (below) | Owner |
| Rarity odds | Common 50%, Uncommon 25%, Rare 15%, Epic 7%, Relic 3% (over the rarities the set has) | As in the mock-up |
| Shiny | 5%, or 10% while the oil is 90% or more | A reason to keep it roaring |
| XP for stoking | 40 at a 4-hour cooldown, less while cooldowns are shorter (in proportion), at least 5 (today's cooldowns: 5); relight from cold at least 25 | Fewer stokes, so each is worth more |
| XP for stickers | Common 10, Uncommon 20, Rare 35, Epic 70, Relic 165; Shiny ×2; a duplicate half | By the rarity the sticker fell with |
| Levels | each level needs 50 XP more than the last (100, 150, 200…) | Early levels come quickly |

**How much effort it takes.** A stoke adds 12% and the beacon loses about 8% an hour (full to
cold in 12 hours). About one stoke an hour and a half holds it steady; more keeps it roaring.
Nobody for 12 hours: cold, and the next stoke relights it at 40%. (Until 2026-12-16 it lost 5% a
cooldown, so it went cold in 20 cooldowns.) Since one player can't stoke twice in a row, at least two are needed to keep it going.

| Level | Cooldown | Full to cold | Stokes to reach it | Drop chance | Stoke XP |
|---|---|---|---|---|---|
| 1 | 1 min | 20 min | 0 | 15% | 5 |
| 5 | 2 min | 42 min | 32 | 15% | 5 |
| 10 | 5.5 min | 1.8 h | 117 | 15% | 5 |
| 15 | 14 min | 4.7 h | 252 | 15% | 5 |
| 20 | 36 min | 12 h | 437 | 15% | 6 |
| 25 | 1.6 h | 31 h | 672 | 19% | 16 |
| 28 | 2.7 h | 55 h | 837 | 34% | 27 |
| 30 (top) | 4 h | 80 h | 957 | 50% | 40 |

### Rarity from might, rank as type

- **Rarity follows might.** Once a day (whoever plays first, after the answer), WLO's members
  are read from the tracker (one request) and matched to the stickers by in-game name. Ranked by
  might, the top 10% are **Relic** (at least one), the next 15% **Epic**, then 25% **Rare**,
  25% **Uncommon**, and the rest **Common**. A player the tracker doesn't list keeps the rarity
  they had (or the set file's). Kept in the store (`rarity`); nothing about players is written
  to the repository.
- **Changing rarity is handled cleanly:** a drop keeps the rarity it fell with (shown, and its
  XP, by that); a sticker already claimed keeps the XP it gave; albums show today's rarity.
- **Rank is the sticker's type** (R5, R4, R3…), taken from the game with the rarities each day (the set file's is the fallback): the page's sort switch (by type or by rarity)
  and the Discord book come in R2/R3.

Levels after 15 change nothing but the number: a record of WLO's effort.

The beacon doesn't lose levels when it goes cold (friendlier); losing one could be added later
for more tension.

The oil isn't burned by a timer running somewhere: like the planning board's turns, it's worked
out from the time of the last stoke whenever someone looks. No scheduled job is needed.

**Duplicates** ("Ember Dust" in the mock-up) give XP only, for now. Something to spend dust on
can come later if wanted.

## Where it shows

- **Discord, WLO's server:** one bot message in "🗨️・general" (owner), pinned. It's posted
  with `/fire` in the channel, so no channel ID is written in the code. The first post, and
  moving it to another channel, is for R5s and Stewards; after that anyone can type `/fire`
  in the game's channel to bring a buried message back to the bottom (the old one is removed;
  not within 2 minutes of the last time). Elsewhere, `/fire` points players to the game's
  channel (owner, 2026-12-14). It shows
  the beacon (its picture for the current state: roaring, steady, smoldering, cold), the oil, who
  stoked last and how long it has burned. Buttons:
  - **Stoke**
  - **Claim**, only while a drop is waiting
  - **My album**
  - **Open in Discord** (the Activity)

  Each press edits the message in place, so the channel doesn't fill up. The replies only the
  presser sees ("You claimed Scotty, Epic! +30 XP, level 4") are Discord's private
  ("ephemeral") replies in the channel. They're not DMs, which fail for anyone with DMs
  closed, and they keep the channel clean.
- **`/fire`:** posts the game's message (above); `action:album`, your album and level,
  privately; and for Stewards, four wipes for testing: the beacon, everyone's levels and XP,
  everyone's stickers, or everything. (It was `/lantern` until 2026-12-16.)
- **`/stickers [user] [hidden]`:** anyone's album, privately unless `hidden` is turned off;
  **`/fire-stats [hidden]`:** the leaderboards (stickers found, Shiny found, stokes, stickers
  snatched; today, this week, this month, all time), counted in `api/_lantern_stats.js`.
- **The Activity:** a **Lantern** tile for WLO members, with the beacon (tap to stoke, tap a drop
  to claim) and the album as the open book.
- **The website:** the same page, opened from the WLO alliance page, for WLO members signed in.
  The Activity and the website share pages already (as the planning board does), so this is
  one page shown in both.

Who can play: WLO members only. In Discord, by being on WLO's server; on the site, by the
signed-in alliance being WLO.

## The look: what to keep, what to change

**Keep**

- The brazier art and its four states, with the embers rising over it (and none for people
  who ask their device for less motion, as the mock-up already does).
- The album as an open field journal, two pages, with the silhouettes of stickers not yet found.
- The oil bar, the state badge, the R5 crown and the rarity pills.

**Change**

- **Colours and type:** the site's own (its themes, header font and buttons) instead of the
  mock-up's copied set, so the game follows the site's theme switch. The mock-up's own theme
  buttons go.
- **The "Discord message" panel:** goes from the page. The real message is in Discord.
- **The test buttons** (Force Drop, Force Shiny, Reset Cooldown, ± Embers): gone for players.
  On dev.la-s78.app, a small Steward-only test panel instead.
- **Emojis in the page** (🔥 ✨ 🌟): the site's line icons. Discord messages keep their emojis,
  as everywhere else on the site.
- **Pictures:** separate files the browser keeps (already extracted from the mock-up: the four
  braziers 330×391, animated, 130–270 KB each; the avatars 13–30 KB), instead of being written into the page (they
  are 1.25 MB of the mock-up's 1.3 MB, downloaded again on every visit). Smaller sizes for
  phones.
- **Wording:** "Burn time" becomes real (how long since the beacon was last cold).
- **Accessibility:** the page lets people zoom (the mock-up blocks it). The buttons are real
  buttons with labels, and the drop is announced to screen readers.

## How it's built

- **Game state** on the server, in the same Redis store as the planning board:
  - the beacon (oil, last stoke, who, when the shared cooldown ends);
  - the waiting drop (with the rarity it fell with);
  - today's rarities (from might);
  - each player's album and XP.

  Claiming is a single "take it if nobody has" step in the store, so two people pressing at
  once can't both get it. Albums are copied to the Gist daily, so players' collections are
  never lost.
- **No new Vercel function** (the plan allows 12, 10 are used): Discord's buttons go through the
  bot's endpoint (`api/interactions.js`, a new `_bot_lantern.js`), and the pages through
  `/api/dashboard?lantern=…`.
- **Stickers** listed in one data file (name, rank, rarity, picture), so adding a player is one
  line and a picture. Pictures in `images/lantern/`.
- **Text** in English, translated by the bot into the site's languages like everything else.
- **Cost:** a stoke or claim is a few store commands and one message edit. WLO playing a lot (a
  few hundred actions a day) is a small share of the free store allowance the board also
  uses. The monthly use shown to Stewards covers both.

## The steps

Each step is its own pull request, tested with Playwright and node tests, as before.

1. **L1. The game on the server and in Discord.** The rules above, the bot's message with
   Stoke, Claim and My album, the private replies, XP and levels, and `/fire`. Album as
   text at first.
   *Built.* 11 stickers (`api/_lantern_stickers.js`): JJosh (R5, Relic, no picture yet: the
   mock-up's was a placeholder), Rin, Scotty (R4, Epic), Kek, Aedan, Raph, Spartan (R4, Rare),
   zaGoburin, Beerakless, Cha0s, Elka (R3, Uncommon). The rarities of the six new stickers and
   Rin's rank are assumed, for the owner to confirm. With no Common stickers, the rarity roll is
   renormalised over the rarities the set has. Discord sends buttons to the live site only, so
   the game is played there; tests ran against a local copy of the store. Stewards can wipe
   the game (`/fire action:wipe`) to test it live, change the numbers and start again.
2. **L2. The page.** The beacon and the album as the open book, in the site's style, in the
   Activity (a Lantern tile) and on the website (from the WLO alliance page).
   *Built.* `/lantern.html` (`portal/lantern.html`, `js/lantern.js`, `_css/portal/77-lantern.css`),
   through `/api/dashboard?lantern` (`api/_lantern_page.js`). The site has no page per alliance,
   so on the website it's opened from the account card (for WLO members and Stewards), and the
   Discord message has an "Open the journal" link. In the Activity it's a tile for WLO members
   and Stewards. Officers (R4/R5) fill the journal's first page, members the second.
3. **L3. Polish and test.** Phones, the Steward test panel on dev.la-s78.app, the daily album
   copy, and a test with a few WLO players on dev.
   *Built.* The Test panel on the page (Stewards, and never on the live site): drop a sticker or
   a Shiny, end the cooldown, set the oil, beacon level ±1, work out rarities, wipe. The albums are copied to the
   Gist once a day (`lantern-albums.json`, the latest copy and the one before it; the test site
   copies to its test Gist). Phones checked down to 320 px wide and in landscape. The checklist
   for the test with players: `docs/LANTERN-TEST.md`.
   Whether Discord animates the brazier in its message (it shows animated WebP in some places,
   not all) is checked in L1; if not, the message uses a still frame, and the Activity and the
   website keep the animation.
4. **R1. Shared cooldown and rarity from might** (owner, after the first tries). The rules
   above. *Built.*
5. **R2. Pictures in Discord:** the sticker book (the owner's book picture, eight stickers a
   spread, ◀ ▶) and a profile card, drawn by the site's card renderer. *The book is built*
   (`api/_lantern_book.js`): My album and `/fire action:album` answer privately with the
   book, rarest first (R5 → R1 within a rarity), missing stickers as ink silhouettes, Shiny
   glow and ✦, ×n, the R5's crown; ◀ ▶ turn the same message. *The profile card is built*
   (`api/_lantern_profile.js`): `/fire action:profile` or Profile under the book. The
   owner's banner, level and XP bar, Discord picture, name and level title (Kindling 1,
   Ember Tender 3, Torchbearer 6, Flamekeeper 10, Beacon Warden 15, Lantern Keeper 20),
   stokes, relights, stickers, Shiny, and place in WLO by XP.
6. **R3. The page:** sort the journal by type or by rarity, and the profile card. *Built:*
   By rank (officers, then members) or By rarity (rarest first, the book split in half, each
   page headed with its rarities), remembered on the device; the profile card above the
   journal, as Discord's.
   *Themes (2026-12-15):* Classic, Christmas and New Year (scene and braziers), by the site's
   season dates (`js/theme-init.js`) or a Steward's choice, on the page and the message (the message shows the scene too, its sides cropped).
7. **L4. Live.** The message posted in WLO's channel.
8. **S. Spark round** (owner, 2026-12-15): a mini-game that can start after a stoke. Sparks
   rise from the brazier towards 5 lantern buttons above them; players race to catch a spark
   as it reaches the top. Prizes: coins (a new currency, for fire upgrades and XP boosters in
   a small shop, the general idea taken from a rival bot's composter and booster shop, with
   our own names, look and numbers) and a chance at a Shiny ("You found a shiny sticker among
   the embers!"). Buttons can sit above the picture only in Discord's newer message layout
   (Components V2), and a message can't go back from it, so each round is its own message
   under the game's, ending as the results.
   *S1, two looks tried (owner, 2026-12-15):* an emoji grid under lanterns in Discord's
   newer layout, and the round drawn on the beacon's picture. The owner chose the picture,
   in the game's own message; both test commands are gone.
   *S2, the round (built):* `api/_lantern_round.js`, the sparks in `api/_lantern_sparks.js`,
   the picture in `api/_lantern_sparkpic.js` (sharp: about 0.1 s and 60 KB a frame).
   - A stoke in Discord has a 20% chance to start one, at most one every 30 minutes;
     `/fire action:sparks` (Stewards) starts one at any time, never two at once. Page
     stokes start them too since S4b.
   - It runs in the game's message: for 15 steps of 2 s the picture is the theme's roaring
     scene with five coloured lanterns across the top and sparks fanning out of the flames
     towards them, and the buttons are 🔴 🟠 🟡 🟢 🔵 (nothing has to line up). Each step is
     a new picture (a new file name). Then the beacon and its buttons come back. While a
     round runs nothing else redraws the message (stokes from the page, claims, 🔄, the
     5-minute check wait for it).
   - A button catches the spark at its lantern, then or a step before; the first press keeps
     it, and a press with nothing there blocks that player for 1.5 s. Presses get no reply
     (owner): at the end everyone who pressed gets one private summary, in their language,
     of what they caught and any Shiny (through their last press's token).
   - Each spark: 5 XP, and a 4% chance of a Shiny sticker "found among the embers" (rolled as
     a drop, straight into the album, with its Shiny XP).
   *S3a, coins and the duplicate reroll (built):* coins are a player's `coins` field: a stoke
   2, a relight 3, a spark caught 3 (`COINS` in `api/_lantern.js`); the stoke reply and the
   round's summary say how many, the album's heading shows the total. 🎲 **Reroll** (in the
   album when the player has a duplicate, and under the claim of a duplicate) opens a private
   menu of the copies they can trade and afford: one copy and its rarity's cost (`REROLL_COST`:
   Common 15, Uncommon 25, Rare 40, Epic 60, Relic 100, by today's rarity) for another sticker
   of the same rarity, at even odds, never the one traded but maybe one they have (a gamble).
   A plain copy gives a 5% Shiny chance; a 🌟 Shiny copy (its own choice in the menu) always
   gives a Shiny. A rarity with one sticker can't be rerolled. The cost and the copy
   are taken in one script, so two presses at once can't both spend the same spare. "Wipe
   everyone's levels and XP" clears coins too. Discord only for now (the page shows them in S4).
   **Spares only (owner, 2026-12-17):** a copy can be traded only with two of its kind: two
   plain copies to trade a plain one, two Shiny to trade a Shiny (`spare`), so the last plain
   copy and the last Shiny are always kept. 1 plain + 1 Shiny has nothing to reroll.
   *S3b, the shop (built):* `api/_lantern_shop.js`; 🛒 **Shop** in the album and
   `/fire action:shop` open it privately, with two menus.
   - **The Hearth** (shared, Redis hash `hearth`: coins given to each upgrade): 🪶 Bellows
     (each stoke a 6% chance per level to flare: twice the oil), 🏺 Oil Reserve (5% slower
     burn per level, stored on the beacon at each stoke so the oil's sums stay true), 🍀 Lucky
     Embers (+1 point of Shiny chance on drops per level). Five levels each, goals 100, 200,
     400, 700, 1,000 coins (2,400 in all); gifts of 10 or 50 (no more than the player has or
     the top needs), taken in one script. A level reached is announced in the shop and the
     game's message lists the Hearth's levels.
   - **The Ember Market** (personal): ⚡ Kindle XP ×1.5 for 24 h (30), 🔥 Blaze ×2 for 24 h
     (75), 🌙 Long Burn ×2 for 72 h (180); one at a time. Long times because the cooldown is
     shared and can be hours. They multiply stoke, relight and sticker XP (claims, rerolls),
     not a spark round's.
   *S4a, coins and the shop on the page (built):* the page (and so the Activity) shows the
   player's coins and booster on the profile card, the shop under it (the Hearth's three
   upgrades with progress and Give 10 / Give 50, the Ember Market's boosters with Buy, each
   button off when it can't be afforded or a booster burns), and in a sticker's own view,
   when there's a spare copy, Reroll (and Reroll the Shiny) with its price. Their messages
   show beside them (the shop's under the shop, a reroll's in the sticker view, which then
   shows the new sticker). A stoke's message adds the bellows' flare, the booster and the
   coins earned. Through `/api/dashboard`: `lantern-give`, `lantern-buy`, `lantern-reroll`.
   *Animated Shiny stickers (built, owner 2026-12-15):* a sticker marked `shinyFx` has, besides
   its still picture (the sticker with its effects on top), `stickers/shiny/<id>-base.webp`
   (without the effects) and `<id>-fx.webp` (the effects, animated WebP, see-through, the same
   framing); the page's sticker view lays the second on the first for a Shiny copy. Not in
   the album grid or Discord (size: 0.25–0.5 MB each), nor with reduced motion.
   *S4b, spark rounds on the page (built):* a round shows on the page (and so in the Activity)
   as well as in the message: five lanterns across the top of the stage (the Classic look grows
   a band for them; the scenes have room), sparks drawn by the page from the round's seed
   (`js/lantern-sparks.js`, the server's sums copied; a test checks they agree), rising smoothly
   from the flames and glowing at their lantern while they can be caught; a lantern glows when
   one is there. Tap it, or press 1–5 (`lantern-catch`); the same rules as Discord's buttons
   (first wins, a miss rests the lanterns 1.5 s). The page says at once what a press got and,
   at the end, what the player caught (Discord's players still get their private summary).
   Every start, catch and end is sent to the open pages through Ably (the planning board's
   service; a listen-only token, `?lantern=push`), so everyone sees "🏮 Ana 2 · Bo 1" as it
   happens; the connection is only open while the page is in view. Without Ably the page asks
   every 2 s during a round (`?lantern=round`). A stoke from the page can now start a round, as
   one in Discord (the dashboard's function may run 60 s for it). On the test site a Steward can
   start one from the test panel; with no message posted there it runs on the page alone.
   **Engagement tracker (owner, 2026-12-17):** `api/_lantern_engage.js` counts, per UTC day
   and per place (website, Activity, Discord; the page says which with `via`), page opens (its
   first look, not its checks), stokes, claims (with the time since the sticker fell) and late
   claims, sparks caught, rerolls, shop and album use, and players by hour; different players
   per day and place as HyperLogLogs of a hash (an estimate; no IDs can be read back). Kept 31
   days. Stewards read it on Steward Tools (`?lantern=engagement&days=7|30`).
   **Live beacon (owner, 2026-12-17):** every stoke, sticker falling, claim and test change is
   sent on the same channel too (`beacon`: the beacon as the page sees it, names only, a waiting
   sticker as its rarity), so a waiting sticker shows on the page as soon as in Discord; before,
   the page saw it only at its next 30-second check, and claims are first come, first served.
   **Titles (owner, 2026-12-18; cosmetics, step 1):** the shop gains a Titles section (a third
   embed and a menu in Discord, `lantern:shoptitle`; a third part on the page, `lantern-title`):
   level titles as before, five earned by play and five for coins (`api/_lantern_titles.js`,
   names generic for now). The one worn shows on the profile card and on `/fire-stats`.
   **The Wandering Trader (owner, 2026-12-18; cosmetics, step 2):** a weekly shop, new each
   Monday (UTC): a title sold only that week (eight in turn) and the alliance's goal (1,000
   coins from everyone; reached: drops 5 points likelier for 48 hours). In the shop in Discord
   (`lantern:goal:<n>`, `lantern:traderbuy`) and on the page (`lantern-goal`; the title through
   `lantern-title`).
   **Flame colours (owner, 2026-12-18; cosmetics, step 3):** blue, green, violet and white for
   coins (`api/_lantern_flames.js`); the beacon burns in the last stoker's colour, in Discord's
   picture and on the page, from pictures made once (`_scripts/lantern_flames.mjs`). In the shop
   (`lantern:shopflame`; on the page `lantern-flame`). Next: frames and album covers (they can
   join the trader's rotation), then alt art with burning spare copies for coins.

## What the owner provides

- **The bot's permissions in "🗨️・general":** View Channel, Send Messages, Embed Links, Read
  Message History, and Manage Messages (to pin the game's message and move it).
- **The roster:** for each sticker, the player's name, rank (R5/R4/member), rarity, and
  picture. The five avatars in the mock-up are already extracted and can be used as they are. Rarity could follow the
  ranks (R5 Relic, R4s Epic or Rare, members Common or Uncommon), as in the mock-up, or be
  chosen.
- **A yes on the rules table** above, or changes to it.
