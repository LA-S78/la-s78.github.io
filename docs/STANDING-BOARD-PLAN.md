# Plan: a standing planning board for each server

Status: **proposed (2026-12-14), waiting for the owner's answers below.** Step 6 of Season 2's
map, after planning sessions (step 5, `docs/DECISIONS.md`).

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
and, later, the website's Territory map show the same board. (Whether this replaces sessions
or sits beside them is question 1.)

It stays in the session store, not the Gist. The Gist takes a second or two to save and has no
safe way to stop two picks landing on the same square at once; the store's one-step
compare-and-set (`TURN_SCRIPT`) already does. The board is **copied to the Gist** when it closes,
and once a day while it's open, so nothing is lost if the store forgets it (its keys expire a
day after the last change; a standing board would renew them on every change and copy).

A Steward opens a board with its rules and closes it. It also closes by itself after a limit
(question 5).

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

With a **realtime service** (Pusher or Ably, question 3):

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

When a turn starts, the bot posts "**MIA**, it's your pick on the Season 2 board (until 18:00
UTC)" with a link that opens the board, mentioning the alliance's R4/R5 role. Where it posts is
question 4. One message per turn; none for Free pick. A reminder an hour before the turn runs
out is optional (question 4).

### Who sees it

Everyone signed in sees the board, as in a session today; an alliance's R4s and R5s pick on its
turn; Stewards change any square, undo, pause, close and send it as a proposal (question 2).

## The steps

Each step is its own pull request, tested with Playwright, as before.

- **6a. The board per server.** Keyed by the server's season map; opened and closed by a Steward;
  copied to the Gist on close and daily; turns that run out when next touched; long turn lengths;
  adaptive checking. Reached from the Activity's Territory map. Usable on its own: this step
  already brings the example to roughly 60–85% of the allowance.
- **6b. Push.** The realtime service: publish on every change, subscribe on open, presence for
  who's here, the URL mapping for the Activity, adaptive checking as the fallback. Needs the
  owner's account and keys (below).
- **6c. Turn pings.** The bot's message when a turn starts (and the optional reminder).
- **6d. The website.** The board on la-s78.app's Territory map too, for members who don't use
  Activities. Then phones, and a real test with alliances in different time zones.

## What the owner sets up

- **6b:** an account with the chosen service (free plan), its keys added in Vercel (Production
  and Preview, marked Sensitive), and the URL mapping in the Discord Developer Portal. HOWTO
  will have the exact steps. For dev.la-s78.app, a second app in the same account keeps test
  boards apart.
- **6c:** possibly a channel for the pings (question 4).

## Questions for the owner

1. **Replace sessions, or keep both?** Recommended: **replace.** One board per server, with
   short turns when people plan together live and long turns otherwise. Keeping both means two
   kinds of board to explain, and two Activity launches could each run their own session.
2. **Who sees it:** everyone signed in on the server (as sessions now), or R4s, R5s and Stewards
   only?
3. **Pusher or Ably?** Both have free tiers that fit. Recommended: decide once their current free
   limits are checked (connections at once, messages a month). I'll compare them at step 6b.
4. **Where the turn pings go:** each alliance's own Discord server (the bot is already there for
   registered alliances, but a channel for it would need choosing when registering), or one
   planning channel on the main server, mentioning each alliance's R4/R5 role? And a reminder an
   hour before a turn runs out: yes or no?
5. **How long a board stays open** before it closes by itself: 7 days, 14 days, or until a Steward
   closes it?
