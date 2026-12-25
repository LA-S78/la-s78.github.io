/**
 * js/lantern-heroes.js - Last Asylum's heroes and their in-game tier, for the Sticker editor's
 * "A hero" stickers (owner, 2026-12-24). The editor (js/sticker-new.js) sets a hero sticker's
 * rarity from its name, and the server uses the same list (api/_lantern_new.js,
 * api/_sticker_hero.js), so it lives here once, as a module both can load.
 *
 * The game has two tiers fewer than the album: SR → Uncommon, SSR → Rare, UR → Epic (owner).
 * List: the heroes page of wiki-last-asylum.com (read 2026-12-24). A new hero is
 * one more line here; until then its sticker starts Epic, as any unmatched name does.
 */
export const TIER_RARITY = { SR: 'uncommon', SSR: 'rare', UR: 'epic' };

// [name, tier]. A hero's Advanced form counts as the hero's own tier (owner, 2026-12-24: "assume
// advanced heroes use their lower form"), so the wiki's "Claire (Advanced)" (UR) is not listed.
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
 * the longest such name winning. Failing that, a name with a single letter wrong ("Marlenna",
 * "Grifith"), for heroes' names of four letters or more and only when exactly one hero fits:
 * "Belle" is one letter from both Bell and Bella, so it matches neither (it was Bell's
 * sticker, and the first version of this took it for Bella).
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
  const exact = all
    .filter((x) => inOrder(x.want, (a, b) => a === b))
    .sort((a, b) => size(b) - size(a));
  if (exact.length) return hero(exact[0].h);
  const close = all.filter((x) => size(x) >= 4 && inOrder(x.want, nearly));
  return close.length === 1 ? hero(close[0].h) : null;
}
