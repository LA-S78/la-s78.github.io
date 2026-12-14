# Plan: a standing planning board for each server

Status: **agreed (owner, 2026-12-14); 6a and 6b done (Ably set up by the owner), 6c (turn pings) done, 6d (the website) done; then a real test with alliances in different time zones (`docs/BOARD-TIME-ZONE-TEST.md`).** Step 6 of Season 2's map, after planning
sessions (step 5, `docs/DECISIONS.md`). The owner's answers are under "Decisions" at the end.

## Why

Step 5's sessions are live events: a Steward starts one inside a Discord Activity, everyone in
that Activity plans together, and it ends after 3 hours or when the last person leaves the
Activity (Discord ends that launch, and the next group gets a fresh one). The server's alliances
are spread across time zones (owner, 2026-12-14), so getting their R4s and R5s into one room
at one hour is hard.

A **standing board** stays up for days. Alliances drop in when they're online, take their turn,
and leave. Nobody has to keep it running.

Goals:

1. **Plan across time zones.** An alliance's turn waits for it (within a time limit), and the
   alliance is told when its turn comes.
2. **Stay inside the free plans.** The store (Upstash, 500,000 commands a month, new sessions stop
   at 420,000) and Vercel's monthly function calls. A board left open for days must cost next to
   nothing while it's quiet.
3. **Instant when people are there together.** A pick shows on everyone's screen at once.
4. **Keep what works.** The turn rules (`api/_map_session_turns.js`), Undo, Pause, the log, the
   views (Session / Live / My plan / Alliance plan) and Submit Plan stay as they are.

## The design

### One board per server, not per Activity launch

Today a session is keyed by the Activity's launch (`instance_id`). The standing board is keyed by
the **server's season map** instead (for example `board:s2`), so every launch of the Activity
and, later, the website's Territory map show the same board. It **replaces sessions** (owner): short turns when
people plan together live, long turns otherwise.

It stays in the session store, not the Gist. The Gist takes a second or two to save and has no
safe way to stop two picks landing on the same square at once; the store's one-step
compare-and-set (`TURN_SCRIPT`) already does. The board is **copied to the Gist** when it closes,
and once a day while it's open, so nothing is lost if the store forgets it (its keys expire a
day after the last change; a standing board would renew them on every change and copy).

A Steward opens a board with its rules, and it **stays open until a Steward closes it** (owner).
**Submit Plan doesn't close it** (owner: a rejected proposal mustn't wipe the work): the board
carries on, and the log says it was sent. Closing keeps its last copy in the Gist, so a Steward
can open a new board from it.

### Turns that wait

- **Rounds with long turns:** 1, 3, 6, 12 or 24 hours a turn, as well as today's minutes.
- **Turns move on without anyone watching.** Today the open pages pass a turn on when its
  timer ends. With nobody looking, that never happens. Instead, whoever next touches the board
  (any check, pick or page opening) works out how many turns have run out since, in one step
  on the server, and the log says "MIA's turn ran out" for each. No scheduled job is needed.
- Free pick and Steward's call work as today.

### Push instead of asking every few seconds

Today each open page asks the server every 2.5 or 5 seconds, and who's here every 20 seconds.
For a board left open that's most of the cost: about 1,000,000 store commands a month for 5
people dropping in for 20 minutes every 2 hours (more than twice the allowance), and as many
Vercel function calls.

With a **realtime service** (**Ably**, recommended below):

- When something changes, our server saves it as today and then **publishes** it to the board's
  channel. The message carries the change itself, so pages don't read the store back.
- Pages **subscribe** to the channel when they open the board, read it once, and then only
  listen. Nothing is fetched while it's quiet.
- **Who's here** comes from the service's presence list (who's connected to the channel), not
  from the store.
- Only signed-in people may join the channel: our `/api` signs each page's request to join
  (the services' "private" or "presence" channels), checking their login pass as it does now.
- **If the service is down or blocked,** pages fall back to **adaptive checking**: every 2.5 s
  while things happen, slowing step by step to 60 s when nothing changes, "who's here" every 2
  minutes. The board keeps working, just more slowly.

Estimated use for that example (5 people, 20 minutes, every 2 hours, quiet most of the time):

| Staying up to date | Store commands a month | Share of the allowance |
| --- | --- | --- |
| Today's checking | about 1,000,000 | about 250% |
| Adaptive checking only | about 250,000–350,000 | about 60–85% |
| Push (adaptive as fallback) | about 30,000–60,000 | under 15% |

On the service's side: a pick sent to 5 viewers is about 5 messages, so a few hundred a day,
well inside the free tiers. Their free tiers limit how many people can be connected at once (about
100 to 200 as far as known; check the current numbers before choosing).

**Inside Discord** an Activity can only connect to addresses Discord allows, so the service's
address is added as a URL mapping in the Developer Portal (`docs/HOWTO.md`, "Set up the Discord
Activity"), and `js/activity-frame.js` sends the connection through it.

### Telling an alliance it's their turn

When a turn starts, the bot posts "**@MIA**, it's your pick on the Season 2 board (until 18:00
UTC)" with a link that opens the board, in **one planning channel on the NAP Discord server**
(owner). A Steward chooses the channel on the Steward tools page. It mentions the alliance's tag
role (the NAP server's roles are a tag role plus R4/R5, so there's no "MIA R4" role to mention).
Discord only notifies people who can see the channel, so the channel should be visible to R4s,
R5s and Stewards only: then only MIA's officers are pinged. One message per turn; none for Free
pick. A reminder an hour before the turn runs out: not in 6c (it would need a timed job; the
ping already says when the turn ends, counting down in each reader's own time), to add later if
wanted.

### Who sees it

**R4s, R5s and Stewards only** (owner). Members see the regular maps, with no board, no bar and
no Session view; the server refuses them the board, not just the page. An alliance's R4s and R5s
pick on its turn; Stewards change any square, undo, pause, close and send it as a proposal.

## The steps

Each step is its own pull request, tested with Playwright, as before.

- **6a. The board per server.** Keyed by the server's season map, replacing sessions; opened and
  closed by a Steward, kept after Submit; R4s, R5s and Stewards only; copied to the Gist on close
  and daily; turns that run out when next touched; long turn lengths; adaptive checking. Reached
  from the Activity's Territory map. Usable on its own: this step already brings the example to
  roughly 60–85% of the allowance.
- **6b. Push.** The realtime service: publish on every change, subscribe on open, presence for
  who's here, the URL mapping for the Activity, adaptive checking as the fallback. Needs the
  owner's account and keys (below).
- **6c. Turn pings.** The bot's message in the planning channel when a turn starts; the channel
  chosen on the Steward tools page.
- **6d. The website.** The board on la-s78.app's Territory map too, for members who don't use
  Activities. Then phones, and a real test with alliances in different time zones.

## What the owner sets up

- **6b:** an account with the chosen service (free plan), its keys added in Vercel (Production
  and Preview, marked Sensitive), and the URL mapping in the Discord Developer Portal. HOWTO
  will have the exact steps. For dev.la-s78.app, a second app in the same account keeps test
  boards apart.
- **6c:** a channel on the NAP server for the pings, visible to R4s, R5s and Stewards only, where
  the bot can post and mention roles.

## Pusher or Ably

Both free plans fit this server easily (checked 2026-12-14; their pricing pages have the live
numbers):

| | Ably (free) | Pusher Channels (Sandbox, free) |
| --- | --- | --- |
| Messages | 6,000,000 a month (then slowed to 1,600 an hour) | 200,000 a day (hard limit) |
| Connected at once | 200 | 100 (hard limit: new ones are refused) |
| Other limits | 500 people a month, 200 channels at once | per account |
| Missed messages | kept for a while: a page back from the background catches up | none: the page reads the store again |
| Library for the page | larger (its smaller "modular" build helps) | small and simple |
| Owner | Ably, a company that only does realtime | MessageBird (Bird) |

**Ably's pros:** twice the room for people connected at once (one connection per open page;
only R4s, R5s and Stewards open the board, so a few dozen at most, but a live event could grow);
a page that was in the background or lost its connection gets what it missed from Ably, without
reading our store again (which saves commands, the point of this step); publishing is one plain
HTTP call with the key; presence is built in. **Cons:** a bigger library for the page; 500
people a month (far more than the server's officers); a little more to set up.

**Pusher's pros:** the simplest to use, with a small library; a daily cap, so one busy day can't
use up a month. **Cons:** 100 connected at once, refused outright past that; no catching up on
missed messages; the product's owner has changed hands, and its documentation has moved.

**Recommended: Ably.** The connection headroom and catching up after a lost connection matter
more here than the library's size.

## Decisions (owner, 2026-12-14)

1. **Replace sessions** with the standing board.
2. **R4s, R5s and Stewards** see the board; members see only the regular maps.
3. **The service:** Ably (owner, 2026-12-14).
4. **Turn pings** go to one channel on the NAP Discord server, mentioning the alliance.
5. **The board stays open until a Steward closes it,** and stays after Submit Plan, so a rejected
   proposal doesn't wipe the work.
