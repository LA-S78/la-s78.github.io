# Planning board: the real time-zone test

A checklist for the first real test of the Season 2 planning board (step 6 of Season 2's map,
`docs/STANDING-BOARD-PLAN.md`), worked through over a day or two. Tick the boxes as you go: on
GitHub, open this file, press the pencil, change `[ ]` to `[x]`, and commit.

The idea: one board left open for a day or two, with turns long enough that each alliance picks
in its own daytime. Run it on the live site (la-s78.app and the Activity), where everyone signs
in. To try it privately first, dev.la-s78.app works too: its pings go to the test channel only
and mention nobody.

## Before the test (about 10 minutes)

- [ ] **Pings channel.** On the NAP server, a channel only R4s, R5s and Stewards can see.
- [ ] The bot has **View Channel**, **Send Messages** and **Mention All Roles** in it.
- [ ] Steward tools page → **Planning board pings** → choose the channel → **Save**. The bot
      posts a hello there.
- [ ] **Testers.** One or two R4s/R5s from each alliance, at least one alliance in a far-off
      time zone.
- [ ] Between them: someone on a **phone**, someone on the **website**, someone in the
      **Activity**.
- [ ] Told everyone it's a test: what's picked isn't a real plan unless you decide to keep it.
- [ ] Noted this month's use before starting (the Steward's rules form, "This month: N% of the
      free allowance"): ____ %

## Opening the board

- [ ] Territory map (website or Activity) → Season 2 → **Join** → **Start again** (the board is always open).
- [ ] Rules: **Rounds**, 1 or 2 picks per turn, **turn timer 4 or 8 hours**, **Ping each turn
      in Discord** on.
- [ ] **Start again**, and confirm. The first alliance is pinged within seconds.

## Day 1

**Pings**

- [ ] One ping per turn, mentioning only that alliance's role.
- [ ] The end time shows in each reader's own time, with a countdown.
- [ ] **Open in Discord** opens the Activity on the board.
- [ ] **Open on the website** opens the board on la-s78.app.

**Turns nobody is watching**

- [ ] A turn whose time runs out moves on by itself, and the next alliance is pinged. The move
      happens when someone next opens or checks the board, so the ping can come a little after
      the turn's end time.

**Live updates**

- [ ] A small green dot by "Season 2" in the board's bar.
- [ ] A pick made in the Activity shows on the website within a second or two.
- [ ] A pick made on the website shows in the Activity within a second or two.
- [ ] "N here" counts people in both places.

**Who sees what**

- [ ] On a phone: picking works and the bar fits the screen.
- [ ] A member (R1) sees the normal map, with no board.

**Steward controls** (try each once)

- [ ] Skip turn
- [ ] Give turn
- [ ] Pause, then Resume (Resume pings the turn again)
- [ ] Undo
- [ ] Rules (for example a shorter timer, to speed things up)

Notes, day 1:

-

## Day 2

- [ ] Turns kept moving overnight, and each alliance was pinged in turn.
- [ ] The far-off alliance took its turn in its own daytime.
- [ ] Live updates still on (green dot) after a long time away.
- [ ] Ably's dashboard (the live app → **Stats**) shows the messages.

Notes, day 2:

-

## Ending the test

- [ ] **Start again**, on Free pick. A copy is saved, so the real planning can start from "The last closed
      board".
- [ ] Sent as a proposal, if the plan is worth keeping; otherwise just started again.
- [ ] Noted this month's use after the test: ____ %
- [ ] Asked the testers: did the ping times make sense to them? Was anything confusing?

What the testers said:

-

## If something goes wrong

Send a screenshot, the time it happened, and whether it was in the Activity or on the website.

- **No green dot:** live updates aren't connecting. The board still works, just checking a
  little more slowly.
- **No pings:** check the bot's three permissions in the channel, and that a channel is chosen
  on the Steward tools page. A board opened before the channel was chosen needs closing and
  opening again.
