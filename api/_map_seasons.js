// api/_map_seasons.js
// Which servers are on Season 2's map (owner, 2026-12-13). Season 2 comes to servers one by
// one, oldest first, so one number says it all: the newest server on Season 2. Every server
// with that number or lower is on Season 2; newer ones are still on Season 1. Stewards set it
// on the Steward tools page (?steward=map-seasons-save); nothing set means every server is on
// Season 1.
//
// map-seasons.json: { season2_newest: 123 | null, by: 'name', at: ISO }

import { SERVER } from './_server.js';

export const SEASONS_FILE = 'map-seasons.json';
/** A Season 2 square's ID (_data/cities_s2.yml): its changes are the Season 2 plan's. */
export const SEASON2_SQUARE = /^S2_[A-M](?:[1-9]|1[0-3])$/;
/** The highest server number accepted (the game's servers are numbered from 1). */
const MAX_SERVER = 99999;

/** The newest server on Season 2, or null (none). */
export function season2Newest(saved) {
  const n = Number(saved?.season2_newest);
  return Number.isInteger(n) && n >= 1 && n <= MAX_SERVER ? n : null;
}

/** The map a server uses: 2 or 1. An unknown server is on Season 1. */
export function seasonOf(server, saved) {
  const newest = season2Newest(saved);
  const n = Number(server);
  return newest && Number.isInteger(n) && n >= 1 && n <= newest ? 2 : 1;
}

/** What the map pages are told: the newest server on Season 2, and our server's map. */
export function seasonsView(saved, server = SERVER) {
  return {
    season2_newest: season2Newest(saved),
    server: Number(server),
    ours: seasonOf(server, saved),
  };
}

/**
 * A Steward's change: `newest` a server number, or empty to say no server is on Season 2.
 * Returns { saved } (the file's new contents) or { error }.
 */
export function saveNewest(newest, { by = 'a Steward', now = new Date() } = {}) {
  const text = String(newest ?? '').trim();
  let n = null;
  if (text !== '') {
    if (!/^\d{1,5}$/.test(text)) return { error: 'season2_server' };
    n = Number(text);
    if (n < 1 || n > MAX_SERVER) return { error: 'season2_server' };
  }
  return { saved: { season2_newest: n, by, at: now.toISOString() } };
}
