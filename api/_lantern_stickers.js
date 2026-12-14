// api/_lantern_stickers.js
// Keep the Lantern Lit (docs/LANTERN-PLAN.md): WLO's sticker set. Adding a player is one line
// here and their picture in images/lantern/stickers/<id>.webp (transparent, about 480 px).
//
//   id      the picture's name and the album's key (never change it once players hold it)
//   name    as shown, and as in the game (the tracker's member list is matched by it)
//   rank    R1–R5 (R5: the crown): the sticker's type; kept up to date from the game daily
//   rarity  common | uncommon | rare | epic | relic: how often it drops and what it's worth;
//           follows might, daily (api/_lantern_rarity.js); this one is only the fallback
//   image   false while there's no picture yet (shown as a silhouette)
//
export const LANTERN_SET = { alliance: 'WLO', name: 'Set 1' };

export const STICKERS = [
  // JJosh's picture in the mock-up was a placeholder (owner): none until the real one comes
  { id: 'jjosh', name: 'JJosh', rank: 'R5', rarity: 'relic', image: false },
  { id: 'rin', name: 'Rin', rank: 'R4', rarity: 'epic', image: true },
  { id: 'scotty', name: 'Scotty', rank: 'R4', rarity: 'epic', image: true },
  { id: 'kek', name: 'Kek', rank: 'R4', rarity: 'rare', image: true },
  { id: 'aedan', name: 'Aedan', rank: 'R4', rarity: 'rare', image: true },
  { id: 'raph', name: 'Raph', rank: 'R4', rarity: 'rare', image: true },
  { id: 'spartan', name: 'Spartan', rank: 'R4', rarity: 'rare', image: true },
  { id: 'zagoburin', name: 'zaGoburin', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'beerakless', name: 'Beerakless', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'chaos', name: 'Cha0s', rank: 'R3', rarity: 'uncommon', image: true },
  { id: 'elka', name: 'Elka', rank: 'R3', rarity: 'uncommon', image: true },
  // Added 2026-12-14 (owner): rank and rarity here are only until the tracker is read (daily)
  { id: 'smut', name: 'Smut', rank: 'R3', rarity: 'common', image: true },
  { id: 'mildchaos', name: 'Mild Chaos', rank: 'R3', rarity: 'common', image: true },
  { id: 'rose', name: 'Rose Ritonya', rank: 'R3', rarity: 'common', image: true },
  { id: 'complacency', name: 'Complacency', rank: 'R3', rarity: 'common', image: true },
  { id: 'ehlikeyif', name: 'EhLikeyif', rank: 'R3', rarity: 'common', image: true },
  { id: 'bunny', name: 'bunny-Попрыгайчик', rank: 'R3', rarity: 'common', image: true },
  { id: 'ramrod', name: 'RamRod', rank: 'R3', rarity: 'common', image: true },
  { id: 'barkiyo', name: 'Barkiyo', rank: 'R3', rarity: 'common', image: true },
  { id: 'setsumeii', name: 'Setsumeii', rank: 'R3', rarity: 'common', image: true },
  { id: 'papadoo', name: 'PapaDoo', rank: 'R3', rarity: 'common', image: true },
  { id: 'gadmed', name: 'GadMed', rank: 'R3', rarity: 'common', image: true },
];
