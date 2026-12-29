# What Claude checks

The owner's plan for signed-in testing (2026-12-28), last part. Two test players make these
checks possible: a **view-only player** on the live site (`api/_live_viewer.js`) and a **test
player** with invented data on dev (`api/_test_player.js`). Their keys are added to Claude's
requests by its cloud environment: never ask for one, and never write one down. Setup:
`docs/HOWTO.md`.

Do only the parts a change touches. Say in the report what was checked, and what wasn't.

## Which place

| The change is to | Before the merge | After the merge |
| --- | --- | --- |
| Text, looks, a public page | The built site, on Claude's machine | The live page |
| Keep the Lantern Lit: the page or the rules | The built site, then **dev** if it changes how coins, stickers, XP or events are counted | The live game, looking only |
| The Alliance Dashboard | The built site, then **dev** if it changes what is saved or who sees what | Dev, as R5 and as a member. Live can't be checked |
| Discord messages and buttons | The code only | Ask the owner to look: nothing here can press a Discord button |
| A new Vercel setting | Add its name to `api/_settings_check.js` | The settings check on live |

**Dev** is brought up to `main` only when a test needs it, and it then holds what is on `main`.
Trying a change on dev before its merge means putting it there first: ask the owner.

## After a merge, on the live site (looking only)

1. The update has finished: the changed page or text is there.
2. The changed page opens with no errors in the browser, in English and one other language, at
   a phone's width and a computer's.
3. If the game changed: `/en/lantern.html` as the view-only player. Every tab opens, with no
   errors. Block every request to `/api/` that isn't a GET.
4. If a setting matters to the change: `/api/dashboard?settings=1` says which are missing.
5. The error log since the merge (the Vercel connector, reading only), compared with before.
   Never repeat or save a Discord ID, a player's or an alliance's.

## On dev, as the test player

1. `/api/dashboard?player=status`: the sandbox's `build` is the new one, and `gist` is `filled`.
   Asked as `/api/press?player=status`, `stamped` says how many ms ago the press stamp was made
   (0: it has none, so `middleware.js` isn't running); it should equal `arrived`.
2. **The game** (`X-Test-Player`: `full`, `new`, `spares` or `mid`): the page and every tab. Then
   what the change touches: stoke, claim, merge, burn, buy, or an event
   (`player-refill` with `event`), with `player-set` for the oil, the cooldown or a sticker.
3. **The dashboard** (`X-Test-Role`: `R5`, `R4` or `R3`): the page, then the edit the change
   touches, then the page again to see it was kept.
4. **What must be refused still is:** as `R3`, no officers' parts and no edits; any alliance
   asked for still gives [TST]; no Steward tools.
5. Put the data back: `player-refill`.

## Never

- Press, save or send anything on the live site.
- Make a login pass for a test player, or use the owner's.
- Give a test player a new action without checking that it touches only its own data, and
  adding it to `docs/DECISIONS.md`.

## What these can't show

Real Discord, a real phone, other players' actions arriving on an open page (the live-updates
service is closed to Claude's machine), sign-in itself, Google Sheets, and a real alliance's
dashboard. Say so in the PR under "Not checked".
