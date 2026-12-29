// api/_blob.js
// Vercel Blob, as the site uses it: the same get / put / del / list / copy as '@vercel/blob',
// but a failed request is recorded first (api/_gist_log.js: a Vercel log line, and now and then
// a message in the owner's #web-log), then passed on unchanged. Owner request, 2026-12-08,
// after the store hit the Hobby plan's monthly limit and pictures stopped showing with nothing
// said. A file that isn't there (get gives null) is not a failure.
// Recorded: what failed, why (the store suspended, access refused, rate limited, the HTTP status
// or timeout / network), how long it took, and only the store's area (e.g. "alliance-images/…"),
// never a full path (paths hold alliance tags and server numbers), a token or any contents.

import { reportGistFailure } from './_gist_log.js';
import { inSandbox } from './_sandbox.js';

// '@vercel/blob' is loaded on the first Blob request, not when a function starts (owner,
// 2026-12-19, CPU cuts): loading it costs ~150 ms of CPU, and most calls never touch Blob, yet
// almost every function imports this file, so every cold start paid for it
let lib = null;
const blobLib = () => (lib ||= import('@vercel/blob'));

const REASONS = {
  BlobStoreSuspendedError: 'store suspended (plan limit?)',
  BlobAccessError: 'access refused',
  BlobStoreNotFoundError: 'store not found',
  BlobServiceRateLimited: 'rate limited',
  BlobServiceNotAvailable: 'service unavailable',
  BlobRequestAbortedError: 'timeout',
  BlobFileTooLargeError: 'file too large',
  BlobClientTokenExpiredError: 'token expired',
};

/** Why a Blob request failed, in a few words. */
export function blobStatus(err) {
  if (REASONS[err?.name]) return REASONS[err.name];
  const status = String(err?.message || '').match(/\b([45]\d\d)\b/);
  if (status) return Number(status[1]);
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return 'timeout';
  if (/token/i.test(String(err?.message || ''))) return 'no token';
  return 'network';
}

/** The store's area a request was for ("stats/…"): the first folder, without "test/". */
export function blobArea(target) {
  let path = Array.isArray(target) ? target[0] : target;
  if (path && typeof path === 'object') path = path.prefix;
  path = String(path || '');
  try {
    if (/^https?:/.test(path)) path = new URL(path).pathname;
  } catch {
    // not a URL
  }
  const parts = path
    .replace(/^\/+/, '')
    .replace(/^test\//, '')
    .split('/');
  const area = parts[0] || 'store';
  return parts.length > 1 ? `${area}/…` : area;
}

function watched(kind, fn) {
  return async (target, ...rest) => {
    // Stored files are the sites' own, some with real players' names: none for the test player
    if (inSandbox()) throw new Error('The test player has no stored files.');
    const started = Date.now();
    try {
      return await fn(target, ...rest);
    } catch (err) {
      reportGistFailure(kind, {
        status: blobStatus(err),
        files: [blobArea(target)],
        ms: Date.now() - started,
      });
      throw err;
    }
  };
}

export const get = watched('blob-read', async (...a) => (await blobLib()).get(...a));
export const put = watched('blob-write', async (...a) => (await blobLib()).put(...a));
export const copy = watched('blob-write', async (...a) => (await blobLib()).copy(...a));
export const del = watched('blob-delete', async (...a) => (await blobLib()).del(...a));
export const list = watched('blob-list', async (...a) => (await blobLib()).list(...a));
