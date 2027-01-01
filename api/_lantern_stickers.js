// api/_lantern_stickers.js
// Keep the Lantern Lit (docs/LANTERN-PLAN.md): WLO's sticker set. Adding a player is one line
// here and their picture in images/lantern/stickers/<id>.webp (transparent, about 480 px).
//
//   id      the picture's name and the album's key (never change it once players hold it)
//   name    as shown
//   player  their name in the game, exactly (owner, 2026-12-14: names were matched by hand
//           against the tracker's WLO list, as for migration): rarity and rank follow it; the
//           first time it's found, the player's in-game ID is kept in the store (private,
//           never here) and they're followed by ID from then on, through renames
//   rank    R1–R5 (R5: the crown): the sticker's type; kept up to date from the game daily
//   rarity  common | uncommon | rare | epic | relic: how often it drops and what it's worth;
//           follows might, daily (api/_lantern_rarity.js); this one is only the fallback
//           (set from WLO's might on 2026-12-14)
//   image   false while there's no picture yet (shown as a silhouette)
//   raw     false when the original picture the sticker was made from isn't kept (owner,
//           2026-12-17: "the original image used for the sticker, before any
//           modifications"): images/lantern/stickers/raw/<id>.webp, the upload as sent
//           (only re-saved as webp); shown on Steward Tools' Sticker art card
//   shinyFx a Shiny copy is animated in the page's sticker view (owner, 2026-12-15): the
//           still picture shows the effects in place; images/lantern/stickers/shiny/
//           <id>-base.webp is the sticker without them and <id>-fx.webp the animated effects
//           laid on top (both the same size and framing as the still picture)
//           (Brick's still is its plain concrete self: only its Shiny is crystal; Pineapple
//           Pizza's still keeps its drawn white steam, its Shiny has rising grey steam;
//           Seventy's keeps its drawn phoenix, his Shiny's phoenix flies, behind him;
//           Puppet's keeps its outlined bar and still strings, her Shiny's bar tilts and
//           its strings sway; Bocephus's keeps its drawn lightning, his Shiny's crackles
//           over a figure with the lightning taken off)
//   shinyBase a Shiny copy has a picture of its own (owner, 2026-12-25: "shiny bases for
//           sticker variants that have a unique scene"; sent from the Sticker editor):
//           images/lantern/stickers/shiny/<id>-base.webp (its raw in raw/shiny/), any size up
//           to 480 px. The value is when it was sent (the picture's address carries it). Until
//           the Shiny is animated (`shinyFx`), a Shiny copy shows this still picture on the
//           page and in Discord; regular copies keep the sticker's own picture
//   alt     the sticker has alt art (owner, 2026-12-18): images/lantern/stickers/alt/<id>.webp
//           (`altEdited: <at>`: its picture was replaced from Steward Tools, the one before
//           kept as old/<id>-alt-<at>.webp)
//           (transparent, about 480 px tall; raw in raw/alt/). A player who has the sticker
//           unlocks it with spare copies and coins (api/_lantern.js unlockAlt), then chooses
//           which picture their album shows; a still picture only (no Shiny effects)
//   server  only for a guest from another server (owner, 2026-12-15): their server's number;
//           such guests share one page of their own, "Guests from afar", which names neither
//           their server nor their alliance; rarity and rank are read from their alliance's
//           list on that server
//   alliance only for a guest: a player from another alliance (owner, 2026-12-15), whose
//           sticker drops and counts like the others but has its own pages in the album;
//           rarity and rank are read from that alliance's member list
//
//   extra   not a player (owner, 2026-12-16): a thing worth keeping (Brick), on a page of its
//           own, "Odds & ends", after the guests; no player, so no rank, and its rarity is the
//           file's (there's no might to follow)
//   hero    not a player either (owner, 2026-12-23: "a Heroes category … for Last Asylum
//           characters"): one of the game's own heroes, on a page of its own, "Heroes", after
//           the guests and before Odds & ends; no player, no rank, and its rarity is the file's
//           (Epic unless chosen otherwise)
//   era     not a player either (owner, 2026-12-26: '"era 1" and "era 2" sticker categories',
//           for things from the game that aren't heroes): 1 or 2, the era of the game it's
//           from; each era has a page of its own, "Era 1" and "Era 2", after Heroes and before
//           Odds & ends; no player, no rank, and its rarity is the file's
//   fire    not a player either (owner, 2026-12-26: 'a "fire game" category'): something from
//           this game itself (the brazier, the trader, the thief…), on a page of its own,
//           "Fire game", after the eras and before Odds & ends; no player, no rank, and its
//           rarity is the file's
//   tool    made by Steward Tools' New stickers card, not by hand (owner, 2026-12-19: "a
//           separate flag … so we can review tool-made ones for errors later"); written by
//           _scripts/add_stickers.py; Sticker art shows a badge and a "Tool-made" filter.
//           Stewards only (the page's list leaves it out for players)
//   edited  its picture was remade from Steward Tools (owner, 2026-12-19: "an edit button with
//           an undo for existing stickers"): the edit's time (ms), set with `tool: true` by
//           _scripts/add_stickers.py, which keeps the picture before as images/lantern/
//           stickers/old/<id>-<edited>.webp so the edit can be undone; `wasTool` keeps
//           `tool` through an undo of a sticker that was tool-made before its first edit
//
export const LANTERN_SET = { alliance: 'WLO', name: 'Set 1' };

/** A sticker's alliance: the set's, unless it's a guest's. */
export const stickerAlliance = (s) => s.alliance || LANTERN_SET.alliance;
/** One of the game's heroes: on "Heroes" (its own page, after the guests). */
export const isHero = (s) => Boolean(s.hero);
/**
 * Not a player: a thing worth keeping, on "Odds & ends" (its own page, after the guests), or
 * a hero. No rank, nobody to look up, and its rarity stays the file's.
 */
/** The eras a sticker can be from (owner, 2026-12-26), and the era of one that is (else 0). */
export const ERAS = [1, 2];
export const eraOf = (s) => (ERAS.includes(Number(s.era)) ? Number(s.era) : 0);
/** From this game itself: on "Fire game" (its own page). */
export const isFire = (s) => Boolean(s.fire);
export const isExtra = (s) => Boolean(s.extra) || isHero(s) || eraOf(s) > 0 || isFire(s);
export const isGuest = (s) =>
  isExtra(s) || Boolean(s.server) || stickerAlliance(s) !== LANTERN_SET.alliance;
/** A guest from another server (their own page, "Guests from afar"). */
export const isAfar = (s) => Boolean(s.server);
/** The group a sticker off the set's pages is shown in: an alliance's tag, 'afar', 'heroes', 'era1', 'era2', 'fire' or 'extras'. */
export const guestGroup = (s) =>
  isHero(s)
    ? 'heroes'
    : eraOf(s)
      ? `era${eraOf(s)}`
      : isFire(s)
        ? 'fire'
        : isExtra(s)
          ? 'extras'
          : isAfar(s)
            ? 'afar'
            : stickerAlliance(s);
/** An era's group ('era1') to its number, else 0. */
export const eraOfGroup = (tag) => Number(/^era(\d)$/.exec(String(tag))?.[1]) || 0;
/** Those groups' order: alliance tags alphabetically, then 'afar' (other servers), 'heroes', the eras, 'fire', 'extras'. */
const LAST = { afar: 1, heroes: 2, era1: 3, era2: 4, fire: 5, extras: 6 };
export const afarLast = (a, b) => (LAST[a] || 0) - (LAST[b] || 0) || a.localeCompare(b);
/** Which member list a sticker's player is looked up in: 'WLO', or '80:7TH' on another server. */
export const memberList = (s) =>
  isAfar(s) ? `${s.server}:${stickerAlliance(s)}` : stickerAlliance(s);

// prettier-ignore
export const STICKERS = [
  // JJosh's picture in the mock-up was a placeholder (owner): none until the real one comes
  { id: 'jjosh', name: 'JJosh', player: 'ArchaicJJ', rank: 'R5', rarity: 'relic', image: true, shinyFx: true, alt: true },
  { id: 'rin', name: 'Rin', player: '린Rin~Arch', rank: 'R4', rarity: 'common', image: true, shinyFx: true },
  { id: 'scotty', name: 'Scotty', player: 'BeamMeUpScotty', rank: 'R4', rarity: 'rare', image: true, shinyFx: true },
  { id: 'kek', name: 'Kek', player: 'KekkersaurusArch', rank: 'R4', rarity: 'relic', image: true, shinyBase: 1798156800000 },
  { id: 'aedan', name: 'Aedan', player: 'Call17ModAedan', rank: 'R4', rarity: 'epic', image: true, shinyBase: 1798160400000 },
  { id: 'raph', name: 'Raph', player: '라파Raphalami', rank: 'R4', rarity: 'uncommon', image: true },
  { id: 'spartan', name: 'Spartan', player: 'SpartanDoctor', rank: 'R4', rarity: 'epic', image: true, shinyFx: true, alt: true },
  { id: 'zagoburin', name: 'zaGoburin', player: 'zaGoburin', rank: 'R3', rarity: 'rare', image: true },
  { id: 'beerakless', name: 'Beerakless', player: 'Beerakless', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'chaos', name: 'Cha0s', player: '-Cha0s-', rank: 'R3', rarity: 'epic', image: true, shinyFx: true },
  { id: 'elka', name: 'Elka', player: 'ElkArch', rank: 'R3', rarity: 'common', image: true },
  // Added 2026-12-14 (owner)
  { id: 'smut', name: 'Smut', player: 'Smut', rank: 'R4', rarity: 'epic', image: true, shinyFx: true, alt: true },
  { id: 'mildchaos', name: 'Mild Chaos', player: 'MildChaos', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'rose', name: 'Rose Ritonya', player: 'ArchaicRose', rank: 'R3', rarity: 'common', image: true },
  { id: 'complacency', name: 'Complacency', player: 'CompIacency', rank: 'R3', rarity: 'rare', image: true },
  { id: 'ehlikeyif', name: 'EhLikeyif', player: 'EhLikeyif-Arch', rank: 'R1', rarity: 'uncommon', image: true },
  { id: 'bunny', name: 'Bunny-Попрыгайчик', player: 'Bunny-Попрыгайчик', rank: 'R2', rarity: 'common', image: true },
  { id: 'ramrod', name: 'RamRod', player: 'RamRod', rank: 'R3', rarity: 'rare', image: true },
  { id: 'barkiyo', name: 'Barkiyo', player: 'Barkiyo', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'setsumeii', name: 'Setsumeii', player: 'Setsumeii', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'papadoo', name: 'PapaDoo', player: 'DooDeezNutz', rank: 'R3', rarity: 'rare', image: true },
  { id: 'gadmed', name: 'GadMed', player: 'GadMedArch', rank: 'R3', rarity: 'common', image: true },
  // Added 2026-12-15 (owner)
  { id: 'dracarys', name: 'Dracarys', player: 'NoShameNoGainDrac', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'maus', name: 'Maus', player: '•ArchaicMaus•', rank: 'R3', rarity: 'common', image: true },
  { id: 'daggeredwolf', name: 'DaggeredWolf', player: 'Daggeredwolf', rank: 'R2', rarity: 'common', image: true },
  { id: 'mizushine', name: 'Mizushine', player: 'Mizushine', rank: 'R3', rarity: 'epic', image: true, alt: true },
  { id: 'capricorn', name: 'Capricorn', player: '~Capricorn', rank: 'R3', rarity: 'rare', image: true },
  { id: 'banina', name: 'Banina', player: 'Banina', rank: 'R3', rarity: 'common', image: true },
  { id: 'jaja', name: 'Jaja', player: 'ArchaJA25', rank: 'R3', rarity: 'rare', image: true },
  { id: 'skyemperor', name: 'SkyEmperor', player: 'SkyEmperor', rank: 'R3', rarity: 'common', image: true },
  { id: 'adfff', name: 'Adfff', player: 'Adfff', rank: 'R3', rarity: 'epic', image: true, shinyBase: 1798160400000 },
  { id: 'babyboss', name: 'Babyboss', player: 'BabybossArch', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'squash', name: 'Squash', player: 'Squash9', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'mafi', name: 'Mafi', player: 'Mafí', rank: 'R3', rarity: 'rare', image: true },
  { id: 'zombievalphalk', name: 'ZombieValphalk', player: 'ZombieArch', rank: 'R3', rarity: 'common', image: true },
  { id: 'spudrulez', name: 'Spudrulez', player: 'Spudrulez', rank: 'R3', rarity: 'rare', image: true, alt: true },
  { id: 'elektron', name: 'Elektron', player: 'ELEKTRON4Arch', rank: 'R3', rarity: 'common', image: true },
  { id: 'zauldicht', name: 'Zauldicht', player: 'zauldichtArch', rank: 'R3', rarity: 'uncommon', image: true, shinyFx: true },
  { id: 'kleosia', name: 'Kleosia', player: 'KleoGoldenArch', rank: 'R2', rarity: 'common', image: true },
  { id: 'medicus', name: 'Medicus', player: 'Medicus-III', rank: 'R1', rarity: 'common', image: true },
  { id: 'dedmazai', name: 'DedMazai', player: 'DedMazaiArch', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'habau', name: 'u3-HaBau', player: 'u3-HaBau', rank: 'R2', rarity: 'common', image: true },
  { id: 'eskiel', name: 'Eskielthethird', player: 'Eskinorthethird', rank: 'R3', rarity: 'epic', image: true },
  { id: 'magtasil', name: 'Magtasil', player: 'ArchaicMaggi', rank: 'R3', rarity: 'uncommon', image: true, shinyFx: true },
  { id: 'simba', name: 'Simba', player: 'ArchaicSenseí', rank: 'R3', rarity: 'uncommon', image: true, shinyFx: true },
  { id: 'merllin', name: 'Merllin', player: 'Merllin', rank: 'R3', rarity: 'uncommon', image: true, shinyFx: true },
  { id: 'archie', name: 'Archie', player: 'Archie11', rank: 'R3', rarity: 'rare', image: true, shinyFx: true },
  // A guest from another server (owner, 2026-12-15): on "Guests from afar"
  { id: 'puppet', name: 'Puppet', player: 'Mariønette', alliance: '7TH', server: 80, rank: 'R4', rarity: 'epic', image: true, shinyFx: true },
  { id: 'kaspakopf', name: 'KaspaKopf', player: 'KaspaKopf', alliance: 'WPP', server: 75, rank: 'R4', rarity: 'relic', image: true, shinyFx: true },
  // Odds & ends (owner, 2026-12-16): not players; their rarity stays as set here
  { id: 'brick', name: 'Brick', extra: true, rarity: 'rare', image: true, shinyFx: true },
  { id: 'pineapplepizza', name: 'Pineapple Pizza', extra: true, rarity: 'rare', image: true, shinyFx: true },
  { id: 'bananathemonkey', name: 'BananaTheMonkey', player: 'BananaTheMonkey', rank: 'R3', rarity: 'rare', image: true },
  { id: 'luckybuck', name: 'Luckybuck', player: 'Archaicluckybuck', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'kisejiji', name: 'Kisejiji', player: 'SantaHeeHee', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'tatakajman', name: 'TataKajman', player: 'ArchKajman23', rank: 'R3', rarity: 'common', image: true },
  { id: 'outragedpacifist', name: 'OutragedPacifist', player: 'OutragedPacifist', rank: 'R3', rarity: 'epic', image: true },
  { id: 'queenwinter', name: 'QueenWinter', player: '¥xQueenWinterx¥', rank: 'R1', rarity: 'common', image: true },
  { id: 'raven', name: 'RA-veN', player: 'RA-veN', rank: 'R2', rarity: 'common', image: true },
  { id: 'ruva', name: 'Ruva', player: 'RuvArch', rank: 'R3', rarity: 'common', image: true },
  { id: 'shaun', name: 'Shaun', player: 'Shaun073', rank: 'R2', rarity: 'common', image: true },
  { id: 'thunderking', name: 'ThunderKing', player: 'ThunderKingArch', rank: 'R3', rarity: 'common', image: true, shinyFx: true },
  // In-game name confirmed by the owner (no WLO name holds "mergiuu")
  { id: 'justmergiuu', name: 'Justmergiuu', player: 'TwoMorebeersss', rank: 'R3', rarity: 'rare', image: true },
  { id: 'grimm', name: 'GRiMM', player: 'GRiMM', rank: 'R3', rarity: 'epic', image: true },
  { id: 'reapertfw', name: 'Reapertfw', player: 'Reapertfw2', rank: 'R2', rarity: 'uncommon', image: true },
  { id: 'bonjourwarrior', name: 'BonjourWarrior', player: 'bonjourwarriorArch', rank: 'R3', rarity: 'common', image: true },
  // Added 2026-12-16 (owner); in-game names confirmed by the owner
  { id: 'trickee', name: 'Trickee', player: 'Trickee', rank: 'R3', rarity: 'rare', image: true, shinyFx: true },
  { id: 'tweetz', name: 'Tweetz', player: 'TweetzZzz', rank: 'R3', rarity: 'common', image: true },
  { id: 'brooke', name: 'Brooke', player: 'Br00k3', rank: 'R2', rarity: 'common', image: true },
  { id: 'grannys', name: 'Grannys', player: 'Grannys', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'darkode', name: 'DarkOde', player: 'DarkOde4Arch', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'eusthace', name: 'Eusthace', player: 'Eusthace', rank: 'R2', rarity: 'common', image: true },
  { id: 'jt', name: 'JT', player: 'JTwoArch585', rank: 'R3', rarity: 'rare', image: true },
  { id: 'fior', name: 'Fior', player: 'Fior', rank: 'R1', rarity: 'common', image: true },
  { id: 'matthes', name: 'MattheS', player: '•ArchaittheS•', rank: 'R3', rarity: 'common', image: true, shinyFx: true },
  { id: 'boofa', name: 'Boofa', player: 'BoffArches', rank: 'R3', rarity: 'uncommon', image: true },
  // Added 2026-12-16 (owner); in-game names confirmed by the owner
  { id: 'mercy', name: 'Mercy', player: 'Mėrcy', rank: 'R3', rarity: 'rare', image: true },
  { id: 'reny', name: 'Reny', player: '•ArchaicReny•', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'mcanyuta', name: 'McAnyuta', player: 'juicy-nuta', rank: 'R3', rarity: 'common', image: true, shinyFx: true },
  { id: 'grandma', name: 'Grandma', player: 'grandmother', rank: 'R2', rarity: 'common', image: true },
  { id: 'kajmanova', name: 'MamaKajmanova', player: 'MamaKajmanova23', rank: 'R2', rarity: 'common', image: true },
  { id: 'aleera', name: 'Aleera', player: 'ArchaicPrincess', rank: 'R2', rarity: 'epic', image: true },
  // Added 2026-12-16 (owner); in-game names from WLO's list
  { id: 'congrats', name: 'Congrats', player: 'Congrats', rank: 'R3', rarity: 'common', image: true },
  { id: 'mickmcd', name: 'mickmcd', player: 'mickmcdarch', rank: 'R3', rarity: 'rare', image: true },
  { id: 'thatguy', name: 'ThatGuy', player: 'ThatGuyArch', rank: 'R3', rarity: 'common', image: true },
  { id: 'amelia', name: 'Amelia', player: 'ArchsAmelia92', rank: 'R3', rarity: 'common', image: true },
  { id: 'mightyminion', name: 'MIGHTYMINION', player: 'MIGHTYARCHMINION', rank: 'R2', rarity: 'uncommon', image: true },
  // Guests (owner, 2026-12-15): players from other alliances, on their own pages
  { id: 'seventy', name: 'Seventy', player: 'Seventy', alliance: 'PHNX', rank: 'R5', rarity: 'epic', image: true, shinyFx: true },
  { id: 'lastlxrd', name: 'LastLxrd', player: 'LastLxrd', alliance: 'ZRO', rank: 'R4', rarity: 'common', image: true },
  // Added 2026-12-18 (owner); Titania is ArchaicSilver (owner); Sttriinx is SttArchaic (the
  // owner gave his ID; the tracker names him, out of any alliance on 2026-12-18, so his
  // rarity and rank stay these until he's back in WLO's list)
  { id: 'taik', name: 'Taik', player: 'Taik', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'titania', name: 'Titania', player: 'ArchaicSilver', rank: 'R1', rarity: 'common', image: true },
  { id: 'sttriinx', name: 'Sttriinx', player: 'SttArchaic', rank: 'R1', rarity: 'common', image: true },
  // Guests from afar (owner gave their IDs; the tracker named them, their servers and alliances)
  { id: 'kingofcanada', name: 'KingOfCanada', player: 'KingofCanada4Arch', alliance: 'Луфи', server: 79, rank: 'R4', rarity: 'relic', image: true, shinyFx: true },
  { id: 'leblanc', name: 'Leblanc', player: 'Lebłanc', alliance: 'WHO', server: 80, rank: 'R3', rarity: 'rare', image: true, shinyFx: true },
  // Odds & ends (owner, 2026-12-18): Rare, like Brick and Pineapple Pizza
  { id: 'workinprogress', name: 'Work in Progress', extra: true, rarity: 'rare', image: true },
  { id: 'wlo', name: 'WLO', extra: true, rarity: 'rare', image: true },
  { id: 'modsweeklydues', name: "Mod's Weekly Dues", extra: true, rarity: 'rare', image: true },
  // Odds & ends (owner, 2026-12-19): Rare, like the others there
  { id: 'cult', name: 'Cult', extra: true, rarity: 'rare', image: true },
  // Added 2026-12-21 from Steward Tools' New stickers
  { id: 'fuckyouscotty', name: 'Fuck You Scotty', extra: true, rarity: 'rare', image: true, tool: true },
  { id: 'maintenancescottysucks', name: 'Maintenance/Scotty Sucks', extra: true, rarity: 'rare', image: true, tool: true },
  { id: 'bubbleorgetfucked', name: 'Bubble or Get Fucked', extra: true, rarity: 'rare', image: true, tool: true },
  { id: 'kinkira', name: 'KinKira', player: 'KinKira', alliance: 'BOTS', rank: 'R4', rarity: 'common', image: true, tool: true },
  { id: 'babygang', name: 'Baby Gang', extra: true, rarity: 'rare', image: true, tool: true },
  { id: 'rallyseventy', name: 'Rally Seventy', extra: true, rarity: 'rare', image: true, tool: true, alt: true },
  { id: 'kingsmail', name: 'King’s Mail', extra: true, rarity: 'rare', image: true, tool: true },
  { id: 'whysleepwhensticker', name: 'Why Sleep When Sticker', extra: true, rarity: 'rare', image: true, tool: true },
  { id: 'bocephus', name: 'Bocephus', rank: 'R3', rarity: 'common', image: true, tool: true, shinyFx: true },
  // Added 2026-12-22 from Steward Tools' New stickers
  { id: 'goldeneggie', name: 'Golden Eggie', extra: true, rarity: 'rare', image: true, tool: true },
  // Added 2026-12-23 from Steward Tools' New stickers
  { id: 'laecaon', name: 'Laecaon', player: 'LaecaonAFK', alliance: 'HOT', server: 87, rank: 'R4', rarity: 'common', image: true, tool: true },
  { id: 'ladydynamt', name: 'LadyDynamyt', alliance: '7TH', server: 80, rank: 'R4', rarity: 'common', image: true, tool: true },
  { id: 'asha', name: 'Asha', player: 'ArchaicAsha', rank: 'R3', rarity: 'common', image: true, tool: true },
  { id: 'fen', name: 'Fen', player: '•FENRIR•', alliance: 'RÂVN', rank: 'R5', rarity: 'common', image: true, tool: true },
  { id: 'modeerf', name: 'Modeerf', player: 'Modeerf', rank: 'R4', rarity: 'relic', image: true, tool: true },
  // Added 2026-12-23 from Steward Tools' New stickers
  { id: 'eilara', name: 'Eilara', player: 'Eilara', alliance: 'RÂVN', rank: 'R4', rarity: 'common', image: true, tool: true },
  { id: 'penguin', name: 'Penguin', player: 'NotAPenguin', alliance: '7TH', server: 80, rank: 'R4', rarity: 'common', image: true, tool: true, shinyBase: 1798751080185 },
  // Added 2026-12-24 from Steward Tools' New stickers
  { id: 'spartanhug', name: 'Spartan Hug', extra: true, rarity: 'rare', image: true, tool: true },
  { id: 'warlockmommynicole', name: 'Warlock Mommy Nicole', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'altbaddiezoya', name: 'Alt Baddie Zoya', hero: true, rarity: 'epic', image: true, tool: true, shinyBase: 1798160400000 },
  { id: 'musclemommymarlena', name: 'Muscle Mommy Marlena', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'moonmommycynthia', name: 'Moon Mommy Cynthia', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'claire', name: 'Claire', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'bell', name: 'Bell', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'redlady', name: 'Red Lady', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'annie', name: 'Annie', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'baddiebella', name: 'Baddie Bella', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'celia', name: 'Celia', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'stellar', name: 'Stellar', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'ash', name: 'Ash', hero: true, rarity: 'rare', image: true, tool: true, shinyBase: 1798487106569 },
  { id: 'sivir', name: 'Sivir', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'bestar', name: 'Bestar', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'coffeekafa', name: 'Coffee Kafa', hero: true, rarity: 'uncommon', image: true, tool: true },
  { id: 'daskal', name: 'Daskal', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'arthur', name: 'Arthur', hero: true, rarity: 'epic', image: true, tool: true, shinyBase: 1798486946557 },
  // Added 2026-12-24 from Steward Tools' New stickers
  { id: 'ulfrid', name: 'Ulfrid', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'billy', name: 'Billy', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'louis', name: 'Louis', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'joker', name: 'Joker', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'shadowdaddy', name: 'Shadow Daddy', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'harper', name: 'Harper', hero: true, rarity: 'epic', image: true, tool: true },
  { id: 'lucius', name: 'Lucius', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'griffith', name: 'Griffith', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'hastar', name: 'Hastar', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'kesso', name: 'Kesso', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'grenwald', name: 'Grenwald', hero: true, rarity: 'rare', image: true, tool: true },
  { id: 'durant', name: 'Durant', hero: true, rarity: 'uncommon', image: true, tool: true },
  { id: 'william', name: 'William', hero: true, rarity: 'uncommon', image: true, tool: true },
  { id: 'robin', name: 'Robin', hero: true, rarity: 'uncommon', image: true, tool: true },
  // Added 2026-12-25 from Steward Tools' New stickers
  { id: 'noonabloom', name: 'NoonaBloom', player: 'NoonaBloomツ', alliance: 'RÂVN', rank: 'R4', rarity: 'common', image: true, tool: true },
  { id: 'sakkurity', name: 'Sakkurity', player: 'Sakkurity', alliance: '7TH', server: 80, rank: 'R4', rarity: 'common', image: true, tool: true },
  // Added 2026-12-26 from Steward Tools' New stickers
  { id: 'poppy', name: 'Poppy', player: '☆POPPY☆', alliance: '7TH', server: 80, rank: 'R3', rarity: 'common', image: true, tool: true },
  { id: 'knuckles', name: 'Knuckles', player: 'Knuckles~50', alliance: '7TH', server: 80, rank: 'R3', rarity: 'common', image: true, tool: true },
  { id: 'thod', name: 'Thød', player: 'Thød', alliance: '7TH', server: 80, rank: 'R5', rarity: 'common', image: true, tool: true },
  // Added 2026-12-26 from Steward Tools' New stickers
  { id: 'blizzardpuppy', name: 'Blizzard Puppy', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'blizzardlizard', name: 'Blizzard Lizard', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'blizzardvulture', name: 'Blizzard Vulture', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'blizzardbear', name: 'Blizzard Bear', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'blizzardmammoth', name: 'Blizzard Mammoth', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'blizzardyeti', name: 'Blizzard Yeti', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'rascalthebanditraccoon', name: 'Rascal the Bandit Raccoon', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'charlesandcadethecaravan', name: 'Charles and Cade the Caravan Camel', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'delula', name: 'Delula', player: 'Delula333', alliance: '7TH', server: 80, rank: 'R4', rarity: 'common', image: true, tool: true },
  // Added 2026-12-27 from Steward Tools' New stickers
  { id: 'voodooballs', name: 'Voodoo Balls', player: 'JollyBalls', alliance: 'CoRe', server: 67, rank: 'R3', rarity: 'common', image: true, tool: true },
  { id: 'sassy', name: 'Sassy', player: '~Sassy~', alliance: 'PHNX', rank: 'R3', rarity: 'common', image: true, tool: true },
  { id: 'qotd', name: 'QotD', player: 'QotD', alliance: 'PHNX', rank: 'R4', rarity: 'common', image: true, tool: true },
  { id: 'goldenfreddy', name: 'Golden Freddy', player: 'GoldenFreddy', alliance: 'PHNX', rank: 'R3', rarity: 'common', image: true, tool: true },
  { id: 'purrrcifer', name: 'Purrrcifer', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'flarethefirefox', name: 'Flare the Fire Fox', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'bramblethesleepingpuppy', name: 'Bramble the Sleeping Pup', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'moose', name: 'Moose', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'samanthathesouplady', name: 'Samantha the Soup Lady', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'dennytheimaginarydestroy', name: 'Denny the Imaginary Destroyer', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'farmerfrancis', name: 'Farmer Francis', fire: true, rarity: 'epic', image: true, tool: true },
  // Added 2026-12-28 from Steward Tools' New stickers
  { id: 'oldladyflora', name: 'Old Lady Flora', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'travisthetraveler', name: 'Travis the Traveler', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'sarahthesinger', name: 'Sarah the Singer', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'lewisthelibrarian', name: 'Lewis the Librarian', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'anastasiathearcher', name: 'Anastasia the Archer', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'albertthealcoholic', name: 'Albert the Alcoholic', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'tonythetimberman', name: 'Tony the Timber Man', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'harveythehunter', name: 'Harvey the Hunter', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'bettytheboozbringer', name: 'Betty the Booze Bringer', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'crazytownconspiracisttom', name: 'Crazy Town Conspiracist Tom', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'nightmarefuelnatalie', name: 'Nightmare Fuel Natalie', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'spearingsally', name: 'Spearing Sally', fire: true, rarity: 'epic', image: true, tool: true },
  // Added 2026-12-28 from Steward Tools' New stickers
  { id: 'greatshovelblight', name: 'Greatshovel Blight', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'steelforkblight', name: 'Steel Fork Blight', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'gravelblight', name: 'Gravel Blight', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'berryblight', name: 'Berry Blight', era: 2, rarity: 'rare', image: true, tool: true },
  { id: 'wanderingbigboy', name: 'Wandering Big Boy', era: 1, rarity: 'rare', image: true, tool: true },
  // Added 2027-01-01 from Steward Tools' New stickers
  { id: 'survivalbattle', name: 'Survival Battle', era: 1, rarity: 'rare', image: true, tool: true },
  { id: 'morbustheplaguedoctor', name: 'Morbus the Plague Doctor', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'monnanecciatheplaguedoct', name: 'Monna Neccia the Plague Doctor', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'talonthehungryraven', name: 'Talon the Hungry Raven', fire: true, rarity: 'epic', image: true, tool: true },
  { id: 'vulcanthecoinguardian', name: 'Vulcan the Coin Guardian', fire: true, rarity: 'epic', image: true, tool: true },
];
