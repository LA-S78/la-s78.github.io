/**
 * js/lantern-heroes.js - Last Asylum's heroes and their in-game tier, for the Sticker editor's
 * "A hero" stickers (owner, 2026-12-24). The editor (js/sticker-new.js) sets a hero sticker's
 * rarity from its name, and the server uses the same list (api/_lantern_new.js,
 * api/_sticker_hero.js), so it lives here once, as a module both can load.
 *
 * The game has two tiers fewer than the album: SR → Uncommon, SSR → Rare, UR → Epic (owner).
 * List: the heroes page of wiki-last-asylum.com (32 heroes, read 2026-12-24). A new hero is
 * one more line here; until then its sticker starts Epic, as any unmatched name does.
 */
export const TIER_RARITY = { SR: 'uncommon', SSR: 'rare', UR: 'epic' };

// [name, tier]. "Claire (Advanced)" is the UR form of Claire (SSR): matched by both words.
export const HEROES = [
  ['Shadow', 'UR'],
  ['Daskal', 'UR'],
  ['Arthur', 'UR'],
  ['Louis', 'UR'],
  ['Ulfrid', 'UR'],
  ['Billy', 'UR'],
  ['Lucius', 'SSR'],
  ['Bella', 'SSR'],
  ['Griffith', 'SSR'],
  ['Hastar', 'SSR'],
  ['Durant', 'SR'],
  ['Zoya', 'UR'],
  ['Annie', 'UR'],
  ['Cynthia', 'UR'],
  ['Marlena', 'UR'],
  ['Red Lady', 'UR'],
  ['Joker', 'UR'],
  ['Grenwald', 'SSR'],
  ['Kesso', 'SSR'],
  ['Ash', 'SSR'],
  ['Bestar', 'SSR'],
  ['Sivir', 'SSR'],
  ['Claire', 'SSR'],
  ['Claire (Advanced)', 'UR'],
  ['William', 'SR'],
  ['Robin', 'SR'],
  ['Kafa', 'SR'],
  ['Harper', 'UR'],
  ['Bell', 'UR'],
  ['Nicole', 'UR'],
  ['Stellar', 'SSR'],
  ['Celia', 'SSR'],
];

/** Lower case, accents off, anything but letters and digits a space: "Fiery_Marléna!" → "fiery marlena". */
const words = (text) =>
  String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

/** One letter added, dropped or changed (or none). */
function nearly(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rest = (s, from) => s.slice(from);
  return (
    rest(a, i + 1) === rest(b, i + 1) ||
    rest(a, i) === rest(b, i + 1) ||
    rest(a, i + 1) === rest(b, i)
  );
}

const hero = ([name, tier]) => ({ name, tier, rarity: TIER_RARITY[tier] });

/**
 * The hero a sticker's name means, or null: { name, tier, rarity }. The hero's name anywhere
 * in it as whole words ("Fiery Marlena" → Marlena; "Bella" is not Bell; "Ashes" is not Ash),
 * the longest such name winning ("Claire Advanced" → Claire (Advanced)). Failing that, one
 * with a single letter wrong, for names of five letters or more ("Marlenna", "Grifith"), and
 * only when exactly one hero fits.
 */
export function matchHero(text) {
  const given = words(text);
  if (!given.length) return null;
  const inOrder = (want, same) =>
    given.some((_, at) =>
      want.every((w, i) => given[at + i] !== undefined && same(given[at + i], w)),
    );
  const all = HEROES.map((h) => ({ h, want: words(h[0]) }));
  const size = (x) => x.want.join(' ').length;
  // "Claire (Advanced)": its two words anywhere ("Advanced Claire" too)
  const exact = all
    .filter(
      (x) =>
        inOrder(x.want, (a, b) => a === b) ||
        (x.want.length > 1 && x.want.every((w) => given.includes(w))),
    )
    .sort((a, b) => size(b) - size(a));
  if (exact.length) return hero(exact[0].h);
  const close = all.filter(
    (x) => size(x) >= 5 && inOrder(x.want, (a, b) => b.length >= 4 && nearly(a, b)),
  );
  return close.length === 1 ? hero(close[0].h) : null;
}
