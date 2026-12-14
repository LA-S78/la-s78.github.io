# Keep the Lantern Lit: testing with WLO players

A checklist for trying the game with a few WLO players before it's announced (step L3 of
`docs/LANTERN-PLAN.md`). Tick things off over as many days as you like.

There are two places to test:

- **The test site, dev.la-s78.app/lantern.html.** Its own game, apart from the live one, with
  the **Test panel** for Stewards (under the beacon): drop a sticker or a Shiny, end your
  cooldown, set the oil, change the beacon's level, wipe the test game. Discord's buttons
  don't reach the test site, so test the page here.
- **The live site and WLO's Discord.** The real game. Use it for what only Discord shows
  (the message, the buttons, the private replies), then wipe it before the start:
  `/lantern action:🧹 Wipe the game and start again` (Stewards).

## 1. The page, on the test site (you, as a Steward)

- [ ] Open dev.la-s78.app, sign in, open **Keep the Lantern Lit** from the account card.
- [ ] The beacon is cold. Tap the brazier: "You relit the beacon. +25 XP", then a countdown on
      the button.
- [ ] Test panel: **End my cooldown**, stoke again: "+8%".
- [ ] **Oil 95%**: Roaring flame, the "Shiny odds ×2" pill, embers rising.
- [ ] **Oil 30%**, then **Oil 0%**: Smoldering, then Cold ash, with the right brazier picture.
- [ ] **Drop a Shiny**: the sticker floats by the brazier. Tap it: claimed, the album shows it
      glowing, XP added.
- [ ] Tap the sticker in the album: it opens larger.
- [ ] **Beacon level +1** a few times: the cooldown and the drop chance under the button grow.
- [ ] **Wipe the test game**: asked first; after it, everything is back to the start.

## 2. Phones and the Activity

- [ ] On a phone (in a browser): the page fits, the book is one page under the other, the
      buttons are easy to tap.
- [ ] In the Discord Activity (live): the **Keep the Lantern Lit** tile is there for you, and
      not for someone from another alliance.
- [ ] Turn on "reduce motion" on the phone: no embers, nothing floating.

## 3. With a few WLO players (live, then wipe)

Pick 3 to 5 players, ideally in different time zones.

- [ ] An R5 or you posts the game in "🗨️・general": `/lantern action:📌 Post the game in this channel`.
      It's pinned.
- [ ] Does the brazier move in the Discord message, or is it a still picture? (Discord shows
      animated WebP in some places, not all.) Note it for L4.
- [ ] Each player presses **Stoke**: only they see the reply; the message updates for everyone.
- [ ] One stokes on the page (Activity or website) and another in Discord: same beacon, and
      each one's cooldown counts for both.
- [ ] Two players race for a drop: one gets it, the other is told who did.
- [ ] **My album** and `/lantern` show each player their own stickers.
- [ ] Over a day or two: is the cooldown about right? Does the beacon go cold too fast or too
      slowly? Are drops too rare or too common? Tell Claude what to change (the numbers are
      in `api/_lantern.js`), then wipe.

## 4. Before the start (L4)

- [ ] Rarities and ranks agreed (`api/_lantern_stickers.js`), and JJosh's picture added.
- [ ] Wipe the live game.
- [ ] Post it again in "🗨️・general" (or leave the pinned one: a wipe keeps it).
