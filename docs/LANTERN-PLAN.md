# Keep the Lantern Lit: plan

Status: **draft, for the owner to agree (2026-12-14).** A small game for WLO, first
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
- **The look:** the site's own style first. Keep what fits from the mock-up, change what
  doesn't (below).
- The mock-up's placeholder sticker ("Everyone's…") never goes live.

## Proposed rules (numbers to agree)

| | Proposal | Why |
|---|---|---|
| Oil burns down | about 1.5% an hour (full to cold in about 3 days) | Needs a few stokes a day across time zones, never a chore |
| A stoke | +8% oil; from cold, a relight gives +35% | As in the mock-up |
| Stoke cooldown | once every 4 hours per player | A few chances a day for everyone, so a handful of people can't do it all |
| Drop chance | 28% a stoke | As in the mock-up: roughly one drop every 3–4 stokes |
| Waiting drops | one at a time; it waits until someone claims it | First to grab wins. A stoke while one is waiting adds oil but drops nothing new |
| Rarity | Common 50%, Uncommon 25%, Rare 15%, Epic 7%, Relic 3% | As in the mock-up |
| Shiny | 5%, or 10% while the oil is 90% or more | As in the mock-up: a reason to keep it roaring |
| XP | stoke 10; relight from cold 25; new sticker 30; duplicate 10 | Stoking always pays; collecting pays more |
| Levels | each level needs 50 XP more than the last (100, 150, 200…) | Early levels come quickly, later ones slower |

The oil isn't burned by a timer running somewhere: like the planning board's turns, it's worked
out from the time of the last stoke whenever someone looks. No scheduled job is needed.

**Duplicates** ("Ember Dust" in the mock-up) give XP only, for now. Something to spend dust on
can come later if wanted.

## Where it shows

- **Discord, WLO's server:** one bot message in a channel the owner chooses (pinned). It shows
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
- **`/lantern`:** your album and level, privately. For R5s and Stewards, also a way to post the
  game's message in a channel.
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
- **Pictures:** separate files the browser keeps, instead of being written into the page (they
  are 1.25 MB of the mock-up's 1.3 MB, downloaded again on every visit). Smaller sizes for
  phones.
- **Wording:** "Burn time" becomes real (how long since the beacon was last cold).
- **Accessibility:** the page lets people zoom (the mock-up blocks it). The buttons are real
  buttons with labels, and the drop is announced to screen readers.

## How it's built

- **Game state** on the server, in the same Redis store as the planning board:
  - the beacon (oil, last stoke, who);
  - each player's cooldown (expiring by itself);
  - the waiting drop;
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
   Stoke, Claim and My album, the private replies, XP and levels, and `/lantern`. Album as
   text at first.
2. **L2. The page.** The beacon and the album as the open book, in the site's style, in the
   Activity (a Lantern tile) and on the website (from the WLO alliance page).
3. **L3. Polish and test.** Phones, the Steward test panel on dev.la-s78.app, the daily album
   copy, and a test with a few WLO players on dev.
4. **L4. Live.** The message posted in WLO's channel.

## What the owner provides

- **The channel** on WLO's server for the game's message, where the bot can send messages
  and use buttons.
- **The roster:** for each sticker, the player's name, rank (R5/R4/member), rarity, and
  picture. The five avatars in the mock-up can be used as they are. Rarity could follow the
  ranks (R5 Relic, R4s Epic or Rare, members Common or Uncommon), as in the mock-up, or be
  chosen.
- **The brazier's four pictures** as files (the mock-up's animated WebPs are fine).
- **A yes on the rules table** above, or changes to it.
