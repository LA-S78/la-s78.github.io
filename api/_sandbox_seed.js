// api/_sandbox_seed.js
// The test player's invented data (api/_test_player.js): four players and a fire for Keep the
// Lantern Lit, and a made-up alliance for the Alliance Dashboard. Everything here is invented:
// no real player's or alliance's data, and nothing read from the live site. The players' IDs
// are short numbers no Discord account has. Written only by fillSandbox(). Helpers, not an
// endpoint.

import { STICKERS } from './_lantern_stickers.js';
import { newBeacon } from './_lantern.js';
import { countCmds } from './_lantern_stats.js';
import { cleanWidget } from './_dashboard.js';
import { SANDBOX_FILE } from './_sandbox.js';
import { GAME, SERVER } from './_server.js';

/** Who the test player can be: each a different kind of collection. */
export const PLAYERS = {
  full: { uid: '101', name: 'Test Full' }, // every sticker, Shiny and alt art, all the looks
  new: { uid: '102', name: 'Test New' }, // has never played
  spares: { uid: '103', name: 'Test Spares' }, // many spare copies, and coins to spend
  mid: { uid: '104', name: 'Test Mid' }, // some of everything
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** A player's stored fields (as playerOf, api/_lantern.js, reads them). */
function fields(who) {
  const h = { name: PLAYERS[who].name };
  const give = (s, n, { shiny = 0, alt = false } = {}) => {
    h[`c:${s.id}`] = n;
    if (shiny) h[`s:${s.id}`] = shiny;
    if (alt && s.alt) h[`a:${s.id}`] = '1';
  };
  if (who === 'full') {
    STICKERS.forEach((s) => give(s, 2, { shiny: 1, alt: true }));
    const looks = 'fire,phoenix,frostfire,storm';
    return {
      ...h,
      xp: 90000,
      coins: 5000,
      stokes: 900,
      relights: 40,
      given: 900,
      flames: 'red,blue,green,violet,pink,teal,copper,ice,rainbow,starfire,white,black',
      flame: 'violet',
      shapes: 'phoenix,frostfire,storm',
      embers: 'petals,stars,snow,fireflies,runes',
      ember: 'fireflies',
      frames: looks,
      frame: 'storm',
      covers: looks,
      cover: 'storm',
      titles: 'stoker,firebug,child_of_flame,living_ember,spark_born,sun_blooded',
    };
  }
  if (who === 'spares') {
    STICKERS.forEach((s, i) => i % 2 === 0 && give(s, 12, { shiny: i % 4 === 0 ? 3 : 0 }));
    return { ...h, xp: 9000, coins: 2000, stokes: 180, relights: 12, given: 100 };
  }
  STICKERS.forEach((s, i) => i % 3 !== 2 && give(s, i % 3 ? 3 : 1, { shiny: i % 9 ? 0 : 1 }));
  return {
    ...h,
    xp: 2600,
    coins: 320,
    stokes: 60,
    relights: 5,
    given: 40,
    flames: 'blue',
    flame: 'blue',
    titles: 'stoker',
    title: 'stoker',
  };
}

/** The store commands that fill the sandbox's game, under `prefix`. */
export function lanternSeed(prefix, now = Date.now()) {
  const cmds = ['full', 'spares', 'mid'].map((who) => [
    'HSET',
    `${prefix}p:${PLAYERS[who].uid}`,
    ...Object.entries(fields(who)).flatMap(([k, v]) => [k, String(v)]),
  ]);
  const at = (who, ago, fig) => ({
    uid: PLAYERS[who].uid,
    name: PLAYERS[who].name,
    fig,
    at: now - ago,
  });
  // Lit six hours ago, three-quarters full, and free to stoke (by anyone but the last stoker)
  const beacon = {
    ...newBeacon(),
    fuel: 75,
    at: now,
    level: 7,
    best: 12,
    stokes: 140,
    litSince: now - 6 * HOUR,
    last: { uid: PLAYERS.full.uid, name: PLAYERS.full.name, at: now - 4 * MINUTE, flame: 'violet' },
    crowd: [at('spares', 9 * MINUTE, 2), at('full', 4 * MINUTE, 5)],
  };
  cmds.push(['SET', `${prefix}beacon`, JSON.stringify(beacon)]);
  cmds.push(['HSET', `${prefix}hearth`, 'bellows', '410', 'reserve', '150', 'lucky', '60']);
  // The leaderboards: today, and so this week and month
  const counts = { stickers: [14, 6, 3], shiny: [4, 1, 1], stokes: [30, 18, 7], stolen: [2, 0, 1] };
  for (const [stat, ns] of Object.entries(counts))
    ns.forEach((n, i) => {
      const who = ['full', 'spares', 'mid'][i];
      cmds.push(...countCmds(prefix, PLAYERS[who].uid, stat, n, now));
    });
  return cmds;
}

// --- The made-up alliance ---

/** The test player's alliance: an ID in the register's form that no real one is given. */
export const ALLIANCE = { id: 'al_testtestte', tag: 'TST', name: 'Test Alliance' };
const RIVAL = { id: 'al_testtesttf', tag: 'RVL', name: 'Test Rivals' };

const NAMES = 'Ash,Birch,Cedar,Dune,Ember,Flint,Gale,Hazel,Ivy,Juniper,Kestrel,Linden'.split(',');

/** Its members' numbers: as long as a chart's IDs need (idOf, api/_chart_labels.js), no more. */
const memberId = (i) => String(10001 + i);

/** Its members, in the form the tracker's answer has (slim, api/_tracker.js); null for others. */
export function rosterSeed(tag, now = Date.now()) {
  if (tag !== ALLIANCE.tag) return null;
  const members = NAMES.map((name, i) => ({
    uid: memberId(i),
    name,
    power: 62000000 - i * 3700000,
    rank: i === 0 ? 'R5' : i < 4 ? 'R4' : i < 9 ? 'R3' : 'R1',
    level: 30 - (i % 6),
    joinedAt: null,
    avatar: null,
    frame: null,
    // (one gave nothing today, one reached the day's helps)
    tech: i === 5 ? null : 12000 - i * 900,
    help: i === 5 ? null : 1000 - Math.abs(i - 1) * 70,
    kills: 900000 - i * 60000,
    x: null,
    y: null,
  }));
  return {
    tag,
    name: ALLIANCE.name,
    aid: null,
    power: members.reduce((sum, m) => sum + m.power, 0),
    memberCount: members.length,
    capacity: 100,
    level: 12,
    badge: null,
    members,
    ageSeconds: 60,
    live: true,
    at: now,
  };
}

/** The sandbox Gist's files, whole: { name: data }. */
export function gistSeed(now = Date.now(), info = {}) {
  const iso = new Date(now).toISOString();
  const alliance = (a, rank, color) => ({
    id: a.id,
    tag: a.tag,
    name: a.name,
    rank,
    type: 'main',
    parent_tag: null,
    academies: [],
    is_nap: true,
    color,
  });
  const entry = (a, color) => ({
    id: a.id,
    game: GAME,
    server: SERVER,
    tag: a.tag,
    name: a.name,
    status: 'active',
    created: iso,
    tags: [{ tag: a.tag, from: iso, to: null }],
    color,
    links: {},
  });
  const chart = (id, type, title, columns, rows, options, visibility = 'members') => {
    const { widget, error } = cleanWidget(
      { id, type, title, visibility, data: { columns, rows }, options },
      { actor: 'Test Player', now: iso },
    );
    if (error) throw new Error(`Test chart "${title}": ${error}`);
    return widget;
  };
  const points = NAMES.map((n, i) => [n, String(9000 - i * 610), String(7600 - i * 430)]);
  const widgets = [
    chart('w_testbar', 'bar', 'Duel points', ['Player', 'This week', 'Last week'], points, {
      valueCols: [1, 2],
      compare: true,
    }),
    chart(
      'w_testline',
      'line',
      'Power by week',
      ['Week', 'Power (M)'],
      [410, 422, 431, 455, 470].map((n, i) => [`Week ${i + 1}`, String(n)]),
      { valueCols: [1] },
    ),
    chart(
      'w_testpie',
      'pie',
      'Troop types',
      ['Type', 'Players'],
      [
        ['Infantry', '34'],
        ['Riders', '28'],
        ['Hunters', '31'],
      ],
      { valueCols: [1] },
    ),
    chart(
      'w_testgoal',
      'progress',
      'Donations',
      ['Player', 'Given'],
      points.slice(0, 6).map((r) => r.slice(0, 2)),
      { valueCols: [1], target: 8000, scale: true },
    ),
    chart(
      'w_testtable',
      'table',
      'Officers only: notes',
      ['Player', 'Role', 'Note'],
      NAMES.slice(0, 5).map((n, i) => [n, i ? 'R4' : 'R5', 'Invented note']),
      {},
      'r4_only',
    ),
    // Players by number: shown by name, from the invented roster (the last one isn't in it)
    chart(
      'w_testids',
      'bar',
      'Kills by player ID',
      ['ID', 'Kills'],
      [0, 1, 2, 3, 99].map((n, i) => [memberId(n), String(900 - i * 120)]),
      { valueCols: [1], labelKind: 'player' },
    ),
  ];
  const roster = NAMES.slice(0, 8).map((name, i) => ({
    id: `p_test${i + 1}`,
    name,
    from: i % 2 ? '20:00' : '',
    to: i % 2 ? '22:00' : '',
    picked: i < 2 ? { at: iso, by: 'Test Player' } : null,
  }));
  return {
    [SANDBOX_FILE]: { sandbox: true, filledAt: iso, ...info },
    'map-state.json': {
      alliances: {
        [ALLIANCE.tag]: alliance(ALLIANCE, 1, '#3b82f6'),
        [RIVAL.tag]: alliance(RIVAL, 2, '#ef4444'),
      },
      territory_ownership: {},
      blacklist: { players: [], alliances: [] },
    },
    'alliance-register.json': {
      version: 1,
      alliances: {
        [ALLIANCE.id]: entry(ALLIANCE, '#3b82f6'),
        [RIVAL.id]: entry(RIVAL, '#ef4444'),
      },
    },
    // An invented split of the weekly chests, for the rewards card
    'rewards-data.json': {
      mode: 'standard',
      distribution_tiers: [
        {
          min_rank: 1,
          max_rank: 1,
          chests: { commanders_will: 2, loyal_servant: 4, followers_heart: 8 },
        },
        {
          min_rank: 2,
          max_rank: 10,
          chests: { commanders_will: 1, loyal_servant: 2, followers_heart: 4 },
        },
      ],
    },
    [`dashboard-${ALLIANCE.tag}.json`]: {
      alliance: ALLIANCE.tag,
      widgets,
      settings: {},
      caravan: { membersCanView: true, weekStartedAt: iso, roster, log: [] },
      layout: [],
      updatedAt: iso,
      updatedBy: 'Test Player',
    },
  };
}
