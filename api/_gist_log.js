// api/_gist_log.js
// A record of failed Gist reads and saves (owner, 2026-12-08), and of failed Vercel Blob
// requests (api/_blob.js, owner, 2026-12-08), so trouble with the site's
// storage is noticed rather than only felt. Two places:
//   - a line in the Vercel log for every failure;
//   - a short message in the "web-log" channel of the owner's server (DISCORD_GUILD_ID_OWNER),
//     at most one per kind of failure every 12 minutes, so an outage gives a few lines,
//     not hundreds. On the test site it goes to TEST_CHANNEL_ID, like everything it posts.
// What is recorded: what failed (read, save, older version, conflict, file too large), GitHub's
// answer (status, or timeout / network), how long it took, the try, and file names with any
// IDs masked. Never the contents, a token, a Discord ID, a name or a request's body.
// It never touches the Gist itself, so a failing Gist can't make it fail in turn, and it
// never throws: logging must not change what the request does.

import { getWaitUntil } from './_after_response.js';
import { outgoingChannel, sendMessage } from './_discord_send.js';
import { isTestDeployment } from './_gist.js';

const API = 'https://discord.com/api/v10';
const CHANNEL_NAME = 'web-log';
/** At most one Discord message per kind in this time. */
export const POST_EVERY_MS = 12 * 60 * 1000;

const KINDS = {
  read: 'Gist read failed',
  write: 'Gist save failed',
  revision: 'Gist older version read failed',
  conflict: 'Gist saves overlapped and may not all be kept',
  truncated: 'Gist file too large to read',
  // Vercel Blob, the store for pictures and the larger data files (api/_blob.js)
  'blob-read': 'Storage (Blob) read failed',
  'blob-write': 'Storage (Blob) save failed',
  'blob-delete': 'Storage (Blob) delete failed',
  'blob-list': 'Storage (Blob) listing failed',
};

/**
 * A file name safe to log: alliance dashboards (named after an alliance ID or tag) become
 * `dashboard-*.json`, and any long run of digits (an ID) becomes `#`.
 */
export function safeFileName(name) {
  const s = String(name || '');
  if (/^dashboard-.+\.json$/.test(s)) return 'dashboard-*.json';
  return s.replace(/\d{5,}/g, '#').slice(0, 60);
}

/** What went wrong, from an error: GitHub's status, or timeout / network. */
export function failureStatus(err) {
  if (err?.status) return err.status;
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return 'timeout';
  return 'network';
}

/** The log entry for a failure: only the fields listed in this file's header. */
export function entryFor(kind, { status, files, ms, attempt, rateLimited } = {}) {
  const names = [...new Set((files || []).map(safeFileName))].slice(0, 8);
  return {
    kind: KINDS[kind] ? kind : 'read',
    status: status ?? null,
    ...(names.length ? { files: names } : {}),
    ...(Number.isFinite(ms) ? { ms: Math.round(ms) } : {}),
    ...(attempt ? { attempt } : {}),
    ...(rateLimited ? { rateLimited: true } : {}),
    site: isTestDeployment() ? 'test' : 'live',
  };
}

/** The Discord message for an entry (plain text, pings nobody). */
export function messageFor(entry, skipped = 0) {
  const parts = [KINDS[entry.kind] || KINDS.read];
  if (entry.status !== null) parts.push(String(entry.status));
  if (entry.rateLimited) parts.push('rate limit reached');
  if (entry.files) parts.push(entry.files.join(', '));
  if (entry.ms !== undefined) parts.push(`${(entry.ms / 1000).toFixed(1)} s`);
  if (entry.attempt) parts.push(`try ${entry.attempt}`);
  parts.push(entry.site === 'test' ? 'test site' : 'live site');
  let text = `⚠️ ${parts.join(' · ')}`;
  if (skipped > 0) text += `\n(and ${skipped} more like it here since the last message)`;
  return text;
}

// Per running copy of the function. Several copies can run at once, so before posting the
// channel's latest messages are checked too (see recentlyPosted).
const lastPosted = new Map(); // kind -> time
const skippedSince = new Map(); // kind -> failures not posted
let channelPromise = null;

/** For tests: forget what was posted and the channel found. */
export function resetGistLog() {
  lastPosted.clear();
  skippedSince.clear();
  channelPromise = null;
}

/** The "web-log" channel's ID in the owner's server, found by name (null if there isn't one). */
async function logChannel(token) {
  if (isTestDeployment()) return process.env.TEST_CHANNEL_ID || null;
  const guild = (process.env.DISCORD_GUILD_ID_OWNER || '').trim();
  if (!guild || !token) return null;
  if (!channelPromise) {
    channelPromise = fetch(`${API}/guilds/${guild}/channels`, {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(3000),
    })
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => list.find((c) => c.type === 0 && c.name === CHANNEL_NAME)?.id || null)
      .catch(() => null);
    // A failed lookup is tried again on the next failure, not remembered.
    channelPromise.then((id) => {
      if (!id) channelPromise = null;
    });
  }
  return channelPromise;
}

/** Whether the channel already has a message of this kind from the last POST_EVERY_MS. */
async function recentlyPosted(channelId, kind, token) {
  try {
    const res = await fetch(`${API}/channels/${outgoingChannel(channelId)}/messages?limit=20`, {
      headers: { Authorization: `Bot ${token}` },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false; // can't read the history: the per-copy limit still applies
    const since = Date.now() - POST_EVERY_MS;
    const start = `⚠️ ${KINDS[kind]}`;
    return (await res.json()).some(
      (m) => String(m.content || '').startsWith(start) && Date.parse(m.timestamp) > since,
    );
  } catch {
    return false;
  }
}

async function post(entry, token) {
  const channelId = await logChannel(token);
  if (!channelId) return;
  if (await recentlyPosted(channelId, entry.kind, token)) return;
  const skipped = skippedSince.get(entry.kind) || 0;
  skippedSince.set(entry.kind, 0);
  await sendMessage(
    channelId,
    { content: messageFor(entry, skipped), allowed_mentions: { parse: [] } },
    { timeoutMs: 3000, token },
  );
}

/**
 * Records a failed Gist read or save. Never throws, and never holds up the request: the
 * Discord message is sent after the response where Vercel allows it.
 * @param {'read'|'write'|'revision'|'conflict'|'truncated'|'blob-read'|'blob-write'|
 *   'blob-delete'|'blob-list'} kind
 * @param {{status?: number|string, files?: string[], ms?: number, attempt?: number,
 *   rateLimited?: boolean}} [info]
 * @returns {Promise<void>|undefined} the Discord message being sent, if one is (for tests)
 */
export function reportGistFailure(kind, info = {}) {
  try {
    const entry = entryFor(kind, info);
    const store = entry.kind.startsWith('blob-') ? 'Storage' : 'Gist';
    console.error(`${store} problem:`, JSON.stringify(entry));

    const now = Date.now();
    if (now - (lastPosted.get(entry.kind) || 0) < POST_EVERY_MS) {
      skippedSince.set(entry.kind, (skippedSince.get(entry.kind) || 0) + 1);
      return undefined;
    }
    lastPosted.set(entry.kind, now);
    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token) return undefined;
    const sending = post(entry, token).catch(() => {});
    const waitUntil = getWaitUntil();
    if (waitUntil) waitUntil(sending);
    return sending;
  } catch {
    return undefined;
  }
}
