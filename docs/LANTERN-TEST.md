# Keep the Lantern Lit: testing with WLO players

A checklist for trying the game with a few WLO players before it's announced (step L3 of
`docs/LANTERN-PLAN.md`). Tick things off over as many days as you like.

There are two places to test:

- **The test site, dev.la-s78.app/lantern.html.** Its own game, apart from the live one, with
  the **Test panel** for Stewards (under the beacon): drop a sticker or a Shiny, end the
  cooldown, set the oil, change the beacon's level, work out rarities, wipe the test game. Discord's buttons
  don't reach the test site, so test the page here.
- **The live site and WLO's Discord.** The real game. Use it for what only Discord shows
  (the message, the buttons, the private replies), then wipe it before the start:
  `/fire action:🧹 Wipe the game and start again` (Stewards). To keep players' albums
  between tries, wipe only the beacon, or only the levels and XP.

## 1. The page, on the test site (you, as a Steward)

- [ ] Open dev.la-s78.app, sign in, open **Keep the Lantern Lit** from the account card.
- [ ] The beacon is cold. Tap the brazier: "You relit the beacon. +25 XP", then a countdown on
      the button (the cooldown is shared: everyone waits).
- [ ] Test panel: **End the cooldown**, stoke again: "+12%". (The panel's button also lets the
      last stoker go again; for players, the next stoke must be someone else's.)
- [ ] Without the panel, once the countdown ends: the button says "Someone else's turn".
- [ ] **Work out rarities now**: on the test site it says the tracker didn't answer (the test
      site doesn't use the tracker unless `TRACKER_ON_TEST` is on in Vercel's Preview
      settings). On the live site it happens by itself once a day.
- [ ] **Oil 95%**: Roaring flame, the "Shiny odds ×2" pill, embers rising.
- [ ] **Oil 30%**, then **Oil 0%**: Smoldering, then Cold ash, with the right brazier picture.
- [ ] **Drop a Shiny**: the sticker floats by the brazier. Tap it: claimed, the album shows it
      glowing, XP added.
- [ ] Tap the sticker in the album: it opens larger.
- [ ] A **Shiny Magtasil or Simba** (drop a Shiny until one comes, or ask Claude to give you
      one): opened in the album, her roses / his spell move; a plain copy, and any other
      Shiny, show the still picture.
- [ ] **Beacon level +1** a few times (an hour more kept lit each): the ribbon's level, "Next
      level" and the Shiny chance in the line under the button go up; the oil burns faster.
- [ ] **The oil rules:** stoke (+10 XP and coins), let someone else stoke, stoke again within 10
      minutes: oil only, "No rewards this time", and the line under the button says when your
      next rewarded stoke is (**My rewards now** in the panel clears it). The drop chance follows
      the oil (**Oil 95%**: 20% and "Best drop odds"; **Oil 30%**: 5%). Let it go cold: level 1,
      the best streak kept. In Discord the message reads "Level n · lit … · best …", both in hours.
- [ ] **Events:** test panel **A gale now**: a box under the Stoke button and a line and a
      🛡️ button on the Discord message; the oil falls three times as fast. Four players shield
      it (each +10 XP, +4 coins): "held off by …". **An oil thief now**: five barrels; each player
      searches one (the searched ones grey out); the finder gets +20 XP, +10 coins and the stolen
      oil back. **End the event** lets one run out ("blew itself out", "got away").
      Pictures: during a gale snow blows across the still wind over the brazier (nothing rocks back and forth); the thief peeks out beside it,
      paws up once caught (gone if he got away); barrels on the search buttons. In Discord the
      message's picture shows snow blowing across the beacon, then the thief peeking or caught
      beside it (the first time each mix shows it may take a second or two to appear); back to
      the plain picture when a gale is over or the thief got away.
- [ ] **An event moves the message (live, Discord):** when an event begins at a 5-minute check
      with other messages below the game's, it's posted anew at the bottom (still pinned, the
      old one gone). If it was the newest already, it's only edited. (Test panel events don't
      move it.)
- [ ] **Steward events (live, Discord):** `/fire action:🌬️ Start a gale now (Stewards)` while the
      fire burns: "The event has started", and the gale shows on the message (moved down to be the
      newest) and the page. Try another: "An event is running already: end it first". `/fire
      action:⏹️ End the running event now`: "The event is over", the message says it blew itself
      out. On a cold beacon only 🐪 the caravan starts ("The beacon is cold…"). A player who tries
      a choice gets "Only Stewards can start or end an event."
- [ ] **A sticker for a helper:** solve a few events. About half the time the line saying how it
      ended adds "🎁 <name> found a sticker: <sticker> (<rarity>)", on Discord's message and the
      page alike: the thief's finder, or one of those who shielded, dried (or bought kindling) or
      chipped in. The one who solved it is told in their reply; the finder, if it's them, "🎁 You
      found a sticker: … new in your album! +n XP", and the sticker is in their album.
- [ ] **Same words, shorter (page and Discord):** a stoke's reply is at most four short lines:
      "🔥 Stoked: 72% oil (+12%) · +10 XP · 🪙 +3 (57)", then any extras (bellows, damp wood,
      booster, beacon level, a sticker fell out), "⭐ Level n · x/y XP" and "⏳ Next stoke in 1
      minute (someone else's) · your rewards again in 10 minutes". The page's toast shows the
      same lines (the first coloured, sticker names bold); a claim and each event button too.
- [ ] **Rescue caravan:** let a fire of level 5 or more go cold (or test panel **A caravan
      now** at a cold beacon, any level): "A rescue caravan!", the level it brings back, its
      price (50 + 5 a level), 🪙 Chip in and 👋 Send it away (0/4). A player with fewer coins
      than a chip gives what they have; with none, "You have no coins to chip in". Paid: the
      fire is back at that level at 40%. Out again within the hour: half as much again. Four
      players sending it away: it leaves, coins back at once, nobody gets a sticker. Relight a
      cold fire before the check: the caravan still comes and still brings the level back.
- [ ] **Caravan and damp wood:** test panel **A caravan now** at a lit beacon:
      🪙 Chip in 10 (n/60); with fewer coins a press gives what the player has. At 60 the barrel
      goes in (+40%). 👋 Send it away works here too (4 players).
      **End the event** before it's paid: at the next 5-minute check everyone's coins come back
      ("left unpaid: the coins went back"). **Damp wood now**: the Stoke button says +6%, a stoke
      says the wood is damp; 🪵 Dry the wood (3 players, each +10 XP, +4 coins) or 🔥 Dry kindling
      (20 coins, +15 XP) ends it. Pictures: the merchant and his camel beside the brazier while the
      caravan waits, rolling the barrel over once it's paid (in Discord too); damp wood: rain,
      wet logs at the brazier's foot and steam rising over the flames (in Discord the rain holds
      still); a coin pouch and a bundle of kindling on their buttons.
- [ ] **Shooting star:** test panel **Shooting star now**: the star crosses the top of the scene every
      few seconds, 🌠 Make a wish works once a player and says what it brought (coins, XP or a
      sticker). The Stoke button works all the while. After 5 minutes (or **End the event**) the
      outcome says how many wishes were made and who found a sticker, in Discord too.
- [ ] **Fireworks:** test panel **Fireworks now**, in the New Year scene: the painted fireworks
      go; each player picks one of five colours and its rocket stands in the snow. After 5
      minutes (or **End the event**) they all go up, the favourite colour fills the sky, and its
      pickers get 10 coins. In Discord: a rocket of each colour, five buttons with counts, then
      the launch as a moving picture for about 2 minutes, and a 📜 message with the favourite.
- [ ] **Snowball fight:** test panel **Snowball fight now**, in the Christmas scene: five frost imps
      stand round the fire. Each player has three snowballs; pressing an imp or its button throws
      one, and a hit imp reels and runs off. With more players an imp takes more hits (the number
      on its button). Send all five off: +15 coins and +10 XP for everyone who threw. Leave some
      (or **End the event**): each throws at the fire and it loses 3% oil. In Discord: the imps
      left in the picture, five buttons, and a 📜 message with how it went.
- [ ] **Sleeping dragon:** test panel **Sleeping dragon now**: a dragon asleep on gold at the front
      left. Pressing it, or **Take 3**, gives 3 coins and 10 XP, once. After two players an eye opens,
      after four both do; whoever wakes it gets nothing and it ends. Then pick yourself under **Who is
      Kek?** in the Steward card and start another: your button is **Ride the dragon**, it flies off
      over the fire, and everyone can take one safe handful of 8. In Discord: one button, the picture
      follows, and Kek's press is the ride.
- [ ] **Frozen sticker:** test panel **Frozen sticker now**: a block of ice with a blurred sticker in
      it stands left of the fire, dripping, and the characters there step away. Stoke: it cracks and
      steams, 20% is gone (5% for a later stoke of yours) and the sticker is clearer. At 100% it bursts,
      then one helper is told they have the sticker. Discord: no new button, a bar in the message, the
      ice in the picture.
- [ ] **Crackers:** test panel **Crackers now**: a cracker lies before the fire. Press it, or **Hold one
      out**: your name is at its left end, and you can't pull it yourself. A second player presses
      **Pull with …**: BANG, the halves fly apart, and one of the two has 👑 (12 coins and maybe a
      sticker; the other 5; both 10 XP). Their character by the fire wears a paper crown until it's
      over. One each. Leave one held out: after 3 minutes a villager pulls it. Discord: one button, the
      cracker in the picture, no crowns.
- [ ] **Gift swap:** test panel **Gift swap now**: choose a wrapping (5 coins, +10 XP): your gift drops on the
      pile before the fire, and the buttons go. With fewer than 5 coins it says so and takes nothing. After
      5 minutes your gift shakes and opens, with whose it was and 5 to 15 coins, and each character has theirs
      by their feet. Never your own; alone, it's the caravan merchant's. From 4 players on, someone has a
      sticker. Discord: four buttons, a pile that grows in the picture, and who has whose at the end.
- [ ] **Whose shadow?:** test panel **Whose shadow? now**: a black outline stands in a warm light left
      of the fire, with four names. One guess each (+10 XP), and nobody's guess shows. After 2 minutes
      it lights up as the sticker, the right name turns green, and right guesses get 10 coins (and,
      in a real one, a share of the sticker pool: 10% a player who guessed, 60% each at most). In
      Discord: four buttons, the shadow in the picture, then the sticker.
- [ ] **Hiding cat:** test panel **Hiding cat now**: a barrel, a sack, a crate and a basket stand in
      front of the fire, and a tail pops up behind one every few seconds, most behind the same one.
      One guess, by its button or the thing itself: 10 XP. After 3 minutes (or **End the event**) the
      cat comes out, and right guesses get 10 coins. In Discord: four buttons, the tail moves with
      each press or minute, and the recap says where it was.
- [ ] **Practice fire (Discord, live only):** in a thread, a Steward types `/fire-demo`.
      Pick each thing in its menu and press its buttons: the picture and words follow, the answer is
      private and ends "Just practice", and pretend players (🎭) finish it a few seconds later. Your
      coins, XP and stickers, and the real fire, are as before. A player who isn't a Steward can type
      `/fire-demo` there to bring it down (the older post goes), but can't start it anywhere else.
- [ ] **Practice fire (the page):** **Practise events**, beside Info. Pick each of the fourteen and
      press its buttons: it looks and answers as the real one, and the pretend players (🎭) finish it a
      few seconds later. The oil, the tabs and Stoke are away (Stoke comes back for the frozen
      sticker). Start a real event meanwhile: a bar says so, and **Go back** takes you to it. After
      **Leave**, your coins, XP, stickers and the real fire are as before.
- [ ] **Marshmallow:** test panel **Marshmallow now**: it's held over the fire, pale for
      30 seconds, then browns smoothly at its own speed (golden by 1:10 to 1:50, brown by 2:10 to
      3:50; Discord's picture in steps, a few seconds after each), and catches fire at a secret moment, 1:25
      to 5:50 after it began: its top catches fire in the fire's colour (the ordinary flame, in any fire shape) and the black spreads down, for 20 seconds from when each page hears of it. No timer is shown anywhere. **Grab it** works once a player: 3, 8
      or 12 coins by its stage, now and then a sticker with a brown one; just after it burned, "Too
      late". The outcome says who grabbed theirs at each stage, in Discord too.
- [ ] **Wipe the beacon**: back to level 1, your album and level stay. **Wipe levels and XP**
      and **Wipe stickers** each clear only that. **Wipe the test game**: everything.

## 2. Phones and the Activity

- [ ] On a phone (in a browser): the page fits, the book is one page under the other, the
      buttons are easy to tap.
- [ ] In the Discord Activity (live): the **Keep the Lantern Lit** tile is there for you, and
      not for someone from another alliance.
- [ ] Turn on "reduce motion" on the phone: no embers, nothing floating.
- [ ] In the Discord Activity on a computer, open the Lantern and make the Activity small: the
      fire, the oil and a **Stoke** button fill the window, and Stoke works. No button: Discord
      refused to let the window be pressed.
- [ ] The same on a phone (the pop-up after minimising): the fire and the oil only. Open it
      again: the game is as you left it.

## 3. With a few WLO players (live, then wipe)

Pick 3 to 5 players, ideally in different time zones.

- [ ] An R5 or you posts the game in "🗨️・general": `/fire`. It's pinned.
- [ ] A player types `/fire` there: the message moves to the bottom. In another channel,
      they're told where the game is.
- [ ] Does the brazier move in the Discord message, or is it a still picture? (Discord shows
      animated WebP in some places, not all.) Note it for L4.
- [ ] Each player presses **Stoke**: only they see the reply; the message updates for everyone.
- [ ] One stokes on the page (Activity or website) and another in Discord: same beacon, same
      shared cooldown. The same player can't stoke twice in a row (told to wait for someone
      else), but can relight it if it has gone cold.
- [ ] The next day: are the rarities what you'd expect from everyone's might (strongest Relic)?
- [ ] Two players race for a drop: one gets it, the other is told who did.
- [ ] The message's colour: green when it can be stoked, orange right after a stoke, back to
      green within a second or so of the cooldown ending, charcoal when the fire is out.
- [ ] **On the page:** the profile card (banner, your picture, name, title, level, the four
      numbers and your place in WLO) and the journal's **By rank / By rarity** switch; the
      choice is still there after a reload. Check on a phone too.
- [ ] The message's buttons are icons only (🔥 ✨ 📖 🌐 🔄) and fit on one line, on a phone too.
- [ ] **🔄 Refresh** under the message: right after a cooldown ends (before the 5-minute
      check), pressing it turns the message green at once.
- [ ] **Countdown:** during the cooldown the status line reads "the next stoke opens at
      14:32:05 (in 12 minutes)", in your own time zone; "stoked … ago" and "goes cold in …"
      are redrawn at least every 5 minutes while the fire burns; "Updated" under it shows when it was drawn.
      Pressing 🔄 changes "Updated" and the "in…" part catches up. Pressing 🔥 too early, and
      a stoke's reply, give the clock time too.
- [ ] **Guests:** Seventy (PHNX) is on the ember-edged guest leaf under the journal, not on
      the WLO pages, in both sort orders; in the Discord book, on the last spread with an ember
      heading. Claiming Seventy counts towards the album and the reply says [PHNX].
- [ ] **Heroes:** once a hero sticker exists, it is on its own leaf (royal purple, "Last
      Asylum's own heroes…") just before Odds & ends; its view says "Heroes · Epic" with no
      rank; Discord's book has a Heroes spread and `/stickers` a 🦸 **Heroes** list.
- [ ] **Odds & ends:** Brick is on the last leaf (moss green, "Not players…"), after Guests
      from afar, in both sort orders; its view says "Odds & ends · Rare" with no rank; in the
      Discord book it has the last, green spread; a claim of Brick says 🎲.
- [ ] **Spark round:** a Steward runs `/fire action:✨ Start a spark round now`. The
      game's message becomes the round for 30 seconds: the beacon's picture with five
      coloured lanterns and sparks rising, and 🔴 🟠 🟡 🟢 🔵 buttons. Presses get no reply.
      Two players race for the same spark; pressing every button at once catches nothing.
      Afterwards the beacon and its buttons are back, and everyone who pressed gets one
      private summary (and any Shiny). A stoke now and then starts one by itself (20%, at
      most every 30 minutes). Check on a phone: does the picture change smoothly?
- [ ] **After a round:** a new message "📜 🏮 Last spark round: Ana 3 · Bo 1" (or "no sparks
      caught", plus any stickers found) appears once under the beacon; the beacon's own status
      no longer lists it. **After an event** (solved or run out): a "📜 …" message with how it
      went, once; the status shows only the running event.
- [ ] **Coins and rerolls:** a stoke's reply says "🪙 +3 (total)" (a relight +4), and the
      round's summary counts 🪙 too; the album's heading shows the total. With a duplicate
      and enough 🪙 (Common 15, Uncommon 25, Rare 40, Epic 60, Relic 100), 🎲 **Reroll** in
      the album (or under a duplicate's claim) lists the copies you can afford, a 🌟 Shiny copy
      as its own choice; choosing one swaps it for another sticker of the same rarity (maybe
      one you have) and takes its cost. A Shiny copy gives a Shiny. With too few coins, it says
      how many the cheapest needs. With 1 regular + 1 🌟 Shiny of a sticker there's nothing
      to reroll (🎲 says you need two of the same kind); with two of a kind only that kind is
      offered, and the menu counts that kind's copies ("Rin ×2", "🌟 Rin ×2").
- [ ] **Burning a spare:** 🎲 **Reroll or burn** in the album: under the reroll menu (or the
      "too few coins" line) a 🔥 menu lists every spare with what it burns for (Common 6 …
      Relic 40, a 🌟 Shiny copy twice that), even with no coins. Choose one: it asks "Burn one
      … for … 🪙? It's gone for good." with 🔥 **Burn it** and **Back**. Back shows the menus
      again, nothing burned; Burn it says "You burned a … for … 🪙. You have … now." with the
      menus under it (a reroll menu appears if you can now afford one). Pressing an old Burn it
      again says you don't have a spare any more. With nothing spare left it says so.
- [ ] **Daily bonus:** your first stoke of the day (UTC) that earns rewards: in Discord the
      reply has a 🎁 card with a sticker ("Daily bonus, your first stoke today: …"), on the page
      the toast has the line and the sticker's picture, and it's in your album. A later rewarded
      stoke the same day: no bonus. After midnight UTC: again.
- [ ] **Merging in Discord:** with 5 spare regular copies of one rarity (e.g. 6 copies of one
      Common, or 3 + 4 of two), 🎲 **Spares & alt art** shows a ⚗️ menu "Merge 5 Common spares ·
      Into a random Uncommon"; with 3 spare 🌟 Shiny copies of one rarity, "Merge 3 Shiny …".
      Choose one: it lists the copies it will use and asks; **Merge them** shows the new
      sticker's card (the moving Shiny for a Shiny merge), the copies go (your last regular copy
      and last Shiny of each are kept). Pressing an old **Merge them** again: nothing merged.
      No relic option ever.
- [ ] **Merging on the page:** open a sticker you have spares of: under the burn buttons,
      "Merge 5 → Uncommon" (greyed out with how many you have when short) and, with Shiny
      spares, "Merge 3 Shiny → Uncommon". Press once ("Press again to merge 5 copies"), again:
      the new sticker's picture and "Merged into … new in your album!" (or a duplicate).
- [ ] **Alt art in Discord:** with Spartan in your album, 🎲 **Spares & alt art** shows a 🎨
      menu ("Unlock Spartan's alt art", even with no spares). Choose it: the alt picture, the
      price (2 spare copies + 200 🪙) and **Unlock**, greyed out with the reason when you
      haven't the spares or the coins. With 4 copies and 200 🪙: Unlock says it's yours, coins
      and two copies go, and the album's book picture shows the alt. The menu now says
      "Spartan: show the original"; choose it and the album shows the original again.
- [ ] **Alt art on the page:** open Spartan: a small look at the alt art, the price and
      **Unlock alt art · 2 copies + 200**. Press once ("Press again to unlock it"), then
      again: the big picture and the album's slot become the alt art, and **Show the
      original** switches back. A second link downloads the alt art.
- [ ] **Burning on the page:** open a sticker you hold 3 times (2 regular + 1 Shiny):
      **Burn a copy · +6** under the reroll button. Press once: it turns orange, "Press again
      to burn it"; wait 4 seconds and it goes back. Press twice: "You burned a Rin for 6
      coins", the coins on the profile card go up, the count goes down, and with 1 + 1 left the
      buttons are gone and the note says only a spare can be rerolled or burned.
- [ ] **The shop:** 🛒 **Shop** in the album (or `/fire action:🛒 The shop`) shows your
      coins, the Hearth's three upgrades with their levels and progress, and the boosters.
      Give 10 🪙 to an upgrade: the shop comes back saying so, with its new level (the game's
      message doesn't list the Hearth). Buy ⚡ Kindle: your next stoke says "XP ×1.5 from
      your booster"; the shop won't sell another until it ends.
- [ ] **The shop on the page:** on `/lantern.html` (and in the Activity), the profile card
      shows your coins; the shop under it lists the Hearth and the boosters. Give 10 to an
      upgrade and buy a booster: the shop says so beneath it and the coins go down. Open a
      sticker you have twice (both regular): **Reroll a copy** trades it and shows the new
      sticker. Open one you hold as 1 regular + 1 Shiny: no buttons, and a note that the last
      of each kind is kept.
- [ ] **Titles:** the shop's 🏷️ Titles (Discord) lists the level, earned and bought titles,
      with ✅ on yours, progress on the earned ones and prices. Choose one you have in the menu:
      the shop says "You now wear…", and your profile card and `/fire-stats` show it. Buy one
      (coins go down, worn at once); choose "Your level's title" to go back. On the page the
      same under the shop: Wear / Buy buttons, the worn one marked "Wearing".
- [ ] **New stickers (Steward Tools):** pick a raw picture: the previews show the sticker cut
      out with a white outline (on a picture with a solid background); untick "Take away the
      background" and a warning says it would be a square. Fill in the name, who it is and the
      rarity; send. It shows in the list as "Waiting for approval" with both pictures. Approve
      it: "Approved: joins with the next update". Send another and reject it (press twice): it
      disappears. After the next update the approved one says "In the game"; clear it.
- [ ] **Tabs (page, 2026-12-18):** on a phone, the game is at the top and a row of six tabs
      under it (Album, Profile, Ranking, Shop, Style, Fire), all in one row with no sideways scrolling.
      Only one part shows at a time, so the page is much shorter. Each tab works: buying in the
      Shop, its Shop / Trader switch (reload: the same side is open) and the trader's goal,
      flame colours and titles in Style (the "bought" message shows just under the tabs), and
      the fire's numbers in Fire (Stewards: the Theme menu there; on the test site the Test
      panel too). Reload: the same tab is open. With a keyboard, the arrow keys move between
      tabs. Also try it in the Discord Activity.
- [ ] **Ranking (page):** the Ranking tab shows the same ten, in the same order, as
      `/fire-stats` for the same board and time. Your row is outlined; outside the ten, your
      place is under the list. Each board and time range loads when picked.
- [ ] **Duplicates (page album):** next to By rank / By rarity, **Duplicates** with how many
      stickers have a spare copy. On: only those stickers show (with either sort, guests
      too); a sticker with one plain and one Shiny copy is not a duplicate (neither can go).
      Burn or reroll the spare in its view and it drops out. With no spares: a line says so.
      Off again (or reload): the whole album.
- [ ] **The album folds (page, on a phone):** Officers is open, every other section is one
      line with how many you hold. Tap a heading: it opens; reload: it's still open. Find a
      sticker for a folded section: a red dot on its heading until you open it. Duplicates,
      Owned or a part chosen in Show: everything with a match is open.
- [ ] **Burn animation (page):** open a sticker with a spare and burn it (press twice): the
      sticker burns away from the bottom up (flames, a scorched edge, embers), the coins pop
      up, the sticker comes back and the toast says what you got. The buttons can't be
      pressed while it burns. With "reduce motion" on (phone or computer settings): a short
      fade instead. Also try it in the Discord Activity.
- [ ] **Burn animation (Discord):** 🎲 in the album, choose a spare in the 🔥 menu, 🔥 **Burn
      it**: the reply says "You burned a … for … 🪙" with the sticker burning away from the
      bottom up under it (no buttons meanwhile). After about 3½ seconds the picture goes and
      the reroll and burn menus come back under the same line. Check it in Discord's light
      and dark themes (no box around the sticker) and on a phone. The first burn of a sticker
      can take a moment longer to show (it's drawn then, and kept).
- [ ] **Renamed titles (2026-12-18):** the new names show (Ash Sifter at level 1, Arsonist,
      Stoker …). Someone who wore an old level or earned title now wears its new name; someone
      who had bought an old title got its coins back once (check their coins went up by its
      price, and not again on a second look) and no longer has it.
- [ ] **The Wandering Trader:** the shop's 🧳 section shows this week's title (250 🪙) and the
      alliance's goal with its bar. Give 10 to the goal: the bar moves (in Discord and on the
      page). Buy the title: it's yours and worn, listed under Titles "from the Wandering
      Trader". When the goal is reached, the game's message says "🎁 The trader's favour: drop
      chance +5%" and the page's hint shows 20% a stoke, for 48 hours. On Monday the trader
      brings another title and the goal starts from 0.
- [ ] **Flame colours:** the shop's 🔥 Flame colours lists Gold (yours) and five colours with
      prices. Buy one (on the page the first press asks "Press again: … coins" for 4 seconds): your stokes burn in it. Stoke: the game's picture in Discord and the
      website's brazier (glow and embers too) turn your colour for everyone, until someone else
      stokes (Gold again for a player without one). Choose Gold to go back.
- [ ] **Frames and covers:** the shop's 🖼️ Frames and covers lists Ring of Fire (250) and
      Burning Tome (300). Buy the ring from the menu: Profile (and a shared card) shows the
      flames round your picture, in Discord and on the website's Profile tab. Buy the book: the
      album is drawn in it, in Discord and on the website (on the website: no seam where the
      book's middle repeats, stickers clear of the flames, a short album and a phone's single
      page still have the book's top and bottom). Buy and stoke a flame colour: the ring, the
      book and the shop's pictures turn to it (yours, whoever stoked last). Choose Plain frame / Plain book to go
      back (no second charge to show them again).
- [ ] **The raven and the perches:** the Style tab's Your character shows the raven last, with 200
      on it. The first press asks, the second buys it; it then changes back and forth for free. Stoke:
      your raven sits on a crate or barrel (a cat too, if one is free), its feet on the top,
      and others see it. Everyone at the fire has a shadow falling away from it.
- [ ] **The plague doctors:** after the townsfolk in Your character, 400 on each. Buying one takes the
      price off both, and changing between them is free.
- [ ] **The baby dragon (750) and the snowy owl (200):** with the raven under Animals. Each sits on a
      crate or barrel after a stoke, feet on the top, the dragon's tail over the edge.
- [ ] **Black flame and lit scenes:** buy 🖤 Black (300 coins) and stoke: the brazier's flame is
      black with a thin white edge, and the page's embers are dark smoke with white sparks. On
      Christmas or New Year the courtyard is dark while the fire is cold and lights up in the
      flame's colour as it grows (gold, blue … a cold silver for black); the Christmas ribbons
      and the New Year sun on the brazier keep their colours in every flame.
- [ ] **Themes:** in December the page and the message show the Christmas scene and brazier
      (New Year on 31 December and 1 January). A Steward tries `/fire action:🎨 Change the
      theme` and the page's Theme menu: each choice changes both within a moment (others' pages
      at their next check); **Automatic** goes back to the date. Players see no Theme menu.
- [ ] **Profile** (under the book) and `/fire action:👤 My profile`: your Discord picture,
      name, level title, XP bar, stokes and relights (counted from this update on), stickers,
      Shiny and your place in WLO. **Album** goes back to the book.
- [ ] **📣 Share** (under the book, on its own row, and next to Album on the card): the
      spread or card you were looking at appears for everyone in the channel as a new message
      (not a reply), and your private copy disappears. Others see your name in its title. A
      shared album has ◀ ▶ and Profile, a shared card Album (no Shop, Share or coins), and
      anyone pressing them turns the shared message itself, still your album or card, with
      your Discord picture on the card.
- [ ] **`/stickers`** in the game's channel: your album, privately (with Reroll, Shop,
      Share). With **user**: theirs, privately, with their ◀ ▶ and Profile. With **hidden:
      False**: posted for everyone, and anyone can turn it. In another channel it points you to
      the game's (Stewards: works anywhere). A bot as **user** is refused.
- [ ] **`/fire-stats`**: the week's most stickers found, for everyone (with **hidden: True**,
      only you). Both menus redraw it: each stat and each time range. Claim a sticker and have
      someone else press Claim on the same one within a minute: "Most stickers snatched" shows
      you with 1. Stokes show under "Most stokes" for today, the week and the month.
- [ ] **Monday's recap**: on a Monday, soon after 08:00 UTC, one card in the game's channel with
      last week's top three for each board, pinging nobody. It matches what `/fire-stats` showed
      for **This week** late on Sunday.
- [ ] `/lantern` is gone from Discord's command list; `/fire` does everything it did.
- [ ] **📖** (My album) and `/fire action:📖 My album` show each player their own stickers,
      as a picture of the field journal (a "thinking…" moment first). ◀ ▶ turn the pages.
      Only stickers the player has are in it; each heading counts its section ("Heroes · 5/31"),
      and the achievements at the end are all there, missing ones as silhouettes. **Jump to…**
      opens a section, in a shared album too. A player with none sees one empty spread, then the
      achievements. Check it on a phone too.
- [ ] **Spark rounds on the page:** a Steward presses the test panel's **Start a spark round**
      (or a stoke starts one). On the page (several players, phones too, and in the Activity):
      five lanterns hanging from a rope over the beacon, swaying a little, sparks rising to
      them; when a spark reaches one, its flame flares and it glows. Tap it (or press 1–5); it
      swings: "Caught!" at once, and everyone's "🏮 name n" line follows within a moment. Tapping
      an empty lantern rests them all briefly. At the end each player sees what they caught,
      and their coins and XP go up. In Discord, the same round's picture counts page catches too.
- [ ] **Engagement:** after playing a little on the website, in the Activity and in Discord,
      Steward Tools → **Lantern engagement** counts it under the right place (the page's
      30-second checks don't add opens), "Different players" goes up once per person, and
      "Average time to claim" shows a time.
- [ ] **Stickers show at once on the page:** keep the page open (website, and the Activity) and
      have someone stoke or claim in Discord, or press the test panel's **Drop a sticker**: the
      waiting sticker appears (or goes) within a second or two, not at the next 30-second check;
      "Last stoked" follows too. After your own stoke the button still says "Someone else's turn"
      once the cooldown ends.
- [ ] Open a sticker you own on the page: Download saves the picture; for a Shiny of an
      animated sticker, "Download Shiny (animated)" saves the moving one. In the Activity the
      buttons open the picture in your browser. Stickers you don't own can't be opened.
- [ ] Over a day or two: is the cooldown about right? Does the beacon go cold too fast or too
      slowly? Are drops too rare or too common? Tell Claude what to change (the numbers are
      in `api/_lantern.js`), then wipe.

## 4. Before the start (L4)

- [ ] Steward Tools → "Work out rarities now" on dev: no "Not found in the game yet" line (every
      sticker is linked to a player ID; renames are then followed by ID). (JJosh's picture: added 2026-12-16.)
- [ ] Wipe the live game.
- [ ] Post it again in "🗨️・general" (or leave the pinned one: a wipe keeps it).
